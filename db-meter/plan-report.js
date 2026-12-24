/* dB Meter — plan reports and monthly reports grouped by plan.
   Loaded after boot.js and pco.js. It reuses the HTML/PDF helpers in report.js
   and replaces sendReport/buildMonthlyReport so plan jobs and grouped monthly
   reports work without changing the rest of the page. */
"use strict";

const _origBuildMonthlyReportData = buildMonthlyReportData;
const _origSendReport = sendReport;

function pcoIsSkippedSection(rec, i) {
  return !!(rec && Array.isArray(rec.sections) && rec.sections[i] && rec.sections[i].skip === true);
}

/* Build the report view of one saved service, with skipped items kept out of the averages. */
function pcoAdjustService(rec, plan) {
  const sd = emailReportData(rec);
  const serviceName = String(rec.plan_time || "Service");
  const planDate = plan ? pcoDateFromKey(plan.plan_date) : new Date(sd.startMs);
  sd.serviceName = serviceName;
  sd.planId = rec.plan_id ? String(rec.plan_id) : "";
  sd.planTitle = plan ? String(plan.title || "") : "";
  sd.dateLine = fmtDateLong(planDate) + " · " + serviceName;
  sd.dateShort = fmtDateShort(planDate) + " · " + serviceName;

  const rawSecs = Array.isArray(rec.sections) ? rec.sections : [];
  let anySkip = false;
  sd.sections.forEach(function (s, i) {
    const sk = pcoIsSkippedSection(rec, i);
    s.skip = sk;
    if (sk) {
      anySkip = true;
      if (!/\(skipped\)/.test(s.label)) s.label = s.label + " (skipped)";
    }
  });
  if (anySkip) {
    const counted = sd.sections.filter(function (s) { return !s.skip; });
    let sumE = 0, w = 0, peak = null, low = null;
    let sumEC = 0, peakC = null, lowC = null;
    counted.forEach(function (s) {
      const dur = Math.max(0, s.duration);
      if (s.avg !== null && isFinite(s.avg) && dur > 0) {
        sumE += Math.pow(10, s.avg / 10) * dur;
        w += dur;
      }
      if (s.avgC !== null && s.avgC !== undefined && isFinite(s.avgC) && dur > 0) sumEC += Math.pow(10, s.avgC / 10) * dur;
      if (s.peak !== null && isFinite(s.peak) && (peak === null || s.peak > peak)) peak = s.peak;
      if (s.low !== null && isFinite(s.low) && (low === null || s.low < low)) low = s.low;
      if (s.peakC !== null && s.peakC !== undefined && isFinite(s.peakC) && (peakC === null || s.peakC > peakC)) peakC = s.peakC;
      if (s.lowC !== null && s.lowC !== undefined && isFinite(s.lowC) && (lowC === null || s.lowC < lowC)) lowC = s.lowC;
    });
    sd.avg = w > 0 ? round1(10 * Math.log10(sumE / w)) : null;
    sd.peak = peak;
    sd.low = low;
    sd.avgC = w > 0 && sumEC > 0 ? round1(10 * Math.log10(sumEC / w)) : null;
    sd.peakC = peakC;
    sd.lowC = lowC;
    sd.countedDuration = Math.round(w);
  } else {
    sd.countedDuration = sd.duration;
  }
  return sd;
}

function pcoCombineTotals(list) {
  let sum = 0, w = 0, plainSum = 0, plainN = 0, peak = null, low = null;
  let sumC = 0, wC = 0, plainSumC = 0, plainNC = 0, peakC = null, lowC = null;
  list.forEach(function (sd) {
    const dur = Math.max(0, toNum(sd.countedDuration !== undefined ? sd.countedDuration : sd.duration, 0));
    if (sd.avg !== null && isFinite(sd.avg)) {
      plainSum += sd.avg; plainN += 1;
      if (dur > 0) { sum += sd.avg * dur; w += dur; }
    }
    if (sd.avgC !== null && sd.avgC !== undefined && isFinite(sd.avgC)) {
      plainSumC += sd.avgC; plainNC += 1;
      if (dur > 0) { sumC += sd.avgC * dur; wC += dur; }
    }
    if (sd.peak !== null && isFinite(sd.peak) && (peak === null || sd.peak > peak)) peak = sd.peak;
    if (sd.low !== null && isFinite(sd.low) && (low === null || sd.low < low)) low = sd.low;
    if (sd.peakC !== null && sd.peakC !== undefined && isFinite(sd.peakC) && (peakC === null || sd.peakC > peakC)) peakC = sd.peakC;
    if (sd.lowC !== null && sd.lowC !== undefined && isFinite(sd.lowC) && (lowC === null || sd.lowC < lowC)) lowC = sd.lowC;
  });
  let avg = null;
  if (w > 0) avg = round1(sum / w);
  else if (plainN > 0) avg = round1(plainSum / plainN);
  let avgC = null;
  if (wC > 0) avgC = round1(sumC / wC);
  else if (plainNC > 0) avgC = round1(plainSumC / plainNC);
  return { avg: avg, peak: peak, low: low, avgC: avgC, peakC: peakC, lowC: lowC };
}

