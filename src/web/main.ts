import { ApiError, authHeaders, fetchMe, streamTranslate, type ClientUpdate, type Me } from "./api";
import { StabilityDetector, toGray } from "./framediff";
import { cropRect, fitWidth, isUsableRoi, normalizeRect, parseRoi, type Point, type Roi } from "./roi";
import { PRESET_ROIS, dragRoi, hitTest, type Handle } from "./roi-edit";
import { detectTextBox } from "./autobox";
import { cameraCapabilities, clampZoom, type CameraCaps } from "./camera-caps";
import { formatLog, type LogEntry } from "./log-export";
import { parsePrefs, serializePrefs, type UiPrefs } from "./prefs";
import { STAGES, detectorStage, type Stage } from "./stage";
import { AutoTuner } from "./autotune";
import { boxViewLayout } from "./view";
import { formatVersion, isStale } from "./version";
import { backLenses, lensConstraints, type Lens } from "./lens";
import { SharpnessTracker, sharpness } from "./sharpness";
import { AgentHealth, probeHealth, readViaAgent } from "./ocr-client";
import { pickFastest } from "./route-picker";
import { isConfirmed, isGrowth, isSameBox, looksComplete } from "./ocr-text";
import { Ema, ocrLeadStableMs } from "./ocr-lead";
import { splitSpeaker } from "./speaker";
import { QUALITY_LABEL, cameraConstraints, type CameraQuality } from "./camera-quality";
import { IDLE_STOP_CHOICES } from "./prefs";
import { shouldAutoStop } from "./idle";

type Mode = "dialogue" | "screen";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const video = $<HTMLVideoElement>("video");
const overlay = $<HTMLCanvasElement>("overlay");
const videoWrap = $("videoWrap");
const hint = $("hint");
const speakerEl = $("speaker");
const thEl = $("th");
const enEl = $("en");
const statusEl = $("status");
const dotEl = $("dot");
const stageLabelEl = $("stageLabel");
const btnFull = $<HTMLButtonElement>("btnFull");
const btnViewCamera = $<HTMLButtonElement>("viewCamera");
const btnViewBox = $<HTMLButtonElement>("viewBox");
const btnViewNone = $<HTMLButtonElement>("viewNone");
const selQuality = $<HTMLSelectElement>("selQuality");
const selIdle = $<HTMLSelectElement>("selIdle");
const btnAutoBox = $<HTMLButtonElement>("btnAutoBox");
const btnUndoBox = $<HTMLButtonElement>("btnUndoBox");
const camTools = $("camTools");
const zoomRow = $("zoomRow");
const rngZoom = $<HTMLInputElement>("rngZoom");
const outZoom = $("outZoom");
const btnTorch = $<HTMLButtonElement>("btnTorch");
const chkMacOcr = $<HTMLInputElement>("chkMacOcr");
const ocrStatus = $("ocrStatus");
const lensRow = $("lensRow");
const selLens = $<HTMLSelectElement>("selLens");
const lensHint = $("lensHint");
const focusRow = $("focusRow");
const selFocus = $<HTMLSelectElement>("selFocus");
const focusDistRow = $("focusDistRow");
const rngFocus = $<HTMLInputElement>("rngFocus");
const outFocus = $("outFocus");
const sharpRow = $("sharpRow");
const outSharp = $("outSharp");
const meterSharp = $<HTMLMeterElement>("meterSharp");
const sentPreview = $<HTMLImageElement>("sentPreview");
const rngFont = $<HTMLInputElement>("rngFont");
const outFont = $("outFont");
const selContrast = $<HTMLSelectElement>("selContrast");
const chkEn = $<HTMLInputElement>("chkEn");
const chkHaptic = $<HTMLInputElement>("chkHaptic");
const btnCopyLog = $<HTMLButtonElement>("btnCopyLog");
const btnSaveLog = $<HTMLButtonElement>("btnSaveLog");
const costEl = $("cost");
const logEl = $("log");
const btnCamera = $<HTMLButtonElement>("btnCamera");
const btnNow = $<HTMLButtonElement>("btnNow");
const btnReset = $<HTMLButtonElement>("btnReset");
const btnText = $<HTMLButtonElement>("btnText");
const btnModeDialogue = $<HTMLButtonElement>("modeDialogue");
const btnModeScreen = $<HTMLButtonElement>("modeScreen");
const chkAuto = $<HTMLInputElement>("chkAuto");
const inSecret = $<HTMLInputElement>("inSecret");
const inGeminiKey = $<HTMLInputElement>("inGeminiKey");
const byoRow = $("byoRow");
const whoami = $("whoami");
const selGame = $<HTMLSelectElement>("selGame");
const evalLink = $("evalLink");
const inText = $<HTMLTextAreaElement>("inText");
const selName = $<HTMLSelectElement>("selName");
const selDetail = $<HTMLSelectElement>("selDetail");
const chkTune = $<HTMLInputElement>("chkTune");
const tuneInfo = $("tuneInfo");
const rngStable = $<HTMLInputElement>("rngStable");
const rngSens = $<HTMLInputElement>("rngSens");
const outStable = $("outStable");
const outSens = $("outSens");

// ---- storage (localStorage can throw in private mode) ----------------------
const store = {
  get: (k: string): string | null => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

function safeJson(raw: string | null): { stableMs?: number; bias?: number } {
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : undefined;
    return typeof v === "object" && v !== null ? (v as { stableMs?: number; bias?: number }) : {};
  } catch {
    return {};
  }
}

// ---- constants -------------------------------------------------------------
const ANALYSIS_WIDTH = 96;
const ANALYSIS_INTERVAL_MS = 100;
/** Small print on menus needs more pixels than a big dialogue box. */
const CAPTURE: Record<Mode, { maxWidth: number; quality: number }> = {
  dialogue: { maxWidth: 960, quality: 0.72 },
  screen: { maxWidth: 1280, quality: 0.8 },
};
/** No translation for this long = a new conversation (server history is cleared). */
const CONVERSATION_GAP_MS = 30_000;
const THB_PER_USD = 35;
const GRAB_TOLERANCE_PX = 22;
const MODE_LABEL: Record<Mode, string> = { dialogue: "บทสนทนา", screen: "ภารกิจ/ไอเทม" };

// ---- state -----------------------------------------------------------------
let sessionId = store.get("sodsod.session") ?? "";
if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) {
  sessionId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  store.set("sodsod.session", sessionId);
}

function loadRoi(m: Mode): Roi {
  const saved = store.get(`sodsod.roi.${m}`) ?? (m === "dialogue" ? store.get("sodsod.roi") : null);
  return saved ? parseRoi(saved) : { ...PRESET_ROIS[m] };
}

