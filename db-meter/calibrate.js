/* dB Meter — calibration popup: compares the page with a real meter,
   works out a new offset, and saves it with the existing settings API. */
"use strict";

const CALG_SECONDS = 10;
const CALG_STEP = 0.5;        // dB per tap of the minus / plus buttons

const calgDialog = document.getElementById("cal-dialog");
const calgOpenBtn = document.getElementById("cal-open-btn");
const calgModeBtns = document.querySelectorAll("[data-cal-mode]");
const calgSampleBtn = document.getElementById("cal-sample");
const calgPeakResetBtn = document.getElementById("cal-peak-reset");
const calgAppLabel = document.getElementById("cal-app-label");
const calgAppValue = document.getElementById("cal-app-value");
const calgModeHint = document.getElementById("cal-mode-hint");
const calgRealInput = document.getElementById("cal-real");
const calgRealNote = document.getElementById("cal-real-note");
const calgOffsetCur = document.getElementById("cal-offset-cur");
const calgOffsetNew = document.getElementById("cal-offset-new");
const calgApplyBtn = document.getElementById("cal-apply");
const calgCancelBtn = document.getElementById("cal-cancel");
const calgResetBtn = document.getElementById("cal-dlg-reset");
const calgLow = document.getElementById("cal-dlg-low");
const calgHigh = document.getElementById("cal-dlg-high");
const calgLowVal = document.getElementById("cal-dlg-low-val");
const calgHighVal = document.getElementById("cal-dlg-high-val");
const calgStepMinus = document.getElementById("cal-dlg-minus");
const calgStepPlus = document.getElementById("cal-dlg-plus");

let calgMode = "avg";          // "avg" (slow average) or "peak"
let calgPeak = -Infinity;      // raw held peak since the last reset
let calgSample = null;         // { sum, n, done, value } for the fixed 10 s sample
let calgWin = [];              // { t, e, dt } entries in the rolling 10 s window
let calgWinSum = 0;
let calgWinDur = 0;
let calgClock = 0;
let calgRaf = 0;
let calgLastTs = 0;
let calgLastUi = 0;
let calgFreq = null;
let calgByte = null;

/* ---------- styles ---------- */

(function calgInjectStyle() {
  const css = [
    ".caldlg__panel { max-width: 520px; }",
    ".caldlg__modes { align-self: stretch; }",
    ".caldlg__reading { padding: 10px 12px 12px; border: 1px solid var(--line-soft); border-radius: 2px; background: var(--well); text-align: center; }",
    ".caldlg__big { margin: 4px 0 0; font-size: clamp(2.6rem, 9vw, 3.6rem); font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; color: var(--accent); }",
    ".caldlg__big small { margin-left: 6px; font-size: 1rem; font-weight: 700; letter-spacing: 0.06em; color: var(--muted); }",
    ".caldlg__tools { min-height: 44px; }",
    ".caldlg__note { color: var(--accent); }",
    ".caldlg__note.is-error { color: #ff8f8f; }",
    ".caldlg__calread { grid-template-columns: minmax(0, 1fr); min-width: 0; }",
    ".caldlg__steprow { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; margin-top: 4px; min-width: 0; max-width: 100%; }",
    ".caldlg__steprow .calread__val { flex: 1 1 0; min-width: 0; max-width: 100%; margin: 0; padding: 0 2px; font-size: clamp(1.05rem, 5vw, 1.5rem); text-align: center; }",
    ".caldlg__stepbtn { flex: 0 0 48px; width: 48px; min-width: 48px; height: 48px; min-height: 48px; padding: 0; border-color: var(--line); background: var(--surface-2); color: var(--accent); font-size: 1.8rem; font-weight: 700; line-height: 1; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }",
    ".caldlg__stepbtn:active, .caldlg__stepbtn.is-held { background: rgba(255, 158, 27, 0.18); border-color: rgba(255, 158, 27, 0.7); opacity: 1; }",
    ".caldlg__trims { border-top: 1px solid var(--line-soft); padding-top: 10px; }",
    ".caldlg__trims summary { min-height: 36px; padding: 8px 0; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); cursor: pointer; }",
    ".caldlg__trims .form { padding-top: 6px; }"
  ].join("\n");
  const style = document.createElement("style");
  style.textContent = css;
  if (document.head) document.head.appendChild(style); else document.body.appendChild(style);
})();

/* ---------- capture ---------- */

