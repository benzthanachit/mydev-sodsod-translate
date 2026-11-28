import { createHash } from "node:crypto";

export interface CacheApi {
  create(args: { model: string; systemInstruction: string; ttlSeconds: number }): Promise<{ name: string; totalTokens?: number }>;
}

export interface CacheHandle {
  /** The provider's name for the cache, passed back on each generate call. */
  name: string;
  /** True only for the call that had to create it (so its one-off write cost is billed once). */
  created: boolean;
  tokens?: number;
}

export interface SystemPromptCacheOptions {
  ttlSeconds: number;
  /** Make a new cache this long before the old one expires, so a request never hits an expired one. */
  refreshBeforeMs: number;
  /** After a failed creation, leave the cache alone for this long and just run uncached. */
  failureCooldownMs: number;
  now?: () => number;
}

/** The provider refuses to cache anything below its minimum size, and that will not change by retrying. */
export function isUncacheableError(err: unknown): boolean {
  return err instanceof Error && /minimum token count/i.test(err.message);
}

type Entry =
  | { state: "ready"; name: string; expiresAt: number; tokens?: number }
  | { state: "pending"; promise: Promise<CacheHandle | undefined> }
  | { state: "failed"; until: number }
  | { state: "uncacheable" };

/**
 * Keeps one provider-side cache per (model, system prompt). Any failure simply means "no cache":
 * callers fall back to sending the plain prompt, so caching can save money but never break a call.
 */
export class SystemPromptCache {
  private readonly entries = new Map<string, Entry>();
  private readonly keyByName = new Map<string, string>();
  private readonly now: () => number;

  constructor(
    private readonly api: CacheApi,
    private readonly opts: SystemPromptCacheOptions,
  ) {
    this.now = opts.now ?? Date.now;
  }

  async get(model: string, systemInstruction: string): Promise<CacheHandle | undefined> {
    const key = `${model}\u0000${createHash("sha256").update(systemInstruction).digest("hex")}`;
    const now = this.now();
    const entry = this.entries.get(key);

    if (entry?.state === "uncacheable") return undefined;
    if (entry?.state === "failed" && now < entry.until) return undefined;
    if (entry?.state === "ready" && entry.expiresAt - now > this.opts.refreshBeforeMs) {
      return { name: entry.name, created: false, tokens: entry.tokens };
    }
    if (entry?.state === "pending") {
      const handle = await entry.promise;
      return handle ? { ...handle, created: false } : undefined;
    }

    const promise = this.create(key, model, systemInstruction);
    this.entries.set(key, { state: "pending", promise });
    return promise;
  }

  /** Forget a cache the provider no longer has, so the next request builds a fresh one. */
  invalidate(name: string): void {
    const key = this.keyByName.get(name);
    if (!key) return;
    this.entries.delete(key);
    this.keyByName.delete(name);
  }

  private async create(key: string, model: string, systemInstruction: string): Promise<CacheHandle | undefined> {
    try {
      const made = await this.api.create({ model, systemInstruction, ttlSeconds: this.opts.ttlSeconds });
      this.entries.set(key, {
        state: "ready",
        name: made.name,
        expiresAt: this.now() + this.opts.ttlSeconds * 1000,
        tokens: made.totalTokens,
      });
      this.keyByName.set(made.name, key);
      return { name: made.name, created: true, tokens: made.totalTokens };
    } catch (err) {
      this.entries.set(
        key,
        isUncacheableError(err) ? { state: "uncacheable" } : { state: "failed", until: this.now() + this.opts.failureCooldownMs },
      );
      return undefined;
    }
  }
}
