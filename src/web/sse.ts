export interface SseEvent {
  event?: string;
  data: string;
}

/** Incremental Server-Sent-Events parser: feed it network chunks as they arrive. */
export class SseParser {
  private buffer = "";

  push(chunk: string): SseEvent[] {
    this.buffer = (this.buffer + chunk).replace(/\r\n/g, "\n");
    const events: SseEvent[] = [];

    let end: number;
    while ((end = this.buffer.indexOf("\n\n")) !== -1) {
      const block = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 2);

      let event: string | undefined;
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith(":")) continue;
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (data.length === 0) continue;
      events.push(event === undefined ? { data: data.join("\n") } : { event, data: data.join("\n") });
    }
    return events;
  }
}