let mode: Mode = store.get("sodsod.mode") === "screen" ? "screen" : "dialogue";
/** Each mode remembers its own box: a thin strip for dialogue, a big panel for menus. */
const rois: Record<Mode, Roi> = { dialogue: loadRoi("dialogue"), screen: loadRoi("screen") };
let roi: Roi = rois[mode];

let secret = store.get("sodsod.secret") ?? "";
let geminiKey = store.get("sodsod.gkey") ?? "";
let game = store.get("sodsod.game") ?? "";
let me: Me | undefined;
let stableMs = Number(store.get("sodsod.stableMs")) || 400;
let sensitivity = Number(store.get("sodsod.sens")) || 0.4; // percent of pixels
/** By default the two detector settings are chosen automatically (see autotune.ts); the sliders are the manual override. */
let autoTune = store.get("sodsod.autotune") !== "0";
const tuner = new AutoTuner({ ...safeJson(store.get("sodsod.autostate")), sensitivityPct: sensitivity });
let lastDialogueEn: string | undefined;
let analyzedFrames = 0;
let nameStyle: "thai" | "english" = store.get("sodsod.name") === "english" ? "english" : "thai";
let imageDetail: "low" | "medium" = store.get("sodsod.detail") === "low" ? "low" : "medium";
let prefs: UiPrefs = parsePrefs(store.get("sodsod.ui"));
let layout: "normal" | "full" = "normal";
const logEntries: LogEntry[] = [];
let prevRoi: Roi | undefined;
let cameraCaps: CameraCaps = { torch: false };
let torchOn = false;
/** The owner's Mac, when it is online: it reads the text so only text needs to go to the model. */
let ocrAgent: { url: string; token: string } | undefined;
const agentHealth = new AgentHealth();
/** Every way the Mac reported it can be reached (home Wi-Fi address, tunnel...); the quickest working one is used. */
let ocrRoutes: string[] = [];
/** How long a read on the Mac takes (including capture and the network), so it can be hidden inside the wait for stillness. */
const ocrEma = new Ema(0.3);
/** The text of the last box that was translated, to skip a box the camera sends twice. */
let lastOcrText: string | undefined;
let ocrSkips = 0;
/** The previous reading of the box currently on screen, to notice text that is still typing out. */
let lastRead: { text: string; at: number } | undefined;
let readsThisBox = 0;
/** Give up waiting for a box to settle after this many readings (about 3 seconds) and translate what is there. */
const MAX_READS_PER_BOX = 10;
let lastOcrMs: number | undefined;
let frameSeq = 0;
/** Which rear camera (lens) to use; empty = the browser's default rear camera. */
let lensId = store.get("sodsod.lens") ?? "";
const sharpTracker = new SharpnessTracker();
const sharpProbe = document.createElement("canvas");
const sharpCtx = sharpProbe.getContext("2d", { willReadFrequently: true })!;
/** After a result (or an error) the status light holds for a moment instead of flickering back to "idle". */
let holdStageUntil = 0;
/** Per page load: how many dialogue calls were made, and how many repeated the previous box. */
let dialogueCalls = 0;
let repeatedCalls = 0;

let stream: MediaStream | undefined;
let timer: number | undefined;
let inFlight: AbortController | undefined;
let lastTranslateAt = 0;
let forceReset = false;

type Interaction =
  | { kind: "resize"; handle: Handle; startRoi: Roi; startPos: Point }
  | { kind: "draw"; start: Point; now: Point };
let interaction: Interaction | undefined;

const probe = document.createElement("canvas");
const probeCtx = probe.getContext("2d", { willReadFrequently: true })!;
const capture = document.createElement("canvas");
const captureCtx = capture.getContext("2d")!;

function makeDetector(): StabilityDetector {
  return new StabilityDetector({
    changeThreshold: sensitivity / 100,
    sendThreshold: Math.max(0.02, (sensitivity / 100) * 4),
    stableMs,
    pixelDelta: 24,
  });
}
let detector = makeDetector();

function agentUsable(): boolean {
  return prefs.macOcr && ocrAgent !== undefined && agentHealth.shouldTry(performance.now());
}

/** With the Mac reading, start reading earlier by about the read time: it doubles as the wait for stillness. */
function effectiveStableMs(): number {
  return agentUsable() ? ocrLeadStableMs(stableMs, ocrEma.value) : stableMs;
}

function detectorSettings() {
  return {
    changeThreshold: sensitivity / 100,
    sendThreshold: Math.max(0.02, (sensitivity / 100) * 4),
    stableMs: effectiveStableMs(),
  };
}

/** Show the current numbers on the sliders. In auto mode they follow the tuner and cannot be dragged. */
function showTuning() {
  rngStable.value = String(stableMs);
  outStable.textContent = String(Math.round(stableMs));
  rngSens.value = String(sensitivity);
  outSens.textContent = sensitivity.toFixed(1);
  rngStable.disabled = rngSens.disabled = autoTune;
  chkTune.checked = autoTune;
  tuneInfo.textContent = autoTune
    ? "ระบบวัดสัญญาณรบกวนของกล้องและเรียนรู้จากผลการแปลให้เอง ตัวเลขด้านล่างเปลี่ยนตามอัตโนมัติ"
    : "ตั้งเอง: ลากแถบด้านล่าง";
}

/** Apply the tuner's current choice to the live detector (without losing what it has seen). */
function syncTuned() {
  if (!autoTune) return;
  const t = tuner.state;
  if (Math.abs(t.stableMs - stableMs) < 1 && Math.abs(t.sensitivityPct - sensitivity) < 0.005) return;
  stableMs = t.stableMs;
  sensitivity = t.sensitivityPct;
  detector.configure(detectorSettings());
  showTuning();
}

// ---- ui helpers ------------------------------------------------------------
/** Detail line: the last translation's timing, cache use and repeat counter. It stays until the next one. */
function setStatus(text: string, isError = false) {
  statusEl.textContent = text;
  statusEl.closest(".status")?.classList.toggle("error", isError);
}

/** The glanceable light + short label. `holdMs` keeps it from being overwritten by the frame detector. */
function setStage(stage: Stage, label?: string, holdMs = 0) {
  dotEl.dataset.tone = STAGES[stage].tone;
  stageLabelEl.textContent = label ?? STAGES[stage].label;
  holdStageUntil = holdMs > 0 ? performance.now() + holdMs : 0;
}

function render(u: ClientUpdate, m: Mode) {
  speakerEl.textContent = u.speaker ?? "";
  if (u.noText) {
    if (u.done) setStage("idle", "ไม่พบข้อความในกรอบ", 2000);
    return;
  }
  thEl.textContent = u.th || "…";
  thEl.classList.toggle("streaming", !u.done);
  thEl.classList.toggle("long", m === "screen" || u.th.length > 140 || u.th.split("\n").length > 3);
  enEl.textContent = u.en;
}

