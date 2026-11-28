import { describe, it, expect } from "vitest";
import { createOcrApp } from "./app";

const ORIGIN = "https://sodsod.example.run.app";

function setup(over: { read?: (img: Buffer, o?: { upscale?: boolean }) => Promise<{ text: string; ms: number }> } = {}) {
  const seen: Array<{ size: number; upscale?: boolean }> = [];
  const engine = {
    name: "fake",
    read:
      over.read ??
      (async (img: Buffer, o?: { upscale?: boolean }) => {
        seen.push({ size: img.length, upscale: o?.upscale });
        return { text: "Impa\nHello there.", ms: 12 };
      }),
  };
  const app = createOcrApp({ engine, token: "secret-token-1234", allowedOrigins: [ORIGIN], maxImageBytes: 1000 });
  return { app, seen };
}

const post = (app: ReturnType<typeof createOcrApp>, body: BodyInit, headers: Record<string, string> = {}) =>
  app.request("/ocr", { method: "POST", headers: { "content-type": "image/jpeg", "x-ocr-token": "secret-token-1234", origin: ORIGIN, ...headers }, body });

describe("OCR agent", () => {
  it("answers health checks without a token, and says which reader it uses", async () => {
    const { app } = setup();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, engine: "fake" });
  });

  it("reads a picture sent as raw JPEG bytes", async () => {
    const { app, seen } = setup();
    const res = await post(app, new Uint8Array([1, 2, 3, 4]));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "Impa\nHello there.", ms: 12 });
    expect(seen).toEqual([{ size: 4, upscale: true }]);
  });

  it("can be told not to enlarge small pictures", async () => {
    const { app, seen } = setup();
    await app.request("/ocr?upscale=0", { method: "POST", headers: { "content-type": "image/png", "x-ocr-token": "secret-token-1234" }, body: new Uint8Array([1]) });
    expect(seen[0]!.upscale).toBe(false);
  });

  it("refuses a missing or wrong token", async () => {
    const { app, seen } = setup();
    expect((await post(app, new Uint8Array([1]), { "x-ocr-token": "" })).status).toBe(401);
    expect((await post(app, new Uint8Array([1]), { "x-ocr-token": "nope" })).status).toBe(401);
    expect(seen).toHaveLength(0);
  });

  it("refuses things that are not pictures, empty bodies and oversized ones", async () => {
    const { app } = setup();
    expect((await post(app, "text", { "content-type": "text/plain" })).status).toBe(415);
    expect((await post(app, new Uint8Array([]))).status).toBe(400);
    expect((await post(app, new Uint8Array(2000))).status).toBe(413);
  });

  it("turns a reader failure into a 502", async () => {
    const { app } = setup({ read: async () => Promise.reject(new Error("boom")) });
    const res = await post(app, new Uint8Array([1]));
    expect(res.status).toBe(502);
  });

  it("lets only the allowed web page call it from a browser", async () => {
    const { app } = setup();
    const ok = await post(app, new Uint8Array([1]));
    expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const other = await post(app, new Uint8Array([1]), { origin: "https://evil.example" });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("answers the browser's pre-flight, including the private-network permission", async () => {
    const { app } = setup();
    const res = await app.request("/ocr", {
      method: "OPTIONS",
      headers: { origin: ORIGIN, "access-control-request-method": "POST", "access-control-request-headers": "content-type,x-ocr-token", "access-control-request-private-network": "true" },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(res.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("x-ocr-token");
    expect(res.headers.get("access-control-allow-private-network")).toBe("true");
  });

  it("does not answer a pre-flight from an origin it does not know", async () => {
    const { app } = setup();
    const res = await app.request("/ocr", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
