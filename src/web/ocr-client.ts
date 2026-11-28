export class OcrError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "OcrError";
  }
}

export interface ReadOptions {
  url: string;
  token: string;
  image: Blob;
  timeoutMs?: number;
  upscale?: boolean;
  fetchImpl?: typeof fetch;
}

/** Ask the owner's Mac to read the text in a picture. Fast enough to try first, quick to give up on. */
export async function readViaAgent(o: ReadOptions): Promise<{ text: string; ms: number }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 1500);
  try {
    const res = await (o.fetchImpl ?? fetch)(`${o.url}/ocr${o.upscale === false ? "?upscale=0" : ""}`, {
      method: "POST",
      headers: { "x-ocr-token": o.token, "content-type": o.image.type || "image/jpeg" },
      body: o.image,
      signal: ctl.signal,
    });
    if (!res.ok) throw new OcrError(`OCR agent answered ${res.status}`, res.status);
    const j = (await res.json()) as { text?: unknown; ms?: unknown };
    if (typeof j.text !== "string") throw new OcrError("OCR agent sent an unexpected reply");
    return { text: j.text, ms: typeof j.ms === "number" ? j.ms : 0 };
  } catch (e) {
    if (e instanceof OcrError) throw e;
    if (ctl.signal.aborted) throw new OcrError("OCR agent timed out");
    throw new OcrError(e instanceof Error ? e.message : "OCR agent unreachable");
  } finally {
    clearTimeout(timer);
  }
}

/** Remembers when the Mac last failed, so a Mac that is off or asleep is not waited for on every frame. */
export class AgentHealth {
  private failures = 0;
  private retryAt = 0;
  private readonly coolOffMs: number;
  private readonly maxCoolOffMs: number;

  constructor(opts: { coolOffMs?: number; maxCoolOffMs?: number } = {}) {
    this.coolOffMs = opts.coolOffMs ?? 15_000;
    this.maxCoolOffMs = opts.maxCoolOffMs ?? 120_000;
  }

  shouldTry(now: number): boolean {
    return now >= this.retryAt;
  }

  failed(now: number): void {
    this.failures += 1;
    this.retryAt = now + Math.min(this.maxCoolOffMs, this.coolOffMs * 2 ** (this.failures - 1));
  }

  succeeded(): void {
    this.failures = 0;
    this.retryAt = 0;
  }
}

/** How long the agent at `url` takes to answer its health check; rejects if it does not answer in time. */
export async function probeHealth(url: string, o: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<number> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 1500);
  const started = performance.now();
  try {
    const res = await (o.fetchImpl ?? fetch)(`${url}/health`, { signal: ctl.signal, cache: "no-store" });
    if (!res.ok) throw new OcrError(`health check answered ${res.status}`, res.status);
    return performance.now() - started;
  } finally {
    clearTimeout(timer);
  }
}