function pcoCalLine(list) {
  const offs = [];
  let anyCal = false;
  list.forEach(function (sd) {
    offs.push(sd.offset);
    if (sd.calibrated) anyCal = true;
  });
  if (!offs.length) return "";
  const same = offs.every(function (v) { return Math.abs(v - offs[0]) < 0.05; });
  return same
    ? (anyCal ? "Calibrated" : "Uncalibrated") + " · " + signedDb(offs[0]) + " dB offset"
    : "Session offsets vary (see each service)";
}

/* ---------- one plan report ---------- */

function buildPlanReportData(plan, recs) {
  const times = typeof pcoServiceTimes === "function"
    ? pcoServiceTimes(plan)
    : (Array.isArray(plan && plan.times) ? plan.times.slice() : []);
  const firstWin = times.length ? pcoServiceWindow(plan, times[0]) : null;
  const planDate = firstWin && firstWin.startMs
    ? new Date(firstWin.startMs)
    : pcoDateFromKey(plan && plan.plan_date);
  const title = String((plan && plan.title) || "Plan");

  const used = {};
  const list = [];
  times.forEach(function (time, idx) {
    const name = pcoTimeName(time, idx);
    const rec = (recs || []).find(function (r) { return String(r.plan_time || "") === name; });
    if (rec) { used[name] = true; list.push(pcoAdjustService(rec, plan)); }
  });
  (recs || []).forEach(function (r, i) {
    if (!r) return;
    const key = String(r.plan_time || "") + "#" + i;
    if (r.plan_time && used[String(r.plan_time)]) return;
    list.push(pcoAdjustService(r, plan));
  });
  list.sort(function (a, b) { return a.startMs - b.startMs; });

  const runner = String((plan && plan.audio_runner) || (recs && recs[0] && recs[0].runner_name) || "").trim();
  const calLine = pcoCalLine(list);
  const tot = pcoCombineTotals(list);
  const n = list.length;
  const countLine = fmtDateLong(planDate) + " · " + n + (n === 1 ? " service" : " services");
  const rows = list.map(function (sd, i) {
    return {
      label: sd.serviceName + " · " + fmtTime(sd.startMs) + " – " + fmtTime(sd.endMs),
      index: i,
      dateShort: sd.serviceName,
      dateLine: sd.dateLine,
      avg: sd.avg,
      peak: sd.peak,
      low: sd.low,
      avgC: sd.avgC,
      peakC: sd.peakC,
      lowC: sd.lowC,
      duration: sd.duration,
      data: sd
    };
  });

  return {
    kind: "plan",
    planId: plan ? String(plan.id) : "",
    planTitle: title,
    date: planDate,
    dateLine: fmtDateLong(planDate),
    dateShort: fmtDateShort(planDate),
    runner: runner || "Not listed",
    runnerLine: "Audio runner: " + (runner || "Not listed"),
    serviceCountLine: n + (n === 1 ? " service" : " services"),
    countLine: countLine,
    calLine: calLine,
    subject: "dB Meter plan report - " + title + " - " + fmtDateShort(planDate),
    pdfName: "db-meter-plan-" + (plan ? plan.id : "plan") + ".pdf",
    rows: rows,
    sessions: list,
    totals: { avg: tot.avg, peak: tot.peak, low: tot.low, avgC: tot.avgC, peakC: tot.peakC, lowC: tot.lowC, count: n, weightedByDuration: true }
  };
}

