import type { BudgetGuard } from "./budget";
import type { MediaResolutionName } from "./config";
import type { SessionStore } from "./history";
import type { LlmClient, LlmRequest } from "./llm";
import { parseModelOutput, type ParsedOutput } from "./parse";
import { buildSystemPrompts, buildUserPrompt } from "./prompt";
import type { GameProfile, NameStyle, TranslateMode, Usage } from "./types";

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
  /** dialogue (default) or screen (quests / item details: many lines, no history). */
  mode?: TranslateMode;
  /** How closely to read the image in dialogue mode (lower = fewer tokens). Screen mode always uses high. */
  imageDetail?: MediaResolutionName;
  /** The speaker's name when it was already read from the screen (e.g. by OCR). */
  speaker?: string;
  /** Which game's notes to use (a key of `profiles`). Defaults to the translator's main profile. */
  game?: string;
}

/** When the English was handed to us, the model is told not to repeat it: fill it in from the request. */
function knownEnglish(p: ParsedOutput, text: string | undefined): ParsedOutput {
  return text !== undefined && !p.noText && !p.en && (p.th || p.speaker) ? { ...p, en: text } : p;
}

const normalizeBox = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export interface TranslateUpdate extends ParsedOutput {
  done: boolean;
  /** This box has the same source text as the previous one: the call was wasted. */
  duplicate?: boolean;
  usage?: Usage & { costUsd: number };
}

export interface TranslatorDeps {
  llm: LlmClient;
  /** The game used when a request names none. */
  profile: GameProfile;
  /** Other games a request may select by id. */
  profiles?: Record<string, GameProfile>;
  budget: BudgetGuard;
  sessions: SessionStore;
  defaultNameStyle: NameStyle;
}

const IMAGE_TOKEN_GUESS = 1200;

/** Screens hold many small lines: allow a long answer and read the image at high detail. */
const SCREEN_MAX_OUTPUT_TOKENS = 1500;

export class Translator {
  constructor(private readonly deps: TranslatorDeps) {}

  /**
   * Build the dialogue prompt cache ahead of time (the web app calls this on load and when the
   * camera starts), so the first real translation does not pay the ~2-3s it takes to create.
   * Never throws: a failed warm-up just means the first request builds the cache itself.
   */
  async warmup(game?: string): Promise<{ cached: boolean }> {
    const { llm, budget } = this.deps;
    const profile = this.profileFor(game);
    if (!profile) return { cached: false };
    const prompts = buildSystemPrompts(profile, { nameStyle: this.deps.defaultNameStyle, mode: "dialogue" });
    if (!prompts.cacheable || !llm.warm) return { cached: false };
    if (!budget.checkBudgetOnly().ok) return { cached: false };
    try {
      const r = await llm.warm({
        systemInstruction: prompts.system,
        fallbackSystemInstruction: prompts.fallback,
        cacheSystemInstruction: true,
        userPrompt: "",
      });
      // Writing a cache is billed like normal input, once, so the spend counter must see it.
      if (r.writeTokens) budget.record({ inputTokens: 0, outputTokens: 0, cacheWriteTokens: r.writeTokens });
      return { cached: r.cached };
    } catch {
      return { cached: false };
    }
  }

  /**
   * Streams parsed partial results. Pre-flight failures (bad request, rate limit,
   * budget) throw before anything is yielded or sent to the model.
   */
  async *translate(req: TranslateRequest, signal?: AbortSignal): AsyncGenerator<TranslateUpdate> {
    const { llm, budget, sessions } = this.deps;

    if (req.text === undefined && !req.image) {
      throw new TranslateError("bad_request", "Provide `text` or `image`.");
    }
    const profile = this.profileFor(req.game);
    if (!profile) throw new TranslateError("bad_request", `Unknown game "${req.game}".`);
    if (req.reset) sessions.reset(req.sessionId);

    const verdict = budget.check(req.sessionId);
    if (!verdict.ok) {
      const msg = verdict.reason === "budget_exceeded" ? "Daily budget reached." : "Too many requests.";
      throw new TranslateError(verdict.reason, msg, verdict.retryAfterMs);
    }
    budget.markStart(req.sessionId);

    // Screen text (quests, items) is not part of the conversation: no history in, none out.
    const screen = req.mode === "screen";
    const history = screen ? [] : sessions.getHistory(req.sessionId);
    const prompts = buildSystemPrompts(profile, {
      nameStyle: req.nameStyle ?? this.deps.defaultNameStyle,
      mode: req.mode,
    });
    const llmReq: LlmRequest = {
      systemInstruction: prompts.system,
      ...(prompts.cacheable ? { cacheSystemInstruction: true, fallbackSystemInstruction: prompts.fallback } : {}),
      userPrompt: buildUserPrompt({ text: req.text, history, mode: req.mode, speaker: req.speaker }),
      image: req.image,
      ...(screen
        ? { maxOutputTokens: SCREEN_MAX_OUTPUT_TOKENS, mediaResolution: "high" as const }
        : req.imageDetail
          ? { mediaResolution: req.imageDetail }
          : {}),
    };

    let raw = "";
    let reported: Usage | undefined;
    let lastKey = "";
    try {
      for await (const chunk of llm.stream(llmReq, signal)) {
        raw += chunk.text;
        if (chunk.usage) reported = chunk.usage;
        const parsed = knownEnglish(parseModelOutput(raw, { final: false }), req.text);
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

    const final = knownEnglish(parseModelOutput(raw, { final: true }), req.text);
    const usage = reported ?? this.estimateUsage(llmReq, raw);
    const costUsd = budget.record(usage);

    // The same source text as the previous box means the frame detector sent a repeat.
    const previous = history[history.length - 1];
    const duplicate =
      !screen && !final.noText && final.en !== "" && previous !== undefined && normalizeBox(previous.en) === normalizeBox(final.en);

    if (!screen && !final.noText && final.th && !duplicate) {
      sessions.addTurn(req.sessionId, {
        speaker: final.speaker,
        en: final.en || req.text || "",
        th: final.th,
      });
    }
    yield { ...final, done: true, ...(duplicate ? { duplicate: true } : {}), usage: { ...usage, costUsd } };
  }

  private profileFor(game: string | undefined): GameProfile | undefined {
    if (game === undefined) return this.deps.profile;
    return Object.prototype.hasOwnProperty.call(this.deps.profiles ?? {}, game) ? this.deps.profiles![game] : undefined;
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
