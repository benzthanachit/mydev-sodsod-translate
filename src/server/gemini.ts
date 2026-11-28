import {
  GoogleGenAI,
  MediaResolution,
  ThinkingLevel,
  type Content,
  type CreateCachedContentConfig,
  type GenerateContentConfig,
  type HttpOptions,
  type ThinkingConfig,
} from "@google/genai";
import type { AuthConfig, MediaResolutionName } from "./config";
import type { LlmChunk, LlmClient, LlmRequest } from "./llm";
import { SystemPromptCache, type CacheApi, type CacheHandle } from "./prompt-cache";
import type { Usage } from "./types";

/** Gemini 2.5 models are told "no thinking" by budget; newer ones by level. */
export function thinkingConfigFor(model: string): ThinkingConfig {
  const name = model.split("/").pop() ?? model;
  return /^gemini-2\.5/.test(name) ? { thinkingBudget: 0 } : { thinkingLevel: ThinkingLevel.MINIMAL };
}

export function mediaResolutionFor(name: MediaResolutionName): MediaResolution {
  switch (name) {
    case "low":
      return MediaResolution.MEDIA_RESOLUTION_LOW;
    case "high":
      return MediaResolution.MEDIA_RESOLUTION_HIGH;
    default:
      return MediaResolution.MEDIA_RESOLUTION_MEDIUM;
  }
}

interface UsageMetadataLike {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  cachedContentTokenCount?: number;
}

/** Thinking tokens are billed as output, so they count towards outputTokens. */
export function usageFrom(meta: UsageMetadataLike | undefined): Usage | undefined {
  if (!meta) return undefined;
  const usage: Usage = {
    inputTokens: meta.promptTokenCount ?? 0,
    outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
  };
  if (meta.cachedContentTokenCount) usage.cachedTokens = meta.cachedContentTokenCount;
  return usage;
}

/**
 * The SDK defaults to 5 attempts with exponential backoff up to 60s on 429/5xx, which turned a
 * momentary Vertex "resource exhausted" into a 16-47s stall in testing. For a live subtitle it is
 * better to retry once quickly and then fail: the next stable frame will simply try again.
 */
export function realtimeHttpOptions(): HttpOptions {
  return {
    timeout: 10_000,
    retryOptions: { attempts: 2, initialDelay: 0.3, maxDelay: 1, httpStatusCodes: [408, 429, 500, 502, 503, 504] },
  };
}

/** A request may override the client's default output cap and image detail. */
export function requestSettings(
  req: LlmRequest,
  defaults: { maxOutputTokens: number; mediaResolution: MediaResolutionName },
): { maxOutputTokens: number; mediaResolution: MediaResolutionName } {
  return {
    maxOutputTokens: req.maxOutputTokens ?? defaults.maxOutputTokens,
    mediaResolution: req.mediaResolution ?? defaults.mediaResolution,
  };
}

export function buildContents(req: LlmRequest): Content[] {
  const parts: NonNullable<Content["parts"]> = [];
  // Image first, then the instruction: the order Google recommends for vision prompts.
  if (req.image) parts.push({ inlineData: { mimeType: req.image.mimeType, data: req.image.dataBase64 } });
  parts.push({ text: req.userPrompt });
  return [{ role: "user", parts }];
}

export interface GenerateConfigInput {
  model: string;
  /** Inline system instruction. Not allowed together with a cache (the cache already holds it). */
  system?: string;
  cachedContent?: string;
  settings: { maxOutputTokens: number; mediaResolution: MediaResolutionName };
  signal?: AbortSignal;
}

export function buildGenerateConfig(input: GenerateConfigInput): GenerateContentConfig {
  return {
    temperature: 0.3,
    maxOutputTokens: input.settings.maxOutputTokens,
    thinkingConfig: thinkingConfigFor(input.model),
    mediaResolution: mediaResolutionFor(input.settings.mediaResolution),
    abortSignal: input.signal,
    ...(input.cachedContent
      ? { cachedContent: input.cachedContent }
      : input.system !== undefined
        ? { systemInstruction: input.system }
        : {}),
  };
}

/** The provider says the cache we pointed at is gone (expired, or deleted). */
export function isCacheMissError(err: unknown): boolean {
  return err instanceof Error && /cache(d)?[ _-]?content/i.test(err.message);
}

/** The slice of the SDK this client uses, so tests can substitute a fake. */
export interface AiLike {
  models: {
    generateContentStream(params: {
      model: string;
      contents: Content[];
      config?: GenerateContentConfig;
    }): Promise<AsyncIterable<{ text?: string; usageMetadata?: UsageMetadataLike }>>;
  };
  caches: {
    create(params: {
      model: string;
      config?: CreateCachedContentConfig;
    }): Promise<{ name?: string; usageMetadata?: { totalTokenCount?: number } }>;
  };
}

export interface GeminiLlmOptions {
  model: string;
  auth: AuthConfig;
  mediaResolution: MediaResolutionName;
  /** Hard cap on output so a runaway answer cannot burn money. */
  maxOutputTokens?: number;
  cache?: { enabled: boolean; ttlSeconds: number };
  /** Called with the tokens written whenever a cache is renewed in the background (no request to bill). */
  onCacheWrite?: (tokens: number) => void;
}

