import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const PRIMARY_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;
const EMERGENCY_FALLBACK_MODELS = [] as const;

// Track short-lived 503/429 cooldowns and last healthy model to avoid repeated waits
const modelCooldownUntil = new Map<string, number>();
let lastHealthyModel: { name: string; ts: number } | null = null;

export function markModelCooldown(modelName: string, cooldownMs = 60_000): void {
  if (!modelName) return;
  const nextUntil = Date.now() + Math.max(5_000, cooldownMs);
  const prevUntil = modelCooldownUntil.get(modelName) || 0;
  if (nextUntil > prevUntil) {
    modelCooldownUntil.set(modelName, nextUntil);
  }
}

function getCooldownMsForError(err: any): number {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  if (
    status === 429 ||
    status === 503 ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  ) {
    return 90_000;
  }
  return 45_000;
}

function isFastFailoverStatus(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    status === 429 ||
    status === 503 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timeout (${Math.round(timeoutMs / 1000)}s)`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function isRetryableGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('500') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

export function extractReadableGeminiError(err: any): string {
  const errorsByModel = Array.isArray(err?.errorsByModel) ? err.errorsByModel : [];
  if (errorsByModel.length > 0) {
    const allTexts = errorsByModel.map((e: any) => `${e.status} ${e.message}`.toLowerCase());
    if (allTexts.some((t: string) => t.includes('api_key_invalid') || t.includes('permission_denied'))) {
      return "Gemini API kaliti noto'g'ri yoki ruxsatsiz. Settings > Secrets bo'limida GEMINI_API_KEY ni tekshiring.";
    }
    if (allTexts.every((t: string) => t.includes('503') || t.includes('unavailable') || t.includes('high demand'))) {
      return "Gemini AI serverida hozir yuklama yuqori (503). Bir necha soniyadan so'ng qayta urinib ko'ring.";
    }
    if (allTexts.some((t: string) => t.includes('429') || t.includes('resource_exhausted'))) {
      return "Gemini AI so'rov limiti vaqtincha to'ldi (429). Biroz kutib qayta urining.";
    }
  }

  const raw = String(err?.message || err || '').trim();
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return "Gemini API kaliti noto'g'ri yoki ruxsatsiz. Settings > Secrets bo'limida GEMINI_API_KEY ni tekshiring.";
  }
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')) {
    return "Gemini AI serverida hozir yuklama yuqori (503). Bir necha soniyadan so'ng qayta urinib ko'ring.";
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return "Gemini AI so'rov limiti vaqtincha to'ldi (429). Biroz kutib qayta urining.";
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return String(parsed.error.message);
  } catch {}

  return raw || "Gemini AI bilan bog'lanishda xatolik yuz berdi.";
}

export function buildModelCandidateList(preferredModel?: string, explicitModels?: string[]): string[] {
  const baseList: string[] = [];
  const pushUnique = (m?: string) => {
    if (m && !baseList.includes(m)) baseList.push(m);
  };
  if (explicitModels && explicitModels.length > 0) {
    for (const m of explicitModels) pushUnique(m);
  } else {
    pushUnique(preferredModel);
  }
  for (const m of PRIMARY_MODELS) pushUnique(m);
  for (const m of EMERGENCY_FALLBACK_MODELS) pushUnique(m);

  const now = Date.now();
  // Move recently healthy model to the front if preferred/first model is currently in cooldown
  const healthyName =
    lastHealthyModel && now - lastHealthyModel.ts < 60_000 ? lastHealthyModel.name : null;

  const ready: string[] = [];
  const cooled: string[] = [];
  for (const m of baseList) {
    const until = modelCooldownUntil.get(m) || 0;
    if (until > now) cooled.push(m);
    else ready.push(m);
  }

  if (healthyName && ready.includes(healthyName) && ready[0] !== healthyName) {
    // Only prioritize lastHealthyModel when at least one primary model is cooled down
    if (cooled.length > 0) {
      return [healthyName, ...ready.filter((m) => m !== healthyName), ...cooled];
    }
  }

  return [...ready, ...cooled];
}

export function adaptConfigForModel(
  modelName: string,
  baseConfig?: Record<string, any>
): Record<string, any> | undefined {
  if (!baseConfig) {
    if (modelName === 'gemini-4-hydrogen') {
      return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
    }
    return undefined;
  }

  const next: Record<string, any> = { ...baseConfig };

  if (modelName.startsWith('gemini-2.5') || modelName.startsWith('gemini-3.5')) {
    delete next.thinkingConfig;
  } else if (modelName === 'gemini-3.1-flash-lite') {
    if (next.thinkingConfig?.thinkingLevel) {
      next.thinkingConfig = {
        ...next.thinkingConfig,
        thinkingLevel: ThinkingLevel.MINIMAL,
      };
    }
  } else if (modelName === 'gemini-4-hydrogen') {
    if (next.thinkingConfig?.thinkingLevel === ThinkingLevel.MINIMAL) {
      next.thinkingConfig = {
        ...next.thinkingConfig,
        thinkingLevel: ThinkingLevel.LOW,
      };
    }
  }

  return Object.keys(next).length > 0 ? next : undefined;
}

function summarizeAggregateFailure(
  errorsByModel: Array<{ model: string; status: number | string; message: string }>,
  lastErr: any
): Error {
  if (errorsByModel.length === 0) {
    return lastErr instanceof Error ? lastErr : new Error("Gemini AI bilan bog'lanishda xatolik.");
  }
  const summary = errorsByModel
    .map((e) => `${e.model}[${e.status}]: ${e.message.slice(0, 140)}`)
    .join(' | ');
  const combined = new Error(summary);
  (combined as any).errorsByModel = errorsByModel;
  return combined;
}

export async function resilientGenerateContent(
  ai: GoogleGenAI,
  params: {
    contents: any;
    config?: Record<string, any>;
    preferredModel?: string;
    models?: string[];
    maxRetriesPerModel?: number;
    timeoutMs?: number;
  }
) {
  const candidates = buildModelCandidateList(params.preferredModel, params.models);
  const retries = Math.max(1, params.maxRetriesPerModel ?? 2);
  const callTimeoutMs = params.timeoutMs && params.timeoutMs > 0 ? params.timeoutMs : 60_000;
  let lastErr: any = null;
  const errorsByModel: Array<{ model: string; status: number | string; message: string }> = [];

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    const modelName = candidates[cIdx];
    const hasNextCandidate = cIdx < candidates.length - 1;
    let adaptedConfig = adaptConfigForModel(modelName, params.config);

    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const res = await withTimeout(
          ai.models.generateContent({
            model: modelName,
            contents: params.contents,
            ...(adaptedConfig ? { config: adaptedConfig } : {}),
          }),
          callTimeoutMs,
          `Gemini(${modelName})`
        );
        modelCooldownUntil.delete(modelName);
        lastHealthyModel = { name: modelName, ts: Date.now() };
        return { response: res, usedModel: modelName };
      } catch (err: any) {
        lastErr = err;
        const status = err?.status || err?.code || 'ERR';
        const msg = String(err?.message || err || '');

        // If a 400 error happened while thinkingConfig was set, retry once without thinkingConfig
        if (Number(status) === 400 && adaptedConfig?.thinkingConfig && attempt === 0) {
          const stripped = { ...adaptedConfig };
          delete stripped.thinkingConfig;
          adaptedConfig = Object.keys(stripped).length > 0 ? stripped : undefined;
          continue;
        }

        const fastFailover = isFastFailoverStatus(err);
        if (fastFailover) {
          markModelCooldown(modelName, getCooldownMsForError(err));
          if (hasNextCandidate) {
            console.info(`[Gemini Failover] ${modelName} (${status}) -> switching to ${candidates[cIdx + 1]}`);
            errorsByModel.push({ model: modelName, status, message: msg });
            break;
          }
        }

        if (attempt === retries - 1 || !isRetryableGeminiError(err)) {
          if (isRetryableGeminiError(err)) {
            markModelCooldown(modelName, getCooldownMsForError(err));
          }
          if (!hasNextCandidate) {
            console.warn(`[Gemini Exhausted] ${modelName} (${status}):`, msg.slice(0, 140));
          } else {
            console.info(`[Gemini Failover] ${modelName} (${status}) -> switching to ${candidates[cIdx + 1]}`);
          }
          errorsByModel.push({ model: modelName, status, message: msg });
          break;
        }
        const delayMs = 700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await sleep(delayMs);
      }
    }
  }

  throw summarizeAggregateFailure(errorsByModel, lastErr);
}

export async function resilientGenerateContentStream(
  ai: GoogleGenAI,
  params: {
    contents: any;
    config?: Record<string, any>;
    preferredModel?: string;
    models?: string[];
    maxRetriesPerModel?: number;
    timeoutMs?: number;
  }
) {
  const candidates = buildModelCandidateList(params.preferredModel, params.models);
  const retries = Math.max(1, params.maxRetriesPerModel ?? 2);
  const streamTimeoutMs = params.timeoutMs && params.timeoutMs > 0 ? params.timeoutMs : 45_000;
  let lastErr: any = null;
  const errorsByModel: Array<{ model: string; status: number | string; message: string }> = [];

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    const modelName = candidates[cIdx];
    const hasNextCandidate = cIdx < candidates.length - 1;
    let adaptedConfig = adaptConfigForModel(modelName, params.config);

    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const stream = await withTimeout(
          ai.models.generateContentStream({
            model: modelName,
            contents: params.contents,
            ...(adaptedConfig ? { config: adaptedConfig } : {}),
          }),
          streamTimeoutMs,
          `GeminiStream(${modelName})`
        );
        modelCooldownUntil.delete(modelName);
        lastHealthyModel = { name: modelName, ts: Date.now() };
        return { stream, usedModel: modelName };
      } catch (err: any) {
        lastErr = err;
        const status = err?.status || err?.code || 'ERR';
        const msg = String(err?.message || err || '');

        if (Number(status) === 400 && adaptedConfig?.thinkingConfig && attempt === 0) {
          const stripped = { ...adaptedConfig };
          delete stripped.thinkingConfig;
          adaptedConfig = Object.keys(stripped).length > 0 ? stripped : undefined;
          continue;
        }

        const fastFailover = isFastFailoverStatus(err);
        if (fastFailover) {
          markModelCooldown(modelName, getCooldownMsForError(err));
          if (hasNextCandidate) {
            console.info(`[Gemini Stream Failover] ${modelName} (${status}) -> switching to ${candidates[cIdx + 1]}`);
            errorsByModel.push({ model: modelName, status, message: msg });
            break;
          }
        }

        if (attempt === retries - 1 || !isRetryableGeminiError(err)) {
          if (isRetryableGeminiError(err)) {
            markModelCooldown(modelName, getCooldownMsForError(err));
          }
          if (!hasNextCandidate) {
            console.warn(`[Gemini Stream Exhausted] ${modelName} (${status}):`, msg.slice(0, 140));
          } else {
            console.info(`[Gemini Stream Failover] ${modelName} (${status}) -> switching to ${candidates[cIdx + 1]}`);
          }
          errorsByModel.push({ model: modelName, status, message: msg });
          break;
        }
        const delayMs = 700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await sleep(delayMs);
      }
    }
  }

  // Final fallback: try single non-streaming generateContent on the healthiest non-503/non-429 candidate first
  const healthyFallback = candidates.find((m) => {
    const entry = errorsByModel.find((e) => e.model === m);
    return !entry || (!String(entry.status).includes('429') && !String(entry.status).includes('503'));
  });
  const fallbackModel = healthyFallback || candidates[0] || 'gemini-4-hydrogen';
  try {
    const adaptedConfig = adaptConfigForModel(fallbackModel, params.config);
    const singleResp = await withTimeout(
      ai.models.generateContent({
        model: fallbackModel,
        contents: params.contents,
        ...(adaptedConfig ? { config: adaptedConfig } : {}),
      }),
      Math.max(45_000, streamTimeoutMs),
      `GeminiSingleFallback(${fallbackModel})`
    );
    modelCooldownUntil.delete(fallbackModel);
    lastHealthyModel = { name: fallbackModel, ts: Date.now() };
    async function* singleChunkStream() {
      yield singleResp;
    }
    return { stream: singleChunkStream(), usedModel: fallbackModel };
  } catch (singleErr: any) {
    lastErr = singleErr;
  }

  throw summarizeAggregateFailure(errorsByModel, lastErr);
}
