'use client';
import { useEffect, useRef, useState } from 'react';
import { Avatar, type Lookup } from './util';

export function NewChannelModal({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, isPrivate: boolean, topic: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [isPrivate, setPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="New channel"
        onSubmit={async e => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          await onCreate(name, isPrivate, topic);
          setBusy(false);
        }}
      >
        <h2>New channel</h2>
        <label>Name<input ref={ref} className="field" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. q1-launch" maxLength={40} required /></label>
        <label>Topic (optional)<input className="field" value={topic} onChange={e => setTopic(e.target.value)} placeholder="What’s this channel for?" maxLength={200} /></label>
        <label className="check"><input type="checkbox" checked={isPrivate} onChange={e => setPrivate(e.target.checked)} /> Private — only invited members can see it</label>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>Create</button>
        </div>
      </form>
    </div>
  );
}

export function NewDmModal({ L, onClose, onPick }: { L: Lookup; onClose: () => void; onPick: (userId: string) => void }) {
  const people = [...L.users.values()].filter(u => u.kind === 'human' && u.id !== L.me);
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="New message">
        <h2>Message a teammate</h2>
        <div className="pick">
          {people.map((u, i) => (
            <button key={u.id} className="nav" autoFocus={i === 0} onClick={() => onPick(u.id)}>
              <Avatar user={u} size="xs" />
              <span className="name">{u.name}</span>
              <span className="meta">{u.online ? 'online' : u.role}</span>
            </button>
          ))}
        </div>
        <div className="modal-actions"><button className="btn" onClick={onClose}>Cancel</button></div>
      </div>
    </div>
  );
}
