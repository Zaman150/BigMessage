import { messageHistory } from '@/lib/audit';
import { handle } from '@/lib/http';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/** Edit/delete history of one message, for its author and for admins/managers. */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  return messageHistory(me, id);
});