function buildTextEmailPlan(data) {
  const L = [];
  L.push("dB METER - PLAN SOUND LEVEL REPORT");
  L.push(data.planTitle);
  L.push(data.dateLine + " · " + data.serviceCountLine);
  L.push(data.runnerLine);
  if (data.calLine) L.push(data.calLine + " · Average weighted by service duration");
  L.push("");
  L.push("PLAN TOTALS (" + data.totals.count + (data.totals.count === 1 ? " service" : " services") + ")");
  L.push("Average (Leq, weighted by service duration): " + dbText(data.totals.avg));
  L.push("Peak: " + dbText(data.totals.peak));
  L.push("Low: " + dbText(data.totals.low));
  if (hasC(data.totals)) L.push(cLineText(data.totals));
  L.push("");
  L.push("SERVICES");
  data.rows.forEach(function (r) {
    L.push("   " + r.label + " · Average " + dbText(r.avg) + " · Peak " + dbText(r.peak) + " · Low " + dbText(r.low));
    if (hasC(r)) L.push("      " + cLineText(r));
  });
  L.push("");
  data.rows.forEach(function (r) {
    const sd = r.data;
    L.push(sd.serviceName + " · " + sd.rangeLine + " · " + fmtDuration(sd.duration));
    L.push("SERVICE TOTALS (skipped items not counted): Average " + dbText(sd.avg) + " · Peak " + dbText(sd.peak) + " · Low " + dbText(sd.low) + " · Noise floor " + dbText(sd.floor));
    if (hasC(sd)) L.push("   " + cLineText(sd));
    L.push("SECTIONS (" + sd.sections.length + ")");
    sd.sections.forEach(function (s, i) {
      L.push("   " + (i + 1) + ". " + s.label + " · " + fmtTime(s.startMs) + " – " + fmtTime(s.endMs) + " · " + fmtDuration(s.duration));
      L.push("      Average " + dbText(s.avg) + " · Peak " + dbText(s.peak) + " · Low " + dbText(s.low));
      if (hasC(s)) L.push("      " + cLineText(s));
      if (s.bands) {
        L.push("      Octave bands: " + BANDS.map(function (b, k) {
          return b.label + " Hz " + (s.bands[k] === null ? "-" : fmtDb(s.bands[k]) + " dB");
        }).join(" · "));
      }
    });
    L.push("Timeline graph: see the HTML version of this email.");
    L.push("");
  });
  L.push("dB Meter estimate from the iPad microphone. Not a certified sound level meter.");
  return L.join("\n");
}

