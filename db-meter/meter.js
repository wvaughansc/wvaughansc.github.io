/* dB Meter — audio engine: analyser loop, A-weighted level, octave bands,
   feedback spotter, level colors and session sections. Loaded first; all scripts share top-level names. */
"use strict";

  /* ---------- settings ---------- */

  const STORE_SETTINGS = "dbmeter.v1.settings";
  const STORE_SESSIONS = "dbmeter.v1.sessions";
  const STORE_RELAY_BACKUP = "dbmeter.v1.relay"; // extra copy of the relay URL and secret
  const RELAY_COOKIE = "dbm_relay";

  const BAR_MIN = 30;            // bottom of the level bar, in shown dB
  const BAR_MAX = 110;           // top of the level bar, in shown dB
  const FFT_TRIM_DB = 8.2;       // corrects the FFT bin sum so a full-scale sine reads -3.0 dB (true level)
  const DEFAULT_OFFSET = 120;    // default shift from mic level to SPL-style dB: a quiet room reads about 40
  const FFT_SIZE = 4096;
  const TICK_MS = 60;            // analysis rate, about 16 per second
  const UI_MS = 120;             // text refresh, about 8 per second
  const SAMPLE_MS = 1000;        // one history point per second
  const ROLLING_SECONDS = 300;   // rolling graph window: last 5 minutes
  const TONE_SECONDS = 10;       // room tone capture length
  const LOW_WARMUP = 2;          // seconds before the Low stat starts tracking
  const MAX_SESSIONS = 200;
  const MAX_HISTORY = 30000;     // about 8 hours at one point per second
  const MAX_SAVED_SERIES = 2400; // saved timeline points per session
  const FEEDBACK_RISE_DB = 11;   // a band this far above its louder neighbor is a spike
  const FEEDBACK_HOLD_MS = 1000; // a spike must hold this long before it warns
  const ZONE_LOW = 90;           // below this the number is yellow
  const ZONE_HIGH = 95;          // above this the number is red; from ZONE_LOW to here it is green

  /* Octave bands, low to high. */
  const BANDS = [
    { hz: 63, label: "63" },
    { hz: 125, label: "125" },
    { hz: 250, label: "250" },
    { hz: 500, label: "500" },
    { hz: 1000, label: "1k" },
    { hz: 2000, label: "2k" },
    { hz: 4000, label: "4k" },
    { hz: 8000, label: "8k" }
  ];
  const BAND_COUNT = BANDS.length;

  const DEFAULTS = {
    v: 4,             // settings format; v2 added the default offset, v3 dropped the alert level, v4 added report settings
    offset: DEFAULT_OFFSET, // dB added to the raw mic reading (starts at the default estimate)
    lowTrim: 0,       // dB, below 250 Hz fading out by 1 kHz
    highTrim: 0,      // dB, above 4 kHz fading in from 1 kHz
    noiseFloor: null, // last measured room tone, raw (trims applied, no offset)
    recipients: [],   // report email addresses
    relayUrl: "",     // report relay web app URL
    relaySecret: ""   // shared secret sent to the relay
  };

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /* ---------- elements ---------- */

  const $ = function (id) { return document.getElementById(id); };
  const docEl = document.documentElement;

  const chipMic = $("chip-mic");
  const chipWake = $("chip-wake");
  const wakeNote = $("wake-note");

  const startScreen = $("start-screen");
  const startBtn = $("start-btn");
  const startError = $("start-error");

  const meterCard = $("meter-card");
  const levelNum = $("level-num");
  const levelC = $("level-c");
  const calTag = $("cal-tag");
  const barSegs = $("bar-segs");
  const barFloor = $("bar-floor");
  const resetStatsBtn = $("reset-stats");
  const toneBtn = $("tone-btn");
  const stopMicBtn = $("stop-mic");

  const statScope = $("stats-scope");
  const statsTotal = $("stats-total");
  const statAvg = $("stat-avg");
  const statPeak = $("stat-peak");
  const statLow = $("stat-low");
  const statFloor = $("stat-floor");
  const statAvgC = $("stat-avg-c");
  const statPeakC = $("stat-peak-c");
  const statLowC = $("stat-low-c");
  const totalAvg = $("total-avg");
  const totalPeak = $("total-peak");
  const totalLow = $("total-low");
  const totalAvgC = $("total-avg-c");
  const totalPeakC = $("total-peak-c");
  const totalLowC = $("total-low-c");

  const sessionBox = $("session-box");
  const sessionState = $("session-state");
  const sessionElapsed = $("session-elapsed");
  const sessionBtn = $("session-btn");
  const emailLastBtn = $("email-last");
  const emailStatus = $("email-status");

  const sectionsPanel = $("sections-panel");
  const sectionsList = $("sections-list");
  const sectionsMeta = $("sections-meta");
  const markerBtn = $("marker-btn");
  const markerWorship = $("marker-worship");
  const markerTeaching = $("marker-teaching");
  const markerUndo = $("marker-undo");

  const feedbackCard = $("feedback-card");
  const feedbackTitle = $("feedback-title");
  const feedbackText = $("feedback-text");

  const graphCanvas = $("graph");
  const graphWrap = graphCanvas ? graphCanvas.parentElement : null;
  const graphViewBtns = document.querySelectorAll("[data-view]");

  const specWrap = $("spec-wrap");
  const specCanvas = $("spec");
  const specNote = $("spec-note");

  const calOffset = $("cal-offset");
  const calLow = $("cal-low");
  const calHigh = $("cal-high");
  const calLowVal = $("cal-low-val");
  const calHighVal = $("cal-high-val");
  const calRaw = $("cal-raw");
  const calShown = $("cal-shown");
  const calResetBtn = $("cal-reset");

  const sessionsList = $("sessions-list");
  const sessionsEmpty = $("sessions-empty");
  const sessionsCount = $("sessions-count");
  const sessionsClear = $("sessions-clear");

  const liveStatus = $("live-status");

  /* ---------- small helpers ---------- */

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function toNum(v, fallback) {
    const n = typeof v === "number" ? v : parseFloat(v);
    return isFinite(n) ? n : fallback;
  }

  function fmtDb(v) {
    return v.toFixed(1).replace("-", "−");
  }

  function signedDb(v) {
    if (Math.abs(v) < 0.05) return "0.0";
    return (v > 0 ? "+" : "−") + Math.abs(v).toFixed(1);
  }

  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return h + " h " + m + " m";
    if (m > 0) return m + " m " + s + " s";
    return s + " s";
  }

  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }

  function round1(v) { return Math.round(v * 10) / 10; }

  /* ---------- storage ---------- */

  function loadSettings() {
    const out = Object.assign({}, DEFAULTS);
    out.recipients = [];
    try {
      const raw = localStorage.getItem(STORE_SETTINGS);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved && typeof saved === "object") {
        out.offset = clamp(toNum(saved.offset, DEFAULT_OFFSET), -60, 220);
        // settings saved before the default offset existed: offset 0 was only the old default
        if (saved.v !== 2 && Math.abs(toNum(saved.offset, 0)) < 0.05) out.offset = DEFAULT_OFFSET;
        out.lowTrim = clamp(toNum(saved.lowTrim, 0), -12, 12);
        out.highTrim = clamp(toNum(saved.highTrim, 0), -12, 12);
        out.noiseFloor = (saved.noiseFloor === null || saved.noiseFloor === undefined) ? null : toNum(saved.noiseFloor, null);
        if (Array.isArray(saved.recipients)) {
          out.recipients = saved.recipients.filter(function (r) { return typeof r === "string" && EMAIL_RE.test(r); }).slice(0, 20);
        }
        out.relayUrl = typeof saved.relayUrl === "string" ? saved.relayUrl : "";
        out.relaySecret = typeof saved.relaySecret === "string" ? saved.relaySecret : "";
      }
    } catch (e) { /* storage can be off or full */ }
    if (!out.relayUrl && !out.relaySecret) {
      const backup = readRelayBackup();
      if (backup) {
        if (typeof backup.relayUrl === "string") out.relayUrl = backup.relayUrl;
        if (typeof backup.relaySecret === "string") out.relaySecret = backup.relaySecret;
      }
    }
    return out;
  }

  function saveSettings() {
    try { localStorage.setItem(STORE_SETTINGS, JSON.stringify(settings)); } catch (e) { /* ignore */ }
    saveRelayBackup();
  }

  /* Keep a second copy of the relay URL and secret. iPad Safari can clear page
     storage after a week without a visit; the backup restores them on open. */
  function saveRelayBackup() {
    const data = { relayUrl: settings.relayUrl || "", relaySecret: settings.relaySecret || "" };
    try { localStorage.setItem(STORE_RELAY_BACKUP, JSON.stringify(data)); } catch (e) { /* ignore */ }
    try {
      const value = encodeURIComponent(JSON.stringify(data));
      document.cookie = RELAY_COOKIE + "=" + value + "; max-age=315360000; path=/; SameSite=Lax";
    } catch (e) { /* ignore */ }
  }

  function readRelayBackup() {
    let out = null;
    try {
      const raw = localStorage.getItem(STORE_RELAY_BACKUP);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved && typeof saved === "object") out = saved;
    } catch (e) { /* ignore */ }
    if (out && (out.relayUrl || out.relaySecret)) return out;
    try {
      const parts = String(document.cookie || "").split(";");
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i].trim();
        if (p.indexOf(RELAY_COOKIE + "=") === 0) {
          const saved = JSON.parse(decodeURIComponent(p.slice(RELAY_COOKIE.length + 1)));
          if (saved && typeof saved === "object") return saved;
        }
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function loadSessions() {
    try {
      const raw = localStorage.getItem(STORE_SESSIONS);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(function (s) { return s && typeof s === "object"; }) : [];
    } catch (e) { return []; }
  }

  function saveSessions() {
    try {
      localStorage.setItem(STORE_SESSIONS, JSON.stringify(sessions));
      return;
    } catch (e) { /* storage may be full: drop timeline detail from older sessions and retry */ }
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].series) delete sessions[i].series;
      try {
        localStorage.setItem(STORE_SESSIONS, JSON.stringify(sessions));
        return;
      } catch (e2) { /* keep trimming */ }
    }
  }

  /* true once the offset is moved away from the default estimate */
  function isCalibrated() { return Math.abs(settings.offset - DEFAULT_OFFSET) >= 0.05; }

  let settings = loadSettings();
  let sessions = loadSessions();

  /* ---------- state ---------- */

  let audioCtx = null;
  let stream = null;
  let source = null;
  let analyser = null;
  let running = false;
  let startBusy = false;

  let binCount = 0;
  let binHz = 0;
  let freqData = null;
  let byteData = null;
  let useFloat = true;
  let aWeightDb = null;      // per-bin A-weighting, dB
  let cWeightDb = null;      // per-bin C-weighting, dB
  let lowWeightArr = null;   // per-bin low trim weight, 0..1
  let highWeightArr = null;  // per-bin high trim weight, 0..1
  let binGain = null;        // 10^((A-weight + trims) / 10) per bin
  let binGainC = null;       // 10^((C-weight + trims) / 10) per bin
  let bandStart = null;      // first FFT bin of each octave band
  let bandEnd = null;        // last FFT bin of each octave band

  let rafId = 0;
  let lastTick = 0;
  let lastUi = 0;
  let lastSample = 0;

  let smoothInit = false;
  let smooth = -140;         // fast smoothed raw A-weighted level (the big number, minus offset)
  let smoothCInit = false;
  let smoothC = -140;        // fast smoothed raw C-weighted level (the small number, minus offset)

  const bandInstant = new Float32Array(BAND_COUNT);
  const bandSmooth = new Float32Array(BAND_COUNT);
  const bandEnergy = new Float32Array(BAND_COUNT);
  let bandsInit = false;

  let stats = newStats();
  let session = newSession(false);
  let lastSaved = null;      // saved record of the most recent session, ready to email
  let history = [];          // { t: seconds since stats reset, v: raw level }

  let tone = null;           // room tone capture in progress
  let noiseFloor = settings.noiseFloor; // raw, kept in sync with settings.noiseFloor

  const ui = {
    graphView: "rolling",
    zone: "",
    barLit: -1,
    fbAlert: false,
    fbText: "",
    specCursor: -1,
    emailBusy: false,
    pendingEmail: null
  };

  const fb = { cand: -1, since: 0, lastCand: 0, alert: false, alertBand: -1, freq: 0 };

  function newStats() {
    return { wallStart: Date.now(), sum: 0, n: 0, peak: -Infinity, low: Infinity, lowTrack: null,
      csum: 0, cpeak: -Infinity, clow: Infinity, clowTrack: null };
  }

  /* A section is one part of a session: it starts at a marker and keeps its own stats. */
  function newSection(label, type, startWall, t0) {
    return {
      type: type,
      label: label,
      startWall: startWall,
      endWall: null,
      t0: t0,           // seconds since session start
      t1: null,
      sum: 0,           // energy sum for the average (Leq)
      n: 0,             // seconds counted
      peak: -Infinity,
      low: Infinity,
      lowTrack: null,
      csum: 0,          // C-weighted energy sum for the average
      cpeak: -Infinity,
      clow: Infinity,
      clowTrack: null,
      bandSum: new Float64Array(BAND_COUNT) // energy sum per octave band
    };
  }

  function newSession(active) {
    const now = Date.now();
    return {
      active: active,
      startWall: now,
      sections: [newSection("Section 1", "section", now, 0)],
      counters: { section: 1, worship: 0, teaching: 0 },
      series: []        // [seconds since start, raw level] per second
    };
  }

  /* ---------- audio weights ---------- */

  /* A-weighting curve in dB, from the IEC 61672 formula. */
  function aWeight(f) {
    if (f <= 0) return -120;
    const f2 = f * f;
    const num = 12194 * 12194 * f2 * f2;
    const den = (f2 + 20.6 * 20.6) *
      Math.sqrt((f2 + 107.7 * 107.7) * (f2 + 737.9 * 737.9)) *
      (f2 + 12194 * 12194);
    return Math.max(-120, 20 * Math.log10(num / den) + 2.0);
  }

  /* C-weighting curve in dB, from the IEC 61672 formula. */
  function cWeight(f) {
    if (f <= 0) return -120;
    const f2 = f * f;
    const num = 12194 * 12194 * f2;
    const den = (f2 + 20.6 * 20.6) * (f2 + 12194 * 12194);
    return Math.max(-120, 20 * Math.log10(num / den) + 0.06);
  }

  /* Low trim: full below 250 Hz, fading to zero at 1 kHz. */
  function lowWeight(f) {
    if (f <= 250) return 1;
    if (f >= 1000) return 0;
    return Math.log(1000 / f) / Math.log(1000 / 250);
  }

  /* High trim: zero at 1 kHz, full above 4 kHz. */
  function highWeight(f) {
    if (f <= 1000) return 0;
    if (f >= 4000) return 1;
    return Math.log(f / 1000) / Math.log(4000 / 1000);
  }

  function setupAnalysis() {
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = 0;
    analyser.minDecibels = -100;
    analyser.maxDecibels = 0;

    binCount = analyser.frequencyBinCount;
    binHz = audioCtx.sampleRate / analyser.fftSize;
    freqData = new Float32Array(binCount);
    byteData = new Uint8Array(binCount);
    useFloat = typeof analyser.getFloatFrequencyData === "function";

    aWeightDb = new Float32Array(binCount);
    cWeightDb = new Float32Array(binCount);
    lowWeightArr = new Float32Array(binCount);
    highWeightArr = new Float32Array(binCount);
    binGain = new Float32Array(binCount);
    binGainC = new Float32Array(binCount);

    for (let k = 0; k < binCount; k++) {
      const f = k * binHz;
      aWeightDb[k] = aWeight(f);
      cWeightDb[k] = cWeight(f);
      lowWeightArr[k] = lowWeight(f);
      highWeightArr[k] = highWeight(f);
    }
    buildGains();

    bandStart = new Int32Array(BAND_COUNT);
    bandEnd = new Int32Array(BAND_COUNT);
    for (let b = 0; b < BAND_COUNT; b++) {
      const lo = BANDS[b].hz / Math.SQRT2;
      const hi = BANDS[b].hz * Math.SQRT2;
      let s = Math.ceil(lo / binHz);
      let e = Math.floor(hi / binHz);
      s = clamp(s, 1, binCount - 1);
      e = clamp(e, s, binCount - 1);
      bandStart[b] = s;
      bandEnd[b] = e;
    }
  }

  function buildGains() {
    if (!binGain) return;
    for (let k = 0; k < binCount; k++) {
      const trim = settings.lowTrim * lowWeightArr[k] + settings.highTrim * highWeightArr[k];
      binGain[k] = Math.pow(10, (aWeightDb[k] + trim) * 0.1);
      if (binGainC) binGainC[k] = Math.pow(10, (cWeightDb[k] + trim) * 0.1);
    }
  }

  function readFreq() {
    if (useFloat) {
      analyser.getFloatFrequencyData(freqData);
      return;
    }
    // Older engines: byte data mapped back to dB.
    analyser.getByteFrequencyData(byteData);
    const min = analyser.minDecibels;
    const span = analyser.maxDecibels - min;
    for (let k = 0; k < binCount; k++) freqData[k] = min + (byteData[k] / 255) * span;
  }

  /* ---------- analysis tick ---------- */

  function frame(ts) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    if (document.hidden) { lastTick = 0; return; }
    if (!lastTick) { lastTick = ts - TICK_MS; }
    if (ts - lastTick < TICK_MS) return;
    const dt = Math.min(0.5, (ts - lastTick) / 1000);
    lastTick = ts;
    tick(ts, dt);
  }

  function tick(ts, dt) {
    readFreq();

    // loudest overall reading, A- and C-weighted with trims, without offset
    let total = 0;
    let totalC = 0;
    for (let k = 1; k < binCount; k++) {
      const p = Math.pow(10, freqData[k] * 0.1);
      total += p * binGain[k];
      if (binGainC) totalC += p * binGainC[k];
    }
    const inst = total > 1e-14 ? 10 * Math.log10(total) + FFT_TRIM_DB : -140;
    const instC = totalC > 1e-14 ? 10 * Math.log10(totalC) + FFT_TRIM_DB : -140;

    // the analyser can return an empty buffer for the first moment after start; wait for real data
    if (inst <= -139 && !smoothInit) return;

    // octave band energy
    for (let b = 0; b < BAND_COUNT; b++) {
      let e = 0;
      for (let k = bandStart[b]; k <= bandEnd[b]; k++) e += Math.pow(10, freqData[k] * 0.1) * binGain[k];
      bandEnergy[b] = e;
      const lv = e > 1e-14 ? 10 * Math.log10(e) + FFT_TRIM_DB : -140;
      bandInstant[b] = lv;
      if (!bandsInit) {
        bandSmooth[b] = lv;
      } else {
        const tau = lv > bandSmooth[b] ? 0.18 : 0.55;
        bandSmooth[b] += (lv - bandSmooth[b]) * (1 - Math.exp(-dt / tau));
      }
    }
    bandsInit = true;

    if (dt <= 0) return;

    // smooth the numbers: quick to rise, slow to fall, so they stay readable
    if (!smoothInit) {
      smooth = inst;
      smoothC = instC;
      smoothInit = true;
      smoothCInit = true;
    } else {
      const tau = inst > smooth ? 0.12 : 0.7;
      smooth += (inst - smooth) * (1 - Math.exp(-dt / tau));
      const tauC = instC > smoothC ? 0.12 : 0.7;
      smoothC += (instC - smoothC) * (1 - Math.exp(-dt / tauC));
    }

    // live stats: energy average (Leq-style), peak, quietest sustained level
    const energy = Math.pow(10, smooth * 0.1);
    const energyC = Math.pow(10, smoothC * 0.1);
    const lowAlpha = 1 - Math.exp(-dt / 1.5);
    stats.sum += energy * dt;
    stats.csum += energyC * dt;
    stats.n += dt;
    if (inst > stats.peak) stats.peak = inst;
    if (instC > stats.cpeak) stats.cpeak = instC;
    if (stats.n >= LOW_WARMUP) {
      // Low starts tracking after the warm-up, so mic start-up silence is ignored
      if (stats.lowTrack === null) stats.lowTrack = smooth;
      stats.lowTrack += (smooth - stats.lowTrack) * lowAlpha;
      if (stats.lowTrack < stats.low) stats.low = stats.lowTrack;
      if (stats.clowTrack === null) stats.clowTrack = smoothC;
      stats.clowTrack += (smoothC - stats.clowTrack) * lowAlpha;
      if (stats.clowTrack < stats.clow) stats.clow = stats.clowTrack;
    }

    // session stats go to the current section only; totals are the sum of all sections
    if (session.active) {
      const sec = session.sections[session.sections.length - 1];
      sec.sum += energy * dt;
      sec.csum += energyC * dt;
      sec.n += dt;
      if (inst > sec.peak) sec.peak = inst;
      if (instC > sec.cpeak) sec.cpeak = instC;
      if (sec.n >= LOW_WARMUP) {
        if (sec.lowTrack === null) sec.lowTrack = smooth;
        sec.lowTrack += (smooth - sec.lowTrack) * lowAlpha;
        if (sec.lowTrack < sec.low) sec.low = sec.lowTrack;
        if (sec.clowTrack === null) sec.clowTrack = smoothC;
        sec.clowTrack += (smoothC - sec.clowTrack) * lowAlpha;
        if (sec.clowTrack < sec.clow) sec.clow = sec.clowTrack;
      }
      for (let b = 0; b < BAND_COUNT; b++) sec.bandSum[b] += bandEnergy[b] * dt;
    }

    // room tone capture
    if (tone) {
      tone.sum += energy * dt;
      tone.n += dt;
      if (tone.n >= TONE_SECONDS) finishTone();
    }

    checkFeedback(ts);
    checkLevelZone(smooth + settings.offset);

    // history point once per second
    const now = Date.now();
    if (now - lastSample >= SAMPLE_MS) {
      lastSample = now;
      const t = (now - stats.wallStart) / 1000;
      history.push({ t: t, v: smooth });
      if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
      if (session.active) {
        const ts2 = (now - session.startWall) / 1000;
        session.series.push([round1(ts2), round1(smooth)]);
        if (session.series.length > MAX_HISTORY) session.series.splice(0, session.series.length - MAX_HISTORY);
      }
      drawGraph();
    }

    if (ts - lastUi >= UI_MS) {
      lastUi = ts;
      renderUi();
    }
  }

  /* ---------- feedback spotter ---------- */

  function peakFreqInBand(b) {
    let bestK = bandStart[b];
    let bestV = -Infinity;
    for (let k = bandStart[b]; k <= bandEnd[b]; k++) {
      if (freqData[k] > bestV) { bestV = freqData[k]; bestK = k; }
    }
    const f = bestK * binHz;
    if (f < 200) return Math.max(20, Math.round(f / 5) * 5);
    if (1000 > f) return Math.round(f / 10) * 10;
    return Math.round(f / 50) * 50;
  }

  function checkFeedback(now) {
    let cand = -1;
    for (let b = 0; b < BAND_COUNT; b++) {
      const v = bandSmooth[b];
      const left = b > 0 ? bandSmooth[b - 1] : -200;
      const right = b < BAND_COUNT - 1 ? bandSmooth[b + 1] : -200;
      const near = Math.max(left, right);
      // well above both neighbors, and carrying most of the room energy
      if (v - near >= FEEDBACK_RISE_DB && v > smooth - 12) { cand = b; break; }
    }

    if (cand !== -1) {
      fb.lastCand = now;
      if (fb.cand !== cand) {
        fb.cand = cand;
        fb.since = now;
      }
      if (now - fb.since >= FEEDBACK_HOLD_MS) {
        fb.alert = true;
        fb.alertBand = cand;
        fb.freq = peakFreqInBand(cand);
      } else if (fb.alert && fb.alertBand !== cand) {
        fb.alert = false;
        fb.alertBand = -1;
      }
    } else {
      fb.cand = -1;
      if (fb.alert && now - fb.lastCand > 450) {
        fb.alert = false;
        fb.alertBand = -1;
      }
    }
  }

  function renderFeedback() {
    const group = fb.alert && fb.alertBand >= 0 ? BANDS[fb.alertBand] : null;
    const title = group
      ? "Possible feedback near " + fb.freq + " Hz"
      : "No feedback";
    const text = group
      ? "The " + group.label + " Hz band is far above its neighbors."
      : "";

    if (feedbackCard.classList.contains("is-alert") !== !!group) {
      feedbackCard.classList.toggle("is-alert", !!group);
    }
    if (ui.fbText !== title + "|" + text) {
      ui.fbText = title + "|" + text;
      feedbackTitle.textContent = title;
      feedbackText.textContent = text;
      if (group) liveStatus.textContent = title + ".";
    }
  }

  /* ---------- level colors ---------- */

  /* yellow below ZONE_LOW, green from ZONE_LOW to ZONE_HIGH, red above ZONE_HIGH */
  function levelZone(shown) {
    if (shown === null) return "";
    if (shown < ZONE_LOW) return "low";
    if (shown <= ZONE_HIGH) return "mid";
    return "high";
  }

  function checkLevelZone(shown) {
    const zone = levelZone(shown);
    if (zone === ui.zone) return;
    ui.zone = zone;
    levelNum.classList.toggle("is-low", zone === "low");
    levelNum.classList.toggle("is-mid", zone === "mid");
    levelNum.classList.toggle("is-high", zone === "high");
  }
