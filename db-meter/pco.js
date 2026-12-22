/* dB Meter — Planning Center plans: read pco_plans, auto capture per service,
   item-type mapping, relay sync and Admin panels. Team and runner stay in the
   saved record and the database; they are never shown on the page. */
"use strict";

const PCO_PLANS_URL = "https://kycemejgiwnqialjaohn.supabase.co/rest/v1/pco_plans";
const PCO_LEAD_MS = 120000; // start a session 2 minutes before the service time
const PCO_GRACE_MS = 2500;  // small wait after the service end before saving
const PCO_NON_SERVICE_RE = /(rehears|practice|run[\s-]*thr(?:u|ough)|sound[\s-]*check|tech[\s-]*(?:rehears|check)|walk[\s-]*thr)/i;
const STORE_PCO_MAP = "dbmeter.v1.pcoMap";
const STORE_PCO_PLANS = "dbmeter.v1.pcoPlans";
const PCO_AUTO_SYNC_KEY = "dbmeter.v1.pcoAutoSyncAt";
const PCO_AUTO_SYNC_MIN_MS = 5 * 60 * 1000;

const PCO_DEFAULT_MAP = [
  { type: "song", label: "Worship", count: true },
  { type: "message", label: "Teaching", count: true },
  { type: "sermon", label: "Teaching", count: true },
  { type: "announcement", label: "Skip", count: false },
  { type: "announcements", label: "Skip", count: false },
  { type: "prayer", label: "Skip", count: false },
  { type: "offering", label: "Skip", count: false },
  { type: "video", label: "Skip", count: false },
  { type: "header", label: "Skip", count: false },
  { type: "custom", label: "Skip", count: false },
  { type: "other", label: "Skip", count: false }
];

const pco = {
  plans: [],
  loaded: false,
  source: "",
  todayPlan: null,
  relayBusy: false,
  auto: null,
  autoDone: {},
  autoSaving: false,
  autoPlanBusy: false,
  tickTimer: 0,
  lastNote: "",
  lastSync: ""
};

/* ---------- item type mapping ---------- */

function pcoLoadMap() {
  let list = null;
  try {
    const raw = localStorage.getItem(STORE_PCO_MAP);
    if (raw) list = JSON.parse(raw);
  } catch (e) { list = null; }
  if (!Array.isArray(list) || !list.length) list = PCO_DEFAULT_MAP.map(function (m) { return Object.assign({}, m); });
  const out = {};
  list.forEach(function (m) {
    if (!m || typeof m.type !== "string" || !m.type) return;
    out[m.type.toLowerCase()] = {
      type: m.type.toLowerCase(),
      label: String(m.label || "Skip"),
      count: !!m.count
    };
  });
  return out;
}

let pcoMap = pcoLoadMap();

function pcoSaveMap() {
  const list = Object.keys(pcoMap).map(function (k) { return pcoMap[k]; });
  try { localStorage.setItem(STORE_PCO_MAP, JSON.stringify(list)); } catch (e) { /* ignore */ }
}

function pcoMapType(type) {
  const key = String(type || "").trim().toLowerCase();
  if (pcoMap[key]) return pcoMap[key];
  return { type: key || "other", label: "Skip", count: false };
}

/* ---------- small helpers ---------- */

function pcoPad(n) { return (n < 10 ? "0" : "") + n; }

function pcoDateKey(d) {
  const x = d || new Date();
  return x.getFullYear() + "-" + pcoPad(x.getMonth() + 1) + "-" + pcoPad(x.getDate());
}

function pcoDateFromKey(key) {
  const p = String(key || "").split("-");
  const y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
  if (!isFinite(y) || !isFinite(m) || !isFinite(d)) return new Date();
  return new Date(y, m - 1, d);
}

function pcoTimeName(time, idx) {
  const n = String(time && time.name ? time.name : "").trim();
  return n || ("Service " + (idx + 1));
}

/* A service time is a real service. Rehearsal, practice and run-thru are not.
   An unnamed time is treated as a service. */
function pcoIsServiceTime(time) {
  const n = String(time && time.name ? time.name : "").trim();
  if (!n) return true;
  return !PCO_NON_SERVICE_RE.test(n);
}

