'use client';
import { forwardRef } from 'react';
import type { CallDTO, ChannelDTO } from '@/lib/types';
import { Lock, Logout, Phone, Plus, Room, Search, Shield, Video } from './Icons';
import { Avatar, convName, TAG, type Lookup } from './util';

type Props = {
  L: Lookup;
  channels: ChannelDTO[];
  active: string | null;
  view: 'chat' | 'search' | 'saved' | 'audit';
  calls: CallDTO[];
  canAudit: boolean;
  onAudit: () => void;
  filter: 'unread' | 'mentions' | null;
  query: string;
  savedCount: number;
  onOpen: (id: string) => void;
  onFilter: (f: 'unread' | 'mentions' | 'saved') => void;
  onQuery: (q: string) => void;
  onSearch: () => void;
  onNewChannel: () => void;
  onNewDm: () => void;
  onPickRecord: (type: 'deal' | 'contact' | 'company') => void;
  onSignOut: () => void;
};

function ConvIcon({ c, L }: { c: ChannelDTO; L: Lookup }) {
  if (c.kind === 'channel') return <span className="hash">{c.isPrivate ? <Lock /> : '#'}</span>;
  if (c.kind === 'record') {
    const r = L.records.get(c.recordId!);
    return r ? <span className={`tag ${r.type}`}>{TAG[r.type]}</span> : null;
  }
  if (c.kind === 'dm') {
    const other = c.members.find(m => m !== L.me) ?? L.me;
    return <Avatar user={L.users.get(other)} size="xs" />;
  }
  return <span className="av xs" style={{ background: 'var(--violet)' }}>{c.members.length}</span>;
}

const Sidebar = forwardRef<HTMLInputElement, Props>(function Sidebar(p, searchRef) {
  const { L, channels } = p;
  const unread = channels.reduce((a, c) => a + c.unread, 0);
  const mentions = channels.reduce((a, c) => a + c.mentions, 0);
  const q = p.query.trim().toLowerCase();
  const visible = (c: ChannelDTO) =>
    (p.filter !== 'unread' || c.unread > 0) && (p.filter !== 'mentions' || c.mentions > 0) && (!q || convName(c, L).toLowerCase().includes(q));
  // Rooms are grouped by what they're about. Companies only show if an older workspace has company rooms.
  const rooms = (type: 'deal' | 'contact' | 'company') =>
    channels.filter(c => c.kind === 'record' && L.records.get(c.recordId!)?.type === type).sort((a, b) => convName(a, L).localeCompare(convName(b, L)));
  type Group = { label: string; list: ChannelDTO[]; add?: { label: string; run: () => void; room?: boolean }; hint?: string };
  const companyRooms = rooms('company');
  const groups: Group[] = [
    { label: 'Channels', list: channels.filter(c => c.kind === 'channel'), add: { label: 'New channel', run: p.onNewChannel } },
    { label: 'Deals', list: rooms('deal'), add: { label: 'Open a deal room', run: () => p.onPickRecord('deal'), room: true }, hint: 'Open a room for a deal' },
    { label: 'Contacts', list: rooms('contact'), add: { label: 'Open a contact room', run: () => p.onPickRecord('contact'), room: true }, hint: 'Open a room for a contact' },
    ...(companyRooms.length ? [{ label: 'Companies', list: companyRooms }] : []),
    { label: 'Direct messages', list: channels.filter(c => c.kind === 'dm' || c.kind === 'group'), add: { label: 'New direct message', run: p.onNewDm } },
  ];
  const me = L.users.get(L.me);
  const liveIn = new Map(p.calls.map(c => [c.channelId, c.media]));
  let any = false;

  return (
    <aside className="sidebar" aria-label="Chats">
      <div className="sb-head">
        <div>
          <div className="sb-title">Team Chat</div>
          <div className="sb-sub">Acme Growth Agency</div>
        </div>
        <button className="ib sm bordered" onClick={p.onNewChannel} aria-label="New channel" title="New channel"><Plus /></button>
      </div>
      <label className="search">
        <Search />
        <input
          ref={searchRef}
          value={p.query}
          placeholder="Search messages, people, records"
          onChange={e => p.onQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && p.query.trim()) p.onSearch();
            if (e.key === 'Escape') { p.onQuery(''); e.currentTarget.blur(); }
          }}
        />
        {!p.query && <kbd>⌘K</kbd>}
      </label>
      <div className="filters">
        <button className={`chip${p.filter === 'unread' ? ' on' : ''}`} aria-pressed={p.filter === 'unread'} onClick={() => p.onFilter('unread')}>Unread {unread}</button>
        <button className={`chip${p.filter === 'mentions' ? ' on' : ''}`} aria-pressed={p.filter === 'mentions'} onClick={() => p.onFilter('mentions')}>Mentions {mentions}</button>
        <button className={`chip${p.view === 'saved' ? ' on' : ''}`} aria-pressed={p.view === 'saved'} onClick={() => p.onFilter('saved')}>Saved{p.savedCount ? ` ${p.savedCount}` : ''}</button>
      </div>
      <nav className="sb-list">
        {groups.map(({ label, list, add, hint }) => {
          const items = list.filter(visible);
          if (!items.length && (p.filter || q)) return null;
          any = any || items.length > 0;
          return (
            <div key={label}>
              <div className="sec">{label}{add && <button onClick={add.run} aria-label={add.label} title={add.label}>{add.room ? <Room size={13} /> : '+'}</button>}</div>
              {!items.length && hint && <button className="nav ghost" onClick={add!.run}><span className="hash"><Room size={12} /></span><span className="name">{hint}</span></button>}
              {items.map(c => {
                const sel = p.view === 'chat' && c.id === p.active;
                return (
                  <button key={c.id} className={`nav${sel ? ' sel' : ''}${c.unread ? ' unread' : ''}`} aria-current={sel || undefined} onClick={() => p.onOpen(c.id)}>
                    <ConvIcon c={c} L={L} />
                    <span className="name">{convName(c, L)}</span>
                    {liveIn.has(c.id) ? <span className="live-mini" title="Call in progress">{liveIn.get(c.id) === 'video' ? <Video size={12} /> : <Phone size={12} />}</span>
                      : c.unread > 0 ? <span className={`badge${c.mentions ? ' at' : ''}`}>{c.mentions ? '@' : ''}{c.unread}</span>
                      : c.isBotChannel ? <span className="meta">bot</span>
                      : !c.joined && c.kind === 'channel' ? <span className="meta">join</span> : null}
                  </button>
                );
              })}
            </div>
          );
        })}
        {p.canAudit && !p.filter && !q && (
          <div>
            <div className="sec">Admin</div>
            <button className={`nav${p.view === 'audit' ? ' sel' : ''}`} aria-current={p.view === 'audit' || undefined} onClick={p.onAudit}>
              <span className="hash"><Shield size={13} /></span>
              <span className="name">Message audit log</span>
            </button>
          </div>
        )}
        {!any && (p.filter || q) && <div className="empty">{p.filter ? 'All caught up 🎉' : `No chats match “${p.query}”. Press Enter to search messages.`}</div>}
      </nav>
      <div className="me-row">
        <Avatar user={me} size="sm" />
        <div className="who"><div>{me?.name}{me && me.access !== 'member' && <span className={`access-tag ${me.access}`}>{me.access}</span>}</div><div className="s">{me?.role}</div></div>
        <button className="ib sm" onClick={p.onSignOut} aria-label="Switch user" title="Switch user"><Logout /></button>
      </div>
    </aside>
  );
});

export default Sidebar;
