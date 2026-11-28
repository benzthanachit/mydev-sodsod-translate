import { describe, it, expect } from "vitest";
import { AgentHealth, OcrError, readViaAgent } from "./ocr-client";

const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" });

describe("readViaAgent", () => {
  it("posts the picture with the token and returns the text", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ text: "Impa\nHi.", ms: 55 }));
    }) as unknown as typeof fetch;
    const r = await readViaAgent({ url: "https://abc.trycloudflare.com", token: "tok", image: blob, fetchImpl });
    expect(r).toEqual({ text: "Impa\nHi.", ms: 55 });
    expect(seen!.url).toBe("https://abc.trycloudflare.com/ocr");
    const h = seen!.init.headers as Record<string, string>;
    expect(h["x-ocr-token"]).toBe("tok");
    expect(h["content-type"]).toBe("image/jpeg");
    expect(seen!.init.method).toBe("POST");
  });

  it("raises OcrError for HTTP errors", async () => {
    const fetchImpl = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    const err = await readViaAgent({ url: "https://a.example", token: "t", image: blob, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(OcrError);
    expect(err.status).toBe(401);
  });

  it("raises OcrError when the Mac cannot be reached", async () => {
    const fetchImpl = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const err = await readViaAgent({ url: "https://a.example", token: "t", image: blob, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(OcrError);
  });

  it("gives up after the time limit instead of holding up the subtitle", async () => {
    const fetchImpl = ((_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as unknown as typeof fetch;
    const err = await readViaAgent({ url: "https://a.example", token: "t", image: blob, fetchImpl, timeoutMs: 20 }).catch((e) => e);
    expect(err).toBeInstanceOf(OcrError);
    expect(String(err.message)).toMatch(/timed out/i);
  });

  it("refuses a reply that is not the expected shape", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ nope: 1 }))) as unknown as typeof fetch;
    await expect(readViaAgent({ url: "https://a.example", token: "t", image: blob, fetchImpl })).rejects.toBeInstanceOf(OcrError);
  });
});

describe("AgentHealth", () => {
  it("tries the Mac by default", () => {
    expect(new AgentHealth().shouldTry(0)).toBe(true);
  });

  it("stays away for a while after a failure, so every frame does not wait for a dead Mac", () => {
    const h = new AgentHealth({ coolOffMs: 30_000 });
    h.failed(1000);
    expect(h.shouldTry(2000)).toBe(false);
    expect(h.shouldTry(31_001)).toBe(true);
  });

  it("forgets the trouble after a success", () => {
    const h = new AgentHealth({ coolOffMs: 30_000 });
    h.failed(0);
    h.succeeded();
    expect(h.shouldTry(1)).toBe(true);
  });

  it("waits longer after repeated failures, up to a limit", () => {
    const h = new AgentHealth({ coolOffMs: 10_000, maxCoolOffMs: 40_000 });
    h.failed(0);
    h.failed(0);
    expect(h.shouldTry(15_000)).toBe(false); // second failure: 20 s
    expect(h.shouldTry(21_000)).toBe(true);
    for (let i = 0; i < 10; i++) h.failed(0);
    expect(h.shouldTry(39_000)).toBe(false);
    expect(h.shouldTry(41_000)).toBe(true);
  });
});
