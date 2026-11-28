import { createHash, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { BudgetGuard } from "./budget";
import { EvalError, type EvalVariant, type PackItem, type ScoreInput, type ScoreResult } from "./eval/service";
import type { SessionStore } from "./history";
import { TranslateError, type TranslateRequest, type TranslateUpdate } from "./translator";
import type { NameStyle, TranslateMode } from "./types";

export interface AppDeps {
  translator: {
    translate(req: TranslateRequest, signal?: AbortSignal): AsyncIterable<TranslateUpdate>;
    warmup?(): Promise<{ cached: boolean }>;
  };
  budget: BudgetGuard;
  sessions: SessionStore;
  config: { appSecret?: string; maxImageBytes: number; geminiModel: string };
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

export function createApp(deps: AppDeps): Hono {
  const { translator, budget, sessions, config } = deps;
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true, model: config.geminiModel }));

  app.use("/api/*", async (c, next) => {
    if (config.appSecret) {
      const given = c.req.header("x-app-secret") ?? "";
      if (!safeEqual(given, config.appSecret)) return c.json({ error: "unauthorized" }, 401);
    }
    await next();
  });

  app.get("/api/usage", (c) => c.json({ ...budget.snapshot(), model: config.geminiModel }));

  app.post("/api/warmup", async (c) => c.json(translator.warmup ? await translator.warmup() : { cached: false }));

  const { evaluator } = deps;
  if (evaluator) {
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
      sessions.reset(id);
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
      let iterator: AsyncIterator<TranslateUpdate>;
      let first: IteratorResult<TranslateUpdate>;
      const abort = new AbortController();
      c.req.raw.signal.addEventListener("abort", () => abort.abort());

      try {
        const req = parseTranslateRequest(await readJson(c), config.maxImageBytes);
        iterator = translator.translate(req, abort.signal)[Symbol.asyncIterator]();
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
