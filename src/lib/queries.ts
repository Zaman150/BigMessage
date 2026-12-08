import 'server-only';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { activeCalls } from './calls';
import { bus } from './events';
import { HttpError } from './http';
import type { Bootstrap, ChannelDTO, MessageDTO, RecordDTO, UserDTO } from './types';

const { users, records, channels, channelMembers, messages, reactions, savedMessages } = schema;

/* ---------- access ---------- */

/**
 * Who can see a chat: members of it, or anyone for a public channel.
 * Deal and client rooms use membership: the owner and followers, plus anyone who opened the room.
 */
export async function getChannelFor(userId: string, channelId: string) {
  const ch = await db.query.channels.findFirst({ where: eq(channels.id, channelId) });
  if (!ch) throw new HttpError(404, 'Chat not found');
  const member = await db.query.channelMembers.findFirst({
    where: and(eq(channelMembers.channelId, channelId), eq(channelMembers.userId, userId)),
  });
  if (!member && !(ch.kind === 'channel' && !ch.isPrivate)) throw new HttpError(404, 'Chat not found');
  return { channel: ch, member };
}

export async function canAccess(userId: string, channelId: string) {
  try {
    await getChannelFor(userId, channelId);
    return true;
  } catch {
    return false;
  }
}

export async function ensureMember(userId: string, channelId: string) {
  await db.insert(channelMembers).values({ channelId, userId, lastReadAt: Date.now() }).onConflictDoNothing();
}

/* ---------- bootstrap ---------- */

export async function listUsers(): Promise<UserDTO[]> {
  const rows = await db.select().from(users).orderBy(asc(users.name));
  return rows.map(u => ({ ...u, online: u.kind !== 'human' || bus.isOnline(u.id) }));
}

export async function listRecords(): Promise<RecordDTO[]> {
  const [rows, followers, rooms] = await Promise.all([
    db.select().from(records).orderBy(asc(records.name)),
    db.select().from(schema.recordFollowers).orderBy(asc(schema.recordFollowers.createdAt)),
    db.select({ id: channels.id, recordId: channels.recordId }).from(channels).where(eq(channels.kind, 'record')),
  ]);
  const roomBy = new Map(rooms.map(r => [r.recordId, r.id]));
  return rows.map(r => ({
    ...r,
    followers: followers.filter(f => f.recordId === r.id && f.userId !== r.ownerId).map(f => f.userId),
    roomId: roomBy.get(r.id) ?? null,
  }));
}

export async function listChannels(userId: string): Promise<ChannelDTO[]> {
  const me = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const mentionLike = `%@${me?.first ?? '__none__'}%`;

  const memberRows = await db.select().from(channelMembers);
  const membersBy = new Map<string, string[]>();
  for (const m of memberRows) membersBy.set(m.channelId, [...(membersBy.get(m.channelId) ?? []), m.userId]);

  const visible = await db
    .select()
    .from(channels)
    .where(
      or(
        and(eq(channels.kind, 'channel'), eq(channels.isPrivate, false)),
        inArray(channels.id, db.select({ id: channelMembers.channelId }).from(channelMembers).where(eq(channelMembers.userId, userId))),
      ),
    )
    .orderBy(asc(channels.createdAt), asc(channels.name));

  const counts = await db.all<{ channel_id: string; unread: number; mentions: number }>(sql`
    select m.channel_id,
           count(*) as unread,
           sum(case when m.body like ${mentionLike} then 1 else 0 end) as mentions
    from messages m
    join channel_members cm on cm.channel_id = m.channel_id and cm.user_id = ${userId}
    where m.parent_id is null and m.deleted_at is null and m.author_id != ${userId}
      and m.created_at > cm.last_read_at
      and (m.ephemeral_for is null or m.ephemeral_for = ${userId})
    group by m.channel_id`);
  const countBy = new Map(counts.map(c => [c.channel_id, c]));

  return visible.map(c => {
    const members = membersBy.get(c.id) ?? [];
    const cnt = countBy.get(c.id);
    return {
      id: c.id,
      kind: c.kind,
      name: c.name,
      topic: c.topic,
      isPrivate: c.isPrivate,
      isBotChannel: c.isBotChannel,
      recordId: c.recordId,
      members,
      joined: members.includes(userId),
      unread: Number(cnt?.unread ?? 0),
      mentions: Number(cnt?.mentions ?? 0),
    };
  });
}

export async function bootstrap(userId: string): Promise<Bootstrap> {
  const [u, r, c, saved] = await Promise.all([
    listUsers(),
    listRecords(),
    listChannels(userId),
    db.all<{ n: number }>(sql`select count(*) as n from saved_messages s join messages m on m.id = s.message_id where s.user_id = ${userId} and m.deleted_at is null`),
  ]);
  const calls = await activeCalls(c.map(x => x.id));
  return { me: userId, users: u, records: r, channels: c, calls, savedCount: Number(saved[0]?.n ?? 0) };
}

/* ---------- messages ---------- */

