import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Channel } from '@/db/schema';
import { answer } from './ai';
import { bus } from './events';
import { HttpError } from './http';
import { createMessage, ensureMember } from './queries';

const DAY = 86_400_000;
const tomorrowAt9 = () => {
  const d = new Date(Date.now() + DAY);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
};
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

export const COMMANDS = ['task', 'note', 'handoff', 'ask', 'remind'] as const;

/** Slash commands typed in the composer: /task, /note, /handoff, /ask, /remind. */
export async function runCommand(userId: string, channel: Channel, text: string) {
  const m = text.match(/^\/(\w+)\s*([\s\S]*)$/);
  if (!m) throw new HttpError(400, 'Not a command');
  const cmd = m[1].toLowerCase();
  const arg = m[2].trim();
  const record = channel.recordId ? await db.query.records.findFirst({ where: eq(schema.records.id, channel.recordId) }) : undefined;
  const needRecord = () => {
    throw new HttpError(400, `/${cmd} works in deal and client chats. Open a deal, contact or company chat first.`);
  };

  switch (cmd) {
    case 'task': {
      if (!arg) throw new HttpError(400, 'Add a title, e.g. /task Send the redline');
      const msg = await createMessage({
        channelId: channel.id,
        authorId: userId,
        marks: [{ icon: 'check', text: `Task created · **${arg}** · due tomorrow · assigned to you${record ? ` · on ${record.name}` : ''}` }],
      });
      await db.insert(schema.tasks).values({ id: crypto.randomUUID(), title: arg, dueAt: tomorrowAt9(), assigneeId: userId, createdById: userId, recordId: record?.id, messageId: msg.id, createdAt: Date.now() });
      if (record?.type === 'deal') await setNextTask(record.id, userId, arg);
      return { toast: 'Task created' };
    }
    case 'note': {
      if (!record) needRecord();
      if (!arg) throw new HttpError(400, 'Add the note, e.g. /note Prefers annual billing');
      const msg = await createMessage({ channelId: channel.id, authorId: userId, body: arg, marks: [{ icon: 'note', text: `Saved as a note on ${record!.name}` }] });
      await db.insert(schema.notes).values({ id: crypto.randomUUID(), recordId: record!.id, authorId: userId, body: arg, messageId: msg.id, createdAt: Date.now() });
      return { toast: `Note saved to ${record!.name}` };
    }
    case 'handoff': {
      if (!record) needRecord();
      const first = arg.match(/@?([A-Za-z]+)/)?.[1];
      const people = await db.select().from(schema.users);
      const to = first && people.find(p => p.kind === 'human' && p.first.toLowerCase() === first.toLowerCase());
      if (!to) throw new HttpError(400, 'Who should take it? e.g. /handoff @Ayesha');
      if (to.id === record!.ownerId) throw new HttpError(400, `${to.name} already owns ${record!.name}`);
      const from = people.find(p => p.id === record!.ownerId);
      const me = people.find(p => p.id === userId)!;
      await db.update(schema.records).set({ ownerId: to.id }).where(eq(schema.records.id, record!.id));
      // The new owner stops being a follower; the old owner stays on as one so they keep the context.
      await db.delete(schema.recordFollowers).where(and(eq(schema.recordFollowers.recordId, record!.id), eq(schema.recordFollowers.userId, to.id)));
      if (from) await db.insert(schema.recordFollowers).values({ recordId: record!.id, userId: from.id, createdAt: Date.now() }).onConflictDoNothing();
      await ensureMember(to.id, channel.id);
      await createMessage({ channelId: channel.id, authorId: 'bot', body: `Owner changed from **${from?.name ?? 'nobody'}** to **${to.name}** by ${me.name}. @${to.first} has been notified.` });
      bus.publish({ type: 'channels' });
      return { toast: `${record!.name} handed off to ${to.name}` };
    }
    case 'ask': {
      if (!arg) throw new HttpError(400, 'Ask a question, e.g. /ask what discount did we approve?');
      await createMessage({ channelId: channel.id, authorId: userId, body: arg, kind: 'ask' });
      bus.publish({ type: 'typing', channelId: channel.id, userId: 'ai' });
      const reply = await answer(channel.id, userId, arg);
      setTimeout(() => void createMessage({ channelId: channel.id, authorId: 'ai', body: reply }), 700);
      return {};
    }
    case 'remind': {
      const title = arg || 'Check this chat';
      await db.insert(schema.tasks).values({ id: crypto.randomUUID(), kind: 'reminder', title, dueAt: tomorrowAt9(), assigneeId: userId, createdById: userId, recordId: record?.id, createdAt: Date.now() });
      await createMessage({ channelId: channel.id, authorId: 'bot', body: `Got it — I’ll remind you tomorrow at 9:00${arg ? `: “${arg}”` : ''}.`, ephemeralFor: userId });
      return {};
    }
    default:
      throw new HttpError(400, `Unknown command /${cmd}. Try /task, /note, /handoff, /ask or /remind.`);
  }
}

export async function setNextTask(recordId: string, userId: string, title: string) {
  const me = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  await db.update(schema.records).set({ nextTask: `${short(title, 24)} · ${me?.first ?? ''}` }).where(eq(schema.records.id, recordId));
  bus.publish({ type: 'channels' });
}
