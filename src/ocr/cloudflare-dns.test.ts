import { describe, it, expect } from "vitest";
import { upsertARecord, zoneCandidates } from "./cloudflare-dns";

describe("zoneCandidates", () => {
  it("lists the possible zone names, longest first, never a bare top-level domain", () => {
    expect(zoneCandidates("ocr.home.example.com")).toEqual(["ocr.home.example.com", "home.example.com", "example.com"]);
    expect(zoneCandidates("ocr.example.com")).toEqual(["ocr.example.com", "example.com"]);
  });
});

type Call = { method: string; url: string; body?: any };

/** A tiny fake of the parts of Cloudflare's API we use. */
function fakeCloudflare(opts: { zones?: string[]; records?: Array<{ id: string; name: string; type: string; content: string }>; failOn?: string } = {}) {
  const calls: Call[] = [];
  const zones = opts.zones ?? ["example.com"];
  const records = [...(opts.records ?? [])];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: u.pathname + u.search, body });
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer cf-token");
    const ok = (result: unknown) => new Response(JSON.stringify({ success: true, result }));
    if (opts.failOn && u.pathname.includes(opts.failOn)) return new Response(JSON.stringify({ success: false, errors: [{ message: "nope" }] }), { status: 403 });
    if (u.pathname === "/client/v4/zones") {
      const name = u.searchParams.get("name")!;
      return ok(zones.includes(name) ? [{ id: "zone-1", name }] : []);
    }
    if (u.pathname === "/client/v4/zones/zone-1/dns_records" && method === "GET") {
      return ok(records.filter((r) => r.name === u.searchParams.get("name") && r.type === u.searchParams.get("type")));
    }
    if (u.pathname === "/client/v4/zones/zone-1/dns_records" && method === "POST") return ok({ id: "new", ...body });
    if (u.pathname.startsWith("/client/v4/zones/zone-1/dns_records/") && method === "PUT") return ok({ ...body });
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("upsertARecord", () => {
  it("creates the record, pointing at the LAN address and not proxied (Cloudflare cannot proxy a private address)", async () => {
    const f = fakeCloudflare();
    const r = await upsertARecord({ token: "cf-token", hostname: "ocr.example.com", ip: "192.168.1.23", fetchImpl: f.fetchImpl });
    expect(r).toBe("created");
    const post = f.calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({ type: "A", name: "ocr.example.com", content: "192.168.1.23", proxied: false });
  });

  it("changes nothing when the record already points there", async () => {
    const f = fakeCloudflare({ records: [{ id: "r1", name: "ocr.example.com", type: "A", content: "192.168.1.23" }] });
    expect(await upsertARecord({ token: "cf-token", hostname: "ocr.example.com", ip: "192.168.1.23", fetchImpl: f.fetchImpl })).toBe("unchanged");
    expect(f.calls.some((c) => c.method === "POST" || c.method === "PUT")).toBe(false);
  });

  it("updates the record when the Mac got a different address", async () => {
    const f = fakeCloudflare({ records: [{ id: "r1", name: "ocr.example.com", type: "A", content: "192.168.1.50" }] });
    expect(await upsertARecord({ token: "cf-token", hostname: "ocr.example.com", ip: "192.168.1.23", fetchImpl: f.fetchImpl })).toBe("updated");
    const put = f.calls.find((c) => c.method === "PUT")!;
    expect(put.url).toContain("/dns_records/r1");
    expect(put.body).toMatchObject({ content: "192.168.1.23", proxied: false });
  });

  it("finds the zone even when the name is a subdomain of a subdomain", async () => {
    const f = fakeCloudflare({ zones: ["example.com"] });
    expect(await upsertARecord({ token: "cf-token", hostname: "ocr.home.example.com", ip: "10.0.0.2", fetchImpl: f.fetchImpl })).toBe("created");
  });

  it("explains when the domain is not in this Cloudflare account", async () => {
    const f = fakeCloudflare({ zones: [] });
    await expect(upsertARecord({ token: "cf-token", hostname: "ocr.example.com", ip: "10.0.0.2", fetchImpl: f.fetchImpl })).rejects.toThrow(/zone/i);
  });

  it("explains when Cloudflare refuses (e.g. a token without DNS edit rights)", async () => {
    const f = fakeCloudflare({ failOn: "/dns_records" });
    await expect(upsertARecord({ token: "cf-token", hostname: "ocr.example.com", ip: "10.0.0.2", fetchImpl: f.fetchImpl })).rejects.toThrow(/Cloudflare/);
  });
});
