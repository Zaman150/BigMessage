/**
 * Where the database lives.
 * - DATABASE_URL set: use it (e.g. a Turso/libSQL URL with DATABASE_AUTH_TOKEN).
 * - On Vercel without DATABASE_URL: /tmp is the only writable folder, so use a file there.
 *   It is per-instance and resets on cold starts; set DATABASE_URL for data that persists.
 * - Locally: ./data/bigmouth.db
 */
export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.VERCEL) return 'file:/tmp/bigmouth.db';
  return 'file:./data/bigmouth.db';
}

/** Folder for uploaded files. On Vercel only /tmp is writable. */
export function uploadDir() {
  return process.env.VERCEL ? '/tmp/bigmouth-uploads' : 'data/uploads';
}