function buildHtmlEmailPlan(data) {
  const F = "font-family:Helvetica,Arial,sans-serif;";
  const h = [];
  h.push("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + htmlEsc(data.subject) + "</title></head>");
  h.push("<body style=\"margin:0;padding:0;background:#eef0f2;\">");
  h.push("<div style=\"padding:18px 12px;background:#eef0f2;\">");
  h.push("<div style=\"max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #d5d8db;\">");
  h.push("<div style=\"background:#14171a;padding:20px 24px;border-bottom:4px solid #ff9e1b;\">");
  h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:2px;color:#ff9e1b;\">dB METER</div>");
  h.push("<div style=\"" + F + "font-size:24px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;padding-top:6px;\">Plan sound level report</div>");
  h.push("<div style=\"" + F + "font-size:12px;color:#b9c0c6;padding-top:6px;\">" + htmlEsc(ascii(data.dateLine)) + " · " + htmlEsc(data.serviceCountLine) + "</div>");
  h.push("</div>");
  h.push("<div style=\"padding:20px 24px 8px 24px;\">");
  h.push("<div style=\"" + F + "font-size:19px;font-weight:bold;color:#14171a;\">" + htmlEsc(ascii(data.planTitle)) + "</div>");
  h.push("<div style=\"" + F + "font-size:13px;font-weight:bold;color:#4a5158;padding-top:6px;\">" + htmlEsc(ascii(data.runnerLine)) + "</div>");
  h.push("<div style=\"" + F + "font-size:12px;color:#4a5158;padding-top:6px;\">" + htmlEsc(ascii(data.dateLine)) + " · " + htmlEsc(ascii(data.calLine)) + " · Average weighted by service duration</div>");
  h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:16px 0 6px 0;border-bottom:1px solid #e2e5e8;\">PLAN TOTALS</div>");
  h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;\"><tr>");
  const cards = [["Average (Leq)", dbText(data.totals.avg), zoneHex(data.totals.avg)], ["Peak", dbText(data.totals.peak), "#14171a"], ["Low", dbText(data.totals.low), "#14171a"], ["Services", String(data.totals.count), "#14171a"]];
  cards.forEach(function (c, i) {
    const pad = i === 0 ? "0 6px 0 0" : (i === 3 ? "0 0 0 6px" : "0 6px");
    h.push("<td width=\"25%\" valign=\"top\" style=\"padding:" + pad + ";\">");
    h.push("<div style=\"background:#f5f6f7;border:1px solid #d5d8db;border-top:3px solid #ff9e1b;padding:9px 10px;\">");
    h.push("<div style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#6b7379;text-transform:uppercase;\">" + htmlEsc(c[0]) + "</div>");
    h.push("<div style=\"" + F + "font-size:19px;font-weight:bold;color:" + c[2] + ";padding-top:2px;white-space:nowrap;\">" + htmlEsc(ascii(c[1])) + "</div>");
    h.push("</div></td>");
  });
  h.push("</tr></table>");
  if (hasC(data.totals)) h.push("<div style=\"" + F + "font-size:11px;color:#4a5158;padding-top:8px;\">" + htmlEsc(ascii(cLineText(data.totals))) + "</div>");
  h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:18px 0 8px 0;border-bottom:1px solid #e2e5e8;\">SERVICES (" + data.totals.count + ")</div>");
  h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;border:1px solid #d5d8db;border-collapse:collapse;\">");
  h.push("<tr style=\"background:#eef0f2;\">");
  [["Service", "left", ""], ["Average", "right", "width:84px;"], ["Peak", "right", "width:84px;"], ["Low", "right", "width:84px;"]].forEach(function (c) {
    h.push("<td align=\"" + c[1] + "\" style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#4a5158;text-transform:uppercase;padding:7px 10px;border-bottom:2px solid #14171a;" + c[2] + "\">" + c[0] + "</td>");
  });
  h.push("</tr>");
  data.rows.forEach(function (r) {
    h.push("<tr style=\"background:#ffffff;\">");
    h.push("<td style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;\">" + htmlEsc(ascii(r.label)) + "</td>");
    h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:" + zoneHex(r.avg) + ";padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.avg))) + cSubHtml(r.avgC) + "</td>");
    h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.peak))) + cSubHtml(r.peakC) + "</td>");
    h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.low))) + cSubHtml(r.lowC) + "</td>");
    h.push("</tr>");
  });
  h.push("</table>");
  h.push("</div>");
  data.rows.forEach(function (r, ri) {
    const sd = r.data;
    const lead = "<div style=\"" + F + "background:#14171a;padding:10px 12px;margin-bottom:14px;\">" +
      "<span style=\"font-size:14px;font-weight:bold;color:#ffffff;\">" + htmlEsc(ascii(sd.serviceName)) + "</span>" +
      "<span style=\"font-size:11px;color:#ff9e1b;padding-left:10px;\">" + htmlEsc(ascii(sd.rangeLine)) + " · " + htmlEsc(fmtDuration(sd.duration)) + "</span></div>";
    h.push("<div style=\"border-top:3px solid #ff9e1b;\">");
    pushSessionHtml(h, sd, "pbg" + ri + "s", lead);
    h.push("</div>");
  });
  h.push("<div style=\"background:#14171a;padding:12px 24px;\"><div style=\"" + F + "font-size:10px;color:#9aa1a8;\">SPL-style estimate from the iPad microphone. Not a certified sound level meter.</div></div>");
  h.push("</div></div></body></html>");
  return h.join("");
}

function buildPlanReport(plan, recs) {
  const data = buildPlanReportData(plan, recs);
  return {
    subject: data.subject,
    text: buildTextEmailPlan(data),
    html: buildHtmlEmailPlan(data),
    pdfName: data.pdfName,
    pdfBase64: buildPdf(data),
    data: data
  };
}

/* ---------- monthly report grouped by plan ---------- */

