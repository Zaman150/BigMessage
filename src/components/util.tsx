'use client';
import { Fragment, type ReactNode } from 'react';
import { Bolt, Spark } from './Icons';
import type { ChannelDTO, RecordDTO, UserDTO } from '@/lib/types';

export const TAG = { deal: 'DEAL', contact: 'CONT', company: 'CO' } as const;
export const OPEN_LABEL = { deal: 'Open deal', contact: 'Open contact', company: 'Open company' } as const;

export const pad = (n: number) => String(n).padStart(2, '0');
export const fmtTime = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export function dayLabel(ms: number) {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
export const trim = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const fmtSize = (b: number) => (b > 1024 * 1024 ? (b / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

export type Lookup = {
  me: string;
  users: Map<string, UserDTO>;
  records: Map<string, RecordDTO>;
  recordByTag: (tag: string) => RecordDTO | undefined;
  userByFirst: (first: string) => UserDTO | undefined;
};

export function convName(c: ChannelDTO, L: Lookup) {
  if (c.kind === 'record') return L.records.get(c.recordId!)?.name ?? 'Record';
  if (c.kind === 'dm') {
    const other = c.members.find(m => m !== L.me) ?? L.me;
    return L.users.get(other)?.name ?? 'Direct message';
  }
  return c.name ?? 'Chat';
}
export const convLabel = (c: ChannelDTO, L: Lookup) => (c.kind === 'channel' ? `#${c.name}` : convName(c, L));
export const displayName = (id: string, L: Lookup) => (id === L.me ? 'You' : L.users.get(id)?.name ?? 'Someone');

export function Avatar({ user, size = '', me }: { user?: UserDTO; size?: '' | 'xs' | 'sm' | 'lg'; me?: boolean }) {
  if (!user) return <div className={`av ${size}`} style={{ background: 'var(--border)' }}>?</div>;
  if (user.kind === 'bot') return <div className={`av bot ${size}`}><Bolt /></div>;
  if (user.kind === 'ai') return <div className={`av ai ${size}`}><Spark /></div>;
  return (
    <div className={`av ${size}`} style={{ background: user.color }} title={user.name}>
      {me ? 'YO' : user.initials}
      {size === 'xs' && user.online && <span className="presence" />}
    </div>
  );
}

/** Renders **bold**, @mentions and #record links as React nodes (no raw HTML). */
export function RichText({ text, L, onRecord }: { text: string; L: Lookup; onRecord?: (recordId: string) => void }) {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|(^|[\s(])([@#])([A-Za-z]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(<strong key={k++}>{m[1]}</strong>);
    } else {
      const [, , pre, sigil, word] = m;
      if (pre) out.push(pre);
      if (sigil === '@') {
        const u = L.userByFirst(word);
        out.push(u ? <span key={k++} className={`mention${u.id === L.me ? ' me' : ''}`}>@{u.first}</span> : `@${word}`);
      } else {
        const r = L.recordByTag(word);
        out.push(r ? <button key={k++} type="button" className="reclink" onClick={() => onRecord?.(r.id)}>#{r.name}</button> : `#${word}`);
      }
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out.map((n, i) => <Fragment key={i}>{n}</Fragment>)}</>;
}

export async function api<T = Record<string, unknown>>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { 'content-type': 'application/json', ...(rest.headers ?? {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}