function addLog(u: ClientUpdate, m: Mode) {
  const li = document.createElement("li");
  const th = document.createElement("div");
  const who = m === "screen" ? `[${MODE_LABEL.screen}] ` : u.speaker ? `${u.speaker}: ` : "";
  th.textContent = who + u.th;
  th.style.whiteSpace = "pre-wrap";
  const en = document.createElement("span");
  en.className = "en";
  en.textContent = u.en;
  li.append(th, en);
  logEl.prepend(li);
  while (logEl.children.length > 100) logEl.lastElementChild?.remove();
  logEntries.push({
    at: new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }),
    speaker: u.speaker || undefined,
    th: u.th,
    en: u.en,
    mode: m,
  });
  if (logEntries.length > 100) logEntries.shift();
}

/** Ask the server to build its prompt cache now, so the first translation is not the slow one. */
async function warmUp() {
  try {
    await fetch(`/api/warmup${game ? `?game=${encodeURIComponent(game)}` : ""}`, {
      method: "POST",
      headers: authHeaders({ secret, geminiKey }),
    });
  } catch {
    /* offline or not signed in yet: the first translation will build the cache itself */
  }
}

async function refreshUsage() {
  try {
    const res = await fetch("/api/usage", { headers: authHeaders({ secret, geminiKey }) });
    if (!res.ok) return;
    const u = (await res.json()) as { spentUsd: number; dailyBudgetUsd: number; calls: number; model: string };
    costEl.textContent =
      `วันนี้ ${u.calls} ครั้ง · $${u.spentUsd.toFixed(4)} (~฿${(u.spentUsd * THB_PER_USD).toFixed(2)}) ` +
      `จากเพดาน $${u.dailyBudgetUsd} · ${u.model}`;
  } catch {
    /* offline: leave as is */
  }
}

// ---- mode ------------------------------------------------------------------
function saveRoi() {
  rois[mode] = roi;
  store.set(`sodsod.roi.${mode}`, JSON.stringify(roi));
  updateGeometry();
}

function setMode(next: Mode, initial = false) {
  if (!initial) inFlight?.abort();
  mode = next;
  roi = rois[mode];
  store.set("sodsod.mode", mode);
  btnModeDialogue.classList.toggle("active", mode === "dialogue");
  btnModeScreen.classList.toggle("active", mode === "screen");
  btnModeDialogue.setAttribute("aria-pressed", String(mode === "dialogue"));
  btnModeScreen.setAttribute("aria-pressed", String(mode === "screen"));
  // Dialogue types out on its own, so auto fits it. Menus are static: translate on demand.
  chkAuto.checked = mode === "dialogue";
  detector.reset();
  if (!initial) {
    setStage(
      "idle",
      mode === "screen" ? "ภารกิจ/ไอเทม: ปรับกรอบแล้วกด “แปลเลย”" : "บทสนทนา: แปลอัตโนมัติเมื่อข้อความนิ่ง",
      3000,
    );
  }
  updateGeometry();
  drawOverlay();
}

// ---- picture: whole camera or only the box, normal or full screen ----------
function frameAspect(): number {
  return video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
}

/** Size the picture window (and, for "only the box", crop by scaling the video) for the current view. */
function updateGeometry() {
  if (prefs.view === "box") {
    const l = boxViewLayout(roi, frameAspect());
    videoWrap.style.setProperty("--ar", String(l.aspect));
    video.style.width = `${l.video.width}%`;
    video.style.height = `${l.video.height}%`;
    video.style.left = `${l.video.left}%`;
    video.style.top = `${l.video.top}%`;
  } else {
    videoWrap.style.setProperty("--ar", String(frameAspect()));
    video.style.width = video.style.height = video.style.left = video.style.top = "";
  }
}

function savePrefs() {
  store.set("sodsod.ui", serializePrefs(prefs));
}

function applyPrefs() {
  const b = document.body;
  b.dataset.view = prefs.view;
  b.dataset.contrast = prefs.contrast;
  b.dataset.en = prefs.showEnglish ? "on" : "off";
  b.style.setProperty("--sub-scale", String(prefs.fontScale));
  btnViewCamera.classList.toggle("active", prefs.view === "camera");
  btnViewBox.classList.toggle("active", prefs.view === "box");
  btnViewCamera.setAttribute("aria-pressed", String(prefs.view === "camera"));
  btnViewBox.setAttribute("aria-pressed", String(prefs.view === "box"));
  btnViewNone.classList.toggle("active", prefs.view === "none");
  btnViewNone.setAttribute("aria-pressed", String(prefs.view === "none"));
  selQuality.value = prefs.cameraQuality;
  selIdle.value = String(prefs.idleStopMin);
  rngFont.value = String(prefs.fontScale);
  outFont.textContent = prefs.fontScale.toFixed(1);
  selContrast.value = prefs.contrast;
  chkEn.checked = prefs.showEnglish;
  chkHaptic.checked = prefs.haptics;
  chkMacOcr.checked = prefs.macOcr;
  updateGeometry();
}

let usedFullscreenApi = false;
function setLayout(next: "normal" | "full") {
  layout = next;
  document.body.dataset.layout = next;
  btnFull.setAttribute("aria-pressed", String(next === "full"));
  if (next === "full") {
    window.scrollTo(0, 0);
    usedFullscreenApi = false;
    document.documentElement.requestFullscreen?.().then(
      () => (usedFullscreenApi = true),
      () => {
        /* e.g. iOS Safari: the full layout still works, just with browser bars */
      },
    );
  } else if (document.fullscreenElement) {
    void document.exitFullscreen?.();
  }
}
// The system back gesture leaves browser fullscreen: leave the full layout with it.
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && layout === "full" && usedFullscreenApi) setLayout("normal");
});

// ---- overlay (ROI box with resize handles) ----------------------------------
function sizeOverlay() {
  const r = videoWrap.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  overlay.width = Math.round(r.width * dpr);
  overlay.height = Math.round(r.height * dpr);
  drawOverlay();
}

function currentBox(): Roi {
  return interaction?.kind === "draw" ? normalizeRect(interaction.start, interaction.now) : roi;
}

