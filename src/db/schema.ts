import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  vector,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  username: text('username').notNull().default('user'),
  name: text('name').notNull().default('Foydalanuvchi'),
  role: text('role').notNull().default('user'),
  bio: text('bio').default(''),
  region: text('region').default('Toshkent shahri'),
  district: text('district').default('Yunusobod tumani'),
  institution: text('institution').default('KITEST Ishtirokchisi'),
  gradeLevel: text('grade_level').notNull().default('8-sinf'),
  dailyGoalTarget: integer('daily_goal_target').notNull().default(4),
  dailyGoalProgress: integer('daily_goal_progress').notNull().default(0),
  streakDays: integer('streak_days').notNull().default(1),
  avatarUrl: text('avatar_url').default(''),
  rating: integer('rating').notNull().default(0),
  totalScore: integer('total_score').notNull().default(0),
  coins: integer('coins').notNull().default(0),
  stars: integer('stars').notNull().default(0),
  profileJson: text('profile_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const notes = pgTable('notes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  content: text('content').notNull().default(''),
  color: text('color').notNull().default('slate'),
  isPinned: boolean('is_pinned').notNull().default(false),
  driveFileId: text('drive_file_id').default(''),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const aiConversations = pgTable('ai_conversations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull().default('Yangi suhbat'),
  activeTask: text('active_task').notNull().default(''),
  summary: text('summary').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const aiMessages = pgTable('ai_messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => aiConversations.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  attachmentName: text('attachment_name').default(''),
  attachmentMime: text('attachment_mime').default(''),
  sourcesJson: text('sources_json').notNull().default('[]'),
  contentHash: text('content_hash').notNull().default(''),
  clientMutationId: text('client_mutation_id').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
});

export const userMemories = pgTable('user_memories', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('goal'),
  title: text('title').notNull(),
  content: text('content').notNull(),
  isEnabled: boolean('is_enabled').notNull().default(true),
  source: text('source').notNull().default('user'),
  conversationId: integer('conversation_id'),
  embedding: vector('embedding', { dimensions: 768 }),
  importance: integer('importance').notNull().default(5),
  isPinned: boolean('is_pinned').notNull().default(false),
  contentHash: text('content_hash').notNull().default(''),
  projectKey: text('project_key').notNull().default(''),
  sourceMessageId: integer('source_message_id'),
  lastRecalledAt: timestamp('last_recalled_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const knowledgeDocuments = pgTable('knowledge_documents', {
  id: serial('id').primaryKey(),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  fileType: text('file_type').notNull().default('txt'),
  subject: text('subject').notNull().default('Umumiy'),
  grade: text('grade').notNull().default('Barcha sinflar'),
  description: text('description').notNull().default(''),
  chunkCount: integer('chunk_count').notNull().default(0),
  totalChars: integer('total_chars').notNull().default(0),
  isGlobal: boolean('is_global').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const knowledgeChunks = pgTable('knowledge_chunks', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => knowledgeDocuments.id, { onDelete: 'cascade' })
    .notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  sectionTitle: text('section_title').notNull().default('Asosiy qism'),
  content: text('content').notNull(),
  embedding: vector('embedding', { dimensions: 768 }),
  createdAt: timestamp('created_at').defaultNow(),
});

export const learningProgress = pgTable('learning_progress', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  itemType: text('item_type').notNull(),
  itemId: text('item_id').notNull(),
  subject: text('subject').notNull().default('Umumiy'),
  title: text('title').notNull(),
  score: integer('score').notNull().default(0),
  maxScore: integer('max_score').notNull().default(100),
  completed: boolean('completed').notNull().default(true),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  notes: many(notes),
  aiConversations: many(aiConversations),
  userMemories: many(userMemories),
  knowledgeDocuments: many(knowledgeDocuments),
  learningProgress: many(learningProgress),
}));

export const notesRelations = relations(notes, ({ one }) => ({
  author: one(users, {
    fields: [notes.userId],
    references: [users.id],
  }),
}));

export const aiConversationsRelations = relations(aiConversations, ({ one, many }) => ({
  user: one(users, {
    fields: [aiConversations.userId],
    references: [users.id],
  }),
  messages: many(aiMessages),
}));

export const aiMessagesRelations = relations(aiMessages, ({ one }) => ({
  conversation: one(aiConversations, {
    fields: [aiMessages.conversationId],
    references: [aiConversations.id],
  }),
}));

