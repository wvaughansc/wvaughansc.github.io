"use strict";
/* Plan and grouped-month PDF support for report.js.
   Uses the original buildPdf for single-session and ungrouped reports. */
const _dbBaseBuildPdf = buildPdf;
function buildPlanPdf(data) {
const W = 612, H = 792, M = 40, CW = W - 2 * M;
const INK = [0.08, 0.085, 0.09];
const SOFT = [0.3, 0.32, 0.35];
const MUTED = [0.48, 0.51, 0.54];
const LINE = [0.82, 0.84, 0.86];
const RULE = [0.89, 0.9, 0.91];
const PAPER = [1, 1, 1];
const PANEL = [0.965, 0.97, 0.975];
const AMBER_L = [1, 0.953, 0.867];
const HEAD_BG = [0.078, 0.09, 0.1];
const WHITE = [1, 1, 1];
const pages = [];
let ops = [];
let pageNo = 0;
function fnum(v) { return (Math.round(v * 1000) / 1000).toString(); }
function rgb(c) { return fnum(c[0]) + " " + fnum(c[1]) + " " + fnum(c[2]); }
function Y(y) { return H - y; }
function push(s) { ops.push(s); }
function text(str, x, y, size, bold, color, align) {
str = ascii(str);
const w = pdfTextWidth(str, size, bold);
let xx = x;
if (align === "right") xx = x - w; else if (align === "center") xx = x - w / 2;
push("BT /" + (bold ? "F2" : "F1") + " " + fnum(size) + " Tf " + rgb(color) + " rg " + fnum(xx) + " " + fnum(Y(y)) + " Td (" + pdfEsc(str) + ") Tj ET");
return w;
}
function rect(x, y, w, h, fillCol, strokeCol, lw) {
if (fillCol) push(rgb(fillCol) + " rg " + fnum(x) + " " + fnum(Y(y + h)) + " " + fnum(w) + " " + fnum(h) + " re f");
if (strokeCol) push(rgb(strokeCol) + " RG " + fnum(lw || 1) + " w " + fnum(x) + " " + fnum(Y(y + h)) + " " + fnum(w) + " " + fnum(h) + " re S");
}
function line(x1, y1, x2, y2, color, lw) {
push(rgb(color) + " RG " + fnum(lw || 1) + " w " + fnum(x1) + " " + fnum(Y(y1)) + " m " + fnum(x2) + " " + fnum(Y(y2)) + " l S");
}
function poly(points, color, lw) {
if (points.length < 2) return;
let s = rgb(color) + " RG " + fnum(lw || 1) + " w 1 J 1 j ";
for (let i = 0; i < points.length; i++) {
s += fnum(points[i][0]) + " " + fnum(Y(points[i][1])) + (i ? " l " : " m ");
}
push(s + "S");
}
function footer() {
line(M, H - 42, W - M, H - 42, LINE, 0.6);
text("dB Meter estimate from the iPad microphone. Not a certified sound level meter.", M, H - 27, 7.5, false, MUTED);
text("Page " + pageNo, W - M, H - 27, 7.5, true, MUTED, "right");
}
function newPage(cont) {
if (ops.length) { footer(); pages.push(ops); }
ops = [];
pageNo += 1;
rect(0, 0, W, 54, HEAD_BG);
rect(M, 16, 4, 22, [1, 0.62, 0.106]);
text("dB METER", M + 12, 23, 8.5, true, [1, 0.62, 0.106]);
const reportTitle = data.kind === "month" ? "Monthly sound level report" : (data.kind === "plan" ? "Plan sound level report" : "Sound level report");
text(cont ? reportTitle + " (continued)" : reportTitle, M + 12, 40, 15, true, WHITE);
if (!cont) {
if (data.kind === "month") {
text(data.monthLabel, W - M, 23, 9, true, WHITE, "right");
text(data.countLine, W - M, 37, 8.5, false, [0.76, 0.8, 0.84], "right");
} else if (data.kind === "plan") {
text(data.dateLine, W - M, 23, 9, true, WHITE, "right");
text(data.serviceCountLine, W - M, 37, 8.5, false, [0.76, 0.8, 0.84], "right");
} else {
text(data.dateShort, W - M, 23, 9, true, WHITE, "right");
text(data.rangeLine, W - M, 37, 8.5, false, [0.76, 0.8, 0.84], "right");
}
}
return 70;
}
function ensure(y, need) {
if (y + need > H - 56) return newPage(true);
return y;
}
function heading(y, label) {
rect(M, y, 3, 9, [1, 0.62, 0.106]);
text(label.toUpperCase(), M + 9, y + 8, 8.5, true, SOFT);
return y + 16;
}
function zoneColor(db) {
const k = zoneKey(db);
if (k === "low") return [0.55, 0.42, 0.05];
if (k === "mid") return [0.08, 0.45, 0.28];
if (k === "high") return [0.72, 0.14, 0.14];
return INK;
}
function fillPoly(points, color) {
if (points.length < 3) return;
let s = rgb(color) + " rg ";
for (let i = 0; i < points.length; i++) s += fnum(points[i][0]) + " " + fnum(Y(points[i][1])) + (i ? " l " : " m ");
push(s + "h f");
}
function circle(cx, cy, r, fillCol, strokeCol, lw) {
const k = 0.5523 * r;
const s = fnum(cx + r) + " " + fnum(Y(cy)) + " m " +
fnum(cx + r) + " " + fnum(Y(cy - k)) + " " + fnum(cx + k) + " " + fnum(Y(cy - r)) + " " + fnum(cx) + " " + fnum(Y(cy - r)) + " c " +
fnum(cx - k) + " " + fnum(Y(cy - r)) + " " + fnum(cx - r) + " " + fnum(Y(cy - k)) + " " + fnum(cx - r) + " " + fnum(Y(cy)) + " c " +
fnum(cx - r) + " " + fnum(Y(cy + k)) + " " + fnum(cx - k) + " " + fnum(Y(cy + r)) + " " + fnum(cx) + " " + fnum(Y(cy + r)) + " c " +
fnum(cx + k) + " " + fnum(Y(cy + r)) + " " + fnum(cx + r) + " " + fnum(Y(cy + k)) + " " + fnum(cx + r) + " " + fnum(Y(cy)) + " c h";
if (fillCol) push(rgb(fillCol) + " rg " + s + " f");
if (strokeCol) push(rgb(strokeCol) + " RG " + fnum(lw || 1) + " w " + s + " S");
}
function curveSample(pts, steps) {
const out = [[pts[0].x, pts[0].y]];
let cur = [pts[0].x, pts[0].y];
for (let i = 1; i < pts.length - 1; i++) {
const c = pts[i];
const e = [(pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2];
for (let j = 1; j <= steps; j++) {
const t = j / steps, mt = 1 - t;
out.push([mt * mt * cur[0] + 2 * mt * t * c.x + t * t * e[0], mt * mt * cur[1] + 2 * mt * t * c.y + t * t * e[1]]);
}
cur = e;
}
out.push([pts[pts.length - 1].x, pts[pts.length - 1].y]);
return out;
}
function drawOctavePdf(gx, gy, gw, gh, bands) {
const FMIN = 45, FMAX = 11200;
const DARK = [0.047, 0.051, 0.055], EDGE = [0.17, 0.19, 0.21], VGRID = [0.12, 0.13, 0.14], BGRID = [0.2, 0.22, 0.24];
const AMBER = [1, 0.62, 0.106], FILL = [0.16, 0.12, 0.06];
const LAB = [0.48, 0.51, 0.54], FREQ = [0.545, 0.576, 0.608], VAL = [0.78, 0.8, 0.82];
rect(gx, gy, gw, gh, DARK, EDGE, 0.7);
const padL = 30, padR = 8, padT = 10, padB = 34;
const W2 = gw - padL - padR, H2 = gh - padT - padB;
const x0 = gx + padL, y0 = gy + padT, baseY = y0 + H2;
const Md = octaveGraphModel(bands);
function fx(hz) { return x0 + (Math.log(hz / FMIN) / Math.log(FMAX / FMIN)) * W2; }
function fy(v) { return y0 + H2 - ((clamp(v, Md.lo, Md.hi) - Md.lo) / (Md.hi - Md.lo)) * H2; }
for (let b = 0; b < BAND_COUNT; b++) {
const xx = Math.round(fx(BANDS[b].hz)) + 0.5;
line(xx, y0, xx, baseY, VGRID, 0.6);
}
for (let i = 0; i <= 4; i++) {
const v = Md.lo + ((Md.hi - Md.lo) / 4) * i;
const yy = Math.round(fy(v)) + 0.5;
line(x0, yy, x0 + W2, yy, i === 0 ? BGRID : VGRID, 0.6);
text(String(Math.round(v)), x0 - 5, yy + 2.6, 7, true, LAB, "right");
}
if (Md.has) {
const pts = [];
for (let b = 0; b < BAND_COUNT; b++) {
const v = (bands[b] === null || bands[b] === undefined) ? Md.lo : bands[b];
pts.push({ x: fx(BANDS[b].hz), y: fy(v) });
}
const all = [{ x: x0, y: pts[0].y }].concat(pts, [{ x: x0 + W2, y: pts[BAND_COUNT - 1].y }]);
const curve = curveSample(all, 6);
fillPoly(curve.concat([[x0 + W2, baseY], [x0, baseY]]), FILL);
poly(curve, AMBER, 1.5);
for (let b = 0; b < BAND_COUNT; b++) circle(pts[b].x, pts[b].y, b === Md.loud ? 2.4 : 1.9, AMBER, DARK, 0.8);
if (Md.loud >= 0) circle(pts[Md.loud].x, pts[Md.loud].y, 5.2, null, AMBER, 1.1);
} else {
text("No octave data", x0 + W2 / 2, y0 + H2 / 2 + 3, 8, true, LAB, "center");
}
for (let b = 0; b < BAND_COUNT; b++) {
const isLoud = Md.has && b === Md.loud;
const v = bands ? bands[b] : null;
const x = fx(BANDS[b].hz);
text(BANDS[b].label, x, baseY + 11, 7.5, true, isLoud ? AMBER : FREQ, "center");
text(v === null || v === undefined ? "-" : fmtDb(v), x, baseY + 23, 7.5, true, isLoud ? AMBER : (Md.has ? VAL : LAB), "center");
}
}
function drawTimelinePdf(x, y, w, h, sd) {
const tl = sd.timeline;
rect(x, y, w, h, [0.985, 0.988, 0.992], LINE, 0.7);
const padL = 34, padR = 8, padT = 18, padB = 18;
const gx = x + padL, gw = w - padL - padR, gy = y + padT, gh = h - padT - padB;
function px(t) { return gx + clamp(t / tl.tMax, 0, 1) * gw; }
function py(v) { return gy + gh - ((clamp(v, tl.lo, tl.hi) - tl.lo) / (tl.hi - tl.lo)) * gh; }
for (let i = 0; i < tl.bands.length; i++) {
const b = tl.bands[i];
const x0 = px(b.t0);
const x1 = Math.max(x0 + 1, px(b.t1));
rect(x0, gy, x1 - x0, gh, i % 2 ? [0.933, 0.941, 0.949] : AMBER_L, null, 0);
if (x1 - x0 > 26) {
text(fitText(b.label, 8.5, true, x1 - x0 - 8), (x0 + x1) / 2, gy + 11, 8.5, true, INK, "center");
}
if (i > 0) line(x0, gy, x0, gy + gh, [0.72, 0.75, 0.78], 0.6);
}
for (let i = 0; i <= 4; i++) {
const v = tl.lo + tl.step * i;
const yy = Math.round(py(v)) + 0.5;
line(gx, yy, gx + gw, yy, i === 0 ? [0.6, 0.63, 0.66] : RULE, 0.6);
text(String(Math.round(v)), gx - 6, yy + 3, 8.5, true, MUTED, "right");
}
if (tl.points.length) {
const pts = [];
for (let i = 0; i < tl.points.length; i++) pts.push([px(tl.points[i].t), py(tl.points[i].v)]);
poly(pts, [0.08, 0.085, 0.09], 1.1);
} else {
text("No timeline data", gx + gw / 2, gy + gh / 2 + 3, 9, true, MUTED, "center");
}
text(fmtTime(sd.startMs), gx, y + h - 6, 8.5, true, MUTED);
text(fmtTime(sd.endMs), gx + gw, y + h - 6, 8.5, true, MUTED, "right");
}
const colLow = M + CW - 12, colPeak = M + CW - 80, colAvg = M + CW - 160;
const labelMax = colAvg - 62 - (M + 10);
function summaryHead(ty, firstLabel) {
rect(M, ty, CW, 16, PANEL, LINE, 0.6);
text(firstLabel, M + 10, ty + 11, 7, true, MUTED);
text("AVERAGE", colAvg, ty + 11, 7, true, MUTED, "right");
text("PEAK", colPeak, ty + 11, 7, true, MUTED, "right");
text("LOW", colLow, ty + 11, 7, true, MUTED, "right");
return ty + 16;
}
function drawSession(sd, y, metaLine) {
text(metaLine, M, y + 5, 11.5, true, INK);
y += 13;
text("Duration " + fmtDuration(sd.duration) + " · " + sd.calLine, M, y + 6, 8.5, false, SOFT);
y += 20;
y = heading(y, sd.planId ? "Service totals (skipped items not counted)" : "Whole session");
const cards = [["Average (Leq)", dbText(sd.avg), zoneColor(sd.avg)], ["Peak", dbText(sd.peak), zoneColor(sd.peak)], ["Low", dbText(sd.low), null], ["Noise floor", dbText(sd.floor), null]];
const gap = 8, cw = (CW - gap * 3) / 4;
for (let i = 0; i < cards.length; i++) {
const cx = M + i * (cw + gap);
rect(cx, y, cw, 50, PANEL, LINE, 0.6);
rect(cx, y, cw, 2.5, [1, 0.62, 0.106], null, 0);
text(cards[i][0].toUpperCase(), cx + 9, y + 16, 6.8, true, MUTED);
text(cards[i][1], cx + 9, y + 38, 15, true, cards[i][2] || INK);
}
y += 50 + 14;
if (hasC(sd)) {
text(cLineText(sd), M, y + 2, 8.5, false, SOFT);
y += 14;
}
y += 2;
y = ensure(y, 16 + 150 + 12);
y = heading(y, "Timeline");
drawTimelinePdf(M, y, CW, 150, sd);
y += 150 + 16;
y = ensure(y, 16 + 16 + 20 + 12);
y = heading(y, "Sections (" + sd.sections.length + ")");
let ty = summaryHead(y, "SECTION");
sd.sections.forEach(function (s) {
const rowHasC = hasC(s);
const rowH = rowHasC ? 26 : 18;
if (ty + rowH > H - 56) ty = summaryHead(newPage(true), "SECTION");
text(fitText(s.label, 9.5, true, labelMax), M + 10, ty + 12.5, 9.5, true, INK);
text(dbText(s.avg), colAvg, ty + 12.5, 9.5, true, zoneColor(s.avg), "right");
text(dbText(s.peak), colPeak, ty + 12.5, 9.5, true, INK, "right");
text(dbText(s.low), colLow, ty + 12.5, 9.5, true, INK, "right");
if (rowHasC) {
text(dbText(s.avgC), colAvg, ty + 22, 7.5, false, MUTED, "right");
text(dbText(s.peakC), colPeak, ty + 22, 7.5, false, MUTED, "right");
text(dbText(s.lowC), colLow, ty + 22, 7.5, false, MUTED, "right");
}
line(M, ty + rowH, M + CW, ty + rowH, RULE, 0.6);
ty += rowH;
});
y = ty + 14;
sd.sections.forEach(function (s) {
let bands = null;
if (s.bands) {
for (let k = 0; k < BAND_COUNT; k++) if (s.bands[k] !== null) { bands = s.bands; break; }
}
const graphH = 122;
const hasCs = hasC(s);
const headH = hasCs ? 60 : 48;
const cardH = bands ? headH + graphH + 10 : headH + 14;
y = ensure(y, cardH + 8);
rect(M, y, CW, cardH, PAPER, LINE, 0.7);
rect(M, y, 3, cardH, [1, 0.62, 0.106], null, 0);
const rangeStr = fmtTime(s.startMs) + " – " + fmtTime(s.endMs) + " · " + fmtDuration(s.duration);
const rangeW = pdfTextWidth(ascii(rangeStr), 8.5, true);
text(fitText(s.label, 12, true, CW - 24 - rangeW - 10), M + 13, y + 19, 12, true, INK);
text(rangeStr, W - M - 12, y + 19, 8.5, true, SOFT, "right");
let sx = M + 13;
const sy = y + 37;
const stats = [["Average", s.avg], ["Peak", s.peak], ["Low", s.low]];
stats.forEach(function (pair) {
const val = dbText(pair[1]);
sx += text(pair[0] + " ", sx, sy, 8.5, false, MUTED) + 2;
sx += text(val, sx, sy, 10.5, true, pair[0] === "Average" ? zoneColor(pair[1]) : INK) + 16;
});
if (hasCs) text(cLineText(s), M + 13, y + 50, 8, false, SOFT);
if (bands) drawOctavePdf(M + 10, y + headH - 2, CW - 20, graphH, bands);
y += cardH + 8;
});
return y;
}
function sessionDateBand(y, sd) {
y = ensure(y, 28 + 13 + 20 + 16 + 50 + 16 + 16 + 150 + 12 + 16);
rect(M, y, CW, 20, HEAD_BG, null, 0);
rect(M, y, 3, 20, [1, 0.62, 0.106], null, 0);
text(sd.dateLine, M + 10, y + 13.5, 10.5, true, WHITE);
text(sd.rangeLine + " · " + fmtDuration(sd.duration), W - M - 10, y + 13.5, 8.5, true, [1, 0.72, 0.35], "right");
return y + 28;
}
let y = newPage(false);
if (data.kind === "plan") {
text(fitText(data.planTitle, 16, true, CW - 10), M, y + 8, 16, true, INK);
y += 20;
text(data.dateLine + " · " + data.serviceCountLine, M, y + 6, 10, false, SOFT);
y += 14;
text(data.runnerLine, M, y + 7, 11, true, INK);
y += 18;
text("Average weighted by service duration · " + data.calLine, M, y + 6, 8.5, false, SOFT);
y += 20;
y = heading(y, "Plan totals");
const pcards = [["Average (Leq)", dbText(data.totals.avg), zoneColor(data.totals.avg)], ["Peak", dbText(data.totals.peak), zoneColor(data.totals.peak)], ["Low", dbText(data.totals.low), zoneColor(data.totals.low)], ["Services", String(data.totals.count), null]];
const pgap = 8, pcw = (CW - pgap * 3) / 4;
for (let i = 0; i < pcards.length; i++) {
const cx = M + i * (pcw + pgap);
rect(cx, y, pcw, 50, PANEL, LINE, 0.6);
rect(cx, y, pcw, 2.5, [1, 0.62, 0.106], null, 0);
text(pcards[i][0].toUpperCase(), cx + 9, y + 16, 6.8, true, MUTED);
text(pcards[i][1], cx + 9, y + 38, 15, true, pcards[i][2] || INK);
}
y += 50 + 14;
if (hasC(data.totals)) {
text(cLineText(data.totals), M, y + 2, 8.5, false, SOFT);
y += 14;
}
y += 2;
y = ensure(y, 16 + 16 + 20 + 12);
y = heading(y, "Services (" + data.totals.count + ")");
let py = summaryHead(y, "SERVICE");
data.rows.forEach(function (r) {
const rowHasC = hasC(r);
const rowH = rowHasC ? 26 : 18;
if (py + rowH > H - 56) py = summaryHead(newPage(true), "SERVICE");
text(fitText(r.label, 9.5, true, labelMax), M + 10, py + 12.5, 9.5, true, INK);
text(dbText(r.avg), colAvg, py + 12.5, 9.5, true, zoneColor(r.avg), "right");
text(dbText(r.peak), colPeak, py + 12.5, 9.5, true, INK, "right");
text(dbText(r.low), colLow, py + 12.5, 9.5, true, INK, "right");
if (rowHasC) {
text(dbText(r.avgC), colAvg, py + 22, 7.5, false, MUTED, "right");
text(dbText(r.peakC), colPeak, py + 22, 7.5, false, MUTED, "right");
text(dbText(r.lowC), colLow, py + 22, 7.5, false, MUTED, "right");
}
line(M, py + rowH, M + CW, py + rowH, RULE, 0.6);
py += rowH;
});
y = py + 16;
data.rows.forEach(function (r) {
y = sessionDateBand(y, r.data);
y = drawSession(r.data, y, r.data.serviceName + " · " + r.data.rangeLine);
});
} else if (data.kind === "month") {
text(data.monthLabel + " · " + data.countLine, M, y + 5, 11.5, true, INK);
y += 13;
text("Average weighted by session duration · " + data.calLine, M, y + 6, 8.5, false, SOFT);
y += 20;
y = heading(y, "Month totals");
const mcards = [["Average (Leq)", dbText(data.totals.avg), zoneColor(data.totals.avg)], ["Peak", dbText(data.totals.peak), zoneColor(data.totals.peak)], ["Low", dbText(data.totals.low), zoneColor(data.totals.low)], ["Sessions", String(data.totals.count), null]];
const mgap = 8, mcw = (CW - mgap * 3) / 4;
for (let i = 0; i < mcards.length; i++) {
const cx = M + i * (mcw + mgap);
rect(cx, y, mcw, 50, PANEL, LINE, 0.6);
rect(cx, y, mcw, 2.5, [1, 0.62, 0.106], null, 0);
text(mcards[i][0].toUpperCase(), cx + 9, y + 16, 6.8, true, MUTED);
text(mcards[i][1], cx + 9, y + 38, 15, true, mcards[i][2] || INK);
}
y += 50 + 14;
if (hasC(data.totals)) {
text(cLineText(data.totals), M, y + 2, 8.5, false, SOFT);
y += 14;
}
y += 2;
y = ensure(y, 16 + 16 + 20 + 12);
y = heading(y, "By plan");
const mgroups = data.groups || [{ isPlan: false, rows: data.rows }];
let my = summaryHead(y, "PLAN / SERVICE");
mgroups.forEach(function (g) {
if (g.isPlan) {
if (my + 18 > H - 56) my = summaryHead(newPage(true), "PLAN / SERVICE");
rect(M, my, CW, 18, HEAD_BG, null, 0);
text(fitText(g.title + " · " + g.dateLine + (g.runnerLine ? " · " + g.runnerLine : ""), 9, true, CW - 20), M + 10, my + 12.5, 9, true, WHITE);
my += 18;
}
g.rows.forEach(function (r) {
const rowHasC = hasC(r);
const rowH = rowHasC ? 26 : 18;
if (my + rowH > H - 56) my = summaryHead(newPage(true), "PLAN / SERVICE");
const nm = r.isPlan ? (r.data.serviceName + " · " + r.data.rangeLine) : r.dateShort;
const ind = r.isPlan ? 8 : 0;
text(fitText(nm, 9.5, true, labelMax - ind), M + 10 + ind, my + 12.5, 9.5, true, INK);
text(dbText(r.avg), colAvg, my + 12.5, 9.5, true, zoneColor(r.avg), "right");
text(dbText(r.peak), colPeak, my + 12.5, 9.5, true, INK, "right");
text(dbText(r.low), colLow, my + 12.5, 9.5, true, INK, "right");
if (rowHasC) {
text(dbText(r.avgC), colAvg, my + 22, 7.5, false, MUTED, "right");
text(dbText(r.peakC), colPeak, my + 22, 7.5, false, MUTED, "right");
text(dbText(r.lowC), colLow, my + 22, 7.5, false, MUTED, "right");
}
line(M, my + rowH, M + CW, my + rowH, RULE, 0.6);
my += rowH;
});
});
y = my + 16;
mgroups.forEach(function (g) {
if (g.isPlan) {
y = ensure(y, 48);
rect(M, y, CW, 40, HEAD_BG, null, 0);
rect(M, y, 3, 40, [1, 0.62, 0.106], null, 0);
text(fitText(g.title, 12, true, CW - 20), M + 10, y + 15, 12, true, WHITE);
text(g.dateLine + (g.runnerLine ? " · " + g.runnerLine : ""), M + 10, y + 30, 8.5, true, [1, 0.72, 0.35]);
y += 48;
}
g.rows.forEach(function (r) {
y = sessionDateBand(y, r.data);
y = drawSession(r.data, y, r.data.dateLine + " · " + r.data.rangeLine);
});
});
} else {
y = drawSession(data, y, data.dateLine + " · " + data.rangeLine);
}
if (ops.length) { footer(); pages.push(ops); }
const bodies = {};
const kids = [];
let id = 5;
const pageObjs = [];
pages.forEach(function (p) {
const pid = id++;
const cid = id++;
kids.push(pid + " 0 R");
pageObjs.push({ pid: pid, cid: cid, ops: p });
});
bodies[1] = "<< /Type /Catalog /Pages 2 0 R >>";
bodies[2] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + pages.length + " >>";
bodies[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
bodies[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
pageObjs.forEach(function (p) {
const stream = p.ops.join("\n");
bodies[p.pid] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + p.cid + " 0 R >>";
bodies[p.cid] = "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream";
});
const maxId = id - 1;
let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
const offsets = [];
for (let n = 1; n <= maxId; n++) {
offsets[n] = out.length;
out += n + " 0 obj\n" + bodies[n] + "\nendobj\n";
}
const xref = out.length;
out += "xref\n0 " + (maxId + 1) + "\n0000000000 65535 f \n";
for (let n = 1; n <= maxId; n++) {
const off = String(offsets[n]);
out += "0000000000".slice(off.length) + off + " 00000 n \n";
}
out += "trailer\n<< /Size " + (maxId + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
return btoa(out);
}
buildPdf = function (data) {
  if (data.kind === "plan" || (data.kind === "month" && data.groups)) return buildPlanPdf(data);
  return _dbBaseBuildPdf(data);
};
