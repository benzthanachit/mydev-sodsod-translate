import { summarize, worstCases, type CaseResult, type Rating, type Scores } from "./eval-summary";

// ---- types (mirror the server's JSON; the page does not import server code) ----
interface PackItem {
  id: string;
  label: string;
  mode: "dialogue" | "screen";
  speaker?: string;
  source: string;
  prompt: string;
}

interface Violation {
  kind: string;
  detail: string;
}

interface ScoreResult {
  parsed: { speaker?: string; en: string; th: string };
  violations: Violation[];
  baseline: { th: string };
  judge?: { candidate: Scores; baseline: Scores; comment: string };
  judgeError?: string;
  costUsd: number;
}

interface Saved {
  output: string;
  latency: string;
  rating?: Rating;
  result?: ScoreResult;
}

type Variant = "full" | "compact";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const evModel = $<HTMLInputElement>("evModel");
const evVariant = $<HTMLSelectElement>("evVariant");
const evSecret = $<HTMLInputElement>("evSecret");
const evJudge = $<HTMLInputElement>("evJudge");
const evSummary = $("evSummary");
const evCases = $("evCases");
const evStatus = $("evStatus");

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
  remove: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { class: cls, ...rest } = props as { class?: string } & Record<string, unknown>;
  if (cls) node.className = cls;
  Object.assign(node, rest);
  node.append(...children);
  return node;
}

// ---- state -----------------------------------------------------------------
let secret = store.get("sodsod.secret") ?? "";
let model = store.get("sodsod.eval.model") ?? "";
let variant: Variant = store.get("sodsod.eval.variant") === "compact" ? "compact" : "full";
let pack: PackItem[] = [];
let saved: Record<string, Saved> = {};

const storageKey = () => `sodsod.eval.data.${model.trim() || "model"}.${variant}`;

function load() {
  try {
    saved = JSON.parse(store.get(storageKey()) ?? "{}") as Record<string, Saved>;
  } catch {
    saved = {};
  }
}
const persist = () => store.set(storageKey(), JSON.stringify(saved));

function setStatus(text: string, isError = false) {
  evStatus.textContent = text;
  evStatus.classList.toggle("error", isError);
}

const headers = (): Record<string, string> => (secret ? { "x-app-secret": secret } : {});

// ---- api -------------------------------------------------------------------
async function apiError(res: Response): Promise<Error> {
  try {
    const j = (await res.json()) as { error?: string; message?: string };
    if (res.status === 401) return new Error("รหัสผ่านไม่ถูกต้อง (ใส่ในช่อง รหัสผ่านแอพ)");
    if (j.error === "budget_exceeded") return new Error("ถึงเพดานงบประจำวันแล้ว");
    return new Error(j.message ?? `HTTP ${res.status}`);
  } catch {
    return new Error(`HTTP ${res.status}`);
  }
}

async function fetchPack(): Promise<PackItem[]> {
  const res = await fetch(`/api/eval/pack?variant=${variant}`, { headers: headers() });
  if (!res.ok) throw await apiError(res);
  return ((await res.json()) as { cases: PackItem[] }).cases;
}

async function score(item: PackItem, output: string): Promise<ScoreResult> {
  const res = await fetch("/api/eval/score", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers() },
    body: JSON.stringify({ caseId: item.id, variant, output, judge: evJudge.checked }),
  });
  if (!res.ok) throw await apiError(res);
  return (await res.json()) as ScoreResult;
}

// ---- helpers ---------------------------------------------------------------
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h("textarea", { value: text });
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function toCaseResults(): CaseResult[] {
  const out: CaseResult[] = [];
  for (const [caseId, s] of Object.entries(saved)) {
    if (!s.result) continue;
    const latency = Number(s.latency.replace(",", "."));
    out.push({
      caseId,
      rating: s.rating,
      violations: s.result.violations.length,
      candidate: s.result.judge?.candidate,
      baseline: s.result.judge?.baseline,
      latencyS: Number.isFinite(latency) && latency > 0 ? latency : undefined,
    });
  }
  return out;
}

const pct = (x: number | undefined) => (x === undefined ? "–" : `${Math.round(x * 100)}%`);
const num = (x: number | undefined, d = 1) => (x === undefined ? "–" : x.toFixed(d));
const signed = (x: number) => (x > 0 ? `+${x.toFixed(1)}` : x.toFixed(1));

