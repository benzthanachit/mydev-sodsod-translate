import { describe, it, expect } from "vitest";
import { Translator, TranslateError, type TranslateUpdate } from "./translator";
import { BudgetGuard } from "./budget";
import { SessionStore } from "./history";
import type { LlmClient, LlmRequest } from "./llm";
import type { GameProfile } from "./types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "A test game.",
  rules: [],
  glossary: [{ term: "Korok", thai: "โคร็อก" }],
  characters: [{ name: "Impa", thaiName: "อิมปา", style: "elderly and formal" }],
};

const pricing = { inputPerMillion: 0.3, outputPerMillion: 2.5 };

const withReference: GameProfile = {
  ...profile,
  reference: { lore: "A short background.", names: [{ term: "Kilton", thai: "คิลตัน" }] },
};

function setup(
  script: Array<string | { usage: { inputTokens: number; outputTokens: number } }>,
  opts: {
    dailyBudgetUsd?: number;
    minIntervalMs?: number;
    fail?: boolean;
    profile?: GameProfile;
    profiles?: Record<string, GameProfile>;
    warm?: (req: LlmRequest) => Promise<{ cached: boolean; writeTokens?: number }>;
  } = {},
) {
  const calls: LlmRequest[] = [];
  const llm: LlmClient = {
    ...(opts.warm ? { warm: opts.warm } : {}),
    async *stream(req) {
      calls.push(req);
      if (opts.fail) throw new Error("boom");
      for (const item of script) {
        if (typeof item === "string") yield { text: item };
        else yield { text: "", usage: item.usage };
      }
    },
  };
  let t = 1_000_000;
  const budget = new BudgetGuard({
    dailyBudgetUsd: opts.dailyBudgetUsd ?? 10,
    minIntervalMs: opts.minIntervalMs ?? 0,
    pricing,
    utcOffsetMinutes: 420,
    now: () => t,
  });
  const sessions = new SessionStore({ maxTurns: 5, idleTtlMs: 60_000, now: () => t });
  const translator = new Translator({
    llm,
    profile: opts.profile ?? profile,
    ...(opts.profiles ? { profiles: opts.profiles } : {}),
    budget,
    sessions,
    defaultNameStyle: "thai",
  });
  return { translator, calls, budget, sessions, advance: (ms: number) => (t += ms) };
}

async function collect(it: AsyncGenerator<TranslateUpdate>): Promise<TranslateUpdate[]> {
  const out: TranslateUpdate[] = [];
  for await (const u of it) out.push(u);
  return out;
}

const FULL = ["SPEAKER: Impa\nEN: Hi.\n", "TH: สวัส", "ดี", { usage: { inputTokens: 1000, outputTokens: 50 } }];

describe("Translator with text read elsewhere (OCR)", () => {
  const TH_ONLY = ["SPEAKER: Impa\n", "TH: สวัสดี"];

  it("fills in the English from the request when the model leaves it out", async () => {
    const { translator } = setup(TH_ONLY);
    const out = await collect(translator.translate({ sessionId: "s", text: "Hello there.", speaker: "Impa" }));
    expect(out.at(-1)).toMatchObject({ done: true, speaker: "Impa", en: "Hello there.", th: "สวัสดี" });
  });

  it("keeps the English the model gave if it gave some", async () => {
    const { translator } = setup(["SPEAKER: Impa\nEN: Hello there!\nTH: สวัสดี"]);
    const out = await collect(translator.translate({ sessionId: "s", text: "Hello there." }));
    expect(out.at(-1)!.en).toBe("Hello there!");
  });

  it("tells the model who is speaking when the screen showed the name", async () => {
    const { translator, calls } = setup(TH_ONLY);
    await collect(translator.translate({ sessionId: "s", text: "Hello.", speaker: "Impa" }));
    expect(calls[0]!.userPrompt).toContain("Speaker shown on screen: Impa");
  });

  it("remembers the known English in the conversation, and notices when it repeats", async () => {
    const { translator } = setup(TH_ONLY);
    await collect(translator.translate({ sessionId: "s", text: "Hello there." }));
    const second = await collect(translator.translate({ sessionId: "s", text: "hello  there." }));
    expect(second.at(-1)!.duplicate).toBe(true);
  });
});

