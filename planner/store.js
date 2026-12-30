/* Will's Planner — data layer.
   Planner data (events you add, Sundays, house, family, tasks, goals, habits) is saved in
   this browser (localStorage). When you turn on sync, the same data is kept in a small
   Supabase store, and every device with the sync code shares it.
   Live feeds (Google Calendar, Notion tasks, Planning Center plans) arrive through a
   read-only Supabase function and are cached here, so the page still works offline.

   Saved state shape:
   {
     version: 2,
     events:  [{ id, title, date: 'YYYY-MM-DD', time: 'HH:MM' | '', note, area, source, demo, at }],
     worship: [{ id, date, title, songs: [{ id, text, done }], prep: [{ id, text, done }], demo, at }],
     home:    [{ id, group: 'house' | 'tundra' | 'odyssey', title, meta, due, demo, at }],
     family:  [{ id, title, type, date, demo, at }],
     tasks:   [{ id, text, due, done, demo, at }],
     goals:   [{ id, text, done, at }],
     budget:  [{ id: 'b-<cat>', cat, limit, at }],   // monthly limits per budget category
     txcat:   [{ id: <transaction_id>, cat, at }],    // bank transaction category overrides
     habits:  { log: { 'YYYY-MM-DD': { water, sleep, workout, win, winText, demo, at } } },
     del:     { events|worship|home|family|tasks|goals|budget|txcat: { [id]: deletedAtMs } }
   }
   "at" is the time the item last changed. Deletions are kept for a few weeks so a deleted
   item does not come back from another device. */
