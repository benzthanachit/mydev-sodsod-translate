import {
  GoogleGenAI,
  MediaResolution,
  ThinkingLevel,
  type Content,
  type HttpOptions,
  type ThinkingConfig,
} from "@google/genai";
import type { AuthConfig, MediaResolutionName } from "./config";
import type { LlmChunk, LlmClient, LlmRequest } from "./llm";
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
}

/** Thinking tokens are billed as output, so they count towards outputTokens. */
export function usageFrom(meta: UsageMetadataLike | undefined): Usage | undefined {
  if (!meta) return undefined;
  return {
    inputTokens: meta.promptTokenCount ?? 0,
    outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
  };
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

export interface GeminiLlmOptions {
  model: string;
  auth: AuthConfig;
  mediaResolution: MediaResolutionName;
  /** Hard cap on output so a runaway answer cannot burn money. */
  maxOutputTokens?: number;
}

export class GeminiLlm implements LlmClient {
  private readonly ai: GoogleGenAI;

  constructor(private readonly opts: GeminiLlmOptions) {
    const { auth } = opts;
    if (auth.kind === "apiKey") {
      this.ai = new GoogleGenAI({ apiKey: auth.apiKey, httpOptions: realtimeHttpOptions() });
    } else {
      if (!auth.project) {
        throw new Error("Vertex AI needs GOOGLE_CLOUD_PROJECT (or set GEMINI_API_KEY instead).");
      }
      this.ai = new GoogleGenAI({
        vertexai: true,
        project: auth.project,
        location: auth.location,
        httpOptions: realtimeHttpOptions(),
      });
    }
  }

  async *stream(req: LlmRequest, signal?: AbortSignal): AsyncIterable<LlmChunk> {
    const settings = requestSettings(req, {
      maxOutputTokens: this.opts.maxOutputTokens ?? 600,
      mediaResolution: this.opts.mediaResolution,
    });
    const response = await this.ai.models.generateContentStream({
      model: this.opts.model,
      contents: buildContents(req),
      config: {
        systemInstruction: req.systemInstruction,
        temperature: 0.3,
        maxOutputTokens: settings.maxOutputTokens,
        thinkingConfig: thinkingConfigFor(this.opts.model),
        mediaResolution: mediaResolutionFor(settings.mediaResolution),
        abortSignal: signal,
      },
    });

    for await (const chunk of response) {
      yield { text: chunk.text ?? "", usage: usageFrom(chunk.usageMetadata) };
    }
  }
}