buildMonthlyReportData = function (monthKey, recs) {
  const label = monthLabelOf(monthKey);
  const sorted = (recs || []).slice().sort(function (a, b) {
    return (new Date(a && a.date).getTime() || 0) - (new Date(b && b.date).getTime() || 0);
  });
  const groups = [];
  const byKey = {};
  const all = [];
  sorted.forEach(function (rec) {
    if (!rec) return;
    const plan = rec.plan_id ? (typeof pcoFindPlan === "function" ? pcoFindPlan(rec.plan_id) : null) : null;
    const isPlan = !!rec.plan_id;
    const sd = isPlan ? pcoAdjustService(rec, plan) : emailReportData(rec);
    if (!isPlan) sd.dateShort = fmtDateShort(sd.date);
    const gkey = isPlan ? "p-" + String(rec.plan_id) : "s-" + String(rec.id || all.length);
    let g = byKey[gkey];
    if (!g) {
      let gTitle = "", gDateLine = "", gDateShort = "", gRunner = "";
      if (isPlan) {
        const pservices = plan && typeof pcoServiceTimes === "function" ? pcoServiceTimes(plan) : [];
        const pwin = pservices.length ? pcoServiceWindow(plan, pservices[0]) : null;
        const pdate = pwin && pwin.startMs ? new Date(pwin.startMs) : (sd.startMs ? new Date(sd.startMs) : sd.date);
        gTitle = plan ? String(plan.title || "Plan") : (rec.plan_title ? String(rec.plan_title) : "Plan");
        gDateLine = fmtDateLong(pdate);
        gDateShort = fmtDateShort(pdate);
        gRunner = String((plan && plan.audio_runner) || rec.runner_name || "").trim();
      }
      g = { key: gkey, isPlan: isPlan, title: gTitle, dateLine: gDateLine, dateShort: gDateShort, runnerLine: gRunner ? "Audio runner: " + gRunner : "", rows: [], sessions: [] };
      byKey[gkey] = g;
      groups.push(g);
    }
    const row = {
      date: sd.date,
      dateShort: sd.dateShort,
      dateLine: sd.dateLine,
      avg: sd.avg,
      peak: sd.peak,
      low: sd.low,
      avgC: sd.avgC,
      peakC: sd.peakC,
      lowC: sd.lowC,
      duration: sd.duration,
      data: sd,
      groupKey: gkey,
      groupTitle: g.title,
      groupDate: g.dateLine,
      groupDateShort: g.dateShort,
      runnerLine: g.runnerLine,
      isPlan: isPlan
    };
    g.rows.push(row);
    g.sessions.push(sd);
    all.push(row);
  });
  groups.forEach(function (g) {
    g.rows[0].isFirstInGroup = true;
    g.rows.forEach(function (r) { r.isFirstInGroup = (r === g.rows[0]); });
    const t = pcoCombineTotals(g.sessions);
    g.totals = { avg: t.avg, peak: t.peak, low: t.low, avgC: t.avgC, peakC: t.peakC, lowC: t.lowC, count: g.rows.length };
    g.label = g.isPlan
      ? (g.title + " · " + g.dateLine + (g.runnerLine ? " · " + g.runnerLine : ""))
      : g.rows[0].dateLine;
  });
  const allSd = [];
  groups.forEach(function (g) { g.sessions.forEach(function (sd) { allSd.push(sd); }); });
  const tot = pcoCombineTotals(allSd);
  const calLine = pcoCalLine(allSd);
  const n = all.length;
  const planCount = groups.filter(function (g) { return g.isPlan; }).length;
  return {
    kind: "month",
    monthKey: monthKey,
    monthLabel: label,
    countLine: n + (n === 1 ? " session" : " sessions") + (planCount ? " · " + planCount + (planCount === 1 ? " plan" : " plans") : ""),
    calLine: calLine,
    subject: "dB Meter monthly report - " + label,
    pdfName: "db-meter-monthly-" + monthKey + ".pdf",
    rows: all,
    groups: groups,
    sessions: allSd,
    totals: { avg: tot.avg, peak: tot.peak, low: tot.low, avgC: tot.avgC, peakC: tot.peakC, lowC: tot.lowC, count: n, weightedByDuration: true }
  };
};

function buildTextEmailMonthGrouped(data) {
  const L = [];
  L.push("dB METER - MONTHLY SOUND LEVEL REPORT");
  L.push(data.monthLabel + " · " + data.countLine);
  L.push(data.calLine);
  L.push("");
  L.push("MONTH TOTALS (" + data.totals.count + (data.totals.count === 1 ? " session" : " sessions") + ")");
  L.push("Average (Leq, weighted by session duration): " + dbText(data.totals.avg));
  L.push("Peak: " + dbText(data.totals.peak));
  L.push("Low: " + dbText(data.totals.low));
  if (hasC(data.totals)) L.push(cLineText(data.totals));
  L.push("");
  L.push("BY PLAN");
  data.groups.forEach(function (g) {
    if (g.isPlan) {
      L.push("PLAN: " + g.title + " · " + g.dateLine + (g.runnerLine ? " · " + g.runnerLine : ""));
      L.push("   Plan total: Average " + dbText(g.totals.avg) + " · Peak " + dbText(g.totals.peak) + " · Low " + dbText(g.totals.low));
      if (hasC(g.totals)) L.push("   " + cLineText(g.totals));
    }
    g.rows.forEach(function (r) {
      const lab = r.isPlan ? (r.data.serviceName + " · " + r.data.rangeLine) : r.dateShort;
      L.push("   " + lab + " · " + fmtDuration(r.duration) + " · Average " + dbText(r.avg) + " · Peak " + dbText(r.peak) + " · Low " + dbText(r.low));
      if (hasC(r)) L.push("      " + cLineText(r));
    });
  });
  L.push("");
  data.groups.forEach(function (g) {
    if (g.isPlan) {
      L.push("PLAN: " + g.title + " · " + g.dateLine + (g.runnerLine ? " · " + g.runnerLine : ""));
    }
    g.rows.forEach(function (r) {
      const sd = r.data;
      L.push(sd.dateLine + " · " + sd.rangeLine + " · " + fmtDuration(sd.duration));
      L.push("WHOLE SESSION: Average " + dbText(sd.avg) + " · Peak " + dbText(sd.peak) + " · Low " + dbText(sd.low) + " · Noise floor " + dbText(sd.floor));
      if (hasC(sd)) L.push("   " + cLineText(sd));
      L.push("SECTIONS (" + sd.sections.length + ")");
      sd.sections.forEach(function (s, i) {
        L.push("   " + (i + 1) + ". " + s.label + " · " + fmtTime(s.startMs) + " – " + fmtTime(s.endMs) + " · " + fmtDuration(s.duration));
        L.push("      Average " + dbText(s.avg) + " · Peak " + dbText(s.peak) + " · Low " + dbText(s.low));
        if (hasC(s)) L.push("      " + cLineText(s));
        if (s.bands) {
          L.push("      Octave bands: " + BANDS.map(function (b, k) {
            return b.label + " Hz " + (s.bands[k] === null ? "-" : fmtDb(s.bands[k]) + " dB");
          }).join(" · "));
        }
      });
      L.push("Timeline graph: see the HTML version of this email.");
      L.push("");
    });
  });
  L.push("dB Meter estimate from the iPad microphone. Not a certified sound level meter.");
  return L.join("\n");
}

