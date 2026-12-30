/* Will's Planner — data layer.
   Planner data (events you add, Sundays, house, family, tasks, habits) stays in this
   browser (localStorage). Live feeds (Google Calendar, Notion tasks, Planning Center
   plans) come from a small read-only Supabase function and are cached here too, so the
   page still works when the network or a feed is down.

   Saved state shape:
   {
     version: 2,
     events:  [{ id, title, date: 'YYYY-MM-DD', time: 'HH:MM' | '', note, area, source, demo }],
     worship: [{ id, date, title, songs: [{ id, text, done }], prep: [{ id, text, done }], demo }],
     home:    [{ id, group: 'house' | 'tundra' | 'odyssey', title, meta, due, demo }],
     family:  [{ id, title, type, date, demo }],
     tasks:   [{ id, text, due, done, demo }],
     habits:  { log: { 'YYYY-MM-DD': { water, sleep, workout, win, winText } } }
   }
*/
window.PlannerStore = (function (global) {
  'use strict';

  var KEY = 'wvPlanner.v1';
  var FEED_CACHE_KEY = 'wvPlanner.feed.v1';
  var DAY = 86400000;

  /* ---------- live feed endpoint (public read-only function, not a secret) ---------- */
  var FEED = {
    url: 'https://kbxpguoqmksmeegyazzy.supabase.co/rest/v1/rpc/planner_feed_read',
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

  function areaDef(id) { return AREAS.filter(function (a) { return a.id === id; })[0] || AREAS[3]; }
  function familyType(id) { return FAMILY_TYPES.filter(function (t) { return t.id === id; })[0] || FAMILY_TYPES[4]; }

  /* ---------- seed data (examples, relative to the first day the page opens) ----------
     Demo items carry demo: true. When a live feed has real data for a section
     (Google Calendar for events, Notion for tasks, Planning Center for Sundays),
     the demo items are hidden but kept, so the page still has content if a feed fails. */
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
      return { id: uid('ev'), title: title, date: date, time: time || '', note: note || '', area: area || 'personal', source: 'local', demo: true };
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
        id: uid('sun'), date: sun1, title: 'New Year, Same Grace', demo: true,
        songs: [check('Great Are You Lord', true), check('Goodness of God', true), check('Living Hope', false)],
        prep: [check('Send the plan to the team', true), check('Confirm drummer and vocalists', true), check('Print chord charts', false), check('Lock keys and transitions', false)]
      },
      {
        id: uid('sun'), date: sun2, title: 'Arise, Shine', demo: true,
        songs: [check('Raise a Hallelujah', true), check('King of Kings', false), check('Build My Life', false)],
        prep: [check('Send the plan to the team', false), check('Confirm drummer and vocalists', false), check('Print chord charts', false)]
      },
      {
        id: uid('sun'), date: sun3, title: 'The Lord Is My Shepherd', demo: true,
        songs: [check('Way Maker', false), check('Holy Spirit', false), check('Tremble', false)],
        prep: [check('Choose the set', true), check('Send the plan to the team', false), check('Print chord charts', false)]
      }
    ];

    var home = [
      { id: uid('hm'), group: 'house', title: 'Test CO alarms', meta: 'Every 6 months', due: addDaysISO(t, 5), demo: true },
      { id: uid('hm'), group: 'house', title: 'Change HVAC filter', meta: 'Every 3 months', due: addDaysISO(t, 12), demo: true },
      { id: uid('hm'), group: 'house', title: 'Replace smoke alarm batteries', meta: 'Every year', due: addDaysISO(t, 25), demo: true },
      { id: uid('hm'), group: 'house', title: 'Dust light fixtures', meta: 'Twice a year', due: addDaysISO(t, 40), demo: true },
      { id: uid('hm'), group: 'house', title: 'Dump standing water', meta: 'Monthly in warm months', due: addDaysISO(t, 3), demo: true },
      { id: uid('hm'), group: 'house', title: 'Paint touch-up', meta: 'Every 2 years', due: addDaysISO(t, 320), demo: true },
      { id: uid('hm'), group: 'tundra', title: 'Oil change and filter', meta: 'Every 5,000 mi or 6 months', due: addDaysISO(t, 1), demo: true },
      { id: uid('hm'), group: 'odyssey', title: 'Oil change and filter', meta: 'Every 5,000 mi or 6 months', due: addDaysISO(t, 44), demo: true }
    ];

    var family = [
      { id: uid('fm'), title: 'Playdate at the park', type: 'playdate', date: addDaysISO(t, 3), demo: true },
      { id: uid('fm'), title: 'School resumes', type: 'school', date: mon, demo: true },
      { id: uid('fm'), title: 'Early release day', type: 'school', date: addDaysISO(t, 7), demo: true },
      { id: uid('fm'), title: 'Date night with Kala', type: 'datenight', date: addDaysISO(t, 9), demo: true },
      { id: uid('fm'), title: 'Birthday party \u2014 school friend', type: 'birthday', date: addDaysISO(t, 16), demo: true }
    ];

    var tasks = [
      { id: uid('tk'), text: 'Call the shop about the Tundra', due: t, done: false, demo: true },
      { id: uid('tk'), text: 'Send the January worship plan to the team', due: addDaysISO(t, 1), done: false, demo: true },
      { id: uid('tk'), text: 'Return library books', due: addDaysISO(t, 2), done: false, demo: true },
      { id: uid('tk'), text: 'Order HVAC filters (20 x 25 x 1)', due: addDaysISO(t, 4), done: false, demo: true }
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

    return { version: 2, events: events, worship: worship, home: home, family: family, tasks: tasks, habits: { log: log } };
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
      demo: !!e.demo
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
      return { id: str(w.id, 60) || uid('sun'), date: clampDate(w.date), title: title, songs: normChecks(w.songs), prep: normChecks(w.prep), demo: demoOf(w.demo, title, SEED_WORSHIP_TITLES) };
    }) : [];
    out.home = Array.isArray(raw.home) ? raw.home.filter(function (h) { return h && typeof h === 'object'; }).map(function (h) {
      var g = HOME_GROUPS.filter(function (x) { return x.id === h.group; })[0] ? h.group : 'house';
      return { id: str(h.id, 60) || uid('hm'), group: g, title: str(h.title, 90), meta: str(h.meta, 70), due: isDate(h.due) ? h.due : '', demo: !!h.demo };
    }) : [];
    out.family = Array.isArray(raw.family) ? raw.family.filter(function (f) { return f && typeof f === 'object'; }).map(function (f) {
      return { id: str(f.id, 60) || uid('fm'), title: str(f.title, 90), type: familyType(f.type).id, date: clampDate(f.date), demo: !!f.demo };
    }) : [];
    out.tasks = Array.isArray(raw.tasks) ? raw.tasks.filter(function (t) { return t && typeof t === 'object'; }).map(function (t) {
      var text = str(t.text, 120);
      return { id: str(t.id, 60) || uid('tk'), text: text, due: isDate(t.due) ? t.due : '', done: !!t.done, demo: demoOf(t.demo, text, SEED_TASK_TITLES) };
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

  /* Show the cached feed right away (before the network answers). */
  cacheLoad();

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