function drawOverlay() {
  const ctx = overlay.getContext("2d")!;
  const dpr = window.devicePixelRatio || 1;
  const W = overlay.width;
  const H = overlay.height;
  ctx.clearRect(0, 0, W, H);
  const box = currentBox();
  const x = box.x * W;
  const y = box.y * H;
  const w = box.w * W;
  const h = box.h * H;

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(0, 0, W, H);
  ctx.clearRect(x, y, w, h);
  ctx.strokeStyle = "#5eead4";
  ctx.lineWidth = 2 * dpr;
  ctx.strokeRect(x, y, w, h);

  // Grab handles: 4 corners + 4 edge midpoints.
  const s = 10 * dpr;
  ctx.fillStyle = "#5eead4";
  for (const [hx, hy] of [
    [x, y], [x + w / 2, y], [x + w, y],
    [x, y + h / 2], [x + w, y + h / 2],
    [x, y + h], [x + w / 2, y + h], [x + w, y + h],
  ] as const) {
    ctx.fillRect(hx - s / 2, hy - s / 2, s, s);
  }
}

function pointerPos(e: PointerEvent): Point {
  const r = overlay.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}

function grabTolerance(): Point {
  const r = overlay.getBoundingClientRect();
  return { x: GRAB_TOLERANCE_PX / r.width, y: GRAB_TOLERANCE_PX / r.height };
}

const CURSORS: Record<Handle, string> = {
  move: "move",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
};

overlay.addEventListener("pointerdown", (e) => {
  overlay.setPointerCapture(e.pointerId);
  const p = pointerPos(e);
  const handle = hitTest(roi, p, grabTolerance());
  interaction = handle
    ? { kind: "resize", handle, startRoi: roi, startPos: p }
    : { kind: "draw", start: p, now: p };
  drawOverlay();
});

overlay.addEventListener("pointermove", (e) => {
  const p = pointerPos(e);
  if (!interaction) {
    const h = hitTest(roi, p, grabTolerance());
    overlay.style.cursor = h ? CURSORS[h] : "crosshair";
    return;
  }
  if (interaction.kind === "resize") {
    roi = dragRoi(interaction.startRoi, interaction.handle, p.x - interaction.startPos.x, p.y - interaction.startPos.y);
  } else {
    interaction.now = p;
  }
  drawOverlay();
});

function endInteraction() {
  if (!interaction) return;
  if (interaction.kind === "draw") {
    const next = normalizeRect(interaction.start, interaction.now);
    if (isUsableRoi(next)) roi = next;
  }
  interaction = undefined;
  prevRoi = undefined;
  btnUndoBox.hidden = true;
  saveRoi();
  detector.reset();
  drawOverlay();
}
overlay.addEventListener("pointerup", endInteraction);
overlay.addEventListener("pointercancel", endInteraction);

document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.preset as keyof typeof PRESET_ROIS;
    roi = { ...PRESET_ROIS[key] };
    prevRoi = undefined;
    btnUndoBox.hidden = true;
    saveRoi();
    detector.reset();
    drawOverlay();
  });
});

// ---- camera + analysis loop ------------------------------------------------
async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia(
      lensId ? lensConstraints(lensId, prefs.cameraQuality) : cameraConstraints(prefs.cameraQuality),
    );
  } catch (e) {
    // The remembered lens is gone (or refused): go back to the default rear camera rather than fail.
    if (!lensId) throw e;
    lensId = "";
    store.set("sodsod.lens", "");
    stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(prefs.cameraQuality));
  }
  video.srcObject = stream;
  await video.play();
  hint.hidden = true;
  updateGeometry();
  sizeOverlay();
  setupCameraTools();
  void listLenses();
  sharpTracker.push(0);
  await holdScreenOn();
  lastActiveAt = performance.now();
  btnCamera.textContent = "ปิดกล้อง";
  btnNow.disabled = false;
  void warmUp();
  detector.reset();
  timer = window.setInterval(analyze, ANALYSIS_INTERVAL_MS);
  setStage("idle", "กล้องพร้อม: ปรับกรอบให้คลุมข้อความที่ต้องการแปล", 3000);
}

/** Keep the screen awake only while the camera runs; the browser drops the lock whenever the page is hidden. */
let wakeLock: WakeLockSentinel | undefined;
async function holdScreenOn() {
  try {
    wakeLock = (await navigator.wakeLock?.request("screen")) ?? undefined;
  } catch {
    /* not critical */
  }
}
function releaseScreen() {
  void wakeLock?.release().catch(() => {});
  wakeLock = undefined;
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && stream) {
    void holdScreenOn();
    if (!stream.active || stream.getVideoTracks().every((t) => t.readyState === "ended")) {
      stopCamera();
      void startCamera().catch(() => setStage("error", "กล้องหลุดและเปิดใหม่ไม่ได้ กดเปิดกล้องอีกครั้ง", 8000));
    }
  }
});

/** When something last happened (text changing, a translation, a button press): for stopping an unattended camera. */
let lastActiveAt = 0;

function stopCamera() {
  if (timer) window.clearInterval(timer);
  timer = undefined;
  stream?.getTracks().forEach((t) => t.stop());
  stream = undefined;
  releaseScreen();
  video.srcObject = null;
  hint.hidden = false;
  btnCamera.textContent = "เปิดกล้อง";
  btnNow.disabled = true;
  camTools.hidden = true;
  sharpRow.hidden = true;
  torchOn = false;
  setStage("off");
}

// ---- camera tools (zoom / torch), only what this camera supports -------------
function setupCameraTools() {
  const track = stream?.getVideoTracks()[0];
  cameraCaps = cameraCapabilities(track);
  torchOn = false;
  btnTorch.setAttribute("aria-pressed", "false");
  zoomRow.hidden = !cameraCaps.zoom;
  btnTorch.hidden = !cameraCaps.torch;
  setupFocusTools(track);
  camTools.hidden = !cameraCaps.zoom && !cameraCaps.torch && !cameraCaps.focusModes && !cameraCaps.focusDistance;
  sharpRow.hidden = false;
  if (cameraCaps.zoom) {
    const settings = track?.getSettings?.() as { zoom?: number } | undefined;
    rngZoom.min = String(cameraCaps.zoom.min);
    rngZoom.max = String(cameraCaps.zoom.max);
    rngZoom.step = String(cameraCaps.zoom.step);
    rngZoom.value = String(settings?.zoom ?? cameraCaps.zoom.min);
    outZoom.textContent = Number(rngZoom.value).toFixed(1);
  }
}

const FOCUS_LABEL: Record<string, string> = {
  continuous: "ต่อเนื่อง (อัตโนมัติ)",
  "single-shot": "ครั้งเดียว",
  manual: "ตั้งเอง",
  none: "ปิดโฟกัส",
};

