'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RecordDTO } from '@/lib/types';
import { Close, Room, Search } from './Icons';
import { Avatar, TAG, type Lookup } from './util';

export type RoomState = 'open' | 'join' | 'start';
export const ROOM_LABEL: Record<RoomState, string> = { open: 'Open room', join: 'Join room', start: 'Start room' };
const NOUN = { deal: 'deal', contact: 'contact', company: 'company' } as const;
export const canHaveRoom = (r: RecordDTO) => r.type !== 'company';

/** One line under a record's name. */
export function recordSub(r: RecordDTO, L: Lookup) {
  if (r.type === 'deal') return [r.stage, r.value, r.contactId && L.records.get(r.contactId)?.name].filter(Boolean).join(' · ');
  if (r.type === 'contact') return r.title ?? '';
  return [r.industry, r.pipeline].filter(Boolean).join(' · ');
}

/** Deals, contacts and companies linked to this record. */
export function linkedRecords(r: RecordDTO, L: Lookup) {
  const all = [...L.records.values()];
  if (r.type === 'deal') return [r.contactId, r.companyId].map(id => id && L.records.get(id)).filter((x): x is RecordDTO => !!x);
  if (r.type === 'contact') return [...(r.companyId ? [L.records.get(r.companyId)].filter((x): x is RecordDTO => !!x) : []), ...all.filter(d => d.type === 'deal' && d.contactId === r.id)];
  return all.filter(x => x.companyId === r.id);
}

export function RoomButton({ state, onClick, compact }: { state: RoomState; onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      className={`btn small room-btn ${state}${compact ? ' icon' : ''}`}
      onClick={e => { e.stopPropagation(); onClick(); }}
      title={ROOM_LABEL[state]}
      aria-label={ROOM_LABEL[state]}
    >
      <Room />{!compact && <span>{ROOM_LABEL[state]}</span>}
    </button>
  );
}

