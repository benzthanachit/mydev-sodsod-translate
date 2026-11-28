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
  /**
   * When a cache has less than this left, start building its replacement in the background
   * (the old one keeps serving requests meanwhile), so nobody waits for it.
   */
  refreshBeforeMs: number;
  /** Below this much remaining life a cache is too risky to hand out: build a new one and wait. */
  minServeMs?: number;
  /** After a failed creation, leave the cache alone for this long and just run uncached. */
  failureCooldownMs: number;
  now?: () => number;
  /**
   * A refresh built in the background has no request to bill it to, so it is reported here
   * (with the number of tokens written) for the caller to add to its spend counter.
   */
  onBackgroundCreate?: (tokens: number | undefined) => void;
}

/** The provider refuses to cache anything below its minimum size, and that will not change by retrying. */
export function isUncacheableError(err: unknown): boolean {
  return err instanceof Error && /minimum token count/i.test(err.message);
}

type Ready = {
  state: "ready";
  name: string;
  expiresAt: number;
  tokens?: number;
  /** A replacement is being built in the background. */
  refreshing?: Promise<CacheHandle | undefined>;
  /** Do not start another refresh before this time (after a failed one). */
  retryAt?: number;
};

type Entry =
  | Ready
  | { state: "pending"; promise: Promise<CacheHandle | undefined> }
  | { state: "failed"; until: number }
  | { state: "uncacheable" };

/**
 * Keeps one provider-side cache per (model, system prompt). Any failure simply means "no cache":
 * callers fall back to sending the plain prompt, so caching can save money but never break a call.
 * Caches are renewed in the background shortly before they expire, so the renewal never stalls a
 * live translation.
 */
export class SystemPromptCache {
  private readonly entries = new Map<string, Entry>();
  private readonly keyByName = new Map<string, string>();
  private readonly inflight = new Set<Promise<unknown>>();
  private readonly now: () => number;
  private readonly minServeMs: number;

  constructor(
    private readonly api: CacheApi,
    private readonly opts: SystemPromptCacheOptions,
  ) {
    this.now = opts.now ?? Date.now;
    this.minServeMs = opts.minServeMs ?? 10_000;
  }

  async get(model: string, systemInstruction: string): Promise<CacheHandle | undefined> {
    const key = `${model}\u0000${createHash("sha256").update(systemInstruction).digest("hex")}`;
    const now = this.now();
    const entry = this.entries.get(key);

    if (entry?.state === "uncacheable") return undefined;
    if (entry?.state === "failed" && now < entry.until) return undefined;

    if (entry?.state === "ready") {
      const remaining = entry.expiresAt - now;
      if (remaining > this.opts.refreshBeforeMs) return this.serve(entry);
      if (remaining > this.minServeMs) {
        if (!entry.refreshing && now >= (entry.retryAt ?? 0)) this.refreshInBackground(key, entry, model, systemInstruction);
        return this.serve(entry);
      }
      // Almost (or already) expired: wait for the replacement if one is on its way.
      if (entry.refreshing) {
        const next = await entry.refreshing;
        if (next) return { ...next, created: false };
      }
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
    this.keyByName.delete(name);
    const current = this.entries.get(key);
    // A newer cache may already have replaced it: only drop the entry if it is still this one.
    if (current?.state === "ready" && current.name === name) this.entries.delete(key);
  }

  /** Resolves once any background refresh has finished (for tests and orderly shutdown). */
  async whenIdle(): Promise<void> {
    while (this.inflight.size > 0) await Promise.allSettled([...this.inflight]);
  }

  private serve(entry: Ready): CacheHandle {
    return { name: entry.name, created: false, tokens: entry.tokens };
  }

  private refreshInBackground(key: string, entry: Ready, model: string, systemInstruction: string): void {
    const promise: Promise<CacheHandle | undefined> = this.api
      .create({ model, systemInstruction, ttlSeconds: this.opts.ttlSeconds })
      .then((made) => {
        this.entries.set(key, {
          state: "ready",
          name: made.name,
          expiresAt: this.now() + this.opts.ttlSeconds * 1000,
          tokens: made.totalTokens,
        });
        this.keyByName.set(made.name, key);
        this.opts.onBackgroundCreate?.(made.totalTokens);
        return { name: made.name, created: true, tokens: made.totalTokens } as CacheHandle;
      })
      .catch(() => {
        // Keep serving the old cache; try again after the cooldown if it still has life left.
        entry.refreshing = undefined;
        entry.retryAt = this.now() + this.opts.failureCooldownMs;
        return undefined;
      });
    entry.refreshing = promise;
    this.inflight.add(promise);
    void promise.finally(() => this.inflight.delete(promise));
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
