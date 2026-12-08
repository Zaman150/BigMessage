import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { setNextTask } from '@/lib/commands';
import { handle, HttpError, readJson } from '@/lib/http';
import { getMessageFor, publishMessageChange } from '@/lib/queries';
import { requireUser } from '@/lib/session';
import type { Mark } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const tomorrowAt9 = () => {
  const d = new Date(Date.now() + 86_400_000);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
};

/** Turn a message into CRM work: task, record note, reminder — or save it. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireUser();
  const { id } = await params;
  const { message, channel } = await getMessageFor(me, id);
  const { action } = await readJson<{ action?: string }>(req);
  const record = channel.recordId ? await db.query.records.findFirst({ where: eq(schema.records.id, channel.recordId) }) : undefined;
  const plain = (message.body || message.marks.map(m => m.text).join(' ') || 'Follow up').replace(/\*\*/g, '').replace(/[@#](\w)/g, '$1');
  const title = short(plain, 60);
  const addMark = async (mark: Mark) => {
    await db.update(schema.messages).set({ marks: [...message.marks, mark] }).where(eq(schema.messages.id, id));
    publishMessageChange(message);
  };

  switch (action) {
    case 'task': {
      await db.insert(schema.tasks).values({ id: crypto.randomUUID(), title, dueAt: tomorrowAt9(), assigneeId: me, createdById: me, recordId: record?.id, messageId: id, createdAt: Date.now() });
      await addMark({ icon: 'check', text: `Task created · **${short(plain, 40)}** · due tomorrow` });
      if (record?.type === 'deal') await setNextTask(record.id, me, plain);
      return { toast: 'Task created from message' };
    }
    case 'log': {
      if (!record) throw new HttpError(400, 'Log to record works in deal and client chats');
      if (message.marks.some(m => m.icon === 'log')) return { toast: 'Already logged to this record' };
      await db.insert(schema.notes).values({ id: crypto.randomUUID(), recordId: record.id, authorId: me, body: plain, messageId: id, createdAt: Date.now() });
      await addMark({ icon: 'log', text: `Logged to ${record.name} timeline` });
      return { toast: `Logged to ${record.name}` };
    }
    case 'remind': {
      await db.insert(schema.tasks).values({ id: crypto.randomUUID(), kind: 'reminder', title, dueAt: tomorrowAt9(), assigneeId: me, createdById: me, recordId: record?.id, messageId: id, createdAt: Date.now() });
      return { toast: 'I’ll remind you about this tomorrow at 9:00' };
    }
    case 'save': {
      const where = and(eq(schema.savedMessages.messageId, id), eq(schema.savedMessages.userId, me));
      const existing = await db.query.savedMessages.findFirst({ where });
      if (existing) await db.delete(schema.savedMessages).where(where);
      else await db.insert(schema.savedMessages).values({ messageId: id, userId: me, createdAt: Date.now() });
      return { saved: !existing, toast: existing ? 'Removed from Saved' : 'Saved — find it under Saved' };
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
});