// ---- rendering -------------------------------------------------------------
function renderSummary() {
  const results = toCaseResults();
  const s = summarize(results);
  evSummary.replaceChildren();
  evSummary.append(h("strong", {}, `ตรวจแล้ว ${s.n}/${pack.length} เคส`));

  if (s.n === 0) {
    evSummary.append(h("p", { class: "tip" }, "ยังไม่มีผล: เริ่มจากเคสแรกด้านล่าง"));
    return;
  }

  const facts = h("ul", { class: "facts" });
  facts.append(
    h("li", {}, `ผ่านกฎตายตัว (ไม่มีข้อผิดพลาด): ${pct(s.cleanRate)} · เฉลี่ย ${num(s.avgViolations, 2)} ข้อ/เคส`),
    h("li", {}, `คุณให้ "ใช้ได้": ${pct(s.okRate)} · "ใช้ได้+พอได้": ${pct(s.okOrMehRate)} (จาก ${s.rated} เคสที่ให้คะแนน)`),
    h("li", {}, `เวลาเฉลี่ยของโมเดลในเครื่อง: ${s.avgLatencyS === undefined ? "–" : `${num(s.avgLatencyS)} วิ`}`),
  );
  evSummary.append(facts);

  if (s.candidate && s.baseline && s.gap) {
    const rows: Array<[string, keyof Scores]> = [
      ["ความหมายถูกต้อง", "accuracy"],
      ["ภาษาไทยลื่นไหล", "fluency"],
      ["น้ำเสียงตัวละคร", "voice"],
      ["ใช้ศัพท์ตาม glossary", "glossary"],
    ];
    const table = h("table", { class: "scores" });
    table.append(h("tr", {}, h("th", {}, "คะแนนเฉลี่ย (1-5)"), h("th", {}, "ในเครื่อง"), h("th", {}, "Gemini"), h("th", {}, "ต่าง")));
    for (const [label, key] of rows) {
      table.append(
        h("tr", {}, h("td", {}, label), h("td", {}, num(s.candidate[key])), h("td", {}, num(s.baseline[key])), h("td", {}, signed(s.gap[key]))),
      );
    }
    evSummary.append(table, h("p", { class: "tip" }, "คะแนนจาก Gemini เป็นตัวช่วยคัดกรอง ไม่ใช่คำตัดสิน ให้ดูคำแปลจริงและกดให้คะแนนเองด้วย"));
  }

  const worst = worstCases(results, 5);
  if (worst.length > 0) {
    const list = h("p", { class: "tip" }, "เคสที่ควรดูก่อน: ");
    worst.forEach((id, i) => {
      const a = h("a", { href: `#case-${id}` }, id);
      list.append(a, i < worst.length - 1 ? ", " : "");
    });
    evSummary.append(list);
  }
}

function violationsView(vs: Violation[]): HTMLElement {
  if (vs.length === 0) return h("p", { class: "ok-line" }, "✓ ผ่านกฎตายตัวทุกข้อ");
  const ul = h("ul", { class: "viol" });
  for (const v of vs) ul.append(h("li", {}, h("code", {}, v.kind), ` ${v.detail}`));
  return ul;
}

function resultView(r: ScoreResult): HTMLElement {
  const box = h("div", { class: "eval-result" });
  box.append(violationsView(r.violations));

  const cols = h("div", { class: "cols" });
  cols.append(
    h("div", {}, h("strong", {}, "ในเครื่อง"), h("pre", {}, r.parsed.th || "(ว่าง)")),
    h("div", {}, h("strong", {}, "Gemini"), h("pre", {}, r.baseline.th || "(ว่าง)")),
  );
  box.append(cols);

  if (r.judge) {
    const j = r.judge;
    const t = h("table", { class: "scores" });
    t.append(h("tr", {}, h("th", {}, ""), h("th", {}, "ถูกต้อง"), h("th", {}, "ลื่นไหล"), h("th", {}, "น้ำเสียง"), h("th", {}, "ศัพท์")));
    t.append(
      h("tr", {}, h("td", {}, "ในเครื่อง"), ...(["accuracy", "fluency", "voice", "glossary"] as const).map((k) => h("td", {}, String(j.candidate[k])))),
      h("tr", {}, h("td", {}, "Gemini"), ...(["accuracy", "fluency", "voice", "glossary"] as const).map((k) => h("td", {}, String(j.baseline[k])))),
    );
    box.append(t);
    if (j.comment) box.append(h("p", { class: "tip" }, j.comment));
  } else if (r.judgeError) {
    box.append(h("p", { class: "tip" }, `ไม่มีคะแนนเทียบ: ${r.judgeError}`));
  }
  return box;
}

