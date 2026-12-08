import { sqliteTable, text, integer, primaryKey, index } from 'drizzle-orm/sqlite-core';
import type { Mark, FileRef, MessageMeta } from '../lib/types';

/** Team members, plus the two system authors (automations bot and AI). */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  first: text('first').notNull(),
  initials: text('initials').notNull(),
  color: text('color').notNull(),
  role: text('role').notNull(),
  tag: text('tag'),
  kind: text('kind', { enum: ['human', 'bot', 'ai'] }).notNull().default('human'),
});

/** CRM records. In the real product these come from the CRM's own tables. */
export const records = sqliteTable('records', {
  id: text('id').primaryKey(),
  type: text('type', { enum: ['deal', 'contact', 'company'] }).notNull(),
  tag: text('tag').notNull().unique(), // used for #Tag links in messages
  name: text('name').notNull(),
  ownerId: text('owner_id').notNull().references(() => users.id),
  stage: text('stage'),
  value: text('value'),
  closeDate: text('close_date'),
  nextTask: text('next_task'),
  title: text('title'),
  lastTouch: text('last_touch'),
  preference: text('preference'),
  industry: text('industry'),
  pipeline: text('pipeline'),
  initials: text('initials'),
});

export const channels = sqliteTable('channels', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['channel', 'record', 'dm', 'group'] }).notNull(),
  name: text('name'),
  topic: text('topic'),
  isPrivate: integer('is_private', { mode: 'boolean' }).notNull().default(false),
  isBotChannel: integer('is_bot_channel', { mode: 'boolean' }).notNull().default(false),
  recordId: text('record_id').references(() => records.id),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
});

export const channelMembers = sqliteTable(
  'channel_members',
  {
    channelId: text('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id),
    lastReadAt: integer('last_read_at', { mode: 'number' }).notNull().default(0),
  },
  t => [primaryKey({ columns: [t.channelId, t.userId] })],
);

export type { Mark, FileRef, MessageMeta };

export const messages = sqliteTable(
  'messages',
  {
    id: text('id').primaryKey(),
    channelId: text('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
    authorId: text('author_id').notNull().references(() => users.id),
    parentId: text('parent_id'), // thread replies point at their parent
    kind: text('kind', { enum: ['text', 'stage', 'ask'] }).notNull().default('text'),
    body: text('body').notNull().default(''),
    meta: text('meta', { mode: 'json' }).$type<MessageMeta>().notNull().default({}),
    marks: text('marks', { mode: 'json' }).$type<Mark[]>().notNull().default([]),
    ephemeralFor: text('ephemeral_for'), // visible only to this user
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    editedAt: integer('edited_at', { mode: 'number' }),
    deletedAt: integer('deleted_at', { mode: 'number' }),
  },
  t => [index('messages_channel_idx').on(t.channelId, t.createdAt), index('messages_parent_idx').on(t.parentId)],
);

export const reactions = sqliteTable(
  'reactions',
  {
    messageId: text('message_id').notNull().references(() => messages.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id),
    emoji: text('emoji').notNull(),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
  },
  t => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] })],
);

export const savedMessages = sqliteTable(
  'saved_messages',
  {
    messageId: text('message_id').notNull().references(() => messages.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
  },
  t => [primaryKey({ columns: [t.messageId, t.userId] })],
);

/** Tasks and reminders created from chat. */
export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['task', 'reminder'] }).notNull().default('task'),
  title: text('title').notNull(),
  dueAt: integer('due_at', { mode: 'number' }).notNull(),
  assigneeId: text('assignee_id').notNull().references(() => users.id),
  createdById: text('created_by_id').notNull().references(() => users.id),
  recordId: text('record_id').references(() => records.id),
  messageId: text('message_id'),
  done: integer('done', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
});

/** Notes logged onto a CRM record's timeline from chat. */
export const notes = sqliteTable('notes', {
  id: text('id').primaryKey(),
  recordId: text('record_id').notNull().references(() => records.id),
  authorId: text('author_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  messageId: text('message_id'),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
});

export const files = sqliteTable('files', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  size: integer('size').notNull(),
  path: text('path').notNull(),
  uploadedById: text('uploaded_by_id').notNull().references(() => users.id),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
});

export type User = typeof users.$inferSelect;
export type CrmRecord = typeof records.$inferSelect;
export type Channel = typeof channels.$inferSelect;
export type Message = typeof messages.$inferSelect;
