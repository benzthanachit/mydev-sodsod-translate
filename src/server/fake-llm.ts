import type { LlmChunk, LlmClient, LlmRequest } from "./llm";

const MARKER = "Translate this source text now:\n";

/**
 * Offline stand-in for Gemini (run the server with FAKE_LLM=1). It speaks the real
 * output protocol, so the whole UI/pipeline can be exercised with no credentials.
 */
export class FakeLlm implements LlmClient {
  constructor(private readonly delayMs = 120) {}

  async *stream(req: LlmRequest, signal?: AbortSignal): AsyncIterable<LlmChunk> {
    const i = req.userPrompt.indexOf(MARKER);
    const en = i >= 0 ? req.userPrompt.slice(i + MARKER.length).trim() : "(demo) The dialogue box text";
    const full = `SPEAKER: Impa\nEN: ${en}\nTH: [ทดลอง] นี่คือคำแปลจำลองของ: ${en}`;

    const size = 8;
    for (let p = 0; p < full.length; p += size) {
      if (signal?.aborted) return;
      if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs / 4));
      yield { text: full.slice(p, p + size) };
    }
    yield {
      text: "",
      usage: {
        inputTokens: Math.ceil((req.systemInstruction.length + req.userPrompt.length) / 4) + (req.image ? 280 : 0),
        outputTokens: Math.ceil(full.length / 2),
      },
    };
  }
}
