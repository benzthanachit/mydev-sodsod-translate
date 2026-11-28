// Runs on the owner's Mac: reads text from pictures with Apple Vision, and makes that reachable from the phone.
//   npm run build:ocr   (once: compiles the Swift helper)
//   npm run ocr-agent   (reads .env.ocr.local)
//
// Two ways for the phone to reach it, both reported to the server (the phone uses whichever answers quickest):
//   - home Wi-Fi: https://<LAN_DOMAIN>:<LAN_PORT>, a real certificate for a name on your own Cloudflare domain
//     that points at this Mac's address on the home network (set LAN_DOMAIN, CLOUDFLARE_API_TOKEN, ACME_EMAIL)
//   - anywhere: a Cloudflare "quick tunnel" (needs cloudflared; turn off with TUNNEL=off)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer as createHttpsServer, type Server as HttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createOcrApp } from "./app";
import { ensureCertificate } from "./certs";
import { upsertARecord } from "./cloudflare-dns";
import { SpawnedOcrEngine } from "./engine";
import { pickLanIp } from "./lan";
import { parseTunnelUrl, registerWithServer } from "./tunnel";

const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (see .env.ocr.local).`);
  return v;
};

const port = Number(process.env.OCR_PORT ?? 8787);
const serverUrl = need("SERVER_URL");
const agentToken = need("AGENT_TOKEN");
const ocrToken = need("OCR_TOKEN");
const allowedOrigins = [new URL(serverUrl).origin, ...(process.env.EXTRA_ORIGINS?.split(",").filter(Boolean) ?? [])];
const helper = new URL("../../tools/ocr/bin/ocr-helper", import.meta.url).pathname;

if (process.platform !== "darwin") throw new Error("The OCR agent uses Apple Vision, so it only runs on a Mac.");
if (!existsSync(helper)) throw new Error("The OCR helper is not built yet: run `npm run build:ocr` first.");

const engine = new SpawnedOcrEngine({ command: helper });
await engine.start(); // loads Apple's model now, so the first real picture is fast
const app = createOcrApp({ engine, token: ocrToken, allowedOrigins });
const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => console.log(`OCR agent listening on 127.0.0.1:${port}`));

// ---- home Wi-Fi route -------------------------------------------------------------------------------------
const lanDomain = process.env.LAN_DOMAIN;
const lanPort = Number(process.env.LAN_PORT ?? 8443);
let lanUrl: string | undefined;
let lanServer: HttpsServer | undefined;
let lastIp: string | undefined;

async function syncDns(): Promise<void> {
  if (!lanDomain) return;
  const ip = pickLanIp(networkInterfaces());
  if (!ip) return console.warn("No home-network address found (is Wi-Fi on?).");
  if (ip === lastIp) return;
  try {
    const result = await upsertARecord({ token: need("CLOUDFLARE_API_TOKEN"), hostname: lanDomain, ip });
    lastIp = ip;
    console.log(`DNS ${lanDomain} -> ${ip} (${result})`);
  } catch (err) {
    console.warn(`DNS update failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function startLan(): Promise<void> {
  if (!lanDomain) return;
  process.env.CLOUDFLARE_DNS_API_TOKEN ??= need("CLOUDFLARE_API_TOKEN"); // what lego reads
  const certOpts = { domain: lanDomain, email: need("ACME_EMAIL"), dir: process.env.CERT_DIR ?? join(process.cwd(), ".certs") };
  await syncDns();
  const cert = await ensureCertificate(certOpts);
  console.log(`Certificate for ${lanDomain}: ${cert.daysLeft} days left`);
  lanServer = serve(
    { fetch: app.fetch, port: lanPort, hostname: "0.0.0.0", createServer: createHttpsServer, serverOptions: { key: cert.key, cert: cert.cert } },
    () => console.log(`OCR agent (home Wi-Fi) listening on https://${lanDomain}:${lanPort}`),
  ) as unknown as HttpsServer;
  lanUrl = `https://${lanDomain}:${lanPort}`;
  setInterval(() => void syncDns().then(report), 5 * 60_000); // the Mac may get a new address from the router
  setInterval(async () => {
    try {
      const fresh = await ensureCertificate(certOpts);
      if (fresh.changed) {
        lanServer?.setSecureContext({ key: fresh.key, cert: fresh.cert });
        console.log(`Certificate renewed: ${fresh.daysLeft} days left`);
      }
    } catch (err) {
      console.warn(`Certificate check failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, 12 * 3_600_000);
}

// ---- anywhere route (tunnel) ------------------------------------------------------------------------------
let tunnelUrl = process.env.PUBLIC_URL; // set this instead of using the built-in tunnel if you have your own
let tunnel: ReturnType<typeof spawn> | undefined;

function startTunnel() {
  tunnel = spawn("cloudflared", ["tunnel", "--url", `http://127.0.0.1:${port}`, "--no-autoupdate"], { stdio: ["ignore", "ignore", "pipe"] });
  tunnel.stderr?.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split("\n")) {
      const url = parseTunnelUrl(line);
      if (url && url !== tunnelUrl) {
        tunnelUrl = url;
        console.log(`Tunnel: ${url}`);
        void report();
      }
    }
  });
  tunnel.on("error", () => console.error("Could not start cloudflared (brew install cloudflared), or set PUBLIC_URL / TUNNEL=off."));
  tunnel.on("exit", () => {
    tunnelUrl = undefined;
    console.warn("Tunnel stopped; restarting in 5 s");
    setTimeout(startTunnel, 5000);
  });
}

// ---- tell the server where we are -------------------------------------------------------------------------
let lastOk: boolean | undefined;
async function report() {
  const publicUrls = [lanUrl, tunnelUrl].filter((u): u is string => Boolean(u));
  if (publicUrls.length === 0) return;
  const ok = await registerWithServer({ serverUrl, agentToken, publicUrls });
  if (ok !== lastOk) console.log(ok ? `Registered with the server (${publicUrls.length} route${publicUrls.length > 1 ? "s" : ""}): the phone can find this Mac.` : "Could not register with the server (will keep trying).");
  lastOk = ok;
}

if (process.env.PUBLIC_URL) console.log(`Using PUBLIC_URL ${tunnelUrl}`);
else if ((process.env.TUNNEL ?? "on") !== "off") startTunnel();
try {
  await startLan();
} catch (err) {
  console.error(`Home Wi-Fi route not started: ${err instanceof Error ? err.message : String(err)}`);
}
setInterval(() => void report(), 60_000);
void report();

const stop = () => {
  tunnel?.kill();
  engine.stop();
  lanServer?.close();
  server.close(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
