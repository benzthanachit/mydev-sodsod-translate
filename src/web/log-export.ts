export interface LogEntry {
  /** Pre-formatted time, e.g. "20:01". */
  at: string;
  speaker?: string;
  th: string;
  en: string;
  mode: "dialogue" | "screen";
}

const INDENT = "    ";

/** Plain text of the conversation, oldest first, to paste into notes. */
export function formatLog(entries: LogEntry[], opts: { english?: boolean } = {}): string {
  const english = opts.english ?? true;
  return entries
    .map((e) => {
      const who = e.mode === "screen" ? "[ภารกิจ/ไอเทม] " : e.speaker ? `${e.speaker}: ` : "";
      const [first = "", ...rest] = e.th.split("\n");
      const lines = [`[${e.at}] ${who}${first}`, ...rest.map((l) => INDENT + l)];
      if (english && e.en) lines.push(...e.en.split("\n").map((l) => INDENT + l));
      return lines.join("\n");
    })
    .join("\n\n");
}
