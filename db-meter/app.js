/* dB Meter — page logic: rendering, level bar, EQ graph, history graph,
   session sections/markers, session log and calibration UI.
   Loaded after meter.js; all scripts share top-level names. */
"use strict";

  /* ---------- level bar segments ---------- */

  const BAR_SEGS = 40;            // LED segments across the live level bar
  const barSegEls = [];
  if (barSegs) {
    for (let i = 0; i < BAR_SEGS; i++) {
      const seg = document.createElement("span");
      const db = BAR_MIN + ((i + 0.5) / BAR_SEGS) * (BAR_MAX - BAR_MIN);
      seg.className = "bar__seg is-" + (levelZone(db) || "low");
      barSegs.appendChild(seg);
      barSegEls.push(seg);
    }
  }

  /* ---------- section helpers ---------- */

  function currentSection() {
    return session.sections[session.sections.length - 1];
  }

  /* raw average of a section, without offset */
  function secAvgRaw(sec) {
    return sec.n > 0 && sec.sum > 0 ? 10 * Math.log10(sec.sum / sec.n) : null;
  }

  /* raw C-weighted average of a section, without offset */
  function secAvgRawC(sec) {
    return sec.n > 0 && sec.csum > 0 ? 10 * Math.log10(sec.csum / sec.n) : null;
  }

  /* raw octave-band averages of a section, without offset */
  function secBandsRaw(sec) {
    const out = [];
    for (let b = 0; b < BAND_COUNT; b++) {
      out.push(sec.n > 0 && sec.bandSum[b] > 0 ? 10 * Math.log10(sec.bandSum[b] / sec.n) + FFT_TRIM_DB : null);
    }
    return out;
  }

  /* whole-session totals: the sum of all sections */
  function totalsRaw() {
    const t = { sum: 0, n: 0, peak: -Infinity, low: Infinity, csum: 0, cpeak: -Infinity, clow: Infinity };
    for (let i = 0; i < session.sections.length; i++) {
      const s = session.sections[i];
      t.sum += s.sum;
      t.n += s.n;
      if (s.peak > t.peak) t.peak = s.peak;
      if (s.low < t.low) t.low = s.low;
      t.csum += s.csum;
      if (s.cpeak > t.cpeak) t.cpeak = s.cpeak;
      if (s.clow < t.clow) t.clow = s.clow;
    }
    return t;
  }

  function downsampleSeries(arr, max) {
    if (!arr.length) return [];
    let src = arr;
    if (arr.length > max) {
      src = [];
      const step = arr.length / max;
      for (let i = 0; i < max; i++) src.push(arr[Math.floor(i * step)]);
      src.push(arr[arr.length - 1]);
    }
    return src.map(function (p) { return [round1(p[0]), round1(p[1])]; });
  }

  /* ---------- rendering ---------- */

  function renderUi() {
    const off = settings.offset;
    const raw = smoothInit ? smooth : null;
    const shown = raw === null ? null : raw + off;

    // big number
    levelNum.textContent = shown === null ? "—" : fmtDb(shown);
    if (levelC) levelC.textContent = (raw === null || !smoothCInit) ? "—" : fmtDb(smoothC + off);

    // bar
    const pct = shown === null ? 0 : clamp((shown - BAR_MIN) / (BAR_MAX - BAR_MIN) * 100, 0, 100);
    const lit = Math.round(pct / 100 * BAR_SEGS);
    if (lit !== ui.barLit) {
      ui.barLit = lit;
      for (let i = 0; i < barSegEls.length; i++) barSegEls[i].classList.toggle("is-on", i < lit);
    }

    // noise floor marker on the bar
    if (noiseFloor !== null) {
      const fv = noiseFloor + off;
      const inRange = fv >= BAR_MIN && fv <= BAR_MAX;
      barFloor.hidden = !inRange;
      if (inRange) barFloor.style.left = clamp((fv - BAR_MIN) / (BAR_MAX - BAR_MIN) * 100, 0, 100).toFixed(2) + "%";
    } else {
      barFloor.hidden = true;
    }

    // stats (current section when a session runs, live stats when not)
    renderStats();

    // calibration readouts
    calRaw.textContent = raw === null ? "—" : fmtDb(raw);
    calShown.textContent = shown === null ? "—" : fmtDb(shown);

    // room tone progress
    if (tone) {
      toneBtn.textContent = "Room tone… " + Math.max(0, TONE_SECONDS - tone.n).toFixed(1) + " s";
    }

    // spectrum
    renderSpectrum();

    // session clock
    if (session.active) {
      sessionElapsed.textContent = fmtClock((Date.now() - session.startWall) / 1000);
      paintSectionRows();
    }

    renderFeedback();
  }

  function renderStats() {
    const off = settings.offset;

    if (session.active) {
      const sec = currentSection();
      const avg = secAvgRaw(sec);
      statScope.textContent = "Section · " + sec.label;
      statAvg.textContent = avg === null ? "—" : fmtDb(avg + off);
      statPeak.textContent = isFinite(sec.peak) ? fmtDb(sec.peak + off) : "—";
      statLow.textContent = isFinite(sec.low) ? fmtDb(sec.low + off) : "—";

      const tot = totalsRaw();
      const tavg = tot.n > 0 && tot.sum > 0 ? 10 * Math.log10(tot.sum / tot.n) : null;
      const tavgC = tot.n > 0 && tot.csum > 0 ? 10 * Math.log10(tot.csum / tot.n) : null;
      totalAvg.textContent = tavg === null ? "—" : fmtDb(tavg + off);
      totalPeak.textContent = isFinite(tot.peak) ? fmtDb(tot.peak + off) : "—";
      totalLow.textContent = isFinite(tot.low) ? fmtDb(tot.low + off) : "—";
      if (totalAvgC) totalAvgC.textContent = tavgC === null ? "—" : fmtDb(tavgC + off);
      if (totalPeakC) totalPeakC.textContent = isFinite(tot.cpeak) ? fmtDb(tot.cpeak + off) : "—";
      if (totalLowC) totalLowC.textContent = isFinite(tot.clow) ? fmtDb(tot.clow + off) : "—";
      statsTotal.hidden = false;
    } else {
      statScope.textContent = "Live stats";
      statAvg.textContent = stats.n > 0 ? fmtDb(10 * Math.log10(stats.sum / stats.n) + off) : "—";
      statPeak.textContent = isFinite(stats.peak) ? fmtDb(stats.peak + off) : "—";
      statLow.textContent = isFinite(stats.low) ? fmtDb(stats.low + off) : "—";
      statsTotal.hidden = true;
    }

    const cavg = session.active ? secAvgRawC(currentSection()) : (stats.n > 0 && stats.csum > 0 ? 10 * Math.log10(stats.csum / stats.n) : null);
    if (statAvgC) statAvgC.textContent = cavg === null ? "—" : fmtDb(cavg + off);
    if (statPeakC) {
      const cp = session.active ? currentSection().cpeak : stats.cpeak;
      statPeakC.textContent = isFinite(cp) ? fmtDb(cp + off) : "—";
    }
    if (statLowC) {
      const cl = session.active ? currentSection().clow : stats.clow;
      statLowC.textContent = isFinite(cl) ? fmtDb(cl + off) : "—";
    }

    statFloor.textContent = noiseFloor !== null ? fmtDb(noiseFloor + off) : "—";
  }

  function renderCalibrationUi() {
    const cal = isCalibrated();
    calTag.textContent = cal
      ? "Calibrated · " + signedDb(settings.offset) + " dB"
      : "Uncalibrated · " + signedDb(settings.offset) + " dB";
    calTag.className = "tag " + (cal ? "tag--ok" : "tag--warn");
    calLowVal.textContent = signedDb(settings.lowTrim) + " dB";
    calHighVal.textContent = signedDb(settings.highTrim) + " dB";
  }

  /* ---------- octave bands: M32-style EQ graph ---------- */

  const SPEC_F_MIN = 45;
  const SPEC_F_MAX = 11200;
  const SPEC_RANGE = 48;          // dB from the bottom grid line to the top grid line
  const SPEC_RANGE_EMPTY = 108;   // top dB line before there is any signal

  function specLayout(w, h) {
    const padL = 38, padR = 12, padT = 16, padB = 36;
    const W = Math.max(60, w - padL - padR);
    const H = Math.max(50, h - padT - padB);
    return {
      padL: padL, padR: padR, padT: padT, padB: padB, W: W, H: H,
      fx: function (hz) {
        return padL + (Math.log(hz / SPEC_F_MIN) / Math.log(SPEC_F_MAX / SPEC_F_MIN)) * W;
      }
    };
  }

  /* trace a smooth curve through the points (midpoint quadratics) */
  function traceCurve(ctx, pts) {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }

  function drawSpectrum() {
    if (!specCanvas || !specWrap) return;
    const ctx = specCanvas.getContext("2d");
    if (!ctx) return;

    const cssW = Math.max(260, specWrap.clientWidth);
    const cssH = Math.max(170, specWrap.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (specCanvas.width !== pw || specCanvas.height !== ph) {
      specCanvas.width = pw;
      specCanvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const L = specLayout(cssW, cssH);
    const padL = L.padL, padT = L.padT, W = L.W, H = L.H;
    const off = settings.offset;
    const baseY = padT + H;

    const live = [];
    let maxV = -Infinity;
    if (bandsInit) {
      for (let b = 0; b < BAND_COUNT; b++) {
        const v = bandSmooth[b] + off;
        live.push(v);
        if (v > maxV) maxV = v;
      }
    }

    // section average spectrum, when a session runs
    let avgVals = null;
    if (bandsInit && session.active) {
      const sec = currentSection();
      if (sec.n > 0) {
        avgVals = secBandsRaw(sec);
        for (let b = 0; b < BAND_COUNT; b++) {
          if (avgVals[b] !== null && avgVals[b] + off > maxV) maxV = avgVals[b] + off;
        }
      }
    }

    let hi = SPEC_RANGE_EMPTY;
    if (isFinite(maxV)) hi = Math.ceil((maxV + 5) / 12) * 12;
    const lo = hi - SPEC_RANGE;
    const yOf = function (v) {
      return padT + H - ((clamp(v, lo, hi) - lo) / (hi - lo)) * H;
    };

    ctx.font = "700 11px 'DIN Alternate', 'Helvetica Neue', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";
    ctx.textBaseline = "middle";

    // vertical grid at each band and horizontal dB grid
    ctx.lineWidth = 1;
    for (let b = 0; b < BAND_COUNT; b++) {
      const x = Math.round(L.fx(BANDS[b].hz)) + 0.5;
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, baseY);
      ctx.stroke();
    }
    for (let i = 0; i <= 4; i++) {
      const v = lo + (SPEC_RANGE / 4) * i;
      const yy = Math.round(yOf(v)) + 0.5;
      ctx.strokeStyle = i === 0 ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.075)";
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(padL + W, yy);
      ctx.stroke();
      ctx.fillStyle = "#7a828a";
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round(v)), padL - 7, yy);
    }

    // frequency labels and level text along the bottom
    let loud = -1;
    if (bandsInit) {
      loud = 0;
      for (let b = 1; b < BAND_COUNT; b++) if (live[b] > live[loud]) loud = b;
    }
    ctx.textAlign = "center";
    for (let b = 0; b < BAND_COUNT; b++) {
      const x = L.fx(BANDS[b].hz);
      ctx.font = "700 11.5px 'DIN Alternate', 'Helvetica Neue', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = b === loud ? "#ff9e1b" : "#8b939b";
      ctx.fillText(BANDS[b].label, x, baseY + 13);
      ctx.font = "700 11px 'DIN Alternate', 'Helvetica Neue', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = b === loud ? "#ff9e1b" : (bandsInit ? "#c7cdd3" : "#5e666e");
      ctx.fillText(bandsInit ? fmtDb(live[b]) : "—", x, baseY + 28);
    }

    if (!bandsInit) {
      ctx.fillStyle = "#5e666e";
      ctx.font = "700 11px 'DIN Alternate', 'Helvetica Neue', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("No signal", padL + W / 2, padT + H / 2);
      return;
    }

    // curve points, with flat ends so the line runs to the panel edges
    const pts = [];
    for (let b = 0; b < BAND_COUNT; b++) pts.push({ x: L.fx(BANDS[b].hz), y: yOf(live[b]) });
    const nowPts = [{ x: padL, y: pts[0].y }].concat(pts, [{ x: padL + W, y: pts[pts.length - 1].y }]);

    // faint section-average curve
    if (avgVals && avgVals[0] !== null) {
      const apts = [];
      for (let b = 0; b < BAND_COUNT; b++) {
        apts.push({ x: L.fx(BANDS[b].hz), y: yOf((avgVals[b] === null ? -200 : avgVals[b] + off)) });
      }
      const avgPts = [{ x: padL, y: apts[0].y }].concat(apts, [{ x: padL + W, y: apts[apts.length - 1].y }]);
      ctx.beginPath();
      traceCurve(ctx, avgPts);
      ctx.strokeStyle = "rgba(255,158,27,0.42)";
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 4]);
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // soft fill under the live curve
    ctx.beginPath();
    traceCurve(ctx, nowPts);
    ctx.lineTo(padL + W, baseY);
    ctx.lineTo(padL, baseY);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, baseY);
    grad.addColorStop(0, "rgba(255,158,27,0.26)");
    grad.addColorStop(1, "rgba(255,158,27,0.02)");
    ctx.fillStyle = grad;
    ctx.fill();

    // live curve
    ctx.beginPath();
    traceCurve(ctx, nowPts);
    ctx.strokeStyle = "#ff9e1b";
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    ctx.stroke();

    // dot on each band point
    for (let b = 0; b < BAND_COUNT; b++) {
      ctx.beginPath();
      ctx.arc(pts[b].x, pts[b].y, b === loud ? 4 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#ff9e1b";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#0c0d0e";
      ctx.stroke();
    }

    // ring on the loudest band, and its level above the point
    if (loud >= 0) {
      const p = pts[loud];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,158,27,0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = "700 12px 'DIN Alternate', 'Helvetica Neue', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ff9e1b";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      const label = fmtDb(live[loud]) + " dB";
      const half = ctx.measureText(label).width / 2 + 2;
      ctx.fillText(label, clamp(p.x, padL + half, padL + W - half), Math.max(padT + 4, p.y - 15));

      specNote.innerHTML = "<span class=\"spec-readout__hz\">" + BANDS[loud].label + " Hz</span><strong class=\"spec-readout__db\">" + fmtDb(live[loud]) + " dB</strong>";
    }

    // touch-drag inspection cursor
    if (ui.specCursor >= 0 && ui.specCursor < BAND_COUNT) {
      const b = ui.specCursor;
      const x = Math.round(pts[b].x) + 0.5;
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, baseY);
      ctx.stroke();
      ctx.setLineDash([]);

      const lines = [BANDS[b].label + " Hz · " + fmtDb(live[b]) + " dB"];
      if (avgVals && avgVals[b] !== null) lines.push("Avg " + fmtDb(avgVals[b] + off) + " dB");
      const tw = 122, th = lines.length === 2 ? 40 : 26;
      const tx = clamp(pts[b].x - tw / 2, padL + 2, padL + W - tw - 2);
      const ty = 4;
      ctx.fillStyle = "rgba(12,13,14,0.94)";
      ctx.fillRect(tx, ty, tw, th);
      ctx.strokeStyle = "#3a4046";
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "700 11px 'DIN Alternate', 'Helvetica Neue', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "#e8ebee";
      ctx.fillText(lines[0], tx + 8, ty + 13);
      if (lines.length === 2) {
        ctx.fillStyle = "#ff9e1b";
        ctx.fillText(lines[1], tx + 8, ty + 28);
      }
    }
  }

  let specRedrawQueued = false;
  function renderSpectrum() {
    if (!bandsInit) {
      specNote.textContent = "—";
    }
    if (specRedrawQueued) return;
    specRedrawQueued = true;
    requestAnimationFrame(function () {
      specRedrawQueued = false;
      drawSpectrum();
    });
  }

  function specPickBand(clientX) {
    if (!specCanvas || !bandsInit) return -1;
    const rect = specCanvas.getBoundingClientRect();
    const cssW = Math.max(260, specWrap.clientWidth);
    const L = specLayout(cssW, Math.max(170, specWrap.clientHeight));
    const x = clientX - rect.left;
    let best = 0, bestD = Infinity;
    for (let b = 0; b < BAND_COUNT; b++) {
      const d = Math.abs(L.fx(BANDS[b].hz) - x);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  /* ---------- history graph ---------- */

  function drawGraph() {
    if (!graphCanvas || !graphWrap) return;
    const ctx = graphCanvas.getContext("2d");
    if (!ctx) return;

    const cssW = Math.max(220, graphWrap.clientWidth);
    const cssH = Math.max(140, graphWrap.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (graphCanvas.width !== pw || graphCanvas.height !== ph) {
      graphCanvas.width = pw;
      graphCanvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const off = settings.offset;
    const padL = 40;
    const padR = 10;
    const padT = 12;
    const padB = 24;
    const W = cssW - padL - padR;
    const H = cssH - padT - padB;

    const nowT = (Date.now() - stats.wallStart) / 1000;
    const rolling = ui.graphView !== "full";
    let tMin, tMax;
    if (rolling) {
      tMax = Math.max(nowT, ROLLING_SECONDS);
      tMin = tMax - ROLLING_SECONDS;
    } else {
      tMax = Math.max(60, nowT + 1);
      tMin = 0;
    }

    // visible points, in shown dB
    const pts = [];
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < history.length; i++) {
      const p = history[i];
      if (p.t < tMin) continue;
      const v = p.v + off;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      pts.push({ t: p.t, v: v });
    }

    const floorShown = noiseFloor !== null ? noiseFloor + off : null;
    const loRaw = Math.min(
      isFinite(minV) ? minV - 4 : Infinity,
      floorShown !== null ? floorShown - 6 : Infinity,
      30
    );
    const hiRaw = Math.max(
      isFinite(maxV) ? maxV + 6 : -Infinity,
      ZONE_HIGH + 10
    );
    // pick a round grid step so the axis reads 20, 40, 60, 80, 100 rather than odd numbers
    const NICE_STEPS = [5, 10, 15, 20, 25, 30, 40, 50];
    let step = 50;
    for (let i = 0; i < NICE_STEPS.length; i++) {
      if (NICE_STEPS[i] * 4 >= Math.max(hiRaw, loRaw + 45) - loRaw) { step = NICE_STEPS[i]; break; }
    }
    const lo = Math.floor(loRaw / step) * step;
    const hi = lo + step * 4;

    function y(v) { return padT + H - ((v - lo) / (hi - lo)) * H; }
    function x(t) { return padL + ((t - tMin) / (tMax - tMin)) * W; }

    ctx.font = "700 11px 'DIN Alternate', 'Arial Narrow', -apple-system, 'Segoe UI', sans-serif";

    // horizontal grid and dB labels
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const v = lo + step * i;
      const yy = Math.round(y(v)) + 0.5;
      ctx.strokeStyle = i === 0 ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.07)";
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(padL + W, yy);
      ctx.stroke();
      ctx.fillStyle = "#7a828a";
      ctx.fillText(String(Math.round(v)), padL - 7, yy);
    }

    // noise floor line
    if (floorShown !== null && floorShown >= lo && floorShown <= hi) {
      const fy = Math.round(y(floorShown)) + 0.5;
      ctx.strokeStyle = "rgba(127,178,255,0.8)";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, fy);
      ctx.lineTo(padL + W, fy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#7fb2ff";
      ctx.textAlign = "right";
      ctx.fillText("Noise floor " + fmtDb(floorShown), padL + W - 4, fy - 9);
    }

    // time labels
    ctx.fillStyle = "#7a828a";
    ctx.textBaseline = "alphabetic";
    if (rolling) {
      ctx.textAlign = "left";
      ctx.fillText("−5 min", padL, cssH - 6);
      ctx.textAlign = "right";
      ctx.fillText("now", padL + W, cssH - 6);
    } else {
      ctx.textAlign = "left";
      ctx.fillText("start", padL, cssH - 6);
      ctx.textAlign = "right";
      ctx.fillText(fmtClock(nowT), padL + W, cssH - 6);
    }

    if (!pts.length) {
      ctx.fillStyle = "#5e666e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("No data", padL + W / 2, padT + H / 2);
      return;
    }

    // keep the line light: at most about one point per two pixels
    const maxPts = Math.max(120, Math.floor(W / 2));
    let drawn = pts;
    if (pts.length > maxPts) {
      const stepP = pts.length / maxPts;
      drawn = [];
      for (let i = 0; i < maxPts; i++) drawn.push(pts[Math.min(pts.length - 1, Math.floor(i * stepP))]);
      drawn.push(pts[pts.length - 1]);
    }

    // soft fill under the line
    const first = drawn[0];
    const last = drawn[drawn.length - 1];
    ctx.beginPath();
    for (let i = 0; i < drawn.length; i++) {
      const px = x(drawn[i].t);
      const py = y(clamp(drawn[i].v, lo, hi));
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.lineTo(x(last.t), padT + H);
    ctx.lineTo(x(first.t), padT + H);
    ctx.closePath();
    const zoneRgb = ui.zone === "high" ? "255,93,93" : (ui.zone === "mid" ? "79,224,153" : "255,216,77");
    const lineColor = "rgb(" + zoneRgb + ")";
    const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
    grad.addColorStop(0, "rgba(" + zoneRgb + ",0.20)");
    grad.addColorStop(1, "rgba(" + zoneRgb + ",0.0)");
    ctx.fillStyle = grad;
    ctx.fill();

    // the line
    ctx.beginPath();
    for (let i = 0; i < drawn.length; i++) {
      const px = x(drawn[i].t);
      const py = y(clamp(drawn[i].v, lo, hi));
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    ctx.stroke();

    // dot at the latest point
    ctx.beginPath();
    ctx.arc(x(last.t), y(clamp(last.v, lo, hi)), 3.5, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();
  }

  /* ---------- sections and markers ---------- */

  let sectionRows = []; // { li, time, avg, peak, low } elements, one per live section

  function clockTime(ms) {
    return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  function renderSections() {
    if (!sectionsList) return;
    sectionsList.textContent = "";
    sectionRows = [];
    if (!session.active) return;

    const n = session.sections.length;
    for (let i = 0; i < n; i++) {
      (function (idx) {
        const sec = session.sections[idx];
        const li = document.createElement("li");
        li.className = "sec" + (idx === n - 1 ? " is-current" : "");

        const top = document.createElement("div");
        top.className = "sec__top";

        const input = document.createElement("input");
        input.className = "sec__name";
        input.type = "text";
        input.value = sec.label;
        input.maxLength = 40;
        input.setAttribute("aria-label", "Section name " + (idx + 1));
        input.autocomplete = "off";
        input.spellcheck = false;
        input.addEventListener("change", function () {
          const v = input.value.trim();
          if (v) sec.label = v; else input.value = sec.label;
          renderSections();
          renderStats();
          renderSessionUi();
        });

        const time = document.createElement("span");
        time.className = "sec__time";

        top.appendChild(input);
        top.appendChild(time);
        li.appendChild(top);

        const stats = document.createElement("div");
        stats.className = "sec__stats";
        const cells = {};
        [["avg", "Avg"], ["peak", "Peak"], ["low", "Low"]].forEach(function (pair) {
          const cell = document.createElement("span");
          cell.className = "sec__stat";
          const lab = document.createElement("b");
          lab.textContent = pair[1];
          const val = document.createElement("span");
          cell.appendChild(lab);
          cell.appendChild(val);
          stats.appendChild(cell);
          cells[pair[0]] = val;
        });
        li.appendChild(stats);

        sectionsList.appendChild(li);
        sectionRows.push({ li: li, time: time, avg: cells.avg, peak: cells.peak, low: cells.low });
      })(i);
    }
    paintSectionRows();
  }

  function paintSectionRows() {
    if (!session.active) return;
    const off = settings.offset;
    const n = session.sections.length;
    const now = Date.now();
    for (let i = 0; i < n && i < sectionRows.length; i++) {
      const sec = session.sections[i];
      const row = sectionRows[i];
      const isCur = i === n - 1;
      const end = isCur ? now : (sec.endWall || now);
      row.li.classList.toggle("is-current", isCur);
      row.time.textContent = clockTime(sec.startWall) + " – " + (isCur ? "now" : clockTime(end)) +
        " · " + fmtDuration((end - sec.startWall) / 1000);
      const avg = secAvgRaw(sec);
      row.avg.textContent = avg === null ? "—" : fmtDb(avg + off) + " dB";
      row.peak.textContent = isFinite(sec.peak) ? fmtDb(sec.peak + off) + " dB" : "—";
      row.low.textContent = isFinite(sec.low) ? fmtDb(sec.low + off) + " dB" : "—";
    }
  }

  function addMarker(type) {
    if (!session.active || !running) return;
    const now = Date.now();
    const cur = currentSection();
    cur.endWall = now;
    cur.t1 = round1((now - session.startWall) / 1000);

    let label;
    let typ = "section";
    if (type === "worship") {
      session.counters.worship += 1;
      label = "Worship " + session.counters.worship;
      typ = "worship";
    } else if (type === "teaching") {
      session.counters.teaching += 1;
      label = "Teaching " + session.counters.teaching;
      typ = "teaching";
    } else {
      session.counters.section += 1;
      label = "Section " + session.counters.section;
    }
    session.sections.push(newSection(label, typ, now, round1((now - session.startWall) / 1000)));
    renderSections();
    renderSessionUi();
    renderStats();
    liveStatus.textContent = "Marker added: " + label + ".";
  }

  function undoMarker() {
    if (!session.active || session.sections.length < 2) return;
    const last = session.sections.pop();
    const prev = currentSection();
    prev.endWall = null;
    prev.t1 = null;
    prev.sum += last.sum;
    prev.n += last.n;
    if (last.peak > prev.peak) prev.peak = last.peak;
    if (last.low < prev.low) prev.low = last.low;
    if (prev.lowTrack === null) prev.lowTrack = last.lowTrack;
    for (let b = 0; b < BAND_COUNT; b++) prev.bandSum[b] += last.bandSum[b];

    if (last.type === "worship") session.counters.worship = Math.max(0, session.counters.worship - 1);
    else if (last.type === "teaching") session.counters.teaching = Math.max(0, session.counters.teaching - 1);
    else session.counters.section = Math.max(1, session.counters.section - 1);

    renderSections();
    renderSessionUi();
    renderStats();
    liveStatus.textContent = "Marker removed: " + last.label + ".";
  }

  function renderSessionUi() {
    sessionBox.classList.toggle("is-live", session.active);
    sessionBtn.disabled = !running && !session.active;
    emailLastBtn.hidden = !(lastSaved && !session.active);
    sectionsPanel.hidden = !session.active;

    if (session.active) {
      const n = session.sections.length;
      sectionsMeta.textContent = n + (n === 1 ? " section" : " sections");
      markerBtn.disabled = !running;
      markerWorship.disabled = !running;
      markerTeaching.disabled = !running;
      markerUndo.disabled = !running || n < 2;
      sessionState.textContent = "Session recording";
    } else {
      markerBtn.disabled = true;
      markerWorship.disabled = true;
      markerTeaching.disabled = true;
      markerUndo.disabled = true;
      sessionState.textContent = "No session";
      sessionElapsed.textContent = "0:00:00";
      sectionsMeta.textContent = "";
    }
  }

  /* ---------- stats and session controls ---------- */

  function resetStats() {
    stats = newStats();
    history = [];
    lastSample = 0;
    ui.zone = "";
    ui.barLit = -1;
    levelNum.classList.remove("is-low", "is-mid", "is-high");
    fb.cand = -1;
    fb.since = 0;
    fb.alert = false;
    fb.alertBand = -1;
    renderUi();
    drawGraph();
  }

  function resetEngine() {
    smoothInit = false;
    smoothCInit = false;
    bandsInit = false;
    smooth = -140;
    smoothC = -140;
    lastTick = 0;
    lastUi = 0;
    tone = null;
    toneBtn.disabled = false;
    toneBtn.textContent = "Room tone 10 s";
    resetStats();
  }

  function startSession() {
    if (!running || session.active) return;
    session = newSession(true);
    lastSaved = null;
    sessionBtn.textContent = "Stop & save";
    sessionBtn.classList.add("btn--stop");
    setEmailStatus("");
    renderSections();
    renderSessionUi();
    renderStats();
    renderSpectrum();
    liveStatus.textContent = "Session started.";
  }

  function stopSession() {
    if (!session.active) return;
    const now = Date.now();
    const dur = (now - session.startWall) / 1000;
    const tot = totalsRaw();
    session.active = false;
    sessionBtn.textContent = "Start session";
    sessionBtn.classList.remove("btn--stop");

    if (dur < 2 || tot.n <= 0) {
      renderSessionUi();
      renderSections();
      renderStats();
      renderSpectrum();
      sessionState.textContent = "Too short to save";
      return;
    }

    // close the last section
    const lastSec = session.sections[session.sections.length - 1];
    lastSec.endWall = now;
    lastSec.t1 = round1(dur);

    const off = settings.offset;
    const recSections = session.sections.map(function (sec) {
      const endSec = sec.endWall || now;
      const t0 = Math.max(0, toNum(sec.t0, 0));
      const t1 = Math.max(t0, round1((endSec - session.startWall) / 1000));
      const avg = secAvgRaw(sec);
      const cavg = secAvgRawC(sec);
      const bands = secBandsRaw(sec).map(function (v) { return v === null ? null : round1(v + off); });
      return {
        label: sec.label,
        t0: t0,
        t1: t1,
        duration: Math.max(0, Math.round(t1 - t0)),
        avg: avg === null ? null : round1(avg + off),
        peak: isFinite(sec.peak) ? round1(sec.peak + off) : null,
        low: isFinite(sec.low) ? round1(sec.low + off) : null,
        avgC: cavg === null ? null : round1(cavg + off),
        peakC: isFinite(sec.cpeak) ? round1(sec.cpeak + off) : null,
        lowC: isFinite(sec.clow) ? round1(sec.clow + off) : null,
        bands: bands
      };
    });

    const cavgTot = tot.n > 0 && tot.csum > 0 ? 10 * Math.log10(tot.csum / tot.n) : null;
    const rec = {
      id: cloudNewId(session.startWall),
      synced: false,
      date: new Date(session.startWall).toISOString(),
      duration: Math.round(dur),
      avg: tot.n > 0 ? round1(10 * Math.log10(tot.sum / tot.n) + off) : null,
      peak: isFinite(tot.peak) ? round1(tot.peak + off) : null,
      low: isFinite(tot.low) ? round1(tot.low + off) : null,
      avgC: cavgTot === null ? null : round1(cavgTot + off),
      peakC: isFinite(tot.cpeak) ? round1(tot.cpeak + off) : null,
      lowC: isFinite(tot.clow) ? round1(tot.clow + off) : null,
      floor: noiseFloor !== null ? round1(noiseFloor + off) : null,
      offset: round1(off),
      sections: recSections,
      series: downsampleSeries(session.series, MAX_SAVED_SERIES)
    };
    sessions.unshift(rec);
    if (sessions.length > MAX_SESSIONS) sessions.length = MAX_SESSIONS;
    lastSaved = rec;
    saveSessions();
    renderSessions();
    renderSessionUi();
    renderSections();
    renderStats();
    renderSpectrum();
    sessionState.textContent = "Saved · " + fmtDuration(rec.duration);
    liveStatus.textContent = "Session saved.";
    if (typeof cloudUploadSession === "function") cloudUploadSession(rec);
  }

  function startTone() {
    if (!running || tone) return;
    tone = { sum: 0, n: 0 };
    toneBtn.disabled = true;
    toneBtn.textContent = "Room tone… " + TONE_SECONDS.toFixed(1) + " s";
    liveStatus.textContent = "Measuring room tone for 10 seconds. Keep the room quiet.";
  }

  function finishTone() {
    const raw = tone && tone.n > 0 ? 10 * Math.log10(tone.sum / tone.n) : null;
    tone = null;
    toneBtn.disabled = false;
    toneBtn.textContent = "Room tone 10 s";
    if (raw === null || !isFinite(raw)) return;
    noiseFloor = round1(raw);
    settings.noiseFloor = noiseFloor;
    saveSettings();
    renderUi();
    drawGraph();
    liveStatus.textContent = "Room tone saved: " + fmtDb(noiseFloor + settings.offset) + " dB.";
  }

  /* ---------- session log ---------- */

  function sessionDateText(s) {
    const d = new Date(s.date);
    if (isNaN(d.getTime())) return "Unknown date";
    return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }) +
      " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  /* the Admin session log stays empty in the page until the password is entered */
  let adminUnlocked = false;

  function renderSessions() {
    if (typeof renderMonthOptions === "function") renderMonthOptions();
    if (!sessionsList) return;
    if (!adminUnlocked) {
      sessionsList.textContent = "";
      sessionsList.hidden = true;
      sessionsEmpty.hidden = true;
      sessionsCount.textContent = "";
      sessionsClear.disabled = true;
      return;
    }
    sessionsList.textContent = "";
    const n = sessions.length;
    sessionsCount.textContent = n ? n + (n === 1 ? " session" : " sessions") : "";
    sessionsClear.disabled = n === 0;
    sessionsEmpty.hidden = n > 0;
    sessionsList.hidden = n === 0;

    sessions.forEach(function (s) {
      const li = document.createElement("li");
      li.className = "log";

      const top = document.createElement("div");
      top.className = "log__top";

      const when = document.createElement("span");
      when.className = "log__when";
      when.textContent = sessionDateText(s);

      const dur = document.createElement("span");
      dur.className = "log__dur";
      dur.textContent = fmtDuration(toNum(s.duration, 0));

      top.appendChild(when);
      top.appendChild(dur);
      if (!s.synced) {
        const badge = document.createElement("span");
        badge.className = "tag tag--warn";
        badge.textContent = "Not uploaded";
        top.appendChild(badge);
      }
      li.appendChild(top);

      const grid = document.createElement("div");
      grid.className = "log__stats";
      const cells = [
        ["Average", s.avg],
        ["Peak", s.peak],
        ["Low", s.low],
        ["Noise floor", s.floor]
      ];
      cells.forEach(function (pair) {
        const cell = document.createElement("div");
        cell.className = "log__stat";
        const lab = document.createElement("span");
        lab.textContent = pair[0];
        const val = document.createElement("strong");
        if (pair[1] === null || pair[1] === undefined || !isFinite(Number(pair[1]))) {
          val.textContent = "—";
        } else {
          val.textContent = fmtDb(Number(pair[1])) + " dB";
        }
        cell.appendChild(lab);
        cell.appendChild(val);
        grid.appendChild(cell);
      });
      li.appendChild(grid);

      if (Array.isArray(s.sections) && s.sections.length) {
        const secLine = document.createElement("div");
        secLine.className = "log__sections";
        s.sections.forEach(function (sec) {
          const chip = document.createElement("span");
          chip.className = "log__sec";
          chip.textContent = (sec.label || "Section") + " · " + fmtDuration(toNum(sec.duration, 0));
          secLine.appendChild(chip);
        });
        li.appendChild(secLine);
      }

      const tools = document.createElement("div");
      tools.className = "log__tools";
      const mail = document.createElement("button");
      mail.className = "btn btn--ghost btn--small";
      mail.type = "button";
      mail.textContent = "Email report";
      mail.addEventListener("click", function () {
        if (typeof emailSavedSession === "function") emailSavedSession(s, mail);
      });
      tools.appendChild(mail);
      li.appendChild(tools);

      sessionsList.appendChild(li);
    });
  }
