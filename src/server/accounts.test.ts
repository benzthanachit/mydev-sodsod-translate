import { describe, it, expect } from "vitest";
import { Accounts, parseInvites } from "./accounts";
import { BudgetGuard } from "./budget";

const CODE_A = "aaaaaaaaaaaa1111";
const CODE_B = "bbbbbbbbbbbb2222";

describe("parseInvites", () => {
  it("is empty when there are no invites", () => {
    expect(parseInvites(undefined)).toEqual([]);
    expect(parseInvites("")).toEqual([]);
    expect(parseInvites("[]")).toEqual([]);
  });

  it("reads name, code, daily budget and whether the person brings their own key", () => {
    const [a, b] = parseInvites(
      JSON.stringify([
        { name: "Mon Lee", code: CODE_A, dailyBudgetUsd: 0.3 },
        { name: "Nid", code: CODE_B, byo: true },
      ]),
    );
    expect(a).toEqual({ id: "mon-lee", name: "Mon Lee", code: CODE_A, dailyBudgetUsd: 0.3, byo: false });
    expect(b).toMatchObject({ id: "nid", byo: true, dailyBudgetUsd: 0.2 }); // a modest default
  });

  it("gives accounts with clashing names different ids", () => {
    const ids = parseInvites(JSON.stringify([{ name: "Mon", code: CODE_A }, { name: "mon", code: CODE_B }])).map((i) => i.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("refuses anything it cannot trust, naming the variable", () => {
    const bad = (v: unknown) => () => parseInvites(JSON.stringify(v));
    expect(() => parseInvites("{nope")).toThrow(/INVITES/);
    expect(bad({ name: "x" })).toThrow(/INVITES/); // not an array
    expect(bad([{ code: CODE_A }])).toThrow(/name/);
    expect(bad([{ name: "x", code: "short" }])).toThrow(/code/);
    expect(bad([{ name: "x", code: "has space has space" }])).toThrow(/code/);
    expect(bad([{ name: "x", code: CODE_A, dailyBudgetUsd: -1 }])).toThrow(/dailyBudgetUsd/);
    expect(bad([{ name: "x", code: CODE_A }, { name: "y", code: CODE_A }])).toThrow(/same code/);
  });
});

function setup(over: { ownerSecret?: string; invites?: string } = {}) {
  const budgets = new Map<string, { guard: BudgetGuard; inits: number; limit?: number }>();
  const translators: Array<{ budget: BudgetGuard; key?: string }> = [];
  const accounts = new Accounts({
    ownerSecret: "ownerSecret" in over ? over.ownerSecret : "owner-secret",
    invites: parseInvites(over.invites ?? JSON.stringify([{ name: "Mon", code: CODE_A, dailyBudgetUsd: 0.5 }, { name: "Nid", code: CODE_B, byo: true }])),
    createBudget: (id, limit) => {
      const guard = new BudgetGuard({ dailyBudgetUsd: limit ?? 1, minIntervalMs: 0, pricing: { inputPerMillion: 1, outputPerMillion: 1 }, utcOffsetMinutes: 0 });
      const rec = { guard, inits: 0, limit };
      const origInit = guard.init.bind(guard);
      guard.init = async () => {
        rec.inits += 1;
        await origInit();
      };
      budgets.set(id, rec);
      return guard;
    },
    createTranslator: (budget, key) => {
      translators.push({ budget, key });
      return { translate: async function* () {} } as never;
    },
  });
  return { accounts, budgets, translators };
}

describe("Accounts.resolve", () => {
  it("lets the owner in with the app secret", async () => {
    const { accounts } = setup();
    const a = await accounts.resolve("owner-secret");
    expect(a).toMatchObject({ id: "owner", owner: true, byoRequired: false });
  });

  it("lets an invited person in with their own code and their own budget", async () => {
    const { accounts, budgets } = setup();
    const a = await accounts.resolve(CODE_A);
    expect(a).toMatchObject({ id: "mon", name: "Mon", owner: false, byoRequired: false });
    expect(budgets.get("mon")!.limit).toBe(0.5);
    expect(a!.budget).not.toBe((await accounts.resolve("owner-secret"))!.budget);
  });

  it("turns away unknown codes, and near misses", async () => {
    const { accounts } = setup();
    expect(await accounts.resolve("")).toBeUndefined();
    expect(await accounts.resolve("nope")).toBeUndefined();
    expect(await accounts.resolve(CODE_A + "x")).toBeUndefined();
    expect(await accounts.resolve(CODE_A.slice(0, -1))).toBeUndefined();
  });

  it("is open for anyone when no secret is configured (local development only)", async () => {
    const { accounts } = setup({ ownerSecret: undefined, invites: "[]" });
    expect((await accounts.resolve(""))?.owner).toBe(true);
    expect((await accounts.resolve("whatever"))?.owner).toBe(true);
  });

  it("creates each account's budget once and loads its saved spend once", async () => {
    const { accounts, budgets } = setup();
    await accounts.resolve(CODE_A);
    await accounts.resolve(CODE_A);
    await Promise.all([accounts.resolve(CODE_A), accounts.resolve(CODE_A)]);
    expect(budgets.size).toBe(1);
    expect(budgets.get("mon")!.inits).toBe(1);
  });

  it("marks accounts that must bring their own key, and only gives the key to those", async () => {
    const { accounts, translators } = setup();
    const nid = await accounts.resolve(CODE_B, "AIza-their-key");
    expect(nid).toMatchObject({ id: "nid", byoRequired: true });
    expect(translators.at(-1)!.key).toBe("AIza-their-key");

    await accounts.resolve(CODE_A, "AIza-ignored");
    expect(translators.at(-1)!.key).toBeUndefined();
    await accounts.resolve("owner-secret", "AIza-ignored");
    expect(translators.at(-1)!.key).toBeUndefined();
  });
});
