import { describe, it, expect } from "vitest";
import { parseTunnelUrl, registerWithServer } from "./tunnel";

describe("parseTunnelUrl", () => {
  it("finds the address in cloudflared's log output", () => {
    const line = "2026-11-28T16:00:00Z INF |  https://quiet-river-1234.trycloudflare.com                                     |";
    expect(parseTunnelUrl(line)).toBe("https://quiet-river-1234.trycloudflare.com");
  });

  it("ignores lines without one, and other cloudflare addresses", () => {
    expect(parseTunnelUrl("INF Starting tunnel")).toBeUndefined();
    expect(parseTunnelUrl("see https://www.cloudflare.com/docs for help")).toBeUndefined();
    expect(parseTunnelUrl("api.trycloudflare.com request failed")).toBeUndefined();
  });
});

describe("registerWithServer", () => {
  it("tells the server where this agent is, with the agent token", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response("{}");
    }) as unknown as typeof fetch;
    const ok = await registerWithServer({ serverUrl: "https://srv.example.run.app/", agentToken: "tok", publicUrls: ["https://abc.trycloudflare.com"], fetchImpl });
    expect(ok).toBe(true);
    expect(seen!.url).toBe("https://srv.example.run.app/api/agent/register");
    expect((seen!.init.headers as Record<string, string>)["x-agent-token"]).toBe("tok");
    expect(JSON.parse(String(seen!.init.body))).toEqual({ urls: ["https://abc.trycloudflare.com"] });
  });

  it("can report several routes at once, best first", async () => {
    let body: any;
    const fetchImpl = (async (_u: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), new Response("{}"))) as unknown as typeof fetch;
    await registerWithServer({ serverUrl: "https://s.example", agentToken: "t", publicUrls: ["https://ocr.example.com:8443", "https://abc.trycloudflare.com"], fetchImpl });
    expect(body.urls).toEqual(["https://ocr.example.com:8443", "https://abc.trycloudflare.com"]);
  });

  it("does not bother the server when there is nothing to report", async () => {
    let called = false;
    const fetchImpl = (async () => ((called = true), new Response("{}"))) as unknown as typeof fetch;
    expect(await registerWithServer({ serverUrl: "https://s.example", agentToken: "t", publicUrls: [], fetchImpl })).toBe(false);
    expect(called).toBe(false);
  });

  it("reports failure instead of throwing, so the loop just tries again", async () => {
    const refused = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    expect(await registerWithServer({ serverUrl: "https://s.example", agentToken: "t", publicUrls: ["https://a.example"], fetchImpl: refused })).toBe(false);
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await registerWithServer({ serverUrl: "https://s.example", agentToken: "t", publicUrls: ["https://a.example"], fetchImpl: down })).toBe(false);
  });
});
