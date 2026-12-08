import { eq } from 'drizzle-orm';
import { db, schema } from './index';
import type { Mark, MessageMeta } from './schema';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/**
 * Sample workspace: one agency team, a few deals, contacts and companies, a handful of chats. All made up.
 * Only three records have rooms; the rest show how a room is opened on demand.
 */
export async function seed() {
  const now = Date.now();
  const ago = (m: number) => now - m * MIN;

  await db.insert(schema.users).values([
    { id: 'u-sam', name: 'Sam Lee', first: 'Sam', initials: 'SL', color: '#b8f35a', role: 'Account Executive' },
    { id: 'u-ayesha', name: 'Ayesha Khan', first: 'Ayesha', initials: 'AK', color: '#f5c26b', role: 'Head of Sales', access: 'admin' },
    { id: 'u-bilal', name: 'Bilal Raza', first: 'Bilal', initials: 'BR', color: '#7cc4ff', role: 'Account Executive', access: 'manager' },
    { id: 'u-fatima', name: 'Fatima N.', first: 'Fatima', initials: 'FN', color: '#c4a7ff', role: 'Finance', tag: 'Finance' },
    { id: 'u-omar', name: 'Omar Malik', first: 'Omar', initials: 'OM', color: '#ff9f7a', role: 'Solutions Engineer' },
    { id: 'bot', name: 'BigMouth Automations', first: 'Automations', initials: 'BM', color: '#2a3330', role: 'Workflow bot', kind: 'bot' },
    { id: 'ai', name: 'BigMouth AI', first: 'AI', initials: 'AI', color: '#1f2a1a', role: 'Assistant', kind: 'ai' },
  ]);

  // Deals point at a contact; contacts and deals point at a company. Sara has two deals.
  await db.insert(schema.records).values([
    { id: 'r-northwind', type: 'deal', tag: 'Northwind', name: 'Northwind renewal', ownerId: 'u-bilal', stage: 'Negotiation', value: '$24,000', closeDate: 'Dec 18', nextTask: 'Redline · Sam', contactId: 'r-sara', companyId: 'r-northwind-co' },
    { id: 'r-northwind-seats', type: 'deal', tag: 'NorthwindSeats', name: 'Northwind add-on seats', ownerId: 'u-sam', stage: 'Qualified', value: '$6,500', closeDate: 'Jan 15', nextTask: 'Seat count · Sam', contactId: 'r-sara', companyId: 'r-northwind-co' },
    { id: 'r-globex-exp', type: 'deal', tag: 'GlobexExpansion', name: 'Globex expansion', ownerId: 'u-bilal', stage: 'Proposal', value: '$41,000', closeDate: 'Jan 30', nextTask: 'Second demo · Omar', contactId: 'r-dan', companyId: 'r-globex' },
    { id: 'r-sara', type: 'contact', tag: 'SaraKim', name: 'Sara Kim', ownerId: 'u-ayesha', title: 'VP Operations · Northwind', lastTouch: 'Last email 2h ago', preference: 'Calls before 11am', initials: 'SK', companyId: 'r-northwind-co' },
    { id: 'r-dan', type: 'contact', tag: 'DanOrtiz', name: 'Dan Ortiz', ownerId: 'u-bilal', title: 'Head of Ops · Globex', lastTouch: 'Last call yesterday', preference: 'Email first', initials: 'DO', companyId: 'r-globex' },
    { id: 'r-priya', type: 'contact', tag: 'PriyaShah', name: 'Priya Shah', ownerId: 'u-sam', title: 'Founder · Initech', lastTouch: 'Form fill today', preference: 'WhatsApp', initials: 'PS' },
    { id: 'r-northwind-co', type: 'company', tag: 'NorthwindTraders', name: 'Northwind Traders', ownerId: 'u-ayesha', industry: 'Logistics', pipeline: '2 open deals' },
    { id: 'r-globex', type: 'company', tag: 'Globex', name: 'Globex Ltd', ownerId: 'u-bilal', industry: 'Manufacturing', pipeline: '1 open deal' },
  ]);
  const follow = (recordId: string, ...userIds: string[]) => userIds.map(userId => ({ recordId, userId, createdAt: ago(60 * 24 * 30) }));
  await db.insert(schema.recordFollowers).values([
    ...follow('r-northwind', 'u-sam', 'u-ayesha', 'u-fatima', 'u-omar'),
    ...follow('r-northwind-seats', 'u-bilal'),
    ...follow('r-globex-exp', 'u-sam', 'u-omar'),
    ...follow('r-sara', 'u-sam', 'u-bilal'),
    ...follow('r-dan', 'u-omar'),
  ]);

  const everyone = ['u-sam', 'u-ayesha', 'u-bilal', 'u-fatima', 'u-omar'];
  const ch = (id: string, kind: 'channel' | 'record' | 'dm' | 'group', extra: Partial<typeof schema.channels.$inferInsert> = {}) =>
    ({ id, kind, createdAt: ago(60 * 24 * 30), ...extra });
  await db.insert(schema.channels).values([
    ch('general', 'channel', { name: 'general', topic: 'Company-wide announcements and anything that isn’t a deal.' }),
    ch('sales-floor', 'channel', { name: 'sales-floor', topic: 'Live deal chatter, new leads and pipeline reviews.' }),
    ch('support-escalations', 'channel', { name: 'support-escalations', topic: 'Customer issues that need sales in the loop.' }),
    ch('wins', 'channel', { name: 'wins', topic: 'Posted automatically when a deal is won.', isBotChannel: true }),
    ch('rr-northwind', 'record', { recordId: 'r-northwind' }),
    ch('rr-sara', 'record', { recordId: 'r-sara' }),
    ch('rr-globex', 'record', { recordId: 'r-globex-exp' }),
    ch('dm-sam-ayesha', 'dm'),
    ch('dm-sam-bilal', 'dm'),
    ch('grp-ops', 'group', { name: 'Ops trio' }),
  ]);

  // lastRead for Sam is set so the sidebar opens with real unread counts.
  const members: Record<string, { users: string[]; samReadAt?: number }> = {
    general: { users: everyone },
    'sales-floor': { users: ['u-sam', 'u-ayesha', 'u-bilal', 'u-omar'], samReadAt: ago(130) },
    'support-escalations': { users: ['u-sam', 'u-omar', 'u-fatima'] },
    wins: { users: everyone },
    'rr-northwind': { users: everyone, samReadAt: ago(188) },
    'rr-sara': { users: ['u-sam', 'u-ayesha', 'u-bilal'], samReadAt: ago(130) },
    'rr-globex': { users: ['u-sam', 'u-bilal', 'u-omar'] },
    'dm-sam-ayesha': { users: ['u-sam', 'u-ayesha'] },
    'dm-sam-bilal': { users: ['u-sam', 'u-bilal'], samReadAt: ago(70) },
    'grp-ops': { users: ['u-sam', 'u-omar', 'u-fatima'], samReadAt: ago(90) },
  };
  await db.insert(schema.channelMembers).values(
    Object.entries(members).flatMap(([channelId, m]) =>
      m.users.map(userId => ({ channelId, userId, lastReadAt: userId === 'u-sam' && m.samReadAt ? m.samReadAt : now })),
    ),
  );

  let n = 0;
  type Seed = { channel: string; author: string; at: number; body?: string; kind?: 'text' | 'stage'; meta?: MessageMeta; marks?: Mark[]; parent?: string; id?: string; react?: Record<string, string[]> };
  const rows: Seed[] = [
    // #general
    { channel: 'general', author: 'u-omar', at: ago(60 * 22), body: 'Reminder: standup moves to 9:30 from Monday.', react: { '👍': ['u-ayesha', 'u-bilal', 'u-fatima'] } },
    { channel: 'general', author: 'u-fatima', at: ago(300), body: 'November expense reports are due Friday. Receipts go in the Finance folder.' },
    { channel: 'general', author: 'u-ayesha', at: ago(260), body: 'Big week — 3 renewals closing. Shout if you need a hand with pricing.', react: { '🔥': ['u-bilal', 'u-omar'] } },
    // #sales-floor
    { channel: 'sales-floor', author: 'bot', at: ago(240), body: 'New lead: **Initech** · website form · assigned to Bilal Raza' },
    { channel: 'sales-floor', author: 'u-bilal', at: ago(235), body: 'Grabbed it. Anyone worked with Initech before?' },
    { channel: 'sales-floor', author: 'u-omar', at: ago(120), body: 'Globex asked for a second demo next week — @Sam can you run it? I’ll prep the custom-fields part.' },
    { channel: 'sales-floor', author: 'u-ayesha', at: ago(100), body: 'Pipeline review at 4pm. Please update your stages before then.' },
    { channel: 'sales-floor', author: 'u-bilal', at: ago(80), body: '#GlobexExpansion is now at Proposal 🚀', meta: { card: 'r-globex-exp' }, react: { '🚀': ['u-ayesha'] } },
    // #support-escalations
    { channel: 'support-escalations', author: 'u-omar', at: ago(320), body: 'Northwind reported a calendar sync issue — ticket 4821. Flagging since they’re mid-renewal.' },
    { channel: 'support-escalations', author: 'u-omar', at: ago(280), body: 'Engineering has a fix going out tonight. I’ll confirm with Sara once it’s live.', react: { '🙏': ['u-sam'] } },
    // #wins
    { channel: 'wins', author: 'bot', at: ago(60 * 20), body: 'Deal won · **Acme Retail** · $12,400 · owner Ayesha Khan', react: { '🎉': ['u-bilal', 'u-fatima', 'u-omar', 'u-sam'] } },
    { channel: 'wins', author: 'bot', at: ago(200), body: 'Deal won · **Brightline Co** · $8,900 · owner Bilal Raza', react: { '🎉': ['u-ayesha'] } },
    // Northwind deal chat
    { channel: 'rr-northwind', author: 'bot', at: ago(190), kind: 'stage', meta: { stage: { from: 'Proposal', to: 'Negotiation', by: 'u-bilal' } } },
    { channel: 'rr-northwind', author: 'u-bilal', at: ago(185), id: 'msg-12pct', body: '@Ayesha can we go to 12% off if they sign annual? They are comparing us with two other CRMs.', react: { '👍': ['u-ayesha', 'u-omar'], '👀': ['u-fatima'] } },
    { channel: 'rr-northwind', author: 'u-ayesha', at: ago(178), parent: 'msg-12pct', body: 'Max 10%. Anything above needs finance.' },
    { channel: 'rr-northwind', author: 'u-fatima', at: ago(170), parent: 'msg-12pct', body: 'Agree with 10%. Make it annual prepay.' },
    { channel: 'rr-northwind', author: 'u-bilal', at: ago(159), parent: 'msg-12pct', body: 'Done, updating the quote.', marks: [{ icon: 'check', text: 'Task created · **Send revised quote** · due Wed' }] },
    { channel: 'rr-northwind', author: 'u-ayesha', at: ago(150), body: 'Approved up to 10%. Looping in their champion so you have context:', meta: { card: 'r-sara' } },
    { channel: 'rr-northwind', author: 'u-sam', at: ago(95), id: 'msg-redline', body: 'Call done. They want the auto-renew clause softened before signing. I will send the redline by tomorrow.' },
    // Sara Kim
    { channel: 'rr-sara', author: 'u-ayesha', at: ago(60 * 21), body: 'Sara prefers calls before 11am her time. Noting it here so we all see it.', marks: [{ icon: 'note', text: 'Saved as a note on Sara Kim' }] },
    { channel: 'rr-sara', author: 'bot', at: ago(120), body: 'Email opened · “Northwind renewal — revised terms” · by Sara Kim' },
    // Globex expansion
    { channel: 'rr-globex', author: 'u-bilal', at: ago(60 * 23), body: 'Second demo requested for next week. Their ops team will join.' },
    { channel: 'rr-globex', author: 'u-omar', at: ago(60 * 22.5), body: 'I’ll prep the custom-fields demo. 45 minutes should be enough.' },
    // DMs
    { channel: 'dm-sam-ayesha', author: 'u-ayesha', at: ago(220), body: 'Can you own the auto-renew redline on #Northwind? Legal is slammed this week.' },
    { channel: 'dm-sam-ayesha', author: 'u-sam', at: ago(214), body: 'Yes, on it. I’ll have it to you tomorrow morning.' },
    { channel: 'dm-sam-bilal', author: 'u-bilal', at: ago(60), body: 'Quote v2 is in the deal chat.' },
    { channel: 'dm-sam-bilal', author: 'u-bilal', at: ago(59), body: '@Sam can you check the discount line before I send it?' },
    { channel: 'grp-ops', author: 'u-omar', at: ago(85), body: 'Moving the CRM data import to Thursday night so it doesn’t hit pipeline review.' },
  ];

  const msgRows = rows.map(r => ({
    id: r.id ?? `seed-${++n}`,
    channelId: r.channel,
    authorId: r.author,
    parentId: r.parent ?? null,
    kind: r.kind ?? 'text',
    body: r.body ?? '',
    meta: r.meta ?? {},
    marks: r.marks ?? [],
    createdAt: r.at,
  }));
  await db.insert(schema.messages).values(msgRows);

  const reactionRows = rows.flatMap((r, i) =>
    Object.entries(r.react ?? {}).flatMap(([emoji, who]) => who.map(userId => ({ messageId: msgRows[i].id, userId, emoji, createdAt: r.at + MIN }))),
  );
  if (reactionRows.length) await db.insert(schema.reactions).values(reactionRows);

  const tomorrow9 = new Date(now + DAY);
  tomorrow9.setHours(9, 0, 0, 0);
  await db.insert(schema.tasks).values([
    { id: 'task-redline', title: 'Legal review of the auto-renew clause', dueAt: tomorrow9.getTime(), assigneeId: 'u-sam', createdById: 'u-ayesha', recordId: 'r-northwind', createdAt: ago(220) },
    { id: 'task-quote', title: 'Send revised quote', dueAt: now + 2 * DAY, assigneeId: 'u-bilal', createdById: 'u-bilal', recordId: 'r-northwind', messageId: 'msg-12pct', createdAt: ago(159) },
  ]);

  // A finished video call in the Northwind room.
  const callStart = ago(176);
  const callEnd = callStart + 18 * MIN;
  await db.insert(schema.messages).values({
    id: 'msg-call-1', channelId: 'rr-northwind', authorId: 'u-bilal', kind: 'call', body: '', createdAt: callStart,
    meta: { call: { id: 'call-1', media: 'video', endedAt: callEnd, participants: ['u-bilal', 'u-ayesha', 'u-fatima'] } },
  });
  await db.insert(schema.calls).values({ id: 'call-1', channelId: 'rr-northwind', startedById: 'u-bilal', media: 'video', messageId: 'msg-call-1', startedAt: callStart, endedAt: callEnd });
  await db.insert(schema.callParticipants).values([
    { callId: 'call-1', userId: 'u-bilal', tabId: 'seed', joinedAt: callStart, lastSeenAt: callEnd, leftAt: callEnd },
    { callId: 'call-1', userId: 'u-ayesha', tabId: 'seed', joinedAt: callStart + MIN, lastSeenAt: callEnd, leftAt: callEnd },
    { callId: 'call-1', userId: 'u-fatima', tabId: 'seed', joinedAt: callStart + 4 * MIN, lastSeenAt: callEnd - 3 * MIN, leftAt: callEnd - 3 * MIN },
  ]);

  // Audit trail examples: an edit by Sam, and a message an admin removed.
  await db.update(schema.messages).set({ editedAt: ago(90) }).where(eq(schema.messages.id, 'msg-redline'));
  await db.insert(schema.messages).values({
    id: 'msg-removed', channelId: 'sales-floor', authorId: 'u-omar', body: 'Initech’s budget looks tiny. Honestly not worth a demo.', createdAt: ago(233), deletedAt: ago(231),
  });
  await db.insert(schema.messageEvents).values([
    {
      id: 'ev-1', messageId: 'msg-redline', channelId: 'rr-northwind', authorId: 'u-sam', actorId: 'u-sam', action: 'edit', createdAt: ago(90),
      before: 'Call done. They want the auto-renew clause removed before signing. I will send the redline by Friday.',
      after: 'Call done. They want the auto-renew clause softened before signing. I will send the redline by tomorrow.',
    },
    { id: 'ev-2', messageId: 'msg-removed', channelId: 'sales-floor', authorId: 'u-omar', actorId: 'u-ayesha', action: 'delete', createdAt: ago(231), before: 'Initech’s budget looks tiny. Honestly not worth a demo.' },
  ]);
}
