import { inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { catchup, lastReadFor } from '@/lib/ai';
import { runCommand } from '@/lib/commands';
import { handle, HttpError, readJson } from '@/lib/http';
import { channelMessages, createMessage, ensureMember, getChannelFor, recordTags } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import type { FileRef } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { member } = await getChannelFor(me, id);
  const wantCatchup = new URL(req.url).searchParams.get('catchup') === '1';
  const [messages, summary] = await Promise.all([
    channelMessages(me, id),
    wantCatchup && member ? catchup(id, me, await lastReadFor(id, me)) : Promise.resolve(null),
  ]);
  return { messages, catchup: summary };
});

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { channel, member } = await getChannelFor(me, id);
  if (channel.isBotChannel) throw new HttpError(403, 'Only automations post here. Reply in a thread instead.');
  if (!member) await ensureMember(me, id);

  const body = await readJson<{ body?: string; fileIds?: string[] }>(req);
  const text = (body.body ?? '').trim().slice(0, 4000);
  const fileIds = Array.isArray(body.fileIds) ? body.fileIds.slice(0, 10).filter(x => typeof x === 'string') : [];
  if (!text && !fileIds.length) throw new HttpError(400, 'Message is empty');

  if (text.startsWith('/') && !fileIds.length) return runCommand(me, channel, text);

  let files: FileRef[] = [];
  if (fileIds.length) {
    const rows = await db.select().from(schema.files).where(inArray(schema.files.id, fileIds));
    files = rows.filter(f => f.uploadedById === me).map(f => ({ id: f.id, name: f.name, size: f.size, mime: f.mime }));
  }
  const card = (await recordTags(text)).find(r => r !== channel.recordId);
  const msg = await createMessage({ channelId: id, authorId: me, body: text, meta: { ...(card ? { card } : {}), ...(files.length ? { files } : {}) } });
  return { id: msg.id };
});

