import { createHash, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Account } from "./accounts";
import type { AgentRegistry } from "./agent-registry";
import type { BudgetGuard } from "./budget";
import { EvalError, type EvalVariant, type PackItem, type ScoreInput, type ScoreResult } from "./eval/service";
import type { SessionStore } from "./history";
import { TranslateError, type TranslateRequest, type TranslateUpdate } from "./translator";
import type { NameStyle, TranslateMode } from "./types";

export interface AppDeps {
  /** Used for the single owner when `accounts` is not provided. */
  translator: {
    translate(req: TranslateRequest, signal?: AbortSignal): AsyncIterable<TranslateUpdate>;
    warmup?(game?: string): Promise<{ cached: boolean }>;
  };
  budget: BudgetGuard;
  sessions: SessionStore;
  config: { appSecret?: string; maxImageBytes: number; geminiModel: string };
  /** Several people, each with a code and a spending cap. Without it, `config.appSecret` is the only login. */
  accounts?: { resolve(secret: string, geminiKey?: string): Promise<Account | undefined> };
  /** Reported by /api/health so a phone can tell whether its page is out of date. */
  version?: { version: string; revision?: string };
  /**
   * The owner's Mac that reads text from pictures. It reports its address here (with `token`), and the
   * owner's page is told where it is (and the `ocrToken` to use it). Off when not provided.
   */
  agent?: { registry: AgentRegistry; token: string; ocrToken: string };
  /** Games a request may choose from. */
  games?: Array<{ id: string; name: string }>;
  defaultGame?: string;
  /** The on-device model test kit. Its routes only exist when this is provided. */
  evaluator?: {
    pack(variant: EvalVariant): PackItem[];
    score(input: ScoreInput): Promise<ScoreResult>;
  };
}

const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_TEXT_CHARS = 2000;
const GAME_ID = /^[a-z0-9-]{1,32}$/;
const MAX_KEY_CHARS = 256;
const MAX_SPEAKER_CHARS = 60;

const STATUS: Record<TranslateError["code"], ContentfulStatusCode> = {
  bad_request: 400,
  rate_limited: 429,
  budget_exceeded: 429,
  upstream_error: 502,
};

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

class HttpError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function parseTranslateRequest(body: unknown, maxImageBytes: number): TranslateRequest {
  if (typeof body !== "object" || body === null) throw new HttpError(400, "bad_request", "Body must be a JSON object.");
  const b = body as Record<string, unknown>;

  if (typeof b.sessionId !== "string" || !SESSION_ID.test(b.sessionId)) {
    throw new HttpError(400, "bad_request", "sessionId must be 1-64 chars of letters, digits, _ or -.");
  }
  const req: TranslateRequest = { sessionId: b.sessionId };

  if (b.text !== undefined) {
    if (typeof b.text !== "string" || b.text.length > MAX_TEXT_CHARS) {
      throw new HttpError(400, "bad_request", `text must be a string up to ${MAX_TEXT_CHARS} chars.`);
    }
    req.text = b.text;
  }

  if (b.image !== undefined) {
    const img = b.image as Record<string, unknown> | null;
    if (!img || typeof img.mimeType !== "string" || !IMAGE_TYPES.has(img.mimeType)) {
      throw new HttpError(400, "bad_request", "image.mimeType must be image/jpeg, image/png or image/webp.");
    }
    if (typeof img.data !== "string" || !BASE64.test(img.data)) {
      throw new HttpError(400, "bad_request", "image.data must be base64.");
    }
    if (Math.floor((img.data.length * 3) / 4) > maxImageBytes) {
      throw new HttpError(413, "payload_too_large", `Image exceeds ${maxImageBytes} bytes.`);
    }
    req.image = { mimeType: img.mimeType, dataBase64: img.data };
  }

  if (req.text === undefined && !req.image) throw new HttpError(400, "bad_request", "Provide `text` or `image`.");

