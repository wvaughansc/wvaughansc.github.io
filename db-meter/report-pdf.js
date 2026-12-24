"use strict";
function buildPdf(data) {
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
const reportTitle = data.kind === "month" ? "Monthly sound level report" : "Sound level report";
text(cont ? reportTitle + " (continued)" : reportTitle, M + 12, 40, 15, true, WHITE);
if (!cont) {
if (data.kind === "month") {
text(data.monthLabel, W - M, 23, 9, true, WHITE, "right");
text(data.countLine, W - M, 37, 8.5, false, [0.76, 0.8, 0.84], "right");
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
y += 18;
if (sd.roomFilled || sd.comments) {
const cmtLines = sd.comments ? pdfWrapLines(sd.comments, 8.5, false, CW - 96) : [];
const shownLines = cmtLines.slice(0, 14);
const boxH = 10 + (sd.roomFilled ? 13 : 0) + (shownLines.length ? shownLines.length * 11 + 2 : 0);
y = ensure(y, boxH + 8);
rect(M, y, CW, boxH, PANEL, LINE, 0.6);
rect(M, y, 3, boxH, [1, 0.62, 0.106], null, 0);
let dy = y + 11;
if (sd.roomFilled) {
text("ROOM FILLED", M + 10, dy, 6.8, true, MUTED);
text(sd.roomFilled, M + 78, dy + 1, 10, true, INK);
dy += 13;
}
if (shownLines.length) {
text("COMMENTS", M + 10, dy, 6.8, true, MUTED);
for (let ci = 0; ci < shownLines.length; ci++) {
text(shownLines[ci], M + 78, dy + 1 + ci * 11, 8.5, false, INK);
}
}
y += boxH + 10;
} else {
y += 2;
}
y = heading(y, "Whole session");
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
if (data.kind === "month") {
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
y = heading(y, "Sessions (" + data.totals.count + ")");
let my = summaryHead(y, "SESSION");
data.rows.forEach(function (r) {
const rowHasC = hasC(r);
const rowH = rowHasC ? 26 : 18;
if (my + rowH > H - 56) my = summaryHead(newPage(true), "SESSION");
text(fitText(r.dateShort, 9.5, true, labelMax), M + 10, my + 12.5, 9.5, true, INK);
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
y = my + 16;
data.rows.forEach(function (r) {
y = sessionDateBand(y, r.data);
y = drawSession(r.data, y, r.data.rangeLine);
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
function buildReport(rec) {
const data = emailReportData(rec);
return {
subject: data.subject,
text: buildTextEmail(data),
html: buildHtmlEmail(data),
pdfName: data.pdfName,
pdfBase64: buildPdf(data),
data: data
};
}
function showRecipHint(msg) {
const hint = $("recip-hint");
if (!hint) return;
hint.textContent = msg || "";
hint.hidden = !msg;
}
function renderSettings() {
const list = $("recip-list");
if (!list) return;
const empty = $("recip-empty");
const count = $("recip-count");
list.textContent = "";
const n = settings.recipients.length;
count.textContent = n ? n + (n === 1 ? " recipient" : " recipients") : "";
empty.hidden = n > 0;
list.hidden = n === 0;
settings.recipients.forEach(function (addr, idx) {
const li = document.createElement("li");
li.className = "rec";
const span = document.createElement("span");
span.className = "rec__addr";
span.textContent = addr;
const btn = document.createElement("button");
btn.className = "btn btn--danger btn--small";
btn.type = "button";
btn.textContent = "Remove";
btn.setAttribute("aria-label", "Remove " + addr);
btn.addEventListener("click", function () { removeRecipient(idx); });
li.appendChild(span);
li.appendChild(btn);
list.appendChild(li);
});
const url = $("relay-url");
const sec = $("relay-secret");
if (url) url.value = settings.relayUrl;
if (sec) sec.value = settings.relaySecret;
}
function addRecipient() {
const input = $("recip-input");
if (!input) return;
const v = input.value.trim();
if (!v) { showRecipHint("Enter an email address."); return; }
if (!EMAIL_RE.test(v)) { showRecipHint("That is not a valid email address."); return; }
const lower = v.toLowerCase();
for (let i = 0; i < settings.recipients.length; i++) {
if (settings.recipients[i].toLowerCase() === lower) { showRecipHint("That address is already in the list."); return; }
}
if (settings.recipients.length >= 20) { showRecipHint("The list is full (20 addresses)."); return; }
settings.recipients.push(v);
saveSettings();
input.value = "";
showRecipHint("");
renderSettings();
liveStatus.textContent = "Recipient added.";
}
function removeRecipient(idx) {
if (idx < 0 || idx >= settings.recipients.length) return;
settings.recipients.splice(idx, 1);
saveSettings();
renderSettings();
liveStatus.textContent = "Recipient removed.";
}
function saveRelaySettings() {
const url = $("relay-url");
const sec = $("relay-secret");
if (url) settings.relayUrl = url.value.trim();
if (sec) settings.relaySecret = sec.value;
saveSettings();
}
function setEmailStatus(msg, kind) {
if (!emailStatus) return;
emailStatus.textContent = msg || "";
emailStatus.hidden = !msg;
emailStatus.classList.toggle("is-ok", kind === "ok");
emailStatus.classList.toggle("is-err", kind === "err");
}
function relayProblem() {
const url = (settings.relayUrl || "").trim();
if (!url) return "No relay URL. Open Admin and add the web app URL and shared secret.";
if (!/^https:\/\//i.test(url)) return "The relay URL must start with https://.";
if (!settings.recipients.length) return "No recipients. Open Admin and add at least one email address.";
if (!(settings.relaySecret || "").trim()) return "No shared secret. Open Admin and add the shared secret.";
return "";
}
function emailSavedSession(rec, btn) {
if (!rec || ui.emailBusy) return;
// Retry after a failed send: reuse the same room filled and comments.
if (ui.pendingEmail && ui.pendingEmail.rec && ui.pendingEmail.rec._fromEmailPopup && ui.pendingEmail.rec.id === rec.id) {
sendReport(ui.pendingEmail.rec, btn);
return;
}
emailOpenDialog(rec, btn);
}
async function sendReport(source, btn) {
const isMonth = !!(source && source.kind === "monthJob");
const setStatus = isMonth ? setMonthStatus : setEmailStatus;
const idleLabel = isMonth ? "Email monthly report" : "Email report";
ui.emailBusy = true;
if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
setStatus("Sending report…", "busy");
let report;
try {
report = isMonth ? buildMonthlyReport(source.monthKey, source.recs) : buildReport(source);
} catch (e) {
ui.emailBusy = false;
if (btn) { btn.disabled = false; btn.textContent = "Retry email"; }
setStatus("Could not build the report: " + (e && e.message ? e.message : "unknown error") + ".", "err");
return;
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
if (!isMonth && emailLastBtn) emailLastBtn.textContent = "Email report";
liveStatus.textContent = "Report sent.";
} catch (err) {
if (timer) clearTimeout(timer);
ui.pendingEmail = { rec: source };
let msg;
if (err && err.name === "AbortError") {
msg = "the relay did not answer in time";
} else if (err instanceof TypeError || /load failed|failed to fetch|network/i.test(String(err && err.message))) {
msg = "no connection to the relay";
} else {
msg = err && err.message ? err.message : "network error";
}
setStatus("Report not sent: " + msg + ". It is kept. Check Wi-Fi, then tap Retry email.", "err");
if (btn) { btn.disabled = false; btn.textContent = "Retry email"; }
if (!isMonth && emailLastBtn) emailLastBtn.textContent = "Retry email";
} finally {
ui.emailBusy = false;
}
}

/* ---------- Email report dialog: room filled and comments ---------- */

const emailDlg = $("email-dialog");
const emailDlgRoomBtns = document.querySelectorAll("[data-room]");
const emailDlgComments = $("email-comments");
const emailDlgCount = $("email-comments-count");
const emailDlgNote = $("email-dlg-note");
const emailDlgSend = $("email-dlg-send");
const emailDlgCancel = $("email-dlg-cancel");
let emailDlgRec = null;
let emailDlgBtn = null;
let emailDlgRoom = "";

function emailDlgUpdate() {
emailDlgRoomBtns.forEach(function (b) {
b.setAttribute("aria-pressed", b.getAttribute("data-room") === emailDlgRoom ? "true" : "false");
});
if (emailDlgCount && emailDlgComments) emailDlgCount.textContent = String(emailDlgComments.value.length);
if (emailDlgSend) emailDlgSend.disabled = !emailDlgRoom || !!ui.emailBusy;
}

function emailDlgShowNote(msg) {
if (!emailDlgNote) return;
emailDlgNote.textContent = msg || "";
emailDlgNote.hidden = !msg;
emailDlgNote.classList.toggle("is-error", !!msg);
}

function emailOpenDialog(rec, btn) {
if (!emailDlg) { const problem = relayProblem(); if (problem) { setEmailStatus(problem, "err"); return; } sendReport(rec, btn); return; }
emailDlgRec = rec;
emailDlgBtn = btn || null;
emailDlgRoom = "";
if (emailDlgComments) emailDlgComments.value = "";
emailDlgShowNote("");
emailDlgUpdate();
emailDlg.hidden = false;
docEl.classList.add("overlay-open");
setTimeout(function () {
const first = emailDlgRoomBtns[0];
if (first) { try { first.focus(); } catch (e) { /* ignore */ } }
}, 30);
}

function emailCloseDialog() {
if (!emailDlg) return;
emailDlg.hidden = true;
const calDlg = $("cal-dialog");
if (startScreen.hidden && (!calDlg || calDlg.hidden)) docEl.classList.remove("overlay-open");
emailDlgRec = null;
emailDlgBtn = null;
emailDlgRoom = "";
}

function emailDlgSendNow() {
if (!emailDlgRec || !emailDlgRoom) { emailDlgUpdate(); return; }
const problem = relayProblem();
if (problem) { emailDlgShowNote(problem); return; }
const rec = emailDlgRec;
const btn = emailDlgBtn;
const comments = commentsText(emailDlgComments ? emailDlgComments.value : "");
const payload = Object.assign({}, rec, { roomFilled: emailDlgRoom, comments: comments, _fromEmailPopup: true });
const nextBtn = btn || emailLastBtn;
emailCloseDialog();
ui.pendingEmail = null;
sendReport(payload, nextBtn);
}

emailDlgRoomBtns.forEach(function (b) {
b.addEventListener("click", function () {
emailDlgRoom = b.getAttribute("data-room") || "";
emailDlgShowNote("");
emailDlgUpdate();
});
});
if (emailDlgComments) {
emailDlgComments.addEventListener("input", function () {
if (emailDlgComments.value.length > 500) emailDlgComments.value = emailDlgComments.value.slice(0, 500);
emailDlgUpdate();
});
}
if (emailDlgSend) emailDlgSend.addEventListener("click", emailDlgSendNow);
if (emailDlgCancel) emailDlgCancel.addEventListener("click", emailCloseDialog);
if (emailDlg) {
emailDlg.addEventListener("click", function (e) {
if (e.target === emailDlg) emailCloseDialog();
});
emailDlg.addEventListener("keydown", function (e) {
if (e.key === "Escape") { e.preventDefault(); emailCloseDialog(); }
});
}

/* ---------- relay settings: save on blur and when the page closes ---------- */

(function () {
const url = $("relay-url");
const sec = $("relay-secret");
if (url) { url.addEventListener("blur", saveRelaySettings); url.addEventListener("change", saveRelaySettings); }
if (sec) { sec.addEventListener("blur", saveRelaySettings); sec.addEventListener("change", saveRelaySettings); }
window.addEventListener("pagehide", function () {
if (url || sec) saveRelaySettings();
});
})();

/* ---------- page styles for the C-weighted readout and email dialog ---------- */

(function () {
const css = [
".meter__c { align-self: flex-end; padding-bottom: 0.35em; margin-left: 4px; font-size: clamp(1.2rem, 3.4vw, 2.1rem); font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: 0.02em; color: var(--text-soft); white-space: nowrap; }",
".stat__c { margin: 1px 0 0; font-size: 0.78rem; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.2; color: var(--text-soft); white-space: nowrap; }",
".total__c { display: block; margin-top: 1px; font-size: 0.72rem; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--muted); white-space: nowrap; }",
".emaildlg__panel { max-width: 520px; }",
".emaildlg__rooms { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }",
".emaildlg__room { min-height: 56px; padding: 0 6px; border: 1px solid var(--line); border-radius: 2px; background: var(--well); color: var(--text-soft); font-size: 1.25rem; font-weight: 700; touch-action: manipulation; cursor: pointer; }",
".emaildlg__room[aria-pressed=\"true\"] { border-color: var(--accent); background: var(--accent); color: var(--accent-ink); }",
".emaildlg__room:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }",
".emaildlg__notes { width: 100%; min-height: 84px; padding: 10px 12px; resize: vertical; line-height: 1.4; font: inherit; font-size: 1rem; color: var(--text); background: var(--well); border: 1px solid var(--line); border-radius: 2px; }",
".emaildlg__notes:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }"
].join("\n");
const style = document.createElement("style");
style.textContent = css;
if (document.head) document.head.appendChild(style); else document.body.appendChild(style);
})();
