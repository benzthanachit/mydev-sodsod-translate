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
const MAX_ROUTES = 3;

export class AgentRegistry {
  private urls: string[] = [];
  private seenAt = 0;
  private readonly now: () => number;

  constructor(private readonly o: AgentRegistryOptions) {
    this.now = o.now ?? Date.now;
  }

  /** Report a single address (the older way; same as a list of one). */
  register(raw: string): void {
    this.registerAll([raw]);
  }

  /** Report every way the Mac can be reached, best guess first. All or nothing: one bad address rejects the list. */
  registerAll(raws: string[]): void {
    const checked: string[] = [];
    for (const raw of raws) {
      const origin = AgentRegistry.check(raw);
      if (!checked.includes(origin)) checked.push(origin);
    }
    if (checked.length === 0) throw new Error("At least one address is required.");
    this.urls = checked.slice(0, MAX_ROUTES);
    this.seenAt = this.now();
  }

  private static check(raw: string): string {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw new Error("Not a valid URL.");
    }
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== "")) {
      throw new Error("Agent address must be a plain https origin.");
    }
    return u.origin;
  }

  /** The first (main) address, if the agent is online. */
  current(): string | undefined {
    return this.routes()[0];
  }

  /** Every address the agent reported, if it is online. */
  routes(): string[] {
    return this.now() - this.seenAt <= this.o.staleAfterMs ? [...this.urls] : [];
  }
}