/* Service times of a plan, sorted by start. Non-service times are left out. */
function pcoServiceTimes(plan) {
  const all = Array.isArray(plan && plan.times) ? plan.times : [];
  const list = all.filter(pcoIsServiceTime);
  list.sort(function (a, b) { return pcoServiceWindow(plan, a).startMs - pcoServiceWindow(plan, b).startMs; });
  return list;
}

function pcoPlanSessions(plan) {
  if (!plan) return [];
  const pid = String(plan.id);
  return sessions.filter(function (r) { return r && r.plan_id && String(r.plan_id) === pid; });
}

function pcoSessionForTime(plan, time, idx) {
  const name = pcoTimeName(time, idx);
  const list = pcoPlanSessions(plan);
  for (let i = 0; i < list.length; i++) {
    if (String(list[i].plan_time || "") === name) return list[i];
  }
  return null;
}

function pcoFindPlan(id) {
  const key = String(id || "");
  for (let i = 0; i < pco.plans.length; i++) {
    if (String(pco.plans[i].id) === key) return pco.plans[i];
  }
  return null;
}

/* ---------- page note (never shows team or runner) ---------- */

function pcoShowNote(text) {
  const el = $("pco-note");
  pco.lastNote = text || "";
  if (!el) return;
  el.textContent = pco.lastNote;
  el.hidden = !pco.lastNote;
}

/* ---------- cached plans + cloud read ---------- */

function pcoLoadCache() {
  try {
    const raw = localStorage.getItem(STORE_PCO_PLANS);
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && Array.isArray(obj.plans)) return obj.plans;
  } catch (e) { /* ignore */ }
  return [];
}

function pcoSaveCache(plans) {
  try { localStorage.setItem(STORE_PCO_PLANS, JSON.stringify({ at: Date.now(), plans: plans })); } catch (e) { /* ignore */ }
}

async function pcoFetchPlans() {
  try {
    const res = await fetch(PCO_PLANS_URL + "?select=*&order=plan_date.asc", {
      headers: cloudHeaders(false),
      cache: "no-store"
    });
    if (!res.ok) throw new Error("pco_plans HTTP " + res.status);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error("bad pco_plans answer");
    pco.plans = rows;
    pco.loaded = true;
    pco.source = "cloud";
    pcoSaveCache(rows);
  } catch (e) {
    pco.plans = pcoLoadCache();
    pco.loaded = true;
    pco.source = "cache";
    pcoShowNote("Planning Center plan could not be read. Use Start session and markers as usual.");
  }
  return pco.plans;
}

/* ---------- plan for today + schedule ---------- */

function pcoDayRange(offsetDays) {
  const n = new Date();
  const s = new Date(n.getFullYear(), n.getMonth(), n.getDate() + (offsetDays || 0));
  const e = new Date(n.getFullYear(), n.getMonth(), n.getDate() + (offsetDays || 0) + 1);
  return { startMs: s.getTime(), endMs: e.getTime() };
}

/* Service times of a plan that fall on today's local date. */
function pcoPlanTimesToday(plan) {
  const day = pcoDayRange(0);
  return pcoServiceTimes(plan).filter(function (t) {
    const w = pcoServiceWindow(plan, t);
    return w.startMs && w.endMs && w.startMs < day.endMs && w.endMs > day.startMs;
  });
}

/* Every plan with at least one service today, oldest service first. */
function pcoTodayPlans() {
  const out = [];
  pco.plans.forEach(function (plan) {
    const times = pcoPlanTimesToday(plan);
    if (times.length) out.push({ plan: plan, times: times });
  });
  out.sort(function (a, b) {
    return pcoServiceWindow(a.plan, a.times[0]).startMs - pcoServiceWindow(b.plan, b.times[0]).startMs;
  });
  return out;
}

/* Pick the plan for today by the real service times, not by plan_date. */
function pcoPickTodayPlan() {
  const list = pcoTodayPlans();
  if (!list.length) return null;
  const now = Date.now();
  let active = null, next = null, last = null;
  list.forEach(function (item) {
    item.times.forEach(function (t) {
      const w = pcoServiceWindow(item.plan, t);
      if (!active && now >= w.startMs && now < w.endMs) active = item.plan;
      if (!next && w.startMs > now) next = item.plan;
      last = item.plan;
    });
  });
  return active || next || last;
}

