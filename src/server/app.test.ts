import { describe, it, expect } from "vitest";
import { createApp } from "./app";
import { BudgetGuard } from "./budget";
import { SessionStore } from "./history";
import { TranslateError, type TranslateRequest, type TranslateUpdate } from "./translator";

type Script = (req: TranslateRequest) => AsyncGenerator<TranslateUpdate>;

const done = (th: string): TranslateUpdate => ({
  speaker: "Impa",
  en: "Hi.",
  th,
  noText: false,
  done: true,
  usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.001 },
});
const partial = (th: string): TranslateUpdate => ({ en: "Hi.", th, noText: false, done: false });

function setup(
  opts: { script?: Script; secret?: string; maxImageBytes?: number; warmup?: () => Promise<{ cached: boolean }> } = {},
) {
  const seen: TranslateRequest[] = [];
  const script: Script =
    opts.script ??
    async function* () {
      yield partial("สวัส");
      yield done("สวัสดี");
    };
  const translator = {
    translate(req: TranslateRequest) {
      seen.push(req);
      return script(req);
    },
    ...(opts.warmup ? { warmup: opts.warmup } : {}),
  };
  const budget = new BudgetGuard({
    dailyBudgetUsd: 1,
    minIntervalMs: 0,
    pricing: { inputPerMillion: 0.3, outputPerMillion: 2.5 },
    utcOffsetMinutes: 420,
  });
  const sessions = new SessionStore({ maxTurns: 5, idleTtlMs: 60_000 });
  const app = createApp({
    translator,
    budget,
    sessions,
    config: { appSecret: opts.secret, maxImageBytes: opts.maxImageBytes ?? 1000, geminiModel: "test-model" },
  });
  return { app, seen, budget, sessions };
}

const post = (app: ReturnType<typeof createApp>, path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

function sseEvents(text: string): Array<{ event?: string; data: any }> {
  return text
    .split("\n\n")
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const ev: { event?: string; data: any } = { data: undefined };
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) ev.event = line.slice(6).trim();
        if (line.startsWith("data:")) ev.data = JSON.parse(line.slice(5).trim());
      }
      return ev;
    });
}

describe("GET /api/health", () => {
  it("is public even when a secret is configured", async () => {
    const { app } = setup({ secret: "s" });
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });
});

describe("GET /api/health version", () => {
  it("tells which version and Cloud Run revision is serving, so a stale page can be spotted", async () => {
    const app = createApp({
      translator: { translate: async function* () {} },
      budget: new BudgetGuard({ dailyBudgetUsd: 1, minIntervalMs: 0, pricing: { inputPerMillion: 1, outputPerMillion: 1 }, utcOffsetMinutes: 0 }),
      sessions: new SessionStore({ maxTurns: 1, idleTtlMs: 1000 }),
      config: { maxImageBytes: 1000, geminiModel: "m" },
      version: { version: "0.3.0", revision: "sodsod-translate-00023-abc" },
    });
    expect(await (await app.request("/api/health")).json()).toMatchObject({ ok: true, version: "0.3.0", revision: "sodsod-translate-00023-abc" });
  });
});

describe("auth", () => {
  it("rejects requests without the shared secret", async () => {
    const { app } = setup({ secret: "s3cret" });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" });
    expect(res.status).toBe(401);
  });

  it("rejects a wrong secret", async () => {
    const { app } = setup({ secret: "s3cret" });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" }, { "x-app-secret": "nope" });
    expect(res.status).toBe(401);
  });

  it("accepts the right secret", async () => {
    const { app } = setup({ secret: "s3cret" });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" }, { "x-app-secret": "s3cret" });
    expect(res.status).toBe(200);
  });

  it("is open when no secret is configured", async () => {
    const { app } = setup();
    expect((await post(app, "/api/translate", { sessionId: "a", text: "Hi" })).status).toBe(200);
  });

  it("protects usage and reset too", async () => {
    const { app } = setup({ secret: "s" });
    expect((await app.request("/api/usage")).status).toBe(401);
    expect((await post(app, "/api/reset", { sessionId: "a" })).status).toBe(401);
  });
});

