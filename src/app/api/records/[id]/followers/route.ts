import { handle, readJson } from '@/lib/http';
import { setFollowing } from '@/lib/rooms';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/** Follow or unfollow a deal or contact. Without userId it's you. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { userId, follow } = await readJson<{ userId?: string; follow?: boolean }>(req);
  return setFollowing(me, id, typeof userId === 'string' && userId ? userId : me, follow !== false);
});
