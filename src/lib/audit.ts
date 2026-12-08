import 'server-only';
import { and, desc, eq, inArray, like, lt, or, type SQL } from 'drizzle-orm';
import { db, schema } from '@/db';
import { HttpError } from './http';
import { getChannelFor, listChannels } from './queries';
import { canModerate, type Access, type AuditEntry, type MessageHistory } from './types';

/*
 * Message audit trail.
 * Every edit, delete and restore writes a row to message_events with the text before and after,
 * who did it and when. Admins see the log for every chat in the workspace, including DMs they
 * aren't in. Managers see it for the chats they can open. Members can't open the log.
 */

const { messages, messageEvents, users, channels, channelMembers, records } = schema;
type MessageRow = typeof messages.$inferSelect;

export async function getAccess(userId: string): Promise<Access> {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { access: true } });
  return u?.access ?? 'member';
}

export async function requireModerator(userId: string) {
  const access = await getAccess(userId);
  if (!canModerate(access)) throw new HttpError(403, 'Only admins and managers can see the audit log');
  return access;
}

/** Text kept in the log for a message: its body plus the names of any attachments. */
export function snapshot(m: Pick<MessageRow, 'body' | 'meta'>) {
  const files = m.meta?.files?.map(f => f.name) ?? [];
  if (m.meta?.call) return `[${m.meta.call.media} call]`;
  return [m.body, files.length ? `📎 ${files.join(', ')}` : ''].filter(Boolean).join('\n');
}

export async function logMessageEvent(m: MessageRow, actorId: string, action: 'edit' | 'delete' | 'restore', after: string | null = null) {
  await db.insert(messageEvents).values({
    id: crypto.randomUUID(),
    messageId: m.id,
    channelId: m.channelId,
    authorId: m.authorId,
    actorId,
    action,
    before: snapshot(m),
    after,
    createdAt: Date.now(),
  });
}

/** Readable names for chats, worked out here because admins may not be members of them. */
async function chatLabels(ids: string[]) {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const chs = await db.select().from(channels).where(inArray(channels.id, ids));
  const mems = await db.select().from(channelMembers).where(inArray(channelMembers.channelId, ids));
  const people = new Map((await db.select().from(users)).map(u => [u.id, u]));
  const recs = new Map((await db.select().from(records)).map(r => [r.id, r]));
  for (const c of chs) {
    const names = mems.filter(m => m.channelId === c.id).map(m => people.get(m.userId)?.first ?? '?');
    out.set(
      c.id,
      c.kind === 'channel' ? `#${c.name}`
        : c.kind === 'record' ? recs.get(c.recordId ?? '')?.name ?? 'Deal/client chat'
        : c.kind === 'dm' ? `DM · ${names.join(' & ')}`
        : `${c.name ?? 'Group'} · ${names.join(', ')}`,
    );
  }
  return out;
}

/** Chats whose log this person may read. null means all of them (admins). */
async function auditScope(userId: string, access: Access): Promise<string[] | null> {
  if (access === 'admin') return null;
  return (await listChannels(userId)).map(c => c.id);
}

async function toEntries(rows: (typeof messageEvents.$inferSelect)[]): Promise<AuditEntry[]> {
  if (!rows.length) return [];
  const msgIds = [...new Set(rows.map(r => r.messageId))];
  const msgs = new Map(
    (await db.select({ id: messages.id, parentId: messages.parentId, deletedAt: messages.deletedAt }).from(messages).where(inArray(messages.id, msgIds))).map(m => [m.id, m]),
  );
  const labels = await chatLabels([...new Set(rows.map(r => r.channelId))]);
  return rows.map(r => ({
    id: r.id,
    action: r.action,
    at: r.createdAt,
    actorId: r.actorId,
    authorId: r.authorId,
    messageId: r.messageId,
    parentId: msgs.get(r.messageId)?.parentId ?? null,
    channelId: r.channelId,
    chat: labels.get(r.channelId) ?? 'Deleted chat',
    before: r.before,
    after: r.after,
    deletedNow: !!msgs.get(r.messageId)?.deletedAt,
  }));
}

export type AuditFilters = { action?: string; actorId?: string; channelId?: string; q?: string; before?: number; limit?: number };

export async function auditLog(userId: string, f: AuditFilters) {
  const access = await requireModerator(userId);
  const scope = await auditScope(userId, access);
  const where: (SQL | undefined)[] = [];
  if (scope) where.push(scope.length ? inArray(messageEvents.channelId, scope) : eq(messageEvents.id, '__none__'));
  if (f.action === 'edit' || f.action === 'delete' || f.action === 'restore') where.push(eq(messageEvents.action, f.action));
  if (f.actorId) where.push(or(eq(messageEvents.actorId, f.actorId), eq(messageEvents.authorId, f.actorId)));
  if (f.channelId) where.push(eq(messageEvents.channelId, f.channelId));
  if (f.q) where.push(or(like(messageEvents.before, `%${f.q}%`), like(messageEvents.after, `%${f.q}%`)));
  if (f.before) where.push(lt(messageEvents.createdAt, f.before));
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 5000);
  const rows = await db.select().from(messageEvents).where(and(...where)).orderBy(desc(messageEvents.createdAt)).limit(limit + 1);
  return { entries: await toEntries(rows.slice(0, limit)), more: rows.length > limit, access };
}

/** Version history of one message. Its author and moderators who can see the chat may read it. */
export async function messageHistory(userId: string, messageId: string): Promise<MessageHistory> {
  const m = await db.query.messages.findFirst({ where: eq(messages.id, messageId) });
  if (!m) throw new HttpError(404, 'Message not found');
  const access = await getAccess(userId);
  if (m.authorId !== userId) {
    if (!canModerate(access)) throw new HttpError(403, 'Only the author, admins and managers can see edit history');
    if (access !== 'admin') await getChannelFor(userId, m.channelId);
  } else {
    await getChannelFor(userId, m.channelId);
  }
  const rows = await db.select().from(messageEvents).where(eq(messageEvents.messageId, messageId)).orderBy(desc(messageEvents.createdAt));
  return {
    message: { id: m.id, authorId: m.authorId, body: snapshot(m), createdAt: m.createdAt, deletedAt: m.deletedAt },
    events: await toEntries(rows),
  };
}

export function toCsv(entries: AuditEntry[], name: (id: string) => string) {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const head = ['Time (UTC)', 'Action', 'Done by', 'Message author', 'Chat', 'Before', 'After', 'Message id'];
  const lines = entries.map(e =>
    [new Date(e.at).toISOString(), e.action, name(e.actorId), name(e.authorId), e.chat, e.before, e.after ?? '', e.messageId].map(v => cell(String(v))).join(','),
  );
  return [head.join(','), ...lines].join('\r\n');
}