function setupFocusTools(track: MediaStreamTrack | undefined) {
  const settings = (track?.getSettings?.() ?? {}) as { focusMode?: string; focusDistance?: number };
  focusRow.hidden = !cameraCaps.focusModes;
  selFocus.replaceChildren();
  for (const m of cameraCaps.focusModes ?? []) selFocus.append(new Option(FOCUS_LABEL[m] ?? m, m));
  if (settings.focusMode) selFocus.value = settings.focusMode;
  if (cameraCaps.focusDistance) {
    rngFocus.min = String(cameraCaps.focusDistance.min);
    rngFocus.max = String(cameraCaps.focusDistance.max);
    rngFocus.step = String(cameraCaps.focusDistance.step);
    rngFocus.value = String(settings.focusDistance ?? cameraCaps.focusDistance.min);
  }
  updateFocusDistVisibility();
}

function updateFocusDistVisibility() {
  focusDistRow.hidden = !(cameraCaps.focusDistance && selFocus.value === "manual");
  outFocus.textContent = `${Number(rngFocus.value).toFixed(2)} ม.`;
}

selFocus.addEventListener("change", () => {
  updateFocusDistVisibility();
  sharpTracker.push(0);
  void applyCameraConstraint(
    selFocus.value === "manual" && cameraCaps.focusDistance
      ? { focusMode: "manual", focusDistance: Number(rngFocus.value) }
      : { focusMode: selFocus.value },
  );
});
rngFocus.addEventListener("input", () => {
  outFocus.textContent = `${Number(rngFocus.value).toFixed(2)} ม.`;
  void applyCameraConstraint({ focusMode: "manual", focusDistance: Number(rngFocus.value) });
});

/** List the rear cameras the browser exposes; with two or more, offer a lens picker. */
async function listLenses() {
  let lenses: Lens[] = [];
  try {
    lenses = backLenses(await navigator.mediaDevices.enumerateDevices());
  } catch {
    /* some browsers refuse: no picker then */
  }
  const current = stream?.getVideoTracks()[0]?.getSettings?.().deviceId;
  selLens.replaceChildren();
  for (const l of lenses) selLens.append(new Option(l.name, l.deviceId));
  if (current && lenses.some((l) => l.deviceId === current)) selLens.value = current;
  lensRow.hidden = lenses.length < 2;
  lensHint.hidden = lenses.length >= 2;
  lensHint.textContent =
    "เบราว์เซอร์เปิดให้ใช้กล้องหลังเพียงตัวเดียว (ขึ้นกับรุ่นมือถือ) ถ้าภาพไม่คม ลองถอยมือถือให้ไกลขึ้นแล้วใช้ซูมแทนการเข้าใกล้";
  camTools.hidden = camTools.hidden && lenses.length < 2;
}

selLens.addEventListener("change", async () => {
  lensId = selLens.value;
  store.set("sodsod.lens", lensId);
  if (!stream) return;
  stopCamera();
  await startCamera().catch((e) => setStage("error", `เปลี่ยนเลนส์ไม่ได้: ${e instanceof Error ? e.message : String(e)}`, 6000));
});

async function applyCameraConstraint(c: Record<string, unknown>) {
  try {
    await stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [c as MediaTrackConstraintSet] });
  } catch {
    setStatus("กล้องนี้ปรับค่านี้ไม่ได้", true);
  }
}

function analyze() {
  if (!video.videoWidth || !chkAuto.checked || interaction) return;
  const { sx, sy, sw, sh } = cropRect(video.videoWidth, video.videoHeight, roi);
  probe.width = ANALYSIS_WIDTH;
  probe.height = Math.max(1, Math.round((ANALYSIS_WIDTH * sh) / sw));
  probeCtx.drawImage(video, sx, sy, sw, sh, 0, 0, probe.width, probe.height);
  const gray = toGray(probeCtx.getImageData(0, 0, probe.width, probe.height).data);
  const r = detector.push(gray, performance.now());
  tuner.observe(r.changed);
  if (analyzedFrames % 5 === 0 && !sharpRow.hidden && prefs.view !== "none" && layout === "normal") measureSharpness();
  if (r.action !== "idle") lastActiveAt = performance.now();
  if (shouldAutoStop({ lastActiveAt, now: performance.now(), afterMin: prefs.idleStopMin })) {
    stopCamera();
    setStage("off", `หยุดกล้องเอง: ไม่มีข้อความใหม่ ${prefs.idleStopMin} นาที กด “เปิดกล้อง” เพื่อเล่นต่อ`);
    return;
  }
  if (++analyzedFrames % 20 === 0) syncTuned();
  if (analyzedFrames % 10 === 0) detector.configure({ stableMs: effectiveStableMs() });
  if (!inFlight && performance.now() >= holdStageUntil) {
    setStage(detectorStage(r.action), `${STAGES[detectorStage(r.action)].label} · เปลี่ยน ${(r.changed * 100).toFixed(2)}%`);
  }
  if (r.action === "send") void translateFrame();
}

/** Rate how sharp the box looks right now, so the lens, zoom and distance can be tuned by eye. */
function measureSharpness() {
  const { sx, sy, sw, sh } = cropRect(video.videoWidth, video.videoHeight, roi);
  sharpProbe.width = 256;
  sharpProbe.height = Math.max(8, Math.round((256 * sh) / sw));
  sharpCtx.drawImage(video, sx, sy, sw, sh, 0, 0, sharpProbe.width, sharpProbe.height);
  const gray = toGray(sharpCtx.getImageData(0, 0, sharpProbe.width, sharpProbe.height).data);
  const { percent } = sharpTracker.push(sharpness(gray, sharpProbe.width, sharpProbe.height));
  meterSharp.value = percent;
  outSharp.textContent = `${percent}%`;
}

function captureRoi(): { mimeType: string; data: string } {
  const { sx, sy, sw, sh } = cropRect(video.videoWidth, video.videoHeight, roi);
  const { maxWidth, quality } = CAPTURE[mode];
  const { width, height } = fitWidth(sw, sh, maxWidth);
  capture.width = width;
  capture.height = height;
  captureCtx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  const url = capture.toDataURL("image/jpeg", quality);
  if (!sharpRow.hidden) sentPreview.src = url; // exactly what the model gets
  const data = url.split(",")[1] ?? "";
  return { mimeType: "image/jpeg", data };
}

// ---- translation -----------------------------------------------------------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The box at the camera's own resolution (not shrunk), for the Mac to read. */
function captureBlob(): Promise<Blob | undefined> {
  const { sx, sy, sw, sh } = cropRect(video.videoWidth, video.videoHeight, roi);
  const { width, height } = fitWidth(sw, sh, 1600);
  capture.width = width;
  capture.height = height;
  captureCtx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  return new Promise((resolve) => capture.toBlob((b) => resolve(b ?? undefined), "image/jpeg", 0.85));
}