function buildHtmlEmailMonthGrouped(data) {
  const F = "font-family:Helvetica,Arial,sans-serif;";
  const h = [];
  h.push("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + htmlEsc(data.subject) + "</title></head>");
  h.push("<body style=\"margin:0;padding:0;background:#eef0f2;\">");
  h.push("<div style=\"padding:18px 12px;background:#eef0f2;\">");
  h.push("<div style=\"max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #d5d8db;\">");
  h.push("<div style=\"background:#14171a;padding:20px 24px;border-bottom:4px solid #ff9e1b;\">");
  h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:2px;color:#ff9e1b;\">dB METER</div>");
  h.push("<div style=\"" + F + "font-size:24px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;padding-top:6px;\">Monthly sound level report</div>");
  h.push("<div style=\"" + F + "font-size:12px;color:#b9c0c6;padding-top:6px;\">" + htmlEsc(ascii(data.monthLabel)) + " · " + htmlEsc(data.countLine) + "</div>");
  h.push("</div>");
  h.push("<div style=\"padding:20px 24px 8px 24px;\">");
  h.push("<div style=\"" + F + "font-size:12px;color:#4a5158;padding-bottom:14px;\">" + htmlEsc(ascii(data.calLine)) + " · Average weighted by session duration</div>");
  h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding-bottom:6px;border-bottom:1px solid #e2e5e8;\">MONTH TOTALS</div>");
  h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;\"><tr>");
  const cards = [["Average (Leq)", dbText(data.totals.avg), zoneHex(data.totals.avg)], ["Peak", dbText(data.totals.peak), "#14171a"], ["Low", dbText(data.totals.low), "#14171a"], ["Sessions", String(data.totals.count), "#14171a"]];
  cards.forEach(function (c, i) {
    const pad = i === 0 ? "0 6px 0 0" : (i === 3 ? "0 0 0 6px" : "0 6px");
    h.push("<td width=\"25%\" valign=\"top\" style=\"padding:" + pad + ";\">");
    h.push("<div style=\"background:#f5f6f7;border:1px solid #d5d8db;border-top:3px solid #ff9e1b;padding:9px 10px;\">");
    h.push("<div style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#6b7379;text-transform:uppercase;\">" + htmlEsc(c[0]) + "</div>");
    h.push("<div style=\"" + F + "font-size:19px;font-weight:bold;color:" + c[2] + ";padding-top:2px;white-space:nowrap;\">" + htmlEsc(ascii(c[1])) + "</div>");
    h.push("</div></td>");
  });
  h.push("</tr></table>");
  if (hasC(data.totals)) h.push("<div style=\"" + F + "font-size:11px;color:#4a5158;padding-top:8px;\">" + htmlEsc(ascii(cLineText(data.totals))) + "</div>");
  h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:18px 0 8px 0;border-bottom:1px solid #e2e5e8;\">BY PLAN</div>");
  h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;border:1px solid #d5d8db;border-collapse:collapse;\">");
  h.push("<tr style=\"background:#eef0f2;\">");
  [["Plan / service", "left", ""], ["Average", "right", "width:84px;"], ["Peak", "right", "width:84px;"], ["Low", "right", "width:84px;"]].forEach(function (c) {
    h.push("<td align=\"" + c[1] + "\" style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#4a5158;text-transform:uppercase;padding:7px 10px;border-bottom:2px solid #14171a;" + c[2] + "\">" + c[0] + "</td>");
  });
  h.push("</tr>");
  data.groups.forEach(function (g) {
    if (g.isPlan) {
      h.push("<tr style=\"background:#14171a;\"><td colspan=\"4\" style=\"" + F + "font-size:11px;font-weight:bold;color:#ffffff;padding:7px 10px;\">" + htmlEsc(ascii(g.title + " · " + g.dateLine + (g.runnerLine ? " · " + g.runnerLine : ""))) + "</td></tr>");
    }
    g.rows.forEach(function (r) {
      const nm = r.isPlan ? r.data.serviceName + " · " + r.data.rangeLine : r.dateShort;
      h.push("<tr style=\"background:#ffffff;\">");
      h.push("<td style=\"" + F + "font-size:12px;font-weight:bold;color:#14171a;padding:7px 10px;border-bottom:1px solid #e2e5e8;\">" + htmlEsc(ascii(nm)) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:12px;font-weight:bold;color:" + zoneHex(r.avg) + ";padding:7px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.avg))) + cSubHtml(r.avgC) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:12px;font-weight:bold;color:#14171a;padding:7px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.peak))) + cSubHtml(r.peakC) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:12px;font-weight:bold;color:#14171a;padding:7px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.low))) + cSubHtml(r.lowC) + "</td>");
      h.push("</tr>");
    });
  });
  h.push("</table></div>");
  let gi = 0;
  data.groups.forEach(function (g) {
    if (g.isPlan) {
      h.push("<div style=\"padding:20px 24px 0 24px;\"><div style=\"" + F + "background:#14171a;border-left:4px solid #ff9e1b;padding:12px 14px;\">" +
        "<div style=\"" + F + "font-size:17px;font-weight:bold;color:#ffffff;\">" + htmlEsc(ascii(g.title)) + "</div>" +
        "<div style=\"" + F + "font-size:12px;color:#b9c0c6;padding-top:4px;\">" + htmlEsc(ascii(g.dateLine)) + (g.runnerLine ? " · " + htmlEsc(ascii(g.runnerLine)) : "") + "</div>" +
        "<div style=\"" + F + "font-size:11px;color:#ff9e1b;padding-top:4px;\">Plan totals: Average " + htmlEsc(ascii(dbText(g.totals.avg))) + " · Peak " + htmlEsc(ascii(dbText(g.totals.peak))) + " · Low " + htmlEsc(ascii(dbText(g.totals.low))) + "</div>" +
        (hasC(g.totals) ? "<div style=\"" + F + "font-size:11px;color:#b9c0c6;padding-top:2px;\">" + htmlEsc(ascii(cLineText(g.totals))) + "</div>" : "") +
        "</div></div>");
    }
    g.rows.forEach(function (r) {
      const sd = r.data;
      gi += 1;
      const lead = "<div style=\"" + F + "background:#14171a;padding:10px 12px;margin-bottom:14px;\">" +
        "<span style=\"font-size:14px;font-weight:bold;color:#ffffff;\">" + htmlEsc(ascii(sd.dateLine)) + "</span>" +
        "<span style=\"font-size:11px;color:#ff9e1b;padding-left:10px;\">" + htmlEsc(ascii(sd.rangeLine)) + " · " + htmlEsc(fmtDuration(sd.duration)) + "</span></div>";
      h.push("<div style=\"border-top:3px solid #ff9e1b;\">");
      pushSessionHtml(h, sd, "obg" + gi + "s", lead);
      h.push("</div>");
    });
  });
  h.push("<div style=\"background:#14171a;padding:12px 24px;\"><div style=\"" + F + "font-size:10px;color:#9aa1a8;\">SPL-style estimate from the iPad microphone. Not a certified sound level meter.</div></div>");
  h.push("</div></div></body></html>");
  return h.join("");
}

