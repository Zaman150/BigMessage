'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ChannelDTO, FileRef, MessageDTO } from '@/lib/types';
import { Clip, Lock, Mic } from './Icons';
import { Avatar, TAG, convLabel, fmtSize, type Lookup } from './util';

const COMMANDS = [
  { cmd: 'task', desc: 'Create a task on this record' },
  { cmd: 'note', desc: 'Save message as record note' },
  { cmd: 'handoff', desc: 'Pass record to a teammate' },
  { cmd: 'ask', desc: 'Ask BigMouth AI about this chat' },
  { cmd: 'remind', desc: 'Remind me tomorrow at 9:00' },
];

type Item = { insert: string; node: ReactNode };
type Pop = { trigger: string; start: number; end: number; items: Item[]; index: number; title: string };

type Props = {
  ch: ChannelDTO;
  L: Lookup;
  editing: MessageDTO | null;
  onSend: (text: string, files: FileRef[]) => Promise<boolean>;
  onSaveEdit: (text: string) => Promise<void>;
  onCancelEdit: () => void;
  onEditLast: () => void;
  onTyping: () => void;
  onError: (msg: string) => void;
};

export default function Composer({ ch, L, editing, onSend, onSaveEdit, onCancelEdit, onEditLast, onTyping, onError }: Props) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<FileRef[]>([]);
  const [uploading, setUploading] = useState(0);
  const [pop, setPop] = useState<Pop | null>(null);
  const [rec, setRec] = useState<{ secs: number } | null>(null);
  const recRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; timer: ReturnType<typeof setInterval>; started: number } | null>(null);
  const lastTyping = useRef(0);
  const sending = useRef(false);

  // reset draft when switching chats
  useEffect(() => {
    setText('');
    setFiles([]);
    setPop(null);
    if (window.matchMedia('(min-width: 861px)').matches) ta.current?.focus();
  }, [ch.id]);

  useEffect(() => {
    if (editing) {
      setText(editing.body);
      requestAnimationFrame(() => {
        const t = ta.current;
        if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
      });
    }
  }, [editing]);

  useLayoutEffect(() => {
    const t = ta.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 180) + 'px';
  }, [text]);

  if (ch.isBotChannel) {
    return (
      <div className="composer-wrap">
        <div className="composer"><div className="readonly-note"><Lock /> Only automations post in {convLabel(ch, L)}. Hover a message and click Reply to discuss it in a thread.</div></div>
      </div>
    );
  }

  function computePop(value: string, caret: number) {
    const before = value.slice(0, caret);
    const m = before.match(/(^|\s)([/@#])([\w-]*)$/);
    if (!m) return setPop(null);
    const trigger = m[2];
    const q = m[3].toLowerCase();
    const start = caret - m[3].length - 1;
    if (trigger === '/' && start !== 0) return setPop(null);
    let items: Item[] = [];
    let title = '';
    if (trigger === '/') {
      title = 'Actions';
      items = COMMANDS.filter(c => c.cmd.startsWith(q)).map(c => ({ insert: `/${c.cmd} `, node: <><strong>/{c.cmd}</strong> <span className="d">{c.desc}</span></> }));
    } else if (trigger === '@') {
      title = 'People';
      items = [...L.users.values()]
        .filter(u => u.kind === 'human' && u.id !== L.me && u.name.toLowerCase().includes(q))
        .map(u => ({ insert: `@${u.first} `, node: <><Avatar user={u} size="xs" /><strong>{u.name}</strong> <span className="d">{u.role}</span></> }));
    } else {
      title = 'CRM records';
      items = [...L.records.values()]
        .filter(r => r.name.toLowerCase().includes(q) || r.tag.toLowerCase().includes(q))
        .map(r => ({
          insert: `#${r.tag} `,
          node: <><span className={`tag ${r.type}`}>{TAG[r.type]}</span><strong>{r.name}</strong> <span className="d">{r.type === 'deal' ? `${r.stage} · ${r.value}` : r.type === 'contact' ? r.title : r.industry}</span></>,
        }));
    }
    if (!items.length) return setPop(null);
    setPop(p => ({ trigger, start, end: caret, items, title, index: p && p.trigger === trigger ? Math.min(p.index, items.length - 1) : 0 }));
  }

  function pick(i: number) {
    if (!pop) return;
    const it = pop.items[i];
    const next = text.slice(0, pop.start) + it.insert + text.slice(pop.end);
    setText(next);
    setPop(null);
    const pos = pop.start + it.insert.length;
    requestAnimationFrame(() => { ta.current?.focus(); ta.current?.setSelectionRange(pos, pos); });
  }

  function insertTrigger(ch: string) {
    const t = ta.current!;
    const pos = t.selectionStart ?? text.length;
    const pre = pos > 0 && !/\s/.test(text[pos - 1]) ? ' ' : '';
    const next = text.slice(0, pos) + pre + ch + text.slice(pos);
    const np = pos + pre.length + 1;
    setText(next);
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(np, np); computePop(next, np); });
  }

  async function submit() {
    if (sending.current || uploading) return;
    const value = text.trim();
    if (editing) {
      if (!value) return;
      await onSaveEdit(value);
      setText('');
      return;
    }
    if (!value && !files.length) return;
    sending.current = true;
    const ok = await onSend(value, files);
    sending.current = false;
    if (ok) { setText(''); setFiles([]); setPop(null); }
  }

  async function upload(file: File) {
    setUploading(n => n + 1);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Upload failed');
      setFiles(f => [...f, data as FileRef]);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setUploading(n => n - 1);
    }
  }

  async function toggleVoice() {
    if (recRef.current) {
      const r = recRef.current;
      clearInterval(r.timer);
      r.mr.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return onError('Voice notes need microphone access, which this browser doesn’t offer here.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const secs = Math.max(1, Math.round((Date.now() - (recRef.current?.started ?? Date.now())) / 1000));
        recRef.current = null;
        setRec(null);
        const type = mr.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        void upload(new File(chunks, `Voice note (${secs}s).${ext}`, { type }));
      };
      mr.start();
      const started = Date.now();
      recRef.current = { mr, chunks, started, timer: setInterval(() => setRec({ secs: Math.round((Date.now() - started) / 1000) }), 500) };
      setRec({ secs: 0 });
    } catch {
      onError('Microphone permission was denied.');
    }
  }

  return (
    <div className="composer-wrap">
      {pop && (
        <div className="popover" role="listbox" onMouseDown={e => e.preventDefault()}>
          <div className="pop-h">{pop.title}</div>
          {pop.items.map((it, i) => (
            <button key={i} type="button" role="option" aria-selected={i === pop.index} className={`pop-i${i === pop.index ? ' act' : ''}`} onClick={() => pick(i)}>{it.node}</button>
          ))}
        </div>
      )}
      <div className="composer">
        <div className="attachments">
          {editing && <span className="att edit">Editing message · Esc to cancel<button onClick={() => { setText(''); onCancelEdit(); }} aria-label="Cancel edit">×</button></span>}
          {files.map((f, i) => (
            <span key={f.id} className="att">📎 {f.name} <span className="time">{fmtSize(f.size)}</span><button onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>×</button></span>
          ))}
          {uploading > 0 && <span className="att">Uploading…</span>}
        </div>
        <textarea
          ref={ta}
          rows={1}
          value={text}
          aria-label={`Message ${convLabel(ch, L)}`}
          placeholder={`Message ${convLabel(ch, L)} — / for actions, @ to mention, # to link a record`}
          onChange={e => {
            setText(e.target.value);
            computePop(e.target.value, e.target.selectionStart);
            if (e.target.value && Date.now() - lastTyping.current > 2500) { lastTyping.current = Date.now(); onTyping(); }
          }}
          onClick={e => computePop(text, e.currentTarget.selectionStart)}
          onBlur={() => setTimeout(() => setPop(null), 150)}
          onKeyDown={e => {
            if (pop) {
              if (e.key === 'ArrowDown') { e.preventDefault(); return setPop({ ...pop, index: (pop.index + 1) % pop.items.length }); }
              if (e.key === 'ArrowUp') { e.preventDefault(); return setPop({ ...pop, index: (pop.index - 1 + pop.items.length) % pop.items.length }); }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); return pick(pop.index); }
              if (e.key === 'Escape') { e.preventDefault(); return setPop(null); }
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); return; }
            if (e.key === 'Escape' && editing) { setText(''); onCancelEdit(); return; }
            if (e.key === 'ArrowUp' && !text && !editing) { e.preventDefault(); onEditLast(); }
          }}
        />
        <div className="composer-bar">
          <button className="ib xs" onClick={() => fileInput.current?.click()} aria-label="Attach file" title="Attach file"><Clip /></button>
          <button className="ib xs strong" onClick={() => insertTrigger('@')} aria-label="Mention a person" title="Mention a person">@</button>
          <button className="ib xs strong" onClick={() => insertTrigger('#')} aria-label="Link a CRM record" title="Link a CRM record">#</button>
          <button className={`ib xs${rec ? ' rec' : ''}`} onClick={toggleVoice} aria-label={rec ? 'Stop recording' : 'Record voice note'} title={rec ? 'Stop recording' : 'Record voice note'}><Mic /></button>
          {rec && <span className="recording">Recording 0:{String(rec.secs).padStart(2, '0')} · click mic to stop</span>}
          {!rec && <span className="internal"><Lock size={13} />Internal only<span className="long">&nbsp;— never visible to the contact</span></span>}
          <button className="btn primary send" onClick={() => void submit()} disabled={uploading > 0}>{editing ? 'Save' : 'Send'}</button>
        </div>
        <input
          ref={fileInput}
          type="file"
          hidden
          multiple
          onChange={e => {
            for (const f of Array.from(e.target.files ?? [])) void upload(f);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}
