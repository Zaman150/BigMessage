import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle, HttpError, readJson, str } from '@/lib/http';
import { getMessageFor, publishMessageChange } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/** Toggles one emoji reaction for the signed-in user. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { message } = await getMessageFor(me, id);
  const emoji = str((await readJson<{ emoji?: string }>(req)).emoji, 'emoji', 16);
  if (!emoji) throw new HttpError(400, 'emoji is required');
  const where = and(eq(schema.reactions.messageId, id), eq(schema.reactions.userId, me), eq(schema.reactions.emoji, emoji));
  const existing = await db.query.reactions.findFirst({ where });
  if (existing) await db.delete(schema.reactions).where(where);
  else await db.insert(schema.reactions).values({ messageId: id, userId: me, emoji, createdAt: Date.now() });
  publishMessageChange(message);
  return { reacted: !existing };
});
