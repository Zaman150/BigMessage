import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { bus } from '@/lib/events';
import { handle, HttpError, readJson } from '@/lib/http';
import { createMessage } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import { STAGES } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Change a deal's stage. Posts the change into the record room, and a win into #wins —
 * the same thing a CRM workflow's "Post to team chat" step does.
 */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const room = await db.query.channels.findFirst({ where: and(eq(schema.channels.kind, 'record'), eq(schema.channels.recordId, id)) });
  const member = room && (await db.query.channelMembers.findFirst({ where: and(eq(schema.channelMembers.channelId, room.id), eq(schema.channelMembers.userId, me)) }));
  const record = await db.query.records.findFirst({ where: eq(schema.records.id, id) });
  if (!record || !member) throw new HttpError(404, 'Record not found');

  const { stage } = await readJson<{ stage?: string }>(req);
  if (!stage || !(STAGES as readonly string[]).includes(stage)) throw new HttpError(400, 'Unknown stage');
  if (stage === record.stage) return { ok: true };

  await db.update(schema.records).set({ stage }).where(eq(schema.records.id, id));
  await createMessage({ channelId: room!.id, authorId: 'bot', kind: 'stage', meta: { stage: { from: record.stage ?? '—', to: stage, by: me } } });
  if (stage === 'Won') {
    const owner = await db.query.users.findFirst({ where: eq(schema.users.id, record.ownerId) });
    const wins = await db.query.channels.findFirst({ where: and(eq(schema.channels.kind, 'channel'), eq(schema.channels.name, 'wins')) });
    if (wins) await createMessage({ channelId: wins.id, authorId: 'bot', body: `Deal won · **${record.name}** · ${record.value ?? ''} · owner ${owner?.name ?? ''}`, meta: { card: record.id } });
  }
  bus.publish({ type: 'channels' });
  return { ok: true };
});
