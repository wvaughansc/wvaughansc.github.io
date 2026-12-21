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

  /* tabs: Meter / Settings */
  const tabBtns = document.querySelectorAll("[data-tab]");
  const mainView = $("main");
  const settingsView = $("view-settings");
  function showTab(name) {
    const isSettings = name === "settings";
    if (mainView) mainView.hidden = isSettings;
    if (settingsView) settingsView.hidden = !isSettings;
    tabBtns.forEach(function (b) {
      const on = b.getAttribute("data-tab") === name;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (!isSettings) {
      drawGraph();
      drawSpectrum();
    }
  }
  tabBtns.forEach(function (b) {
    b.addEventListener("click", function () { showTab(b.getAttribute("data-tab")); });
  });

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

  /* ---------- first paint ---------- */

  function init() {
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
