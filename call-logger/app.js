// Call logger — tracks tow / roadside-assistance calls on the phone.
// Storage is localStorage; everything is on-device. No network.

// ---------- Storage ----------

const STORAGE_KEY = "call-logger.v1";
const PREF_KEY    = "call-logger.pref";

function loadAll() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}
function saveAll(calls) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(calls));
}
function loadPref() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; }
}
function savePref(p) { localStorage.setItem(PREF_KEY, JSON.stringify(p)); }

const uid = () => "c_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ---------- Date helpers ----------

const FA_MONTHS = ["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"];

function pad(n) { return String(n).padStart(2, "0"); }
function fmtTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDateTime(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDuration(fromIso, toIso) {
  const a = new Date(fromIso).getTime();
  const b = toIso ? new Date(toIso).getTime() : Date.now();
  let s = Math.max(0, Math.floor((b - a) / 1000));
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60);   s -= m * 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
function hoursBetween(fromIso, toIso) {
  const a = new Date(fromIso).getTime();
  const b = toIso ? new Date(toIso).getTime() : Date.now();
  return Math.max(0, (b - a) / 3600000);
}
function sameDay(iso, ref = new Date()) {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() &&
         d.getMonth()    === ref.getMonth() &&
         d.getDate()     === ref.getDate();
}
function startOfDay(ref = new Date()) {
  const d = new Date(ref);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Persian digits for stat display
function faDigits(n) {
  return String(n).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
}

// ---------- Element refs ----------

const $ = (id) => document.getElementById(id);
const el = {
  // screens
  home:    $("screen-home"),
  call:    $("screen-call"),
  history: $("screen-history"),

  // home
  overnight:      $("overnight-banner"),
  overnightInfo:  $("overnight-info"),
  overnightOpen:  $("overnight-open"),
  activeCard:     $("active-card"),
  activeCallnum:  $("active-callnum"),
  activeStart:    $("active-start"),
  activeTimer:    $("active-timer"),
  activeOpen:     $("active-open"),
  statCount:      $("stat-count"),
  statKm:         $("stat-km"),
  statHours:      $("stat-hours"),
  startBtn:       $("start-btn"),
  callList:       $("call-list"),
  historyBtn:     $("history-btn"),
  menuBtn:        $("menu-btn"),

  // call form
  callBack:       $("call-back"),
  callDelete:     $("call-delete"),
  callTitle:      $("call-title"),
  callStartLabel: $("call-start-label"),
  fCallnum:       $("f-callnum"),
  fSub:           $("f-subscription"),
  fPhone:         $("f-phone"),
  fBrand:         $("f-brand"),
  fModel:         $("f-model"),
  fYear:          $("f-year"),
  fPickup:        $("f-pickup"),
  fEr:            $("f-er"),
  fDropoff:       $("f-dropoff"),
  fTow:           $("f-tow"),
  fNotes:         $("f-notes"),
  saveDraft:      $("save-draft"),
  finishBtn:      $("finish-btn"),

  // history
  historyBack:    $("history-back"),
  historyExport:  $("history-export"),
  historyList:    $("history-list"),
  historySub:     $("history-sub"),

  // menu
  menuDialog:     $("menu-dialog"),
  menuExport:     $("menu-export"),
  menuBackup:     $("menu-backup"),
  menuRestore:    $("menu-restore"),
  restoreInput:   $("restore-input"),
  menuClear:      $("menu-clear"),
  menuAbout:      $("menu-about"),
  menuClose:      $("menu-close"),
  aboutDialog:    $("about-dialog"),
  aboutClose:     $("about-close"),

  toast:          $("toast"),
};

// ---------- UI primitives ----------

let toastTimer = null;
function toast(msg, kind = "info") {
  el.toast.textContent = msg;
  el.toast.classList.toggle("error", kind === "error");
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2400);
}

function showScreen(id) {
  for (const s of document.querySelectorAll(".screen")) s.classList.remove("active");
  $(id).classList.add("active");
  window.scrollTo(0, 0);
}

// ---------- State ----------

let calls = loadAll();                          // all persisted calls
let editingId = null;                            // id of the call open on the form
let historyRange = "today";                      // "today" | "7" | "30" | "all"
let timerInterval = null;                        // for active-card ticking

function findCall(id) { return calls.find((c) => c.id === id); }
function upsertCall(call) {
  const i = calls.findIndex((c) => c.id === call.id);
  if (i >= 0) calls[i] = call; else calls.unshift(call);
  saveAll(calls);
}
function removeCall(id) {
  calls = calls.filter((c) => c.id !== id);
  saveAll(calls);
}

// ---------- Render: home ----------

function renderHome() {
  // Active call card (first open call started today or still open)
  const active = calls.find((c) => c.status === "open");
  if (active) {
    el.activeCard.classList.remove("hidden");
    el.activeCallnum.textContent = active.callNumber || "—";
    el.activeStart.textContent   = fmtDateTime(active.startedAt);
    startTimer(active.startedAt);
    el.activeOpen.onclick = () => openCall(active.id);
  } else {
    el.activeCard.classList.add("hidden");
    stopTimer();
  }

  // Overnight banner: open call started before today's midnight
  const now = new Date();
  const todayStart = startOfDay(now).toISOString();
  const overnight = calls.find((c) => c.status === "open" && c.startedAt < todayStart);
  if (overnight) {
    el.overnight.classList.remove("hidden");
    el.overnightInfo.textContent =
      `شماره: ${overnight.callNumber || "—"} · شروع ${fmtDateTime(overnight.startedAt)}`;
    el.overnightOpen.onclick = () => openCall(overnight.id);
  } else {
    el.overnight.classList.add("hidden");
  }

  // Today's stats
  const todays = calls.filter((c) => sameDay(c.startedAt, now));
  const totalKm = todays.reduce((a, c) => a + (num(c.erDistance) + num(c.towDistance)), 0);
  const totalHr = todays.reduce((a, c) => a + hoursBetween(c.startedAt, c.completedAt), 0);
  el.statCount.textContent = faDigits(todays.length);
  el.statKm.textContent    = faDigits(totalKm.toFixed(totalKm < 10 ? 1 : 0));
  el.statHours.textContent = totalHr.toFixed(1);

  // List
  const sortedToday = [...todays].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  renderCallList(el.callList, sortedToday);
}

function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

function renderCallList(container, list) {
  if (!list.length) {
    container.innerHTML = `<div class="empty-state">هیچ کالی ثبت نشده.</div>`;
    return;
  }
  container.innerHTML = "";
  for (const c of list) {
    const item = document.createElement("div");
    item.className = "call-item" + (c.status === "open" ? " open" : "");
    item.onclick = () => openCall(c.id);

    const km = num(c.erDistance) + num(c.towDistance);
    const vehParts = [c.vehicleBrand, c.vehicleModel, c.vehicleYear].filter(Boolean).join(" ");

    const metaLeft = [
      c.callNumber ? `#${c.callNumber}` : "<span class=\"call-callnum empty\">بی‌شماره</span>",
    ].join("");

    item.innerHTML = `
      <div class="call-left">
        <div class="call-callnum ${c.callNumber ? "" : "empty"}">${c.callNumber ? "#" + escapeHtml(c.callNumber) : "بی‌شماره"}</div>
        <div class="call-meta">
          <span>${escapeHtml(vehParts || "—")}</span>
          ${km > 0 ? `<span class="sep">·</span><span dir="ltr">${km.toFixed(1)} km</span>` : ""}
        </div>
      </div>
      <div class="call-right">
        <span class="call-badge ${c.status === "open" ? "badge-open" : "badge-done"}">
          ${c.status === "open" ? "باز" : "تمام"}
        </span>
        <span class="call-time">${fmtTime(c.startedAt)}${c.completedAt ? " → " + fmtTime(c.completedAt) : ""}</span>
      </div>
    `;
    container.appendChild(item);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
}

// Active-card live timer
function startTimer(fromIso) {
  stopTimer();
  const tick = () => { el.activeTimer.textContent = fmtDuration(fromIso); };
  tick();
  timerInterval = setInterval(tick, 1000);
}
function stopTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

// ---------- Call form ----------

function newCall() {
  const call = {
    id: uid(),
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: "open",
    callNumber: "",
    subscriptionType: "",
    memberPhone: "",
    vehicleBrand: "",
    vehicleModel: "",
    vehicleYear: "",
    pickupLocation: "",
    dropoffLocation: "",
    erDistance: "",
    towDistance: "",
    notes: "",
  };
  upsertCall(call);
  openCall(call.id);
}

function openCall(id) {
  const c = findCall(id);
  if (!c) { toast("کال پیدا نشد"); return; }
  editingId = id;

  el.callTitle.textContent      = c.status === "open" ? "کال باز" : "کال بسته";
  el.callStartLabel.textContent = fmtDateTime(c.startedAt) + (c.completedAt ? ` → ${fmtDateTime(c.completedAt)}` : "");
  el.finishBtn.textContent = c.status === "open" ? "پایان کال" : "ذخیره";

  el.fCallnum.value  = c.callNumber || "";
  el.fSub.value      = c.subscriptionType || "";
  el.fPhone.value    = c.memberPhone || "";
  el.fBrand.value    = c.vehicleBrand || "";
  el.fModel.value    = c.vehicleModel || "";
  el.fYear.value     = c.vehicleYear || "";
  el.fPickup.value   = c.pickupLocation || "";
  el.fEr.value       = c.erDistance || "";
  el.fDropoff.value  = c.dropoffLocation || "";
  el.fTow.value      = c.towDistance || "";
  el.fNotes.value    = c.notes || "";

  showScreen("screen-call");
  el.fCallnum.focus();
}

function readForm(target) {
  target.callNumber       = el.fCallnum.value.trim();
  target.subscriptionType = el.fSub.value;
  target.memberPhone      = el.fPhone.value.trim();
  target.vehicleBrand     = el.fBrand.value.trim();
  target.vehicleModel     = el.fModel.value.trim();
  target.vehicleYear      = el.fYear.value.trim();
  target.pickupLocation   = el.fPickup.value.trim();
  target.erDistance       = el.fEr.value.trim();
  target.dropoffLocation  = el.fDropoff.value.trim();
  target.towDistance      = el.fTow.value.trim();
  target.notes            = el.fNotes.value.trim();
}

el.callBack.onclick = () => {
  const c = findCall(editingId);
  if (c) { readForm(c); upsertCall(c); }
  editingId = null;
  showScreen("screen-home");
  renderHome();
};

el.saveDraft.onclick = () => {
  const c = findCall(editingId);
  if (!c) return;
  readForm(c);
  upsertCall(c);
  toast("ذخیره شد");
  editingId = null;
  showScreen("screen-home");
  renderHome();
};

el.finishBtn.onclick = () => {
  const c = findCall(editingId);
  if (!c) return;
  readForm(c);
  if (c.status === "open") {
    c.status = "completed";
    c.completedAt = new Date().toISOString();
  }
  upsertCall(c);
  toast("کال بسته شد");
  editingId = null;
  showScreen("screen-home");
  renderHome();
};

el.callDelete.onclick = () => {
  const c = findCall(editingId);
  if (!c) return;
  const ok = confirm("این کال حذف شود؟ (قابل بازگشت نیست)");
  if (!ok) return;
  removeCall(editingId);
  editingId = null;
  toast("حذف شد");
  showScreen("screen-home");
  renderHome();
};

// ---------- Home buttons ----------

el.startBtn.onclick = async () => {
  const openOne = calls.find((c) => c.status === "open");
  if (openOne) {
    const ok = confirm("یک کال باز هنوز بسته نشده. می‌خواهی ادامه بدهی یا کال جدید شروع کنی؟\nOK = کال جدید / Cancel = ادامهٔ باز");
    if (!ok) { openCall(openOne.id); return; }
  }
  const call = {
    id: uid(),
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: "open",
    callNumber: "", subscriptionType: "", memberPhone: "",
    vehicleBrand: "", vehicleModel: "", vehicleYear: "",
    pickupLocation: "", dropoffLocation: "",
    pickupCoords: null, dropoffCoords: null,
    erDistance: "", towDistance: "",
    notes: "",
  };
  upsertCall(call);
  try {
    await runVoiceFlow(call.id);
  } catch (err) {
    console.error(err);
    toast("جریان صوتی قطع شد — به حالت دستی رفتیم", "error");
  }
  // After voice flow (or abort), open the form for review/edit.
  openCall(call.id);
};

el.historyBtn.onclick = () => {
  historyRange = "today";
  for (const p of document.querySelectorAll(".pill")) p.classList.toggle("active", p.dataset.range === "today");
  renderHistory();
  showScreen("screen-history");
};
el.historyBack.onclick = () => {
  showScreen("screen-home");
  renderHome();
};

// ---------- History ----------

for (const pill of document.querySelectorAll(".pill")) {
  pill.onclick = () => {
    historyRange = pill.dataset.range;
    for (const p of document.querySelectorAll(".pill")) p.classList.toggle("active", p === pill);
    renderHistory();
  };
}

function historyFilter() {
  if (historyRange === "all") return [...calls];
  const now = new Date();
  if (historyRange === "today") {
    return calls.filter((c) => sameDay(c.startedAt, now));
  }
  const days = parseInt(historyRange, 10);
  const since = new Date(now); since.setDate(since.getDate() - days + 1); since.setHours(0, 0, 0, 0);
  return calls.filter((c) => new Date(c.startedAt) >= since);
}
function renderHistory() {
  const list = historyFilter().sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  el.historySub.textContent = `${faDigits(list.length)} کال`;
  renderCallList(el.historyList, list);
}

el.historyExport.onclick = () => downloadCsv(historyFilter(), `calls-${historyRange}.csv`);

// ---------- Menu ----------

el.menuBtn.onclick = () => el.menuDialog.showModal();
el.menuClose.onclick = () => el.menuDialog.close();
el.menuAbout.onclick = () => { el.menuDialog.close(); el.aboutDialog.showModal(); };
el.aboutClose.onclick = () => el.aboutDialog.close();

el.menuExport.onclick = () => downloadCsv(calls, "calls-all.csv");

el.menuBackup.onclick = () => {
  const blob = new Blob([JSON.stringify(calls, null, 2)], { type: "application/json" });
  downloadBlob(blob, `calls-backup-${todayStamp()}.json`);
  el.menuDialog.close();
};

el.menuRestore.onclick = () => el.restoreInput.click();
el.restoreInput.onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error("فرمت نامعتبر");
    if (!confirm(`${data.length} کال وارد شود؟ (کال‌های فعلی حفظ می‌شوند، تکراری‌ها بازنویسی می‌شوند)`)) return;
    const byId = new Map(calls.map((c) => [c.id, c]));
    for (const c of data) {
      if (c && c.id) byId.set(c.id, c);
    }
    calls = [...byId.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    saveAll(calls);
    toast("بازیابی شد");
    el.menuDialog.close();
    renderHome();
  } catch (err) {
    toast("خطا در بازیابی: " + err.message, "error");
  } finally {
    el.restoreInput.value = "";
  }
};

el.menuClear.onclick = () => {
  const n = calls.length;
  if (!n) { toast("چیزی برای حذف نیست"); return; }
  if (!confirm(`همهٔ ${n} کال حذف شود؟ (پیش از این پشتیبان گرفته‌ای؟)`)) return;
  calls = []; saveAll(calls);
  toast("همه حذف شد");
  el.menuDialog.close();
  renderHome();
};

// ---------- CSV / file helpers ----------

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}

