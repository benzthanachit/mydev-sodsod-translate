import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import type { OcrEngine } from "./engine";

export interface OcrAppOptions {
  engine: OcrEngine;
  /** Required on /ocr, so a public tunnel address alone is not enough to use the reader. */
  token: string;
  /** Web pages allowed to call this from a browser. */
  allowedOrigins: string[];
  maxImageBytes?: number;
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const digest = (s: string) => createHash("sha256").update(s).digest();

export function createOcrApp(opts: OcrAppOptions): Hono {
  const app = new Hono();
  const maxBytes = opts.maxImageBytes ?? 2_000_000;

  const allowed = (origin: string | undefined) => (origin && opts.allowedOrigins.includes(origin) ? origin : undefined);

  /** CORS: only the listed pages may read answers, and Chrome's private-network pre-flight is accepted. */
  app.use("*", async (c, next) => {
    const origin = allowed(c.req.header("origin"));
    if (c.req.method === "OPTIONS") {
      if (!origin) return c.body(null, 204);
      return c.body(null, 204, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "content-type, x-ocr-token",
        "Access-Control-Allow-Private-Network": "true",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      });
    }
    await next();
    if (origin) {
      c.res.headers.set("Access-Control-Allow-Origin", origin);
      c.res.headers.set("Vary", "Origin");
    }
  });

  app.get("/health", (c) => c.json({ ok: true, engine: opts.engine.name }));

  app.post("/ocr", async (c) => {
    if (!timingSafeEqual(digest(c.req.header("x-ocr-token") ?? ""), digest(opts.token))) {
      return c.json({ error: "unauthorized" }, 401);
    }
    const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim();
    if (!IMAGE_TYPES.has(type)) return c.json({ error: "unsupported_media_type" }, 415);
    const body = Buffer.from(await c.req.arrayBuffer());
    if (body.length === 0) return c.json({ error: "empty" }, 400);
    if (body.length > maxBytes) return c.json({ error: "payload_too_large" }, 413);
    try {
      const r = await opts.engine.read(body, { upscale: c.req.query("upscale") !== "0" });
      return c.json({ text: r.text, ms: r.ms });
    } catch (err) {
      console.warn("[ocr]", err instanceof Error ? err.message : String(err));
      return c.json({ error: "ocr_failed" }, 502);
    }
  });

  return app;
}
