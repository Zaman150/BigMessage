import { handle, HttpError, readJson } from '@/lib/http';
import { createMessage, ensureMember, getMessageFor, threadReplies, toDTOs } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { message } = await getMessageFor(me, id);
  if (message.deletedAt) throw new HttpError(404, 'Message not found');
  const [parent] = await toDTOs(me, [message]);
  return { parent, replies: await threadReplies(me, id) };
});

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { message, channel } = await getMessageFor(me, id);
  if (message.parentId) throw new HttpError(400, 'Reply to the thread’s first message');
  const { body } = await readJson<{ body?: string }>(req);
  const text = (body ?? '').trim().slice(0, 4000);
  if (!text) throw new HttpError(400, 'Reply is empty');
  await ensureMember(me, channel.id);
  const reply = await createMessage({ channelId: channel.id, authorId: me, body: text, parentId: id });
  return { id: reply.id };
});
