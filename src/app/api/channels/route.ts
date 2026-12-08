import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { bus } from '@/lib/events';
import { handle, HttpError, readJson, str } from '@/lib/http';
import { createMessage } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Body = { kind?: 'channel' | 'dm'; name?: string; isPrivate?: boolean; topic?: string; userId?: string };

/** Create a channel, or open (find-or-create) a DM with one teammate. */
export const POST = handle(async (req: Request) => {
  const me = await requireUser();
  const body = await readJson<Body>(req);

  if (body.kind === 'dm') {
    const other = str(body.userId, 'userId', 64);
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, other) });
    if (!user || user.kind !== 'human' || other === me) throw new HttpError(400, 'Pick a teammate');
    const mine = await db.select({ id: schema.channelMembers.channelId }).from(schema.channelMembers).where(eq(schema.channelMembers.userId, me));
    if (mine.length) {
      const dms = await db.select().from(schema.channels).where(and(eq(schema.channels.kind, 'dm'), inArray(schema.channels.id, mine.map(m => m.id))));
      for (const dm of dms) {
        const members = await db.select().from(schema.channelMembers).where(eq(schema.channelMembers.channelId, dm.id));
        if (members.length === 2 && members.some(m => m.userId === other)) return { id: dm.id };
      }
    }
    const id = crypto.randomUUID();
    const now = Date.now();
    await db.insert(schema.channels).values({ id, kind: 'dm', createdById: me, createdAt: now });
    await db.insert(schema.channelMembers).values([
      { channelId: id, userId: me, lastReadAt: now },
      { channelId: id, userId: other, lastReadAt: now },
    ]);
    bus.publish({ type: 'channels' });
    return { id };
  }

  const name = str(body.name, 'name', 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!name) throw new HttpError(400, 'Give the channel a name');
  const exists = await db.query.channels.findFirst({ where: and(eq(schema.channels.kind, 'channel'), eq(schema.channels.name, name)) });
  if (exists) throw new HttpError(409, `#${name} already exists`);
  const id = crypto.randomUUID();
  const now = Date.now();
  const isPrivate = !!body.isPrivate;
  await db.insert(schema.channels).values({ id, kind: 'channel', name, topic: body.topic?.slice(0, 200) || null, isPrivate, createdById: me, createdAt: now });
  await db.insert(schema.channelMembers).values({ channelId: id, userId: me, lastReadAt: now });
  await createMessage({ channelId: id, authorId: 'bot', body: isPrivate ? `Private channel created. Only invited members can see it.` : `#${name} created. Everyone in the workspace can join.` });
  bus.publish({ type: 'channels' });
  return { id };
});
