import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { GoogleAuth } from "google-auth-library";
import { Accounts } from "./accounts";
import { AgentRegistry } from "./agent-registry";
import { createApp } from "./app";
import { BudgetGuard } from "./budget";
import { loadConfig } from "./config";
import { EvalService } from "./eval/service";
import { FakeLlm } from "./fake-llm";
import { FirestoreSpendStore } from "./firestore-spend";
import { DEFAULT_GAME, GAMES, findGame } from "./game";
import { GeminiLlm } from "./gemini";
import { SessionStore } from "./history";
import { cacheControlFor } from "./static-cache";
import type { LlmClient } from "./llm";
import { LlmPool } from "./llm-pool";
import { Translator } from "./translator";

const config = loadConfig(process.env);
const appVersion = (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
const fake = process.env.FAKE_LLM === "1";
const onCloudRun = Boolean(process.env.K_SERVICE);

// The Cloud Run URL is public, so never serve it without the shared secret.
if (onCloudRun && !config.appSecret) {
  throw new Error("APP_SECRET must be set when running on Cloud Run.");
}
if (!config.appSecret) console.warn("[warn] APP_SECRET is not set: API is open (fine for local dev only).");

// Each person's spend is kept in Firestore when asked to, so a restart cannot reset the daily cap.
const projectId = config.auth.kind === "vertex" && config.auth.project ? config.auth.project : process.env.GOOGLE_CLOUD_PROJECT;
if (config.spendStore === "firestore" && !fake && !projectId) throw new Error("SPEND_STORE=firestore needs GOOGLE_CLOUD_PROJECT.");
const spendStore =
  config.spendStore === "firestore" && !fake && projectId
    ? new FirestoreSpendStore({
        projectId,
        getToken: (() => {
          const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/datastore"] });
          return async () => {
            const token = await auth.getAccessToken();
            if (!token) throw new Error("No Google access token for Firestore.");
            return token;
          };
        })(),
      })
    : undefined;

const allBudgets: BudgetGuard[] = [];
function createBudget(accountId: string, dailyBudgetUsd: number | undefined): BudgetGuard {
  const guard = new BudgetGuard({
    dailyBudgetUsd: dailyBudgetUsd ?? config.dailyBudgetUsd,
    minIntervalMs: config.minIntervalMs,
    pricing: config.pricing,
    utcOffsetMinutes: config.utcOffsetMinutes,
    store: spendStore,
    accountId,
    onStoreError: (err) => console.warn(`[spend-store] ${accountId}: ${err instanceof Error ? err.message : String(err)}`),
  });
  allBudgets.push(guard);
  return guard;
}
const budget = createBudget("owner", undefined); // the owner's: also pays for warm-ups and the eval kit

function makeLlm(opts: { auth: typeof config.auth; onCacheWrite?: (tokens: number) => void }): LlmClient {
  return new GeminiLlm({
    model: config.geminiModel,
    fallbackModel: config.fallbackModel,
    firstChunkTimeoutMs: config.firstChunkTimeoutMs,
    onFallback: ({ from, to, reason }) => console.warn(`[fallback] ${from} -> ${to}: ${reason}`),
    auth: opts.auth,
    mediaResolution: config.mediaResolution,
    cache: config.cache,
    onCacheWrite: opts.onCacheWrite,
  });
}

const llm: LlmClient = fake
  ? new FakeLlm()
  : // A cache renewed in the background has no request to bill: count its write cost here.
    makeLlm({
      auth: config.auth,
      onCacheWrite: (tokens) => budget.record({ inputTokens: 0, outputTokens: 0, cacheWriteTokens: tokens }),
    });
// People who bring their own key get a client on that key (so it also keeps its own prompt cache).
const byoLlms = new LlmPool<LlmClient>((apiKey) => (fake ? new FakeLlm() : makeLlm({ auth: { kind: "apiKey", apiKey } })));

const sessions = new SessionStore({ maxTurns: config.maxTurns, idleTtlMs: config.idleTtlMs });
const profiles = Object.fromEntries(GAMES.map((g) => [g.id, g.profile]));
const defaultProfile = findGame(DEFAULT_GAME)!.profile;
const makeTranslator = (b: BudgetGuard, geminiKey?: string) =>
  new Translator({
    llm: geminiKey ? byoLlms.get(geminiKey) : llm,
    profile: defaultProfile,
    profiles,
    budget: b,
    sessions,
    defaultNameStyle: config.nameStyle,
  });
const translator = makeTranslator(budget);

const accounts = new Accounts({
  ownerSecret: config.appSecret,
  invites: config.invites,
  createBudget: (id, limit) => (id === "owner" ? budget : createBudget(id, limit)),
  createTranslator: makeTranslator,
});

const app = new Hono();
const evaluator = new EvalService({ llm, profile: defaultProfile, budget, nameStyle: config.nameStyle });

app.route(
  "/",
  createApp({
    translator,
    budget,
    sessions,
    config,
    evaluator,
    accounts,
    agent: config.agent ? { registry: new AgentRegistry({ staleAfterMs: 150_000 }), token: config.agent.token, ocrToken: config.agent.ocrToken } : undefined,
    version: { version: appVersion, revision: process.env.K_REVISION },
    games: GAMES.map(({ id, name }) => ({ id, name })),
    defaultGame: DEFAULT_GAME,
  }),
);
app.use(
  "/*",
  serveStatic({
    root: "./dist/web",
    onFound: (_path, c) => {
      c.header("Cache-Control", cacheControlFor(c.req.path));
    },
  }),
);

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(
    `sodsod-translate listening on :${info.port} (${fake ? "FAKE LLM" : `model ${config.geminiModel}, fallback ${config.fallbackModel ?? "none"}`}, ` +
      `budget $${config.dailyBudgetUsd}/day, spend in ${spendStore ? "firestore" : "memory"}, ${config.invites.length} invites)`,
  );
});

// Cloud Run sends SIGTERM before stopping an instance.
// Save any spend not yet written before the instance goes away.
process.on("SIGTERM", () => {
  void Promise.allSettled(allBudgets.map((b) => b.flush())).then(() => server.close(() => process.exit(0)));
});
