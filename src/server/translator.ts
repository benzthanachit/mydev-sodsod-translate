import type { BudgetGuard } from "./budget";
import type { SessionStore } from "./history";
import type { LlmClient, LlmRequest } from "./llm";
import { parseModelOutput, type ParsedOutput } from "./parse";
import { buildSystemInstruction, buildUserPrompt } from "./prompt";
import type { GameProfile, NameStyle, Usage } from "./types";

export type TranslateErrorCode = "bad_request" | "rate_limited" | "budget_exceeded" | "upstream_error";

export class TranslateError extends Error {
  constructor(
    readonly code: TranslateErrorCode,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "TranslateError";
  }
}

export interface TranslateRequest {
  sessionId: string;
  /** Source text if already known (typed / OCR). */
  text?: string;
  /** Otherwise a cropped screenshot of the dialogue box. */
  image?: { mimeType: string; dataBase64: string };
  /** Start a fresh conversation (forget earlier lines). */
  reset?: boolean;
  nameStyle?: NameStyle;
}

export interface TranslateUpdate extends ParsedOutput {
  done: boolean;
  usage?: Usage & { costUsd: number };
}

export interface TranslatorDeps {
  llm: LlmClient;
  profile: GameProfile;
  budget: BudgetGuard;
  sessions: SessionStore;
  defaultNameStyle: NameStyle;
}

const IMAGE_TOKEN_GUESS = 1200;

export class Translator {
  constructor(private readonly deps: TranslatorDeps) {}

  /**
   * Streams parsed partial results. Pre-flight failures (bad request, rate limit,
   * budget) throw before anything is yielded or sent to the model.
   */
  async *translate(req: TranslateRequest, signal?: AbortSignal): AsyncGenerator<TranslateUpdate> {
    const { llm, profile, budget, sessions } = this.deps;

    if (req.text === undefined && !req.image) {
      throw new TranslateError("bad_request", "Provide `text` or `image`.");
    }
    if (req.reset) sessions.reset(req.sessionId);

    const verdict = budget.check(req.sessionId);
    if (!verdict.ok) {
      const msg = verdict.reason === "budget_exceeded" ? "Daily budget reached." : "Too many requests.";
      throw new TranslateError(verdict.reason, msg, verdict.retryAfterMs);
    }
    budget.markStart(req.sessionId);

    const history = sessions.getHistory(req.sessionId);
    const llmReq: LlmRequest = {
      systemInstruction: buildSystemInstruction(profile, {
        nameStyle: req.nameStyle ?? this.deps.defaultNameStyle,
      }),
      userPrompt: buildUserPrompt({ text: req.text, history }),
      image: req.image,
    };

    let raw = "";
    let reported: Usage | undefined;
    let lastKey = "";
    try {
      for await (const chunk of llm.stream(llmReq, signal)) {
        raw += chunk.text;
        if (chunk.usage) reported = chunk.usage;
        const parsed = parseModelOutput(raw, { final: false });
        const key = JSON.stringify(parsed);
        if (key !== lastKey) {
          lastKey = key;
          yield { ...parsed, done: false };
        }
      }
    } catch (err) {
      if (err instanceof TranslateError) throw err;
      throw new TranslateError("upstream_error", err instanceof Error ? err.message : "Model call failed.");
    }

    const final = parseModelOutput(raw, { final: true });
    const usage = reported ?? this.estimateUsage(llmReq, raw);
    const costUsd = budget.record(usage);

    if (!final.noText && final.th) {
      sessions.addTurn(req.sessionId, {
        speaker: final.speaker,
        en: final.en || req.text || "",
        th: final.th,
      });
    }
    yield { ...final, done: true, usage: { ...usage, costUsd } };
  }

  /** Used only when the API reports no usage, so the spend cap never silently fails open. */
  private estimateUsage(req: LlmRequest, output: string): Usage {
    const promptChars = req.systemInstruction.length + req.userPrompt.length;
    return {
      inputTokens: Math.ceil(promptChars / 3) + (req.image ? IMAGE_TOKEN_GUESS : 0),
      outputTokens: Math.max(1, output.length),
    };
  }
}
