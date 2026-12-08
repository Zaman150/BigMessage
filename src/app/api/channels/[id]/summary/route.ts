import { summarize } from '@/lib/ai';
import { handle } from '@/lib/http';
import { getChannelFor } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  await getChannelFor(me, id);
  return { summary: await summarize(id, me) };
});
