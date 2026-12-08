// Shapes shared by the API and the browser. No server imports here.

export type Mark = { icon: 'check' | 'note' | 'log' | 'bell'; text: string };
export type FileRef = { id: string; name: string; size: number; mime: string };
export type MessageMeta = {
  stage?: { from: string; to: string; by: string };
  card?: string; // record id rendered as a card
  files?: FileRef[];
};

export type UserDTO = {
  id: string;
  name: string;
  first: string;
  initials: string;
  color: string;
  role: string;
  tag: string | null;
  kind: 'human' | 'bot' | 'ai';
  online: boolean;
};

export type RecordDTO = {
  id: string;
  type: 'deal' | 'contact' | 'company';
  tag: string;
  name: string;
  ownerId: string;
  stage: string | null;
  value: string | null;
  closeDate: string | null;
  nextTask: string | null;
  title: string | null;
  lastTouch: string | null;
  preference: string | null;
  industry: string | null;
  pipeline: string | null;
  initials: string | null;
};

export type ChannelKind = 'channel' | 'record' | 'dm' | 'group';

export type ChannelDTO = {
  id: string;
  kind: ChannelKind;
  name: string | null;
  topic: string | null;
  isPrivate: boolean;
  isBotChannel: boolean;
  recordId: string | null;
  members: string[];
  joined: boolean;
  unread: number;
  mentions: number;
};

export type ReactionDTO = { emoji: string; userIds: string[] };

export type MessageDTO = {
  id: string;
  channelId: string;
  authorId: string;
  parentId: string | null;
  kind: 'text' | 'stage' | 'ask';
  body: string;
  meta: MessageMeta;
  marks: Mark[];
  createdAt: number;
  editedAt: number | null;
  reactions: ReactionDTO[];
  replyCount: number;
  lastReplyAt: number | null;
  saved: boolean;
  ephemeral: boolean;
};

export type Bootstrap = {
  me: string;
  users: UserDTO[];
  records: RecordDTO[];
  channels: ChannelDTO[];
  savedCount: number;
};

export type ChannelMessages = { messages: MessageDTO[]; catchup: string | null };

export type SearchHit = { channelId: string; message: MessageDTO };

export type StreamEvent =
  | { type: 'message'; channelId: string; messageId: string; parentId: string | null; onlyUserId?: string }
  | { type: 'typing'; channelId: string; userId: string }
  | { type: 'channels' }
  | { type: 'presence'; userId: string; online: boolean }
  | { type: 'hello'; userId: string };

export const STAGES = ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const;