function csvEscape(v) {
  if (v == null) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadCsv(list, filename) {
  if (!list.length) { toast("چیزی برای خروجی نیست"); return; }
  const cols = [
    ["started_at",       "startedAt"],
    ["completed_at",     "completedAt"],
    ["status",           "status"],
    ["call_number",      "callNumber"],
    ["subscription",     "subscriptionType"],
    ["member_phone",     "memberPhone"],
    ["vehicle_brand",    "vehicleBrand"],
    ["vehicle_model",    "vehicleModel"],
    ["vehicle_year",     "vehicleYear"],
    ["pickup_location",  "pickupLocation"],
    ["er_distance_km",   "erDistance"],
    ["dropoff_location", "dropoffLocation"],
    ["tow_distance_km",  "towDistance"],
    ["notes",            "notes"],
  ];
  const lines = [cols.map((c) => c[0]).join(",")];
  for (const c of list) {
    lines.push(cols.map(([, k]) => csvEscape(c[k])).join(","));
  }
  const bom = "\uFEFF";
  const blob = new Blob([bom + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, filename);
}

function downloadBlob(blob, filename) {
  // Prefer the native share sheet on iOS where it's available
  if (navigator.canShare && navigator.canShare({ files: [new File([blob], filename, { type: blob.type })] })) {
    const file = new File([blob], filename, { type: blob.type });
    navigator.share({ files: [file], title: filename }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- End-of-day check ----------
//
// When the app opens, if any call's `status` is "open" and its `startedAt` is
// earlier than today's local midnight, it shows the overnight banner. In
// addition, if we're running and we cross midnight ourselves, nudge the user.

function checkMidnightCrossed() {
  const pref = loadPref();
  const todayKey = todayStamp();
  // If we last noted a different date, the day changed. Only alert once per day.
  if (pref.lastSeenDay && pref.lastSeenDay !== todayKey) {
    const stillOpen = calls.filter((c) => c.status === "open");
    if (stillOpen.length) {
      toast(`${faDigits(stillOpen.length)} کال از دیروز هنوز باز است`, "error");
    }
  }
  pref.lastSeenDay = todayKey;
  savePref(pref);
}

// Also check periodically (every minute) while the app is open, so a long-
// running call triggers at midnight without the user closing and reopening.
setInterval(() => {
  const now = new Date();
  if (now.getHours() === 0 && now.getMinutes() === 0) {
    checkMidnightCrossed();
    renderHome();
  }
}, 60 * 1000);

// ---------- Service worker ----------

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW failed", err));
  });
}

// ===================================================================
//                       VOICE FLOW + MAPBOX
// ===================================================================

const V = {
  overlay:    $("voice-overlay"),
  close:      $("voice-close"),
  progress:   $("voice-progress-fill"),
  stepCount:  $("voice-step-count"),
  fieldLabel: $("voice-field-label"),
  question:   $("voice-question"),
  mic:        $("voice-mic"),
  transcript: $("voice-transcript"),
  status:     $("voice-status"),
  choices:    $("voice-choices"),
  skip:       $("voice-skip"),
  retry:      $("voice-retry"),
  confirm:    $("voice-confirm"),
  manual:     $("voice-manual"),
};

// Settings dialog refs
const S = {
  dialog:  $("settings-dialog"),
  mapbox:  $("s-mapbox"),
  country: $("s-country"),
  confirm: $("s-confirm"),
  geo:     $("s-geo"),
  save:    $("settings-save"),
  cancel:  $("settings-cancel"),
};

// Wire settings dialog
$("menu-settings").onclick = () => {
  const p = loadPref();
  S.mapbox.value  = p.mapboxToken || "";
  S.country.value = p.country     || "ca";
  S.confirm.value = p.confirmSteps ? "on" : "off";
  S.geo.value     = p.useGeo === false ? "off" : "on";
  el.menuDialog.close();
  S.dialog.showModal();
};
S.cancel.onclick = () => S.dialog.close();
S.save.onclick = () => {
  const p = loadPref();
  p.mapboxToken  = S.mapbox.value.trim();
  p.country      = S.country.value;
  p.confirmSteps = S.confirm.value === "on";
  p.useGeo       = S.geo.value !== "off";
  savePref(p);
  S.dialog.close();
  toast("تنظیمات ذخیره شد");
};

// --- Flow definition ---
// `lang` is for BOTH speech recognition AND TTS prompt.
// `promptLang` lets us keep the question in Persian while listening in English.
// type: "number" | "text" | "enum" | "year" | "phone" | "address"

const FLOW = [
  { key: "callNumber",
    label: "شمارهٔ کال",
    question: "شمارهٔ کال را بگویید.",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "number", intMode: true },

  { key: "subscriptionType",
    label: "نوع اشتراک ممبر",
    question: "نوع اشتراک ممبر چیست؟ Basic, Plus, Premier, یا Non-Member.",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "enum",
    options: [
      { v: "Basic",     keys: ["basic", "بیسیک"] },
      { v: "Plus",      keys: ["plus", "پلاس"] },
      { v: "Premier",   keys: ["premier", "premium", "پرمیر", "پریمیر", "پریمیوم"] },
      { v: "Non-Member",keys: ["non-member", "non member", "nonmember", "no member", "nan member", "nam member"] },
    ],
  },

  { key: "memberPhone",
    label: "تلفن ممبر",
    question: "شمارهٔ تلفن ممبر را بگویید.",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "phone" },

  { key: "vehicleBrand",
    label: "برند ماشین",
    question: "برند ماشین ممبر چیست؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "text", capitalize: true },

  { key: "vehicleModel",
    label: "مدل ماشین",
    question: "مدل ماشین؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "text", capitalize: true },

  { key: "vehicleYear",
    label: "سال ساخت",
    question: "سال ساخت ماشین؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "year" },

  { key: "pickupLocation",
    label: "محل پیکاپ",
    question: "محل پیکاپ ممبر کجاست؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "address",
    coordsKey: "pickupCoords" },

  { key: "erDistance",
    label: "مسافت ER",
    question: "مسافت ER تا ممبر چند کیلومتر است؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "number", decimal: true },

  { key: "dropoffLocation",
    label: "محل تحویل",
    question: "محل تحویل کجاست؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "address",
    coordsKey: "dropoffCoords" },

  { key: "towDistance",
    label: "مسافت TOW یا RPMS",
    question: "مسافت TOW یا RPMS از ممبر تا محل تحویل چند کیلومتر است؟",
    promptLang: "fa-IR", listenLang: "en-US",
    type: "number", decimal: true },

  { key: "notes",
    label: "یادداشت",
    question: "یادداشتی داری؟ بگو، یا «رد شو» بگو.",
    promptLang: "fa-IR", listenLang: "fa-IR",
    type: "text", skippable: true },
];

// --- Voice primitives ---

function pickVoice(langHint) {
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return null;
  const exact = voices.find((v) => v.lang === langHint);
  if (exact) return exact;
  const prefix = langHint.split("-")[0];
  return voices.find((v) => v.lang.startsWith(prefix)) || null;
}

function speak(text, lang = "fa-IR") {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) return resolve();
    try { speechSynthesis.cancel(); } catch {}
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const voice = pickVoice(lang);
    if (voice) u.voice = voice;
    u.rate = 1.0;
    u.pitch = 1.0;
    u.onend = resolve;
    u.onerror = resolve;
    // iOS Safari sometimes needs a kick
    V.mic.classList.add("speaking");
    V.mic.classList.remove("listening", "idle");
    speechSynthesis.speak(u);
    setTimeout(() => { V.mic.classList.remove("speaking"); }, Math.min(text.length * 90 + 800, 8000));
  });
}

let activeRecognition = null;
let abortListening = null;
function listen(lang = "en-US", { timeoutMs = 9000 } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  return new Promise((resolve, reject) => {
    if (!SR) {
      reject(new Error("مرورگر از تشخیص گفتار پشتیبانی نمی‌کند"));
      return;
    }
    const r = new SR();
    activeRecognition = r;
    r.lang = lang;
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;

    let finalText = "";
    let interimText = "";
    let timer = setTimeout(() => {
      try { r.stop(); } catch {}
    }, timeoutMs);

    r.onresult = (e) => {
      interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript + " ";
        else             interimText += res[0].transcript;
      }
      V.transcript.textContent = (finalText + interimText).trim();
      V.transcript.classList.toggle("interim", !finalText);
      V.transcript.classList.toggle("final",   !!finalText);
    };
    r.onerror = (e) => {
      clearTimeout(timer);
      activeRecognition = null;
      abortListening = null;
      V.mic.classList.remove("listening");
      if (e.error === "no-speech") { resolve(""); return; }
      if (e.error === "aborted")   { reject(new Error("__ABORTED__")); return; }
      if (e.error === "not-allowed") {
        reject(new Error("اجازهٔ دسترسی به میکروفون داده نشد"));
        return;
      }
      if (e.error === "network") {
        reject(new Error("تشخیص گفتار به اینترنت نیاز دارد"));
        return;
      }
      reject(new Error("خطای تشخیص: " + e.error));
    };
    r.onend = () => {
      clearTimeout(timer);
      activeRecognition = null;
      abortListening = null;
      V.mic.classList.remove("listening");
      resolve(finalText.trim() || interimText.trim() || "");
    };

    abortListening = () => {
      try { r.abort(); } catch {}
    };

    try {
      V.mic.classList.add("listening");
      V.mic.classList.remove("speaking", "idle");
      r.start();
    } catch (err) {
      reject(err);
    }
  });
}

function stopSpeaking() {
  try { speechSynthesis.cancel(); } catch {}
  V.mic.classList.remove("speaking");
}

// --- Interpreters ---

const WORD_NUM = {
  zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9,
  ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16,
  seventeen:17, eighteen:18, nineteen:19,
  twenty:20, thirty:30, forty:40, fifty:50, sixty:60, seventy:70, eighty:80, ninety:90,
  hundred:100, thousand:1000, million:1_000_000,
  // common Persian spoken numbers (very rough)
  "صفر":0,"یک":1,"دو":2,"سه":3,"چهار":4,"پنج":5,"شش":6,"هفت":7,"هشت":8,"نه":9,
  "ده":10,"یازده":11,"دوازده":12,"بیست":20,"سی":30,"چهل":40,"پنجاه":50,"صد":100,"هزار":1000,
  oh:0, point:".",
  "ممیز":".",
};

function parseNumber(transcript, { decimal = false, intMode = false } = {}) {
  if (!transcript) return "";
  let t = transcript.toLowerCase().trim();

  // Convert Arabic/Persian digits to Western digits
  t = t.replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
       .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));

  // If digits already present, pull them out
  const digitMatch = t.replace(/[\s,\-]/g, "").match(/\d+(?:\.\d+)?/);
  if (digitMatch) {
    if (intMode) return String(parseInt(digitMatch[0], 10));
    if (decimal) return String(parseFloat(digitMatch[0]));
    return digitMatch[0];
  }

  // Convert English number words to digits (simple, left-to-right)
  const words = t.replace(/[^a-zیکدوسهچپنجششفترمممیز\s]/g, " ").split(/\s+/).filter(Boolean);
  let total = 0, current = 0, parts = [];
  let hadDot = false;
  for (const w of words) {
    if (w in WORD_NUM) {
      const n = WORD_NUM[w];
      if (n === ".") { parts.push(String(total + current)); total = 0; current = 0; hadDot = true; continue; }
      if (n === 100) { current = (current || 1) * 100; }
      else if (n >= 1000) { total += (current || 1) * n; current = 0; }
      else                { current += n; }
    } else if (w === "and") {
      // skip
    }
  }
  const final = total + current;
  if (hadDot) {
    return parts.concat([String(final)]).join(".");
  }
  if (!final) return "";
  if (intMode) return String(Math.round(final));
  return String(final);
}

