import { and, desc, eq, inArray, isNull, like, or } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle } from '@/lib/http';
import { listChannels, toDTOs } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import type { SearchHit } from '@/lib/types';

/** Full-text-ish search across every chat the user can see. Swap for FTS5/OpenSearch at scale. */
export const GET = handle(async (req: Request) => {
  const me = await requireUser();
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100);
  if (!q) return { hits: [] };
  const visible = (await listChannels(me)).map(c => c.id);
  if (!visible.length) return { hits: [] };
  const pattern = `%${q.replace(/[%_]/g, s => '\\' + s)}%`;
  const rows = await db
    .select()
    .from(schema.messages)
    .where(and(
      inArray(schema.messages.channelId, visible),
      isNull(schema.messages.deletedAt),
      or(isNull(schema.messages.ephemeralFor), eq(schema.messages.ephemeralFor, me)),
      like(schema.messages.body, pattern),
    ))
    .orderBy(desc(schema.messages.createdAt))
    .limit(50);
  const dtos = await toDTOs(me, rows);
  const hits: SearchHit[] = dtos.map(m => ({ channelId: m.channelId, message: m }));
  return { hits };
});
