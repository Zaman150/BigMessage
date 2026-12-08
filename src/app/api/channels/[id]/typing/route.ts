import { bus } from '@/lib/events';
import { handle } from '@/lib/http';
import { getChannelFor } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  await getChannelFor(me, id);
  bus.publish({ type: 'typing', channelId: id, userId: me });
  return { ok: true };
});
