import type { MediaResolutionName } from "./config";
import type { Usage } from "./types";

export interface LlmRequest {
  systemInstruction: string;
  userPrompt: string;
  image?: { mimeType: string; dataBase64: string };
  /** Per-request overrides of the client defaults (e.g. long, small-print screens). */
  maxOutputTokens?: number;
  mediaResolution?: MediaResolutionName;
  /**
   * Ask the client to serve `systemInstruction` from a provider-side cache (cached tokens cost
   * ~10%). If caching is unavailable the client sends `fallbackSystemInstruction` instead.
   */
  cacheSystemInstruction?: boolean;
  fallbackSystemInstruction?: string;
}

export interface LlmChunk {
  text: string;
  /** Usually only present on the last chunk. */
  usage?: Usage;
}

/** Minimal model interface, so the translator can be tested without the network. */
export interface LlmClient {
  stream(req: LlmRequest, signal?: AbortSignal): AsyncIterable<LlmChunk>;
  /**
   * Get ready for requests like `req` without generating anything (e.g. build the prompt cache),
   * so the first real request is not slower. `writeTokens` is what was newly written to a cache.
   */
  warm?(req: LlmRequest): Promise<{ cached: boolean; writeTokens?: number }>;
}
