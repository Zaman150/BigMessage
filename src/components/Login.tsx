'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type P = { id: string; name: string; initials: string; color: string; role: string; access: 'admin' | 'manager' | 'member' };

/** Demo sign-in. In BigMouth, the CRM's own login replaces this screen. */
export default function Login({ people }: { people: P[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const signIn = async (id: string) => {
    setBusy(id);
    const res = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: id }) });
    if (res.ok) router.refresh();
    else setBusy(null);
  };
  return (
    <main className="login">
      <div className="login-card">
        <div className="logo">BM</div>
        <div>
          <h1>BigMouth Team Chat</h1>
          <p>Demo workspace · pick a teammate to sign in as. Open a second browser (or a private window) as someone else to see messages and calls arrive live. Admins and managers can open the message audit log.</p>
        </div>
        <div className="pick">
          {people.map(p => (
            <button key={p.id} className="nav" onClick={() => signIn(p.id)} disabled={!!busy}>
              <span className="av xs" style={{ background: p.color }}>{p.initials}</span>
              <span className="name">{p.name}{p.access !== 'member' && <span className={`access-tag ${p.access}`}>{p.access}</span>}</span>
              <span className="meta">{busy === p.id ? 'Signing in…' : p.role}</span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