function calgResetWindow() {
  calgWin = [];
  calgWinSum = 0;
  calgWinDur = 0;
  calgClock = 0;
}

function calgResetCapture() {
  calgPeak = -Infinity;
  calgSample = null;
  calgResetWindow();
}

/* current raw A-weighted level from the analyser, in dB, without offset */
function calgReadInst() {
  if (!running || !analyser || !binGain) return null;
  const n = analyser.frequencyBinCount || binCount;
  if (!n || n !== binGain.length) return null;
  let total = 0;
  if (typeof analyser.getFloatFrequencyData === "function") {
    if (!calgFreq || calgFreq.length !== n) calgFreq = new Float32Array(n);
    analyser.getFloatFrequencyData(calgFreq);
    for (let k = 1; k < n; k++) total += Math.pow(10, calgFreq[k] * 0.1) * binGain[k];
  } else {
    if (!calgByte || calgByte.length !== n) calgByte = new Uint8Array(n);
    analyser.getByteFrequencyData(calgByte);
    const min = analyser.minDecibels;
    const span = analyser.maxDecibels - min;
    for (let k = 1; k < n; k++) {
      const db = min + (calgByte[k] / 255) * span;
      total += Math.pow(10, db * 0.1) * binGain[k];
    }
  }
  return total > 1e-14 ? 10 * Math.log10(total) + FFT_TRIM_DB : -140;
}

/* raw app reading for the selected compare mode (without offset) */
function calgAppRaw() {
  if (!running) return null;
  if (calgMode === "peak") return isFinite(calgPeak) ? calgPeak : null;
  if (calgSample && calgSample.done && calgSample.value !== null && isFinite(calgSample.value)) return calgSample.value;
  return calgWinDur > 0.05 && calgWinSum > 0 ? 10 * Math.log10(calgWinSum / calgWinDur) : null;
}

function calgFrame(ts) {
  if (!calgDialog || calgDialog.hidden) { calgRaf = 0; return; }
  calgRaf = requestAnimationFrame(calgFrame);

  if (!running) {
    calgLastTs = ts;
    if (calgSample || isFinite(calgPeak) || calgWin.length) calgResetCapture();
    if (ts - calgLastUi >= 120) { calgLastUi = ts; calgRender(); }
    return;
  }

  const dt = calgLastTs ? Math.min(0.25, (ts - calgLastTs) / 1000) : 0;
  calgLastTs = ts;

  if (dt > 0) {
    const inst = calgReadInst();
    if (inst !== null && inst > calgPeak) calgPeak = inst;

    if (typeof smoothInit !== "undefined" && smoothInit && isFinite(smooth) && smooth > -139) {
      const e = Math.pow(10, smooth * 0.1);
      calgClock += dt;
      calgWin.push({ t: calgClock, e: e, dt: dt });
      calgWinSum += e * dt;
      calgWinDur += dt;
      while (calgWin.length && calgClock - calgWin[0].t > CALG_SECONDS) {
        const old = calgWin.shift();
        calgWinSum -= old.e * old.dt;
        calgWinDur -= old.dt;
      }
      if (calgWinSum < 0) calgWinSum = 0;
      if (calgWinDur < 0) calgWinDur = 0;

      if (calgSample && !calgSample.done) {
        calgSample.sum += e * dt;
        calgSample.n += dt;
        if (calgSample.n >= CALG_SECONDS) {
          calgSample.done = true;
          calgSample.value = calgSample.sum > 0 ? 10 * Math.log10(calgSample.sum / calgSample.n) : null;
        }
      }
    }
  }

  if (ts - calgLastUi >= 100) {
    calgLastUi = ts;
    calgRender();
  }
}

/* ---------- offset math ---------- */

/* new offset = current offset + (real meter reading - app reading) */
function calOffsetFor(currentOffset, realReading, appShown) {
  return round1(clamp(currentOffset + (realReading - appShown), -60, 220));
}

/* parse the real meter reading; empty input is not an error yet */
function calgParsedReal() {
  const raw = calgRealInput ? calgRealInput.value.trim() : "";
  if (!raw) return { empty: true, valid: false, value: null };
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) return { empty: false, valid: false, value: null };
  const n = Number(raw);
  return { empty: false, valid: isFinite(n), value: isFinite(n) ? n : null };
}

/* Offset that Apply will save. An empty real reading keeps the current
   (typed or nudged) offset. A real reading calculates a new offset. */
