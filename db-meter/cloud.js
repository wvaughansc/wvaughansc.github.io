/* dB Meter — Supabase saved sessions: plain REST calls, local cache, upload retry. */
"use strict";

const CLOUD_URL = "https://kycemejgiwnqialjaohn.supabase.co/rest/v1/sessions";
const CLOUD_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5Y2VtZWpnaXducWlhbGphb2huIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4OTg0NzMsImV4cCI6MjExMzQ3NDQ3M30.YWCriSXBu6BsvoyTrNNESdU6aTAz_ebV3EFzHO7Had0";
const CLOUD_METER_KEY = "meter-3f8c2b7d-9a41-4e6c-b5d2-7f10c8ae63b9";
const STORE_CLOUD = "dbmeter.v1.cloud";

const cloud = {
  online: null,       // null = not checked yet, true / false = last check
  busy: false,
  pending: 0,         // local sessions not yet uploaded
  lastError: "",
  lastSync: 0,
  autoBusy: false,
  autoProblem: ""     // reason the automatic previous-month email did not go
};

function cloudHeaders(json) {
  const h = {
    "apikey": CLOUD_ANON,
    "Authorization": "Bearer " + CLOUD_ANON,
    "x-meter-key": CLOUD_METER_KEY
  };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

function cloudPad(n) { return (n < 10 ? "0" : "") + n; }

function cloudNewId(ms) {
  return "s-" + ms + "-" + Math.random().toString(36).slice(2, 8);
}

function cloudLegacyId(rec) {
  const d = new Date(rec && rec.date);
  const ms = isNaN(d.getTime()) ? 0 : d.getTime();
  return "s-" + ms + "-" + Math.round(toNum(rec && rec.duration, 0));
}

function cloudEnsureIds() {
  let changed = false;
  sessions.forEach(function (rec) {
    if (!rec) return;
    if (!rec.id) { rec.id = cloudLegacyId(rec); changed = true; }
  });
  if (changed) saveSessions();
}

/* ---------- local cloud notes (sent months) ---------- */

function cloudLoadMeta() {
  try {
    const m = JSON.parse(localStorage.getItem(STORE_CLOUD) || "{}");
    if (!m || typeof m !== "object") return { sent: {} };
    if (!m.sent || typeof m.sent !== "object") m.sent = {};
    if (!m.planSent || typeof m.planSent !== "object") m.planSent = {};
    return m;
  } catch (e) { return { sent: {}, planSent: {} }; }
}

function cloudSaveMeta(m) {
  try { localStorage.setItem(STORE_CLOUD, JSON.stringify(m)); } catch (e) { /* ignore */ }
}

function cloudMonthSentAt(key) {
  if (!key) return "";
  return cloudLoadMeta().sent[key] || "";
}

function cloudMarkMonthSent(key) {
  if (!key) return;
  const m = cloudLoadMeta();
  m.sent[key] = new Date().toISOString();
  cloudSaveMeta(m);
  cloudRenderMeta();
}

function cloudPlanSentAt(planId) {
  if (!planId) return "";
  return cloudLoadMeta().planSent[String(planId)] || "";
}

function cloudMarkPlanSent(planId) {
  if (!planId) return;
  const m = cloudLoadMeta();
  if (!m.planSent) m.planSent = {};
  m.planSent[String(planId)] = new Date().toISOString();
  cloudSaveMeta(m);
  cloudRenderPlanMeta();
}

/* ---------- record <-> row ---------- */

function cloudRecToRow(rec) {
  const d = new Date(rec.date);
  const startMs = isNaN(d.getTime()) ? Date.now() : d.getTime();
  const dd = new Date(startMs);
  const dur = Math.max(0, Math.round(toNum(rec.duration, 0)));
  const off = toNum(rec.offset, DEFAULT_OFFSET);
  const sections = Array.isArray(rec.sections) ? rec.sections : [];
  const dataCopy = Object.assign({}, rec);
  delete dataCopy.synced;
  const numOrNull = function (v) {
    return (v === null || v === undefined || !isFinite(Number(v))) ? null : Number(v);
  };
  const planId = rec.plan_id ? String(rec.plan_id) : null;
  const row = {
    id: rec.id,
    session_date: dd.getFullYear() + "-" + cloudPad(dd.getMonth() + 1) + "-" + cloudPad(dd.getDate()),
    started_at: new Date(startMs).toISOString(),
    ended_at: new Date(startMs + dur * 1000).toISOString(),
    duration_seconds: dur,
    avg_db: numOrNull(rec.avg),
    peak_db: numOrNull(rec.peak),
    low_db: numOrNull(rec.low),
    noise_floor_db: numOrNull(rec.floor),
    offset_db: off,
    calibrated: Math.abs(off - DEFAULT_OFFSET) >= 0.05,
    section_count: sections.length,
    plan_id: planId,
    plan_time: planId && rec.plan_time ? String(rec.plan_time) : null,
    team: planId && Array.isArray(rec.team) ? rec.team : null,
    data: dataCopy
  };
  // runner_name belongs to the Audio person on a plan. Leave it alone for manual sessions.
  if (planId) row.runner_name = rec.runner_name ? String(rec.runner_name) : null;
  return row;
}

function cloudRowToRec(row) {
  if (!row || !row.data || typeof row.data !== "object") return null;
  const rec = Object.assign({}, row.data);
  rec.id = row.id || rec.id || cloudLegacyId(rec);
  if (row.plan_id) rec.plan_id = String(row.plan_id);
  if (row.plan_time) rec.plan_time = String(row.plan_time);
  if (Array.isArray(row.team) && row.team.length) rec.team = row.team;
  if (row.runner_name) rec.runner_name = String(row.runner_name);
  rec.synced = true;
  return rec;
}

/* ---------- REST calls ---------- */

async function cloudFetchAll() {
  const res = await fetch(CLOUD_URL + "?select=id,data,plan_id,plan_time,team,runner_name&order=started_at.desc", {
    headers: cloudHeaders(false),
    cache: "no-store"
  });
  if (!res.ok) throw new Error("cloud HTTP " + res.status);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("cloud: bad answer");
  const out = [];
  rows.forEach(function (row) {
    const rec = cloudRowToRec(row);
    if (rec) out.push(rec);
  });
  return out;
}

async function cloudUpsertRow(rec) {
  const res = await fetch(CLOUD_URL + "?on_conflict=id", {
    method: "POST",
    headers: Object.assign(cloudHeaders(true), { "Prefer": "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify(cloudRecToRow(rec))
  });
  if (!res.ok) throw new Error("cloud HTTP " + res.status);
}

async function cloudDeleteSessions(ids) {
  if (!ids || !ids.length) return false;
  try {
    const res = await fetch(CLOUD_URL + "?id=in.(" + ids.map(encodeURIComponent).join(",") + ")", {
      method: "DELETE",
      headers: cloudHeaders(false)
    });
    return res.ok;
  } catch (e) { return false; }
}

/* ---------- state shown in Admin ---------- */

function cloudUpdatePending() {
  let n = 0;
  sessions.forEach(function (r) { if (r && !r.synced) n++; });
  cloud.pending = n;
}

function cloudStateText() {
  if (cloud.busy || cloud.online === null) return "Cloud: checking…";
  if (!cloud.online) {
    return (cloud.pending ? "Not uploaded: " + cloud.pending + ". " : "") + "Offline — using the local copy. Retrying when the network is back.";
  }
  if (cloud.pending) return "Not uploaded: " + cloud.pending + ". Retrying…";
  return "Saved to cloud.";
}

function cloudFormatWhen(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + ", " +
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function cloudRenderMeta() {
  const el = $("month-sent");
  if (!el) return;
  const meta = cloudLoadMeta();
  const keys = Object.keys(meta.sent);
  let lastKey = "", lastIso = "";
  keys.forEach(function (k) {
    if (!lastIso || meta.sent[k] > lastIso) { lastIso = meta.sent[k]; lastKey = k; }
  });
  let text = lastKey
    ? "Last monthly email: " + monthLabelOf(lastKey) + " sent " + cloudFormatWhen(lastIso) + "."
    : "Last monthly email: none yet.";
  if (cloud.autoProblem) text += " " + cloud.autoProblem;
  el.textContent = text;
}

function cloudUpdateUi() {
  const el = $("cloud-state");
  if (el) {
    el.textContent = cloudStateText();
    el.hidden = false;
  }
  cloudRenderMeta();
  if (typeof cloudRenderPlanMeta === "function") cloudRenderPlanMeta();
}

/* ---------- upload one saved session (after Stop & save) ---------- */

async function cloudUploadSession(rec) {
  if (!rec) return false;
  cloudEnsureIds();
  if (!rec.id) return false;
  rec.synced = false;
  cloudUpdatePending();
  saveSessions();
  cloudUpdateUi();
  try {
    await cloudUpsertRow(rec);
    rec.synced = true;
    cloud.online = true;
    cloud.lastError = "";
  } catch (e) {
    rec.synced = false;
    cloud.lastError = e && e.message ? e.message : "network error";
  }
  saveSessions();
  cloudUpdatePending();
  cloudUpdateUi();
  if (typeof renderSessions === "function") renderSessions();
  return !!rec.synced;
}

/* ---------- sync: read cloud, upload local sessions missing there ---------- */

async function cloudSyncNow(manual) {
  if (cloud.busy) return cloud.online;
  cloud.busy = true;
  cloudEnsureIds();
  cloudUpdateUi();
  let remote = null;
  try {
    remote = await cloudFetchAll();
    cloud.online = true;
    cloud.lastError = "";
  } catch (e) {
    cloud.online = false;
    cloud.lastError = e && e.message ? e.message : "network error";
    remote = null;
  }
  if (remote) {
    const remoteIds = {};
    remote.forEach(function (r) { remoteIds[r.id] = true; });
    const need = sessions.filter(function (r) { return r && r.id && !remoteIds[r.id]; });
    for (let i = 0; i < need.length; i++) {
      try {
        await cloudUpsertRow(need[i]);
        remoteIds[need[i].id] = true;
      } catch (e) {
        cloud.online = false;
        cloud.lastError = e && e.message ? e.message : "network error";
        break;
      }
    }
    const merged = remote.slice();
    sessions.forEach(function (r) {
      if (!r || !r.id || remoteIds[r.id]) return;
      merged.push(Object.assign({}, r, { synced: false }));
    });
    merged.sort(function (a, b) {
      const ta = new Date(a.date).getTime() || 0;
      const tb = new Date(b.date).getTime() || 0;
      return tb - ta;
    });
    sessions = merged;
    saveSessions();
  }
  cloud.busy = false;
  cloud.lastSync = Date.now();
  cloudUpdatePending();
  if (typeof renderSessions === "function") renderSessions();
  cloudUpdateUi();
  if (manual) {
    liveStatus.textContent = cloud.online ? "Sessions refreshed from the cloud." : "Offline. Using the local copy.";
  }
  return cloud.online;
}

/* ---------- automatic previous-month report ---------- */

function cloudPrevMonthKey(now) {
  const d = now || new Date();
  let y = d.getFullYear();
  let m = d.getMonth(); // 0-based index of this month; previous month is m - 1
  if (m === 0) { y -= 1; m = 12; }
  return y + "-" + cloudPad(m);
}

function cloudRenderPlanMeta() {
  const el = $("plan-email-state");
  if (!el) return;
  const meta = cloudLoadMeta();
  const keys = Object.keys(meta.planSent || {});
  let lastKey = "", lastIso = "";
  keys.forEach(function (k) {
    if (!lastIso || meta.planSent[k] > lastIso) { lastIso = meta.planSent[k]; lastKey = k; }
  });
  let text = lastKey
    ? "Last plan email: sent " + cloudFormatWhen(lastIso) + "."
    : "Last plan email: none yet.";
  el.textContent = text;
}

async function cloudAutoMonthly() {
  if (cloud.autoBusy) return;
  const key = cloudPrevMonthKey();
  if (cloudMonthSentAt(key)) { cloudRenderMeta(); return; }
  cloud.autoBusy = true;
  try {
    let recs = null;
    if (cloud.online) {
      try {
        const all = await cloudFetchAll();
        recs = all.filter(function (r) { return monthKeyOf(r) === key; });
      } catch (e) { recs = null; }
    }
    if (recs === null) {
      recs = sessions.filter(function (r) { return monthKeyOf(r) === key; });
    }
    if (!recs.length) { cloudRenderMeta(); return; }
    const problem = relayProblem();
    if (problem) {
      cloud.autoProblem = "The " + monthLabelOf(key) + " report was not emailed automatically: " + problem;
      cloudRenderMeta();
      return;
    }
    if (ui.emailBusy) { cloud.autoProblem = "The " + monthLabelOf(key) + " report is waiting to send."; cloudRenderMeta(); return; }
    cloud.autoProblem = "";
    ui.pendingEmail = null;
    await sendReport({ kind: "monthJob", monthKey: key, recs: recs }, null);
    if (!ui.pendingEmail) cloudMarkMonthSent(key);
    else cloud.autoProblem = "The " + monthLabelOf(key) + " report was not emailed automatically: " + (cloud.lastError || "the relay did not accept it") + ". Use Email monthly report to send it now.";
    cloudRenderMeta();
  } finally {
    cloud.autoBusy = false;
  }
}

/* ---------- start-up ---------- */

function cloudInit() {
  cloudEnsureIds();
  window.addEventListener("online", function () {
    cloudSyncNow(false).then(function () { cloudAutoMonthly(); });
  });
  window.addEventListener("offline", function () {
    cloud.online = false;
    cloudUpdateUi();
  });
  setInterval(function () {
    if (cloud.busy) return;
    if (cloud.pending > 0 || cloud.online === false || cloud.online === null) cloudSyncNow(false);
  }, 20000);
  cloudUpdatePending();
  cloudUpdateUi();
  cloudSyncNow(false).then(function () { cloudAutoMonthly(); });
}
