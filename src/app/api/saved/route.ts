import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle } from '@/lib/http';
import { listChannels, toDTOs } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import type { SearchHit } from '@/lib/types';

export const GET = handle(async () => {
  const me = await requireUser();
  const visible = (await listChannels(me)).map(c => c.id);
  if (!visible.length) return { hits: [] };
  const rows = await db
    .select({ m: schema.messages })
    .from(schema.savedMessages)
    .innerJoin(schema.messages, eq(schema.messages.id, schema.savedMessages.messageId))
    .where(and(eq(schema.savedMessages.userId, me), isNull(schema.messages.deletedAt), inArray(schema.messages.channelId, visible)))
    .orderBy(desc(schema.savedMessages.createdAt));
  const dtos = await toDTOs(me, rows.map(r => r.m));
  const hits: SearchHit[] = dtos.map(m => ({ channelId: m.channelId, message: m }));
  return { hits };
});
