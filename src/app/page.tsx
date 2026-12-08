import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSessionUserId } from '@/lib/session';
import ChatApp from '@/components/ChatApp';
import Login from '@/components/Login';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const userId = await getSessionUserId();
  if (!userId) {
    const people = await db.select().from(schema.users).where(eq(schema.users.kind, 'human'));
    return <Login people={people.map(p => ({ id: p.id, name: p.name, initials: p.initials, color: p.color, role: p.role }))} />;
  }
  return <ChatApp meId={userId} />;
}