  if (b.reset !== undefined) {
    if (typeof b.reset !== "boolean") throw new HttpError(400, "bad_request", "reset must be a boolean.");
    req.reset = b.reset;
  }
  if (b.nameStyle !== undefined) {
    if (b.nameStyle !== "thai" && b.nameStyle !== "english") {
      throw new HttpError(400, "bad_request", 'nameStyle must be "thai" or "english".');
    }
    req.nameStyle = b.nameStyle as NameStyle;
  }
  if (b.imageDetail !== undefined) {
    if (b.imageDetail !== "low" && b.imageDetail !== "medium" && b.imageDetail !== "high") {
      throw new HttpError(400, "bad_request", 'imageDetail must be "low", "medium" or "high".');
    }
    req.imageDetail = b.imageDetail;
  }
  if (b.speaker !== undefined) {
    if (typeof b.speaker !== "string" || b.speaker.length > MAX_SPEAKER_CHARS) {
      throw new HttpError(400, "bad_request", `speaker must be a string up to ${MAX_SPEAKER_CHARS} chars.`);
    }
    if (b.speaker.trim() !== "") req.speaker = b.speaker.trim();
  }
  if (b.game !== undefined) {
    if (typeof b.game !== "string" || !GAME_ID.test(b.game)) {
      throw new HttpError(400, "bad_request", "game must be 1-32 lowercase letters, digits or -.");
    }
    req.game = b.game;
  }
  if (b.mode !== undefined) {
    if (b.mode !== "dialogue" && b.mode !== "screen") {
      throw new HttpError(400, "bad_request", 'mode must be "dialogue" or "screen".');
    }
    req.mode = b.mode as TranslateMode;
  }
  return req;
}

const EVAL_STATUS: Record<EvalError["code"], ContentfulStatusCode> = {
  unknown_case: 404,
  budget_exceeded: 429,
  upstream_error: 502,
};

const CASE_ID = /^[a-z0-9-]{1,64}$/;
const MAX_EVAL_OUTPUT_CHARS = 6000;

function parseVariant(raw: unknown): EvalVariant {
  if (raw === undefined) return "full";
  if (raw === "full" || raw === "compact") return raw;
  throw new HttpError(400, "bad_request", 'variant must be "full" or "compact".');
}

function parseScoreRequest(body: unknown): ScoreInput {
  if (typeof body !== "object" || body === null) throw new HttpError(400, "bad_request", "Body must be a JSON object.");
  const b = body as Record<string, unknown>;
  if (typeof b.caseId !== "string" || !CASE_ID.test(b.caseId)) {
    throw new HttpError(400, "bad_request", "caseId must be lowercase letters, digits or -.");
  }
  if (typeof b.output !== "string" || b.output.trim() === "" || b.output.length > MAX_EVAL_OUTPUT_CHARS) {
    throw new HttpError(400, "bad_request", `output must be a non-empty string up to ${MAX_EVAL_OUTPUT_CHARS} chars.`);
  }
  if (b.judge !== undefined && typeof b.judge !== "boolean") {
    throw new HttpError(400, "bad_request", "judge must be a boolean.");
  }
  return { caseId: b.caseId, variant: parseVariant(b.variant), output: b.output, judge: b.judge };
}

function errorResponse(c: Context, err: unknown) {
  if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status);
  if (err instanceof EvalError) {
    const headers: Record<string, string> = {};
    if (err.retryAfterMs !== undefined) headers["Retry-After"] = String(Math.ceil(err.retryAfterMs / 1000));
    return c.json({ error: err.code, message: err.message, retryAfterMs: err.retryAfterMs }, EVAL_STATUS[err.code], headers);
  }
  if (err instanceof TranslateError) {
    const headers: Record<string, string> = {};
    if (err.retryAfterMs !== undefined) headers["Retry-After"] = String(Math.ceil(err.retryAfterMs / 1000));
    return c.json({ error: err.code, message: err.message, retryAfterMs: err.retryAfterMs }, STATUS[err.code], headers);
  }
  console.error("Unhandled error:", err);
  return c.json({ error: "internal", message: "Internal error." }, 500);
}

async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new HttpError(400, "bad_request", "Body must be valid JSON.");
  }
}

type Env = { Variables: { account: Account } };