function calgApplyOffset() {
  const real = calgParsedReal();
  if (real.empty) return settings.offset;
  if (!real.valid) return null;
  const raw = calgAppRaw();
  if (raw === null || !isFinite(raw)) return null;
  return calOffsetFor(settings.offset, real.value, raw + settings.offset);
}

/* ---------- render ---------- */

function calgTrimLabel(input, fallback, el) {
  if (!el) return;
  const v = clamp(toNum(input ? input.value : fallback, 0), -12, 12);
  el.textContent = signedDb(v) + " dB";
}

function calgRenderTrims() {
  calgTrimLabel(calgLow, settings.lowTrim, calgLowVal);
  calgTrimLabel(calgHigh, settings.highTrim, calgHighVal);
}

function calgSyncControls() {
  if (calgLow) calgLow.value = String(settings.lowTrim);
  if (calgHigh) calgHigh.value = String(settings.highTrim);
  calgRenderTrims();
}

function calgRender() {
  if (!calgAppValue) return;

  const raw = calgAppRaw();
  const shown = raw === null ? null : raw + settings.offset;
  calgAppValue.textContent = shown === null ? "—" : fmtDb(shown);

  calgModeBtns.forEach(function (b) {
    b.setAttribute("aria-pressed", b.getAttribute("data-cal-mode") === calgMode ? "true" : "false");
  });

  if (calgMode === "peak") {
    calgAppLabel.textContent = "App peak";
    if (calgSampleBtn) calgSampleBtn.hidden = true;
    if (calgPeakResetBtn) {
      calgPeakResetBtn.hidden = false;
      calgPeakResetBtn.disabled = !running;
    }
    calgModeHint.textContent = "Press Reset on this page and on your real meter at the same time. Play steady sound, then compare the peaks.";
  } else {
    const sampling = !!(calgSample && !calgSample.done);
    calgAppLabel.textContent = sampling
      ? "App average · sampling " + Math.min(CALG_SECONDS, calgSample.n).toFixed(1) + " of " + CALG_SECONDS + " s"
      : "App average · last 10 s";
    if (calgSampleBtn) {
      calgSampleBtn.hidden = false;
      calgSampleBtn.disabled = !running || sampling;
      calgSampleBtn.textContent = sampling ? "Sampling…" : (calgSample && calgSample.done ? "Start again" : "Start 10 second sample");
    }
    if (calgPeakResetBtn) calgPeakResetBtn.hidden = true;
    calgModeHint.textContent = calgSample && calgSample.done
      ? "Sample done. This number stays fixed until you start again."
      : "This number follows the app's average over the last 10 seconds.";
  }

  calgOffsetCur.textContent = signedDb(settings.offset) + " dB";

  const real = calgParsedReal();
  const next = calgApplyOffset();
  calgOffsetNew.textContent = next === null ? "—" : signedDb(next) + " dB";

  let note = "";
  let isError = false;
  if (!real.empty && !real.valid) {
    note = "Enter the real meter reading as a number.";
    isError = true;
  } else if (real.valid && raw === null) {
    note = running ? "Waiting for the app reading." : "Start the meter to get an app reading.";
  }
  calgRealNote.textContent = note;
  calgRealNote.hidden = !note;
  calgRealNote.classList.toggle("is-error", isError);
  calgApplyBtn.disabled = next === null;
}

/* ---------- offset step buttons ---------- */

/* Nudge the saved offset by one 0.5 dB step and update the meter at once. */
function calgStepOffset(dir) {
  const next = clamp(round1(settings.offset + dir * CALG_STEP), -60, 220);
  if (next === settings.offset) { calgRender(); return; }
  settings.offset = next;
  saveSettings();
  if (typeof calOffset !== "undefined" && calOffset) calOffset.value = String(round1(settings.offset));
  renderCalibrationUi();
  renderUi();
  drawGraph();
  calgRender();
}

/* Pointer events give press-and-hold repeat. A plain click still works
   on older browsers that do not send pointer events. */
