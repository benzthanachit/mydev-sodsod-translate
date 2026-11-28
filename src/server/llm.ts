import type { MediaResolutionName } from "./config";
import type { Usage } from "./types";

export interface LlmRequest {
  systemInstruction: string;
  userPrompt: string;
  image?: { mimeType: string; dataBase64: string };
  /** Per-request overrides of the client defaults (e.g. long, small-print screens). */
  maxOutputTokens?: number;
  mediaResolution?: MediaResolutionName;
}

export interface LlmChunk {
  text: string;
  /** Usually only present on the last chunk. */
  usage?: Usage;
}

/** Minimal model interface, so the translator can be tested without the network. */
export interface LlmClient {
  stream(req: LlmRequest, signal?: AbortSignal): AsyncIterable<LlmChunk>;
}
