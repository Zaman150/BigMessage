import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { db } from './index';
import { seed } from './seed';

/** Applies migrations and loads sample data if the database is empty. */
export async function setupDatabase() {
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  const [{ count }] = await db.all<{ count: number }>(sql`select count(*) as count from users`);
  if (Number(count) > 0) return false;
  await seed();
  return true;
}

const g = globalThis as { __bmReady?: Promise<unknown> };

/**
 * Runs setupDatabase once per server process. Needed on hosts like Vercel, where the
 * database may be a fresh file in /tmp that the build step never touched.
 */
export function ensureDatabase() {
  g.__bmReady ??= setupDatabase().catch(err => {
    g.__bmReady = undefined;
    throw err;
  });
  return g.__bmReady;
}
