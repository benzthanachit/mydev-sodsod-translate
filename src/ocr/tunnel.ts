const QUICK_TUNNEL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

/** cloudflared prints the address of a "quick tunnel" in its log; pick it out. */
export function parseTunnelUrl(line: string): string | undefined {
  const m = line.match(QUICK_TUNNEL);
  if (!m || m[0] === "https://api.trycloudflare.com") return undefined;
  return m[0];
}

export interface RegisterOptions {
  serverUrl: string;
  agentToken: string;
  /** Every address this Mac can be reached at, best first (home Wi-Fi address, tunnel...). */
  publicUrls: string[];
  fetchImpl?: typeof fetch;
}

/** Tell the server where this Mac can be reached. Returns false (never throws) so a loop can retry. */
export async function registerWithServer(o: RegisterOptions): Promise<boolean> {
  if (o.publicUrls.length === 0) return false;
  try {
    const res = await (o.fetchImpl ?? fetch)(`${o.serverUrl.replace(/\/+$/, "")}/api/agent/register`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-agent-token": o.agentToken },
      body: JSON.stringify({ urls: o.publicUrls }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
