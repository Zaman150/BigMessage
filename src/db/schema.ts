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
  /** Workspace permission. Admins and managers can remove anyone's message and read the audit log. */
  access: text('access', { enum: ['admin', 'manager', 'member'] }).notNull().default('member'),
});

/**
 * CRM records. In the real product these come from the CRM's own tables.
 * Every record has one primary owner; extra people follow it (see recordFollowers).
 * A deal points at its contact and a contact at its company, so one contact can have many deals.
 */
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
  contactId: text('contact_id'), // deals: the contact the deal is with
  companyId: text('company_id'), // deals and contacts: the company they belong to
});

/** Followers of a record, like GHL followers: they get its updates and are added to its room. */
export const recordFollowers = sqliteTable(
  'record_followers',
  {
    recordId: text('record_id').notNull().references(() => records.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
  },
  t => [primaryKey({ columns: [t.recordId, t.userId] })],
);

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
    kind: text('kind', { enum: ['text', 'stage', 'ask', 'call'] }).notNull().default('text'),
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

/**
 * Audit trail: one row per edit, delete or restore of a message, with the text before and after.
 * Rows are never updated or deleted by the app.
 */
export const messageEvents = sqliteTable(
  'message_events',
  {
    id: text('id').primaryKey(),
    messageId: text('message_id').notNull(),
    channelId: text('channel_id').notNull(),
    authorId: text('author_id').notNull(), // who wrote the message
    actorId: text('actor_id').notNull(), // who edited / deleted / restored it
    action: text('action', { enum: ['edit', 'delete', 'restore'] }).notNull(),
    before: text('before').notNull().default(''),
    after: text('after'),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
  },
  t => [index('message_events_time_idx').on(t.createdAt), index('message_events_message_idx').on(t.messageId)],
);

/** Audio and video calls. A call belongs to one chat; its announcement is a message of kind 'call'. */
export const calls = sqliteTable(
  'calls',
  {
    id: text('id').primaryKey(),
    channelId: text('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
    startedById: text('started_by_id').notNull().references(() => users.id),
    media: text('media', { enum: ['audio', 'video'] }).notNull(),
    messageId: text('message_id').notNull(),
    startedAt: integer('started_at', { mode: 'number' }).notNull(),
    endedAt: integer('ended_at', { mode: 'number' }),
  },
  t => [index('calls_channel_idx').on(t.channelId, t.endedAt)],
);

/** Who is in a call. tabId identifies the browser tab, so the same person can't be in twice. */
export const callParticipants = sqliteTable(
  'call_participants',
  {
    callId: text('call_id').notNull().references(() => calls.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id),
    tabId: text('tab_id').notNull(),
    joinedAt: integer('joined_at', { mode: 'number' }).notNull(),
    lastSeenAt: integer('last_seen_at', { mode: 'number' }).notNull(),
    leftAt: integer('left_at', { mode: 'number' }),
  },
  t => [primaryKey({ columns: [t.callId, t.userId] })],
);

export type User = typeof users.$inferSelect;
export type CrmRecord = typeof records.$inferSelect;
export type Channel = typeof channels.$inferSelect;
export type Message = typeof messages.$inferSelect;
