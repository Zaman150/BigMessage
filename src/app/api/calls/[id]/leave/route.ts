import { and, eq, isNull } from 'drizzle-orm';
import { db, schema } from '@/db';
import { activeParticipants, endCall, getCall } from '@/lib/calls';
import { bus } from '@/lib/events';
import { handle, readJson, str } from '@/lib/http';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };
const { callParticipants } = schema;

/** Leaves a call (also sent by navigator.sendBeacon when the tab closes). The last one out ends it. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const tabId = str((await readJson<{ tabId?: string }>(req)).tabId, 'tabId', 64);
  const call = await getCall(id);
  const left = await db
    .update(callParticipants)
    .set({ leftAt: Date.now() })
    .where(and(eq(callParticipants.callId, id), eq(callParticipants.userId, me), eq(callParticipants.tabId, tabId), isNull(callParticipants.leftAt)))
    .returning({ userId: callParticipants.userId });
  if (left.length) bus.publish({ type: 'call', channelId: call.channelId, callId: id, action: 'leave', userId: me, tabId, media: call.media });
  if (!call.endedAt && !(await activeParticipants(id)).length) await endCall(call);
  return { ok: true };
});
