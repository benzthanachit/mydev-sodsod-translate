import { spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface OcrResult {
  text: string;
  ms: number;
}

export interface OcrEngine {
  name: string;
  read(image: Buffer, opts?: { upscale?: boolean }): Promise<OcrResult>;
}

/** Just what this class uses of a child process, so tests can stand in for the Swift helper. */
export interface ChildLike {
  stdin: { write(chunk: string): unknown };
  stdout: { on(event: "data", cb: (chunk: Buffer) => void): unknown };
  on(event: "exit" | "error", cb: (arg?: unknown) => void): unknown;
  kill(): unknown;
}

export interface SpawnedOcrEngineOptions {
  /** Path of the compiled helper (tools/ocr/bin/ocr-helper). */
  command: string;
  spawn?: (command: string) => ChildLike;
  tmpDir?: string;
  writeFile?: (path: string, data: Buffer) => Promise<void>;
  removeFile?: (path: string) => Promise<void>;
  /** A picture taking longer than this is a stuck helper. */
  timeoutMs?: number;
}

interface Pending {
  resolve(r: OcrResult): void;
  reject(e: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Talks to the Swift helper over stdin/stdout (one JSON object per line). The helper stays running so
 * Apple's text-recognition model stays warm; it is restarted on demand if it ever dies.
 */
export class SpawnedOcrEngine implements OcrEngine {
  readonly name = "apple-vision";
  private child?: ChildLike;
  private ready?: Promise<void>;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly o: Required<Omit<SpawnedOcrEngineOptions, "spawn">> & { spawn: (command: string) => ChildLike };

  constructor(opts: SpawnedOcrEngineOptions) {
    this.o = {
      spawn: opts.spawn ?? ((cmd) => nodeSpawn(cmd, [], { stdio: ["pipe", "pipe", "inherit"] }) as unknown as ChildLike),
      tmpDir: opts.tmpDir ?? tmpdir(),
      writeFile: opts.writeFile ?? ((p, d) => writeFile(p, d)),
      removeFile: opts.removeFile ?? ((p) => unlink(p).catch(() => {})),
      timeoutMs: opts.timeoutMs ?? 5000,
      command: opts.command,
    };
  }

  /** Start the helper now (so the first real picture does not wait for it). */
  start(): Promise<void> {
    if (this.ready) return this.ready;
    const child = this.o.spawn(this.o.command);
    this.child = child;
    let buffer = "";
    this.ready = new Promise<void>((resolveReady, rejectReady) => {
      child.stdout.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) this.onLine(line, resolveReady);
        }
      });
      const died = () => {
        if (this.child === child) {
          this.child = undefined;
          this.ready = undefined;
        }
        rejectReady(new Error("OCR helper stopped"));
        for (const [id, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject(new Error("OCR helper stopped"));
          this.pending.delete(id);
        }
      };
      child.on("exit", died);
      child.on("error", died);
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  private onLine(line: string, markReady: () => void): void {
    let msg: { ready?: boolean; id?: number; ms?: number; text?: string; error?: string };
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.ready) return markReady();
    if (msg.id === undefined) return;
    const p = this.pending.get(msg.id);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error));
    else p.resolve({ text: msg.text ?? "", ms: msg.ms ?? 0 });
  }

  async read(image: Buffer, opts: { upscale?: boolean } = {}): Promise<OcrResult> {
    await this.start();
    const child = this.child;
    if (!child) throw new Error("OCR helper stopped");
    const id = this.nextId++;
    const path = join(this.o.tmpDir, `ocr-${randomUUID()}.img`);
    await this.o.writeFile(path, image);
    try {
      return await new Promise<OcrResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error("OCR timed out"));
        }, this.o.timeoutMs);
        this.pending.set(id, { resolve, reject, timer });
        child.stdin.write(JSON.stringify({ id, path, upscale: opts.upscale ?? true }) + "\n");
      });
    } finally {
      await this.o.removeFile(path);
    }
  }

  stop(): void {
    this.child?.kill();
  }
}
