/**
 * Applies migrations in ./drizzle, then seeds sample data if the database is empty.
 *   npm run predev        -> migrate + seed when empty (runs before `npm run dev`)
 *   npm run db:reset      -> delete the local database and start over
 */
import fs from 'node:fs';
import path from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { sql } from 'drizzle-orm';

async function main() {
  const reset = process.argv.includes('--reset');
  const url = process.env.DATABASE_URL ?? 'file:./data/bigmouth.db';
  if (reset && url.startsWith('file:')) {
    const file = path.resolve(url.slice('file:'.length));
    for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
    fs.rmSync(path.resolve('data/uploads'), { recursive: true, force: true });
    console.log('Deleted local database.');
  }

  const { db } = await import('./index');
  const { seed } = await import('./seed');
  await migrate(db, { migrationsFolder: path.resolve('drizzle') });

  const [{ count }] = await db.all<{ count: number }>(sql`select count(*) as count from users`);
  if (Number(count) === 0) {
    await seed();
    console.log('Seeded sample workspace.');
  } else {
    console.log('Database up to date.');
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