/* Date shown in Admin for a plan: first real service date if known, else plan_date. */
function pcoPlanDisplayDate(plan) {
  const services = pcoServiceTimes(plan);
  if (services.length) {
    const s = pcoServiceWindow(plan, services[0]).startMs;
    if (s) return pcoDateKey(new Date(s));
  }
  return String(plan && plan.plan_date ? plan.plan_date : "").slice(0, 10);
}

function pcoPlanSortMs(plan) {
  const services = pcoServiceTimes(plan);
  if (services.length) {
    const s = pcoServiceWindow(plan, services[0]).startMs;
    if (s) return s;
  }
  return pcoDateFromKey(plan && plan.plan_date).getTime() || 0;
}

function pcoServiceWindow(plan, time) {
  const s = Date.parse(time && time.starts_at);
  let e = Date.parse(time && time.ends_at);
  const items = Array.isArray(time && time.items) ? time.items : [];
  const lastEnd = items.length ? Date.parse(items[items.length - 1].ends_at) : 0;
  if (!isFinite(e) || !e) e = isFinite(lastEnd) && lastEnd ? lastEnd : s + 3600000;
  if (isFinite(lastEnd) && lastEnd > e) e = lastEnd;
  return { startMs: isFinite(s) ? s : 0, endMs: isFinite(e) ? e : 0 };
}

function pcoBuildDefs(time) {
  const counters = {};
  const defs = [{ label: "Pre-service", type: "skipped", skip: true, startMs: 0 }];
  const items = Array.isArray(time && time.items) ? time.items : [];
  items.forEach(function (it) {
    const entry = pcoMapType(it.item_type);
    let label, type, skip;
    if (entry.count) {
      type = String(entry.label || "Counted").trim().toLowerCase() || "counted";
      counters[type] = (counters[type] || 0) + 1;
      label = String(entry.label || "Section").trim() + " " + counters[type];
      skip = false;
    } else {
      label = String(it.title || it.item_type || "Item").trim() || "Item";
      type = "skipped";
      skip = true;
    }
    defs.push({ label: label, type: type, skip: skip, startMs: Date.parse(it.starts_at) || 0 });
  });
  return defs;
}

/* ---------- auto capture ---------- */

function pcoArmWake() {
  if (typeof acquireWakeLock !== "function") return;
  const now = Date.now();
  const waiting = pcoTodayPlans().some(function (item) {
    return item.times.some(function (t) { return pcoServiceWindow(item.plan, t).endMs > now; });
  });
  if (waiting && !running) acquireWakeLock();
}

async function pcoStartAuto(plan, time, idx) {
  if (pco.auto) return;
  const win = pcoServiceWindow(plan, time);
  const serviceName = pcoTimeName(time, idx);
  if (!running) {
    // Safari needs one tap to allow the microphone. After that, capture runs by itself.
    pcoShowNote("Tap Start once to allow the microphone. Auto capture will then run by itself.");
    return;
  }
  if (session.active) return; // a manual session is running; leave it alone
  startSession();
  const defs = pcoBuildDefs(time);
  const pre = session.sections[0];
  pre.label = "Pre-service";
  pre.type = "skipped";
  pre.skip = true;
  session.counters = { section: 0, worship: 0, teaching: 0 };
  pco.auto = {
    active: true,
    planId: String(plan.id),
    planTitle: String(plan.title || ""),
    serviceName: serviceName,
    idx: idx,
    startMs: win.startMs,
    endMs: win.endMs,
    defs: defs,
    nextDef: 1,
    sectionMeta: [{ label: "Pre-service", type: "skipped", skip: true }]
  };
  if (typeof renderSections === "function") renderSections();
  if (typeof renderSessionUi === "function") renderSessionUi();
  if (typeof renderStats === "function") renderStats();
  liveStatus.textContent = "Auto capture started: " + serviceName + ".";
  pcoShowNote("Auto capture running: " + serviceName + ".");
  pcoApplySections(pco.auto, Date.now());
}

