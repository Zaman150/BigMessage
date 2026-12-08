'use client';
import { useEffect, useRef, useState } from 'react';
import { STAGES, type ChannelDTO, type MessageDTO, type RecordDTO } from '@/lib/types';
import { Close } from './Icons';
import { Files, MarkChip } from './MessageItem';
import { RecordPeople, type RoomState } from './Records';
import { Avatar, convLabel, displayName, fmtTime, RichText, trim, type Lookup } from './util';

export function Snapshot({ ch, L, onStage, flat }: { ch: ChannelDTO; L: Lookup; onStage: (recordId: string, stage: string) => void; flat?: boolean }) {
  if (ch.kind !== 'record' || !ch.recordId) return null;
  const r = L.records.get(ch.recordId);
  if (!r) return null;
  const owner = L.users.get(r.ownerId)?.name ?? '—';
  const stage = r.type === 'deal' ? (
    <select value={r.stage ?? ''} onChange={e => onStage(r.id, e.target.value)} aria-label="Deal stage">
      {STAGES.map(s => <option key={s}>{s}</option>)}
    </select>
  ) : r.stage;
  const rows: [string, React.ReactNode][] =
    r.type === 'deal' ? [['Stage', stage], ['Value', r.value], ['Close date', r.closeDate], ['Next task', r.nextTask]]
    : r.type === 'contact' ? [['Title', r.title?.split(' · ')[0]], ['Owner', owner], ['Last touch', r.lastTouch?.replace(/^Last /, '')], ['Preference', r.preference]]
    : [['Industry', r.industry], ['Owner', owner], ['Pipeline', r.pipeline], ['Stage', r.stage]];
  return (
    <div className={`snapshot${flat ? ' flat' : ''}`}>
      <div className="h">{r.type} snapshot</div>
      <div className="g">{rows.map(([k, v]) => <div key={k}><div className="k">{k}</div>{v ?? '—'}</div>)}</div>
    </div>
  );
}

type Props = {
  mode: 'thread' | 'details';
  ch: ChannelDTO;
  L: Lookup;
  thread: { parent: MessageDTO; replies: MessageDTO[] } | null;
  onClose: () => void;
  onReply: (text: string) => Promise<boolean>;
  onRecord: (recordId: string) => void;
  onStage: (recordId: string, stage: string) => void;
  onDm: (userId: string) => void;
  onFollow: (recordId: string, userId: string, follow: boolean) => void;
  roomState: (r: RecordDTO) => RoomState;
  onRoom: (recordId: string) => void;
};

export default function SidePanel({ mode, ch, L, thread, onClose, onReply, onRecord, onStage, onDm, onFollow, roomState, onRoom }: Props) {
  const [draft, setDraft] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [thread?.replies.length]);
  useEffect(() => {
    setDraft('');
    if (mode === 'thread') input.current?.focus();
  }, [mode, thread?.parent.id]);

  if (mode === 'thread') {
    const p = thread?.parent;
    const parentText = p ? p.body || (p.meta.stage ? `Stage changed ${p.meta.stage.from} → ${p.meta.stage.to}` : p.marks.map(m => m.text).join(' · ')) : '';
    return (
      <aside className="panel" aria-label="Thread">
        <div className="th-head"><div className="t">Thread</div><span className="s">{convLabel(ch, L)}</span><button className="ib" onClick={onClose} aria-label="Close thread"><Close /></button></div>
        <div className="th-body" ref={body}>
          {!thread ? <div className="empty">Loading…</div> : (
            <>
              <div className="th-parent"><strong>{displayName(p!.authorId, L)}</strong> · <RichText text={trim(parentText, 160)} L={L} onRecord={onRecord} /></div>
              {thread.replies.length === 0 && <div className="empty" style={{ padding: 0 }}>No replies yet. Start the thread below.</div>}
              {thread.replies.map(r => {
                const u = L.users.get(r.authorId);
                return (
                  <div className="th-msg" key={r.id}>
                    <Avatar user={u} size="sm" me={r.authorId === L.me} />
                    <div style={{ minWidth: 0 }}>
                      <strong>{displayName(r.authorId, L)}</strong>
                      {u?.tag && <> <span className="role-tag">{u.tag}</span></>} <span className="time">{fmtTime(r.createdAt)}</span>
                      <div className="msg-text"><RichText text={r.body} L={L} onRecord={onRecord} /></div>
                      <Files m={r} />
                      {r.marks.length > 0 && <div className="marks">{r.marks.map((mk, i) => <MarkChip key={i} mark={mk} L={L} />)}</div>}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
        <Snapshot ch={ch} L={L} onStage={onStage} />
        <div className="th-reply">
          <form onSubmit={async e => { e.preventDefault(); const t = draft.trim(); if (t && (await onReply(t))) setDraft(''); }}>
            <input ref={input} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Reply in thread…" aria-label="Reply in thread" />
            <button className="btn primary" type="submit" disabled={!draft.trim()}>Reply</button>
          </form>
        </div>
      </aside>
    );
  }

  const about =
    ch.kind === 'channel' ? ch.topic || 'No topic yet.'
    : ch.kind === 'record' ? `Room for this ${L.records.get(ch.recordId!)?.type ?? 'record'}. The owner and followers are members; following it in the CRM adds you, unfollowing removes you. Messages stay internal.`
    : ch.kind === 'dm' ? 'Direct message. Only the two of you can see it.'
    : 'Group message. Only these members can see it.';
  const rec = ch.kind === 'record' ? L.records.get(ch.recordId!) : undefined;
  return (
    <aside className="panel" aria-label="Details">
      <div className="th-head"><div className="t">Details</div><span className="s">{convLabel(ch, L)}</span><button className="ib" onClick={onClose} aria-label="Close details"><Close /></button></div>
      <div className="th-body">
        <Snapshot ch={ch} L={L} onStage={onStage} flat />
        <div className="th-parent">{about}</div>
        {rec && <RecordPeople r={rec} L={L} onFollow={onFollow} onShow={onRecord} roomState={roomState} onRoom={onRoom} />}
        <div className="snapshot flat"><div className="h">{rec ? 'In this room' : 'Members'} · {ch.members.length}</div></div>
        <div className="members">
          {ch.members.map(id => {
            const u = L.users.get(id);
            if (!u) return null;
            return (
              <div className="member" key={id}>
                <Avatar user={u} size="sm" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>{u.name}{id === L.me ? ' (you)' : ''}</div>
                  <div className="s">{u.role} · {u.online ? 'online' : 'away'}</div>
                </div>
                {id !== L.me && <button className="btn small" onClick={() => onDm(id)}>Message</button>}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
