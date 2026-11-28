import { JUDGE_SYSTEM } from "./eval/judge";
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
    const full =
      req.systemInstruction === JUDGE_SYSTEM
        ? '{"A":{"accuracy":3,"fluency":4,"voice":3,"glossary":4},"B":{"accuracy":5,"fluency":5,"voice":4,"glossary":5},"comment":"(demo) B reads more naturally."}'
        : `SPEAKER: Impa\nEN: ${en}\nTH: [ทดลอง] นี่คือคำแปลจำลองของ: ${en}`;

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
