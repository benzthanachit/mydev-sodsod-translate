import { createHash, timingSafeEqual } from "node:crypto";
import type { BudgetGuard } from "./budget";
import type { TranslateRequest, TranslateUpdate } from "./translator";

export interface TranslatorLike {
  translate(req: TranslateRequest, signal?: AbortSignal): AsyncIterable<TranslateUpdate>;
  warmup?(game?: string): Promise<{ cached: boolean }>;
}

export interface InviteSpec {
  id: string;
  name: string;
  code: string;
  dailyBudgetUsd: number;
  /** This person pays for their own use: they must send their own Gemini API key. */
  byo: boolean;
}

/** One person using the service: their own spending cap, and the translator that spends it. */
export interface Account {
  id: string;
  name: string;
  owner: boolean;
  byoRequired: boolean;
  budget: BudgetGuard;
  translator: TranslatorLike;
}

const CODE_OK = /^[A-Za-z0-9_-]{12,128}$/;
const DEFAULT_INVITE_BUDGET_USD = 0.2;

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "guest";

/** INVITES is a JSON array: [{"name":"Mon","code":"<12+ chars>","dailyBudgetUsd":0.3,"byo":false}]. */
export function parseInvites(raw: string | undefined): InviteSpec[] {
  if (!raw || raw.trim() === "") return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("INVITES must be valid JSON.");
  }
  if (!Array.isArray(data)) throw new Error("INVITES must be a JSON array.");

  const codes = new Set<string>();
  const ids = new Set<string>();
  return data.map((item: unknown, i) => {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const where = `INVITES[${i}]`;
    if (typeof o.name !== "string" || o.name.trim() === "") throw new Error(`${where}: name is required.`);
    if (typeof o.code !== "string" || !CODE_OK.test(o.code)) {
      throw new Error(`${where}: code must be 12-128 letters, digits, _ or -.`);
    }
    if (codes.has(o.code)) throw new Error(`${where}: another invite has the same code.`);
    codes.add(o.code);
    let budget = DEFAULT_INVITE_BUDGET_USD;
    if (o.dailyBudgetUsd !== undefined) {
      if (typeof o.dailyBudgetUsd !== "number" || !Number.isFinite(o.dailyBudgetUsd) || o.dailyBudgetUsd <= 0) {
        throw new Error(`${where}: dailyBudgetUsd must be a positive number.`);
      }
      budget = o.dailyBudgetUsd;
    }
    let id = slug(o.name);
    for (let n = 2; ids.has(id); n++) id = `${slug(o.name)}-${n}`;
    ids.add(id);
    return { id, name: o.name.trim(), code: o.code, dailyBudgetUsd: budget, byo: o.byo === true };
  });
}

const digest = (s: string) => createHash("sha256").update(s).digest();

export interface AccountsOptions {
  /** The owner's secret (APP_SECRET). Unset = open access, for local development only. */
  ownerSecret?: string;
  invites: InviteSpec[];
  /** `dailyBudgetUsd` is undefined for the owner (the global default applies). */
  createBudget(accountId: string, dailyBudgetUsd: number | undefined): BudgetGuard;
  /** `geminiKey` is passed only for accounts that bring their own key. */
  createTranslator(budget: BudgetGuard, geminiKey?: string): TranslatorLike;
}

interface Entry {
  id: string;
  name: string;
  owner: boolean;
  byo: boolean;
  budget: BudgetGuard;
  ready: Promise<void>;
}

/** Works out who is calling from the code they send, and keeps one spending cap per person. */
export class Accounts {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly o: AccountsOptions) {}

  async resolve(secret: string, geminiKey?: string): Promise<Account | undefined> {
    const entry = this.match(secret);
    if (!entry) return undefined;
    await entry.ready;
    return {
      id: entry.id,
      name: entry.name,
      owner: entry.owner,
      byoRequired: entry.byo,
      budget: entry.budget,
      translator: this.o.createTranslator(entry.budget, entry.byo ? geminiKey : undefined),
    };
  }

  private match(secret: string): Entry | undefined {
    const { ownerSecret, invites } = this.o;
    if (!ownerSecret) return this.entry("owner", "owner", true, false, undefined);

    // Compare against every code, without stopping early, so timing says nothing about which one was close.
    const given = digest(secret);
    let hit: "owner" | InviteSpec | undefined;
    if (timingSafeEqual(given, digest(ownerSecret))) hit = "owner";
    for (const inv of invites) {
      if (timingSafeEqual(given, digest(inv.code)) && !hit) hit = inv;
    }
    if (hit === "owner") return this.entry("owner", "owner", true, false, undefined);
    if (hit) return this.entry(hit.id, hit.name, false, hit.byo, hit.dailyBudgetUsd);
    return undefined;
  }

  private entry(id: string, name: string, owner: boolean, byo: boolean, limit: number | undefined): Entry {
    let e = this.entries.get(id);
    if (!e) {
      const budget = this.o.createBudget(id, limit);
      e = { id, name, owner, byo, budget, ready: budget.init() };
      this.entries.set(id, e);
    }
    return e;
  }
}
