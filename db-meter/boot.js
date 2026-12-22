/* dB Meter — start-up: wake lock, microphone permission flow, settings
   wiring and first paint. Loaded after app.js; all scripts share top-level names. */
"use strict";

  /* ---------- screen wake lock ---------- */

  let wakeLock = null;
  let wakeWanted = false;

  function wakeSupported() {
    return !!(navigator.wakeLock && typeof navigator.wakeLock.request === "function");
  }

  function setWakeChip(state, errName) {
    chipWake.classList.remove("is-on", "is-warn");
    if (state === "on") {
      chipWake.textContent = "Screen on";
      chipWake.classList.add("is-on");
      wakeNote.hidden = true;
    } else if (state === "unavailable" || state === "error") {
      chipWake.textContent = state === "error" ? "Screen lock failed" : "Screen lock off";
      chipWake.classList.add("is-warn");
      wakeNote.textContent = "To keep the screen on: Settings → Display & Brightness → Auto-Lock → Never." + (state === "error" && errName ? " (" + errName + ")" : "");
      wakeNote.hidden = false;
    } else if (state === "released") {
      chipWake.textContent = "Screen lock off";
      chipWake.classList.add("is-warn");
      wakeNote.hidden = true;
    } else {
      chipWake.textContent = "Screen —";
      wakeNote.hidden = true;
    }
  }

  function acquireWakeLock() {
    wakeWanted = true;
    if (!wakeSupported()) {
      setWakeChip("unavailable");
      return;
    }
    if (wakeLock) return;
    let request;
    try {
      request = navigator.wakeLock.request("screen");
    } catch (e) {
      setWakeChip("error", e && e.name);
      return;
    }
    request.then(function (lock) {
      if (!wakeWanted) {
        try { lock.release(); } catch (e) { /* ignore */ }
        return;
      }
      wakeLock = lock;
      setWakeChip("on");
      lock.addEventListener("release", function () {
        if (wakeLock === lock) wakeLock = null;
        if (wakeWanted && running && !document.hidden) {
          setWakeChip("released");
          // the system released it (for example after a switch away and back)
          setTimeout(function () {
            if (wakeWanted && running && !document.hidden && !wakeLock) acquireWakeLock();
          }, 800);
        }
      });
    }).catch(function (err) {
      if (wakeWanted && running) setWakeChip("error", err && err.name);
    });
  }

  function releaseWakeLock() {
    wakeWanted = false;
    if (wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      try { lock.release(); } catch (e) { /* ignore */ }
    }
    setWakeChip("off");
  }

  /* ---------- microphone ---------- */

  function stopTracks() {
    if (stream) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
      stream = null;
    }
  }

  function openMic() {
    const clean = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, video: false };
    return navigator.mediaDevices.getUserMedia({ audio: clean }).catch(function (err) {
      const n = err && err.name;
      if (n === "OverconstrainedError" || n === "TypeError" || n === "NotSupportedError") {
        return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      throw err;
    });
  }

  function describeError(err) {
    const name = err && err.name ? err.name : "";
    if (name === "Unsupported") {
      return "This browser cannot use the microphone. Open this page in Safari on the iPad, at https://wvaughansc.github.io/db-meter/.";
    }
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
      return "Microphone access was denied. In Safari, tap the “aA” (or the padlock) at the left of the address bar, tap Website Settings, set Microphone to Allow, then tap Try again. You can also check Settings → Safari → Microphone.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "No microphone was found on this iPad.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "The microphone is busy in another app. Close other apps that use the microphone, then tap Try again.";
    }
    if (name === "OverconstrainedError") {
      return "This iPad did not accept the microphone settings. Tap Try again.";
    }
    return "Could not start the microphone" + (err && err.message ? ": " + err.message : ".") + " Tap Try again.";
  }

  function setStartError(msg) {
    startError.textContent = msg || "";
    startError.hidden = !msg;
  }

  function setMicChip(on, text) {
    chipMic.classList.toggle("is-on", !!on);
    chipMic.textContent = text || (on ? "Mic on" : "Mic off");
  }

  function onMicEnded() {
    if (!running) return;
    stopMeter(true);
    setStartError("The microphone stopped. Tap to start again.");
  }

  async function startMeter() {
    if (startBusy || running) return;
    startBusy = true;
    startBtn.disabled = true;
    startBtn.textContent = "Starting…";
    setStartError("");

    const cleanup = function () {
      stopTracks();
      try { if (source) source.disconnect(); } catch (e) { /* ignore */ }
      source = null;
      analyser = null;
    };

    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function" || !Ctx) {
        const e = new Error("unsupported");
        e.name = "Unsupported";
        throw e;
      }

      // Create and resume the audio context inside the tap so iPad lets it run.
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") {
        try { await audioCtx.resume(); } catch (e) { /* the mic source still runs */ }
      }

      stream = await openMic();

      const track = stream.getAudioTracks()[0];
      if (!track) {
        const e = new Error("no audio track");
        e.name = "NotFoundError";
        throw e;
      }
      track.addEventListener("ended", onMicEnded);

      source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      source.connect(analyser);
      setupAnalysis();
      resetEngine();

      running = true;
      lastTick = 0;
      lastUi = 0;

      docEl.classList.remove("overlay-open");
      startScreen.hidden = true;
      startBtn.disabled = false;
      startBtn.textContent = "Start meter";

      document.body.classList.add("is-running");
      setMicChip(true, "Mic on");
      resetStatsBtn.disabled = false;
      toneBtn.disabled = false;
      stopMicBtn.hidden = false;
      renderSessionUi();

      rafId = requestAnimationFrame(frame);
      acquireWakeLock();
      drawGraph();
    } catch (err) {
      cleanup();
      setStartError(describeError(err));
      startBtn.disabled = false;
      startBtn.textContent = "Try again";
      docEl.classList.add("overlay-open");
      startScreen.hidden = false;
    } finally {
      startBusy = false;
    }
  }

  function stopMeter(showOverlay) {
    if (!running) return;
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }

    if (session.active) stopSession();

    tone = null;
    toneBtn.disabled = true;
    toneBtn.textContent = "Room tone 10 s";
    resetStatsBtn.disabled = true;

    releaseWakeLock();
    stopTracks();
    try { if (source) source.disconnect(); } catch (e) { /* ignore */ }
    source = null;
    analyser = null;

    document.body.classList.remove("is-running");

    smoothInit = false;
    bandsInit = false;
    stopMicBtn.hidden = true;
    setMicChip(false, "Mic off");
    renderUi();
    renderSessionUi();

    if (showOverlay) {
      docEl.classList.add("overlay-open");
      startScreen.hidden = false;
      startBtn.disabled = false;
      startBtn.textContent = "Start meter";
    }
  }

  /* ---------- settings handlers ---------- */

  function applyOffsetInput(final) {
    const v = parseFloat(calOffset.value);
    if (isFinite(v)) {
      settings.offset = clamp(v, -60, 220);
      saveSettings();
      renderCalibrationUi();
      renderUi();
      drawGraph();
    }
    if (final) calOffset.value = String(round1(settings.offset));
  }

  /* minus and plus buttons: each tap moves the offset by 0.5 dB; holding repeats the step */
  const OFFSET_STEP = 0.5;
  const HOLD_DELAY_MS = 420;
  const HOLD_REPEAT_MS = 110;
  const calOffsetMinus = $("cal-offset-minus");
  const calOffsetPlus = $("cal-offset-plus");

  function stepOffset(dir) {
    const next = clamp(round1(settings.offset + dir * OFFSET_STEP), -60, 220);
    if (next === settings.offset) return;
    settings.offset = next;
    saveSettings();
    calOffset.value = String(round1(settings.offset));
    renderCalibrationUi();
    renderUi();
    drawGraph();
  }

  function bindStepButton(btn, dir) {
    if (!btn) return;
    let delay = 0;
    let repeat = 0;
    let fromPointer = false;

    function stop() {
      if (delay) { clearTimeout(delay); delay = 0; }
      if (repeat) { clearInterval(repeat); repeat = 0; }
      btn.classList.remove("is-held");
      if (fromPointer) {
        // the pointer click follows pointerup; drop the flag if no click comes (finger slid off)
        setTimeout(function () { fromPointer = false; }, 60);
      }
    }

    btn.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      fromPointer = true;
      if (btn.setPointerCapture) {
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      stepOffset(dir);
      delay = setTimeout(function () {
        delay = 0;
        btn.classList.add("is-held");
        repeat = setInterval(function () { stepOffset(dir); }, HOLD_REPEAT_MS);
      }, HOLD_DELAY_MS);
    });
    btn.addEventListener("pointerup", stop);
    btn.addEventListener("pointercancel", stop);
    btn.addEventListener("lostpointercapture", stop);
    btn.addEventListener("click", function () {
      // a pointer tap already stepped on pointerdown; keyboard Enter/Space arrive here only
      if (fromPointer) { fromPointer = false; return; }
      stepOffset(dir);
    });
  }

  function applyTrim() {
    settings.lowTrim = clamp(toNum(calLow.value, 0), -12, 12);
    settings.highTrim = clamp(toNum(calHigh.value, 0), -12, 12);
    saveSettings();
    buildGains();
    renderCalibrationUi();
    resetStats(); // old numbers were made with the old trims
  }

  /* ---------- wiring ---------- */

  startBtn.addEventListener("click", startMeter);

  stopMicBtn.addEventListener("click", function () { stopMeter(true); });

  resetStatsBtn.addEventListener("click", function () {
    resetStats();
    liveStatus.textContent = "Stats reset.";
  });

  toneBtn.addEventListener("click", startTone);

  sessionBtn.addEventListener("click", function () {
    if (session.active) stopSession(); else startSession();
  });

  markerBtn.addEventListener("click", function () { addMarker("section"); });
  markerWorship.addEventListener("click", function () { addMarker("worship"); });
  markerTeaching.addEventListener("click", function () { addMarker("teaching"); });
  markerUndo.addEventListener("click", undoMarker);

  emailLastBtn.addEventListener("click", function () {
    if (lastSaved) emailSavedSession(lastSaved, emailLastBtn);
  });

  /* EQ graph: touch-drag to inspect a band */
  if (specCanvas) {
    function specPointer(e) {
      if (!running) return;
      ui.specCursor = specPickBand(e.clientX);
      drawSpectrum();
    }
    function specRelease() {
      if (ui.specCursor === -1) return;
      ui.specCursor = -1;
      drawSpectrum();
    }
    specCanvas.addEventListener("pointerdown", function (e) {
      if (!running) return;
      if (specCanvas.setPointerCapture) {
        try { specCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      specPointer(e);
    });
    specCanvas.addEventListener("pointermove", function (e) {
      if (e.pointerType === "mouse" && e.buttons === 0) return;
      specPointer(e);
    });
    specCanvas.addEventListener("pointerup", specRelease);
    specCanvas.addEventListener("pointercancel", specRelease);
    specCanvas.addEventListener("lostpointercapture", specRelease);
  }

  /* tabs: Meter / Admin (Admin stays locked until the password is entered) */
  const tabBtns = document.querySelectorAll("[data-tab]");
  const mainView = $("main");
  const adminView = $("view-admin");
  const adminLockScreen = $("admin-lock-screen");
  const lockPassInput = $("lock-pass");
  const lockError = $("lock-error");
  const adminLockBtn = $("admin-lock");
  const lockCancelBtn = $("lock-cancel");
  const lockUnlockBtn = $("lock-unlock");
  const monthPick = $("month-pick");
  const monthEmailBtn = $("month-email");
  const monthMeta = $("month-meta");

  /* hash check only: the password is not stored in the page or in localStorage */
  function adminHash(s) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ("00000000" + (h1 >>> 0).toString(16)).slice(-8) + ("00000000" + (h2 >>> 0).toString(16)).slice(-8);
  }
  const ADMIN_HASH = "bfc9dfff198b6520";

  function showTab(name) {
    const isAdmin = name === "admin" && adminUnlocked;
    if (mainView) mainView.hidden = isAdmin;
    if (adminView) adminView.hidden = !isAdmin;
    tabBtns.forEach(function (b) {
      const on = b.getAttribute("data-tab") === name;
      b.classList.toggle("is-on", on && (name !== "admin" || adminUnlocked));
      b.setAttribute("aria-selected", on && (name !== "admin" || adminUnlocked) ? "true" : "false");
    });
    if (!isAdmin) {
      drawGraph();
      drawSpectrum();
    }
  }

  function openLockPrompt() {
    if (!adminLockScreen) return;
    lockError.textContent = "";
    lockError.hidden = true;
    lockPassInput.value = "";
    adminLockScreen.hidden = false;
    docEl.classList.add("overlay-open");
    setTimeout(function () { try { lockPassInput.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closeLockPrompt() {
    if (!adminLockScreen) return;
    adminLockScreen.hidden = true;
    if (lockPassInput) lockPassInput.value = "";
    if (startScreen.hidden) docEl.classList.remove("overlay-open");
  }

  function tryUnlock() {
    if (adminHash(lockPassInput.value) === ADMIN_HASH) {
      adminUnlocked = true;
      lockError.hidden = true;
      closeLockPrompt();
      renderSessions();
      showTab("admin");
      liveStatus.textContent = "Admin unlocked.";
    } else {
      lockError.textContent = "Wrong password. Admin stays locked.";
      lockError.hidden = false;
      lockPassInput.value = "";
      try { lockPassInput.focus(); } catch (e) { /* ignore */ }
    }
  }

  function lockAdmin() {
    adminUnlocked = false;
    closeLockPrompt();
    renderSessions();
    showTab("meter");
    liveStatus.textContent = "Admin locked.";
  }

  tabBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      const name = b.getAttribute("data-tab");
      if (name === "admin" && !adminUnlocked) { openLockPrompt(); return; }
      showTab(name);
    });
  });
  if (lockUnlockBtn) lockUnlockBtn.addEventListener("click", tryUnlock);
  if (lockCancelBtn) lockCancelBtn.addEventListener("click", closeLockPrompt);
  if (adminLockBtn) adminLockBtn.addEventListener("click", lockAdmin);
  if (lockPassInput) {
    lockPassInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); tryUnlock(); }
      else if (e.key === "Escape") { e.preventDefault(); closeLockPrompt(); }
    });
  }

  /* monthly report month picker: only months that have saved sessions */
  function updateMonthMeta() {
    if (!monthMeta) return;
    const k = monthPick && monthPick.value;
    if (!k) { monthMeta.textContent = ""; return; }
    const n = sessions.filter(function (s) { return monthKeyOf(s) === k; }).length;
    monthMeta.textContent = n ? n + (n === 1 ? " session" : " sessions") : "";
  }

  function renderMonthOptions() {
    if (!monthPick) return;
    const prev = monthPick.value;
    const seen = {};
    const keys = [];
    sessions.forEach(function (s) {
      const k = monthKeyOf(s);
      if (!k || seen[k]) return;
      seen[k] = 1;
      keys.push(k);
    });
    keys.sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
    monthPick.textContent = "";
    if (!keys.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No saved sessions";
      monthPick.appendChild(opt);
      monthPick.disabled = true;
      if (monthEmailBtn) monthEmailBtn.disabled = true;
      if (monthMeta) monthMeta.textContent = "";
      return;
    }
    monthPick.disabled = false;
    if (monthEmailBtn) monthEmailBtn.disabled = false;
    keys.forEach(function (k) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = monthLabelOf(k);
      monthPick.appendChild(opt);
    });
    monthPick.value = keys.indexOf(prev) >= 0 ? prev : keys[0];
    updateMonthMeta();
  }

  if (monthPick) monthPick.addEventListener("change", updateMonthMeta);
  if (monthEmailBtn) monthEmailBtn.addEventListener("click", function () { emailMonthReport(monthEmailBtn); });

  function initAdminLock() {
    adminUnlocked = false;
    if (adminLockScreen) adminLockScreen.hidden = true;
    if (adminView) adminView.hidden = true;
    if (lockPassInput) lockPassInput.value = "";
    if (mainView) mainView.hidden = false;
  }

  /* report settings */
  const recipAddBtn = $("recip-add");
  const recipInput = $("recip-input");
  const relayUrlInput = $("relay-url");
  const relaySecretInput = $("relay-secret");
  if (recipAddBtn) recipAddBtn.addEventListener("click", addRecipient);
  if (recipInput) recipInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); addRecipient(); }
  });
  if (relayUrlInput) relayUrlInput.addEventListener("input", saveRelaySettings);
  if (relayUrlInput) relayUrlInput.addEventListener("change", saveRelaySettings);
  if (relaySecretInput) relaySecretInput.addEventListener("input", saveRelaySettings);
  if (relaySecretInput) relaySecretInput.addEventListener("change", saveRelaySettings);

  calOffset.addEventListener("input", function () { applyOffsetInput(false); });
  calOffset.addEventListener("change", function () { applyOffsetInput(true); });

  bindStepButton(calOffsetMinus, -1);
  bindStepButton(calOffsetPlus, 1);

  calLow.addEventListener("input", applyTrim);
  calHigh.addEventListener("input", applyTrim);

  calResetBtn.addEventListener("click", function () {
    settings.offset = DEFAULT_OFFSET;
    settings.lowTrim = 0;
    settings.highTrim = 0;
    calOffset.value = String(DEFAULT_OFFSET);
    calLow.value = "0";
    calHigh.value = "0";
    saveSettings();
    buildGains();
    renderCalibrationUi();
    resetStats();
    liveStatus.textContent = "Calibration reset to the default estimate (offset +" + DEFAULT_OFFSET + " dB).";
  });

  sessionsClear.addEventListener("click", function () {
    if (!sessions.length) return;
    if (window.confirm("Delete all " + sessions.length + " saved sessions? This cannot be undone.")) {
      sessions = [];
      saveSessions();
      renderSessions();
      liveStatus.textContent = "All saved sessions cleared.";
    }
  });

  graphViewBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      ui.graphView = btn.getAttribute("data-view") === "full" ? "full" : "rolling";
      graphViewBtns.forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      drawGraph();
    });
  });

  let resizeTimer = 0;
  function onResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = 0;
      drawGraph();
      drawSpectrum();
    }, 120);
  }
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);

  document.addEventListener("visibilitychange", function () {
    lastTick = 0;
    if (!document.hidden && running) acquireWakeLock();
  });

  window.addEventListener("pagehide", function () {
    if (running) stopMeter(false);
  });

  /* ---------- monthly report: data, text, HTML and send job ---------- */

  /* ---------- monthly report data ---------- */

  function monthKeyOf(rec) {
    const d = new Date(rec && rec.date);
    if (isNaN(d.getTime())) return "";
    const pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }

  function monthLabelOf(key) {
    const parts = String(key || "").split("-");
    const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10);
    if (!isFinite(y) || !isFinite(m)) return String(key || "");
    return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }

  /* one month report: one row per session, weighted month average, then each session in full */
  function buildMonthlyReportData(monthKey, recs) {
    const list = (recs || []).map(function (rec) { return emailReportData(rec); });
    list.sort(function (a, b) { return a.startMs - b.startMs; });

    const label = monthLabelOf(monthKey);
    const rows = list.map(function (sd) {
      return {
        date: sd.date,
        dateShort: sd.dateShort,
        dateLine: sd.dateLine,
        avg: sd.avg,
        peak: sd.peak,
        low: sd.low,
        duration: sd.duration,
        data: sd
      };
    });

    let wnum = 0, wsum = 0, plainSum = 0, plainN = 0;
    let peak = null, low = null;
    const offs = [];
    let anyCal = false;
    rows.forEach(function (r) {
      const w = Math.max(0, r.duration);
      if (r.avg !== null && isFinite(r.avg)) {
        plainSum += r.avg;
        plainN += 1;
        if (w > 0) { wnum += r.avg * w; wsum += w; }
      }
      if (r.peak !== null && isFinite(r.peak) && (peak === null || r.peak > peak)) peak = r.peak;
      if (r.low !== null && isFinite(r.low) && (low === null || r.low < low)) low = r.low;
      offs.push(r.data.offset);
      if (r.data.calibrated) anyCal = true;
    });

    let avg = null;
    if (wsum > 0) avg = round1(wnum / wsum);
    else if (plainN > 0) avg = round1(plainSum / plainN);

    const sameOff = offs.length > 0 && offs.every(function (v) { return Math.abs(v - offs[0]) < 0.05; });
    const calLine = sameOff
      ? (anyCal ? "Calibrated" : "Uncalibrated") + " · " + signedDb(offs[0]) + " dB offset"
      : "Session offsets vary (see each session)";

    const n = rows.length;
    return {
      kind: "month",
      monthKey: monthKey,
      monthLabel: label,
      countLine: n + (n === 1 ? " session" : " sessions"),
      calLine: calLine,
      subject: "dB Meter monthly report - " + label,
      pdfName: "db-meter-monthly-" + monthKey + ".pdf",
      rows: rows,
      sessions: list,
      totals: { avg: avg, peak: peak, low: low, count: n, weightedByDuration: wsum > 0 }
    };
  }

  function buildTextEmailMonth(data) {
    const L = [];
    L.push("dB METER - MONTHLY SOUND LEVEL REPORT");
    L.push(data.monthLabel + " · " + data.countLine);
    L.push(data.calLine);
    L.push("");
    L.push("MONTH TOTALS (" + data.totals.count + (data.totals.count === 1 ? " session" : " sessions") + ")");
    L.push("Average (Leq, weighted by session duration): " + dbText(data.totals.avg));
    L.push("Peak: " + dbText(data.totals.peak));
    L.push("Low: " + dbText(data.totals.low));
    L.push("");
    L.push("SESSIONS");
    data.rows.forEach(function (r) {
      L.push("   " + r.dateShort + " · " + fmtDuration(r.duration) + " · Average " + dbText(r.avg) + " · Peak " + dbText(r.peak) + " · Low " + dbText(r.low));
    });
    L.push("");
    data.rows.forEach(function (r) {
      const sd = r.data;
      L.push(sd.dateLine + " · " + sd.rangeLine + " · " + fmtDuration(sd.duration));
      L.push("WHOLE SESSION: Average " + dbText(sd.avg) + " · Peak " + dbText(sd.peak) + " · Low " + dbText(sd.low) + " · Noise floor " + dbText(sd.floor));
      L.push("SECTIONS (" + sd.sections.length + ")");
      sd.sections.forEach(function (s, i) {
        L.push("   " + (i + 1) + ". " + s.label + " · " + fmtTime(s.startMs) + " – " + fmtTime(s.endMs) + " · " + fmtDuration(s.duration));
        L.push("      Average " + dbText(s.avg) + " · Peak " + dbText(s.peak) + " · Low " + dbText(s.low));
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

  function buildHtmlEmailMonth(data) {
    const F = "font-family:Helvetica,Arial,sans-serif;";
    const h = [];
    h.push("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + htmlEsc(data.subject) + "</title></head>");
    h.push("<body style=\"margin:0;padding:0;background:#eef0f2;\">");
    h.push("<div style=\"padding:18px 12px;background:#eef0f2;\">");
    h.push("<div style=\"max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #d5d8db;\">");

    // header band
    h.push("<div style=\"background:#14171a;padding:20px 24px;border-bottom:4px solid #ff9e1b;\">");
    h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:2px;color:#ff9e1b;\">dB METER</div>");
    h.push("<div style=\"" + F + "font-size:24px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;padding-top:6px;\">Monthly sound level report</div>");
    h.push("<div style=\"" + F + "font-size:12px;color:#b9c0c6;padding-top:6px;\">" + htmlEsc(ascii(data.monthLabel)) + " · " + htmlEsc(data.countLine) + "</div>");
    h.push("</div>");

    // month totals and month summary table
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

    // month summary table: one row per session date
    h.push("<div style=\"" + F + "font-size:11px;font-weight:bold;letter-spacing:1.4px;color:#4a5158;padding:18px 0 8px 0;border-bottom:1px solid #e2e5e8;\">SESSIONS (" + data.totals.count + ")</div>");
    h.push("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin-top:10px;border:1px solid #d5d8db;border-collapse:collapse;\">");
    h.push("<tr style=\"background:#eef0f2;\">");
    [["Date", "left", ""], ["Average", "right", "width:84px;"], ["Peak", "right", "width:84px;"], ["Low", "right", "width:84px;"]].forEach(function (c) {
      h.push("<td align=\"" + c[1] + "\" style=\"" + F + "font-size:9px;font-weight:bold;letter-spacing:1px;color:#4a5158;text-transform:uppercase;padding:7px 10px;border-bottom:2px solid #14171a;" + c[2] + "\">" + c[0] + "</td>");
    });
    h.push("</tr>");
    data.rows.forEach(function (r) {
      h.push("<tr style=\"background:#ffffff;\">");
      h.push("<td style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;\">" + htmlEsc(ascii(r.dateShort)) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:" + zoneHex(r.avg) + ";padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.avg))) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.peak))) + "</td>");
      h.push("<td align=\"right\" style=\"" + F + "font-size:13px;font-weight:bold;color:#14171a;padding:8px 10px;border-bottom:1px solid #e2e5e8;white-space:nowrap;\">" + htmlEsc(ascii(dbText(r.low))) + "</td>");
      h.push("</tr>");
    });
    h.push("</table>");
    h.push("</div>");

    // each session in full, with a clear date heading
    data.rows.forEach(function (r, ri) {
      const sd = r.data;
      const lead = "<div style=\"" + F + "background:#14171a;padding:10px 12px;margin-bottom:14px;\">" +
        "<span style=\"font-size:14px;font-weight:bold;color:#ffffff;\">" + htmlEsc(ascii(sd.dateLine)) + "</span>" +
        "<span style=\"font-size:11px;color:#ff9e1b;padding-left:10px;\">" + htmlEsc(ascii(sd.rangeLine)) + " · " + htmlEsc(fmtDuration(sd.duration)) + "</span></div>";
      h.push("<div style=\"border-top:3px solid #ff9e1b;\">");
      pushSessionHtml(h, sd, "obg" + ri + "s", lead);
      h.push("</div>");
    });

    h.push("<div style=\"background:#14171a;padding:12px 24px;\"><div style=\"" + F + "font-size:10px;color:#9aa1a8;\">SPL-style estimate from the iPad microphone. Not a certified sound level meter.</div></div>");
    h.push("</div></div></body></html>");
    return h.join("");
  }

  function buildMonthlyReport(monthKey, recs) {
    const data = buildMonthlyReportData(monthKey, recs);
    return {
      subject: data.subject,
      text: buildTextEmail(data),
      html: buildHtmlEmail(data),
      pdfName: data.pdfName,
      pdfBase64: buildPdf(data),
      data: data
    };
  }

  function setMonthStatus(msg, kind) {
    const el = $("month-status");
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
    el.classList.toggle("is-ok", kind === "ok");
    el.classList.toggle("is-err", kind === "err");
  }

  /* monthly report job: all saved sessions in the chosen month, same relay and retry flow */
  function emailMonthReport(btn) {
    if (ui.emailBusy) return;
    setMonthStatus("", "");
    const pick = $("month-pick");
    const key = pick && pick.value ? pick.value : "";
    const recs = sessions.filter(function (s) { return monthKeyOf(s) === key; });
    const problem = relayProblem();
    if (problem) { setMonthStatus(problem, "err"); return; }
    if (!key || !recs.length) { setMonthStatus("No saved sessions in that month.", "err"); return; }
    sendReport({ kind: "monthJob", monthKey: key, recs: recs }, btn);
  }


  /* ---------- first paint ---------- */

  function init() {
    initAdminLock();
    calOffset.value = String(round1(settings.offset));
    calLow.value = String(settings.lowTrim);
    calHigh.value = String(settings.highTrim);

    docEl.classList.add("overlay-open");
    startScreen.hidden = false;
    setMicChip(false, "Mic off");
    setWakeChip("off");
    resetStatsBtn.disabled = true;
    toneBtn.disabled = true;
    stopMicBtn.hidden = true;

    renderCalibrationUi();
    renderSettings();
    renderSessions();
    renderSections();
    renderSessionUi();
    renderUi();
    drawGraph();
    drawSpectrum();
    startBtn.focus({ preventScroll: true });
  }

init();
