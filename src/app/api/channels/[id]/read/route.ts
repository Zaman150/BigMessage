import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle } from '@/lib/http';
import { getChannelFor } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/** Marks the chat read up to now (drives unread badges and catch-ups). */
export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { member } = await getChannelFor(me, id);
  if (member) {
    await db.update(schema.channelMembers).set({ lastReadAt: Date.now() })
      .where(and(eq(schema.channelMembers.channelId, id), eq(schema.channelMembers.userId, me)));
  }
  return { ok: true };
});
