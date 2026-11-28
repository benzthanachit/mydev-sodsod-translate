import { describe, it, expect } from "vitest";
import { pickFastest } from "./route-picker";
import { probeHealth } from "./ocr-client";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("pickFastest", () => {
  it("picks the route that answers quickest", async () => {
    const probe = async (u: string) => (await delay(u.includes("slow") ? 40 : 5), u.includes("slow") ? 40 : 5);
    expect(await pickFastest(["https://slow.example", "https://fast.example"], probe)).toBe("https://fast.example");
  });

  it("ignores routes that fail (the home Wi-Fi address when away from home)", async () => {
    const probe = async (u: string) => {
      if (u.includes("lan")) throw new Error("unreachable");
      return 80;
    };
    expect(await pickFastest(["https://lan.example", "https://tunnel.example"], probe)).toBe("https://tunnel.example");
  });

  it("says nothing when none answers", async () => {
    expect(await pickFastest(["https://a.example"], async () => Promise.reject(new Error("x")))).toBeUndefined();
    expect(await pickFastest([], async () => 1)).toBeUndefined();
  });

  it("asks all routes at once rather than one after another", async () => {
    const started: string[] = [];
    const probe = async (u: string) => {
      started.push(u);
      await delay(20);
      return 20;
    };
    const t0 = performance.now();
    await pickFastest(["https://a.example", "https://b.example", "https://c.example"], probe);
    expect(started).toHaveLength(3);
    expect(performance.now() - t0).toBeLessThan(55);
  });

  it("prefers the earlier route when two answer equally fast", async () => {
    expect(await pickFastest(["https://first.example", "https://second.example"], async () => 10)).toBe("https://first.example");
  });

  it("does not wait for a route that never answers", async () => {
    const probe = (u: string) => (u.includes("hang") ? new Promise<number>(() => {}) : Promise.resolve(30));
    const t0 = performance.now();
    expect(await pickFastest(["https://hang.example", "https://ok.example"], probe, { timeoutMs: 50 })).toBe("https://ok.example");
    expect(performance.now() - t0).toBeLessThan(150);
  });
});

describe("probeHealth", () => {
  it("returns how long the agent took to answer its health check", async () => {
    let url = "";
    const fetchImpl = (async (u: string) => ((url = u), await delay(10), new Response(JSON.stringify({ ok: true })))) as unknown as typeof fetch;
    const ms = await probeHealth("https://ocr.example:8443", { fetchImpl });
    expect(url).toBe("https://ocr.example:8443/health");
    expect(ms).toBeGreaterThanOrEqual(5);
  });

  it("fails for an error status, a network error, or a slow answer", async () => {
    const bad = (async () => new Response("{}", { status: 502 })) as unknown as typeof fetch;
    await expect(probeHealth("https://a.example", { fetchImpl: bad })).rejects.toBeDefined();
    const down = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(probeHealth("https://a.example", { fetchImpl: down })).rejects.toBeDefined();
    const hang = ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal?.addEventListener("abort", () => rej(new Error("aborted"))))) as unknown as typeof fetch;
    await expect(probeHealth("https://a.example", { fetchImpl: hang, timeoutMs: 20 })).rejects.toBeDefined();
  });
});
