'use client';
import { memo, useState } from 'react';
import type { CallDTO, ChannelDTO, Mark, MessageDTO } from '@/lib/types';
import { CallCard } from './CallUI';
import { Bell, Bookmark, Check, Log, Note, Spark } from './Icons';
import { Avatar, displayName, fmtSize, fmtTime, RichText, TAG, type Lookup } from './util';

const MARK_ICON = { check: Check, note: Note, log: Log, bell: Bell };
const EMOJI = ['👍', '🎉', '👀', '🔥', '🙏', '✅'];

export function MarkChip({ mark, L }: { mark: Mark; L: Lookup }) {
  const I = MARK_ICON[mark.icon] ?? Check;
  return (
    <span className="mark">
      <I />
      <span><RichText text={mark.text} L={L} /></span>
    </span>
  );
}

export function RecordCard({ id, L, onOpen }: { id: string; L: Lookup; onOpen: (recordId: string) => void }) {
  const r = L.records.get(id);
  if (!r) return null;
  if (r.type === 'contact') {
    return (
      <div className="rcard">
        <div className="av lg" style={{ background: 'var(--blue)' }}>{r.initials}</div>
        <div className="info"><div className="t">{r.name}</div><div className="s">{r.title} · {r.lastTouch}</div></div>
        <button className="btn small" onClick={() => onOpen(r.id)}>View contact</button>
      </div>
    );
  }
  const owner = L.users.get(r.ownerId)?.name ?? '';
  const sub = r.type === 'deal' ? `${r.stage} · ${r.value} · Owner ${owner}` : `${r.industry} · ${r.pipeline}`;
  return (
    <div className="rcard">
      <span className={`tag ${r.type}`} style={{ padding: '3px 6px' }}>{TAG[r.type]}</span>
      <div className="info"><div className="t">{r.name}</div><div className="s">{sub}</div></div>
      <button className="btn small" onClick={() => onOpen(r.id)}>View {r.type}</button>
    </div>
  );
}

export function Files({ m }: { m: MessageDTO }) {
  if (!m.meta.files?.length) return null;
  return (
    <>
      {m.meta.files.map(f => {
        const url = `/api/files/${f.id}`;
        if (f.mime.startsWith('image/')) return <a key={f.id} className="file-img" href={url} target="_blank" rel="noreferrer"><img src={url} alt={f.name} /></a>;
        if (f.mime.startsWith('audio/')) return <div key={f.id} className="voice"><audio controls preload="none" src={url} aria-label={f.name} /></div>;
        const ext = (f.name.split('.').pop() ?? 'FILE').slice(0, 4).toUpperCase();
        return (
          <a key={f.id} className="file" href={url} target="_blank" rel="noreferrer">
            <div className="ext">{ext}</div>
            <div><div>{f.name}</div><div className="s">{fmtSize(f.size)}</div></div>
          </a>
        );
      })}
    </>
  );
}

type Props = {
  m: MessageDTO;
  ch: ChannelDTO;
  L: Lookup;
  focused: boolean;
  flash: boolean;
  onThread: (m: MessageDTO) => void;
  onReact: (m: MessageDTO, emoji: string) => void;
  onAction: (m: MessageDTO, action: 'task' | 'log' | 'remind' | 'save') => void;
  onEdit: (m: MessageDTO) => void;
  onDelete: (m: MessageDTO) => void;
  onRecord: (recordId: string) => void;
  /** Admin or manager: can remove anyone's message and see edit history. */
  canMod: boolean;
  onHistory: (m: MessageDTO) => void;
  liveCall?: CallDTO;
  inThisCall: boolean;
  onJoinCall: (c: CallDTO) => void;
};

