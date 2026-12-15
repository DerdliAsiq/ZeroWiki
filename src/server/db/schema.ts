import { type AnyPgColumn, boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, serial, text, timestamp, unique } from 'drizzle-orm/pg-core';

export const role = pgEnum('role', ['admin', 'mentor', 'student']);
export const userStatus = pgEnum('user_status', ['pending', 'active', 'disabled']);
export const feedbackKind = pgEnum('feedback_kind', ['useful', 'outdated']);
export const proposalStatus = pgEnum('proposal_status', ['pending', 'approved', 'rejected', 'withdrawn']);

const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time('created_at').notNull().defaultNow();

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: role('role').notNull().default('student'),
  status: userStatus('status').notNull().default('pending'),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: createdAt(),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: time('expires_at').notNull(),
}, (t) => [index('sessions_user').on(t.userId)]);

// Satır varsa e-posta henüz doğrulanmamıştır; kod doğrulanınca silinir. Eski hesaplarda satır yoktur.
export const emailCodes = pgTable('email_codes', {
  userId: integer('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  expiresAt: time('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  sentAt: time('sent_at').notNull().defaultNow(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  // null: kategori numarasından otomatik simge. Değer src/shared/icons.ts listesinden gelir.
  icon: text('icon'),
  parentId: integer('parent_id').references((): AnyPgColumn => categories.id),
}, (t) => [unique('categories_parent_name').on(t.parentId, t.name).nullsNotDistinct()]);

export const pages = pgTable('pages', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  categoryId: integer('category_id').references(() => categories.id),
  content: text('content').notNull(),
  searchText: text('search_text').notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: time('updated_at').notNull().defaultNow(),
  updatedBy: integer('updated_by').notNull().references(() => users.id),
});

export const revisions = pgTable('revisions', {
  id: serial('id').primaryKey(),
  pageId: integer('page_id').notNull().references(() => pages.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  title: text('title').notNull(),
  categoryId: integer('category_id'),
  content: text('content').notNull(),
  authorId: integer('author_id').notNull().references(() => users.id),
  approvedById: integer('approved_by_id').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [unique('revisions_page_version').on(t.pageId, t.version)]);

export const proposals = pgTable('proposals', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id').notNull().references(() => users.id),
  pageId: integer('page_id').references(() => pages.id, { onDelete: 'set null' }),
  // null: yeni sayfa önerisi. Dolu: düzenleme önerisinin dayandığı sürüm.
  baseVersion: integer('base_version'),
  title: text('title').notNull(),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  content: text('content').notNull(),
  status: proposalStatus('status').notNull().default('pending'),
  reason: text('reason'),
  reviewerId: integer('reviewer_id').references(() => users.id),
  createdAt: createdAt(),
  resolvedAt: time('resolved_at'),
}, (t) => [index('proposals_author').on(t.authorId), index('proposals_status').on(t.status)]);

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').notNull().references(() => users.id),
  action: text('action').notNull(),
  // Hedefe yabancı anahtar yok: silinen sayfanın kaydı da kalmalı.
  details: jsonb('details').$type<Record<string, string | number>>().notNull(),
  createdAt: createdAt(),
});

// Üye başına sayfa ve tür başına en çok bir oy. "outdated" oyları sayfa yeniden yazılınca silinir.
export const pageFeedback = pgTable('page_feedback', {
  pageId: integer('page_id').notNull().references(() => pages.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: feedbackKind('kind').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.pageId, t.userId, t.kind] })]);