export const userMemoriesRelations = relations(userMemories, ({ one }) => ({
  user: one(users, {
    fields: [userMemories.userId],
    references: [users.id],
  }),
}));

export const knowledgeDocumentsRelations = relations(knowledgeDocuments, ({ one, many }) => ({
  uploader: one(users, {
    fields: [knowledgeDocuments.uploadedByUserId],
    references: [users.id],
  }),
  chunks: many(knowledgeChunks),
}));

export const knowledgeChunksRelations = relations(knowledgeChunks, ({ one }) => ({
  document: one(knowledgeDocuments, {
    fields: [knowledgeChunks.documentId],
    references: [knowledgeDocuments.id],
  }),
}));

export const learningProgressRelations = relations(learningProgress, ({ one }) => ({
  user: one(users, {
    fields: [learningProgress.userId],
    references: [users.id],
  }),
}));

export const verificationCodes = pgTable('verification_codes', {
  id: serial('id').primaryKey(),
  codeKey: text('code_key').notNull().unique(),
  target: text('target').notNull(),
  channel: text('channel').notNull(),
  purpose: text('purpose').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(5),
  used: boolean('used').notNull().default(false),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const twoFactorConfigs = pgTable('two_factor_configs', {
  id: serial('id').primaryKey(),
  appUserId: text('app_user_id').notNull().unique(),
  email2faEnabled: boolean('email_2fa_enabled').notNull().default(false),
  phoneNumber: text('phone_number').notNull().default(''),
  phone2faEnabled: boolean('phone_2fa_enabled').notNull().default(false),
  securityPinEnabled: boolean('security_pin_enabled').notNull().default(false),
  securityPinHash: text('security_pin_hash').notNull().default(''),
  backupCodesJson: text('backup_codes_json').notNull().default('[]'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminActor: text('admin_actor').notNull(),
  actionType: text('action_type').notNull(),
  targetId: text('target_id').notNull().default(''),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const platformStateSnapshots = pgTable('platform_state_snapshots', {
  id: serial('id').primaryKey(),
  snapshotKey: text('snapshot_key').notNull().unique(),
  payloadJson: text('payload_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const kitestLiteRooms = pgTable('kitest_lite_rooms', {
  id: serial('id').primaryKey(),
  pin: text('pin').notNull().unique(),
  title: text('title').notNull(),
  subject: text('subject').notNull().default('Umumiy'),
  mode: text('mode').notNull().default('live'),
  teacherUserId: text('teacher_user_id').notNull(),
  teacherName: text('teacher_name').notNull(),
  status: text('status').notNull().default('lobby'),
  currentQuestionIndex: integer('current_question_index').notNull().default(-1),
  questionStartedAt: text('question_started_at').notNull().default(''),
  questionsJson: text('questions_json').notNull().default('[]'),
  settingsJson: text('settings_json').notNull().default('{}'),
  isLocked: boolean('is_locked').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const kitestLiteParticipants = pgTable('kitest_lite_participants', {
  id: serial('id').primaryKey(),
  roomPin: text('room_pin').notNull(),
  participantKey: text('participant_key').notNull(),
  name: text('name').notNull(),
  avatarJson: text('avatar_json').notNull().default('{}'),
  score: integer('score').notNull().default(0),
  streak: integer('streak').notNull().default(0),
  correctCount: integer('correct_count').notNull().default(0),
  lastAnswerIndex: integer('last_answer_index').notNull().default(-1),
  lastAnswerCorrect: boolean('last_answer_correct').notNull().default(false),
  lastPointsEarned: integer('last_points_earned').notNull().default(0),
  answeredJson: text('answered_json').notNull().default('{}'),
  joinedAt: timestamp('joined_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const publishedAiApps = pgTable('published_ai_apps', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  htmlContent: text('html_content').notNull(),
  language: text('language').notNull().default('html'),
  views: integer('views').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const aiProjects = pgTable('ai_projects', {
  id: serial('id').primaryKey(),
  projectKey: text('project_key').notNull().unique(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  appUserId: text('app_user_id').notNull().default(''),
  title: text('title').notNull(),
  slug: text('slug').notNull().default(''),
  description: text('description').notNull().default(''),
  projectType: text('project_type').notNull().default('website'),
  themeMode: text('theme_mode').notNull().default('dark'),
  activeModel: text('active_model').notNull().default('gemini-4-hydrogen'),
  isPublished: boolean('is_published').notNull().default(false),
  isPublic: boolean('is_public').notNull().default(true),
  githubRepoUrl: text('github_repo_url').notNull().default(''),
  metadataJson: text('metadata_json').notNull().default('{}'),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const projectFiles = pgTable('project_files', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => aiProjects.id, { onDelete: 'cascade' })
    .notNull(),
  path: text('path').notNull(),
  language: text('language').notNull().default('html'),
  content: text('content').notNull().default(''),
  isEntry: boolean('is_entry').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const projectVersions = pgTable('project_versions', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => aiProjects.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull().default(1),
  promptUsed: text('prompt_used').notNull().default(''),
  summary: text('summary').notNull().default(''),
  filesSnapshotJson: text('files_snapshot_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const uploadedFiles = pgTable('uploaded_files', {
  id: serial('id').primaryKey(),
  fileKey: text('file_key').notNull().unique(),
  ownerAppUserId: text('owner_app_user_id').notNull().default(''),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  category: text('category').notNull().default('general'),
  dataBase64: text('data_base64').notNull().default(''),
  contentHash: text('content_hash').notNull().default(''),
  storageProvider: text('storage_provider').notNull().default('cloudsql'),
  storagePath: text('storage_path').notNull().default(''),
  extractedText: text('extracted_text').notNull().default(''),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  actorAppUserId: text('actor_app_user_id').notNull().default(''),
  actorEmail: text('actor_email').notNull().default(''),
  level: text('level').notNull().default('info'),
  category: text('category').notNull().default('platform'),
  action: text('action').notNull(),
  message: text('message').notNull().default(''),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  valueJson: text('value_json').notNull().default('{}'),
  updatedBy: text('updated_by').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const quizGames = pgTable('quiz_games', {
  id: serial('id').primaryKey(),
  quizKey: text('quiz_key').notNull().unique(),
  creatorAppUserId: text('creator_app_user_id').notNull(),
  creatorName: text('creator_name').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  subject: text('subject').notNull().default('Umumiy'),
  topic: text('topic').notNull().default(''),
  coverImageUrl: text('cover_image_url').notNull().default(''),
  isPublic: boolean('is_public').notNull().default(true),
  questionsJson: text('questions_json').notNull().default('[]'),
  playsCount: integer('plays_count').notNull().default(0),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const quizTournaments = pgTable('quiz_tournaments', {
  id: serial('id').primaryKey(),
  tournamentKey: text('tournament_key').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('weekly'),
  subject: text('subject').notNull().default('Umumiy'),
  quizKey: text('quiz_key').notNull().default(''),
  creatorAppUserId: text('creator_app_user_id').notNull().default(''),
  status: text('status').notNull().default('active'),
  prizeBadge: text('prize_badge').notNull().default('Oltin Kubok'),
  startsAt: timestamp('starts_at').defaultNow(),
  endsAt: timestamp('ends_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const quizTournamentEntries = pgTable('quiz_tournament_entries', {
  id: serial('id').primaryKey(),
  tournamentId: integer('tournament_id')
    .references(() => quizTournaments.id, { onDelete: 'cascade' })
    .notNull(),
  appUserId: text('app_user_id').notNull(),
  userName: text('user_name').notNull(),
  avatarEmoji: text('avatar_emoji').notNull().default('🦊'),
  score: integer('score').notNull().default(0),
  accuracyPct: integer('accuracy_pct').notNull().default(0),
  durationSec: integer('duration_sec').notNull().default(0),
  completedAt: timestamp('completed_at').defaultNow(),
});

export const quizUserStats = pgTable('quiz_user_stats', {
  id: serial('id').primaryKey(),
  appUserId: text('app_user_id').notNull().unique(),
  gamesPlayed: integer('games_played').notNull().default(0),
  winsCount: integer('wins_count').notNull().default(0),
  winStreak: integer('win_streak').notNull().default(0),
  bestWinStreak: integer('best_win_streak').notNull().default(0),
  totalCorrect: integer('total_correct').notNull().default(0),
  totalAnswered: integer('total_answered').notNull().default(0),
  totalScore: integer('total_score').notNull().default(0),
  fastestAnswerMs: integer('fastest_answer_ms').notNull().default(0),
  badgesJson: text('badges_json').notNull().default('[]'),
  historyJson: text('history_json').notNull().default('[]'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const quizReports = pgTable('quiz_reports', {
  id: serial('id').primaryKey(),
  quizKey: text('quiz_key').notNull().default(''),
  roomPin: text('room_pin').notNull().default(''),
  reporterAppUserId: text('reporter_app_user_id').notNull().default(''),
  reporterName: text('reporter_name').notNull().default('Mehmon'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const aiProjectsRelations = relations(aiProjects, ({ one, many }) => ({
  owner: one(users, {
    fields: [aiProjects.ownerUserId],
    references: [users.id],
  }),
  files: many(projectFiles),
  versions: many(projectVersions),
}));

export const projectFilesRelations = relations(projectFiles, ({ one }) => ({
  project: one(aiProjects, {
    fields: [projectFiles.projectId],
    references: [aiProjects.id],
  }),
}));

export const projectVersionsRelations = relations(projectVersions, ({ one }) => ({
  project: one(aiProjects, {
    fields: [projectVersions.projectId],
    references: [aiProjects.id],
  }),
}));

export const quizTournamentsRelations = relations(quizTournaments, ({ many }) => ({
  entries: many(quizTournamentEntries),
}));

export const quizTournamentEntriesRelations = relations(quizTournamentEntries, ({ one }) => ({
  tournament: one(quizTournaments, {
    fields: [quizTournamentEntries.tournamentId],
    references: [quizTournaments.id],
  }),
}));

export const books3d = pgTable('books_3d', {
  id: serial('id').primaryKey(),
  bookKey: text('book_key').notNull().unique(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  subject: text('subject').notNull().default('Umumiy fanlar'),
  authorName: text('author_name').notNull().default('Behruz Jumaqulov'),
  authorEmail: text('author_email').notNull().default(''),
  coverColor: text('cover_color').notNull().default('from-sky-600 via-indigo-700 to-slate-900'),
  coverSubtitle: text('cover_subtitle').notNull().default('KITEST 3D DARSLIK'),
  description: text('description').notNull().default(''),
  pagesJson: text('pages_json').notNull().default('[]'),
  viewsCount: integer('views_count').notNull().default(0),
  likesJson: text('likes_json').notNull().default('[]'),
  isPublic: boolean('is_public').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const videoCourses = pgTable('video_courses', {
  id: serial('id').primaryKey(),
  courseKey: text('course_key').notNull().unique(),
  title: text('title').notNull(),
  subject: text('subject').notNull().default('Umumiy fanlar'),
  description: text('description').notNull().default(''),
  authorId: text('author_id').notNull().default('admin'),
  authorName: text('author_name').notNull().default('KITEST Ustoz'),
  authorEmail: text('author_email').notNull().default(''),
  authorAvatarUrl: text('author_avatar_url').notNull().default(''),
  lessonsJson: text('lessons_json').notNull().default('[]'),
  commentsJson: text('comments_json').notNull().default('[]'),
  enrolledUserIdsJson: text('enrolled_user_ids_json').notNull().default('[]'),
  pendingUserIdsJson: text('pending_user_ids_json').notNull().default('[]'),
  completedUserIdsJson: text('completed_user_ids_json').notNull().default('[]'),
  attachedTestId: text('attached_test_id').notNull().default(''),
  requiresApproval: boolean('requires_approval').notNull().default(false),
  viewsCount: integer('views_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const kitestgramMessages = pgTable('kitestgram_messages', {
  id: serial('id').primaryKey(),
  msgKey: text('msg_key').notNull().unique(),
  roomId: text('room_id').notNull().default('global'),
  senderId: text('sender_id').notNull(),
  senderName: text('sender_name').notNull(),
  senderUsername: text('sender_username').notNull().default('user'),
  senderRole: text('sender_role').notNull().default('user'),
  senderAvatarUrl: text('sender_avatar_url').notNull().default(''),
  recipientId: text('recipient_id').notNull().default(''),
  text: text('text').notNull().default(''),
  payloadJson: text('payload_json').notNull().default('{}'),
  isPinned: boolean('is_pinned').notNull().default(false),
  isAi: boolean('is_ai').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const memoryGameResults = pgTable('memory_game_results', {
  id: serial('id').primaryKey(),
  appUserId: text('app_user_id').notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  userName: text('user_name').notNull().default('Foydalanuvchi'),
  gameType: text('game_type').notNull(),
  difficulty: text('difficulty').notNull().default('medium'),
  levelReached: integer('level_reached').notNull().default(1),
  score: integer('score').notNull().default(0),
  accuracyPct: integer('accuracy_pct').notNull().default(100),
  movesCount: integer('moves_count').notNull().default(0),
  durationSec: integer('duration_sec').notNull().default(0),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const memoryCoachPlans = pgTable('memory_coach_plans', {
  id: serial('id').primaryKey(),
  appUserId: text('app_user_id').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  summaryJson: text('summary_json').notNull().default('{}'),
  recommendedGame: text('recommended_game').notNull().default('word_memory'),
  dailyChallengeJson: text('daily_challenge_json').notNull().default('{}'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const memoryNodes = pgTable('memory_nodes', {
  id: serial('id').primaryKey(),
  nodeKey: text('node_key').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  appUserId: text('app_user_id').notNull().default(''),
  nodeType: text('node_type').notNull().default('fact'),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  content: text('content').notNull().default(''),
  tagsJson: text('tags_json').notNull().default('[]'),
  metadataJson: text('metadata_json').notNull().default('{}'),
  sourceRefType: text('source_ref_type').notNull().default(''),
  sourceRefId: text('source_ref_id').notNull().default(''),
  contentHash: text('content_hash').notNull().default(''),
  clientMutationId: text('client_mutation_id').notNull().default(''),
  embedding: vector('embedding', { dimensions: 768 }),
  importance: integer('importance').notNull().default(5),
  isPinned: boolean('is_pinned').notNull().default(false),
  isArchived: boolean('is_archived').notNull().default(false),
  syncTarget: text('sync_target').notNull().default('cloudsql'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const memoryLinks = pgTable('memory_links', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  fromNodeId: integer('from_node_id')
    .references(() => memoryNodes.id, { onDelete: 'cascade' })
    .notNull(),
  toNodeId: integer('to_node_id')
    .references(() => memoryNodes.id, { onDelete: 'cascade' })
    .notNull(),
  relationType: text('relation_type').notNull().default('related_to'),
  weight: integer('weight').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow(),
});

export const memoryBackups = pgTable('memory_backups', {
  id: serial('id').primaryKey(),
  backupKey: text('backup_key').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  appUserId: text('app_user_id').notNull().default(''),
  backupType: text('backup_type').notNull().default('manual'),
  title: text('title').notNull().default('KITEST Memory Snapshot'),
  itemCount: integer('item_count').notNull().default(0),
  sizeBytes: integer('size_bytes').notNull().default(0),
  checksumSha256: text('checksum_sha256').notNull().default(''),
  storageProvider: text('storage_provider').notNull().default('cloudsql'),
  snapshotJson: text('snapshot_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const memoryNodesRelations = relations(memoryNodes, ({ one }) => ({
  user: one(users, {
    fields: [memoryNodes.userId],
    references: [users.id],
  }),
}));

export const memoryBackupsRelations = relations(memoryBackups, ({ one }) => ({
  user: one(users, {
    fields: [memoryBackups.userId],
    references: [users.id],
  }),
}));

export const platformTests = pgTable('platform_tests', {
  id: serial('id').primaryKey(),
  testKey: text('test_key').notNull().unique(),
  numericId: integer('numeric_id').notNull().default(1),
  title: text('title').notNull(),
  subject: text('subject').notNull().default('Umumiy fanlar'),
  difficulty: text('difficulty').notNull().default("O'rta"),
  authorId: text('author_id').notNull().default('admin'),
  authorName: text('author_name').notNull().default('KITEST Muallifi'),
  authorEmail: text('author_email').notNull().default(''),
  totalAttempts: integer('total_attempts').notNull().default(0),
  passedAttempts: integer('passed_attempts').notNull().default(0),
  payloadJson: text('payload_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const platformSubmissions = pgTable('platform_submissions', {
  id: serial('id').primaryKey(),
  submissionKey: text('submission_key').notNull().unique(),
  testId: text('test_id').notNull(),
  userId: text('user_id').notNull(),
  username: text('username').notNull().default(''),
  verdict: text('verdict').notNull().default('Accepted'),
  earnedPoints: integer('earned_points').notNull().default(0),
  addedPoints: integer('added_points').notNull().default(0),
  isFirstAttempt: boolean('is_first_attempt').notNull().default(true),
  payloadJson: text('payload_json').notNull().default('{}'),
  submittedAt: timestamp('submitted_at').defaultNow(),
});

export const platformNotifications = pgTable('platform_notifications', {
  id: serial('id').primaryKey(),
  notifKey: text('notif_key').notNull().unique(),
  userId: text('user_id').notNull().default('all'),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
  icon: text('icon').notNull().default('🔔'),
  tab: text('tab').notNull().default('home'),
  linkUrl: text('link_url').notNull().default(''),
  readByJson: text('read_by_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow(),
});
