import { SseParser } from "./sse";

export interface ClientUpdate {
  speaker?: string;
  en: string;
  th: string;
  noText: boolean;
  done: boolean;
  /** Same source text as the previous box: the frame detector sent a repeat. */
  duplicate?: boolean;
  usage?: { inputTokens: number; outputTokens: number; costUsd: number; cachedTokens?: number };
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface StreamOptions {
  baseUrl?: string;
  secret?: string;
  body: unknown;
  onUpdate: (update: ClientUpdate) => void;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

async function toApiError(res: Response): Promise<ApiError> {
  let code = "http_error";
  let message = `HTTP ${res.status}`;
  let retryAfterMs: number | undefined;
  try {
    const j = (await res.json()) as { error?: string; message?: string; retryAfterMs?: number };
    code = j.error ?? code;
    message = j.message ?? message;
    retryAfterMs = j.retryAfterMs;
  } catch {
    /* body was not JSON; keep the generic error */
  }
  if (retryAfterMs === undefined) {
    const header = Number(res.headers.get("retry-after"));
    if (Number.isFinite(header) && header > 0) retryAfterMs = header * 1000;
  }
  return new ApiError(code, message, res.status, retryAfterMs);
}

/** POST /api/translate and stream the updates. Resolves with the last update received. */
export async function streamTranslate(opts: StreamOptions): Promise<ClientUpdate | undefined> {
  const doFetch = opts.fetchImpl ?? fetch;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.secret) headers["x-app-secret"] = opts.secret;

  const res = await doFetch(`${opts.baseUrl ?? ""}/api/translate`, {
    method: "POST",
    headers,
    body: JSON.stringify(opts.body),
    signal: opts.signal,
  });
  if (!res.ok) throw await toApiError(res);
  if (!res.body) throw new ApiError("no_body", "Response had no body.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  let last: ClientUpdate | undefined;

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    for (const ev of parser.push(decoder.decode(value, { stream: true }))) {
      if (ev.event === "error") {
        const e = JSON.parse(ev.data) as { code?: string; message?: string };
        throw new ApiError(e.code ?? "stream_error", e.message ?? "Stream error.");
      }
      last = JSON.parse(ev.data) as ClientUpdate;
      opts.onUpdate(last);
    }
  }
  return last;
}
