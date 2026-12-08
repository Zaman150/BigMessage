import { ensureDatabase } from '@/db/ready';
import { bus } from '@/lib/events';
import { canAccess } from '@/lib/queries';
import { getSessionUserId } from '@/lib/session';
import type { StreamEvent } from '@/lib/types';

export const dynamic = 'force-dynamic';
// Vercel caps how long a function can run; the browser's EventSource reconnects on its own.
export const maxDuration = 300;

/** Server-Sent Events: pushes chat changes to the signed-in user's open tabs. */
export async function GET(req: Request) {
  await ensureDatabase();
  const userId = await getSessionUserId();
  if (!userId) return new Response('Not signed in', { status: 401 });

  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let open = true;
      const raw = (s: string) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cleanup();
        }
      };
      const write = (e: StreamEvent) => raw(`data: ${JSON.stringify(e)}\n\n`);
      write({ type: 'hello', userId });
      const unsub = bus.subscribe(userId, e => {
        void (async () => {
          if (e.type === 'message') {
            if (e.onlyUserId && e.onlyUserId !== userId) return;
            if (!(await canAccess(userId, e.channelId))) return;
          }
          if (e.type === 'rtc' && e.toUser !== userId) return;
          if (e.type === 'call' && !(await canAccess(userId, e.channelId))) return;
          if (e.type === 'typing') {
            if (e.userId === userId || !(await canAccess(userId, e.channelId))) return;
          }
          write(e);
        })();
      });
      const ping = setInterval(() => raw(': ping\n\n'), 25_000);
      cleanup = () => {
        if (!open) return;
        open = false;
        clearInterval(ping);
        unsub();
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener('abort', () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
