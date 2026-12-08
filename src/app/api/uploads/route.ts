import fs from 'node:fs/promises';
import path from 'node:path';
import { db, schema } from '@/db';
import { uploadDir } from '@/db/url';
import { handle, HttpError } from '@/lib/http';
import { requireUser } from '@/lib/session';
import type { FileRef } from '@/lib/types';

const MAX = 15 * 1024 * 1024;
const UPLOAD_DIR = path.resolve(uploadDir());

/** Stores an attachment or voice note on disk. In production point this at S3/R2 with signed URLs. */
export const POST = handle(async (req: Request) => {
  const me = await requireUser();
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new HttpError(400, 'No file');
  if (file.size > MAX) throw new HttpError(413, 'Files can be up to 15 MB');
  const id = crypto.randomUUID();
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const p = path.join(UPLOAD_DIR, id);
  await fs.writeFile(p, Buffer.from(await file.arrayBuffer()));
  const name = (file.name || 'file').slice(0, 120);
  const mime = file.type || 'application/octet-stream';
  await db.insert(schema.files).values({ id, name, mime, size: file.size, path: p, uploadedById: me, createdAt: Date.now() });
  const ref: FileRef = { id, name, size: file.size, mime };
  return ref;
});