buildMonthlyReport = function (monthKey, recs) {
  const data = buildMonthlyReportData(monthKey, recs);
  return {
    subject: data.subject,
    text: buildTextEmailMonthGrouped(data),
    html: buildHtmlEmailMonthGrouped(data),
    pdfName: data.pdfName,
    pdfBase64: buildPdf(data),
    data: data
  };
};

/* ---------- send wrapper: plan jobs and grouped monthly jobs ---------- */

function setPlanStatus(msg, kind) {
  const el = $("plan-status");
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
  el.className = "email-status" + (kind === "ok" ? " is-ok" : (kind === "err" ? " is-err" : ""));
}

sendReport = async function (source, btn) {
  const isPlan = !!(source && source.kind === "planJob");
  const isMonth = !!(source && source.kind === "monthJob");
  if (!isPlan && !isMonth) return _origSendReport(source, btn);
  const setStatus = isPlan ? setPlanStatus : setMonthStatus;
  const idleLabel = isPlan ? "Email plan report" : "Email monthly report";
  ui.emailBusy = true;
  ui.pendingEmail = null;
  if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
  setStatus("Sending report…", "busy");
  let report;
  try {
    report = isPlan ? buildPlanReport(source.plan, source.recs) : buildMonthlyReport(source.monthKey, source.recs);
  } catch (e) {
    ui.emailBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = "Retry email"; }
    setStatus("Could not build the report: " + (e && e.message ? e.message : "unknown error") + ".", "err");
    return false;
  }
  const payload = {
    secret: (settings.relaySecret || "").trim(),
    recipients: settings.recipients.slice(),
    subject: report.subject,
    text: report.text,
    html: report.html,
    pdfBase64: report.pdfBase64,
    pdfName: report.pdfName
  };
  let ctrl = null;
  try { if (typeof AbortController === "function") ctrl = new AbortController(); } catch (e) { ctrl = null; }
  const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 45000) : 0;
  try {
    const res = await fetch(settings.relayUrl.trim(), {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    });
    if (timer) clearTimeout(timer);
    const body = await res.text();
    let json = null;
    try { json = JSON.parse(body); } catch (e) { json = null; }
    if (!json || typeof json !== "object") throw new Error("the relay did not answer with JSON (HTTP " + res.status + ")");
    if (json.ok !== true) throw new Error(typeof json.error === "string" && json.error ? json.error : "the relay reported a failure");
    ui.pendingEmail = null;
    const n = settings.recipients.length;
    setStatus("Report sent to " + n + (n === 1 ? " recipient." : " recipients."), "ok");
    if (btn) { btn.disabled = false; btn.textContent = idleLabel; }
    if (!isPlan && !isMonth && emailLastBtn) emailLastBtn.textContent = "Email report";
    liveStatus.textContent = "Report sent.";
    return true;
  } catch (err) {
    if (timer) clearTimeout(timer);
    let msg;
    if (err && err.name === "AbortError") msg = "the relay did not answer in time";
    else if (err instanceof TypeError || /load failed|failed to fetch|network/i.test(String(err && err.message))) msg = "no connection to the relay";
    else msg = err && err.message ? err.message : "network error";
    ui.pendingEmail = { rec: source, error: msg };
    setStatus("Report not sent: " + msg + ". It is kept. Check Wi-Fi, then tap Retry email.", "err");
    if (btn) { btn.disabled = false; btn.textContent = "Retry email"; }
    return false;
  } finally {
    ui.emailBusy = false;
  }
};

