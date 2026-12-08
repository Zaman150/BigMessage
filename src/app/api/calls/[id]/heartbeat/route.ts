import { and, eq, isNull } from 'drizzle-orm';
import { db, schema } from '@/db';
import { sweepCalls } from '@/lib/calls';
import { handle, readJson, str } from '@/lib/http';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };
const { callParticipants } = schema;

/** Sent every 15s by a tab that's in a call. inCall: false tells the tab it was dropped. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const tabId = str((await readJson<{ tabId?: string }>(req)).tabId, 'tabId', 64);
  const rows = await db
    .update(callParticipants)
    .set({ lastSeenAt: Date.now() })
    .where(and(eq(callParticipants.callId, id), eq(callParticipants.userId, me), eq(callParticipants.tabId, tabId), isNull(callParticipants.leftAt)))
    .returning({ userId: callParticipants.userId });
  await sweepCalls();
  return { inCall: rows.length > 0 };
});
