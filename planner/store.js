/* Will's Planner — data layer.
   All planner data stays in this browser (localStorage). Nothing leaves the device.

   Saved state shape:
   {
     version: 1,
     events:  [{ id, title, date: 'YYYY-MM-DD', time: 'HH:MM' | '', note, area, source }],
     worship: [{ id, date, title, songs: [{ id, text, done }], prep: [{ id, text, done }] }],
     home:    [{ id, group: 'house' | 'tundra' | 'odyssey', title, meta, due }],
     family:  [{ id, title, type, date }],
     tasks:   [{ id, text, due, done }],
     habits:  { log: { 'YYYY-MM-DD': { water, sleep, workout, win, winText } } }
   }
*/
window.PlannerStore = (function (global) {
  'use strict';

  var KEY = 'wvPlanner.v1';
  var DAY = 86400000;

  /* ---------- small helpers ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayISO() { return iso(new Date()); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function addDaysISO(s, n) { return iso(addDays(parseISO(s), n)); }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function isTime(s) { return typeof s === 'string' && /^\d{2}:\d{2}$/.test(s); }
  function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max || 300) : ''; }
  function clampDate(v) { return isDate(v) ? v : todayISO(); }
  function nextSunday(fromISO, inclusive) {
    var d = parseISO(fromISO);
    var add = (7 - d.getDay()) % 7;
    if (add === 0 && !inclusive) add = 7;
    return addDaysISO(iso(d), add);
  }

  /* ---------- fixed vocabularies ---------- */
  var AREAS = [
    { id: 'worship', label: 'Worship', color: '#024d71' },
    { id: 'family', label: 'Family', color: '#c87137' },
    { id: 'home', label: 'Home', color: '#4d7d68' },
    { id: 'personal', label: 'Personal', color: '#06a7e0' }
  ];
  var FAMILY_TYPES = [
    { id: 'school', label: 'School', color: '#4d7d68' },
    { id: 'playdate', label: 'Playdate', color: '#06a7e0' },
    { id: 'birthday', label: 'Birthday', color: '#c87137' },
    { id: 'datenight', label: 'Date night', color: '#b85663' },
    { id: 'family', label: 'Family', color: '#024d71' }
  ];
  var HOME_GROUPS = [
    { id: 'house', label: 'Around the house' },
    { id: 'tundra', label: '2013 Toyota Tundra' },
    { id: 'odyssey', label: '2012 Honda Odyssey' }
  ];
  var HABITS = [
    { id: 'water', label: 'Water', meta: '8 glasses', color: '#06a7e0' },
    { id: 'sleep', label: 'Sleep', meta: '7+ hours', color: '#024d71' },
    { id: 'workout', label: 'Workout', meta: 'Move 30 min', color: '#4d7d68' },
    { id: 'win', label: 'Daily win', meta: 'One good thing', color: '#c87137' }
  ];

  function areaDef(id) { return AREAS.filter(function (a) { return a.id === id; })[0] || AREAS[3]; }
  function familyType(id) { return FAMILY_TYPES.filter(function (t) { return t.id === id; })[0] || FAMILY_TYPES[4]; }

  /* ---------- seed data (relative to the first day the page opens) ---------- */
  function check(text, done) { return { id: uid('i'), text: text, done: !!done }; }

  function seed() {
    var t = todayISO();
    var td = parseISO(t);
    var sun1 = nextSunday(t, false);
    var sun2 = addDaysISO(sun1, 7);
    var sun3 = addDaysISO(sun1, 14);
    var mondayAdd = (8 - td.getDay()) % 7 || 7;
    var mon = addDaysISO(t, mondayAdd);

    function ev(title, date, time, note, area) {
      return { id: uid('ev'), title: title, date: date, time: time || '', note: note || '', area: area || 'personal', source: 'local' };
    }

    var events = [
      ev('Lunch with Kala', t, '12:00', '', 'family'),
      ev('Midweek worship rehearsal', t, '18:30', 'Greer campus · run the Sunday set twice', 'worship'),
      ev('Oil change — Tundra', addDaysISO(t, 1), '09:00', '5,000-mile service · drop off by 9', 'home'),
      ev('Playdate at the park', addDaysISO(t, 3), '10:00', 'Pack snacks and sunscreen', 'family'),
      ev('Sunday worship · Greer', sun1, '09:00', 'Call time 7:45 AM · two services', 'worship'),
      ev('Date night with Kala', addDaysISO(t, 9), '18:30', 'Kala picked the place', 'family'),
      ev('Sunday worship · Greer', sun2, '09:00', 'Call time 7:45 AM · two services', 'worship'),
      ev('HVAC filter change', addDaysISO(t, 12), '', '20 x 25 x 1 · check the size on the old filter', 'home')
    ];

    var worship = [
      {
        id: uid('sun'), date: sun1, title: 'New Year, Same Grace',
        songs: [check('Great Are You Lord', true), check('Goodness of God', true), check('Living Hope', false)],
        prep: [check('Send the plan to the team', true), check('Confirm drummer and vocalists', true), check('Print chord charts', false), check('Lock keys and transitions', false)]
      },
      {
        id: uid('sun'), date: sun2, title: 'Arise, Shine',
        songs: [check('Raise a Hallelujah', true), check('King of Kings', false), check('Build My Life', false)],
        prep: [check('Send the plan to the team', false), check('Confirm drummer and vocalists', false), check('Print chord charts', false)]
      },
      {
        id: uid('sun'), date: sun3, title: 'The Lord Is My Shepherd',
        songs: [check('Way Maker', false), check('Holy Spirit', false), check('Tremble', false)],
        prep: [check('Choose the set', true), check('Send the plan to the team', false), check('Print chord charts', false)]
      }
    ];

    var home = [
      { id: uid('hm'), group: 'house', title: 'Test CO alarms', meta: 'Every 6 months', due: addDaysISO(t, 5) },
      { id: uid('hm'), group: 'house', title: 'Change HVAC filter', meta: 'Every 3 months', due: addDaysISO(t, 12) },
      { id: uid('hm'), group: 'house', title: 'Replace smoke alarm batteries', meta: 'Every year', due: addDaysISO(t, 25) },
      { id: uid('hm'), group: 'house', title: 'Dust light fixtures', meta: 'Twice a year', due: addDaysISO(t, 40) },
      { id: uid('hm'), group: 'house', title: 'Dump standing water', meta: 'Monthly in warm months', due: addDaysISO(t, 3) },
      { id: uid('hm'), group: 'house', title: 'Paint touch-up', meta: 'Every 2 years', due: addDaysISO(t, 320) },
      { id: uid('hm'), group: 'tundra', title: 'Oil change and filter', meta: 'Every 5,000 mi or 6 months', due: addDaysISO(t, 1) },
      { id: uid('hm'), group: 'odyssey', title: 'Oil change and filter', meta: 'Every 5,000 mi or 6 months', due: addDaysISO(t, 44) }
    ];

    var family = [
      { id: uid('fm'), title: 'Playdate at the park', type: 'playdate', date: addDaysISO(t, 3) },
      { id: uid('fm'), title: 'School resumes', type: 'school', date: mon },
      { id: uid('fm'), title: 'Early release day', type: 'school', date: addDaysISO(t, 7) },
      { id: uid('fm'), title: 'Date night with Kala', type: 'datenight', date: addDaysISO(t, 9) },
      { id: uid('fm'), title: 'Birthday party — school friend', type: 'birthday', date: addDaysISO(t, 16) }
    ];

    var tasks = [
      { id: uid('tk'), text: 'Call the shop about the Tundra', due: t, done: false },
      { id: uid('tk'), text: 'Send the January worship plan to the team', due: addDaysISO(t, 1), done: false },
      { id: uid('tk'), text: 'Return library books', due: addDaysISO(t, 2), done: false },
      { id: uid('tk'), text: 'Order HVAC filters (20 x 25 x 1)', due: addDaysISO(t, 4), done: false }
    ];

    var log = {};
    function day() { return { water: false, sleep: false, workout: false, win: false, winText: '' }; }
    function setDay(offset, patch) { log[addDaysISO(t, offset)] = Object.assign(day(), patch); }
    setDay(-6, { water: true });
    setDay(-5, { water: true, sleep: true });
    setDay(-4, { water: true, sleep: true, workout: true });
    setDay(-3, { water: true, sleep: true, workout: false });
    setDay(-2, { water: true, sleep: true, workout: true, win: true, winText: 'Took the kids for a walk after dinner.' });
    setDay(-1, { water: true, sleep: true, workout: true, win: true, winText: 'Fixed the squeaky back door before anyone asked.' });

    return { version: 1, events: events, worship: worship, home: home, family: family, tasks: tasks, habits: { log: log } };
  }

  /* ---------- normalize saved data so old or odd data cannot break the page ---------- */
  function normEvent(e, i) {
    if (!e || typeof e !== 'object') return null;
    return {
      id: str(e.id, 60) || ('ev-' + i + '-' + uid()),
      title: str(e.title, 90) || 'Untitled event',
      date: clampDate(e.date),
      time: isTime(e.time) ? e.time.slice(0, 5) : '',
      note: str(e.note, 240),
      area: areaDef(e.area).id,
      source: str(e.source, 20) || 'local'
    };
  }
  function normChecks(list) {
    return Array.isArray(list) ? list.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) {
      return { id: str(x.id, 60) || uid('i'), text: str(x.text, 120), done: !!x.done };
    }) : [];
  }
  function normState(raw) {
    if (!raw || typeof raw !== 'object') return seed();
    var out = { version: 1 };
    out.events = Array.isArray(raw.events) ? raw.events.map(normEvent).filter(Boolean) : [];
    out.worship = Array.isArray(raw.worship) ? raw.worship.filter(function (w) { return w && typeof w === 'object'; }).map(function (w) {
      return { id: str(w.id, 60) || uid('sun'), date: clampDate(w.date), title: str(w.title, 90), songs: normChecks(w.songs), prep: normChecks(w.prep) };
    }) : [];
    out.home = Array.isArray(raw.home) ? raw.home.filter(function (h) { return h && typeof h === 'object'; }).map(function (h) {
      var g = HOME_GROUPS.filter(function (x) { return x.id === h.group; })[0] ? h.group : 'house';
      return { id: str(h.id, 60) || uid('hm'), group: g, title: str(h.title, 90), meta: str(h.meta, 70), due: isDate(h.due) ? h.due : '' };
    }) : [];
    out.family = Array.isArray(raw.family) ? raw.family.filter(function (f) { return f && typeof f === 'object'; }).map(function (f) {
      return { id: str(f.id, 60) || uid('fm'), title: str(f.title, 90), type: familyType(f.type).id, date: clampDate(f.date) };
    }) : [];
    out.tasks = Array.isArray(raw.tasks) ? raw.tasks.filter(function (t) { return t && typeof t === 'object'; }).map(function (t) {
      return { id: str(t.id, 60) || uid('tk'), text: str(t.text, 120), due: isDate(t.due) ? t.due : '', done: !!t.done };
    }) : [];
    out.habits = { log: {} };
    var srcLog = raw.habits && typeof raw.habits === 'object' && raw.habits.log && typeof raw.habits.log === 'object' ? raw.habits.log : {};
    Object.keys(srcLog).forEach(function (d) {
      if (!isDate(d)) return;
      var e = srcLog[d] || {};
      var entry = { water: !!e.water, sleep: !!e.sleep, workout: !!e.workout, win: !!e.win, winText: str(e.winText, 140) };
      if (entry.water || entry.sleep || entry.workout || entry.win || entry.winText) out.habits.log[d] = entry;
    });
    return out;
  }

  /* ---------- load + save ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return seed();
      return normState(JSON.parse(raw));
    } catch (e) {
      return seed();
    }
  }

  var state = load();
  var listeners = [];
  var saveFailed = false;

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      saveFailed = false;
    } catch (e) {
      saveFailed = true;
    }
    listeners.forEach(function (fn) { try { fn(state); } catch (e) { /* ignore */ } });
  }
  function subscribe(fn) { if (typeof fn === 'function') listeners.push(fn); }

  /* Persist the first-run seed right away so it survives a reload. */
  save();

  /* ---------- calendar event layer ----------
     The page reads events only through events.list(). Local events live in
     state.events with source: 'local'. A live feed (for example Google Calendar)
     can be added later: call registerSource('google', loader), where loader
     returns events in the same shape with source: 'google'. External events are
     read-only and are never written back to localStorage. No sign-in code here. */
  var sources = [];
  var external = [];

  function registerSource(name, loader) {
    sources.push({ name: name, loader: loader });
  }
  function refreshSources() {
    return Promise.all(sources.map(function (s) {
      return Promise.resolve().then(s.loader).then(function (list) {
        return (Array.isArray(list) ? list : []).map(function (e, i) {
          var n = normEvent(e, i);
          if (n) { n.source = s.name; n.id = s.name + ':' + n.id; }
          return n;
        }).filter(Boolean);
      }).catch(function () { return []; });
    })).then(function (groups) {
      external = [].concat.apply([], groups);
      return external;
    });
  }

  function allEvents() { return state.events.concat(external); }

  function byDateTime(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    var at = a.time || '99:99', bt = b.time || '99:99';
    if (at !== bt) return at < bt ? -1 : 1;
    return a.title.localeCompare(b.title);
  }

  var events = {
    list: function (date) {
      var all = allEvents().slice();
      if (date) all = all.filter(function (e) { return e.date === date; });
      return all.sort(byDateTime);
    },
    byId: function (id) { return allEvents().filter(function (e) { return e.id === id; })[0] || null; },
    add: function (data) {
      var e = normEvent(Object.assign({ source: 'local' }, data), state.events.length);
      e.id = uid('ev');
      e.source = 'local';
      state.events.push(e);
      save();
      return e;
    },
    update: function (id, patch) {
      var e = state.events.filter(function (x) { return x.id === id; })[0];
      if (!e) return null;
      var next = normEvent(Object.assign({}, e, patch, { source: 'local' }), 0);
      next.id = e.id;
      Object.assign(e, next);
      save();
      return e;
    },
    remove: function (id) {
      state.events = state.events.filter(function (x) { return x.id !== id; });
      save();
    }
  };

  return {
    KEY: KEY,
    util: {
      pad: pad, iso: iso, parseISO: parseISO, todayISO: todayISO, addDays: addDays, addDaysISO: addDaysISO,
      isDate: isDate, uid: uid, nextSunday: nextSunday
    },
    AREAS: AREAS,
    FAMILY_TYPES: FAMILY_TYPES,
    HOME_GROUPS: HOME_GROUPS,
    HABITS: HABITS,
    areaDef: areaDef,
    familyType: familyType,
    getState: function () { return state; },
    save: save,
    subscribe: subscribe,
    didSaveFail: function () { return saveFailed; },
    events: events,
    registerSource: registerSource,
    refreshSources: refreshSources
  };
})(window);
