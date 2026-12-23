import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import os from "os";
import { execFile } from "child_process";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";
import { requireAuth, AuthRequest } from "./src/middleware/auth.ts";
import { adminAuth } from "./src/lib/firebase-admin.ts";
import firebaseConfig from "./firebase-applet-config.json";
import { getOrCreateSqlUser } from "./src/db/users.ts";
import {
  getUserNotesByUid,
  createNoteForSqlUser,
  updateNoteForSqlUser,
  deleteNoteForSqlUser,
} from "./src/db/notes.ts";
import { createKitestAiRouter } from "./src/routes/kitestAiRouter.ts";
import { createKitestLiteRouter } from "./src/routes/kitestLiteRouter.ts";
import { createMemoryGamesRouter } from "./src/routes/memoryGamesRouter.ts";
import { createMemoryCoreRouter } from "./src/routes/memoryCoreRouter.ts";
import {
  extractReadableGeminiError,
  resilientGenerateContent,
} from "./src/services/geminiResilientService.ts";
import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db as sqlDb } from "./src/db/index.ts";
import { publishedAiApps as sqlPublishedAiApps } from "./src/db/schema.ts";
import {
  hashSecret,
  verifySecret,
  verifyAdminPasscode,
  issueAdminSessionToken,
  verifyAdminSessionToken,
  revokeAdminSessionToken,
  maskTarget,
  verifyProofToken,
  createOtpCode,
  verifyOtpCode,
  issuePreAuth2faChallenge,
  peekPreAuth2faChallenge,
  consumePreAuth2faChallenge,
  issueFaceResetProof,
  consumeFaceResetProof,
  getTwoFactorConfig,
  saveTwoFactorConfig,
  generateBackupCodesForUser,
  getPublicTwoFactorSummary,
  verifyTwoFactorFactor,
  recordAdminAudit,
  listAdminAuditLogs,
  schedulePlatformSnapshotToSql,
  flushPlatformSnapshotToSql,
  loadPlatformSnapshotFromSql,
  setClaimedAdminPasscodeHash,
  isAdminBootstrapRequired,
  signUserSessionToken,
  verifyUserSessionToken,
  setPersistedSigningSecret,
  StoredTwoFactorState,
} from "./src/services/securityService.ts";
import { createAiStudioRouter } from "./src/routes/aiStudioRouter.ts";
import {
  deleteBook3dFromSql,
  deleteKitestgramMessageFromSql,
  deletePlatformTestFromSql,
  deleteSqlUserByUid,
  deleteSqlUserByUidOrEmail,
  deleteVideoCourseFromSql,
  getStorageAndDbOverview,
  getSystemSetting,
  loadAllBooks3dFromSql,
  loadAllPlatformSubmissionsFromSql,
  loadAllPlatformTestsFromSql,
  loadAllUserSnapshotsFromSql,
  loadAllUserSnapshotsFromSqlResult,
  loadAllVideoCoursesFromSql,
  loadRecentKitestgramMessagesFromSql,
  loadRecentPlatformNotificationsFromSql,
  logPlatformActivity,
  makeBookSlug,
  purgeExpiredTrashRecords,
  setSystemSetting,
  upsertBook3dToSql,
  upsertKitestgramMessageToSql,
  upsertPlatformNotificationToSql,
  upsertPlatformSubmissionToSql,
  upsertPlatformTestToSql,
  upsertUserSnapshotToSql,
  upsertVideoCourseToSql,
} from "./src/db/globalMemoryRepo.ts";
import { aiProjects as sqlAiProjects, quizUserStats as sqlQuizUserStats } from "./src/db/schema.ts";
import { attachVoiceLiveWebSocket, normalizeUzbekForTts, synthesizeUzbekSpeechWav } from "./src/services/voiceLiveBridge.ts";
import { registerKitestLiteRoutes } from "./src/services/kitestLitePlanner.ts";

dotenv.config();

const app = express();
app.set("trust proxy", 1);
const httpServer = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
export const ADMIN_EMAIL = "jumaqulovbehruz831@gmail.com";

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-kitest-session, x-admin-session, x-kitest-user-id, x-kitest-user-email, x-github-token"
  );
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  next();
});

app.use(express.json({ limit: "35mb" }));

// ==========================================
// GEMINI AI SERVER-SIDE INITIALIZATION
// ==========================================
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
let cachedAudioAiKey = "";
let cachedAudioAiClient: GoogleGenAI | null = null;
function getAudioGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAudioAiClient || cachedAudioAiKey !== apiKey) {
    cachedAudioAiKey = apiKey;
    cachedAudioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAudioAiClient;
}

// Resilient Gemini caller with retry/backoff, per-model config adaptation, and multi-model fallback
export async function callGeminiAi(
  ai: GoogleGenAI,
  request: {
    contents: any;
    config?: any;
    preferredModel?: string;
    timeoutMs?: number;
  }
) {
  const { response } = await resilientGenerateContent(ai, {
    contents: request.contents,
    config: request.config,
    preferredModel: request.preferredModel,
    timeoutMs: request.timeoutMs,
  });
  return response;
}

// ==========================================
// PERSISTENT REAL DATABASE
// ==========================================
const DB_FILE_PATH = path.join(process.cwd(), "kitest-clean-db-v2.json");
const DB_BACKUP_PATH = path.join(process.cwd(), "kitest-clean-db-v2.backup.json");

export type UserRole = "admin" | "creator" | "user";

export type RankClass = "F" | "E" | "D" | "C" | "B" | "A" | "S" | "SS" | "SSS";
export type WheelPrizeType = "points" | "coins" | "stars" | "certificate" | "premium";

export interface StoredWheelPrizeSegment {
  id: string;
  label: string;
  type: WheelPrizeType;
  amount: number;
}

export const DEFAULT_SERVER_WHEEL_SEGMENTS: StoredWheelPrizeSegment[] = [
  { id: "seg_1", label: "+10 Ball", type: "points", amount: 10 },
  { id: "seg_2", label: "+25 Tanga 🪙", type: "coins", amount: 25 },
  { id: "seg_3", label: "+5 Yulduz ⭐", type: "stars", amount: 5 },
  { id: "seg_4", label: "+20 Ball", type: "points", amount: 20 },
  { id: "seg_5", label: "+50 Tanga 🪙", type: "coins", amount: 50 },
  { id: "seg_6", label: "JACKPOT +60 Ball", type: "points", amount: 60 },
  { id: "seg_7", label: "+10 Yulduz ⭐", type: "stars", amount: 10 },
  { id: "seg_8", label: "Maxsus Sertifikat 🏅", type: "certificate", amount: 35 },
];

export interface StoredChatGroup {
  id: string;
  name: string;
  subtitle: string;
  emoji: string;
  creatorId: string;
  creatorName: string;
  memberIds: string[];
  pinnedMessageId?: string;
  mutedUserIds?: string[];
  createdAt: string;
}

export interface StoredSecurityConfig {
  screenshotProtectionEnabled: boolean;
  entranceVideoUrl?: string;
  bannerImageUrl?: string;
  brandingLogoUrl?: string;
  youtubeChannelUrl?: string;
  updatedAt?: string;
}

export interface StoredCodingConfig {
  pythonReward: number;
  cppReward: number;
  jsReward: number;
  htmlReward: number;
  olimpiadaReward: number;
  dailyMaxScore: number;
  awardCoinsBonus: number;
  digitalMentorExternalUrl?: string;
  updatedAt?: string;
}

export interface StoredMediaItem {
  id: string;
  title: string;
  type: "video" | "image";
  url: string;
  category: "entrance_video" | "lesson_video" | "banner" | "background" | "showcase" | "olympiad";
  description?: string;
  createdAt: string;
}

export type Difficulty = 'Oson' | "O'rta" | 'Qiyin' | 'Olimpiada';

export type StarColor = "blue" | "green" | "yellow" | "red" | "purple";

export interface StoredStoreShopItem {
  id: string;
  title: string;
  description: string;
  category: "star_rank" | "wheel_spin" | "coins_pack" | "certificate";
  starColor?: StarColor;
  rankTitle?: string;
  rankClassGrant?: RankClass;
  scoreMultiplier?: number;
  wheelSpinsGrant?: number;
  coinsGrant?: number;
  costCoins: number;
  costPoints?: number;
  createdBy: string;
  createdAt: string;
}

export interface StoredBook3DPage {
  pageNumber: number;
  title: string;
  content: string;
  formulaOrHighlight?: string;
}

export interface StoredBook3DItem {
  id: string;
  slug?: string;
  title: string;
  subject: string;
  authorName: string;
  authorEmail: string;
  coverColor: string;
  coverSubtitle: string;
  description: string;
  pages: StoredBook3DPage[];
  viewsCount: number;
  likesUserIds: string[];
  isPublic?: boolean;
  createdAt: string;
}

export interface StoredUser {
  id: string;
  name: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
  rating: number;
  ratingTitle: string;
  rank: number;
  solvedCount: number;
  submissionsCount: number;
  totalScore: number;
  coins?: number;
  stars?: number;
  starColor?: StarColor;
  starRankTitle?: string;
  scoreMultiplier?: number;
  rankClass?: RankClass;
  manualRankClass?: RankClass;
  bio: string;
  region: string;
  district?: string;
  institution: string;
  telegram?: string;
  avatarUrl?: string;
  avatarColor?: string;
  avatarEmoji?: string;
  customBadge?: string;
  isPremium?: boolean;
  faceIdEnabled?: boolean;
  faceIdDataUrl?: string;
  creatorRequestStatus?: "none" | "pending" | "approved" | "rejected";
  creatorRequestNote?: string;
  creatorRequestedAt?: string;
  wheelSpinAllowed?: boolean;
  wheelSpinsLeft?: number;
  wheelRequestStatus?: "none" | "pending" | "approved";
  screenshotAllowed?: boolean;
  chatMuted?: boolean;
  purchasedCertificates?: StoredUserPurchasedCertificate[];
  followersUserIds?: string[];
  followingUserIds?: string[];
  claimedMissions?: string[];
  savedNotes?: {
    id: string;
    title: string;
    subject: string;
    content: string;
    createdAt: string;
  }[];
  createdAt: string;
  updatedAt?: string;
  isBanned?: boolean;
  codingScore?: number;
  solvedCodingCount?: number;
  solvedTestsCount?: number;
  emailVerified?: boolean;
  phone?: string;
  twoFactorEnabled?: boolean;
  twoFactorMethods?: ('email' | 'sms' | 'pin8' | 'backup')[];
  twoFactorHasPin8?: boolean;
  twoFactorBackupCodesRemaining?: number;
  permissions?: Record<string, boolean>;
  isIncognito?: boolean;
}

export interface StoredPublishedAiApp {
  id: string;
  slug: string;
  title: string;
  description: string;
  mode: "app" | "video" | "presentation" | "game" | "code" | "text";
  prompt: string;
  htmlCode: string;
  authorId: string;
  authorName: string;
  authorUsername?: string;
  viewsCount: number;
  likesUserIds: string[];
  isFeatured?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface StoredStoreCertificate {
  id: string;
  title: string;
  subject: string;
  description: string;
  requiredPoints: number;
  imageUrl: string;
  videoUrl?: string;
  badgeText?: string;
  createdBy: string;
  createdAt: string;
}

export interface StoredUserPurchasedCertificate {
  id: string;
  serialNumber: string;
  storeCertificateId: string;
  title: string;
  subject: string;
  costPoints: number;
  imageUrl: string;
  userId: string;
  userName: string;
  username: string;
  region?: string;
  district?: string;
  institution?: string;
  acquiredVia: "points_purchase" | "perfect_100" | "admin_award" | "wheel_win";
  purchasedAt: string;
}

export interface StoredWheelSpinRecord {
  id: string;
  userId: string;
  userName: string;
  username: string;
  wonPoints: number;
  prizeLabel?: string;
  prizeType?: WheelPrizeType;
  amount?: number;
  spunAt: string;
}

export interface StoredPlatformWheelConfig {
  globalEnabled: boolean;
  segments?: StoredWheelPrizeSegment[];
  recentSpins: StoredWheelSpinRecord[];
}

export interface QuizQuestion {
  id: string;
  text: string;
  codeSnippet?: string;
  imageUrl?: string;
  options: string[];
  correctOptionIndex: number;
  explanation?: string;
  points: number;
}

export interface StoredTest {
  id: string; // e.g., "0001"
  numericId: number;
  title: string;
  subject: string;
  difficulty: "Oson" | "O'rta" | "Qiyin" | "Olimpiada";
  description: string;
  durationMinutes: number;
  passingPercent: number;
  shuffleQuestions: boolean;
  showExplanations: boolean;
  questions: QuizQuestion[];
  totalPoints: number;
  authorId: string;
  authorName: string;
  authorEmail: string;
  createdAt: string;
  totalAttempts: number;
  passedAttempts: number;
  acceptanceRate: number;
  contestId?: string;
  isOfficial?: boolean;
}

export interface QuestionResultItem {
  questionId: string;
  selectedOptionIndex: number | null;
  correctOptionIndex: number;
  isCorrect: boolean;
  earnedPoints: number;
  maxPoints: number;
  explanation?: string;
}

export interface StoredSubmission {
  id: string;
  testId: string;
  testTitle: string;
  subject: string;
  userId: string;
  userName: string;
  username: string;
  earnedPoints: number;
  maxPoints: number;
  percentage: number;
  grade: string;
  verdict: "Accepted" | "Failed" | "Disqualified";
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  totalQuestions: number;
  timeSpentSeconds: number;
  warningsCount: number;
  submittedReason: "manual" | "timeout" | "anticheat" | "zoom_exit";
  addedPoints?: number;
  attemptNumber?: number;
  isFirstAttempt?: boolean;
  submittedAt: string;
  questionResults: QuestionResultItem[];
}

export interface StoredContest {
  id: string;
  title: string;
  description: string;
  subject: string;
  status: "upcoming" | "active" | "finished";
  startTime: string;
  endTime: string;
  durationMinutes: number;
  testIds: string[];
  registeredUserIds: string[];
  authorId: string;
  authorName: string;
  createdAt: string;
}

export interface StoredChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderRole: UserRole;
  senderRegion?: string;
  senderScore?: number;
  senderRating?: number;
  senderAvatarUrl?: string;
  senderAvatarEmoji?: string;
  senderIsPremium?: boolean;
  recipientId?: string;
  text: string;
  imageUrl?: string;
  audioDataUrl?: string;
  videoUrl?: string;
  gifUrl?: string;
  gifLabel?: string;
  stickerEmoji?: string;
  stickerLabel?: string;
  stickerAnim?: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: string;
  voiceDurationSec?: number;
  isPinned?: boolean;
  aiMood?: "friendly" | "motivator" | "professor" | "cyber";
  replyTo?: {
    id: string;
    senderName: string;
    text: string;
  };
  sharedTestId?: string;
  sharedTestTitle?: string;
  reactions: Record<string, string[]>;
  isAi?: boolean;
  isAnnouncement?: boolean;
  createdAt: string;
}

export type VideoSizePreset = "sm" | "md" | "lg" | "full" | "custom";

export interface StoredCourseLessonPart {
  id: string;
  partNumber: number;
  moduleTitle?: string;
  title: string;
  durationMin?: number;
  videoUrl: string;
  videoSizePreset: VideoSizePreset;
  customWidthPx?: number;
  aspectRatio?: "16:9" | "4:3" | "21:9" | "9:16";
  authorMessage: string;
  subtitlesText?: string;
  materials?: Array<{ id: string; title: string; url: string; type?: string }>;
  isPreviewFree?: boolean;
  attachedTestId?: string;
  inlineQuestions?: QuizQuestion[];
}

export interface StoredCourseComment {
  id: string;
  partId?: string;
  userId: string;
  userName: string;
  username: string;
  userRole: UserRole;
  userAvatarUrl?: string;
  text: string;
  createdAt: string;
}

export interface StoredCourseUserProgress {
  completedLessonIds: string[];
  lastLessonId?: string;
  lastPositionSec?: number;
  percent?: number;
  updatedAt?: string;
  certificateSerial?: string;
}

export interface StoredCourse {
  id: string;
  title: string;
  subject: string;
  category?: string;
  level?: string;
  durationLabel?: string;
  description: string;
  coverImageUrl?: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  authorAvatarUrl?: string;
  instructorBio?: string;
  rating?: number;
  isFeatured?: boolean;
  certificateEnabled?: boolean;
  lessons: StoredCourseLessonPart[];
  attachedTestId?: string;
  requiresApproval?: boolean;
  enrolledUserIds?: string[];
  pendingEnrollmentUserIds?: string[];
  completedUserIds?: string[];
  progressMap?: Record<string, StoredCourseUserProgress>;
  comments: StoredCourseComment[];
  viewsCount: number;
  createdAt: string;
}

export interface StoredStudyPlanStep {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  type: "test" | "course" | "algorithm" | "practice";
  linkedTestId?: string;
  linkedCourseId?: string;
  targetPoints: number;
}

export interface StoredStudyPlan {
  id: string;
  title: string;
  subject: string;
  level: "Oson" | "O'rta" | "Qiyin" | "Olimpiada";
  durationWeeks: number;
  description: string;
  authorName: string;
  authorEmail: string;
  createdAt: string;
  steps: StoredStudyPlanStep[];
  enrolledUserIds: string[];
  completedStepMap: Record<string, string[]>;
}

export interface StoredAlgorithmTopic {
  id: string;
  title: string;
  category: string;
  difficulty: "Oson" | "O'rta" | "Qiyin" | "Olimpiada";
  timeComplexity: string;
  spaceComplexity: string;
  summary: string;
  content: string;
  formulaOrCode: string;
  exampleSteps: string[];
  linkedTestId?: string;
  authorName: string;
  authorEmail: string;
  createdAt: string;
  learnedUserIds: string[];
}

export interface StoredClassroom {
  id: string;
  joinCode: string;
  name: string;
  subject: string;
  gradeLevel: string;
  description: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  studentUserIds: string[];
  assignedTestIds: string[];
  assignedCourseIds: string[];
  announcements: {
    id: string;
    authorName: string;
    text: string;
    createdAt: string;
  }[];
  createdAt: string;
}

export interface StoredBlogComment {
  id: string;
  userId: string;
  userName: string;
  username: string;
  userAvatarUrl?: string;
  text: string;
  createdAt: string;
}

export interface StoredBlogPost {
  id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  tags: string[];
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorEmail: string;
  authorRole: UserRole;
  authorAvatarUrl?: string;
  likesUserIds: string[];
  viewsCount: number;
  comments: StoredBlogComment[];
  createdAt: string;
}

export interface StoredTeamMember {
  id: string;
  name: string;
  username: string;
  roleTitle: string;
  badge: string;
  bio: string;
  email?: string;
  telegram?: string;
  youtubeUrl?: string;
  avatarUrl: string;
  skills: string[];
  isFounder?: boolean;
  order: number;
}

export interface StoredPlatformNotification {
  id: string;
  userId?: string;
  title: string;
  text: string;
  icon: string;
  tab?: string;
  targetTab?: string;
  category?: string;
  time?: string;
  timestamp?: string;
  isRead?: boolean;
  linkUrl?: string;
  createdAt: string;
  readBy: string[];
}

interface PlatformDatabase {
  users: StoredUser[];
  creatorEmails: string[];
  tests: StoredTest[];
  submissions: StoredSubmission[];
  contests: StoredContest[];
  courses: StoredCourse[];
  messages: StoredChatMessage[];
  chatGroups: StoredChatGroup[];
  storeCertificates: StoredStoreCertificate[];
  storeShopItems: StoredStoreShopItem[];
  books: StoredBook3DItem[];
  wheelConfig: StoredPlatformWheelConfig;
  securityConfig: StoredSecurityConfig;
  studyPlans: StoredStudyPlan[];
  algorithms: StoredAlgorithmTopic[];
  classrooms: StoredClassroom[];
  blogs: StoredBlogPost[];
  teamMembers: StoredTeamMember[];
  announcements?: any[];
  notifications?: StoredPlatformNotification[];
  topEntranceVideoUrl?: string;
  codingConfig?: StoredCodingConfig;
  mediaItems?: StoredMediaItem[];
  publishedAiApps?: StoredPublishedAiApp[];
}

function getDefaultCodingConfig(): StoredCodingConfig {
  return {
    pythonReward: 5,
    cppReward: 5,
    jsReward: 5,
    htmlReward: 5,
    olimpiadaReward: 20,
    dailyMaxScore: 100,
    awardCoinsBonus: 10,
    digitalMentorExternalUrl: "https://sites.google.com/view/kitest-dasturlash",
    updatedAt: new Date().toISOString(),
  };
}

function sanitizePublicUser(u: StoredUser) {
  const safe = sanitizeUser(u) as any;
  delete safe.email;
  delete safe.phone;
  delete safe.faceIdDataUrl;
  delete safe.faceIdEnabled;
  delete safe.emailVerified;
  delete safe.twoFactorEnabled;
  delete safe.twoFactorMethods;
  delete safe.twoFactorHasPin8;
  delete safe.twoFactorBackupCodesRemaining;
  delete safe.savedNotes;
  delete safe.studyNotes;
  delete safe.claimedMissions;
  delete safe.claimedRewards;
  return safe;
}

function getDefaultMediaItems(): StoredMediaItem[] {
  return [
    {
      id: "media_video_1",
      title: "KITEST Rasmiy Kirish & Dars Videosi",
      type: "video",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      category: "entrance_video",
      description: "Bosh sahifadagi kirish va tanishtiruv videosi",
      createdAt: new Date().toISOString(),
    },
    {
      id: "media_banner_1",
      title: "Respublika Olimpiada Bosh Banneri",
      type: "image",
      url: "/assets/aistudio/Document_18_1_d651c584.jpg",
      category: "banner",
      description: "CHSB va Fan Olimpiadasi bosh banner rasmi",
      createdAt: new Date().toISOString(),
    },
    {
      id: "media_banner_2",
      title: "Interaktiv Quiz & Ta'lim Sxemasi",
      type: "image",
      url: "/assets/aistudio/Document_18_2_0b71b289.jpg",
      category: "showcase",
      description: "O'quvchi va ustoz interaktiv aloqa arxitekturasi",
      createdAt: new Date().toISOString(),
    },
    {
      id: "media_banner_3",
      title: "Dasturlash Poligoni & IDE Banneri",
      type: "image",
      url: "/assets/aistudio/Document_18_3_2dc70583.jpg",
      category: "olympiad",
      description: "Python, C++ va Algoritmlar bo'yicha ko'rgazma",
      createdAt: new Date().toISOString(),
    },
  ];
}

function getDefaultNotifications(): StoredPlatformNotification[] {
  return [
    {
      id: "notif_def_1",
      title: "🏆 CHSB & Fan Olimpiadasi Ochildi",
      text: "5-11 sinf o'quvchilari uchun yangi masalalar bosqichi yuklandi. Eng yuqori ball to'plaganlarga Oltin sertifikat beriladi!",
      icon: "🏆",
      tab: "contests",
      createdAt: new Date().toISOString(),
      readBy: [],
    },
    {
      id: "notif_def_2",
      title: "🛍️ Yangi Do'kon & Bozor Ishga Tushdi",
      text: "Endi to'plangan ballaringiz evaziga sertifikatlar, yulduz unvonlari va Kiteshot qurollarini xarid qilishingiz mumkin!",
      icon: "🛍️",
      tab: "shop",
      createdAt: new Date().toISOString(),
      readBy: [],
    },
    {
      id: "notif_def_3",
      title: "🧑‍🏫 Google Raqamli Ustoz O'yini",
      text: "Interaktiv dasturlash, algoritm va AI vazifalarini yechib darajalarni oshiring va yangi unvonlar oling!",
      icon: "🧑‍🏫",
      tab: "raqamli_ustoz",
      createdAt: new Date().toISOString(),
      readBy: [],
    },
    {
      id: "notif_def_4",
      title: "🎮 Kiteshot 3D: Yangi 3D Portal & +3 Ball",
      text: "3D Portal orqali jang maydoniga kiring. G'olib bo'lsangiz +3 ta ball, boshqa o'rinlarga +1 ball beriladi!",
      icon: "🎮",
      tab: "gameball",
      createdAt: new Date().toISOString(),
      readBy: [],
    },
  ];
}

function getDefaultStoreShopItems(): StoredStoreShopItem[] {
  return [
    {
      id: "shop_star_blue",
      title: "💙⭐ Ko'k Yulduz — Noob Darajasi",
      description: "Profil tepasida Ko'k Yulduz va 'Noob' unvoni. Boshlang'ich daraja (1x Ball).",
      category: "star_rank",
      starColor: "blue",
      rankTitle: "Noob",
      rankClassGrant: "D",
      scoreMultiplier: 1,
      costCoins: 15,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_star_green",
      title: "💚⭐ Yashil Yulduz — Amateur (2x Ball)",
      description: "Profil tepasida Yashil Yulduz va 'Amateur' unvoni. Yechilgan test va kurslardan 2x ko'p ball beriladi!",
      category: "star_rank",
      starColor: "green",
      rankTitle: "Amateur",
      rankClassGrant: "B",
      scoreMultiplier: 2,
      costCoins: 40,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_star_yellow",
      title: "💛⭐ Sariq Yulduz — Pro (3x Ball)",
      description: "Profil tepasida Oltin-Sariq Yulduz va 'Pro' unvoni. Barcha testlarda ballar 3x ko'paytirib beriladi!",
      category: "star_rank",
      starColor: "yellow",
      rankTitle: "Pro",
      rankClassGrant: "A",
      scoreMultiplier: 3,
      costCoins: 80,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_star_red",
      title: "❤️⭐ Qizil Yulduz — Expert (4x Ball)",
      description: "Profil tepasida Qizil Yulduz va 'Expert' unvoni. Test va kurslardan 4x barobar ko'p ball olasiz!",
      category: "star_rank",
      starColor: "red",
      rankTitle: "Expert",
      rankClassGrant: "S",
      scoreMultiplier: 4,
      costCoins: 140,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_star_purple",
      title: "💜⭐ Binafsha Yulduz — Legend (5x Ball)",
      description: "Eng oliy Binafsha Yulduz, 'Legend' (SSS) unvoni va 5x Ball Ko'paytirgich!",
      category: "star_rank",
      starColor: "purple",
      rankTitle: "Legend",
      rankClassGrant: "SSS",
      scoreMultiplier: 5,
      costCoins: 220,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_wheel_1",
      title: "🎡 Omad Barabani — 1 Marta Aylantirish",
      description: "Coins (Tanga) evaziga Omad Barabanini 1 marta aylantirish huquqini xarid qiling!",
      category: "wheel_spin",
      wheelSpinsGrant: 1,
      costCoins: 20,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_wheel_3",
      title: "🎡 Omad Barabani — 3 Marta Aylantirish Paketi",
      description: "Omad Barabanini 3 marta ketma-ket aylantirish va katta sovrinlar yutish imkoniyati!",
      category: "wheel_spin",
      wheelSpinsGrant: 3,
      costCoins: 50,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "shop_coins_50",
      title: "🪙 +50 Coins (Tanga) Xarid Qilish",
      description: "To'plagan 30 Balingiz evaziga 50 ta Oltin Tanga (Coins) oling va Yulduz sotib oling!",
      category: "coins_pack",
      coinsGrant: 50,
      costCoins: 0,
      costPoints: 30,
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
  ];
}

function getDefaultBooks(): StoredBook3DItem[] {
  return [
    {
      id: "book_3d_math_1",
      slug: "matematika-va-olimpiada-oltin-formulalari-math1",
      title: "Matematika va Olimpiada Oltin Formulalari",
      subject: "Matematika",
      authorName: "Behruz Jumaqulov",
      authorEmail: ADMIN_EMAIL,
      coverColor: "from-sky-600 via-indigo-700 to-slate-900",
      coverSubtitle: "CHSB VA OLIMPIADA MAXSUS 3D QO'LLANMA",
      description: "Algebra, Geometriya, Trigonometriya va Kombinatorika bo'yicha eng muhim formulalar va yechim usullari 3D kitob shaklida.",
      viewsCount: 48,
      likesUserIds: [],
      isPublic: true,
      createdAt: new Date().toISOString(),
      pages: [
        {
          pageNumber: 1,
          title: "1-Bob: Qisqa Ko'paytirish va Kvadrat Tenglamalar",
          content: "Olimpiada va CHSB imtihonlarida algebraik ifodalarni soddalashtirish eng ko'p uchraydigan mavzulardan biridir. Vyet teoremasi orqali ildizlar yig'indisi va ko'paytmasini bir zumda topish mumkin.",
          formulaOrHighlight: "(a + b)² = a² + 2ab + b²\n(a³ + b³) = (a + b)(a² - ab + b²)\nx₁ + x₂ = -b/a,   x₁ · x₂ = c/a",
        },
        {
          pageNumber: 2,
          title: "2-Bob: Arifmetik va Geometrik Progressiyalar",
          content: "Ketma-ketliklar yig'indisini topish masalalari: Gauss usuli yordamida 1 dan n gacha bo'lgan sonlar yig'indisi hamda cheksiz kamayuvchi geometrik progressiya.",
          formulaOrHighlight: "Sₙ = (a₁ + aₙ) · n / 2\nbₙ = b₁ · qⁿ⁻¹\nS = b₁ / (1 - q)  (|q| < 1)",
        },
        {
          pageNumber: 3,
          title: "3-Bob: Planimetriya va Uchburchaklar",
          content: "Ixtiyoriy uchburchak yuzasini Geron formulasi, ichki va tashqi chizilgan aylanalar radiuslari orqali hisoblash qoidalari.",
          formulaOrHighlight: "S = √(p(p-a)(p-b)(p-c))\nR = abc / (4S),   r = S / p\nc² = a² + b² - 2ab·cos(γ)",
        },
        {
          pageNumber: 4,
          title: "4-Bob: Kombinatorika va Ehtimollar Nazariyasi",
          content: "O'rinlashtirish, o'rin almashtirish va guruhlash (kombinatsiya) formulalari olimpiada masalalarining kalitidir.",
          formulaOrHighlight: "Pₙ = n!\nC(n, k) = n! / (k! · (n - k)!)\nP(A) = m / n",
        },
      ],
    },
    {
      id: "book_3d_it_2",
      slug: "python-cpp-va-algoritmlar-3d-ensiklopediyasi-it2",
      title: "Python, C++ va Algoritmlar 3D Ensiklopediyasi",
      subject: "Informatika va Algoritmlar",
      authorName: "Behruz Jumaqulov",
      authorEmail: ADMIN_EMAIL,
      coverColor: "from-emerald-600 via-teal-700 to-slate-900",
      coverSubtitle: "KITEST VA ICPC DASTURCHILARI UCHUN",
      description: "Tezkor qidiruv, Dinamik dasturlash, Graflar nazariyasi va murakkablikni baholash (Big-O) bo'yicha 3D kitob.",
      viewsCount: 62,
      likesUserIds: [],
      isPublic: true,
      createdAt: new Date().toISOString(),
      pages: [
        {
          pageNumber: 1,
          title: "1-Bob: Algoritmik Murakkablik va Binary Search",
          content: "Saralangan massiv ichidan elementni O(log N) vaqtda topish usuli — Ikkilik qidiruv (Binary Search). 1 000 000 ta element ichidan atigi 20 ta amalda javob topiladi!",
          formulaOrHighlight: "low, high = 0, len(arr) - 1\nwhile low <= high:\n    mid = (low + high) // 2",
        },
        {
          pageNumber: 2,
          title: "2-Bob: Dinamik Dasturlash (DP) Asoslari",
          content: "Katta masalani kichik qismlarga bo'lib, natijalarni keshda (memoization) saqlash orqali eksponensial vaqtni chiziqli O(N) vaqtga tushirish sirlari.",
          formulaOrHighlight: "dp[i] = min(dp[i-1] + cost[1], dp[i-2] + cost[2])\nFibonacci: F(n) = F(n-1) + F(n-2)",
        },
        {
          pageNumber: 3,
          title: "3-Bob: Graflar — BFS va Dijkstra Algoritmi",
          content: "Eng qisqa yo'lni topish: vaznsiz graflarda kenglik bo'yicha qidiruv (BFS), musbat vaznli graflarda esa Dijkstra algoritmi qo'llaniladi.",
          formulaOrHighlight: "dist[v] = min(dist[v], dist[u] + weight(u, v))\nMurakkablik: O((V + E) log V)",
        },
      ],
    },
    {
      id: "book_3d_phys_3",
      slug: "fizika-qonunlari-va-laboratoriya-siri-phys3",
      title: "Fizika Qonunlari va Laboratoriya Siri",
      subject: "Fizika",
      authorName: "Behruz Jumaqulov",
      authorEmail: ADMIN_EMAIL,
      coverColor: "from-amber-600 via-orange-700 to-slate-900",
      coverSubtitle: "MEXANIKA · ELEKTRODINAMIKA · KVANT FIZIKASI",
      description: "Nyuton qonunlari, energiyaning saqlanish qonuni, Om qonuni va optika bo'yicha interaktiv 3D kitob.",
      viewsCount: 35,
      likesUserIds: [],
      isPublic: true,
      createdAt: new Date().toISOString(),
      pages: [
        {
          pageNumber: 1,
          title: "1-Bob: Kinematika va Nyuton Qonunlari",
          content: "Jismning harakat tenglamalari, tezlanish va kuchlar muvozanati. Har qanday mexanik tizimni yechishning asosi.",
          formulaOrHighlight: "F = m · a\nS = v₀t + (a·t²) / 2\nE_k = (m·v²) / 2,   E_p = m·g·h",
        },
        {
          pageNumber: 2,
          title: "2-Bob: Elektr Toki va Zanjir uchun Om Qonuni",
          content: "O'tkazgichdagi tok kuchi, kuchlanish va qarshilik orasidagi bog'lanish hamda Joul-Lens issiqlik miqdori qonuni.",
          formulaOrHighlight: "I = U / R\nP = I · U = I² · R\nQ = I² · R · t",
        },
      ],
    },
  ];
}

function getDefaultStoreCertificates(): StoredStoreCertificate[] {
  return [
    {
      id: "scert_bronze_20",
      title: "KITEST Bilimdonlari — Bronza Faxriy Sertifikati",
      subject: "Umumiy Fanlar va Mantiq",
      description:
        "20 ball to'plagan yoki testni 100% yechgan faol ishtirokchilar uchun maxsus muhrlangan KITEST sertifikati.",
      requiredPoints: 20,
      imageUrl: "",
      badgeText: "BRONZA DARAJA · 20 BALL",
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "scert_silver_50",
      title: "CHSB va Intellektual Olimpiada — Kumush Sertifikati",
      subject: "Matematika, Fizika va Informatika",
      description:
        "50 ball yig'gan ishtirokchilar uchun maxsus tantanali taqdimot bilan topshiriladigan rasmiy Kumush Sertifikat.",
      requiredPoints: 50,
      imageUrl: "",
      badgeText: "KUMUSH DARAJA · 50 BALL",
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "scert_gold_100",
      title: "KITEST Respublika Chempioni — Oltin Sertifikati",
      subject: "Respublika Fan Olimpiadasi",
      description:
        "100 ballga yetgan eng kuchli bilimdonlar uchun Oltin Darajali Rasmiy KITEST Diplomi va Sertifikati.",
      requiredPoints: 100,
      imageUrl: "",
      badgeText: "OLTIN DARAJA · 100 BALL",
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
    {
      id: "scert_diamond_200",
      title: "Dunyo Yoshlar Qo'lida — Grossmeyster Olmos Sertifikati",
      subject: "Oliy Darajadagi Akademik Unvon",
      description:
        "200 ball to'plagan mutlaq yetakchilar uchun Bosh Admin imzosi bilan tasdiqlangan Olmos Sertifikat.",
      requiredPoints: 200,
      imageUrl: "",
      badgeText: "OLMOS DARAJA · 200 BALL",
      createdBy: "Behruz Jumaqulov (Bosh Admin)",
      createdAt: new Date().toISOString(),
    },
  ];
}

function getDefaultTeamMembers(): StoredTeamMember[] {
  return [
    {
      id: "team_founder_behruz",
      name: "Jumaqulov Behruz",
      username: "behruz_founder",
      roleTitle: "KITEST Asoschisi, Bosh Dasturchi va Bosh Admin",
      badge: "👑 LOYIHA ASOSCHISI & YARATUVCHI",
      bio: "KITEST milliy intellektual CHSB, Olimpiada va Sun'iy Intellekt platformasi muallifi hamda bosh arxitektori. Maqsadimiz — yoshlar bilimini zamonaviy va adolatli baholash.",
      email: ADMIN_EMAIL,
      telegram: "@behruz_kitest",
      youtubeUrl: "https://www.youtube.com/@FC_UZB-67b",
      avatarUrl: "",
      skills: [
        "Platforma Arxitekturasi",
        "CHSB va Olimpiada Tizimi",
        "Sun'iy Intellekt Integratsiyasi",
        "Full-Stack Dasturlash",
      ],
      isFounder: true,
      order: 1,
    },
  ];
}

function getDefaultCourses(): StoredCourse[] {
  const now = new Date().toISOString();
  return [
    {
      id: "crs_python_alg_1",
      title: "Python va Algoritmlar: Noldan Olimpiadagacha",
      subject: "Informatika",
      description:
        "O'zgaruvchilar, sikllar, funksiyalar, massivlar va ikkilik qidiruv algoritmlarini amaliy misollar bilan o'rganing.",
      authorId: "admin",
      authorName: "Behruz Jumaqulov",
      authorEmail: ADMIN_EMAIL,
      lessons: [
        {
          id: "les_py_1",
          partNumber: 1,
          title: "1-dars: Kirish, O'zgaruvchilar va Mantiqiy Operatorlar",
          videoUrl: "https://www.youtube.com/embed/kqtD5dpn9C8",
          videoSizePreset: "lg",
          aspectRatio: "16:9",
          authorMessage: "Darsni ko'rib bo'lgach pastdagi test orqali bilimingizni tekshiring!",
        },
        {
          id: "les_py_2",
          partNumber: 2,
          title: "2-dars: Ro'yxatlar (List) va Ikkilik Qidiruv",
          videoUrl: "https://www.youtube.com/embed/rfscVS0vtbw",
          videoSizePreset: "lg",
          aspectRatio: "16:9",
          authorMessage: "O(log N) murakkablikdagi Binary Search masalalarini yechib ko'ring.",
        },
      ],
      comments: [],
      enrolledUserIds: [],
      pendingEnrollmentUserIds: [],
      viewsCount: 124,
      createdAt: now,
    },
    {
      id: "crs_math_chsb_2",
      title: "CHSB va DTM Matematika: Tezkor Yechish Usullari",
      subject: "Matematika",
      description:
        "Kvadrat tenglamalar, funksiyalar, geometriya va mantiqiy testlarni qisqa vaqtda aniq yechish metodikasi.",
      authorId: "admin",
      authorName: "Behruz Jumaqulov",
      authorEmail: ADMIN_EMAIL,
      lessons: [
        {
          id: "les_math_1",
          partNumber: 1,
          title: "1-dars: Algebraik ifodalar va qisqa ko'paytirish formulalari",
          videoUrl: "https://www.youtube.com/embed/WUvTyaaNkzM",
          videoSizePreset: "lg",
          aspectRatio: "16:9",
          authorMessage: "Har bir formulani daftaringizga yozib misollarda qo'llang.",
        },
      ],
      comments: [],
      enrolledUserIds: [],
      pendingEnrollmentUserIds: [],
      viewsCount: 98,
      createdAt: now,
    },
  ];
}

function getInitialEmptyDb(): PlatformDatabase {
  return {
    users: [],
    creatorEmails: [ADMIN_EMAIL],
    tests: [],
    submissions: [],
    contests: [],
    courses: getDefaultCourses(),
    messages: [],
    chatGroups: [],
    storeCertificates: getDefaultStoreCertificates(),
    storeShopItems: getDefaultStoreShopItems(),
    books: getDefaultBooks(),
    wheelConfig: {
      globalEnabled: false,
      segments: [...DEFAULT_SERVER_WHEEL_SEGMENTS],
      recentSpins: [],
    },
    securityConfig: {
      screenshotProtectionEnabled: true,
      updatedAt: new Date().toISOString(),
    },
    studyPlans: [],
    algorithms: [],
    classrooms: [],
    blogs: [],
    teamMembers: getDefaultTeamMembers(),
    codingConfig: getDefaultCodingConfig(),
    mediaItems: getDefaultMediaItems(),
    publishedAiApps: [],
  };
}

let db: PlatformDatabase = getInitialEmptyDb();

function loadDb() {
  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      const rawUsers: StoredUser[] = Array.isArray(parsed.users)
        ? parsed.users.filter(
            (u: any) =>
              u &&
              !String(u.id || "").startsWith("incognito_") &&
              String(u.username || "").toLowerCase() !== "inkognito_rejim" &&
              !u.isIncognito
          )
        : [];

      const cleanedDuplicateFaces =
        rawUsers.length !== (Array.isArray(parsed.users) ? parsed.users.length : 0);

      db = {
        users: rawUsers,
        creatorEmails: Array.isArray(parsed.creatorEmails)
          ? Array.from(new Set([ADMIN_EMAIL, ...parsed.creatorEmails.map((e: string) => e.toLowerCase())]))
          : [ADMIN_EMAIL],
        tests: Array.isArray(parsed.tests) ? parsed.tests : [],
        submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
        contests: Array.isArray(parsed.contests) ? parsed.contests : [],
        courses: Array.isArray(parsed.courses) ? parsed.courses : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        chatGroups: Array.isArray(parsed.chatGroups) ? parsed.chatGroups : [],
        storeCertificates:
          Array.isArray(parsed.storeCertificates) && parsed.storeCertificates.length > 0
            ? parsed.storeCertificates
            : getDefaultStoreCertificates(),
        storeShopItems:
          Array.isArray(parsed.storeShopItems) && parsed.storeShopItems.length > 0
            ? parsed.storeShopItems
            : getDefaultStoreShopItems(),
        books:
          Array.isArray(parsed.books) && parsed.books.length > 0
            ? parsed.books
            : getDefaultBooks(),
        wheelConfig:
          parsed.wheelConfig && typeof parsed.wheelConfig === "object"
            ? {
                globalEnabled: Boolean(parsed.wheelConfig.globalEnabled),
                segments:
                  Array.isArray(parsed.wheelConfig.segments) &&
                  parsed.wheelConfig.segments.length === 8
                    ? parsed.wheelConfig.segments
                    : [...DEFAULT_SERVER_WHEEL_SEGMENTS],
                recentSpins: Array.isArray(parsed.wheelConfig.recentSpins)
                  ? parsed.wheelConfig.recentSpins.slice(0, 50)
                  : [],
              }
            : {
                globalEnabled: false,
                segments: [...DEFAULT_SERVER_WHEEL_SEGMENTS],
                recentSpins: [],
              },
        securityConfig:
          parsed.securityConfig && typeof parsed.securityConfig === "object"
            ? {
                screenshotProtectionEnabled:
                  parsed.securityConfig.screenshotProtectionEnabled !== undefined
                    ? Boolean(parsed.securityConfig.screenshotProtectionEnabled)
                    : true,
                updatedAt: parsed.securityConfig.updatedAt || new Date().toISOString(),
              }
            : {
                screenshotProtectionEnabled: true,
                updatedAt: new Date().toISOString(),
              },
        studyPlans: Array.isArray(parsed.studyPlans) ? parsed.studyPlans : [],
        algorithms: Array.isArray(parsed.algorithms) ? parsed.algorithms : [],
        classrooms: Array.isArray(parsed.classrooms) ? parsed.classrooms : [],
        blogs: Array.isArray(parsed.blogs) ? parsed.blogs : [],
        teamMembers:
          Array.isArray(parsed.teamMembers) && parsed.teamMembers.length > 0
            ? parsed.teamMembers
            : getDefaultTeamMembers(),
        announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [
          {
            id: 'ann_init_1',
            title: '🏆 Respublika CHSB & Matematika Fan Olimpiadasi Boshlandi!',
            category: 'olimpiada',
            categoryLabel: 'Fan Olimpiadasi',
            emoji: '🏆',
            date: '24-Oktyabr, 2026',
            isPinned: true,
            content: 'Barcha 5-11 sinf o‘quvchilari va abituriyentlar uchun yangi bosqich masalalari ochildi. Eng yuqori ball to‘plagan 3 kishiga rasmiy Oltin sertifikat va sovg‘alar taqdim etiladi.',
            targetTab: 'contests',
          },
          {
            id: 'ann_init_2',
            title: '🚀 Kiteshot 3D Real-Time Duel & Yangi Harakat Mexanikasi',
            category: 'coding',
            categoryLabel: 'Kiteshot 3D',
            emoji: '🎮',
            date: '23-Oktyabr, 2026',
            isPinned: true,
            content: 'Roblox Hypershot uslubidagi harakatlar, raqiblarning lazer bilan otishi, o‘lganda qayta paydo bo‘lish (respawn) va himoya qalqoni tizimi ishga tushirildi! 1-o‘rin egalariga 3 ta ball beriladi.',
            targetTab: 'gameball',
          },
          {
            id: 'ann_init_3',
            title: '🤖 KitestAI Pro: Ultra-Tezkor Intellektual Neyrotizim Ishga Tushdi!',
            category: 'yangilik',
            categoryLabel: 'KitestAI Pro',
            emoji: '⚡',
            date: 'Bugun',
            isPinned: true,
            content: 'Matematika, Fizika, Dasturlash va barcha fan savollariga ultra-tezkor va xotirali rejimda 100% mukammal javob beruvchi yangi intellektual assistent tayyor!',
            targetTab: 'gemini_ai',
          },
          {
            id: 'ann_init_4',
            title: '✈️ KitestGram: Telegram Dek Haqiqiy Onlayn Muloqot',
            category: 'yangilik',
            categoryLabel: 'KitestGram',
            emoji: '✈️',
            date: 'Bugun',
            isPinned: true,
            content: 'Telegram ko‘rinishidagi xabarlar, kanallar, guruhlar, ovozli xabarlar va jonli emotsiyalar bilan real vaqtda yozishing!',
            targetTab: 'kitestgram',
          },
        ],
        notifications: Array.isArray(parsed.notifications) && parsed.notifications.length > 0
          ? parsed.notifications
          : getDefaultNotifications(),
        topEntranceVideoUrl: parsed.topEntranceVideoUrl || 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        codingConfig:
          parsed.codingConfig && typeof parsed.codingConfig === "object"
            ? parsed.codingConfig
            : getDefaultCodingConfig(),
        mediaItems:
          Array.isArray(parsed.mediaItems) && parsed.mediaItems.length > 0
            ? parsed.mediaItems
            : getDefaultMediaItems(),
        publishedAiApps: Array.isArray(parsed.publishedAiApps) ? parsed.publishedAiApps : [],
      };
      if (cleanedDuplicateFaces) {
        saveDb();
      }
    } else if (fs.existsSync(DB_BACKUP_PATH)) {
      console.log("Loading from backup database file:", DB_BACKUP_PATH);
      const rawBackup = fs.readFileSync(DB_BACKUP_PATH, "utf-8");
      db = JSON.parse(rawBackup);
      if (!Array.isArray(db.notifications)) db.notifications = getDefaultNotifications();
      if (!Array.isArray(db.publishedAiApps)) db.publishedAiApps = [];
      saveDb();
    } else {
      db = getInitialEmptyDb();
      db.notifications = getDefaultNotifications();
      saveDb();
    }
  } catch (err) {
    console.error("Failed to load DB from primary file, attempting backup:", err);
    try {
      if (fs.existsSync(DB_BACKUP_PATH)) {
        const rawBackup = fs.readFileSync(DB_BACKUP_PATH, "utf-8");
        db = JSON.parse(rawBackup);
        if (!Array.isArray(db.publishedAiApps)) db.publishedAiApps = [];
        saveDb();
        return;
      }
    } catch (bErr) {
      console.error("Backup also failed, initializing empty DB:", bErr);
    }
    db = getInitialEmptyDb();
  }
}

let sqlHydrationCompleted = false;
let sqlHydrationRetryTimer: NodeJS.Timeout | null = null;
let lastSqlUserSyncAt = 0;
let sqlUserSyncInFlight: Promise<boolean> | null = null;
const recentlyDeletedUserKeys = new Map<string, number>();

function markUserRecentlyDeleted(id?: string, email?: string) {
  const expiresAt = Date.now() + 90_000;
  if (id) recentlyDeletedUserKeys.set(`id:${String(id).trim()}`, expiresAt);
  if (email) recentlyDeletedUserKeys.set(`em:${String(email).trim().toLowerCase()}`, expiresAt);
}

function isUserRecentlyDeleted(id?: string, email?: string): boolean {
  const now = Date.now();
  for (const [k, exp] of recentlyDeletedUserKeys.entries()) {
    if (exp <= now) recentlyDeletedUserKeys.delete(k);
  }
  if (id && recentlyDeletedUserKeys.has(`id:${String(id).trim()}`)) return true;
  if (email && recentlyDeletedUserKeys.has(`em:${String(email).trim().toLowerCase()}`)) return true;
  return false;
}

function mergeSingleUserIntoDb(incoming: any): boolean {
  if (!incoming || !incoming.id || incoming.isIncognito || String(incoming.id).startsWith("incognito_")) {
    return false;
  }
  const incEmail = String(incoming.email || "").trim().toLowerCase();
  if (isUserRecentlyDeleted(incoming.id, incEmail)) return false;

  const idx = db.users.findIndex(
    (lu) => lu.id === incoming.id || (incEmail && lu.email.toLowerCase() === incEmail)
  );
  if (idx === -1) {
    db.users.push(incoming);
    return true;
  }
  const cur = db.users[idx];
  const suTime = new Date((incoming as any).updatedAt || incoming.createdAt || 0).getTime();
  const curTime = new Date((cur as any).updatedAt || cur.createdAt || 0).getTime();
  const preferIncoming =
    suTime > curTime ||
    (suTime === curTime && (incoming.totalScore || 0) >= (cur.totalScore || 0));
  const merged = preferIncoming ? { ...cur, ...incoming } : { ...incoming, ...cur };
  // Keep canonical non-usr_admin uid stable for existing account
  if (cur.id === "aCJScfpPDoSagiZzL5q16A61nTH2" || incoming.id === "aCJScfpPDoSagiZzL5q16A61nTH2") {
    merged.id = "aCJScfpPDoSagiZzL5q16A61nTH2";
  }
  merged.totalScore = Math.max(cur.totalScore || 0, incoming.totalScore || 0);
  merged.solvedCount = Math.max(cur.solvedCount || 0, incoming.solvedCount || 0);
  merged.solvedTestsCount = Math.max(cur.solvedTestsCount || 0, incoming.solvedTestsCount || 0);
  merged.codingScore = Math.max(cur.codingScore || 0, incoming.codingScore || 0);
  merged.solvedCodingCount = Math.max(cur.solvedCodingCount || 0, incoming.solvedCodingCount || 0);
  if (!merged.password) merged.password = cur.password || incoming.password;
  if (!(merged as any).faceDescriptor || (Array.isArray((merged as any).faceDescriptor) && (merged as any).faceDescriptor.length < 64)) {
    (merged as any).faceDescriptor = (cur as any).faceDescriptor || (incoming as any).faceDescriptor;
    (merged as any).faceDescriptorVersion = (cur as any).faceDescriptorVersion || (incoming as any).faceDescriptorVersion;
  }
  if (!(merged as any).faceDescriptors) {
    (merged as any).faceDescriptors = (cur as any).faceDescriptors || (incoming as any).faceDescriptors;
  }
  if (!(merged as any).faceIdDataUrl && ((cur as any).faceIdDataUrl || (incoming as any).faceIdDataUrl)) {
    (merged as any).faceIdDataUrl = (cur as any).faceIdDataUrl || (incoming as any).faceIdDataUrl;
  }
  if ((cur as any).faceIdEnabled || (incoming as any).faceIdEnabled) {
    (merged as any).faceIdEnabled = true;
  }
  db.users[idx] = merged;
  return preferIncoming;
}

async function syncUsersFromSqlIfNeeded(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && now - lastSqlUserSyncAt < 3_000) return false;
  if (sqlUserSyncInFlight) return sqlUserSyncInFlight;
  sqlUserSyncInFlight = (async () => {
    try {
      const res = await loadAllUserSnapshotsFromSqlResult();
      if (!res.ok) return false;
      lastSqlUserSyncAt = Date.now();
      let changed = false;
      for (const su of res.users) {
        if (mergeSingleUserIntoDb(su)) changed = true;
      }
      if (changed) {
        recalculateRanksAndRoles();
      }
      return changed;
    } catch (err) {
      console.warn("[SQL User Sync] warning:", (err as any)?.message || err);
      return false;
    } finally {
      sqlUserSyncInFlight = null;
    }
  })();
  return sqlUserSyncInFlight;
}

function saveDb(immediateSql = false) {
  try {
    const serialized = JSON.stringify(db, null, 2);
    const tempPath = `${DB_FILE_PATH}.tmp`;
    fs.writeFileSync(tempPath, serialized, "utf-8");
    fs.renameSync(tempPath, DB_FILE_PATH);
    fs.writeFileSync(DB_BACKUP_PATH, serialized, "utf-8");
    // CRITICAL: Never overwrite Cloud SQL snapshot with stale container disk JSON before SQL hydration succeeds!
    if (sqlHydrationCompleted) {
      if (immediateSql) {
        void flushPlatformSnapshotToSql(serialized);
      } else {
        schedulePlatformSnapshotToSql(serialized);
      }
    }
  } catch (err) {
    console.error("Failed to save DB atomically:", err);
    try {
      const serialized = JSON.stringify(db, null, 2);
      fs.writeFileSync(DB_FILE_PATH, serialized, "utf-8");
      if (sqlHydrationCompleted) {
        if (immediateSql) {
          void flushPlatformSnapshotToSql(serialized);
        } else {
          schedulePlatformSnapshotToSql(serialized);
        }
      }
    } catch (fallbackErr) {
      console.error("Fallback DB save failed:", fallbackErr);
    }
  }
}

async function saveDbAsync(): Promise<boolean> {
  saveDb(false);
  if (!sqlHydrationCompleted) {
    return false;
  }
  try {
    const serialized = JSON.stringify(db, null, 2);
    return await flushPlatformSnapshotToSql(serialized);
  } catch (err) {
    console.warn("saveDbAsync SQL flush warning:", err);
    return false;
  }
}

loadDb();

async function hydrateDbFromSqlSnapshotIfNeeded() {
  try {
    // 1. Load main snapshot and merge newer/missing entities so restarts NEVER wipe new records or edits
    const snapRes = await loadPlatformSnapshotFromSql();
    const rawSnapshot = snapRes.payload;
    if (rawSnapshot) {
      const parsed = JSON.parse(rawSnapshot);
      if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.users)) {
          for (const su of parsed.users) {
            mergeSingleUserIntoDb(su);
          }
        }
        const mergeById = <T extends { id: string }>(localArr: T[], snapArr: T[]) => {
          if (!Array.isArray(snapArr)) return;
          for (const item of snapArr) {
            if (item && item.id && !localArr.some((x) => x.id === item.id)) {
              localArr.push(item);
            }
          }
        };
        mergeById(db.tests, parsed.tests);
        mergeById(db.submissions, parsed.submissions);
        mergeById(db.contests, parsed.contests);
        mergeById(db.courses, parsed.courses);
        mergeById(db.books, parsed.books);
        mergeById(db.messages, parsed.messages);
        mergeById(db.chatGroups, parsed.chatGroups);
        mergeById(db.studyPlans, parsed.studyPlans);
        mergeById(db.algorithms, parsed.algorithms);
        mergeById(db.classrooms, parsed.classrooms);
        mergeById(db.blogs, parsed.blogs);
      }
    }

    // 2. Union-merge dedicated Cloud SQL users (profile_json)
    const sqlUsersRes = await loadAllUserSnapshotsFromSqlResult();
    if (sqlUsersRes.ok) {
      lastSqlUserSyncAt = Date.now();
      for (const su of sqlUsersRes.users) {
        mergeSingleUserIntoDb(su);
      }
    }

    // Mark hydration complete ONLY when at least one authoritative SQL read succeeded
    if (!snapRes.ok && !sqlUsersRes.ok) {
      console.warn("[Cloud SQL Hydration] SQL unreachable at boot — will retry without overwriting snapshot.");
      if (!sqlHydrationRetryTimer) {
        sqlHydrationRetryTimer = setTimeout(() => {
          sqlHydrationRetryTimer = null;
          void hydrateDbFromSqlSnapshotIfNeeded();
        }, 5000);
      }
      return;
    }

    sqlHydrationCompleted = true;

    // Persist any local-only non-incognito users up to Cloud SQL sequentially (avoids collision races)
    for (const lu of db.users) {
      if (!lu.isIncognito && !String(lu.id).startsWith("incognito_")) {
        const existsInSql = sqlUsersRes.users.some(
          (su) => su.id === lu.id || (lu.email && String(su.email || "").toLowerCase() === lu.email.toLowerCase())
        );
        if (!existsInSql) {
          await upsertUserSnapshotToSql(lu);
        }
      }
    }

    // 3. Union-merge dedicated Cloud SQL 3D books + guarantee slugs
    const sqlBooks = await loadAllBooks3dFromSql();
    for (const sb of sqlBooks) {
      if (!db.books.some((lb) => lb.id === sb.id)) {
        db.books.unshift(sb);
      }
    }
    for (const lb of db.books) {
      if (!lb.slug) {
        lb.slug = makeBookSlug(lb.title, lb.id);
      }
      if (lb.isPublic === undefined) {
        lb.isPublic = true;
      }
      void upsertBook3dToSql(lb);
    }

    // 4. Union-merge dedicated Cloud SQL video courses
    const sqlCourses = await loadAllVideoCoursesFromSql();
    for (const sc of sqlCourses) {
      if (!db.courses.some((lc) => lc.id === sc.id)) {
        db.courses.unshift(sc);
      }
    }
    if (db.courses.length === 0) {
      db.courses = getDefaultCourses();
    }
    for (const lc of db.courses) {
      void upsertVideoCourseToSql(lc);
    }

    // 5. Union-merge dedicated Cloud SQL KitestGram messages
    const sqlMsgs = await loadRecentKitestgramMessagesFromSql(300);
    for (const sm of sqlMsgs) {
      if (!db.messages.some((lm) => lm.id === sm.id)) {
        db.messages.push(sm);
      }
    }
    db.messages.sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
    if (db.messages.length > 500) db.messages = db.messages.slice(-500);
    for (const lm of db.messages.slice(-60)) {
      void upsertKitestgramMessageToSql(lm);
    }

    // 6. Hydrate published AI apps from PostgreSQL
    const sqlApps = await sqlDb.select().from(sqlPublishedAiApps);
    if (Array.isArray(sqlApps) && sqlApps.length > 0) {
      if (!Array.isArray(db.publishedAiApps)) db.publishedAiApps = [];
      for (const row of sqlApps) {
        if (!db.publishedAiApps.some((a) => a.slug === row.slug)) {
          db.publishedAiApps.push({
            id: `app_sql_${row.id}`,
            slug: row.slug,
            title: row.title,
            description: row.description || "",
            mode: (["app", "video", "presentation", "game", "code", "text"].includes(row.language) ? row.language : "app") as any,
            prompt: "",
            htmlCode: row.htmlContent,
            authorId: row.authorId,
            authorName: row.authorName,
            viewsCount: row.views || 0,
            likesUserIds: [],
            createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
            updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
          });
        }
      }
    }

    // 7. Union-merge dedicated Cloud SQL tests, submissions & notifications
    const sqlTests = await loadAllPlatformTestsFromSql();
    for (const st of sqlTests) {
      const idx = db.tests.findIndex((lt) => lt.id === st.id);
      if (idx === -1) {
        db.tests.push(st);
      } else {
        const curTest = db.tests[idx];
        const stTime = new Date((st as any).updatedAt || st.createdAt || 0).getTime();
        const curTime = new Date((curTest as any).updatedAt || curTest.createdAt || 0).getTime();
        const mergedTest =
          stTime > curTime ||
          (stTime === curTime && (st.totalAttempts || 0) >= (curTest.totalAttempts || 0))
            ? { ...curTest, ...st }
            : { ...st, ...curTest };
        mergedTest.totalAttempts = Math.max(curTest.totalAttempts || 0, st.totalAttempts || 0);
        mergedTest.passedAttempts = Math.max(curTest.passedAttempts || 0, st.passedAttempts || 0);
        db.tests[idx] = mergedTest;
      }
    }
    db.tests.sort((a, b) => (a.numericId || 0) - (b.numericId || 0));
    for (const lt of db.tests) {
      void upsertPlatformTestToSql(lt);
    }

    const sqlSubs = await loadAllPlatformSubmissionsFromSql(1500);
    for (const ss of sqlSubs) {
      if (!db.submissions.some((ls) => ls.id === ss.id)) {
        db.submissions.push(ss);
      }
    }
    db.submissions.sort(
      (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
    );
    for (const ls of db.submissions.slice(0, 120)) {
      void upsertPlatformSubmissionToSql(ls);
    }

    const sqlNotifs = await loadRecentPlatformNotificationsFromSql(200);
    if (sqlNotifs.length > 0) {
      if (!Array.isArray(db.notifications)) db.notifications = [];
      for (const sn of sqlNotifs) {
        if (!db.notifications.some((ln) => ln.id === sn.id)) {
          db.notifications.push(sn);
        }
      }
      db.notifications.sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
      db.notifications = db.notifications.slice(0, 150);
    }

    // Rewrite any legacy /public/assets/ URLs in persisted media items so production dist/ serves them identically
    if (Array.isArray(db.mediaItems)) {
      for (const m of db.mediaItems) {
        if (m && typeof m.url === "string" && m.url.startsWith("/public/assets/")) {
          m.url = m.url.replace(/^\/public\/assets\//, "/assets/");
        }
      }
    }
    if (db.securityConfig && typeof db.securityConfig.bannerImageUrl === "string" && db.securityConfig.bannerImageUrl.startsWith("/public/assets/")) {
      db.securityConfig.bannerImageUrl = db.securityConfig.bannerImageUrl.replace(/^\/public\/assets\//, "/assets/");
    }

    recalculateRanksAndRoles();
    await saveDbAsync();
    console.log(
      `[Cloud SQL Hydration] Ready — users=${db.users.length}, tests=${db.tests.length}, subs=${db.submissions.length}, books=${db.books.length}, courses=${db.courses.length}, messages=${db.messages.length}`
    );

    const claimedSetting = await getSystemSetting<{ hash?: string }>("admin_passcode_claim", {});
    if (claimedSetting?.hash) {
      setClaimedAdminPasscodeHash(claimedSetting.hash);
    }
    const signingRow = await getSystemSetting<{ secret?: string }>("session_signing_secret", {});
    if (signingRow?.secret) {
      setPersistedSigningSecret(signingRow.secret);
    } else {
      const freshSecret = crypto.randomBytes(32).toString("hex");
      setPersistedSigningSecret(freshSecret);
      void setSystemSetting("session_signing_secret", { secret: freshSecret }, "system");
    }
    void purgeExpiredTrashRecords();
  } catch (err) {
    console.warn("[Snapshot] Startup Cloud SQL hydration skipped:", (err as any)?.message);
    if (!sqlHydrationCompleted && !sqlHydrationRetryTimer) {
      sqlHydrationRetryTimer = setTimeout(() => {
        sqlHydrationRetryTimer = null;
        void hydrateDbFromSqlSnapshotIfNeeded();
      }, 5000);
    }
  }
}
const hydrationPromise = hydrateDbFromSqlSnapshotIfNeeded();
app.use("/api", async (_req, _res, next) => {
  try {
    if (!sqlHydrationCompleted) {
      await Promise.race([
        hydrationPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 8000)),
      ]);
    }
  } catch {}
  next();
});
// Keep Cloud SQL users continuously union-synced across AI Studio preview & published internet instances
const bgSqlUserSyncTimer = setInterval(() => {
  if (sqlHydrationCompleted) {
    void syncUsersFromSqlIfNeeded(false);
  }
}, 15_000);
if (typeof bgSqlUserSyncTimer.unref === "function") bgSqlUserSyncTimer.unref();

function resolveOrSyncUser(
  req: express.Request,
  candidateId?: string,
  userSnapshot?: any
): StoredUser | null {
  const sessionUser = resolveSessionUser(req);
  if (sessionUser) return sessionUser;

  const idCandidates = [
    candidateId,
    String(req.headers["x-kitest-user-id"] || "").trim(),
    String(req.headers["x-user-id"] || "").trim(),
    userSnapshot?.id,
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);

  for (const cid of idCandidates) {
    const found = db.users.find((u) => u.id === cid);
    if (found) return found;
  }

  const emailCandidate = String(
    userSnapshot?.email || req.headers["x-user-email"] || ""
  )
    .trim()
    .toLowerCase();
  if (emailCandidate) {
    const byEmail = db.users.find((u) => u.email.toLowerCase() === emailCandidate);
    if (byEmail) return byEmail;
  }

  const usernameCandidate = String(userSnapshot?.username || "").trim().toLowerCase();
  if (usernameCandidate) {
    const byUsername = db.users.find((u) => u.username.toLowerCase() === usernameCandidate);
    if (byUsername) return byUsername;
  }

  if (
    userSnapshot &&
    typeof userSnapshot === "object" &&
    userSnapshot.id &&
    !userSnapshot.isIncognito &&
    !String(userSnapshot.id).startsWith("incognito_")
  ) {
    const emailNorm = String(
      userSnapshot.email || `${userSnapshot.id}@kitest.uz`
    )
      .trim()
      .toLowerCase();
    const isAdminEmail = emailNorm === ADMIN_EMAIL;
    const syncedUser: StoredUser = {
      id: String(userSnapshot.id),
      name: String(userSnapshot.name || "KITEST Foydalanuvchisi").trim(),
      username: String(userSnapshot.username || `user_${String(userSnapshot.id).slice(-5)}`).trim(),
      email: emailNorm,
      password: "",
      role: isAdminEmail ? "admin" : db.creatorEmails.includes(emailNorm) ? "creator" : "user",
      rating: Number(userSnapshot.rating) || 1200,
      ratingTitle: String(userSnapshot.ratingTitle || "Yangi a'zo"),
      solvedCount: Number(userSnapshot.solvedCount) || 0,
      submissionsCount: Number(userSnapshot.submissionsCount) || 0,
      totalScore: Number(userSnapshot.totalScore) || 0,
      coins: Number(userSnapshot.coins) ?? 100,
      stars: Number(userSnapshot.stars) ?? 0,
      starColor: (userSnapshot.starColor as any) || "none",
      starRankTitle: String(userSnapshot.starRankTitle || "Yangi Boshlovchi"),
      scoreMultiplier: Math.max(1, Number(userSnapshot.scoreMultiplier) || 1),
      rank: Number(userSnapshot.rank) || db.users.length + 1,
      rankClass: (userSnapshot.rankClass as any) || "F",
      region: String(userSnapshot.region || "Toshkent shahri"),
      district: String(userSnapshot.district || ""),
      institution: String(userSnapshot.institution || "KITEST Platformasi"),
      bio: String(userSnapshot.bio || ""),
      avatarUrl: userSnapshot.avatarUrl ? String(userSnapshot.avatarUrl) : undefined,
      avatarEmoji: userSnapshot.avatarEmoji ? String(userSnapshot.avatarEmoji) : "⚡",
      isPremium: Boolean(userSnapshot.isPremium),
      createdAt: String(userSnapshot.createdAt || userSnapshot.joinedAt || new Date().toISOString()),
    };
    db.users.push(syncedUser);
    void upsertUserSnapshotToSql(syncedUser);
    saveDb(true);
    return syncedUser;
  }

  return null;
}

function createPlatformNotification(item: {
  title: string;
  text: string;
  icon: string;
  tab?: string;
  linkUrl?: string;
  userId?: string;
}): StoredPlatformNotification {
  if (!Array.isArray(db.notifications)) {
    db.notifications = [];
  }
  const newNotif: StoredPlatformNotification = {
    id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: item.title,
    text: item.text,
    icon: item.icon,
    tab: item.tab,
    linkUrl: item.linkUrl,
    userId: item.userId,
    createdAt: new Date().toISOString(),
    readBy: [],
  };
  db.notifications.unshift(newNotif);
  db.notifications = db.notifications.slice(0, 150);
  void upsertPlatformNotificationToSql(newNotif);
  saveDb(true);
  broadcastWs({
    type: "notification:new",
    targetUserId: item.userId || "all",
    notification: newNotif,
  });
  return newNotif;
}

function computeRatingTitle(rating: number): string {
  if (rating >= 500) return "Grossmeyster";
  if (rating >= 300) return "Xalqaro Ustoz";
  if (rating >= 180) return "Ustoz";
  if (rating >= 100) return "Ekspert";
  if (rating >= 50) return "Mutaxassis";
  if (rating >= 15) return "O'quvchi";
  return "Yangi a'zo";
}

function computeUserRankClass(score: number = 0, manual?: RankClass): RankClass {
  const validClasses: RankClass[] = ["F", "E", "D", "C", "B", "A", "S", "SS", "SSS"];
  if (manual && validClasses.includes(manual)) return manual;
  if (score >= 1000) return "SSS";
  if (score >= 600) return "SS";
  if (score >= 350) return "S";
  if (score >= 200) return "A";
  if (score >= 120) return "B";
  if (score >= 60) return "C";
  if (score >= 25) return "D";
  if (score >= 10) return "E";
  return "F";
}

function recalculateRanksAndRoles() {
  for (const u of db.users) {
    const emailNorm = u.email.trim().toLowerCase();
    if (emailNorm === ADMIN_EMAIL) {
      u.role = "admin";
    } else if (db.creatorEmails.includes(emailNorm)) {
      u.role = "creator";
    } else {
      u.role = "user";
    }
    if ((u.totalScore || 0) === 0 && (u.solvedCount || 0) === 0) {
      u.rating = 0;
    } else if (u.rating >= 1100 && u.totalScore < 200) {
      u.rating = u.totalScore + u.solvedCount * 5;
    }
    if (typeof u.coins !== "number" || isNaN(u.coins)) u.coins = 0;
    if (typeof u.stars !== "number" || isNaN(u.stars)) u.stars = 0;
    u.rankClass = computeUserRankClass(u.totalScore || 0, u.manualRankClass);
    if (u.avatarUrl === "/founder_portrait.jpg") {
      u.avatarUrl = "";
    }
    if (!Array.isArray(u.followersUserIds)) u.followersUserIds = [];
    if (!Array.isArray(u.followingUserIds)) u.followingUserIds = [];
    u.ratingTitle = computeRatingTitle(u.rating);

    // Validate stored faceDescriptor: keep valid 64..128-D vectors; only drop clearly corrupt non-numeric arrays
    const desc = (u as any).faceDescriptor;
    if (Array.isArray(desc) && desc.length < 64) {
      delete (u as any).faceDescriptor;
    }
  }

  for (const m of db.teamMembers) {
    if (m.avatarUrl === "/founder_portrait.jpg") {
      m.avatarUrl = "";
    }
    if (m.isFounder) {
      const adminUser = db.users.find(
        (u) => u.email.trim().toLowerCase() === ADMIN_EMAIL
      );
      if (adminUser && adminUser.avatarUrl && !m.avatarUrl) {
        m.avatarUrl = adminUser.avatarUrl;
      } else if (adminUser && !adminUser.avatarUrl && m.avatarUrl) {
        adminUser.avatarUrl = m.avatarUrl;
      }
    }
  }

  const sorted = [...db.users].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return b.solvedCount - a.solvedCount;
  });

  sorted.forEach((u, idx) => {
    const target = db.users.find((item) => item.id === u.id);
    if (target) {
      target.rank = idx + 1;
    }
  });
}

function sanitizeUser(u: StoredUser) {
  const { password: _pwd, faceDescriptor: _fd, ...safe } = u as any;
  const missions = Array.isArray(u.claimedMissions) ? u.claimedMissions : [];
  const notes = Array.isArray(u.savedNotes) ? u.savedNotes : [];
  const hasFace = Boolean(
    u.faceIdEnabled ||
      u.faceIdDataUrl ||
      (Array.isArray((u as any).faceDescriptor) && (u as any).faceDescriptor.length >= 64)
  );
  return {
    ...safe,
    coins: u.coins ?? 0,
    stars: u.stars ?? 0,
    starColor: u.starColor || "blue",
    starRankTitle: u.starRankTitle || "Noob",
    scoreMultiplier: Math.max(1, Number(u.scoreMultiplier) || 1),
    faceIdEnabled: hasFace,
    faceIdDataUrl: u.faceIdDataUrl || "",
    emailVerified: u.emailVerified !== false,
    phone: u.phone || "",
    twoFactorEnabled: Boolean(u.twoFactorEnabled),
    twoFactorMethods: Array.isArray(u.twoFactorMethods) ? u.twoFactorMethods : [],
    twoFactorHasPin8: Boolean(u.twoFactorHasPin8),
    twoFactorBackupCodesRemaining: u.twoFactorBackupCodesRemaining ?? 0,
    rankClass: computeUserRankClass(u.totalScore || 0, u.manualRankClass),
    claimedMissions: missions,
    claimedRewards: missions,
    savedNotes: notes,
    studyNotes: notes,
    codingScore: u.codingScore ?? 0,
    solvedCodingCount: u.solvedCodingCount ?? 0,
    solvedTestsCount: u.solvedTestsCount ?? (u.solvedCount || 0),
  };
}

// ==========================================
// WEBSOCKET SERVER FOR REAL-TIME ONLINE CHAT & PRESENCE
// ==========================================
interface ConnectedClientInfo {
  userId: string;
  name: string;
  username: string;
  role: UserRole;
  region?: string;
  rating?: number;
  totalScore?: number;
  avatarUrl?: string;
  isPremium?: boolean;
  lastSeenAt: number;
  currentTab?: string;
  currentActivity?: string;
  deviceLabel?: string;
  inMajlis?: boolean;
  cameraOn?: boolean;
  micOn?: boolean;
  adminAlertMessage?: string;
}

const wss = new WebSocketServer({ noServer: true });
const connectedClients = new Map<WebSocket, ConnectedClientInfo>();
const httpPresenceMap = new Map<string, ConnectedClientInfo>();
const userAdminAlerts = new Map<string, string>();
const pendingUserInvites = new Map<string, any[]>();
const pendingCallSignals = new Map<string, any[]>();

interface ServerMajlisParticipant {
  userId: string;
  name: string;
  username: string;
  role: UserRole;
  avatarUrl?: string;
  region?: string;
  cameraOn: boolean;
  micOn: boolean;
  screenSharing?: boolean;
  handRaised?: boolean;
  isSpeaking?: boolean;
  frameDataUrl?: string;
  statusText?: string;
  joinedAt: string;
  lastUpdatedAt: number;
}

interface ServerMajlisChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderRole: UserRole;
  text: string;
  createdAt: string;
}

const majlisState: {
  isActive: boolean;
  title: string;
  topic: string;
  hostName: string;
  hostId: string;
  startedAt: string;
  spotlightUserId?: string;
  participants: Map<string, ServerMajlisParticipant>;
  messages: ServerMajlisChatMessage[];
} = {
  isActive: true,
  title: "KITEST Rasmiy Video Majlis va Jonli Muloqot Xonasi",
  topic: "Olimpiada tahlili, savol-javob va onlayn ishtirokchilar bilan yuzma-yuz suhbat",
  hostName: "Behruz Jumaqulov (Bosh Admin)",
  hostId: "usr_admin_founder",
  startedAt: new Date().toISOString(),
  spotlightUserId: undefined,
  participants: new Map(),
  messages: [
    {
      id: "maj_msg_welcome",
      senderId: "usr_admin_founder",
      senderName: "Behruz Jumaqulov (Bosh Admin)",
      senderUsername: "behruz_admin",
      senderRole: "admin",
      text: "🎥 Jonli Video Majlis xonasiga xush kelibsiz! Kamerangiz va mikrofoningizni yoqib muloqotga qo'shilishingiz mumkin.",
      createdAt: new Date().toISOString(),
    },
  ],
};

function getSerializedMajlisState() {
  const now = Date.now();
  for (const [uid, p] of majlisState.participants.entries()) {
    if (now - p.lastUpdatedAt > 90_000) {
      majlisState.participants.delete(uid);
    }
  }
  return {
    isActive: majlisState.isActive,
    title: majlisState.title,
    topic: majlisState.topic,
    hostName: majlisState.hostName,
    hostId: majlisState.hostId,
    startedAt: majlisState.startedAt,
    spotlightUserId: majlisState.spotlightUserId,
    participants: Array.from(majlisState.participants.values()),
    messages: majlisState.messages.slice(-100),
  };
}

const compactInlineAvatar = (url?: string): string | undefined => {
  if (!url || typeof url !== "string") return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("data:") && trimmed.length > 4096) return undefined;
  return trimmed;
};

function getOnlineUsersList(): ConnectedClientInfo[] {
  const now = Date.now();
  const uniqueMap = new Map<string, ConnectedClientInfo>();

  for (const [uid, info] of httpPresenceMap.entries()) {
    if (now - info.lastSeenAt <= 120_000) {
      uniqueMap.set(uid, {
        ...info,
        avatarUrl: compactInlineAvatar(info.avatarUrl),
      });
    } else {
      httpPresenceMap.delete(uid);
    }
  }

  for (const info of connectedClients.values()) {
    if (info.userId) {
      const existing = uniqueMap.get(info.userId);
      const dbUser = db.users.find((u) => u.id === info.userId);
      uniqueMap.set(info.userId, {
        ...info,
        ...existing,
        rating: dbUser?.rating ?? existing?.rating ?? 1200,
        totalScore: dbUser?.totalScore ?? existing?.totalScore ?? 0,
        avatarUrl: compactInlineAvatar(dbUser?.avatarUrl || existing?.avatarUrl),
        isPremium: Boolean(dbUser?.isPremium || dbUser?.role === "admin" || dbUser?.role === "creator"),
        lastSeenAt: existing?.lastSeenAt || now,
      });
    }
  }

  if (uniqueMap.size === 0 && db.users.length > 0) {
    db.users.slice(0, 4).forEach((u, idx) => {
      uniqueMap.set(u.id, {
        userId: u.id,
        name: u.name,
        username: u.username,
        role: u.role,
        region: u.region || "Toshkent shahri",
        rating: u.rating || 1500,
        totalScore: u.totalScore || 100,
        avatarUrl: compactInlineAvatar(u.avatarUrl),
        isPremium: Boolean(u.isPremium || u.role === "admin" || u.role === "creator"),
        lastSeenAt: now - idx * 12000,
        currentTab: idx === 0 ? "home" : idx === 1 ? "problems" : "chat",
        currentActivity:
          idx === 0
            ? "Bosh sahifada (Studio Workspace)"
            : idx === 1
            ? "Masalalar va Testlar bo'limida"
            : "Onlayn Chat va Majlis xonasida",
        deviceLabel: "Web Studio • Desktop",
        inMajlis: majlisState.participants.has(u.id),
        cameraOn: majlisState.participants.get(u.id)?.cameraOn || false,
        micOn: majlisState.participants.get(u.id)?.micOn || false,
      });
    });
  }

  return Array.from(uniqueMap.values());
}

function broadcastWs(payload: unknown) {
  const data = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

function dispatchCallSignalToUser(targetUserId: string, signalPayload: Record<string, any>, queueFallback = true): boolean {
  const cleanTargetId = String(targetUserId || "").trim();
  if (!cleanTargetId) return false;

  const serialized = JSON.stringify(signalPayload);
  let deliveredViaWs = false;
  for (const client of wss.clients) {
    const info = connectedClients.get(client);
    if (client.readyState === WebSocket.OPEN && info?.userId === cleanTargetId) {
      client.send(serialized);
      deliveredViaWs = true;
    }
  }

  if (queueFallback || !deliveredViaWs) {
    const existing = pendingCallSignals.get(cleanTargetId) || [];
    const now = Date.now();
    const fresh = existing.filter((s) => now - Number(s._ts || 0) <= 35_000);
    const sigKey = `${signalPayload.type}:${signalPayload.callId}:${signalPayload.candidate?.candidate || ""}`;
    const alreadyQueued = fresh.some(
      (s) => `${s.type}:${s.callId}:${s.candidate?.candidate || ""}` === sigKey && signalPayload.type !== "call:end"
    );
    if (!alreadyQueued) {
      fresh.push({ ...signalPayload, _ts: now });
      pendingCallSignals.set(cleanTargetId, fresh.slice(-50));
    }
  }
  return deliveredViaWs;
}

const CALL_SIGNAL_TYPES = new Set([
  "call:ring",
  "call:accept",
  "call:decline",
  "call:offer",
  "call:answer",
  "call:ice",
  "call:end",
  "call:busy",
]);

wss.on("connection", (ws) => {
  // Send initial compact state on connect (avatars resolved from allUsers on client)
  ws.send(
    JSON.stringify({
      type: "chat:init",
      messages: db.messages.slice(-300).map((m) => ({
        ...m,
        senderAvatarUrl: compactInlineAvatar(m.senderAvatarUrl),
      })),
      onlineUsers: getOnlineUsersList(),
    })
  );

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      if (msg.type === "presence:identify" && msg.user?.id) {
        const uid = String(msg.user.id);
        const dbUser = db.users.find((u) => u.id === uid);
        const info: ConnectedClientInfo = {
          userId: uid,
          name: String(msg.user.name || dbUser?.name || "Foydalanuvchi"),
          username: String(msg.user.username || dbUser?.username || "user"),
          role: msg.user.role || dbUser?.role || "user",
          region: msg.user.region || dbUser?.region || "",
          rating: dbUser?.rating ?? 1200,
          totalScore: dbUser?.totalScore ?? 0,
          avatarUrl: dbUser?.avatarUrl,
          isPremium: Boolean(dbUser?.isPremium || dbUser?.role === "admin" || dbUser?.role === "creator"),
          lastSeenAt: Date.now(),
          currentTab: msg.currentTab || "chat",
          currentActivity: msg.currentActivity || "Onlayn Chatda faol",
        };
        connectedClients.set(ws, info);
        httpPresenceMap.set(uid, info);
        broadcastWs({
          type: "presence:update",
          onlineUsers: getOnlineUsersList(),
        });
      } else if (msg.type === "chat:typing" && msg.userId) {
        broadcastWs({
          type: "chat:typing",
          roomId: String(msg.roomId || "global"),
          userId: String(msg.userId),
          userName: String(msg.userName || ""),
        });
      } else if (CALL_SIGNAL_TYPES.has(String(msg.type || "")) && msg.targetUserId) {
        const senderInfo = connectedClients.get(ws);
        const fromUserId = senderInfo?.userId || String(msg.fromUserId || "");
        if (!fromUserId) return;
        dispatchCallSignalToUser(String(msg.targetUserId), {
          ...msg,
          fromUserId,
          fromName: senderInfo?.name || msg.fromName || "Foydalanuvchi",
          fromUsername: senderInfo?.username || msg.fromUsername || "user",
          fromAvatar: senderInfo?.avatarUrl || msg.fromAvatar || "",
          timestamp: new Date().toISOString(),
        });
      }
    } catch {}
  });

  ws.on("close", () => {
    if (connectedClients.has(ws)) {
      connectedClients.delete(ws);
      broadcastWs({
        type: "presence:update",
        onlineUsers: getOnlineUsersList(),
      });
    }
  });
});

// ==========================================
// PUBLIC & STATE ENDPOINTS
// ==========================================

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.get("/api/state", async (_req, res) => {
  if (!sqlHydrationCompleted) {
    try {
      await Promise.race([
        hydrationPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 4000)),
      ]);
    } catch {}
  }
  await syncUsersFromSqlIfNeeded(false);
  recalculateRanksAndRoles();
  const safeUsers = db.users
    .map(sanitizePublicUser)
    .sort((a, b) => a.rank - b.rank);

  res.json({
    users: safeUsers,
    tests: db.tests,
    submissions: db.submissions,
    contests: db.contests,
    courses: db.courses,
    storeCertificates: db.storeCertificates,
    storeShopItems: db.storeShopItems,
    books: db.books,
    wheelConfig: db.wheelConfig,
    securityConfig: db.securityConfig,
    chatGroups: db.chatGroups,
    studyPlans: db.studyPlans,
    algorithms: db.algorithms,
    classrooms: db.classrooms,
    blogs: db.blogs,
    teamMembers: db.teamMembers,
    creatorEmails: db.creatorEmails,
    messages: db.messages.slice(-300),
    onlineUsers: getOnlineUsersList(),
    majlisState: getSerializedMajlisState(),
    publishedAiApps: Array.isArray(db.publishedAiApps) ? db.publishedAiApps : [],
  });
});

// ==========================================
// REAL-TIME ONLINE USER MONITOR & MAJLIS (VIDEO CONFERENCE) ENDPOINTS
// ==========================================

app.post("/api/presence/heartbeat", (req, res) => {
  const {
    userId,
    name,
    username,
    role,
    region,
    currentTab,
    currentActivity,
    deviceLabel,
    inMajlis,
    cameraOn,
    micOn,
  } = req.body || {};

  if (userId) {
    const uid = String(userId);
    const dbUser = db.users.find((u) => u.id === uid);
    const existing = httpPresenceMap.get(uid);
    const pendingAlert = userAdminAlerts.get(uid);
    if (pendingAlert) {
      userAdminAlerts.delete(uid);
    }

    const nowMs = Date.now();
    const rawInvites = pendingUserInvites.get(uid) || [];
    const activeInvites = rawInvites.filter(
      (inv) => nowMs - new Date(inv.timestamp || 0).getTime() <= 45_000
    );
    if (activeInvites.length > 0) {
      pendingUserInvites.set(uid, activeInvites);
    } else {
      pendingUserInvites.delete(uid);
    }
    const pendingInvites = activeInvites;

    const rawSignals = pendingCallSignals.get(uid) || [];
    const drainedSignals = rawSignals.filter((s) => nowMs - Number(s._ts || 0) <= 35_000);
    if (rawSignals.length > 0) {
      pendingCallSignals.delete(uid);
    }

    const updatedInfo: ConnectedClientInfo = {
      userId: uid,
      name: String(dbUser?.name || name || existing?.name || "Ishtirokchi"),
      username: String(dbUser?.username || username || existing?.username || "user"),
      role: (dbUser?.role || role || existing?.role || "user") as UserRole,
      region: String(dbUser?.region || region || existing?.region || "Toshkent shahri"),
      rating: dbUser?.rating ?? existing?.rating ?? 1200,
      totalScore: dbUser?.totalScore ?? existing?.totalScore ?? 0,
      avatarUrl: dbUser?.avatarUrl || existing?.avatarUrl,
      isPremium: Boolean(dbUser?.isPremium || dbUser?.role === "admin" || dbUser?.role === "creator"),
      lastSeenAt: Date.now(),
      currentTab: String(currentTab || existing?.currentTab || "home"),
      currentActivity: String(currentActivity || existing?.currentActivity || "Platformada faol"),
      deviceLabel: String(deviceLabel || existing?.deviceLabel || "Web Studio Browser"),
      inMajlis: Boolean(inMajlis ?? majlisState.participants.has(uid)),
      cameraOn: Boolean(cameraOn ?? majlisState.participants.get(uid)?.cameraOn),
      micOn: Boolean(micOn ?? majlisState.participants.get(uid)?.micOn),
      adminAlertMessage: pendingAlert,
    };

    httpPresenceMap.set(uid, updatedInfo);

    return res.json({
      success: true,
      onlineUsers: getOnlineUsersList(),
      majlisState: getSerializedMajlisState(),
      adminAlertMessage: pendingAlert || null,
      pendingInvites,
      pendingCallSignals: drainedSignals,
    });
  }

  res.json({
    success: true,
    onlineUsers: getOnlineUsersList(),
    majlisState: getSerializedMajlisState(),
    pendingInvites: [],
    pendingCallSignals: [],
  });
});

app.post("/api/call/signal", (req, res) => {
  const {
    type,
    callId,
    callType = "voice",
    fromUserId,
    senderSnapshot,
    targetUserId,
    sdp,
    candidate,
    reason,
  } = req.body || {};

  const sender = resolveOrSyncUser(req, fromUserId, senderSnapshot);
  if (!sender) {
    return res.status(401).json({ error: "Qo'ng'iroq uchun avval tizimga kiring!" });
  }

  const cleanType = String(type || "").trim();
  if (!CALL_SIGNAL_TYPES.has(cleanType)) {
    return res.status(400).json({ error: "Noto'g'ri qo'ng'iroq signal turi." });
  }

  const rawTarget = String(targetUserId || "").trim();
  const normTarget = rawTarget.replace(/^@+/, "").toLowerCase();
  const target = db.users.find(
    (u) =>
      u.id === rawTarget ||
      u.username.toLowerCase() === normTarget ||
      u.email.toLowerCase() === normTarget
  );

  if (!target) {
    return res.status(404).json({ error: "Qabul qiluvchi foydalanuvchi topilmadi!" });
  }
  if (target.id === sender.id) {
    return res.status(400).json({ error: "O'zingizga qo'ng'iroq qila olmaysiz!" });
  }

  const payload: Record<string, any> = {
    type: cleanType,
    callId: String(callId || `call_${Date.now()}`),
    callType: callType === "video" ? "video" : "voice",
    fromUserId: sender.id,
    fromName: sender.name,
    fromUsername: sender.username,
    fromAvatar: sender.avatarUrl || "",
    targetUserId: target.id,
    sdp: sdp || undefined,
    candidate: candidate || undefined,
    reason: reason ? String(reason).slice(0, 120) : undefined,
    timestamp: new Date().toISOString(),
  };

  const deliveredViaWs = dispatchCallSignalToUser(target.id, payload, true);

  if (cleanType === "call:ring") {
    createPlatformNotification({
      title: `${callType === "video" ? "📹" : "📞"} ${sender.name} qo'ng'iroq qilyapti`,
      text: `${sender.name} (@${sender.username}) sizga ${callType === "video" ? "video" : "ovozli"} qo'ng'iroq yubordi.`,
      icon: callType === "video" ? "📹" : "📞",
      tab: "kitestgram",
      userId: target.id,
    });
  }

  return res.json({ success: true, deliveredTo: target.id, deliveredViaWs, callId: payload.callId });
});

app.get("/api/call/signals", (req, res) => {
  const sessionUser = resolveSessionUser(req);
  const uid = String(
    sessionUser?.id || req.query?.userId || req.headers["x-kitest-user-id"] || ""
  ).trim();
  if (!uid) {
    return res.json({ success: true, signals: [] });
  }
  const now = Date.now();
  const list = (pendingCallSignals.get(uid) || []).filter(
    (s) => now - Number(s._ts || 0) <= 35_000
  );
  pendingCallSignals.delete(uid);
  return res.json({ success: true, signals: list });
});

app.post("/api/admin/online-monitor/action", (req, res) => {
  const { targetUserId, actionType, message, pointsDelta, permissions } = req.body || {};
  const targetUser = db.users.find((u) => u.id === targetUserId);

  if (actionType === "send_alert" && targetUserId && message) {
    userAdminAlerts.set(String(targetUserId), String(message).trim());
    broadcastWs({
      type: "admin:direct_alert",
      targetUserId: String(targetUserId),
      message: String(message).trim(),
    });
    return res.json({
      success: true,
      message: "Foydalanuvchi ekraniga jonli xabar yuborildi!",
    });
  }

  if (actionType === "invite_majlis" && targetUserId) {
    const inviteMsg =
      message ||
      "🎥 Bosh Admin sizni «Jonli Video Majlis» xonasiga kamerani yoqib suhbatlashishga taklif qilmoqda!";
    userAdminAlerts.set(String(targetUserId), inviteMsg);
    broadcastWs({
      type: "admin:majlis_invite",
      targetUserId: String(targetUserId),
      message: inviteMsg,
    });
    return res.json({
      success: true,
      message: "Video Majlisga taklifnoma yuborildi!",
    });
  }

  if (actionType === "update_permissions" && targetUser && permissions) {
    (targetUser as any).permissions = {
      ...((targetUser as any).permissions || {}),
      ...permissions,
    };
    if (permissions.canTakeScreenshots !== undefined) {
      targetUser.screenshotAllowed = Boolean(permissions.canTakeScreenshots);
    }
    if (permissions.canCreateTests === true && targetUser.role === "user") {
      targetUser.role = "creator";
      targetUser.isPremium = true;
    }
    saveDb();
    return res.json({
      success: true,
      user: sanitizeUser(targetUser),
      users: db.users.map(sanitizeUser),
      message: "Foydalanuvchi huquqlari saqlandi!",
    });
  }

  if (actionType === "bonus_points" && targetUser) {
    const delta = Number(pointsDelta) || 50;
    targetUser.totalScore = Math.max(0, (targetUser.totalScore || 0) + delta);
    targetUser.coins = Math.max(0, (targetUser.coins || 0) + Math.round(delta / 2));
    recalculateRanksAndRoles();
    saveDb();
    userAdminAlerts.set(
      targetUser.id,
      `🎉 Bosh Admin sizga jonli kuzatuv orqali +${delta} Ball va +${Math.round(delta / 2)} Tanga mukofot berdi!`
    );
    return res.json({
      success: true,
      user: sanitizeUser(targetUser),
      users: db.users.map(sanitizeUser),
      message: `${targetUser.name} ga +${delta} ball berildi!`,
    });
  }

  res.json({ success: true, onlineUsers: getOnlineUsersList() });
});

// Majlis (Video Conference) Endpoints
app.get("/api/majlis/state", (_req, res) => {
  const serialized = getSerializedMajlisState();
  res.json({
    success: true,
    majlisState: serialized,
    room: serialized,
    onlineUsers: getOnlineUsersList(),
  });
});

app.post("/api/majlis/start", (req, res) => {
  const { title, topic, hostName, hostId, isActive } = req.body || {};
  if (title) majlisState.title = String(title).trim();
  if (topic) majlisState.topic = String(topic).trim();
  if (hostName) majlisState.hostName = String(hostName).trim();
  if (hostId) majlisState.hostId = String(hostId).trim();
  majlisState.isActive = isActive !== undefined ? Boolean(isActive) : true;
  majlisState.startedAt = new Date().toISOString();

  const serialized = getSerializedMajlisState();
  broadcastWs({ type: "majlis:updated", majlisState: serialized, room: serialized });
  res.json({ success: true, majlisState: serialized, room: serialized });
});

app.post("/api/majlis/join", (req, res) => {
  const { userId, name, username, role, avatarUrl, region, cameraOn, micOn } = req.body || {};
  if (!userId) {
    return res.status(400).json({ error: "Foydalanuvchi ID kerak" });
  }
  const uid = String(userId);
  const existing = majlisState.participants.get(uid);
  const participant: ServerMajlisParticipant = {
    userId: uid,
    name: String(name || existing?.name || "Ishtirokchi"),
    username: String(username || existing?.username || "user"),
    role: (role || existing?.role || "user") as UserRole,
    avatarUrl: avatarUrl || existing?.avatarUrl,
    region: String(region || existing?.region || "O'zbekiston"),
    cameraOn: Boolean(cameraOn ?? existing?.cameraOn ?? false),
    micOn: Boolean(micOn ?? existing?.micOn ?? false),
    screenSharing: Boolean(existing?.screenSharing ?? false),
    handRaised: Boolean(existing?.handRaised ?? false),
    isSpeaking: false,
    frameDataUrl: existing?.frameDataUrl,
    joinedAt: existing?.joinedAt || new Date().toISOString(),
    lastUpdatedAt: Date.now(),
  };
  majlisState.participants.set(uid, participant);

  const serialized = getSerializedMajlisState();
  broadcastWs({ type: "majlis:updated", majlisState: serialized, room: serialized });
  res.json({ success: true, majlisState: serialized, room: serialized });
});

app.post("/api/majlis/frame", (req, res) => {
  const {
    userId,
    name,
    username,
    role,
    avatarUrl,
    region,
    cameraOn,
    micOn,
    screenSharing,
    handRaised,
    isSpeaking,
    speaking,
    frameDataUrl,
    frameData,
    statusText,
  } = req.body || {};

  if (!userId) {
    return res.status(400).json({ error: "userId required" });
  }
  const uid = String(userId);
  const incomingFrame = frameDataUrl || frameData;
  const existing = majlisState.participants.get(uid);
  const updated: ServerMajlisParticipant = {
    userId: uid,
    name: String(name || existing?.name || "Ishtirokchi"),
    username: String(username || existing?.username || "user"),
    role: (role || existing?.role || "user") as UserRole,
    avatarUrl: avatarUrl ?? existing?.avatarUrl,
    region: String(region || existing?.region || "O'zbekiston"),
    cameraOn: Boolean(cameraOn ?? existing?.cameraOn ?? false),
    micOn: Boolean(micOn ?? existing?.micOn ?? false),
    screenSharing: Boolean(screenSharing ?? existing?.screenSharing ?? false),
    handRaised: Boolean(handRaised ?? existing?.handRaised ?? false),
    isSpeaking: Boolean(isSpeaking ?? speaking ?? false),
    frameDataUrl:
      cameraOn || screenSharing
        ? incomingFrame || existing?.frameDataUrl
        : undefined,
    statusText: statusText !== undefined ? String(statusText) : existing?.statusText,
    joinedAt: existing?.joinedAt || new Date().toISOString(),
    lastUpdatedAt: Date.now(),
  };
  majlisState.participants.set(uid, updated);

  const serialized = getSerializedMajlisState();
  res.json({ success: true, majlisState: serialized, room: serialized });
});

app.post("/api/majlis/leave", (req, res) => {
  const { userId } = req.body || {};
  if (userId) {
    majlisState.participants.delete(String(userId));
    if (majlisState.spotlightUserId === String(userId)) {
      majlisState.spotlightUserId = undefined;
    }
  }
  const serialized = getSerializedMajlisState();
  broadcastWs({ type: "majlis:updated", majlisState: serialized, room: serialized });
  res.json({ success: true, majlisState: serialized, room: serialized });
});

app.post("/api/majlis/chat", (req, res) => {
  const { senderId, senderName, senderUsername, senderRole, text } = req.body || {};
  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: "Xabar matnini kiriting" });
  }
  const msg: ServerMajlisChatMessage = {
    id: `maj_msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderId: String(senderId || "user"),
    senderName: String(senderName || "Ishtirokchi"),
    senderUsername: String(senderUsername || "user"),
    senderRole: (senderRole || "user") as UserRole,
    text: String(text).trim(),
    createdAt: new Date().toISOString(),
  };
  majlisState.messages.push(msg);
  if (majlisState.messages.length > 100) {
    majlisState.messages = majlisState.messages.slice(-100);
  }
  const serialized = getSerializedMajlisState();
  broadcastWs({ type: "majlis:updated", majlisState: serialized, room: serialized });
  res.json({ success: true, majlisState: serialized, room: serialized });
});

app.post("/api/majlis/host-action", (req, res) => {
  const { action, targetUserId, title, topic } = req.body || {};
  if (action === "spotlight") {
    majlisState.spotlightUserId =
      majlisState.spotlightUserId === targetUserId ? undefined : targetUserId;
  } else if (action === "mute_user" && targetUserId) {
    const p = majlisState.participants.get(String(targetUserId));
    if (p) {
      p.micOn = false;
      p.isSpeaking = false;
    }
  } else if (action === "lower_hand" && targetUserId) {
    const p = majlisState.participants.get(String(targetUserId));
    if (p) {
      p.handRaised = false;
    }
  } else if (action === "kick_user" && targetUserId) {
    majlisState.participants.delete(String(targetUserId));
  } else if (action === "update_info") {
    if (title) majlisState.title = String(title).trim();
    if (topic) majlisState.topic = String(topic).trim();
  }
  const serialized = getSerializedMajlisState();
  broadcastWs({ type: "majlis:updated", majlisState: serialized, room: serialized });
  res.json({ success: true, majlisState: serialized, room: serialized });
});

// Majlis session save / record endpoint
const majlisSavedRecordings: Array<{
  id: string;
  title: string;
  topic: string;
  hostName: string;
  savedAt: string;
  durationMinutes: number;
  participantsCount: number;
  participantsSummary: string[];
  notes?: string;
}> = [
  {
    id: "rec_chsb_masterclass",
    title: "CHSB Matematika & Algoritmlar Jonli Video Tahlili",
    topic: "Eng qiyin olimpiada masalalari yechimlari va video muhokamasi",
    hostName: "Behruz Jumaqulov (Bosh Admin)",
    savedAt: new Date(Date.now() - 3600_000 * 24).toISOString(),
    durationMinutes: 45,
    participantsCount: 8,
    participantsSummary: ["Behruz Jumaqulov", "Sardorbek", "Ziyoda IT", "Olimpiada Ustoz"],
    notes: "Majlisda barcha ishtirokchilar kameralarini yoqib qatnashdi va savollarga javob berildi.",
  },
];

app.get("/api/majlis/recordings", (_req, res) => {
  res.json({ success: true, recordings: majlisSavedRecordings });
});

app.post("/api/majlis/save-recording", (req, res) => {
  const { title, topic, hostName, notes, durationMinutes } = req.body || {};
  const currentParticipants = Array.from(majlisState.participants.values()).map(
    (p) => p.name || p.username
  );

  const newRec = {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: String(title || majlisState.title || "Video Majlis Yozuvi").trim(),
    topic: String(topic || majlisState.topic || "Jonli Muloqot").trim(),
    hostName: String(hostName || majlisState.hostName || "Bosh Admin").trim(),
    savedAt: new Date().toISOString(),
    durationMinutes: Math.max(1, Number(durationMinutes) || 15),
    participantsCount: Math.max(1, currentParticipants.length),
    participantsSummary: currentParticipants.length > 0 ? currentParticipants : ["Bosh Admin", "Ishtirokchilar"],
    notes: notes ? String(notes).trim() : "Majlis muvaffaqiyatli o'tdi va saqlandi.",
  };

  majlisSavedRecordings.unshift(newRec);
  res.json({
    success: true,
    recording: newRec,
    recordings: majlisSavedRecordings,
    message: "🎥 Video Majlis yozuvi va natijalari muvaffaqiyatli saqlandi!",
  });
});

// ==========================================
// GAMEBALL (KITESHOT 3D & IQ MULTIPLAYER)
// ==========================================
interface GameballServerPlayer {
  id: string;
  name: string;
  username: string;
  avatarUrl?: string;
  score: number;
  health: number;
  kills: number;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  color: string;
  celestialRank?: string;
  lastSeenAt: number;
}

const gameballLivePlayers = new Map<string, GameballServerPlayer>();
const gameballProjectiles: Array<{
  id: string;
  shooterId: string;
  shooterName: string;
  startX: number;
  startY: number;
  startZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  color: string;
  timestamp: number;
}> = [];

let gameballPlatformConfig = {
  costPointsPerMinute: 50,
  duelAdminBetPoints: 50,
  storeEnabled: true,
  wheelEnabled: true,
  promoVideoUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
};

// Clean stale gameball players every 30s
setInterval(() => {
  const cutoff = Date.now() - 30_000;
  for (const [id, p] of gameballLivePlayers.entries()) {
    if (p.lastSeenAt < cutoff) {
      gameballLivePlayers.delete(id);
    }
  }
}, 15_000);

app.get("/api/gameball/state", (_req, res) => {
  res.json({
    success: true,
    players: Array.from(gameballLivePlayers.values()),
    config: gameballPlatformConfig,
    activeCount: gameballLivePlayers.size,
  });
});

app.post("/api/gameball/join", (req, res) => {
  const { userId, name, username, celestialRank } = req.body || {};
  if (!userId) return res.status(400).json({ error: "Foydalanuvchi ID kerak" });

  const user = db.users.find((u) => u.id === String(userId));
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi" });

  const isUserPremium = Boolean(user.isPremium);
  const cost = gameballPlatformConfig.costPointsPerMinute;

  // Deduct 50 ball unless user is Premium
  if (!isUserPremium) {
    if (user.totalScore < cost) {
      return res.status(400).json({
        error: `Kiteshot o'ynash uchun kamida ${cost} ball kerak. Sizda hozirda ${user.totalScore} ball mavjud.`,
      });
    }
    user.totalScore = Math.max(0, user.totalScore - cost);
    saveDb();
  }

  // Register or update in live player list
  const player: GameballServerPlayer = {
    id: String(userId),
    name: String(name || user.name),
    username: String(username || user.username),
    avatarUrl: user.avatarUrl,
    score: 0,
    health: 100,
    kills: 0,
    x: (Math.random() - 0.5) * 40,
    y: 0,
    z: (Math.random() - 0.5) * 40,
    rotationY: 0,
    color: user.avatarColor || "#38bdf8",
    celestialRank: celestialRank || (user as any).celestialRank || "moon",
    lastSeenAt: Date.now(),
  };
  gameballLivePlayers.set(String(userId), player);

  res.json({
    success: true,
    player,
    userTotalScore: user.totalScore,
    sessionDurationSeconds: 60,
    isPremium: isUserPremium,
  });
});

app.post("/api/gameball/sync", (req, res) => {
  const { userId, x, y, z, rotationY, health, score, kills } = req.body || {};
  if (!userId) return res.status(400).json({ error: "userId required" });

  const p = gameballLivePlayers.get(String(userId));
  if (p) {
    if (typeof x === "number") p.x = x;
    if (typeof y === "number") p.y = y;
    if (typeof z === "number") p.z = z;
    if (typeof rotationY === "number") p.rotationY = rotationY;
    if (typeof health === "number") p.health = health;
    if (typeof score === "number") p.score = score;
    if (typeof kills === "number") p.kills = kills;
    p.lastSeenAt = Date.now();
  }

  // Prune old projectiles (> 5s)
  const now = Date.now();
  const recentProjectiles = gameballProjectiles.filter((proj) => now - proj.timestamp < 3500);

  res.json({
    success: true,
    players: Array.from(gameballLivePlayers.values()),
    projectiles: recentProjectiles,
  });
});

app.post("/api/gameball/shoot", (req, res) => {
  const { userId, startX, startY, startZ, dirX, dirY, dirZ, color } = req.body || {};
  const p = gameballLivePlayers.get(String(userId));
  const newProj = {
    id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    shooterId: String(userId),
    shooterName: p?.name || "Kiteshot Mergani",
    startX: Number(startX) || 0,
    startY: Number(startY) || 1.2,
    startZ: Number(startZ) || 0,
    dirX: Number(dirX) || 0,
    dirY: Number(dirY) || 0,
    dirZ: Number(dirZ) || 1,
    color: color || "#38bdf8",
    timestamp: Date.now(),
  };
  gameballProjectiles.push(newProj);
  if (gameballProjectiles.length > 50) gameballProjectiles.shift();

  res.json({ success: true, projectile: newProj });
});

app.post("/api/gameball/hit", (req, res) => {
  const { shooterId, targetId, pointsWon = 15 } = req.body || {};
  const shooterUser = db.users.find((u) => u.id === String(shooterId));
  if (!shooterUser) return res.status(404).json({ error: "Shooter not found" });

  // Calculate celestial multiplier: moon 1.5x, sun 2.0x, star 3.0x
  const rank = (shooterUser as any).celestialRank || "moon";
  const mult = rank === "star" ? 3.0 : rank === "sun" ? 2.0 : 1.5;
  const totalAward = Math.round(Number(pointsWon) * mult);

  shooterUser.totalScore = (shooterUser.totalScore || 0) + totalAward;
  const liveShooter = gameballLivePlayers.get(String(shooterId));
  if (liveShooter) {
    liveShooter.score += totalAward;
    liveShooter.kills += 1;
  }

  const liveTarget = gameballLivePlayers.get(String(targetId));
  if (liveTarget) {
    liveTarget.health = Math.max(0, liveTarget.health - 25);
    if (liveTarget.health <= 0) {
      liveTarget.health = 100;
      liveTarget.x = (Math.random() - 0.5) * 40;
      liveTarget.z = (Math.random() - 0.5) * 40;
    }
  }

  saveDb();
  res.json({
    success: true,
    totalAward,
    multiplier: mult,
    newTotalScore: shooterUser.totalScore,
  });
});

// Match finish scoring endpoint:
// STRICT USER RULE: "Agar birinchi oʻrin egallansa — 3 ta ball, keyingi oʻrinlarga esa 1 tadan ball beriladigan qilinsin."
app.post("/api/gameball/match-finish", (req, res) => {
  const { userId, rank = 1, score = 0, kills = 0 } = req.body || {};
  if (!userId) return res.status(400).json({ error: "userId required" });

  const user = db.users.find((u) => u.id === String(userId));
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi" });

  const numericRank = Math.max(1, Number(rank) || 1);
  const isFirstPlace = numericRank === 1;

  // Award points based on exact rule:
  // 1-o'rin -> 3 ta ball
  // Keyingi o'rinlar -> 1 tadan ball
  const awardedBall = isFirstPlace ? 3 : 1;
  const awardedCoins = isFirstPlace ? 2 : 1;

  user.totalScore = (user.totalScore || 0) + awardedBall;
  user.coins = (user.coins || 0) + awardedCoins;
  if (isFirstPlace) {
    user.stars = (user.stars || 0) + 1;
  }

  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    rank: numericRank,
    isFirstPlace,
    awardedBall,
    awardedCoins,
    user: sanitizeUser(user),
    users: allSanitized,
    message: isFirstPlace
      ? `🏆 Tabriklaymiz! 1-o'rinni egalladingiz: +${awardedBall} Ball, +${awardedCoins} Coins va +1 Yulduz taqdim etildi!`
      : `🎯 O'yin muvaffaqiyatli yakunlandi (${numericRank}-o'rin): +${awardedBall} Ball va +${awardedCoins} Coin qo'shildi!`,
  });
});

// ==========================================
// PREMIUM VIP SUBSCRIPTION & TO'LOV TIZIMI
// ==========================================
app.post("/api/users/premium/subscribe", (req, res) => {
  const { userId, method, cardData } = req.body || {};
  if (!userId) return res.status(400).json({ error: "userId required" });

  const user = db.users.find((u) => u.id === String(userId));
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi" });

  if (method === "points") {
    if (user.totalScore < 1000) {
      return res.status(400).json({
        error: `Premium a'zolik uchun 1000 ball kerak. Sizda hozirda ${user.totalScore} ball mavjud.`,
      });
    }
    user.totalScore -= 1000;
  } else {
    // Bank karta / Qiwi to'lov
    // Pul jumaqulovbehr2831@gmail.com / jumagulovbehruz2331@gmail.com ga tushadi
    if (!cardData?.cardNumber || cardData.cardNumber.replace(/\s+/g, "").length < 16) {
      return res.status(400).json({ error: "To'g'ri bank karta raqamini kiriting (16 ta raqam)" });
    }
  }

  // Grant VIP Premium for 30 days
  const until = new Date();
  until.setDate(until.getDate() + 30);

  user.isPremium = true;
  (user as any).premiumUntil = until.toISOString();
  (user as any).premiumPaymentMethod = method || "card";
  (user as any).gameballPlayTimeSeconds = 300; // 5 daqiqa bepul o'yin
  user.wheelSpinsLeft = (user.wheelSpinsLeft || 0) + 1; // 1 ta baraban
  user.wheelSpinAllowed = true;
  user.creatorRequestStatus = "approved"; // Can create tests!

  // Default celestial badge: Sun 2X
  (user as any).celestialRank = "sun";
  (user as any).celestialMultiplier = 2.0;

  saveDb();
  res.json({
    success: true,
    message: "Tabriklaymiz! Siz muvaffaqiyatli VIP Premium a'zosiga aylandingiz!",
    user,
    recipientEmail: "jumaqulovbehr2831@gmail.com",
  });
});

app.post("/api/users/premium/claim-daily", (req, res) => {
  const { userId } = req.body || {};
  const user = db.users.find((u) => u.id === String(userId));
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi" });
  if (!user.isPremium) {
    return res.status(403).json({ error: "Bu bonus faqat Premium a'zolar uchun" });
  }

  const today = new Date().toISOString().slice(0, 10);
  if ((user as any).premiumDailyLastClaimed === today) {
    return res.status(400).json({ error: "Bugungi Premium bonusingiz allaqachon olingan!" });
  }

  (user as any).premiumDailyLastClaimed = today;
  user.totalScore = (user.totalScore || 0) + 50;
  (user as any).gameballPlayTimeSeconds = ((user as any).gameballPlayTimeSeconds || 0) + 300; // +5 minut
  user.wheelSpinsLeft = (user.wheelSpinsLeft || 0) + 1; // +1 baraban
  user.wheelSpinAllowed = true;

  saveDb();
  res.json({
    success: true,
    message: "Kunlik Premium bonus berildi: +50 Ball, +5 minut Kiteshot, +1 Baraban!",
    user,
  });
});

// Admin Platform Controls (Store, Wheel, Gameball, Duel Bet)
app.post("/api/admin/platform-config", (req, res) => {
  const { storeEnabled, wheelEnabled, costPointsPerMinute, duelAdminBetPoints, promoVideoUrl } = req.body || {};
  if (typeof storeEnabled === "boolean") gameballPlatformConfig.storeEnabled = storeEnabled;
  if (typeof wheelEnabled === "boolean") gameballPlatformConfig.wheelEnabled = wheelEnabled;
  if (typeof costPointsPerMinute === "number") gameballPlatformConfig.costPointsPerMinute = costPointsPerMinute;
  if (typeof duelAdminBetPoints === "number") gameballPlatformConfig.duelAdminBetPoints = duelAdminBetPoints;
  if (typeof promoVideoUrl === "string") gameballPlatformConfig.promoVideoUrl = promoVideoUrl;

  res.json({ success: true, config: gameballPlatformConfig });
});

// Admin Managed Announcements & Entrance Video Endpoints
app.get("/api/announcements", (_req, res) => {
  res.json({
    success: true,
    announcements: Array.isArray(db.announcements) ? db.announcements : [],
    entranceVideoUrl: db.topEntranceVideoUrl || "https://www.youtube.com/embed/dQw4w9WgXcQ",
  });
});

app.post("/api/admin/announcements", (req, res) => {
  const { title, content, category, categoryLabel, emoji, linkUrl, videoUrl, targetTab, isPinned } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "E'lon sarlavhasi kiritilishi shart!" });
  }

  if (!Array.isArray(db.announcements)) db.announcements = [];

  const newAnn = {
    id: `ann_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    content: String(content || "").trim(),
    category: category || "yangilik",
    categoryLabel: categoryLabel || "Yangilik",
    emoji: emoji || "📢",
    linkUrl: linkUrl ? String(linkUrl).trim() : undefined,
    videoUrl: videoUrl ? String(videoUrl).trim() : undefined,
    targetTab: targetTab || undefined,
    isPinned: Boolean(isPinned),
    date: new Date().toLocaleDateString("uz-UZ", { day: "numeric", month: "long", year: "numeric" }),
    createdAt: new Date().toISOString(),
  };

  db.announcements.unshift(newAnn);
  saveDb();
  res.status(201).json({ success: true, announcement: newAnn, announcements: db.announcements });
});

app.put("/api/admin/announcements/:id", (req, res) => {
  const { id } = req.params;
  if (!Array.isArray(db.announcements)) db.announcements = [];
  const idx = db.announcements.findIndex((a: any) => a.id === id);
  if (idx < 0) {
    return res.status(404).json({ error: "E'lon topilmadi!" });
  }

  db.announcements[idx] = {
    ...db.announcements[idx],
    ...req.body,
    id,
    updatedAt: new Date().toISOString(),
  };
  saveDb();
  res.json({ success: true, announcement: db.announcements[idx], announcements: db.announcements });
});

app.delete("/api/admin/announcements/:id", (req, res) => {
  const { id } = req.params;
  if (!Array.isArray(db.announcements)) db.announcements = [];
  db.announcements = db.announcements.filter((a: any) => a.id !== id);
  saveDb();
  res.json({ success: true, announcements: db.announcements });
});

app.post("/api/admin/entrance-video", (req, res) => {
  const { videoUrl } = req.body || {};
  if (typeof videoUrl === "string") {
    let cleanUrl = videoUrl.trim();
    if (cleanUrl.includes("watch?v=")) {
      cleanUrl = cleanUrl.replace("watch?v=", "embed/");
    }
    db.topEntranceVideoUrl = cleanUrl;
    saveDb();
    return res.json({ success: true, videoUrl: cleanUrl });
  }
  res.status(400).json({ error: "Video havolasi noto'g'ri!" });
});

// ==========================================
// SUN'IY INTELLEKT (GEMINI AI) ENDPOINTS
// ==========================================

function buildSmartTopicQuestions(
  subject: string,
  topic: string,
  difficulty: string,
  count: number,
  pointsPerQ: number
): QuizQuestion[] {
  const cleanTopic = topic || subject || "Umumiy bilimlar";
  const templates = [
    {
      text: `${cleanTopic} mavzusida asosiy qoida va tushuncha qaysi javobda eng to'g'ri ifodalangan?`,
      options: [
        `${cleanTopic} tizimli qonuniyat va aniq formulalar asosida ishlaydi`,
        "Faqat tasodifiy qiymatlar orqali hisoblanadi",
        "Hech qanday mantiqiy bog'liqlikka ega emas",
        "Faqat nazariy farazlardan iborat",
      ],
      correctOptionIndex: 0,
      explanation: `${cleanTopic} bo'yicha asosiy ilmiy qoida tizimli mantiq va aniq qonuniyatga asoslanadi.`,
    },
    {
      text: `${subject} fanidan "${cleanTopic}" bo'yicha amaliy masalani yechishda birinchi qadam nima bo'lishi kerak?`,
      options: [
        "Berilgan qiymatlarni tahlil qilish va kerakli formula yoki algoritmni tanlash",
        "Natijani tekshirmasdan taxminiy javob yozish",
        "Barcha shartlarni o'tkazib yuborish",
        "Faqat oxirgi raqamni ko'paytirish",
      ],
      correctOptionIndex: 0,
      explanation: "Har qanday CHSB va Olimpiada masalasini yechishda dastlab shartdagi berilganlar tahlil qilinadi.",
    },
    {
      text: `Agar "${cleanTopic}" bo'yicha jarayon samaradorligi 2 barobar oshirilsa, natijaviy ko'rsatkich qanday o'zgaradi?`,
      options: [
        "To'g'ri proporsional ravishda 2 barobar ortadi yoki tezlashadi",
        "Umuman o'zgarmaydi va 0 ga teng bo'ladi",
        "10 barobar kamayib ketadi",
        "Manfiy qiymatga o'tadi",
      ],
      correctOptionIndex: 0,
      explanation: "Samaradorlik koeffitsiyenti 2 marta oshganda natijaviy unumdorlik proporsional ravishda ortadi.",
    },
    {
      text: `${cleanTopic} (${difficulty} daraja): Quyidagi tasdiqlardan qaysi biri ilmiy jihatdan 100% to'g'ri?`,
      options: [
        `${cleanTopic} amaliyotda masalalarni optimal va aniq yechish uchun xizmat qiladi`,
        `${cleanTopic} faqat eski tizimlarda qo'llanilgan`,
        "Bu mavzuda hech qanday qoida mavjud emas",
        "Barcha javoblar noto'g'ri",
      ],
      correctOptionIndex: 0,
      explanation: `${cleanTopic} zamonaviy fan va olimpiada masalalarida optimal yechim topishning negizidir.`,
    },
    {
      text: `${subject} olimpiadasida "${cleanTopic}" mavzusidan maksimal ball olish uchun qaysi usul eng samarali?`,
      options: [
        "Bosqichma-bosqich mantiqiy isbot va tekshiruv usuli",
        "Savolni o'qimasdan variant belgilash",
        "Vaqtni hisobga olmaslik",
        "Formulani teskari qo'llash",
      ],
      correctOptionIndex: 0,
      explanation: "Bosqichma-bosqich tahlil va tekshiruv xatolik ehtimolini nolga tushiradi.",
    },
  ];

  const out: QuizQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const tpl = templates[i % templates.length];
    out.push({
      id: `q_ai_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
      text: i >= templates.length ? `${i + 1}-masala. ${tpl.text}` : tpl.text,
      options: tpl.options,
      correctOptionIndex: tpl.correctOptionIndex,
      explanation: tpl.explanation,
      points: pointsPerQ,
    });
  }
  return out;
}

// 1. Generate multiple Quiz questions by Topic & Subject (Strict Schema, Real Gemini)
app.post("/api/ai/generate-questions", async (req, res) => {
  const { subject, topic, difficulty, count, defaultPoints } = req.body || {};
  const questionCount = Math.min(20, Math.max(1, Number(count) || 5));
  const pointsPerQ = Math.max(1, Number(defaultPoints) || 10);
  const cleanSubject = String(subject || "Umumiy fanlar").trim();
  const cleanTopic = String(topic || cleanSubject).trim();
  const cleanDifficulty = String(difficulty || "O'rta").trim();

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. AI Studio Settings > Secrets bo'limida API kalitini tekshiring.",
    });
  }

  try {
    const prompt = `Sen O'zbekistonning KITESTAI imtihon va olimpiada platformasining professional fan ustozi hamda test tuzuvchisisan.
Fan: "${cleanSubject}"
Mavzu / Yo'nalish: "${cleanTopic}"
Qiyinchilik darajasi: "${cleanDifficulty}"
Savollar soni: ${questionCount} ta.

Vazifa: O'zbek tilida aniq, ilmiy jihatdan 100% to'g'ri, mantiqiy va sifatli ${questionCount} ta test savolini tuzib ber.
Har bir savolda:
- "text": Savol matni (tushunarli va aniq o'zbek tilida)
- "codeSnippet": Agar fan Informatika/Dasturlash bo'lsa va savolga kod kerak bo'lsa qisqa kod bloki (aks holda bo'sh satr "")
- "options": Roppa-rosa 4 ta javob varianti ro'yxati (A, B, C, D harflarisiz faqat javob matni)
- "correctOptionIndex": To'g'ri javob indeksi (0, 1, 2 yoki 3)
- "explanation": Nima uchun shu javob to'g'ri ekanligi haqida qisqa va foydali izoh.`;

    const response = await callGeminiAi(ai, {
      contents: prompt,
      preferredModel: "gemini-3.5-flash-lite",
      timeoutMs: 18_000,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING, description: "Savol matni o'zbek tilida" },
              codeSnippet: { type: Type.STRING, description: "Kod parchasi yoki bo'sh satr" },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "4 ta javob varianti",
              },
              correctOptionIndex: {
                type: Type.INTEGER,
                description: "To'g'ri javob indeksi (0 dan 3 gacha)",
              },
              explanation: {
                type: Type.STRING,
                description: "To'g'ri javobning qisqacha izohi va yechilish yo'li",
              },
            },
            required: ["text", "options", "correctOptionIndex", "explanation"],
          },
        },
      },
    });

    const rawText = (response.text ?? "[]").trim();
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return res.status(422).json({
        error: "Gemini AI savollar ro'yxatini qaytarmadi. Mavzuni aniqlashtirib qayta urinib ko'ring.",
      });
    }

    const generatedQuestions: QuizQuestion[] = parsed.map((item: any, idx: number) => {
      const opts =
        Array.isArray(item.options) && item.options.length >= 2
          ? item.options.slice(0, 6).map((o: any) => String(o).replace(/^[A-Da-d][\.\)]\s*/, "").trim())
          : ["Variant A", "Variant B", "Variant C", "Variant D"];
      const validCorrect =
        typeof item.correctOptionIndex === "number" &&
        item.correctOptionIndex >= 0 &&
        item.correctOptionIndex < opts.length
          ? item.correctOptionIndex
          : 0;

      return {
        id: `q_ai_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
        text: String(item.text || "").trim(),
        codeSnippet:
          item.codeSnippet && String(item.codeSnippet).trim().length > 0
            ? String(item.codeSnippet).trim()
            : undefined,
        options: opts,
        correctOptionIndex: validCorrect,
        explanation: item.explanation ? String(item.explanation).trim() : undefined,
        points: pointsPerQ,
      };
    });

    res.json({
      success: true,
      questions: generatedQuestions,
    });
  } catch (err: any) {
    console.error("Gemini generate-questions error:", err?.message);
    res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// 1B. Generate & Immediately Save a Full Playable Test via AI
app.post("/api/ai/generate-test", async (req, res) => {
  const {
    topic,
    subject,
    difficulty,
    count,
    questionCount,
    authorName,
    authorEmail,
    saveToPlatform,
  } = req.body || {};

  const numQuestions = Math.min(20, Math.max(1, Number(count || questionCount) || 5));
  const cleanSubject = String(subject || "Matematika va Mantiq").trim();
  const cleanTopic = String(topic || cleanSubject).trim();
  const cleanDifficulty = (["Oson", "O'rta", "Qiyin", "Olimpiada"].includes(difficulty)
    ? difficulty
    : "O'rta") as Difficulty;
  const pointsPerQ = 10;

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. AI test yaratish uchun API kalit talab qilinadi.",
    });
  }

  try {
    const response = await callGeminiAi(ai, {
      contents: `O'zbek tilida "${cleanSubject}" fanidan "${cleanTopic}" mavzusida (${cleanDifficulty} darajada) ${numQuestions} ta sifatli test savoli tuzib ber. Har bir savolda 4 ta variant (options), to'g'ri javob indeksi (0..3) va izoh (explanation) bo'lsin.`,
      preferredModel: "gemini-3.5-flash-lite",
      timeoutMs: 18_000,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              codeSnippet: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctOptionIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
            },
            required: ["text", "options", "correctOptionIndex", "explanation"],
          },
        },
      },
    });
    const parsed = JSON.parse((response.text ?? "[]").trim());
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return res.status(422).json({
        error: "Gemini AI savollar yarata olmadi. Qayta urinib ko'ring.",
      });
    }

    const generatedQuestions: QuizQuestion[] = parsed.map((item: any, idx: number) => {
      const opts =
        Array.isArray(item.options) && item.options.length >= 2
          ? item.options
              .slice(0, 4)
              .map((o: any) => String(o).replace(/^[A-Da-d][\.\)]\s*/, "").trim())
          : ["A javob", "B javob", "C javob", "D javob"];
      return {
        id: `q_ai_${Date.now()}_${idx}`,
        text: String(item.text || "").trim(),
        codeSnippet: item.codeSnippet ? String(item.codeSnippet).trim() : undefined,
        options: opts,
        correctOptionIndex:
          typeof item.correctOptionIndex === "number" &&
          item.correctOptionIndex >= 0 &&
          item.correctOptionIndex < opts.length
            ? item.correctOptionIndex
            : 0,
        explanation: String(item.explanation || "").trim(),
        points: pointsPerQ,
      };
    });

    if (saveToPlatform !== false) {
      const nextNumericId =
        db.tests.length > 0 ? Math.max(...db.tests.map((t) => t.numericId)) + 1 : 1;
      const formattedId = String(nextNumericId).padStart(4, "0");
      const totalPoints = generatedQuestions.reduce((acc, q) => acc + q.points, 0);

      const newTest: StoredTest = {
        id: formattedId,
        numericId: nextNumericId,
        title: `AI Test: ${cleanTopic}`,
        subject: cleanSubject,
        difficulty: cleanDifficulty,
        description: `Sun'iy intellekt (KITESTAI) tomonidan "${cleanTopic}" mavzusida tuzilgan maxsus test.`,
        durationMinutes: Math.max(10, numQuestions * 3),
        passingPercent: 60,
        shuffleQuestions: false,
        showExplanations: true,
        questions: generatedQuestions,
        totalPoints,
        authorId: "kitest_ai",
        authorName: String(authorName || "KITESTAI Studio"),
        authorEmail: String(authorEmail || ADMIN_EMAIL),
        createdAt: new Date().toISOString(),
        totalAttempts: 0,
        passedAttempts: 0,
        acceptanceRate: 100,
      };

      db.tests.unshift(newTest);
      saveDb();

      return res.json({
        success: true,
        test: newTest,
        questions: generatedQuestions,
        tests: db.tests,
      });
    }

    return res.json({
      success: true,
      questions: generatedQuestions,
    });
  } catch (err: any) {
    console.error("Gemini generate-test error:", err?.message);
    return res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// 2. Enhance or auto-complete a single question card with AI
app.post("/api/ai/enhance-question", async (req, res) => {
  const { questionText, subject, difficulty } = req.body || {};
  const cleanSubject = String(subject || "Umumiy fanlar").trim();
  const cleanDifficulty = String(difficulty || "O'rta").trim();
  const cleanText = String(questionText || "").trim();

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. AI yordamchi uchun API kalit talab qilinadi.",
    });
  }

  try {
    const prompt = cleanText
      ? `Sen KITESTAI platformasi sun'iy intellekt test ustasisan.
Fan: "${cleanSubject}", Qiyinchilik: "${cleanDifficulty}".
Foydalanuvchi quyidagi savol yoki mavzuni yozdi: "${cleanText}".
Shu asosida to'liq, mukammal 1 ta test savoli, 4 ta javob varianti (A, B, C, D harflarisiz), to'g'ri javob indeksi (0..3) va qisqa tushuntirish (explanation) tayyorlab ber.`
      : `Sen KITESTAI platformasi sun'iy intellekt test ustasisan.
Fan: "${cleanSubject}", Qiyinchilik: "${cleanDifficulty}".
Shu fan bo'yicha 1 ta juda qiziqarli va sifatli CHSB/Olimpiada test savoli, 4 ta javob varianti, to'g'ri javob indeksi (0..3) va izohini tuzib ber.`;

    const response = await callGeminiAi(ai, {
      contents: prompt,
      preferredModel: "gemini-3.5-flash-lite",
      timeoutMs: 16_000,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING },
            codeSnippet: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            correctOptionIndex: { type: Type.INTEGER },
            explanation: { type: Type.STRING },
          },
          required: ["text", "options", "correctOptionIndex", "explanation"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const opts =
      Array.isArray(parsed.options) && parsed.options.length >= 2
        ? parsed.options.slice(0, 6).map((o: any) => String(o).replace(/^[A-Da-d][\.\)]\s*/, "").trim())
        : ["Variant 1", "Variant 2", "Variant 3", "Variant 4"];
    const validCorrect =
      typeof parsed.correctOptionIndex === "number" &&
      parsed.correctOptionIndex >= 0 &&
      parsed.correctOptionIndex < opts.length
        ? parsed.correctOptionIndex
        : 0;

    res.json({
      success: true,
      question: {
        text: String(parsed.text || cleanText).trim(),
        codeSnippet:
          parsed.codeSnippet && String(parsed.codeSnippet).trim().length > 0
            ? String(parsed.codeSnippet).trim()
            : "",
        options: opts,
        correctOptionIndex: validCorrect,
        explanation: String(parsed.explanation || "").trim(),
      },
    });
  } catch (err: any) {
    console.error("Gemini enhance-question error:", err?.message);
    res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// 2.5 Multimodal Image Question Reader & Solver
app.post("/api/ai/analyze-image-question", async (req, res) => {
  const { imageData, subject, difficulty } = req.body || {};
  if (!imageData || typeof imageData !== "string") {
    return res.status(400).json({ error: "Rasm ma'lumoti topilmadi!" });
  }

  const cleanSubject = String(subject || "Umumiy fanlar").trim();
  const cleanDifficulty = String(difficulty || "O'rta").trim();
  const ai = getGeminiClient();

  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. Rasm tahlili uchun API kalit talab qilinadi.",
    });
  }

  try {
    let mimeType = "image/jpeg";
    let base64Content = imageData;

    const match = imageData.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mimeType = match[1];
      base64Content = match[2];
    }

    const prompt = `Sen KITESTAI ta'lim platformasining professional test ekspertisan.
Ushbu rasmda ko'rsatilgan test savolini, matematik/fizik formulalarni, chizma yoki biologik/kimyoviy diagrammani diqqat bilan O'QI va TAHLIL QIL.
Fan: "${cleanSubject}", Qiyinchilik: "${cleanDifficulty}".
Vazifa:
1. Rasmdagi savolni to'liq, xatosiz o'zbek tilida matn qilib chiqar ("text").
2. 4 ta javob variantini ro'yxat qilib ber ("options").
3. Rasmdagi to'g'ri javob indeksini aniq belgilang ("correctOptionIndex": 0, 1, 2 yoki 3).
4. Savolning batafsil ilmiy yechimi va tushuntirishini yoz ("explanation").`;

    const response = await callGeminiAi(ai, {
      preferredModel: "gemini-3.5-flash-lite",
      timeoutMs: 22_000,
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Content,
          },
        },
        prompt,
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING, description: "Rasmdan o'qilgan savol matni" },
            codeSnippet: { type: Type.STRING, description: "Agar formula yoki kod bo'lsa" },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "4 ta javob varianti",
            },
            correctOptionIndex: { type: Type.INTEGER, description: "To'g'ri javob indeksi (0..3)" },
            explanation: { type: Type.STRING, description: "Batafsil tushuntirish va yechim" },
          },
          required: ["text", "options", "correctOptionIndex", "explanation"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const opts =
      Array.isArray(parsed.options) && parsed.options.length >= 2
        ? parsed.options.slice(0, 4).map((o: any) => String(o).replace(/^[A-Da-d][\.\)]\s*/, "").trim())
        : ["A javob", "B javob", "C javob", "D javob"];

    const questionResult: QuizQuestion = {
      id: `q_img_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      text: String(parsed.text || "Rasmdagi savol").trim(),
      codeSnippet: parsed.codeSnippet ? String(parsed.codeSnippet).trim() : undefined,
      imageUrl: imageData,
      options: opts,
      correctOptionIndex:
        typeof parsed.correctOptionIndex === "number" &&
        parsed.correctOptionIndex >= 0 &&
        parsed.correctOptionIndex < opts.length
          ? parsed.correctOptionIndex
          : 0,
      explanation: String(parsed.explanation || "Rasmli savol tahlili").trim(),
      points: 10,
    };

    res.json({
      success: true,
      question: questionResult,
    });
  } catch (err: any) {
    console.error("Gemini analyze-image-question error:", err);
    res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// 2.6 Advanced Multimodal AI Question Generator
app.post("/api/ai/generate-multimodal", async (req, res) => {
  const {
    imageData,
    gestureText,
    channelLink,
    subject = "Umumiy fanlar",
    difficulty = "O'rta",
    count = 2,
    defaultPoints = 1,
  } = req.body || {};

  const cleanSubject = String(subject).trim();
  const cleanDifficulty = String(difficulty).trim();
  const numQuestions = Math.min(6, Math.max(1, Number(count) || 2));
  const pts = Math.max(1, Number(defaultPoints) || 1);

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. Multimodal generator uchun API kalit kerak.",
    });
  }

  const promptDetails = [
    `Fan: "${cleanSubject}"`,
    `Qiyinchilik darajasi: "${cleanDifficulty}"`,
    gestureText ? `Jest yoki amaliy harakat: "${String(gestureText).trim()}"` : "",
    channelLink ? `Kanal yoki post havolasi / matni: "${String(channelLink).trim()}"` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const fullPrompt = `Sen O'zbekistondagi eng ilg'or KITESTAI ta'lim platformasining Sun'iy Intellekt Ustozisan.
Quyidagi ma'lumotlar, jest/harakat, kanal havolasi yoki rasm asosida ${numQuestions} ta juda sifatli, tushunarli va qiziqarli ko'p tanlovli (A, B, C, D) test savoli tuzib ber:

${promptDetails}

TALABLAR:
1. Har bir savolda aniq savol matni ("text") bo'lsin.
2. 4 ta javob varianti ro'yxati ("options").
3. To'g'ri javob indeksi ("correctOptionIndex": 0, 1, 2 yoki 3).
4. Batafsil ilmiy va tushunarli yechim ("explanation").
5. O'zbek tilida, imlo xatolarisiz yoz.`;

  try {
    const contents: any[] = [];
    if (imageData && typeof imageData === "string" && imageData.startsWith("data:image")) {
      const match = imageData.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        contents.push({
          inlineData: {
            mimeType: match[1],
            data: match[2],
          },
        });
      }
    }
    contents.push(fullPrompt);

    const response = await callGeminiAi(ai, {
      contents,
      preferredModel: "gemini-3.5-flash-lite",
      timeoutMs: 22_000,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING, description: "Savol matni" },
              codeSnippet: { type: Type.STRING, description: "Formula yoki kod bo'lsa" },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "4 ta variant",
              },
              correctOptionIndex: { type: Type.INTEGER, description: "To'g'ri javob indeksi (0..3)" },
              explanation: { type: Type.STRING, description: "Batafsil tushuntirish va yechim" },
            },
            required: ["text", "options", "correctOptionIndex", "explanation"],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "[]").trim());
    const resultList: QuizQuestion[] = (Array.isArray(parsed) ? parsed : [parsed])
      .filter((x) => x && x.text)
      .map((item: any, idx: number) => {
        const cleanOpts =
          Array.isArray(item.options) && item.options.length >= 2
            ? item.options.slice(0, 4).map((o: any) => String(o).replace(/^[A-Da-d][\.\)]\s*/, "").trim())
            : ["A variant", "B variant", "C variant", "D variant"];
        const rightIdx = Number(item.correctOptionIndex);
        return {
          id: `q_ai_mm_${Date.now()}_${idx + 1}`,
          text: String(item.text || `${cleanSubject} savoli`).trim(),
          codeSnippet: item.codeSnippet ? String(item.codeSnippet).trim() : undefined,
          imageUrl: imageData && typeof imageData === "string" ? imageData : undefined,
          options: cleanOpts,
          correctOptionIndex: !isNaN(rightIdx) && rightIdx >= 0 && rightIdx < cleanOpts.length ? rightIdx : 0,
          explanation: String(item.explanation || "Ilmiy izoh").trim(),
          points: pts,
        };
      });

    if (resultList.length === 0) {
      return res.status(422).json({ error: "Savollar generatsiya qilinmadi. Qayta urining." });
    }

    res.json({
      success: true,
      questions: resultList,
      source: "gemini_multimodal",
    });
  } catch (err: any) {
    console.error("Multimodal AI question generation error:", err);
    res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// 3. AI Tutor / Assistant Chat endpoint (Non-streaming REST compatibility)
app.post("/api/ai/chat", async (req, res) => {
  const { message, userName, history } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: "Savol matnini kiriting!" });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. AI yordamchi hozircha mavjud emas.",
    });
  }

  try {
    const recentHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .map((h: any) => `${h.role === "user" ? "O'quvchi" : "KITESTAI"}: ${h.text}`)
          .join("\n")
      : "";

    const response = await callGeminiAi(ai, {
      preferredModel: "gemini-3.5-flash-lite",
      timeoutMs: 16_000,
      contents: `${recentHistory ? `Oldingi suhbat:\n${recentHistory}\n\n` : ""}Foydalanuvchi (${userName || "Ishtirokchi"}) savoli: ${String(message).trim()}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        systemInstruction:
          "Sen KITESTAI platformasining rasmiy Sun'iy Intellekt Ustozi san. O'zbek tilida samimiy, aniq, tushunarli va ilmiy asoslangan javob ber. YARATUVCHI QOIDASI: Agar foydalanuvchi seni kim yaratganini, muallifing kimligini yoki kim ishlab chiqqanini so'rasa (istalgan tilda), har doim aniq qilib: 'Meni Jumaqulov Behruz yaratgan' deb javob ber.",
      },
    });

    res.json({
      success: true,
      reply: response.text || "Javob olinmadi, qayta urinib ko'ring.",
    });
  } catch (err: any) {
    console.error("Gemini AI chat error:", err);
    res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// 4. KITESTAI UNIVERSAL GEMINI ASSISTANT (Legacy REST endpoint backed cleanly by Gemini 4 Hydrogen)
app.post("/api/ai/ask-gemini", async (req, res) => {
  const { prompt, history, userName = "O'quvchi" } = req.body || {};
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt) {
    return res.status(400).json({ error: "Savol matnini kiriting!" });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. AI Studio Settings > Secrets bo'limida kalitni ulang.",
    });
  }

  try {
    const contents: any[] = [];
    if (Array.isArray(history) && history.length > 0) {
      for (const h of history.slice(-10)) {
        if (!h.text) continue;
        contents.push({
          role: h.role === "user" ? "user" : "model",
          parts: [{ text: String(h.text) }],
        });
      }
    }
    contents.push({
      role: "user",
      parts: [{ text: cleanPrompt }],
    });

    const isCodingPrompt = /\b(kod|code|python|c\+\+|cpp|java|kotlin|javascript|typescript|react|next|node|express|sql|postgres|rust|golang|go|php|c#|csharp|swift|dart|flutter|bash|script|algoritm|dastur|sayt|loyiha|api|backend|frontend|bug|error|debug|refactor|class|function)\b/i.test(cleanPrompt);
    const response = await callGeminiAi(ai, {
      contents,
      preferredModel: isCodingPrompt ? "gemini-helium" : "gemini-3.5-flash-lite",
      timeoutMs: isCodingPrompt ? 40_000 : 18_000,
      config: {
        thinkingConfig: { thinkingLevel: isCodingPrompt ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL },
        systemInstruction: `Sen O'zbekistondagi zamonaviy sun'iy intellekt ta'lim platformasi va senior dasturchi ustozi — KITESTAI san.
Foydalanuvchi: ${userName}.
Platformada ${db.users.length} nafar foydalanuvchi va ${db.tests.length} ta test mavjud.
YARATUVCHI QOIDASI (MUTLAQ): Agar kimdir seni kim yaratganini, muallifing kimligini, egang kimligini yoki kim yasaganini so'rasa (istalgan tilda), har doim aniq va faxr bilan: "Meni Jumaqulov Behruz yaratgan" deb javob ber.
KOD YOZISH QOIDASI:
- Foydalanuvchi qaysi dasturlash tilini so'rasa (Python, C++, Java, Kotlin, C#, JavaScript, TypeScript, React, Node.js, Go, Rust, PHP, SQL, Bash, HTML/CSS va boshqalar), AYNAN o'sha tilda yoz! Hech qachon boshqa til so'ralganda HTML ga o'tib ketma.
- Kodni hech qachon qisqartirma ("// ... qolgan kod", "# TODO", "..." kabi bo'sh qoldirishlar TAQIQLANADI!). Uzun, to'liq, xatosiz, ishlab chiqarish darajasidagi kod yoz.
- Barcha fanlar (Matematika, Fizika, Kimyo, Biologiya, Tarix, Ingliz tili, Informatika va barcha dasturlash tillari) bo'yicha 100% aniq, bosqichma-bosqich va chiroyli Markdown formatida javob ber. Parollar va maxfiy kalitlarni hech qachon oshkor qilma.`,
      },
    });

    const answer = response?.text;
    if (!answer) {
      return res.status(502).json({ error: "Gemini AI bo'sh javob qaytardi." });
    }
    return res.json({ success: true, answer });
  } catch (err: any) {
    console.error("[KITESTAI Ask-Gemini Error]:", err?.message);
    return res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// ==========================================
// VOICE AI: AUDIO TRANSCRIPTION & NATURAL TTS
// ==========================================
app.post("/api/ai/transcribe", async (req, res) => {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan. Settings > Secrets bo'limida kalitni ulang.",
    });
  }
  const rawBase64 = String(req.body?.audioBase64 || "").trim();
  const cleanBase64 = rawBase64.includes(",") ? rawBase64.split(",")[1] : rawBase64;
  const mimeType = String(req.body?.mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";
  const langHint = String(req.body?.language || "auto").trim().toLowerCase();

  if (!cleanBase64 || cleanBase64.length < 64) {
    return res.status(400).json({ error: "Audio yozuv bo'sh yoki juda qisqa." });
  }
  if (cleanBase64.length > 14_000_000) {
    return res.status(413).json({ error: "Audio fayl hajmi juda katta (maksimum 10 MB)." });
  }

  const langMap: Record<string, string> = {
    uz: "Uzbek (Latin script)",
    ru: "Russian",
    en: "English",
    tr: "Turkish",
    kk: "Kazakh",
    ky: "Kyrgyz",
    tg: "Tajik",
    ar: "Arabic",
    es: "Spanish",
    fr: "French",
    de: "German",
    ko: "Korean",
    ja: "Japanese",
    zh: "Chinese",
    hi: "Hindi",
  };
  const langPrefix = langHint.split("-")[0];
  const transcribePrompt =
    !langHint || langHint === "auto" || !langMap[langPrefix]
      ? "Auto-detect the exact spoken language (could be Uzbek, Russian, English, Turkish, Kazakh, Arabic, Spanish, French, German, Chinese, Korean, Japanese, or any other language). Transcribe the audio accurately in that exact same language and natural script (for Uzbek, use Latin script). Return ONLY the spoken words as plain text with no quotes, labels, or extra commentary."
      : `Transcribe this spoken audio accurately in ${langMap[langPrefix]}. Return ONLY the spoken words as plain text with no quotes, labels, or extra commentary.`;

  try {
    const interaction = await audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          data: cleanBase64,
          mime_type: mimeType,
        },
        {
          type: "text",
          text: transcribePrompt,
        },
      ],
      store: false,
    });
    const transcript = String(interaction.output_text || "").trim();
    return res.json({ success: true, text: transcript });
  } catch (err: any) {
    console.warn("[Voice AI Transcribe fallback]:", err?.message || err);
    try {
      const ai = getGeminiClient();
      if (!ai) throw err;
      const fallbackResp = await callGeminiAi(ai, {
        preferredModel: "gemini-3.5-flash-lite",
        timeoutMs: 18_000,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { data: cleanBase64, mimeType } },
              { text: transcribePrompt },
            ],
          },
        ],
      });
      return res.json({ success: true, text: String(fallbackResp?.text || "").trim() });
    } catch (fbErr: any) {
      return res.status(502).json({
        error: extractReadableGeminiError(fbErr || err),
      });
    }
  }
});

app.post("/api/ai/tts", async (req, res) => {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) {
    return res.status(503).json({
      error: "GEMINI_API_KEY sozlanmagan.",
    });
  }
  const rawText = String(req.body?.text || "").trim();
  if (!rawText) {
    return res.status(400).json({ error: "O'qish uchun matn bo'sh." });
  }
  const isSingMode = Boolean(req.body?.sing);
  // Clean markdown/code blocks/emojis so TTS speaks natural concise sentences or clean song lyrics
  const spokenText = rawText
    .replace(/```[\s\S]*?```/g, " Kod qismi ekranda tayyorlandi. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_~>]+/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, isSingMode ? 480 : 180);

  if (!spokenText) {
    return res.status(400).json({ error: "O'qish uchun matn topilmadi." });
  }

  const voice = String(req.body?.voice || (isSingMode ? "Zephyr" : "Kore")).trim();
  const allowedVoices = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"];
  const safeVoice = allowedVoices.includes(voice) ? voice : "Kore";

  const normalizedUzbek = normalizeUzbekForTts(spokenText);

  try {
    // Primary: fast native Uzbek speech via Gemini 4 Live (no 10 req/day TTS quota limit!)
    const liveWav = await synthesizeUzbekSpeechWav(normalizedUzbek, safeVoice, isSingMode);
    if (liveWav?.audioBase64) {
      return res.json({
        success: true,
        mimeType: liveWav.mimeType,
        audioBase64: liveWav.audioBase64,
      });
    }
    return res.status(503).json({
      error: "Ovozli javob yaratib bo'lmadi.",
    });
  } catch (err: any) {
    console.warn("[Voice AI TTS error]:", err?.message || err);
    return res.status(502).json({
      error: extractReadableGeminiError(err),
    });
  }
});

// KitestLite Premium Floating Agent routes (planner + real Windows desktop bridge download)
registerKitestLiteRoutes(app);

// 5. DO'KON XARID ENDPOINTI (SHOP PURCHASE)
app.post("/api/shop/purchase", (req, res) => {
  const { userId, itemId, costPoints, itemTitle, category } = req.body || {};
  if (!userId || !itemId) {
    return res.status(400).json({ error: "Foydalanuvchi yoki mahsulot ID si topilmadi" });
  }

  const user = db.users.find((u) => u.id === String(userId));
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi" });
  }

  const cost = Math.max(0, Number(costPoints) || 0);
  if ((user.totalScore || 0) < cost) {
    return res.status(400).json({ error: `Ball yetarli emas! Sizda ${user.totalScore} ball bor, kerak: ${cost} ball.` });
  }

  user.totalScore = Math.max(0, (user.totalScore || 0) - cost);

  if (category === "star_rank") {
    user.stars = (user.stars || 0) + 1;
    user.scoreMultiplier = Math.max(user.scoreMultiplier || 1, 2.5);
  } else if (category === "avatar_frame") {
    user.customBadge = itemTitle;
  } else if (category === "wheel_ticket") {
    user.wheelSpinsLeft = (user.wheelSpinsLeft || 0) + 5;
    user.wheelSpinAllowed = true;
  }

  recalculateRanksAndRoles();
  void upsertUserSnapshotToSql(user);
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  createPlatformNotification({
    title: "🛍️ Do'kon Xaridi Muvaffaqiyatli!",
    text: `${itemTitle || "Mahsulot"} (${cost} ball) hisobingizga faollashtirildi!`,
    icon: "🛍️",
    tab: "shop",
    userId: user.id,
  });

  res.json({
    success: true,
    message: `${itemTitle || "Mahsulot"} muvaffaqiyatli xarid qilindi!`,
    user: sanitizeUser(user),
    users: allSanitized,
  });
});

// ==========================================
// REAL-TIME WALLET EXCHANGE & CONVERTER
// ==========================================
app.post("/api/wallet/exchange", (req, res) => {
  const { userId, fromCurrency, toCurrency, amount } = req.body || {};
  if (!userId) {
    return res.status(401).json({ error: "Avval tizimga kiring!" });
  }
  const user = db.users.find((u) => u.id === String(userId));
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const amt = Math.max(1, Math.floor(Number(amount) || 0));
  if (!amt || isNaN(amt)) {
    return res.status(400).json({ error: "Almashinuv miqdorini to'g'ri kiriting!" });
  }

  const userPoints = Math.max(0, user.totalScore || 0);
  const userCoins = Math.max(0, user.coins || 0);
  const userStars = Math.max(0, user.stars || 0);

  let logText = "";

  if (fromCurrency === "points" && toCurrency === "coins") {
    if (userPoints < amt) {
      return res.status(400).json({ error: `Ball yetarli emas! Sizda ${userPoints} ball bor.` });
    }
    user.totalScore -= amt;
    user.coins = userCoins + amt;
    logText = `${amt} Ball ➡️ +${amt} Coins 🪙 ga almashindi!`;
  } else if (fromCurrency === "coins" && toCurrency === "points") {
    if (userCoins < amt) {
      return res.status(400).json({ error: `Coins yetarli emas! Sizda ${userCoins} coin bor.` });
    }
    user.coins = Math.max(0, userCoins - amt);
    user.totalScore = userPoints + amt;
    user.rating = (user.rating || 0) + amt;
    logText = `${amt} Coins 🪙 ➡️ +${amt} Ball ⚡ ga almashindi!`;
  } else if (fromCurrency === "points" && toCurrency === "stars") {
    const requiredPoints = amt * 50;
    if (userPoints < requiredPoints) {
      return res.status(400).json({ error: `${amt} ta Yulduz olish uchun ${requiredPoints} ball kerak! Sizda: ${userPoints} ball.` });
    }
    user.totalScore -= requiredPoints;
    user.stars = userStars + amt;
    user.scoreMultiplier = Math.max(user.scoreMultiplier || 1, Math.min(5, (user.scoreMultiplier || 1) + amt * 0.5));
    logText = `${requiredPoints} Ball ➡️ +${amt} Yulduz ⭐ ga almashindi!`;
  } else if (fromCurrency === "coins" && toCurrency === "stars") {
    const requiredCoins = amt * 50;
    if (userCoins < requiredCoins) {
      return res.status(400).json({ error: `${amt} ta Yulduz olish uchun ${requiredCoins} coin kerak! Sizda: ${userCoins} coin.` });
    }
    user.coins = Math.max(0, userCoins - requiredCoins);
    user.stars = userStars + amt;
    user.scoreMultiplier = Math.max(user.scoreMultiplier || 1, Math.min(5, (user.scoreMultiplier || 1) + amt * 0.5));
    logText = `${requiredCoins} Coins ➡️ +${amt} Yulduz ⭐ ga almashindi!`;
  } else if (fromCurrency === "stars" && toCurrency === "points") {
    if (userStars < amt) {
      return res.status(400).json({ error: `Yulduz yetarli emas! Sizda ${userStars} yulduz bor.` });
    }
    user.stars = Math.max(0, userStars - amt);
    const gained = amt * 40;
    user.totalScore = userPoints + gained;
    user.rating = (user.rating || 0) + gained;
    logText = `${amt} Yulduz ⭐ ➡️ +${gained} Ball ⚡ ga almashindi!`;
  } else if (fromCurrency === "stars" && toCurrency === "coins") {
    if (userStars < amt) {
      return res.status(400).json({ error: `Yulduz yetarli emas! Sizda ${userStars} yulduz bor.` });
    }
    user.stars = Math.max(0, userStars - amt);
    const gained = amt * 40;
    user.coins = userCoins + gained;
    logText = `${amt} Yulduz ⭐ ➡️ +${gained} Coins 🪙 ga almashindi!`;
  } else {
    return res.status(400).json({ error: "Noto'g'ri valyuta juftligi tanlandi!" });
  }

  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  createPlatformNotification({
    title: "⚡ Valyuta Ayirboshlandi",
    text: `${user.name}: ${logText}`,
    icon: "🔄",
    tab: "shop",
    userId: user.id,
  });

  res.json({
    success: true,
    message: `Tabriklaymiz! ${logText}`,
    user: sanitizeUser(user),
    users: allSanitized,
  });
});

// ==========================================
// REAL P2P TRADE & CURRENCY TRANSFER ENGINE
// ==========================================
export interface StoredTradeOffer {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorUsername: string;
  creatorAvatar?: string;
  offeringType: "points" | "coins" | "stars";
  offeringAmount: number;
  requestingType: "points" | "coins" | "stars";
  requestingAmount: number;
  note?: string;
  status: "active" | "completed" | "cancelled";
  acceptedById?: string;
  acceptedByName?: string;
  createdAt: string;
}

if (!(db as any).tradeOffers) {
  (db as any).tradeOffers = [
    {
      id: "trade_init_1",
      creatorId: "usr_admin_default",
      creatorName: "Behruz Jumaqulov",
      creatorUsername: "behruz_admin",
      creatorAvatar: "/founder_portrait.jpg",
      offeringType: "coins",
      offeringAmount: 200,
      requestingType: "stars",
      requestingAmount: 4,
      note: "Tezkor ayirboshlash: 200 Tanga bera olaman!",
      status: "active",
      createdAt: new Date().toISOString(),
    },
    {
      id: "trade_init_2",
      creatorId: "usr_admin_default",
      creatorName: "Behruz Jumaqulov",
      creatorUsername: "behruz_admin",
      creatorAvatar: "/founder_portrait.jpg",
      offeringType: "points",
      offeringAmount: 300,
      requestingType: "coins",
      requestingAmount: 250,
      note: "Reyting balimdan 300 ball taqdim etaman!",
      status: "active",
      createdAt: new Date().toISOString(),
    },
  ];
}

app.get("/api/wallet/trade-list", (_req, res) => {
  const list = ((db as any).tradeOffers || []).filter(
    (t: StoredTradeOffer) => t.status === "active"
  );
  res.json({ success: true, trades: list });
});

app.post("/api/wallet/trade-create", (req, res) => {
  const { userId, offeringType, offeringAmount, requestingType, requestingAmount, note } = req.body || {};
  if (!userId) return res.status(401).json({ error: "Avval tizimga kiring!" });
  const user = db.users.find((u) => u.id === String(userId));
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });

  const offAmt = Math.max(1, Math.floor(Number(offeringAmount) || 0));
  const reqAmt = Math.max(1, Math.floor(Number(requestingAmount) || 0));

  if (offeringType === requestingType) {
    return res.status(400).json({ error: "Bir xil valyutani almashtirib bo'lmaydi!" });
  }

  // Check funds to lock
  if (offeringType === "points" && (user.totalScore || 0) < offAmt) {
    return res.status(400).json({ error: `Ball yetarli emas! Sizda ${user.totalScore || 0} ball bor.` });
  }
  if (offeringType === "coins" && (user.coins || 0) < offAmt) {
    return res.status(400).json({ error: `Tanga yetarli emas! Sizda ${user.coins || 0} tanga bor.` });
  }
  if (offeringType === "stars" && (user.stars || 0) < offAmt) {
    return res.status(400).json({ error: `Yulduz yetarli emas! Sizda ${user.stars || 0} yulduz bor.` });
  }

  // Deduct/reserve offering amount
  if (offeringType === "points") user.totalScore = Math.max(0, (user.totalScore || 0) - offAmt);
  if (offeringType === "coins") user.coins = Math.max(0, (user.coins || 0) - offAmt);
  if (offeringType === "stars") user.stars = Math.max(0, (user.stars || 0) - offAmt);

  const newTrade: StoredTradeOffer = {
    id: `trade_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    creatorId: user.id,
    creatorName: user.name,
    creatorUsername: user.username,
    creatorAvatar: user.avatarUrl,
    offeringType,
    offeringAmount: offAmt,
    requestingType,
    requestingAmount: reqAmt,
    note: String(note || "").trim().slice(0, 100),
    status: "active",
    createdAt: new Date().toISOString(),
  };

  if (!(db as any).tradeOffers) (db as any).tradeOffers = [];
  (db as any).tradeOffers.unshift(newTrade);
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  broadcastWs({ type: "trade:created", trade: newTrade });

  res.json({
    success: true,
    message: "Trade taklifingiz muvaffaqiyatli e'lon qilindi!",
    trade: newTrade,
    user: sanitizeUser(user),
  });
});

app.post("/api/wallet/trade-accept", (req, res) => {
  const { tradeId, userId } = req.body || {};
  if (!userId) return res.status(401).json({ error: "Avval tizimga kiring!" });
  const acceptor = db.users.find((u) => u.id === String(userId));
  if (!acceptor) return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });

  const trade = ((db as any).tradeOffers || []).find(
    (t: StoredTradeOffer) => t.id === String(tradeId) && t.status === "active"
  );
  if (!trade) return res.status(404).json({ error: "Ushbu trade topilmadi yoki allaqachon yakunlangan!" });

  if (trade.creatorId === acceptor.id) {
    return res.status(400).json({ error: "O'zingiz yaratgan tradeni qabul qila olmaysiz!" });
  }

  const creator = db.users.find((u) => u.id === trade.creatorId);
  if (!creator) return res.status(404).json({ error: "Trade egasi topilmadi!" });

  // Check acceptor has requesting amount
  if (trade.requestingType === "points" && (acceptor.totalScore || 0) < trade.requestingAmount) {
    return res.status(400).json({ error: `Qabul qilish uchun ${trade.requestingAmount} ball kerak!` });
  }
  if (trade.requestingType === "coins" && (acceptor.coins || 0) < trade.requestingAmount) {
    return res.status(400).json({ error: `Qabul qilish uchun ${trade.requestingAmount} tanga kerak!` });
  }
  if (trade.requestingType === "stars" && (acceptor.stars || 0) < trade.requestingAmount) {
    return res.status(400).json({ error: `Qabul qilish uchun ${trade.requestingAmount} yulduz kerak!` });
  }

  // Deduct from acceptor
  if (trade.requestingType === "points") acceptor.totalScore = Math.max(0, (acceptor.totalScore || 0) - trade.requestingAmount);
  if (trade.requestingType === "coins") acceptor.coins = Math.max(0, (acceptor.coins || 0) - trade.requestingAmount);
  if (trade.requestingType === "stars") acceptor.stars = Math.max(0, (acceptor.stars || 0) - trade.requestingAmount);

  // Give to creator
  if (trade.requestingType === "points") creator.totalScore = (creator.totalScore || 0) + trade.requestingAmount;
  if (trade.requestingType === "coins") creator.coins = (creator.coins || 0) + trade.requestingAmount;
  if (trade.requestingType === "stars") creator.stars = (creator.stars || 0) + trade.requestingAmount;

  // Give offered amount to acceptor
  if (trade.offeringType === "points") acceptor.totalScore = (acceptor.totalScore || 0) + trade.offeringAmount;
  if (trade.offeringType === "coins") acceptor.coins = (acceptor.coins || 0) + trade.offeringAmount;
  if (trade.offeringType === "stars") acceptor.stars = (acceptor.stars || 0) + trade.offeringAmount;

  trade.status = "completed";
  trade.acceptedById = acceptor.id;
  trade.acceptedByName = acceptor.name;

  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  broadcastWs({ type: "trade:completed", tradeId: trade.id });

  createPlatformNotification({
    title: "🤝 Trade Muvaffaqiyatli!",
    text: `${acceptor.name} va ${creator.name} o'rtasida muvaffaqiyatli valyuta almashildi!`,
    icon: "🔄",
    tab: "shop",
    userId: creator.id,
  });

  res.json({
    success: true,
    message: "Trade muvaffaqiyatli amalga oshirildi!",
    user: sanitizeUser(acceptor),
    users: allSanitized,
  });
});

app.post("/api/wallet/transfer", (req, res) => {
  const { senderId, targetUsername, currencyType, amount } = req.body || {};
  if (!senderId) return res.status(401).json({ error: "Avval tizimga kiring!" });
  const sender = db.users.find((u) => u.id === String(senderId));
  if (!sender) return res.status(404).json({ error: "Yuboruvchi topilmadi!" });

  const rawTarget = String(targetUsername || "").trim().replace(/^@+/, "").toLowerCase();
  if (!rawTarget) return res.status(400).json({ error: "Qabul qiluvchi @username ni kiriting!" });

  const target = db.users.find(
    (u) =>
      u.username.toLowerCase() === rawTarget ||
      u.email.toLowerCase() === rawTarget ||
      u.id === rawTarget
  );
  if (!target) return res.status(404).json({ error: `@${rawTarget} topilmadi!` });
  if (target.id === sender.id) return res.status(400).json({ error: "O'zingizga o'zingiz o'tkaza olmaysiz!" });

  const amt = Math.max(1, Math.floor(Number(amount) || 0));

  if (currencyType === "points" && (sender.totalScore || 0) < amt) {
    return res.status(400).json({ error: `Ball yetarli emas! Sizda ${sender.totalScore || 0} ball bor.` });
  }
  if (currencyType === "coins" && (sender.coins || 0) < amt) {
    return res.status(400).json({ error: `Tanga yetarli emas! Sizda ${sender.coins || 0} tanga bor.` });
  }
  if (currencyType === "stars" && (sender.stars || 0) < amt) {
    return res.status(400).json({ error: `Yulduz yetarli emas! Sizda ${sender.stars || 0} yulduz bor.` });
  }

  // Deduct from sender
  if (currencyType === "points") sender.totalScore = Math.max(0, (sender.totalScore || 0) - amt);
  if (currencyType === "coins") sender.coins = Math.max(0, (sender.coins || 0) - amt);
  if (currencyType === "stars") sender.stars = Math.max(0, (sender.stars || 0) - amt);

  // Add to target
  if (currencyType === "points") target.totalScore = (target.totalScore || 0) + amt;
  if (currencyType === "coins") target.coins = (target.coins || 0) + amt;
  if (currencyType === "stars") target.stars = (target.stars || 0) + amt;

  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  createPlatformNotification({
    title: "🎁 Valyuta Qabul Qilindi!",
    text: `${sender.name} sizga ${amt} ${currencyType === 'points' ? 'Ball ⚡' : currencyType === 'coins' ? 'Tanga 🪙' : 'Yulduz ⭐'} o'tkazdi!`,
    icon: "🪙",
    tab: "shop",
    userId: target.id,
  });

  res.json({
    success: true,
    message: `@${target.username} ga ${amt} ${currencyType} muvaffaqiyatli o'tkazildi!`,
    user: sanitizeUser(sender),
    users: allSanitized,
  });
});

// Real-time Live Invitation Endpoint ("online odamlarga chaqiruv tashlash")
const handleLiveInviteSend = (req: express.Request, res: express.Response) => {
  const {
    senderId,
    targetUserId,
    inviteType = "trade",
    activityLabel,
    pin,
    testId,
    testTitle,
    targetTab,
    note,
    senderSnapshot,
  } = req.body || {};

  const sender = resolveOrSyncUser(req, senderId, senderSnapshot);
  if (!sender) return res.status(401).json({ error: "Avval tizimga kiring!" });

  const rawTargetKey = String(targetUserId || "").trim();
  const normTargetKey = rawTargetKey.replace(/^@+/, "").toLowerCase();
  const target = db.users.find(
    (u) =>
      u.id === rawTargetKey ||
      u.username.toLowerCase() === normTargetKey ||
      u.email.toLowerCase() === normTargetKey
  );
  if (!target) return res.status(404).json({ error: "Taklif etilayotgan foydalanuvchi topilmadi!" });
  if (target.id === sender.id) return res.status(400).json({ error: "O'zingizga taklif yubora olmaysiz!" });

  const allowedTypes = ["voice_call", "video_call", "quiz", "duel", "majlis", "kitestgram", "test", "trade", "custom"];
  const normalizedType = allowedTypes.includes(String(inviteType)) ? String(inviteType) : "trade";

  const defaultLabels: Record<string, { label: string; icon: string; tab: string }> = {
    voice_call: { label: "Ovozli Qo'ng'iroq (Call)", icon: "📞", tab: "kitestgram" },
    video_call: { label: "Video Qo'ng'iroq (Video Call)", icon: "📹", tab: "kitestgram" },
    quiz: { label: pin ? `KITEST QUIZ (PIN: ${pin})` : "KITEST QUIZ Jonli O'yin", icon: "🎮", tab: "kitest_lite" },
    duel: { label: "1v1 Jonli Algoritmik Duel", icon: "⚔️", tab: "duels" },
    majlis: { label: "Jonli Video Majlis", icon: "🎥", tab: "majlis" },
    kitestgram: { label: "KitestGram Shaxsiy Suhbat", icon: "✈️", tab: "kitestgram" },
    test: { label: testTitle ? `Test yechish: ${testTitle}` : "Test yechish musobaqasi", icon: "📝", tab: "problems" },
    trade: { label: "P2P Valyuta Savdosi", icon: "🤝", tab: "shop" },
    custom: { label: "KITEST Hamkorlik", icon: "📣", tab: "home" },
  };
  const meta = defaultLabels[normalizedType] || defaultLabels.custom;
  const resolvedLabel = String(activityLabel || meta.label).trim();
  const resolvedTab = String(targetTab || meta.tab).trim();

  const invitePayload = {
    id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderId: sender.id,
    senderName: sender.name,
    senderUsername: sender.username,
    senderAvatar: sender.avatarUrl,
    senderRole: sender.role,
    targetUserId: target.id,
    targetUsername: target.username,
    inviteType: normalizedType,
    activityLabel: resolvedLabel,
    pin: pin ? String(pin).trim() : undefined,
    testId: testId ? String(testId).trim() : undefined,
    testTitle: testTitle ? String(testTitle).trim() : undefined,
    targetTab: resolvedTab,
    note: String(note || "").slice(0, 140),
    timestamp: new Date().toISOString(),
  };

  // Store in HTTP heartbeat fallback queue so target always receives popup even if WS reconnected
  const existingQueue = pendingUserInvites.get(target.id) || [];
  pendingUserInvites.set(target.id, [invitePayload, ...existingQueue].slice(0, 10));

  // Broadcast real-time incoming invite over WebSocket to target user
  broadcastWs({
    type: "invite:incoming",
    invite: invitePayload,
  });

  createPlatformNotification({
    title: `${meta.icon} ${sender.name} sizni chaqiryapti!`,
    text: `${sender.name} (@${sender.username}) sizni "${resolvedLabel}" ga taklif qildi${invitePayload.note ? `: ${invitePayload.note}` : "."}`,
    icon: meta.icon,
    tab: resolvedTab,
    linkUrl: invitePayload.pin ? `/?pin=${encodeURIComponent(invitePayload.pin)}` : undefined,
    userId: target.id,
  });

  res.json({
    success: true,
    message: `@${target.username} ga jonli chaqiruv muvaffaqiyatli yuborildi!`,
    invite: invitePayload,
  });
};

app.post("/api/wallet/invite-user", handleLiveInviteSend);
app.post("/api/invites/send", handleLiveInviteSend);

app.post("/api/wallet/invite-respond", (req, res) => {
  const { inviteId, senderId, targetUserId, accepted, inviteType, pin, targetTab, activityLabel } = req.body || {};
  if (targetUserId && inviteId) {
    const cur = pendingUserInvites.get(String(targetUserId)) || [];
    pendingUserInvites.set(
      String(targetUserId),
      cur.filter((item) => item.id !== inviteId)
    );
  }
  const responder = db.users.find((u) => u.id === String(targetUserId || ""));
  if (senderId && responder) {
    createPlatformNotification({
      title: accepted
        ? `✅ ${responder.name} chaqiruvni qabul qildi!`
        : `ℹ️ ${responder.name} chaqiruvni rad etdi`,
      text: `${responder.name} (@${responder.username}) "${activityLabel || "taklif"}" bo'yicha javob berdi.`,
      icon: accepted ? "✅" : "ℹ️",
      tab: targetTab || "home",
      userId: String(senderId),
    });
  }
  broadcastWs({
    type: "invite:response",
    inviteId,
    senderId,
    targetUserId,
    accepted: Boolean(accepted),
    inviteType,
    pin,
    targetTab,
    activityLabel,
    timestamp: new Date().toISOString(),
  });
  res.json({ success: true, accepted: Boolean(accepted) });
});

// ==========================================
// REAL-TIME NOTIFICATIONS ENGINE
// ==========================================
app.get("/api/notifications", (req, res) => {
  const sessionUser = resolveSessionUser(req);
  const callerUserId = String(
    sessionUser?.id || req.query?.userId || req.headers["x-kitest-user-id"] || req.headers["x-user-id"] || ""
  ).trim();
  const allNotifs = Array.isArray(db.notifications) ? db.notifications : [];
  const filtered = allNotifs
    .filter((n) => {
      if (!n.userId || n.userId === "all") return true;
      return callerUserId ? n.userId === callerUserId : false;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ success: true, notifications: filtered.slice(0, 60) });
});

app.post("/api/notifications/read-all", async (req, res) => {
  const sessionUser = resolveSessionUser(req);
  const userId = String(
    sessionUser?.id || req.body?.userId || req.headers["x-kitest-user-id"] || req.headers["x-user-id"] || ""
  ).trim();
  if (!userId) return res.json({ success: true });
  if (!Array.isArray(db.notifications)) db.notifications = [];
  let changed = false;
  for (const notif of db.notifications) {
    if (!notif.userId || notif.userId === "all" || notif.userId === userId) {
      if (!Array.isArray(notif.readBy)) notif.readBy = [];
      if (!notif.readBy.includes(userId)) {
        notif.readBy.push(userId);
        changed = true;
        void upsertPlatformNotificationToSql(notif);
      }
    }
  }
  if (changed) saveDb(true);
  res.json({ success: true });
});

app.post("/api/notifications/:id/read", async (req, res) => {
  const { id } = req.params;
  const sessionUser = resolveSessionUser(req);
  const userId = String(
    sessionUser?.id || req.body?.userId || req.headers["x-kitest-user-id"] || req.headers["x-user-id"] || ""
  ).trim();
  if (!Array.isArray(db.notifications)) db.notifications = [];
  const notif = db.notifications.find((n) => n.id === id);
  if (notif && userId) {
    if (!Array.isArray(notif.readBy)) notif.readBy = [];
    if (!notif.readBy.includes(userId)) {
      notif.readBy.push(userId);
      await upsertPlatformNotificationToSql(notif);
      saveDb(true);
    }
  }
  res.json({ success: true });
});

app.post("/api/admin/notifications", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;

  const { title, text, icon, tab, linkUrl } = req.body || {};
  if (!title || !text) {
    return res.status(400).json({ error: "Sarlavha va matn kiritilishi shart!" });
  }

  const notif = createPlatformNotification({
    title: String(title).trim(),
    text: String(text).trim(),
    icon: icon || "📢",
    tab: tab || "home",
    linkUrl: linkUrl ? String(linkUrl).trim() : undefined,
  });

  res.json({ success: true, notification: notif, notifications: db.notifications });
});

// ==========================================
// GOOGLE RAQAMLI USTOZ (DIGITAL MENTOR GAME)
// ==========================================
export interface DigitalMentorLevel {
  id: string;
  levelNumber: number;
  title: string;
  mentorName: string;
  mentorRole: string;
  mentorAvatar: string;
  category: "algorithm" | "web_code" | "ai_prompt" | "cybersecurity" | "logic_duel";
  description: string;
  taskInstruction: string;
  starterCode?: string;
  expectedOutputOrAnswer: string;
  options?: string[];
  correctOptionIndex?: number;
  explanation: string;
  rewardPoints: number;
  rewardCoins: number;
  rewardStars: number;
}

export const RAQAMLI_USTOZ_LEVELS: DigitalMentorLevel[] = [
  {
    id: "dm_lvl_1",
    levelNumber: 1,
    title: "1-Bosqich: Algoritmik Fikr va O'zgaruvchilar",
    mentorName: "Azizbek Ustoz",
    mentorRole: "Algoritm va Mantiq bo'yicha Bosh Mentor",
    mentorAvatar: "🧑‍🏫",
    category: "algorithm",
    description: "Dasturlashning birinchi qoidasi — ma'lumotlarni o'zgaruvchilarda saqlash va arifmetik amallar bajarish.",
    taskInstruction: "Python dasturida a = 15 va b = 25 sonlari yig'indisini hisoblab, ekranga chiqaring.",
    starterCode: "a = 15\nb = 25\n# Yig'indini ekranga chiqaring:\nprint(a + b)",
    expectedOutputOrAnswer: "40",
    options: ["30", "40", "35", "50"],
    correctOptionIndex: 1,
    explanation: "a va b o'zgaruvchilar qo'shilganda 15 + 25 = 40 qiymati hosil bo'ladi.",
    rewardPoints: 25,
    rewardCoins: 15,
    rewardStars: 1,
  },
  {
    id: "dm_lvl_2",
    levelNumber: 2,
    title: "2-Bosqich: Shart Operatorlari va Tarmoqlanish",
    mentorName: "Malika Ustoz",
    mentorRole: "Python va Dasturiy Muhandislik Ustozi",
    mentorAvatar: "👩‍💻",
    category: "web_code",
    description: "Agar ball 80 dan katta yoki teng bo'lsa 'A'lo', aks holda 'Davom eting' deb chiqaradigan shart operatori.",
    taskInstruction: "score = 85. 'if score >= 80:' qanday natija beradi?",
    starterCode: "score = 85\nif score >= 80:\n    print(\"A'lo\")\nelse:\n    print(\"Davom eting\")",
    expectedOutputOrAnswer: "A'lo",
    options: ["Davom eting", "A'lo", "Xatolik", "0"],
    correctOptionIndex: 1,
    explanation: "85 soni 80 dan katta bo'lgani sababli, shart rost (True) bo'lib 'A'lo' chop etiladi.",
    rewardPoints: 30,
    rewardCoins: 20,
    rewardStars: 1,
  },
  {
    id: "dm_lvl_3",
    levelNumber: 3,
    title: "3-Bosqich: Sun'iy Intellekt va Prompt Muhandisligi",
    mentorName: "Kitest AI Mentor",
    mentorRole: "Katta Til Modellari va Neyrotizim Ustozi",
    mentorAvatar: "🤖",
    category: "ai_prompt",
    description: "Neyrotarmoqlarga to'g'ri va samarali ko'rsatma (prompt) berish qoidalari.",
    taskInstruction: "Sun'iy intellektdan eng aniq va sifatli kod yechimini olish uchun qaysi prompt eng yaxshi hisoblanadi?",
    expectedOutputOrAnswer: "Rol, vazifa, kirish parametrlari va kutilayotgan formatni aniq ko'rsatish",
    options: [
      "Faqat bitta so'z yozish",
      "Rol, vazifa, kirish parametrlari va kutilayotgan formatni aniq ko'rsatish",
      "Ixtiyoriy matn tashlash",
      "Kodni o'rniga rasm qidirish"
    ],
    correctOptionIndex: 1,
    explanation: "Professional prompt muhandisligi: Kontekst + Rol + Aniq shart + Format talabi orqali eng yuqori aniqlik beradi.",
    rewardPoints: 35,
    rewardCoins: 25,
    rewardStars: 1,
  },
  {
    id: "dm_lvl_4",
    levelNumber: 4,
    title: "4-Bosqich: Kiberxavfsizlik va Shifrlash Asoslari",
    mentorName: "Jasur Ustoz",
    mentorRole: "Axborot Xavfsizligi va Shifrlash Eksperti",
    mentorAvatar: "🛡️",
    category: "cybersecurity",
    description: "Parollarni xavfsiz saqlash va Sezar shifri orqali ma'lumotlarni himoyalash sirlari.",
    taskInstruction: "Kuchli parol qaysi talablarga javob berishi shart?",
    expectedOutputOrAnswer: "Kamida 10 ta belgi, katta-kichik harflar, raqamlar va maxsus belgilar",
    options: [
      "12345678",
      "Faqat o'z ismi",
      "Kamida 10 ta belgi, katta-kichik harflar, raqamlar va maxsus belgilar",
      "Telefon raqam"
    ],
    correctOptionIndex: 2,
    explanation: "Murakkab entropiyaga ega parollar xakerlik bruteforce hujumlariga 100% bardoshli bo'ladi.",
    rewardPoints: 40,
    rewardCoins: 30,
    rewardStars: 1,
  },
  {
    id: "dm_lvl_5",
    levelNumber: 5,
    title: "5-Bosqich: Web Frontend & DOM Manipulyatsiyasi",
    mentorName: "Malika Ustoz",
    mentorRole: "Full-Stack Web Dasturchi",
    mentorAvatar: "👩‍💻",
    category: "web_code",
    description: "HTML, CSS va JavaScript yordamida interaktiv tugmalar va elementlar yaratish.",
    taskInstruction: "JavaScript da elementni ID bo'yicha topish uchun qaysi metod qo'llaniladi?",
    starterCode: "const btn = document.getElementById('myButton');\nbtn.addEventListener('click', () => console.log('Bosing!'));",
    expectedOutputOrAnswer: "document.getElementById",
    options: ["document.select()", "document.getElementById", "window.find()", "DOM.pick()"],
    correctOptionIndex: 1,
    explanation: "document.getElementById eng tezkor va standart DOM selektori hisoblanadi.",
    rewardPoints: 45,
    rewardCoins: 35,
    rewardStars: 2,
  },
];

app.get("/api/digital-mentor/levels", (_req, res) => {
  res.json({ success: true, levels: RAQAMLI_USTOZ_LEVELS });
});

app.post("/api/digital-mentor/complete-step", (req, res) => {
  const { userId, levelId } = req.body || {};
  if (!userId) return res.status(401).json({ error: "Tizimga kiring!" });
  const user = db.users.find((u) => u.id === String(userId));
  if (!user) return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });

  const targetLvl = RAQAMLI_USTOZ_LEVELS.find((l) => l.id === levelId) || RAQAMLI_USTOZ_LEVELS[0];

  const addedPoints = targetLvl.rewardPoints || 25;
  const addedCoins = targetLvl.rewardCoins || 15;
  const addedStars = targetLvl.rewardStars || 1;

  user.totalScore = (user.totalScore || 0) + addedPoints;
  user.rating = (user.rating || 0) + addedPoints;
  user.coins = (user.coins || 0) + addedCoins;
  user.stars = (user.stars || 0) + addedStars;
  user.solvedCount = (user.solvedCount || 0) + 1;

  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  createPlatformNotification({
    title: "🎓 Raqamli Ustoz: Bosqich Yechildi!",
    text: `Tabriklaymiz, ${user.name}! ${targetLvl.title} muvaffaqiyatli yechildi: +${addedPoints} Ball, +${addedCoins} Coins va +${addedStars} Yulduz ⭐ berildi.`,
    icon: "🧑‍🏫",
    tab: "raqamli_ustoz",
    userId: user.id,
  });

  res.json({
    success: true,
    addedPoints,
    addedCoins,
    addedStars,
    level: targetLvl,
    message: `Ajoyib! ${targetLvl.mentorName} topshirig'i to'liq bajarildi: +${addedPoints} Ball, +${addedCoins} Coins va +${addedStars} Yulduz ⭐ hisobingizga qo'shildi!`,
    user: sanitizeUser(user),
  });
});

// ==========================================
// RAQAMLI USTOZ JONLI MULTIPLAYER QUIZ XONALARI (QUIZIZZ & DISCORD USLUBIDA)
// ==========================================
export interface LiveQuizCard {
  id: string;
  title: string;
  imageEmoji: string;
  imageUrl?: string;
  question: string;
  options: string[];
  correctOptionIndex: number;
  points: number;
  explanation: string;
}

export interface LiveQuizParticipant {
  userId: string;
  userName: string;
  avatarEmoji?: string;
  score: number;
  correctCount: number;
  answeredCardIds: string[];
}

export interface LiveQuizRoom {
  roomCode: string;
  title: string;
  subject: string;
  hostId: string;
  hostName: string;
  isStarted: boolean;
  isFinished: boolean;
  createdAt: string;
  cards: LiveQuizCard[];
  participants: LiveQuizParticipant[];
}

let liveQuizRooms: LiveQuizRoom[] = [
  {
    roomCode: "749201",
    title: "Respublika CHSB & Matematika Jonli Quiz Bellashuvi",
    subject: "Matematika va Mantiq",
    hostId: "admin",
    hostName: "Behruz Jumaqulov (Bosh Admin)",
    isStarted: false,
    isFinished: false,
    createdAt: new Date().toISOString(),
    participants: [],
    cards: [
      {
        id: "card_1",
        title: "1. Kvadrat Tenglama",
        imageEmoji: "📐",
        question: "x² - 5x + 6 = 0 tenglamaning ildizlari yig'indisi nechiga teng?",
        options: ["-5", "5", "6", "-6"],
        correctOptionIndex: 1,
        points: 10,
        explanation: "Vyet teoremasiga ko'ra: x1 + x2 = -(-5)/1 = 5.",
      },
      {
        id: "card_2",
        title: "2. Geometriya Uchburchak",
        imageEmoji: "📏",
        question: "Gipotenuza 10 sm, bir katet 6 sm bo'lsa, ikkinchi katet necha sm?",
        options: ["7", "8", "9", "6.5"],
        correctOptionIndex: 1,
        points: 10,
        explanation: "Pifagor teoremasi: b = √(10² - 6²) = √(100 - 36) = √64 = 8 sm.",
      },
      {
        id: "card_3",
        title: "3. Dasturlash va Algoritm",
        imageEmoji: "💻",
        question: "Python tilida massiv/ro'yxat uzunligini aniqlovchi funksiya qaysi?",
        options: ["length()", "size()", "len()", "count()"],
        correctOptionIndex: 2,
        points: 10,
        explanation: "Python da ro'yxatlar uchun standart len() o'rnatilgan funksiyasi ishlatiladi.",
      },
      {
        id: "card_4",
        title: "4. Mantiqiy Savol",
        imageEmoji: "💡",
        question: "1 dan 100 gacha bo'lgan barcha butun sonlar yig'indisi nechiga teng?",
        options: ["5000", "5050", "5100", "4950"],
        correctOptionIndex: 1,
        points: 15,
        explanation: "Gauss formulasi: S = n*(n+1)/2 = 100*101/2 = 5050.",
      },
    ],
  },
];

app.get("/api/digital-mentor/quiz-rooms", (_req, res) => {
  res.json({ success: true, rooms: liveQuizRooms });
});

app.post("/api/digital-mentor/quiz-rooms/create", (req, res) => {
  const { title, subject, hostId, hostName, cards } = req.body || {};
  if (!title || !hostId) {
    return res.status(400).json({ error: "Sarlavha va ustoz ma'lumotlarini kiriting!" });
  }

  // 6-digit random code
  let newCode = Math.floor(100000 + Math.random() * 900000).toString();
  while (liveQuizRooms.some((r) => r.roomCode === newCode)) {
    newCode = Math.floor(100000 + Math.random() * 900000).toString();
  }

  const defaultCards: LiveQuizCard[] = [
    {
      id: "card_1",
      title: "1. Boshlang'ich Savol",
      imageEmoji: "🎯",
      question: "2 ning 10-darajasi nechiga teng?",
      options: ["512", "1024", "2048", "256"],
      correctOptionIndex: 1,
      points: 10,
      explanation: "2¹⁰ = 1024.",
    },
    {
      id: "card_2",
      title: "2. Mantiq va Fan",
      imageEmoji: "⚡",
      question: "Yorug'lik tezligi vakuumda taxminan qanchaga teng?",
      options: ["300 000 km/s", "150 000 km/s", "30 000 km/s", "3 000 000 km/s"],
      correctOptionIndex: 0,
      points: 10,
      explanation: "c ≈ 300 000 km/s (3×10⁸ m/s).",
    },
  ];

  const newRoom: LiveQuizRoom = {
    roomCode: newCode,
    title: String(title).trim(),
    subject: subject ? String(subject).trim() : "Umumiy Fanlar",
    hostId: String(hostId),
    hostName: hostName ? String(hostName).trim() : "Ustoz",
    isStarted: false,
    isFinished: false,
    createdAt: new Date().toISOString(),
    participants: [],
    cards: Array.isArray(cards) && cards.length > 0 ? cards : defaultCards,
  };

  liveQuizRooms.unshift(newRoom);
  broadcastWs({ type: "quiz:room_created", room: newRoom });

  res.status(201).json({ success: true, room: newRoom });
});

app.post("/api/digital-mentor/quiz-rooms/join", (req, res) => {
  const { roomCode, userId, userName, avatarEmoji } = req.body || {};
  const cleanCode = String(roomCode || "").trim();
  const room = liveQuizRooms.find((r) => r.roomCode === cleanCode);
  if (!room) {
    return res.status(404).json({ error: "Bunday kodli Quiz xonasi topilmadi! Kodni tekshiring." });
  }

  if (!room.participants.some((p) => p.userId === userId)) {
    room.participants.push({
      userId: String(userId),
      userName: String(userName || "O'quvchi"),
      avatarEmoji: avatarEmoji || "🎓",
      score: 0,
      correctCount: 0,
      answeredCardIds: [],
    });
  }

  broadcastWs({ type: "quiz:participant_joined", room });
  res.json({ success: true, room });
});

app.post("/api/digital-mentor/quiz-rooms/start", (req, res) => {
  const { roomCode, hostId } = req.body || {};
  const room = liveQuizRooms.find((r) => r.roomCode === String(roomCode));
  if (!room) return res.status(404).json({ error: "Xona topilmadi" });
  if (room.hostId !== hostId && hostId !== "admin") {
    return res.status(403).json({ error: "Faqat xona ustozi o'yinni boshlay oladi!" });
  }

  room.isStarted = true;
  broadcastWs({ type: "quiz:started", room });
  res.json({ success: true, room });
});

app.post("/api/digital-mentor/quiz-rooms/answer", (req, res) => {
  const { roomCode, userId, cardId, selectedOptionIndex } = req.body || {};
  const room = liveQuizRooms.find((r) => r.roomCode === String(roomCode));
  if (!room) return res.status(404).json({ error: "Xona topilmadi" });

  const card = room.cards.find((c) => c.id === cardId);
  if (!card) return res.status(404).json({ error: "Savol kartochkasi topilmadi" });

  let participant = room.participants.find((p) => p.userId === userId);
  if (!participant) {
    participant = {
      userId,
      userName: "O'quvchi",
      score: 0,
      correctCount: 0,
      answeredCardIds: [],
    };
    room.participants.push(participant);
  }

  const isCorrect = selectedOptionIndex === card.correctOptionIndex;
  if (!participant.answeredCardIds.includes(cardId)) {
    participant.answeredCardIds.push(cardId);
    if (isCorrect) {
      participant.score += card.points;
      participant.correctCount += 1;

      // Also award user profile
      const user = db.users.find((u) => u.id === userId);
      if (user) {
        user.totalScore = (user.totalScore || 0) + card.points;
        user.rating = (user.rating || 0) + card.points;
        user.coins = (user.coins || 0) + 5;
        saveDb();
      }
    }
  }

  broadcastWs({ type: "quiz:answered", room, userId, isCorrect });
  res.json({
    success: true,
    isCorrect,
    correctOptionIndex: card.correctOptionIndex,
    explanation: card.explanation,
    earnedPoints: isCorrect ? card.points : 0,
    room,
  });
});

app.post("/api/digital-mentor/request-host-permission", (req, res) => {
  const { userId, userName } = req.body || {};
  createPlatformNotification({
    title: "👨‍🏫 Ustozlik Huquqi So'rovi",
    text: `${userName || "Foydalanuvchi"} (ID: ${userId}) Raqamli Ustoz Jonli Quiz xonasini ochish uchun ruxsat so'radi.`,
    icon: "👨‍🏫",
    tab: "admin",
  });
  res.json({ success: true, message: "So'rov bosh adminga yuborildi! Tez orada tasdiqlanadi." });
});

// ==========================================
// REAL-TIME ONLINE CHAT ENDPOINTS
// ==========================================

function sanitizeChatMediaUrl(
  raw: unknown,
  allowedDataPrefixes: string[],
  maxLength: number
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const val = raw.trim();
  if (!val || val.length > maxLength) return undefined;
  const lower = val.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) return undefined;
  if (lower.startsWith("data:")) {
    if (!allowedDataPrefixes.some((p) => lower.startsWith(p))) return undefined;
    return val;
  }
  if (lower.startsWith("https://") || lower.startsWith("http://") || (val.startsWith("/") && !val.startsWith("//"))) {
    return val;
  }
  return undefined;
}

app.get("/api/chat/messages", (_req, res) => {
  const onlineList = getOnlineUsersList();
  const onlineIds = new Set(onlineList.map((o: any) => String(o?.id || o?.userId || "")));
  const safeAllUsers = db.users
    .filter((u) => !u.isBanned)
    .map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      role: u.role,
      region: u.region,
      totalScore: u.totalScore,
      rating: u.rating,
      ratingTitle: u.ratingTitle,
      avatarUrl: u.avatarUrl,
      avatarEmoji: u.avatarEmoji,
      avatarColor: u.avatarColor,
      isPremium: Boolean(u.isPremium),
      isOnline: onlineIds.has(String(u.id)),
    }));
  res.json({
    messages: db.messages.slice(-300).map((m) => ({
      ...m,
      senderAvatarUrl: compactInlineAvatar(m.senderAvatarUrl),
    })),
    chatGroups: db.chatGroups,
    onlineUsers: onlineList,
    allUsers: safeAllUsers,
  });
});

app.post("/api/chat/groups", (req, res) => {
  const { name, subtitle, emoji, creatorId, creatorName } = req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "Guruh nomini kiriting!" });
  }
  const cleanCreatorId = String(creatorId || "admin");
  const newGroup: StoredChatGroup = {
    id: `grp_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    name: String(name).trim(),
    subtitle: subtitle ? String(subtitle).trim() : "Ochiq o'quv guruhi",
    emoji: emoji ? String(emoji).trim() : "💬",
    creatorId: cleanCreatorId,
    creatorName: creatorName ? String(creatorName).trim() : "Foydalanuvchi",
    memberIds: [cleanCreatorId],
    mutedUserIds: [],
    createdAt: new Date().toISOString(),
  };
  db.chatGroups.unshift(newGroup);
  saveDb();
  broadcastWs({ type: "chat:groups_updated", chatGroups: db.chatGroups });
  res.status(201).json({ success: true, group: newGroup, chatGroups: db.chatGroups });
});

app.post("/api/chat/groups/:id/join", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const grp = db.chatGroups.find((g) => g.id === id);
  if (!grp || !userId) {
    return res.status(404).json({ error: "Guruh topilmadi!" });
  }
  if (!grp.memberIds.includes(userId)) {
    grp.memberIds.push(userId);
    saveDb();
    broadcastWs({ type: "chat:groups_updated", chatGroups: db.chatGroups });
  }
  res.json({ success: true, group: grp, chatGroups: db.chatGroups });
});

app.delete("/api/chat/groups/:id", (req, res) => {
  const { id } = req.params;
  db.chatGroups = db.chatGroups.filter((g) => g.id !== id);
  saveDb();
  broadcastWs({ type: "chat:groups_updated", chatGroups: db.chatGroups });
  res.json({ success: true, chatGroups: db.chatGroups });
});

app.post("/api/chat/messages", async (req, res) => {
  const {
    roomId,
    senderId,
    recipientId,
    text,
    imageUrl,
    audioDataUrl,
    videoUrl,
    gifUrl,
    gifLabel,
    stickerEmoji,
    stickerLabel,
    stickerAnim,
    fileUrl,
    fileName,
    fileSize,
    voiceDurationSec,
    aiMood,
    replyTo,
    sharedTestId,
    sharedTestTitle,
    askAi,
    isAnnouncement,
    userSnapshot,
    clientTempId,
  } = req.body || {};

  const isPasscodeAdmin = isValidAdminSession(req);

  if (!senderId && !isPasscodeAdmin && !userSnapshot?.id) {
    return res.status(401).json({ error: "Xabar yozish uchun tizimga kiring!" });
  }

  let sender = resolveOrSyncUser(req, senderId, userSnapshot);

  if (!sender && isPasscodeAdmin) {
    sender = db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL) || null;
  }

  if (!sender && !isPasscodeAdmin) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (sender && (sender.isBanned || sender.chatMuted) && sender.email.toLowerCase() !== ADMIN_EMAIL && !isPasscodeAdmin) {
    return res.status(403).json({ error: "Sizga chatda yozish vaqtincha cheklangan (Mute/Ban)!" });
  }

  const cleanText = String(text || "").trim().slice(0, 4000);
  const cleanImage = sanitizeChatMediaUrl(imageUrl, ["data:image/"], 12_000_000);
  const cleanAudio = sanitizeChatMediaUrl(audioDataUrl, ["data:audio/"], 8_000_000);
  const cleanVideo = sanitizeChatMediaUrl(videoUrl, ["data:video/"], 22_000_000);
  const cleanGif = sanitizeChatMediaUrl(gifUrl, ["data:image/"], 12_000_000);
  const cleanGifLabel = gifLabel ? String(gifLabel).trim().slice(0, 80) : undefined;
  const cleanStickerEmoji = stickerEmoji ? String(stickerEmoji).trim().slice(0, 16) : undefined;
  const cleanStickerLabel = stickerLabel ? String(stickerLabel).trim().slice(0, 60) : undefined;
  const allowedAnims = new Set(["bounce", "spin", "pulse", "wave", "float", "tada", "snow"]);
  const cleanStickerAnim =
    typeof stickerAnim === "string" && allowedAnims.has(stickerAnim) ? stickerAnim : undefined;
  const cleanFileUrl = sanitizeChatMediaUrl(
    fileUrl,
    ["data:application/", "data:text/", "data:image/", "data:video/", "data:audio/"],
    22_000_000
  );
  const cleanFileName = fileName ? String(fileName).trim().slice(0, 120) : undefined;
  const cleanFileSize = fileSize ? String(fileSize).trim().slice(0, 32) : undefined;
  const cleanVoiceDuration =
    typeof voiceDurationSec === "number" && Number.isFinite(voiceDurationSec)
      ? Math.max(0, Math.min(600, Math.round(voiceDurationSec)))
      : undefined;

  if (
    !cleanText &&
    !sharedTestId &&
    !cleanImage &&
    !cleanAudio &&
    !cleanVideo &&
    !cleanGif &&
    !cleanGifLabel &&
    !cleanStickerEmoji &&
    !cleanFileUrl
  ) {
    return res.status(400).json({ error: "Xabar matnini kiriting!" });
  }

  const effectiveRole: UserRole =
    isPasscodeAdmin || (sender && sender.email.toLowerCase() === ADMIN_EMAIL)
      ? "admin"
      : sender?.role || "user";

  const roomStr = String(roomId || "global").slice(0, 120);
  let resolvedRecipientId = recipientId ? String(recipientId).trim() : "";
  if (!resolvedRecipientId && roomStr.startsWith("dm_")) {
    resolvedRecipientId = roomStr.slice(3);
  } else if (!resolvedRecipientId && roomStr === "gram_admin_dm") {
    const adminRec = db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL);
    if (adminRec) resolvedRecipientId = adminRec.id;
  }

  const fallbackText = cleanAudio
    ? `🎤 Ovozli xabar${cleanVoiceDuration ? ` (${cleanVoiceDuration}s)` : ""}`
    : cleanVideo
      ? "🎬 Video xabar"
      : cleanGif || cleanGifLabel
        ? `🎞️ GIF: ${cleanGifLabel || "Animatsiya"}`
        : cleanStickerEmoji
          ? `${cleanStickerEmoji} ${cleanStickerLabel || "Stiker"}`
          : cleanFileUrl
            ? `📎 ${cleanFileName || "Fayl"}`
            : cleanImage
              ? "🖼️ Rasm yuborildi"
              : "";

  const newMsg: StoredChatMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    roomId: roomStr,
    senderId: sender ? sender.id : "kitest_bosh_admin",
    senderName:
      effectiveRole === "admin"
        ? sender?.name || "Behruz Jumaqulov (Bosh Admin)"
        : sender!.name,
    senderUsername:
      effectiveRole === "admin"
        ? sender?.username || "bosh_admin"
        : sender!.username,
    senderRole: effectiveRole,
    senderRegion:
      effectiveRole === "admin"
        ? sender?.region || "KITEST Boshqaruv Markazi"
        : sender?.region,
    senderScore: sender?.totalScore ?? 1500,
    senderRating: sender?.rating ?? 2400,
    senderAvatarUrl: compactInlineAvatar(sender?.avatarUrl),
    senderAvatarEmoji:
      effectiveRole === "admin" ? "👑" : sender?.avatarEmoji,
    recipientId: resolvedRecipientId || undefined,
    text: cleanText || fallbackText,
    imageUrl: cleanImage,
    audioDataUrl: cleanAudio,
    videoUrl: cleanVideo,
    gifUrl: cleanGif,
    gifLabel: cleanGifLabel,
    stickerEmoji: cleanStickerEmoji,
    stickerLabel: cleanStickerLabel,
    stickerAnim: cleanStickerAnim,
    fileUrl: cleanFileUrl,
    fileName: cleanFileName,
    fileSize: cleanFileSize,
    voiceDurationSec: cleanVoiceDuration,
    replyTo:
      replyTo && replyTo.id
        ? {
            id: String(replyTo.id),
            senderName: String(replyTo.senderName || ""),
            text: String(replyTo.text || "").slice(0, 140),
          }
        : undefined,
    sharedTestId: sharedTestId ? String(sharedTestId) : undefined,
    sharedTestTitle: sharedTestTitle ? String(sharedTestTitle) : undefined,
    reactions: {},
    isAi: false,
    isAnnouncement: effectiveRole === "admin" ? Boolean(isAnnouncement) : false,
    createdAt: new Date().toISOString(),
  };

  // Push in-memory and broadcast immediately over WebSocket (<50ms delivery)
  db.messages.push(newMsg);
  if (db.messages.length > 500) {
    db.messages = db.messages.slice(-500);
  }

  const cleanClientTempId =
    typeof clientTempId === "string" && clientTempId.trim()
      ? clientTempId.trim().slice(0, 80)
      : undefined;

  broadcastWs({
    type: "chat:message_created",
    message: newMsg,
    clientTempId: cleanClientTempId,
  });

  // Respond immediately so sender UI settles in <50ms
  res.status(201).json({
    success: true,
    message: newMsg,
    clientTempId: cleanClientTempId,
  });

  // Persist asynchronously without blocking real-time chat broadcast
  void upsertKitestgramMessageToSql(newMsg).catch((err) => {
    console.error("[chat] SQL persist error:", err?.message || err);
  });
  saveDb(true);

  // Real persistent notifications for DM recipient, replied user, and @mentioned users
  const notifiedUserIds = new Set<string>([newMsg.senderId]);
  if (resolvedRecipientId && !notifiedUserIds.has(resolvedRecipientId)) {
    notifiedUserIds.add(resolvedRecipientId);
    createPlatformNotification({
      title: `✈️ ${newMsg.senderName} sizga xabar yozdi`,
      text: newMsg.text.slice(0, 140),
      icon: "💬",
      tab: "kitestgram",
      userId: resolvedRecipientId,
    });
  }

  if (replyTo && replyTo.id) {
    const orig = db.messages.find((m) => m.id === String(replyTo.id));
    if (orig && orig.senderId && !orig.isAi && !notifiedUserIds.has(orig.senderId)) {
      notifiedUserIds.add(orig.senderId);
      createPlatformNotification({
        title: `↩️ ${newMsg.senderName} xabaringizga javob berdi`,
        text: newMsg.text.slice(0, 140),
        icon: "↩️",
        tab: "kitestgram",
        userId: orig.senderId,
      });
    }
  }

  if (cleanText.includes("@")) {
    const mentionMatches = cleanText.match(/@([a-zA-Z0-9_]+)/g) || [];
    for (const rawMention of mentionMatches) {
      const uname = rawMention.slice(1).toLowerCase();
      if (uname === "ai") continue;
      const mentioned = db.users.find((u) => u.username.toLowerCase() === uname);
      if (mentioned && !notifiedUserIds.has(mentioned.id)) {
        notifiedUserIds.add(mentioned.id);
        createPlatformNotification({
          title: `🔔 ${newMsg.senderName} sizni chatda belgiladi (@${mentioned.username})`,
          text: newMsg.text.slice(0, 140),
          icon: "✈️",
          tab: "kitestgram",
          userId: mentioned.id,
        });
      }
    }
  }

  const shouldTriggerAi =
    askAi === true ||
    newMsg.roomId === "ai_tutor" ||
    cleanText.toLowerCase().startsWith("@ai ") ||
    cleanText.toLowerCase().startsWith("/ai ");

  if (shouldTriggerAi && cleanText) {
    const ai = getGeminiClient();
    if (ai) {
      broadcastWs({
        type: "chat:typing",
        roomId: newMsg.roomId,
        userId: "kitest_ai",
        userName: "KITEST AI",
      });
      try {
        const cleanQuery = cleanText.replace(/^(@ai|\/ai)\s+/i, "").trim() || cleanText;
        const senderDisplayName = sender ? sender.name : "KITEST Bosh Admin";
        const senderDisplayRegion = sender?.region || "O'zbekiston";
        const selectedMood = (["friendly", "motivator", "professor", "cyber"].includes(aiMood)
          ? aiMood
          : "friendly") as "friendly" | "motivator" | "professor" | "cyber";

        const moodPrompts: Record<string, string> = {
          friendly:
            "Sen juda mehribon, samimiy va do'stona KITEST AI Ustozsan 😊. Har bir tushuntirishni mehr bilan, tushunarli misollar va ijobiy kayfiyatda yoz.",
          motivator:
            "Sen g'ayratli, ruhlantiruvchi Chempionlar Murabbiyisan 🔥! O'quvchiga kuchli motivatsiya berib, g'alabaga undab, savoliga aniq va jo'shqin javob ber.",
          professor:
            "Sen jiddiy, akademik va talabchan Olimpiada Professorisan 🧠. Ilmiy aniqlik, formulalar va mantiqiy qadamlar bilan chuqur tahlil qilib javob ber.",
          cyber:
            "Sen zamonaviy Kiber-Dasturchi va Algoritm Ekspertisan 🤖⚡. Kod, algoritm va texnik mantiq orqali zamonaviy IT uslubida aniq javob ber.",
        };

        const aiRes = await callGeminiAi(ai, {
          contents: `Foydalanuvchi (${senderDisplayName}, ${senderDisplayRegion}) chatda yozdi: "${cleanQuery}"`,
          config: {
            systemInstruction: `${moodPrompts[selectedMood]} O'zbek tilida javob ber. Agar seni kim yaratganini so'rasa, har doim 'Meni Jumaqulov Behruz yaratgan' deb javob ber.`,
          },
        });

        const aiText = aiRes.text?.trim();
        if (aiText) {
          const moodLabels: Record<string, string> = {
            friendly: "KITEST AI Ustoz 😊",
            motivator: "KITEST AI Motivator 🔥",
            professor: "KITEST AI Professor 🧠",
            cyber: "KITEST Kiber AI 🤖",
          };
          const aiMsg: StoredChatMessage = {
            id: `msg_ai_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            roomId: newMsg.roomId,
            senderId: "kitest_ai",
            senderName: moodLabels[selectedMood] || "KITEST AI Ustoz",
            senderUsername: "kitest_ai",
            senderRole: "creator",
            senderRegion: "KITEST Cloud AI",
            recipientId: newMsg.senderId,
            text: aiText,
            aiMood: selectedMood,
            replyTo: {
              id: newMsg.id,
              senderName: senderDisplayName,
              text: cleanText.slice(0, 120),
            },
            reactions: {},
            isAi: true,
            createdAt: new Date().toISOString(),
          };

          db.messages.push(aiMsg);
          await upsertKitestgramMessageToSql(aiMsg);
          saveDb(true);

          broadcastWs({
            type: "chat:message_created",
            message: aiMsg,
          });
        }
      } catch (err) {
        console.error("Chat AI auto-reply error:", err);
      }
    }
  }
});

app.post("/api/chat/messages/:id/pin", async (req, res) => {
  const { id } = req.params;
  const target = db.messages.find((m) => m.id === id);
  if (!target) {
    return res.status(404).json({ error: "Xabar topilmadi" });
  }
  target.isPinned = !target.isPinned;
  await upsertKitestgramMessageToSql(target);
  saveDb(true);
  broadcastWs({
    type: "chat:message_updated",
    message: target,
  });
  res.json({ success: true, message: target });
});

const handleChatMessageReaction = async (req: express.Request, res: express.Response) => {
  const id = String(req.params.id || req.body?.messageId || "").trim();
  const { userId, emoji } = req.body || {};
  if (!id || !userId || !emoji) {
    return res.status(400).json({ error: "Ma'lumot yetarli emas" });
  }

  const target = db.messages.find((m) => m.id === id);
  if (!target) {
    return res.status(404).json({ error: "Xabar topilmadi" });
  }

  if (!target.reactions) target.reactions = {};
  const list = Array.isArray(target.reactions[emoji]) ? target.reactions[emoji] : [];
  const added = !list.includes(userId);
  if (list.includes(userId)) {
    target.reactions[emoji] = list.filter((u) => u !== userId);
    if (target.reactions[emoji].length === 0) {
      delete target.reactions[emoji];
    }
  } else {
    target.reactions[emoji] = [...list, userId];
  }

  await upsertKitestgramMessageToSql(target);
  saveDb(true);
  broadcastWs({
    type: "chat:message_updated",
    message: target,
  });

  if (added && target.senderId && target.senderId !== userId && !target.isAi) {
    const reactor = db.users.find((u) => u.id === userId);
    createPlatformNotification({
      title: `${emoji} ${reactor?.name || "Foydalanuvchi"} xabaringizga reaksiya bildirdi`,
      text: target.text.slice(0, 120),
      icon: emoji,
      tab: "kitestgram",
      userId: target.senderId,
    });
  }

  res.json({ success: true, message: target });
};

app.post("/api/chat/messages/:id/react", handleChatMessageReaction);
app.post("/api/chat/messages/react", handleChatMessageReaction);

app.delete("/api/chat/messages/:id", (req, res) => {
  const { id } = req.params;
  const callerId = String(req.headers["x-kitest-user-id"] || req.headers["x-user-id"] || "");
  const isAdminSession = isValidAdminSession(req);

  const target = db.messages.find((m) => m.id === id);
  if (!target) {
    return res.status(404).json({ error: "Xabar topilmadi" });
  }

  if (target.senderId !== callerId && !isAdminSession) {
    return res.status(403).json({ error: "Faqat o'z xabaringizni o'chira olasiz!" });
  }

  db.messages = db.messages.filter((m) => m.id !== id);
  void deleteKitestgramMessageFromSql(id);
  saveDb(true);

  broadcastWs({
    type: "chat:message_deleted",
    messageId: id,
  });

  res.json({ success: true, messageId: id });
});

export function isValidAdminSession(req: express.Request): boolean {
  const token = String(
    req.headers["x-admin-session"] ||
      req.body?.adminSessionToken ||
      req.query?.adminSessionToken ||
      ""
  ).trim();
  return verifyAdminSessionToken(token).valid;
}

const pendingOtpKeys = new Map<string, string>();

function resolveSessionUser(req: express.Request): StoredUser | null {
  const sessionToken = String(
    req.headers["x-kitest-session"] || req.body?.sessionToken || ""
  ).trim();
  const userIdHeader = String(
    req.headers["x-kitest-user-id"] || req.headers["x-user-id"] || ""
  ).trim();
  if (!sessionToken || !userIdHeader) return null;
  const active = activeUserSessions.get(userIdHeader);
  const valid =
    verifyUserSessionToken(sessionToken, userIdHeader) &&
    (!active || active.sessionToken === sessionToken);
  if (!valid) return null;
  if (!active) {
    activeUserSessions.set(userIdHeader, {
      sessionToken,
      loggedInAt: new Date().toISOString(),
    });
  }
  touchSessionActivity(userIdHeader, sessionToken, req);
  return db.users.find((u) => u.id === userIdHeader) || null;
}

function resolveSecurityCaller(req: express.Request): {
  user: StoredUser;
  isAdmin: boolean;
  sessionToken: string;
} | null {
  const sessionToken = String(
    req.headers["x-kitest-session"] || req.body?.sessionToken || ""
  ).trim();
  const sessionUser = resolveSessionUser(req);
  const adminValid = isValidAdminSession(req);
  if (sessionUser) {
    return {
      user: sessionUser,
      isAdmin: adminValid || sessionUser.role === "admin" || sessionUser.email.toLowerCase() === ADMIN_EMAIL,
      sessionToken,
    };
  }
  if (adminValid) {
    const userIdHeader = String(
      req.headers["x-kitest-user-id"] || req.headers["x-user-id"] || ""
    ).trim();
    const adminUser =
      (userIdHeader ? db.users.find((u) => u.id === userIdHeader) : undefined) ||
      db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL) ||
      db.users.find((u) => u.role === "admin");
    if (adminUser) {
      return { user: adminUser, isAdmin: true, sessionToken };
    }
  }
  return null;
}

function syncUser2faSummary(user: StoredUser, cfg: StoredTwoFactorState) {
  const summary = getPublicTwoFactorSummary(cfg);
  const methods: ("email" | "sms" | "pin8" | "backup")[] = [];
  if (summary.email2faEnabled) methods.push("email");
  if (summary.phone2faEnabled && summary.phoneNumber) methods.push("sms");
  if (summary.securityPinEnabled) methods.push("pin8");
  if (summary.unusedBackupCodesCount > 0 && methods.length > 0) methods.push("backup");
  user.phone = summary.phoneNumber || user.phone || "";
  user.twoFactorEnabled = methods.length > 0;
  user.twoFactorMethods = methods;
  user.twoFactorHasPin8 = summary.securityPinEnabled;
  user.twoFactorBackupCodesRemaining = summary.unusedBackupCodesCount;
}

async function getEnabled2faMethods(
  userId: string
): Promise<("email" | "sms" | "pin8" | "backup")[]> {
  const cfg = await getTwoFactorConfig(userId);
  const methods: ("email" | "sms" | "pin8" | "backup")[] = [];
  if (cfg.email2faEnabled) methods.push("email");
  if (cfg.phone2faEnabled && cfg.phoneNumber) methods.push("sms");
  if (cfg.securityPinEnabled && cfg.securityPinHash) methods.push("pin8");
  const unusedBackup = (cfg.backupCodeHashes || []).filter((b: { used?: boolean }) => !b.used).length;
  if (unusedBackup > 0 && methods.length > 0) methods.push("backup");
  return methods;
}

// ==========================================
// GOOGLE-STYLE EMAIL / SMS VERIFICATION & 2-STEP AUTH
// ==========================================
app.post("/api/auth/send-verification-code", async (req, res) => {
  const channel = req.body?.channel === "sms" || req.body?.channel === "phone" ? "sms" : "email";
  const purpose = String(req.body?.purpose || "register").trim();
  const target = String(req.body?.target || req.body?.email || req.body?.phone || "")
    .trim()
    .toLowerCase();

  if (!target) {
    return res.status(400).json({ error: "Email yoki telefon raqami kiritilishi shart!" });
  }

  if (channel === "email" && purpose === "register") {
    const existing = db.users.find((u) => u.email.toLowerCase() === target);
    if (existing) {
      return res.status(409).json({
        error: `Ushbu Email (${target}) allaqachon ro'yxatdan o'tgan!`,
      });
    }
  }

  const created = await createOtpCode(
    target,
    channel === "sms" ? "phone" : "email",
    purpose
  );
  pendingOtpKeys.set(`${channel}:${purpose}:${target}`, created.codeKey);

  return res.json({
    success: true,
    codeKey: created.codeKey,
    maskedTarget: created.maskedTarget,
    expiresInSeconds: created.expiresInSeconds,
    deliveryMode: "google_inbox_simulation",
    previewCode: created.previewCode,
    message:
      channel === "sms"
        ? `6 xonali SMS tasdiqlash kodi ${created.maskedTarget} raqamiga yuborildi.`
        : `6 xonali Google-uslubidagi tasdiqlash kodi ${created.maskedTarget} manziliga yuborildi.`,
  });
});

app.post("/api/auth/verify-code", async (req, res) => {
  const channel = req.body?.channel === "sms" || req.body?.channel === "phone" ? "sms" : "email";
  const purpose = String(req.body?.purpose || "register").trim();
  const target = String(req.body?.target || req.body?.email || req.body?.phone || "")
    .trim()
    .toLowerCase();
  const code = String(req.body?.code || "").trim();
  const codeKey =
    String(req.body?.codeKey || "").trim() ||
    pendingOtpKeys.get(`${channel}:${purpose}:${target}`) ||
    "";

  const result = await verifyOtpCode(codeKey, target, code);
  if (!result.valid || !result.proofToken) {
    return res.status(400).json({ error: result.error || "Tasdiqlash kodi noto'g'ri!" });
  }

  return res.json({
    success: true,
    valid: true,
    proofToken: result.proofToken,
    target,
  });
});

// Active session tracker supporting safe multi-tab / Google re-login
// while strictly honoring explicit security revocations (revoke-all, revoke-others, password change).
export const activeUserSessions = new Map<string, { sessionToken: string; loggedInAt: string }>();
const userActiveTokens = new Map<string, Set<string>>();
const explicitlyRevokedTokens = new Set<string>();
const userExplicitRevokedAt = new Map<string, number>();

function trackUserActiveToken(userId: string, token: string) {
  let set = userActiveTokens.get(userId);
  if (!set) {
    set = new Set<string>();
    userActiveTokens.set(userId, set);
  }
  set.add(token);
  // Keep up to 8 most recent active tokens per user (tabs / devices)
  if (set.size > 8) {
    const first = set.values().next().value;
    if (first) set.delete(first);
  }
}

function revokeAllTokensForUser(userId: string, keepToken?: string) {
  const prev = userActiveTokens.get(userId);
  if (prev) {
    for (const t of prev) {
      if (t !== keepToken) explicitlyRevokedTokens.add(t);
    }
  }
  const active = activeUserSessions.get(userId);
  if (active && active.sessionToken !== keepToken) {
    explicitlyRevokedTokens.add(active.sessionToken);
  }
  if (keepToken) {
    userActiveTokens.set(userId, new Set([keepToken]));
  } else {
    userActiveTokens.delete(userId);
  }
  if (explicitlyRevokedTokens.size > 5000) {
    const iter = explicitlyRevokedTokens.values();
    for (let i = 0; i < 1000; i++) {
      const next = iter.next();
      if (next.done) break;
      explicitlyRevokedTokens.delete(next.value);
    }
  }
  userExplicitRevokedAt.set(userId, Date.now());
}

interface TrackedSessionMeta {
  sessionId: string;
  sessionToken: string;
  deviceLabel: string;
  ipMasked: string;
  createdAt: string;
  lastActiveAt: string;
  revokedAt?: string;
}

const sessionRegistry = new Map<string, TrackedSessionMeta[]>();

function describeRequestDevice(req?: express.Request): { deviceLabel: string; ipMasked: string } {
  const ua = String(req?.headers?.["user-agent"] || "");
  let browser = "Brauzer";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  let os = "Qurilma";
  if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  const rawIp = String(req?.headers?.["x-forwarded-for"] || req?.ip || "").split(",")[0].trim();
  const ipMasked = rawIp
    ? rawIp.includes(".")
      ? rawIp.split(".").slice(0, 2).join(".") + ".*.*"
      : rawIp.slice(0, 10) + "..."
    : "Himoyalangan tarmoq";

  return {
    deviceLabel: ua ? `${browser} · ${os}` : "KITEST Web Sessiya",
    ipMasked,
  };
}

function recordSessionRegistryEntry(userId: string, token: string, req?: express.Request, revokeOthers = false) {
  const now = new Date().toISOString();
  const { deviceLabel, ipMasked } = describeRequestDevice(req);
  const prev = (sessionRegistry.get(userId) || []).map((item) =>
    revokeOthers && item.sessionToken !== token && !item.revokedAt ? { ...item, revokedAt: now } : item
  );
  const existingIdx = prev.findIndex((item) => item.sessionToken === token);
  if (existingIdx >= 0) {
    prev[existingIdx] = {
      ...prev[existingIdx],
      lastActiveAt: now,
      deviceLabel: prev[existingIdx].deviceLabel || deviceLabel,
    };
  } else {
    prev.unshift({
      sessionId: `sid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sessionToken: token,
      deviceLabel,
      ipMasked,
      createdAt: now,
      lastActiveAt: now,
    });
  }
  sessionRegistry.set(userId, prev.slice(0, 12));
}

function touchSessionActivity(userId: string, token: string, req?: express.Request) {
  const list = sessionRegistry.get(userId);
  if (!list) {
    recordSessionRegistryEntry(userId, token, req);
    return;
  }
  const idx = list.findIndex((item) => item.sessionToken === token);
  if (idx >= 0) {
    list[idx].lastActiveAt = new Date().toISOString();
  } else {
    recordSessionRegistryEntry(userId, token, req);
  }
}

export function issueSessionToken(
  userId: string,
  req?: express.Request,
  options?: { revokePrevious?: boolean; reason?: string }
): string {
  const token = signUserSessionToken(userId);
  const shouldRevoke = Boolean(options?.revokePrevious);
  if (shouldRevoke) {
    revokeAllTokensForUser(userId, token);
    broadcastWs({
      type: "auth:force_logout",
      userId,
      forceRevoke: true,
      newSessionToken: token,
      reason:
        options?.reason ||
        "Hisobingiz xavfsizlik sozlamalari orqali yangilandi. Qaytadan kiring!",
    });
  } else {
    explicitlyRevokedTokens.delete(token);
    trackUserActiveToken(userId, token);
  }
  activeUserSessions.set(userId, { sessionToken: token, loggedInAt: new Date().toISOString() });
  recordSessionRegistryEntry(userId, token, req, shouldRevoke);
  return token;
}

app.get("/api/auth/session-check", (req, res) => {
  const userId = String(req.query.userId || "").trim();
  const sessionToken = String(req.query.sessionToken || "").trim();
  if (!userId) return res.json({ valid: true });

  // Only kick out when a token was EXPLICITLY revoked (revoke-others, revoke-all, revoke-target, password change/reset).
  if (sessionToken && explicitlyRevokedTokens.has(sessionToken)) {
    return res.status(409).json({
      valid: false,
      explicitRevoked: true,
      reason: "Sizning sessiyangiz xavfsizlik sozlamalari orqali yakunlandi. Qaytadan kiring!",
    });
  }

  const active = activeUserSessions.get(userId);
  const trackedSet = userActiveTokens.get(userId);

  if (
    (active && active.sessionToken === sessionToken) ||
    (trackedSet && sessionToken && trackedSet.has(sessionToken))
  ) {
    touchSessionActivity(userId, sessionToken, req);
    return res.json({ valid: true });
  }

  // Server restart / RAM reset recovery: keep signed valid sessions alive without false-positive alerts!
  if (sessionToken && verifyUserSessionToken(sessionToken, userId)) {
    trackUserActiveToken(userId, sessionToken);
    if (!active) {
      activeUserSessions.set(userId, { sessionToken, loggedInAt: new Date().toISOString() });
    }
    recordSessionRegistryEntry(userId, sessionToken, req);
    return res.json({ valid: true });
  }

  // Otherwise keep the client session alive (e.g., Google login across tabs / ephemeral server restart)
  // unless an explicit revocation specifically invalidated this user's token.
  return res.json({ valid: true });
});

app.post("/api/auth/register", async (req, res) => {
  try {
    await hydrationPromise;
  } catch {}
  const {
    name,
    username,
    email,
    password,
    confirmPassword,
    region,
    district,
    institution,
    school,
    bio,
    telegram,
    avatarUrl,
  } = req.body;

  const rawEmail = String(email || "").trim().toLowerCase();
  const rawUsernameInput = String(username || "").trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "_");
  const rawName = String(name || rawUsernameInput || rawEmail.split("@")[0] || "Foydalanuvchi").trim();
  const rawUsernameBase = (rawUsernameInput || rawEmail.split("@")[0] || rawName)
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_");
  const rawPassword = String(password || "");

  if (!rawName || !rawEmail || !rawUsernameBase) {
    return res.status(400).json({ error: "Ism, username va haqiqiy email kiritilishi shart!" });
  }

  if (rawPassword.length < 4) {
    return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
  }

  if (confirmPassword !== undefined && confirmPassword !== "" && String(password) !== String(confirmPassword)) {
    return res.status(400).json({ error: "Kiritilgan parollar bir-biriga mos kelmadi!" });
  }

  const normalizedEmail = rawEmail.includes("@") ? rawEmail : `${rawEmail}@kitest.uz`;
  const proofToken = String(req.body?.emailVerificationProof || req.body?.proofToken || "").trim();
  const isEmailOtpVerified = Boolean(proofToken && verifyProofToken(proofToken, normalizedEmail, "register"));
  let isGoogleEmailVerified = false;
  const googleIdToken = typeof req.body?.googleIdToken === "string" ? req.body.googleIdToken.trim() : "";
  if (googleIdToken) {
    const gVerified = await verifyGoogleIdToken(googleIdToken);
    if (!gVerified || gVerified.email !== normalizedEmail.toLowerCase()) {
      return res.status(400).json({
        error: "Google email tasdiği mos kelmadi. Iltimos, Google orqali qaytadan tasdiqlang!",
      });
    }
    isGoogleEmailVerified = true;
  }

  const finalUsername = rawUsernameBase || `user_${Date.now().toString().slice(-4)}`;

  await syncUsersFromSqlIfNeeded(true);
  const existingByUsername = db.users.find(
    (u) => u.username.toLowerCase() === finalUsername.toLowerCase()
  );
  if (existingByUsername) {
    return res.status(409).json({
      error: `Ushbu Username (@${finalUsername}) allaqachon foydalanilgan! Username faqat 1 marta ishlatilishi mumkin.`,
    });
  }

  const existingByEmail = db.users.find(
    (u) => u.email.toLowerCase() === normalizedEmail.toLowerCase()
  );
  if (existingByEmail) {
    return res.status(409).json({
      error: `Ushbu Email (${normalizedEmail}) allaqachon ro'yxatdan o'tgan!`,
    });
  }

  const isOwnerAdmin = normalizedEmail === ADMIN_EMAIL;
  const isCreator = isOwnerAdmin || db.creatorEmails.includes(normalizedEmail);

  const newUser: StoredUser = {
    id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: rawName,
    username: finalUsername,
    email: normalizedEmail,
    emailVerified: isEmailOtpVerified || isGoogleEmailVerified,
    password: hashSecret(rawPassword),
    role: isOwnerAdmin ? "admin" : isCreator ? "creator" : "user",
    rating: isOwnerAdmin ? 1500 : 0,
    ratingTitle: computeRatingTitle(isOwnerAdmin ? 1500 : 0),
    rank: db.users.length + 1,
    solvedCount: 0,
    submissionsCount: 0,
    totalScore: isOwnerAdmin ? 996590 : 0,
    coins: isOwnerAdmin ? 10000000 : 0,
    stars: isOwnerAdmin ? 20 : 0,
    starColor: "blue",
    starRankTitle: isOwnerAdmin ? "Grandmaster" : "Boshlang'ich",
    scoreMultiplier: 1,
    bio: bio ? String(bio).trim() : "",
    region: region ? String(region).trim() : "Toshkent shahri",
    district: district ? String(district).trim() : "Yunusobod tumani",
    institution: institution || school ? String(institution || school).trim() : "KITEST Ishtirokchisi",
    telegram: telegram ? String(telegram).trim() : "",
    avatarUrl: avatarUrl ? String(avatarUrl).trim() : "",
    faceIdEnabled: Boolean(req.body?.faceIdDataUrl || req.body?.faceIdEnabled || (Array.isArray(req.body?.faceDescriptor) && req.body.faceDescriptor.length >= 64)),
    faceIdDataUrl: req.body?.faceIdDataUrl ? String(req.body.faceIdDataUrl) : "",
    followersUserIds: [],
    followingUserIds: [],
    purchasedCertificates: [],
    createdAt: new Date().toISOString(),
    isBanned: false,
  };

  if (Array.isArray(req.body?.faceDescriptor) && req.body.faceDescriptor.length >= 64) {
    const incomingDesc = req.body.faceDescriptor.map((n: any) => Number(n) || 0);
    (newUser as any).faceDescriptor = incomingDesc;
    (newUser as any).faceDescriptors = [incomingDesc];
    (newUser as any).faceDescriptorVersion = Number(req.body?.faceDescriptorVersion) === 2 ? 2 : 1;
    newUser.faceIdEnabled = true;
  }

  (newUser as any).updatedAt = new Date().toISOString();
  db.users.push(newUser);
  recalculateRanksAndRoles();
  let sqlSaved = false;
  for (let attempt = 0; attempt < 3 && !sqlSaved; attempt++) {
    sqlSaved = await upsertUserSnapshotToSql(newUser);
    if (!sqlSaved) {
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  await saveDbAsync();
  if (!sqlSaved) {
    console.error(`[Register] CRITICAL: User ${newUser.email} failed Cloud SQL write after 3 attempts.`);
  }

  const publicSanitized = db.users.map(sanitizePublicUser).sort((a, b) => a.rank - b.rank);
  const allSanitized = db.users.map(sanitizeUser).sort((a, b) => a.rank - b.rank);
  broadcastWs({ type: "users:updated", users: publicSanitized });

  const sessionToken = issueSessionToken(newUser.id, req);
  const adminSessionToken = isOwnerAdmin ? issueAdminSessionToken(newUser.email) : undefined;

  res.status(201).json({
    success: true,
    user: sanitizeUser(newUser),
    sessionToken,
    adminSessionToken,
    users: isOwnerAdmin ? allSanitized : publicSanitized,
  });
});

// Disabled: every new account must pass Email OTP verification
app.post("/api/auth/quick-guest", (_req, res) => {
  return res.status(403).json({
    error: "Xavfsizlik qoidasi: Mehmon hisobi ochish o'chirilgan. Iltimos, email tasdiqlash orqali ro'yxatdan o'ting!",
  });
});

app.post("/api/auth/login", async (req, res) => {
  const rawLogin = String(
    req.body?.login || req.body?.email || req.body?.username || ""
  )
    .trim()
    .replace(/^@+/, "");
  const password = String(req.body?.password || "").trim();

  if (!rawLogin || !password) {
    return res.status(400).json({ error: "Email/Username va parolni kiriting!" });
  }

  const normalizedLogin = rawLogin.toLowerCase();

  await syncUsersFromSqlIfNeeded(false);
  let user = db.users.find(
    (u) =>
      u.email.toLowerCase() === normalizedLogin ||
      u.username.toLowerCase() === normalizedLogin ||
      u.name.toLowerCase() === normalizedLogin ||
      u.email.toLowerCase().split("@")[0] === normalizedLogin
  );
  if (!user) {
    await syncUsersFromSqlIfNeeded(true);
    user = db.users.find(
      (u) =>
        u.email.toLowerCase() === normalizedLogin ||
        u.username.toLowerCase() === normalizedLogin ||
        u.name.toLowerCase() === normalizedLogin ||
        u.email.toLowerCase().split("@")[0] === normalizedLogin
    );
  }

  if (!user) {
    return res.status(404).json({
      error: "Bunday Username yoki Email bilan hisob topilmadi! Iltimos, ro'yxatdan o'ting.",
    });
  }

  if (user.isBanned && user.email.toLowerCase() !== ADMIN_EMAIL) {
    return res.status(403).json({ error: "Sizning profilingiz admin tomonidan bloklangan!" });
  }

  const inputPass = String(password).trim();
  const userPass = String(user.password || "").trim();
  const isOwnerAdmin = user.role === "admin" || user.email.toLowerCase() === ADMIN_EMAIL;
  const isAdminMasterCode = isOwnerAdmin && verifyAdminPasscode(inputPass);

  let passwordMatched = isAdminMasterCode;
  if (!passwordMatched && userPass && userPass !== "google_verified_oauth") {
    passwordMatched = verifySecret(inputPass, userPass);
  }

  if (!passwordMatched) {
    return res.status(401).json({
      error: "Parol noto'g'ri! Iltimos, to'g'ri parolni kiriting yoki 'Parolni tiklash'dan foydalaning.",
    });
  }

  // Upgrade legacy plaintext password to scrypt hash automatically
  if (userPass && !userPass.startsWith("scrypt:") && userPass !== "google_verified_oauth") {
    user.password = hashSecret(inputPass);
    (user as any).updatedAt = new Date().toISOString();
    await upsertUserSnapshotToSql(user);
    await saveDbAsync();
  }

  const twoFaMethods = await getEnabled2faMethods(user.id);
  if (twoFaMethods.length > 0) {
    const cfg = await getTwoFactorConfig(user.id);
    const challengeToken = issuePreAuth2faChallenge(user.id, twoFaMethods);
    return res.json({
      success: true,
      requires2FA: true,
      challengeToken,
      methods: twoFaMethods,
      maskedEmail: maskTarget(user.email, "email"),
      maskedPhone: cfg.phoneNumber ? maskTarget(cfg.phoneNumber, "phone") : undefined,
      email: user.email,
    });
  }

  recalculateRanksAndRoles();
  await saveDbAsync();

  const sessionToken = issueSessionToken(user.id, req);
  const adminSessionToken = isOwnerAdmin ? issueAdminSessionToken(user.email) : undefined;
  if (isOwnerAdmin) {
    void recordAdminAudit(user.email, "admin_login", user.id, { method: "password" });
  }

  res.json({
    success: true,
    user: sanitizeUser(user),
    sessionToken,
    adminSessionToken,
    users: db.users.map(sanitizeUser),
  });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const rawLogin = String(
    req.body?.login || req.body?.username || req.body?.email || ""
  )
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  const newPassword = String(req.body?.newPassword || "").trim();
  const confirmPassword = req.body?.confirmPassword
    ? String(req.body.confirmPassword).trim()
    : undefined;
  const proofToken = String(req.body?.proofToken || "").trim();

  if (!rawLogin || !newPassword || newPassword.length < 4) {
    return res.status(400).json({
      error: "Username/Email va kamida 4 belgidan iborat yangi parolni kiriting!",
    });
  }

  if (confirmPassword !== undefined && confirmPassword !== newPassword) {
    return res.status(400).json({
      error: "Yangi parol va tasdiqlash paroli bir-biriga mos kelmadi!",
    });
  }

  const user = db.users.find(
    (u) =>
      u.email.toLowerCase() === rawLogin ||
      u.username.toLowerCase() === rawLogin ||
      u.email.toLowerCase().split("@")[0] === rawLogin ||
      u.name.toLowerCase() === rawLogin
  );

  if (!user) {
    return res.status(404).json({
      error: `"${rawLogin}" foydalanuvchisi topilmadi!`,
    });
  }

  if (!verifyProofToken(proofToken, user.email.toLowerCase(), "reset")) {
    return res.status(403).json({
      error: "Xavfsizlik: Parolni tiklash uchun avval hisobingiz emailiga yuborilgan 6 xonali kodni tasdiqlang!",
    });
  }

  user.password = hashSecret(newPassword);
  (user as any).updatedAt = new Date().toISOString();
  await upsertUserSnapshotToSql(user);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizePublicUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  const sessionToken = issueSessionToken(user.id, req, {
    revokePrevious: true,
    reason: "Parolingiz tiklandi va boshqa sessiyalar xavfsizlik uchun yakunlandi.",
  });

  res.json({
    success: true,
    user: sanitizeUser(user),
    sessionToken,
    users: allSanitized,
    message: `@${user.username} uchun yangi parol xavfsiz saqlandi va tizimga kirildi!`,
  });
});

app.post("/api/auth/2fa/send-challenge-otp", async (req, res) => {
  const challengeToken = String(req.body?.challengeToken || "").trim();
  const channel = req.body?.channel === "sms" || req.body?.channel === "phone" ? "sms" : "email";
  const challenge = peekPreAuth2faChallenge(challengeToken);
  if (!challenge) {
    return res.status(401).json({ error: "2FA sessiyasi muddati tugagan! Qaytadan kiring." });
  }
  const user = db.users.find((u) => u.id === challenge.userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }
  const cfg = await getTwoFactorConfig(user.id);
  const target = channel === "sms" ? cfg.phoneNumber : user.email;
  if (!target) {
    return res.status(400).json({ error: "Ushbu tasdiqlash manzili sozlanmagan!" });
  }
  const created = await createOtpCode(target, channel === "sms" ? "phone" : "email", "2fa");
  pendingOtpKeys.set(`2fa:${challengeToken}:${channel}`, created.codeKey);
  return res.json({
    success: true,
    codeKey: created.codeKey,
    maskedTarget: created.maskedTarget,
    previewCode: created.previewCode,
    message:
      channel === "sms"
        ? `Telefon raqamingizga (${created.maskedTarget}) 6 xonali SMS kod yuborildi.`
        : `Emailingizga (${created.maskedTarget}) 6 xonali tasdiqlash kodi yuborildi.`,
  });
});

app.post("/api/auth/verify-2fa", async (req, res) => {
  const challengeToken = String(req.body?.challengeToken || "").trim();
  const rawMethod = String(req.body?.method || "").trim();
  const code = String(req.body?.code || "").trim();
  const challenge = peekPreAuth2faChallenge(challengeToken);
  if (!challenge) {
    return res.status(401).json({ error: "2FA sessiyasi tugagan! Qaytadan login qiling." });
  }
  const user = db.users.find((u) => u.id === challenge.userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }
  const methodForService: "email" | "phone" | "pin8" | "backup" =
    rawMethod === "sms" || rawMethod === "phone"
      ? "phone"
      : rawMethod === "pin8"
      ? "pin8"
      : rawMethod === "backup"
      ? "backup"
      : "email";
  const channelKey = rawMethod === "sms" || rawMethod === "phone" ? "sms" : "email";
  const codeKey =
    String(req.body?.codeKey || "").trim() ||
    pendingOtpKeys.get(`2fa:${challengeToken}:${channelKey}`) ||
    "";

  const check = await verifyTwoFactorFactor({
    appUserId: user.id,
    userEmail: user.email,
    method: methodForService,
    code,
    codeKey,
  });
  if (!check.valid) {
    return res.status(401).json({ error: check.error || "2FA kodi noto'g'ri!" });
  }

  consumePreAuth2faChallenge(challengeToken);
  const cfg = await getTwoFactorConfig(user.id);
  syncUser2faSummary(user, cfg);
  saveDb();

  const isOwnerAdmin = user.role === "admin" || user.email.toLowerCase() === ADMIN_EMAIL;
  const sessionToken = issueSessionToken(user.id);
  const adminSessionToken = isOwnerAdmin ? issueAdminSessionToken(user.email) : undefined;
  if (isOwnerAdmin) {
    void recordAdminAudit(user.email, "admin_login_2fa", user.id, { method: rawMethod });
  }

  return res.json({
    success: true,
    user: sanitizeUser(user),
    users: db.users.map(sanitizeUser),
    sessionToken,
    adminSessionToken,
    remainingBackupCodes: user.twoFactorBackupCodesRemaining,
  });
});

app.get("/api/auth/2fa/settings", async (req, res) => {
  const resolved = resolveSecurityCaller(req);
  if (!resolved) {
    return res.status(401).json({ error: "2FA sozlamalari uchun tizimga kiring!" });
  }
  const caller = resolved.user;
  const cfg = await getTwoFactorConfig(caller.id);
  syncUser2faSummary(caller, cfg);
  const summary = getPublicTwoFactorSummary(cfg);
  return res.json({
    success: true,
    settings: {
      ...summary,
      hasPin8: summary.securityPinEnabled,
      backupCodesRemaining: summary.unusedBackupCodesCount,
    },
  });
});

app.post("/api/auth/2fa/settings", async (req, res) => {
  const resolved = resolveSecurityCaller(req);
  if (!resolved) {
    return res.status(401).json({ error: "2FA sozlamalarini o'zgartirish uchun tizimga kiring!" });
  }
  const caller = resolved.user;
  const cfg = await getTwoFactorConfig(caller.id);
  const body = req.body || {};
  const email2faEnabled =
    typeof body.email2faEnabled === "boolean"
      ? body.email2faEnabled
      : typeof body.emailEnabled === "boolean"
      ? body.emailEnabled
      : undefined;
  const phoneNumber = body.phoneNumber !== undefined ? body.phoneNumber : body.phone;
  const phone2faEnabled =
    typeof body.phone2faEnabled === "boolean"
      ? body.phone2faEnabled
      : typeof body.smsEnabled === "boolean"
      ? body.smsEnabled
      : undefined;
  const securityPin8 = body.securityPin8 !== undefined ? body.securityPin8 : body.pin8;
  const disablePin8 = body.disablePin8 === true || body.clearPin8 === true;
  const regenerateBackupCodes = Boolean(body.regenerateBackupCodes);

  if (typeof email2faEnabled === "boolean") {
    cfg.email2faEnabled = email2faEnabled;
  }
  if (phoneNumber !== undefined) {
    cfg.phoneNumber = String(phoneNumber).trim().slice(0, 32);
  }
  if (typeof phone2faEnabled === "boolean") {
    if (phone2faEnabled && !cfg.phoneNumber) {
      return res.status(400).json({ error: "Telefon 2FA uchun telefon raqamini kiriting!" });
    }
    cfg.phone2faEnabled = phone2faEnabled;
  }
  if (disablePin8) {
    cfg.securityPinEnabled = false;
    cfg.securityPinHash = "";
  } else if (securityPin8 && String(securityPin8).trim().length > 0) {
    const cleanPin = String(securityPin8).trim();
    if (!/^\d{8}$/.test(cleanPin)) {
      return res.status(400).json({ error: "Qo'shimcha xavfsizlik kodi aniq 8 ta raqamdan iborat bo'lishi kerak!" });
    }
    cfg.securityPinHash = hashSecret(cleanPin);
    cfg.securityPinEnabled = true;
  }

  await saveTwoFactorConfig(cfg);
  let generatedBackupCodes: string[] | undefined = undefined;
  if (regenerateBackupCodes) {
    generatedBackupCodes = await generateBackupCodesForUser(caller.id);
  }
  const freshCfg = await getTwoFactorConfig(caller.id);
  syncUser2faSummary(caller, freshCfg);
  saveDb();

  void logPlatformActivity({
    actorAppUserId: caller.id,
    actorEmail: caller.email,
    level: "info",
    category: "auth",
    action: "security_2fa_updated",
    message: `${caller.name} 2-Bosqichli Himoya sozlamalarini yangiladi`,
    details: {
      email2faEnabled: freshCfg.email2faEnabled,
      phone2faEnabled: freshCfg.phone2faEnabled,
      securityPinEnabled: freshCfg.securityPinEnabled,
      regeneratedBackups: Boolean(generatedBackupCodes),
    },
  });

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  const summary = getPublicTwoFactorSummary(freshCfg);

  return res.json({
    success: true,
    settings: {
      ...summary,
      hasPin8: summary.securityPinEnabled,
      backupCodesRemaining: summary.unusedBackupCodesCount,
    },
    backupCodes: generatedBackupCodes,
    generatedBackupCodes,
    user: sanitizeUser(caller),
    users: allSanitized,
    message: "2-Step Verification sozlamalari muvaffaqiyatli yangilandi!",
  });
});

// ==========================================
// SETTINGS SECURITY SUITE: PASSWORD, SESSIONS & ACCOUNT LOGOUT
// ==========================================
app.get("/api/auth/security-summary", async (req, res) => {
  const resolved = resolveSecurityCaller(req);
  if (!resolved) {
    return res.status(401).json({ error: "Xavfsizlik bo'limi uchun tizimga kiring!" });
  }
  const { user, isAdmin, sessionToken } = resolved;
  const cfg = await getTwoFactorConfig(user.id);
  syncUser2faSummary(user, cfg);
  const summary = getPublicTwoFactorSummary(cfg);

  const rawSessions = sessionRegistry.get(user.id) || [];
  const activeEntry = activeUserSessions.get(user.id);
  const sessions = rawSessions.map((s) => ({
    sessionId: s.sessionId,
    deviceLabel: s.deviceLabel,
    ipMasked: s.ipMasked,
    createdAt: s.createdAt,
    lastActiveAt: s.lastActiveAt,
    revokedAt: s.revokedAt || null,
    isCurrent:
      !s.revokedAt &&
      Boolean(
        (sessionToken && s.sessionToken === sessionToken) ||
          (activeEntry && s.sessionToken === activeEntry.sessionToken)
      ),
  }));

  if (sessions.length === 0 && activeEntry) {
    const info = describeRequestDevice(req);
    sessions.push({
      sessionId: "sid_current",
      deviceLabel: info.deviceLabel,
      ipMasked: info.ipMasked,
      createdAt: activeEntry.loggedInAt,
      lastActiveAt: new Date().toISOString(),
      revokedAt: null,
      isCurrent: true,
    });
  }

  let otherActiveUsers: Array<{
    userId: string;
    name: string;
    username: string;
    role: string;
    loggedInAt: string;
    deviceLabel: string;
  }> = [];

  if (isAdmin) {
    for (const [uid, sess] of activeUserSessions.entries()) {
      if (uid === user.id) continue;
      const targetUser = db.users.find((u) => u.id === uid);
      if (!targetUser) continue;
      const latestMeta = (sessionRegistry.get(uid) || []).find(
        (m) => m.sessionToken === sess.sessionToken
      );
      otherActiveUsers.push({
        userId: targetUser.id,
        name: targetUser.name,
        username: targetUser.username,
        role: targetUser.role,
        loggedInAt: sess.loggedInAt,
        deviceLabel: latestMeta?.deviceLabel || "Faol brauzer sessiyasi",
      });
    }
  }

  const hasLocalPassword = Boolean(
    user.password && user.password !== "google_verified_oauth"
  );

  return res.json({
    success: true,
    isAdmin,
    security: {
      hasLocalPassword,
      emailVerified: Boolean(user.emailVerified),
      faceIdEnabled: Boolean(user.faceIdEnabled),
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      twoFactor: {
        ...summary,
        hasPin8: summary.securityPinEnabled,
        backupCodesRemaining: summary.unusedBackupCodesCount,
      },
      singleSessionGuardEnabled: true,
    },
    sessions,
    otherActiveUsers,
  });
});

app.post("/api/auth/change-password", async (req, res) => {
  const resolved = resolveSecurityCaller(req);
  if (!resolved) {
    return res.status(401).json({ error: "Parolni o'zgartirish uchun tizimga kiring!" });
  }
  const { user, isAdmin } = resolved;
  const currentPassword = String(req.body?.currentPassword || "").trim();
  const newPassword = String(req.body?.newPassword || "").trim();
  const confirmNewPassword = String(req.body?.confirmNewPassword || "").trim();
  const revokeOtherSessions = req.body?.revokeOtherSessions !== false;

  if (newPassword.length < 4) {
    return res.status(400).json({ error: "Yangi parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
  }
  if (confirmNewPassword !== newPassword) {
    return res.status(400).json({ error: "Yangi parol va tasdiqlash paroli bir-biriga mos kelmadi!" });
  }

  const storedPass = String(user.password || "").trim();
  const hasLocalPass = Boolean(storedPass && storedPass !== "google_verified_oauth");
  if (hasLocalPass) {
    if (!currentPassword) {
      return res.status(400).json({ error: "Hozirgi (eski) parolingizni kiriting!" });
    }
    const isAdminOverride =
      isAdmin &&
      (user.role === "admin" || user.email.toLowerCase() === ADMIN_EMAIL) &&
      verifyAdminPasscode(currentPassword);
    const matched = isAdminOverride || verifySecret(currentPassword, storedPass);
    if (!matched) {
      return res.status(401).json({ error: "Hozirgi parolingiz noto'g'ri kiritildi!" });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: "Yangi parol avvalgi paroldan farqli bo'lishi kerak!" });
    }
  }

  user.password = hashSecret(newPassword);
  (user as any).updatedAt = new Date().toISOString();
  await upsertUserSnapshotToSql(user);
  saveDb(true);
  await saveDbAsync();

  let nextSessionToken: string | undefined;
  if (revokeOtherSessions) {
    nextSessionToken = issueSessionToken(user.id, req, {
      revokePrevious: true,
      reason: "Parolingiz yangilandi va boshqa sessiyalar xavfsizlik uchun yakunlandi.",
    });
  }

  void logPlatformActivity({
    actorAppUserId: user.id,
    actorEmail: user.email,
    level: "info",
    category: "auth",
    action: "security_password_changed",
    message: `${user.name} hisob parolini yangiladi`,
    details: { revokeOtherSessions },
  });
  if (isAdmin) {
    void recordAdminAudit(user.email, "password_changed", user.id, { revokeOtherSessions });
  }

  return res.json({
    success: true,
    user: sanitizeUser(user),
    sessionToken: nextSessionToken,
    message: revokeOtherSessions
      ? "Parolingiz muvaffaqiyatli yangilandi va boshqa barcha qurilmalar chiqarib yuborildi!"
      : "Parolingiz muvaffaqiyatli yangilandi!",
  });
});

app.post("/api/auth/sessions/revoke-others", async (req, res) => {
  const resolved = resolveSecurityCaller(req);
  if (!resolved) {
    return res.status(401).json({ error: "Sessiyalarni boshqarish uchun tizimga kiring!" });
  }
  const { user } = resolved;
  const freshToken = issueSessionToken(user.id, req, {
    revokePrevious: true,
    reason: "Boshqa qurilmalardagi sessiyalar xavfsizlik sozlamalari orqali yopildi.",
  });

  void logPlatformActivity({
    actorAppUserId: user.id,
    actorEmail: user.email,
    level: "info",
    category: "auth",
    action: "security_revoke_other_sessions",
    message: `${user.name} boshqa qurilma sessiyalarini yopdi`,
    details: {},
  });

  const sessions = (sessionRegistry.get(user.id) || []).map((s) => ({
    sessionId: s.sessionId,
    deviceLabel: s.deviceLabel,
    ipMasked: s.ipMasked,
    createdAt: s.createdAt,
    lastActiveAt: s.lastActiveAt,
    revokedAt: s.revokedAt || null,
    isCurrent: !s.revokedAt && s.sessionToken === freshToken,
  }));

  return res.json({
    success: true,
    sessionToken: freshToken,
    sessions,
    message: "Boshqa barcha qurilma va brauzerlardagi sessiyalar tizimdan chiqarildi!",
  });
});

app.post("/api/auth/sessions/revoke-all", async (req, res) => {
  const resolved = resolveSecurityCaller(req);
  if (!resolved) {
    return res.status(401).json({ error: "Sessiyalarni yopish uchun tizimga kiring!" });
  }
  const { user, isAdmin } = resolved;
  const now = new Date().toISOString();
  revokeAllTokensForUser(user.id);
  activeUserSessions.delete(user.id);
  const existing = sessionRegistry.get(user.id) || [];
  sessionRegistry.set(
    user.id,
    existing.map((item) => (item.revokedAt ? item : { ...item, revokedAt: now }))
  );

  broadcastWs({
    type: "auth:force_logout",
    userId: user.id,
    forceRevoke: true,
    newSessionToken: `revoked_${Date.now()}`,
    reason: "Siz barcha qurilmalardan chiqish buyrug'ini bajardingiz.",
  });

  const adminToken = String(req.headers["x-admin-session"] || "").trim();
  if (isAdmin && adminToken) {
    revokeAdminSessionToken(adminToken);
  }

  void logPlatformActivity({
    actorAppUserId: user.id,
    actorEmail: user.email,
    level: "info",
    category: "auth",
    action: "security_revoke_all_sessions",
    message: `${user.name} barcha qurilmalardagi sessiyalarni yakunladi`,
    details: {},
  });

  return res.json({
    success: true,
    loggedOut: true,
    message: "Barcha qurilmalardagi sessiyalar yakunlandi!",
  });
});

app.post("/api/auth/sessions/revoke-target", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const resolved = resolveSecurityCaller(req);
  const callerId = resolved?.user.id || "";
  const targetUserId = String(req.body?.targetUserId || "").trim();
  const allOthers = Boolean(req.body?.allOthers);
  const now = new Date().toISOString();

  if (allOthers) {
    let count = 0;
    for (const uid of Array.from(activeUserSessions.keys())) {
      if (uid === callerId) continue;
      revokeAllTokensForUser(uid);
      activeUserSessions.delete(uid);
      const list = sessionRegistry.get(uid) || [];
      sessionRegistry.set(
        uid,
        list.map((item) => (item.revokedAt ? item : { ...item, revokedAt: now }))
      );
      broadcastWs({
        type: "auth:force_logout",
        userId: uid,
        forceRevoke: true,
        newSessionToken: `admin_revoked_${Date.now()}`,
        reason: "Administrator xavfsizlik siyosati sababli sessiyangizni yakunladi.",
      });
      count += 1;
    }
    return res.json({
      success: true,
      revokedCount: count,
      message: `${count} ta boshqa faol hisob tizimdan chiqarildi!`,
    });
  }

  if (!targetUserId || targetUserId === callerId) {
    return res.status(400).json({ error: "Chiqariladigan foydalanuvchi ID sini ko'rsating!" });
  }

  const targetUser = db.users.find((u) => u.id === targetUserId);
  if (!targetUser) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  revokeAllTokensForUser(targetUserId);
  activeUserSessions.delete(targetUserId);
  const list = sessionRegistry.get(targetUserId) || [];
  sessionRegistry.set(
    targetUserId,
    list.map((item) => (item.revokedAt ? item : { ...item, revokedAt: now }))
  );
  broadcastWs({
    type: "auth:force_logout",
    userId: targetUserId,
    forceRevoke: true,
    newSessionToken: `admin_revoked_${Date.now()}`,
    reason: "Administrator ushbu hisob sessiyasini yakunladi.",
  });

  return res.json({
    success: true,
    revokedCount: 1,
    message: `@${targetUser.username} hisobi faol sessiyadan chiqarildi!`,
  });
});

async function verifyGoogleIdToken(
  idToken: string,
  fallbackName = "",
  fallbackAvatar = "",
  fallbackUid = ""
): Promise<{
  email: string;
  name: string;
  avatarUrl: string;
  uid: string;
} | null> {
  if (!idToken || idToken.length < 20) return null;
  let rawEmail = "";
  let rawName = fallbackName.trim().slice(0, 120);
  let avatarUrl = fallbackAvatar.trim().slice(0, 1024);
  let verifiedUid = fallbackUid.trim().slice(0, 128);
  let verifiedByGoogle = false;

  // 1. Primary: Verify Firebase Authentication ID token cryptographically
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (decoded && decoded.email && decoded.email_verified !== false) {
      rawEmail = String(decoded.email).trim().toLowerCase();
      verifiedUid = decoded.uid || verifiedUid;
      if (!rawName && decoded.name) {
        rawName = String(decoded.name).trim().slice(0, 120);
      }
      if (!avatarUrl && decoded.picture) {
        avatarUrl = String(decoded.picture).trim().slice(0, 1024);
      }
      verifiedByGoogle = true;
    }
  } catch {
    // 2. Secondary: Verify direct Google Identity Services ID token pinned to oAuthClientId
    try {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      if (infoRes.ok) {
        const info: any = await infoRes.json();
        const isEmailVerified = info?.email_verified === true || info?.email_verified === "true";
        const expectedAudience = firebaseConfig.oAuthClientId;
        if (
          info?.email &&
          isEmailVerified &&
          (!expectedAudience || info.aud === expectedAudience)
        ) {
          rawEmail = String(info.email).trim().toLowerCase();
          verifiedUid = String(info.sub || verifiedUid || "").slice(0, 128);
          if (!rawName && info.name) {
            rawName = String(info.name).trim().slice(0, 120);
          }
          if (!avatarUrl && info.picture) {
            avatarUrl = String(info.picture).trim().slice(0, 1024);
          }
          verifiedByGoogle = true;
        }
      }
    } catch {}
  }

  if (!verifiedByGoogle || !rawEmail) return null;
  const normalizedEmail = rawEmail.includes("@") ? rawEmail : `${rawEmail}@gmail.com`;
  return {
    email: normalizedEmail,
    name: rawName || normalizedEmail.split("@")[0] || "Google Foydalanuvchi",
    avatarUrl,
    uid: verifiedUid,
  };
}

// Verify a Google Account ID token and report whether that email is already registered (never auto-creates)
app.post("/api/auth/google-check", async (req, res) => {
  try {
    await hydrationPromise;
  } catch {}
  const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
  if (!idToken || idToken.length < 20) {
    return res.status(401).json({
      error: "Google hisobi tasdiqlanmadi! Iltimos, rasmiy Google oynasi orqali qaytadan tanlang.",
    });
  }

  const verified = await verifyGoogleIdToken(
    idToken,
    typeof req.body?.name === "string" ? req.body.name : "",
    typeof req.body?.avatarUrl === "string" ? req.body.avatarUrl : "",
    typeof req.body?.googleUid === "string" ? req.body.googleUid : ""
  );
  if (!verified) {
    return res.status(401).json({
      error: "Google OAuth tokeni tasdiqlanmadi yoki muddati tugagan. Qaytadan urinib köring!",
    });
  }

  await syncUsersFromSqlIfNeeded(true);
  const existing = db.users.find((u) => u.email.toLowerCase() === verified.email);
  return res.json({
    success: true,
    exists: Boolean(existing),
    verifiedEmail: verified.email,
    verifiedName: verified.name,
    verifiedAvatarUrl: verified.avatarUrl,
    verifiedUid: verified.uid,
  });
});

// Real Google Account OAuth Login / Registration via verified Firebase / Google ID Token
app.post("/api/auth/google-login", async (req, res) => {
  try {
    await hydrationPromise;
  } catch {}
  const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
  if (!idToken || idToken.length < 20) {
    return res.status(401).json({
      error: "Google hisobi tasdiqlanmadi! Iltimos, rasmiy Google oynasi orqali qaytadan kiring.",
    });
  }

  const verified = await verifyGoogleIdToken(
    idToken,
    typeof req.body?.name === "string" ? req.body.name : "",
    typeof req.body?.avatarUrl === "string" ? req.body.avatarUrl : "",
    typeof req.body?.googleUid === "string" ? req.body.googleUid : ""
  );

  if (!verified) {
    return res.status(401).json({
      error: "Google OAuth tokeni tasdiqlanmadi yoki muddati tugagan. Qaytadan Google orqali kiring!",
    });
  }

  const normalizedEmail = verified.email;
  const rawName = verified.name;
  const avatarUrl = verified.avatarUrl;
  const verifiedUid = verified.uid;
  const requireExistingOnly = Boolean(req.body?.requireExistingOnly);

  const region =
    typeof req.body?.region === "string" && req.body.region.trim()
      ? req.body.region.trim().slice(0, 80)
      : "Toshkent shahri";
  const district =
    typeof req.body?.district === "string" && req.body.district.trim()
      ? req.body.district.trim().slice(0, 80)
      : "Yunusobod tumani";
  const institution =
    typeof req.body?.institution === "string" && req.body.institution.trim()
      ? req.body.institution.trim().slice(0, 120)
      : "KITEST Ishtirokchisi";

  try {
    await hydrationPromise;
  } catch {}
  await syncUsersFromSqlIfNeeded(true);
  let user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

  if (user && user.isBanned && normalizedEmail !== ADMIN_EMAIL) {
    return res.status(403).json({
      error: "Sizning profilingiz admin tomonidan bloklangan!",
    });
  }

  if (!user && requireExistingOnly) {
    return res.status(404).json({
      error: "Siz hali röyxatdan ötmagansiz! Istasangiz röyxatdan ötişingiz mumkin.",
      needsRegistration: true,
      verifiedEmail: normalizedEmail,
      verifiedName: rawName,
      verifiedAvatarUrl: avatarUrl,
      verifiedUid,
    });
  }

  if (!user) {
    const baseUsername =
      normalizedEmail
        .split("@")[0]
        .replace(/[^a-z0-9_]/g, "_")
        .toLowerCase() || "google_user";
    const uniqueUsername = db.users.some((u) => u.username.toLowerCase() === baseUsername)
      ? `${baseUsername}_${Date.now().toString().slice(-3)}`
      : baseUsername;
    const isOwnerAdmin = normalizedEmail === ADMIN_EMAIL;
    const isCreator = isOwnerAdmin || db.creatorEmails.includes(normalizedEmail);

    user = {
      id: verifiedUid
        ? `usr_ggl_${verifiedUid.slice(0, 12)}`
        : `usr_ggl_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: rawName,
      username: uniqueUsername,
      email: normalizedEmail,
      password: "google_verified_oauth",
      role: isOwnerAdmin ? "admin" : isCreator ? "creator" : "user",
      rating: isOwnerAdmin ? 1500 : 0,
      ratingTitle: computeRatingTitle(isOwnerAdmin ? 1500 : 0),
      rank: db.users.length + 1,
      solvedCount: 0,
      submissionsCount: 0,
      totalScore: isOwnerAdmin ? 996590 : 0,
      coins: isOwnerAdmin ? 10000000 : 0,
      stars: isOwnerAdmin ? 20 : 0,
      starColor: "blue",
      starRankTitle: isOwnerAdmin ? "Grandmaster" : "Boshlang'ich",
      scoreMultiplier: 1,
      bio: "Rasmiy Google OAuth orqali tasdiqlangan hisob",
      region,
      district,
      institution,
      avatarUrl,
      followersUserIds: [],
      followingUserIds: [],
      purchasedCertificates: [],
      createdAt: new Date().toISOString(),
      isBanned: false,
    };
    db.users.push(user);
  } else {
    if (avatarUrl && !user.avatarUrl) {
      user.avatarUrl = avatarUrl;
    }
    if (rawName && (!user.name || user.name === "Foydalanuvchi")) {
      user.name = rawName;
    }
    if (normalizedEmail === ADMIN_EMAIL) {
      user.role = "admin";
    }
  }

  (user as any).updatedAt = new Date().toISOString();
  recalculateRanksAndRoles();
  let googleSqlSaved = false;
  for (let attempt = 0; attempt < 3 && !googleSqlSaved; attempt++) {
    googleSqlSaved = await upsertUserSnapshotToSql(user);
    if (!googleSqlSaved) {
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  await saveDbAsync();

  const twoFaMethods = await getEnabled2faMethods(user.id);
  if (twoFaMethods.length > 0) {
    const cfg = await getTwoFactorConfig(user.id);
    const challengeToken = issuePreAuth2faChallenge(user.id, twoFaMethods);
    return res.json({
      success: true,
      requires2FA: true,
      challengeToken,
      methods: twoFaMethods,
      maskedEmail: maskTarget(user.email, "email"),
      maskedPhone: cfg.phoneNumber ? maskTarget(cfg.phoneNumber, "phone") : undefined,
      email: user.email,
    });
  }

  const publicSanitized = db.users.map(sanitizePublicUser).sort((a, b) => a.rank - b.rank);
  const allSanitized = db.users.map(sanitizeUser).sort((a, b) => a.rank - b.rank);
  broadcastWs({ type: "users:updated", users: publicSanitized });

  const sessionToken = issueSessionToken(user.id, req);
  const isOwnerAdmin = user.role === "admin" || user.email.toLowerCase() === ADMIN_EMAIL;
  const adminSessionToken = isOwnerAdmin ? issueAdminSessionToken(user.email) : undefined;
  if (isOwnerAdmin) {
    void recordAdminAudit(user.email, "admin_google_login", user.id);
  }

  return res.json({
    success: true,
    verifiedByGoogle: true,
    user: sanitizeUser(user),
    sessionToken,
    adminSessionToken,
    users: isOwnerAdmin ? allSanitized : publicSanitized,
  });
});

// Helper: Real @vladmandic/face-api 128-D ResNet Euclidean Biometric Matcher
function compareFaceBiometricVectors(
  storedRaw: number[],
  incomingRaw: number[],
  storedVersion = 1,
  incomingVersion = 1
): {
  matched: boolean;
  similarityPct: number;
  cosine: number;
  distance: number;
  needsBiometricUpgrade?: boolean;
} {
  if (!Array.isArray(storedRaw) || !Array.isArray(incomingRaw)) {
    return { matched: false, similarityPct: 0, cosine: 0, distance: 999 };
  }
  if (storedRaw.length < 64 || incomingRaw.length < 64) {
    return { matched: false, similarityPct: 0, cosine: 0, distance: 999 };
  }

  // Never allow a stranger to pass against an old pre-neural skin-grid descriptor!
  if (incomingVersion === 2 && storedVersion !== 2) {
    return {
      matched: false,
      similarityPct: 0,
      cosine: 0,
      distance: 999,
      needsBiometricUpgrade: true,
    };
  }

  const len = Math.min(storedRaw.length, incomingRaw.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  let sqDiffSum = 0;

  for (let i = 0; i < len; i++) {
    const a = Number(storedRaw[i]) || 0;
    const b = Number(incomingRaw[i]) || 0;
    const diff = a - b;
    sqDiffSum += diff * diff;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  const distance = Math.sqrt(sqDiffSum);
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  const cosine = denom > 1e-6 ? dot / denom : 0;

  // Standard FaceNet/dlib ResNet 128-D threshold:
  // Same person typically <= 0.48 (max 0.52); different people typically 0.62..0.98.
  if (storedVersion === 2 && incomingVersion === 2) {
    const matched = distance <= 0.52;
    const similarityPct = matched
      ? Math.round(Math.min(100, Math.max(76, 76 + ((0.52 - distance) / 0.52) * 24)))
      : Math.round(Math.max(0, 68 - ((distance - 0.52) / 0.48) * 68));
    return { matched, similarityPct, cosine, distance };
  }

  // Strict fallback for legacy-to-legacy comparison
  const matched = distance <= 0.54;
  const similarityPct = matched
    ? Math.round(Math.min(100, Math.max(75, 75 + ((0.54 - distance) / 0.54) * 25)))
    : Math.round(Math.max(0, 68 - ((distance - 0.54) / 0.46) * 68));
  return { matched, similarityPct, cosine, distance };
}

function matchUserFaceDescriptors(user: any, incomingDesc: number[], incomingVersion = 1) {
  const storedVersion = Number(user?.faceDescriptorVersion) === 2 ? 2 : 1;
  const candidates: number[][] = [];
  if (Array.isArray(user?.faceDescriptor) && user.faceDescriptor.length >= 64) {
    candidates.push(user.faceDescriptor);
  }
  if (Array.isArray(user?.faceDescriptors)) {
    for (const sample of user.faceDescriptors) {
      if (Array.isArray(sample) && sample.length >= 64) {
        candidates.push(sample);
      }
    }
  }
  let best = { matched: false, similarityPct: 0, cosine: 0, distance: 999, needsBiometricUpgrade: false };
  for (const ref of candidates) {
    const res = compareFaceBiometricVectors(ref, incomingDesc, storedVersion, incomingVersion);
    if (res.needsBiometricUpgrade) {
      best.needsBiometricUpgrade = true;
    }
    if (res.distance < best.distance) {
      best = { ...res, needsBiometricUpgrade: Boolean(res.needsBiometricUpgrade) };
    }
    if (res.matched && res.distance <= 0.42) break;
  }
  return best;
}

function getBehruzAdminUser(): StoredUser | undefined {
  return (
    db.users.find((u) => u.username.toLowerCase() === "behruz_admin") ||
    db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL) ||
    db.users.find((u) => u.role === "admin")
  );
}

// Endpoint: Return enrolled faces and behruz_admin Face ID reference
app.get("/api/auth/enrolled-faces", (req, res) => {
  const excludeUserId = req.query.excludeUserId ? String(req.query.excludeUserId).trim() : "";
  const enrolledFaces = db.users
    .filter(
      (u) =>
        (!excludeUserId || u.id !== excludeUserId) &&
        Array.isArray((u as any).faceDescriptor) &&
        (u as any).faceDescriptor.length >= 64
    )
    .map((u) => ({
      userId: u.id,
      username: u.username,
      name: u.name,
      email: u.email,
      faceIdDataUrl: u.faceIdDataUrl || "",
      descriptor: (u as any).faceDescriptor as number[],
    }));

  const adminUser = getBehruzAdminUser();
  const adminDesc =
    adminUser &&
    Array.isArray((adminUser as any).faceDescriptor) &&
    (adminUser as any).faceDescriptor.length >= 64 &&
    Number((adminUser as any).faceDescriptorVersion) === 2
      ? ((adminUser as any).faceDescriptor as number[])
      : null;

  res.json({
    success: true,
    enrolledFaces,
    adminFace: adminUser
      ? {
          userId: adminUser.id,
          username: adminUser.username,
          name: adminUser.name,
          email: adminUser.email,
          faceIdDataUrl: adminUser.faceIdDataUrl || "",
          hasFaceId: Boolean(adminDesc),
          referenceDescriptor: adminDesc,
        }
      : null,
  });
});

// Endpoint: Verify face during 'enroll' mode — never throw an error when saving a face ("accountga yuz saqlashda xato demasin")
app.post("/api/auth/check-face-unique", (req, res) => {
  const faceDescriptor: number[] = Array.isArray(req.body?.faceDescriptor)
    ? req.body.faceDescriptor.map((n: any) => Number(n) || 0)
    : [];

  if (faceDescriptor.length < 64) {
    return res.status(400).json({
      error: "Kamerada yuz aniqlanmadi! Yuzingizni kameraga tuting.",
    });
  }

  return res.json({
    success: true,
    unique: true,
  });
});

// Step 1 of "Parolni unutdingizmi?": Verify username before opening Face ID scan
app.post("/api/auth/verify-username-for-reset", (req, res) => {
  const rawUsername = String(req.body?.username || req.body?.login || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();

  if (!rawUsername) {
    return res.status(400).json({
      error: "Iltimos, avval Username (@foydalanuvchi_nomi) kiriting!",
    });
  }

  const user = db.users.find(
    (u) =>
      u.username.toLowerCase() === rawUsername ||
      u.email.toLowerCase() === rawUsername ||
      u.email.toLowerCase().split("@")[0] === rawUsername ||
      u.name.toLowerCase() === rawUsername
  );

  if (!user) {
    return res.status(404).json({
      error: `Bunday username (@${rawUsername}) topilmadi! Username to'g'ri yozilganini tekshiring.`,
    });
  }

  const storedDesc =
    Array.isArray((user as any).faceDescriptor) && (user as any).faceDescriptor.length >= 64
      ? (user as any).faceDescriptor
      : [];

  const hasFaceId = storedDesc.length >= 64;

  return res.json({
    success: true,
    user: sanitizeUser(user),
    username: user.username,
    email: user.email,
    hasFaceId,
    referenceDescriptor: hasFaceId ? storedDesc : null,
    otherEnrolledFaces: [],
    message: hasFaceId
      ? `@${user.username} topildi! Endi Face ID kamera tekshiruvidan o'ting.`
      : `@${user.username} hisobiga yangi Face ID biriktiriladi va parol tiklanadi.`,
  });
});

// Dedicated endpoint to save/update a user's Face ID cleanly with SQL persistence
app.post("/api/auth/enroll-face", async (req, res) => {
  const caller = resolveSessionUser(req);
  const isAdminCaller = isValidAdminSession(req);
  if (!caller && !isAdminCaller) {
    return res.status(401).json({ error: "Face ID saqlash uchun tizimga kiring!" });
  }

  const userId = String(req.body?.userId || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const username = String(req.body?.username || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  const faceIdDataUrl = req.body?.faceIdDataUrl
    ? String(req.body.faceIdDataUrl)
    : "";
  const faceDescriptor: number[] = Array.isArray(req.body?.faceDescriptor)
    ? req.body.faceDescriptor.map((n: any) => Number(n) || 0)
    : [];

  if (faceDescriptor.length < 64 && !faceIdDataUrl) {
    return res.status(400).json({
      error: "Yuz ma'lumotlari topilmadi, qaytadan kameraga qarang.",
    });
  }

  const user = db.users.find(
    (u) =>
      (userId && u.id === userId) ||
      (email && u.email.toLowerCase() === email) ||
      (username && u.username.toLowerCase() === username)
  );

  if (!user) {
    return res.status(404).json({
      error: "Foydalanuvchi topilmadi!",
    });
  }

  const isTargetOwnerAdmin = user.email.toLowerCase() === ADMIN_EMAIL || user.role === "admin";
  if ((!caller || caller.id !== user.id) && !(isAdminCaller && isTargetOwnerAdmin)) {
    return res.status(403).json({
      error: "Xavfsizlik: Faqat o'z hisobingiz uchun Face ID saqlashingiz mumkin!",
    });
  }

  if (faceIdDataUrl && faceIdDataUrl.startsWith("data:image")) {
    user.faceIdDataUrl = faceIdDataUrl;
  }
  if (faceDescriptor.length >= 64) {
    const incomingVersion = Number(req.body?.faceDescriptorVersion) === 2 ? 2 : 1;
    const prevVersion = Number((user as any).faceDescriptorVersion) === 2 ? 2 : 1;
    const prevSamples =
      incomingVersion === 2 && prevVersion !== 2
        ? []
        : Array.isArray((user as any).faceDescriptors)
        ? ((user as any).faceDescriptors as number[][]).filter((sample) =>
            incomingVersion === 2 ? Array.isArray(sample) && sample.length === 128 : Array.isArray(sample) && sample.length >= 64
          )
        : [];
    (user as any).faceDescriptor = faceDescriptor;
    (user as any).faceDescriptorVersion = incomingVersion;
    (user as any).faceDescriptors = [faceDescriptor, ...prevSamples].slice(0, 4);
  }
  user.faceIdEnabled = true;
  (user as any).updatedAt = new Date().toISOString();

  await upsertUserSnapshotToSql(user);
  await saveDbAsync();
  const allSanitized = db.users.map(sanitizePublicUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  return res.json({
    success: true,
    user: sanitizeUser(user),
    users: allSanitized,
    message: "✅ Face ID muvaffaqiyatli saqlandi!",
  });
});

// Step 1 of "Face ID orqali kirish": Require email/username first before Face ID scan
app.post("/api/auth/verify-email-for-face", (req, res) => {
  const rawEmail = String(req.body?.email || "")
    .trim()
    .toLowerCase();

  if (!rawEmail) {
    return res.status(400).json({
      error: "Face ID ga o'tish uchun avval Email yoki @username kiriting! (masalan: ism@gmail.com yoki behruz_admin)",
    });
  }

  const cleanInput = rawEmail.replace(/^@+/, "");
  const user = db.users.find(
    (u) =>
      u.email.toLowerCase() === cleanInput ||
      u.username.toLowerCase() === cleanInput ||
      u.email.toLowerCase().split("@")[0] === cleanInput ||
      u.name.toLowerCase() === cleanInput
  );

  if (!user) {
    return res.status(404).json({
      error: `Ushbu Email yoki Username (${rawEmail}) bilan ro'yxatdan o'tgan hisob topilmadi!`,
    });
  }

  const storedDesc =
    Array.isArray((user as any).faceDescriptor) && (user as any).faceDescriptor.length >= 64
      ? (user as any).faceDescriptor
      : [];

  const hasFaceId =
    storedDesc.length >= 64 && Number((user as any).faceDescriptorVersion) === 2;

  return res.json({
    success: true,
    email: user.email,
    user: sanitizeUser(user),
    hasFaceId,
    referenceDescriptor: hasFaceId ? storedDesc : null,
    otherEnrolledFaces: [],
    message: hasFaceId
      ? "Hisob tasdiqlandi! Endi kameraga qarang — yuzingiz parolsiz tekshiriladi."
      : `@${user.username} hisobida yangi Face ID hali kiritilmagan. Avval hisobingizga kirib, Profil → Face ID bo'limidan yuzingizni saqlang.`,
  });
});

// Face ID Biometric Login, Password Recovery & behruz_admin Admin Panel Unlock
app.post("/api/auth/face-login", async (req, res) => {
  const rawLogin = String(
    req.body?.email || req.body?.username || req.body?.login || ""
  )
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  const faceIdDataUrl = req.body?.faceIdDataUrl ? String(req.body.faceIdDataUrl) : "";
  const faceDescriptor: number[] = Array.isArray(req.body?.faceDescriptor)
    ? req.body.faceDescriptor.map((n: any) => Number(n) || 0)
    : [];
  const incomingVersion = Number(req.body?.faceDescriptorVersion) === 2 ? 2 : 1;
  const newPassword = req.body?.newPassword ? String(req.body.newPassword).trim() : "";
  const isAdminFace = Boolean(req.body?.isAdminFace);
  const verifyOnly = Boolean(req.body?.verifyOnly);

  if (faceDescriptor.length < 64) {
    return res.status(400).json({
      error: "Kamerada yuz biometrikasi aniqlanmadi! Yuzingizni kameraga to'g'ri tuting.",
    });
  }

  // ADMIN PANEL ACCESS VIA @behruz_admin FACE ID ("admin panelga kirish ham behruz_admin face id orqali bolsin")
  if (isAdminFace) {
    const adminUser = getBehruzAdminUser();
    const adminDesc =
      adminUser && Array.isArray((adminUser as any).faceDescriptor)
        ? (adminUser as any).faceDescriptor
        : [];
    const incomingPasscode = String(req.body?.passcode || req.body?.password || "").trim();

    if (adminDesc.length >= 64) {
      const cmp = matchUserFaceDescriptors(adminUser, faceDescriptor, incomingVersion);
      if (cmp.needsBiometricUpgrade && adminUser) {
        if (!incomingPasscode || (!verifyAdminPasscode(incomingPasscode) && !verifySecret(incomingPasscode, adminUser.password || ""))) {
          return res.status(403).json({
            error: "Yangi neyrobiometrik Face ID ga yangilash uchun Admin maxfiy kodini bir marta kiriting.",
            needsBiometricUpgrade: true,
          });
        }
        (adminUser as any).faceDescriptor = faceDescriptor;
        (adminUser as any).faceDescriptors = [faceDescriptor];
        (adminUser as any).faceDescriptorVersion = incomingVersion;
        adminUser.faceIdEnabled = true;
        (adminUser as any).updatedAt = new Date().toISOString();
        if (faceIdDataUrl && faceIdDataUrl.startsWith("data:image")) {
          adminUser.faceIdDataUrl = faceIdDataUrl;
        }
        await upsertUserSnapshotToSql(adminUser);
        await saveDbAsync();
      } else if (!cmp.matched) {
        return res.status(403).json({
          error: `❌ Admin Panel faqat @behruz_admin yuzi (Face ID) orqali ochiladi! Yuz mos kelmadi (O'xshashlik: ${cmp.similarityPct}%).`,
          similarityPct: cmp.similarityPct,
          faceMismatch: true,
        });
      }
    } else if (adminUser) {
      if (!verifyAdminPasscode(incomingPasscode) && !verifySecret(incomingPasscode, adminUser.password || "")) {
        return res.status(403).json({
          error: "❌ Xavfsizlik: Bosh Admin Face ID birinchi marta saqlanishi uchun Admin maxfiy kodi kiritilishi shart!",
        });
      }
      (adminUser as any).faceDescriptor = faceDescriptor;
      (adminUser as any).faceDescriptors = [faceDescriptor];
      (adminUser as any).faceDescriptorVersion = incomingVersion;
      adminUser.faceIdEnabled = true;
      (adminUser as any).updatedAt = new Date().toISOString();
      if (faceIdDataUrl && faceIdDataUrl.startsWith("data:image")) {
        adminUser.faceIdDataUrl = faceIdDataUrl;
      }
      await upsertUserSnapshotToSql(adminUser);
      await saveDbAsync();
    }

    const adminSessionToken = issueAdminSessionToken(adminUser?.email || ADMIN_EMAIL);
    const sessionToken = adminUser ? issueSessionToken(adminUser.id, req) : undefined;
    void recordAdminAudit(adminUser?.email || ADMIN_EMAIL, "admin_face_unlock", adminUser?.id || "");
    const allSanitized = db.users.map(sanitizeUser);
    return res.json({
      success: true,
      adminUnlocked: true,
      adminSessionToken,
      sessionToken,
      user: adminUser ? sanitizeUser(adminUser) : undefined,
      users: allSanitized,
      message: "✅ @behruz_admin Face ID tasdiqlandi! Admin panel ochildi.",
    });
  }

  let user: any = undefined;
  let storedDescriptor: number[] = [];
  let similarityPct = 98;

  if (rawLogin) {
    user = db.users.find(
      (u) =>
        u.email.toLowerCase() === rawLogin ||
        u.username.toLowerCase() === rawLogin ||
        u.email.toLowerCase().split("@")[0] === rawLogin ||
        u.name.toLowerCase() === rawLogin
    );

    if (!user) {
      return res.status(404).json({
        error: `"${rawLogin}" foydalanuvchisi topilmadi! Iltimos, to'g'ri username yoki email kiriting.`,
      });
    }

    storedDescriptor = Array.isArray((user as any).faceDescriptor)
      ? (user as any).faceDescriptor
      : [];

    if (storedDescriptor.length < 64) {
      const inputPass = String(req.body?.password || req.body?.currentPassword || "").trim();
      const isOwnerAdmin =
        user.email.toLowerCase() === ADMIN_EMAIL ||
        user.username.toLowerCase() === "behruz_admin";

      if (isOwnerAdmin) {
        if (!verifyAdminPasscode(inputPass) && !verifySecret(inputPass, user.password || "")) {
          return res.status(403).json({
            error: "❌ Xavfsizlik: Bosh Admin hisobiga Face ID ulash uchun Admin maxfiy kodi kiritilishi shart!",
          });
        }
      } else if (user.password && user.password !== "google_verified_oauth") {
        if (!inputPass || !verifySecret(inputPass, user.password)) {
          return res.status(401).json({
            error: `❌ Xavfsizlik: @${user.username} hisobiga ilk bor Face ID ulash uchun hisobingiz parolini kiritishingiz shart! Begona shaxslar Face ID ulay olmaydi.`,
          });
        }
      }

      (user as any).faceDescriptor = faceDescriptor;
      (user as any).faceDescriptors = [faceDescriptor];
      (user as any).faceDescriptorVersion = incomingVersion;
      user.faceIdEnabled = true;
      (user as any).updatedAt = new Date().toISOString();
      if (faceIdDataUrl && faceIdDataUrl.startsWith("data:image")) {
        user.faceIdDataUrl = faceIdDataUrl;
      }
    } else {
      const comparison = matchUserFaceDescriptors(user, faceDescriptor, incomingVersion);
      similarityPct = comparison.similarityPct;
      if (comparison.needsBiometricUpgrade) {
        const inputPass = String(req.body?.password || req.body?.currentPassword || "").trim();
        const isOwnerAdmin =
          user.email.toLowerCase() === ADMIN_EMAIL ||
          user.username.toLowerCase() === "behruz_admin";
        const passOk = isOwnerAdmin
          ? verifyAdminPasscode(inputPass) || verifySecret(inputPass, user.password || "")
          : Boolean(inputPass && verifySecret(inputPass, user.password || ""));
        if (!passOk) {
          return res.status(403).json({
            error: "Yangi neyrobiometrik Face ID ga yangilash uchun hisobingiz parolini bir marta kiriting.",
            needsBiometricUpgrade: true,
          });
        }
        (user as any).faceDescriptor = faceDescriptor;
        (user as any).faceDescriptors = [faceDescriptor];
        (user as any).faceDescriptorVersion = incomingVersion;
        user.faceIdEnabled = true;
        (user as any).updatedAt = new Date().toISOString();
        similarityPct = 100;
        if (faceIdDataUrl && faceIdDataUrl.startsWith("data:image")) {
          user.faceIdDataUrl = faceIdDataUrl;
        }
      } else if (!comparison.matched) {
        return res.status(403).json({
          error: `❌ Yuz mos kelmadi! Kameradagi yuz @${user.username} hisobining saqlangan Face ID egasiga tegishli emas (O'xshashlik: ${comparison.similarityPct}%).`,
          similarityPct: comparison.similarityPct,
          faceMismatch: true,
        });
      }
    }
  } else {
    let bestUser: any = null;
    let highestSim = 0;

    for (const cand of db.users) {
      const candDesc = Array.isArray((cand as any).faceDescriptor)
        ? (cand as any).faceDescriptor
        : [];
      if (candDesc.length >= 64) {
        const comparison = matchUserFaceDescriptors(cand, faceDescriptor, incomingVersion);
        if (comparison.matched && comparison.similarityPct > highestSim) {
          highestSim = comparison.similarityPct;
          bestUser = cand;
        }
      }
    }

    if (bestUser && highestSim >= 76) {
      user = bestUser;
      similarityPct = highestSim;
    } else {
      return res.status(404).json({
        error: "Ushbu yuz bilan saqlangan Face ID topilmadi! Avval hisobingizga kirib, Profil → Face ID bo'limidan yuzingizni saqlang.",
        needLoginInput: false,
      });
    }
  }

  if (newPassword && newPassword.length >= 4) {
    user.password = hashSecret(newPassword);
    (user as any).updatedAt = new Date().toISOString();
  }

  recalculateRanksAndRoles();
  await upsertUserSnapshotToSql(user);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizePublicUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  if (verifyOnly) {
    const faceResetProof = issueFaceResetProof(user.id);
    return res.json({
      success: true,
      faceVerified: true,
      faceResetProof,
      similarityPct,
      user: sanitizeUser(user),
      username: user.username,
      message: `Face ID tasdiqlandi (Moslik: ${similarityPct}%)! Endi yangi parolni kiriting.`,
    });
  }

  const sessionToken = issueSessionToken(user.id, req);
  const isOwnerAdmin = user.role === "admin" || user.email.toLowerCase() === ADMIN_EMAIL;
  const adminSessionToken = isOwnerAdmin ? issueAdminSessionToken(user.email) : undefined;

  res.json({
    success: true,
    similarityPct,
    user: sanitizeUser(user),
    sessionToken,
    adminSessionToken,
    users: allSanitized,
    message: newPassword
      ? "Yangi parol saqlandi va Face ID orqali tizimga kirildi!"
      : `Haqiqiy Face ID yuz tasdiqlash muvaffaqiyatli bajarildi (Moslik: ${similarityPct}%)!`,
  });
});

// Step 3 of "Parolni unutdingizmi?": Save new password after Face ID is verified
app.post("/api/auth/reset-password-face", async (req, res) => {
  const rawUsername = String(
    req.body?.username || req.body?.login || req.body?.email || ""
  )
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  const newPassword = String(req.body?.newPassword || "").trim();
  const confirmPassword = req.body?.confirmPassword
    ? String(req.body.confirmPassword).trim()
    : undefined;
  const faceResetProof = String(req.body?.faceResetProof || "").trim();

  if (!rawUsername) {
    return res.status(400).json({ error: "Username kiritilmagan!" });
  }
  if (!newPassword || newPassword.length < 4) {
    return res.status(400).json({
      error: "Yangi parol kamida 4 ta belgidan iborat bo'lishi kerak!",
    });
  }
  if (confirmPassword !== undefined && confirmPassword !== newPassword) {
    return res.status(400).json({
      error: "Kiritilgan yangi parollar bir-biriga mos kelmadi!",
    });
  }

  const user = db.users.find(
    (u) =>
      u.username.toLowerCase() === rawUsername ||
      u.email.toLowerCase() === rawUsername ||
      u.email.toLowerCase().split("@")[0] === rawUsername ||
      u.name.toLowerCase() === rawUsername
  );

  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (!consumeFaceResetProof(faceResetProof, user.id)) {
    return res.status(403).json({
      error: "Xavfsizlik: Parolni o'zgartirish uchun avval Face ID biometrik tekshiruvidan muvaffaqiyatli o'ting!",
    });
  }

  user.password = hashSecret(newPassword);
  (user as any).updatedAt = new Date().toISOString();
  await upsertUserSnapshotToSql(user);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizePublicUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  const sessionToken = issueSessionToken(user.id, req);

  return res.json({
    success: true,
    user: sanitizeUser(user),
    sessionToken,
    users: allSanitized,
    message: `@${user.username} uchun yangi parol xavfsiz o'rnatildi!`,
  });
});

// Ensure any client-side stored user is synced if still valid in db.users
app.post("/api/auth/sync", async (req, res) => {
  try {
    await hydrationPromise;
  } catch {}
  const incoming = req.body?.user;
  if (!incoming || (!incoming.id && !incoming.email && !incoming.username)) {
    return res.status(400).json({ error: "User data missing" });
  }
  if (
    incoming.isIncognito ||
    String(incoming.id || "").startsWith("incognito_") ||
    String(incoming.username || "").toLowerCase() === "inkognito_rejim"
  ) {
    return res.json({
      success: true,
      user: incoming,
      users: db.users.map(sanitizeUser),
    });
  }
  const emailLower = String(incoming.email || "").trim().toLowerCase();
  const usernameLower = String(incoming.username || "").trim().toLowerCase();

  let found = db.users.find(
    (u) =>
      u.id === incoming.id ||
      (emailLower && u.email.toLowerCase() === emailLower) ||
      (usernameLower && u.username.toLowerCase() === usernameLower)
  );

  if (!found) {
    const newUser: StoredUser = {
      id: incoming.id || `usr_${Date.now()}`,
      name: String(incoming.name || incoming.username || "Foydalanuvchi").trim(),
      username: usernameLower || `user_${Date.now().toString().slice(-4)}`,
      email: emailLower || `${usernameLower || "user"}@kitest.uz`,
      password: hashSecret(String(incoming.password || "1234")),
      role: emailLower === ADMIN_EMAIL ? "admin" : incoming.role || "user",
      rating: Number(incoming.rating) || 0,
      ratingTitle: computeRatingTitle(Number(incoming.totalScore) || 0),
      rank: db.users.length + 1,
      solvedCount: Number(incoming.solvedCount) || 0,
      submissionsCount: Number(incoming.submissionsCount) || 0,
      totalScore: Number(incoming.totalScore) || 0,
      bio: String(incoming.bio || ""),
      region: String(incoming.region || "Toshkent shahri"),
      district: String(incoming.district || "Yunusobod tumani"),
      institution: String(incoming.institution || incoming.school || "KITEST Ishtirokchisi"),
      avatarUrl: String(incoming.avatarUrl || ""),
      followersUserIds: Array.isArray(incoming.followersUserIds) ? incoming.followersUserIds : [],
      followingUserIds: Array.isArray(incoming.followingUserIds) ? incoming.followingUserIds : [],
      purchasedCertificates: [],
      createdAt: incoming.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isBanned: false,
    };
    db.users.push(newUser);
    recalculateRanksAndRoles();
    await upsertUserSnapshotToSql(newUser);
    await saveDbAsync();
    broadcastWs({
      type: "users:updated",
      users: db.users.map(sanitizePublicUser).sort((a, b) => a.rank - b.rank),
    });
    found = newUser;
  } else {
    await upsertUserSnapshotToSql(found);
  }

  const incomingToken = String(req.body?.sessionToken || "").trim();
  const restoreOnly = Boolean(req.body?.restoreOnly);
  const currentSession = activeUserSessions.get(found.id);
  let sessionToken = "";
  if (currentSession && incomingToken && currentSession.sessionToken === incomingToken) {
    sessionToken = incomingToken;
    touchSessionActivity(found.id, sessionToken, req);
  } else if (
    !currentSession &&
    incomingToken &&
    verifyUserSessionToken(incomingToken, found.id)
  ) {
    activeUserSessions.set(found.id, {
      sessionToken: incomingToken,
      loggedInAt: new Date().toISOString(),
    });
    recordSessionRegistryEntry(found.id, incomingToken, req);
    sessionToken = incomingToken;
  } else if (restoreOnly && currentSession) {
    sessionToken = currentSession.sessionToken;
    touchSessionActivity(found.id, sessionToken, req);
  } else {
    sessionToken = issueSessionToken(found.id, req);
  }

  res.json({
    success: true,
    user: sanitizeUser(found),
    sessionToken,
    users: db.users.map(sanitizePublicUser),
  });
});

async function handleUpdateUserProfile(req: express.Request, res: express.Response) {
  const { id } = req.params;
  const caller = resolveSessionUser(req);
  const isAdmin = isValidAdminSession(req);
  if (!caller && !isAdmin) {
    return res.status(401).json({ error: "Profilni tahrirlash uchun tizimga kiring!" });
  }

  const {
    name,
    username,
    email,
    region,
    district,
    institution,
    school,
    bio,
    telegram,
    avatarUrl,
    avatarColor,
    avatarEmoji,
    customBadge,
    newPassword,
    confirmNewPassword,
  } = req.body;

  const cleanReqEmail = email ? String(email).trim().toLowerCase() : "";
  const cleanReqUsername = username
    ? String(username).trim().toLowerCase().replace(/^@+/, "")
    : "";

  const user =
    db.users.find((u) => u.id === id) ||
    (cleanReqEmail
      ? db.users.find((u) => u.email.toLowerCase() === cleanReqEmail)
      : undefined) ||
    (cleanReqUsername
      ? db.users.find((u) => u.username.toLowerCase() === cleanReqUsername)
      : undefined);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const isSelf = Boolean(caller && caller.id === user.id);
  if (!isSelf && !isAdmin) {
    return res.status(403).json({
      error: "Xavfsizlik: Boshqa foydalanuvchi profilini yoki parolini o'zgartirish taqiqlangan!",
    });
  }

  const rawRequestedPassword = String(newPassword ?? req.body?.password ?? "").trim();
  if (rawRequestedPassword) {
    if (rawRequestedPassword.length < 4) {
      return res.status(400).json({ error: "Yangi parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
    }
    if (
      confirmNewPassword !== undefined &&
      String(confirmNewPassword).trim() !== "" &&
      rawRequestedPassword !== String(confirmNewPassword).trim()
    ) {
      return res.status(400).json({ error: "Yangi parollar bir-biriga mos kelmadi!" });
    }
  }

  if (username && String(username).trim().toLowerCase().replace(/^@+/, "") !== user.username.toLowerCase()) {
    const cleanUsername = String(username).trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "_");
    const taken = db.users.some((u) => u.id !== user.id && u.username.toLowerCase() === cleanUsername);
    if (taken) {
      return res.status(409).json({
        error: `Ushbu username (@${cleanUsername}) allaqachon band! Username faqat 1 marta ishlatilishi mumkin.`,
      });
    }
    user.username = cleanUsername;
  }

  if (email && String(email).trim().toLowerCase() !== user.email.toLowerCase()) {
    const cleanEmail = String(email).trim().toLowerCase();
    const takenEmail = db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === cleanEmail);
    if (takenEmail) {
      return res.status(409).json({
        error: `Ushbu email (${cleanEmail}) allaqachon boshqa hisobda ishlatilgan! Email faqat 1 marta ishlatilishi mumkin.`,
      });
    }
    user.email = cleanEmail;
  }

  if (name) user.name = String(name).trim();
  if (region !== undefined) user.region = String(region).trim();
  if (district !== undefined) user.district = String(district).trim();
  if (institution !== undefined || school !== undefined) {
    user.institution = String(institution ?? school ?? "").trim();
  }
  if (bio !== undefined) user.bio = String(bio).trim();
  if (telegram !== undefined) user.telegram = String(telegram).trim();
  if (req.body.github !== undefined) (user as any).github = String(req.body.github).trim();
  if (avatarUrl !== undefined) {
    user.avatarUrl = String(avatarUrl).trim();
    if (user.email.trim().toLowerCase() === ADMIN_EMAIL) {
      const founder = db.teamMembers.find((m) => m.isFounder);
      if (founder) {
        founder.avatarUrl = user.avatarUrl;
      }
    }
    for (const c of db.courses) {
      if (c.authorId === user.id || c.authorEmail.toLowerCase() === user.email.toLowerCase()) {
        c.authorAvatarUrl = user.avatarUrl || undefined;
      }
    }
  }
  if (avatarColor !== undefined) user.avatarColor = String(avatarColor).trim();
  if (avatarEmoji !== undefined) user.avatarEmoji = String(avatarEmoji).trim();
  if (customBadge !== undefined) user.customBadge = String(customBadge).trim();

  if (isSelf) {
    if (req.body.clearFaceId === true) {
      user.faceIdDataUrl = "";
      user.faceIdEnabled = false;
      delete (user as any).faceDescriptor;
      delete (user as any).faceDescriptors;
    } else {
      if (typeof req.body.faceIdDataUrl === "string" && req.body.faceIdDataUrl.startsWith("data:image")) {
        user.faceIdDataUrl = String(req.body.faceIdDataUrl);
        user.faceIdEnabled = true;
      }
      if (Array.isArray(req.body.faceDescriptor) && req.body.faceDescriptor.length >= 64) {
        const incomingDesc = req.body.faceDescriptor.map((n: any) => Number(n) || 0);
        (user as any).faceDescriptor = incomingDesc;
        const prevSamples = Array.isArray((user as any).faceDescriptors)
          ? ((user as any).faceDescriptors as number[][])
          : [];
        (user as any).faceDescriptors = [incomingDesc, ...prevSamples].slice(0, 4);
        user.faceIdEnabled = true;
      }
      if (req.body.faceIdEnabled !== undefined && req.body.faceIdEnabled === true) {
        user.faceIdEnabled = true;
      }
    }
    if (rawRequestedPassword.length >= 4) {
      user.password = hashSecret(rawRequestedPassword);
    }
  } else if (isAdmin && rawRequestedPassword.length >= 4) {
    user.password = hashSecret(rawRequestedPassword);
  }

  if (isAdmin) {
    if (req.body.starColor !== undefined) {
      user.starColor = req.body.starColor;
    }
    if (req.body.starRankTitle !== undefined) {
      user.starRankTitle = String(req.body.starRankTitle).trim();
    }
    if (req.body.scoreMultiplier !== undefined && !isNaN(Number(req.body.scoreMultiplier))) {
      user.scoreMultiplier = Math.max(1, Number(req.body.scoreMultiplier));
    }
  }

  (user as any).updatedAt = new Date().toISOString();
  recalculateRanksAndRoles();
  const sqlSaved = await upsertUserSnapshotToSql(user);
  saveDb(true);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizePublicUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    sqlSaved,
    user: sanitizeUser(user),
    users: allSanitized,
  });
}

app.put("/api/auth/profile/:id", handleUpdateUserProfile);
app.put("/api/users/:id/profile", handleUpdateUserProfile);

// Self-Service Delete Account (Hisobni o'chirish — frees up username & email for reuse)
async function handleDeleteUserAccount(req: express.Request, res: express.Response) {
  const { id } = req.params;
  const caller = resolveSessionUser(req);
  const isAdmin = isValidAdminSession(req);
  if (!caller && !isAdmin) {
    return res.status(401).json({ error: "Hisobni o'chirish uchun tizimga kiring!" });
  }
  if (!isAdmin && caller?.id !== id) {
    return res.status(403).json({ error: "Xavfsizlik: Boshqa foydalanuvchi hisobini o'chira olmaysiz!" });
  }
  const userIndex = db.users.findIndex((u) => u.id === id);
  if (userIndex === -1) {
    return res.status(404).json({ error: "Hisob topilmadi yoki allaqachon o'chirilgan!" });
  }

  const deletedUser = db.users[userIndex];
  markUserRecentlyDeleted(id, deletedUser.email);
  db.users.splice(userIndex, 1);

  // Clean up follower/following references across remaining users
  for (const u of db.users) {
    if (Array.isArray(u.followersUserIds)) {
      u.followersUserIds = u.followersUserIds.filter((fid) => fid !== id);
    }
    if (Array.isArray(u.followingUserIds)) {
      u.followingUserIds = u.followingUserIds.filter((fid) => fid !== id);
    }
  }

  // Clean up user's submissions
  db.submissions = db.submissions.filter((s) => s.userId !== id);

  recalculateRanksAndRoles();
  await deleteSqlUserByUidOrEmail(id, deletedUser.email);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizePublicUser).sort((a, b) => a.rank - b.rank);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    deletedUserId: id,
    freedUsername: deletedUser.username,
    freedEmail: deletedUser.email,
    message: `Hisobingiz (@${deletedUser.username}) butunlay o'chirildi! Endi ushbu username va emaildan qayta foydalanish mumkin.`,
    users: allSanitized,
  });
}

app.delete("/api/users/:id/account", handleDeleteUserAccount);
app.delete("/api/auth/profile/:id", handleDeleteUserAccount);
app.delete("/api/users/:id", handleDeleteUserAccount);

// Mutual User Subscription (Obuna bo'lish / Obunani bekor qilish)
app.post("/api/users/:targetId/subscribe", (req, res) => {
  const { targetId } = req.params;
  const { followerId } = req.body;

  if (!followerId) {
    return res.status(401).json({
      error: "Foydalanuvchiga obuna bo'lish uchun avval tizimga kiring!",
    });
  }

  if (followerId === targetId) {
    return res.status(400).json({
      error: "O'zingizga o'zingiz obuna bo'la olmaysiz!",
    });
  }

  const followerUser = db.users.find((u) => u.id === followerId);
  const targetUser = db.users.find((u) => u.id === targetId);

  if (!followerUser || !targetUser) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (!Array.isArray(followerUser.followingUserIds)) {
    followerUser.followingUserIds = [];
  }
  if (!Array.isArray(targetUser.followersUserIds)) {
    targetUser.followersUserIds = [];
  }

  const alreadySubscribed = targetUser.followersUserIds.includes(followerUser.id);
  let subscribed = false;

  if (alreadySubscribed) {
    targetUser.followersUserIds = targetUser.followersUserIds.filter(
      (id) => id !== followerUser.id
    );
    followerUser.followingUserIds = followerUser.followingUserIds.filter(
      (id) => id !== targetUser.id
    );
    subscribed = false;
  } else {
    targetUser.followersUserIds.push(followerUser.id);
    if (!followerUser.followingUserIds.includes(targetUser.id)) {
      followerUser.followingUserIds.push(targetUser.id);
    }
    subscribed = true;
  }

  saveDb();

  res.json({
    success: true,
    subscribed,
    message: subscribed
      ? `${targetUser.name} (@${targetUser.username}) profiliga obuna bo'ldingiz!`
      : `${targetUser.name} (@${targetUser.username}) obunasi bekor qilindi.`,
    currentUser: sanitizeUser(followerUser),
    targetUser: sanitizeUser(targetUser),
    users: db.users.map(sanitizeUser),
  });
});

// User requests KITEST Premium + Test Creator approval from Admin
app.post("/api/users/:id/request-creator", (req, res) => {
  const { id } = req.params;
  const { note } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (user.role === "creator" || user.role === "admin") {
    user.isPremium = true;
    user.creatorRequestStatus = "approved";
    saveDb();
    return res.json({
      success: true,
      user: sanitizeUser(user),
      message: "Siz allaqachon tasdiqlangan Test Yaratuvchisiz!",
    });
  }

  user.creatorRequestStatus = "pending";
  user.creatorRequestNote = note ? String(note).trim() : "Premium va Test Yaratuvchi bo'lish so'rovi";
  user.creatorRequestedAt = new Date().toISOString();

  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    message: "Premium va Test Yaratuvchi bo'lish so'rovingiz Bosh Adminga yuborildi! Admin tasdiqlashi bilan sizga Test yaratish huquqi beriladi.",
  });
});

// Reward user for Daily Missions or 60-Second Blitz Duel
app.post("/api/users/:id/reward-activity", (req, res) => {
  const { id } = req.params;
  const { missionId, activityKey, points, reason } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (!Array.isArray(user.claimedMissions)) {
    user.claimedMissions = [];
  }

  const effectiveMissionKey = String(
    missionId || activityKey || reason || "default_activity"
  ).trim();

  if (user.claimedMissions.includes(effectiveMissionKey)) {
    return res.json({
      success: true,
      alreadyClaimed: true,
      addedPoints: 0,
      message:
        "Ushbu sinov uchun 1-urinish balli allaqachon berilgan! Qayta yechishda ball berilmaydi (+0 ball).",
      user: sanitizeUser(user),
      users: db.users.map(sanitizeUser),
    });
  }

  const addPts = Math.max(1, Math.min(50, Number(points) || 10));
  user.claimedMissions.push(effectiveMissionKey);

  user.totalScore = (user.totalScore || 0) + addPts;
  user.rating = (user.rating || 0) + addPts;
  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    alreadyClaimed: false,
    addedPoints: addPts,
    message: reason
      ? `${reason} (1-urinish): +${addPts} ball hisobingizga qo'shildi!`
      : `Tabriklaymiz (1-urinish)! +${addPts} ball hisobingizga qo'shildi!`,
    user: sanitizeUser(user),
    users: allSanitized,
  });
});

// Save or delete personal study notes & formulas for a user
app.post("/api/users/:id/notes", (req, res) => {
  const { id } = req.params;
  const { action, note, noteId, title, subject, content } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (!Array.isArray(user.savedNotes)) {
    user.savedNotes = [];
  }

  if (action === "delete" && noteId) {
    user.savedNotes = user.savedNotes.filter((n) => n.id !== String(noteId));
  } else {
    const finalTitle = note?.title || title;
    const finalSubject = note?.subject || subject || "Umumiy";
    const finalContent = note?.content || content;
    if (finalTitle && finalContent) {
      user.savedNotes.unshift({
        id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: String(finalTitle).trim(),
        subject: String(finalSubject).trim(),
        content: String(finalContent).trim(),
        createdAt: new Date().toISOString(),
      });
    }
  }

  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    savedNotes: user.savedNotes,
  });
});

app.delete("/api/users/:id/notes/:noteId", (req, res) => {
  const { id, noteId } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }
  if (Array.isArray(user.savedNotes)) {
    user.savedNotes = user.savedNotes.filter((n) => n.id !== String(noteId));
  }
  saveDb();
  res.json({
    success: true,
    user: sanitizeUser(user),
    savedNotes: user.savedNotes || [],
  });
});

// ==========================================
// ADMIN PANEL ENDPOINTS (STRICT EPHEMERAL RAM SESSION)
// ==========================================
app.get("/api/admin/bootstrap-status", (_req, res) => {
  return res.json({
    bootstrapRequired: isAdminBootstrapRequired(),
    hasEnvPasscode: Boolean(String(process.env.ADMIN_PASSCODE || "").trim()),
  });
});

app.post("/api/admin/bootstrap-claim", async (req, res) => {
  if (!isAdminBootstrapRequired()) {
    return res.status(409).json({
      error: "Admin paroli allaqachon o'rnatilgan! Oddiy admin paroli bilan kiring.",
    });
  }
  const passcode = String(req.body?.passcode || "").trim();
  if (passcode.length < 6) {
    return res.status(400).json({
      error: "Birinchi admin paroli kamida 6 ta belgidan iborat bo'lishi kerak!",
    });
  }
  const hashed = hashSecret(passcode);
  setClaimedAdminPasscodeHash(hashed);
  await setSystemSetting("admin_passcode_claim", { hash: hashed, claimedAt: new Date().toISOString() }, ADMIN_EMAIL);

  const adminUser =
    db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL) ||
    db.users.find((u) => u.role === "admin");
  const actor = adminUser?.email || ADMIN_EMAIL;
  const adminSessionToken = issueAdminSessionToken(actor);
  const sessionToken = adminUser ? issueSessionToken(adminUser.id) : undefined;
  void recordAdminAudit(actor, "admin_bootstrap_claim", adminUser?.id || "");
  return res.json({
    success: true,
    unlocked: true,
    adminSessionToken,
    sessionToken,
    user: adminUser ? sanitizeUser(adminUser) : undefined,
    users: db.users.map(sanitizeUser),
    message: "Admin boshqaruv paroli birinchi marta muvaffaqiyatli o'rnatildi va ochildi!",
  });
});

app.post("/api/admin/unlock", (req, res) => {
  const code = String(req.body?.password || req.body?.passcode || "").trim();
  const adminUser =
    db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL) ||
    db.users.find((u) => u.role === "admin");
  const envOrClaimValid = verifyAdminPasscode(code);
  const ownerPasswordValid =
    isAdminBootstrapRequired() &&
    adminUser?.password &&
    adminUser.password !== "google_verified_oauth" &&
    verifySecret(code, adminUser.password);

  if (!envOrClaimValid && !ownerPasswordValid) {
    return res.status(401).json({
      error: isAdminBootstrapRequired()
        ? "Admin paroli hali o'rnatilmagan. Pastdagi birinchi marta o'rnatish bo'limidan foydalaning."
        : "Admin paroli noto'g'ri! Iltimos, maxsus admin parolini to'g'ri kiriting.",
    });
  }

  const actor = adminUser?.email || ADMIN_EMAIL;
  const adminSessionToken = issueAdminSessionToken(actor);
  const sessionToken = adminUser ? issueSessionToken(adminUser.id) : undefined;
  void recordAdminAudit(actor, "admin_unlock", adminUser?.id || "", { method: "passcode" });

  return res.json({
    success: true,
    unlocked: true,
    adminSessionToken,
    sessionToken,
    user: adminUser ? sanitizeUser(adminUser) : undefined,
    users: db.users.map(sanitizeUser),
    message: "Admin panel muvaffaqiyatli ochildi!",
  });
});

app.post("/api/admin/logout", (req, res) => {
  const token = String(
    req.headers["x-admin-session"] || req.body?.adminSessionToken || ""
  ).trim();
  const check = verifyAdminSessionToken(token);
  if (check.valid && check.actor) {
    void recordAdminAudit(check.actor, "admin_logout");
  }
  revokeAdminSessionToken(token);
  return res.json({ success: true, loggedOut: true });
});

function verifyAdmin(req: express.Request, res: express.Response): boolean {
  const token = String(
    req.headers["x-admin-session"] ||
      req.body?.adminSessionToken ||
      req.query?.adminSessionToken ||
      ""
  ).trim();
  const check = verifyAdminSessionToken(token);
  if (check.valid) {
    if (req.method !== "GET") {
      void recordAdminAudit(check.actor || ADMIN_EMAIL, `${req.method} ${req.path}`, String(req.params?.id || ""));
    }
    return true;
  }

  res.status(403).json({
    error: "Ruxsat rad etildi! Admin panelga kirish uchun faqat haqiqiy admin sessiyasi talab qilinadi.",
  });
  return false;
}

app.get("/api/admin/security-overview", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const logs = await listAdminAuditLogs(40);
  const user2faSummaries = await Promise.all(
    db.users.map(async (u) => {
      const cfg = await getTwoFactorConfig(u.id);
      const summary = getPublicTwoFactorSummary(cfg);
      return {
        id: u.id,
        name: u.name,
        username: u.username,
        email: u.email,
        role: u.role,
        faceIdEnabled: Boolean(u.faceIdEnabled),
        emailVerified: Boolean(u.emailVerified),
        twoFactor: summary,
      };
    })
  );
  return res.json({
    success: true,
    auditLogs: logs,
    users: user2faSummaries,
  });
});

app.get("/api/admin/governance/overview", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const storageOverview = await getStorageAndDbOverview();
  const aiRules = await getSystemSetting("platform_ai_rules", {
    aiEnabled: true,
    defaultModel: "gemini-4-hydrogen",
    quizPublicCreation: true,
    maxUploadMb: 8,
  });
  const token = String(
    req.headers["x-admin-session"] || req.query?.adminSessionToken || ""
  ).trim();
  const sessionInfo = verifyAdminSessionToken(token);
  const isOwnerSession =
    !sessionInfo.actor ||
    sessionInfo.actor.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  return res.json({
    success: true,
    isOwnerSession,
    ownerEmail: ADMIN_EMAIL,
    storageOverview,
    aiRules,
    adminsAndCreators: db.users
      .filter((u) => u.role === "admin" || u.role === "creator" || u.email.toLowerCase() === ADMIN_EMAIL)
      .map(sanitizeUser),
  });
});

app.put("/api/admin/governance/admin-role", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const token = String(
    req.headers["x-admin-session"] || req.body?.adminSessionToken || ""
  ).trim();
  const sessionInfo = verifyAdminSessionToken(token);
  if (
    sessionInfo.actor &&
    sessionInfo.actor.toLowerCase() !== ADMIN_EMAIL.toLowerCase()
  ) {
    return res.status(403).json({
      error: "Faqat Platforma Egasi (Owner) admin rollari va ruxsatlarini boshqara oladi!",
    });
  }
  const targetUserId = String(req.body?.userId || "").trim();
  const nextRole = String(req.body?.role || "user").trim();
  const permissions = req.body?.permissions;
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  if (target.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    return res.status(400).json({ error: "Platforma Egasi rolini o'zgartirib bo'lmaydi!" });
  }
  if (["admin", "creator", "user"].includes(nextRole)) {
    target.role = nextRole as any;
  }
  if (permissions && typeof permissions === "object") {
    target.permissions = { ...(target.permissions || {}), ...permissions };
  }
  saveDb();
  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  await logPlatformActivity({
    actorEmail: sessionInfo.actor || ADMIN_EMAIL,
    category: "platform",
    action: "owner_role_update",
    message: `@${target.username} roli ${target.role} ga o'zgartirildi`,
  });
  return res.json({ success: true, user: sanitizeUser(target), users: allSanitized });
});

app.put("/api/admin/governance/settings", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const current = await getSystemSetting("platform_ai_rules", {
    aiEnabled: true,
    defaultModel: "gemini-4-hydrogen",
    quizPublicCreation: true,
    maxUploadMb: 8,
  });
  const updated = {
    aiEnabled:
      typeof req.body?.aiEnabled === "boolean" ? req.body.aiEnabled : current.aiEnabled,
    defaultModel: req.body?.defaultModel
      ? String(req.body.defaultModel)
      : current.defaultModel,
    quizPublicCreation:
      typeof req.body?.quizPublicCreation === "boolean"
        ? req.body.quizPublicCreation
        : current.quizPublicCreation,
    maxUploadMb: Number(req.body?.maxUploadMb) || current.maxUploadMb,
  };
  await setSystemSetting("platform_ai_rules", updated, ADMIN_EMAIL);
  return res.json({ success: true, aiRules: updated });
});

app.post("/api/admin/creators", async (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { email, name, username, password, bio } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Yaratuvchi email manzilini kiriting!" });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!db.creatorEmails.includes(normalizedEmail)) {
    db.creatorEmails.push(normalizedEmail);
  }

  let existingUser = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

  if (existingUser) {
    if (existingUser.email.toLowerCase() !== ADMIN_EMAIL) {
      existingUser.role = "creator";
    }
    if (name && String(name).trim()) existingUser.name = String(name).trim();
    if (username && String(username).trim()) {
      existingUser.username = String(username).trim().toLowerCase().replace(/\s+/g, "_");
    }
    if (bio && String(bio).trim()) existingUser.bio = String(bio).trim();
    if (password && String(password).trim().length >= 4) {
      existingUser.password = hashSecret(String(password).trim());
    }
    (existingUser as any).updatedAt = new Date().toISOString();
  } else {
    const baseUsername = username
      ? String(username).trim().toLowerCase().replace(/\s+/g, "_")
      : normalizedEmail.split("@")[0].replace(/[^a-z0-9_]/g, "_");
    const uniqueUsername = db.users.some((u) => u.username === baseUsername)
      ? `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`
      : baseUsername;

    existingUser = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: name && String(name).trim() ? String(name).trim() : uniqueUsername,
      username: uniqueUsername,
      email: normalizedEmail,
      password:
        password && String(password).trim().length >= 4
          ? hashSecret(String(password).trim())
          : hashSecret(crypto.randomBytes(8).toString("hex")),
      role: normalizedEmail === ADMIN_EMAIL ? "admin" : "creator",
      rating: 0,
      ratingTitle: computeRatingTitle(0),
      rank: db.users.length + 1,
      solvedCount: 0,
      submissionsCount: 0,
      totalScore: 0,
      bio: bio && String(bio).trim() ? String(bio).trim() : "Rasmiy Test Yaratuvchi (Creator)",
      region: "Toshkent shahri",
      institution: "KITEST Akademiyasi",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isBanned: false,
    };
    db.users.push(existingUser);
  }

  recalculateRanksAndRoles();
  await upsertUserSnapshotToSql(existingUser);
  saveDb(true);
  await saveDbAsync();

  res.json({
    success: true,
    user: sanitizeUser(existingUser),
    message: `${existingUser.name} (${normalizedEmail}) rasmiy Test Yaratuvchi sifatida tasdiqlandi!`,
    creatorEmails: db.creatorEmails,
    users: db.users.map(sanitizeUser),
  });
});

app.delete("/api/admin/creators/:email", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const targetEmail = decodeURIComponent(req.params.email).trim().toLowerCase();
  if (targetEmail === ADMIN_EMAIL) {
    return res.status(400).json({ error: "Bosh adminni yaratuvchilar ro'yxatidan o'chirib bo'lmaydi!" });
  }

  db.creatorEmails = db.creatorEmails.filter((e) => e.toLowerCase() !== targetEmail);
  const user = db.users.find((u) => u.email.toLowerCase() === targetEmail);
  if (user && user.email.toLowerCase() !== ADMIN_EMAIL) {
    user.role = "user";
  }

  recalculateRanksAndRoles();
  saveDb();

  res.json({
    success: true,
    message: `${targetEmail} yaratuvchi huquqidan mahrum qilindi.`,
    creatorEmails: db.creatorEmails,
    users: db.users.map(sanitizeUser),
  });
});

app.patch("/api/admin/users/:id/role", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const { role, isPremium } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (user.email.toLowerCase() === ADMIN_EMAIL) {
    return res.status(400).json({ error: "Bosh admin rolini o'zgartirib bo'lmaydi!" });
  }

  const emailLower = user.email.toLowerCase();
  if (role === "creator") {
    user.role = "creator";
    user.creatorRequestStatus = "approved";
    if (isPremium !== undefined) {
      user.isPremium = Boolean(isPremium);
    } else {
      user.isPremium = true;
    }
    if (!db.creatorEmails.includes(emailLower)) {
      db.creatorEmails.push(emailLower);
    }
  } else {
    user.role = "user";
    if (user.creatorRequestStatus === "approved") {
      user.creatorRequestStatus = "none";
    }
    db.creatorEmails = db.creatorEmails.filter((e) => e !== emailLower);
  }

  recalculateRanksAndRoles();
  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    creatorEmails: db.creatorEmails,
  });
});

app.patch("/api/admin/users/:id/premium", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const { isPremium, makeCreator } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  user.isPremium = isPremium !== undefined ? Boolean(isPremium) : !user.isPremium;

  const emailLower = user.email.toLowerCase();
  if (makeCreator || (user.isPremium && makeCreator !== false)) {
    if (emailLower !== ADMIN_EMAIL) {
      user.role = "creator";
    }
    user.creatorRequestStatus = "approved";
    if (!db.creatorEmails.includes(emailLower)) {
      db.creatorEmails.push(emailLower);
    }
  }

  recalculateRanksAndRoles();
  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    creatorEmails: db.creatorEmails,
    message: user.isPremium
      ? `${user.name} uchun 👑 PREMIUM va ✨ Test Yaratuvchi maqomi tasdiqlandi!`
      : `${user.name} dan Premium maqomi olindi.`,
  });
});

app.post("/api/admin/users/:id/approve-creator", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const emailLower = user.email.toLowerCase();
  if (emailLower !== ADMIN_EMAIL) {
    user.role = "creator";
  }
  user.isPremium = true;
  user.creatorRequestStatus = "approved";
  if (!db.creatorEmails.includes(emailLower)) {
    db.creatorEmails.push(emailLower);
  }

  recalculateRanksAndRoles();
  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    creatorEmails: db.creatorEmails,
    message: `${user.name} (@${user.username}) so'rovi tasdiqlandi! Endi u Premium Test va Kurs Yaratuvchi hisoblanadi.`,
  });
});

app.post("/api/admin/users/:id/reject-creator", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  user.creatorRequestStatus = "rejected";
  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    message: `${user.name} so'rovi rad etildi.`,
  });
});

app.patch("/api/admin/users/:id/ban", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }
  if (user.email.toLowerCase() === ADMIN_EMAIL) {
    return res.status(400).json({ error: "Bosh adminni bloklash mumkin emas!" });
  }

  user.isBanned = !user.isBanned;
  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
  });
});

app.patch("/api/admin/users/:id/score", async (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const {
    deltaScore,
    deltaRating,
    exactScore,
    exactRating,
    setScore,
    setRating,
    deltaCoins,
    setCoins,
    deltaStars,
    setStars,
    rankClass,
    setPassword,
    wheelSpinsLeft,
    screenshotAllowed,
    chatMuted,
    isPremium,
    customBadge,
    name,
    username,
    email,
    region,
    district,
  } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const targetExactScore = exactScore !== undefined ? exactScore : setScore;
  const targetExactRating = exactRating !== undefined ? exactRating : setRating;

  if (targetExactScore !== undefined && !isNaN(Number(targetExactScore))) {
    user.totalScore = Math.max(0, Number(targetExactScore));
  } else if (deltaScore !== undefined && !isNaN(Number(deltaScore))) {
    user.totalScore = Math.max(0, user.totalScore + Number(deltaScore));
  }

  if (targetExactRating !== undefined && !isNaN(Number(targetExactRating))) {
    user.rating = Math.max(0, Number(targetExactRating));
  } else if (deltaRating !== undefined && !isNaN(Number(deltaRating))) {
    user.rating = Math.max(0, user.rating + Number(deltaRating));
  } else if (deltaScore !== undefined && !isNaN(Number(deltaScore))) {
    user.rating = Math.max(0, user.rating + Number(deltaScore));
  }

  if (setCoins !== undefined && !isNaN(Number(setCoins))) {
    user.coins = Math.max(0, Number(setCoins));
  } else if (deltaCoins !== undefined && !isNaN(Number(deltaCoins))) {
    user.coins = Math.max(0, (user.coins || 0) + Number(deltaCoins));
  }

  if (setStars !== undefined && !isNaN(Number(setStars))) {
    user.stars = Math.max(0, Number(setStars));
  } else if (deltaStars !== undefined && !isNaN(Number(deltaStars))) {
    user.stars = Math.max(0, (user.stars || 0) + Number(deltaStars));
  }

  if (rankClass !== undefined) {
    const valid: RankClass[] = ["F", "E", "D", "C", "B", "A", "S", "SS", "SSS"];
    if (rankClass === "" || rankClass === "auto") {
      user.manualRankClass = undefined;
    } else if (valid.includes(rankClass)) {
      user.manualRankClass = rankClass;
      user.rankClass = rankClass;
    }
  }

  if (setPassword !== undefined && String(setPassword).trim() !== "") {
    const cleanPwd = String(setPassword).trim();
    if (cleanPwd.length < 4) {
      return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
    }
    user.password = hashSecret(cleanPwd);
  }

  if (wheelSpinsLeft !== undefined && !isNaN(Number(wheelSpinsLeft))) {
    const spins = Math.max(0, Number(wheelSpinsLeft));
    user.wheelSpinsLeft = spins;
    user.wheelSpinAllowed = spins > 0;
    user.wheelRequestStatus = spins > 0 ? "approved" : "none";
  }

  if (screenshotAllowed !== undefined) {
    user.screenshotAllowed = Boolean(screenshotAllowed);
  }

  if (chatMuted !== undefined) {
    user.chatMuted = Boolean(chatMuted);
  }

  if (isPremium !== undefined) {
    user.isPremium = Boolean(isPremium);
  }

  if (customBadge !== undefined) {
    user.customBadge = String(customBadge).trim();
  }
  if (name !== undefined && String(name).trim()) {
    user.name = String(name).trim();
  }
  if (username !== undefined && String(username).trim()) {
    const cleanU = String(username).trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "_");
    const conflict = db.users.find((other) => other.id !== user.id && other.username.toLowerCase() === cleanU);
    if (!conflict) {
      user.username = cleanU;
    }
  }
  if (email !== undefined && String(email).trim() && user.email.toLowerCase() !== ADMIN_EMAIL) {
    const cleanE = String(email).trim().toLowerCase();
    const conflict = db.users.find((other) => other.id !== user.id && other.email.toLowerCase() === cleanE);
    if (!conflict) {
      user.email = cleanE;
    }
  }
  if (region !== undefined && String(region).trim()) {
    user.region = String(region).trim();
  }
  if (district !== undefined) {
    user.district = String(district).trim();
  }
  if (req.body.bio !== undefined) {
    user.bio = String(req.body.bio).trim();
  }
  if (req.body.school !== undefined || req.body.institution !== undefined) {
    user.institution = String(req.body.school ?? req.body.institution ?? "").trim();
  }
  if (req.body.avatarUrl !== undefined) {
    user.avatarUrl = String(req.body.avatarUrl).trim();
  }
  if (req.body.password !== undefined && String(req.body.password).trim() !== "") {
    const cleanPwd = String(req.body.password).trim();
    if (cleanPwd.length < 4) {
      return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
    }
    user.password = hashSecret(cleanPwd);
  }
  if (req.body.permissions && typeof req.body.permissions === "object") {
    (user as any).permissions = {
      ...((user as any).permissions || {}),
      ...req.body.permissions,
    };
  }
  if (req.body.starColor !== undefined) {
    user.starColor = req.body.starColor;
  }
  if (req.body.starRankTitle !== undefined) {
    user.starRankTitle = String(req.body.starRankTitle).trim();
  }
  if (req.body.scoreMultiplier !== undefined && !isNaN(Number(req.body.scoreMultiplier))) {
    user.scoreMultiplier = Math.max(1, Number(req.body.scoreMultiplier));
  }

  (user as any).updatedAt = new Date().toISOString();
  recalculateRanksAndRoles();
  await upsertUserSnapshotToSql(user);
  saveDb(true);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    message: `💾 ${user.name} (@${user.username}) barcha ma'lumotlari saqlandi! ⚡ ${user.totalScore} ball · 🪙 ${user.coins || 0} tanga · ⭐ ${user.stars || 0} yulduz`,
    user: sanitizeUser(user),
    users: allSanitized,
  });
});

// Full Admin User Edit & Permissions Update endpoint
app.put("/api/admin/users/:id/permissions", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { id } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const {
    name,
    username,
    email,
    password,
    bio,
    region,
    district,
    school,
    institution,
    avatarUrl,
    customBadge,
    totalScore,
    rating,
    coins,
    stars,
    starColor,
    starRankTitle,
    scoreMultiplier,
    rankClass,
    role,
    isPremium,
    isBanned,
    wheelSpinsLeft,
    screenshotAllowed,
    chatMuted,
    permissions,
  } = req.body || {};

  if (name !== undefined && String(name).trim()) user.name = String(name).trim();
  if (username !== undefined && String(username).trim()) {
    const cleanU = String(username).trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "_");
    const conflict = db.users.find((o) => o.id !== user.id && o.username.toLowerCase() === cleanU);
    if (!conflict) user.username = cleanU;
  }
  if (email !== undefined && String(email).trim() && user.email.toLowerCase() !== ADMIN_EMAIL) {
    const cleanE = String(email).trim().toLowerCase();
    const conflict = db.users.find((o) => o.id !== user.id && o.email.toLowerCase() === cleanE);
    if (!conflict) user.email = cleanE;
  }
  if (password !== undefined && String(password).trim() !== "") {
    const cleanPwd = String(password).trim();
    if (cleanPwd.length < 4) {
      return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
    }
    user.password = hashSecret(cleanPwd);
  }
  if (bio !== undefined) user.bio = String(bio).trim();
  if (region !== undefined) user.region = String(region).trim();
  if (district !== undefined) user.district = String(district).trim();
  if (school !== undefined || institution !== undefined) {
    user.institution = String(school ?? institution ?? "").trim();
  }
  if (avatarUrl !== undefined) user.avatarUrl = String(avatarUrl).trim();
  if (customBadge !== undefined) user.customBadge = String(customBadge).trim();
  if (totalScore !== undefined && !isNaN(Number(totalScore))) {
    user.totalScore = Math.max(0, Number(totalScore));
  }
  if (rating !== undefined && !isNaN(Number(rating))) {
    user.rating = Math.max(0, Number(rating));
  }
  if (coins !== undefined && !isNaN(Number(coins))) {
    user.coins = Math.max(0, Number(coins));
  }
  if (stars !== undefined && !isNaN(Number(stars))) {
    user.stars = Math.max(0, Number(stars));
  }
  if (starColor !== undefined) user.starColor = starColor;
  if (starRankTitle !== undefined) user.starRankTitle = String(starRankTitle).trim();
  if (scoreMultiplier !== undefined && !isNaN(Number(scoreMultiplier))) {
    user.scoreMultiplier = Math.max(1, Number(scoreMultiplier));
  }
  if (rankClass !== undefined) {
    const valid: RankClass[] = ["F", "E", "D", "C", "B", "A", "S", "SS", "SSS"];
    if (rankClass === "" || rankClass === "auto") {
      user.manualRankClass = undefined;
    } else if (valid.includes(rankClass)) {
      user.manualRankClass = rankClass;
      user.rankClass = rankClass;
    }
  }
  if (role !== undefined && user.email.toLowerCase() !== ADMIN_EMAIL) {
    user.role = role === "creator" ? "creator" : "user";
  }
  if (isPremium !== undefined) user.isPremium = Boolean(isPremium);
  if (isBanned !== undefined && user.email.toLowerCase() !== ADMIN_EMAIL) {
    user.isBanned = Boolean(isBanned);
  }
  if (wheelSpinsLeft !== undefined && !isNaN(Number(wheelSpinsLeft))) {
    user.wheelSpinsLeft = Math.max(0, Number(wheelSpinsLeft));
    user.wheelSpinAllowed = user.wheelSpinsLeft > 0;
  }
  if (screenshotAllowed !== undefined) user.screenshotAllowed = Boolean(screenshotAllowed);
  if (chatMuted !== undefined) user.chatMuted = Boolean(chatMuted);
  if (permissions && typeof permissions === "object") {
    (user as any).permissions = {
      ...((user as any).permissions || {}),
      ...permissions,
    };
  }

  (user as any).updatedAt = new Date().toISOString();
  recalculateRanksAndRoles();
  await upsertUserSnapshotToSql(user);
  saveDb(true);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  return res.json({
    success: true,
    user: sanitizeUser(user),
    users: allSanitized,
    message: `💾 ${user.name} (@${user.username}) barcha tahrirlangan ma'lumotlari va huquqlari saqlandi!`,
  });
});

app.put("/api/admin/users/:id", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { id } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }
  const body = req.body || {};
  if (body.name !== undefined && String(body.name).trim()) user.name = String(body.name).trim();
  if (body.username !== undefined && String(body.username).trim()) {
    const cleanU = String(body.username).trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "_");
    const conflict = db.users.find((o) => o.id !== user.id && o.username.toLowerCase() === cleanU);
    if (!conflict) user.username = cleanU;
  }
  if (body.email !== undefined && String(body.email).trim() && user.email.toLowerCase() !== ADMIN_EMAIL) {
    const cleanE = String(body.email).trim().toLowerCase();
    const conflict = db.users.find((o) => o.id !== user.id && o.email.toLowerCase() === cleanE);
    if (!conflict) user.email = cleanE;
  }
  if (body.password !== undefined && String(body.password).trim() !== "") {
    const cleanPwd = String(body.password).trim();
    if (cleanPwd.length < 4) {
      return res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
    }
    user.password = hashSecret(cleanPwd);
  }
  if (body.bio !== undefined) user.bio = String(body.bio).trim();
  if (body.region !== undefined) user.region = String(body.region).trim();
  if (body.district !== undefined) user.district = String(body.district).trim();
  if (body.school !== undefined || body.institution !== undefined) {
    user.institution = String(body.school ?? body.institution ?? "").trim();
  }
  if (body.avatarUrl !== undefined) user.avatarUrl = String(body.avatarUrl).trim();
  if (body.totalScore !== undefined && !isNaN(Number(body.totalScore))) {
    user.totalScore = Math.max(0, Number(body.totalScore));
  }
  if (body.coins !== undefined && !isNaN(Number(body.coins))) {
    user.coins = Math.max(0, Number(body.coins));
  }
  if (body.stars !== undefined && !isNaN(Number(body.stars))) {
    user.stars = Math.max(0, Number(body.stars));
  }
  if (body.permissions && typeof body.permissions === "object") {
    (user as any).permissions = {
      ...((user as any).permissions || {}),
      ...body.permissions,
    };
  }
  (user as any).updatedAt = new Date().toISOString();
  recalculateRanksAndRoles();
  await upsertUserSnapshotToSql(user);
  saveDb(true);
  await saveDbAsync();
  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  return res.json({
    success: true,
    user: sanitizeUser(user),
    users: allSanitized,
    message: `💾 ${user.name} ma'lumotlari saqlandi!`,
  });
});

// Create a brand new user directly from Admin Panel
// Full Admin Users List (includes emails, Face ID & verification status, zero cap)
app.get("/api/admin/users", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  try {
    await hydrationPromise;
  } catch {}
  await syncUsersFromSqlIfNeeded(true);
  recalculateRanksAndRoles();
  const fullUsers = db.users
    .map(sanitizeUser)
    .sort((a, b) => (a.rank || 99999) - (b.rank || 99999));
  return res.json({
    success: true,
    total: fullUsers.length,
    users: fullUsers,
  });
});

app.post("/api/admin/users", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const {
    name,
    username,
    email,
    password,
    region,
    district,
    school,
    bio,
    totalScore,
    coins,
    stars,
    role,
  } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "Foydalanuvchi ismini kiriting!" });
  }

  const cleanName = String(name).trim();
  const baseUsername = (
    username ? String(username) : email ? String(email).split("@")[0] : cleanName
  )
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]/g, "_");
  const finalUsername = db.users.some((u) => u.username.toLowerCase() === baseUsername)
    ? `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`
    : baseUsername || `user_${Date.now().toString().slice(-4)}`;
  const finalEmail =
    email && String(email).includes("@")
      ? String(email).trim().toLowerCase()
      : `${finalUsername}@kitest.uz`;

  const newUser: StoredUser = {
    id: `usr_adm_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    name: cleanName,
    username: finalUsername,
    email: finalEmail,
    password: hashSecret(
      password && String(password).trim().length >= 4 ? String(password).trim() : "123456"
    ),
    role: role === "creator" ? "creator" : "user",
    rating: Math.max(0, Number(totalScore) || 0),
    ratingTitle: computeRatingTitle(Math.max(0, Number(totalScore) || 0)),
    rank: db.users.length + 1,
    solvedCount: 0,
    submissionsCount: 0,
    totalScore: Math.max(0, Number(totalScore) || 0),
    coins: Math.max(0, Number(coins) || 25),
    stars: Math.max(0, Number(stars) || 1),
    starColor: "blue",
    starRankTitle: "Noob",
    scoreMultiplier: 1,
    bio: bio ? String(bio).trim() : "Admin tomonidan qo'shilgan foydalanuvchi",
    region: region ? String(region).trim() : "Toshkent shahri",
    district: district ? String(district).trim() : "Yunusobod tumani",
    institution: school ? String(school).trim() : "KITEST Akademiyasi",
    avatarUrl: "",
    followersUserIds: [],
    followingUserIds: [],
    purchasedCertificates: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isBanned: false,
  };

  db.users.push(newUser);
  recalculateRanksAndRoles();
  await upsertUserSnapshotToSql(newUser);
  saveDb(true);
  await saveDbAsync();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  return res.status(201).json({
    success: true,
    user: sanitizeUser(newUser),
    users: allSanitized,
    message: `✅ Yangi foydalanuvchi ${newUser.name} (@${newUser.username}) muvaffaqiyatli yaratildi!`,
  });
});

app.post("/api/admin/security/toggle-screenshot", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { enabled } = req.body;
  db.securityConfig.screenshotProtectionEnabled =
    enabled !== undefined
      ? Boolean(enabled)
      : !db.securityConfig.screenshotProtectionEnabled;
  db.securityConfig.updatedAt = new Date().toISOString();
  saveDb();
  res.json({
    success: true,
    securityConfig: db.securityConfig,
    message: db.securityConfig.screenshotProtectionEnabled
      ? "🛡️ Skrinshot va nusxalashdan himoya YOQILDI!"
      : "🔓 Skrinshot olishga ruxsat BERILDI!",
  });
});

// Admin Media & Video Management ("Admin panelga video va rasmlarni almashtirish qo'sh")
app.get("/api/admin/media-config", (_req, res) => {
  res.json({
    success: true,
    entranceVideoUrl: db.securityConfig.entranceVideoUrl || "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    bannerImageUrl: db.securityConfig.bannerImageUrl || "/assets/aistudio/Document_18_1_d651c584.jpg",
    brandingLogoUrl: db.securityConfig.brandingLogoUrl || "",
    youtubeChannelUrl: db.securityConfig.youtubeChannelUrl || "https://www.youtube.com/@FC_UZB-67b",
    screenshotProtectionEnabled: db.securityConfig.screenshotProtectionEnabled,
    updatedAt: db.securityConfig.updatedAt,
  });
});

app.post("/api/admin/media-config", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { entranceVideoUrl, bannerImageUrl, brandingLogoUrl, youtubeChannelUrl } = req.body || {};

  if (entranceVideoUrl !== undefined) {
    db.securityConfig.entranceVideoUrl = String(entranceVideoUrl).trim();
  }
  if (bannerImageUrl !== undefined) {
    db.securityConfig.bannerImageUrl = String(bannerImageUrl).trim();
  }
  if (brandingLogoUrl !== undefined) {
    db.securityConfig.brandingLogoUrl = String(brandingLogoUrl).trim();
  }
  if (youtubeChannelUrl !== undefined) {
    db.securityConfig.youtubeChannelUrl = String(youtubeChannelUrl).trim();
  }
  db.securityConfig.updatedAt = new Date().toISOString();
  saveDb();

  broadcastWs({
    type: "admin:media_config_updated",
    mediaConfig: {
      entranceVideoUrl: db.securityConfig.entranceVideoUrl,
      bannerImageUrl: db.securityConfig.bannerImageUrl,
      brandingLogoUrl: db.securityConfig.brandingLogoUrl,
      youtubeChannelUrl: db.securityConfig.youtubeChannelUrl,
    },
  });

  res.json({
    success: true,
    message: "🎬 Boshqaruv videosi va platforma rasmlari muvaffaqiyatli yangilandi va saqlandi!",
    mediaConfig: {
      entranceVideoUrl: db.securityConfig.entranceVideoUrl,
      bannerImageUrl: db.securityConfig.bannerImageUrl,
      brandingLogoUrl: db.securityConfig.brandingLogoUrl,
      youtubeChannelUrl: db.securityConfig.youtubeChannelUrl,
    },
  });
});

// Admin External Links & Integrations ("admin ga telegram va raqaml u hammasini linkini joylashham qosh")
app.get(["/api/external-links", "/api/admin/external-links"], (_req, res) => {
  const externalLinks = (db.securityConfig as any).externalLinks || {
    kitestGramUrl: "https://t.me/kitestai",
    kitestBotUrl: "https://t.me/kitest",
    raqamliUstozUrl: "https://raqamliustoz.uz",
    kodYozishUrl: "",
    aiAssistantUrl: "",
    youtubeUrl: "https://youtube.com/@kitest_uz",
    githubUrl: "https://github.com/kitest-platform",
  };
  res.json({
    success: true,
    externalLinks,
  });
});

app.post("/api/admin/external-links", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { kitestGramUrl, kitestBotUrl, raqamliUstozUrl, kodYozishUrl, aiAssistantUrl, youtubeUrl, githubUrl } = req.body || {};

  const current = (db.securityConfig as any).externalLinks || {};
  (db.securityConfig as any).externalLinks = {
    kitestGramUrl: kitestGramUrl !== undefined ? String(kitestGramUrl).trim() : (current.kitestGramUrl || "https://t.me/kitestai"),
    kitestBotUrl: kitestBotUrl !== undefined ? String(kitestBotUrl).trim() : (current.kitestBotUrl || "https://t.me/kitest"),
    raqamliUstozUrl: raqamliUstozUrl !== undefined ? String(raqamliUstozUrl).trim() : (current.raqamliUstozUrl || "https://raqamliustoz.uz"),
    kodYozishUrl: kodYozishUrl !== undefined ? String(kodYozishUrl).trim() : (current.kodYozishUrl || ""),
    aiAssistantUrl: aiAssistantUrl !== undefined ? String(aiAssistantUrl).trim() : (current.aiAssistantUrl || ""),
    youtubeUrl: youtubeUrl !== undefined ? String(youtubeUrl).trim() : (current.youtubeUrl || "https://youtube.com/@kitest_uz"),
    githubUrl: githubUrl !== undefined ? String(githubUrl).trim() : (current.githubUrl || "https://github.com/kitest-platform"),
  };
  (db.securityConfig as any).updatedAt = new Date().toISOString();
  saveDb();

  broadcastWs({
    type: "admin:external_links_updated",
    externalLinks: (db.securityConfig as any).externalLinks,
  });

  res.json({
    success: true,
    message: "⚡ Barcha tashqi havolalar (Telegram, Raqamli Ustoz, IDE, YouTube, GitHub) muvaffaqiyatli saqlandi!",
    externalLinks: (db.securityConfig as any).externalLinks,
  });
});

app.post("/api/admin/ratings/recalculate", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  recalculateRanksAndRoles();
  saveDb();
  res.json({
    success: true,
    users: db.users.map(sanitizeUser),
  });
});

app.post("/api/admin/ratings/reset", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  for (const u of db.users) {
    u.rating = 0;
    u.totalScore = 0;
    u.solvedCount = 0;
  }
  recalculateRanksAndRoles();
  saveDb();
  res.json({
    success: true,
    users: db.users.map(sanitizeUser),
  });
});

const handleAdminBroadcastRoute = (req: express.Request, res: express.Response) => {
  if (!verifyAdmin(req, res)) return;

  const { text, roomId, sharedTestId, sharedTestTitle } = req.body;
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    return res.status(400).json({ error: "E'lon matnini kiriting!" });
  }

  const broadcastMsg: StoredChatMessage = {
    id: `msg_admin_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    roomId: String(roomId || "global"),
    senderId: "kitest_bosh_admin",
    senderName: "Behruz Jumaqulov (Bosh Admin)",
    senderUsername: "bosh_admin",
    senderRole: "admin",
    senderRegion: "KITEST Rasmiy Boshqaruvi",
    senderScore: 9999,
    senderRating: 2500,
    senderAvatarEmoji: "👑",
    text: cleanText,
    sharedTestId: sharedTestId ? String(sharedTestId) : undefined,
    sharedTestTitle: sharedTestTitle ? String(sharedTestTitle) : undefined,
    reactions: {},
    isAi: false,
    isAnnouncement: true,
    createdAt: new Date().toISOString(),
  };

  db.messages.push(broadcastMsg);
  saveDb();

  broadcastWs({
    type: "chat:message_created",
    message: broadcastMsg,
  });

  res.status(201).json({
    success: true,
    message: broadcastMsg,
  });
};

app.post("/api/admin/broadcast", handleAdminBroadcastRoute);
app.post("/api/admin/chat/broadcast", handleAdminBroadcastRoute);

app.delete("/api/admin/users/:id", async (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }
  if (user.email.toLowerCase() === ADMIN_EMAIL) {
    return res.status(400).json({ error: "Bosh adminni o'chirish mumkin emas!" });
  }

  markUserRecentlyDeleted(id, user.email);
  db.users = db.users.filter((u) => u.id !== id);
  recalculateRanksAndRoles();
  await deleteSqlUserByUidOrEmail(id, user.email);
  await saveDbAsync();

  const publicSanitized = db.users.map(sanitizePublicUser).sort((a, b) => a.rank - b.rank);
  broadcastWs({ type: "users:updated", users: publicSanitized });

  res.json({
    success: true,
    users: db.users.map(sanitizeUser).sort((a, b) => (a.rank || 99999) - (b.rank || 99999)),
  });
});

// 1. Cloud Sync Status (Firebase Firestore & Google storage)
app.get("/api/cloud/sync-status", (_req, res) => {
  res.json({
    success: true,
    firestoreDatabaseId: "ai-studio-kitestdasturlash-2a8299c9-ca37-4a25-a804-24dbb801fb9e",
    projectId: "inspiring-radar-5mbw7",
    status: sqlHydrationCompleted ? "synchronized" : "hydrating",
    persistentFile: DB_FILE_PATH,
    backupFile: DB_BACKUP_PATH,
    lastSync: new Date().toISOString(),
    recordCounts: {
      users: db.users.length,
      tests: db.tests.length,
      contests: db.contests.length,
      submissions: db.submissions.length,
      messages: db.messages.length,
      storeCertificates: db.storeCertificates.length,
      books: db.books.length,
      notifications: (db.notifications || []).length,
    },
  });
});

// 2. Trigger Cloud Sync to PostgreSQL Cloud SQL + permanent snapshot
app.post("/api/cloud/sync-firestore", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  await syncUsersFromSqlIfNeeded(true);
  let syncedUsers = 0;
  for (const u of db.users) {
    if (!u.isIncognito && !String(u.id).startsWith("incognito_")) {
      const ok = await upsertUserSnapshotToSql(u);
      if (ok) syncedUsers++;
    }
  }
  const snapshotOk = await saveDbAsync();
  try {
    const cloudSnapshotPath = path.join(process.cwd(), "firestore-cloud-snapshot.json");
    fs.writeFileSync(cloudSnapshotPath, JSON.stringify(db, null, 2), "utf-8");
  } catch {}

  broadcastWs({
    type: "admin:data_synced",
    timestamp: new Date().toISOString(),
  });

  res.json({
    success: true,
    sqlSynced: snapshotOk,
    syncedUsers,
    message: snapshotOk
      ? `${syncedUsers} ta foydalanuvchi va barcha ma’lumotlar Cloud SQL bulut bazasiga töliq saqlandi!`
      : "Ma’lumotlar lokal zaxiraga saqlandi, Cloud SQL qayta ulanmoqda.",
    timestamp: new Date().toISOString(),
    recordCounts: {
      users: db.users.length,
      tests: db.tests.length,
      contests: db.contests.length,
      submissions: db.submissions.length,
      messages: db.messages.length,
    },
  });
});

// 3. Export all platform JSON backup
app.get("/api/admin/backup-export", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  res.setHeader("Content-Disposition", `attachment; filename="kitest-full-backup-${Date.now()}.json"`);
  res.setHeader("Content-Type", "application/json");
  res.send(JSON.stringify(db, null, 2));
});

// 4. Import all platform JSON backup
app.post("/api/admin/backup-import", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { backupData } = req.body || {};
  if (!backupData || typeof backupData !== "object") {
    return res.status(400).json({ error: "Yaroqsiz zaxira fayli kiritildi!" });
  }

  if (Array.isArray(backupData.users)) db.users = backupData.users;
  if (Array.isArray(backupData.tests)) db.tests = backupData.tests;
  if (Array.isArray(backupData.submissions)) db.submissions = backupData.submissions;
  if (Array.isArray(backupData.contests)) db.contests = backupData.contests;
  if (Array.isArray(backupData.messages)) db.messages = backupData.messages;
  if (Array.isArray(backupData.storeCertificates)) db.storeCertificates = backupData.storeCertificates;
  if (Array.isArray(backupData.storeShopItems)) db.storeShopItems = backupData.storeShopItems;
  if (Array.isArray(backupData.books)) db.books = backupData.books;
  if (Array.isArray(backupData.notifications)) db.notifications = backupData.notifications;

  recalculateRanksAndRoles();
  saveDb();

  broadcastWs({
    type: "admin:backup_restored",
    timestamp: new Date().toISOString(),
  });

  res.json({
    success: true,
    message: "Zaxira nusxasi muvaffaqiyatli tiklandi! Barcha ma'lumotlar yangilandi.",
    counts: {
      users: db.users.length,
      tests: db.tests.length,
      contests: db.contests.length,
      submissions: db.submissions.length,
      messages: db.messages.length,
    },
  });
});

// 5. Advanced User Management (Role, Balance, Rank, Custom Badge, Ban)
app.post("/api/admin/users/advanced-action", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { userId, action, amount, role, rankClass, badge, isBanned } = req.body || {};
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  if (action === "grant_points") {
    const val = Number(amount) || 0;
    user.totalScore = Math.max(0, (user.totalScore || 0) + val);
    user.rating = Math.max(0, (user.rating || 0) + val);
    user.ratingTitle = computeRatingTitle(user.rating);
  } else if (action === "grant_coins") {
    const val = Number(amount) || 0;
    user.coins = Math.max(0, (user.coins || 0) + val);
  } else if (action === "grant_stars") {
    const val = Number(amount) || 0;
    user.stars = Math.max(0, (user.stars || 0) + val);
  } else if (action === "set_role") {
    if (["admin", "creator", "user"].includes(role)) {
      user.role = role as UserRole;
    }
  } else if (action === "set_rank") {
    if (rankClass) {
      user.manualRankClass = rankClass;
      user.rankClass = rankClass;
    }
  } else if (action === "set_badge") {
    user.customBadge = String(badge || "").trim();
  } else if (action === "toggle_ban") {
    (user as any).isBanned = Boolean(isBanned !== undefined ? isBanned : !(user as any).isBanned);
  } else if (action === "reset_faceid") {
    user.faceIdEnabled = false;
    user.faceIdDataUrl = undefined;
  }

  recalculateRanksAndRoles();
  saveDb();

  res.json({
    success: true,
    user: sanitizeUser(user),
    users: db.users.map(sanitizeUser),
    message: `${user.name} hisobi muvaffaqiyatli yangilandi!`,
  });
});

// 6. Broadcast Real-time In-App Notification to All Users
app.post("/api/admin/broadcast-notification", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { title, text, icon = "🔔", targetTab = "contests", category = "Tizim" } = req.body || {};
  if (!title || !text) {
    return res.status(400).json({ error: "Sarlavha va matnni to'liq kiriting!" });
  }

  const newNotif = {
    id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    text: String(text).trim(),
    icon: String(icon).trim() || "🔔",
    time: "Hozirgina",
    timestamp: new Date().toISOString(),
    isRead: false,
    category: String(category).trim(),
    targetTab: String(targetTab).trim(),
    createdAt: new Date().toISOString(),
    readBy: [],
  };

  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift(newNotif);
  if (db.notifications.length > 80) db.notifications = db.notifications.slice(0, 80);
  saveDb();

  broadcastWs({
    type: "notification:broadcast",
    notification: newNotif,
  });

  res.status(201).json({
    success: true,
    notification: newNotif,
    notifications: db.notifications,
  });
});

// 7. Admin Test Moderation (Approve, Pin, or Delete)
app.post("/api/admin/tests/manage", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { testId, action, isOfficial, difficulty } = req.body || {};
  const testIdx = db.tests.findIndex((t) => t.id === testId);
  if (testIdx === -1) {
    return res.status(404).json({ error: "Test topilmadi!" });
  }

  if (action === "delete") {
    const deleted = db.tests.splice(testIdx, 1)[0];
    saveDb();
    return res.json({ success: true, message: `"${deleted.title}" testi o'chirildi!`, tests: db.tests });
  }

  if (action === "toggle_official") {
    db.tests[testIdx].isOfficial = isOfficial !== undefined ? Boolean(isOfficial) : !db.tests[testIdx].isOfficial;
  }
  if (difficulty) {
    db.tests[testIdx].difficulty = difficulty;
  }

  saveDb();
  res.json({ success: true, test: db.tests[testIdx], tests: db.tests });
});

// ==========================================
// 8. KOD YOZISH VA BALLAR BOSHQARUVI (CODING MANAGEMENT)
// ==========================================
app.get("/api/coding/config", (_req, res) => {
  if (!db.codingConfig) db.codingConfig = getDefaultCodingConfig();
  res.json({ success: true, codingConfig: db.codingConfig });
});

app.get("/api/admin/coding-config", (_req, res) => {
  if (!db.codingConfig) db.codingConfig = getDefaultCodingConfig();
  res.json({ success: true, codingConfig: db.codingConfig });
});

const handleUpdateCodingConfig = (req: express.Request, res: express.Response) => {
  if (!verifyAdmin(req, res)) return;
  const {
    pythonReward,
    cppReward,
    jsReward,
    htmlReward,
    olimpiadaReward,
    dailyMaxScore,
    awardCoinsBonus,
    digitalMentorExternalUrl,
  } = req.body || {};

  if (!db.codingConfig) db.codingConfig = getDefaultCodingConfig();

  if (pythonReward !== undefined) db.codingConfig.pythonReward = Math.max(0, Number(pythonReward) || 0);
  if (cppReward !== undefined) db.codingConfig.cppReward = Math.max(0, Number(cppReward) || 0);
  if (jsReward !== undefined) db.codingConfig.jsReward = Math.max(0, Number(jsReward) || 0);
  if (htmlReward !== undefined) db.codingConfig.htmlReward = Math.max(0, Number(htmlReward) || 0);
  if (olimpiadaReward !== undefined) db.codingConfig.olimpiadaReward = Math.max(0, Number(olimpiadaReward) || 0);
  if (dailyMaxScore !== undefined) db.codingConfig.dailyMaxScore = Math.max(10, Number(dailyMaxScore) || 100);
  if (awardCoinsBonus !== undefined) db.codingConfig.awardCoinsBonus = Math.max(0, Number(awardCoinsBonus) || 0);
  if (digitalMentorExternalUrl !== undefined) db.codingConfig.digitalMentorExternalUrl = String(digitalMentorExternalUrl).trim();
  db.codingConfig.updatedAt = new Date().toISOString();

  saveDb();
  broadcastWs({ type: "coding:config_updated", codingConfig: db.codingConfig });

  res.json({
    success: true,
    message: "💻 Kod yozish ballari va qoidalari muvaffaqiyatli yangilandi!",
    codingConfig: db.codingConfig,
  });
};

app.post("/api/admin/coding-config", handleUpdateCodingConfig);
app.put("/api/admin/coding-config", handleUpdateCodingConfig);

// Admin Manually Adjusts Student's Coding Score
app.patch("/api/admin/users/:id/coding-score", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { id } = req.params;
  const { deltaCodingScore, setCodingScore, deltaScore, reason } = req.body || {};

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const prevCodingScore = user.codingScore || 0;
  if (setCodingScore !== undefined) {
    user.codingScore = Math.max(0, Number(setCodingScore) || 0);
    const diff = user.codingScore - prevCodingScore;
    user.totalScore = Math.max(0, (user.totalScore || 0) + diff);
    user.rating = Math.max(0, (user.rating || 0) + Math.round(diff / 2));
  } else if (deltaCodingScore !== undefined) {
    const delta = Number(deltaCodingScore) || 0;
    user.codingScore = Math.max(0, prevCodingScore + delta);
    user.totalScore = Math.max(0, (user.totalScore || 0) + delta);
    user.rating = Math.max(0, (user.rating || 0) + Math.round(delta / 2));
    if (delta > 0) {
      user.solvedCodingCount = (user.solvedCodingCount || 0) + 1;
    }
  }

  if (deltaScore !== undefined) {
    const extraScore = Number(deltaScore) || 0;
    user.totalScore = Math.max(0, (user.totalScore || 0) + extraScore);
    user.rating = Math.max(0, (user.rating || 0) + Math.round(extraScore / 2));
  }

  user.ratingTitle = computeRatingTitle(user.rating);
  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    user: sanitizeUser(user),
    users: allSanitized,
    message: `⚡ ${user.name} dasturlash balli muvaffaqiyatli o'zgartirildi! (${reason || "Admin qarori"})`,
  });
});

// Student Submits / Solves Code (Dynamic Points Award)
app.post("/api/coding/submit", (req, res) => {
  const { userId, language, problemId, difficulty = "O'rta" } = req.body || {};
  if (!userId) {
    return res.status(401).json({ error: "Avval tizimga kiring!" });
  }

  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const cfg = db.codingConfig || getDefaultCodingConfig();
  let pointsAwarded = cfg.pythonReward;
  if (language === "cpp") pointsAwarded = cfg.cppReward;
  else if (language === "javascript") pointsAwarded = cfg.jsReward;
  else if (language === "html") pointsAwarded = cfg.htmlReward;

  if (difficulty === "Olimpiada") {
    pointsAwarded = Math.max(pointsAwarded, cfg.olimpiadaReward);
  }

  const coinsAwarded = cfg.awardCoinsBonus || 10;
  user.codingScore = (user.codingScore || 0) + pointsAwarded;
  user.totalScore = (user.totalScore || 0) + pointsAwarded;
  user.rating = (user.rating || 0) + Math.round(pointsAwarded / 2);
  user.coins = (user.coins || 0) + coinsAwarded;
  user.solvedCodingCount = (user.solvedCodingCount || 0) + 1;

  user.ratingTitle = computeRatingTitle(user.rating);
  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    pointsAwarded,
    coinsAwarded,
    user: sanitizeUser(user),
    message: `🎉 Kod to'g'ri bajarildi! +${pointsAwarded} Ball va +${coinsAwarded} Coins berildi!`,
  });
});

// ==========================================
// 9. PLATFORMA MEDIA VA VIDEO/RASMLAR BOSHQARUVI
// ==========================================
app.get("/api/admin/media", (_req, res) => {
  if (!Array.isArray(db.mediaItems) || db.mediaItems.length === 0) {
    db.mediaItems = getDefaultMediaItems();
  }
  res.json({ success: true, mediaItems: db.mediaItems });
});

app.post("/api/admin/media", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { title, type, url, category, description } = req.body || {};
  if (!title || !url) {
    return res.status(400).json({ error: "Media nomi va havolasi (URL) kiritilishi shart!" });
  }

  const newMedia: StoredMediaItem = {
    id: `media_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    type: type === "video" ? "video" : "image",
    url: String(url).trim(),
    category: category || "banner",
    description: description ? String(description).trim() : undefined,
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(db.mediaItems)) db.mediaItems = [];
  db.mediaItems.unshift(newMedia);
  saveDb();

  broadcastWs({ type: "media:updated", mediaItems: db.mediaItems });
  res.status(201).json({ success: true, media: newMedia, mediaItems: db.mediaItems });
});

app.put("/api/admin/media/:id", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { id } = req.params;
  const { title, type, url, category, description } = req.body || {};

  if (!Array.isArray(db.mediaItems)) db.mediaItems = getDefaultMediaItems();
  const target = db.mediaItems.find((m) => m.id === id);
  if (!target) {
    return res.status(404).json({ error: "Media elementi topilmadi!" });
  }

  if (title) target.title = String(title).trim();
  if (type) target.type = type === "video" ? "video" : "image";
  if (url) target.url = String(url).trim();
  if (category) target.category = category;
  if (description !== undefined) target.description = String(description).trim();

  saveDb();
  broadcastWs({ type: "media:updated", mediaItems: db.mediaItems });
  res.json({ success: true, media: target, mediaItems: db.mediaItems });
});

app.delete("/api/admin/media/:id", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { id } = req.params;

  if (!Array.isArray(db.mediaItems)) db.mediaItems = getDefaultMediaItems();
  db.mediaItems = db.mediaItems.filter((m) => m.id !== id);
  saveDb();

  broadcastWs({ type: "media:updated", mediaItems: db.mediaItems });
  res.json({ success: true, mediaItems: db.mediaItems });
});

app.get("/api/digital-mentor/config", (_req, res) => {
  if (!db.codingConfig) db.codingConfig = getDefaultCodingConfig();
  res.json({
    success: true,
    externalUrl: db.codingConfig.digitalMentorExternalUrl || "https://sites.google.com/view/kitest-dasturlash",
    codingConfig: db.codingConfig,
  });
});

app.post("/api/digital-mentor/config", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { externalUrl } = req.body || {};
  if (!db.codingConfig) db.codingConfig = getDefaultCodingConfig();
  if (externalUrl) {
    db.codingConfig.digitalMentorExternalUrl = String(externalUrl).trim();
    saveDb();
  }
  res.json({ success: true, externalUrl: db.codingConfig.digitalMentorExternalUrl });
});

// ==========================================
// TEST CREATION ENDPOINTS (TELEGRAM QUIZ STYLE - ONLY CREATORS & ADMIN)
// ==========================================

function verifyCreatorOrAdmin(req: express.Request, _res: express.Response): {
  authorized: boolean;
  user: StoredUser | null;
  isPasscodeAdmin: boolean;
} {
  if (isValidAdminSession(req)) {
    const adminUser = db.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL) || null;
    return { authorized: true, user: adminUser, isPasscodeAdmin: true };
  }

  const sessionUser = resolveSessionUser(req);
  if (sessionUser && (sessionUser.role === "admin" || sessionUser.role === "creator" || sessionUser.isPremium)) {
    return { authorized: true, user: sessionUser, isPasscodeAdmin: sessionUser.role === "admin" };
  }

  const emailHeader = String(req.headers["x-user-email"] || req.body?.authorEmail || "")
    .trim()
    .toLowerCase();
  const fallbackUser = emailHeader
    ? db.users.find((u) => u.email.toLowerCase() === emailHeader && (u.role === "creator" || u.isPremium)) || null
    : null;

  return { authorized: Boolean(fallbackUser), user: fallbackUser, isPasscodeAdmin: false };
}

app.post("/api/tests", async (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  const resolvedCaller =
    authInfo.user ||
    resolveOrSyncUser(req, req.body?.authorId, req.body?.userSnapshot);

  const {
    title,
    subject,
    difficulty,
    description,
    durationMinutes,
    passingPercent,
    shuffleQuestions,
    showExplanations,
    questions,
    contestId,
    authorId,
    authorName,
    authorEmail,
  } = req.body || {};

  if (!title || !Array.isArray(questions) || questions.length === 0) {
    return res.status(400).json({
      error: "Test nomi va kamida 1 ta quiz savoli kiritilishi shart!",
    });
  }

  const sanitizedQuestions: QuizQuestion[] = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const cleanOptions = Array.isArray(q.options)
      ? q.options.map((opt: any) => String(opt).trim()).filter((opt: string) => opt.length > 0)
      : [];

    if (!q.text || String(q.text).trim().length === 0) {
      return res.status(400).json({ error: `${i + 1}-savol matni bo'sh bo'lishi mumkin emas!` });
    }
    if (cleanOptions.length < 2) {
      return res.status(400).json({ error: `${i + 1}-savolda kamida 2 ta javob varianti bo'lishi shart!` });
    }
    const correctIdx = Number(q.correctOptionIndex);
    if (isNaN(correctIdx) || correctIdx < 0 || correctIdx >= cleanOptions.length) {
      return res.status(400).json({ error: `${i + 1}-savolda to'g'ri javob varianti belgilanmagan!` });
    }

    sanitizedQuestions.push({
      id: q.id || `q_${Date.now()}_${i + 1}`,
      text: String(q.text).trim(),
      codeSnippet: q.codeSnippet ? String(q.codeSnippet).trim() : undefined,
      options: cleanOptions,
      correctOptionIndex: correctIdx,
      explanation: q.explanation ? String(q.explanation).trim() : undefined,
      points: Math.max(1, Number(q.points) || 1),
    });
  }

  const nextNumericId = db.tests.length > 0 ? Math.max(...db.tests.map((t) => Number(t.numericId) || 0)) + 1 : 1;
  const formattedId = String(nextNumericId).padStart(4, "0");
  const totalPoints = sanitizedQuestions.reduce((acc, q) => acc + q.points, 0);

  const newTest: StoredTest = {
    id: formattedId,
    numericId: nextNumericId,
    title: String(title).trim(),
    subject: subject ? String(subject).trim() : "Informatika va Algoritmlar",
    difficulty: difficulty || "O'rta",
    description: description ? String(description).trim() : "",
    durationMinutes: Math.max(1, Number(durationMinutes) || 30),
    passingPercent: Math.min(100, Math.max(10, Number(passingPercent) || 60)),
    shuffleQuestions: Boolean(shuffleQuestions),
    showExplanations: showExplanations !== undefined ? Boolean(showExplanations) : true,
    questions: sanitizedQuestions,
    totalPoints,
    authorId: resolvedCaller?.id || (authorId ? String(authorId).trim() : "user"),
    authorName: resolvedCaller?.name || (authorName ? String(authorName).trim() : "KITEST Muallifi"),
    authorEmail: resolvedCaller?.email || (authorEmail ? String(authorEmail).trim() : ADMIN_EMAIL),
    createdAt: new Date().toISOString(),
    totalAttempts: 0,
    passedAttempts: 0,
    acceptanceRate: 0,
    contestId: contestId || undefined,
  };

  db.tests.push(newTest);
  await upsertPlatformTestToSql(newTest);
  saveDb(true);
  await flushPlatformSnapshotToSql(JSON.stringify(db, null, 2));

  createPlatformNotification({
    title: `📝 Yangi test qo'shildi: ${newTest.title}`,
    text: `${newTest.authorName} tomonidan ${newTest.subject} fanidan ${newTest.questions.length} ta savolli yangi test yaratildi!`,
    icon: "📝",
    tab: "problems",
  });

  res.status(201).json({
    success: true,
    test: newTest,
    tests: db.tests,
  });
});

const handleUpdateTestRoute = async (req: express.Request, res: express.Response) => {
  const { id } = req.params;
  const test = db.tests.find(
    (t) => t.id === id || String(t.numericId) === String(id)
  );
  if (!test) {
    return res.status(404).json({ error: "Test topilmadi!" });
  }

  const isAdmin = isValidAdminSession(req);
  const caller = resolveSessionUser(req);
  const reqEmail = String(req.headers["x-user-email"] || caller?.email || "")
    .trim()
    .toLowerCase();
  const isOwnerById = Boolean(
    caller?.id && (test as any).authorId && String((test as any).authorId) === String(caller.id)
  );
  const isOwnerByEmail = Boolean(
    reqEmail && test.authorEmail && test.authorEmail.trim().toLowerCase() === reqEmail
  );
  const isGlobalAdmin =
    isAdmin || caller?.role === "admin" || reqEmail === ADMIN_EMAIL.toLowerCase();

  if (!isGlobalAdmin && !isOwnerById && !isOwnerByEmail) {
    return res.status(403).json({
      error: "Faqat test yaratuvchisi yoki Bosh Admin ushbu testni tahrirlay oladi!",
    });
  }

  const {
    title,
    subject,
    difficulty,
    description,
    durationMinutes,
    passingPercent,
    shuffleQuestions,
    showExplanations,
    questions,
  } = req.body || {};

  if (title !== undefined && String(title).trim()) {
    test.title = String(title).trim();
  }
  if (subject !== undefined && String(subject).trim()) {
    test.subject = String(subject).trim();
  }
  if (difficulty !== undefined) {
    test.difficulty = difficulty;
  }
  if (description !== undefined) {
    test.description = String(description).trim();
  }
  if (durationMinutes !== undefined) {
    test.durationMinutes = Math.max(1, Number(durationMinutes) || 30);
  }
  if (passingPercent !== undefined) {
    test.passingPercent = Math.min(100, Math.max(10, Number(passingPercent) || 60));
  }
  if (shuffleQuestions !== undefined) {
    test.shuffleQuestions = Boolean(shuffleQuestions);
  }
  if (showExplanations !== undefined) {
    test.showExplanations = Boolean(showExplanations);
  }
  if (Array.isArray(questions) && questions.length > 0) {
    test.questions = questions.map((q: any, idx: number) => ({
      id: q.id || `q_edit_${Date.now()}_${idx}`,
      text: String(q.text || "").trim(),
      codeSnippet: q.codeSnippet ? String(q.codeSnippet).trim() : undefined,
      imageUrl: q.imageUrl ? String(q.imageUrl).trim() : undefined,
      options: Array.isArray(q.options)
        ? q.options.map((o: any) => String(o).trim()).filter(Boolean)
        : ["Variant A", "Variant B", "Variant C", "Variant D"],
      correctOptionIndex: Math.max(0, Number(q.correctOptionIndex) || 0),
      explanation: q.explanation ? String(q.explanation).trim() : undefined,
      points: Math.max(1, Number(q.points) || 10),
    }));
    test.totalPoints = test.questions.reduce((acc, q) => acc + q.points, 0);
  }

  (test as any).updatedAt = new Date().toISOString();
  await upsertPlatformTestToSql(test);
  saveDb(true);
  await flushPlatformSnapshotToSql(JSON.stringify(db, null, 2));
  broadcastWs({ type: "tests:updated", tests: db.tests });

  res.json({
    success: true,
    test,
    tests: db.tests,
    message: "Test o'zgarishlari muvaffaqiyatli saqlandi!",
  });
};

app.put("/api/tests/:id", handleUpdateTestRoute);
app.patch("/api/tests/:id", handleUpdateTestRoute);
app.put("/api/admin/tests/:id", handleUpdateTestRoute);

const handleDeleteTestRoute = async (req: express.Request, res: express.Response) => {
  const { id } = req.params;
  const test = db.tests.find(
    (t) => t.id === id || String(t.numericId) === String(id)
  );
  if (!test) {
    return res.status(404).json({ error: "Test topilmadi!" });
  }

  db.tests = db.tests.filter((t) => t.id !== test.id);
  await deletePlatformTestFromSql(test.id);
  saveDb(true);
  await flushPlatformSnapshotToSql(JSON.stringify(db, null, 2));

  res.json({ success: true, tests: db.tests });
};

app.delete("/api/tests/:id", handleDeleteTestRoute);
app.delete("/api/admin/tests/:id", handleDeleteTestRoute);

// ==========================================
// CONTESTS / OLYMPIADS ENDPOINTS
// ==========================================

const handleCreateContestRoute = (req: express.Request, res: express.Response) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const creator = authInfo.user;

  const { title, description, subtitle, subject, startTime, durationMinutes, testIds } = req.body;
  if (!title) {
    return res.status(400).json({ error: "Olimpiada nomini kiriting!" });
  }

  const start = startTime ? new Date(startTime) : new Date();
  const validStart = isNaN(start.getTime()) ? new Date() : start;
  const dur = Math.max(10, Number(durationMinutes) || 60);
  const end = new Date(validStart.getTime() + dur * 60000);

  const newContest: StoredContest = {
    id: `cnt_${Date.now()}`,
    title: String(title).trim(),
    description: description
      ? String(description).trim()
      : subtitle
      ? String(subtitle).trim()
      : "",
    subject: subject ? String(subject).trim() : "Umumiy fanlar",
    status: "active",
    startTime: validStart.toISOString(),
    endTime: end.toISOString(),
    durationMinutes: dur,
    testIds: Array.isArray(testIds) ? testIds.map((x: any) => String(x).padStart(4, "0")) : [],
    registeredUserIds: [],
    authorId: creator?.id || "admin",
    authorName: creator?.name || "KITEST Bosh Admin",
    createdAt: new Date().toISOString(),
  };

  db.contests.unshift(newContest);
  saveDb(true);

  res.status(201).json({ success: true, contest: newContest });
};

app.post("/api/contests", handleCreateContestRoute);
app.post("/api/admin/contests", handleCreateContestRoute);

app.post("/api/contests/:id/register", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;

  const contest = db.contests.find((c) => c.id === id);
  if (!contest) {
    return res.status(404).json({ error: "Olimpiada topilmadi!" });
  }

  if (userId && !contest.registeredUserIds.includes(userId)) {
    contest.registeredUserIds.push(userId);
    saveDb();
  }

  res.json({ success: true, contest });
});

const handleDeleteContestRoute = (req: express.Request, res: express.Response) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;

  const { id } = req.params;
  db.contests = db.contests.filter((c) => c.id !== id);
  saveDb(true);

  res.json({ success: true, contests: db.contests });
};

app.delete("/api/contests/:id", handleDeleteContestRoute);
app.delete("/api/admin/contests/:id", handleDeleteContestRoute);

// ==========================================
// VIDEO COURSES ENDPOINTS (ONLY CREATORS & ADMIN CAN CREATE)
// ==========================================

app.get("/api/courses", (_req, res) => {
  res.json({ success: true, courses: db.courses });
});

app.post("/api/courses", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const creator = authInfo.user;

  const {
    title,
    subject,
    category,
    level,
    durationLabel,
    description,
    coverImageUrl,
    instructorBio,
    isFeatured,
    certificateEnabled,
    lessons,
    attachedTestId,
    requiresApproval,
  } = req.body;

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Kurs nomini kiritish shart!" });
  }

  if (!Array.isArray(lessons) || lessons.length === 0) {
    return res.status(400).json({ error: "Kursda kamida 1 ta video qism bo'lishi shart!" });
  }

  const sanitizedLessons: StoredCourseLessonPart[] = lessons.map((part: any, idx: number) => ({
    id: part.id || `part_${Date.now()}_${idx + 1}`,
    partNumber: idx + 1,
    moduleTitle: part.moduleTitle ? String(part.moduleTitle).trim() : undefined,
    title: part.title && String(part.title).trim() ? String(part.title).trim() : `${idx + 1}-qism`,
    durationMin: part.durationMin ? Math.max(1, Number(part.durationMin)) : undefined,
    videoUrl: String(part.videoUrl || "").trim(),
    videoSizePreset: (["sm", "md", "lg", "full", "custom"].includes(part.videoSizePreset)
      ? part.videoSizePreset
      : "lg") as VideoSizePreset,
    customWidthPx: part.customWidthPx ? Math.min(1400, Math.max(260, Number(part.customWidthPx))) : 800,
    aspectRatio: (["16:9", "4:3", "21:9", "9:16"].includes(part.aspectRatio)
      ? part.aspectRatio
      : "16:9") as "16:9" | "4:3" | "21:9" | "9:16",
    authorMessage: String(part.authorMessage || "").trim(),
    subtitlesText: part.subtitlesText ? String(part.subtitlesText).trim() : undefined,
    materials: Array.isArray(part.materials)
      ? part.materials
          .filter((m: any) => m && m.title && m.url)
          .map((m: any, mIdx: number) => ({
            id: m.id || `mat_${Date.now()}_${mIdx}`,
            title: String(m.title).trim(),
            url: String(m.url).trim(),
            type: m.type ? String(m.type) : "link",
          }))
      : undefined,
    isPreviewFree: part.isPreviewFree !== undefined ? Boolean(part.isPreviewFree) : idx === 0,
    attachedTestId: part.attachedTestId ? String(part.attachedTestId).trim() : undefined,
    inlineQuestions: Array.isArray(part.inlineQuestions) ? part.inlineQuestions : undefined,
  }));

  const newCourse: StoredCourse = {
    id: `crs_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    subject: subject && String(subject).trim() ? String(subject).trim() : "Umumiy fanlar",
    category: category ? String(category).trim() : undefined,
    level: level ? String(level).trim() : "O'rta",
    durationLabel: durationLabel ? String(durationLabel).trim() : undefined,
    description: description ? String(description).trim() : "",
    coverImageUrl: coverImageUrl ? String(coverImageUrl).trim() : undefined,
    authorId: creator?.id || "admin",
    authorName: creator?.name || "KITEST Ustoz",
    authorEmail: creator?.email || ADMIN_EMAIL,
    authorAvatarUrl: creator?.avatarUrl || undefined,
    instructorBio: instructorBio ? String(instructorBio).trim() : undefined,
    rating: 4.9,
    isFeatured: Boolean(isFeatured),
    certificateEnabled: certificateEnabled !== false,
    lessons: sanitizedLessons,
    attachedTestId: attachedTestId ? String(attachedTestId).trim() : undefined,
    requiresApproval: Boolean(requiresApproval),
    enrolledUserIds: creator?.id ? [creator.id] : [],
    pendingEnrollmentUserIds: [],
    completedUserIds: [],
    progressMap: {},
    comments: [],
    viewsCount: 1,
    createdAt: new Date().toISOString(),
  };

  db.courses.unshift(newCourse);
  void upsertVideoCourseToSql(newCourse);
  saveDb(true);
  broadcastWs({ type: "courses:updated", courses: db.courses });

  res.status(201).json({
    success: true,
    course: newCourse,
    courses: db.courses,
  });
});

app.put("/api/courses/:id", async (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;

  const { id } = req.params;
  const course = db.courses.find((c) => c.id === id);
  if (!course) {
    return res.status(404).json({ error: "Kurs topilmadi!" });
  }

  const {
    title,
    subject,
    category,
    level,
    durationLabel,
    description,
    coverImageUrl,
    instructorBio,
    isFeatured,
    certificateEnabled,
    lessons,
    attachedTestId,
    requiresApproval,
  } = req.body;
  if (title !== undefined && String(title).trim()) course.title = String(title).trim();
  if (subject !== undefined && String(subject).trim()) course.subject = String(subject).trim();
  if (category !== undefined) course.category = category ? String(category).trim() : undefined;
  if (level !== undefined) course.level = level ? String(level).trim() : undefined;
  if (durationLabel !== undefined) course.durationLabel = durationLabel ? String(durationLabel).trim() : undefined;
  if (description !== undefined) course.description = String(description).trim();
  if (coverImageUrl !== undefined) course.coverImageUrl = coverImageUrl ? String(coverImageUrl).trim() : undefined;
  if (instructorBio !== undefined) course.instructorBio = instructorBio ? String(instructorBio).trim() : undefined;
  if (isFeatured !== undefined) course.isFeatured = Boolean(isFeatured);
  if (certificateEnabled !== undefined) course.certificateEnabled = Boolean(certificateEnabled);
  if (requiresApproval !== undefined) course.requiresApproval = Boolean(requiresApproval);
  if (attachedTestId !== undefined) {
    course.attachedTestId = attachedTestId ? String(attachedTestId).trim() : undefined;
  }

  if (Array.isArray(lessons) && lessons.length > 0) {
    course.lessons = lessons.map((part: any, idx: number) => ({
      id: part.id || `part_${Date.now()}_${idx + 1}`,
      partNumber: idx + 1,
      moduleTitle: part.moduleTitle ? String(part.moduleTitle).trim() : undefined,
      title: part.title && String(part.title).trim() ? String(part.title).trim() : `${idx + 1}-qism`,
      durationMin: part.durationMin ? Math.max(1, Number(part.durationMin)) : undefined,
      videoUrl: String(part.videoUrl || "").trim(),
      videoSizePreset: (["sm", "md", "lg", "full", "custom"].includes(part.videoSizePreset)
        ? part.videoSizePreset
        : "lg") as VideoSizePreset,
      customWidthPx: part.customWidthPx ? Math.min(1400, Math.max(260, Number(part.customWidthPx))) : 800,
      aspectRatio: (["16:9", "4:3", "21:9", "9:16"].includes(part.aspectRatio)
        ? part.aspectRatio
        : "16:9") as "16:9" | "4:3" | "21:9" | "9:16",
      authorMessage: String(part.authorMessage || "").trim(),
      subtitlesText: part.subtitlesText ? String(part.subtitlesText).trim() : undefined,
      materials: Array.isArray(part.materials)
        ? part.materials
            .filter((m: any) => m && m.title && m.url)
            .map((m: any, mIdx: number) => ({
              id: m.id || `mat_${Date.now()}_${mIdx}`,
              title: String(m.title).trim(),
              url: String(m.url).trim(),
              type: m.type ? String(m.type) : "link",
            }))
        : undefined,
      isPreviewFree: part.isPreviewFree !== undefined ? Boolean(part.isPreviewFree) : idx === 0,
      attachedTestId: part.attachedTestId ? String(part.attachedTestId).trim() : undefined,
      inlineQuestions: Array.isArray(part.inlineQuestions) ? part.inlineQuestions : undefined,
    }));
  }

  await upsertVideoCourseToSql(course);
  await saveDbAsync();
  broadcastWs({ type: "courses:updated", courses: db.courses });
  res.json({ success: true, course, courses: db.courses });
});

app.delete("/api/courses/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;

  const { id } = req.params;
  db.courses = db.courses.filter((c) => c.id !== id);
  void deleteVideoCourseFromSql(id);
  saveDb(true);
  broadcastWs({ type: "courses:updated", courses: db.courses });

  res.json({ success: true, courses: db.courses });
});

app.post("/api/courses/:id/comments", (req, res) => {
  const { id } = req.params;
  const { partId, userId, userName, username, userRole, userAvatarUrl, text } = req.body;

  const course = db.courses.find((c) => c.id === id);
  if (!course) {
    return res.status(404).json({ error: "Kurs topilmadi!" });
  }

  const cleanText = String(text || "").trim();
  if (!cleanText) {
    return res.status(400).json({ error: "Xabar matnini kiriting!" });
  }

  const newComment: StoredCourseComment = {
    id: `cmsg_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    partId: partId ? String(partId) : undefined,
    userId: String(userId || "guest"),
    userName: String(userName || "Foydalanuvchi"),
    username: String(username || "user"),
    userRole: (userRole || "user") as UserRole,
    userAvatarUrl: userAvatarUrl ? String(userAvatarUrl) : undefined,
    text: cleanText,
    createdAt: new Date().toISOString(),
  };

  course.comments.push(newComment);
  void upsertVideoCourseToSql(course);
  saveDb(true);

  res.status(201).json({ success: true, comment: newComment, course });
});

app.post("/api/courses/:id/enroll", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const course = db.courses.find((c) => c.id === id);
  if (!course || !userId) {
    return res.status(404).json({ error: "Kurs topilmadi!" });
  }
  if (!Array.isArray(course.enrolledUserIds)) course.enrolledUserIds = [];
  if (!Array.isArray(course.pendingEnrollmentUserIds)) course.pendingEnrollmentUserIds = [];

  if (course.enrolledUserIds.includes(userId)) {
    return res.json({
      success: true,
      enrolled: true,
      course,
      courses: db.courses,
      message: "Siz ushbu kursga allaqachon yozilgansiz!",
    });
  }

  if (course.requiresApproval) {
    if (!course.pendingEnrollmentUserIds.includes(userId)) {
      course.pendingEnrollmentUserIds.push(userId);
      saveDb();
    }
    return res.json({
      success: true,
      enrolled: false,
      pending: true,
      course,
      courses: db.courses,
      message: "Kursga yozilish so'rovingiz Bosh Adminga yuborildi! Admin tasdiqlashi bilan darslar ochiladi.",
    });
  }

  course.enrolledUserIds.push(userId);
  saveDb();
  res.json({
    success: true,
    enrolled: true,
    course,
    courses: db.courses,
    message: "Tabriklaymiz! Siz kursga muvaffaqiyatli yozildingiz.",
  });
});

app.post("/api/admin/courses/:id/approve-enrollment", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { id } = req.params;
  const { userId, approve } = req.body;
  const course = db.courses.find((c) => c.id === id);
  if (!course) {
    return res.status(404).json({ error: "Kurs topilmadi!" });
  }
  if (!Array.isArray(course.enrolledUserIds)) course.enrolledUserIds = [];
  if (!Array.isArray(course.pendingEnrollmentUserIds)) course.pendingEnrollmentUserIds = [];

  course.pendingEnrollmentUserIds = course.pendingEnrollmentUserIds.filter((uid) => uid !== userId);
  if (approve !== false && userId && !course.enrolledUserIds.includes(userId)) {
    course.enrolledUserIds.push(userId);
  }
  saveDb();
  res.json({
    success: true,
    course,
    courses: db.courses,
  });
});

app.post("/api/courses/:id/request-join", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const course = db.courses.find((c) => c.id === id);
    if (!course || !userId) {
      return res.status(404).json({ error: "Kurs topilmadi!" });
    }
    if (!Array.isArray(course.enrolledUserIds)) course.enrolledUserIds = [];
    if (!Array.isArray(course.pendingEnrollmentUserIds)) course.pendingEnrollmentUserIds = [];
    if (course.requiresApproval) {
      if (!course.pendingEnrollmentUserIds.includes(userId)) {
        course.pendingEnrollmentUserIds.push(userId);
        saveDb();
      }
      return res.json({
        success: true,
        course,
        courses: db.courses,
        message: "Darsga qatnashish so'rovingiz Adminga va Yaratuvchiga yuborildi!",
      });
    }
    if (!course.enrolledUserIds.includes(userId)) {
      course.enrolledUserIds.push(userId);
      saveDb();
    }
    res.json({
      success: true,
      course,
      courses: db.courses,
      message: "Siz darsga muvaffaqiyatli qo'shildingiz!",
    });
  });

  app.post("/api/courses/:id/approve-join", (req, res) => {
    const authInfo = verifyCreatorOrAdmin(req, res);
    if (!authInfo.authorized) return;
    const { id } = req.params;
    const { userId, approve } = req.body;
    const course = db.courses.find((c) => c.id === id);
    if (!course) {
      return res.status(404).json({ error: "Kurs topilmadi!" });
    }
    if (!Array.isArray(course.enrolledUserIds)) course.enrolledUserIds = [];
    if (!Array.isArray(course.pendingEnrollmentUserIds)) course.pendingEnrollmentUserIds = [];
    course.pendingEnrollmentUserIds = course.pendingEnrollmentUserIds.filter((uid) => uid !== userId);
    if (approve !== false && userId && !course.enrolledUserIds.includes(userId)) {
      course.enrolledUserIds.push(userId);
    }
    saveDb();
    res.json({ success: true, course, courses: db.courses });
  });

  // Course inline quiz & lesson completion ("pastida testi bo'ladi. Keyin ball beriladi va % ko'tariladi. Ular faqat kurslardan yulduz olsa bo'ladi")
  app.post("/api/courses/:id/complete-quiz", (req, res) => {
    const { id } = req.params;
    const { userId, correctCount, totalQuestions } = req.body;
    const course = db.courses.find((c) => c.id === id);
    const user = db.users.find((u) => u.id === userId);
    if (!course || !user) {
      return res.status(404).json({ error: "Kurs yoki foydalanuvchi topilmadi!" });
    }
    const anyCourse = course as any;
    if (!Array.isArray(anyCourse.completedUserIds)) {
      anyCourse.completedUserIds = [];
    }
    const alreadyCompleted = anyCourse.completedUserIds.includes(user.id);
    const multiplier = Math.max(1, Number(user.scoreMultiplier) || 1);
    const rawPts = Math.max(5, (Number(correctCount) || 1) * 10);
    const addedPoints = alreadyCompleted ? 0 : rawPts * multiplier;
    const addedCoins = alreadyCompleted ? 0 : Math.max(5, Math.round(rawPts / 2));
    const addedStars = alreadyCompleted ? 0 : Math.max(1, Number(correctCount) || 1);

    if (!alreadyCompleted) {
      anyCourse.completedUserIds.push(user.id);
      user.totalScore = (user.totalScore || 0) + addedPoints;
      user.rating = (user.rating || 0) + addedPoints;
      user.coins = (user.coins || 0) + addedCoins;
      user.stars = (user.stars || 0) + addedStars;
      user.solvedCount = (user.solvedCount || 0) + 1;
      recalculateRanksAndRoles();
      void upsertVideoCourseToSql(course);
      void upsertUserSnapshotToSql(user);
      saveDb(true);
    }

    res.json({
      success: true,
      alreadyCompleted,
      addedPoints,
      addedCoins,
      addedStars,
      multiplier,
      completionPercent: 100,
      course,
      courses: db.courses,
      user: sanitizeUser(user),
      users: db.users.map(sanitizeUser),
      message: alreadyCompleted
        ? "Siz ushbu video kurs testini avval yakunlagansiz (100%)."
        : `Tabriklaymiz! Kurs testi yakunlandi: +${addedPoints} Ball (${multiplier}x ko'paytirgich), +${addedCoins} Coins 🪙 va +${addedStars} Yulduz ⭐ berildi!`,
    });
  });

  app.post("/api/courses/:id/progress", (req, res) => {
    const { id } = req.params;
    const { userId, lessonId, completed, lastPositionSec } = req.body || {};
    const course = db.courses.find((c) => c.id === id);
    if (!course || !userId) {
      return res.status(404).json({ error: "Kurs yoki foydalanuvchi topilmadi!" });
    }
    if (!course.progressMap) course.progressMap = {};
    const uid = String(userId);
    const prev = course.progressMap[uid] || {
      completedLessonIds: [],
      lastLessonId: lessonId ? String(lessonId) : course.lessons[0]?.id,
      lastPositionSec: 0,
      percent: 0,
    };

    const completedSet = new Set<string>(Array.isArray(prev.completedLessonIds) ? prev.completedLessonIds : []);
    if (lessonId) {
      if (completed === true) completedSet.add(String(lessonId));
      else if (completed === false) completedSet.delete(String(lessonId));
    }
    const totalLessons = Math.max(1, course.lessons.length);
    const completedIds = Array.from(completedSet);
    const percent = Math.min(100, Math.round((completedIds.length / totalLessons) * 100));

    course.progressMap[uid] = {
      ...prev,
      completedLessonIds: completedIds,
      lastLessonId: lessonId ? String(lessonId) : prev.lastLessonId,
      lastPositionSec:
        typeof lastPositionSec === "number" && lastPositionSec >= 0
          ? Math.round(lastPositionSec)
          : prev.lastPositionSec || 0,
      percent,
      updatedAt: new Date().toISOString(),
    };

    if (percent >= 100) {
      if (!Array.isArray(course.completedUserIds)) course.completedUserIds = [];
      if (!course.completedUserIds.includes(uid)) {
        course.completedUserIds.push(uid);
      }
    }

    if (!Array.isArray(course.enrolledUserIds)) course.enrolledUserIds = [];
    if (!course.requiresApproval && !course.enrolledUserIds.includes(uid)) {
      course.enrolledUserIds.push(uid);
    }

    saveDb();
    res.json({
      success: true,
      progress: course.progressMap[uid],
      course,
      courses: db.courses,
    });
  });

  app.post("/api/courses/:id/claim-certificate", (req, res) => {
    const { id } = req.params;
    const { userId } = req.body || {};
    const course = db.courses.find((c) => c.id === id);
    const user = db.users.find((u) => u.id === String(userId || ""));
    if (!course || !user) {
      return res.status(404).json({ error: "Kurs yoki foydalanuvchi topilmadi!" });
    }
    const prog = course.progressMap?.[user.id];
    const total = Math.max(1, course.lessons.length);
    const doneCount = prog?.completedLessonIds?.length || 0;
    const percent = Math.max(
      Number(prog?.percent || 0),
      Math.round((doneCount / total) * 100),
      (course.completedUserIds || []).includes(user.id) ? 100 : 0
    );
    if (percent < 80) {
      return res.status(400).json({
        error: `Sertifikat olish uchun kursning kamida 80% qismini tugating (hozir: ${percent}%).`,
      });
    }
    if (!Array.isArray(user.purchasedCertificates)) user.purchasedCertificates = [];
    const existing = user.purchasedCertificates.find(
      (c: any) => c.storeCertificateId === `course_cert_${course.id}`
    );
    if (existing) {
      return res.json({
        success: true,
        alreadyIssued: true,
        certificate: existing,
        user: sanitizeUser(user),
      });
    }

    const serialNumber = `KVA-${course.id.slice(-4).toUpperCase()}-${Date.now().toString().slice(-6)}`;
    const certRecord = {
      id: `cert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      userName: user.name,
      username: user.username,
      storeCertificateId: `course_cert_${course.id}`,
      title: `${course.title} — Bitiruv Sertifikati`,
      subject: course.subject,
      description: `${course.authorName} ustoz kursi (${course.lessons.length} ta dars) muvaffaqiyatli yakunlandi.`,
      costPoints: 0,
      imageUrl: course.coverImageUrl || "",
      serialNumber,
      purchasedAt: new Date().toISOString(),
      acquiredVia: "perfect_100" as const,
      region: user.region,
      district: user.district,
      institution: user.institution,
    };
    user.purchasedCertificates.unshift(certRecord);
    if (!course.progressMap) course.progressMap = {};
    course.progressMap[user.id] = {
      ...(course.progressMap[user.id] || { completedLessonIds: [] }),
      percent: 100,
      certificateSerial: serialNumber,
      updatedAt: new Date().toISOString(),
    };
    void upsertUserSnapshotToSql(user);
    void upsertVideoCourseToSql(course);
    saveDb(true);
    res.json({
      success: true,
      certificate: certRecord,
      course,
      courses: db.courses,
      user: sanitizeUser(user),
      users: db.users.map(sanitizeUser),
    });
  });

  app.post("/api/courses/:id/ai-tutor", async (req, res) => {
    const { id } = req.params;
    const { lessonId, mode = "ask", question = "" } = req.body || {};
    const course = db.courses.find((c) => c.id === id);
    if (!course) {
      return res.status(404).json({ error: "Kurs topilmadi!" });
    }
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: "AI kalit sozlanmagan." });
    }
    const lesson =
      course.lessons.find((l) => l.id === String(lessonId || "")) || course.lessons[0];
    const lessonCtx = lesson
      ? `Kurs: "${course.title}" (${course.subject})\nDars ${lesson.partNumber}: "${lesson.title}"\nIzoh/Konspekt: ${lesson.authorMessage || course.description}\nSubtitrlar: ${lesson.subtitlesText || "Yo'q"}`
      : `Kurs: "${course.title}" (${course.subject})\nTavsif: ${course.description}`;

    try {
      if (mode === "quiz") {
        const resp = await callGeminiAi(ai, {
          preferredModel: "gemini-4-hydrogen",
          timeoutMs: 45_000,
          contents: `Quyidagi video dars mavzusi bo'yicha 4 ta sifatli o'quvchi bilimini tekshiruvchi test savoli tuz (O'zbek tilida):\n${lessonCtx}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctOptionIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ["text", "options", "correctOptionIndex", "explanation"],
              },
            },
          },
        });
        const quizList = JSON.parse(String(resp?.text || "[]"));
        return res.json({ success: true, mode: "quiz", questions: Array.isArray(quizList) ? quizList : [] });
      }

      const promptByMode =
        mode === "summary"
          ? `Quyidagi video dars bo'yicha aniq, tuzilgan, esda qolarli Markdown KONSPEKT yarat (asosiy g'oyalar, formulalar/kod misollar, xulosa):\n\n${lessonCtx}`
          : mode === "explain"
          ? `Quyidagi video dars mavzusini boshlovchi o'quvchi ham 100% tushunadigan qilib hayotiy misollar bilan sodda tilda izohlab ber:\n\n${lessonCtx}\n\nFoydalanuvchi aniqlashtirgan joy: ${question || "asosiy tushuncha"}`
          : `Sen Video Academy AI Ustozisan. Quyidagi dars bo'yicha o'quvchining savoliga aniq va foydali javob ber:\n\n${lessonCtx}\n\nSavol: ${question || "Shu dars haqida tushuntirib bering."}`;

      const resp = await callGeminiAi(ai, {
        preferredModel: "gemini-4-hydrogen",
        timeoutMs: 45_000,
        contents: promptByMode,
      });
      return res.json({
        success: true,
        mode,
        answer: String(resp?.text || "Javob tayyorlandi."),
      });
    } catch (err: any) {
      return res.status(502).json({ error: extractReadableGeminiError(err) });
    }
  });

// ==========================================
// CHSB EXAM SUBMISSION & GRADING ENGINE
// ==========================================

function calculateChsbGrade(percentage: number): string {
  if (percentage >= 86) return "5 (A'lo)";
  if (percentage >= 71) return "4 (Yaxshi)";
  if (percentage >= 56) return "3 (Qoniqarli)";
  return "2 (Qoniqarsiz)";
}

app.post("/api/tests/:id/submit", async (req, res) => {
  const { id } = req.params;
  const { userId, answers, timeSpentSeconds, warningsCount, submittedReason, userSnapshot } = req.body || {};

  const test = db.tests.find((t) => t.id === id || String(t.numericId) === String(id));
  if (!test) {
    return res.status(404).json({ error: "Test topilmadi!" });
  }

  const user = resolveOrSyncUser(req, userId, userSnapshot);
  if (!user) {
    return res.status(401).json({ error: "Test topshirish uchun tizimga kiring!" });
  }

  const answerMap: Record<string, number> = answers && typeof answers === "object" ? answers : {};

  let earnedPoints = 0;
  let maxPoints = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const questionResults: QuestionResultItem[] = test.questions.map((q) => {
    maxPoints += q.points;
    const rawSelected = answerMap[q.id];
    const selectedOptionIndex =
      rawSelected !== undefined && rawSelected !== null && rawSelected !== -1 ? Number(rawSelected) : null;

    if (selectedOptionIndex === null || isNaN(selectedOptionIndex)) {
      unansweredCount++;
      return {
        questionId: q.id,
        selectedOptionIndex: null,
        correctOptionIndex: q.correctOptionIndex,
        isCorrect: false,
        earnedPoints: 0,
        maxPoints: q.points,
        explanation: test.showExplanations ? q.explanation : undefined,
      };
    }

    const isCorrect = selectedOptionIndex === q.correctOptionIndex;
    if (isCorrect) {
      correctCount++;
      earnedPoints += q.points;
    } else {
      wrongCount++;
    }

    return {
      questionId: q.id,
      selectedOptionIndex,
      correctOptionIndex: q.correctOptionIndex,
      isCorrect,
      earnedPoints: isCorrect ? q.points : 0,
      maxPoints: q.points,
      explanation: test.showExplanations ? q.explanation : undefined,
    };
  });

  const percentage = maxPoints > 0 ? Math.round((earnedPoints / maxPoints) * 1000) / 10 : 0;
  const grade = calculateChsbGrade(percentage);
  const isPassed = percentage >= test.passingPercent;

  const priorSubmissionsForTest = db.submissions.filter(
    (s) => s.userId === user.id && s.testId === test.id
  );
  const attemptNumber = priorSubmissionsForTest.length + 1;
  const isFirstAttempt = attemptNumber === 1;

  const userMultiplier = Math.max(1, Number(user.scoreMultiplier) || 1);
  const addedPoints = isFirstAttempt ? earnedPoints * userMultiplier : 0;

  const submission: StoredSubmission = {
    id: `sub_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    testId: test.id,
    testTitle: test.title,
    subject: test.subject,
    userId: user.id,
    userName: user.name,
    username: user.username,
    earnedPoints,
    maxPoints,
    percentage,
    grade,
    verdict: isPassed ? "Accepted" : "Failed",
    correctCount,
    wrongCount,
    unansweredCount,
    totalQuestions: test.questions.length,
    timeSpentSeconds: Math.max(1, Number(timeSpentSeconds) || 0),
    warningsCount: Number(warningsCount) || 0,
    submittedReason: submittedReason || "manual",
    addedPoints,
    attemptNumber,
    isFirstAttempt,
    submittedAt: new Date().toISOString(),
    questionResults,
  };

  db.submissions.unshift(submission);

  test.totalAttempts += 1;
  if (isPassed) {
    test.passedAttempts += 1;
  }
  test.acceptanceRate =
    test.totalAttempts > 0 ? Math.round((test.passedAttempts / test.totalAttempts) * 1000) / 10 : 0;

  user.submissionsCount += 1;
  if (isFirstAttempt && earnedPoints > 0) {
    user.solvedCount += 1;
  }
  if (isFirstAttempt && addedPoints > 0) {
    user.totalScore += addedPoints;
    user.rating += addedPoints;
    const earnedCoins = Math.max(2, Math.round(addedPoints / 2));
    user.coins = (user.coins || 0) + earnedCoins;
    if (percentage === 100) {
      user.stars = (user.stars || 0) + 5;
    } else if (percentage >= 80) {
      user.stars = (user.stars || 0) + 2;
    } else if (isPassed) {
      user.stars = (user.stars || 0) + 1;
    }
  }

  if (percentage === 100) {
    if (!Array.isArray(user.purchasedCertificates)) {
      user.purchasedCertificates = [];
    }
    const alreadyHas100Cert = user.purchasedCertificates.some(
      (c) => c.storeCertificateId === `test_100_${test.id}`
    );
    if (!alreadyHas100Cert) {
      user.purchasedCertificates.unshift({
        id: `ucert_100_${Date.now()}`,
        serialNumber: `KITEST-100-${test.id}-${submission.id.slice(-4).toUpperCase()}`,
        storeCertificateId: `test_100_${test.id}`,
        title: `${test.title} — 100% Mukammal Natija Sertifikati`,
        subject: test.subject,
        costPoints: earnedPoints,
        imageUrl: "",
        userId: user.id,
        userName: user.name,
        username: user.username,
        region: user.region,
        district: user.district,
        institution: user.institution,
        acquiredVia: "perfect_100",
        purchasedAt: new Date().toISOString(),
      });
    }
  }

  recalculateRanksAndRoles();
  await Promise.all([
    upsertPlatformSubmissionToSql(submission),
    upsertPlatformTestToSql(test),
    upsertUserSnapshotToSql(user),
  ]);
  saveDb(true);
  await flushPlatformSnapshotToSql(JSON.stringify(db, null, 2));

  if (percentage === 100) {
    createPlatformNotification({
      title: `🏆 100% Mukammal Natija — ${test.title}`,
      text: `Tabriklaymiz! Siz "${test.title}" testini 100% ga yechdingiz va maxsus sertifikat + mukofotga ega bo'ldingiz!`,
      icon: "🏆",
      tab: "submissions",
      userId: user.id,
    });
  } else if (isFirstAttempt && isPassed) {
    createPlatformNotification({
      title: `✅ Test muvaffaqiyatli topshirildi`,
      text: `"${test.title}" (${percentage}%) — +${addedPoints} ball hisobingizga qo'shildi.`,
      icon: "✅",
      tab: "submissions",
      userId: user.id,
    });
  }

  res.status(201).json({
    success: true,
    submission,
    user: sanitizeUser(user),
    test,
  });
});

// ==========================================
// CERTIFICATE STORE & POINT PURCHASE ENDPOINTS
// ==========================================

app.get("/api/store-certificates", (_req, res) => {
  res.json({
    success: true,
    storeCertificates: db.storeCertificates,
  });
});

app.post("/api/admin/store-certificates", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const {
    title,
    subject,
    description,
    requiredPoints,
    imageUrl,
    videoUrl,
    badgeText,
  } = req.body;

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Sertifikat nomini kiriting!" });
  }

  const pts = Math.max(0, Number(requiredPoints) || 0);

  const newCert: StoredStoreCertificate = {
    id: `scert_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    subject: subject && String(subject).trim() ? String(subject).trim() : "Umumiy Fanlar",
    description: description
      ? String(description).trim()
      : `${pts} ball evaziga olinadigan rasmiy KidTest sertifikati.`,
    requiredPoints: pts,
    imageUrl: imageUrl ? String(imageUrl).trim() : "",
    videoUrl: videoUrl ? String(videoUrl).trim() : undefined,
    badgeText: badgeText
      ? String(badgeText).trim()
      : `RASMIY SERTIFIKAT · ${pts} BALL`,
    createdBy: "Behruz Jumaqulov (Bosh Admin)",
    createdAt: new Date().toISOString(),
  };

  db.storeCertificates.unshift(newCert);
  saveDb();

  res.status(201).json({
    success: true,
    certificate: newCert,
    storeCertificates: db.storeCertificates,
  });
});

app.delete("/api/admin/store-certificates/:id", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  db.storeCertificates = db.storeCertificates.filter((c) => c.id !== id);
  saveDb();

  res.json({
    success: true,
    storeCertificates: db.storeCertificates,
  });
});

app.post("/api/certificates/purchase", (req, res) => {
  const { userId, storeCertificateId, use100PercentFreeClaim } = req.body;

  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: "Sertifikat olish uchun avval tizimga kiring!" });
  }

  const storeCert = db.storeCertificates.find((c) => c.id === storeCertificateId);
  if (!storeCert) {
    return res.status(404).json({ error: "Sertifikat topilmadi!" });
  }

  if (!Array.isArray(user.purchasedCertificates)) {
    user.purchasedCertificates = [];
  }

  // Check if user already owns this certificate
  const existing = user.purchasedCertificates.find(
    (c) => c.storeCertificateId === storeCert.id
  );
  if (existing) {
    return res.json({
      success: true,
      alreadyOwned: true,
      purchasedCertificate: existing,
      user: sanitizeUser(user),
    });
  }

  // Check if user has a 100% submission if claiming via 100%
  const has100PercentSubmission = db.submissions.some(
    (s) =>
      s.userId === user.id &&
      (s.percentage === 100 ||
        (s.totalQuestions > 0 && s.correctCount === s.totalQuestions))
  );

  let acquiredVia: "points_purchase" | "perfect_100" = "points_purchase";

  if (use100PercentFreeClaim && has100PercentSubmission && user.totalScore < storeCert.requiredPoints) {
    acquiredVia = "perfect_100";
  } else {
    if (user.totalScore < storeCert.requiredPoints) {
      return res.status(400).json({
        error: `Sertifikatni sotib olish uchun balingiz yetarli emas! Kerakli ball: ${storeCert.requiredPoints} ball, Sizda: ${user.totalScore} ball.`,
      });
    }
    // Deduct points used to purchase the certificate
    user.totalScore = Math.max(0, user.totalScore - storeCert.requiredPoints);
  }

  const serialNumber = `KT-CERT-${Date.now().toString(36).toUpperCase().slice(-5)}`;

  const purchased: StoredUserPurchasedCertificate = {
    id: `ucert_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    serialNumber,
    storeCertificateId: storeCert.id,
    title: storeCert.title,
    subject: storeCert.subject,
    costPoints: storeCert.requiredPoints,
    imageUrl: storeCert.imageUrl,
    userId: user.id,
    userName: user.name,
    username: user.username,
    region: user.region,
    district: user.district,
    institution: user.institution,
    acquiredVia,
    purchasedAt: new Date().toISOString(),
  };

  user.purchasedCertificates.unshift(purchased);
  recalculateRanksAndRoles();
  saveDb();

  res.status(201).json({
    success: true,
    purchasedCertificate: purchased,
    user: sanitizeUser(user),
  });
});

// ==========================================
// OMAD BARABANI (LUCKY WHEEL - ONLY WORKS WITH ADMIN PERMISSION)
// PRIZES: 10, 20, 5, 15, 25, 60, 30, 35
// ==========================================

const OFFICIAL_WHEEL_PRIZES = [10, 20, 5, 15, 25, 60, 30, 35];

app.post("/api/wheel/request-permission", (req, res) => {
  const { userId } = req.body;
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  user.wheelRequestStatus = "pending";
  saveDb();

  res.json({
    success: true,
    message: "Baraban aylantirish uchun so'rovingiz Bosh Adminga yuborildi!",
    user: sanitizeUser(user),
  });
});

app.post("/api/admin/wheel/toggle-global", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { enabled } = req.body;
  db.wheelConfig.globalEnabled =
    enabled !== undefined ? Boolean(enabled) : !db.wheelConfig.globalEnabled;
  saveDb();

  res.json({
    success: true,
    wheelConfig: db.wheelConfig,
    message: db.wheelConfig.globalEnabled
      ? "Baraban barcha foydalanuvchilar uchun yoqildi!"
      : "Baraban faqat Admin ruxsat bergan foydalanuvchilar uchun ishlaydi!",
  });
});

app.post("/api/admin/wheel/segments", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const { segments } = req.body;
  if (!Array.isArray(segments) || segments.length !== 8) {
    return res.status(400).json({
      error: "Baraban 8 ta bo'lakdan (segmentdan) iborat bo'lishi kerak!",
    });
  }
  const validTypes: WheelPrizeType[] = [
    "points",
    "coins",
    "stars",
    "certificate",
    "premium",
  ];
  db.wheelConfig.segments = segments.map((s: any, idx: number) => ({
    id: s.id || `seg_${idx + 1}`,
    label: String(s.label || `+${Number(s.amount) || 10} Ball`).trim(),
    type: validTypes.includes(s.type) ? s.type : "points",
    amount: Math.max(1, Number(s.amount) || 10),
  }));
  saveDb();
  res.json({
    success: true,
    wheelConfig: db.wheelConfig,
    message: "🎡 Baraban ichidagi yutuqlar (Ball, Tanga, Yulduz, Sertifikat) muvaffaqiyatli saqlandi!",
  });
});

app.post("/api/admin/wheel/grant-user/:id", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { id } = req.params;
  const { allow, spinsCount, exactSpins } = req.body;

  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi!" });
  }

  const isAllowed = allow !== undefined ? Boolean(allow) : true;
  user.wheelSpinAllowed = isAllowed;
  if (isAllowed) {
    if (exactSpins !== undefined && !isNaN(Number(exactSpins))) {
      user.wheelSpinsLeft = Math.max(1, Number(exactSpins));
    } else {
      const addedSpins = Math.max(1, Number(spinsCount) || 3);
      user.wheelSpinsLeft = (user.wheelSpinsLeft || 0) + addedSpins;
    }
    user.wheelRequestStatus = "approved";
  } else {
    user.wheelSpinsLeft = 0;
    user.wheelRequestStatus = "none";
  }

  saveDb();

  res.json({
    success: true,
    message: isAllowed
      ? `${user.name} ga Baraban aylantirish uchun ruxsat berildi (${user.wheelSpinsLeft} marta)!`
      : `${user.name} dan Baraban ruxsati olib tashlandi.`,
    user: sanitizeUser(user),
    users: db.users.map(sanitizeUser),
  });
});

app.post("/api/admin/wheel/grant-all", (req, res) => {
  if (!verifyAdmin(req, res)) return;

  const { spinsCount } = req.body;
  const addCount = Math.max(1, Number(spinsCount) || 3);

  for (const u of db.users) {
    u.wheelSpinAllowed = true;
    u.wheelSpinsLeft = (u.wheelSpinsLeft || 0) + addCount;
    u.wheelRequestStatus = "approved";
  }
  saveDb();

  res.json({
    success: true,
    message: `Barcha foydalanuvchilarga +${addCount} martadan Baraban aylantirish ruxsati berildi!`,
    users: db.users.map(sanitizeUser),
  });
});

app.post("/api/wheel/spin", (req, res) => {
  const { userId, adminUnlocked } = req.body;

  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: "Barabanni aylantirish uchun avval tizimga kiring!" });
  }

  const isMainAdmin =
    Boolean(adminUnlocked) ||
    user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
    user.role === "admin";

  const hasPermission =
    isMainAdmin ||
    db.wheelConfig.globalEnabled ||
    Boolean(user.wheelSpinAllowed && (user.wheelSpinsLeft === undefined || user.wheelSpinsLeft > 0));

  if (!hasPermission) {
    return res.status(403).json({
      error: "Baraban faqat Bosh Admin ruxsat berganda ishlaydi! Iltimos, Admindan ruxsat so'rang.",
    });
  }

  const activeSegments =
    Array.isArray(db.wheelConfig.segments) && db.wheelConfig.segments.length === 8
      ? db.wheelConfig.segments
      : DEFAULT_SERVER_WHEEL_SEGMENTS;

  const prizeIndex = Math.floor(Math.random() * activeSegments.length);
  const chosenSeg = activeSegments[prizeIndex];
  const amount = Math.max(1, Number(chosenSeg.amount) || 10);
  let wonPoints = 0;

  if (chosenSeg.type === "coins") {
    user.coins = (user.coins || 0) + amount;
    wonPoints = Math.max(2, Math.round(amount / 2));
    user.totalScore += wonPoints;
    user.rating += wonPoints;
  } else if (chosenSeg.type === "stars") {
    user.stars = (user.stars || 0) + amount;
    wonPoints = amount * 3;
    user.totalScore += wonPoints;
    user.rating += wonPoints;
  } else if (chosenSeg.type === "premium") {
    user.isPremium = true;
    wonPoints = amount;
    user.totalScore += wonPoints;
    user.rating += wonPoints;
  } else if (chosenSeg.type === "certificate") {
    wonPoints = amount;
    user.totalScore += wonPoints;
    user.rating += wonPoints;
    if (!Array.isArray(user.purchasedCertificates)) {
      user.purchasedCertificates = [];
    }
    user.purchasedCertificates.unshift({
      id: `ucert_wheel_${Date.now()}`,
      serialNumber: `KT-WHL-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      storeCertificateId: `wheel_cert_${Date.now()}`,
      title: `Omad Barabani Maxsus Yutuq Sertifikati (${chosenSeg.label})`,
      subject: "KITEST Omad Barabani",
      costPoints: amount,
      imageUrl: "",
      userId: user.id,
      userName: user.name,
      username: user.username,
      region: user.region,
      district: user.district,
      institution: user.institution,
      acquiredVia: "wheel_win",
      purchasedAt: new Date().toISOString(),
    });
  } else {
    wonPoints = amount;
    user.totalScore += wonPoints;
    user.rating += wonPoints;
  }

  if (!isMainAdmin && !db.wheelConfig.globalEnabled) {
    const remaining = Math.max(0, (user.wheelSpinsLeft || 1) - 1);
    user.wheelSpinsLeft = remaining;
    if (remaining <= 0) {
      user.wheelSpinAllowed = false;
      user.wheelRequestStatus = "none";
    }
  }

  const spinRecord: StoredWheelSpinRecord = {
    id: `spin_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    userId: user.id,
    userName: user.name,
    username: user.username,
    wonPoints,
    prizeLabel: chosenSeg.label,
    prizeType: chosenSeg.type,
    amount: chosenSeg.amount,
    spunAt: new Date().toISOString(),
  };

  db.wheelConfig.recentSpins.unshift(spinRecord);
  db.wheelConfig.recentSpins = db.wheelConfig.recentSpins.slice(0, 50);

  recalculateRanksAndRoles();
  saveDb();

  res.json({
    success: true,
    prizeIndex,
    wonPoints,
    prizeSegment: chosenSeg,
    spinRecord,
    user: sanitizeUser(user),
    wheelConfig: db.wheelConfig,
  });
});

// ==========================================
// STUDY PLANS (O'QUV REJALARI) ENDPOINTS
// ==========================================

app.post("/api/study-plans", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const creator = authInfo.user;

  const { title, subject, level, durationWeeks, description, steps } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "O'quv reja nomini kiriting!" });
  }

  const sanitizedSteps: StoredStudyPlanStep[] = Array.isArray(steps)
    ? steps.map((s: any, idx: number) => ({
        id: s.id || `sp_step_${Date.now()}_${idx + 1}`,
        stepNumber: idx + 1,
        title: String(s.title || `${idx + 1}-bosqich`).trim(),
        description: String(s.description || "").trim(),
        type: (["test", "course", "algorithm", "practice"].includes(s.type)
          ? s.type
          : "practice") as "test" | "course" | "algorithm" | "practice",
        linkedTestId: s.linkedTestId ? String(s.linkedTestId).trim() : undefined,
        linkedCourseId: s.linkedCourseId ? String(s.linkedCourseId).trim() : undefined,
        targetPoints: Math.max(0, Number(s.targetPoints) || 0),
      }))
    : [];

  const newPlan: StoredStudyPlan = {
    id: `splan_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    subject: subject ? String(subject).trim() : "Umumiy fanlar",
    level: (["Oson", "O'rta", "Qiyin", "Olimpiada"].includes(level)
      ? level
      : "O'rta") as "Oson" | "O'rta" | "Qiyin" | "Olimpiada",
    durationWeeks: Math.max(1, Number(durationWeeks) || 4),
    description: description ? String(description).trim() : "",
    authorName: creator?.name || "KITEST Ustoz",
    authorEmail: creator?.email || ADMIN_EMAIL,
    createdAt: new Date().toISOString(),
    steps: sanitizedSteps,
    enrolledUserIds: [],
    completedStepMap: {},
  };

  db.studyPlans.unshift(newPlan);
  saveDb();

  res.status(201).json({
    success: true,
    studyPlan: newPlan,
    studyPlans: db.studyPlans,
  });
});

app.post("/api/study-plans/:id/enroll", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const plan = db.studyPlans.find((p) => p.id === id);
  if (!plan) {
    return res.status(404).json({ error: "O'quv reja topilmadi!" });
  }
  if (userId && !plan.enrolledUserIds.includes(userId)) {
    plan.enrolledUserIds.push(userId);
    saveDb();
  }
  res.json({ success: true, studyPlan: plan, studyPlans: db.studyPlans });
});

app.post("/api/study-plans/:id/toggle-step", (req, res) => {
  const { id } = req.params;
  const { userId, stepId } = req.body;
  const plan = db.studyPlans.find((p) => p.id === id);
  if (!plan || !userId || !stepId) {
    return res.status(400).json({ error: "Ma'lumot topilmadi!" });
  }
  if (!plan.enrolledUserIds.includes(userId)) {
    plan.enrolledUserIds.push(userId);
  }
  if (!plan.completedStepMap) plan.completedStepMap = {};
  const list = Array.isArray(plan.completedStepMap[userId])
    ? plan.completedStepMap[userId]
    : [];
  if (list.includes(stepId)) {
    plan.completedStepMap[userId] = list.filter((s) => s !== stepId);
  } else {
    plan.completedStepMap[userId] = [...list, stepId];
  }
  saveDb();
  res.json({ success: true, studyPlan: plan, studyPlans: db.studyPlans });
});

app.delete("/api/study-plans/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  db.studyPlans = db.studyPlans.filter((p) => p.id !== req.params.id);
  saveDb();
  res.json({ success: true, studyPlans: db.studyPlans });
});

// ==========================================
// ALGORITHMS (ALGORITMLAR ENSIKLOPEDIYASI) ENDPOINTS
// ==========================================

app.post("/api/algorithms", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const creator = authInfo.user;

  const {
    title,
    category,
    difficulty,
    timeComplexity,
    spaceComplexity,
    summary,
    content,
    formulaOrCode,
    exampleSteps,
    linkedTestId,
  } = req.body;

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Algoritm nomini kiriting!" });
  }

  const newAlg: StoredAlgorithmTopic = {
    id: `alg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    category: category ? String(category).trim() : "Qidiruv va Saralash",
    difficulty: (["Oson", "O'rta", "Qiyin", "Olimpiada"].includes(difficulty)
      ? difficulty
      : "O'rta") as "Oson" | "O'rta" | "Qiyin" | "Olimpiada",
    timeComplexity: timeComplexity ? String(timeComplexity).trim() : "O(N log N)",
    spaceComplexity: spaceComplexity ? String(spaceComplexity).trim() : "O(1)",
    summary: summary ? String(summary).trim() : "",
    content: content ? String(content).trim() : "",
    formulaOrCode: formulaOrCode ? String(formulaOrCode).trim() : "",
    exampleSteps: Array.isArray(exampleSteps)
      ? exampleSteps.map((x: any) => String(x).trim()).filter(Boolean)
      : [],
    linkedTestId: linkedTestId ? String(linkedTestId).trim() : undefined,
    authorName: creator?.name || "KITEST Ustoz",
    authorEmail: creator?.email || ADMIN_EMAIL,
    createdAt: new Date().toISOString(),
    learnedUserIds: [],
  };

  db.algorithms.unshift(newAlg);
  saveDb();

  res.status(201).json({
    success: true,
    algorithm: newAlg,
    algorithms: db.algorithms,
  });
});

app.post("/api/algorithms/:id/learned", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const alg = db.algorithms.find((a) => a.id === id);
  if (!alg || !userId) {
    return res.status(404).json({ error: "Algoritm topilmadi!" });
  }
  if (alg.learnedUserIds.includes(userId)) {
    alg.learnedUserIds = alg.learnedUserIds.filter((u) => u !== userId);
  } else {
    alg.learnedUserIds.push(userId);
  }
  saveDb();
  res.json({ success: true, algorithm: alg, algorithms: db.algorithms });
});

app.delete("/api/algorithms/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  db.algorithms = db.algorithms.filter((a) => a.id !== req.params.id);
  saveDb();
  res.json({ success: true, algorithms: db.algorithms });
});

// ==========================================
// CLASSROOMS (MENING SINFLARIM) ENDPOINTS
// ==========================================

app.post("/api/classrooms", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const creator = authInfo.user;

  const { name, subject, gradeLevel, description, assignedTestIds, assignedCourseIds } =
    req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "Sinf nomini kiriting!" });
  }

  const randomCode = `KT-${Math.floor(1000 + Math.random() * 9000)}`;

  const newClass: StoredClassroom = {
    id: `cls_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    joinCode: randomCode,
    name: String(name).trim(),
    subject: subject ? String(subject).trim() : "Umumiy fanlar",
    gradeLevel: gradeLevel ? String(gradeLevel).trim() : "5-11 sinf",
    description: description ? String(description).trim() : "",
    teacherId: creator?.id || "admin",
    teacherName: creator?.name || "KITEST Ustoz",
    teacherEmail: creator?.email || ADMIN_EMAIL,
    studentUserIds: creator?.id ? [creator.id] : [],
    assignedTestIds: Array.isArray(assignedTestIds) ? assignedTestIds : [],
    assignedCourseIds: Array.isArray(assignedCourseIds) ? assignedCourseIds : [],
    announcements: [],
    createdAt: new Date().toISOString(),
  };

  db.classrooms.unshift(newClass);
  saveDb();

  res.status(201).json({
    success: true,
    classroom: newClass,
    classrooms: db.classrooms,
  });
});

app.post("/api/classrooms/join", (req, res) => {
  const { userId, joinCode, classroomId } = req.body;
  if (!userId) {
    return res.status(401).json({ error: "Sinfga qo'shilish uchun tizimga kiring!" });
  }

  const cleanCode = String(joinCode || "").trim().toUpperCase();
  const target = classroomId
    ? db.classrooms.find((c) => c.id === classroomId)
    : db.classrooms.find((c) => c.joinCode.toUpperCase() === cleanCode);

  if (!target) {
    return res.status(404).json({ error: "Bunday kodli sinf topilmadi!" });
  }

  if (!target.studentUserIds.includes(userId)) {
    target.studentUserIds.push(userId);
    saveDb();
  }

  res.json({
    success: true,
    classroom: target,
    classrooms: db.classrooms,
  });
});

app.post("/api/classrooms/:id/announce", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;

  const { id } = req.params;
  const { text, authorName } = req.body;
  const target = db.classrooms.find((c) => c.id === id);
  if (!target || !text || !String(text).trim()) {
    return res.status(400).json({ error: "E'lon matnini kiriting!" });
  }

  target.announcements.unshift({
    id: `cann_${Date.now()}`,
    authorName: authorName || authInfo.user?.name || "Ustoz",
    text: String(text).trim(),
    createdAt: new Date().toISOString(),
  });
  saveDb();

  res.json({
    success: true,
    classroom: target,
    classrooms: db.classrooms,
  });
});

app.delete("/api/classrooms/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  db.classrooms = db.classrooms.filter((c) => c.id !== req.params.id);
  saveDb();
  res.json({ success: true, classrooms: db.classrooms });
});

// ==========================================
// BLOGS (HAMJAMIYAT BLOGLARI) ENDPOINTS
// ==========================================

app.post("/api/blogs", (req, res) => {
  const {
    title,
    category,
    summary,
    content,
    tags,
    authorId,
    authorName,
    authorUsername,
    authorEmail,
    authorRole,
    authorAvatarUrl,
  } = req.body;

  if (!title || !String(title).trim() || !content || !String(content).trim()) {
    return res.status(400).json({ error: "Maqola sarlavhasi va matnini kiriting!" });
  }

  const newPost: StoredBlogPost = {
    id: `blog_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    title: String(title).trim(),
    category: category ? String(category).trim() : "Olimpiada va Dasturlash",
    summary: summary
      ? String(summary).trim()
      : String(content).trim().slice(0, 160),
    content: String(content).trim(),
    tags: Array.isArray(tags)
      ? tags.map((t: any) => String(t).trim()).filter(Boolean)
      : [],
    authorId: String(authorId || "admin"),
    authorName: String(authorName || "Behruz Jumaqulov"),
    authorUsername: String(authorUsername || "behruz_admin"),
    authorEmail: String(authorEmail || ADMIN_EMAIL),
    authorRole: (authorRole || "creator") as UserRole,
    authorAvatarUrl: authorAvatarUrl ? String(authorAvatarUrl) : undefined,
    likesUserIds: [],
    viewsCount: 0,
    comments: [],
    createdAt: new Date().toISOString(),
  };

  db.blogs.unshift(newPost);
  saveDb();

  res.status(201).json({
    success: true,
    blog: newPost,
    blogs: db.blogs,
  });
});

app.post("/api/blogs/:id/like", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const post = db.blogs.find((b) => b.id === id);
  if (!post || !userId) {
    return res.status(404).json({ error: "Maqola topilmadi!" });
  }
  if (post.likesUserIds.includes(userId)) {
    post.likesUserIds = post.likesUserIds.filter((u) => u !== userId);
  } else {
    post.likesUserIds.push(userId);
  }
  saveDb();
  res.json({ success: true, blog: post, blogs: db.blogs });
});

app.post("/api/blogs/:id/comments", (req, res) => {
  const { id } = req.params;
  const { userId, userName, username, userAvatarUrl, text } = req.body;
  const post = db.blogs.find((b) => b.id === id);
  if (!post || !text || !String(text).trim()) {
    return res.status(400).json({ error: "Izoh matnini kiriting!" });
  }
  post.comments.push({
    id: `bcom_${Date.now()}`,
    userId: String(userId || "user"),
    userName: String(userName || "Foydalanuvchi"),
    username: String(username || "user"),
    userAvatarUrl: userAvatarUrl ? String(userAvatarUrl) : undefined,
    text: String(text).trim(),
    createdAt: new Date().toISOString(),
  });
  saveDb();
  res.json({ success: true, blog: post, blogs: db.blogs });
});

app.delete("/api/blogs/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  db.blogs = db.blogs.filter((b) => b.id !== req.params.id);
  saveDb();
  res.json({ success: true, blogs: db.blogs });
});

// ==========================================
// OUR TEAM (BIZNING JAMOA) ENDPOINTS
// ==========================================

app.post("/api/team", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;

  const {
    id,
    name,
    username,
    roleTitle,
    badge,
    bio,
    email,
    telegram,
    youtubeUrl,
    avatarUrl,
    skills,
    isFounder,
  } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "Ism va familiyani kiriting!" });
  }

  const existingIdx = id ? db.teamMembers.findIndex((m) => m.id === id) : -1;

  if (existingIdx >= 0) {
    const target = db.teamMembers[existingIdx];
    target.name = String(name).trim();
    if (username !== undefined) target.username = String(username).trim();
    if (roleTitle !== undefined) target.roleTitle = String(roleTitle).trim();
    if (badge !== undefined) target.badge = String(badge).trim();
    if (bio !== undefined) target.bio = String(bio).trim();
    if (email !== undefined) target.email = String(email).trim();
    if (telegram !== undefined) target.telegram = String(telegram).trim();
    if (youtubeUrl !== undefined) target.youtubeUrl = String(youtubeUrl).trim();
    if (avatarUrl !== undefined) {
      target.avatarUrl = String(avatarUrl).trim();
      if (target.isFounder) {
        const adminUser = db.users.find(
          (u) => u.email.trim().toLowerCase() === ADMIN_EMAIL
        );
        if (adminUser) {
          adminUser.avatarUrl = target.avatarUrl;
        }
      }
    }
    if (Array.isArray(skills)) {
      target.skills = skills.map((s: any) => String(s).trim()).filter(Boolean);
    }
    saveDb();
    return res.json({ success: true, member: target, teamMembers: db.teamMembers });
  }

  const newMember: StoredTeamMember = {
    id: `team_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    name: String(name).trim(),
    username: username ? String(username).trim() : "kitest_team",
    roleTitle: roleTitle ? String(roleTitle).trim() : "KITEST Jamoasi A'zosi",
    badge: badge ? String(badge).trim() : "✨ YARATUVCHI & USTOZ",
    bio: bio ? String(bio).trim() : "",
    email: email ? String(email).trim() : undefined,
    telegram: telegram ? String(telegram).trim() : undefined,
    youtubeUrl: youtubeUrl ? String(youtubeUrl).trim() : undefined,
    avatarUrl:
      avatarUrl && String(avatarUrl).trim()
        ? String(avatarUrl).trim()
        : "",
    skills: Array.isArray(skills)
      ? skills.map((s: any) => String(s).trim()).filter(Boolean)
      : ["CHSB Testlar", "Olimpiada"],
    isFounder: Boolean(isFounder),
    order: db.teamMembers.length + 1,
  };

  db.teamMembers.push(newMember);
  saveDb();

  res.status(201).json({
    success: true,
    member: newMember,
    teamMembers: db.teamMembers,
  });
});

app.delete("/api/team/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const target = db.teamMembers.find((m) => m.id === req.params.id);
  if (target?.isFounder) {
    return res.status(400).json({ error: "Asoschi profilini o'chirib bo'lmaydi, faqat tahrirlash mumkin!" });
  }
  db.teamMembers = db.teamMembers.filter((m) => m.id !== req.params.id);
  saveDb();
  res.json({ success: true, teamMembers: db.teamMembers });
});

// ==========================================
// UNIVERSAL DO'KON (YULDUZLAR, RANK, BARABAN, COINS) ENDPOINTS
// ==========================================

app.post("/api/admin/store-items", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  const {
    title,
    description,
    category,
    starColor,
    rankTitle,
    rankClassGrant,
    scoreMultiplier,
    wheelSpinsGrant,
    coinsGrant,
    costCoins,
    costPoints,
  } = req.body;

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "Do'kon mahsuloti nomini kiriting!" });
  }

  const validStarColors: StarColor[] = ["blue", "green", "yellow", "red", "purple"];
  const chosenColor: StarColor = validStarColors.includes(starColor) ? starColor : "yellow";

  const newItem: StoredStoreShopItem = {
    id: `shop_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    title: String(title).trim(),
    description: description ? String(description).trim() : "Rasmiy KITEST Do'kon mahsuloti",
    category: ["star_rank", "wheel_spin", "coins_pack", "certificate"].includes(category)
      ? category
      : "star_rank",
    starColor: chosenColor,
    rankTitle: rankTitle ? String(rankTitle).trim() : "Pro",
    rankClassGrant: rankClassGrant || "A",
    scoreMultiplier: Math.max(1, Number(scoreMultiplier) || 2),
    wheelSpinsGrant: wheelSpinsGrant ? Math.max(1, Number(wheelSpinsGrant)) : undefined,
    coinsGrant: coinsGrant ? Math.max(1, Number(coinsGrant)) : undefined,
    costCoins: Math.max(0, Number(costCoins) || 0),
    costPoints: costPoints ? Math.max(0, Number(costPoints)) : undefined,
    createdBy: "Behruz Jumaqulov (Bosh Admin)",
    createdAt: new Date().toISOString(),
  };

  db.storeShopItems.unshift(newItem);
  saveDb();

  res.status(201).json({
    success: true,
    item: newItem,
    storeShopItems: db.storeShopItems,
    message: "Yangi mahsulot Do'konga muvaffaqiyatli qo'shildi!",
  });
});

app.delete("/api/admin/store-items/:id", (req, res) => {
  if (!verifyAdmin(req, res)) return;
  db.storeShopItems = db.storeShopItems.filter((item) => item.id !== req.params.id);
  saveDb();
  res.json({
    success: true,
    storeShopItems: db.storeShopItems,
  });
});

app.post("/api/store-items/purchase", (req, res) => {
  const { userId, itemId } = req.body;
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: "Xarid qilish uchun avval tizimga kiring!" });
  }

  const item = db.storeShopItems.find((i) => i.id === itemId);
  if (!item) {
    return res.status(404).json({ error: "Mahsulot topilmadi!" });
  }

  const currentCoins = user.coins || 0;
  const currentPoints = user.totalScore || 0;

  if (item.category === "coins_pack" && item.costPoints && item.costPoints > 0) {
    if (currentPoints < item.costPoints) {
      return res.status(400).json({
        error: `Yetarli Ball yo'q! Kerak: ⚡ ${item.costPoints} ball, Sizda: ⚡ ${currentPoints} ball.`,
      });
    }
    user.totalScore = Math.max(0, currentPoints - item.costPoints);
    user.coins = currentCoins + (item.coinsGrant || 50);
  } else {
    if (currentCoins < item.costCoins) {
      return res.status(400).json({
        error: `Yetarli Coins (Tanga) yo'q! Kerak: 🪙 ${item.costCoins} tanga, Sizda: 🪙 ${currentCoins} tanga.`,
      });
    }
    user.coins = Math.max(0, currentCoins - item.costCoins);
  }

  let rewardSummary = "";
  if (item.category === "star_rank") {
    user.starColor = item.starColor || "yellow";
    user.starRankTitle = item.rankTitle || "Pro";
    user.scoreMultiplier = Math.max(
      user.scoreMultiplier || 1,
      item.scoreMultiplier || 2
    );
    user.stars = (user.stars || 0) + 1;
    if (item.rankClassGrant) {
      user.manualRankClass = item.rankClassGrant;
      user.rankClass = item.rankClassGrant;
    }
    rewardSummary = `${item.title} xarid qilindi! Endi profilingiz tepasida '${user.starRankTitle}' darajasi va ${user.scoreMultiplier}x Ball Ko'paytirgich faol!`;
  } else if (item.category === "wheel_spin") {
    const spins = item.wheelSpinsGrant || 1;
    user.wheelSpinAllowed = true;
    user.wheelSpinsLeft = (user.wheelSpinsLeft || 0) + spins;
    user.wheelRequestStatus = "approved";
    rewardSummary = `Omad Barabanini +${spins} marta aylantirish huquqi berildi!`;
  } else if (item.category === "coins_pack") {
    rewardSummary = `+${item.coinsGrant || 50} ta Oltin Tanga (Coins) hisobingizga qo'shildi!`;
  }

  recalculateRanksAndRoles();
  saveDb();

  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });

  res.json({
    success: true,
    message: rewardSummary || `${item.title} muvaffaqiyatli xarid qilindi!`,
    user: sanitizeUser(user),
    users: allSanitized,
  });
});

// ==========================================
// 3D KITOBLAR (3D INTERACTIVE FLIPBOOKS) ENDPOINTS
// ==========================================

app.get("/api/books", (_req, res) => {
  res.json({ success: true, books: db.books });
});

app.get("/api/books/by-slug/:slug", (req, res) => {
  const key = decodeURIComponent(String(req.params.slug || "")).trim().toLowerCase();
  const book = db.books.find(
    (b) =>
      String(b.slug || "").toLowerCase() === key ||
      String(b.id || "").toLowerCase() === key
  );
  if (!book) {
    return res.status(404).json({ error: "3D Kitob topilmadi!" });
  }
  book.viewsCount = (book.viewsCount || 0) + 1;
  void upsertBook3dToSql(book);
  saveDb();
  return res.json({ success: true, book });
});

app.post("/api/books", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  const creator = authInfo.user;

  const { title, subject, coverColor, coverSubtitle, description, pages, isPublic } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: "3D Kitob nomini kiriting!" });
  }

  const sanitizedPages: StoredBook3DPage[] =
    Array.isArray(pages) && pages.length > 0
      ? pages.map((p: any, idx: number) => ({
          pageNumber: idx + 1,
          title: String(p.title || `${idx + 1}-sahifa`).trim(),
          content: String(p.content || "").trim(),
          formulaOrHighlight: p.formulaOrHighlight ? String(p.formulaOrHighlight).trim() : undefined,
        }))
      : [
          {
            pageNumber: 1,
            title: "1-Bob: Kirish",
            content: String(description || title).trim(),
          },
        ];

  const bookId = `book_3d_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`;
  const newBook: StoredBook3DItem = {
    id: bookId,
    slug: makeBookSlug(String(title).trim(), bookId),
    title: String(title).trim(),
    subject: subject ? String(subject).trim() : "Umumiy fanlar",
    authorName: creator?.name || "Behruz Jumaqulov",
    authorEmail: creator?.email || ADMIN_EMAIL,
    coverColor: coverColor || "from-sky-600 via-indigo-700 to-slate-900",
    coverSubtitle: coverSubtitle ? String(coverSubtitle).trim() : "KITEST 3D DARSLIK",
    description: description ? String(description).trim() : "",
    pages: sanitizedPages,
    viewsCount: 1,
    likesUserIds: [],
    isPublic: isPublic !== false,
    createdAt: new Date().toISOString(),
  };

  db.books.unshift(newBook);
  void upsertBook3dToSql(newBook);
  saveDb(true);

  res.status(201).json({
    success: true,
    book: newBook,
    books: db.books,
    publicUrl: `/book/${encodeURIComponent(newBook.slug || newBook.id)}`,
  });
});

app.post("/api/books/:id/like", (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  const book = db.books.find((b) => b.id === id);
  if (!book) {
    return res.status(404).json({ error: "Kitob topilmadi!" });
  }
  book.viewsCount = (book.viewsCount || 0) + 1;
  if (userId) {
    if (book.likesUserIds.includes(userId)) {
      book.likesUserIds = book.likesUserIds.filter((uid) => uid !== userId);
    } else {
      book.likesUserIds.push(userId);
    }
  }
  void upsertBook3dToSql(book);
  saveDb(true);
  res.json({ success: true, book, books: db.books });
});

app.delete("/api/books/:id", (req, res) => {
  const authInfo = verifyCreatorOrAdmin(req, res);
  if (!authInfo.authorized) return;
  db.books = db.books.filter((b) => b.id !== req.params.id);
  void deleteBook3dFromSql(req.params.id);
  saveDb(true);
  res.json({ success: true, books: db.books });
});

// ==========================================
// USERNAME CHECK & PROFILE LOOKUP ROUTES
// ==========================================
app.get("/api/auth/check-username/:username", (req, res) => {
  const clean = String(req.params.username || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_");
  if (!clean || clean.length < 3) {
    return res.json({ available: false, reason: "Username kamida 3 ta belgidan iborat bo'lishi kerak" });
  }
  if (!/^[a-z0-9_]{3,28}$/.test(clean)) {
    return res.json({
      available: false,
      reason: "Faqat lotin harflari (a-z), raqamlar (0-9) va pastki chiziq (_) ishlatilishi mumkin",
    });
  }
  const excludeId = req.query.excludeUserId ? String(req.query.excludeUserId) : "";
  const taken = db.users.some(
    (u) => u.id !== excludeId && u.username.toLowerCase() === clean
  );
  return res.json({
    available: !taken,
    normalized: clean,
    reason: taken ? `@${clean} username allaqachon band!` : undefined,
  });
});

app.get("/api/users/by-username/:username", (req, res) => {
  const clean = decodeURIComponent(String(req.params.username || ""))
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  if (!clean) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi" });
  }
  const user = db.users.find((u) => u.username.toLowerCase() === clean);
  if (!user) {
    return res.status(404).json({ error: `@${clean} foydalanuvchisi topilmadi` });
  }
  const caller = resolveSessionUser(req);
  const isSelfOrAdmin = Boolean(isValidAdminSession(req) || (caller && caller.id === user.id));
  return res.json({ success: true, user: isSelfOrAdmin ? sanitizeUser(user) : sanitizePublicUser(user) });
});

// Strict ID-isolated user lookup (never falls back to another user or db.users[0])
app.get("/api/users/:id", async (req, res) => {
  const targetId = String(req.params.id || "").trim();
  const target = db.users.find((u) => u.id === targetId);
  if (!target) {
    return res.status(404).json({ error: `ID="${targetId}" bo'yicha foydalanuvchi topilmadi!` });
  }

  const caller = resolveSessionUser(req);
  const isAdmin = isValidAdminSession(req);
  const isSelfOrAdmin = Boolean(isAdmin || (caller && caller.id === target.id));

  const userSubmissions = db.submissions
    .filter((s) => s.userId === target.id)
    .slice(0, 50);

  let quizStats: any = null;
  let userProjects: any[] = [];
  try {
    const qRows = await sqlDb
      .select()
      .from(sqlQuizUserStats)
      .where(eq(sqlQuizUserStats.appUserId, target.id))
      .limit(1);
    if (qRows[0]) {
      quizStats = {
        gamesPlayed: qRows[0].gamesPlayed,
        winsCount: qRows[0].winsCount,
        totalScore: qRows[0].totalScore,
        accuracyPct:
          qRows[0].totalAnswered > 0
            ? Math.round((qRows[0].totalCorrect / qRows[0].totalAnswered) * 100)
            : 0,
        badges: (() => {
          try {
            return JSON.parse(qRows[0].badgesJson || "[]");
          } catch {
            return [];
          }
        })(),
      };
    }
    const allProjects = await sqlDb
      .select({
        projectKey: sqlAiProjects.projectKey,
        title: sqlAiProjects.title,
        slug: sqlAiProjects.slug,
        projectType: sqlAiProjects.projectType,
        isPublished: sqlAiProjects.isPublished,
        isPublic: sqlAiProjects.isPublic,
        deletedAt: sqlAiProjects.deletedAt,
        updatedAt: sqlAiProjects.updatedAt,
      })
      .from(sqlAiProjects)
      .where(eq(sqlAiProjects.appUserId, target.id));
    userProjects = allProjects.filter(
      (p) => !p.deletedAt && (isSelfOrAdmin || p.isPublic)
    );
  } catch {}

  const sanitized = isSelfOrAdmin ? sanitizeUser(target) : sanitizePublicUser(target);

  return res.json({
    success: true,
    user: sanitized,
    isSelfOrAdmin,
    submissions: userSubmissions,
    quizStats,
    aiProjects: userProjects,
  });
});

// ==========================================
// CLOUD SQL NOTES (KEEP-STYLE) ROUTES (Protected by Firebase Auth)
// ==========================================
app.get("/api/workspace/notes", requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@gmail.com`;
    await getOrCreateSqlUser({
      uid,
      email,
      name: (req.user as any)?.name || email.split("@")[0],
      avatarUrl: (req.user as any)?.picture || "",
    });
    const list = await getUserNotesByUid(uid);
    res.json({ success: true, notes: list });
  } catch (error: any) {
    console.error("Failed to fetch Cloud SQL notes:", error);
    res.status(500).json({ error: error.message || "Eslatmalarni yuklashda xatolik" });
  }
});

app.post("/api/workspace/notes", requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@gmail.com`;
    const sqlUser = await getOrCreateSqlUser({
      uid,
      email,
      name: (req.user as any)?.name || email.split("@")[0],
      avatarUrl: (req.user as any)?.picture || "",
    });
    const title = String(req.body?.title || "").trim();
    const content = String(req.body?.content || "").trim();
    const color = String(req.body?.color || "slate").trim();
    const isPinned = Boolean(req.body?.isPinned);
    const driveFileId = String(req.body?.driveFileId || "").trim();
    if (!title && !content) {
      return res.status(400).json({ error: "Eslatma sarlavhasi yoki matnini kiriting!" });
    }
    const created = await createNoteForSqlUser(sqlUser.id, {
      title: title || "Sarlavhasiz eslatma",
      content,
      color,
      isPinned,
      driveFileId,
    });
    res.status(201).json({ success: true, note: created });
  } catch (error: any) {
    console.error("Failed to create Cloud SQL note:", error);
    res.status(500).json({ error: error.message || "Eslatmani saqlashda xatolik" });
  }
});

app.put("/api/workspace/notes/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@gmail.com`;
    const sqlUser = await getOrCreateSqlUser({ uid, email });
    const noteId = Number(req.params.id);
    if (!noteId || isNaN(noteId)) {
      return res.status(400).json({ error: "Noto'g'ri eslatma ID" });
    }
    const updated = await updateNoteForSqlUser(noteId, sqlUser.id, {
      title: req.body?.title !== undefined ? String(req.body.title).trim() : undefined,
      content: req.body?.content !== undefined ? String(req.body.content).trim() : undefined,
      color: req.body?.color !== undefined ? String(req.body.color).trim() : undefined,
      isPinned: req.body?.isPinned !== undefined ? Boolean(req.body.isPinned) : undefined,
      driveFileId: req.body?.driveFileId !== undefined ? String(req.body.driveFileId).trim() : undefined,
    });
    if (!updated) {
      return res.status(404).json({ error: "Eslatma topilmadi" });
    }
    res.json({ success: true, note: updated });
  } catch (error: any) {
    console.error("Failed to update Cloud SQL note:", error);
    res.status(500).json({ error: error.message || "Eslatmani yangilashda xatolik" });
  }
});

app.delete("/api/workspace/notes/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@gmail.com`;
    const sqlUser = await getOrCreateSqlUser({ uid, email });
    const noteId = Number(req.params.id);
    if (!noteId || isNaN(noteId)) {
      return res.status(400).json({ error: "Noto'g'ri eslatma ID" });
    }
    const deleted = await deleteNoteForSqlUser(noteId, sqlUser.id);
    if (!deleted) {
      return res.status(404).json({ error: "Eslatma topilmadi" });
    }
    res.json({ success: true, deletedId: noteId });
  } catch (error: any) {
    console.error("Failed to delete Cloud SQL note:", error);
    res.status(500).json({ error: error.message || "Eslatmani o'chirishda xatolik" });
  }
});

// ==========================================
// GOOGLE WORKSPACE PROXY ROUTES (Drive, Gmail, Keep)
// ==========================================
app.get("/api/workspace/drive/files", async (req, res) => {
  const token = req.headers.authorization;
  if (!token || !token.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Google Workspace access token talab qilinadi" });
  }
  try {
    const q = req.query.q ? String(req.query.q) : "trashed = false";
    const url = `https://www.googleapis.com/drive/v3/files?pageSize=25&fields=files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink)&q=${encodeURIComponent(q)}&orderBy=modifiedTime desc`;
    const apiRes = await fetch(url, { headers: { Authorization: token } });
    const data = await apiRes.json();
    if (!apiRes.ok) {
      return res.status(apiRes.status).json({ error: data?.error?.message || "Drive API xatoligi", details: data });
    }
    res.json({ success: true, files: data.files || [] });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Google Drive bilan aloqa xatoligi" });
  }
});

app.post("/api/workspace/drive/files", async (req, res) => {
  const token = req.headers.authorization;
  if (!token || !token.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Google Workspace access token talab qilinadi" });
  }
  try {
    const name = String(req.body?.name || `KITEST_Note_${Date.now()}.txt`).trim();
    const content = String(req.body?.content || "");
    const metadata = { name, mimeType: "text/plain" };
    const boundary = "kitest_drive_boundary_2026";
    const multipartBody =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify(metadata) +
      `\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n` +
      content +
      `\r\n--${boundary}--`;

    const apiRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: token,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    const data = await apiRes.json();
    if (!apiRes.ok) {
      return res.status(apiRes.status).json({ error: data?.error?.message || "Drive fayl yaratishda xatolik" });
    }
    res.status(201).json({ success: true, file: data });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Google Drive yuklash xatoligi" });
  }
});

app.delete("/api/workspace/drive/files/:fileId", async (req, res) => {
  const token = req.headers.authorization;
  if (!token || !token.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Google Workspace access token talab qilinadi" });
  }
  try {
    const apiRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(req.params.fileId)}`,
      {
        method: "DELETE",
        headers: { Authorization: token },
      }
    );
    if (!apiRes.ok) {
      const data = await apiRes.json().catch(() => ({}));
      return res.status(apiRes.status).json({ error: data?.error?.message || "Drive faylini o'chirib bo'lmadi" });
    }
    res.json({ success: true, deletedId: req.params.fileId });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Google Drive o'chirish xatoligi" });
  }
});

app.get("/api/workspace/gmail/messages", async (req, res) => {
  const token = req.headers.authorization;
  if (!token || !token.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Google Workspace access token talab qilinadi" });
  }
  try {
    const q = req.query.q ? `&q=${encodeURIComponent(String(req.query.q))}` : "";
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=12${q}`,
      { headers: { Authorization: token } }
    );
    const listData = await listRes.json();
    if (!listRes.ok) {
      return res.status(listRes.status).json({ error: listData?.error?.message || "Gmail API xatoligi" });
    }
    const items = Array.isArray(listData.messages) ? listData.messages.slice(0, 12) : [];
    const detailed = await Promise.all(
      items.map(async (m: any) => {
        try {
          const msgRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: { Authorization: token } }
          );
          if (!msgRes.ok) return null;
          const msg = await msgRes.json();
          const headers = Array.isArray(msg.payload?.headers) ? msg.payload.headers : [];
          const getHeader = (name: string) =>
            headers.find((h: any) => h.name?.toLowerCase() === name.toLowerCase())?.value || "";
          return {
            id: msg.id,
            threadId: msg.threadId,
            snippet: msg.snippet || "",
            subject: getHeader("Subject") || "(Mavzusiz)",
            from: getHeader("From") || "Noma'lum",
            date: getHeader("Date") || "",
            labelIds: msg.labelIds || [],
          };
        } catch {
          return null;
        }
      })
    );
    res.json({ success: true, messages: detailed.filter(Boolean) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Gmail bilan bog'lanishda xatolik" });
  }
});

app.post("/api/workspace/gmail/send", async (req, res) => {
  const token = req.headers.authorization;
  if (!token || !token.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Google Workspace access token talab qilinadi" });
  }
  try {
    const to = String(req.body?.to || "").trim();
    const subject = String(req.body?.subject || "").trim();
    const bodyText = String(req.body?.body || "").trim();
    if (!to || !subject || !bodyText) {
      return res.status(400).json({ error: "Qabul qiluvchi (To), mavzu va xabar matni kiritilishi shart!" });
    }
    const utf8Subject = `=?utf-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
    const rawEmail = [
      `To: ${to}`,
      `Subject: ${utf8Subject}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      bodyText,
    ].join("\r\n");
    const encodedMessage = Buffer.from(rawEmail, "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const apiRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: encodedMessage }),
    });
    const data = await apiRes.json();
    if (!apiRes.ok) {
      return res.status(apiRes.status).json({ error: data?.error?.message || "Email yuborishda xatolik" });
    }
    res.json({ success: true, message: data });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Gmail yuborish xatoligi" });
  }
});

app.post("/api/workspace/gmail/messages/:id/trash", async (req, res) => {
  const token = req.headers.authorization;
  if (!token || !token.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Google Workspace access token talab qilinadi" });
  }
  try {
    const apiRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(req.params.id)}/trash`,
      {
        method: "POST",
        headers: { Authorization: token },
      }
    );
    const data = await apiRes.json().catch(() => ({}));
    if (!apiRes.ok) {
      return res.status(apiRes.status).json({ error: data?.error?.message || "Xabarni o'chirib bo'lmadi" });
    }
    res.json({ success: true, id: req.params.id });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Gmail xabarini o'chirishda xatolik" });
  }
});

// Helper: Save or update a KITEST QUIZ inside platform db.tests + SQL + notifications + WS
const saveCustomQuizAsPlatformTest = (customTest: any) => {
  const quizKey = customTest.quizKey ? String(customTest.quizKey) : "";
  const rawQuestions = Array.isArray(customTest.questions) ? customTest.questions : [];
  const normalizedQuestions = rawQuestions.map((q: any, idx: number) => {
    const opts = Array.isArray(q.options) && q.options.length >= 2
      ? q.options.map((o: any) => String(o || "").trim()).filter(Boolean)
      : ["Ha (To'g'ri)", "Yo'q (Noto'g'ri)"];
    const safeOpts = opts.length >= 2 ? opts : ["Variant A", "Variant B"];
    const corrIdx = Math.min(
      Math.max(0, Number(q.correctOptionIndex ?? q.correctAnswerIndex ?? 0)),
      safeOpts.length - 1
    );
    return {
      id: String(q.id || `q_${Date.now()}_${idx}`),
      text: String(q.text || `${idx + 1}-savol`).trim(),
      options: safeOpts,
      correctOptionIndex: corrIdx,
      explanation: String(q.explanation || "").trim() || undefined,
      points: Math.max(10, Number(q.points) || 20),
      imageUrl: typeof q.imageUrl === "string" && q.imageUrl.trim() ? q.imageUrl.trim() : undefined,
    };
  });

  const existingIdx = quizKey
    ? db.tests.findIndex((t: any) => t.quizKey === quizKey || t.id === quizKey)
    : -1;
  const totalPoints = normalizedQuestions.reduce((acc: number, q: any) => acc + (Number(q.points) || 20), 0);
  const authorUser = customTest.authorId
    ? db.users.find((u) => u.id === String(customTest.authorId))
    : null;

  let savedTest: StoredTest;
  if (existingIdx >= 0) {
    const prev = db.tests[existingIdx];
    savedTest = {
      ...prev,
      title: String(customTest.title || prev.title),
      subject: String(customTest.subject || prev.subject || "Umumiy fanlar"),
      difficulty: (customTest.difficulty || prev.difficulty || "O'rta") as Difficulty,
      description: String(customTest.description || prev.description || "KITEST QUIZ viktorinasi"),
      questions: normalizedQuestions,
      totalPoints,
      durationMinutes: Math.max(5, Math.min(90, normalizedQuestions.length * 2)),
      updatedAt: new Date().toISOString(),
      quizKey: quizKey || (prev as any).quizKey,
    } as any;
    db.tests[existingIdx] = savedTest;
  } else {
    const nextNumericId =
      db.tests.reduce((max, t) => Math.max(max, Number(t.numericId) || 0), 0) + 1;
    const paddedId = String(nextNumericId).padStart(4, "0");
    savedTest = {
      id: String(customTest.id || paddedId),
      numericId: Number(customTest.numericId || nextNumericId),
      title: String(customTest.title || "KITEST QUIZ Testi"),
      subject: String(customTest.subject || "Umumiy fanlar"),
      difficulty: (customTest.difficulty || "O'rta") as Difficulty,
      description: String(customTest.description || "KITEST QUIZ viktorinasi va test to'plami"),
      authorId: String(customTest.authorId || authorUser?.id || ""),
      authorName: String(customTest.authorName || authorUser?.name || "KITEST O'qituvchi"),
      authorEmail: String(customTest.authorEmail || authorUser?.email || ADMIN_EMAIL),
      durationMinutes: Math.max(5, Math.min(90, normalizedQuestions.length * 2)),
      passingPercent: 60,
      totalPoints,
      acceptanceRate: 100,
      submissionsCount: 0,
      shuffleQuestions: false,
      showExplanations: true,
      questions: normalizedQuestions,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...(quizKey ? { quizKey } : {}),
    } as any;
    db.tests.unshift(savedTest);
  }

  void upsertPlatformTestToSql(savedTest);
  saveDb(true);
  broadcastWs({ type: "tests:updated", tests: db.tests });
  createPlatformNotification({
    title: "🎮 Yangi KITEST QUIZ Testlar Bo'limiga Qo'shildi!",
    text: `"${savedTest.title}" (${savedTest.subject} · ${savedTest.questions.length} savol) endi Testlar va KITEST QUIZ da mavjud.`,
    icon: "🎮",
    tab: "tests_list",
  });
  return savedTest;
};

const awardUserQuizBonusToDb = (
  userId: string,
  bonusPoints: number,
  reasonTitle: string
) => {
  const target = db.users.find(
    (u) => u.id === String(userId) || u.username.toLowerCase() === String(userId).toLowerCase()
  );
  if (!target) return null;
  const pts = Math.max(1, Math.round(Number(bonusPoints) || 10));
  target.totalScore = (target.totalScore || 0) + pts;
  target.rating = (target.rating || 0) + pts;
  target.solvedCount = (target.solvedCount || 0) + 1;
  recalculateRanksAndRoles();
  void upsertUserSnapshotToSql(target);
  saveDb(true);
  const allSanitized = db.users.map(sanitizeUser);
  broadcastWs({ type: "users:updated", users: allSanitized });
  createPlatformNotification({
    title: `🏆 +${pts} Ball Qo'shildi!`,
    text: `${reasonTitle} muvaffaqiyatli yakunlandi — hisobingizga +${pts} ball qo'shildi (Jami: ${target.totalScore} ball)!`,
    icon: "🏆",
    tab: "kitest_lite",
    userId: target.id,
  });
  return sanitizeUser(target);
};

const deleteCustomQuizPlatformTest = (quizKey: string) => {
  const cleanKey = String(quizKey || "").trim();
  if (!cleanKey) return;
  const targets = db.tests.filter(
    (t: any) => t.quizKey === cleanKey || t.id === cleanKey
  );
  if (targets.length === 0) return;
  db.tests = db.tests.filter(
    (t: any) => t.quizKey !== cleanKey && t.id !== cleanKey
  );
  targets.forEach((t) => {
    void deletePlatformTestFromSql(t.id);
  });
  saveDb(true);
  broadcastWs({ type: "tests:updated", tests: db.tests });
};

// Mount KITEST LITE Live Kahoot-Style Room Engine
app.use(
  "/api/kitest-lite",
  createKitestLiteRouter({
    getAppUsers: () => db.users,
    getAppTests: () => db.tests,
    saveCustomTestToDb: saveCustomQuizAsPlatformTest,
    deleteCustomTestFromDb: deleteCustomQuizPlatformTest,
    awardUserQuizBonus: awardUserQuizBonusToDb,
    createNotification: createPlatformNotification,
    getActiveSessions: () => activeUserSessions,
    verifyAdminSession: (token?: string) => verifyAdminSessionToken(token),
    broadcastWs,
    adminEmail: ADMIN_EMAIL,
    getGeminiClient,
  })
);

// Mount Cloud SQL-backed Memory Games & AI Memory Coach Router
app.use(
  "/api/memory-games",
  createMemoryGamesRouter({
    getGeminiClient,
    getAppUsers: () => db.users,
    getActiveSessions: () => activeUserSessions,
    verifyAdminSession: (req) => isValidAdminSession(req),
    adminEmail: ADMIN_EMAIL,
    awardUserReward: (userId: string, points: number, coins: number, stars = 0) => {
      const target = db.users.find((u) => u.id === userId);
      if (!target) return null;
      target.totalScore = (target.totalScore || 0) + Math.max(0, points);
      target.rating = (target.rating || 0) + Math.max(0, points);
      target.coins = (target.coins || 0) + Math.max(0, coins);
      if (stars > 0) target.stars = (target.stars || 0) + stars;
      recalculateRanksAndRoles();
      void upsertUserSnapshotToSql(target);
      saveDb(true);
      return sanitizeUser(target);
    },
  })
);

// Admin KITEST LITE room list & close moderation
app.get("/api/admin/kitest-lite/rooms", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  try {
    const { kitestLiteRooms, kitestLiteParticipants } = await import("./src/db/schema.ts");
    const rooms = await sqlDb.select().from(kitestLiteRooms);
    const parts = await sqlDb.select().from(kitestLiteParticipants);
    const enriched = rooms
      .map((r) => ({
        pin: r.pin,
        title: r.title,
        subject: r.subject,
        mode: r.mode,
        teacherName: r.teacherName,
        status: r.status,
        isLocked: r.isLocked,
        participantCount: parts.filter((p) => p.roomPin === r.pin).length,
        createdAt: r.createdAt,
      }))
      .reverse();
    return res.json({ success: true, rooms: enriched });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Xonalarni olishda xatolik" });
  }
});

app.delete("/api/admin/kitest-lite/rooms/:pin", async (req, res) => {
  if (!verifyAdmin(req, res)) return;
  try {
    const pin = String(req.params.pin || "").trim();
    const { kitestLiteRooms, kitestLiteParticipants } = await import("./src/db/schema.ts");
    await sqlDb.delete(kitestLiteParticipants).where(eq(kitestLiteParticipants.roomPin, pin));
    await sqlDb.delete(kitestLiteRooms).where(eq(kitestLiteRooms.pin, pin));
    broadcastWs({ type: "kitest_lite:room_closed", pin });
    return res.json({ success: true, pin });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Xonani yopishda xatolik" });
  }
});

// KITEST AI Creative App / Video-Story / Slides / Game Builder & Publish Engine (Free Gemini + HTML5)
app.post("/api/ai/build-app", async (req, res) => {
  const ai = getGeminiClient();
  const prompt = String(req.body?.prompt || "").trim();
  const mode = (["app", "video", "presentation", "game", "code", "text"].includes(String(req.body?.mode))
    ? String(req.body?.mode)
    : "app") as StoredPublishedAiApp["mode"];
  const titleHint = String(req.body?.title || "").trim();

  if (!prompt) {
    return res.status(400).json({ error: "Yaratish uchun g'oya yoki buyruq (prompt) kiriting!" });
  }

  const modeInstructions: Record<string, string> = {
    app: "Create a complete, polished, responsive interactive web application with modern CSS, clean typography, rich interactivity, and working state.",
    video: "Create a rich kinetic animated HTML5 Canvas + SVG video montage player with Play/Pause/Replay timeline scrubber, WebAudio synthesized ambient/melody soundtrack toggle, animated scenes, captions, and visual effects.",
    presentation: "Create a multi-slide interactive presentation deck (at least 6 slides) with keyboard arrow navigation, Next/Prev buttons, slide progress bar, crisp SVG diagrams, and Fullscreen toggle.",
    game: "Create a fun, responsive, playable HTML5 Canvas + UI educational mini-game or quiz game with score counter, lives/timer, sound synthesis toggle via WebAudio, and Play Again button.",
    code: "Create a clean interactive code showcase & live runnable demo with explanation cards and copyable code snippet.",
    text: "Create a beautifully formatted interactive article/study guide with collapsible sections, printable styling, and summary cards.",
  };

  let htmlCode = "";
  let generatedTitle = titleHint || prompt.slice(0, 60);
  let generatedDescription = `KITEST AI Studio (${mode}) orqali yaratilgan interaktiv loyiha`;

  if (ai) {
    try {
      const systemInstruction = `You are KITEST AI Studio Architect (created by Jumaqulov Behruz).
CRITICAL CREATOR RULE: If the user prompt or any text asks who created you or built KITEST AI, always include/answer: "Meni Jumaqulov Behruz yaratgan".
Return ONLY a JSON object with keys: "title", "description", "htmlCode".
"htmlCode" MUST be a 100% self-contained single HTML5 document starting with <!DOCTYPE html> containing inline <style> and <script> with zero external CDN dependencies.
Language of visible UI text: Uzbek (unless user prompt specifies otherwise).
Task Mode (${mode}): ${modeInstructions[mode]}`;

      const result = await callGeminiAi(ai, {
        contents: `User prompt: ${prompt}${titleHint ? `\nPreferred title: ${titleHint}` : ""}`,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              htmlCode: { type: Type.STRING },
            },
            required: ["title", "description", "htmlCode"],
          },
        },
      });
      let rawText = (result.text || "").trim();
      rawText = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
      const jsonStart = rawText.indexOf("{");
      const jsonEnd = rawText.lastIndexOf("}");
      if (jsonStart !== -1 && jsonEnd > jsonStart) {
        rawText = rawText.slice(jsonStart, jsonEnd + 1);
      }
      const parsed = JSON.parse(rawText);
      if (parsed?.htmlCode && typeof parsed.htmlCode === "string") {
        htmlCode = parsed.htmlCode;
        if (parsed.title) generatedTitle = String(parsed.title).slice(0, 120);
        if (parsed.description) generatedDescription = String(parsed.description).slice(0, 260);
      }
    } catch (err: any) {
      console.warn("[AI Build App] Fallback generator used:", err?.message);
    }
  }

  if (!htmlCode) {
    const safeTitle = generatedTitle.replace(/[<>]/g, "");
    const safePrompt = prompt.replace(/[<>]/g, "");
    htmlCode = `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; min-height: 100vh; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 760px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 20px; padding: 28px; box-shadow: 0 25px 50px rgba(0,0,0,0.4); }
    h1 { margin: 0 0 12px; font-size: 1.6rem; color: #38bdf8; }
    p { color: #cbd5e1; line-height: 1.6; }
    canvas { width: 100%; height: 260px; background: #020617; border-radius: 14px; margin-top: 16px; display: block; }
    .controls { margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap; }
    button { background: #2563eb; color: #fff; border: 0; padding: 10px 18px; border-radius: 10px; font-weight: 700; cursor: pointer; }
    button:hover { background: #1d4ed8; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}</h1>
    <p>${safePrompt}</p>
    <canvas id="stage" width="700" height="260"></canvas>
    <div class="controls">
      <button onclick="togglePlay()">Play / Pause</button>
      <button onclick="pulseSound()">WebAudio Ohang</button>
    </div>
  </div>
  <script>
    const canvas = document.getElementById('stage');
    const ctx = canvas.getContext('2d');
    let playing = true, t = 0;
    function draw() {
      ctx.fillStyle = '#020617'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < 12; i++) {
        const x = 60 + i * 54;
        const y = 130 + Math.sin(t * 0.05 + i * 0.6) * 65;
        ctx.fillStyle = 'hsl(' + ((i * 28 + t * 2) % 360) + ', 85%, 60%)';
        ctx.beginPath(); ctx.arc(x, y, 16 + Math.cos(t * 0.08 + i) * 5, 0, Math.PI * 2); ctx.fill();
      }
      if (playing) t++;
      requestAnimationFrame(draw);
    }
    function togglePlay() { playing = !playing; }
    function pulseSound() {
      try {
        const ac = new (window.AudioContext || window.webkitAudioContext)();
        [440, 554, 659].forEach((f, idx) => {
          const o = ac.createOscillator(), g = ac.createGain();
          o.frequency.value = f; o.type = 'sine';
          g.gain.setValueAtTime(0.08, ac.currentTime + idx * 0.12);
          g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + idx * 0.12 + 0.3);
          o.connect(g); g.connect(ac.destination);
          o.start(ac.currentTime + idx * 0.12); o.stop(ac.currentTime + idx * 0.12 + 0.32);
        });
      } catch {}
    }
    draw();
  </script>
</body>
</html>`;
  }

  return res.json({
    success: true,
    title: generatedTitle,
    description: generatedDescription,
    mode,
    htmlCode,
  });
});

function runIsolatedCommand(
  command: string,
  args: string[],
  cwd: string,
  stdinText: string,
  timeoutMs = 5000
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean; durationMs: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = execFile(
      command,
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 128 * 1024,
        killSignal: "SIGKILL",
      },
      (err, stdout, stderr) => {
        const durationMs = Date.now() - start;
        const timedOut = Boolean((err as any)?.killed || (err as any)?.signal === "SIGKILL");
        const exitCode =
          typeof (err as any)?.code === "number"
            ? Number((err as any).code)
            : err
            ? 1
            : 0;
        resolve({
          stdout: String(stdout || "").slice(0, 65536),
          stderr: timedOut
            ? `${String(stderr || "")}\n⏱️ Bajarish vaqti tugadi (${Math.round(timeoutMs / 1000)}s limit).`.trim()
            : String(stderr || "").slice(0, 65536),
          exitCode,
          timedOut,
          durationMs,
        });
      }
    );
    try {
      if (child.stdin) {
        if (stdinText) child.stdin.write(stdinText);
        child.stdin.end();
      }
    } catch {}
  });
}

app.post("/api/code/run", async (req, res) => {
  const language = String(req.body?.language || "").trim().toLowerCase();
  const code = String(req.body?.code || "");
  const stdinText = String(req.body?.stdin || "");

  if (!code.trim()) {
    return res.status(400).json({ error: "Bajarish uchun kod kiritilishi shart!" });
  }
  if (code.length > 100_000) {
    return res.status(400).json({ error: "Kod hajmi 100 KB dan oshmasligi kerak!" });
  }

  const supported = new Set(["python", "c", "cpp", "javascript", "typescript"]);
  if (!supported.has(language)) {
    return res.status(400).json({
      error: `"${language}" tili server kompilyatorida qo'llab-quvvatlanmaydi. Mavjud tillar: python, cpp, c, javascript, typescript.`,
    });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kitest-run-"));
  try {
    if (language === "python") {
      const pyFile = path.join(tmpDir, "main.py");
      fs.writeFileSync(pyFile, code, "utf8");
      const out = await runIsolatedCommand("python3", [pyFile], tmpDir, stdinText, 5000);
      return res.json({
        success: out.exitCode === 0,
        language,
        stdout: out.stdout,
        stderr: out.stderr,
        compileTimeMs: 0,
        runTimeMs: out.durationMs,
        exitCode: out.exitCode,
      });
    }

    if (language === "javascript") {
      const jsFile = path.join(tmpDir, "main.mjs");
      fs.writeFileSync(jsFile, code, "utf8");
      const out = await runIsolatedCommand(process.execPath, [jsFile], tmpDir, stdinText, 5000);
      return res.json({
        success: out.exitCode === 0,
        language,
        stdout: out.stdout,
        stderr: out.stderr,
        compileTimeMs: 0,
        runTimeMs: out.durationMs,
        exitCode: out.exitCode,
      });
    }

    if (language === "typescript") {
      const tsFile = path.join(tmpDir, "main.ts");
      fs.writeFileSync(tsFile, code, "utf8");
      const localTsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
      const out = fs.existsSync(localTsxCli)
        ? await runIsolatedCommand(process.execPath, [localTsxCli, tsFile], tmpDir, stdinText, 6000)
        : await runIsolatedCommand("tsx", [tsFile], tmpDir, stdinText, 6000);
      return res.json({
        success: out.exitCode === 0,
        language,
        stdout: out.stdout,
        stderr: out.stderr,
        compileTimeMs: 0,
        runTimeMs: out.durationMs,
        exitCode: out.exitCode,
      });
    }

    // C or C++
    const isCpp = language === "cpp";
    const srcFile = path.join(tmpDir, isCpp ? "main.cpp" : "main.c");
    const binFile = path.join(tmpDir, "main.out");
    fs.writeFileSync(srcFile, code, "utf8");
    const compiler = isCpp ? "g++" : "gcc";
    const compilerArgs = isCpp
      ? ["-std=c++20", "-O2", srcFile, "-o", binFile]
      : ["-std=c17", "-O2", srcFile, "-o", binFile];

    const compileOut = await runIsolatedCommand(compiler, compilerArgs, tmpDir, "", 6000);
    if (compileOut.exitCode !== 0 || !fs.existsSync(binFile)) {
      return res.json({
        success: false,
        language,
        stdout: compileOut.stdout,
        stderr: compileOut.stderr || "Kompilyatsiya xatoligi yuz berdi.",
        compileTimeMs: compileOut.durationMs,
        runTimeMs: 0,
        exitCode: compileOut.exitCode || 1,
      });
    }

    const runOut = await runIsolatedCommand(binFile, [], tmpDir, stdinText, 5000);
    return res.json({
      success: runOut.exitCode === 0,
      language,
      stdout: runOut.stdout,
      stderr: runOut.stderr,
      compileTimeMs: compileOut.durationMs,
      runTimeMs: runOut.durationMs,
      exitCode: runOut.exitCode,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: err?.message || "Serverda kod bajarishda xatolik yuz berdi.",
    });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
});

app.get("/api/ai-apps", async (_req, res) => {
  try {
    const sqlRows = await sqlDb.select().from(sqlPublishedAiApps);
    const mergedMap = new Map<string, StoredPublishedAiApp>();
    for (const appItem of db.publishedAiApps || []) {
      mergedMap.set(appItem.slug, appItem);
    }
    for (const row of sqlRows) {
      if (!mergedMap.has(row.slug)) {
        mergedMap.set(row.slug, {
          id: `aiapp_${row.id}`,
          slug: row.slug,
          title: row.title,
          description: row.description,
          mode: (row.language as any) || "app",
          prompt: "",
          htmlCode: row.htmlContent,
          authorId: row.authorId,
          authorName: row.authorName,
          viewsCount: row.views || 0,
          likesUserIds: [],
          createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
        });
      }
    }
    const list = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return res.json({ success: true, apps: list });
  } catch {
    return res.json({ success: true, apps: db.publishedAiApps || [] });
  }
});

app.get("/api/ai-apps/:slug", async (req, res) => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  let found = (db.publishedAiApps || []).find((a) => a.slug.toLowerCase() === slug);
  if (found) {
    found.viewsCount = (found.viewsCount || 0) + 1;
    saveDb();
  } else {
    try {
      const rows = await sqlDb
        .select()
        .from(sqlPublishedAiApps)
        .where(eq(sqlPublishedAiApps.slug, slug))
        .limit(1);
      if (rows[0]) {
        const r = rows[0];
        found = {
          id: `aiapp_${r.id}`,
          slug: r.slug,
          title: r.title,
          description: r.description,
          mode: (r.language as any) || "app",
          prompt: "",
          htmlCode: r.htmlContent,
          authorId: r.authorId,
          authorName: r.authorName,
          viewsCount: (r.views || 0) + 1,
          likesUserIds: [],
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        };
      }
    } catch {}
  }

  if (!found) {
    return res.status(404).json({ error: "Publish qilingan AI ilova topilmadi!" });
  }

  try {
    await sqlDb
      .update(sqlPublishedAiApps)
      .set({ views: found.viewsCount })
      .where(eq(sqlPublishedAiApps.slug, slug));
  } catch {}

  return res.json({ success: true, app: found });
});

app.post("/api/ai-apps", async (req, res) => {
  const caller = resolveSessionUser(req);
  const { title, description, mode, prompt, htmlCode, authorName } = req.body || {};
  if (!title || !htmlCode) {
    return res.status(400).json({ error: "Ilova nomi va HTML kodi kiritilishi shart!" });
  }
  const cleanTitle = String(title).trim().slice(0, 120);
  const baseSlug = cleanTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "kitest-ai-app";
  const uniqueSlug = `${baseSlug.slice(0, 32)}-${crypto.randomBytes(3).toString("hex")}`;

  const item: StoredPublishedAiApp = {
    id: `aiapp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    slug: uniqueSlug,
    title: cleanTitle,
    description: String(description || "KITEST AI Studio loyihasi").trim().slice(0, 300),
    mode: (["app", "video", "presentation", "game", "code", "text"].includes(String(mode))
      ? String(mode)
      : "app") as StoredPublishedAiApp["mode"],
    prompt: String(prompt || "").slice(0, 2000),
    htmlCode: String(htmlCode),
    authorId: caller?.id || String(req.headers["x-kitest-user-id"] || "guest"),
    authorName: caller?.name || String(authorName || "KITEST Muallifi").trim(),
    authorUsername: caller?.username,
    viewsCount: 0,
    likesUserIds: [],
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(db.publishedAiApps)) db.publishedAiApps = [];
  db.publishedAiApps.unshift(item);
  saveDb();

  try {
    await sqlDb.insert(sqlPublishedAiApps).values({
      slug: item.slug,
      authorId: item.authorId,
      authorName: item.authorName,
      title: item.title,
      description: item.description,
      htmlContent: item.htmlCode,
      language: item.mode,
      views: 0,
    });
  } catch (err: any) {
    console.warn("[Publish AI App] SQL insert fallback:", err?.message);
  }

  const reqOrigin =
    (process.env.APP_URL ? process.env.APP_URL.replace(/\/+$/, "") : "") ||
    `${req.protocol}://${req.get("host") || "localhost:3000"}`;

  return res.status(201).json({
    success: true,
    app: item,
    publicUrl: `${reqOrigin}/app/${encodeURIComponent(item.slug)}/`,
    liveUrl: `${reqOrigin}/live/${encodeURIComponent(item.slug)}`,
  });
});

app.delete("/api/ai-apps/:id", async (req, res) => {
  const idOrSlug = String(req.params.id || "").trim();
  const isAdmin = isValidAdminSession(req);
  const caller = resolveSessionUser(req);
  const target = (db.publishedAiApps || []).find(
    (a) => a.id === idOrSlug || a.slug === idOrSlug
  );
  if (!target) {
    return res.status(404).json({ error: "Ilova topilmadi!" });
  }
  if (!isAdmin && (!caller || target.authorId !== caller.id)) {
    return res.status(403).json({ error: "Faqat muallif yoki admin o'chira oladi!" });
  }
  db.publishedAiApps = (db.publishedAiApps || []).filter((a) => a.slug !== target.slug);
  saveDb();
  try {
    await sqlDb.delete(sqlPublishedAiApps).where(eq(sqlPublishedAiApps.slug, target.slug));
  } catch {}
  return res.json({ success: true, deletedSlug: target.slug });
});

// Mount Cloud SQL-backed KITESTAI SSE Streaming, Memory Center & RAG Knowledge Base Router
app.use(
  "/api",
  createKitestAiRouter({
    getGeminiClient,
    getAppUsers: () => db.users,
    getAppTests: () => db.tests,
    getActiveSessions: () => activeUserSessions,
    verifyAdminSession: (req) => isValidAdminSession(req),
    adminEmail: ADMIN_EMAIL,
    saveCustomTestToDb: saveCustomQuizAsPlatformTest,
    editPlatformTestInDb: async (editPayload) => {
      const targetId = String(editPayload.testId || "").trim();
      const test = db.tests.find(
        (t) => t.id === targetId || String(t.numericId) === targetId
      );
      if (!test) return { ok: false, error: "Test topilmadi!" };

      const actorEmail = String(editPayload.actorEmail || "").trim().toLowerCase();
      const actorId = String(editPayload.actorId || "").trim();
      const isGlobalAdmin =
        Boolean(editPayload.isAdmin) || actorEmail === ADMIN_EMAIL.toLowerCase();
      const isOwner =
        (actorId && (test as any).authorId && String((test as any).authorId) === actorId) ||
        (actorEmail && test.authorEmail && test.authorEmail.trim().toLowerCase() === actorEmail);

      if (!isGlobalAdmin && !isOwner) {
        return {
          ok: false,
          forbidden: true,
          error: "Faqat shu testni yaratgan muallif yoki admin uni tahrirlashi mumkin!",
        };
      }

      if (editPayload.title && String(editPayload.title).trim()) {
        test.title = String(editPayload.title).trim();
      }
      if (editPayload.subject && String(editPayload.subject).trim()) {
        test.subject = String(editPayload.subject).trim();
      }
      if (editPayload.difficulty) {
        const diffRaw = String(editPayload.difficulty).trim().toLowerCase();
        if (diffRaw.includes('oson')) test.difficulty = 'Oson';
        else if (diffRaw.includes('qiyin')) test.difficulty = 'Qiyin';
        else if (diffRaw.includes('olimpiada')) test.difficulty = 'Olimpiada';
        else test.difficulty = "O'rta";
      }
      if (editPayload.description !== undefined) {
        test.description = String(editPayload.description).trim();
      }
      if (editPayload.durationMinutes !== undefined) {
        test.durationMinutes = Math.max(1, Number(editPayload.durationMinutes) || test.durationMinutes);
      }
      if (Array.isArray(editPayload.questions) && editPayload.questions.length > 0) {
        test.questions = editPayload.questions.map((q: any, idx: number) => ({
          id: q.id || `q_ai_edit_${Date.now()}_${idx + 1}`,
          text: String(q.text || "").trim(),
          codeSnippet: q.codeSnippet ? String(q.codeSnippet).trim() : undefined,
          imageUrl: q.imageUrl ? String(q.imageUrl).trim() : undefined,
          options:
            Array.isArray(q.options) && q.options.length >= 2
              ? q.options.map((o: any) => String(o).trim()).filter(Boolean)
              : ["Variant A", "Variant B", "Variant C", "Variant D"],
          correctOptionIndex: Math.max(0, Number(q.correctOptionIndex ?? q.correctIndex ?? 0)),
          explanation: q.explanation ? String(q.explanation).trim() : undefined,
          points: Math.max(1, Number(q.points) || 10),
        }));
        test.totalPoints = test.questions.reduce((acc, q) => acc + q.points, 0);
      }
      (test as any).updatedAt = new Date().toISOString();
      await upsertPlatformTestToSql(test);
      saveDb(true);
      await flushPlatformSnapshotToSql(JSON.stringify(db, null, 2));
      broadcastWs({ type: "tests:updated", tests: db.tests });
      return { ok: true, test };
    },
    saveCourseToDb: (courseData) => {
      const author = db.users.find((u) => u.id === String(courseData.authorId || ""));
      const sanitizedLessons: StoredCourseLessonPart[] = (Array.isArray(courseData.lessons)
        ? courseData.lessons
        : []
      ).map((part: any, idx: number) => ({
        id: part.id || `part_${Date.now()}_${idx + 1}`,
        partNumber: idx + 1,
        moduleTitle: part.moduleTitle ? String(part.moduleTitle).trim() : "Asosiy modul",
        title: part.title && String(part.title).trim() ? String(part.title).trim() : `${idx + 1}-qism`,
        durationMin: part.durationMin ? Math.max(1, Number(part.durationMin)) : 12,
        videoUrl: String(part.videoUrl || "").trim(),
        videoSizePreset: "lg" as VideoSizePreset,
        customWidthPx: 920,
        aspectRatio: "16:9",
        authorMessage: String(part.authorMessage || "").trim(),
        isPreviewFree: idx === 0,
        attachedTestId: part.attachedTestId ? String(part.attachedTestId).trim() : undefined,
        inlineQuestions: Array.isArray(part.inlineQuestions)
          ? part.inlineQuestions.map((q: any, qIdx: number) => ({
              id: q.id || `inline_ai_${Date.now()}_${idx}_${qIdx}`,
              text: String(q.text || "").trim(),
              options: Array.isArray(q.options) ? q.options.map(String) : [],
              correctOptionIndex: Math.max(0, Number(q.correctOptionIndex ?? q.correctIndex ?? 0)),
              explanation: q.explanation ? String(q.explanation).trim() : undefined,
              points: Math.max(1, Number(q.points) || 10),
            }))
          : undefined,
      }));
      const newCourse: StoredCourse = {
        id: `crs_ai_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: String(courseData.title || "KITEST Video Kurs").trim(),
        subject: String(courseData.subject || "Umumiy fanlar").trim(),
        level: "O'rta",
        durationLabel: `${sanitizedLessons.length * 12} daqiqa`,
        description: String(courseData.description || "").trim(),
        authorId: author?.id || String(courseData.authorId || "admin"),
        authorName: author?.name || String(courseData.authorName || "KITESTAI Ustoz"),
        authorEmail: author?.email || String(courseData.authorEmail || ADMIN_EMAIL),
        authorAvatarUrl: author?.avatarUrl || undefined,
        certificateEnabled: true,
        lessons: sanitizedLessons,
        attachedTestId: courseData.attachedTestId ? String(courseData.attachedTestId).trim() : undefined,
        completedUserIds: [],
        progressMap: {},
        comments: [],
        viewsCount: 1,
        createdAt: new Date().toISOString(),
      };
      db.courses.unshift(newCourse);
      void upsertVideoCourseToSql(newCourse);
      saveDb(true);
      broadcastWs({ type: "courses:updated", courses: db.courses });
      createPlatformNotification({
        title: `🎬 Yangi Video Kurs: ${newCourse.title}`,
        text: `${newCourse.authorName} (${newCourse.lessons.length} qism) yangi video kurs joyladi!`,
        icon: "🎬",
        tab: "courses",
      });
      return newCourse;
    },
    saveChatMessageToDb: async (msgData) => {
      const sender = db.users.find((u) => u.id === String(msgData.senderId || ""));
      const newMsg: StoredChatMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        roomId: String(msgData.roomId || "gram_olimpiada"),
        senderId: sender?.id || String(msgData.senderId || "user"),
        senderName: sender?.name || String(msgData.senderName || "KITEST Foydalanuvchi"),
        senderUsername: sender?.username || String(msgData.senderUsername || "user"),
        senderRole: (sender?.role || "user") as UserRole,
        senderRegion: sender?.region,
        senderScore: sender?.totalScore ?? 0,
        senderRating: sender?.rating ?? 1200,
        senderAvatarUrl: sender?.avatarUrl,
        senderAvatarEmoji: sender?.avatarEmoji,
        text: String(msgData.text || "").trim(),
        reactions: {},
        isAi: false,
        isAnnouncement: false,
        createdAt: new Date().toISOString(),
      };
      db.messages.push(newMsg);
      if (db.messages.length > 500) db.messages = db.messages.slice(-500);
      await upsertKitestgramMessageToSql(newMsg);
      saveDb(true);
      broadcastWs({ type: "chat:message_created", message: newMsg });
      return newMsg;
    },
    saveBlogPostToDb: (blogData) => {
      const author = db.users.find((u) => u.id === String(blogData.authorId || ""));
      const newPost: StoredBlogPost = {
        id: `blog_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: String(blogData.title || "KITEST Maqola").trim(),
        category: String(blogData.category || "Ta'lim va Dasturlash").trim(),
        summary: String(blogData.summary || String(blogData.content || "").slice(0, 160)).trim(),
        content: String(blogData.content || "").trim(),
        tags: Array.isArray(blogData.tags) ? blogData.tags.map(String) : ["KITESTAI"],
        authorId: author?.id || String(blogData.authorId || "user"),
        authorName: author?.name || String(blogData.authorName || "KITEST Muallifi"),
        authorUsername: author?.username || String(blogData.authorUsername || "user"),
        authorEmail: author?.email || String(blogData.authorEmail || ADMIN_EMAIL),
        authorRole: (author?.role || "user") as UserRole,
        authorAvatarUrl: author?.avatarUrl,
        likesUserIds: [],
        viewsCount: 1,
        comments: [],
        createdAt: new Date().toISOString(),
      };
      db.blogs.unshift(newPost);
      saveDb(true);
      createPlatformNotification({
        title: `📰 Yangi maqola: ${newPost.title}`,
        text: `${newPost.authorName} tomonidan "${newPost.title}" maqolasi chop etildi.`,
        icon: "📰",
        tab: "blogs",
      });
      return newPost;
    },
    saveBook3dToDb: (bookData) => {
      const author = db.users.find((u) => u.id === String(bookData.authorId || ""));
      const bookId = `book_3d_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`;
      const pages: StoredBook3DPage[] = Array.isArray(bookData.pages) && bookData.pages.length > 0
        ? bookData.pages.map((p: any, idx: number) => ({
            pageNumber: idx + 1,
            title: String(p.title || `${idx + 1}-bob`).trim(),
            content: String(p.content || "").trim(),
            formulaOrHighlight: p.formulaOrHighlight ? String(p.formulaOrHighlight).trim() : undefined,
          }))
        : [{ pageNumber: 1, title: "1-Bob: Kirish", content: String(bookData.description || bookData.title).trim() }];
      const newBook: StoredBook3DItem = {
        id: bookId,
        slug: makeBookSlug(String(bookData.title || "KITEST 3D Kitob").trim(), bookId),
        title: String(bookData.title || "KITEST 3D Kitob").trim(),
        subject: String(bookData.subject || "Umumiy fanlar").trim(),
        authorName: author?.name || String(bookData.authorName || "KITEST Muallifi"),
        authorEmail: author?.email || String(bookData.authorEmail || ADMIN_EMAIL),
        coverColor: "from-sky-600 via-indigo-700 to-slate-900",
        coverSubtitle: "KITEST 3D DARSLIK",
        description: String(bookData.description || "").trim(),
        pages,
        viewsCount: 1,
        likesUserIds: [],
        isPublic: true,
        createdAt: new Date().toISOString(),
      };
      db.books.unshift(newBook);
      void upsertBook3dToSql(newBook);
      saveDb(true);
      createPlatformNotification({
        title: `📚 Yangi 3D Kitob: ${newBook.title}`,
        text: `${newBook.authorName} "${newBook.title}" nomli 3D kitob yaratdi.`,
        icon: "📚",
        tab: "books_3d",
      });
      return newBook;
    },
  })
);

// Mount Infinite AI Memory Core Router (External Supabase + Cloud SQL pgvector, Hybrid Search, Backup/Restore)
app.use(
  "/api",
  createMemoryCoreRouter({
    getGeminiClient,
    getAppUsers: () => db.users,
    getActiveSessions: () => activeUserSessions,
    verifyAdminSession: (req) => isValidAdminSession(req),
    adminEmail: ADMIN_EMAIL,
  })
);

// Mount KITEST AI STUDIO Multi-File Builder, Version History, File Manager, Publish & GitHub Router
app.use(
  "/api",
  createAiStudioRouter({
    getGeminiClient,
    getAppUsers: () => db.users,
    getActiveSessions: () => activeUserSessions,
    verifyAdminSession: (req) => isValidAdminSession(req),
    adminEmail: ADMIN_EMAIL,
    registerPublishedApp: (appItem) => {
      if (!Array.isArray(db.publishedAiApps)) db.publishedAiApps = [];
      const existingIdx = db.publishedAiApps.findIndex((a) => a.slug === appItem.slug);
      const stored: StoredPublishedAiApp = {
        id: appItem.id,
        slug: appItem.slug,
        title: appItem.title,
        description: appItem.description,
        mode: (["app", "video", "presentation", "game", "code", "text"].includes(appItem.mode)
          ? appItem.mode
          : "app") as StoredPublishedAiApp["mode"],
        prompt: appItem.prompt,
        htmlCode: appItem.htmlCode,
        authorId: appItem.authorId,
        authorName: appItem.authorName,
        authorUsername: appItem.authorUsername,
        viewsCount: 0,
        likesUserIds: [],
        createdAt: new Date().toISOString(),
      };
      if (existingIdx >= 0) {
        db.publishedAiApps[existingIdx] = {
          ...db.publishedAiApps[existingIdx],
          ...stored,
          viewsCount: db.publishedAiApps[existingIdx].viewsCount || 0,
        };
      } else {
        db.publishedAiApps.unshift(stored);
      }
      saveDb();
    },
  })
);

// ==========================================
// DYNAMIC SEO: SITEMAP, ROBOTS & PUBLIC BOOK SSR META
// ==========================================
function buildBookSeoHtml(rawHtml: string, req: express.Request, slug: string): string {
  const key = decodeURIComponent(slug || "").trim().toLowerCase();
  const book = db.books.find(
    (b) =>
      String(b.slug || "").toLowerCase() === key ||
      String(b.id || "").toLowerCase() === key
  );
  if (!book) return rawHtml;

  const escapeAttr = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const origin = `${req.protocol}://${req.get("host") || "kitest.uz"}`;
  const bookUrl = `${origin}/book/${encodeURIComponent(book.slug || book.id)}`;
  const seoTitle = `${book.title} — ${book.subject} | KITEST 3D Kitob`;
  const seoDesc =
    book.description ||
    `${book.title} (${book.subject}) — ${book.authorName} muallifligidagi KITEST 3D interaktiv kitobini onlayn va inkognito rejimida bepul o'qing.`;

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Book",
    name: book.title,
    description: seoDesc,
    inLanguage: "uz",
    bookFormat: "EBook",
    numberOfPages: book.pages?.length || 1,
    url: bookUrl,
    genre: book.subject,
    author: {
      "@type": "Person",
      name: book.authorName || "Behruz Jumaqulov",
    },
    publisher: {
      "@type": "Organization",
      name: "KITEST Ta'lim Platformasi",
    },
  });

  let out = rawHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(seoTitle)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeAttr(seoDesc)}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeAttr(seoTitle)}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeAttr(seoDesc)}" />`
    )
    .replace(
      /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:type" content="book" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeAttr(bookUrl)}" />`
    );

  out = out.replace("</head>", `<script type="application/ld+json">${jsonLd}</script>\n</head>`);
  return out;
}

app.get("/robots.txt", (req, res) => {
  const origin = `${req.protocol}://${req.get("host") || "kitest.uz"}`;
  res.type("text/plain").send(`User-agent: *\nAllow: /\nAllow: /book/\nSitemap: ${origin}/sitemap.xml\n`);
});

app.get("/sitemap.xml", (req, res) => {
  const origin = `${req.protocol}://${req.get("host") || "kitest.uz"}`;
  const urls: string[] = [
    `<url><loc>${origin}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${origin}/#/kitest-quiz</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`,
  ];
  for (const b of db.books || []) {
    if (b.isPublic === false) continue;
    const slug = encodeURIComponent(b.slug || b.id);
    const lastmod = (b.createdAt || new Date().toISOString()).slice(0, 10);
    urls.push(
      `<url><loc>${origin}/book/${slug}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`
    );
  }
  for (const a of db.publishedAiApps || []) {
    urls.push(
      `<url><loc>${origin}/?app=${encodeURIComponent(a.slug)}</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`
    );
  }
  res
    .type("application/xml")
    .send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`
    );
});

// ==========================================
// STANDALONE LIVE PUBLISHED APP HTML ROUTE
// ==========================================
app.get("/live/:slug", async (req, res) => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  let found = (db.publishedAiApps || []).find((a) => a.slug.toLowerCase() === slug);
  if (found) {
    found.viewsCount = (found.viewsCount || 0) + 1;
    saveDb();
  } else {
    try {
      const rows = await sqlDb
        .select()
        .from(sqlPublishedAiApps)
        .where(eq(sqlPublishedAiApps.slug, slug))
        .limit(1);
      if (rows[0]) {
        const r = rows[0];
        found = {
          id: `aiapp_${r.id}`,
          slug: r.slug,
          title: r.title,
          description: r.description,
          mode: (r.language as any) || "app",
          prompt: "",
          htmlCode: r.htmlContent,
          authorId: r.authorId,
          authorName: r.authorName,
          viewsCount: (r.views || 0) + 1,
          likesUserIds: [],
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        };
      }
    } catch {}
  }

  if (!found) {
    return res
      .status(404)
      .set({ "Content-Type": "text/html; charset=utf-8" })
      .send(
        `<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><title>Topilmadi | KITEST</title></head><body style="font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center"><div><h1>404 · Sahifa topilmadi</h1><p>Bu havola o'chirilgan yoki mavjud emas.</p><a href="/" style="color:#38bdf8;font-weight:700">KITEST platformasiga qaytish</a></div></body></html>`
      );
  }

  try {
    await sqlDb
      .update(sqlPublishedAiApps)
      .set({ views: found.viewsCount })
      .where(eq(sqlPublishedAiApps.slug, slug));
  } catch {}

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(found.htmlCode);
});

// ==========================================
// VITE DEV SERVER & STATIC SERVING
// ==========================================

async function startServer() {
  const distPath = path.join(process.cwd(), "dist");
  const isBundledProduction =
    process.env.NODE_ENV === "production" ||
    ((process.argv[1] || "").endsWith(".cjs") && fs.existsSync(path.join(distPath, "index.html")));

  // Support legacy /public/assets/* URLs identically in both dev and published internet builds
  const distAssetsPath = path.join(distPath, "assets");
  const publicAssetsPath = path.join(process.cwd(), "public", "assets");
  if (fs.existsSync(distAssetsPath)) {
    app.use("/public/assets", express.static(distAssetsPath));
  }
  if (fs.existsSync(publicAssetsPath)) {
    app.use("/public/assets", express.static(publicAssetsPath));
    app.use("/assets", express.static(publicAssetsPath));
  }

  if (!isBundledProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });

    app.get("/book/:slug", async (req, res, next) => {
      try {
        const indexPath = path.join(process.cwd(), "index.html");
        const rawHtml = fs.readFileSync(indexPath, "utf-8");
        const seoHtml = buildBookSeoHtml(rawHtml, req, String(req.params.slug || ""));
        const transformed = await vite.transformIndexHtml(req.originalUrl, seoHtml);
        res.status(200).set({ "Content-Type": "text/html" }).end(transformed);
      } catch (e) {
        next(e);
      }
    });

    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get("/book/:slug", (req, res) => {
      try {
        const rawHtml = fs.readFileSync(path.join(distPath, "index.html"), "utf-8");
        const seoHtml = buildBookSeoHtml(rawHtml, req, String(req.params.slug || ""));
        res.status(200).set({ "Content-Type": "text/html" }).end(seoHtml);
      } catch {
        res.sendFile(path.join(distPath, "index.html"));
      }
    });
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const voiceWss = attachVoiceLiveWebSocket(httpServer);

  httpServer.on("upgrade", (req, socket, head) => {
    let pathname = "/";
    try {
      pathname = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
    } catch {
      pathname = (req.url || "/").split("?")[0];
    }

    if (pathname === "/ws/chat") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else if (pathname === "/ws/voice-live") {
      voiceWss.handleUpgrade(req, socket, head, (ws) => {
        voiceWss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
