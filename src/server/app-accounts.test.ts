import { describe, it, expect } from "vitest";
import { createApp } from "./app";
import { BudgetGuard } from "./budget";
import { SessionStore } from "./history";
import type { Account } from "./accounts";
import type { TranslateRequest, TranslateUpdate } from "./translator";

const GAMES = [
  { id: "botw", name: "Zelda: BOTW" },
  { id: "generic", name: "Other" },
];

const newBudget = (limit: number) =>
  new BudgetGuard({ dailyBudgetUsd: limit, minIntervalMs: 0, pricing: { inputPerMillion: 0.3, outputPerMillion: 2.5 }, utcOffsetMinutes: 420 });

function setup() {
  const seen: Array<{ who: string; req: TranslateRequest }> = [];
  const warmed: Array<{ who: string; game?: string }> = [];
  const make = (id: string, name: string, owner: boolean, byoRequired: boolean, limit: number): Account => ({
    id,
    name,
    owner,
    byoRequired,
    budget: newBudget(limit),
    translator: {
      async *translate(req: TranslateRequest): AsyncGenerator<TranslateUpdate> {
        seen.push({ who: id, req });
        yield { en: "Hi.", th: "สวัสดี", noText: false, done: true, usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 } };
      },
      async warmup(game?: string) {
        warmed.push({ who: id, game });
        return { cached: true };
      },
    },
  });
  const accounts = {
    owner: make("owner", "owner", true, false, 1),
    mon: make("mon", "Mon", false, false, 0.2),
    nid: make("nid", "Nid", false, true, 0.2),
  };
  const keys: Array<string | undefined> = [];
  const sessions = new SessionStore({ maxTurns: 5, idleTtlMs: 60_000 });
  const app = createApp({
    translator: accounts.owner.translator,
    budget: accounts.owner.budget,
    sessions,
    config: { maxImageBytes: 1000, geminiModel: "test-model" },
    games: GAMES,
    defaultGame: "botw",
    evaluator: { pack: () => [], score: async () => ({}) as never },
    accounts: {
      async resolve(secret, key) {
        keys.push(key);
        if (secret === "owner-secret") return accounts.owner;
        if (secret === "mon-code") return accounts.mon;
        if (secret === "nid-code") return accounts.nid;
        return undefined;
      },
    },
  });
  return { app, accounts, seen, warmed, keys, sessions };
}

const call = (app: ReturnType<typeof createApp>, path: string, secret?: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...(secret ? { "x-app-secret": secret } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe("accounts", () => {
  it("lets in anyone with a valid code and turns away the rest", async () => {
    const { app } = setup();
    expect((await call(app, "/api/usage", "mon-code")).status).toBe(200);
    expect((await call(app, "/api/usage", "owner-secret")).status).toBe(200);
    expect((await call(app, "/api/usage", "wrong")).status).toBe(401);
    expect((await call(app, "/api/usage")).status).toBe(401);
  });

  it("keeps /api/health public", async () => {
    const { app } = setup();
    expect((await call(app, "/api/health")).status).toBe(200);
  });

  it("shows each person their own spending and cap", async () => {
    const { app, accounts } = setup();
    accounts.mon.budget.record({ inputTokens: 1_000_000, outputTokens: 0 }); // $0.30, over Mon's $0.20 cap
    const mon = await (await call(app, "/api/usage", "mon-code")).json();
    expect(mon).toMatchObject({ dailyBudgetUsd: 0.2, calls: 1 });
    const owner = await (await call(app, "/api/usage", "owner-secret")).json();
    expect(owner).toMatchObject({ dailyBudgetUsd: 1, calls: 0 });
  });

  it("says who you are, what you may pick, and whether you must bring a key", async () => {
    const { app } = setup();
    expect(await (await call(app, "/api/me", "mon-code")).json()).toEqual({
      name: "Mon",
      owner: false,
      byoRequired: false,
      games: GAMES,
      defaultGame: "botw",
    });
    expect((await (await call(app, "/api/me", "nid-code")).json()).byoRequired).toBe(true);
  });

  it("translates with the caller's own translator, and keeps sessions of different people apart", async () => {
    const { app, seen } = setup();
    await call(app, "/api/translate", "mon-code", { sessionId: "abc", text: "Hi" });
    await call(app, "/api/translate", "owner-secret", { sessionId: "abc", text: "Hi" });
    expect(seen.map((s) => s.who)).toEqual(["mon", "owner"]);
    expect(seen[0]!.req.sessionId).not.toBe(seen[1]!.req.sessionId);
    expect(seen[0]!.req.sessionId).toContain("abc");
  });

  it("resets only the caller's own conversation", async () => {
    const { app, sessions } = setup();
    sessions.addTurn("mon.abc", { en: "a", th: "ก" });
    sessions.addTurn("owner.abc", { en: "a", th: "ก" });
    await call(app, "/api/reset", "mon-code", { sessionId: "abc" });
    expect(sessions.getHistory("mon.abc")).toEqual([]);
    expect(sessions.getHistory("owner.abc")).toHaveLength(1);
  });

  it("keeps the on-device test kit for the owner only", async () => {
    const { app } = setup();
    expect((await call(app, "/api/eval/pack", "owner-secret")).status).toBe(200);
    expect((await call(app, "/api/eval/pack", "mon-code")).status).toBe(403);
  });
});

describe("bring your own key", () => {
  it("asks for the key instead of spending the owner's money", async () => {
    const { app, seen } = setup();
    const res = await call(app, "/api/translate", "nid-code", { sessionId: "abc", text: "Hi" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("byo_key_required");
    expect(seen).toHaveLength(0);
  });

  it("passes the key from the header to the account lookup, and accepts the request", async () => {
    const { app, seen, keys } = setup();
    const res = await call(app, "/api/translate", "nid-code", { sessionId: "abc", text: "Hi" }, { "x-gemini-key": "AIza-theirs" });
    expect(res.status).toBe(200);
    expect(keys).toContain("AIza-theirs");
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(seen[0]!.req)).not.toContain("AIza-theirs");
  });

  it("never echoes the key back", async () => {
    const { app } = setup();
    const res = await call(app, "/api/me", "nid-code", undefined, { "x-gemini-key": "AIza-theirs" });
    expect(await res.text()).not.toContain("AIza-theirs");
  });
});

describe("games", () => {
  it("lists the games", async () => {
    const { app } = setup();
    expect(await (await call(app, "/api/games", "mon-code")).json()).toEqual({ games: GAMES, defaultGame: "botw" });
  });

  it("passes the chosen game to the translator", async () => {
    const { app, seen } = setup();
    await call(app, "/api/translate", "mon-code", { sessionId: "abc", text: "Hi", game: "generic" });
    expect(seen[0]!.req.game).toBe("generic");
  });

  it("rejects a malformed game id", async () => {
    const { app, seen } = setup();
    const res = await call(app, "/api/translate", "mon-code", { sessionId: "abc", text: "Hi", game: "../x" });
    expect(res.status).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("warms the cache for the chosen game", async () => {
    const { app, warmed } = setup();
    await call(app, "/api/warmup?game=generic", "mon-code", {});
    expect(warmed).toEqual([{ who: "mon", game: "generic" }]);
  });
});