function parsePhone(transcript) {
  if (!transcript) return "";
  // Collapse spoken digits ("four one six …") into a continuous string
  let t = transcript.toLowerCase();
  t = t.replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
  t = t.replace(/\bzero\b|\boh\b/g, "0")
       .replace(/\bone\b/g,   "1")
       .replace(/\btwo\b/g,   "2")
       .replace(/\bthree\b/g, "3")
       .replace(/\bfour\b/g,  "4")
       .replace(/\bfive\b/g,  "5")
       .replace(/\bsix\b/g,   "6")
       .replace(/\bseven\b/g, "7")
       .replace(/\beight\b/g, "8")
       .replace(/\bnine\b/g,  "9");
  // Grab digits and format North-American style if 10 or 11 digits
  const digits = t.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `${digits.slice(0,3)}-${digits.slice(3,6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits.startsWith("1")) return `1-${digits.slice(1,4)}-${digits.slice(4,7)}-${digits.slice(7)}`;
  return digits;
}

function parseYear(transcript) {
  if (!transcript) return "";
  const t = transcript.toLowerCase();
  // Patterns like "twenty eighteen" → 2018
  const m = t.match(/(twenty)\s*(\w+)/);
  if (m) {
    const n = WORD_NUM[m[2]];
    if (typeof n === "number") return String(2000 + n);
  }
  // Direct digit
  const d = t.replace(/[^\d]/g, "").match(/\d{2,4}/);
  if (d) {
    let y = parseInt(d[0], 10);
    if (y < 100) y += 2000; // "21" → 2021
    return String(y);
  }
  // Fallback: parseNumber
  const n = parseNumber(transcript, { intMode: true });
  if (n) {
    let y = parseInt(n, 10);
    if (y < 100) y += 2000;
    return String(y);
  }
  return "";
}

function matchEnum(transcript, options) {
  if (!transcript) return "";
  const t = transcript.toLowerCase().replace(/[.,!?]/g, "").trim();
  for (const o of options) {
    for (const k of o.keys) {
      if (t.includes(k.toLowerCase())) return o.v;
    }
  }
  return "";
}

// Simple yes/no/skip/retry parsing
function matchCommand(transcript) {
  const t = (transcript || "").toLowerCase().replace(/[.,!?]/g, " ").trim();
  if (!t) return "";
  if (/\b(yes|yeah|yep|yup|confirm|ok|okay|correct|right|good)\b/.test(t)) return "yes";
  if (/\b(no|nope|nah|wrong|retry|again)\b/.test(t)) return "no";
  if (/\b(skip|next|empty|none)\b/.test(t)) return "skip";
  if (/(تایید|بله|درست|آره|اوکی|اوکیه)/.test(t)) return "yes";
  if (/(نه|اشتباه|دوباره|غلط)/.test(t)) return "no";
  if (/(رد شو|بعدی|خالی|بدون|ندارم)/.test(t)) return "skip";
  const ordinal = matchOrdinal(t);
  if (ordinal != null) return "pick:" + ordinal;
  return "";
}

function matchOrdinal(t) {
  if (/\bone\b|first|اول|اولی|یک/.test(t))  return 0;
  if (/\btwo\b|second|دوم|دومی|۲/.test(t))  return 1;
  if (/\bthree\b|third|سوم|سومی|۳/.test(t)) return 2;
  return null;
}

// --- Mapbox geocoding ---

async function geocodeAddress(query) {
  const p = loadPref();
  const token = (p.mapboxToken || "").trim();
  if (!token) throw new Error("Mapbox token در تنظیمات وارد نشده");

  const params = new URLSearchParams({
    access_token: token,
    limit: "3",
    language: "en",
    types: "address,place,poi,postcode,locality,neighborhood",
  });
  if (p.country) params.set("country", p.country);
  if (p.proxLng && p.proxLat) params.set("proximity", `${p.proxLng},${p.proxLat}`);

  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Mapbox ${res.status}`);
  const data = await res.json();
  return (data.features || []).map((f) => ({
    name:   f.place_name,
    short:  f.text,
    center: f.center, // [lng, lat]
  }));
}