export function createApp(deps: AppDeps): Hono<Env> {
  const { translator, budget, sessions, config } = deps;
  const app = new Hono<Env>();
  const games = deps.games ?? [];
  const defaultGame = deps.defaultGame ?? games[0]?.id;
  const ownerAccount: Account = { id: "owner", name: "owner", owner: true, byoRequired: false, budget, translator };

  app.get("/api/health", (c) => c.json({ ok: true, model: config.geminiModel, ...deps.version }));

  if (deps.agent) {
    const { registry, token } = deps.agent;
    app.post("/api/agent/register", async (c) => {
      if (!safeEqual(c.req.header("x-agent-token") ?? "", token)) return c.json({ error: "unauthorized" }, 401);
      try {
        const body = (await readJson(c)) as { url?: unknown; urls?: unknown };
        const list = Array.isArray(body?.urls) ? body.urls : typeof body?.url === "string" ? [body.url] : undefined;
        if (!list || !list.every((u): u is string => typeof u === "string")) throw new Error("url or urls is required.");
        registry.registerAll(list);
        return c.json({ ok: true });
      } catch (err) {
        return errorResponse(c, err instanceof HttpError ? err : new HttpError(400, "bad_request", err instanceof Error ? err.message : "Bad request."));
      }
    });
  }

  app.use("/api/*", async (c, next) => {
    const given = c.req.header("x-app-secret") ?? "";
    if (deps.accounts) {
      const key = c.req.header("x-gemini-key")?.slice(0, MAX_KEY_CHARS) || undefined;
      const account = await deps.accounts.resolve(given, key);
      if (!account) return c.json({ error: "unauthorized" }, 401);
      c.set("account", account);
    } else {
      if (config.appSecret && !safeEqual(given, config.appSecret)) return c.json({ error: "unauthorized" }, 401);
      c.set("account", ownerAccount);
    }
    await next();
  });

  /** Sessions of different people never share a conversation, even if they pick the same id. */
  const scoped = (account: Account, sessionId: string) => (deps.accounts ? `${account.id}.${sessionId}` : sessionId);

  app.get("/api/usage", (c) => c.json({ ...c.get("account").budget.snapshot(), model: config.geminiModel }));

  app.get("/api/me", (c) => {
    const a = c.get("account");
    const ocrUrls = a.owner ? (deps.agent?.registry.routes() ?? []) : [];
    const ocrUrl = ocrUrls[0];
    return c.json({
      name: a.name,
      owner: a.owner,
      byoRequired: a.byoRequired,
      games,
      defaultGame,
      ...(ocrUrl && deps.agent ? { ocr: { url: ocrUrl, urls: ocrUrls, token: deps.agent.ocrToken } } : {}),
    });
  });

  app.get("/api/games", (c) => c.json({ games, defaultGame }));

  app.post("/api/warmup", async (c) => {
    const a = c.get("account");
    const game = c.req.query("game");
    if (game !== undefined && !GAME_ID.test(game)) return c.json({ cached: false });
    return c.json(a.translator.warmup ? await a.translator.warmup(game) : { cached: false });
  });

  const { evaluator } = deps;
  if (evaluator) {
    app.use("/api/eval/*", async (c, next) => {
      if (!c.get("account").owner) return c.json({ error: "forbidden", message: "Owner only." }, 403);
      await next();
    });

    app.get("/api/eval/pack", (c) => {
      try {
        const variant = parseVariant(c.req.query("variant"));
        return c.json({ variant, cases: evaluator.pack(variant) });
      } catch (err) {
        return errorResponse(c, err);
      }
    });

    app.post("/api/eval/score", async (c) => {
      try {
        const input = parseScoreRequest(await readJson(c));
        return c.json(await evaluator.score(input));
      } catch (err) {
        return errorResponse(c, err);
      }
    });
  }

  app.post("/api/reset", async (c) => {
    try {
      const body = (await readJson(c)) as Record<string, unknown> | null;
      const id = body?.sessionId;
      if (typeof id !== "string" || !SESSION_ID.test(id)) {
        throw new HttpError(400, "bad_request", "Invalid sessionId.");
      }
      sessions.reset(scoped(c.get("account"), id));
      return c.json({ ok: true });
    } catch (err) {
      return errorResponse(c, err);
    }
  });

  app.post(
    "/api/translate",
    bodyLimit({
      // base64 inflates by 4/3; leave room for the JSON envelope.
      maxSize: Math.ceil((config.maxImageBytes * 4) / 3) + 16_384,
      onError: (c) => c.json({ error: "payload_too_large", message: "Request body too large." }, 413),
    }),
    async (c) => {
      const account = c.get("account");
      let iterator: AsyncIterator<TranslateUpdate>;
      let first: IteratorResult<TranslateUpdate>;
      const abort = new AbortController();
      c.req.raw.signal.addEventListener("abort", () => abort.abort());

      try {
        if (account.byoRequired && !c.req.header("x-gemini-key")) {
          throw new HttpError(400, "byo_key_required", "This code needs your own Gemini API key (x-gemini-key).");
        }
        const req = parseTranslateRequest(await readJson(c), config.maxImageBytes);
        req.sessionId = scoped(account, req.sessionId);
        iterator = account.translator.translate(req, abort.signal)[Symbol.asyncIterator]();
        // Pull the first update before opening the stream so pre-flight
        // failures (rate limit, budget, bad input) become proper HTTP errors.
        first = await iterator.next();
      } catch (err) {
        return errorResponse(c, err);
      }

      return streamSSE(c, async (stream) => {
        stream.onAbort(() => abort.abort());
        try {
          let step = first;
          while (!step.done) {
            await stream.writeSSE({ data: JSON.stringify(step.value) });
            step = await iterator.next();
          }
        } catch (err) {
          const code = err instanceof TranslateError ? err.code : "internal";
          const message = err instanceof Error ? err.message : "Unknown error.";
          await stream.writeSSE({ event: "error", data: JSON.stringify({ code, message }) });
        }
      });
    },
  );

  return app;
}
