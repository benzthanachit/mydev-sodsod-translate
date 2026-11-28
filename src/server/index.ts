import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createApp } from "./app";
import { BudgetGuard } from "./budget";
import { loadConfig } from "./config";
import { EvalService } from "./eval/service";
import { FakeLlm } from "./fake-llm";
import { botw } from "./game/botw";
import { GeminiLlm } from "./gemini";
import { SessionStore } from "./history";
import type { LlmClient } from "./llm";
import { Translator } from "./translator";

const config = loadConfig(process.env);
const fake = process.env.FAKE_LLM === "1";
const onCloudRun = Boolean(process.env.K_SERVICE);

// The Cloud Run URL is public, so never serve it without the shared secret.
if (onCloudRun && !config.appSecret) {
  throw new Error("APP_SECRET must be set when running on Cloud Run.");
}
if (!config.appSecret) console.warn("[warn] APP_SECRET is not set: API is open (fine for local dev only).");

const budget = new BudgetGuard({
  dailyBudgetUsd: config.dailyBudgetUsd,
  minIntervalMs: config.minIntervalMs,
  pricing: config.pricing,
  utcOffsetMinutes: config.utcOffsetMinutes,
});

const llm: LlmClient = fake
  ? new FakeLlm()
  : new GeminiLlm({
      model: config.geminiModel,
      fallbackModel: config.fallbackModel,
      firstChunkTimeoutMs: config.firstChunkTimeoutMs,
      onFallback: ({ from, to, reason }) => console.warn(`[fallback] ${from} -> ${to}: ${reason}`),
      auth: config.auth,
      mediaResolution: config.mediaResolution,
      cache: config.cache,
      // A cache renewed in the background has no request to bill: count its write cost here.
      onCacheWrite: (tokens) => budget.record({ inputTokens: 0, outputTokens: 0, cacheWriteTokens: tokens }),
    });
const sessions = new SessionStore({ maxTurns: config.maxTurns, idleTtlMs: config.idleTtlMs });
const translator = new Translator({
  llm,
  profile: botw,
  budget,
  sessions,
  defaultNameStyle: config.nameStyle,
});

const app = new Hono();
const evaluator = new EvalService({ llm, profile: botw, budget, nameStyle: config.nameStyle });

app.route("/", createApp({ translator, budget, sessions, config, evaluator }));
app.use("/*", serveStatic({ root: "./dist/web" }));

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(
    `sodsod-translate listening on :${info.port} (${fake ? "FAKE LLM" : `model ${config.geminiModel}, fallback ${config.fallbackModel ?? "none"}`}, ` +
      `budget $${config.dailyBudgetUsd}/day)`,
  );
});

// Cloud Run sends SIGTERM before stopping an instance.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