async function ensureProximity() {
  const p = loadPref();
  if (p.useGeo === false) return;
  if (p.proxLng && p.proxUpdatedAt && (Date.now() - p.proxUpdatedAt < 10 * 60 * 1000)) return;
  if (!navigator.geolocation) return;
  await new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const np = loadPref();
        np.proxLng = pos.coords.longitude;
        np.proxLat = pos.coords.latitude;
        np.proxUpdatedAt = Date.now();
        savePref(np);
        resolve();
      },
      () => resolve(),
      { timeout: 4000, maximumAge: 5 * 60 * 1000 }
    );
  });
}

// --- State machine ---

const F = {
  active: false,
  idx: 0,
  callId: null,
  abort: false,
  pendingValue: null,       // the interpreted value awaiting confirm/retry
  pendingChoices: null,     // address options awaiting pick
  resolveStep: null,        // resolves the current askStep() promise
};

function showVoiceOverlay() {
  V.overlay.classList.remove("hidden");
  // Lock scroll on body while overlay is open
  document.body.style.overflow = "hidden";
}
function hideVoiceOverlay() {
  V.overlay.classList.add("hidden");
  document.body.style.overflow = "";
  V.transcript.textContent = "";
  V.status.textContent = "";
  V.choices.innerHTML = "";
  V.mic.className = "voice-mic idle";
  stopSpeaking();
  if (abortListening) abortListening();
}

