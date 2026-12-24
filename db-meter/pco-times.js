"use strict";
/* dB Meter — auto capture filter for Planning Center plan times:
   time type, name and plan title rules, Admin override and cleanup. */

/* ---------- per-time auto capture setting (service or skip) ---------- */

const STORE_PCO_TIME_MODES = "dbmeter.v1.pcoTimeModes";
const PCO_AUTO_NON_SERVICE_RE = /(rehears|practice|run[\s-]*thr(?:u|ough)|sound[\s-]*check|tech[\s-]*(?:rehears|check)|walk[\s-]*thr|pre[\s-]*service|arrival|call[\s-]*time|set[\s-]*up|tear[\s-]*down|load[\s-]*in|placeholder|ignore|band\s*\/\s*av)/i;

function pcoLoadTimeModes() {
  try {
    const raw = localStorage.getItem(STORE_PCO_TIME_MODES);
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
  } catch (e) { /* ignore */ }
  return {};
}

let pcoTimeModes = pcoLoadTimeModes();

function pcoSaveTimeModes() {
  try { localStorage.setItem(STORE_PCO_TIME_MODES, JSON.stringify(pcoTimeModes)); } catch (e) { /* ignore */ }
}

/* Replace the name-only check that pco.js ships with. */
pcoIsServiceTime = function (time, plan) {
  return pcoTimeDecision(plan || null, time).service;
};

pcoServiceTimes = function (plan) {
  const all = Array.isArray(plan && plan.times) ? plan.times : [];
  const list = all.filter(function (t) { return pcoTimeDecision(plan, t).service; });
  list.sort(function (a, b) { return pcoServiceWindow(plan, a).startMs - pcoServiceWindow(plan, b).startMs; });
  return list;
};

function pcoTimeKey(plan, time) {
  const pid = String(plan && plan.id !== undefined && plan.id !== null ? plan.id : "");
  const st = String(time && time.starts_at ? time.starts_at : "");
  return pid + "|" + (st || pcoTimeName(time, 0));
}

/* Planning Center time_type: "service", "rehearsal" or "other". It may be
   missing from older synced rows, so fall back to the name and plan title. */
function pcoTimeTypeValue(time) {
  if (!time) return "";
  const raw = time.time_type !== undefined ? time.time_type
    : (time.timeType !== undefined ? time.timeType
      : (typeof time.type === "string" ? time.type : ""));
  return String(raw === null || raw === undefined ? "" : raw).trim().toLowerCase();
}

function pcoAutoTimeDecision(plan, time) {
  const tt = pcoTimeTypeValue(time);
  if (tt === "service") return { service: true, reason: "Planning Center type: service" };
  if (tt === "rehearsal" || tt === "other") return { service: false, reason: "Planning Center type: " + tt };
  const n = String(time && time.name ? time.name : "").trim();
  const pt = String(plan && plan.title ? plan.title : "").trim();
  if (n && PCO_AUTO_NON_SERVICE_RE.test(n)) return { service: false, reason: "Name looks like a non-service time" };
  if (pt && PCO_AUTO_NON_SERVICE_RE.test(pt)) return { service: false, reason: "Plan title looks like a rehearsal" };
  if (!n) return { service: true, reason: "Unnamed service time" };
  return { service: true, reason: "Service time" };
}

function pcoTimeDecision(plan, time) {
  const key = pcoTimeKey(plan, time);
  const ov = String(pcoTimeModes[key] || "").toLowerCase();
  if (ov === "service") return { service: true, reason: "Set by you in Admin", override: "service" };
  if (ov === "skip") return { service: false, reason: "Set by you in Admin", override: "skip" };
  const d = pcoAutoTimeDecision(plan, time);
  d.override = "";
  return d;
}

function pcoSetTimeMode(plan, time, mode) {
  const key = pcoTimeKey(plan, time);
  if (mode === "service" || mode === "skip") pcoTimeModes[key] = mode;
  else delete pcoTimeModes[key];
  pcoSaveTimeModes();
}

/* Auto sessions on a time that is not a service (for example a run-through or
   arrival time) are removed from the list and from the cloud copy. */