function MessageItem({ m, ch, L, focused, flash, onThread, onReact, onAction, onEdit, onDelete, onRecord, canMod, onHistory, liveCall, inThisCall, onJoinCall }: Props) {
  const [picker, setPicker] = useState(false);
  const author = L.users.get(m.authorId);
  const mine = m.authorId === L.me;

  let body: React.ReactNode = null;
  const isCall = m.kind === 'call' && !!m.meta.call;
  if (isCall) {
    body = <CallCard m={m} live={liveCall} inThisCall={inThisCall} L={L} onJoin={onJoinCall} />;
  } else if (m.kind === 'stage' && m.meta.stage) {
    const s = m.meta.stage;
    body = (
      <div className="msg-text sys">
        Stage changed <span className="chip mini">{s.from}</span> → <span className="chip mini ok">{s.to}</span> by {displayName(s.by, L)}
      </div>
    );
  } else if (m.body) {
    body = (
      <div className="msg-text">
        {m.kind === 'ask' && <span className="chip mini" style={{ marginRight: 6 }}><Spark size={12} /> asked AI</span>}
        <RichText text={m.body} L={L} onRecord={onRecord} />
      </div>
    );
  }

  return (
    <div className={`msg${focused ? ' focus' : ''}${flash ? ' flash' : ''}`} id={`msg-${m.id}`}>
      <Avatar user={author} me={mine} />
      <div className="msg-body">
        <div className="msg-head">
          <strong>{displayName(m.authorId, L)}</strong>
          {author?.kind === 'bot' && <span className="bot-tag">BOT</span>}
          {author?.kind === 'ai' && <span className="bot-tag ai">AI</span>}
          {author?.tag && <span className="role-tag">{author.tag}</span>}
          <span className="time">{fmtTime(m.createdAt)}</span>
          {isCall && <span className="edited">started a call</span>}
          {m.editedAt && (mine || canMod
            ? <button className="edited link" onClick={() => onHistory(m)} title="See edit history">(edited)</button>
            : <span className="edited">(edited)</span>)}
          {m.ephemeral && <span className="edited">· only visible to you</span>}
        </div>
        {body}
        {m.meta.card && <RecordCard id={m.meta.card} L={L} onOpen={onRecord} />}
        <Files m={m} />
        {m.marks.length > 0 && <div className="marks">{m.marks.map((mk, i) => <MarkChip key={i} mark={mk} L={L} />)}</div>}
        {!m.ephemeral && (
          <div className="msg-foot">
            {m.reactions.map(r => (
              <button
                key={r.emoji}
                className={`chip mini react${r.userIds.includes(L.me) ? ' mine' : ''}`}
                title={r.userIds.map(u => (u === L.me ? 'You' : L.users.get(u)?.first ?? '')).join(', ')}
                onClick={() => onReact(m, r.emoji)}
              >
                {r.emoji} {r.userIds.length}
              </button>
            ))}
            {picker
              ? EMOJI.map(e => <button key={e} className="chip mini react" onClick={() => { setPicker(false); onReact(m, e); }} aria-label={`React ${e}`}>{e}</button>)
              : <button className="chip mini react react-add" onClick={() => setPicker(true)} aria-label="Add reaction">+ 🙂</button>}
            {m.replyCount > 0 && (
              <>
                <button className="replies-link" onClick={() => onThread(m)}>{m.replyCount} {m.replyCount === 1 ? 'reply' : 'replies'}</button>
                {m.lastReplyAt && <span className="time">last {fmtTime(m.lastReplyAt)}</span>}
              </>
            )}
          </div>
        )}
      </div>
      {!m.ephemeral && (
        <div className="toolbar" role="toolbar" aria-label="Message actions">
          <button className="btn" onClick={() => onThread(m)}>Reply</button>
          {!isCall && <button className="btn hot" onClick={() => onAction(m, 'task')}>Create task</button>}
          {!isCall && ch.kind === 'record' && <button className="btn" onClick={() => onAction(m, 'log')}>Log to record</button>}
          {!isCall && <button className="btn" onClick={() => onAction(m, 'remind')}>Remind me</button>}
          <button className={`btn icon${m.saved ? ' saved' : ''}`} onClick={() => onAction(m, 'save')} aria-label={m.saved ? 'Unsave' : 'Save'} title={m.saved ? 'Saved' : 'Save'}>
            <Bookmark filled={m.saved} />
          </button>
          {mine && m.body && m.kind === 'text' && <button className="btn" onClick={() => onEdit(m)}>Edit</button>}
          {mine && m.authorId !== 'bot' && (m.body || isCall || m.meta.files?.length) && !liveCall && <button className="btn danger" onClick={() => onDelete(m)}>Delete</button>}
          {!mine && canMod && !liveCall && (
            <button className="btn danger" onClick={() => onDelete(m)} title="Remove this message (kept in the audit log)">Remove</button>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(MessageItem);
