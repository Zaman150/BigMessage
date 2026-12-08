import { and, eq, or } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db, schema } from '@/db';
import { handle, HttpError, readJson, str } from '@/lib/http';
import { createMessage, recordTags } from '@/lib/queries';

/*
 * "Post to team chat" workflow step.
 *   curl -X POST localhost:3100/api/automations/post \
 *     -H 'x-automation-key: dev-automation-key' -H 'content-type: application/json' \
 *     -d '{"channel":"sales-floor","text":"New lead: **Initech** · assigned to Bilal Raza"}'
 */
export const POST = handle(async (req: Request) => {
  const expected = process.env.AUTOMATION_KEY ?? (process.env.NODE_ENV === 'production' ? '' : 'dev-automation-key');
  const given = req.headers.get('x-automation-key') ?? '';
  if (!expected || given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    throw new HttpError(401, 'Bad automation key');
  }
  const body = await readJson<{ channel?: string; text?: string }>(req);
  const target = str(body.channel, 'channel', 80).replace(/^#/, '');
  const text = str(body.text, 'text', 2000);
  const ch = await db.query.channels.findFirst({
    where: or(eq(schema.channels.id, target), and(eq(schema.channels.kind, 'channel'), eq(schema.channels.name, target))),
  });
  if (!ch) throw new HttpError(404, 'Channel not found');
  const card = (await recordTags(text))[0];
  const msg = await createMessage({ channelId: ch.id, authorId: 'bot', body: text, meta: card ? { card } : {} });
  return { id: msg.id };
});