function calgBindStepButton(btn, dir) {
  if (!btn) return;
  let delay = 0;
  let repeat = 0;
  let fromPointer = false;
  function stop() {
    if (delay) { clearTimeout(delay); delay = 0; }
    if (repeat) { clearInterval(repeat); repeat = 0; }
    btn.classList.remove("is-held");
    if (fromPointer) {
      setTimeout(function () { fromPointer = false; }, 60);
    }
  }
  btn.addEventListener("pointerdown", function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    fromPointer = true;
    if (btn.setPointerCapture) {
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    calgStepOffset(dir);
    delay = setTimeout(function () {
      delay = 0;
      btn.classList.add("is-held");
      repeat = setInterval(function () { calgStepOffset(dir); }, 110);
    }, 420);
  });
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointercancel", stop);
  btn.addEventListener("lostpointercapture", stop);
  btn.addEventListener("click", function () {
    if (fromPointer) { fromPointer = false; return; }
    calgStepOffset(dir);
  });
}

/* ---------- open / close / apply ---------- */

function calgOpen() {
  if (!calgDialog) return;
  calgMode = "avg";
  calgResetCapture();
  if (calgRealInput) calgRealInput.value = "";
  calgSyncControls();
  calgDialog.hidden = false;
  docEl.classList.add("overlay-open");
  calgRender();
  calgLastTs = 0;
  if (!calgRaf) calgRaf = requestAnimationFrame(calgFrame);
  setTimeout(function () { try { calgRealInput.focus(); } catch (e) { /* ignore */ } }, 30);
}

function calgClose() {
  if (!calgDialog) return;
  calgDialog.hidden = true;
  if (calgRaf) { cancelAnimationFrame(calgRaf); calgRaf = 0; }
  calgLastTs = 0;
  calgResetCapture();
  if (startScreen.hidden) docEl.classList.remove("overlay-open");
}

function calgApply() {
  const next = calgApplyOffset();
  if (next === null) { calgRender(); return; }
  const lowTrim = clamp(toNum(calgLow ? calgLow.value : settings.lowTrim, 0), -12, 12);
  const highTrim = clamp(toNum(calgHigh ? calgHigh.value : settings.highTrim, 0), -12, 12);
  const trimsChanged = lowTrim !== settings.lowTrim || highTrim !== settings.highTrim;
  settings.offset = next;
  settings.lowTrim = lowTrim;
  settings.highTrim = highTrim;
  saveSettings();
  if (trimsChanged) buildGains();
  renderCalibrationUi();
  if (trimsChanged) resetStats(); else renderUi();
  drawGraph();
  calgRender();
  calgClose();
  liveStatus.textContent = "Calibration applied: " + signedDb(settings.offset) + " dB offset.";
}

function calgSelectMode(mode) {
  calgMode = mode === "peak" ? "peak" : "avg";
  calgPeak = -Infinity;
  calgSample = null;
  calgRender();
}

/* ---------- events ---------- */

if (calgOpenBtn) calgOpenBtn.addEventListener("click", calgOpen);
if (calgCancelBtn) calgCancelBtn.addEventListener("click", calgClose);
if (calgApplyBtn) calgApplyBtn.addEventListener("click", calgApply);
calgModeBtns.forEach(function (btn) {
  btn.addEventListener("click", function () { calgSelectMode(btn.getAttribute("data-cal-mode")); });
});
if (calgSampleBtn) calgSampleBtn.addEventListener("click", function () {
  if (!running) return;
  calgSample = { sum: 0, n: 0, done: false, value: null };
  calgRender();
});
if (calgPeakResetBtn) calgPeakResetBtn.addEventListener("click", function () {
  calgPeak = -Infinity;
  calgRender();
});
calgBindStepButton(calgStepMinus, -1);
calgBindStepButton(calgStepPlus, 1);
if (calgLow) calgLow.addEventListener("input", calgRenderTrims);
if (calgHigh) calgHigh.addEventListener("input", calgRenderTrims);
if (calgRealInput) calgRealInput.addEventListener("input", calgRender);
if (calgDialog) {
  calgDialog.addEventListener("click", function (e) {
    if (e.target === calgDialog) calgClose();
  });
  calgDialog.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { e.preventDefault(); calgClose(); }
    else if (e.key === "Enter" && e.target === calgRealInput) {
      e.preventDefault();
      if (!calgApplyBtn.disabled) calgApply();
    }
  });
}
if (calgResetBtn) calgResetBtn.addEventListener("click", function () {
  settings.offset = DEFAULT_OFFSET;
  settings.lowTrim = 0;
  settings.highTrim = 0;
  saveSettings();
  buildGains();
  renderCalibrationUi();
  resetStats();
  calgClose();
  liveStatus.textContent = "Calibration reset to the default estimate (offset +" + DEFAULT_OFFSET + " dB).";
});
