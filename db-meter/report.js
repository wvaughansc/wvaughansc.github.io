"use strict";
function ascii(s) {
return String(s === null || s === undefined ? "" : s)
.replace(/−/g, "-").replace(/[–—]/g, "-").replace(/·/g, "-")
.replace(/[’‘]/g, "'").replace(/[“”]/g, "\"").replace(/…/g, "...")
.replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/±/g, "+/-")
.replace(/[^\x20-\x7E]/g, "?");
}
function pdfEsc(s) {
return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
function htmlEsc(s) {
return String(s === null || s === undefined ? "" : s)
.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function fmtDateLong(d) {
return d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}
function fmtDateShort(d) {
return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
function fmtTime(ms) {
return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function dbText(v) {
return (v === null || v === undefined || !isFinite(Number(v))) ? "—" : fmtDb(Number(v)) + " dB";
}
function numOrNull(v) {
return (v === null || v === undefined || !isFinite(Number(v))) ? null : Number(v);
}
function hasC(obj) {
return !!(obj && (obj.avgC !== null && obj.avgC !== undefined || obj.peakC !== null && obj.peakC !== undefined || obj.lowC !== null && obj.lowC !== undefined));
}
function cLineText(obj, sep) {
if (!hasC(obj)) return "";
var p = sep || " · ";
return "C-weighted: Average " + dbText(obj.avgC) + p + "Peak " + dbText(obj.peakC) + p + "Low " + dbText(obj.lowC);
}
function roomFilledText(v) {
var s = String(v === null || v === undefined ? "" : v).trim();
var k = s.toLowerCase();
if (k === "¼" || k === "1/4" || k === "quarter") return "1/4";
if (k === "½" || k === "1/2" || k === "half") return "1/2";
if (k === "¾" || k === "3/4" || k === "threequarter" || k === "three-quarter") return "3/4";
if (k === "full") return "Full";
return "";
}
function commentsText(v) {
return String(v === null || v === undefined ? "" : v).replace(/\r\n?/g, "\n").trim().slice(0, 500);
}
function timelineData(data) {
const dur = Math.max(1, data.duration);
const pts = data.series;
const bands = data.sections.map(function (s) { return { t0: s.t0, t1: s.t1, label: s.label }; });
if (!pts.length) {
return { points: [], bands: bands, tMax: dur, lo: 40, hi: 100, step: 15 };
}
let minV = Infinity, maxV = -Infinity;
for (let i = 0; i < pts.length; i++) {
if (pts[i].v < minV) minV = pts[i].v;
if (pts[i].v > maxV) maxV = pts[i].v;
}
const loRaw = Math.min(minV - 4, data.floor !== null ? data.floor - 6 : Infinity, 30);
const hiRaw = Math.max(maxV + 6, ZONE_HIGH + 10);
const NICE = [5, 10, 15, 20, 25, 30, 40, 50];
let step = 50;
for (let i = 0; i < NICE.length; i++) {
if (NICE[i] * 4 >= Math.max(hiRaw, loRaw + 45) - loRaw) { step = NICE[i]; break; }
}
const lo = Math.floor(loRaw / step) * step;
const hi = lo + step * 4;
let drawn = pts;
const maxPts = 600;
if (pts.length > maxPts) {
drawn = [];
const st = pts.length / maxPts;
for (let i = 0; i < maxPts; i++) drawn.push(pts[Math.floor(i * st)]);
drawn.push(pts[pts.length - 1]);
}
return { points: drawn, bands: bands, tMax: dur, lo: lo, hi: hi, step: step };
}
function emailReportData(rec) {
const off = toNum(rec.offset, DEFAULT_OFFSET);
let start = new Date(rec.date);
if (isNaN(start.getTime())) start = new Date();
const startMs = start.getTime();
const dur = Math.max(0, toNum(rec.duration, 0));
const endMs = startMs + dur * 1000;
const calibrated = Math.abs(off - DEFAULT_OFFSET) >= 0.05;
let sections;
if (Array.isArray(rec.sections) && rec.sections.length) {
sections = rec.sections.map(function (s, i) {
const t0 = clamp(toNum(s.t0, 0), 0, dur);
const t1 = clamp(toNum(s.t1, t0), t0, dur);
let bands = null;
if (Array.isArray(s.bands) && s.bands.length === BAND_COUNT) {
bands = s.bands.map(function (v) { return (v === null || v === undefined || !isFinite(Number(v))) ? null : Number(v); });
}
return {
label: s.label || ("Section " + (i + 1)),
t0: t0, t1: t1,
startMs: startMs + t0 * 1000,
endMs: startMs + t1 * 1000,
duration: Math.max(0, Math.round(t1 - t0)),
avg: s.avg === null || s.avg === undefined ? null : toNum(s.avg, null),
peak: s.peak === null || s.peak === undefined ? null : toNum(s.peak, null),
low: s.low === null || s.low === undefined ? null : toNum(s.low, null),
avgC: numOrNull(s.avgC),
peakC: numOrNull(s.peakC),
lowC: numOrNull(s.lowC),
bands: bands
};
});
} else {
sections = [{
label: "Full session", t0: 0, t1: dur, startMs: startMs, endMs: endMs, duration: Math.round(dur),
avg: rec.avg === null || rec.avg === undefined ? null : toNum(rec.avg, null),
peak: rec.peak === null || rec.peak === undefined ? null : toNum(rec.peak, null),
low: rec.low === null || rec.low === undefined ? null : toNum(rec.low, null),
avgC: numOrNull(rec.avgC),
peakC: numOrNull(rec.peakC),
lowC: numOrNull(rec.lowC),
bands: null
}];
}
const series = [];
if (Array.isArray(rec.series)) {
for (let i = 0; i < rec.series.length; i++) {
const p = rec.series[i];
if (!p || p.length < 2) continue;
const t = toNum(p[0], NaN), v = toNum(p[1], NaN);
if (!isFinite(t) || !isFinite(v)) continue;
series.push({ t: clamp(t, 0, dur), v: v + off });
}
}
const dateLine = fmtDateLong(start);
const rangeLine = fmtTime(startMs) + " – " + fmtTime(endMs);
const pad = function (n) { return (n < 10 ? "0" : "") + n; };
const pdfName = "db-meter-report-" + start.getFullYear() + "-" + pad(start.getMonth() + 1) + "-" + pad(start.getDate()) +
"-" + pad(start.getHours()) + pad(start.getMinutes()) + ".pdf";
const data = {
date: start,
dateLine: dateLine,
dateShort: fmtDateShort(start),
rangeLine: rangeLine,
startMs: startMs,
endMs: endMs,
duration: Math.round(dur),
offset: off,
calibrated: calibrated,
calLine: (calibrated ? "Calibrated" : "Uncalibrated") + " · " + signedDb(off) + " dB offset",
avg: rec.avg === null || rec.avg === undefined ? null : toNum(rec.avg, null),
peak: rec.peak === null || rec.peak === undefined ? null : toNum(rec.peak, null),
low: rec.low === null || rec.low === undefined ? null : toNum(rec.low, null),
avgC: numOrNull(rec.avgC),
peakC: numOrNull(rec.peakC),
lowC: numOrNull(rec.lowC),
floor: rec.floor === null || rec.floor === undefined ? null : toNum(rec.floor, null),
roomFilled: roomFilledText(rec.roomFilled),
comments: commentsText(rec.comments),
sections: sections,
series: series,
pdfName: pdfName
};
data.timeline = timelineData(data);
data.subject = "dB Meter report · " + data.dateShort + " · " + rangeLine;
return data;
}
function fitText(str, size, bold, maxW) {
const per = size * (bold ? 0.56 : 0.52);
const maxChars = Math.max(1, Math.floor(maxW / per));
if (str.length <= maxChars) return str;
if (maxChars <= 2) return str.slice(0, maxChars);
return str.slice(0, maxChars - 2) + "..";
}
function pdfWrapLines(str, size, bold, maxW) {
const out = [];
String(str === null || str === undefined ? "" : str).split("\n").forEach(function (para) {
const words = para.split(/\s+/).filter(Boolean);
if (!words.length) { out.push(""); return; }
let line = "";
words.forEach(function (w) {
while (pdfTextWidth(ascii(w), size, bold) > maxW && w.length > 1) {
let cut = w.length - 1;
while (cut > 1 && pdfTextWidth(ascii(w.slice(0, cut)), size, bold) > maxW) cut--;
if (line) { out.push(line); line = ""; }
out.push(w.slice(0, cut));
w = w.slice(cut);
}
const test = line ? line + " " + w : w;
if (pdfTextWidth(ascii(test), size, bold) <= maxW) line = test;
else { if (line) out.push(line); line = w; }
});
if (line) out.push(line);
});
return out;
}
function buildTimelineSvg(data) {
const tl = data.timeline;
const W = 660, H = 190;
const padL = 36, padR = 10, padT = 22, padB = 24;
const gw = W - padL - padR, gh = H - padT - padB;
function x(t) { return padL + clamp(t / tl.tMax, 0, 1) * gw; }
function y(v) { return padT + gh - ((clamp(v, tl.lo, tl.hi) - tl.lo) / (tl.hi - tl.lo)) * gh; }
let s = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + W + " " + H + "\" width=\"100%\" style=\"display:block;max-width:660px;height:auto;background:#ffffff;border:1px solid #d5d8db\">";
s += "<rect x=\"" + padL + "\" y=\"" + padT + "\" width=\"" + gw + "\" height=\"" + gh + "\" fill=\"#fbfbfc\" stroke=\"#d5d8db\" stroke-width=\"1\"/>";
tl.bands.forEach(function (b, i) {
const x0 = x(b.t0), x1 = x(b.t1);
const w = Math.max(1, x1 - x0);
s += "<rect x=\"" + x0.toFixed(1) + "\" y=\"" + padT + "\" width=\"" + w.toFixed(1) + "\" height=\"" + gh + "\" fill=\"" + (i % 2 ? "#eef0f2" : "#fff3dd") + "\"/>";
const lab = fitText(ascii(b.label), 10, true, w - 8);
if (w > 26) s += "<text x=\"" + ((x0 + x1) / 2).toFixed(1) + "\" y=\"" + (padT + 13) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#14171a\" text-anchor=\"middle\">" + htmlEsc(lab) + "</text>";
if (i > 0) s += "<line x1=\"" + x0.toFixed(1) + "\" y1=\"" + padT + "\" x2=\"" + x0.toFixed(1) + "\" y2=\"" + (padT + gh) + "\" stroke=\"#b9bfc5\" stroke-width=\"1\"/>";
});
for (let i = 0; i <= 4; i++) {
const v = tl.lo + tl.step * i;
const yy = Math.round(y(v)) + 0.5;
s += "<line x1=\"" + padL + "\" y1=\"" + yy + "\" x2=\"" + (padL + gw) + "\" y2=\"" + yy + "\" stroke=\"" + (i === 0 ? "#9aa1a8" : "#dde1e4") + "\" stroke-width=\"1\"/>";
s += "<text x=\"" + (padL - 6) + "\" y=\"" + (yy + 3.5) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#6b7379\" text-anchor=\"end\">" + Math.round(v) + "</text>";
}
if (tl.points.length) {
const d = tl.points.map(function (p, i) {
return (i ? "L" : "M") + x(p.t).toFixed(1) + " " + y(p.v).toFixed(1);
}).join(" ");
s += "<path d=\"" + d + "\" fill=\"none\" stroke=\"#14171a\" stroke-width=\"1.3\" stroke-linejoin=\"round\"/>";
} else {
s += "<text x=\"" + (padL + gw / 2) + "\" y=\"" + (padT + gh / 2) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"11\" font-weight=\"bold\" fill=\"#6b7379\" text-anchor=\"middle\">No timeline data</text>";
}
s += "<text x=\"" + padL + "\" y=\"" + (H - 7) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#6b7379\">" + htmlEsc(ascii(fmtTime(data.startMs))) + "</text>";
s += "<text x=\"" + (padL + gw) + "\" y=\"" + (H - 7) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#6b7379\" text-anchor=\"end\">" + htmlEsc(ascii(fmtTime(data.endMs))) + "</text>";
s += "</svg>";
return s;
}
function zoneKey(db) {
if (db === null || db === undefined || !isFinite(db)) return "";
if (db < ZONE_LOW) return "low";
if (db <= ZONE_HIGH) return "mid";
return "high";
}
function zoneHex(db) {
const k = zoneKey(db);
return k === "low" ? "#8c6b0d" : (k === "mid" ? "#147347" : (k === "high" ? "#b82424" : "#14171a"));
}
function octaveGraphModel(bands) {
let maxV = -Infinity, loud = -1, has = false;
for (let k = 0; k < BAND_COUNT; k++) {
const v = bands ? bands[k] : null;
if (v === null || v === undefined || !isFinite(v)) continue;
has = true;
if (v > maxV) { maxV = v; loud = k; }
}
if (!has) return { lo: 60, hi: 108, loud: -1, has: false };
const hi = Math.ceil((maxV + 5) / 12) * 12;
return { lo: hi - 48, hi: hi, loud: loud, has: true };
}
function buildOctaveSvg(bands, gid) {
const FMIN = 45, FMAX = 11200;
const W = 640, H = 208, padL = 38, padR = 12, padT = 14, padB = 44;
const gw = W - padL - padR, gh = H - padT - padB;
const baseY = padT + gh;
const M = octaveGraphModel(bands);
const FONT = "Helvetica,Arial,sans-serif";
const AMBER = "#ff9e1b";
function fx(hz) { return padL + (Math.log(hz / FMIN) / Math.log(FMAX / FMIN)) * gw; }
function fy(v) { return padT + gh - ((clamp(v, M.lo, M.hi) - M.lo) / (M.hi - M.lo)) * gh; }
let s = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + W + " " + H + "\" width=\"100%\" style=\"display:block;max-width:640px;height:auto;border:1px solid #2c3136\">";
s += "<defs><linearGradient id=\"" + gid + "\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ff9e1b\" stop-opacity=\"0.26\"/><stop offset=\"1\" stop-color=\"#ff9e1b\" stop-opacity=\"0.02\"/></linearGradient></defs>";
s += "<rect x=\"0\" y=\"0\" width=\"" + W + "\" height=\"" + H + "\" fill=\"#0c0d0e\"/>";
for (let b = 0; b < BAND_COUNT; b++) {
const xx = Math.round(fx(BANDS[b].hz)) + 0.5;
s += "<line x1=\"" + xx + "\" y1=\"" + padT + "\" x2=\"" + xx + "\" y2=\"" + baseY + "\" stroke=\"#1e2225\" stroke-width=\"1\"/> ";
}
for (let i = 0; i <= 4; i++) {
const v = M.lo + ((M.hi - M.lo) / 4) * i;
const yy = Math.round(fy(v)) + 0.5;
s += "<line x1=\"" + padL + "\" y1=\"" + yy + "\" x2=\"" + (padL + gw) + "\" y2=\"" + yy + "\" stroke=\"" + (i === 0 ? "#33383d" : "#1e2225") + "\" stroke-width=\"1\"/>";
s += "<text x=\"" + (padL - 7) + "\" y=\"" + (yy + 3.5) + "\" font-family=\"" + FONT + "\" font-size=\"11\" font-weight=\"bold\" fill=\"#7a828a\" text-anchor=\"end\">" + Math.round(v) + "</text>";
}
if (M.has) {
const pts = [];
for (let b = 0; b < BAND_COUNT; b++) {
const v = (bands[b] === null || bands[b] === undefined) ? M.lo : bands[b];
pts.push({ x: fx(BANDS[b].hz), y: fy(v) });
}
const all = [{ x: padL, y: pts[0].y }].concat(pts, [{ x: padL + gw, y: pts[BAND_COUNT - 1].y }]);
let d = "M" + all[0].x.toFixed(1) + " " + all[0].y.toFixed(1);
for (let i = 1; i < all.length - 1; i++) {
const mx = (all[i].x + all[i + 1].x) / 2, my = (all[i].y + all[i + 1].y) / 2;
d += " Q" + all[i].x.toFixed(1) + " " + all[i].y.toFixed(1) + " " + mx.toFixed(1) + " " + my.toFixed(1);
}
const lp = all[all.length - 1];
d += " L" + lp.x.toFixed(1) + " " + lp.y.toFixed(1);
s += "<path d=\"" + d + " L" + (padL + gw) + " " + baseY + " L" + padL + " " + baseY + " Z\" fill=\"url(#" + gid + ")\"/>";
s += "<path d=\"" + d + "\" fill=\"none\" stroke=\"" + AMBER + "\" stroke-width=\"2.2\" stroke-linejoin=\"round\"/>";
for (let b = 0; b < BAND_COUNT; b++) {
s += "<circle cx=\"" + pts[b].x.toFixed(1) + "\" cy=\"" + pts[b].y.toFixed(1) + "\" r=\"" + (b === M.loud ? 4 : 3.2) + "\" fill=\"" + AMBER + "\" stroke=\"#0c0d0e\" stroke-width=\"1.5\"/>";
}
if (M.loud >= 0) {
s += "<circle cx=\"" + pts[M.loud].x.toFixed(1) + "\" cy=\"" + pts[M.loud].y.toFixed(1) + "\" r=\"9\" fill=\"none\" stroke=\"" + AMBER + "\" stroke-opacity=\"0.9\" stroke-width=\"2\"/> ";
}
} else {
s += "<text x=\"" + (padL + gw / 2) + "\" y=\"" + (padT + gh / 2) + "\" font-family=\"" + FONT + "\" font-size=\"12\" font-weight=\"bold\" fill=\"#5e666e\" text-anchor=\"middle\">No octave data</text>";
}
for (let b = 0; b < BAND_COUNT; b++) {
const isLoud = M.has && b === M.loud;
const v = bands ? bands[b] : null;
const x = fx(BANDS[b].hz);
s += "<text x=\"" + x.toFixed(1) + "\" y=\"" + (baseY + 16) + "\" font-family=\"" + FONT + "\" font-size=\"11.5\" font-weight=\"bold\" fill=\"" + (isLoud ? AMBER : "#8b939b") + "\" text-anchor=\"middle\">" + BANDS[b].label + "</text>";
s += "<text x=\"" + x.toFixed(1) + "\" y=\"" + (baseY + 32) + "\" font-family=\"" + FONT + "\" font-size=\"11\" font-weight=\"bold\" fill=\"" + (isLoud ? AMBER : (M.has ? "#c7cdd3" : "#5e666e")) + "\" text-anchor=\"middle\">" + (v === null || v === undefined ? "—" : htmlEsc(fmtDb(v))) + "</text>";
}
s += "</svg>";
return s;
}
function buildTextEmail(data) {
if (data.kind === "month") return buildTextEmailMonth(data);
const L = [];
L.push("dB METER - SOUND LEVEL REPORT");
L.push(data.dateLine + " · " + data.rangeLine + " · " + fmtDuration(data.duration));
L.push(data.calLine);
if (data.roomFilled) L.push("Room filled: " + data.roomFilled);
if (data.comments) {
L.push("Comments: " + data.comments.replace(/\n/g, "\n  "));
}
L.push("");
L.push("WHOLE SESSION");
L.push("Average (Leq): " + dbText(data.avg));
L.push("Peak: " + dbText(data.peak));
L.push("Low: " + dbText(data.low));
if (hasC(data)) L.push(cLineText(data));
L.push("Noise floor: " + dbText(data.floor));
L.push("");
L.push("SECTIONS (" + data.sections.length + ")");
data.sections.forEach(function (s, i) {
L.push((i + 1) + ". " + s.label);
L.push("   " + fmtTime(s.startMs) + " – " + fmtTime(s.endMs) + " · " + fmtDuration(s.duration));
L.push("   Average " + dbText(s.avg) + " · Peak " + dbText(s.peak) + " · Low " + dbText(s.low));
if (hasC(s)) L.push("   " + cLineText(s));
if (s.bands) {
L.push("   Octave bands: " + BANDS.map(function (b, k) {
return b.label + " Hz " + (s.bands[k] === null ? "-" : fmtDb(s.bands[k]) + " dB");
}).join(" · "));
}
L.push("");
});
L.push("Timeline graph: see the HTML version of this email.");
L.push("");
L.push("dB Meter estimate from the iPad microphone. Not a certified sound level meter.");
return L.join("\n");
}
function cSubHtml(v) {
if (v === null || v === undefined || !isFinite(Number(v))) return "";
return "<div style=\"font-size:10px;font-weight:normal;color:#6b7379;padding-top:2px;\">C " + htmlEsc(ascii(dbText(v))) + "</div>";
}
function pushSessionHtml(h, data, gidBase, leadHtml) {
const F = "font-family:Helvetica,Arial,sans-serif;";
h.push("<div style=\"padding:20px 24px 8px 24px;\">");
if (leadHtml) h.push(leadHtml);
h.push("<div style=\"" + F + "font-size:12px;color:#4a5158;padding-bottom:14px;\">" + htmlEsc(ascii(data.calLine)) + "</div>");
if (data.roomFilled || data.comments) {
h.push("<div style=\"" + F + "background:#f5f6f7;border:1px solid #d5d8db;border-left:3px solid #ff9e1b;padding:10px 12px;margin-bottom:14px;\">");
if (data.roomFilled) h.push("<div style=\"font-size:13px;font-weight:bold;color:#14171a;\">Room filled: " + htmlEsc(ascii(data.roomFilled)) + "</div>");
if (data.comments) h.push("<div style=\"font-size:12px;color:#2b3137;line-height:1.45;padding-top:4px;white-space:pre-wrap;\">" + htmlEsc(data.comments).replace(/\n/g, "<br>") + "</div>");
h.push("</div>");
}
h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding-bottom:6px;border-bottom:1px solid #e2e5e8;\">WHOLE SESSION</div>");
h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;\"><tr>");
const cards = [["Average (Leq)", dbText(data.avg), "#14171a"], ["Peak", dbText(data.peak), "#14171a"], ["Low", dbText(data.low), "#14171a"], ["Noise floor", dbText(data.floor), "#14171a"]];
cards[0][2] = zoneHex(data.avg);
cards.forEach(function (c, i) {
const pad = i === 0 ? "0 6px 0 0" : (i === 3 ? "0 0 0 6px" : "0 6px");
h.push("<td width=\"25%\" valign=\"top\" style=\"padding:" + pad + ";\">");
h.push("<div style=\"background:#f5f6f7;border:1px solid #d5d8db;border-top:3px solid #ff9e1b;padding:9px 10px;\">");
h.push("<div style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#6b7379;text-transform:uppercase;\">" + htmlEsc(c[0]) + "</div>");
h.push("<div style=\"" + F + "font-size:19px;font-weight:bold;color:" + c[2] + ";padding-top:2px;white-space:nowrap;\">" + htmlEsc(ascii(c[1])) + "</div>");
h.push("</div></td>");
});
h.push("</tr></table>");
if (hasC(data)) h.push("<div style=\"" + F + "font-size:11px;color:#4a5158;padding-top:8px;\">" + htmlEsc(ascii(cLineText(data))) + "</div>");
h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:18px 0 6px 0;border-bottom:1px solid #e2e5e8;\">TIMELINE</div>");
h.push("<div style=\"padding-top:10px;\">" + buildTimelineSvg(data) + "</div>");
h.push("</div>");
h.push("<div style=\"padding:4px 24px 20px 24px;\">");
h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:6px 0 8px 0;border-bottom:1px solid #e2e5e8;\">SECTIONS (" + data.sections.length + ")</div>");
h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;border:1px solid #d5d8db;border-collapse:collapse;\">");
h.push("<tr style=\"background:#eef0f2;\">");
[["Section", "left", ""], ["Average", "right", "width:84px;"], ["Peak", "right", "width:84px;"], ["Low", "right", "width:84px;"]].forEach(function (c) {
h.push("<td align=\"" + c[1] + "\" style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#4a5158;text-transform:uppercase;padding:7px 10px;border-bottom:2px solid #14171a;" + c[2] + "\">" + c[0] + "</td>");
});
h.push("</tr>");
data.sections.forEach(function (s) {
h.push("<tr style=\"background:#ffffff;\">");
h.push("<td style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;\">" + htmlEsc(ascii(s.label)) + "</td>");
h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:" + zoneHex(s.avg) + ";padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(s.avg))) + cSubHtml(s.avgC) + "</td>");
h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(s.peak))) + cSubHtml(s.peakC) + "</td>");
h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(s.low))) + cSubHtml(s.lowC) + "</td>");
h.push("</tr>");
});
h.push("</table>");
data.sections.forEach(function (s, si) {
h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;border:1px solid #d5d8db;border-collapse:collapse;\">");
h.push("<tr><td style=\"background:#14171a;padding:8px 12px;\">");
h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>");
h.push("<td style=\"" + F + "font-size:14px;font-weight:bold;color:#ffffff;\">" + htmlEsc(ascii(s.label)) + "</td>");
h.push("<td style=\"" + F + "font-size:11px;color:#ff9e1b;text-align:right;white-space:nowrap;\">" + htmlEsc(ascii(fmtTime(s.startMs))) + " – " + htmlEsc(ascii(fmtTime(s.endMs))) + " · " + htmlEsc(fmtDuration(s.duration)) + "</td>");
h.push("</tr></table></td></tr>");
h.push("<tr><td style=\"background:#f5f6f7;padding:9px 12px;border-bottom:1px solid #e2e5e8;\">");
h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>");
[["Average", s.avg, s.avgC], ["Peak", s.peak, s.peakC], ["Low", s.low, s.lowC]].forEach(function (pair) {
h.push("<td style=\"" + F + "font-size:10px;font-weight:bold;letter-spacing:1px;color:#6b7379;text-transform:uppercase;\">" + pair[0] + "<br><span style=\"font-size:15px;letter-spacing:0;color:" + (pair[0] === "Average" ? zoneHex(pair[1]) : "#14171a") + ";text-transform:none;\">" + htmlEsc(ascii(dbText(pair[1]))) + "</span>" + cSubHtml(pair[2]) + "</td>");
});
h.push("</tr></table></td></tr>");
if (s.bands) {
h.push("<tr><td style=\"padding:8px 12px 12px 12px;background:#ffffff;\">");
h.push("<div style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#6b7379;padding-bottom:6px;\">OCTAVE BANDS (dB)</div>");
h.push(buildOctaveSvg(s.bands, gidBase + si));
h.push("</td></tr>");
}
h.push("</table>");
});
h.push("</div>");
}
function buildHtmlEmail(data) {
if (data.kind === "month") return buildHtmlEmailMonth(data);
const F = "font-family:Helvetica,Arial,sans-serif;";
const h = [];
h.push("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + htmlEsc(data.subject) + "</title></head>");
h.push("<body style=\"margin:0;padding:0;background:#eef0f2;\">");
h.push("<div style=\"padding:18px 12px;background:#eef0f2;\">");
h.push("<div style=\"max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #d5d8db;\">");
h.push("<div style=\"background:#14171a;padding:20px 24px;border-bottom:4px solid #ff9e1b;\">");
h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:2px;color:#ff9e1b;\">dB METER</div>");
h.push("<div style=\"" + F + "font-size:24px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;padding-top:6px;\">Sound level report</div>");
h.push("<div style=\"" + F + "font-size:12px;color:#b9c0c6;padding-top:6px;\">" + htmlEsc(ascii(data.dateLine)) + " · " + htmlEsc(ascii(data.rangeLine)) + " · " + htmlEsc(fmtDuration(data.duration)) + "</div>");
h.push("</div>");
pushSessionHtml(h, data, "obg", "");
h.push("<div style=\"background:#14171a;padding:12px 24px;\"><div style=\"" + F + "font-size:10px;color:#9aa1a8;\">SPL-style estimate from the iPad microphone. Not a certified sound level meter.</div></div>");
h.push("</div></div></body></html>");
return h.join("");
}
const HELV_W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
function pdfTextWidth(str, size, bold) {
let w = 0;
for (let i = 0; i < str.length; i++) {
const c = str.charCodeAt(i);
w += (c >= 32 && c <= 126) ? HELV_W[c - 32] : 556;
}
return w * size / 1000 * (bold ? 1.05 : 1);
}
