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
