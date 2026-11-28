import { describe, it, expect } from "vitest";
import { AgentRegistry } from "./agent-registry";

describe("AgentRegistry", () => {
  const make = (now: () => number) => new AgentRegistry({ staleAfterMs: 150_000, now });

  it("knows nothing until an agent checks in", () => {
    expect(make(() => 0).current()).toBeUndefined();
  });

  it("remembers the address an agent reported", () => {
    const r = make(() => 1000);
    r.register("https://abc-def.trycloudflare.com");
    expect(r.current()).toBe("https://abc-def.trycloudflare.com");
  });

  it("forgets an agent that stopped checking in (the Mac was shut or slept)", () => {
    let t = 0;
    const r = make(() => t);
    r.register("https://abc.trycloudflare.com");
    t = 149_000;
    expect(r.current()).toBe("https://abc.trycloudflare.com");
    t = 151_000;
    expect(r.current()).toBeUndefined();
  });

  it("follows the agent to a new address (the tunnel gets a fresh one each start)", () => {
    const r = make(() => 0);
    r.register("https://one.trycloudflare.com");
    r.register("https://two.trycloudflare.com");
    expect(r.current()).toBe("https://two.trycloudflare.com");
  });

  it("only accepts https addresses without anything odd in them", () => {
    const r = make(() => 0);
    for (const bad of ["http://abc.trycloudflare.com", "javascript:alert(1)", "https://user:pw@evil.example", "not a url", "https://a.example/path?x=1", ""]) {
      expect(() => r.register(bad), bad).toThrow();
    }
    expect(r.current()).toBeUndefined();
  });

  it("drops a trailing slash", () => {
    const r = make(() => 0);
    r.register("https://abc.trycloudflare.com/");
    expect(r.current()).toBe("https://abc.trycloudflare.com");
  });
});
