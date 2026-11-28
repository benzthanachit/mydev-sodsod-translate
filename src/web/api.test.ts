import { describe, it, expect } from "vitest";
import { ApiError, streamTranslate, type ClientUpdate } from "./api";

function sseResponse(chunks: string[], init: ResponseInit = {}): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" }, ...init });
}

const ev = (u: Partial<ClientUpdate>, name?: string) =>
  `${name ? `event: ${name}\n` : ""}data: ${JSON.stringify({ en: "", th: "", noText: false, done: false, ...u })}\n\n`;

describe("streamTranslate", () => {
  it("posts JSON with the secret header and reports each update", async () => {
    let captured: { url: string; init: RequestInit } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      captured = { url, init };
      return sseResponse([ev({ th: "สวัส" }), ev({ th: "สวัสดี", done: true })]);
    }) as unknown as typeof fetch;

    const seen: string[] = [];
    const last = await streamTranslate({
      secret: "abc",
      body: { sessionId: "s", text: "Hi" },
      onUpdate: (u) => seen.push(u.th),
      fetchImpl,
    });

    expect(captured!.url).toBe("/api/translate");
    const headers = captured!.init.headers as Record<string, string>;
    expect(headers["x-app-secret"]).toBe("abc");
    expect(headers["content-type"]).toBe("application/json");
    expect(JSON.parse(captured!.init.body as string)).toEqual({ sessionId: "s", text: "Hi" });
    expect(seen).toEqual(["สวัส", "สวัสดี"]);
    expect(last?.done).toBe(true);
  });

  it("reassembles events split across network chunks", async () => {
    const whole = ev({ th: "สวัสดี", done: true });
    const fetchImpl = (async () => sseResponse([whole.slice(0, 15), whole.slice(15)])) as unknown as typeof fetch;
    const last = await streamTranslate({ body: {}, onUpdate: () => {}, fetchImpl });
    expect(last?.th).toBe("สวัสดี");
  });

  it("omits the secret header when none is set", async () => {
    let headers: Record<string, string> = {};
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      headers = init.headers as Record<string, string>;
      return sseResponse([ev({ done: true })]);
    }) as unknown as typeof fetch;
    await streamTranslate({ body: {}, onUpdate: () => {}, fetchImpl });
    expect(headers["x-app-secret"]).toBeUndefined();
  });

  it("turns an HTTP error into an ApiError with code and retry hint", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: "rate_limited", message: "slow", retryAfterMs: 700 }), {
        status: 429,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const err = await streamTranslate({ body: {}, onUpdate: () => {}, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("rate_limited");
    expect(err.status).toBe(429);
    expect(err.retryAfterMs).toBe(700);
  });

  it("maps 401 to an unauthorized ApiError", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })) as unknown as typeof fetch;
    const err = await streamTranslate({ body: {}, onUpdate: () => {}, fetchImpl }).catch((e) => e);
    expect(err.code).toBe("unauthorized");
  });

  it("copes with a non-JSON error body", async () => {
    const fetchImpl = (async () => new Response("Bad gateway", { status: 502 })) as unknown as typeof fetch;
    const err = await streamTranslate({ body: {}, onUpdate: () => {}, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
  });

  it("throws when the server reports an error event mid-stream", async () => {
    const fetchImpl = (async () =>
      sseResponse([ev({ th: "สวัส" }), `event: error\ndata: {"code":"upstream_error","message":"cut"}\n\n`])) as unknown as typeof fetch;
    const err = await streamTranslate({ body: {}, onUpdate: () => {}, fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("upstream_error");
  });
});
