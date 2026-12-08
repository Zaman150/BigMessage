import fs from 'node:fs/promises';
import { and, eq, isNull, like } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle, HttpError } from '@/lib/http';
import { canAccess } from '@/lib/queries';
import { requireUser } from '@/lib/session';

type Ctx = { params: Promise<{ id: string }> };

/** Serves a file to its uploader or to anyone who can see a message it's attached to. */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const file = await db.query.files.findFirst({ where: eq(schema.files.id, id) });
  if (!file) throw new HttpError(404, 'File not found');
  let allowed = file.uploadedById === me;
  if (!allowed) {
    const refs = await db.select({ channelId: schema.messages.channelId }).from(schema.messages)
      .where(and(like(schema.messages.meta, `%${id}%`), isNull(schema.messages.deletedAt)));
    for (const r of refs) if (await canAccess(me, r.channelId)) { allowed = true; break; }
  }
  if (!allowed) throw new HttpError(404, 'File not found');
  const data = await fs.readFile(file.path);
  const inline = /^(image|audio|video)\//.test(file.mime) || file.mime === 'application/pdf';
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(data.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(file.name)}"`,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
