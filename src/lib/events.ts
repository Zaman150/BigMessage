import 'server-only';
import type { StreamEvent } from './types';

/*
 * In-process pub/sub that feeds the /api/stream Server-Sent Events endpoint.
 * One Node process is enough for a single server. When running several instances,
 * swap publish/subscribe for Redis pub/sub (same interface).
 */
type Sub = { userId: string; send: (e: StreamEvent) => void };

class Bus {
  subs = new Set<Sub>();
  presence = new Map<string, number>();

  publish(e: StreamEvent) {
    for (const s of this.subs) {
      try {
        s.send(e);
      } catch {
        /* connection closed */
      }
    }
  }

  subscribe(userId: string, send: (e: StreamEvent) => void) {
    const sub = { userId, send };
    this.subs.add(sub);
    const n = (this.presence.get(userId) ?? 0) + 1;
    this.presence.set(userId, n);
    if (n === 1) this.publish({ type: 'presence', userId, online: true });
    return () => {
      this.subs.delete(sub);
      const left = (this.presence.get(userId) ?? 1) - 1;
      if (left <= 0) {
        this.presence.delete(userId);
        this.publish({ type: 'presence', userId, online: false });
      } else this.presence.set(userId, left);
    };
  }

  isOnline(userId: string) {
    return (this.presence.get(userId) ?? 0) > 0;
  }
}

const g = globalThis as { __bmBus?: Bus };
export const bus = g.__bmBus ?? (g.__bmBus = new Bus());
