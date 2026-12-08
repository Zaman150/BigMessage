import { db, schema } from '@/db';
import { activeCalls } from '@/lib/calls';
import { bus } from '@/lib/events';
import { handle, readJson } from '@/lib/http';
import { createMessage, ensureMember, getChannelFor } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import type { CallMedia } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

/** Starts an audio or video call in this chat, or returns the one already going on. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { channel } = await getChannelFor(me, id);
  const { media: raw } = await readJson<{ media?: string }>(req);
  const media: CallMedia = raw === 'audio' ? 'audio' : 'video';

  const [existing] = await activeCalls([channel.id]);
  if (existing) return { call: existing, existing: true };

  await ensureMember(me, channel.id);
  const callId = crypto.randomUUID();
  const msg = await createMessage({ channelId: channel.id, authorId: me, kind: 'call', meta: { call: { id: callId, media } } });
  const startedAt = Date.now();
  await db.insert(schema.calls).values({ id: callId, channelId: channel.id, startedById: me, media, messageId: msg.id, startedAt });
  bus.publish({ type: 'call', channelId: channel.id, callId, action: 'start', userId: me, media });
  return { call: { id: callId, channelId: channel.id, media, startedById: me, startedAt, participants: [] }, existing: false };
});
