import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getAccess, logMessageEvent } from '@/lib/audit';
import { handle, HttpError, readJson } from '@/lib/http';
import { getChannelFor, getMessageFor, publishMessageChange } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import { canModerate } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

/**
 * { body } edits your own message. { restore: true } brings back a deleted message
 * (its author, or an admin/manager). Both are written to the audit trail.
 */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const input = await readJson<{ body?: string; restore?: boolean }>(req);
  const m = await db.query.messages.findFirst({ where: eq(schema.messages.id, id) });
  if (!m || (m.ephemeralFor && m.ephemeralFor !== me)) throw new HttpError(404, 'Message not found');

  if (input.restore) {
    if (m.authorId !== me) {
      const access = await getAccess(me);
      if (!canModerate(access)) throw new HttpError(404, 'Message not found');
      if (access !== 'admin') await getChannelFor(me, m.channelId);
    }
    if (!m.deletedAt) return { ok: true };
    await db.update(schema.messages).set({ deletedAt: null }).where(eq(schema.messages.id, id));
    await logMessageEvent(m, me, 'restore');
  } else {
    if (m.authorId !== me || m.deletedAt) throw new HttpError(404, 'Message not found');
    if (m.kind !== 'text') throw new HttpError(400, 'This message can’t be edited');
    const text = (input.body ?? '').trim().slice(0, 4000);
    if (!text) throw new HttpError(400, 'Message is empty');
    if (text === m.body) return { ok: true };
    await db.update(schema.messages).set({ body: text, editedAt: Date.now() }).where(eq(schema.messages.id, id));
    await logMessageEvent(m, me, 'edit', text);
  }
  publishMessageChange(m);
  return { ok: true };
});

/** Deletes a message. Authors can delete their own; admins and managers can remove anyone's. */
export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { message } = await getMessageFor(me, id);
  if (message.deletedAt) throw new HttpError(404, 'Message not found');
  if (message.authorId !== me && !canModerate(await getAccess(me))) throw new HttpError(403, 'You can only delete your own messages');
  await db.update(schema.messages).set({ deletedAt: Date.now() }).where(eq(schema.messages.id, id));
  await logMessageEvent(message, me, 'delete');
  publishMessageChange(message);
  return { ok: true, removedOther: message.authorId !== me };
});
