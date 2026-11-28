// Runs on the owner's Mac: reads text from pictures with Apple Vision, and makes that reachable from the phone.
//   npm run build:ocr   (once: compiles the Swift helper)
//   npm run ocr-agent   (reads .env.ocr.local)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createOcrApp } from "./app";
import { SpawnedOcrEngine } from "./engine";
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

let publicUrl = process.env.PUBLIC_URL; // set this instead of using the built-in tunnel if you have your own (e.g. Tailscale)
let tunnel: ReturnType<typeof spawn> | undefined;

function startTunnel() {
  tunnel = spawn("cloudflared", ["tunnel", "--url", `http://127.0.0.1:${port}`, "--no-autoupdate"], { stdio: ["ignore", "ignore", "pipe"] });
  tunnel.stderr?.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split("\n")) {
      const url = parseTunnelUrl(line);
      if (url && url !== publicUrl) {
        publicUrl = url;
        console.log(`Tunnel: ${url}`);
        void report();
      }
    }
  });
  tunnel.on("error", () => console.error("Could not start cloudflared (brew install cloudflared), or set PUBLIC_URL."));
  tunnel.on("exit", () => {
    publicUrl = undefined;
    console.warn("Tunnel stopped; restarting in 5 s");
    setTimeout(startTunnel, 5000);
  });
}

let lastOk: boolean | undefined;
async function report() {
  if (!publicUrl) return;
  const ok = await registerWithServer({ serverUrl, agentToken, publicUrl });
  if (ok !== lastOk) console.log(ok ? "Registered with the server: the phone can find this Mac." : "Could not register with the server (will keep trying).");
  lastOk = ok;
}

if (process.env.PUBLIC_URL) console.log(`Using PUBLIC_URL ${publicUrl}`);
else startTunnel();
setInterval(() => void report(), 60_000);
void report();

const stop = () => {
  tunnel?.kill();
  engine.stop();
  server.close(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
