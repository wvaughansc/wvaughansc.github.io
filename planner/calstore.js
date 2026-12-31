/* Will's Planner — calendars and editable layout layer. Loaded right after store.js.
   Adds S.calendars, S.layout and S.calById, and wraps the event layer so events of
   hidden calendars stay off the page and new events get a calendar. Calendar and
   layout data sit in the shared doc, so they sync when sync is on. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  var PC = window.PlannerCal;

  function $state() { return S.getState(); }
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max || 300) : ''; }
  function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function list() {
    return $state().calendars.slice().sort(function (a, b) { return a.order === b.order ? (a.at - b.at) : a.order - b.order; });
  }
  function byId(id) { return $state().calendars.filter(function (c) { return c.id === id; })[0] || null; }
  function lState() { return $state().layout[0]; }
  /* True when events in this calendar should show on the page. */
  function calOn(cal) {
    if (cal === 'google') return !lState().googleOff;
    var c = byId(cal);
    return !c || !c.hidden;
  }

  /* First run: seed() has no calendars or layout yet. Add them and tag the seed events. */
  (function ensure() {
    var st = $state();
    var changed = false;
    if (!Array.isArray(st.calendars) || !st.calendars.length) { st.calendars = PC.defaultCalendars(); changed = true; }
    if (!Array.isArray(st.layout) || !st.layout.length) { st.layout = [PC.defaultLayout()]; changed = true; }
    st.events.forEach(function (e) {
      if (!e.cal || !byId(e.cal)) { e.cal = PC.fallback(st.calendars, e); changed = true; }
    });
    if (changed) S.save();
  })();

  S.CAL_PALETTE = PC.PALETTE;
  S.SECTIONS = PC.SECTIONS;
  S.calById = byId;

  S.calendars = {
    list: list,
    byId: byId,
    add: function (name, color) {
      var n = str(name, 40).replace(/\s+/g, ' ').trim();
      if (!n) return null;
      var cals = $state().calendars;
      var maxOrd = -1;
      cals.forEach(function (c) { if (c.order > maxOrd) maxOrd = c.order; });
      var c = {
        id: uid('cal'), name: n,
        color: PC.PALETTE.indexOf(color) !== -1 ? color : PC.PALETTE[cals.length % PC.PALETTE.length],
        order: maxOrd + 1, hidden: false, demo: false, at: 0
      };
      cals.push(c);
      S.save();
      return c;
    },
    setHidden: function (id, hidden) {
      var c = byId(id);
      if (!c) return false;
      c.hidden = !!hidden;
      S.save();
      return true;
    },
    /* Removing a calendar removes its events from this planner. */
    remove: function (id) {
      var st = $state();
      var c = byId(id);
      if (!c || st.calendars.length <= 1) return false;
      st.calendars = st.calendars.filter(function (x) { return x.id !== id; });
      st.events = st.events.filter(function (e) { return e.cal !== id; });
      S.save();
      return true;
    },
    count: function (id) { return $state().events.filter(function (e) { return e.cal === id; }).length; }
  };

  S.layout = {
    get: function () {
      var l = lState();
      return { order: l.order.slice(), hidden: l.hidden.slice(), googleOff: !!l.googleOff };
    },
    isHidden: function (id) { return lState().hidden.indexOf(id) !== -1; },
    /* dir: -1 moves a section one step up, +1 one step down (among the visible ones). */
    move: function (id, dir) {
      var l = lState();
      var vis = l.order.filter(function (x) { return l.hidden.indexOf(x) === -1; });
      var i = vis.indexOf(id);
      if (i === -1) return false;
      var j = i + (dir < 0 ? -1 : 1);
      if (j < 0 || j >= vis.length) return false;
      var a = l.order.indexOf(vis[i]), b = l.order.indexOf(vis[j]);
      l.order[a] = vis[j];
      l.order[b] = vis[i];
      S.save();
      return true;
    },
    hide: function (id) {
      var l = lState();
      if (PC.SECTIONS.indexOf(id) === -1 || l.hidden.indexOf(id) !== -1) return false;
      if (l.order.length - l.hidden.length <= 1) return false;
      l.hidden.push(id);
      S.save();
      return true;
    },
    show: function (id) {
      var l = lState();
      if (l.hidden.indexOf(id) === -1) return false;
      l.hidden = l.hidden.filter(function (x) { return x !== id; });
      S.save();
      return true;
    },
    setGoogleOff: function (off) {
      lState().googleOff = !!off;
      S.save();
      return true;
    },
    /* Put the sections back in the default order and show them all. */
    reset: function () {
      var l = lState();
      l.order = PC.SECTIONS.slice();
      l.hidden = [];
      S.save();
    }
  };

  /* Wrap the event layer: hidden calendars stay off the page; events get a calendar. */
  var ev = S.events;
  var origList = ev.list, origAdd = ev.add, origUpdate = ev.update;
  function evCal(e) { return e.source === 'google' ? 'google' : e.cal; }
  ev.list = function (date) {
    return origList(date).filter(function (e) { return calOn(evCal(e)); });
  };
  ev.allCount = function () { return ev.list().length; };
  ev.add = function (data) {
    var src = Object.assign({}, data || {});
    if (!byId(src.cal)) src.cal = (list()[0] || {}).id || '';
    return origAdd(src);
  };
  ev.update = function (id, patch) {
    var cur = ev.byId(id);
    if (patch && cur && !byId(patch.cal)) {
      patch = Object.assign({}, patch);
      delete patch.cal;
    }
    return origUpdate(id, patch);
  };
})();
