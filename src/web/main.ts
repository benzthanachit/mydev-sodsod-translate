import { ApiError, streamTranslate, type ClientUpdate } from "./api";
import { StabilityDetector, toGray } from "./framediff";
import { cropRect, fitWidth, isUsableRoi, normalizeRect, parseRoi, type Point, type Roi } from "./roi";
import { PRESET_ROIS, dragRoi, hitTest, type Handle } from "./roi-edit";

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
const inText = $<HTMLTextAreaElement>("inText");
const selName = $<HTMLSelectElement>("selName");
const selDetail = $<HTMLSelectElement>("selDetail");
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
let stableMs = Number(store.get("sodsod.stableMs")) || 400;
let sensitivity = Number(store.get("sodsod.sens")) || 0.4; // percent of pixels
let nameStyle: "thai" | "english" = store.get("sodsod.name") === "english" ? "english" : "thai";
let imageDetail: "low" | "medium" = store.get("sodsod.detail") === "low" ? "low" : "medium";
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

// ---- ui helpers ------------------------------------------------------------
function setStatus(text: string, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

function render(u: ClientUpdate, m: Mode) {
  speakerEl.textContent = u.speaker ?? "";
  if (u.noText) {
    if (u.done) setStatus("ไม่พบข้อความในกรอบ");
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
}

/** Ask the server to build its prompt cache now, so the first translation is not the slow one. */
async function warmUp() {
  try {
    await fetch("/api/warmup", { method: "POST", headers: secret ? { "x-app-secret": secret } : {} });
  } catch {
    /* offline or not signed in yet: the first translation will build the cache itself */
  }
}

async function refreshUsage() {
  try {
    const res = await fetch("/api/usage", { headers: secret ? { "x-app-secret": secret } : {} });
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
    setStatus(
      mode === "screen"
        ? "โหมดภารกิจ/ไอเทม: ปรับกรอบให้คลุมข้อความ แล้วกด “แปลเลย”"
        : "โหมดบทสนทนา: แปลอัตโนมัติเมื่อข้อความนิ่ง",
    );
  }
  drawOverlay();
}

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
    saveRoi();
    detector.reset();
    drawOverlay();
  });
});

// ---- camera + analysis loop ------------------------------------------------
async function startCamera() {
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  videoWrap.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  hint.hidden = true;
  sizeOverlay();
  try {
    await navigator.wakeLock?.request("screen");
  } catch {
    /* not critical */
  }
  btnCamera.textContent = "ปิดกล้อง";
  btnNow.disabled = false;
  void warmUp();
  detector.reset();
  timer = window.setInterval(analyze, ANALYSIS_INTERVAL_MS);
  setStatus("กล้องพร้อม: ปรับกรอบให้คลุมข้อความที่ต้องการแปล");
}

function stopCamera() {
  if (timer) window.clearInterval(timer);
  timer = undefined;
  stream?.getTracks().forEach((t) => t.stop());
  stream = undefined;
  video.srcObject = null;
  hint.hidden = false;
  btnCamera.textContent = "เปิดกล้อง";
  btnNow.disabled = true;
  setStatus("ปิดกล้องแล้ว");
}

function analyze() {
  if (!video.videoWidth || !chkAuto.checked || interaction) return;
  const { sx, sy, sw, sh } = cropRect(video.videoWidth, video.videoHeight, roi);
  probe.width = ANALYSIS_WIDTH;
  probe.height = Math.max(1, Math.round((ANALYSIS_WIDTH * sh) / sw));
  probeCtx.drawImage(video, sx, sy, sw, sh, 0, 0, probe.width, probe.height);
  const gray = toGray(probeCtx.getImageData(0, 0, probe.width, probe.height).data);
  const r = detector.push(gray, performance.now());
  const label = { send: "ส่งแปล", wait: "รอข้อความนิ่ง", idle: "นิ่ง/ไม่เปลี่ยน" }[r.action];
  if (!inFlight) setStatus(`${label} · เปลี่ยน ${(r.changed * 100).toFixed(2)}%`);
  if (r.action === "send") void translate({ image: captureRoi() });
}

function captureRoi(): { mimeType: string; data: string } {
  const { sx, sy, sw, sh } = cropRect(video.videoWidth, video.videoHeight, roi);
  const { maxWidth, quality } = CAPTURE[mode];
  const { width, height } = fitWidth(sw, sh, maxWidth);
  capture.width = width;
  capture.height = height;
  captureCtx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  const data = capture.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
  return { mimeType: "image/jpeg", data };
}

