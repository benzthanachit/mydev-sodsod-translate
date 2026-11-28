import { ApiError, streamTranslate, type ClientUpdate } from "./api";
import { StabilityDetector, toGray } from "./framediff";
import { cropRect, fitWidth, isUsableRoi, normalizeRect, parseRoi, type Roi } from "./roi";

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
const chkAuto = $<HTMLInputElement>("chkAuto");
const inSecret = $<HTMLInputElement>("inSecret");
const inText = $<HTMLTextAreaElement>("inText");
const selName = $<HTMLSelectElement>("selName");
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

// ---- state -----------------------------------------------------------------
const ANALYSIS_WIDTH = 96;
const ANALYSIS_INTERVAL_MS = 100;
const SEND_MAX_WIDTH = 960;
const JPEG_QUALITY = 0.72;
/** No translation for this long = a new conversation (server history is cleared). */
const CONVERSATION_GAP_MS = 30_000;
const THB_PER_USD = 35;

let sessionId = store.get("sodsod.session") ?? "";
if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) {
  sessionId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  store.set("sodsod.session", sessionId);
}

let roi: Roi = parseRoi(store.get("sodsod.roi"));
let secret = store.get("sodsod.secret") ?? "";
let stableMs = Number(store.get("sodsod.stableMs")) || 400;
let sensitivity = Number(store.get("sodsod.sens")) || 0.4; // percent of pixels
let nameStyle: "thai" | "english" = store.get("sodsod.name") === "english" ? "english" : "thai";

let stream: MediaStream | undefined;
let timer: number | undefined;
let inFlight: AbortController | undefined;
let lastTranslateAt = 0;
let forceReset = false;
let dragStart: { x: number; y: number } | undefined;
let dragNow: { x: number; y: number } | undefined;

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

function render(u: ClientUpdate) {
  speakerEl.textContent = u.speaker ?? "";
  if (u.noText) {
    if (u.done) setStatus("ไม่พบข้อความบทสนทนาในกรอบ");
    return;
  }
  thEl.textContent = u.th || "…";
  thEl.classList.toggle("streaming", !u.done);
  enEl.textContent = u.en;
}

function addLog(u: ClientUpdate) {
  const li = document.createElement("li");
  const th = document.createElement("div");
  th.textContent = (u.speaker ? `${u.speaker}: ` : "") + u.th;
  const en = document.createElement("span");
  en.className = "en";
  en.textContent = u.en;
  li.append(th, en);
  logEl.prepend(li);
  while (logEl.children.length > 100) logEl.lastElementChild?.remove();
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

// ---- overlay (ROI box) -----------------------------------------------------
function sizeOverlay() {
  const r = videoWrap.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  overlay.width = Math.round(r.width * dpr);
  overlay.height = Math.round(r.height * dpr);
  drawOverlay();
}

function drawOverlay() {
  const ctx = overlay.getContext("2d")!;
  const W = overlay.width;
  const H = overlay.height;
  ctx.clearRect(0, 0, W, H);
  const box = dragStart && dragNow ? normalizeRect(dragStart, dragNow) : roi;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(0, 0, W, H);
  ctx.clearRect(box.x * W, box.y * H, box.w * W, box.h * H);
  ctx.strokeStyle = "#5eead4";
  ctx.lineWidth = 2 * (window.devicePixelRatio || 1);
  ctx.strokeRect(box.x * W, box.y * H, box.w * W, box.h * H);
}

function pointerPos(e: PointerEvent) {
  const r = overlay.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}

overlay.addEventListener("pointerdown", (e) => {
  overlay.setPointerCapture(e.pointerId);
  dragStart = dragNow = pointerPos(e);
  drawOverlay();
});
overlay.addEventListener("pointermove", (e) => {
  if (!dragStart) return;
  dragNow = pointerPos(e);
  drawOverlay();
});
overlay.addEventListener("pointerup", () => {
  if (dragStart && dragNow) {
    const next = normalizeRect(dragStart, dragNow);
    if (isUsableRoi(next)) {
      roi = next;
      store.set("sodsod.roi", JSON.stringify(roi));
      detector.reset();
    }
  }
  dragStart = dragNow = undefined;
  drawOverlay();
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
  detector.reset();
  timer = window.setInterval(analyze, ANALYSIS_INTERVAL_MS);
  setStatus("กล้องพร้อม: ลากกรอบรอบกล่องบทสนทนา");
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
  if (!video.videoWidth || !chkAuto.checked) return;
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
  const { width, height } = fitWidth(sw, sh, SEND_MAX_WIDTH);
  capture.width = width;
  capture.height = height;
  captureCtx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  const data = capture.toDataURL("image/jpeg", JPEG_QUALITY).split(",")[1] ?? "";
  return { mimeType: "image/jpeg", data };
}

// ---- translation -----------------------------------------------------------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function translate(source: { image?: { mimeType: string; data: string }; text?: string }) {
  inFlight?.abort(); // newest frame wins
  const ctl = new AbortController();
  inFlight = ctl;

  const reset = forceReset || Date.now() - lastTranslateAt > CONVERSATION_GAP_MS;
  forceReset = false;
  const body = { sessionId, ...source, reset, nameStyle };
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
            render(u);
          },
        });
        if (last?.done && !last.noText) {
          lastTranslateAt = Date.now();
          addLog(last);
          const total = Math.round(performance.now() - started);
          setStatus(`แปลแล้ว · คำแรก ${Math.round(firstTokenMs ?? total)} ms · รวม ${total} ms`);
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
});

selName.value = nameStyle;
selName.addEventListener("change", () => {
  nameStyle = selName.value === "english" ? "english" : "thai";
  store.set("sodsod.name", nameStyle);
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
sizeOverlay();
void refreshUsage();
