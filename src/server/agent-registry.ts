export interface AgentRegistryOptions {
  /** An agent not heard from for this long is taken to be offline. */
  staleAfterMs: number;
  now?: () => number;
}

/**
 * Remembers where the owner's Mac (the OCR agent) can currently be reached. The Mac's tunnel gets a
 * new address every time it starts, so the agent reports it here every minute or so instead of the
 * phone having to be told. In memory only: a restart just means waiting for the next check-in.
 */
export class AgentRegistry {
  private url?: string;
  private seenAt = 0;
  private readonly now: () => number;

  constructor(private readonly o: AgentRegistryOptions) {
    this.now = o.now ?? Date.now;
  }

  register(raw: string): void {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw new Error("Not a valid URL.");
    }
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== "")) {
      throw new Error("Agent address must be a plain https origin.");
    }
    this.url = u.origin;
    this.seenAt = this.now();
  }

  current(): string | undefined {
    return this.url && this.now() - this.seenAt <= this.o.staleAfterMs ? this.url : undefined;
  }
}
