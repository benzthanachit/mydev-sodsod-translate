import { describe, it, expect } from "vitest";
import { EventEmitter } from "node:events";
import { SpawnedOcrEngine, type ChildLike } from "./engine";

/** A stand-in for the Swift helper: records what it is sent and lets the test answer by hand. */
function fakeHelper() {
  const children: Array<{ child: ChildLike; sent: any[]; say: (obj: unknown) => void; saySplit: (text: string) => void; exit: () => void }> = [];
  const files = new Map<string, Buffer>();
  const removed: string[] = [];
  const spawn = (): ChildLike => {
    const out = new EventEmitter();
    const proc = new EventEmitter() as unknown as ChildLike & EventEmitter;
    const sent: any[] = [];
    (proc as any).stdout = out;
    (proc as any).stdin = { write: (s: string) => sent.push(JSON.parse(s)) };
    (proc as any).kill = () => {};
    children.push({
      child: proc,
      sent,
      say: (obj) => out.emit("data", Buffer.from(JSON.stringify(obj) + "\n")),
      saySplit: (text) => {
        out.emit("data", Buffer.from(text.slice(0, 7)));
        out.emit("data", Buffer.from(text.slice(7)));
      },
      exit: () => proc.emit("exit", 1),
    });
    return proc;
  };
  const engine = new SpawnedOcrEngine({
    command: "helper",
    spawn: () => spawn(),
    tmpDir: "/tmp/x",
    writeFile: async (p, data) => void files.set(p, data),
    removeFile: async (p) => void removed.push(p),
    timeoutMs: 80,
  });
  return { engine, children, files, removed };
}

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("SpawnedOcrEngine", () => {
  it("hands the image to the helper as a file, and returns what it read", async () => {
    const h = fakeHelper();
    const p = h.engine.read(Buffer.from("jpeg-bytes"), { upscale: true });
    await tick();
    h.children[0]!.say({ ready: true });
    await tick();
    const req = h.children[0]!.sent[0];
    expect(req).toMatchObject({ upscale: true });
    expect(h.files.get(req.path)?.toString()).toBe("jpeg-bytes");
    h.children[0]!.say({ id: req.id, ms: 51.5, text: "Hello\nthere" });
    expect(await p).toEqual({ text: "Hello\nthere", ms: 51.5 });
    expect(h.removed).toContain(req.path); // temp file cleaned up
  });

  it("starts the helper once and waits for it to say it is ready", async () => {
    const h = fakeHelper();
    const a = h.engine.read(Buffer.from("a"));
    const b = h.engine.read(Buffer.from("b"));
    await tick();
    expect(h.children).toHaveLength(1);
    expect(h.children[0]!.sent).toHaveLength(0); // nothing sent before "ready"
    h.children[0]!.say({ ready: true });
    await tick();
    expect(h.children[0]!.sent).toHaveLength(2);
    h.children[0]!.say({ id: h.children[0]!.sent[0].id, ms: 1, text: "A" });
    h.children[0]!.say({ id: h.children[0]!.sent[1].id, ms: 1, text: "B" });
    expect((await a).text).toBe("A");
    expect((await b).text).toBe("B");
  });

  it("matches answers to requests even when they come back out of order", async () => {
    const h = fakeHelper();
    const a = h.engine.read(Buffer.from("a"));
    const b = h.engine.read(Buffer.from("b"));
    await tick();
    h.children[0]!.say({ ready: true });
    await tick();
    const [r1, r2] = h.children[0]!.sent;
    h.children[0]!.say({ id: r2.id, ms: 1, text: "second" });
    h.children[0]!.say({ id: r1.id, ms: 1, text: "first" });
    expect((await a).text).toBe("first");
    expect((await b).text).toBe("second");
  });

  it("copes with an answer arriving in pieces", async () => {
    const h = fakeHelper();
    const p = h.engine.read(Buffer.from("a"));
    await tick();
    h.children[0]!.say({ ready: true });
    await tick();
    const id = h.children[0]!.sent[0].id;
    h.children[0]!.saySplit(JSON.stringify({ id, ms: 2, text: "whole" }) + "\n");
    expect((await p).text).toBe("whole");
  });

  it("rejects when the helper cannot read the picture", async () => {
    const h = fakeHelper();
    const p = h.engine.read(Buffer.from("a"));
    await tick();
    h.children[0]!.say({ ready: true });
    await tick();
    h.children[0]!.say({ id: h.children[0]!.sent[0].id, error: "could not read image" });
    await expect(p).rejects.toThrow("could not read image");
  });

  it("gives up on a helper that never answers", async () => {
    const h = fakeHelper();
    const p = h.engine.read(Buffer.from("a"));
    await tick();
    h.children[0]!.say({ ready: true });
    await expect(p).rejects.toThrow(/timed out/i);
  });

  it("fails what was in flight if the helper dies, then starts a fresh one for the next picture", async () => {
    const h = fakeHelper();
    const p = h.engine.read(Buffer.from("a"));
    await tick();
    h.children[0]!.say({ ready: true });
    await tick();
    h.children[0]!.exit();
    await expect(p).rejects.toThrow(/stopped/i);

    const next = h.engine.read(Buffer.from("b"));
    await tick();
    expect(h.children).toHaveLength(2);
    h.children[1]!.say({ ready: true });
    await tick();
    h.children[1]!.say({ id: h.children[1]!.sent[0].id, ms: 1, text: "again" });
    expect((await next).text).toBe("again");
  });
});