describe("Translator game selection", () => {
  const other: GameProfile = { ...profile, title: "Other Game", glossary: [{ term: "Gil", thai: "กิล" }], characters: [] };
  const profiles = { other };

  it("uses the selected game's notes in the prompt", async () => {
    const { translator, calls } = setup(FULL, { profiles });
    await collect(translator.translate({ sessionId: "s", text: "Hi", game: "other" }));
    expect(calls[0]!.systemInstruction).toContain("Other Game");
    expect(calls[0]!.systemInstruction).toContain("Gil");
    expect(calls[0]!.systemInstruction).not.toContain("Korok");
  });

  it("uses the default game when none is named", async () => {
    const { translator, calls } = setup(FULL, { profiles });
    await collect(translator.translate({ sessionId: "s", text: "Hi" }));
    expect(calls[0]!.systemInstruction).toContain("Test Game");
  });

  it("rejects a game it does not know, before calling the model or spending anything", async () => {
    const { translator, calls, budget } = setup(FULL, { profiles });
    await expect(collect(translator.translate({ sessionId: "s", text: "Hi", game: "nope" }))).rejects.toMatchObject({
      code: "bad_request",
    });
    expect(calls).toHaveLength(0);
    expect(budget.snapshot().calls).toBe(0);
  });

  it("warms up the cache for the selected game", async () => {
    const seen: LlmRequest[] = [];
    const big: GameProfile = { ...withReference, title: "Big Game" };
    const { translator } = setup(FULL, {
      profiles: { big },
      warm: async (req) => (seen.push(req), { cached: true }),
    });
    await translator.warmup("big");
    expect(seen[0]!.systemInstruction).toContain("Big Game");
  });
});

describe("Translator.warmup", () => {
  it("asks the model client to build the cache for the dialogue prompt, and bills the write once", async () => {
    const seen: LlmRequest[] = [];
    const { translator, budget } = setup(FULL, {
      profile: withReference,
      warm: async (req) => {
        seen.push(req);
        return { cached: true, writeTokens: 4400 };
      },
    });
    expect(await translator.warmup()).toEqual({ cached: true });
    expect(seen[0]!.cacheSystemInstruction).toBe(true);
    expect(seen[0]!.systemInstruction).toContain("Additional names");
    expect(budget.snapshot().calls).toBe(1);
    expect(budget.snapshot().spentUsd).toBeCloseTo((4400 * 0.3) / 1e6, 10);
  });

  it("does not bill anything when nothing was written", async () => {
    const { translator, budget } = setup(FULL, { profile: withReference, warm: async () => ({ cached: true }) });
    await translator.warmup();
    expect(budget.snapshot().calls).toBe(0);
  });

  it("does nothing for a profile that has no cacheable prompt", async () => {
    let called = false;
    const { translator } = setup(FULL, { warm: async () => ((called = true), { cached: true }) });
    expect(await translator.warmup()).toEqual({ cached: false });
    expect(called).toBe(false);
  });

  it("reports cached:false when the client cannot warm up, or fails (never throws)", async () => {
    const none = setup(FULL, { profile: withReference });
    expect(await none.translator.warmup()).toEqual({ cached: false });
    const boom = setup(FULL, { profile: withReference, warm: async () => Promise.reject(new Error("boom")) });
    expect(await boom.translator.warmup()).toEqual({ cached: false });
  });

  it("skips the cache build when the daily budget is already spent", async () => {
    let called = false;
    const { translator } = setup(FULL, { profile: withReference, dailyBudgetUsd: 0, warm: async () => ((called = true), { cached: true }) });
    expect(await translator.warmup()).toEqual({ cached: false });
    expect(called).toBe(false);
  });
});

