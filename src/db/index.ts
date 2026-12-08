import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from './schema';

export const DATABASE_URL = process.env.DATABASE_URL ?? 'file:./data/bigmouth.db';

function ensureDir(url: string) {
  if (!url.startsWith('file:')) return;
  const file = url.slice('file:'.length);
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
}

type G = { __bmClient?: Client; __bmDb?: LibSQLDatabase<typeof schema> };
const g = globalThis as G;

export function getClient() {
  if (!g.__bmClient) {
    ensureDir(DATABASE_URL);
    g.__bmClient = createClient({ url: DATABASE_URL, authToken: process.env.DATABASE_AUTH_TOKEN });
  }
  return g.__bmClient;
}

export const db: LibSQLDatabase<typeof schema> = g.__bmDb ?? (g.__bmDb = drizzle(getClient(), { schema }));
export { schema };