function routeLabel(url: string): string {
  return /trycloudflare\.com$/.test(new URL(url).hostname) ? "ผ่านอุโมงค์" : "ตรงในบ้าน";
}

/** Probe all the Mac's routes and use the quickest that answers (a no-op when there is only one). */
async function chooseRoute(): Promise<boolean> {
  if (!ocrAgent || ocrRoutes.length < 2) return true;
  const best = await pickFastest(ocrRoutes, (u) => probeHealth(u));
  if (!best) return false;
  ocrAgent = { ...ocrAgent, url: best };
  showAgentStatus();
  return true;
}

function showAgentStatus() {
  ocrStatus.textContent = !prefs.macOcr
    ? "ปิดอยู่: ส่งภาพให้ Gemini อ่านเอง"
    : ocrAgent
      ? agentHealth.shouldTry(performance.now())
        ? `Mac ออนไลน์ (${routeLabel(ocrAgent.url)}): อ่านข้อความบน Mac แล้วส่งแค่ข้อความให้ Gemini`
        : "Mac ไม่ตอบ: ใช้การส่งภาพชั่วคราว แล้วจะลองใหม่เอง"
      : "ไม่พบ Mac (เปิดโปรแกรม OCR บน Mac แล้วรีโหลดหน้านี้): ส่งภาพให้ Gemini อ่านเอง";
}

/**
 * Translate what the camera sees now. With the Mac online the text is read there first (about 60 ms),
 * so only text goes to the model, and a box that is the same as the last one costs nothing. If the Mac
 * does not answer quickly we simply send the picture as before.
 */
async function translateFrame(manual = false) {
  const seq = ++frameSeq;
  if (prefs.macOcr && ocrAgent && agentHealth.shouldTry(performance.now())) {
    const startedAt = performance.now();
    const blob = await captureBlob();
    if (seq !== frameSeq) return; // a newer frame has taken over
    if (blob) {
      try {
        const r = await readViaAgent({ url: ocrAgent.url, token: ocrAgent.token, image: blob });
        agentHealth.succeeded();
        ocrEma.push(performance.now() - startedAt);
        if (seq !== frameSeq) return;
        // The read started before the picture had been still for the full wait; if it moved meanwhile, drop this
        // reading and let the detector send again once it settles.
        if (!manual && detector.lastChangeAt() > startedAt) {
          detector.rearm();
          return;
        }
        lastOcrMs = r.ms;
        if (!sharpRow.hidden) {
          const old = sentPreview.src;
          sentPreview.src = URL.createObjectURL(blob);
          if (old.startsWith("blob:")) URL.revokeObjectURL(old);
        }
        const { speaker, text } = mode === "dialogue" ? splitSpeaker(r.text) : { speaker: undefined, text: r.text.trim() };
        if (!text) {
          setStage("idle", "ไม่พบข้อความในกรอบ", 2000);
          return;
        }
        const sameConversation = Date.now() - lastTranslateAt < CONVERSATION_GAP_MS;
        if (!manual && mode === "dialogue" && sameConversation && isSameBox(lastOcrText, text)) {
          ocrSkips += 1;
          setStage("dup", `ข้าม: กล่องเดิม (ไม่เสียเงิน ${ocrSkips} ครั้ง)`, 1500);
          return;
        }
        // Text that is still typing out (it grew since the last reading), or that stops mid-sentence and has
        // not yet been read twice the same, is not ready: look again shortly instead of paying for a half line.
        if (!manual && mode === "dialogue") {
          const now = performance.now();
          const earlier = lastRead && now - lastRead.at < 3000 ? lastRead.text : undefined;
          lastRead = { text, at: now };
          const typing = isGrowth(earlier, text);
          const unsettled = !isConfirmed(earlier, text) && !looksComplete(text);
          if ((typing || unsettled) && readsThisBox < MAX_READS_PER_BOX) {
            readsThisBox += 1;
            detector.rearm();
            setStage("waiting", "ข้อความกำลังพิมพ์… รออ่านซ้ำ", 600);
            return;
          }
        }
        readsThisBox = 0;
        lastRead = undefined;
        await translate({ text, speaker, fromOcr: true });
        return;
      } catch {
        agentHealth.failed(performance.now());
        showAgentStatus();
        // Another route may still work (e.g. left the home Wi-Fi: the tunnel does): look, and switch if so.
        void chooseRoute().then((ok) => {
          if (ok && ocrRoutes.length > 1) agentHealth.succeeded();
          showAgentStatus();
        });
        if (seq !== frameSeq) return;
        // fall through: send the picture
      }
    }
  }
  await translate({ image: captureRoi() });
}