/** A tiny fixed opening, so the cached block is a valid conversation prefix. */
const CACHE_PRIMER: Content[] = [
  { role: "user", parts: [{ text: "The game, glossary, rules and examples are in the system instruction." }] },
  { role: "model", parts: [{ text: "Understood." }] },
];

export class GeminiLlm implements LlmClient {
  private readonly ai: AiLike;
  private readonly cache?: SystemPromptCache;

  constructor(
    private readonly opts: GeminiLlmOptions,
    deps: { ai?: AiLike; now?: () => number } = {},
  ) {
    this.ai = deps.ai ?? GeminiLlm.createAi(opts.auth);
    if (opts.cache?.enabled) {
      const ttl = opts.cache.ttlSeconds;
      this.cache = new SystemPromptCache(this.cacheApi(), {
        ttlSeconds: ttl,
        refreshBeforeMs: Math.min(120_000, Math.floor(ttl * 200)), // 20% of the lifetime, at most 2 min
        minServeMs: Math.min(10_000, Math.floor(ttl * 50)), // never hand out a cache with <10s (or <5%) left
        failureCooldownMs: 60_000,
        now: deps.now,
        onBackgroundCreate: (tokens) => {
          if (tokens) opts.onCacheWrite?.(tokens);
        },
      });
    }
  }

  /** Wait for any background cache renewal to finish (tests, orderly shutdown). */
  async settle(): Promise<void> {
    await this.cache?.whenIdle();
  }

  private static createAi(auth: AuthConfig): AiLike {
    if (auth.kind === "apiKey") {
      return new GoogleGenAI({ apiKey: auth.apiKey, httpOptions: realtimeHttpOptions() });
    }
    if (!auth.project) {
      throw new Error("Vertex AI needs GOOGLE_CLOUD_PROJECT (or set GEMINI_API_KEY instead).");
    }
    return new GoogleGenAI({
      vertexai: true,
      project: auth.project,
      location: auth.location,
      httpOptions: realtimeHttpOptions(),
    });
  }

  private cacheApi(): CacheApi {
    return {
      create: async ({ model, systemInstruction, ttlSeconds }) => {
        const made = await this.ai.caches.create({
          model,
          config: { displayName: "sodsod-system-prompt", ttl: `${ttlSeconds}s`, systemInstruction, contents: CACHE_PRIMER },
        });
        if (!made.name) throw new Error("Cache creation returned no name.");
        return { name: made.name, totalTokens: made.usageMetadata?.totalTokenCount };
      },
    };
  }

  /** Build the cache now, so the first real request does not wait for it (it adds ~2-3s). */
  async warm(req: LlmRequest): Promise<{ cached: boolean; writeTokens?: number }> {
    if (!req.cacheSystemInstruction || !this.cache) return { cached: false };
    const handle = await this.cache.get(this.opts.model, req.systemInstruction);
    if (!handle) return { cached: false };
    return handle.created && handle.tokens ? { cached: true, writeTokens: handle.tokens } : { cached: true };
  }

  async *stream(req: LlmRequest, signal?: AbortSignal): AsyncIterable<LlmChunk> {
    const settings = requestSettings(req, {
      maxOutputTokens: this.opts.maxOutputTokens ?? 600,
      mediaResolution: this.opts.mediaResolution,
    });
    // A cacheable request carries two prompts: the big one (cached) and the plain fallback.
    const plain = req.fallbackSystemInstruction ?? req.systemInstruction;
    const inline = req.cacheSystemInstruction ? plain : req.systemInstruction;

    let handle: CacheHandle | undefined;
    if (req.cacheSystemInstruction && this.cache) handle = await this.cache.get(this.opts.model, req.systemInstruction);

    let started = false;
    try {
      const source = handle ? { cachedContent: handle.name } : { system: inline };
      for await (const chunk of this.generate(req, settings, signal, source, handle?.created ? handle.tokens : undefined)) {
        started = true;
        yield chunk;
      }
    } catch (err) {
      // The cache vanished between creation and use: drop it and answer once without it.
      if (handle && !started && isCacheMissError(err)) {
        this.cache?.invalidate(handle.name);
        yield* this.generate(req, settings, signal, { system: plain });
        return;
      }
      throw err;
    }
  }

  private async *generate(
    req: LlmRequest,
    settings: { maxOutputTokens: number; mediaResolution: MediaResolutionName },
    signal: AbortSignal | undefined,
    source: { system?: string; cachedContent?: string },
    cacheWriteTokens?: number,
  ): AsyncGenerator<LlmChunk> {
    const response = await this.ai.models.generateContentStream({
      model: this.opts.model,
      contents: buildContents(req),
      config: buildGenerateConfig({ model: this.opts.model, ...source, settings, signal }),
    });

    for await (const chunk of response) {
      const usage = usageFrom(chunk.usageMetadata);
      // The one-off cost of writing a new cache is billed to the call that created it.
      if (usage && cacheWriteTokens) usage.cacheWriteTokens = cacheWriteTokens;
      yield { text: chunk.text ?? "", usage };
    }
  }
}
