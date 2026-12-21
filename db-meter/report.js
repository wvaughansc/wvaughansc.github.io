/* dB Meter — session report: report data, timeline, HTML and text email,
   a small text/vector PDF writer (no libraries), report settings and the relay POST.
   Loaded after app.js, before boot.js; all scripts share top-level names. */
"use strict";

  /* ---------- text helpers ---------- */

  /* PDF uses the standard Helvetica fonts: keep to plain ASCII. */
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

  /* ---------- report data ---------- */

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

    // at most about 600 points for drawing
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
          bands: bands
        };
      });
    } else {
      // session saved before markers existed: show it as one section
      sections = [{
        label: "Full session", t0: 0, t1: dur, startMs: startMs, endMs: endMs, duration: Math.round(dur),
        avg: rec.avg === null || rec.avg === undefined ? null : toNum(rec.avg, null),
        peak: rec.peak === null || rec.peak === undefined ? null : toNum(rec.peak, null),
        low: rec.low === null || rec.low === undefined ? null : toNum(rec.low, null),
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
      floor: rec.floor === null || rec.floor === undefined ? null : toNum(rec.floor, null),
      sections: sections,
      series: series,
      pdfName: pdfName
    };
    data.timeline = timelineData(data);
    data.subject = "dB Meter report · " + data.dateShort + " · " + rangeLine;
    return data;
  }

  /* ---------- timeline SVG (for the HTML email) ---------- */

  function fitText(str, size, bold, maxW) {
    const per = size * (bold ? 0.56 : 0.52);
    const maxChars = Math.max(1, Math.floor(maxW / per));
    if (str.length <= maxChars) return str;
    if (maxChars <= 2) return str.slice(0, maxChars);
    return str.slice(0, maxChars - 2) + "..";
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

    // section shading and labels
    tl.bands.forEach(function (b, i) {
      const x0 = x(b.t0), x1 = x(b.t1);
      const w = Math.max(1, x1 - x0);
      s += "<rect x=\"" + x0.toFixed(1) + "\" y=\"" + padT + "\" width=\"" + w.toFixed(1) + "\" height=\"" + gh + "\" fill=\"" + (i % 2 ? "#eef0f2" : "#fff3dd") + "\"/>";
      const lab = fitText(ascii(b.label), 10, true, w - 8);
      if (w > 26) s += "<text x=\"" + ((x0 + x1) / 2).toFixed(1) + "\" y=\"" + (padT + 13) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#14171a\" text-anchor=\"middle\">" + htmlEsc(lab) + "</text>";
      if (i > 0) s += "<line x1=\"" + x0.toFixed(1) + "\" y1=\"" + padT + "\" x2=\"" + x0.toFixed(1) + "\" y2=\"" + (padT + gh) + "\" stroke=\"#b9bfc5\" stroke-width=\"1\"/>";
    });

    // dB grid and labels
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

    // time labels
    s += "<text x=\"" + padL + "\" y=\"" + (H - 7) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#6b7379\">" + htmlEsc(ascii(fmtTime(data.startMs))) + "</text>";
    s += "<text x=\"" + (padL + gw) + "\" y=\"" + (H - 7) + "\" font-family=\"Helvetica,Arial,sans-serif\" font-size=\"10\" font-weight=\"bold\" fill=\"#6b7379\" text-anchor=\"end\">" + htmlEsc(ascii(fmtTime(data.endMs))) + "</text>";
    s += "</svg>";
    return s;
  }

  /* ---------- zone colors for the report (light paper and email background) ---------- */

  /* Same zones as the page: yellow under ZONE_LOW, green ZONE_LOW..ZONE_HIGH, red above ZONE_HIGH.
     These shades are darker than the page colors so they read well on white. */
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

  /* ---------- octave graph model (shared by the HTML SVG and the PDF graph) ---------- */

  /* 48 dB span in 12 dB steps, top line rounded up from the loudest band, like the page EQ graph. */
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

    // vertical grid at each band
    for (let b = 0; b < BAND_COUNT; b++) {
      const xx = Math.round(fx(BANDS[b].hz)) + 0.5;
      s += "<line x1=\"" + xx + "\" y1=\"" + padT + "\" x2=\"" + xx + "\" y2=\"" + baseY + "\" stroke=\"#1e2225\" stroke-width=\"1\"/> ";
    }
    // horizontal dB grid and side labels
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
      // flat ends so the curve runs to the panel edges, like the page graph
      const all = [{ x: padL, y: pts[0].y }].concat(pts, [{ x: padL + gw, y: pts[BAND_COUNT - 1].y }]);
      // smooth curve through the points (midpoint quadratics)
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

    // frequency labels and band levels along the bottom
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

  /* ---------- plain text email ---------- */

  function buildTextEmail(data) {
    const L = [];
    L.push("dB METER - SOUND LEVEL REPORT");
    L.push(data.dateLine + " · " + data.rangeLine + " · " + fmtDuration(data.duration));
    L.push(data.calLine);
    L.push("");
    L.push("WHOLE SESSION");
    L.push("Average (Leq): " + dbText(data.avg));
    L.push("Peak: " + dbText(data.peak));
    L.push("Low: " + dbText(data.low));
    L.push("Noise floor: " + dbText(data.floor));
    L.push("");
    L.push("SECTIONS (" + data.sections.length + ")");
    data.sections.forEach(function (s, i) {
      L.push((i + 1) + ". " + s.label);
      L.push("   " + fmtTime(s.startMs) + " – " + fmtTime(s.endMs) + " · " + fmtDuration(s.duration));
      L.push("   Average " + dbText(s.avg) + " · Peak " + dbText(s.peak) + " · Low " + dbText(s.low));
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

  /* ---------- HTML email ---------- */

  function buildHtmlEmail(data) {
    const F = "font-family:Helvetica,Arial,sans-serif;";
    const h = [];
    h.push("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + htmlEsc(data.subject) + "</title></head>");
    h.push("<body style=\"margin:0;padding:0;background:#eef0f2;\">");
    h.push("<div style=\"padding:18px 12px;background:#eef0f2;\">");
    h.push("<div style=\"max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #d5d8db;\">");

    // header band
    h.push("<div style=\"background:#14171a;padding:20px 24px;border-bottom:4px solid #ff9e1b;\">");
    h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:2px;color:#ff9e1b;\">dB METER</div>");
    h.push("<div style=\"" + F + "font-size:24px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;padding-top:6px;\">Sound level report</div>");
    h.push("<div style=\"" + F + "font-size:12px;color:#b9c0c6;padding-top:6px;\">" + htmlEsc(ascii(data.dateLine)) + " · " + htmlEsc(ascii(data.rangeLine)) + " · " + htmlEsc(fmtDuration(data.duration)) + "</div>");
    h.push("</div>");

    h.push("<div style=\"padding:20px 24px 8px 24px;\">");
    h.push("<div style=\"" + F + "font-size:12px;color:#4a5158;padding-bottom:14px;\">" + htmlEsc(ascii(data.calLine)) + "</div>");

    // totals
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

    // timeline
    h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:18px 0 6px 0;border-bottom:1px solid #e2e5e8;\">TIMELINE</div>");
    h.push("<div style=\"padding-top:10px;\">" + buildTimelineSvg(data) + "</div>");
    h.push("</div>");

    // sections
    h.push("<div style=\"padding:4px 24px 20px 24px;\">");
    h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:6px 0 8px 0;border-bottom:1px solid #e2e5e8;\">SECTIONS (" + data.sections.length + ")</div>");

    // summary table: one row per section, to compare sections at a glance
    h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;border:1px solid #d5d8db;border-collapse:collapse;\">");
    h.push("<tr style=\"background:#eef0f2;\">");
    [["Section", "left", ""], ["Average", "right", "width:84px;"], ["Peak", "right", "width:84px;"], ["Low", "right", "width:84px;"]].forEach(function (c) {
      h.push("<td align=\"" + c[1] + "\" style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#4a5158;text-transform:uppercase;padding:7px 10px;border-bottom:2px solid #14171a;" + c[2] + "\">" + c[0] + "</td>");
    });
    h.push("</tr>");
    data.sections.forEach(function (s) {
      h.push("<tr style=\"background:#ffffff;\">");
      h.push("<td style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;\">" + htmlEsc(ascii(s.label)) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:" + zoneHex(s.avg) + ";padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(s.avg))) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(s.peak))) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(s.low))) + "</td>");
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
      [["Average", s.avg], ["Peak", s.peak], ["Low", s.low]].forEach(function (pair) {
        h.push("<td style=\"" + F + "font-size:10px;font-weight:bold;letter-spacing:1px;color:#6b7379;text-transform:uppercase;\">" + pair[0] + "<br><span style=\"font-size:15px;letter-spacing:0;color:" + (pair[0] === "Average" ? zoneHex(pair[1]) : "#14171a") + ";text-transform:none;\">" + htmlEsc(ascii(dbText(pair[1]))) + "</span></td>");
      });
      h.push("</tr></table></td></tr>");

      if (s.bands) {
        h.push("<tr><td style=\"padding:8px 12px 12px 12px;background:#ffffff;\">");
        h.push("<div style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#6b7379;padding-bottom:6px;\">OCTAVE BANDS (dB)</div>");
        h.push(buildOctaveSvg(s.bands, "obg" + si));
        h.push("</td></tr>");
      }
      h.push("</table>");
    });

    h.push("</div>");
    h.push("<div style=\"background:#14171a;padding:12px 24px;\"><div style=\"" + F + "font-size:10px;color:#9aa1a8;\">SPL-style estimate from the iPad microphone. Not a certified sound level meter.</div></div>");
    h.push("</div></div></body></html>");
    return h.join("");
  }

  /* ---------- PDF writer: text and simple vector marks, no libraries ---------- */

  /* Helvetica widths for ASCII 32..126 (per 1000 units): used to align text. */
  const HELV_W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];

  function pdfTextWidth(str, size, bold) {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      w += (c >= 32 && c <= 126) ? HELV_W[c - 32] : 556;
    }
    return w * size / 1000 * (bold ? 1.05 : 1);
  }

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
      text(cont ? "Sound level report (continued)" : "Sound level report", M + 12, 40, 15, true, WHITE);
      if (!cont) {
        text(data.dateShort, W - M, 23, 9, true, WHITE, "right");
        text(data.rangeLine, W - M, 37, 8.5, false, [0.76, 0.8, 0.84], "right");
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

    /* sample the midpoint-quadratic curve the page graph uses into a dense polyline */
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

    /* small octave band graph: dark panel, amber curve with fill, dots, dB side labels and band levels */
    function drawOctavePdf(gx, gy, gw, gh, bands) {
      const FMIN = 45, FMAX = 11200;
      const DARK = [0.047, 0.051, 0.055], EDGE = [0.17, 0.19, 0.21], VGRID = [0.12, 0.13, 0.14], BGRID = [0.2, 0.22, 0.24];
      const AMBER = [1, 0.62, 0.106], FILL = [0.16, 0.12, 0.06];
      const LAB = [0.48, 0.51, 0.54], FREQ = [0.545, 0.576, 0.608], VAL = [0.78, 0.8, 0.82];
      rect(gx, gy, gw, gh, DARK, EDGE, 0.7);
      const padL = 30, padR = 8, padT = 10, padB = 34;
      const W2 = gw - padL - padR, H2 = gh - padT - padB;
      const x0 = gx + padL, y0 = gy + padT, baseY = y0 + H2;
      const M = octaveGraphModel(bands);
      function fx(hz) { return x0 + (Math.log(hz / FMIN) / Math.log(FMAX / FMIN)) * W2; }
      function fy(v) { return y0 + H2 - ((clamp(v, M.lo, M.hi) - M.lo) / (M.hi - M.lo)) * H2; }

      for (let b = 0; b < BAND_COUNT; b++) {
        const xx = Math.round(fx(BANDS[b].hz)) + 0.5;
        line(xx, y0, xx, baseY, VGRID, 0.6);
      }
      for (let i = 0; i <= 4; i++) {
        const v = M.lo + ((M.hi - M.lo) / 4) * i;
        const yy = Math.round(fy(v)) + 0.5;
        line(x0, yy, x0 + W2, yy, i === 0 ? BGRID : VGRID, 0.6);
        text(String(Math.round(v)), x0 - 5, yy + 2.6, 7, true, LAB, "right");
      }

      if (M.has) {
        const pts = [];
        for (let b = 0; b < BAND_COUNT; b++) {
          const v = (bands[b] === null || bands[b] === undefined) ? M.lo : bands[b];
          pts.push({ x: fx(BANDS[b].hz), y: fy(v) });
        }
        const all = [{ x: x0, y: pts[0].y }].concat(pts, [{ x: x0 + W2, y: pts[BAND_COUNT - 1].y }]);
        const curve = curveSample(all, 6);
        fillPoly(curve.concat([[x0 + W2, baseY], [x0, baseY]]), FILL);
        poly(curve, AMBER, 1.5);
        for (let b = 0; b < BAND_COUNT; b++) circle(pts[b].x, pts[b].y, b === M.loud ? 2.4 : 1.9, AMBER, DARK, 0.8);
        if (M.loud >= 0) circle(pts[M.loud].x, pts[M.loud].y, 5.2, null, AMBER, 1.1);
      } else {
        text("No octave data", x0 + W2 / 2, y0 + H2 / 2 + 3, 8, true, LAB, "center");
      }

      for (let b = 0; b < BAND_COUNT; b++) {
        const isLoud = M.has && b === M.loud;
        const v = bands ? bands[b] : null;
        const x = fx(BANDS[b].hz);
        text(BANDS[b].label, x, baseY + 11, 7.5, true, isLoud ? AMBER : FREQ, "center");
        text(v === null || v === undefined ? "-" : fmtDb(v), x, baseY + 23, 7.5, true, isLoud ? AMBER : (M.has ? VAL : LAB), "center");
      }
    }

    function drawTimelinePdf(x, y, w, h) {
      const tl = data.timeline;
      rect(x, y, w, h, [0.985, 0.988, 0.992], LINE, 0.7);
      const padL = 34, padR = 8, padT = 18, padB = 18;
      const gx = x + padL, gw = w - padL - padR, gy = y + padT, gh = h - padT - padB;
      function px(t) { return gx + clamp(t / tl.tMax, 0, 1) * gw; }
      function py(v) { return gy + gh - ((clamp(v, tl.lo, tl.hi) - tl.lo) / (tl.hi - tl.lo)) * gh; }

      // section shading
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

      // grid and dB labels
      for (let i = 0; i <= 4; i++) {
        const v = tl.lo + tl.step * i;
        const yy = Math.round(py(v)) + 0.5;
        line(gx, yy, gx + gw, yy, i === 0 ? [0.6, 0.63, 0.66] : RULE, 0.6);
        text(String(Math.round(v)), gx - 6, yy + 3, 8.5, true, MUTED, "right");
      }

      // level line
      if (tl.points.length) {
        const pts = [];
        for (let i = 0; i < tl.points.length; i++) pts.push([px(tl.points[i].t), py(tl.points[i].v)]);
        poly(pts, [0.08, 0.085, 0.09], 1.1);
      } else {
        text("No timeline data", gx + gw / 2, gy + gh / 2 + 3, 9, true, MUTED, "center");
      }

      // time labels
      text(fmtTime(data.startMs), gx, y + h - 6, 8.5, true, MUTED);
      text(fmtTime(data.endMs), gx + gw, y + h - 6, 8.5, true, MUTED, "right");
    }

    /* ---- page 1: meta, totals, timeline ---- */
    let y = newPage(false);

    text(data.dateLine + " · " + data.rangeLine, M, y + 5, 11.5, true, INK);
    y += 13;
    text("Duration " + fmtDuration(data.duration) + " · " + data.calLine, M, y + 6, 8.5, false, SOFT);
    y += 20;

    y = heading(y, "Whole session");
    const cards = [["Average (Leq)", dbText(data.avg), zoneColor(data.avg)], ["Peak", dbText(data.peak), zoneColor(data.peak)], ["Low", dbText(data.low), null], ["Noise floor", dbText(data.floor), null]];
    const gap = 8, cw = (CW - gap * 3) / 4;
    for (let i = 0; i < cards.length; i++) {
      const cx = M + i * (cw + gap);
      rect(cx, y, cw, 50, PANEL, LINE, 0.6);
      rect(cx, y, cw, 2.5, [1, 0.62, 0.106], null, 0);
      text(cards[i][0].toUpperCase(), cx + 9, y + 16, 6.8, true, MUTED);
      text(cards[i][1], cx + 9, y + 38, 15, true, cards[i][2] || INK);
    }
    y += 50 + 16;

    y = ensure(y, 16 + 150 + 12);
    y = heading(y, "Timeline");
    drawTimelinePdf(M, y, CW, 150);
    y += 150 + 16;

    /* ---- sections: summary table, then one detail card per section ---- */
    y = ensure(y, 16 + 16 + 20 + 12);
    y = heading(y, "Sections (" + data.sections.length + ")");

    const colLow = M + CW - 12, colPeak = M + CW - 80, colAvg = M + CW - 160;
    const labelMax = colAvg - 62 - (M + 10);
    function summaryHead(ty) {
      rect(M, ty, CW, 16, PANEL, LINE, 0.6);
      text("SECTION", M + 10, ty + 11, 7, true, MUTED);
      text("AVERAGE", colAvg, ty + 11, 7, true, MUTED, "right");
      text("PEAK", colPeak, ty + 11, 7, true, MUTED, "right");
      text("LOW", colLow, ty + 11, 7, true, MUTED, "right");
      return ty + 16;
    }
    let ty = summaryHead(y);
    data.sections.forEach(function (s) {
      if (ty + 18 > H - 56) ty = summaryHead(newPage(true));
      text(fitText(s.label, 9.5, true, labelMax), M + 10, ty + 12.5, 9.5, true, INK);
      text(dbText(s.avg), colAvg, ty + 12.5, 9.5, true, zoneColor(s.avg), "right");
      text(dbText(s.peak), colPeak, ty + 12.5, 9.5, true, INK, "right");
      text(dbText(s.low), colLow, ty + 12.5, 9.5, true, INK, "right");
      line(M, ty + 18, M + CW, ty + 18, RULE, 0.6);
      ty += 18;
    });
    y = ty + 14;

    data.sections.forEach(function (s) {
      let bands = null;
      if (s.bands) {
        for (let k = 0; k < BAND_COUNT; k++) if (s.bands[k] !== null) { bands = s.bands; break; }
      }
      const graphH = 122;
      const cardH = bands ? 48 + graphH + 10 : 62;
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

      if (bands) drawOctavePdf(M + 10, y + 46, CW - 20, graphH, bands);
      y += cardH + 8;
    });

    if (ops.length) { footer(); pages.push(ops); }

    /* ---- file assembly ---- */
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

  /* ---------- build the full report ---------- */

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

  /* ---------- settings view ---------- */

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

  /* ---------- sending ---------- */

  function setEmailStatus(msg, kind) {
    if (!emailStatus) return;
    emailStatus.textContent = msg || "";
    emailStatus.hidden = !msg;
    emailStatus.classList.toggle("is-ok", kind === "ok");
    emailStatus.classList.toggle("is-err", kind === "err");
  }

  function emailSavedSession(rec, btn) {
    if (!rec || ui.emailBusy) return;

    const url = (settings.relayUrl || "").trim();
    if (!url) { setEmailStatus("No relay URL. Open Settings and add the web app URL and shared secret.", "err"); return; }
    if (!/^https:\/\//i.test(url)) { setEmailStatus("The relay URL must start with https://.", "err"); return; }
    if (!settings.recipients.length) { setEmailStatus("No recipients. Open Settings and add at least one email address.", "err"); return; }
    if (!(settings.relaySecret || "").trim()) { setEmailStatus("No shared secret. Open Settings and add the shared secret.", "err"); return; }

    sendReport(rec, btn);
  }

  async function sendReport(rec, btn) {
    ui.emailBusy = true;
    if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
    setEmailStatus("Sending report…", "busy");

    let report;
    try {
      report = buildReport(rec);
    } catch (e) {
      ui.emailBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = "Retry email"; }
      setEmailStatus("Could not build the report: " + (e && e.message ? e.message : "unknown error") + ".", "err");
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
      setEmailStatus("Report sent to " + n + (n === 1 ? " recipient." : " recipients."), "ok");
      if (btn) { btn.disabled = false; btn.textContent = "Email report"; }
      if (emailLastBtn) emailLastBtn.textContent = "Email report";
      liveStatus.textContent = "Report sent.";
    } catch (err) {
      if (timer) clearTimeout(timer);
      ui.pendingEmail = { rec: rec };
      let msg;
      if (err && err.name === "AbortError") {
        msg = "the relay did not answer in time";
      } else if (err instanceof TypeError || /load failed|failed to fetch|network/i.test(String(err && err.message))) {
        msg = "no connection to the relay";
      } else {
        msg = err && err.message ? err.message : "network error";
      }
      setEmailStatus("Report not sent: " + msg + ". It is kept. Check Wi-Fi, then tap Retry email.", "err");
      if (btn) { btn.disabled = false; btn.textContent = "Retry email"; }
      if (emailLastBtn) emailLastBtn.textContent = "Retry email";
    } finally {
      ui.emailBusy = false;
    }
  }
