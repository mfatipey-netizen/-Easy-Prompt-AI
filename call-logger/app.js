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

el.startBtn.onclick = () => {
  const openOne = calls.find((c) => c.status === "open");
  if (openOne) {
    const ok = confirm("یک کال باز هنوز بسته نشده. می‌خواهی ادامه بدهی یا کال جدید شروع کنی؟\nOK = کال جدید / Cancel = ادامهٔ باز");
    if (!ok) { openCall(openOne.id); return; }
  }
  newCall();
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

// ---------- Kick off ----------

checkMidnightCrossed();
renderHome();
