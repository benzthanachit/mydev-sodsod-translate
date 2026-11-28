import { describe, it, expect } from "vitest";
import { ApiError, authHeaders, fetchMe, streamTranslate, type ClientUpdate } from "./api";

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

describe("authHeaders", () => {
  it("sends the code, and the person's own key only when they have one", () => {
    expect(authHeaders({ secret: "code", geminiKey: "AIza-x" })).toEqual({ "x-app-secret": "code", "x-gemini-key": "AIza-x" });
    expect(authHeaders({ secret: "code" })).toEqual({ "x-app-secret": "code" });
    expect(authHeaders({ secret: " ", geminiKey: "" })).toEqual({});
    expect(authHeaders({})).toEqual({});
  });

  it("trims what was pasted", () => {
    expect(authHeaders({ secret: "  code\n", geminiKey: " AIza-x " })).toEqual({ "x-app-secret": "code", "x-gemini-key": "AIza-x" });
  });
});

describe("streamTranslate with a personal key", () => {
  it("sends the key as a header, never in the body", async () => {
    let init: RequestInit | undefined;
    const fetchImpl = (async (_u: string, i: RequestInit) => {
      init = i;
      return sseResponse([ev({ done: true })]);
    }) as unknown as typeof fetch;
    await streamTranslate({ secret: "c", geminiKey: "AIza-x", body: { sessionId: "s", text: "Hi" }, onUpdate: () => {}, fetchImpl });
    expect((init!.headers as Record<string, string>)["x-gemini-key"]).toBe("AIza-x");
    expect(String(init!.body)).not.toContain("AIza-x");
  });
});

describe("fetchMe", () => {
  const me = { name: "Mon", owner: false, byoRequired: false, games: [{ id: "botw", name: "BOTW" }], defaultGame: "botw" };

  it("returns who you are and what you may choose", async () => {
    let url = "";
    const fetchImpl = (async (u: string) => ((url = u), new Response(JSON.stringify(me)))) as unknown as typeof fetch;
    expect(await fetchMe({ secret: "c", fetchImpl })).toEqual(me);
    expect(url).toBe("/api/me");
  });

  it("says nothing (rather than throw) when the code is wrong or the network is down", async () => {
    const wrong = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    expect(await fetchMe({ secret: "bad", fetchImpl: wrong })).toBeUndefined();
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchMe({ secret: "c", fetchImpl: down })).toBeUndefined();
  });
});
