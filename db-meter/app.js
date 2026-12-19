/* Booth dB Meter — page logic: rendering, graph, session log, calibration and
   microphone start-up. Loaded after meter.js; both share top-level names. */
"use strict";

  /* ---------- rendering ---------- */

  function renderUi() {
    const off = settings.offset;
    const raw = smoothInit ? smooth : null;
    const shown = raw === null ? null : raw + off;

    // big number
    levelNum.textContent = shown === null ? "—" : fmtDb(shown);

    // bar
    const pct = shown === null ? 0 : clamp((shown - BAR_MIN) / (BAR_MAX - BAR_MIN) * 100, 0, 100);
    barFill.style.width = pct.toFixed(1) + "%";

    // noise floor marker on the bar
    if (noiseFloor !== null) {
      const fv = noiseFloor + off;
      const inRange = fv >= BAR_MIN && fv <= BAR_MAX;
      barFloor.hidden = !inRange;
      if (inRange) barFloor.style.left = clamp((fv - BAR_MIN) / (BAR_MAX - BAR_MIN) * 100, 0, 100).toFixed(2) + "%";
    } else {
      barFloor.hidden = true;
    }

    // stats
    statAvg.textContent = stats.n > 0 ? fmtDb(10 * Math.log10(stats.sum / stats.n) + off) : "—";
    statPeak.textContent = isFinite(stats.peak) ? fmtDb(stats.peak + off) : "—";
    statLow.textContent = isFinite(stats.low) ? fmtDb(stats.low + off) : "—";
    statFloor.textContent = noiseFloor !== null ? fmtDb(noiseFloor + off) : "—";

    // calibration readouts
    calRaw.textContent = raw === null ? "—" : fmtDb(raw);
    calShown.textContent = shown === null ? "—" : fmtDb(shown);

    // room tone progress
    if (tone) {
      toneBtn.textContent = "Measuring room tone… " + Math.max(0, TONE_SECONDS - tone.n).toFixed(1) + " s";
    }

    // spectrum
    renderSpectrum();

    // session clock
    if (session.active) {
      sessionElapsed.textContent = fmtClock((Date.now() - session.startWall) / 1000);
    }

    renderFeedback();
  }

  function renderSpectrum() {
    if (!bandsInit) {
      specNote.textContent = "Waiting for mic";
      for (let b = 0; b < BAND_COUNT; b++) {
        specBars[b].style.height = "2%";
        specCols[b].classList.remove("is-loudest");
      }
      return;
    }

    const RANGE = 42; // dB shown from the bottom of the bars to the loudest band
    let loud = 0;
    for (let b = 1; b < BAND_COUNT; b++) {
      if (bandSmooth[b] > bandSmooth[loud]) loud = b;
    }
    for (let b = 0; b < BAND_COUNT; b++) {
      const h = clamp((bandSmooth[b] - bandSmooth[loud] + RANGE) / RANGE, 0, 1);
      specBars[b].style.height = Math.max(2, h * 100).toFixed(1) + "%";
      specCols[b].classList.toggle("is-loudest", b === loud);
    }
    specNote.textContent = "Loudest: " + BANDS[loud].label + " Hz · " + fmtDb(bandSmooth[loud] + settings.offset) + " dB";
  }

  function renderThresholdUi() {
    const pct = clamp((settings.threshold - BAR_MIN) / (BAR_MAX - BAR_MIN) * 100, 0, 100);
    barThresh.style.left = pct.toFixed(2) + "%";
    barThreshLabel.textContent = "Alert " + (Math.round(settings.threshold * 10) / 10);
  }

  function renderCalibrationUi() {
    const cal = isCalibrated();
    calTag.textContent = cal
      ? "Calibrated · offset " + signedDb(settings.offset) + " dB"
      : "Uncalibrated — raw mic reading";
    calTag.className = "tag " + (cal ? "tag--ok" : "tag--warn");
    calLowVal.textContent = signedDb(settings.lowTrim) + " dB";
    calHighVal.textContent = signedDb(settings.highTrim) + " dB";
  }

  function renderSessionUi() {
    sessionBox.classList.toggle("is-live", session.active);
    sessionBtn.disabled = !running && !session.active;
    if (!running && !session.active) {
      sessionState.textContent = "Start the meter first, then start a session.";
      sessionElapsed.textContent = "0:00:00";
    } else if (session.active) {
      sessionState.textContent = "Session running · tap Stop to save it";
    } else {
      sessionState.textContent = "No session running";
      sessionElapsed.textContent = "0:00:00";
    }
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
    const calibrated = isCalibrated();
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
      calibrated ? settings.threshold + 8 : -Infinity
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

    ctx.font = "600 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

    // horizontal grid and dB labels
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const v = lo + step * i;
      const yy = Math.round(y(v)) + 0.5;
      ctx.strokeStyle = i === 0 ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)";
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(padL + W, yy);
      ctx.stroke();
      ctx.fillStyle = "#6d768c";
      ctx.fillText(String(Math.round(v)), padL - 7, yy);
    }

    // alert level line
    if (calibrated && settings.threshold >= lo && settings.threshold <= hi) {
      const ty = Math.round(y(settings.threshold)) + 0.5;
      ctx.strokeStyle = "rgba(255,93,93,0.85)";
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(padL, ty);
      ctx.lineTo(padL + W, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ff8f8f";
      ctx.textAlign = "left";
      ctx.fillText("Alert " + settings.threshold, padL + 6, ty - 9);
    }

    // noise floor line
    if (floorShown !== null && floorShown >= lo && floorShown <= hi) {
      const fy = Math.round(y(floorShown)) + 0.5;
      ctx.strokeStyle = "rgba(132,192,255,0.7)";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, fy);
      ctx.lineTo(padL + W, fy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#84c0ff";
      ctx.textAlign = "right";
      ctx.fillText("Noise floor " + fmtDb(floorShown), padL + W - 4, fy - 9);
    }

    // time labels
    ctx.fillStyle = "#6d768c";
    ctx.textBaseline = "alphabetic";
    if (rolling) {
      ctx.textAlign = "left";
      ctx.fillText("5 min ago", padL, cssH - 6);
      ctx.textAlign = "right";
      ctx.fillText("now", padL + W, cssH - 6);
    } else {
      ctx.textAlign = "left";
      ctx.fillText("start", padL, cssH - 6);
      ctx.textAlign = "right";
      ctx.fillText(fmtClock(nowT), padL + W, cssH - 6);
    }

    if (!pts.length) {
      ctx.fillStyle = "#6d768c";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("The graph fills in as the meter runs", padL + W / 2, padT + H / 2);
      return;
    }

    // keep the line light: at most about one point per two pixels
    const maxPts = Math.max(120, Math.floor(W / 2));
    let drawn = pts;
    if (pts.length > maxPts) {
      const step = pts.length / maxPts;
      drawn = [];
      for (let i = 0; i < maxPts; i++) drawn.push(pts[Math.min(pts.length - 1, Math.floor(i * step))]);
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
    const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
    grad.addColorStop(0, "rgba(255,180,84,0.30)");
    grad.addColorStop(1, "rgba(255,180,84,0.02)");
    ctx.fillStyle = grad;
    ctx.fill();

    // the line
    ctx.beginPath();
    for (let i = 0; i < drawn.length; i++) {
      const px = x(drawn[i].t);
      const py = y(clamp(drawn[i].v, lo, hi));
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    const lineColor = ui.over ? "#ff5d5d" : "#ffb454";
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();

    // dot at the latest point
    ctx.beginPath();
    ctx.arc(x(last.t), y(clamp(last.v, lo, hi)), 3.5, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();
  }

  /* ---------- stats and session controls ---------- */

  function resetStats() {
    stats = newStats();
    history = [];
    lastSample = 0;
    ui.over = false;
    meterCard.classList.remove("is-over", "is-flashing");
    document.body.classList.remove("is-over");
    fb.cand = -1;
    fb.since = 0;
    fb.alert = false;
    fb.alertBand = -1;
    renderUi();
    drawGraph();
  }

  function resetEngine() {
    smoothInit = false;
    bandsInit = false;
    smooth = -140;
    lastTick = 0;
    lastUi = 0;
    tone = null;
    toneBtn.disabled = false;
    toneBtn.textContent = "Measure room tone (10 s)";
    resetStats();
  }

  function startSession() {
    if (!running || session.active) return;
    session = newSession(true);
    sessionBtn.textContent = "Stop & save session";
    sessionBtn.classList.add("btn--stop");
    renderSessionUi();
  }

  function stopSession() {
    if (!session.active) return;
    const dur = (Date.now() - session.startWall) / 1000;
    session.active = false;
    sessionBtn.textContent = "Start session";
    sessionBtn.classList.remove("btn--stop");

    if (dur < 2 || session.n <= 0) {
      renderSessionUi();
      sessionState.textContent = "Session was too short to save.";
      return;
    }


    const off = settings.offset;
    const rec = {
      date: new Date(session.startWall).toISOString(),
      duration: Math.round(dur),
      avg: round1(10 * Math.log10(session.sum / session.n) + off),
      peak: round1(session.peak + off),
      low: isFinite(session.low) ? round1(session.low + off) : null,
      floor: noiseFloor !== null ? round1(noiseFloor + off) : null,
      offset: round1(off)
    };
    sessions.unshift(rec);
    if (sessions.length > MAX_SESSIONS) sessions.length = MAX_SESSIONS;
    saveSessions();
    renderSessions();
    renderSessionUi();
    sessionState.textContent = "Saved session · " + fmtDuration(rec.duration);
    liveStatus.textContent = "Session saved.";
  }

  function startTone() {
    if (!running || tone) return;
    tone = { sum: 0, n: 0 };
    toneBtn.disabled = true;
    toneBtn.textContent = "Measuring room tone… " + TONE_SECONDS.toFixed(1) + " s";
    liveStatus.textContent = "Measuring room tone for 10 seconds. Keep the room quiet.";
  }

  function finishTone() {
    const raw = tone && tone.n > 0 ? 10 * Math.log10(tone.sum / tone.n) : null;
    tone = null;
    toneBtn.disabled = false;
    toneBtn.textContent = "Measure room tone (10 s)";
    if (raw === null || !isFinite(raw)) return;
    noiseFloor = round1(raw);
    settings.noiseFloor = noiseFloor;
    saveSettings();
    renderUi();
    drawGraph();
    liveStatus.textContent = "Room tone saved: " + fmtDb(noiseFloor + settings.offset) + " dB.";
  }

  function renderSessions() {
    if (!sessionsList) return;
    sessionsList.textContent = "";
    const n = sessions.length;
    sessionsCount.textContent = n ? n + (n === 1 ? " saved session" : " saved sessions") : "";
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
      const d = new Date(s.date);
      if (isNaN(d.getTime())) {
        when.textContent = "Unknown date";
      } else {
        when.textContent = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }) +
          " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      }

      const dur = document.createElement("span");
      dur.className = "log__dur";
      dur.textContent = fmtDuration(toNum(s.duration, 0));

      top.appendChild(when);
      top.appendChild(dur);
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
      sessionsList.appendChild(li);
    });
  }