function updateVoiceProgress(i, total) {
  V.progress.style.width = Math.round((i / total) * 100) + "%";
  V.stepCount.textContent = `${i}/${total}`;
}

function renderChoices(choices) {
  V.choices.innerHTML = "";
  if (!choices || !choices.length) return;
  choices.forEach((c, idx) => {
    const btn = document.createElement("button");
    btn.className = "voice-choice";
    btn.innerHTML = `
      <span class="voice-choice-num">${idx + 1}</span>
      <span class="voice-choice-text">${escapeHtml(c.name)}</span>
    `;
    btn.onclick = () => resolveStep({ action: "pick", index: idx });
    V.choices.appendChild(btn);
  });
}

function resolveStep(outcome) {
  if (F.resolveStep) {
    const r = F.resolveStep;
    F.resolveStep = null;
    r(outcome);
  }
}

// Overlay button handlers
V.close.onclick    = () => { F.abort = true; stopSpeaking(); if (abortListening) abortListening(); resolveStep({ action: "abort" }); };
V.manual.onclick   = () => { F.abort = true; stopSpeaking(); if (abortListening) abortListening(); resolveStep({ action: "abort" }); };
V.skip.onclick     = () => { stopSpeaking(); if (abortListening) abortListening(); resolveStep({ action: "skip" }); };
V.retry.onclick    = () => { stopSpeaking(); if (abortListening) abortListening(); resolveStep({ action: "retry" }); };
V.confirm.onclick  = () => { stopSpeaking(); if (abortListening) abortListening(); resolveStep({ action: "confirm" }); };
V.mic.onclick      = () => {
  // Tap mic = retry listen
  stopSpeaking(); if (abortListening) abortListening();
  resolveStep({ action: "retry" });
};

