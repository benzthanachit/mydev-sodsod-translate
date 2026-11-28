import type { BudgetGuard } from "../budget";
import type { LlmClient, LlmRequest } from "../llm";
import { parseModelOutput } from "../parse";
import { buildSystemPrompts, buildUserPrompt } from "../prompt";
import { buildCompactPrompt } from "../prompt-compact";
import type { GameProfile, NameStyle, TranslateMode } from "../types";
import { EVAL_CASES, type EvalCase } from "./cases";
import { checkOutput, type Violation } from "./check";
import { JUDGE_SYSTEM, buildJudgePrompt, parseJudgeResult, type JudgeResult } from "./judge";

export type EvalVariant = "full" | "compact";

export type EvalErrorCode = "unknown_case" | "budget_exceeded" | "upstream_error";

export class EvalError extends Error {
  constructor(
    readonly code: EvalErrorCode,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "EvalError";
  }
}

export interface PackItem {
  id: string;
  label: string;
  mode: TranslateMode;
  speaker?: string;
  source: string;
  /** Everything the on-device model needs, in one block, ready to paste. */
  prompt: string;
}

export interface ScoreInput {
  caseId: string;
  variant: EvalVariant;
  /** What the model under test answered (plain Thai, or the full SPEAKER/EN/TH protocol). */
  output: string;
  /** Set false to skip the (paid) judge call. */
  judge?: boolean;
}

export interface Baseline {
  th: string;
  speaker?: string;
  raw: string;
}

export interface ScoreResult {
  caseId: string;
  variant: EvalVariant;
  parsed: { speaker?: string; en: string; th: string };
  violations: Violation[];
  baseline: Baseline;
  judge?: JudgeResult;
  judgeError?: string;
  /** What this call cost on the Gemini API (the baseline counts once per case). */
  costUsd: number;
}

export interface EvalDeps {
  llm: LlmClient;
  profile: GameProfile;
  budget: BudgetGuard;
  nameStyle: NameStyle;
  cases?: EvalCase[];
  rand?: () => number;
}

const SCREEN_MAX_OUTPUT_TOKENS = 1500;
const JUDGE_MAX_OUTPUT_TOKENS = 400;

/**
 * Backs the on-phone test sheet: hands out prompts for an on-device model, then scores what the
 * model answered against hard rules and against Gemini's answer to the very same prompt.
 */
export class EvalService {
  private readonly cases: EvalCase[];
  private readonly rand: () => number;
  private readonly baselines = new Map<string, Promise<Baseline>>();

  constructor(private readonly deps: EvalDeps) {
    this.cases = deps.cases ?? EVAL_CASES;
    this.rand = deps.rand ?? Math.random;
  }

  pack(variant: EvalVariant): PackItem[] {
    const { profile, nameStyle } = this.deps;
    return this.cases.map((c) => {
      let prompt: string;
      if (variant === "compact") {
        const p = buildCompactPrompt(profile, {
          mode: c.mode,
          nameStyle,
          text: c.source,
          speaker: c.speaker,
          history: c.history ?? [],
        });
        prompt = `${p.system}\n\n---\n\n${p.user}`;
      } else {
        const req = this.fullRequest(c);
        // The pasted prompt is the plain one: the cached examples would roughly double its size,
        // which matters on a phone, and they are Gemini-side cost tricks rather than the task.
        const system = req.fallbackSystemInstruction ?? req.systemInstruction;
        prompt = `${system}\n\n---\n\n${req.userPrompt}`;
      }
      return { id: c.id, label: c.label, mode: c.mode, speaker: c.speaker, source: c.source, prompt };
    });
  }

  async score(input: ScoreInput): Promise<ScoreResult> {
    const c = this.cases.find((x) => x.id === input.caseId);
    if (!c) throw new EvalError("unknown_case", `Unknown case: ${input.caseId}`);

    const parsed = parseModelOutput(input.output, { final: true });
    const violations = checkOutput(c, parsed, this.deps.profile, this.deps.nameStyle);

    let costUsd = 0;
    const baseline = await this.baseline(c, (cost) => (costUsd += cost));

    let judge: JudgeResult | undefined;
    let judgeError: string | undefined;
    if (input.judge !== false && parsed.th.trim() !== "") {
      const flip = this.rand() < 0.5;
      try {
        const res = await this.run({
          systemInstruction: JUDGE_SYSTEM,
          userPrompt: buildJudgePrompt({
            c,
            profile: this.deps.profile,
            first: flip ? baseline.th : parsed.th,
            second: flip ? parsed.th : baseline.th,
          }),
          maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
        });
        costUsd += res.costUsd;
        judge = parseJudgeResult(res.text, flip);
        if (!judge) judgeError = "The judge returned an unreadable answer.";
      } catch (err) {
        judgeError = err instanceof Error ? err.message : "The judge failed.";
      }
    }

    return {
      caseId: c.id,
      variant: input.variant,
      parsed: { speaker: parsed.speaker, en: parsed.en, th: parsed.th },
      violations,
      baseline,
      judge,
      judgeError,
      costUsd,
    };
  }

  /** The request the real app would send for this case: Gemini's answer to it is the yardstick. */
  private fullRequest(c: EvalCase): LlmRequest {
    const { profile, nameStyle } = this.deps;
    const prompts = buildSystemPrompts(profile, { nameStyle, mode: c.mode });
    return {
      systemInstruction: prompts.system,
      ...(prompts.cacheable ? { cacheSystemInstruction: true, fallbackSystemInstruction: prompts.fallback } : {}),
      userPrompt: buildUserPrompt({
        text: c.source,
        history: c.history ?? [],
        mode: c.mode,
        speaker: c.speaker,
      }),
      ...(c.mode === "screen" ? { maxOutputTokens: SCREEN_MAX_OUTPUT_TOKENS } : {}),
    };
  }

  private baseline(c: EvalCase, onCost: (usd: number) => void): Promise<Baseline> {
    let p = this.baselines.get(c.id);
    if (!p) {
      p = this.run(this.fullRequest(c)).then((res) => {
        onCost(res.costUsd); // only the call that actually paid for it reports the cost
        const parsed = parseModelOutput(res.text, { final: true });
        return { th: parsed.th, speaker: parsed.speaker, raw: res.text };
      });
      this.baselines.set(c.id, p);
      p.catch(() => this.baselines.delete(c.id)); // do not cache failures
    }
    return p;
  }

  private async run(req: LlmRequest): Promise<{ text: string; costUsd: number }> {
    const { llm, budget } = this.deps;
    const gate = budget.checkBudgetOnly();
    if (!gate.ok) throw new EvalError("budget_exceeded", "Daily budget reached.", gate.retryAfterMs);

    let text = "";
    let usage;
    try {
      for await (const chunk of llm.stream(req)) {
        text += chunk.text;
        if (chunk.usage) usage = chunk.usage;
      }
    } catch (err) {
      throw new EvalError("upstream_error", err instanceof Error ? err.message : "Model call failed.");
    }

    const used = usage ?? {
      inputTokens: Math.ceil((req.systemInstruction.length + req.userPrompt.length) / 3),
      outputTokens: Math.max(1, text.length),
    };
    return { text, costUsd: budget.record(used) };
  }
}
