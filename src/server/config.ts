import { parseInvites, type InviteSpec } from "./accounts";
import type { Pricing } from "./budget";
import type { NameStyle } from "./types";

export type AuthConfig =
  | { kind: "apiKey"; apiKey: string }
  | { kind: "vertex"; project?: string; location: string };

export interface Config {
  port: number;
  /** Shared secret the web app must send. Unset = open (local dev only). */
  appSecret?: string;
  /** Other people allowed in, each with their own code and daily cap. */
  invites: InviteSpec[];
  /** The owner's Mac that reads text from pictures: `token` lets it report its address, `ocrToken` lets the owner's page use it. */
  agent?: { token: string; ocrToken: string };
  /** Where each person's daily spend is kept: lost on restart ("memory") or durable ("firestore"). */
  spendStore: "memory" | "firestore";
  geminiModel: string;
  /** Answers instead when the main model errors or stalls before it starts answering. */
  fallbackModel?: string;
  /** How long the main model gets to start answering before the fallback takes over. */
  firstChunkTimeoutMs: number;
  auth: AuthConfig;
  nameStyle: NameStyle;
  /** Image detail sent to the model. Higher = better small-text reading, more tokens. */
  mediaResolution: MediaResolutionName;
  dailyBudgetUsd: number;
  minIntervalMs: number;
  pricing: Pricing;
  /** Server-side caching of the big, unchanging dialogue prompt (cached tokens cost ~10%). */
  cache: { enabled: boolean; ttlSeconds: number };
  maxTurns: number;
  /** A session idle this long starts a new conversation. */
  idleTtlMs: number;
  maxImageBytes: number;
  utcOffsetMinutes: number;
}

export type MediaResolutionName = "low" | "medium" | "high";

type Env = Record<string, string | undefined>;

/**
 * Verified on Vertex (global endpoint) on 2026-11-28: gemini-3.1-flash-lite, gemini-3.5-flash-lite
 * and gemini-3.5-flash exist; gemini-2.5-flash-lite no longer does (404).
 * 3.1-flash-lite is ~28% cheaper per call and measured as good in a blind A/B, but earlier that day it
 * stalled 10-30s on 7 of 10 direct calls, while 3.5-flash-lite answered 10/10 in 1.0-1.5s. So 3.1 is the
 * default only together with 3.5 as an automatic fallback.
 */
export const DEFAULT_MODEL = "gemini-3.1-flash-lite";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash-lite";

function num(env: Env, name: string, fallback: number, opts: { min?: number; integer?: boolean } = {}): number {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  const min = opts.min ?? 0;
  if (!Number.isFinite(n) || n < min || (opts.integer && !Number.isInteger(n))) {
    throw new Error(`${name} must be a number >= ${min}, got "${raw}"`);
  }
  return n;
}

export function loadConfig(env: Env): Config {
  const nameStyle = env.NAME_STYLE ?? "thai";
  if (nameStyle !== "thai" && nameStyle !== "english") {
    throw new Error(`NAME_STYLE must be "thai" or "english", got "${nameStyle}"`);
  }

  const mediaResolution = env.MEDIA_RESOLUTION ?? "medium";
  if (mediaResolution !== "low" && mediaResolution !== "medium" && mediaResolution !== "high") {
    throw new Error(`MEDIA_RESOLUTION must be "low", "medium" or "high", got "${mediaResolution}"`);
  }

  const auth: AuthConfig = env.GEMINI_API_KEY
    ? { kind: "apiKey", apiKey: env.GEMINI_API_KEY }
    : {
        kind: "vertex",
        project: env.GOOGLE_CLOUD_PROJECT || undefined,
        location: env.GOOGLE_CLOUD_LOCATION || "global",
      };

  const spendStore = env.SPEND_STORE ?? "memory";
  if (spendStore !== "memory" && spendStore !== "firestore") {
    throw new Error(`SPEND_STORE must be "memory" or "firestore", got "${spendStore}"`);
  }
  const invites = parseInvites(env.INVITES);
  if (env.APP_SECRET && invites.some((i) => i.code === env.APP_SECRET)) {
    throw new Error("An INVITES code must differ from APP_SECRET.");
  }

  let agent: Config["agent"];
  if (env.AGENT_TOKEN || env.OCR_TOKEN) {
    if ((env.AGENT_TOKEN ?? "").length < 16) throw new Error("AGENT_TOKEN must be at least 16 characters.");
    if ((env.OCR_TOKEN ?? "").length < 16) throw new Error("OCR_TOKEN must be at least 16 characters.");
    if (env.AGENT_TOKEN === env.OCR_TOKEN) throw new Error("AGENT_TOKEN and OCR_TOKEN must be different.");
    agent = { token: env.AGENT_TOKEN!, ocrToken: env.OCR_TOKEN! };
  }

  const geminiModel = env.GEMINI_MODEL || DEFAULT_MODEL;
  const requestedFallback = env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL;
  const fallbackOff = ["off", "none", "0", "false"].includes(requestedFallback.toLowerCase());
  const fallbackModel = fallbackOff || requestedFallback === geminiModel ? undefined : requestedFallback;

  return {
    port: num(env, "PORT", 8080, { min: 1, integer: true }),
    appSecret: env.APP_SECRET || undefined,
    invites,
    agent,
    spendStore,
    geminiModel,
    fallbackModel,
    firstChunkTimeoutMs: num(env, "FIRST_CHUNK_TIMEOUT_MS", 5000, { min: 500, integer: true }),
    auth,
    nameStyle,
    mediaResolution,
    dailyBudgetUsd: num(env, "DAILY_BUDGET_USD", 1),
    minIntervalMs: num(env, "MIN_INTERVAL_MS", 800),
    // Defaults are deliberately a bit pessimistic so the cap trips early, not late.
    pricing: {
      inputPerMillion: num(env, "PRICE_INPUT_PER_M", 0.3),
      outputPerMillion: num(env, "PRICE_OUTPUT_PER_M", 2.5),
      // ~10% of input. Not yet confirmed on Google's own price sheet for this model: see README.
      cachedInputPerMillion: num(env, "PRICE_CACHED_INPUT_PER_M", 0.03),
    },
    cache: {
      enabled: !["0", "false", "off", "no"].includes((env.CACHE_ENABLED ?? "1").toLowerCase()),
      ttlSeconds: num(env, "CACHE_TTL_SECONDS", 1800, { min: 60, integer: true }),
    },
    maxTurns: num(env, "MAX_TURNS", 8, { min: 1, integer: true }),
    idleTtlMs: num(env, "SESSION_IDLE_MS", 90_000, { min: 1 }),
    maxImageBytes: num(env, "MAX_IMAGE_BYTES", 1_500_000, { min: 1, integer: true }),
    utcOffsetMinutes: num(env, "TZ_OFFSET_MINUTES", 420),
  };
}
