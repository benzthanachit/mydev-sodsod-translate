import { createHash } from "node:crypto";

/**
 * One client per API key, so each person's prompt cache is reused across their requests.
 * Keys are only ever held as map keys in memory (hashed), never logged or written anywhere.
 */
export class LlmPool<T> {
  private readonly clients = new Map<string, T>();

  constructor(
    private readonly create: (key: string) => T,
    private readonly max = 20,
  ) {}

  get(key: string): T {
    const id = createHash("sha256").update(key).digest("hex");
    const hit = this.clients.get(id);
    if (hit) {
      this.clients.delete(id); // re-insert so the most recently used sits last
      this.clients.set(id, hit);
      return hit;
    }
    const made = this.create(key);
    this.clients.set(id, made);
    if (this.clients.size > this.max) this.clients.delete(this.clients.keys().next().value!);
    return made;
  }

  ids(): IterableIterator<string> {
    return this.clients.keys();
  }
}
