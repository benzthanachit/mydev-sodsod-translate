import { describe, it, expect } from "vitest";
import { SessionStore } from "./history";

function makeStore(opts: { maxTurns?: number; idleTtlMs?: number } = {}) {
  let t = 1_000_000;
  const store = new SessionStore({
    maxTurns: opts.maxTurns ?? 3,
    idleTtlMs: opts.idleTtlMs ?? 60_000,
    now: () => t,
  });
  return { store, advance: (ms: number) => (t += ms) };
}

describe("SessionStore", () => {
  it("starts empty for an unknown session", () => {
    const { store } = makeStore();
    expect(store.getHistory("a")).toEqual([]);
  });

  it("returns turns oldest -> newest", () => {
    const { store } = makeStore();
    store.addTurn("a", { en: "one", th: "หนึ่ง" });
    store.addTurn("a", { en: "two", th: "สอง", speaker: "Impa" });
    expect(store.getHistory("a").map((t) => t.en)).toEqual(["one", "two"]);
    expect(store.getHistory("a")[1]?.speaker).toBe("Impa");
  });

  it("keeps only the most recent maxTurns", () => {
    const { store } = makeStore({ maxTurns: 2 });
    for (const n of ["1", "2", "3", "4"]) store.addTurn("a", { en: n, th: n });
    expect(store.getHistory("a").map((t) => t.en)).toEqual(["3", "4"]);
  });

  it("isolates sessions from each other", () => {
    const { store } = makeStore();
    store.addTurn("a", { en: "A", th: "A" });
    store.addTurn("b", { en: "B", th: "B" });
    expect(store.getHistory("a").map((t) => t.en)).toEqual(["A"]);
    expect(store.getHistory("b").map((t) => t.en)).toEqual(["B"]);
  });

  it("forgets a session after it has been idle longer than the TTL", () => {
    const { store, advance } = makeStore({ idleTtlMs: 1000 });
    store.addTurn("a", { en: "A", th: "A" });
    advance(1001);
    expect(store.getHistory("a")).toEqual([]);
  });

  it("keeps a session alive while it is being used", () => {
    const { store, advance } = makeStore({ idleTtlMs: 1000 });
    store.addTurn("a", { en: "1", th: "1" });
    advance(800);
    store.addTurn("a", { en: "2", th: "2" });
    advance(800);
    expect(store.getHistory("a").map((t) => t.en)).toEqual(["1", "2"]);
  });

  it("reset() clears one session only", () => {
    const { store } = makeStore();
    store.addTurn("a", { en: "A", th: "A" });
    store.addTurn("b", { en: "B", th: "B" });
    store.reset("a");
    expect(store.getHistory("a")).toEqual([]);
    expect(store.getHistory("b")).toHaveLength(1);
  });

  it("sweeps expired sessions so memory does not grow forever", () => {
    const { store, advance } = makeStore({ idleTtlMs: 1000 });
    store.addTurn("a", { en: "A", th: "A" });
    store.addTurn("b", { en: "B", th: "B" });
    advance(2000);
    store.addTurn("c", { en: "C", th: "C" });
    expect(store.sessionCount()).toBe(1);
  });

  it("returns a copy so callers cannot mutate stored history", () => {
    const { store } = makeStore();
    store.addTurn("a", { en: "A", th: "A" });
    store.getHistory("a").pop();
    expect(store.getHistory("a")).toHaveLength(1);
  });
});
