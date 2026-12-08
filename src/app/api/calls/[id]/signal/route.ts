import { and, eq, isNull } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getCall } from '@/lib/calls';
import { bus } from '@/lib/events';
import { handle, HttpError, readJson, str } from '@/lib/http';
import { requireUser } from '@/lib/session';
import type { RtcSignal } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };
const { callParticipants } = schema;

const inCall = (callId: string, userId: string, tabId: string) =>
  db.query.callParticipants.findFirst({
    where: and(eq(callParticipants.callId, callId), eq(callParticipants.userId, userId), eq(callParticipants.tabId, tabId), isNull(callParticipants.leftAt)),
  });

function validSignal(s: unknown): s is RtcSignal {
  if (!s || typeof s !== 'object') return false;
  const v = s as Record<string, unknown>;
  if (v.kind === 'offer' || v.kind === 'answer') return typeof v.sdp === 'string' && v.sdp.length < 200_000;
  if (v.kind === 'ice') return !!v.candidate && typeof v.candidate === 'object' && JSON.stringify(v.candidate).length < 4000;
  if (v.kind === 'state') return typeof v.mic === 'boolean' && typeof v.cam === 'boolean' && typeof v.screen === 'boolean';
  return false;
}

/** Relays one WebRTC handshake message to another tab in the same call. Both ends must be in the call. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const b = await readJson<{ fromTab?: string; toUser?: string; toTab?: string; signal?: unknown }>(req);
  const fromTab = str(b.fromTab, 'fromTab', 64);
  const toUser = str(b.toUser, 'toUser', 64);
  const toTab = str(b.toTab, 'toTab', 64);
  if (!validSignal(b.signal)) throw new HttpError(400, 'Bad signal');
  const call = await getCall(id);
  if (call.endedAt) throw new HttpError(410, 'This call has ended');
  if (!(await inCall(id, me, fromTab))) throw new HttpError(409, 'You are not in this call');
  if (!(await inCall(id, toUser, toTab))) throw new HttpError(409, 'They have left the call');
  bus.publish({ type: 'rtc', callId: id, fromUser: me, fromTab, toUser, toTab, signal: b.signal });
  return { ok: true };
});
