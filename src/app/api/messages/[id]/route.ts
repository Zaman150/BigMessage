import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle, HttpError, readJson } from '@/lib/http';
import { getMessageFor, publishMessageChange } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/** Edit your own message, or undo a delete with { restore: true }. */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const body = await readJson<{ body?: string; restore?: boolean }>(req);
  const m = await db.query.messages.findFirst({ where: eq(schema.messages.id, id) });
  if (!m || m.authorId !== me) throw new HttpError(404, 'Message not found');
  if (body.restore) {
    await db.update(schema.messages).set({ deletedAt: null }).where(eq(schema.messages.id, id));
  } else {
    if (m.deletedAt) throw new HttpError(404, 'Message not found');
    const text = (body.body ?? '').trim().slice(0, 4000);
    if (!text) throw new HttpError(400, 'Message is empty');
    await db.update(schema.messages).set({ body: text, editedAt: Date.now() }).where(eq(schema.messages.id, id));
  }
  publishMessageChange(m);
  return { ok: true };
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { message } = await getMessageFor(me, id);
  if (message.authorId !== me) throw new HttpError(403, 'You can only delete your own messages');
  await db.update(schema.messages).set({ deletedAt: Date.now() }).where(eq(schema.messages.id, id));
  publishMessageChange(message);
  return { ok: true };
});
