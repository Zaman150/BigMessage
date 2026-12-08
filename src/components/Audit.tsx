'use client';
import { useCallback, useEffect, useState } from 'react';
import type { AuditEntry, ChannelDTO, MessageHistory } from '@/lib/types';
import { Download, History, Shield } from './Icons';
import { api, Avatar, dayLabel, fmtTime, type Lookup } from './util';

/* ---------- word diff (LCS over words) ---------- */
type Part = { text: string; op: 'same' | 'add' | 'del' };
export function wordDiff(a: string, b: string): Part[] {
  const A = a.split(/(\s+)/);
  const B = b.split(/(\s+)/);
  if (A.length * B.length > 250_000) return [{ text: a, op: 'del' }, { text: b, op: 'add' }];
  const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Part[] = [];
  const push = (text: string, op: Part['op']) => {
    const last = out[out.length - 1];
    if (last?.op === op) last.text += text;
    else out.push({ text, op });
  };
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { push(A[i], 'same'); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) push(A[i++], 'del');
    else push(B[j++], 'add');
  }
  while (i < A.length) push(A[i++], 'del');
  while (j < B.length) push(B[j++], 'add');
  return out;
}

function Diff({ before, after }: { before: string; after: string }) {
  return (
    <div className="diff">
      {wordDiff(before, after).map((p, i) => (p.op === 'same' ? <span key={i}>{p.text}</span> : p.op === 'add' ? <ins key={i}>{p.text}</ins> : <del key={i}>{p.text}</del>))}
    </div>
  );
}

const when = (ms: number) => `${dayLabel(ms)} ${fmtTime(ms)}`;
const nameOf = (id: string, L: Lookup) => (id === L.me ? 'You' : L.users.get(id)?.name ?? 'Someone');

function verb(e: AuditEntry, L: Lookup) {
  const own = e.actorId === e.authorId;
  const whose = e.authorId === L.me ? 'your' : own ? 'their' : `${nameOf(e.authorId, L)}’s`;
  if (e.action === 'edit') return `edited ${whose} message`;
  if (e.action === 'delete') return own ? `deleted ${whose} message` : `removed ${whose} message`;
  return `restored ${whose} message`;
}

function EntryBody({ e }: { e: AuditEntry }) {
  if (e.action === 'edit' && e.after != null) {
    return (
      <>
        <Diff before={e.before} after={e.after} />
        <details className="raw">
          <summary>Show full before / after</summary>
          <div className="ba"><span className="k">Before</span><div className="msg-text">{e.before}</div></div>
          <div className="ba"><span className="k">After</span><div className="msg-text">{e.after}</div></div>
        </details>
      </>
    );
  }
  return <div className={`msg-text quote${e.action === 'delete' ? ' gone' : ''}`}>{e.before || <em className="faint">(no text)</em>}</div>;
}

