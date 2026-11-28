import { describe, it, expect } from "vitest";
import { X509Certificate } from "node:crypto";
import { certDaysLeft, ensureCertificate, legoArgs } from "./certs";
import { FIXTURE_CERT_PEM } from "./fixture-cert";

const validTo = Date.parse(new X509Certificate(FIXTURE_CERT_PEM).validTo);
const DAY = 86_400_000;

describe("certDaysLeft", () => {
  it("counts the whole days until the certificate expires", () => {
    expect(certDaysLeft(FIXTURE_CERT_PEM, validTo - 10 * DAY - 1000)).toBe(10);
    expect(certDaysLeft(FIXTURE_CERT_PEM, validTo - 1000)).toBe(0);
  });

  it("is negative once expired", () => {
    expect(certDaysLeft(FIXTURE_CERT_PEM, validTo + 3 * DAY)).toBeLessThan(0);
  });
});

describe("legoArgs", () => {
  it("asks Let's Encrypt for a certificate using a DNS challenge on Cloudflare", () => {
    const a = legoArgs({ action: "run", domain: "ocr.example.com", email: "me@example.com", dir: "/tmp/certs" });
    expect(a).toEqual(["--accept-tos", "--email", "me@example.com", "--dns", "cloudflare", "--domains", "ocr.example.com", "--path", "/tmp/certs", "run"]);
  });

  it("renews only when close to expiry", () => {
    const a = legoArgs({ action: "renew", domain: "ocr.example.com", email: "me@example.com", dir: "/tmp/certs", renewDays: 30 });
    expect(a.slice(-3)).toEqual(["renew", "--days", "30"]);
  });
});

describe("ensureCertificate", () => {
  const files = (present: Record<string, string>) => ({
    read: async (p: string) => {
      if (!(p in present)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return present[p]!;
    },
  });

  it("gets a new certificate when there is none, then returns it", async () => {
    const store: Record<string, string> = {};
    const ran: string[][] = [];
    const r = await ensureCertificate({
      domain: "ocr.example.com", email: "me@example.com", dir: "/c", now: () => validTo - 100 * DAY,
      read: files(store).read,
      runLego: async (args) => {
        ran.push(args);
        store["/c/certificates/ocr.example.com.crt"] = FIXTURE_CERT_PEM;
        store["/c/certificates/ocr.example.com.key"] = "KEY";
      },
    });
    expect(ran).toHaveLength(1);
    expect(ran[0]!.at(-1)).toBe("run");
    expect(r).toMatchObject({ cert: FIXTURE_CERT_PEM, key: "KEY", changed: true });
  });

  it("leaves a certificate with plenty of time left alone", async () => {
    const store = { "/c/certificates/ocr.example.com.crt": FIXTURE_CERT_PEM, "/c/certificates/ocr.example.com.key": "KEY" };
    let ran = 0;
    const r = await ensureCertificate({ domain: "ocr.example.com", email: "e", dir: "/c", now: () => validTo - 90 * DAY, read: files(store).read, runLego: async () => void ran++ });
    expect(ran).toBe(0);
    expect(r.changed).toBe(false);
    expect(r.daysLeft).toBe(90);
  });

  it("renews one that has under 30 days left, and says it changed if the file did", async () => {
    const store: Record<string, string> = { "/c/certificates/ocr.example.com.crt": FIXTURE_CERT_PEM, "/c/certificates/ocr.example.com.key": "KEY" };
    const ran: string[][] = [];
    const r = await ensureCertificate({
      domain: "ocr.example.com", email: "e", dir: "/c", now: () => validTo - 10 * DAY, read: files(store).read,
      runLego: async (a) => {
        ran.push(a);
        store["/c/certificates/ocr.example.com.crt"] = FIXTURE_CERT_PEM + "\n# renewed";
      },
    });
    expect(ran[0]!.slice(-3)).toEqual(["renew", "--days", "30"]);
    expect(r.changed).toBe(true);
  });

  it("surfaces a failure to get a certificate instead of carrying on without one", async () => {
    await expect(
      ensureCertificate({ domain: "ocr.example.com", email: "e", dir: "/c", read: files({}).read, runLego: async () => Promise.reject(new Error("lego failed")) }),
    ).rejects.toThrow("lego failed");
  });
});