function pcoFindTimeForSession(plan, rec) {
  const times = Array.isArray(plan && plan.times) ? plan.times : [];
  const name = String(rec && rec.plan_time ? rec.plan_time : "");
  if (!name) return null;
  for (let i = 0; i < times.length; i++) {
    if (pcoTimeName(times[i], i) === name) return times[i];
  }
  // auto sessions take the index inside the service-time list (unnamed times)
  const service = times.filter(function (t) { return pcoTimeDecision(plan, t).service; });
  for (let j = 0; j < service.length; j++) {
    if (pcoTimeName(service[j], j) === name) return service[j];
  }
  return null;
}

async function pcoPruneFalseSessions() {
  const remove = [];
  sessions.forEach(function (rec) {
    if (!rec || !rec.plan_id || !rec.plan_time) return;
    const plan = pcoFindPlan(rec.plan_id);
    if (!plan) return;
    const time = pcoFindTimeForSession(plan, rec);
    if (!time) return;
    if (pcoTimeDecision(plan, time).service) return;
    remove.push(rec.id);
  });
  if (!remove.length) return 0;
  sessions = sessions.filter(function (rec) { return remove.indexOf(rec.id) === -1; });
  if (lastSaved && remove.indexOf(lastSaved.id) !== -1) lastSaved = null;
  saveSessions();
  if (typeof renderSessions === "function") renderSessions();
  if (typeof renderSessionUi === "function") renderSessionUi();
  if (typeof cloudDeleteSessions === "function") {
    try { await cloudDeleteSessions(remove); } catch (e) { /* retried on next sync */ }
  }
  return remove.length;
}

function pcoRenderTimeList() {
  const wrap = $("pco-times-list");
  if (!wrap) return;
  wrap.textContent = "";
  const now = Date.now();
  const rows = [];
  pco.plans.forEach(function (plan) {
    const times = Array.isArray(plan.times) ? plan.times : [];
    times.forEach(function (time, idx) {
      const w = pcoServiceWindow(plan, time);
      if (!w.startMs || !w.endMs || w.endMs <= now) return;
      rows.push({ plan: plan, time: time, win: w, name: pcoTimeName(time, idx), dec: pcoTimeDecision(plan, time) });
    });
  });
  rows.sort(function (a, b) { return a.win.startMs - b.win.startMs; });
  if (!rows.length) {
    wrap.appendChild(pcoEl("p", "empty", "No upcoming Planning Center plan times."));
    return;
  }
  rows.slice(0, 60).forEach(function (r) {
    const row = pcoEl("div", "pco-time");
    row.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #1e2225;";
    const info = pcoEl("div");
    info.style.cssText = "flex:1 1 220px;min-width:0;";
    const head = pcoEl("div", "pco-time__head", fmtDateShort(new Date(r.win.startMs)) + " · " + fmtTime(r.win.startMs) + " – " + fmtTime(r.win.endMs) + " · " + (r.name || "(no name)"));
    head.style.cssText = "font-weight:700;color:#e8ebee;line-height:1.3;";
    const sub = pcoEl("div", "pco-time__sub", String(r.plan.title || "Plan") + " · " + (r.dec.service ? "Auto-starts a session" : "Will not auto-start") + " · " + r.dec.reason);
    sub.style.cssText = "font-size:12px;color:#8b939b;padding-top:2px;line-height:1.35;";
    info.appendChild(head);
    info.appendChild(sub);
    row.appendChild(info);
    const btns = pcoEl("div", "pco-time__btns");
    btns.style.cssText = "display:flex;gap:8px;flex:0 0 auto;";
    [["service", "Service", !!r.dec.service], ["skip", "Skip", !r.dec.service]].forEach(function (b) {
      const btn = pcoEl("button", "btn " + (b[2] ? "btn--primary" : "btn--ghost"), b[1]);
      btn.type = "button";
      btn.setAttribute("data-pco-mode", b[0]);
      btn.setAttribute("data-pco-time", pcoTimeKey(r.plan, r.time));
      btn.setAttribute("aria-pressed", b[2] ? "true" : "false");
      btn.style.cssText = "min-height:48px;min-width:88px;padding:0 16px;font-size:1rem;touch-action:manipulation;";
      btn.addEventListener("click", function () {
        pcoSetTimeMode(r.plan, r.time, b[0]);
        pco.todayPlan = pcoPickTodayPlan();
        pcoRenderAdmin();
        pcoArmWake();
        pcoTick();
      });
      btns.appendChild(btn);
    });
    row.appendChild(btns);
    wrap.appendChild(row);
  });
}

