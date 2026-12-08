import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { HttpError } from './http';

/*
 * Demo sign-in: pick a teammate and get a signed cookie.
 * In BigMouth this is replaced by the CRM's existing session — only getSessionUserId() needs to change.
 */
const COOKIE = 'bm_session';
const SECRET = process.env.SESSION_SECRET ?? 'dev-secret-change-me';

const sign = (v: string) => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');

export function sessionCookie(userId: string) {
  return {
    name: COOKIE,
    value: `${userId}.${sign(userId)}`,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  };
}
export const SESSION_COOKIE = COOKIE;

export async function getSessionUserId(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf('.');
  if (i < 1) return null;
  const id = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  const expected = sign(id);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  return user && user.kind === 'human' ? user.id : null;
}

export async function requireUser(): Promise<string> {
  const id = await getSessionUserId();
  if (!id) throw new HttpError(401, 'Not signed in');
  return id;
}
