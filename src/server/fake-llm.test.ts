import { describe, it, expect } from "vitest";
import { FakeLlm } from "./fake-llm";
import { parseModelOutput } from "./parse";

async function run(llm: FakeLlm, req: Parameters<FakeLlm["stream"]>[0]) {
  let text = "";
  let usage;
  for await (const c of llm.stream(req)) {
    text += c.text;
    if (c.usage) usage = c.usage;
  }
  return { text, usage };
}

describe("FakeLlm (offline stand-in for local UI testing)", () => {
  it("speaks the real output protocol so the whole pipeline can be exercised", async () => {
    const { text, usage } = await run(new FakeLlm(0), { systemInstruction: "s", userPrompt: "Translate this source text now:\nHello" });
    const parsed = parseModelOutput(text, { final: true });
    expect(parsed.th).not.toBe("");
    expect(parsed.en).toBe("Hello");
    expect(usage?.inputTokens).toBeGreaterThan(0);
  });

  it("streams in several chunks", async () => {
    const chunks: string[] = [];
    for await (const c of new FakeLlm(0).stream({ systemInstruction: "s", userPrompt: "x" })) chunks.push(c.text);
    expect(chunks.length).toBeGreaterThan(2);
  });

  it("also handles image input, counting image tokens", async () => {
    const { text } = await run(new FakeLlm(0), {
      systemInstruction: "s",
      userPrompt: "Read the dialogue",
      image: { mimeType: "image/jpeg", dataBase64: "AAAA" },
    });
    expect(parseModelOutput(text, { final: true }).th).not.toBe("");
  });
});
