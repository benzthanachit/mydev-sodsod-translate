import { X509Certificate } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join } from "node:path";

const DAY_MS = 86_400_000;

/** Whole days until the certificate expires (negative once it has). */
export function certDaysLeft(pem: string, now = Date.now()): number {
  return Math.floor((Date.parse(new X509Certificate(pem).validTo) - now) / DAY_MS);
}

export interface LegoArgsInput {
  action: "run" | "renew";
  domain: string;
  email: string;
  dir: string;
  renewDays?: number;
}

/**
 * Arguments for `lego` (an ACME client): a Let's Encrypt certificate proved by a DNS record on Cloudflare,
 * so the Mac never has to be reachable from the internet. It reads CLOUDFLARE_DNS_API_TOKEN from the environment.
 */
export function legoArgs(i: LegoArgsInput): string[] {
  const base = ["--accept-tos", "--email", i.email, "--dns", "cloudflare", "--domains", i.domain, "--path", i.dir];
  return i.action === "run" ? [...base, "run"] : [...base, "renew", "--days", String(i.renewDays ?? 30)];
}

export function runLegoProcess(args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("lego", args, { env, stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", () => reject(new Error("Could not run `lego` (install it with: brew install lego).")));
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`lego exited with code ${code}`))));
  });
}

export interface EnsureOptions {
  domain: string;
  email: string;
  dir: string;
  renewBeforeDays?: number;
  now?: () => number;
  read?: (path: string) => Promise<string>;
  runLego?: (args: string[]) => Promise<void>;
}

export interface Certificate {
  key: string;
  cert: string;
  daysLeft: number;
  /** The files on disk are different from before this call (new or renewed): reload them. */
  changed: boolean;
}

/** Make sure a valid certificate for `domain` exists on disk (getting or renewing it as needed) and return it. */
export async function ensureCertificate(o: EnsureOptions): Promise<Certificate> {
  const read = o.read ?? ((p: string) => readFile(p, "utf8"));
  const run = o.runLego ?? ((args: string[]) => runLegoProcess(args, process.env));
  const now = o.now ?? Date.now;
  const renewDays = o.renewBeforeDays ?? 30;
  const certPath = join(o.dir, "certificates", `${o.domain}.crt`);
  const keyPath = join(o.dir, "certificates", `${o.domain}.key`);

  const load = async () => {
    try {
      return { cert: await read(certPath), key: await read(keyPath) };
    } catch {
      return undefined;
    }
  };

  const before = await load();
  if (!before) {
    await run(legoArgs({ action: "run", domain: o.domain, email: o.email, dir: o.dir }));
  } else if (certDaysLeft(before.cert, now()) < renewDays) {
    await run(legoArgs({ action: "renew", domain: o.domain, email: o.email, dir: o.dir, renewDays }));
  }
  const after = await load();
  if (!after) throw new Error(`No certificate found at ${certPath} after asking for one.`);
  return { ...after, daysLeft: certDaysLeft(after.cert, now()), changed: !before || before.cert !== after.cert };
}
