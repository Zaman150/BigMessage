// Shapes shared by the API and the browser. No server imports here.

export type Mark = { icon: 'check' | 'note' | 'log' | 'bell'; text: string };
export type FileRef = { id: string; name: string; size: number; mime: string };
export type MessageMeta = {
  stage?: { from: string; to: string; by: string };
  card?: string; // record id rendered as a card
  files?: FileRef[];
  call?: { id: string; media: CallMedia; endedAt?: number; participants?: string[] };
};

export type Access = 'admin' | 'manager' | 'member';
export const canModerate = (a: Access | undefined) => a === 'admin' || a === 'manager';
export type CallMedia = 'audio' | 'video';

export type UserDTO = {
  id: string;
  name: string;
  first: string;
  initials: string;
  color: string;
  role: string;
  tag: string | null;
  kind: 'human' | 'bot' | 'ai';
  access: Access;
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
  contactId: string | null;
  companyId: string | null;
  followers: string[]; // besides the owner
  roomId: string | null; // its chat, if someone has opened one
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
  kind: 'text' | 'stage' | 'ask' | 'call';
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
  calls: CallDTO[];
  savedCount: number;
};

/** A call that is still going on, in a chat the user can see. */
export type CallDTO = {
  id: string;
  channelId: string;
  media: CallMedia;
  startedById: string;
  startedAt: number;
  participants: string[];
};

export type AuditEntry = {
  id: string;
  action: 'edit' | 'delete' | 'restore';
  at: number;
  actorId: string;
  authorId: string;
  messageId: string;
  parentId: string | null;
  channelId: string;
  chat: string; // readable chat name, worked out on the server (admins can see chats they aren't in)
  before: string;
  after: string | null;
  deletedNow: boolean; // the message is currently deleted
};

export type MessageHistory = {
  message: { id: string; authorId: string; body: string; createdAt: number; deletedAt: number | null };
  events: AuditEntry[];
};

/** WebRTC signalling payload, relayed between two tabs in the same call. */
export type RtcSignal =
  | { kind: 'offer' | 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit }
  | { kind: 'state'; mic: boolean; cam: boolean; screen: boolean };

export type ChannelMessages = { messages: MessageDTO[]; catchup: string | null };

export type SearchHit = { channelId: string; message: MessageDTO };

export type StreamEvent =
  | { type: 'message'; channelId: string; messageId: string; parentId: string | null; onlyUserId?: string }
  | { type: 'typing'; channelId: string; userId: string }
  | { type: 'channels' }
  | { type: 'presence'; userId: string; online: boolean }
  | { type: 'hello'; userId: string }
  | { type: 'call'; channelId: string; callId: string; action: 'start' | 'join' | 'leave' | 'end'; userId: string; tabId?: string; media: CallMedia }
  | { type: 'rtc'; callId: string; fromUser: string; fromTab: string; toUser: string; toTab: string; signal: RtcSignal };

export const STAGES = ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const;
