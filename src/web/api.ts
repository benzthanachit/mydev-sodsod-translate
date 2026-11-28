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

/** Headers that say who is calling: the access code, and the person's own Gemini key if they use one. */
export function authHeaders(opts: { secret?: string; geminiKey?: string }): Record<string, string> {
  const headers: Record<string, string> = {};
  const secret = opts.secret?.trim();
  const key = opts.geminiKey?.trim();
  if (secret) headers["x-app-secret"] = secret;
  if (key) headers["x-gemini-key"] = key;
  return headers;
}

export interface Me {
  name: string;
  owner: boolean;
  /** This code only works together with the person's own Gemini API key. */
  byoRequired: boolean;
  games: Array<{ id: string; name: string }>;
  defaultGame?: string;
  /** Where the owner's Mac (which reads text from pictures) can be reached right now. */
  ocr?: { url: string; urls?: string[]; token: string };
}

/** Who am I, and which games can I pick? Undefined when the code is wrong or the server cannot be reached. */
export async function fetchMe(opts: { secret?: string; geminiKey?: string; fetchImpl?: typeof fetch }): Promise<Me | undefined> {
  try {
    const res = await (opts.fetchImpl ?? fetch)("/api/me", { headers: authHeaders(opts) });
    return res.ok ? ((await res.json()) as Me) : undefined;
  } catch {
    return undefined;
  }
}

export interface StreamOptions {
  baseUrl?: string;
  secret?: string;
  /** The person's own Gemini API key, for invite codes that bring their own. */
  geminiKey?: string;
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
  const headers: Record<string, string> = { "content-type": "application/json", ...authHeaders(opts) };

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