window.PlannerStore = (function (global) {
  'use strict';

  var KEY = 'wvPlanner.v1';
  var FEED_CACHE_KEY = 'wvPlanner.feed.v1';
  var SYNC_KEY = 'wvPlanner.sync.v1';
  var DAY = 86400000;
  var TOMB_KEEP = 21 * DAY;
  var COLLS = ['events', 'worship', 'home', 'family', 'tasks', 'goals', 'budget', 'txcat'];

  /* ---------- live feed + sync endpoint (public read-only function, not a secret) ---------- */
  var RPC_BASE = 'https://kbxpguoqmksmeegyazzy.supabase.co/rest/v1/rpc/';
  var FEED = {
    url: RPC_BASE + 'planner_feed_read',
    anon: 'sb_publishable_fo5chxqgCQiBN1nZYuQhlQ__2EO2YLb',
    key: '8f0d2319ad94e6ed5c28dfe919e96e83'
  };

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
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function nextSunday(fromISO, inclusive) {
    var d = parseISO(fromISO);
    var add = (7 - d.getDay()) % 7;
    if (add === 0 && !inclusive) add = 7;
    return addDaysISO(iso(d), add);
  }

  /* ---------- fixed vocabularies (deep green + warm earth accents) ---------- */
  var AREAS = [
    { id: 'worship', label: 'Worship', color: '#5cc08b' },
    { id: 'family', label: 'Family', color: '#e69a63' },
    { id: 'home', label: 'Home', color: '#d9b56b' },
    { id: 'personal', label: 'Personal', color: '#e58a7a' }
  ];
  var FAMILY_TYPES = [
    { id: 'school', label: 'School', color: '#d9b56b' },
    { id: 'playdate', label: 'Playdate', color: '#5cc08b' },
    { id: 'birthday', label: 'Birthday', color: '#e69a63' },
    { id: 'datenight', label: 'Date night', color: '#e58a7a' },
    { id: 'family', label: 'Family', color: '#8fc7a6' }
  ];
  var HOME_GROUPS = [
    { id: 'house', label: 'Around the house' },
    { id: 'tundra', label: '2013 Toyota Tundra' },
    { id: 'odyssey', label: '2012 Honda Odyssey' }
  ];
  var HABITS = [
    { id: 'water', label: 'Water', meta: '8 glasses', color: '#5cc08b' },
    { id: 'sleep', label: 'Sleep', meta: '7+ hours', color: '#d9b56b' },
    { id: 'workout', label: 'Workout', meta: 'Move 30 min', color: '#e69a63' },
    { id: 'win', label: 'Daily win', meta: 'One good thing', color: '#e58a7a' }
  ];
  /* Budget categories. Bank transactions are sorted into these by Plaid's category,
     and Will can change any transaction by hand. */
  var BUDGET_CATS = [
    { id: 'groceries', label: 'Groceries' },
    { id: 'dining', label: 'Dining out' },
    { id: 'transport', label: 'Car & transport' },
    { id: 'bills', label: 'Housing & bills' },
    { id: 'shopping', label: 'Shopping' },
    { id: 'fun', label: 'Fun & travel' },
    { id: 'home', label: 'Home & yard' },
    { id: 'family', label: 'Kids & family' },
    { id: 'health', label: 'Health' },
    { id: 'giving', label: 'Giving & taxes' },
    { id: 'other', label: 'Everything else' }
  ];
  function budgetRows() {
    return BUDGET_CATS.map(function (c) { return { id: 'b-' + c.id, cat: c.id, limit: 0, demo: false, at: 0 }; });
  }

  function areaDef(id) { return AREAS.filter(function (a) { return a.id === id; })[0] || AREAS[3]; }
  function familyType(id) { return FAMILY_TYPES.filter(function (t) { return t.id === id; })[0] || FAMILY_TYPES[4]; }

  /* ---------- seed data (examples, relative to the first day the page opens) ----------
     Demo items carry demo: true. When a live feed has real data for a section
     (Google Calendar for events, Notion for tasks, Planning Center for Sundays),
     the demo items are hidden but kept, so the page still has content if a feed fails.
     Turning on sync removes the demo items; from then on the shared copy is the truth. */
  function check(text, done) { return { id: uid('i'), text: text, done: !!done }; }

  var SEED_EVENT_TITLES = ['Lunch with Kala', 'Midweek worship rehearsal', 'Oil change \u2014 Tundra', 'Playdate at the park', 'Sunday worship \u00b7 Greer', 'Date night with Kala', 'HVAC filter change'];
  var SEED_TASK_TITLES = ['Call the shop about the Tundra', 'Send the January worship plan to the team', 'Return library books', 'Order HVAC filters (20 x 25 x 1)'];
  var SEED_WORSHIP_TITLES = ['New Year, Same Grace', 'Arise, Shine', 'The Lord Is My Shepherd'];

  function seed() {
    var t = todayISO();
    var td = parseISO(t);
    var sun1 = nextSunday(t, false);
    var sun2 = addDaysISO(sun1, 7);
    var sun3 = addDaysISO(sun1, 14);
    var mondayAdd = (8 - td.getDay()) % 7 || 7;
    var mon = addDaysISO(t, mondayAdd);

    function ev(title, date, time, note, area) {
      return { id: uid('ev'), title: title, date: date, time: time || '', note: note || '', area: area || 'personal', source: 'local', demo: true, at: 0 };
    }

    var events = [
      ev('Lunch with Kala', t, '12:00', '', 'family'),
      ev('Midweek worship rehearsal', t, '18:30', 'Greer campus \u00b7 run the Sunday set twice', 'worship'),
      ev('Oil change \u2014 Tundra', addDaysISO(t, 1), '09:00', '5,000-mile service \u00b7 drop off by 9', 'home'),
      ev('Playdate at the park', addDaysISO(t, 3), '10:00', 'Pack snacks and sunscreen', 'family'),
      ev('Sunday worship \u00b7 Greer', sun1, '09:00', 'Call time 7:45 AM \u00b7 two services', 'worship'),
      ev('Date night with Kala', addDaysISO(t, 9), '18:30', 'Kala picked the place', 'family'),
      ev('Sunday worship \u00b7 Greer', sun2, '09:00', 'Call time 7:45 AM \u00b7 two services', 'worship'),
      ev('HVAC filter change', addDaysISO(t, 12), '', '20 x 25 x 1 \u00b7 check the size on the old filter', 'home')
    ];

    var worship = [
      {
        id: uid('sun'), date: sun1, title: 'New Year, Same Grace', demo: true, at: 0,
        songs: [check('Great Are You Lord', true), check('Goodness of God', true), check('Living Hope', false)],
        prep: [check('Send the plan to the team', true), check('Confirm drummer and vocalists', true), check('Print chord charts', false), check('Lock keys and transitions', false)]
      },
      {
        id: uid('sun'), date: sun2, title: 'Arise, Shine', demo: true, at: 0,
        songs: [check('Raise a Hallelujah', true), check('King of Kings', false), check('Build My Life', false)],
        prep: [check('Send the plan to the team', false), check('Confirm drummer and vocalists', false), check('Print chord charts', false)]
      },
      {
        id: uid('sun'), date: sun3, title: 'The Lord Is My Shepherd', demo: true, at: 0,
        songs: [check('Way Maker', false), check('Holy Spirit', false), check('Tremble', false)],
        prep: [check('Choose the set', true), check('Send the plan to the team', false), check('Print chord charts', false)]
      }
    ];

    var home = [
      { id: uid('hm'), group: 'house', title: 'Test CO alarms', meta: 'Every 6 months', due: addDaysISO(t, 5), demo: true, at: 0 },
      { id: uid('hm'), group: 'house', title: 'Change HVAC filter', meta: 'Every 3 months', due: addDaysISO(t, 12), demo: true, at: 0 },
      { id: uid('hm'), group: 'house', title: 'Replace smoke alarm batteries', meta: 'Every year', due: addDaysISO(t, 25), demo: true, at: 0 },
      { id: uid('hm'), group: 'house', title: 'Dust light fixtures', meta: 'Twice a year', due: addDaysISO(t, 40), demo: true, at: 0 },
      { id: uid('hm'), group: 'house', title: 'Dump standing water', meta: 'Monthly in warm months', due: addDaysISO(t, 3), demo: true, at: 0 },
      { id: uid('hm'), group: 'house', title: 'Paint touch-up', meta: 'Every 2 years', due: addDaysISO(t, 320), demo: true, at: 0 },
      { id: uid('hm'), group: 'tundra', title: 'Oil change and filter', meta: 'Every 5,000 mi or 6 months', due: addDaysISO(t, 1), demo: true, at: 0 },
      { id: uid('hm'), group: 'odyssey', title: 'Oil change and filter', meta: 'Every 5,000 mi or 6 months', due: addDaysISO(t, 44), demo: true, at: 0 }
    ];

    var family = [
      { id: uid('fm'), title: 'Playdate at the park', type: 'playdate', date: addDaysISO(t, 3), demo: true, at: 0 },
      { id: uid('fm'), title: 'School resumes', type: 'school', date: mon, demo: true, at: 0 },
      { id: uid('fm'), title: 'Early release day', type: 'school', date: addDaysISO(t, 7), demo: true, at: 0 },
      { id: uid('fm'), title: 'Date night with Kala', type: 'datenight', date: addDaysISO(t, 9), demo: true, at: 0 },
      { id: uid('fm'), title: 'Birthday party \u2014 school friend', type: 'birthday', date: addDaysISO(t, 16), demo: true, at: 0 }
    ];

    var tasks = [
      { id: uid('tk'), text: 'Call the shop about the Tundra', due: t, done: false, demo: true, at: 0 },
      { id: uid('tk'), text: 'Send the January worship plan to the team', due: addDaysISO(t, 1), done: false, demo: true, at: 0 },
      { id: uid('tk'), text: 'Return library books', due: addDaysISO(t, 2), done: false, demo: true, at: 0 },
      { id: uid('tk'), text: 'Order HVAC filters (20 x 25 x 1)', due: addDaysISO(t, 4), done: false, demo: true, at: 0 }
    ];

    var log = {};
    function day() { return { water: false, sleep: false, workout: false, win: false, winText: '', demo: true, at: 0 }; }
    function setDay(offset, patch) { log[addDaysISO(t, offset)] = Object.assign(day(), patch); }
    setDay(-6, { water: true });
    setDay(-5, { water: true, sleep: true });
    setDay(-4, { water: true, sleep: true, workout: true });
    setDay(-3, { water: true, sleep: true, workout: false });
    setDay(-2, { water: true, sleep: true, workout: true, win: true, winText: 'Took the kids for a walk after dinner.' });
    setDay(-1, { water: true, sleep: true, workout: true, win: true, winText: 'Fixed the squeaky back door before anyone asked.' });

    return { version: 2, events: events, worship: worship, home: home, family: family, tasks: tasks, goals: [], budget: budgetRows(), txcat: [], habits: { log: log }, del: emptyDel() };
  }

  function emptyDel() {
    var d = {};
    COLLS.forEach(function (n) { d[n] = {}; });
    return d;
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
      source: str(e.source, 20) || 'local',
      demo: !!e.demo,
      at: num(e.at)
    };
  }
  function normChecks(list) {
    return Array.isArray(list) ? list.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) {
      return { id: str(x.id, 60) || uid('i'), text: str(x.text, 120), done: !!x.done };
    }) : [];
  }
  function normState(raw) {
    if (!raw || typeof raw !== 'object') return seed();
    var old = Number(raw.version || 1) < 2;
    function demoOf(flag, title, titles) {
      if (typeof flag === 'boolean') return flag;
      return old && titles.indexOf(title) !== -1;
    }
    var out = { version: 2 };
    out.events = Array.isArray(raw.events) ? raw.events.filter(function (e) { return e && typeof e === 'object'; }).map(function (e, i) {
      var n = normEvent(e, i);
      if (n) n.demo = demoOf(e.demo, n.title, SEED_EVENT_TITLES);
      return n;
    }).filter(Boolean) : [];
    out.worship = Array.isArray(raw.worship) ? raw.worship.filter(function (w) { return w && typeof w === 'object'; }).map(function (w) {
      var title = str(w.title, 90);
      return { id: str(w.id, 60) || uid('sun'), date: clampDate(w.date), title: title, songs: normChecks(w.songs), prep: normChecks(w.prep), demo: demoOf(w.demo, title, SEED_WORSHIP_TITLES), at: num(w.at) };
    }) : [];
    out.home = Array.isArray(raw.home) ? raw.home.filter(function (h) { return h && typeof h === 'object'; }).map(function (h) {
      var g = HOME_GROUPS.filter(function (x) { return x.id === h.group; })[0] ? h.group : 'house';
      return { id: str(h.id, 60) || uid('hm'), group: g, title: str(h.title, 90), meta: str(h.meta, 70), due: isDate(h.due) ? h.due : '', demo: !!h.demo, at: num(h.at) };
    }) : [];
    out.family = Array.isArray(raw.family) ? raw.family.filter(function (f) { return f && typeof f === 'object'; }).map(function (f) {
      return { id: str(f.id, 60) || uid('fm'), title: str(f.title, 90), type: familyType(f.type).id, date: clampDate(f.date), demo: !!f.demo, at: num(f.at) };
    }) : [];
    out.tasks = Array.isArray(raw.tasks) ? raw.tasks.filter(function (t) { return t && typeof t === 'object'; }).map(function (t) {
      var text = str(t.text, 120);
      return { id: str(t.id, 60) || uid('tk'), text: text, due: isDate(t.due) ? t.due : '', done: !!t.done, demo: demoOf(t.demo, text, SEED_TASK_TITLES), at: num(t.at) };
    }) : [];
    out.goals = Array.isArray(raw.goals) ? raw.goals.filter(function (g) { return g && typeof g === 'object' && str(g.text, 200); }).map(function (g) {
      return { id: str(g.id, 60) || uid('goal'), text: str(g.text, 200), done: !!g.done, at: num(g.at) };
    }) : [];
    var srcBudget = Array.isArray(raw.budget) ? raw.budget : [];
    out.budget = budgetRows();
    out.budget.forEach(function (row) {
      var hit = srcBudget.filter(function (b) { return b && b.cat === row.cat; })[0];
      if (!hit) return;
      var lim = typeof hit.limit === 'number' ? hit.limit : Number(hit.limit);
      row.limit = isFinite(lim) && lim > 0 ? Math.min(Math.round(lim * 100) / 100, 1000000) : 0;
      row.at = num(hit.at);
    });
    out.txcat = Array.isArray(raw.txcat) ? raw.txcat.filter(function (x) { return x && typeof x === 'object' && str(x.id, 120); }).map(function (x) {
      var cat = str(x.cat, 20);
      if (cat !== 'ignore' && !BUDGET_CATS.some(function (c) { return c.id === cat; })) return null;
      return { id: str(x.id, 120), cat: cat, demo: false, at: num(x.at) };
    }).filter(Boolean) : [];
    out.habits = { log: {} };
    var srcLog = raw.habits && typeof raw.habits === 'object' && raw.habits.log && typeof raw.habits.log === 'object' ? raw.habits.log : {};
    Object.keys(srcLog).forEach(function (d) {
      if (!isDate(d)) return;
      var e = srcLog[d] || {};
      var entry = { water: !!e.water, sleep: !!e.sleep, workout: !!e.workout, win: !!e.win, winText: str(e.winText, 140), demo: !!e.demo, at: num(e.at) };
      if (entry.water || entry.sleep || entry.workout || entry.win || entry.winText) out.habits.log[d] = entry;
    });
    out.del = emptyDel();
    var srcDel = raw.del && typeof raw.del === 'object' ? raw.del : {};
    COLLS.forEach(function (n) {
      var src = srcDel[n] && typeof srcDel[n] === 'object' ? srcDel[n] : {};
      Object.keys(src).forEach(function (id) {
        var ts = num(src[id]);
        if (ts > 0) out.del[n][id] = ts;
      });
    });
    return out;
  }

  /* ---------- change tracking: stamps (at) and tombstones (del) ---------- */
  function refJson(item) {
    var o = {};
    Object.keys(item).forEach(function (k) { if (k !== 'at') o[k] = item[k]; });
    return JSON.stringify(o);
  }
  function logRef(e) {
    return JSON.stringify({ water: e.water, sleep: e.sleep, workout: e.workout, win: e.win, winText: e.winText, demo: !!e.demo });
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
  var prev = { log: new Map() };
  COLLS.forEach(function (n) { prev[n] = new Map(); });

  function resetPrev() {
    COLLS.forEach(function (n) {
      var m = new Map();
      state[n].forEach(function (it) { m.set(it.id, refJson(it)); });
      prev[n] = m;
    });
    var lm = new Map();
    Object.keys(state.habits.log).forEach(function (d) { lm.set(d, logRef(state.habits.log[d])); });
    prev.log = lm;
  }

  function pruneDel(now) {
    COLLS.forEach(function (n) {
      var tom = state.del[n];
      Object.keys(tom).forEach(function (id) { if (now - tom[id] > TOMB_KEEP) delete tom[id]; });
    });
  }

  function stamp(ts) {
    COLLS.forEach(function (n) {
      var m = new Map();
      state[n].forEach(function (it) {
        var j = refJson(it);
        if (prev[n].get(it.id) !== j) it.at = ts;
        m.set(it.id, j);
      });
      prev[n].forEach(function (v, id) { if (!m.has(id)) state.del[n][id] = Math.max(state.del[n][id] || 0, ts); });
      prev[n] = m;
    });
    var lm = new Map();
    Object.keys(state.habits.log).forEach(function (d) {
      var e = state.habits.log[d];
      var j = logRef(e);
      if (prev.log.get(d) !== j) e.at = ts;
      lm.set(d, j);
    });
    prev.log = lm;
    pruneDel(ts);
  }

  function writeLocal() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      saveFailed = false;
    } catch (e) {
      saveFailed = true;
    }
  }

  function notify() {
    listeners.forEach(function (fn) { try { fn(state); } catch (e) { /* ignore */ } });
    syncWatchers.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
  }

  function save() {
    stamp(Date.now());
    writeLocal();
    notify();
    schedulePush();
  }
  function subscribe(fn) { if (typeof fn === 'function') listeners.push(fn); }

  /* Persist the first-run seed right away so it survives a reload. */
  resetPrev();
  writeLocal();

  /* ---------- live feeds (read-only; cached in localStorage) ----------
     Rows come from the planner_feed_read function in Supabase. Each row is
     { kind, payload, fetched_at, ok, error }:
       kind 'gcal'         payload { events: [{ id, title, date, time, note, area }] }
       kind 'notion_tasks' payload { tasks: [{ id, text, due, area, priority, url }] }
       kind 'pco'          payload { plans: [{ id, date, title, times: [{ name, startsAt, endsAt, timeType }] }] }
     A GitHub Action in wvaughansc/worship-scheduler refreshes the rows. If a
     refresh fails there, the last good payload stays and ok becomes false. */
  var feedRows = {};
  var feedMeta = { online: true, loaded: false, savedAt: 0 };
  var feedWatchers = [];
  var syncWatchers = [];
  var external = [];

  function normFeedEvent(e, i) {
    if (!e || typeof e !== 'object') return null;
    var date = isDate(e.date) ? e.date : '';
    if (!date) return null;
    return {
      id: 'google:' + (str(e.id, 80) || ('g' + i)),
      title: str(e.title, 90) || 'Untitled event',
      date: date,
      time: isTime(e.time) ? e.time.slice(0, 5) : '',
      note: str(e.note, 240),
      area: areaDef(e.area).id,
      source: 'google',
      demo: false
    };
  }
  function rebuildExternal() {
    var row = feedRows.gcal;
    var list = row && row.payload && Array.isArray(row.payload.events) ? row.payload.events : [];
    external = list.map(normFeedEvent).filter(Boolean);
  }
  function applyRows(rows, savedAt) {
    var next = {};
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (r && typeof r === 'object' && typeof r.kind === 'string') next[r.kind] = r;
    });
    feedRows = next;
    feedMeta.loaded = true;
    feedMeta.savedAt = savedAt || 0;
    rebuildExternal();
    feedWatchers.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
  }
  function cacheLoad() {
    try {
      var raw = localStorage.getItem(FEED_CACHE_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (obj && Array.isArray(obj.rows)) applyRows(obj.rows, Number(obj.savedAt) || 0);
    } catch (e) { /* ignore */ }
  }
  function cacheSave(rows) {
    try { localStorage.setItem(FEED_CACHE_KEY, JSON.stringify({ rows: rows, savedAt: Date.now() })); } catch (e) { /* ignore */ }
  }
  function refreshFeed() {
    return fetch(FEED.url, {
      method: 'POST',
      headers: { 'apikey': FEED.anon, 'Authorization': 'Bearer ' + FEED.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: FEED.key }),
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) throw new Error('feed ' + res.status);
      return res.json();
    }).then(function (data) {
      if (!Array.isArray(data)) throw new Error('feed refused');
      feedMeta.online = true;
      cacheSave(data);
      applyRows(data, Date.now());
      return true;
    }).catch(function () {
      feedMeta.online = false;
      feedWatchers.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
      return false;
    });
  }
  function changed(fn) { if (typeof fn === 'function') feedWatchers.push(fn); }

  /* Status for one feed kind. */
  function feedInfo(kind) {
    var row = feedRows[kind] || null;
    var payload = row && row.payload && typeof row.payload === 'object' ? row.payload : null;
    var list = payload ? (payload.events || payload.tasks || payload.plans || []) : [];
    return {
      found: !!row,
      live: !!(row && row.ok !== false && list.length),
      stale: !!(row && row.ok === false),
      error: row && row.error ? String(row.error) : '',
      at: row && row.fetched_at ? String(row.fetched_at) : '',
      count: list.length
    };
  }
  /* True when a section should hide its demo examples because real data is here. */
  function hasLive(kind) { return feedInfo(kind).live; }
  function notionTasks() {
    var row = feedRows.notion_tasks;
    return row && row.payload && Array.isArray(row.payload.tasks) ? row.payload.tasks : [];
  }
  function pcoPlans() {
    var row = feedRows.pco;
    return row && row.payload && Array.isArray(row.payload.plans) ? row.payload.plans : [];
  }
  function gcalEvents() { return external.slice(); }

  /* ---------- calendar event layer ---------- */
  function allEvents() { return state.events.concat(external); }

  function byDateTime(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    var at = a.time || '99:99', bt = b.time || '99:99';
    if (at !== bt) return at < bt ? -1 : 1;
    return a.title.localeCompare(b.title);
  }

  var events = {
    /* Events for the calendar. When Google Calendar is live, demo events are hidden. */
    list: function (date) {
      var hideDemo = hasLive('gcal');
      var all = allEvents().filter(function (e) { return !(hideDemo && e.demo); });
      if (date) all = all.filter(function (e) { return e.date === date; });
      return all.sort(byDateTime);
    },
    byId: function (id) { return allEvents().filter(function (e) { return e.id === id; })[0] || null; },
    allCount: function () {
      var hideDemo = hasLive('gcal');
      return allEvents().filter(function (e) { return !(hideDemo && e.demo); }).length;
    },
    add: function (data) {
      var e = normEvent(Object.assign({ source: 'local', demo: false }, data), state.events.length);
      e.id = uid('ev');
      e.source = 'local';
      e.demo = false;
      state.events.push(e);
      save();
      return e;
    },
    update: function (id, patch) {
      var e = state.events.filter(function (x) { return x.id === id; })[0];
      if (!e) return null;
      var next = normEvent(Object.assign({}, e, patch, { source: 'local' }), 0);
      next.id = e.id;
      next.demo = e.demo;
      Object.assign(e, next);
      save();
      return e;
    },
    remove: function (id) {
      state.events = state.events.filter(function (x) { return x.id !== id; });
      save();
    }
  };

  /* =========================================================
     SYNC BETWEEN DEVICES
     Each device with the same sync code reads and writes one shared copy in
     Supabase (table planner_sync, through two locked-down functions). A save
     pulls first, merges item by item, then writes with the revision number it
     read. If another device wrote in between, the write is refused and the
     device pulls, merges and tries again. Nothing is lost on either side.
     ========================================================= */
  var SYNC_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var syncMeta = { code: '', rev: 0, at: 0, state: 'off' };
  var syncChain = Promise.resolve();
  var pushTimer = null;
  var retryTimer = null;

  function loadSyncMeta() {
    try {
      var raw = localStorage.getItem(SYNC_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (obj && typeof obj.code === 'string' && normalizeCode(obj.code).length >= 16) {
        syncMeta.code = normalizeCode(obj.code);
        syncMeta.rev = num(obj.rev);
        syncMeta.at = num(obj.at);
        syncMeta.state = 'ok';
      }
    } catch (e) { /* ignore */ }
  }
  function saveSyncMeta() {
    try { localStorage.setItem(SYNC_KEY, JSON.stringify({ code: syncMeta.code, rev: syncMeta.rev, at: syncMeta.at })); } catch (e) { /* ignore */ }
  }
  function setSyncState(patch) {
    Object.assign(syncMeta, patch);
    saveSyncMeta();
    syncWatchers.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
  }
  function normalizeCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function prettyCode(raw) {
    var c = normalizeCode(raw), out = [];
    for (var i = 0; i < c.length; i += 5) out.push(c.slice(i, i + 5));
    return out.join('-');
  }
  function makeCode() {
    var buf = new Uint8Array(20);
    var out = '';
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(buf);
    else { for (var j = 0; j < buf.length; j++) buf[j] = Math.floor(Math.random() * 256); }
    for (var i = 0; i < buf.length; i++) out += SYNC_ALPHABET.charAt(buf[i] % SYNC_ALPHABET.length);
    return prettyCode(out);
  }

  function sbRpc(name, body) {
    return fetch(RPC_BASE + name, {
      method: 'POST',
      headers: { 'apikey': FEED.anon, 'Authorization': 'Bearer ' + FEED.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      keepalive: true
    }).then(function (res) {
      if (!res.ok) throw new Error('sync ' + res.status);
      return res.json();
    });
  }

  function byId(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
  function cloneItem(it) { return Object.assign({}, it); }

  /* The shared copy: no demo items, sorted by id so every device builds the same text. */
  function docFromState() {
    var doc = { version: 2, habits: { log: {} }, del: {} };
    COLLS.forEach(function (n) {
      doc[n] = state[n].filter(function (it) { return !it.demo; }).map(cloneItem).sort(byId);
      doc.del[n] = {};
      Object.keys(state.del[n] || {}).forEach(function (id) { doc.del[n][id] = state.del[n][id]; });
    });
    Object.keys(state.habits.log).forEach(function (d) {
      var e = state.habits.log[d];
      if (e && !e.demo) doc.habits.log[d] = { water: !!e.water, sleep: !!e.sleep, workout: !!e.workout, win: !!e.win, winText: e.winText || '', at: num(e.at) };
    });
    return doc;
  }
  function sameDoc(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  /* Merge two copies item by item. Newer edit wins per item; deletions win over older items. */
  function mergeDocs(local, remote) {
    remote = remote && typeof remote === 'object' ? remote : {};
    local = local && typeof local === 'object' ? local : {};
    var now = Date.now();
    var out = { version: 2, habits: { log: {} }, del: {} };
    COLLS.forEach(function (n) {
      var map = {};
      (Array.isArray(remote[n]) ? remote[n] : []).forEach(function (it) { if (it && it.id && !it.demo) map[it.id] = cloneItem(it); });
      (Array.isArray(local[n]) ? local[n] : []).forEach(function (it) {
        if (!it || !it.id || it.demo) return;
        var cur = map[it.id];
        if (!cur || num(it.at) > num(cur.at)) map[it.id] = cloneItem(it);
      });
      var tom = {};
      [remote.del && remote.del[n], local.del && local.del[n]].forEach(function (src) {
        if (src && typeof src === 'object') Object.keys(src).forEach(function (id) { var ts = num(src[id]); if (ts > (tom[id] || 0)) tom[id] = ts; });
      });
      Object.keys(tom).forEach(function (id) {
        var item = map[id];
        if (item && num(item.at) >= tom[id]) { delete tom[id]; return; }
        if (item) delete map[id];
        if (now - tom[id] > TOMB_KEEP) delete tom[id];
      });
      out[n] = Object.keys(map).map(function (id) { return map[id]; }).sort(byId);
      out.del[n] = tom;
    });
    var rl = remote.habits && remote.habits.log && typeof remote.habits.log === 'object' ? remote.habits.log : {};
    var ll = local.habits && local.habits.log && typeof local.habits.log === 'object' ? local.habits.log : {};
    var dates = {};
    Object.keys(rl).forEach(function (d) { dates[d] = 1; });
    Object.keys(ll).forEach(function (d) { dates[d] = 1; });
    Object.keys(dates).forEach(function (d) {
      var a = rl[d], b = ll[d];
      if (a && b) out.habits.log[d] = num(b.at) > num(a.at) ? cloneItem(b) : cloneItem(a);
      else if (a && !a.demo) out.habits.log[d] = cloneItem(a);
      else if (b && !b.demo) out.habits.log[d] = cloneItem(b);
    });
    return out;
  }

  /* Replace the local state with a merged copy (no re-stamping). */
  function applyDoc(doc) {
    state = normState(doc);
    resetPrev();
    writeLocal();
    notify();
  }

  function runSyncOnce() {
    if (!syncMeta.code) return Promise.resolve(true);
    setSyncState({ state: 'saving' });
    return sbRpc('planner_sync_read', { p_key: syncMeta.code }).then(function (res) {
      if (res === null) throw new Error('sync refused');
      var local = docFromState();
      if (!res || !res.found) {
        return sbRpc('planner_sync_write', { p_key: syncMeta.code, p_data: local, p_rev: null }).then(function (w) {
          if (!w || !w.ok) throw new Error('sync write');
          applyDoc(local);
          setSyncState({ rev: num(w.rev), at: Date.now(), state: 'ok' });
          return true;
        });
      }
      var merged = mergeDocs(local, res.data);
      if (sameDoc(merged, res.data)) {
        applyDoc(merged);
        setSyncState({ rev: num(res.rev), at: Date.now(), state: 'ok' });
        return true;
      }
      return sbRpc('planner_sync_write', { p_key: syncMeta.code, p_data: merged, p_rev: num(res.rev) }).then(function (w) {
        if (w && w.ok) {
          applyDoc(merged);
          setSyncState({ rev: num(w.rev), at: Date.now(), state: 'ok' });
          return true;
        }
        if (w && w.conflict) return runSyncOnce(); /* another device wrote first: pull and merge again */
        throw new Error('sync write');
      });
    }).catch(function () {
      setSyncState({ state: 'offline' });
      clearTimeout(retryTimer);
      retryTimer = setTimeout(function () { if (syncMeta.code) runSync(); }, 20000);
      return false;
    });
  }

  /* One sync at a time, in order. */
  function runSync() {
    clearTimeout(pushTimer);
    syncChain = syncChain.then(runSyncOnce, runSyncOnce);
    return syncChain;
  }
  function schedulePush() {
    if (!syncMeta.code) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { runSync(); }, 900);
  }

  var sync = {
    normalizeCode: normalizeCode,
    status: function () { return { code: prettyCode(syncMeta.code), raw: syncMeta.code, rev: syncMeta.rev, at: syncMeta.at, state: syncMeta.code ? syncMeta.state : 'off' }; },
    /* Turn on sync on this device. The first connected device makes the shared copy. */
    create: function () {
      var code = normalizeCode(makeCode());
      syncMeta.code = code;
      syncMeta.rev = 0;
      syncMeta.at = 0;
      saveSyncMeta();
      return runSync();
    },
    /* Join the copy made on another device. A wrong code does not make a new copy. */
    connect: function (raw) {
      var code = normalizeCode(raw);
      if (code.length < 16) return Promise.resolve(false);
      return sbRpc('planner_sync_read', { p_key: code }).then(function (res) {
        if (!res || !res.found) return false;
        syncMeta.code = code;
        syncMeta.rev = 0;
        syncMeta.at = 0;
        saveSyncMeta();
        return runSync();
      }).catch(function () { return false; });
    },
    disconnect: function () {
      clearTimeout(pushTimer);
      clearTimeout(retryTimer);
      syncMeta.code = '';
      syncMeta.rev = 0;
      syncMeta.at = 0;
      syncMeta.state = 'off';
      try { localStorage.removeItem(SYNC_KEY); } catch (e) { /* ignore */ }
      syncWatchers.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
    },
    now: function () { return syncMeta.code ? runSync() : Promise.resolve(false); },
    onUpdate: function (fn) { if (typeof fn === 'function') syncWatchers.push(fn); },
    /* Pull once when the page opens. */
    start: function () { if (syncMeta.code) { setTimeout(function () { runSync(); }, 400); } }
  };

  /* ---------- budget: limits, transaction category overrides, Plaid server call ----------
     Bank data comes from the budget-api Supabase function. The page sends the private
     budget key in the x-budget-key header. The key stays on this device (localStorage);
     it is never in the repo and never synced. Bank access tokens never come to the browser. */
  var BUDGET_API_URL = 'https://kbxpguoqmksmeegyazzy.supabase.co/functions/v1/budget-api';
  var BUDGET_KEY_STORE = 'wvPlanner.budget.key.v1';
  var BUDGET_DATA_KEY = 'wvPlanner.budget.data.v1';
  var budgetKey = '';
  try { budgetKey = localStorage.getItem(BUDGET_KEY_STORE) || ''; } catch (e) { budgetKey = ''; }

  function callBudget(action, body) {
    if (!budgetKey) return Promise.resolve({ ok: false, code: 'no_key', message: 'Add your budget key first.' });
    return fetch(BUDGET_API_URL, {
      method: 'POST',
      headers: {
        'apikey': FEED.anon,
        'Authorization': 'Bearer ' + FEED.anon,
        'Content-Type': 'application/json',
        'x-budget-key': budgetKey
      },
      body: JSON.stringify(Object.assign({ action: action }, body || {})),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () {
        return { ok: false, code: 'server', message: 'The budget server gave an odd answer. (' + res.status + ')' };
      });
    }).catch(function () {
      return { ok: false, code: 'network', message: 'Could not reach the budget server.' };
    });
  }

  var budget = {
    setLimit: function (cat, value) {
      var row = state.budget.filter(function (b) { return b.cat === cat; })[0];
      if (!row) return null;
      var raw = String(value == null ? '' : value).trim();
      var n = /^-?\d*\.?\d+$/.test(raw) ? Number(raw) : NaN;
      row.limit = isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 1000000) : 0;
      save();
      return row;
    },
    /* cat: a category id, or 'ignore', or 'auto' to go back to the automatic sort. */
    setTxCat: function (txId, cat) {
      var id = str(txId, 120);
      if (!id) return;
      var existing = state.txcat.filter(function (x) { return x.id === id; })[0];
      if (cat === 'auto') {
        if (existing) { state.txcat = state.txcat.filter(function (x) { return x.id !== id; }); save(); }
        return;
      }
      if (cat !== 'ignore' && !BUDGET_CATS.some(function (c) { return c.id === cat; })) return;
      if (existing) existing.cat = cat;
      else state.txcat.push({ id: id, cat: cat, demo: false, at: 0 });
      save();
    }
  };

  var budgetApi = {
    hasKey: function () { return !!budgetKey; },
    setKey: function (k) {
      budgetKey = String(k == null ? '' : k).trim();
      try {
        if (budgetKey) localStorage.setItem(BUDGET_KEY_STORE, budgetKey);
        else localStorage.removeItem(BUDGET_KEY_STORE);
      } catch (e) { /* ignore */ }
    },
    call: callBudget,
    dataKey: BUDGET_DATA_KEY
  };

  /* Show the cached feed right away (before the network answers). */
  cacheLoad();
  loadSyncMeta();
  /* Send pending changes when the page is hidden or closed (iPhone Home Screen). */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && syncMeta.code && pushTimer) runSync();
    });
    if (global.addEventListener) global.addEventListener('pagehide', function () { if (syncMeta.code && pushTimer) runSync(); });
  }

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
    BUDGET_CATS: BUDGET_CATS,
    areaDef: areaDef,
    familyType: familyType,
    getState: function () { return state; },
    save: save,
    subscribe: subscribe,
    didSaveFail: function () { return saveFailed; },
    events: events,
    sync: sync,
    budget: budget,
    budgetApi: budgetApi,
    feed: {
      refresh: refreshFeed,
      info: feedInfo,
      hasLive: hasLive,
      meta: function () { return feedMeta; },
      onUpdate: changed,
      notionTasks: notionTasks,
      pcoPlans: pcoPlans,
      gcalEvents: gcalEvents
    }
  };
})(window);
