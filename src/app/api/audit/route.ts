import { db, schema } from '@/db';
import { auditLog, toCsv } from '@/lib/audit';
import { handle } from '@/lib/http';
import { requireUser } from '@/lib/session';

/**
 * Audit log of message edits, deletes and restores. Admins and managers only.
 * Filters: ?action=edit|delete|restore &person=<userId> &chat=<channelId> &q=<text> &before=<ms cursor>
 * Add &format=csv to download it (up to 5,000 rows).
 */
export const GET = handle(async (req: Request) => {
  const me = await requireUser();
  const u = new URL(req.url);
  const p = (k: string) => u.searchParams.get(k)?.trim() || undefined;
  const csv = p('format') === 'csv';
  const res = await auditLog(me, {
    action: p('action'),
    actorId: p('person'),
    channelId: p('chat'),
    q: p('q')?.slice(0, 200),
    before: Number(p('before')) || undefined,
    limit: csv ? 5000 : 100,
  });
  if (!csv) return res;
  const people = new Map((await db.select().from(schema.users)).map(x => [x.id, x.name]));
  const body = '﻿' + toCsv(res.entries, id => people.get(id) ?? id);
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="bigmouth-message-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
