import { and, eq, isNull, ne } from 'drizzle-orm';
import { db, schema } from '@/db';
import { activeCalls, getCallFor, iceServers } from '@/lib/calls';
import { bus } from '@/lib/events';
import { handle, HttpError, readJson, str } from '@/lib/http';
import { ensureMember } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };
const { callParticipants } = schema;

/**
 * Joins a call from one browser tab. Returns the people already in it: the new tab
 * sends each of them a WebRTC offer. Joining from a second tab moves you to that tab.
 */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const tabId = str((await readJson<{ tabId?: string }>(req)).tabId, 'tabId', 64);
  const call = await getCallFor(me, id);
  if (call.endedAt) throw new HttpError(410, 'This call has ended');
  await ensureMember(me, call.channelId);

  const now = Date.now();
  await db
    .insert(callParticipants)
    .values({ callId: call.id, userId: me, tabId, joinedAt: now, lastSeenAt: now })
    .onConflictDoUpdate({ target: [callParticipants.callId, callParticipants.userId], set: { tabId, lastSeenAt: now, leftAt: null } });

  const peers = await db
    .select({ userId: callParticipants.userId, tabId: callParticipants.tabId })
    .from(callParticipants)
    .where(and(eq(callParticipants.callId, call.id), isNull(callParticipants.leftAt), ne(callParticipants.userId, me)));

  bus.publish({ type: 'call', channelId: call.channelId, callId: call.id, action: 'join', userId: me, tabId, media: call.media });
  const [dto] = await activeCalls([call.channelId]);
  return { call: dto, peers, iceServers: iceServers() };
});