/** Owner, followers and linked records, with follow controls. Used in the record card and the room's Details panel. */
export function RecordPeople({ r, L, onFollow, onShow, roomState, onRoom }: {
  r: RecordDTO;
  L: Lookup;
  onFollow: (recordId: string, userId: string, follow: boolean) => void;
  onShow: (recordId: string) => void;
  roomState: (r: RecordDTO) => RoomState;
  onRoom: (recordId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const following = r.followers.includes(L.me);
  const isOwner = r.ownerId === L.me;
  const others = [...L.users.values()].filter(u => u.kind === 'human' && u.id !== r.ownerId && !r.followers.includes(u.id));
  const links = linkedRecords(r, L);
  return (
    <div className="rec-people">
      <div className="snapshot flat"><div className="h">Owner</div></div>
      <div className="member">
        <Avatar user={L.users.get(r.ownerId)} size="sm" />
        <div style={{ flex: 1, minWidth: 0 }}>{L.users.get(r.ownerId)?.name}{isOwner ? ' (you)' : ''}<div className="s">Primary owner</div></div>
      </div>
      <div className="snapshot flat"><div className="h">Followers · {r.followers.length}</div></div>
      {r.followers.length === 0 && <div className="empty" style={{ padding: 0 }}>No followers yet.</div>}
      {r.followers.map(id => {
        const u = L.users.get(id);
        if (!u) return null;
        return (
          <div className="member" key={id}>
            <Avatar user={u} size="sm" />
            <div style={{ flex: 1, minWidth: 0 }}>{u.name}{id === L.me ? ' (you)' : ''}<div className="s">{u.role}</div></div>
            {id !== L.me && <button className="btn small" onClick={() => onFollow(r.id, id, false)} aria-label={`Remove ${u.name} as a follower`}>Remove</button>}
          </div>
        );
      })}
      <div className="rec-follow">
        {!isOwner && <button className={`btn small${following ? '' : ' primary'}`} onClick={() => onFollow(r.id, L.me, !following)}>{following ? 'Unfollow' : 'Follow'}</button>}
        {others.filter(u => u.id !== L.me).length > 0 && (adding ? (
          <select autoFocus className="field-sm" defaultValue="" aria-label="Add a follower" onBlur={() => setAdding(false)}
            onChange={e => { if (e.target.value) onFollow(r.id, e.target.value, true); setAdding(false); }}>
            <option value="" disabled>Add a follower…</option>
            {others.filter(u => u.id !== L.me).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        ) : <button className="btn small" onClick={() => setAdding(true)}>Add follower</button>)}
      </div>
      {links.length > 0 && (
        <>
          <div className="snapshot flat"><div className="h">{r.type === 'company' ? 'Contacts and deals' : r.type === 'contact' ? 'Company and deals' : 'Contact and company'}</div></div>
          {links.map(x => (
            <div key={x.id} className="rec-row" role="button" tabIndex={0} onClick={() => onShow(x.id)} onKeyDown={e => e.key === 'Enter' && onShow(x.id)}>
              <span className={`tag ${x.type}`}>{TAG[x.type]}</span>
              <div className="info"><div className="t">{x.name}</div><div className="s">{recordSub(x, L)}</div></div>
              {canHaveRoom(x) && <RoomButton compact state={roomState(x)} onClick={() => onRoom(x.id)} />}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** A deal, contact or company as the CRM would show it: details, owner and followers, linked records, and its room. */
export function RecordModal({ id, L, roomState, onClose, onRoom, onFollow, onShow }: {
  id: string;
  L: Lookup;
  roomState: (r: RecordDTO) => RoomState;
  onClose: () => void;
  onRoom: (recordId: string, body?: string) => Promise<boolean>;
  onFollow: (recordId: string, userId: string, follow: boolean) => void;
  onShow: (recordId: string) => void;
}) {
  const r = L.records.get(id);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(''), [id]);
  if (!r) return null;
  const state = roomState(r);
  const first = r.name.split(' ')[0];
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="modal rec-modal" role="dialog" aria-modal="true" aria-label={r.name}>
        <div className="rec-head">
          <span className={`tag ${r.type}`}>{TAG[r.type]}</span>
          <div className="info"><h2>{r.name}</h2><div className="s">{recordSub(r, L)}</div></div>
          <button className="ib sm" onClick={onClose} aria-label="Close"><Close /></button>
        </div>
        {canHaveRoom(r) && (
          <div className="rec-room">
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{state === 'start' ? 'No room yet' : state === 'join' ? 'This ' + NOUN[r.type] + ' has a room' : 'You’re in this room'}</strong>
              <div className="s">{state === 'start' ? (r.followers.length ? `Start one to chat with the owner and ${r.followers.length} follower${r.followers.length === 1 ? '' : 's'}.` : 'Start one to chat with the owner. Followers you add join automatically.') : state === 'join' ? 'Joining makes you a follower. The owner and followers are members.' : r.ownerId === L.me ? `You own this ${NOUN[r.type]}, so you’re always in its room.` : 'The owner and followers are members. Unfollow to leave.'}</div>
            </div>
            <RoomButton state={state} onClick={() => void onRoom(r.id)} />
          </div>
        )}
        <RecordPeople r={r} L={L} onFollow={onFollow} onShow={onShow} roomState={roomState} onRoom={id2 => void onRoom(id2)} />
        {canHaveRoom(r) && (
          <form className="rec-note" onSubmit={async e => {
            e.preventDefault();
            if (!draft.trim()) return;
            setBusy(true);
            if (await onRoom(r.id, draft)) setDraft('');
            setBusy(false);
          }}>
            <label htmlFor="rec-note">Message the team about {first}</label>
            <textarea id="rec-note" className="field" rows={2} value={draft} onChange={e => setDraft(e.target.value)}
              placeholder={`Tag people with @name. It goes to ${state === 'start' ? 'a new room' : 'the room'} and they’re added as followers.`}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} />
            <div className="modal-actions"><button className="btn primary" type="submit" disabled={busy || !draft.trim()}>Send</button></div>
          </form>
        )}
      </div>
    </div>
  );
}

/** Browse deals or contacts and open a room for any of them. Stands in for the room button on CRM lists. */
export function RecordPicker({ type, L, roomState, onClose, onShow, onRoom }: {
  type: 'deal' | 'contact' | 'company';
  L: Lookup;
  roomState: (r: RecordDTO) => RoomState;
  onClose: () => void;
  onShow: (recordId: string) => void;
  onRoom: (recordId: string) => void;
}) {
  const [tab, setTab] = useState(type);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), [tab]);
  const list = useMemo(() => [...L.records.values()].filter(r => r.type === tab && (!q || `${r.name} ${recordSub(r, L)}`.toLowerCase().includes(q.toLowerCase()))), [L, tab, q]);
  const tabs = (['deal', 'contact', 'company'] as const);
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="modal rec-modal" role="dialog" aria-modal="true" aria-label="Deals and contacts">
        <div className="rec-head">
          <div className="info"><h2>Deals &amp; clients</h2><div className="s">Rooms aren’t made automatically. Open one for any deal or contact when the team needs it.</div></div>
          <button className="ib sm" onClick={onClose} aria-label="Close"><Close /></button>
        </div>
        <div className="filters" role="tablist" style={{ padding: 0 }}>
          {tabs.map(t => (
            <button key={t} role="tab" aria-selected={tab === t} className={`chip${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>
              {t === 'deal' ? 'Deals' : t === 'contact' ? 'Contacts' : 'Companies'} {[...L.records.values()].filter(r => r.type === t).length}
            </button>
          ))}
        </div>
        <label className="search"><Search /><input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder={`Find a ${NOUN[tab]}`} /></label>
        <div className="rec-list">
          {list.length === 0 && <div className="empty">Nothing matches.</div>}
          {list.map(r => (
            <div key={r.id} className="rec-row" role="button" tabIndex={0} onClick={() => onShow(r.id)} onKeyDown={e => e.key === 'Enter' && onShow(r.id)}>
              <span className={`tag ${r.type}`}>{TAG[r.type]}</span>
              <div className="info"><div className="t">{r.name}</div><div className="s">{recordSub(r, L)}</div></div>
              <div className="rec-avs" title={`Owner ${L.users.get(r.ownerId)?.name ?? ''} · ${r.followers.length} followers`}>
                {[r.ownerId, ...r.followers].slice(0, 4).map(u => <Avatar key={u} user={L.users.get(u)} size="xs" />)}
              </div>
              {canHaveRoom(r) ? <RoomButton compact state={roomState(r)} onClick={() => onRoom(r.id)} /> : <span className="rec-none" title="Companies don’t have rooms" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
