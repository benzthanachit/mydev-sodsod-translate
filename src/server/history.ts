import type { Turn } from "./types";

interface Session {
  turns: Turn[];
  lastTouched: number;
}

export interface SessionStoreOptions {
  /** How many recent turns to keep per session. */
  maxTurns: number;
  /** A session idle for longer than this is forgotten (a new conversation). */
  idleTtlMs: number;
  now?: () => number;
}

/**
 * Per-session rolling conversation memory, in RAM only.
 * Keeping the last few lines lets the model keep pronouns and tone consistent
 * across dialogue boxes.
 */
export class SessionStore {
  private readonly sessions = new Map<string, Session>();
  private readonly maxTurns: number;
  private readonly idleTtlMs: number;
  private readonly now: () => number;

  constructor(opts: SessionStoreOptions) {
    this.maxTurns = opts.maxTurns;
    this.idleTtlMs = opts.idleTtlMs;
    this.now = opts.now ?? Date.now;
  }

  getHistory(sessionId: string): Turn[] {
    const session = this.live(sessionId);
    return session ? session.turns.map((t) => ({ ...t })) : [];
  }

  addTurn(sessionId: string, turn: Turn): void {
    this.sweep();
    const session = this.live(sessionId) ?? { turns: [], lastTouched: 0 };
    session.turns.push({ ...turn });
    if (session.turns.length > this.maxTurns) {
      session.turns.splice(0, session.turns.length - this.maxTurns);
    }
    session.lastTouched = this.now();
    this.sessions.set(sessionId, session);
  }

  reset(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  sessionCount(): number {
    return this.sessions.size;
  }

  private isExpired(session: Session): boolean {
    return this.now() - session.lastTouched > this.idleTtlMs;
  }

  private live(sessionId: string): Session | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    if (this.isExpired(session)) {
      this.sessions.delete(sessionId);
      return undefined;
    }
    return session;
  }

  private sweep(): void {
    for (const [id, session] of this.sessions) {
      if (this.isExpired(session)) this.sessions.delete(id);
    }
  }
}
