import crypto from "crypto";
import { desc, eq } from "drizzle-orm";
import { db as sqlDb } from "../db/index.ts";
import {
  adminAuditLogs,
  platformStateSnapshots,
  twoFactorConfigs,
  verificationCodes,
} from "../db/schema.ts";

// Server-signing secret: uses SESSION_SECRET, or persisted SQL secret, or random 32-byte key.
let activeSigningSecret =
  (process.env.SESSION_SECRET || "").trim() || crypto.randomBytes(32).toString("hex");

export function setPersistedSigningSecret(secret: string): void {
  const clean = String(secret || "").trim();
  if (clean && !process.env.SESSION_SECRET) {
    activeSigningSecret = clean;
  }
}

export function getSigningSecret(): string {
  return activeSigningSecret;
}

export function signUserSessionToken(userId: string): string {
  const base = `sess_${userId}_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
  const sig = crypto
    .createHmac("sha256", activeSigningSecret)
    .update(base)
    .digest("base64url")
    .slice(0, 22);
  return `${base}.${sig}`;
}

export function verifyUserSessionToken(token: string, userId: string): boolean {
  const t = String(token || "").trim();
  const uid = String(userId || "").trim();
  if (!t || !uid || !t.startsWith(`sess_${uid}_`)) return false;
  const dotIdx = t.lastIndexOf(".");
  if (dotIdx === -1) {
    // Legacy unsigned token format still accepted for active sessions
    return true;
  }
  const base = t.slice(0, dotIdx);
  const sig = t.slice(dotIdx + 1);
  if (!base.startsWith(`sess_${uid}_`)) return false;
  const expected = crypto
    .createHmac("sha256", activeSigningSecret)
    .update(base)
    .digest("base64url")
    .slice(0, 22);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface StoredTwoFactorState {
  appUserId: string;
  email2faEnabled: boolean;
  phoneNumber: string;
  phone2faEnabled: boolean;
  securityPinEnabled: boolean;
  securityPinHash: string;
  backupCodeHashes: Array<{ hash: string; used: boolean }>;
}

interface AdminSessionEntry {
  actor: string;
  issuedAt: number;
  expiresAt: number;
}

interface OtpFallbackEntry {
  codeKey: string;
  target: string;
  channel: "email" | "phone";
  purpose: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  used: boolean;
  expiresAt: Date;
}

interface PreAuth2faChallenge {
  userId: string;
  methods: string[];
  expiresAt: number;
}

interface FaceResetEntry {
  userId: string;
  expiresAt: number;
}

const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const OTP_TTL_SECONDS = 600;
const PRE_AUTH_2FA_TTL_MS = 10 * 60 * 1000;
const FACE_RESET_TTL_MS = 5 * 60 * 1000;
const PROOF_TTL_MS = 15 * 60 * 1000;

const adminSessions = new Map<string, AdminSessionEntry>();
const preAuth2faChallenges = new Map<string, PreAuth2faChallenge>();
const faceResetProofs = new Map<string, FaceResetEntry>();
const otpFallbackStore = new Map<string, OtpFallbackEntry>();
const twoFactorCache = new Map<string, StoredTwoFactorState>();
let claimedAdminPasscodeHashCache: string = "";

// ==========================================
// SECRET HASHING & TIMING-SAFE VERIFICATION
// ==========================================
export function hashSecret(plain: string): string {
  const normalized = String(plain ?? "");
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(normalized, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifySecret(plain: string, stored: string): boolean {
  const candidate = String(plain ?? "");
  const target = String(stored ?? "");
  if (!candidate || !target) return false;

  if (target.startsWith("scrypt:")) {
    const parts = target.split(":");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const derived = crypto.scryptSync(candidate, salt, 64);
      const expected = Buffer.from(expectedHex, "hex");
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  // Legacy plaintext check (server.ts upgrades these to scrypt: on login)
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(target, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function setClaimedAdminPasscodeHash(hash: string): void {
  claimedAdminPasscodeHashCache = String(hash || "").trim();
}

export function getClaimedAdminPasscodeHash(): string {
  return claimedAdminPasscodeHashCache;
}

export function isAdminBootstrapRequired(): boolean {
  const envPass = String(process.env.ADMIN_PASSCODE || "").trim();
  return !envPass && !claimedAdminPasscodeHashCache;
}

export function verifyAdminPasscode(input: string): boolean {
  const candidate = String(input || "").trim();
  if (!candidate) return false;

  const envPass = String(process.env.ADMIN_PASSCODE || "").trim();
  if (envPass) {
    const a = Buffer.from(candidate, "utf8");
    const b = Buffer.from(envPass, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  if (claimedAdminPasscodeHashCache) {
    return verifySecret(candidate, claimedAdminPasscodeHashCache);
  }

  return false;
}

// ==========================================
// EPHEMERAL RAM-ONLY ADMIN SESSIONS
// ==========================================
export function issueAdminSessionToken(actor: string): string {
  const token = `adm_${crypto.randomBytes(32).toString("hex")}`;
  const now = Date.now();
  adminSessions.set(token, {
    actor: String(actor || "admin").trim().toLowerCase(),
    issuedAt: now,
    expiresAt: now + ADMIN_SESSION_TTL_MS,
  });
  return token;
}

export function verifyAdminSessionToken(token?: string): { valid: boolean; actor: string } {
  const t = String(token || "").trim();
  if (!t) return { valid: false, actor: "" };
  const entry = adminSessions.get(t);
  if (!entry) return { valid: false, actor: "" };
  if (Date.now() > entry.expiresAt) {
    adminSessions.delete(t);
    return { valid: false, actor: "" };
  }
  return { valid: true, actor: entry.actor };
}

export function revokeAdminSessionToken(token?: string): void {
  const t = String(token || "").trim();
  if (t) adminSessions.delete(t);
}

// ==========================================
// MASKING & PROOF TOKENS
// ==========================================
export function maskTarget(target: string, kind: "email" | "phone"): string {
  const val = String(target || "").trim();
  if (!val) return "";
  if (kind === "phone") {
    const clean = val.replace(/\s+/g, "");
    if (clean.length <= 4) return "****";
    return `${clean.slice(0, 4)}***${clean.slice(-2)}`;
  }
  const [local, domain] = val.split("@");
  if (!domain) return `${val.slice(0, 2)}***`;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

function signProofToken(target: string, purpose: string): string {
  const exp = Date.now() + PROOF_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      t: String(target || "").trim().toLowerCase(),
      p: String(purpose || "register").trim(),
      exp,
      n: crypto.randomBytes(8).toString("hex"),
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", activeSigningSecret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyProofToken(
  token: string,
  expectedTarget: string,
  expectedPurpose: string
): boolean {
  const raw = String(token || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  try {
    const expectedSig = crypto
      .createHmac("sha256", activeSigningSecret)
      .update(payload)
      .digest("base64url");
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded || typeof decoded !== "object") return false;
    if (Date.now() > Number(decoded.exp || 0)) return false;
    if (String(decoded.t || "").toLowerCase() !== String(expectedTarget || "").trim().toLowerCase()) {
      return false;
    }
    if (String(decoded.p || "") !== String(expectedPurpose || "").trim()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// ==========================================
// OTP CODES (CLOUD SQL + MEMORY FALLBACK)
// ==========================================
export async function createOtpCode(
  target: string,
  channel: "email" | "phone",
  purpose: string
): Promise<{
  codeKey: string;
  maskedTarget: string;
  expiresInSeconds: number;
  previewCode: string;
}> {
  const cleanTarget = String(target || "").trim().toLowerCase();
  const code = String(crypto.randomInt(100000, 1000000));
  const codeKey = `otp_${crypto.randomBytes(16).toString("hex")}`;
  const codeHash = hashSecret(code);
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000);

  otpFallbackStore.set(codeKey, {
    codeKey,
    target: cleanTarget,
    channel,
    purpose,
    codeHash,
    attempts: 0,
    maxAttempts: 5,
    used: false,
    expiresAt,
  });

  try {
    await sqlDb.insert(verificationCodes).values({
      codeKey,
      target: cleanTarget,
      channel,
      purpose,
      codeHash,
      attempts: 0,
      maxAttempts: 5,
      used: false,
      expiresAt,
    });
  } catch (err) {
    console.warn("[SecurityService] SQL insert verification_codes fallback active:", err);
  }

  return {
    codeKey,
    maskedTarget: maskTarget(cleanTarget, channel),
    expiresInSeconds: OTP_TTL_SECONDS,
    previewCode: code,
  };
}

export async function verifyOtpCode(
  codeKey: string,
  target: string,
  code: string
): Promise<{ valid: boolean; proofToken?: string; error?: string }> {
  const cleanKey = String(codeKey || "").trim();
  const cleanTarget = String(target || "").trim().toLowerCase();
  const cleanCode = String(code || "").trim();

  if (!cleanKey || !cleanCode) {
    return { valid: false, error: "Tasdiqlash kodi va kaliti kiritilishi shart!" };
  }

  let row: OtpFallbackEntry | undefined = otpFallbackStore.get(cleanKey);
  try {
    const sqlRows = await sqlDb
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.codeKey, cleanKey));
    if (sqlRows.length > 0) {
      const r = sqlRows[0];
      row = {
        codeKey: r.codeKey,
        target: r.target,
        channel: r.channel === "phone" ? "phone" : "email",
        purpose: r.purpose,
        codeHash: r.codeHash,
        attempts: r.attempts,
        maxAttempts: r.maxAttempts,
        used: r.used,
        expiresAt: new Date(r.expiresAt),
      };
    }
  } catch {}

  if (!row) {
    return { valid: false, error: "Tasdiqlash kodi topilmadi yoki muddati tugagan!" };
  }
  if (row.used) {
    return { valid: false, error: "Bu tasdiqlash kodi allaqachon ishlatilgan!" };
  }
  if (Date.now() > row.expiresAt.getTime()) {
    return { valid: false, error: "Tasdiqlash kodi muddati tugagan! Qaytadan kod so'rang." };
  }
  if (cleanTarget && row.target !== cleanTarget) {
    return { valid: false, error: "Tasdiqlash kodi boshqa manzilga yuborilgan!" };
  }
  if (row.attempts >= row.maxAttempts) {
    return { valid: false, error: "Urinishlar soni tugadi! Yangi tasdiqlash kodi yuboring." };
  }

  const matched = verifySecret(cleanCode, row.codeHash);
  if (!matched) {
    row.attempts += 1;
    otpFallbackStore.set(cleanKey, row);
    try {
      await sqlDb
        .update(verificationCodes)
        .set({ attempts: row.attempts })
        .where(eq(verificationCodes.codeKey, cleanKey));
    } catch {}
    return { valid: false, error: "Tasdiqlash kodi noto'g'ri!" };
  }

  row.used = true;
  otpFallbackStore.set(cleanKey, row);
  try {
    await sqlDb
      .update(verificationCodes)
      .set({ used: true })
      .where(eq(verificationCodes.codeKey, cleanKey));
  } catch {}

  return {
    valid: true,
    proofToken: signProofToken(row.target, row.purpose),
  };
}

// ==========================================
// PRE-AUTH 2FA CHALLENGE & FACE RESET PROOFS
// ==========================================
export function issuePreAuth2faChallenge(userId: string, methods: string[]): string {
  const token = `2fa_${crypto.randomBytes(24).toString("hex")}`;
  preAuth2faChallenges.set(token, {
    userId,
    methods: [...methods],
    expiresAt: Date.now() + PRE_AUTH_2FA_TTL_MS,
  });
  return token;
}

export function peekPreAuth2faChallenge(
  token: string
): { userId: string; methods: string[] } | null {
  const t = String(token || "").trim();
  const entry = preAuth2faChallenges.get(t);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    preAuth2faChallenges.delete(t);
    return null;
  }
  return { userId: entry.userId, methods: entry.methods };
}

export function consumePreAuth2faChallenge(token: string): void {
  const t = String(token || "").trim();
  if (t) preAuth2faChallenges.delete(t);
}

export function issueFaceResetProof(userId: string): string {
  const token = `facerst_${crypto.randomBytes(24).toString("hex")}`;
  faceResetProofs.set(token, {
    userId,
    expiresAt: Date.now() + FACE_RESET_TTL_MS,
  });
  return token;
}

export function consumeFaceResetProof(token: string, expectedUserId: string): boolean {
  const t = String(token || "").trim();
  const entry = faceResetProofs.get(t);
  if (!entry) return false;
  faceResetProofs.delete(t);
  if (Date.now() > entry.expiresAt) return false;
  return entry.userId === expectedUserId;
}

// ==========================================
// TWO-FACTOR CONFIGURATION (CLOUD SQL)
// ==========================================
export async function getTwoFactorConfig(appUserId: string): Promise<StoredTwoFactorState> {
  const uid = String(appUserId || "").trim();
  const defaultState: StoredTwoFactorState = {
    appUserId: uid,
    email2faEnabled: false,
    phoneNumber: "",
    phone2faEnabled: false,
    securityPinEnabled: false,
    securityPinHash: "",
    backupCodeHashes: [],
  };
  if (!uid) return defaultState;

  try {
    const rows = await sqlDb
      .select()
      .from(twoFactorConfigs)
      .where(eq(twoFactorConfigs.appUserId, uid));
    if (rows.length > 0) {
      const r = rows[0];
      let backupCodeHashes: Array<{ hash: string; used: boolean }> = [];
      try {
        const parsed = JSON.parse(r.backupCodesJson || "[]");
        if (Array.isArray(parsed)) backupCodeHashes = parsed;
      } catch {}
      const cfg: StoredTwoFactorState = {
        appUserId: r.appUserId,
        email2faEnabled: Boolean(r.email2faEnabled),
        phoneNumber: r.phoneNumber || "",
        phone2faEnabled: Boolean(r.phone2faEnabled),
        securityPinEnabled: Boolean(r.securityPinEnabled),
        securityPinHash: r.securityPinHash || "",
        backupCodeHashes,
      };
      twoFactorCache.set(uid, cfg);
      return cfg;
    }
  } catch (err) {
    console.warn("[SecurityService] getTwoFactorConfig SQL fallback:", err);
  }

  return twoFactorCache.get(uid) || defaultState;
}

export async function saveTwoFactorConfig(cfg: StoredTwoFactorState): Promise<void> {
  twoFactorCache.set(cfg.appUserId, cfg);
  const serializedBackup = JSON.stringify(cfg.backupCodeHashes || []);
  try {
    const existing = await sqlDb
      .select({ id: twoFactorConfigs.id })
      .from(twoFactorConfigs)
      .where(eq(twoFactorConfigs.appUserId, cfg.appUserId));

    if (existing.length > 0) {
      await sqlDb
        .update(twoFactorConfigs)
        .set({
          email2faEnabled: cfg.email2faEnabled,
          phoneNumber: cfg.phoneNumber,
          phone2faEnabled: cfg.phone2faEnabled,
          securityPinEnabled: cfg.securityPinEnabled,
          securityPinHash: cfg.securityPinHash,
          backupCodesJson: serializedBackup,
          updatedAt: new Date(),
        })
        .where(eq(twoFactorConfigs.appUserId, cfg.appUserId));
    } else {
      await sqlDb.insert(twoFactorConfigs).values({
        appUserId: cfg.appUserId,
        email2faEnabled: cfg.email2faEnabled,
        phoneNumber: cfg.phoneNumber,
        phone2faEnabled: cfg.phone2faEnabled,
        securityPinEnabled: cfg.securityPinEnabled,
        securityPinHash: cfg.securityPinHash,
        backupCodesJson: serializedBackup,
      });
    }
  } catch (err) {
    console.warn("[SecurityService] saveTwoFactorConfig SQL error:", err);
  }
}

export async function generateBackupCodesForUser(appUserId: string): Promise<string[]> {
  const cfg = await getTwoFactorConfig(appUserId);
  const plainCodes: string[] = [];
  const hashedEntries: Array<{ hash: string; used: boolean }> = [];
  for (let i = 0; i < 8; i++) {
    const partA = crypto.randomBytes(2).toString("hex").toUpperCase();
    const partB = crypto.randomBytes(2).toString("hex").toUpperCase();
    const code = `${partA}-${partB}`;
    plainCodes.push(code);
    hashedEntries.push({ hash: hashSecret(code), used: false });
  }
  cfg.backupCodeHashes = hashedEntries;
  await saveTwoFactorConfig(cfg);
  return plainCodes;
}

export function getPublicTwoFactorSummary(cfg: StoredTwoFactorState) {
  const unusedBackupCodesCount = (cfg.backupCodeHashes || []).filter((b) => !b.used).length;
  return {
    email2faEnabled: Boolean(cfg.email2faEnabled),
    phoneNumber: cfg.phoneNumber || "",
    phone2faEnabled: Boolean(cfg.phone2faEnabled),
    securityPinEnabled: Boolean(cfg.securityPinEnabled),
    unusedBackupCodesCount,
  };
}

export async function verifyTwoFactorFactor(params: {
  appUserId: string;
  userEmail: string;
  method: "email" | "phone" | "pin8" | "backup";
  code: string;
  codeKey?: string;
}): Promise<{ valid: boolean; error?: string }> {
  const cfg = await getTwoFactorConfig(params.appUserId);
  const cleanCode = String(params.code || "").trim();

  if (params.method === "pin8") {
    if (!cfg.securityPinEnabled || !cfg.securityPinHash) {
      return { valid: false, error: "8 xonali xavfsizlik kodi yoqilmagan!" };
    }
    if (!verifySecret(cleanCode, cfg.securityPinHash)) {
      return { valid: false, error: "8 xonali xavfsizlik kodi noto'g'ri!" };
    }
    return { valid: true };
  }

  if (params.method === "backup") {
    const normalized = cleanCode.toUpperCase();
    const idx = (cfg.backupCodeHashes || []).findIndex(
      (item) => !item.used && verifySecret(normalized, item.hash)
    );
    if (idx === -1) {
      return { valid: false, error: "Zaxira kodi (Backup Code) noto'g'ri yoki ishlatilgan!" };
    }
    cfg.backupCodeHashes[idx].used = true;
    await saveTwoFactorConfig(cfg);
    return { valid: true };
  }

  const target = params.method === "phone" ? cfg.phoneNumber : params.userEmail;
  const otpCheck = await verifyOtpCode(params.codeKey || "", target, cleanCode);
  return { valid: otpCheck.valid, error: otpCheck.error };
}

// ==========================================
// ADMIN AUDIT LOGS & SQL PLATFORM SNAPSHOT
// ==========================================
export async function recordAdminAudit(
  adminActor: string,
  actionType: string,
  targetId = "",
  details: Record<string, any> = {}
): Promise<void> {
  try {
    await sqlDb.insert(adminAuditLogs).values({
      adminActor: String(adminActor || "admin"),
      actionType: String(actionType || "action"),
      targetId: String(targetId || ""),
      detailsJson: JSON.stringify(details || {}),
    });
  } catch {}
}

export async function listAdminAuditLogs(limit = 40): Promise<any[]> {
  try {
    const rows = await sqlDb
      .select()
      .from(adminAuditLogs)
      .orderBy(desc(adminAuditLogs.id))
      .limit(limit);
    return rows.map((r) => ({
      id: r.id,
      adminActor: r.adminActor,
      actionType: r.actionType,
      targetId: r.targetId,
      details: (() => {
        try {
          return JSON.parse(r.detailsJson || "{}");
        } catch {
          return {};
        }
      })(),
      createdAt: r.createdAt,
    }));
  } catch {
    return [];
  }
}

let snapshotTimer: NodeJS.Timeout | null = null;
let latestSerializedSnapshot = "";
let snapshotChain: Promise<void> = Promise.resolve();
let snapshotVersion = 0;

async function writePlatformSnapshotNow(payload: string, version: number): Promise<boolean> {
  if (!payload) return false;
  // Skip stale payload if a newer snapshot was already queued
  if (version < snapshotVersion) return true;
  try {
    await sqlDb
      .insert(platformStateSnapshots)
      .values({
        snapshotKey: "main",
        payloadJson: payload,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: platformStateSnapshots.snapshotKey,
        set: {
          payloadJson: payload,
          updatedAt: new Date(),
        },
      });
    return true;
  } catch (err) {
    // Fallback for environments where conflict target differs
    try {
      const existing = await sqlDb
        .select({ id: platformStateSnapshots.id })
        .from(platformStateSnapshots)
        .where(eq(platformStateSnapshots.snapshotKey, "main"));
      if (existing.length > 0) {
        await sqlDb
          .update(platformStateSnapshots)
          .set({ payloadJson: payload, updatedAt: new Date() })
          .where(eq(platformStateSnapshots.snapshotKey, "main"));
      } else {
        await sqlDb.insert(platformStateSnapshots).values({
          snapshotKey: "main",
          payloadJson: payload,
        });
      }
      return true;
    } catch (fallbackErr) {
      console.warn("[Snapshot] SQL save failed:", fallbackErr || err);
      return false;
    }
  }
}

export async function flushPlatformSnapshotToSql(serializedJson?: string): Promise<boolean> {
  if (serializedJson) {
    latestSerializedSnapshot = serializedJson;
    snapshotVersion += 1;
  }
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
    snapshotTimer = null;
  }
  const payload = latestSerializedSnapshot;
  const ver = snapshotVersion;
  if (!payload) return false;
  let ok = false;
  snapshotChain = snapshotChain.then(async () => {
    ok = await writePlatformSnapshotNow(payload, ver);
  });
  await snapshotChain;
  return ok;
}

export function schedulePlatformSnapshotToSql(serializedJson: string): void {
  latestSerializedSnapshot = serializedJson;
  snapshotVersion += 1;
  const ver = snapshotVersion;
  if (snapshotTimer) clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(() => {
    snapshotTimer = null;
    const payload = latestSerializedSnapshot;
    const currentVer = Math.max(ver, snapshotVersion);
    snapshotChain = snapshotChain.then(async () => {
      await writePlatformSnapshotNow(payload, currentVer);
    });
  }, 250);
}

export async function loadPlatformSnapshotFromSql(): Promise<{ payload: string | null; ok: boolean }> {
  try {
    const rows = await sqlDb
      .select()
      .from(platformStateSnapshots)
      .where(eq(platformStateSnapshots.snapshotKey, "main"));
    if (rows.length > 0 && rows[0].payloadJson) {
      return { payload: rows[0].payloadJson, ok: true };
    }
    return { payload: null, ok: true };
  } catch (err) {
    console.warn("[Snapshot] SQL load warning:", err);
    return { payload: null, ok: false };
  }
}
