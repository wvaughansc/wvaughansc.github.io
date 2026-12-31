/* Will's Planner — calendar + layout defaults and rules. Loaded before store.js.
   Google Calendar is a read-only feed with the fixed id 'google'. It can be
   hidden but not removed. calstore.js adds the page API after store.js loads. */
window.PlannerCal = (function () {
  'use strict';

  var PALETTE = ['#e58a7a', '#e69a63', '#d9b56b', '#8fc7a6', '#5cc08b', '#7ad6a6', '#7fb5d8', '#b79ae8'];
  var SECTIONS = ['calendar', 'worship', 'home', 'family', 'tasks', 'habits', 'budget', 'goals'];

  function defaultCalendars() {
    return [
      { id: 'cal-personal', name: 'Personal', color: '#e58a7a', order: 0, hidden: false, demo: false, at: 0 },
      { id: 'cal-family', name: 'Family', color: '#e69a63', order: 1, hidden: false, demo: false, at: 0 },
      { id: 'cal-worship', name: 'Worship', color: '#5cc08b', order: 2, hidden: false, demo: false, at: 0 },
      { id: 'cal-home', name: 'Home', color: '#d9b56b', order: 3, hidden: false, demo: false, at: 0 }
    ];
  }
  function defaultLayout() {
    return { id: 'layout', order: SECTIONS.slice(), hidden: [], googleOff: false, demo: false, at: 0 };
  }

  function str(v, max) { return typeof v === 'string' ? v.slice(0, max || 300) : ''; }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

  function normCal(src) {
    var out = [], seen = {};
    (Array.isArray(src) ? src : []).forEach(function (c, i) {
      if (!c || typeof c !== 'object') return;
      var id = str(c.id, 60);
      if (!id || seen[id]) return;
      seen[id] = 1;
      var col = /^#[0-9a-fA-F]{6}$/.test(String(c.color || '')) ? String(c.color) : PALETTE[i % PALETTE.length];
      var ord = Number(c.order);
      out.push({
        id: id, name: str(c.name, 40).replace(/\s+/g, ' ').trim() || 'Calendar', color: col,
        order: isFinite(ord) ? ord : i, hidden: c.hidden === true, demo: false, at: num(c.at)
      });
    });
    return out.length ? out : defaultCalendars();
  }
  function normOrder(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : []).forEach(function (id) {
      if (SECTIONS.indexOf(id) !== -1 && out.indexOf(id) === -1) out.push(id);
    });
    SECTIONS.forEach(function (id) { if (out.indexOf(id) === -1) out.push(id); });
    return out;
  }
  function normHidden(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : []).forEach(function (id) {
      if (SECTIONS.indexOf(id) !== -1 && out.indexOf(id) === -1) out.push(id);
    });
    if (out.length >= SECTIONS.length) out = [];
    return out;
  }
  function normLayout(src) {
    if (Array.isArray(src)) src = src.filter(function (x) { return x && typeof x === 'object'; })[0];
    var l = src && typeof src === 'object' ? src : {};
    return { id: 'layout', order: normOrder(l.order), hidden: normHidden(l.hidden), googleOff: l.googleOff === true, demo: false, at: num(l.at) };
  }
  function has(cals, id) { return cals.some(function (c) { return c.id === id; }); }
  /* Events saved before calendars existed keep their area as a calendar. */
  function fallback(cals, e) {
    var want = 'cal-' + (e && e.area);
    return has(cals, want) ? want : (cals[0] ? cals[0].id : '');
  }

  return {
    PALETTE: PALETTE, SECTIONS: SECTIONS,
    defaultCalendars: defaultCalendars, defaultLayout: defaultLayout,
    normCal: normCal, normLayout: normLayout, has: has, fallback: fallback
  };
})();
