/**
 * The Mac may be reachable several ways: a fast one that only works on the home Wi-Fi, and a slower
 * tunnel that works anywhere. Ask them all at once and use the quickest that answers.
 */
export async function pickFastest(
  urls: string[],
  probe: (url: string) => Promise<number>,
  opts: { timeoutMs?: number } = {},
): Promise<string | undefined> {
  const timeoutMs = opts.timeoutMs ?? 1500;
  const timed = urls.map(async (url, order) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ms = await Promise.race([
        probe(url),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("probe timed out")), timeoutMs);
        }),
      ]);
      return { url, ms, order };
    } catch {
      return undefined;
    } finally {
      if (timer) clearTimeout(timer);
    }
  });
  const answered = (await Promise.all(timed)).filter((r): r is { url: string; ms: number; order: number } => r !== undefined);
  answered.sort((a, b) => a.ms - b.ms || a.order - b.order);
  return answered[0]?.url;
}
