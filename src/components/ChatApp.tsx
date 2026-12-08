'use client';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { canModerate, type AuditEntry, type Bootstrap, type RecordDTO, type CallDTO, type ChannelDTO, type ChannelMessages, type FileRef, type MessageDTO, type SearchHit, type StreamEvent } from '@/lib/types';
import { AuditView, HistoryModal } from './Audit';
import { CallButtons, CallDock, IncomingCall } from './CallUI';
import { useCall } from './useCall';
import Composer from './Composer';
import { Alert, Back, Check, Info, Lock, Menu, Rail, Spark } from './Icons';
import MessageItem from './MessageItem';
import { NewChannelModal, NewDmModal } from './Modals';
import { RecordModal, RecordPicker, type RoomState } from './Records';
import SidePanel from './SidePanel';
import Sidebar from './Sidebar';
import { api, Avatar, convLabel, dayLabel, fmtTime, OPEN_LABEL, TAG, trim, type Lookup } from './util';

type Banner = { kind: 'catchup' | 'summary' | 'loading'; text?: string };
type Panel = { type: 'thread'; msgId: string } | { type: 'details' } | null;
type Toast = { id: number; text: string; err?: boolean; action?: { label: string; run: () => void } };
type View = 'chat' | 'search' | 'saved' | 'audit';

const RAIL = [
  ['Dashboard', Rail.Dashboard],
  ['Contacts', Rail.Contacts],
  ['Pipelines', Rail.Pipelines],
  ['Customer conversations', Rail.Conversations],
] as const;
const RAIL2 = [
  ['Automations', Rail.Automations],
  ['Calendar', Rail.Calendar],
  ['Reports', Rail.Reports],
] as const;