async function translate(source: { image?: { mimeType: string; data: string }; text?: string; speaker?: string; fromOcr?: boolean }) {
  inFlight?.abort(); // newest frame wins
  const ctl = new AbortController();
  inFlight = ctl;

  const reqMode = mode;
  // Menus/quests are not part of the conversation, so they never reset (or join) it.
  const reset = reqMode === "dialogue" && (forceReset || Date.now() - lastTranslateAt > CONVERSATION_GAP_MS);
  if (reqMode === "dialogue") forceReset = false;
  const { fromOcr, ...payload } = source;
  const body = {
    sessionId,
    ...payload,
    reset,
    nameStyle,
    mode: reqMode,
    ...(game ? { game } : {}),
    ...(reqMode === "dialogue" ? { imageDetail } : {}),
  };
  const started = performance.now();
  let firstTokenMs: number | undefined;
  setStage("busy");

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const last = await streamTranslate({
          secret,
          geminiKey,
          body,
          signal: ctl.signal,
          onUpdate: (u) => {
            if (firstTokenMs === undefined && u.th) firstTokenMs = performance.now() - started;
            render(u, reqMode);
          },
        });
        if (last?.done && !last.noText) {
          if (reqMode === "dialogue") {
            // Learn from every result, even in manual mode, so switching to auto starts well-informed.
            const kind = tuner.learn(lastDialogueEn, last.en);
            store.set("sodsod.autostate", JSON.stringify(tuner.saved()));
            syncTuned();
            if (autoTune && kind === "partial") {
              setStatus(`ส่งตอนข้อความยังพิมพ์ไม่จบ: เพิ่มเวลารอเป็น ${Math.round(tuner.state.stableMs)} ms`);
            }
            lastDialogueEn = last.en;
            lastTranslateAt = Date.now();
            if (fromOcr && source.text !== undefined) lastOcrText = source.text;
            dialogueCalls += 1;
            if (last.duplicate) repeatedCalls += 1;
          }
          if (!last.duplicate) addLog(last, reqMode);
          const total = Math.round(performance.now() - started);
          const cached = last.usage?.cachedTokens
            ? ` · แคช ${last.usage.cachedTokens}/${last.usage.inputTokens} token`
            : " · ไม่ได้ใช้แคช";
          const repeats = repeatedCalls > 0 ? ` · ซ้ำ ${repeatedCalls}/${dialogueCalls} ครั้ง` : "";
          const ocr = fromOcr && lastOcrMs !== undefined ? `OCR Mac ${Math.round(lastOcrMs)} ms · ` : "";
          setStatus(`${ocr}คำแรก ${Math.round(firstTokenMs ?? total)} ms · รวม ${total} ms${cached}${repeats}`);
          setStage(last.duplicate ? "dup" : "ok", undefined, 1500);
          if (!last.duplicate && prefs.haptics) navigator.vibrate?.(40);
        }
        break;
      } catch (e) {
        if (e instanceof ApiError && e.code === "rate_limited" && attempt === 0) {
          await sleep(e.retryAfterMs ?? 800);
          if (ctl.signal.aborted) return;
          continue;
        }
        throw e;
      }
    }
  } catch (e) {
    if (ctl.signal.aborted) return;
    if (e instanceof ApiError && e.code === "unauthorized") {
      setStage("error", "รหัสผ่านไม่ถูกต้อง: ใส่ใน ตั้งค่า / ทดสอบ", 6000);
      inSecret.closest("details")?.setAttribute("open", "");
    } else if (e instanceof ApiError && e.code === "byo_key_required") {
      setStage("error", "รหัสนี้ต้องใส่ Gemini API key ของคุณใน ตั้งค่า", 8000);
      inGeminiKey.closest("details")?.setAttribute("open", "");
    } else if (e instanceof ApiError && e.code === "budget_exceeded") {
      setStage("error", "ถึงเพดานงบประจำวันแล้ว", 6000);
    } else {
      setStage("error", `ผิดพลาด: ${e instanceof Error ? e.message : String(e)}`, 6000);
    }
  } finally {
    if (inFlight === ctl) inFlight = undefined;
    void refreshUsage();
  }
}

// ---- wiring ----------------------------------------------------------------
function setView(view: UiPrefs["view"]) {
  prefs = { ...prefs, view };
  savePrefs();
  applyPrefs();
}
btnViewCamera.addEventListener("click", () => setView("camera"));
btnViewBox.addEventListener("click", () => setView("box"));
btnViewNone.addEventListener("click", () => setView("none"));

for (const q of Object.keys(QUALITY_LABEL) as CameraQuality[]) selQuality.append(new Option(QUALITY_LABEL[q], q));
selQuality.addEventListener("change", async () => {
  updatePrefs({ cameraQuality: selQuality.value as CameraQuality });
  if (stream) {
    stopCamera();
    await startCamera().catch((e) => setStage("error", `เปิดกล้องไม่ได้: ${e instanceof Error ? e.message : String(e)}`, 6000));
  }
});
selIdle.addEventListener("change", () => {
  const v = Number(selIdle.value);
  if ((IDLE_STOP_CHOICES as readonly number[]).includes(v)) updatePrefs({ idleStopMin: v });
});
btnFull.addEventListener("click", () => setLayout(layout === "full" ? "normal" : "full"));
video.addEventListener("resize", updateGeometry);

function updatePrefs(patch: Partial<UiPrefs>) {
  prefs = parsePrefs(serializePrefs({ ...prefs, ...patch })); // re-validated: sizes stay in range
  savePrefs();
  applyPrefs();
}
chkMacOcr.addEventListener("change", () => {
  updatePrefs({ macOcr: chkMacOcr.checked });
  showAgentStatus();
});
rngFont.addEventListener("input", () => updatePrefs({ fontScale: Number(rngFont.value) }));
selContrast.addEventListener("change", () => updatePrefs({ contrast: selContrast.value === "high" ? "high" : "normal" }));
chkEn.addEventListener("change", () => updatePrefs({ showEnglish: chkEn.checked }));
chkHaptic.addEventListener("change", () => updatePrefs({ haptics: chkHaptic.checked }));

rngZoom.addEventListener("input", () => {
  if (!cameraCaps.zoom) return;
  const z = clampZoom(Number(rngZoom.value), cameraCaps.zoom);
  outZoom.textContent = z.toFixed(1);
  detector.reset();
  void applyCameraConstraint({ zoom: z });
});
btnTorch.addEventListener("click", () => {
  torchOn = !torchOn;
  btnTorch.setAttribute("aria-pressed", String(torchOn));
  void applyCameraConstraint({ torch: torchOn });
});

btnAutoBox.addEventListener("click", () => {
  if (!stream || !video.videoWidth) {
    setStage("idle", "เปิดกล้องก่อนจึงจะจัดกรอบอัตโนมัติได้", 3000);
    return;
  }
  probe.width = 240;
  probe.height = Math.max(1, Math.round((240 * video.videoHeight) / video.videoWidth));
  probeCtx.drawImage(video, 0, 0, probe.width, probe.height);
  const found = detectTextBox(toGray(probeCtx.getImageData(0, 0, probe.width, probe.height).data), probe.width, probe.height);
  if (!found) {
    setStage("waiting", "หาข้อความในภาพไม่เจอ: ลองให้กล่องข้อความขึ้นก่อน หรือตีกรอบเอง", 4000);
    return;
  }
  prevRoi = roi;
  roi = found;
  saveRoi();
  detector.reset();
  drawOverlay();
  btnUndoBox.hidden = false;
  setStage("idle", "จัดกรอบให้แล้ว: ถ้าไม่ตรงกด “ยกเลิกการจัด” หรือลากปรับเอง", 5000);
});
btnUndoBox.addEventListener("click", () => {
  if (!prevRoi) return;
  roi = prevRoi;
  prevRoi = undefined;
  btnUndoBox.hidden = true;
  saveRoi();
  detector.reset();
  drawOverlay();
});

