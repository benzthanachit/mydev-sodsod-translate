const pad = (n: number) => String(n).padStart(2, "0");

/** Bangkok wall-clock time, so the stamp reads the same on any phone. */
function bangkok(iso: string): string | undefined {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return undefined;
  const d = new Date(t + 7 * 3_600_000);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "v0.3.0 · build 28/11/2026 22:05 · เซิร์ฟเวอร์ #00023" (parts that are unknown are left out). */
export function formatVersion(o: { version: string; builtAt?: string; revision?: string }): string {
  const parts = [`v${o.version}`];
  const built = o.builtAt ? bangkok(o.builtAt) : undefined;
  if (built) parts.push(`build ${built}`);
  const rev = o.revision?.match(/-(\d{3,})-[a-z0-9]+$/)?.[1];
  if (rev) parts.push(`เซิร์ฟเวอร์ #${rev}`);
  return parts.join(" · ");
}

/** The server is newer than the page the phone is showing. */
export function isStale(pageVersion: string, serverVersion: string | undefined): boolean {
  return Boolean(serverVersion) && serverVersion !== pageVersion;
}