/* ---------- automatic plan email after the last service is saved ---------- */

async function pcoTryAutoPlanEmail(plan) {
  if (!plan || pco.autoPlanBusy) return;
  const pid = String(plan.id);
  if (cloudPlanSentAt(pid)) return;
  const times = typeof pcoServiceTimes === "function" ? pcoServiceTimes(plan) : (Array.isArray(plan.times) ? plan.times.slice() : []);
  if (!times.length) return;
  const now = Date.now();
  const lastEnd = times.reduce(function (m, t) { return Math.max(m, pcoServiceWindow(plan, t).endMs); }, 0);
  if (now < lastEnd + PCO_GRACE_MS) return;
  const recs = await pcoGetPlanRecs(plan);
  for (let i = 0; i < times.length; i++) {
    if (!pcoSessionForTime(plan, times[i], i)) return; // wait for every service to be captured
  }
  const problem = relayProblem();
  if (problem) {
    setPlanStatus("The plan report was not emailed automatically: " + problem, "err");
    return;
  }
  pco.autoPlanBusy = true;
  try {
    const ok = await sendReport({ kind: "planJob", plan: plan, recs: recs, auto: true }, null);
    if (ok) {
      cloudMarkPlanSent(pid);
      setPlanStatus("Plan report sent automatically to " + settings.recipients.length + (settings.recipients.length === 1 ? " recipient." : " recipients."), "ok");
    } else {
      setPlanStatus("The plan report was not emailed automatically: " + ((ui.pendingEmail && ui.pendingEmail.error) || "the relay did not accept it") + ". Use Email plan report to send it now.", "err");
    }
  } finally {
    pco.autoPlanBusy = false;
  }
}

pcoInit();