export default function ChatApp({ meId }: { meId: string }) {
  const router = useRouter();
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<MessageDTO[]>([]);
  const [msgsFor, setMsgsFor] = useState<string | null>(null);
  const [banners, setBanners] = useState<Record<string, Banner>>({});
  const [panel, setPanel] = useState<Panel>(null);
  const [thread, setThread] = useState<{ parent: MessageDTO; replies: MessageDTO[] } | null>(null);
  const [view, setView] = useState<View>('chat');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [filter, setFilter] = useState<'unread' | 'mentions' | null>(null);
  const [typing, setTyping] = useState<Record<string, { userId: string; until: number }>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [navOpen, setNavOpen] = useState(false);
  const [modal, setModal] = useState<null | 'channel' | 'dm' | { pick: 'deal' | 'contact' | 'company' }>(null);
  const [recordView, setRecordView] = useState<string | null>(null);
  const [editing, setEditing] = useState<MessageDTO | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [mid, setMid] = useState(false);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [ringing, setRinging] = useState<string | null>(null);

  const activeRef = useRef<string | null>(null);
  const panelRef = useRef<Panel>(null);
  const viewRef = useRef<View>('chat');
  const bootRef = useRef<Bootstrap | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const searchRef = useRef<HTMLInputElement>(null);
  panelRef.current = panel;
  viewRef.current = view;

  /* ---------- lookups ---------- */
  const L: Lookup = useMemo(() => {
    const users = new Map((boot?.users ?? []).map(u => [u.id, u]));
    const records = new Map((boot?.records ?? []).map(r => [r.id, r]));
    return {
      me: meId,
      users,
      records,
      recordByTag: t => [...records.values()].find(r => r.tag.toLowerCase() === t.toLowerCase()),
      userByFirst: f => [...users.values()].find(u => u.kind === 'human' && u.first.toLowerCase() === f.toLowerCase()),
    };
  }, [boot, meId]);
  const channels = useMemo(() => boot?.channels ?? [], [boot]);
  const ch = channels.find(c => c.id === active) ?? null;

  /* ---------- small helpers ---------- */
  const schedule = (key: string, fn: () => void, ms: number) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(fn, ms);
  };
  const toast = useCallback((text: string, opts: { err?: boolean; action?: Toast['action'] } = {}) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, text, ...opts }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), opts.action ? 6000 : 3000);
  }, []);
  const fail = useCallback((e: unknown) => toast((e as Error).message || 'Something went wrong', { err: true }), [toast]);
  const calls = useCall(meId, { onNotice: (text, err) => toast(text, { err }) });

  /* ---------- data loading ---------- */
  const loadBoot = useCallback(async () => {
    try {
      const b = await api<Bootstrap>('/api/bootstrap');
      const prev = bootRef.current;
      if (prev) {
        for (const c of b.channels) {
          const before = prev.channels.find(x => x.id === c.id);
          if (c.mentions > (before?.mentions ?? 0) && !(c.id === activeRef.current && viewRef.current === 'chat')) {
            const name = c.kind === 'channel' ? `#${c.name}` : c.kind === 'record' ? b.records.find(r => r.id === c.recordId)?.name : 'a direct message';
            toast(`You were mentioned in ${name}`, { action: { label: 'Open', run: () => openRef.current(c.id) } });
          }
        }
      }
      bootRef.current = b;
      setBoot(b);
    } catch (e) {
      if ((e as Error).message === 'Not signed in') router.refresh();
    }
  }, [router, toast]);

  const markRead = useCallback((id: string) => {
    if (document.visibilityState !== 'visible') return;
    api(`/api/channels/${id}/read`, { method: 'POST' }).then(() => schedule('boot', loadBoot, 150)).catch(() => {});
  }, [loadBoot]);

  const loadMessages = useCallback(async (id: string, withCatchup = false) => {
    try {
      const data = await api<ChannelMessages>(`/api/channels/${id}/messages${withCatchup ? '?catchup=1' : ''}`);
      if (activeRef.current !== id) return;
      setMsgs(data.messages);
      setMsgsFor(id);
      if (data.catchup) setBanners(b => ({ ...b, [id]: { kind: 'catchup', text: data.catchup! } }));
      markRead(id);
    } catch (e) {
      fail(e);
    }
  }, [fail, markRead]);

  const loadThread = useCallback(async (msgId: string) => {
    try {
      const d = await api<{ parent: MessageDTO; replies: MessageDTO[] }>(`/api/messages/${msgId}/replies`);
      const p = panelRef.current;
      if (p?.type === 'thread' && p.msgId === msgId) setThread(d);
    } catch {
      setPanel(null);
    }
  }, []);

  const loadSaved = useCallback(async () => {
    const d = await api<{ hits: SearchHit[] }>('/api/saved');
    setHits(d.hits);
  }, []);

  /* ---------- navigation ---------- */
  const openChannel = useCallback((id: string, opts: { flash?: string } = {}) => {
    const c = bootRef.current?.channels.find(x => x.id === id);
    if (!c) return;
    activeRef.current = id;
    stick.current = true;
    setActive(id);
    setView('chat');
    setEditing(null);
    setNavOpen(false);
    setMsgs([]);
    setMsgsFor(null);
    setFlash(opts.flash ?? null);
    const wide = window.matchMedia('(min-width: 1181px)').matches;
    setPanel(prev => (c.kind === 'record' && wide ? { type: 'details' } : prev?.type === 'details' && wide ? prev : null));
    setThread(null);
    try { localStorage.setItem(`bm.active.${meId}`, id); } catch {}
    void loadMessages(id, true);
  }, [loadMessages, meId]);
  const openRef = useRef(openChannel);
  openRef.current = openChannel;

  /** Rooms are opt-in: a record link opens its room if you're in one, otherwise the record card. */
  const openRecord = useCallback((recordId: string) => {
    const room = bootRef.current?.channels.find(c => c.kind === 'record' && c.recordId === recordId && c.joined);
    if (room) openChannel(room.id);
    else setRecordView(recordId);
  }, [openChannel]);

  const roomState = useCallback((r: RecordDTO): RoomState => {
    if (!r.roomId) return 'start';
    return bootRef.current?.channels.some(c => c.id === r.roomId && c.joined) ? 'open' : 'join';
  }, []);

  const openThread = useCallback((m: MessageDTO) => {
    setPanel({ type: 'thread', msgId: m.id });
    panelRef.current = { type: 'thread', msgId: m.id };
    setThread(null);
    void loadThread(m.id);
  }, [loadThread]);

  /* ---------- first load ---------- */
  useEffect(() => {
    (async () => {
      await loadBoot();
      const b = bootRef.current;
      if (!b) return;
      let start: string | null = null;
      try { start = localStorage.getItem(`bm.active.${meId}`); } catch {}
      if (!start || !b.channels.some(c => c.id === start)) start = b.channels.find(c => c.id === 'rr-northwind')?.id ?? b.channels[0]?.id ?? null;
      if (start) openChannel(start);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- live updates ---------- */
  const onEvent = useRef<(e: StreamEvent) => void>(() => {});
  onEvent.current = (e: StreamEvent) => {
    if (e.type === 'hello') {
      schedule('boot', loadBoot, 50);
      if (activeRef.current) schedule('msgs', () => loadMessages(activeRef.current!), 50);
      return;
    }
    if (e.type === 'message') {
      if (e.channelId === activeRef.current) schedule('msgs', () => loadMessages(e.channelId), 60);
      const p = panelRef.current;
      if (p?.type === 'thread' && (e.parentId === p.msgId || e.messageId === p.msgId)) schedule('thread', () => loadThread(p.msgId), 60);
      setTyping(t => {
        if (!t[e.channelId]) return t;
        const n = { ...t };
        delete n[e.channelId];
        return n;
      });
      schedule('boot', loadBoot, 250);
      if (viewRef.current === 'saved') schedule('saved', loadSaved, 250);
      return;
    }
    if (e.type === 'typing') {
      setTyping(t => ({ ...t, [e.channelId]: { userId: e.userId, until: Date.now() + 4000 } }));
      return;
    }
    if (e.type === 'rtc') {
      void calls.onSignal(e);
      return;
    }
    if (e.type === 'call') {
      calls.onCallEvent(e);
      if (e.action === 'start' && e.userId !== meId && !calls.call) {
        const c = bootRef.current?.channels.find(x => x.id === e.channelId);
        if (c && (c.kind === 'dm' || c.kind === 'group')) setRinging(e.callId);
      }
      if (e.action === 'end') setRinging(r => (r === e.callId ? null : r));
      schedule('boot', loadBoot, 100);
      return;
    }
    schedule('boot', loadBoot, 150);
  };

  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onmessage = ev => {
      try { onEvent.current(JSON.parse(ev.data)); } catch {}
    };
    return () => es.close();
  }, []);

  useEffect(() => {
    if (!Object.keys(typing).length) return;
    const t = setInterval(() => {
      setTyping(cur => {
        const now = Date.now();
        const n = Object.fromEntries(Object.entries(cur).filter(([, v]) => v.until > now));
        return Object.keys(n).length === Object.keys(cur).length ? cur : n;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [typing]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible' && activeRef.current) markRead(activeRef.current); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [markRead]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1180px)');
    const set = () => setMid(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setNavOpen(true);
        searchRef.current?.focus();
      }
      if (e.key === 'Escape') { setModal(null); setRecordView(null); setNavOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const totalUnread = channels.reduce((a, c) => a + c.unread, 0);
  useEffect(() => {
    document.title = `${totalUnread ? `(${totalUnread}) ` : ''}Team Chat · BigMouth`;
  }, [totalUnread]);

  /* ---------- scrolling ---------- */
  const activeTyping = active ? typing[active] : undefined;
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || flash) return;
    if (stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, activeTyping, flash]);
  useEffect(() => {
    if (!flash || msgsFor !== active) return;
    const node = document.getElementById(`msg-${flash}`);
    node?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setFlash(null), 1900);
    return () => clearTimeout(t);
  }, [flash, msgsFor, active]);

  /* ---------- actions ---------- */
  const send = useCallback(async (text: string, files: FileRef[]) => {
    if (!active) return false;
    try {
      stick.current = true;
      const res = await api<{ toast?: string }>(`/api/channels/${active}/messages`, { method: 'POST', json: { body: text, fileIds: files.map(f => f.id) } });
      if (res.toast) toast(res.toast);
      void loadMessages(active);
      if (!ch?.joined) void loadBoot();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [active, ch?.joined, fail, loadBoot, loadMessages, toast]);

  const saveEdit = useCallback(async (text: string) => {
    if (!editing) return;
    try {
      await api(`/api/messages/${editing.id}`, { method: 'PATCH', json: { body: text } });
      setEditing(null);
      if (active) void loadMessages(active);
    } catch (e) { fail(e); }
  }, [active, editing, fail, loadMessages]);

  const editLast = useCallback(() => {
    const last = [...msgs].reverse().find(m => m.authorId === meId && m.body && m.kind === 'text');
    if (last) setEditing(last);
  }, [meId, msgs]);

  const del = useCallback(async (m: MessageDTO) => {
    if (m.authorId !== meId) {
      const who = bootRef.current?.users.find(u => u.id === m.authorId)?.first ?? 'this person';
      if (!window.confirm(`Remove ${who}’s message for everyone? A copy stays in the audit log.`)) return;
    }
    try {
      await api(`/api/messages/${m.id}`, { method: 'DELETE' });
      if (panelRef.current?.type === 'thread' && panelRef.current.msgId === m.id) setPanel(null);
      if (active) void loadMessages(active);
      toast(m.authorId === meId ? 'Message deleted' : 'Message removed', {
        action: { label: 'Undo', run: () => void api(`/api/messages/${m.id}`, { method: 'PATCH', json: { restore: true } }).then(() => { if (active) void loadMessages(active); }).catch(fail) },
      });
    } catch (e) { fail(e); }
  }, [active, fail, loadMessages, meId, toast]);

  const react = useCallback(async (m: MessageDTO, emoji: string) => {
    setMsgs(list => list.map(x => {
      if (x.id !== m.id) return x;
      const has = x.reactions.find(r => r.emoji === emoji);
      let reactions = x.reactions;
      if (!has) reactions = [...reactions, { emoji, userIds: [meId] }];
      else {
        const mine = has.userIds.includes(meId);
        reactions = reactions
          .map(r => (r.emoji === emoji ? { ...r, userIds: mine ? r.userIds.filter(u => u !== meId) : [...r.userIds, meId] } : r))
          .filter(r => r.userIds.length);
      }
      return { ...x, reactions };
    }));
    try { await api(`/api/messages/${m.id}/reactions`, { method: 'POST', json: { emoji } }); } catch (e) { fail(e); }
  }, [fail, meId]);

  const act = useCallback(async (m: MessageDTO, action: 'task' | 'log' | 'remind' | 'save') => {
    try {
      const res = await api<{ toast?: string; saved?: boolean }>(`/api/messages/${m.id}/actions`, { method: 'POST', json: { action } });
      if (res.toast) toast(res.toast);
      if (action === 'save') {
        setMsgs(list => list.map(x => (x.id === m.id ? { ...x, saved: !!res.saved } : x)));
        void loadBoot();
        if (viewRef.current === 'saved') void loadSaved();
      }
    } catch (e) { fail(e); }
  }, [fail, loadBoot, loadSaved, toast]);

  const reply = useCallback(async (text: string) => {
    const p = panelRef.current;
    if (p?.type !== 'thread') return false;
    try {
      await api(`/api/messages/${p.msgId}/replies`, { method: 'POST', json: { body: text } });
      void loadThread(p.msgId);
      if (active) void loadMessages(active);
      return true;
    } catch (e) { fail(e); return false; }
  }, [active, fail, loadMessages, loadThread]);

  const summarize = useCallback(async () => {
    if (!active) return;
    const id = active;
    setBanners(b => ({ ...b, [id]: { kind: 'loading' } }));
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const { summary } = await api<{ summary: string }>(`/api/channels/${id}/summary`);
      setBanners(b => ({ ...b, [id]: { kind: 'summary', text: summary } }));
    } catch (e) {
      setBanners(b => { const n = { ...b }; delete n[id]; return n; });
      fail(e);
    }
  }, [active, fail]);

  const setStage = useCallback(async (recordId: string, stage: string) => {
    try {
      await api(`/api/records/${recordId}`, { method: 'PATCH', json: { stage } });
      toast(stage === 'Won' ? 'Marked as won — posted to #wins 🎉' : `Stage set to ${stage}`);
      void loadBoot();
    } catch (e) { fail(e); }
  }, [fail, loadBoot, toast]);

  /** The room button next to a deal or contact: finds or creates its room, optionally posting a message. */
  const openRoom = useCallback(async (recordId: string, body?: string) => {
    try {
      const { id, created } = await api<{ id: string; created: boolean }>(`/api/records/${recordId}/room`, { method: 'POST', json: body ? { body } : {} });
      await loadBoot();
      setModal(null);
      setRecordView(null);
      openChannel(id);
      const name = bootRef.current?.records.find(r => r.id === recordId)?.name ?? 'this record';
      toast(created ? `Room started for ${name}` : body ? `Sent to ${name}’s room` : `Opened ${name}’s room`);
      return true;
    } catch (e) { fail(e); return false; }
  }, [fail, loadBoot, openChannel, toast]);

  const setFollow = useCallback(async (recordId: string, userId: string, follow: boolean) => {
    try {
      await api(`/api/records/${recordId}/followers`, { method: 'POST', json: { userId, follow } });
      await loadBoot();
      // Unfollowing takes you out of the room; don't leave it open on screen.
      const b = bootRef.current;
      if (b && activeRef.current && !b.channels.some(c => c.id === activeRef.current)) {
        const next = b.channels.find(c => c.kind === 'channel' && c.joined) ?? b.channels[0];
        if (next) openChannel(next.id);
      }
      const who = userId === meId ? 'You' : bootRef.current?.users.find(u => u.id === userId)?.first ?? 'They';
      toast(follow ? `${who} ${userId === meId ? 'are' : 'is'} now following` : `${who} ${userId === meId ? 'unfollowed' : 'was removed'}`);
    } catch (e) { fail(e); }
  }, [fail, loadBoot, meId, openChannel, toast]);

  const openDm = useCallback(async (userId: string) => {
    try {
      const { id } = await api<{ id: string }>('/api/channels', { method: 'POST', json: { kind: 'dm', userId } });
      await loadBoot();
      setModal(null);
      openChannel(id);
    } catch (e) { fail(e); }
  }, [fail, loadBoot, openChannel]);

  const createChannel = useCallback(async (name: string, isPrivate: boolean, topic: string) => {
    try {
      const { id } = await api<{ id: string }>('/api/channels', { method: 'POST', json: { name, isPrivate, topic } });
      await loadBoot();
      setModal(null);
      openChannel(id);
      toast('Channel created');
    } catch (e) { fail(e); }
  }, [fail, loadBoot, openChannel, toast]);

  const runSearch = useCallback(async () => {
    try {
      const d = await api<{ hits: SearchHit[] }>(`/api/search?q=${encodeURIComponent(query.trim())}`);
      setHits(d.hits);
      setView('search');
      setNavOpen(false);
    } catch (e) { fail(e); }
  }, [fail, query]);

  const onFilter = useCallback((f: 'unread' | 'mentions' | 'saved') => {
    if (f === 'saved') {
      if (viewRef.current === 'saved') { setView('chat'); stick.current = true; return; }
      setHits([]);
      setView('saved');
      setNavOpen(false);
      void loadSaved().catch(fail);
      return;
    }
    setFilter(cur => (cur === f ? null : f));
  }, [fail, loadSaved]);

  const openAudit = useCallback(() => {
    setView(v => (v === 'audit' ? 'chat' : 'audit'));
    setNavOpen(false);
  }, []);

  const jumpTo = useCallback((e: AuditEntry) => {
    openChannel(e.channelId, { flash: e.parentId ? undefined : e.messageId });
    if (e.parentId) openThread({ id: e.parentId } as MessageDTO);
  }, [openChannel, openThread]);

  const openHistory = useCallback((m: MessageDTO) => setHistoryFor(m.id), []);
  const closeHistory = useCallback(() => setHistoryFor(null), []);
  const joinCall = useCallback((c: CallDTO) => { setRinging(null); void calls.join(c); }, [calls]);

  const signOut = useCallback(async () => {
    await calls.leave();
    await api('/api/session', { method: 'DELETE' }).catch(() => {});
    router.refresh();
  }, [router]);

  const sendTyping = useCallback(() => {
    if (active) void fetch(`/api/channels/${active}/typing`, { method: 'POST' }).catch(() => {});
  }, [active]);

  /* ---------- render ---------- */
  if (!boot) return <div className="app" style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--faint)' }}>Loading Team Chat…</div>;

  const panelOpen = !!panel && view === 'chat' && !!ch;
  const banner = view === 'chat' && active ? banners[active] : undefined;
  const typingUser = activeTyping ? L.users.get(activeTyping.userId) : undefined;
  const focusedId = panel?.type === 'thread' ? panel.msgId : null;
  const meUser = L.users.get(meId);
  const mod = canModerate(meUser?.access);
  const liveByChannel = new Map(boot.calls.map(c => [c.channelId, c]));
  const liveById = new Map(boot.calls.map(c => [c.id, c]));
  const ringCall = ringing && !calls.call ? liveById.get(ringing) : undefined;

  return (
    <div className={`app${navOpen ? ' nav-open' : ''}${panelOpen && mid ? ' panel-open' : ''}`}>
      <nav className="rail" aria-label="CRM">
        <div className="logo">BM</div>
        {RAIL.map(([label, I]) => (
          <button key={label} className="ib" aria-label={label} title={label} onClick={() => toast(`${label} lives elsewhere in BigMouth — this app is Team Chat.`)}><I /></button>
        ))}
        <button className="ib active" aria-label="Team chat" aria-current="page" title="Team chat"><Rail.TeamChat />{totalUnread > 0 && <span className="dot" />}</button>
        {RAIL2.map(([label, I]) => (
          <button key={label} className="ib" aria-label={label} title={label} onClick={() => toast(`${label} lives elsewhere in BigMouth — this app is Team Chat.`)}><I /></button>
        ))}
      </nav>

      <Sidebar
        ref={searchRef}
        L={L}
        channels={channels}
        active={active}
        view={view}
        filter={filter}
        query={query}
        savedCount={boot.savedCount}
        calls={boot.calls}
        canAudit={mod}
        onAudit={openAudit}
        onOpen={openChannel}
        onFilter={onFilter}
        onQuery={q => { setQuery(q); if (!q.trim() && viewRef.current === 'search') setView('chat'); }}
        onSearch={runSearch}
        onNewChannel={() => setModal('channel')}
        onNewDm={() => setModal('dm')}
        onPickRecord={type => setModal({ pick: type })}
        onSignOut={signOut}
      />

      <main className="main">
        <header className="conv-head">
          <button className="ib sm menu-btn" onClick={() => setNavOpen(true)} aria-label="Open chat list"><Menu /></button>
          {view !== 'chat' ? (
            <>
              <button className="ib sm" onClick={() => { setView('chat'); stick.current = true; }} aria-label="Back to chat"><Back /></button>
              <h1>{view === 'saved' ? 'Saved messages' : view === 'audit' ? 'Message audit log' : `Results for “${query.trim()}”`}</h1>
            </>
          ) : ch ? (
            <Header ch={ch} L={L} callSlot={
              <CallButtons live={liveByChannel.get(ch.id)} inCall={!!calls.call && calls.call.channelId === ch.id} joining={calls.joining}
                onStart={media => void calls.start(ch.id, media)} onJoin={joinCall} />
            } onSummarize={summarize} onDetails={() => setPanel(p => (p?.type === 'details' ? null : { type: 'details' }))} onOpenRecord={r => toast(`Opening ${r} in the CRM…`)} />
          ) : null}
        </header>

        <div className="scroll" ref={scrollRef} onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
          {banner && (
            <div className={`banner${banner.kind === 'loading' ? ' loading' : ''}`}>
              <span className="ic"><Spark /></span>
              <div>
                {banner.kind === 'loading' && <strong>Summarizing</strong>}
                {banner.kind === 'summary' && <><strong>Summary.</strong> {banner.text}</>}
                {banner.kind === 'catchup' && <CatchupText text={banner.text ?? ''} />}
              </div>
              <button className="x" onClick={() => setBanners(b => { const n = { ...b }; delete n[active!]; return n; })} aria-label="Dismiss">×</button>
            </div>
          )}

          {view === 'chat' && ch && (
            <div className="messages">
              {msgsFor !== ch.id ? <div className="empty">Loading…</div>
                : msgs.length === 0 ? <><div className="day">Today</div><div className="empty">This is the very start of {convLabel(ch, L)}. Say hi 👋</div></>
                : msgs.map((m, i) => {
                    const d = dayLabel(m.createdAt);
                    const showDay = i === 0 || dayLabel(msgs[i - 1].createdAt) !== d;
                    return (
                      <Fragment key={m.id}>
                        {showDay && <div className="day">{d}</div>}
                        <MessageItem m={m} ch={ch} L={L} focused={focusedId === m.id} flash={flash === m.id}
                          onThread={openThread} onReact={react} onAction={act} onEdit={setEditing} onDelete={del} onRecord={openRecord}
                          canMod={mod} onHistory={openHistory}
                          liveCall={m.meta.call ? liveById.get(m.meta.call.id) : undefined}
                          inThisCall={!!m.meta.call && calls.call?.id === m.meta.call.id} onJoinCall={joinCall} />
                      </Fragment>
                    );
                  })}
            </div>
          )}
          {view === 'chat' && ch && (
            <div className="typing" aria-live="polite">
              {typingUser && <><i /><i /><i /> {typingUser.kind === 'ai' ? 'BigMouth AI is thinking…' : `${typingUser.first} is typing…`}</>}
            </div>
          )}

          {view === 'audit' && mod && (
            <AuditView L={L} channels={channels} access={meUser!.access as 'admin' | 'manager'} onJump={jumpTo} onError={fail} onToast={t => toast(t)} />
          )}

          {(view === 'search' || view === 'saved') && (
            <div className="results">
              {hits.length === 0 ? (
                <div className="empty">{view === 'saved' ? 'Nothing saved yet. Hover a message and click the bookmark to save it.' : `No messages match “${query.trim()}”.`}</div>
              ) : (
                <>
                  <div className="time">{hits.length} result{hits.length === 1 ? '' : 's'}</div>
                  {hits.map(({ channelId, message: m }) => {
                    const c = channels.find(x => x.id === channelId);
                    const text = m.body || (m.meta.stage ? `Stage changed ${m.meta.stage.from} → ${m.meta.stage.to}` : m.marks.map(x => x.text).join(' · '));
                    return (
                      <button key={m.id} className="result" onClick={() => { setQuery(''); openChannel(channelId, { flash: m.parentId ? undefined : m.id }); if (m.parentId) openThread({ ...m, id: m.parentId }); }}>
                        <div className="where">{c ? convLabel(c, L) : 'Chat'} · {m.authorId === meId ? 'You' : L.users.get(m.authorId)?.name} · {dayLabel(m.createdAt)} {fmtTime(m.createdAt)}{m.parentId ? ' · in thread' : ''}</div>
                        <div><Highlight text={trim(text.replace(/\*\*/g, ''), 220)} q={view === 'search' ? query.trim() : ''} /></div>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        {view === 'chat' && ch && (
          <Composer ch={ch} L={L} editing={editing} onSend={send} onSaveEdit={saveEdit} onCancelEdit={() => setEditing(null)} onEditLast={editLast} onTyping={sendTyping} onError={msg => toast(msg, { err: true })} />
        )}
      </main>

      {panelOpen && (
        <SidePanel
          mode={panel!.type}
          ch={ch!}
          L={L}
          thread={thread}
          onClose={() => setPanel(null)}
          onReply={reply}
          onRecord={openRecord}
          onStage={setStage}
          onDm={openDm}
          onFollow={setFollow}
          roomState={roomState}
          onRoom={id => void openRoom(id)}
        />
      )}

      <div className="scrim" onClick={() => { setNavOpen(false); if (mid) setPanel(null); }} />

      {calls.call && (
        <CallDock call={calls.call} ch={channels.find(x => x.id === calls.call!.channelId)} L={L}
          onLeave={() => void calls.leave()} onMic={calls.toggleMic} onCam={() => void calls.toggleCam()} onScreen={() => void calls.toggleScreen()}
          onOpenChat={() => openChannel(calls.call!.channelId)} />
      )}
      {ringCall && (
        <IncomingCall call={ringCall} ch={channels.find(x => x.id === ringCall.channelId)} L={L}
          onJoin={() => { openChannel(ringCall.channelId); joinCall(ringCall); }} onDismiss={() => setRinging(null)} />
      )}
      {historyFor && <HistoryModal messageId={historyFor} L={L} onClose={closeHistory} onError={fail} />}

      {modal === 'channel' && <NewChannelModal onClose={() => setModal(null)} onCreate={createChannel} />}
      {modal === 'dm' && <NewDmModal L={L} onClose={() => setModal(null)} onPick={openDm} />}
      {modal && typeof modal === 'object' && !recordView && (
        <RecordPicker type={modal.pick} L={L} roomState={roomState} onClose={() => setModal(null)} onShow={setRecordView} onRoom={id => void openRoom(id)} />
      )}
      {recordView && (
        <RecordModal id={recordView} L={L} roomState={roomState} onClose={() => setRecordView(null)} onRoom={openRoom} onFollow={setFollow} onShow={setRecordView} />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast${t.err ? ' err' : ''}`}>
            {t.err ? <Alert /> : <Check />}
            <span>{t.text}</span>
            {t.action && <button className="btn small" onClick={() => { t.action!.run(); setToasts(x => x.filter(y => y.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Header({ ch, L, callSlot, onSummarize, onDetails, onOpenRecord }: { ch: ChannelDTO; L: Lookup; callSlot: React.ReactNode; onSummarize: () => void; onDetails: () => void; onOpenRecord: (name: string) => void }) {
  const summarize = <button className="btn" onClick={onSummarize}><Spark /><span className="lbl">Summarize</span></button>;
  const details = <button className="ib sm bordered" onClick={onDetails} aria-label="Details" title="Details"><Info /></button>;
  let title: React.ReactNode;
  let meta: React.ReactNode[] = [];
  let actions: React.ReactNode;

  if (ch.kind === 'record') {
    const r = L.records.get(ch.recordId!);
    if (!r) return null;
    const owner = L.users.get(r.ownerId)?.name ?? '—';
    title = <><span className={`tag ${r.type}`} style={{ padding: '2px 5px' }}>{TAG[r.type]}</span><h1>{r.name}</h1></>;
    meta = r.type === 'deal' ? [r.stage, r.value, `Owner · ${owner}`] : r.type === 'contact' ? [r.title, `Owner · ${owner}`] : [r.industry, r.pipeline, `Owner · ${owner}`];
    meta.push(`${ch.members.length} members`);
    actions = <>{summarize}{details}<button className="btn primary" onClick={() => onOpenRecord(r.name)}>{OPEN_LABEL[r.type]}</button></>;
  } else if (ch.kind === 'dm') {
    const other = L.users.get(ch.members.find(m => m !== L.me) ?? L.me);
    title = <><Avatar user={other} size="xs" /><h1>{other?.name}</h1></>;
    meta = [other?.role, other?.online ? '● Online' : 'Away'];
    actions = <>{summarize}{details}</>;
  } else if (ch.kind === 'group') {
    title = <h1>{ch.name}</h1>;
    meta = [ch.members.map(m => (m === L.me ? 'You' : L.users.get(m)?.first)).join(', ')];
    actions = <>{summarize}{details}</>;
  } else {
    title = <h1>{ch.isPrivate ? <Lock size={15} /> : <span style={{ color: 'var(--faint)' }}>#</span>}{ch.name}</h1>;
    meta = [ch.isPrivate ? 'Private' : 'Public', `${ch.members.length} members`, ch.topic ? trim(ch.topic, 60) : null];
    actions = <>{summarize}{details}</>;
  }
  return (
    <>
      <div className="conv-info">
        <div className="conv-title">{title}</div>
        <div className="conv-meta">{meta.filter(Boolean).map((x, i) => <span key={i} className="chip">{x}</span>)}</div>
      </div>
      <div className="conv-actions">{callSlot}{actions}</div>
    </>
  );
}

function CatchupText({ text }: { text: string }) {
  const i = text.indexOf('.');
  const head = i > 0 ? text.slice(0, i + 1) : text;
  const rest = i > 0 ? text.slice(i + 1) : '';
  return <><strong>Catch-up · {head}</strong>{rest}</>;
}

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const ql = q.toLowerCase();
  const out: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  for (let j = lower.indexOf(ql); j !== -1; j = lower.indexOf(ql, i)) {
    out.push(text.slice(i, j), <mark key={k++}>{text.slice(j, j + q.length)}</mark>);
    i = j + q.length;
  }
  out.push(text.slice(i));
  return <>{out}</>;
}

