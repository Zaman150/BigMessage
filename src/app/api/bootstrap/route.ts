import { handle } from '@/lib/http';
import { bootstrap } from '@/lib/queries';
import { requireUser } from '@/lib/session';

export const GET = handle(async () => bootstrap(await requireUser()));