describe("Translator.translate", () => {
  it("streams progressively and finishes with a done update", async () => {
    const { translator } = setup(FULL);
    const updates = await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    const last = updates[updates.length - 1]!;
    expect(last.done).toBe(true);
    expect(last.th).toBe("สวัสดี");
    expect(last.en).toBe("Hi.");
    expect(last.speaker).toBe("Impa");
    expect(updates.slice(0, -1).every((u) => !u.done)).toBe(true);
    expect(updates.some((u) => u.th === "สวัส")).toBe(true);
  });

  it("reports token usage and cost in the final update", async () => {
    const { translator } = setup(FULL);
    const updates = await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    const usage = updates[updates.length - 1]!.usage!;
    expect(usage.inputTokens).toBe(1000);
    expect(usage.outputTokens).toBe(50);
    expect(usage.costUsd).toBeCloseTo((1000 * 0.3 + 50 * 2.5) / 1e6, 10);
  });

  it("records the spend in the budget", async () => {
    const { translator, budget } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    expect(budget.snapshot().calls).toBe(1);
    expect(budget.snapshot().spentUsd).toBeGreaterThan(0);
  });

  it("builds the prompt from the game profile and the source text", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hello there" }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.systemInstruction).toContain("Test Game");
    expect(calls[0]!.systemInstruction).toContain("Korok → โคร็อก");
    expect(calls[0]!.userPrompt).toContain("Hello there");
    expect(calls[0]!.image).toBeUndefined();
  });

  it("forwards an image to the model", async () => {
    const { translator, calls } = setup(FULL);
    await collect(
      translator.translate({ sessionId: "s", image: { mimeType: "image/jpeg", dataBase64: "AAAA" } }),
    );
    expect(calls[0]!.image).toEqual({ mimeType: "image/jpeg", dataBase64: "AAAA" });
    expect(calls[0]!.userPrompt.toLowerCase()).toContain("image");
  });

  it("feeds earlier lines of the same session back as context", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    await collect(translator.translate({ sessionId: "s", text: "Next." }));
    expect(calls[1]!.userPrompt).toContain("Recent lines");
    expect(calls[1]!.userPrompt).toContain("Hi.");
    expect(calls[1]!.userPrompt).toContain("สวัสดี");
  });

  it("does not leak context between sessions", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "a", text: "Hi." }));
    await collect(translator.translate({ sessionId: "b", text: "Other." }));
    expect(calls[1]!.userPrompt).not.toContain("Recent lines");
  });

  it("clears the session first when reset is requested", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    await collect(translator.translate({ sessionId: "s", text: "New scene.", reset: true }));
    expect(calls[1]!.userPrompt).not.toContain("Recent lines");
  });

  it("switches proper-noun handling with nameStyle", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi.", nameStyle: "english" }));
    expect(calls[0]!.systemInstruction).not.toContain("Korok → โคร็อก");
  });

  it("treats NO_TEXT as a result without adding it to history, but still charges for it", async () => {
    const { translator, budget, sessions } = setup(["NO_TEXT", { usage: { inputTokens: 500, outputTokens: 3 } }]);
    const updates = await collect(translator.translate({ sessionId: "s", image: { mimeType: "image/jpeg", dataBase64: "AA" } }));
    const last = updates[updates.length - 1]!;
    expect(last.noText).toBe(true);
    expect(last.done).toBe(true);
    expect(sessions.getHistory("s")).toEqual([]);
    expect(budget.snapshot().calls).toBe(1);
  });

  it("falls back to a conservative estimate when the model reports no usage", async () => {
    const { translator } = setup(["SPEAKER: NONE\nEN: Hi.\nTH: สวัสดี"]);
    const updates = await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    const usage = updates[updates.length - 1]!.usage!;
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
  });

  it("screen mode: uses the screen prompt, no dialogue history, and never records history", async () => {
    const { translator, calls, sessions } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi." })); // dialogue: recorded
    await collect(translator.translate({ sessionId: "s", text: "Attack 12", mode: "screen" }));
    expect(calls[1]!.systemInstruction).not.toBe(calls[0]!.systemInstruction);
    expect(calls[1]!.systemInstruction).toContain("SPEAKER: NONE");
    expect(calls[1]!.userPrompt).not.toContain("Recent lines");
    expect(sessions.getHistory("s")).toHaveLength(1);
  });

  it("screen mode: asks for a longer answer at high image detail", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Attack 12", mode: "screen" }));
    expect(calls[0]!.maxOutputTokens).toBeGreaterThanOrEqual(1000);
    expect(calls[0]!.mediaResolution).toBe("high");
  });

  it("dialogue: asks for the cached prompt (with examples) and carries a plain fallback", async () => {
    const { translator, calls } = setup(FULL, { profile: withReference });
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    expect(calls[0]!.cacheSystemInstruction).toBe(true);
    expect(calls[0]!.systemInstruction).toContain("Additional names");
    expect(calls[0]!.fallbackSystemInstruction).toBeDefined();
    expect(calls[0]!.fallbackSystemInstruction).not.toContain("Additional names");
  });

  it("does not ask for caching without examples, in screen mode, or with english names", async () => {
    const plain = setup(FULL);
    await collect(plain.translator.translate({ sessionId: "s", text: "Hi." }));
    expect(plain.calls[0]!.cacheSystemInstruction).toBeFalsy();

    const screen = setup(FULL, { profile: withReference });
    await collect(screen.translator.translate({ sessionId: "s", text: "Attack 5", mode: "screen" }));
    expect(screen.calls[0]!.cacheSystemInstruction).toBeFalsy();
    expect(screen.calls[0]!.systemInstruction).not.toContain("Additional names");

    const eng = setup(FULL, { profile: withReference });
    await collect(eng.translator.translate({ sessionId: "s", text: "Hi.", nameStyle: "english" }));
    expect(eng.calls[0]!.cacheSystemInstruction).toBeFalsy();
  });

  it("flags a box that repeats the previous one (a wasted call) and keeps history clean", async () => {
    const { translator, sessions } = setup(FULL);
    const first = await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    expect(first[first.length - 1]!.duplicate).toBeUndefined();
    const second = await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    expect(second[second.length - 1]!.duplicate).toBe(true);
    expect(sessions.getHistory("s")).toHaveLength(1);
  });

  it("compares boxes ignoring case and spacing", async () => {
    const { translator, sessions } = setup(FULL); // the model answers EN: "Hi."
    sessions.addTurn("s", { en: "  HI.  ", th: "สวัสดี" });
    const updates = await collect(translator.translate({ sessionId: "s", text: "x" }));
    expect(updates[updates.length - 1]!.duplicate).toBe(true);
  });

  it("does not flag a different box, and never flags screen text", async () => {
    const { translator } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    const screen = await collect(translator.translate({ sessionId: "s", text: "Hi.", mode: "screen" }));
    expect(screen[screen.length - 1]!.duplicate).toBeUndefined();
  });

  it("lets a dialogue request choose the image detail, but screen mode always reads at high", async () => {
    const low = setup(FULL);
    await collect(low.translator.translate({ sessionId: "s", text: "Hi.", imageDetail: "low" }));
    expect(low.calls[0]!.mediaResolution).toBe("low");

    const screen = setup(FULL);
    await collect(screen.translator.translate({ sessionId: "s", text: "Hi.", mode: "screen", imageDetail: "low" }));
    expect(screen.calls[0]!.mediaResolution).toBe("high");
  });

  it("dialogue mode leaves output limits to the client defaults", async () => {
    const { translator, calls } = setup(FULL);
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    expect(calls[0]!.maxOutputTokens).toBeUndefined();
    expect(calls[0]!.mediaResolution).toBeUndefined();
  });

  it("rejects a request with neither text nor image", async () => {
    const { translator } = setup(FULL);
    await expect(collect(translator.translate({ sessionId: "s" }))).rejects.toMatchObject({ code: "bad_request" });
  });

  it("refuses without calling the model once the budget is spent", async () => {
    const { translator, calls } = setup(FULL, { dailyBudgetUsd: 0.0001 });
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    const err = await collect(translator.translate({ sessionId: "s", text: "Again." })).catch((e) => e);
    expect(err).toBeInstanceOf(TranslateError);
    expect(err.code).toBe("budget_exceeded");
    expect(calls).toHaveLength(1);
  });

  it("rate limits rapid calls from one session", async () => {
    const { translator, calls } = setup(FULL, { minIntervalMs: 1000 });
    await collect(translator.translate({ sessionId: "s", text: "Hi." }));
    const err = await collect(translator.translate({ sessionId: "s", text: "Again." })).catch((e) => e);
    expect(err.code).toBe("rate_limited");
    expect(err.retryAfterMs).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
  });

  it("wraps model failures and does not charge for them", async () => {
    const { translator, budget } = setup(FULL, { fail: true });
    const err = await collect(translator.translate({ sessionId: "s", text: "Hi." })).catch((e) => e);
    expect(err).toBeInstanceOf(TranslateError);
    expect(err.code).toBe("upstream_error");
    expect(budget.snapshot().calls).toBe(0);
  });
});