function renderCase(item: PackItem): HTMLElement {
  const state = (saved[item.id] ??= { output: "", latency: "" });
  const card = h("article", { class: "eval-card", id: `case-${item.id}` });

  const badge = h("span", { class: `badge ${item.mode}` }, item.mode === "screen" ? "ภารกิจ/ไอเทม" : item.speaker ?? "บทสนทนา");
  card.append(h("header", {}, h("strong", {}, item.label), " ", badge));
  card.append(h("pre", { class: "source" }, item.source));

  const copyBtn = h("button", {}, `คัดลอก prompt (${item.prompt.length} ตัวอักษร)`);
  copyBtn.addEventListener("click", async () => {
    const ok = await copyText(item.prompt);
    setStatus(ok ? `คัดลอก prompt ของ ${item.id} แล้ว: ไปวางในโมเดลบนเครื่อง` : "คัดลอกไม่ได้ ลองกดค้างที่ข้อความใน prompt", !ok);
  });

  const output = h("textarea", { rows: 4, placeholder: "วางคำตอบของโมเดลในเครื่องที่นี่", value: state.output });
  output.addEventListener("input", () => {
    state.output = output.value;
    persist();
  });

  const latency = h("input", { type: "text", inputMode: "decimal", placeholder: "เวลา (วิ)", value: state.latency });
  latency.size = 8;
  latency.addEventListener("input", () => {
    state.latency = latency.value;
    persist();
    renderSummary();
  });

  const resultSlot = h("div", {});
  const show = () => {
    resultSlot.replaceChildren();
    if (state.result) resultSlot.append(resultView(state.result));
  };

  const checkBtn = h("button", { class: "primary" }, "ตรวจ");
  checkBtn.addEventListener("click", async () => {
    if (!output.value.trim()) return setStatus("วางคำตอบของโมเดลก่อน", true);
    checkBtn.disabled = true;
    setStatus(`กำลังตรวจ ${item.id}…`);
    try {
      state.result = await score(item, output.value);
      persist();
      show();
      renderSummary();
      setStatus(`ตรวจแล้ว (ค่า Gemini ครั้งนี้ ~$${state.result.costUsd.toFixed(4)})`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e), true);
    } finally {
      checkBtn.disabled = false;
    }
  });

  const ratings: Array<[Rating, string]> = [
    ["ok", "ใช้ได้"],
    ["meh", "พอได้"],
    ["bad", "ไม่ผ่าน"],
  ];
  const ratingBtns = ratings.map(([value, text]) => {
    const b = h("button", { class: "rate" }, text);
    b.addEventListener("click", () => {
      state.rating = state.rating === value ? undefined : value;
      persist();
      paintRatings();
      renderSummary();
    });
    return [value, b] as const;
  });
  const paintRatings = () => {
    for (const [value, b] of ratingBtns) {
      b.classList.toggle("active", state.rating === value);
      b.setAttribute("aria-pressed", String(state.rating === value));
    }
  };
  paintRatings();

  card.append(
    h("div", { class: "row" }, copyBtn),
    output,
    h("div", { class: "row" }, latency, checkBtn, ...ratingBtns.map(([, b]) => b)),
    resultSlot,
  );
  show();
  return card;
}

function renderCases() {
  evCases.replaceChildren(...pack.map(renderCase));
  renderSummary();
}

async function reload() {
  load();
  setStatus("กำลังโหลดเคสทดสอบ…");
  try {
    pack = await fetchPack();
    renderCases();
    setStatus(`พร้อม: ${pack.length} เคส · prompt แบบ ${variant === "full" ? "เต็ม" : "compact"}`);
  } catch (e) {
    pack = [];
    renderCases();
    setStatus(e instanceof Error ? e.message : String(e), true);
  }
}

// ---- wiring ----------------------------------------------------------------
evModel.value = model;
evModel.addEventListener("change", () => {
  model = evModel.value;
  store.set("sodsod.eval.model", model);
  void reload();
});

evVariant.value = variant;
evVariant.addEventListener("change", () => {
  variant = evVariant.value === "compact" ? "compact" : "full";
  store.set("sodsod.eval.variant", variant);
  void reload();
});

evSecret.value = secret;
evSecret.addEventListener("change", () => {
  secret = evSecret.value.trim();
  store.set("sodsod.secret", secret);
  void reload();
});

$("evExport").addEventListener("click", async () => {
  const results = toCaseResults();
  const payload = { model: model || "model", variant, summary: summarize(results), results: saved };
  const ok = await copyText(JSON.stringify(payload, null, 2));
  setStatus(ok ? "คัดลอกผลสรุปแล้ว" : "คัดลอกไม่ได้", !ok);
});

$("evClear").addEventListener("click", () => {
  if (!confirm(`ล้างผลทั้งหมดของ "${model || "model"}" (${variant})?`)) return;
  store.remove(storageKey());
  saved = {};
  renderCases();
  setStatus("ล้างแล้ว");
});

void reload();
