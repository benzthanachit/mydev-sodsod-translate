const API = "https://api.cloudflare.com/client/v4";

/** "ocr.home.example.com" -> ["ocr.home.example.com", "home.example.com", "example.com"]: names the zone could have. */
export function zoneCandidates(hostname: string): string[] {
  const labels = hostname.split(".");
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) out.push(labels.slice(i).join("."));
  return out;
}

export interface UpsertOptions {
  /** A Cloudflare API token with "Zone > DNS > Edit" on the domain. */
  token: string;
  hostname: string;
  ip: string;
  fetchImpl?: typeof fetch;
}

interface CfResponse<T> {
  success: boolean;
  result: T;
  errors?: Array<{ message?: string }>;
}

/**
 * Point `hostname` at this Mac's address on the home network. The record is "DNS only": Cloudflare cannot
 * proxy a private address, and does not need to, since only devices on the same Wi-Fi can use it anyway.
 */
export async function upsertARecord(o: UpsertOptions): Promise<"created" | "updated" | "unchanged"> {
  const doFetch = o.fetchImpl ?? fetch;
  const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const res = await doFetch(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${o.token}`, "content-type": "application/json" },
    });
    const body = (await res.json().catch(() => ({}))) as CfResponse<T>;
    if (!res.ok || body.success === false) {
      const why = body.errors?.map((e) => e.message).filter(Boolean).join("; ") || `HTTP ${res.status}`;
      throw new Error(`Cloudflare refused the request (${why}). Check the API token has Zone > DNS > Edit for this domain.`);
    }
    return body.result;
  };

  let zoneId: string | undefined;
  for (const name of zoneCandidates(o.hostname)) {
    const zones = await call<Array<{ id: string }>>(`/zones?name=${encodeURIComponent(name)}`);
    if (zones[0]) {
      zoneId = zones[0].id;
      break;
    }
  }
  if (!zoneId) throw new Error(`No Cloudflare zone found for ${o.hostname}: is the domain in this Cloudflare account?`);

  const existing = await call<Array<{ id: string; content: string }>>(
    `/zones/${zoneId}/dns_records?type=A&name=${encodeURIComponent(o.hostname)}`,
  );
  const record = { type: "A", name: o.hostname, content: o.ip, ttl: 60, proxied: false };
  const current = existing[0];
  if (!current) {
    await call(`/zones/${zoneId}/dns_records`, { method: "POST", body: JSON.stringify(record) });
    return "created";
  }
  if (current.content === o.ip) return "unchanged";
  await call(`/zones/${zoneId}/dns_records/${current.id}`, { method: "PUT", body: JSON.stringify(record) });
  return "updated";
}