// ---- translation -----------------------------------------------------------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function translate(source: { image?: { mimeType: string; data: string }; text?: string }) {
  inFlight?.abort(); // newest frame wins
  const ctl = new AbortController();
  inFlight = ctl;

  const reqMode = mode;
  // Menus/quests are not part of the conversation, so they never reset (or join) it.
  const reset = reqMode === "dialogue" && (forceReset || Date.now() - lastTranslateAt > CONVERSATION_GAP_MS);
  if (reqMode === "dialogue") forceReset = false;
  const body = {
    sessionId,
    ...source,
    reset,
    nameStyle,
    mode: reqMode,
    ...(reqMode === "dialogue" ? { imageDetail } : {}),
  };
  const started = performance.now();
  let firstTokenMs: number | undefined;
  setStatus("กำลังแปล…");

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const last = await streamTranslate({
          secret,
          body,
          signal: ctl.signal,
          onUpdate: (u) => {
            if (firstTokenMs === undefined && u.th) firstTokenMs = performance.now() - started;
            render(u, reqMode);
          },
        });
        if (last?.done && !last.noText) {
          if (reqMode === "dialogue") {
            lastTranslateAt = Date.now();
            dialogueCalls += 1;
            if (last.duplicate) repeatedCalls += 1;
          }
          if (!last.duplicate) addLog(last, reqMode);
          const total = Math.round(performance.now() - started);
          const cached = last.usage?.cachedTokens
            ? ` · แคช ${last.usage.cachedTokens}/${last.usage.inputTokens} token`
            : " · ไม่ได้ใช้แคช";
          const repeat = last.duplicate ? " · ⚠ ซ้ำกับกล่องก่อนหน้า (เปลืองเปล่า)" : "";
          const repeats = repeatedCalls > 0 ? ` · ซ้ำ ${repeatedCalls}/${dialogueCalls} ครั้ง` : "";
          setStatus(`แปลแล้ว · คำแรก ${Math.round(firstTokenMs ?? total)} ms · รวม ${total} ms${cached}${repeat}${repeats}`);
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
      setStatus("รหัสผ่านไม่ถูกต้อง: ใส่ใน ตั้งค่า / ทดสอบ", true);
      inSecret.closest("details")?.setAttribute("open", "");
    } else if (e instanceof ApiError && e.code === "budget_exceeded") {
      setStatus("ถึงเพดานงบประจำวันแล้ว", true);
    } else {
      setStatus(`ผิดพลาด: ${e instanceof Error ? e.message : String(e)}`, true);
    }
  } finally {
    if (inFlight === ctl) inFlight = undefined;
    void refreshUsage();
  }
}

// ---- wiring ----------------------------------------------------------------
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
  void translate({ image: captureRoi() });
});

btnReset.addEventListener("click", async () => {
  forceReset = true;
  detector.reset();
  speakerEl.textContent = "";
  thEl.textContent = "เริ่มบทสนทนาใหม่";
  enEl.textContent = "";
  try {
    await fetch("/api/reset", {
      method: "POST",
      headers: { "content-type": "application/json", ...(secret ? { "x-app-secret": secret } : {}) },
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

inSecret.value = secret;
inSecret.addEventListener("change", () => {
  secret = inSecret.value.trim();
  store.set("sodsod.secret", secret);
  void refreshUsage();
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

rngStable.value = String(stableMs);
outStable.textContent = String(stableMs);
rngStable.addEventListener("input", () => {
  stableMs = Number(rngStable.value);
  outStable.textContent = String(stableMs);
  store.set("sodsod.stableMs", String(stableMs));
  detector = makeDetector();
});

rngSens.value = String(sensitivity);
outSens.textContent = sensitivity.toFixed(1);
rngSens.addEventListener("input", () => {
  sensitivity = Number(rngSens.value);
  outSens.textContent = sensitivity.toFixed(1);
  store.set("sodsod.sens", String(sensitivity));
  detector = makeDetector();
});

new ResizeObserver(sizeOverlay).observe(videoWrap);
setMode(mode, true);
sizeOverlay();
void refreshUsage();
if (secret) void warmUp();