describe("POST /api/translate", () => {
  it("streams SSE updates ending with a done event", async () => {
    const { app } = setup();
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = sseEvents(await res.text());
    expect(events.map((e) => e.data.th)).toEqual(["สวัส", "สวัสดี"]);
    expect(events[events.length - 1]!.data.done).toBe(true);
    expect(events[events.length - 1]!.data.usage.costUsd).toBe(0.001);
  });

  it("passes the parsed request to the translator", async () => {
    const { app, seen } = setup();
    await (
      await post(app, "/api/translate", {
        sessionId: "sess-1",
        image: { mimeType: "image/jpeg", data: "QUJD" },
        reset: true,
        nameStyle: "english",
      })
    ).text();
    expect(seen[0]).toMatchObject({
      sessionId: "sess-1",
      image: { mimeType: "image/jpeg", dataBase64: "QUJD" },
      reset: true,
      nameStyle: "english",
    });
  });

  it("400s on malformed JSON", async () => {
    const { app } = setup();
    expect((await post(app, "/api/translate", "{not json")).status).toBe(400);
  });

  it("400s when neither text nor image is given", async () => {
    const { app } = setup();
    expect((await post(app, "/api/translate", { sessionId: "a" })).status).toBe(400);
  });

  it("400s on a bad session id", async () => {
    const { app } = setup();
    expect((await post(app, "/api/translate", { sessionId: "bad id!", text: "Hi" })).status).toBe(400);
    expect((await post(app, "/api/translate", { text: "Hi" })).status).toBe(400);
  });

  it("400s on an unsupported image type", async () => {
    const { app } = setup();
    const res = await post(app, "/api/translate", { sessionId: "a", image: { mimeType: "image/gif", data: "QUJD" } });
    expect(res.status).toBe(400);
  });

  it("passes the mode through to the translator", async () => {
    const { app, seen } = setup();
    await (await post(app, "/api/translate", { sessionId: "a", text: "Hi", mode: "screen" })).text();
    expect(seen[0]!.mode).toBe("screen");
  });

  it("passes the image detail through, and 400s on an invalid one", async () => {
    const { app, seen } = setup();
    await (await post(app, "/api/translate", { sessionId: "a", text: "Hi", imageDetail: "low" })).text();
    expect(seen[0]!.imageDetail).toBe("low");
    expect((await post(app, "/api/translate", { sessionId: "a", text: "Hi", imageDetail: "ultra" })).status).toBe(400);
  });

  it("400s on an invalid mode", async () => {
    const { app } = setup();
    expect((await post(app, "/api/translate", { sessionId: "a", text: "Hi", mode: "poster" })).status).toBe(400);
  });

  it("400s on an invalid nameStyle", async () => {
    const { app } = setup();
    expect((await post(app, "/api/translate", { sessionId: "a", text: "Hi", nameStyle: "x" })).status).toBe(400);
  });

  it("413s when the image is too large", async () => {
    const { app } = setup({ maxImageBytes: 8 });
    const res = await post(app, "/api/translate", {
      sessionId: "a",
      image: { mimeType: "image/jpeg", data: "A".repeat(100) },
    });
    expect(res.status).toBe(413);
  });

  it("maps rate limiting to 429 with Retry-After", async () => {
    const { app } = setup({
      script: async function* () {
        throw new TranslateError("rate_limited", "slow down", 1500);
      },
    });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("2");
    expect(await res.json()).toMatchObject({ error: "rate_limited" });
  });

  it("maps an exhausted budget to 429 with a distinct code", async () => {
    const { app } = setup({
      script: async function* () {
        throw new TranslateError("budget_exceeded", "no money", 60_000);
      },
    });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "budget_exceeded" });
  });

  it("maps model failures to 502", async () => {
    const { app } = setup({
      script: async function* () {
        throw new TranslateError("upstream_error", "boom");
      },
    });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "upstream_error" });
  });

  it("reports a failure after streaming has started as an SSE error event", async () => {
    const { app } = setup({
      script: async function* () {
        yield partial("สวัส");
        throw new TranslateError("upstream_error", "cut off");
      },
    });
    const res = await post(app, "/api/translate", { sessionId: "a", text: "Hi" });
    expect(res.status).toBe(200);
    const events = sseEvents(await res.text());
    const err = events.find((e) => e.event === "error");
    expect(err?.data).toMatchObject({ code: "upstream_error" });
  });
});

describe("POST /api/warmup", () => {
  it("asks the translator to warm up and reports whether the cache is ready", async () => {
    const { app } = setup({ warmup: async () => ({ cached: true }) });
    const res = await app.request("/api/warmup", { method: "POST" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cached: true });
  });

  it("answers cached:false when the translator cannot warm up", async () => {
    const { app } = setup();
    const res = await app.request("/api/warmup", { method: "POST" });
    expect(await res.json()).toEqual({ cached: false });
  });

  it("requires the shared secret", async () => {
    const { app } = setup({ secret: "s", warmup: async () => ({ cached: true }) });
    expect((await app.request("/api/warmup", { method: "POST" })).status).toBe(401);
    expect((await app.request("/api/warmup", { method: "POST", headers: { "x-app-secret": "s" } })).status).toBe(200);
  });
});

describe("POST /api/reset", () => {
  it("clears a session's history", async () => {
    const { app, sessions } = setup();
    sessions.addTurn("a", { en: "x", th: "y" });
    const res = await post(app, "/api/reset", { sessionId: "a" });
    expect(res.status).toBe(200);
    expect(sessions.getHistory("a")).toEqual([]);
  });

  it("400s on a bad session id", async () => {
    const { app } = setup();
    expect((await post(app, "/api/reset", { sessionId: "" })).status).toBe(400);
  });
});

describe("GET /api/usage", () => {
  it("returns the spend snapshot and model", async () => {
    const { app, budget } = setup();
    budget.record({ inputTokens: 1_000_000, outputTokens: 0 });
    const body = (await (await app.request("/api/usage")).json()) as any;
    expect(body.spentUsd).toBeCloseTo(0.3, 10);
    expect(body.dailyBudgetUsd).toBe(1);
    expect(body.model).toBe("test-model");
  });
});
