import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { handle, HttpError, readJson, str } from '@/lib/http';
import { SESSION_COOKIE, sessionCookie } from '@/lib/session';

/** Demo sign-in as a seeded teammate. */
export const POST = handle(async (req: Request) => {
  const { userId } = await readJson<{ userId?: string }>(req);
  const id = str(userId, 'userId', 64);
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!user || user.kind !== 'human') throw new HttpError(404, 'User not found');
  const res = NextResponse.json({ ok: true });
  res.cookies.set(sessionCookie(user.id));
  return res;
});

export const DELETE = handle(async () => {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
