/* Booth dB Meter — start-up: wake lock, microphone permission flow, settings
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
      chipWake.textContent = "Screen stays on";
      chipWake.classList.add("is-on");
      wakeNote.hidden = true;
    } else if (state === "unavailable") {
      chipWake.textContent = "Screen lock not supported";
      chipWake.classList.add("is-warn");
      wakeNote.textContent = "This browser does not support Screen Wake Lock, so the page cannot keep the iPad awake. To keep the screen on: Settings → Display & Brightness → Auto-Lock → Never.";
      wakeNote.hidden = false;
    } else if (state === "error") {
      chipWake.textContent = "Screen lock failed";
      chipWake.classList.add("is-warn");
      wakeNote.textContent = "Could not keep the screen on automatically" + (errName ? " (" + errName + ")" : "") + ". To keep the screen on: Settings → Display & Brightness → Auto-Lock → Never.";
      wakeNote.hidden = false;
    } else if (state === "released") {
      chipWake.textContent = "Screen lock off";
      chipWake.classList.add("is-warn");
      wakeNote.hidden = true;
    } else {
      chipWake.textContent = "Screen lock —";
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
    toneBtn.textContent = "Measure room tone (10 s)";
    resetStatsBtn.disabled = true;

    releaseWakeLock();
    stopTracks();
    try { if (source) source.disconnect(); } catch (e) { /* ignore */ }
    source = null;
    analyser = null;

    document.body.classList.remove("is-running", "is-over");
    meterCard.classList.remove("is-over", "is-flashing");
    ui.over = false;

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

  function applyThresholdInput() {
    const v = parseFloat(thrInput.value);
    if (isFinite(v)) {
      settings.threshold = clamp(v, 30, 140);
      saveSettings();
      renderThresholdUi();
      // check the new line against the last reading right away
      if (smoothInit) checkThreshold(performance.now(), smooth + settings.offset);
      drawGraph();
    }
  }

  function applyOffsetInput(final) {
    const v = parseFloat(calOffset.value);
    if (isFinite(v)) {
      settings.offset = clamp(v, -60, 220);
      saveSettings();
      renderCalibrationUi();
      renderThresholdUi();
      renderUi();
      drawGraph();
    }
    if (final) calOffset.value = String(round1(settings.offset));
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

  thrInput.addEventListener("input", applyThresholdInput);
  thrInput.addEventListener("change", function () {
    applyThresholdInput();
    thrInput.value = String(round1(settings.threshold));
  });

  thrBeep.addEventListener("change", function () {
    settings.beep = !!thrBeep.checked;
    saveSettings();
  });

  thrFlash.addEventListener("change", function () {
    settings.flash = !!thrFlash.checked;
    saveSettings();
    if (!settings.flash) meterCard.classList.remove("is-flashing");
  });

  calOffset.addEventListener("input", function () { applyOffsetInput(false); });
  calOffset.addEventListener("change", function () { applyOffsetInput(true); });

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
    renderThresholdUi();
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

  /* ---------- first paint ---------- */

  function init() {
    thrInput.value = String(round1(settings.threshold));
    thrBeep.checked = !!settings.beep;
    thrFlash.checked = !!settings.flash;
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
    renderThresholdUi();
    renderSessions();
    renderSessionUi();
    renderUi();
    drawGraph();
    startBtn.focus({ preventScroll: true });
  }

init();
