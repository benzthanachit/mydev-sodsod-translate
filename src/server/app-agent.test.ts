import { describe, it, expect } from "vitest";
import { createApp } from "./app";
import { AgentRegistry } from "./agent-registry";
import { BudgetGuard } from "./budget";
import { SessionStore } from "./history";
import type { Account } from "./accounts";
import type { TranslateRequest } from "./translator";

const budget = () => new BudgetGuard({ dailyBudgetUsd: 1, minIntervalMs: 0, pricing: { inputPerMillion: 1, outputPerMillion: 1 }, utcOffsetMinutes: 0 });

function setup(opts: { agentToken?: string; ocrToken?: string } = {}) {
  const seen: TranslateRequest[] = [];
  const mk = (id: string, owner: boolean): Account => ({
    id,
    name: id,
    owner,
    byoRequired: false,
    budget: budget(),
    translator: {
      async *translate(req: TranslateRequest) {
        seen.push(req);
        yield { en: "", th: "", noText: false, done: true, usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 } };
      },
    },
  });
  const accounts = { owner: mk("owner", true), mon: mk("mon", false) };
  const registry = new AgentRegistry({ staleAfterMs: 150_000 });
  const app = createApp({
    translator: accounts.owner.translator,
    budget: accounts.owner.budget,
    sessions: new SessionStore({ maxTurns: 1, idleTtlMs: 1000 }),
    config: { maxImageBytes: 1000, geminiModel: "m" },
    games: [{ id: "botw", name: "BOTW" }],
    accounts: { resolve: async (s) => (s === "owner-secret" ? accounts.owner : s === "mon-code" ? accounts.mon : undefined) },
    agent: { registry, token: opts.agentToken ?? "agent-token-123456", ocrToken: opts.ocrToken ?? "ocr-token-123456" },
  });
  return { app, registry, seen };
}

const register = (app: ReturnType<typeof createApp>, token: string | undefined, url: string | string[]) =>
  app.request("/api/agent/register", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-agent-token": token } : {}) },
    body: JSON.stringify(Array.isArray(url) ? { urls: url } : { url }),
  });

const me = async (app: ReturnType<typeof createApp>, secret: string) => (await app.request("/api/me", { headers: { "x-app-secret": secret } })).json();

describe("OCR agent registration", () => {
  it("accepts the agent's address when it has the agent token", async () => {
    const { app, registry } = setup();
    const res = await register(app, "agent-token-123456", "https://abc.trycloudflare.com");
    expect(res.status).toBe(200);
    expect(registry.current()).toBe("https://abc.trycloudflare.com");
  });

  it("turns away a wrong or missing token, and ordinary user codes", async () => {
    const { app, registry } = setup();
    expect((await register(app, undefined, "https://abc.trycloudflare.com")).status).toBe(401);
    expect((await register(app, "nope", "https://abc.trycloudflare.com")).status).toBe(401);
    expect((await register(app, "owner-secret", "https://abc.trycloudflare.com")).status).toBe(401);
    expect(registry.current()).toBeUndefined();
  });

  it("rejects an address that is not a plain https origin", async () => {
    const { app } = setup();
    expect((await register(app, "agent-token-123456", "http://abc.trycloudflare.com")).status).toBe(400);
  });

  it("tells the owner where the OCR agent is and the token for it", async () => {
    const { app } = setup();
    await register(app, "agent-token-123456", "https://abc.trycloudflare.com");
    expect((await me(app, "owner-secret")).ocr).toEqual({ url: "https://abc.trycloudflare.com", urls: ["https://abc.trycloudflare.com"], token: "ocr-token-123456" });
  });

  it("tells the owner every route when the agent reports several, with the first as the main one", async () => {
    const { app } = setup();
    await register(app, "agent-token-123456", ["https://ocr.example.com:8443", "https://abc.trycloudflare.com"]);
    expect((await me(app, "owner-secret")).ocr).toEqual({
      url: "https://ocr.example.com:8443",
      urls: ["https://ocr.example.com:8443", "https://abc.trycloudflare.com"],
      token: "ocr-token-123456",
    });
  });

  it("rejects a list with a bad route", async () => {
    const { app, registry } = setup();
    expect((await register(app, "agent-token-123456", ["https://ok.example.com", "http://bad.example.com"])).status).toBe(400);
    expect(registry.routes()).toEqual([]);
  });

  it("says nothing about OCR when no agent is online", async () => {
    const { app } = setup();
    expect((await me(app, "owner-secret")).ocr).toBeUndefined();
  });

  it("never hands the OCR address or token to anyone but the owner", async () => {
    const { app } = setup();
    await register(app, "agent-token-123456", "https://abc.trycloudflare.com");
    const body = JSON.stringify(await me(app, "mon-code"));
    expect(body).not.toContain("trycloudflare");
    expect(body).not.toContain("ocr-token-123456");
  });

  it("is switched off when the server has no agent token configured", async () => {
    const app = createApp({
      translator: { translate: async function* () {} },
      budget: budget(),
      sessions: new SessionStore({ maxTurns: 1, idleTtlMs: 1000 }),
      config: { maxImageBytes: 1000, geminiModel: "m" },
    });
    expect((await register(app, "anything", "https://abc.trycloudflare.com")).status).toBe(404);
  });
});

describe("speaker field", () => {
  it("passes a speaker name read from the screen on to the translator", async () => {
    const { app, seen } = setup();
    await app.request("/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json", "x-app-secret": "owner-secret" },
      body: JSON.stringify({ sessionId: "abc", text: "Hello", speaker: "Impa" }),
    });
    expect(seen[0]!.speaker).toBe("Impa");
  });

  it("rejects a speaker that is not a short string", async () => {
    const { app, seen } = setup();
    const res = await app.request("/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json", "x-app-secret": "owner-secret" },
      body: JSON.stringify({ sessionId: "abc", text: "Hello", speaker: "x".repeat(100) }),
    });
    expect(res.status).toBe(400);
    expect(seen).toHaveLength(0);
  });
});
