import { describe, it, expect } from "vitest";
import { FirestoreSpendStore } from "./firestore-spend";

function setup(responses: Array<{ status: number; body?: unknown }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { status: 200, body: {} };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  }) as unknown as typeof fetch;
  const store = new FirestoreSpendStore({
    projectId: "proj",
    collection: "spend",
    getToken: async () => "tok",
    fetch: fetchFn,
  });
  return { store, calls };
}

const DOC = "projects/proj/databases/(default)/documents/spend/mon_1970-01-02";

describe("FirestoreSpendStore", () => {
  it("reads today's totals from the account's document", async () => {
    const { store, calls } = setup([{ status: 200, body: { fields: { usd: { doubleValue: 1.25 }, calls: { integerValue: "7" } } } }]);
    expect(await store.load("mon", "1970-01-02")).toEqual({ usd: 1.25, calls: 7 });
    expect(calls[0]!.url).toBe(`https://firestore.googleapis.com/v1/${DOC}`);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("treats a missing document as nothing spent yet", async () => {
    const { store } = setup([{ status: 404, body: { error: { status: "NOT_FOUND" } } }]);
    expect(await store.load("mon", "1970-01-02")).toEqual({ usd: 0, calls: 0 });
  });

  it("accepts whole-number dollars, which Firestore returns as integers", async () => {
    const { store } = setup([{ status: 200, body: { fields: { usd: { integerValue: "2" }, calls: { integerValue: "1" } } } }]);
    expect((await store.load("mon", "1970-01-02")).usd).toBe(2);
  });

  it("raises on other errors so the caller can report them", async () => {
    const { store } = setup([{ status: 403, body: { error: { message: "denied" } } }]);
    await expect(store.load("mon", "1970-01-02")).rejects.toThrow(/403/);
  });

  it("adds to the totals atomically with increments (safe across restarts and instances)", async () => {
    const { store, calls } = setup([{ status: 200 }]);
    await store.add("mon", "1970-01-02", { usd: 0.0005, calls: 3 });
    expect(calls[0]!.url).toBe("https://firestore.googleapis.com/v1/projects/proj/databases/(default)/documents:commit");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.writes).toHaveLength(1);
    const w = body.writes[0];
    expect(w.update.name).toBe(DOC);
    expect(w.updateMask).toEqual({ fieldPaths: [] }); // create the document if needed, touch nothing else
    expect(w.updateTransforms).toEqual([
      { fieldPath: "usd", increment: { doubleValue: 0.0005 } },
      { fieldPath: "calls", increment: { integerValue: "3" } },
    ]);
  });

  it("raises when the write is refused", async () => {
    const { store } = setup([{ status: 500, body: {} }]);
    await expect(store.add("mon", "1970-01-02", { usd: 1, calls: 1 })).rejects.toThrow(/500/);
  });

  it("keeps odd characters in an account id out of the document path", async () => {
    const { store, calls } = setup([{ status: 404 }]);
    await store.load("a/b c", "1970-01-02");
    expect(calls[0]!.url).not.toContain("a/b c");
    expect(calls[0]!.url).toContain("a_b_c_1970-01-02");
  });
});