btnCopyLog.addEventListener("click", async () => {
  const text = formatLog(logEntries, { english: prefs.showEnglish });
  try {
    await navigator.clipboard.writeText(text);
    btnCopyLog.textContent = "คัดลอกแล้ว ✓";
  } catch {
    btnCopyLog.textContent = "คัดลอกไม่ได้ (ใช้ดาวน์โหลดแทน)";
  }
  setTimeout(() => (btnCopyLog.textContent = "คัดลอกทั้งหมด"), 2000);
});
btnSaveLog.addEventListener("click", () => {
  const blob = new Blob([formatLog(logEntries, { english: prefs.showEnglish })], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `sodsod-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

btnModeDialogue.addEventListener("click", () => setMode("dialogue"));
btnModeScreen.addEventListener("click", () => setMode("screen"));

btnCamera.addEventListener("click", async () => {
  if (stream) return stopCamera();
  try {
    await startCamera();
  } catch (e) {
    setStatus(`เปิดกล้องไม่ได้: ${e instanceof Error ? e.message : String(e)} (ต้องใช้ HTTPS และอนุญาตกล้อง)`, true);
  }
});

btnNow.addEventListener("click", () => {
  if (!stream) return;
  detector.reset();
  void translateFrame(true);
});

btnReset.addEventListener("click", async () => {
  forceReset = true;
  lastDialogueEn = undefined;
  lastOcrText = undefined;
  lastRead = undefined;
  readsThisBox = 0;
  detector.reset();
  speakerEl.textContent = "";
  thEl.textContent = "เริ่มบทสนทนาใหม่";
  enEl.textContent = "";
  try {
    await fetch("/api/reset", {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders({ secret, geminiKey }) },
      body: JSON.stringify({ sessionId }),
    });
  } catch {
    /* the next translate carries reset:true anyway */
  }
});

btnText.addEventListener("click", () => {
  const text = inText.value.trim();
  if (text) void translate({ text });
});

/** Ask the server who this code belongs to, and fill in the game list and the key box to match. */
async function loadMe() {
  me = await fetchMe({ secret, geminiKey });
  ocrAgent = me?.ocr ? { url: me.ocr.url, token: me.ocr.token } : undefined;
  ocrRoutes = me?.ocr ? (me.ocr.urls?.length ? me.ocr.urls : [me.ocr.url]) : [];
  if (ocrAgent) agentHealth.succeeded();
  showAgentStatus();
  void chooseRoute();
  selGame.replaceChildren();
  if (!me) {
    whoami.textContent = secret ? "รหัสไม่ถูกต้อง หรือยังเชื่อมต่อเซิร์ฟเวอร์ไม่ได้" : "ใส่รหัสเข้าใช้งานที่เจ้าของให้";
    byoRow.hidden = true;
    evalLink.hidden = true;
    return;
  }
  whoami.textContent = me.owner ? "เข้าสู่ระบบเป็นเจ้าของ" : `สวัสดี ${me.name}`;
  byoRow.hidden = !me.byoRequired;
  evalLink.hidden = !me.owner;
  for (const g of me.games) selGame.append(new Option(g.name, g.id));
  const known = me.games.some((g) => g.id === game);
  game = known ? game : (me.defaultGame ?? me.games[0]?.id ?? "");
  selGame.value = game;
}

inSecret.value = secret;
inSecret.addEventListener("change", () => {
  secret = inSecret.value.trim();
  store.set("sodsod.secret", secret);
  /** Show which build this is, and offer a reload if the server has moved on to a newer one. */
async function showVersion() {
  const versionEl = $("version");
  const btnUpdate = $<HTMLButtonElement>("btnUpdate");
  versionEl.textContent = formatVersion({ version: __APP_VERSION__, builtAt: __BUILD_TIME__ });
  try {
    const h = (await (await fetch("/api/health", { cache: "no-store" })).json()) as { version?: string; revision?: string };
    versionEl.textContent = formatVersion({ version: __APP_VERSION__, builtAt: __BUILD_TIME__, revision: h.revision });
    btnUpdate.hidden = !isStale(__APP_VERSION__, h.version);
  } catch {
    /* offline: keep the page's own stamp */
  }
  btnUpdate.addEventListener("click", () => location.reload());
}
void showVersion();

// The Mac's tunnel address changes whenever it restarts, and the Mac may come online later: ask again now and then.
setInterval(async () => {
  if (!stream || !secret) return;
  const fresh = await fetchMe({ secret, geminiKey });
  if (fresh) {
    const routes = fresh.ocr ? (fresh.ocr.urls?.length ? fresh.ocr.urls : [fresh.ocr.url]) : [];
    const changed = routes.join(" ") !== ocrRoutes.join(" ");
    ocrRoutes = routes;
    if (!fresh.ocr) ocrAgent = undefined;
    else if (changed || !ocrAgent) ocrAgent = { url: fresh.ocr.url, token: fresh.ocr.token };
    if (changed) {
      if (ocrAgent) agentHealth.succeeded();
      showAgentStatus();
    }
    void chooseRoute(); // conditions change (left the home Wi-Fi, came back): pick again
  }
}, 90_000);

void loadMe().then(() => {
    void refreshUsage();
    void warmUp();
  });
});

inGeminiKey.value = geminiKey;
inGeminiKey.addEventListener("change", () => {
  geminiKey = inGeminiKey.value.trim();
  store.set("sodsod.gkey", geminiKey);
  void refreshUsage();
});

selGame.addEventListener("change", () => {
  game = selGame.value;
  store.set("sodsod.game", game);
  forceReset = true; // a different game is a different conversation
  lastOcrText = undefined;
  detector.reset();
  setStage("idle", `เปลี่ยนเกมเป็น ${selGame.selectedOptions[0]?.textContent ?? game}`, 3000);
  void warmUp();
});

selName.value = nameStyle;
selName.addEventListener("change", () => {
  nameStyle = selName.value === "english" ? "english" : "thai";
  store.set("sodsod.name", nameStyle);
});

selDetail.value = imageDetail;
selDetail.addEventListener("change", () => {
  imageDetail = selDetail.value === "low" ? "low" : "medium";
  store.set("sodsod.detail", imageDetail);
});

chkTune.addEventListener("change", () => {
  autoTune = chkTune.checked;
  store.set("sodsod.autotune", autoTune ? "1" : "0");
  if (autoTune) syncTuned();
  showTuning();
});

rngStable.addEventListener("input", () => {
  if (autoTune) return;
  stableMs = Number(rngStable.value);
  outStable.textContent = String(stableMs);
  store.set("sodsod.stableMs", String(stableMs));
  detector.configure(detectorSettings());
});

rngSens.addEventListener("input", () => {
  if (autoTune) return;
  sensitivity = Number(rngSens.value);
  outSens.textContent = sensitivity.toFixed(1);
  store.set("sodsod.sens", String(sensitivity));
  detector.configure(detectorSettings());
});

if (autoTune) {
  stableMs = tuner.state.stableMs;
  detector.configure(detectorSettings());
}
showTuning();

new ResizeObserver(sizeOverlay).observe(videoWrap);
applyPrefs();
setMode(mode, true);
setStage("off");
if ("serviceWorker" in navigator) void navigator.serviceWorker.register("./sw.js").catch(() => {});
sizeOverlay();
void loadMe().then(() => {
  void refreshUsage();
  if (secret) void warmUp();
});
