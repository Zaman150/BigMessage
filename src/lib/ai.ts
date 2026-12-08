import 'server-only';
import { and, asc, eq, isNull, or } from 'drizzle-orm';
import { db, schema } from '@/db';

/*
 * BigMouth AI — catch-ups, summaries and /ask answers.
 * This version is rule-based so the app runs with no API keys: it reads the chat,
 * the linked CRM record and open tasks, and picks out what matters.
 * To use a language model, replace the three exported functions; the inputs they
 * gather (messages, record, tasks) are exactly the context a model prompt needs.
 */

const { messages, users, records, tasks } = schema;
const clean = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const trim = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const STOP = new Set('the a an and or but if is are was were be to of in on for with at by from this that these those it its as can could would should will what whats when where who why how do does did have has had you your our we they them their about any there here just than then into over also please'.split(' '));

async function context(channelId: string, userId: string) {
  const ch = await db.query.channels.findFirst({ where: eq(schema.channels.id, channelId) });
  const people = new Map((await db.select().from(users)).map(u => [u.id, u]));
  const record = ch?.recordId ? await db.query.records.findFirst({ where: eq(records.id, ch.recordId) }) : undefined;
  const openTasks = record
    ? await db.select().from(tasks).where(and(eq(tasks.recordId, record.id), eq(tasks.done, false), eq(tasks.kind, 'task')))
    : [];
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.channelId, channelId), isNull(messages.deletedAt), or(isNull(messages.ephemeralFor), eq(messages.ephemeralFor, userId))))
    .orderBy(asc(messages.createdAt));
  const name = (id: string) => (id === userId ? 'you' : people.get(id)?.first ?? 'Someone');
  const describe = (m: (typeof rows)[number]) =>
    m.kind === 'stage' && m.meta.stage ? `stage moved ${m.meta.stage.from} → ${m.meta.stage.to}`
      : m.kind === 'call' && m.meta.call ? `started a ${m.meta.call.media} call`
      : clean(m.body || m.marks.map(x => x.text).join(' · '));
  return { ch, record, openTasks, rows, people, name, describe };
}

function recordFacts(r: typeof records.$inferSelect, owner: string) {
  if (r.type === 'deal') return `${r.name} is in ${r.stage} at ${r.value}, owned by ${owner}, closing ${r.closeDate}.`;
  if (r.type === 'contact') return `${r.name} is ${r.title}, owned by ${owner}. ${r.lastTouch}. Preference: ${r.preference?.toLowerCase()}.`;
  return `${r.name} (${r.industry}) has ${r.pipeline}, currently at ${r.stage}, owned by ${owner}.`;
}

const IMPORTANT = /\b(approved?|agree[ds]?|done|decid|signed?|won|lost|due|deadline|by tomorrow|need[s]?|blocker|risk|%|\$\d)/i;

/** "What you missed" for messages after lastReadAt. Returns null when there's nothing to catch up on. */
export async function catchup(channelId: string, userId: string, lastReadAt: number): Promise<string | null> {
  const { rows, record, openTasks, name, describe } = await context(channelId, userId);
  const unread = rows.filter(m => !m.parentId && m.createdAt > lastReadAt && m.authorId !== userId);
  if (!unread.length) return null;
  // include thread replies that arrived while away
  const replies = rows.filter(m => m.parentId && m.createdAt > lastReadAt && m.authorId !== userId);
  const pool = [...unread, ...replies];
  const key = pool.filter(m => IMPORTANT.test(m.body)).slice(-2);
  const picks = (key.length ? key : pool.slice(-2)).map(m => `${name(m.authorId)}: “${trim(describe(m), 90)}”`);
  const mine = openTasks.filter(t => t.assigneeId === userId).map(t => `${t.title} (assigned to you)`);
  const count = unread.length + replies.length;
  return [
    `${count} new message${count === 1 ? '' : 's'} since you left.`,
    picks.join(' · ') + '.',
    mine.length ? `Open item: ${mine.join(', ')}.` : record?.type === 'deal' && record.nextTask ? `Next task: ${record.nextTask}.` : '',
  ].filter(Boolean).join(' ');
}

export async function summarize(channelId: string, userId: string): Promise<string> {
  const { rows, record, openTasks, people, name, describe } = await context(channelId, userId);
  if (!rows.length) return 'Nothing here yet to summarize.';
  const parts: string[] = [];
  if (record) parts.push(recordFacts(record, people.get(record.ownerId)?.name ?? 'someone'));
  const recent = rows.slice(-40);
  const key = recent.filter(m => IMPORTANT.test(m.body) || m.kind === 'stage');
  const picks = (key.length >= 2 ? key.slice(-4) : recent.slice(-3)).map(m => `${name(m.authorId)} — ${trim(describe(m), 80)}`);
  parts.push('Key points: ' + picks.join('; ') + '.');
  if (openTasks.length) parts.push('Open tasks: ' + openTasks.map(t => `${t.title} (${name(t.assigneeId)})`).join(', ') + '.');
  return parts.join(' ');
}

export async function answer(channelId: string, userId: string, question: string): Promise<string> {
  const { rows, record, openTasks, people, name, describe } = await context(channelId, userId);
  const q = question.toLowerCase();
  const SYN: Record<string, string[]> = { discount: ['%', 'off'], price: ['%', '$', 'quote'], pricing: ['%', '$', 'quote'], contract: ['clause', 'redline', 'sign'], legal: ['clause', 'redline'], demo: ['demo'] };
  const base = q.replace(/[^a-z0-9%$ ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
  const words = [...new Set(base.flatMap(w => [w, ...(SYN[w] ?? [])]))];
  const owner = record ? people.get(record.ownerId)?.name ?? 'someone' : '';

  const out: string[] = [];
  if (record && /(stage|status|value|worth|close|owner|who owns|where are we|overview|summary)/.test(q)) out.push(recordFacts(record, owner));
  if (/(next|todo|to do|task|owe|open item|follow)/.test(q)) {
    out.push(openTasks.length ? 'Open tasks: ' + openTasks.map(t => `${t.title} (${name(t.assigneeId)})`).join(', ') + '.' : 'No open tasks on this record.');
  }

  const scored = rows
    .filter(m => m.kind !== 'ask' && m.authorId !== 'ai' && (m.body || m.kind === 'stage'))
    .map(m => {
      const text = describe(m).toLowerCase();
      const score = words.reduce((s, w) => s + (text.includes(w) || (w.endsWith('s') && text.includes(w.slice(0, -1))) ? 1 : 0), 0);
      return { m, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || b.m.createdAt - a.m.createdAt)
    .slice(0, 3)
    .sort((a, b) => a.m.createdAt - b.m.createdAt);
  if (scored.length) out.push('From this chat: ' + scored.map(({ m }) => `${name(m.authorId)} — “${trim(describe(m), 100)}”`).join(' · '));

  if (!out.length) {
    if (record) out.push(recordFacts(record, owner));
    out.push('I couldn’t find anything in this chat about that. Try asking about the discount, next steps, the stage or a person.');
  }
  return out.join(' ');
}

/** Unread-since helper used by the messages route. */
export async function lastReadFor(channelId: string, userId: string) {
  const m = await db.query.channelMembers.findFirst({
    where: and(eq(schema.channelMembers.channelId, channelId), eq(schema.channelMembers.userId, userId)),
  });
  return m?.lastReadAt ?? Date.now();
}
