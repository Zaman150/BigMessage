/**
 * Applies migrations in ./drizzle, then seeds sample data if the database is empty.
 *   npm run predev        -> migrate + seed when empty (runs before `npm run dev`)
 *   npm run db:reset      -> delete the local database and start over
 */
import fs from 'node:fs';
import path from 'node:path';
import { databaseUrl, uploadDir } from './url';

async function main() {
  const reset = process.argv.includes('--reset');
  const url = databaseUrl();
  if (reset && url.startsWith('file:')) {
    const file = path.resolve(url.slice('file:'.length));
    for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
    fs.rmSync(path.resolve(uploadDir()), { recursive: true, force: true });
    console.log('Deleted local database.');
  }

  const { setupDatabase } = await import('./ready');
  console.log((await setupDatabase()) ? 'Seeded sample workspace.' : 'Database up to date.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