async function runVoiceFlow(callId) {
  F.active = true;
  F.callId = callId;
  F.abort = false;
  showVoiceOverlay();
  updateVoiceProgress(0, FLOW.length);

  try { await ensureProximity(); } catch {}

  for (let i = 0; i < FLOW.length; i++) {
    if (F.abort) break;
    F.idx = i;
    const step = FLOW[i];
    updateVoiceProgress(i, FLOW.length);
    V.fieldLabel.textContent = step.label;
    V.question.textContent   = step.question;

    const value = await askStep(step);
    if (F.abort) break;
    if (value === undefined) continue; // skipped

    const call = findCall(callId);
    if (!call) break;
    if (step.type === "address" && typeof value === "object") {
      call[step.key] = value.name;
      if (step.coordsKey) call[step.coordsKey] = value.center;
    } else {
      call[step.key] = value;
    }
    upsertCall(call);
  }

  updateVoiceProgress(FLOW.length, FLOW.length);
  hideVoiceOverlay();
  F.active = false;
}

async function askStep(step) {
  while (true) {
    if (F.abort) return undefined;

    V.transcript.textContent = "";
    V.transcript.className = "voice-transcript";
    V.choices.innerHTML = "";
    V.status.textContent = "آماده…";
    V.confirm.disabled = true;
    V.retry.disabled = true;

    // Speak the question
    await speak(step.question, step.promptLang || "fa-IR");
    if (F.abort) return undefined;

    // Listen
    V.status.textContent = "گوش می‌کنم…";
    let transcript;
    try {
      const outcome = await Promise.race([
        listen(step.listenLang, { timeoutMs: 9000 }).then((t) => ({ kind: "listen", t })),
        new Promise((res) => { F.resolveStep = res; }).then((o) => ({ kind: "btn", o })),
      ]);
      F.resolveStep = null;
      if (outcome.kind === "btn") {
        const a = outcome.o?.action;
        if (a === "abort") { F.abort = true; return undefined; }
        if (a === "skip")  return step.skippable ? "" : undefined;
        if (a === "retry") continue;
        if (a === "confirm") continue; // nothing to confirm yet
        continue;
      }
      transcript = outcome.t;
    } catch (err) {
      V.status.textContent = err.message || String(err);
      V.status.classList.add("err");
      await new Promise((r) => setTimeout(r, 1500));
      V.status.classList.remove("err");
      const retry = confirm("دوباره تلاش کنم؟");
      if (!retry) { F.abort = true; return undefined; }
      continue;
    }

    if (!transcript) {
      V.status.textContent = "چیزی نشنیدم. دوباره؟";
      V.retry.disabled = false;
      const o = await new Promise((res) => { F.resolveStep = res; });
      if (o.action === "abort") { F.abort = true; return undefined; }
      if (o.action === "skip") return step.skippable ? "" : undefined;
      continue; // retry
    }

    V.transcript.textContent = transcript;
    V.transcript.classList.add("final");

    // Interpret
    let value;
    if (step.type === "number" || step.type === "phone" || step.type === "year") {
      if (step.type === "phone") value = parsePhone(transcript);
      else if (step.type === "year") value = parseYear(transcript);
      else value = parseNumber(transcript, { decimal: step.decimal, intMode: step.intMode });
    } else if (step.type === "enum") {
      value = matchEnum(transcript, step.options);
      if (!value) {
        V.status.textContent = "تشخیص ندادم — دوباره بگو";
        V.retry.disabled = false;
        const o = await new Promise((res) => { F.resolveStep = res; });
        if (o.action === "abort") { F.abort = true; return undefined; }
        if (o.action === "skip" && step.skippable) return "";
        continue;
      }
    } else if (step.type === "text") {
      value = transcript.trim();
      if (step.capitalize) value = value.replace(/\b\w/g, (c) => c.toUpperCase());
    } else if (step.type === "address") {
      V.status.textContent = "در حال جستجوی آدرس در نقشه…";
      let choices = [];
      try {
        choices = await geocodeAddress(transcript);
      } catch (err) {
        V.status.textContent = "جستجوی نقشه: " + err.message;
        V.status.classList.add("err");
        value = transcript.trim(); // fallback: use raw transcript
      }
      V.status.classList.remove("err");
      if (choices.length) {
        V.status.textContent = `${choices.length} نتیجه — بگو اولی، دومی، سومی یا «دوباره»`;
        renderChoices(choices);
        await speak(`${choices.length} نتیجه پیدا شد. بگو اولی، دومی، یا سومی.`, "fa-IR");
        if (F.abort) return undefined;
        // Listen for an ordinal
        let picked = null;
        for (let tryN = 0; tryN < 3 && picked == null; tryN++) {
          const outcome = await Promise.race([
            listen("en-US", { timeoutMs: 6000 }).then((t) => ({ kind: "listen", t })),
            new Promise((res) => { F.resolveStep = res; }).then((o) => ({ kind: "btn", o })),
          ]);
          F.resolveStep = null;
          if (outcome.kind === "btn") {
            const o = outcome.o;
            if (o.action === "abort") { F.abort = true; return undefined; }
            if (o.action === "pick")  picked = o.index;
            else if (o.action === "retry") { picked = "RETRY"; break; }
            else if (o.action === "skip")  { picked = "SKIP";  break; }
            continue;
          }
          const cmd = matchCommand(outcome.t);
          if (cmd.startsWith("pick:")) picked = parseInt(cmd.slice(5), 10);
          else if (cmd === "no") { picked = "RETRY"; break; }
          else {
            V.status.textContent = "بگو اولی، دومی، یا سومی.";
            await speak("لطفاً بگو اولی، دومی، یا سومی.", "fa-IR");
          }
        }
        if (picked === "RETRY") continue;
        if (picked === "SKIP" && step.skippable) return "";
        if (picked == null) {
          // user never picked — fall back to the first result
          picked = 0;
        }
        value = choices[picked];
      }
    }

    // Confirmation
    if (value && value !== "") {
      const p = loadPref();
      const displayValue = (step.type === "address" && typeof value === "object") ? value.name : value;
      V.transcript.textContent = displayValue;
      V.transcript.classList.add("final");
      V.confirm.disabled = false;
      V.retry.disabled = false;

      if (p.confirmSteps) {
        await speak("تایید؟", "fa-IR");
        if (F.abort) return undefined;
        const outcome = await Promise.race([
          listen("en-US", { timeoutMs: 4000 }).then((t) => ({ kind: "listen", t })),
          new Promise((res) => { F.resolveStep = res; }).then((o) => ({ kind: "btn", o })),
        ]);
        F.resolveStep = null;
        if (outcome.kind === "btn") {
          if (outcome.o.action === "abort")   { F.abort = true; return undefined; }
          if (outcome.o.action === "confirm") return value;
          if (outcome.o.action === "retry")   continue;
          if (outcome.o.action === "skip" && step.skippable) return "";
        } else {
          const cmd = matchCommand(outcome.t);
          if (cmd === "yes") return value;
          if (cmd === "no")  continue;
          // ambiguous — accept by default
          return value;
        }
      } else {
        // No voice confirmation: show for a moment, then auto-accept.
        V.status.textContent = "ثبت شد — ادامه…";
        await new Promise((res) => {
          F.resolveStep = res;
          setTimeout(() => {
            if (F.resolveStep) { F.resolveStep = null; res({ action: "confirm" }); }
          }, 1000);
        });
        if (F.abort) return undefined;
        return value;
      }
    } else {
      // interpretation returned empty
      V.status.textContent = "تشخیص ندادم — دوباره بگو";
      V.retry.disabled = false;
      const o = await new Promise((res) => { F.resolveStep = res; });
      if (o.action === "abort") { F.abort = true; return undefined; }
      if (o.action === "skip" && step.skippable) return "";
      continue;
    }
  }
}

// Make voice available even without an open flow (future use)
window.__voice = { speak, listen };

// ---------- Kick off ----------

// On iOS, voices list is empty until speechSynthesis triggers once, so warm it up.
if ("speechSynthesis" in window) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.("voiceschanged", () => {});
}

checkMidnightCrossed();
renderHome();