type MessageRow = typeof messages.$inferSelect;

export async function toDTOs(userId: string, rows: MessageRow[]): Promise<MessageDTO[]> {
  if (!rows.length) return [];
  const ids = rows.map(r => r.id);
  const [reacts, replyStats, saved] = await Promise.all([
    db.select().from(reactions).where(inArray(reactions.messageId, ids)).orderBy(asc(reactions.createdAt)),
    db
      .select({ parentId: messages.parentId, n: sql<number>`count(*)`, last: sql<number>`max(${messages.createdAt})` })
      .from(messages)
      .where(and(inArray(messages.parentId, ids), isNull(messages.deletedAt)))
      .groupBy(messages.parentId),
    db.select().from(savedMessages).where(and(inArray(savedMessages.messageId, ids), eq(savedMessages.userId, userId))),
  ]);
  const savedSet = new Set(saved.map(s => s.messageId));
  const replyBy = new Map(replyStats.map(r => [r.parentId!, r]));
  const reactBy = new Map<string, Map<string, string[]>>();
  for (const r of reacts) {
    const m = reactBy.get(r.messageId) ?? new Map<string, string[]>();
    m.set(r.emoji, [...(m.get(r.emoji) ?? []), r.userId]);
    reactBy.set(r.messageId, m);
  }
  return rows.map(r => ({
    id: r.id,
    channelId: r.channelId,
    authorId: r.authorId,
    parentId: r.parentId,
    kind: r.kind,
    body: r.body,
    meta: r.meta ?? {},
    marks: r.marks ?? [],
    createdAt: r.createdAt,
    editedAt: r.editedAt,
    reactions: [...(reactBy.get(r.id) ?? new Map()).entries()].map(([emoji, userIds]) => ({ emoji, userIds })),
    replyCount: Number(replyBy.get(r.id)?.n ?? 0),
    lastReplyAt: replyBy.get(r.id)?.last ?? null,
    saved: savedSet.has(r.id),
    ephemeral: !!r.ephemeralFor,
  }));
}

const visibleTo = (userId: string) => and(isNull(messages.deletedAt), or(isNull(messages.ephemeralFor), eq(messages.ephemeralFor, userId)));

export async function channelMessages(userId: string, channelId: string, limit = 200) {
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.channelId, channelId), isNull(messages.parentId), visibleTo(userId)))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return toDTOs(userId, rows.reverse());
}

export async function threadReplies(userId: string, parentId: string) {
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.parentId, parentId), visibleTo(userId)))
    .orderBy(asc(messages.createdAt));
  return toDTOs(userId, rows);
}

export async function getMessageFor(userId: string, messageId: string) {
  const m = await db.query.messages.findFirst({ where: eq(messages.id, messageId) });
  if (!m || (m.ephemeralFor && m.ephemeralFor !== userId)) throw new HttpError(404, 'Message not found');
  const { channel } = await getChannelFor(userId, m.channelId);
  return { message: m, channel };
}

/** Inserts a message and tells every connected client. */
export async function createMessage(input: {
  channelId: string;
  authorId: string;
  body?: string;
  kind?: 'text' | 'stage' | 'ask' | 'call';
  parentId?: string | null;
  meta?: MessageRow['meta'];
  marks?: MessageRow['marks'];
  ephemeralFor?: string | null;
}) {
  const row = {
    id: crypto.randomUUID(),
    channelId: input.channelId,
    authorId: input.authorId,
    parentId: input.parentId ?? null,
    kind: input.kind ?? 'text',
    body: input.body ?? '',
    meta: input.meta ?? {},
    marks: input.marks ?? [],
    ephemeralFor: input.ephemeralFor ?? null,
    createdAt: Date.now(),
  };
  await db.insert(messages).values(row);
  if (input.authorId !== 'bot' && input.authorId !== 'ai' && !row.parentId) {
    await db
      .update(channelMembers)
      .set({ lastReadAt: row.createdAt })
      .where(and(eq(channelMembers.channelId, row.channelId), eq(channelMembers.userId, input.authorId)));
  }
  bus.publish({ type: 'message', channelId: row.channelId, messageId: row.id, parentId: row.parentId, onlyUserId: row.ephemeralFor ?? undefined });
  return row;
}

export function publishMessageChange(m: Pick<MessageRow, 'id' | 'channelId' | 'parentId' | 'ephemeralFor'>) {
  bus.publish({ type: 'message', channelId: m.channelId, messageId: m.id, parentId: m.parentId, onlyUserId: m.ephemeralFor ?? undefined });
}

/** Finds #Tag references in text and returns matching record ids. */
export async function recordTags(text: string) {
  const tags = [...text.matchAll(/(?:^|[\s(])#([A-Za-z]+)\b/g)].map(m => m[1].toLowerCase());
  if (!tags.length) return [];
  const all = await db.select({ id: records.id, tag: records.tag }).from(records);
  return tags.map(t => all.find(r => r.tag.toLowerCase() === t)?.id).filter((x): x is string => !!x);
}
