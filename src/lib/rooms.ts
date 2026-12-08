import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { bus } from './events';
import { HttpError } from './http';
import { createMessage, ensureMember } from './queries';

const { records, recordFollowers, channels, users } = schema;
const TYPE = { deal: 'deal', contact: 'contact', company: 'company' } as const;

export async function getRecord(id: string) {
  const r = await db.query.records.findFirst({ where: eq(records.id, id) });
  if (!r) throw new HttpError(404, 'Record not found');
  return r;
}

export const findRoom = (recordId: string) =>
  db.query.channels.findFirst({ where: and(eq(channels.kind, 'record'), eq(channels.recordId, recordId)) });

/** The owner first, then followers. */
export async function recordPeople(recordId: string) {
  const r = await getRecord(recordId);
  const f = await db.select().from(recordFollowers).where(eq(recordFollowers.recordId, recordId));
  return [r.ownerId, ...f.map(x => x.userId).filter(u => u !== r.ownerId)];
}

/** Teammates @mentioned in a message, by first name. */
async function mentioned(text: string) {
  const names = [...text.matchAll(/(?:^|[\s(])@([A-Za-z]+)/g)].map(m => m[1].toLowerCase());
  if (!names.length) return [];
  const people = await db.select().from(users).where(eq(users.kind, 'human'));
  return people.filter(p => names.includes(p.first.toLowerCase()));
}

/**
 * Opens the room for a deal or contact, creating it on first use with the owner and followers.
 * Rooms are never made automatically; this is what the room button next to a deal or contact calls.
 * Whoever opens it becomes a follower. With a message, it is posted in the room, and anyone
 * @mentioned is added to the room and as a follower.
 */
export async function openRoom(userId: string, recordId: string, body?: string) {
  const record = await getRecord(recordId);
  if (record.type === 'company') throw new HttpError(400, 'Rooms are for deals and contacts');
  const me = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const tagged = body ? await mentioned(body) : [];
  let room = await findRoom(recordId);
  let created = false;

  if (!room) {
    const id = crypto.randomUUID();
    await db.insert(channels).values({ id, kind: 'record', recordId, createdById: userId, createdAt: Date.now() });
    for (const u of await recordPeople(recordId)) await ensureMember(u, id);
    room = (await findRoom(recordId))!;
    created = true;
    await createMessage({
      channelId: id,
      authorId: 'bot',
      body: `Room started by ${me?.name ?? 'a teammate'} for the ${TYPE[record.type]} **${record.name}**. The owner and followers are in here.`,
    });
  }
  const joined = !created && !(await db.query.channelMembers.findFirst({
    where: and(eq(schema.channelMembers.channelId, room.id), eq(schema.channelMembers.userId, userId)),
  }));
  await ensureMember(userId, room.id);
  // Being in the room and following the record go together, so unfollowing is how you leave.
  if (userId !== record.ownerId) await db.insert(recordFollowers).values({ recordId, userId, createdAt: Date.now() }).onConflictDoNothing();
  if (joined) await createMessage({ channelId: room.id, authorId: 'bot', body: `${me?.name ?? 'A teammate'} joined and is now following.` });

  // The opener has seen the "room started" / "joined" notes.
  await db.update(schema.channelMembers).set({ lastReadAt: Date.now() })
    .where(and(eq(schema.channelMembers.channelId, room.id), eq(schema.channelMembers.userId, userId)));

  for (const t of tagged) {
    if (t.id !== record.ownerId) await db.insert(recordFollowers).values({ recordId, userId: t.id, createdAt: Date.now() }).onConflictDoNothing();
    await ensureMember(t.id, room.id);
  }
  if (body?.trim()) await createMessage({ channelId: room.id, authorId: userId, body: body.trim().slice(0, 4000) });
  bus.publish({ type: 'channels' });
  return { id: room.id, created };
}

/** Follow or unfollow a record. Followers are added to (or leave) its room if it has one. */
export async function setFollowing(actorId: string, recordId: string, userId: string, follow: boolean) {
  const record = await getRecord(recordId);
  const who = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!who || who.kind !== 'human') throw new HttpError(400, 'Pick a teammate');
  if (userId === record.ownerId) throw new HttpError(400, `${who.name} owns ${record.name}`);
  const room = await findRoom(recordId);
  const actor = actorId === userId ? null : await db.query.users.findFirst({ where: eq(users.id, actorId) });
  if (follow) {
    await db.insert(recordFollowers).values({ recordId, userId, createdAt: Date.now() }).onConflictDoNothing();
    if (room) {
      await ensureMember(userId, room.id);
      await createMessage({ channelId: room.id, authorId: 'bot', body: actor ? `${actor.name} added @${who.first} as a follower.` : `${who.name} is now following.` });
    }
  } else {
    await db.delete(recordFollowers).where(and(eq(recordFollowers.recordId, recordId), eq(recordFollowers.userId, userId)));
    if (room) {
      await db.delete(schema.channelMembers).where(and(eq(schema.channelMembers.channelId, room.id), eq(schema.channelMembers.userId, userId)));
      await createMessage({ channelId: room.id, authorId: 'bot', body: actor ? `${actor.name} removed ${who.name} as a follower.` : `${who.name} stopped following.` });
    }
  }
  bus.publish({ type: 'channels' });
  return { ok: true };
}