/** Full-page audit log for admins and managers. */
export function AuditView({ L, channels, access, onJump, onError, onToast }: {
  L: Lookup;
  channels: ChannelDTO[];
  access: 'admin' | 'manager';
  onJump: (e: AuditEntry) => void;
  onError: (e: unknown) => void;
  onToast: (t: string) => void;
}) {
  const [action, setAction] = useState('');
  const [person, setPerson] = useState('');
  const [q, setQ] = useState('');
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  const params = useCallback((extra: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    if (action) p.set('action', action);
    if (person) p.set('person', person);
    if (q.trim()) p.set('q', q.trim());
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return p.toString();
  }, [action, person, q]);

  const load = useCallback(async (append = false, cursor?: number) => {
    setBusy(true);
    try {
      const d = await api<{ entries: AuditEntry[]; more: boolean }>(`/api/audit?${params(cursor ? { before: String(cursor) } : {})}`);
      setEntries(cur => (append && cur ? [...cur, ...d.entries] : d.entries));
      setMore(d.more);
    } catch (e) { onError(e); } finally { setBusy(false); }
  }, [onError, params]);

  // Reload when filters change (search waits for typing to pause).
  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, person, q]);

  const restore = async (e: AuditEntry) => {
    try {
      await api(`/api/messages/${e.messageId}`, { method: 'PATCH', json: { restore: true } });
      onToast('Message restored');
      void load();
    } catch (err) { onError(err); }
  };

  const people = [...L.users.values()].filter(u => u.kind === 'human');
  const visible = new Set(channels.map(c => c.id));

  return (
    <div className="audit">
      <div className="audit-intro">
        <Shield />
        <div>
          Every edit, delete and restore is recorded here with the text before and after.{' '}
          {access === 'admin' ? 'As an admin you see every chat in the workspace, including private ones.' : 'As a manager you see the chats you have access to.'}
          {' '}Entries can’t be changed or removed.
        </div>
      </div>
      <div className="audit-filters">
        <div className="seg" role="group" aria-label="Action">
          {[['', 'All'], ['edit', 'Edits'], ['delete', 'Deletes'], ['restore', 'Restores']].map(([v, l]) => (
            <button key={v} className={`chip${action === v ? ' on' : ''}`} aria-pressed={action === v} onClick={() => setAction(v)}>{l}</button>
          ))}
        </div>
        <select className="field sm" value={person} onChange={e => setPerson(e.target.value)} aria-label="Person">
          <option value="">Anyone</option>
          {people.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input className="field sm grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Search the text" aria-label="Search the text" />
        <a className="btn small" href={`/api/audit?${params({ format: 'csv' })}`} download><Download /> Export CSV</a>
      </div>

      {entries === null ? <div className="empty">Loading…</div>
        : entries.length === 0 ? <div className="empty">Nothing matches. Edits and deletes will show up here as they happen.</div>
        : (
          <ol className="audit-list">
            {entries.map(e => (
              <li key={e.id} className={`audit-row ${e.action}`}>
                <Avatar user={L.users.get(e.actorId)} size="sm" />
                <div className="audit-main">
                  <div className="audit-head">
                    <strong>{nameOf(e.actorId, L)}</strong> {verb(e, L)}
                    <span className={`act-pill ${e.action}`}>{e.action}</span>
                  </div>
                  <div className="time">{e.chat}{e.parentId ? ' · in a thread' : ''} · {when(e.at)}</div>
                  <EntryBody e={e} />
                  <div className="audit-actions">
                    {e.deletedNow
                      ? <button className="btn small" onClick={() => restore(e)}>Restore message</button>
                      : visible.has(e.channelId) && <button className="btn small" onClick={() => onJump(e)}>Go to message</button>}
                    {e.deletedNow && <span className="faint">Currently deleted</span>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      {more && <div className="audit-more"><button className="btn" disabled={busy} onClick={() => entries && void load(true, entries[entries.length - 1].at)}>{busy ? 'Loading…' : 'Load older'}</button></div>}
    </div>
  );
}

/** Version history of one message, opened from its “(edited)” label. */
export function HistoryModal({ messageId, L, onClose, onError }: { messageId: string; L: Lookup; onClose: () => void; onError: (e: unknown) => void }) {
  const [h, setH] = useState<MessageHistory | null>(null);
  useEffect(() => {
    api<MessageHistory>(`/api/messages/${messageId}/history`).then(setH).catch(e => { onError(e); onClose(); });
  }, [messageId, onClose, onError]);
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label="Edit history">
        <h2><History size={16} /> Edit history</h2>
        {!h ? <div className="empty">Loading…</div> : (
          <>
            <div className="hist-now">
              <div className="k">{h.message.deletedAt ? 'Deleted' : 'Current version'} · {nameOf(h.message.authorId, L)} · sent {when(h.message.createdAt)}</div>
              <div className={`msg-text quote${h.message.deletedAt ? ' gone' : ''}`}>{h.message.body}</div>
            </div>
            {h.events.length === 0 ? <div className="empty">No changes recorded.</div> : (
              <ol className="audit-list compact">
                {h.events.map(e => (
                  <li key={e.id} className={`audit-row ${e.action}`}>
                    <Avatar user={L.users.get(e.actorId)} size="xs" />
                    <div className="audit-main">
                      <div className="audit-head"><strong>{nameOf(e.actorId, L)}</strong> {verb(e, L)} <span className="time">· {when(e.at)}</span></div>
                      <EntryBody e={e} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
        <div className="modal-actions"><button className="btn" onClick={onClose} autoFocus>Close</button></div>
      </div>
    </div>
  );
}
