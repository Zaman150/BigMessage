import 'server-only';
import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { db, schema } from '@/db';
import { bus } from './events';
import { HttpError } from './http';
import { getChannelFor, publishMessageChange } from './queries';
import type { CallDTO } from './types';

/*
 * Audio/video calls.
 * Media goes browser-to-browser over WebRTC (a full mesh, good for small team calls of up to ~6).
 * This server only keeps track of who is in each call and relays the WebRTC handshake
 * (offer / answer / ICE candidates) over the existing Server-Sent Events stream.
 * For bigger calls, swap the mesh for an SFU such as LiveKit; the call records stay the same.
 */

const { calls, callParticipants, messages } = schema;

/** A participant whose tab hasn't checked in for this long has dropped out. */
export const STALE_MS = 45_000;
/** How long an empty call stays open, so the person who started it has time to connect. */
const EMPTY_GRACE_MS = 60_000;

export function iceServers(): RTCIceServer[] {
  const list: RTCIceServer[] = [{ urls: (process.env.STUN_URLS ?? 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302').split(',') }];
  // A TURN server relays media when two people can't connect directly (strict office firewalls).
  if (process.env.TURN_URL) list.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  return list;
}

export async function getCall(callId: string) {
  const call = await db.query.calls.findFirst({ where: eq(calls.id, callId) });
  if (!call) throw new HttpError(404, 'Call not found');
  return call;
}

/** The call, if this person can see the chat it's in. */
export async function getCallFor(userId: string, callId: string) {
  const call = await getCall(callId);
  await getChannelFor(userId, call.channelId).catch(() => {
    throw new HttpError(404, 'Call not found');
  });
  return call;
}

export async function activeParticipants(callId: string) {
  return db.select().from(callParticipants).where(and(eq(callParticipants.callId, callId), isNull(callParticipants.leftAt)));
}

export async function endCall(call: typeof calls.$inferSelect) {
  const now = Date.now();
  const res = await db.update(calls).set({ endedAt: now }).where(and(eq(calls.id, call.id), isNull(calls.endedAt))).returning({ id: calls.id });
  if (!res.length) return; // already ended
  await db.update(callParticipants).set({ leftAt: now }).where(and(eq(callParticipants.callId, call.id), isNull(callParticipants.leftAt)));
  const everyone = (await db.select({ userId: callParticipants.userId }).from(callParticipants).where(eq(callParticipants.callId, call.id))).map(p => p.userId);
  const msg = await db.query.messages.findFirst({ where: eq(messages.id, call.messageId) });
  if (msg) {
    await db
      .update(messages)
      .set({ meta: { ...msg.meta, call: { id: call.id, media: call.media, endedAt: now, participants: everyone } } })
      .where(eq(messages.id, msg.id));
    publishMessageChange(msg);
  }
  bus.publish({ type: 'call', channelId: call.channelId, callId: call.id, action: 'end', userId: call.startedById, media: call.media });
}

let lastSweep = 0;
/** Drops participants whose tab went quiet and ends calls that are empty. Cheap; runs at most every 5s. */
export async function sweepCalls(force = false) {
  const now = Date.now();
  if (!force && now - lastSweep < 5000) return;
  lastSweep = now;
  const open = await db.select().from(calls).where(isNull(calls.endedAt));
  if (!open.length) return;
  const ids = open.map(c => c.id);
  const stale = await db
    .select()
    .from(callParticipants)
    .where(and(inArray(callParticipants.callId, ids), isNull(callParticipants.leftAt), lt(callParticipants.lastSeenAt, now - STALE_MS)));
  for (const p of stale) {
    await db.update(callParticipants).set({ leftAt: p.lastSeenAt }).where(and(eq(callParticipants.callId, p.callId), eq(callParticipants.userId, p.userId)));
    const call = open.find(c => c.id === p.callId)!;
    bus.publish({ type: 'call', channelId: call.channelId, callId: call.id, action: 'leave', userId: p.userId, tabId: p.tabId, media: call.media });
  }
  for (const call of open) {
    if (now - call.startedAt < EMPTY_GRACE_MS) continue;
    if (!(await activeParticipants(call.id)).length) await endCall(call);
  }
}

/** Calls still going on in the given chats. */
export async function activeCalls(channelIds: string[]): Promise<CallDTO[]> {
  if (!channelIds.length) return [];
  await sweepCalls();
  const open = await db.select().from(calls).where(and(isNull(calls.endedAt), inArray(calls.channelId, channelIds)));
  if (!open.length) return [];
  const parts = await db.select().from(callParticipants).where(and(inArray(callParticipants.callId, open.map(c => c.id)), isNull(callParticipants.leftAt)));
  return open.map(c => ({
    id: c.id,
    channelId: c.channelId,
    media: c.media,
    startedById: c.startedById,
    startedAt: c.startedAt,
    participants: parts.filter(p => p.callId === c.id).sort((a, b) => a.joinedAt - b.joinedAt).map(p => p.userId),
  }));
}