function pcoApplySections(a, now) {
  if (!a || !session.active) return;
  let changed = false;
  while (a.nextDef < a.defs.length && now >= a.defs[a.nextDef].startMs) {
    const def = a.defs[a.nextDef];
    const cur = session.sections[session.sections.length - 1];
    cur.endWall = now;
    cur.t1 = round1((now - session.startWall) / 1000);
    const t0 = cur.t1;
    const sec = newSection(def.label, def.type, now, t0);
    sec.skip = !!def.skip;
    session.sections.push(sec);
    a.sectionMeta.push({ label: def.label, type: def.type, skip: !!def.skip });
    a.nextDef += 1;
    changed = true;
  }
  if (changed) {
    if (typeof renderSections === "function") renderSections();
    if (typeof renderSessionUi === "function") renderSessionUi();
    if (typeof renderStats === "function") renderStats();
  }
}

async function pcoStopAuto(a) {
  if (!a || !pco.auto || pco.autoSaving) return;
  pco.autoSaving = true;
  try {
    const origUpload = cloudUploadSession;
    let rec = null;
    cloudUploadSession = function () { return false; };
    try {
      if (session.active) stopSession();
      rec = lastSaved;
    } finally {
      cloudUploadSession = origUpload;
    }
    pco.auto = null;
    const key = a.planId + "|" + a.serviceName;
    pco.autoDone[key] = true;
    if (!rec) {
      pcoShowNote("Auto capture ended early: the service was too short to save. Use Start session as usual.");
      return;
    }
    const meta = a.sectionMeta;
    (rec.sections || []).forEach(function (s, i) {
      const m = meta[i] || { type: "section", skip: false };
      s.skip = !!m.skip;
      s.type = m.type || "section";
    });
    const plan = pcoFindPlan(a.planId) || pco.todayPlan;
    rec.plan_id = a.planId;
    rec.plan_time = a.serviceName;
    rec.plan_title = plan && plan.title ? String(plan.title) : a.planTitle;
    rec.team = plan && Array.isArray(plan.team) ? plan.team : [];
    rec.runner_name = plan && plan.audio_runner ? String(plan.audio_runner) : "";
    rec.synced = false;
    saveSessions();
    if (typeof renderSessions === "function") renderSessions();
    await cloudUploadSession(rec);
    liveStatus.textContent = "Auto capture saved: " + a.serviceName + ".";
    pcoShowNote("Auto capture saved " + a.serviceName + ".");
    if (typeof pcoTryAutoPlanEmail === "function") pcoTryAutoPlanEmail(plan);
  } finally {
    pco.autoSaving = false;
  }
}

async function pcoTick() {
  const today = pcoTodayPlans();
  if (!today.length) return;
  const now = Date.now();

  if (pco.auto) {
    const a = pco.auto;
    if (!session.active) {
      // the user stopped the session by hand; do not restart it
      pco.auto = null;
      pco.autoDone[a.planId + "|" + a.serviceName] = true;
    } else {
      pcoApplySections(a, now);
      if (now >= a.endMs + PCO_GRACE_MS) await pcoStopAuto(a);
      return;
    }
  }

  // start only on real service times today
  for (let p = 0; p < today.length; p++) {
    const plan = today[p].plan;
    const times = today[p].times;
    for (let i = 0; i < times.length; i++) {
      const time = times[i];
      const name = pcoTimeName(time, i);
      const win = pcoServiceWindow(plan, time);
      if (!win.startMs || !win.endMs) continue;
      if (now < win.startMs - PCO_LEAD_MS || now >= win.endMs) continue;
      if (pco.autoDone[String(plan.id) + "|" + name]) continue;
      if (pcoSessionForTime(plan, time, i)) { pco.autoDone[String(plan.id) + "|" + name] = true; continue; }
      await pcoStartAuto(plan, time, i);
      return;
    }
  }

  // all services done and saved: send the plan report once
  for (let q = 0; q < today.length; q++) {
    const plan2 = today[q].plan;
    const times2 = today[q].times;
    const lastEnd = times2.reduce(function (m, t) { return Math.max(m, pcoServiceWindow(plan2, t).endMs); }, 0);
    if (lastEnd && now >= lastEnd + PCO_GRACE_MS) {
      if (typeof pcoTryAutoPlanEmail === "function") pcoTryAutoPlanEmail(plan2);
    }
  }
  pcoArmWake();
}