/* After each cloud sync, remove any auto session on a non-service time. */
if (typeof cloudSyncNow === "function") {
  const _pcoOrigCloudSyncNow = cloudSyncNow;
  cloudSyncNow = async function (manual) {
    const r = await _pcoOrigCloudSyncNow(manual);
    try { await pcoPruneFalseSessions(); } catch (e) { /* ignore */ }
    return r;
  };
}

/* ---------- Admin: auto capture times panel and today line ---------- */

const _pcoOrigBuildAdmin = pcoBuildAdmin;
pcoBuildAdmin = function () {
  _pcoOrigBuildAdmin();
  if ($("pco-times-panel")) return;
  const admin = $("view-admin");
  if (!admin) return;
  const autoPanel = pcoEl("section", "panel");
  autoPanel.id = "pco-times-panel";
  autoPanel.setAttribute("aria-labelledby", "pco-times-heading");
  const ah = pcoEl("div", "panel__head");
  const aTitle = pcoEl("h2", "panel__title", "Auto capture times");
  aTitle.id = "pco-times-heading";
  ah.appendChild(aTitle);
  ah.appendChild(pcoEl("span", "panel__meta", "Only service times start a session on their own. Tap Service or Skip to change a time."));
  autoPanel.appendChild(ah);
  const aForm = pcoEl("div", "form");
  const aList = pcoEl("div");
  aList.id = "pco-times-list";
  aList.className = "pco-times";
  aForm.appendChild(aList);
  autoPanel.appendChild(aForm);
  const anchor = $("pco-panel");
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(autoPanel, anchor.nextSibling);
  else admin.appendChild(autoPanel);
};

const _pcoOrigRenderAdmin = pcoRenderAdmin;
pcoRenderAdmin = function () {
  _pcoOrigRenderAdmin();
  const today = $("pco-today");
  if (today && pco.todayPlan) {
    const day = pcoDayRange(0);
    const allToday = (Array.isArray(pco.todayPlan.times) ? pco.todayPlan.times : []).filter(function (t) {
      const w = pcoServiceWindow(pco.todayPlan, t);
      return w.startMs && w.endMs && w.startMs < day.endMs && w.endMs > day.startMs;
    });
    const services = pcoServiceTimes(pco.todayPlan);
    const skipped = allToday.length - services.length;
    today.textContent = "Today: " + pco.todayPlan.title + " · " + services.length + " service time(s) auto-start" + (skipped > 0 ? " · " + skipped + " other time(s) skipped" : "") + ".";
  }
  pcoRenderTimeList();
};

/* ---------- prune false auto sessions after plan loads and cloud syncs ---------- */

const _pcoOrigRefresh = pcoRefresh;
pcoRefresh = async function (manual) {
  const r = await _pcoOrigRefresh(manual);
  try { await pcoPruneFalseSessions(); } catch (e) { /* ignore */ }
  if (typeof renderSessions === "function") renderSessions();
  return r;
};

const _pcoOrigReloadQuiet = pcoReloadPlansQuiet;
pcoReloadPlansQuiet = async function () {
  const r = await _pcoOrigReloadQuiet();
  if (r) {
    try { await pcoPruneFalseSessions(); } catch (e) { /* ignore */ }
  }
  return r;
};

/* Remove false auto sessions right after a cloud sync merges sessions too
   (the first sync can finish after the plans load). */
if (typeof cloudUpdateUi === "function") {
  const _pcoOrigCloudUpdateUi = cloudUpdateUi;
  cloudUpdateUi = function () {
    _pcoOrigCloudUpdateUi();
    if (pco.plans.length) {
      try { pcoPruneFalseSessions(); } catch (e) { /* ignore */ }
    }
  };
}
