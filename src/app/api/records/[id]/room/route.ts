import { handle, readJson } from '@/lib/http';
import { openRoom } from '@/lib/rooms';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Open (find or create) the room for a deal or contact. The room button next to a deal or
 * contact in the CRM calls this. Optional `body` posts a message; @mentioned teammates are added.
 */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { body } = await readJson<{ body?: string }>(req).catch(() => ({ body: undefined }));
  return openRoom(me, id, typeof body === 'string' ? body : undefined);
});