function pcoStartTicking() {
  if (pco.tickTimer) clearInterval(pco.tickTimer);
  pco.tickTimer = setInterval(function () { pcoTick(); }, 1000);
}

async function pcoRefresh(manual) {
  await pcoFetchPlans();
  pco.todayPlan = pco.source === "cloud" || pco.plans.length ? pcoPickTodayPlan() : null;
  pco.autoDone = {};
  pcoRenderAdmin();
  if (pco.todayPlan) {
    const times = pcoServiceTimes(pco.todayPlan);
    const now = Date.now();
    const first = times.filter(function (t) { return pcoServiceWindow(pco.todayPlan, t).endMs > now; })[0] || times[0];
    const win = first ? pcoServiceWindow(pco.todayPlan, first) : null;
    if (pco.source === "cache" && !pco.plans.length) {
      pcoShowNote("Planning Center plan could not be read. Use Start session and markers as usual.");
    } else if (win && now < win.startMs - PCO_LEAD_MS) {
      pcoShowNote("Auto capture armed for " + pco.todayPlan.title + " at " + fmtTime(win.startMs) + ".");
    } else {
      pcoShowNote("");
    }
  } else if (pco.source === "cloud") {
    pcoShowNote("");
  }
  pcoArmWake();
  pcoTick();
}

/* ---------- relay sync ---------- */

