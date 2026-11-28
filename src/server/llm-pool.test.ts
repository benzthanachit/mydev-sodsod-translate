import { describe, it, expect } from "vitest";
import { LlmPool } from "./llm-pool";
import type { LlmClient } from "./llm";

const make = () => {
  const created: string[] = [];
  const pool = new LlmPool<LlmClient>((key) => {
    created.push(key);
    return { stream: async function* () {} };
  }, 2);
  return { pool, created };
};

describe("LlmPool", () => {
  it("reuses a client for the same key, so its prompt cache is shared across requests", () => {
    const { pool, created } = make();
    expect(pool.get("k1")).toBe(pool.get("k1"));
    expect(created).toEqual(["k1"]);
  });

  it("keeps different keys apart", () => {
    const { pool } = make();
    expect(pool.get("k1")).not.toBe(pool.get("k2"));
  });

  it("forgets the least recently used key when full", () => {
    const { pool, created } = make();
    pool.get("k1");
    pool.get("k2");
    pool.get("k1"); // k2 is now the oldest
    pool.get("k3"); // evicts k2
    pool.get("k1");
    expect(created).toEqual(["k1", "k2", "k3"]);
    pool.get("k2");
    expect(created).toEqual(["k1", "k2", "k3", "k2"]);
  });

  it("never exposes the key through its own bookkeeping", () => {
    const { pool } = make();
    pool.get("AIza-secret-key");
    expect(JSON.stringify([...pool.ids()])).not.toContain("AIza-secret-key");
  });
});
