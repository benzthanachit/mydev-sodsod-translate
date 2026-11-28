/** An unattended camera keeps the phone hot for nothing: stop it after a stretch with no text. */
export function shouldAutoStop(o: { lastActiveAt: number; now: number; afterMin: number }): boolean {
  return o.afterMin > 0 && o.now - o.lastActiveAt >= o.afterMin * 60_000;
}