/* One pcoSync relay call. Returns { ok, timedOut, json, error }. Same 90 s timeout for all callers. */
async function pcoSyncCall() {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  const timer = controller ? setTimeout(function () {
    timedOut = true;
    controller.abort();
  }, 90000) : null;
  try {
    const res = await fetch(settings.relayUrl.trim(), {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ secret: (settings.relaySecret || "").trim(), action: "pcoSync" }),
      signal: controller ? controller.signal : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    if (!json || typeof json !== "object") throw new Error("the relay did not answer with JSON (HTTP " + res.status + ")");
    if (json.ok !== true) throw new Error(json.error || "the relay reported a failure");
    return { ok: true, timedOut: false, json: json };
  } catch (e) {
    return { ok: false, timedOut: timedOut, error: (e && e.message ? e.message : "network error") };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* Reload pco_plans without changing the page note. Returns true on success. */
async function pcoReloadPlansQuiet() {
  try {
    const res = await fetch(PCO_PLANS_URL + "?select=*&order=plan_date.asc", {
      headers: cloudHeaders(false),
      cache: "no-store"
    });
    if (!res.ok) throw new Error("pco_plans HTTP " + res.status);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error("bad pco_plans answer");
    pco.plans = rows;
    pco.loaded = true;
    pco.source = "cloud";
    pcoSaveCache(rows);
    return true;
  } catch (e) {
    return false;
  }
}

async function pcoRelaySync() {
  const status = $("pco-sync-status");
  const problem = !(settings.relayUrl || "").trim()
    ? "No relay URL. Add it under Report relay."
    : (!/^https:\/\//i.test(settings.relayUrl.trim())
      ? "The relay URL must start with https://."
      : (!(settings.relaySecret || "").trim() ? "No shared secret. Add it under Report relay." : ""));
  if (problem) { if (status) status.textContent = problem; return false; }
  if (pco.relayBusy) return false;
  pco.relayBusy = true;
  if (status) status.textContent = "Asking the relay to sync Planning Center plans…";
  try {
    const r = await pcoSyncCall();
    if (!r.ok) {
      if (r.timedOut) {
        if (status) status.textContent = "Plan sync is taking too long. Check Executions in Apps Script.";
        return false;
      }
      if (status) status.textContent = "Plan sync failed: " + r.error + ".";
      return false;
    }
    pco.lastSync = new Date().toISOString();
    if (status) status.textContent = "Plan sync done: " + (r.json.count === undefined ? "ok" : r.json.count + " plan rows") + ".";
    await pcoRefresh(true);
    return true;
  } catch (e) {
    if (status) status.textContent = "Plan sync failed: " + (e && e.message ? e.message : "network error") + ".";
    return false;
  } finally {
    pco.relayBusy = false;
  }
}

/* Quiet sync when the page opens. Runs only with relay settings, no capture session,
   and no auto sync in the last 5 minutes. */
function pcoAutoSyncAllowed() {
  const url = (settings.relayUrl || "").trim();
  const secret = (settings.relaySecret || "").trim();
  if (!url || !/^https:\/\//i.test(url) || !secret) return false;
  if (typeof session !== "undefined" && session && session.active) return false;
  if (pco.auto || pco.autoSaving) return false;
  try {
    const last = Number(localStorage.getItem(PCO_AUTO_SYNC_KEY) || "0");
    if (isFinite(last) && last > 0 && Date.now() - last < PCO_AUTO_SYNC_MIN_MS) return false;
  } catch (e) { /* storage may be off */ }
  return true;
}

async function pcoAutoSyncOnOpen() {
  if (pco.relayBusy) return false;
  if (!pcoAutoSyncAllowed()) return false;
  try { localStorage.setItem(PCO_AUTO_SYNC_KEY, String(Date.now())); } catch (e) { /* ignore */ }
  pco.relayBusy = true;
  const status = $("pco-sync-status");
  try {
    const r = await pcoSyncCall();
    if (!r.ok) {
      if (status) status.textContent = r.timedOut
        ? "Plan sync is taking too long. Check Executions in Apps Script."
        : "Plan sync on open failed. Use Sync PCO plans.";
      return false;
    }
    pco.lastSync = new Date().toISOString();
    const loaded = await pcoReloadPlansQuiet();
    if (loaded) {
      pco.todayPlan = pcoPickTodayPlan();
      pco.autoDone = {};
      pcoRenderAdmin();
    }
    if (status) status.textContent = loaded
      ? "Plan sync done: " + (r.json.count === undefined ? "ok" : r.json.count + " plan rows") + "."
      : "Plan sync done, but the plan list could not be reloaded. Tap Refresh.";
    return true;
  } catch (e) {
    if (status) status.textContent = "Plan sync on open failed. Use Sync PCO plans.";
    return false;
  } finally {
    pco.relayBusy = false;
  }
}

/* ---------- Admin panels (created here so the rest of Admin stays the same) ---------- */

function pcoEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}

function pcoBuildAdmin() {
  const admin = $("view-admin");
  if (!admin || $("pco-panel")) return;

  const panel = pcoEl("section", "panel");
  panel.id = "pco-panel";
  panel.setAttribute("aria-labelledby", "pco-heading");
  const head = pcoEl("div", "panel__head");
  head.appendChild(pcoEl("h2", "panel__title", "Planning Center")).id = "pco-heading";
  const tools = pcoEl("span", "panel__tools");
  const syncBtn = pcoEl("button", "btn btn--ghost btn--small", "Sync PCO plans");
  syncBtn.id = "pco-sync";
  syncBtn.type = "button";
  tools.appendChild(syncBtn);
  head.appendChild(tools);
  panel.appendChild(head);

  const form = pcoEl("div", "form");
  const today = pcoEl("p", "field__hint", "Today: —");
  today.id = "pco-today";
  form.appendChild(today);
  const syncState = pcoEl("p", "field__hint", "");
  syncState.id = "pco-sync-status";
  syncState.setAttribute("role", "status");
  form.appendChild(syncState);

  const field = pcoEl("div", "field");
  const lab = pcoEl("label", "field__label", "Plan report");
  lab.setAttribute("for", "plan-pick");
  field.appendChild(lab);
  const pick = pcoEl("select", "input input--select");
  pick.id = "plan-pick";
  field.appendChild(pick);
  form.appendChild(field);

  const planState = pcoEl("p", "field__hint", "Plan reports: automatic after the last service is saved.");
  planState.id = "plan-email-state";
  field.appendChild(planState);
  const emailBtn = pcoEl("button", "btn btn--primary", "Email plan report");
  emailBtn.id = "plan-email";
  emailBtn.type = "button";
  field.appendChild(emailBtn);
  const planStatus = pcoEl("p", "email-status");
  planStatus.id = "plan-status";
  planStatus.setAttribute("role", "status");
  planStatus.hidden = true;
  field.appendChild(planStatus);
  panel.appendChild(form);
  admin.appendChild(panel);

  // small item-type mapping table
  const mapPanel = pcoEl("section", "panel");
  mapPanel.id = "pco-map-panel";
  mapPanel.setAttribute("aria-labelledby", "pco-map-heading");
  const mh = pcoEl("div", "panel__head");
  const mTitle = pcoEl("h2", "panel__title", "Plan item types");
  mTitle.id = "pco-map-heading";
  mh.appendChild(mTitle);
  mh.appendChild(pcoEl("span", "panel__meta", "Counted items become Worship or Teaching. Others stay in the report as skipped."));
  mapPanel.appendChild(mh);
  const mForm = pcoEl("div", "form");
  const wrap = pcoEl("div");
  wrap.id = "pco-map-table";
  mForm.appendChild(wrap);
  const addRow = pcoEl("div", "inputrow");
  const addInput = pcoEl("input", "input input--text");
  addInput.id = "pco-map-add-type";
  addInput.placeholder = "New item type (for example: communion)";
  addInput.autocomplete = "off";
  addInput.spellcheck = false;
  const addBtn = pcoEl("button", "btn btn--ghost btn--small", "Add type");
  addBtn.type = "button";
  addBtn.id = "pco-map-add-btn";
  addRow.appendChild(addInput);
  addRow.appendChild(addBtn);
  mForm.appendChild(addRow);
  mapPanel.appendChild(mForm);
  admin.appendChild(mapPanel);

  syncBtn.addEventListener("click", function () { pcoRelaySync(); });
  emailBtn.addEventListener("click", function () { pcoEmailPlanManual(emailBtn); });
  pick.addEventListener("change", function () { if (typeof cloudRenderPlanMeta === "function") cloudRenderPlanMeta(); });
  addBtn.addEventListener("click", function () {
    const v = addInput.value.trim().toLowerCase();
    if (!v) return;
    if (!pcoMap[v]) pcoMap[v] = { type: v, label: "Skip", count: false };
    addInput.value = "";
    pcoSaveMap();
    pcoRenderMapTable();
  });
  pcoRenderMapTable();
}

function pcoRenderMapTable() {
  const wrap = $("pco-map-table");
  if (!wrap) return;
  wrap.textContent = "";
  const table = document.createElement("table");
  table.style.cssText = "width:100%;border-collapse:collapse;font-size:13px;";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  ["Item type", "Label", "Counts"].forEach(function (h) {
    const th = document.createElement("th");
    th.textContent = h;
    th.style.cssText = "text-align:left;padding:6px 8px;border-bottom:1px solid #2c3136;color:#8b939b;font-weight:700;";
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  const keys = Object.keys(pcoMap).sort();
  keys.forEach(function (k) {
    const m = pcoMap[k];
    const tr = document.createElement("tr");
    const td0 = document.createElement("td");
    td0.textContent = k;
    td0.style.cssText = "padding:6px 8px;border-bottom:1px solid #1e2225;";
    const td1 = document.createElement("td");
    td1.style.cssText = "padding:6px 8px;border-bottom:1px solid #1e2225;";
    const inp = document.createElement("input");
    inp.className = "input input--text";
    inp.value = m.label;
    inp.setAttribute("aria-label", "Label for " + k);
    inp.addEventListener("change", function () {
      m.label = inp.value.trim() || (m.count ? "Worship" : "Skip");
      pcoSaveMap();
    });
    td1.appendChild(inp);
    const td2 = document.createElement("td");
    td2.style.cssText = "padding:6px 8px;border-bottom:1px solid #1e2225;";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !!m.count;
    cb.setAttribute("aria-label", "Count " + k);
    cb.addEventListener("change", function () {
      m.count = cb.checked;
      if (m.count && (m.label === "Skip" || !m.label)) m.label = "Worship";
      inp.value = m.label;
      pcoSaveMap();
    });
    td2.appendChild(cb);
    tr.appendChild(td0);
    tr.appendChild(td1);
    tr.appendChild(td2);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);
}

function pcoRenderAdmin() {
  const today = $("pco-today");
  if (today) {
    if (pco.todayPlan) {
      today.textContent = "Today: " + pco.todayPlan.title + " · " + pcoServiceTimes(pco.todayPlan).length + " service time(s). Auto capture is on.";
    } else {
      today.textContent = pco.source === "cache"
        ? "Today: plan could not be read from the cloud. Manual capture only."
        : "Today: no Planning Center plan. Manual capture only.";
    }
  }
  const pick = $("plan-pick");
  if (pick) {
    const prev = pick.value;
    pick.textContent = "";
    const withSessions = {};
    sessions.forEach(function (r) { if (r && r.plan_id) withSessions[String(r.plan_id)] = true; });
    const list = pco.plans.slice().sort(function (a, b) {
      return pcoPlanSortMs(b) - pcoPlanSortMs(a);
    });
    if (!list.length) {
      const o = document.createElement("option");
      o.value = "";
      o.textContent = "No plans yet";
      pick.appendChild(o);
      pick.disabled = true;
    } else {
      pick.disabled = false;
      list.forEach(function (pl) {
        const o = document.createElement("option");
        o.value = String(pl.id);
        const st = String(pl.service_type || "").trim();
        o.textContent = pcoPlanDisplayDate(pl) + " · " + (pl.title || "Plan") + (st ? " · " + st : "") + (withSessions[String(pl.id)] ? " · saved" : "");
        pick.appendChild(o);
      });
      pick.value = list.some(function (pl) { return String(pl.id) === prev; }) ? prev : String((pco.todayPlan || list[0]).id);
    }
  }
  if (typeof cloudRenderPlanMeta === "function") cloudRenderPlanMeta();
}

/* ---------- plan report email (manual or automatic) ---------- */

async function pcoGetPlanRecs(plan) {
  const pid = String(plan.id);
  if (cloud.online && typeof cloudFetchAll === "function") {
    try {
      const all = await cloudFetchAll();
      return all.filter(function (r) { return r && r.plan_id && String(r.plan_id) === pid; });
    } catch (e) { /* fall back to local */ }
  }
  return pcoPlanSessions(plan);
}

async function pcoEmailPlanManual(btn) {
  const status = $("plan-status");
  const pick = $("plan-pick");
  const plan = pick && pick.value ? pcoFindPlan(pick.value) : null;
  if (!plan) { if (status) { status.textContent = "No plan to report."; status.hidden = false; } return; }
  const problem = typeof relayProblem === "function" ? relayProblem() : "";
  if (problem) { if (status) { status.textContent = problem; status.hidden = false; status.className = "email-status is-err"; } return; }
  if (ui.emailBusy) return;
  if (status) { status.textContent = "Loading plan sessions…"; status.hidden = false; status.className = "email-status"; }
  const recs = await pcoGetPlanRecs(plan);
  if (!recs.length) { if (status) { status.textContent = "No saved sessions for this plan yet."; status.className = "email-status is-err"; } return; }
  const ok = await sendReport({ kind: "planJob", plan: plan, recs: recs, manual: true }, btn);
  if (status) {
    status.hidden = false;
    status.textContent = ok
      ? "Plan report sent to " + settings.recipients.length + (settings.recipients.length === 1 ? " recipient." : " recipients.")
      : "Plan report not sent: " + (ui.pendingEmail && ui.pendingEmail.error ? ui.pendingEmail.error : "check the relay and try again") + ".";
    status.className = "email-status " + (ok ? "is-ok" : "is-err");
  }
  if (ok) {
    cloudMarkPlanSent(plan.id);
    if (typeof cloudRenderPlanMeta === "function") cloudRenderPlanMeta();
  }
}

/* ---------- start-up ---------- */

function pcoInit() {
  pcoBuildAdmin();
  const anchor = $("meter-card");
  if (anchor && !$("pco-note")) {
    const note = document.createElement("p");
    note.className = "note";
    note.id = "pco-note";
    note.hidden = true;
    note.setAttribute("role", "status");
    anchor.parentNode.insertBefore(note, anchor);
  }
  const refresh = $("admin-refresh");
  if (refresh) refresh.addEventListener("click", function () { pcoRefresh(true); });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) { pcoArmWake(); pcoTick(); }
  });
  window.addEventListener("online", function () { pcoRefresh(false); });
  pcoStartTicking();
  pcoRefresh(false);
  pcoAutoSyncOnOpen();
}
