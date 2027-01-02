/* Will's Planner — header weather for Greer, SC.
   One small conditions icon, the current temperature, and today's high / low.
   Data comes from Open-Meteo (free, no key) straight to the browser. It
   refreshes every 20 minutes, and fails quietly: the last good reading stays
   or the chip shows a muted dash when the device is offline. */
window.PlannerWeather = (function (global) {
  'use strict';

  var API = 'https://api.open-meteo.com/v1/forecast?latitude=34.9387&longitude=-82.2271' +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min' +
    '&temperature_unit=fahrenheit&timezone=America%2FNew_York&forecast_days=1';
  var CACHE_KEY = 'wvPlanner.weather.v1';
  var REFRESH_MS = 20 * 60 * 1000;
  var WAKE_MS = 10 * 60 * 1000;
  var KEEP_MS = 3 * 3600 * 1000;

  var data = null;       /* { t, hi, lo, code, at } */
  var busy = false;
  var lastTry = 0;
  var timer = null;

  function $id(id) { return document.getElementById(id); }

  function iconKind(code) {
    var c = Number(code);
    if (!isFinite(c)) return 'cloud';
    if (c === 0 || c === 1) return 'sun';
    if (c === 2) return 'partly';
    if (c === 3) return 'cloud';
    if (c === 45 || c === 48) return 'fog';
    if ((c >= 51 && c <= 57) || (c >= 61 && c <= 67)) return 'rain';
    if (c >= 71 && c <= 77) return 'snow';
    if (c >= 80 && c <= 82) return 'rain';
    if (c === 85 || c === 86) return 'snow';
    if (c >= 95) return 'storm';
    return 'cloud';
  }

  function labelOf(code) {
    var c = Number(code);
    if (!isFinite(c)) return 'Cloudy';
    if (c === 0) return 'Clear';
    if (c === 1) return 'Mostly clear';
    if (c === 2) return 'Partly cloudy';
    if (c === 3) return 'Overcast';
    if (c === 45 || c === 48) return 'Fog';
    if (c >= 51 && c <= 57) return 'Drizzle';
    if (c >= 61 && c <= 67) return 'Rain';
    if (c === 71 || c === 73 || c === 75 || c === 77) return 'Snow';
    if (c >= 80 && c <= 82) return 'Rain showers';
    if (c === 85 || c === 86) return 'Snow showers';
    if (c >= 95) return 'Thunderstorm';
    return 'Cloudy';
  }

  var PATHS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>',
    partly: '<circle cx="8" cy="8" r="2.7"/><path d="M8 2.9v1.5M2.9 8h1.5M4.4 4.4l1.1 1.1M11.6 4.4l-1.1 1.1"/><path d="M8.2 18.6h8.1a3.3 3.3 0 0 0 .3-6.6 4.5 4.5 0 0 0-8.5 1.1 2.8 2.8 0 0 0 .1 5.5z"/>',
    cloud: '<path d="M7.1 18.4h9.5a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.6 1.3 3 3 0 0 0-.3 5.9z"/>',
    fog: '<path d="M7.2 15.4h9.3a3.3 3.3 0 0 0 .4-6.6 4.7 4.7 0 0 0-9 1.2 2.8 2.8 0 0 0-.7 5.4z"/><path d="M5.5 18.4h10M8 21h7.4"/>',
    rain: '<path d="M7.1 14.6h9.5a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2 1.2 2.8 2.8 0 0 0-.7 5.6z"/><path d="M8.5 17.2l-.8 2.5M12.3 17.2l-.8 2.5M16.1 17.2l-.8 2.5"/>',
    snow: '<path d="M7.1 14.4h9.5a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2 1.2 2.8 2.8 0 0 0-.7 5.6z"/><path d="M8.3 17.6v2.4M7.1 18.8h2.4M15.7 17.6v2.4M14.5 18.8h2.4M12 19.2v2M11 20.2h2"/>',
    storm: '<path d="M7.1 14.2h9.5a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.2 1.2 2.8 2.8 0 0 0-.7 5.6z"/><path d="M12.6 14.8l-1.9 3.1h2.4l-1.2 3.2"/>'
  };

  function svg(kind) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (PATHS[kind] || PATHS.cloud) + '</svg>';
  }

  function render() {
    var el = $id('wx');
    if (!el) return;
    var now = Date.now();
    var good = !!(data && isFinite(data.t) && isFinite(data.hi) && isFinite(data.lo));
    if (good && data.at && now - data.at > KEEP_MS) good = false;
    if (!good) {
      el.className = 'wx is-fallback';
      el.setAttribute('aria-label', 'Weather in Greer is not available right now');
      el.innerHTML = '<span class="wx__iconwrap">' + svg('cloud') + '</span><span class="wx__temp">\u2014</span>';
      return;
    }
    var stale = !!(data.at && now - data.at > REFRESH_MS * 1.5);
    var label = labelOf(data.code);
    el.className = 'wx' + (stale ? ' is-stale' : '');
    el.setAttribute('aria-label', 'Weather in Greer: ' + label + ', ' + data.t + ' degrees, high ' + data.hi + ', low ' + data.lo);
    el.innerHTML = '<span class="wx__iconwrap">' + svg(iconKind(data.code)) + '</span>' +
      '<span class="wx__temp">' + Math.round(data.t) + '\u00b0</span>' +
      '<span class="wx__hl"><span>H ' + Math.round(data.hi) + '\u00b0</span><span>L ' + Math.round(data.lo) + '\u00b0</span></span>';
  }

  function loadCache() {
    try {
      var raw = global.localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      if (isFinite(obj.t) && isFinite(obj.hi) && isFinite(obj.lo)) {
        data = { t: Number(obj.t), hi: Number(obj.hi), lo: Number(obj.lo), code: Number(obj.code), at: Number(obj.at) || 0 };
      }
    } catch (e) { /* ignore */ }
  }

  function load(force) {
    if (busy) return;
    var now = Date.now();
    if (!force && now - lastTry < 60000) return;
    if (global.navigator && global.navigator.onLine === false) { render(); return; }
    if (typeof global.fetch !== 'function') { render(); return; }
    lastTry = now;
    busy = true;
    var ctrl = (typeof global.AbortController === 'function') ? new global.AbortController() : null;
    var abortTimer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 9000) : null;
    global.fetch(API, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }).then(function (res) {
      if (!res.ok) throw new Error('weather ' + res.status);
      return res.json();
    }).then(function (j) {
      busy = false;
      if (abortTimer) clearTimeout(abortTimer);
      var cur = j && j.current ? Number(j.current.temperature_2m) : NaN;
      var code = j && j.current ? Number(j.current.weather_code) : NaN;
      var hi = j && j.daily && Array.isArray(j.daily.temperature_2m_max) ? Number(j.daily.temperature_2m_max[0]) : NaN;
      var lo = j && j.daily && Array.isArray(j.daily.temperature_2m_min) ? Number(j.daily.temperature_2m_min[0]) : NaN;
      if (!isFinite(cur) || !isFinite(hi) || !isFinite(lo)) throw new Error('weather data');
      data = { t: Math.round(cur), hi: Math.round(hi), lo: Math.round(lo), code: isFinite(code) ? code : 3, at: Date.now() };
      try { global.localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
      try { global.dispatchEvent(new CustomEvent('planner:weather')); } catch (e) { /* ignore */ }
      render();
    }).catch(function () {
      busy = false;
      if (abortTimer) clearTimeout(abortTimer);
      render();
    });
  }

  function start() {
    loadCache();
    render();
    load(true);
    timer = setInterval(function () { load(false); }, REFRESH_MS);
    if (global.addEventListener) {
      global.addEventListener('online', function () { load(true); });
      global.addEventListener('offline', function () { render(); });
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && Date.now() - lastTry > WAKE_MS) load(false);
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  /* Current reading for the Today report, or null when there is no fresh data. */
  function current() {
    var now = Date.now();
    if (!data || !isFinite(data.t) || !isFinite(data.hi) || !isFinite(data.lo)) return null;
    if (data.at && now - data.at > KEEP_MS) return null;
    var kind = iconKind(data.code);
    return { t: data.t, hi: data.hi, lo: data.lo, code: data.code, kind: kind, label: labelOf(data.code), icon: svg(kind), at: data.at || 0 };
  }

  return { refresh: function () { load(true); }, render: render, current: current };
})(window);
