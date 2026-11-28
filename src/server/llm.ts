import type { Usage } from "./types";

export interface LlmRequest {
  systemInstruction: string;
  userPrompt: string;
  image?: { mimeType: string; dataBase64: string };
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
