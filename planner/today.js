/* Will's Planner — Today report popup.
   One scrollable card with a snapshot of today: header (date, greeting,
   current weather when available), KPI tiles (events, tasks due, free time
   left, workload), today's calendars in time order, tasks due today and
   overdue (tick them off here), and today's Planning Center service plan
   when there is one. Plan items come from the planner server with the
   signed-in token. No file is generated. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  if (!S) return;
  var U = S.util;

  var PCO_API = 'https://kbxpguoqmksmeegyazzy.supabase.co/functions/v1/pco-notes';
  var ANON = 'sb_publishable_fo5chxqgCQiBN1nZYuQhlQ__2EO2YLb';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAY_START = 7 * 60;    /* the day window for free time: 7:00 AM */
  var DAY_END = 22 * 60;     /* to 10:00 PM */
  var EVENT_MINUTES = 60;    /* the planner keeps start times only, so each timed event counts as 1 hour */

  function $id(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function sym(name) {
    return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function can(tab) {
    return !!(window.PlannerTabs && window.PlannerTabs.canOpen(tab));
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function trunc(s, n) {
    var t = String(s == null ? '' : s);
    return t.length > n ? t.slice(0, n - 1).trim() + '\u2026' : t;
  }

  function parseDate(iso) { return U.parseISO(iso); }
  function longDate(iso) {
    var d = parseDate(iso);
    return WEEKDAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }
  function shortDate(iso) {
    var d = parseDate(iso);
    return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate();
  }
  function fmtTime(t) {
    if (!t) return '';
    var p = String(t).split(':'), h = +p[0], m = p[1] || '00';
    if (!isFinite(h)) return '';
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + m + ' ' + ap;
  }
  function fmtTimeIso(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + pad(m) + ' ' + ap;
  }
  function nowMinute() {
    var d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
  function minuteOf(hm) {
    var p = String(hm || '').split(':');
    var h = Number(p[0]), m = Number(p[1] || 0);
    if (!isFinite(h) || !isFinite(m)) return 0;
    return h * 60 + m;
  }
  function greetingNow() {
    var h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }
  function personName() {
    var A = window.PlannerAuth;
    var n = '';
    try { n = A && A.displayName ? A.displayName() : ''; } catch (e) { n = ''; }
    n = String(n || '').trim();
    if (!n) return '';
    return n.charAt(0).toUpperCase() + n.slice(1);
  }

  /* ---------- event labels and colors (same as the planner calendar) ---------- */
  function evLabel(e) {
    if (e.source === 'google') return S.areaDef(e.area).label;
    var c = S.calById ? S.calById(e.cal) : null;
    return c ? c.name : S.areaDef(e.area).label;
  }
  function evColor(e) {
    if (e.source === 'google') return S.areaDef(e.area).color;
    var c = S.calById ? S.calById(e.cal) : null;
    return c ? c.color : S.areaDef(e.area).color;
  }

  /* ---------- today's timeline ---------- */
  function eventOrder(a, b) {
    var d = minuteOf(a.time) - minuteOf(b.time);
    return d || String(a.title || '').localeCompare(String(b.title || ''));
  }
  function eventTimeline(events) {
    var now = nowMinute();
    var allDay = events.filter(function (e) { return !e.time; });
    var timed = events.filter(function (e) { return !!e.time; }).sort(eventOrder);
    var curIdx = -1, nextIdx = -1;
    timed.forEach(function (e, i) {
      var s = minuteOf(e.time);
      if (curIdx === -1 && s <= now && now < s + EVENT_MINUTES) curIdx = i;
    });
    if (curIdx === -1) {
      for (var i = 0; i < timed.length; i++) {
        if (minuteOf(timed[i].time) >= now) { nextIdx = i; break; }
      }
    } else {
      for (var j = 0; j < timed.length; j++) {
        if (j !== curIdx && minuteOf(timed[j].time) > now) { nextIdx = j; break; }
      }
    }
    return { allDay: allDay, timed: timed, curIdx: curIdx, nextIdx: nextIdx, now: now };
  }

  /* Free time and workload. Each timed event counts as one hour, and the day
     window runs 7:00 AM to 10:00 PM. */
  function dayStats(events) {
    var now = nowMinute();
    var from = Math.max(DAY_START, Math.min(DAY_END, now));
    var busyLeft = 0, booked = 0, timedCount = 0;
    events.forEach(function (e) {
      if (!e.time) return;
      var s = minuteOf(e.time), en = s + EVENT_MINUTES;
      var inDay = Math.max(0, Math.min(en, DAY_END) - Math.max(s, DAY_START));
      if (inDay > 0) timedCount += 1;
      booked += inDay;
      busyLeft += Math.max(0, Math.min(en, DAY_END) - Math.max(s, from));
    });
    var windowTotal = DAY_END - DAY_START;
    var windowLeft = Math.max(0, DAY_END - from);
    var freeLeft = Math.max(0, windowLeft - busyLeft);
    var level = booked < 120 ? 1 : booked < 300 ? 2 : 3;
    return {
      freeLeft: freeLeft,
      freePct: windowTotal > 0 ? Math.max(0, Math.min(100, Math.round((freeLeft / windowTotal) * 100))) : 0,
      freeText: freeLeft <= 0 ? 'None' : freeLeft < 60 ? Math.round(freeLeft) + ' min' : fmtHours(freeLeft),
      booked: booked,
      timedCount: timedCount,
      level: level,
      loadLabel: level === 1 ? 'Light' : level === 2 ? 'Steady' : 'Busy'
    };
  }
  function fmtHours(minutes) {
    var h = Math.floor((minutes / 60) * 2) / 2; /* round down to the half hour */
    if (h >= 1) return String(h).replace(/\.0$/, '') + ' h';
    return Math.max(0, Math.round(minutes)) + ' min';
  }

  /* ---------- today's tasks (Notion + planner tasks) ---------- */
  function todayTasks(today) {
    var liveNotion = S.feed.hasLive('notion_tasks');
    var out = { notion: [], local: [], dueToday: 0, overdue: 0, liveNotion: liveNotion };
    function keep(due) { return due && due <= today; }
    if (liveNotion) {
      S.feed.notionTasks().forEach(function (t) {
        if (!t || !t.text) return;
        var due = U.isDate(t.due) ? t.due : '';
        if (!keep(due)) return;
        out.notion.push({ source: 'notion', id: t.id, text: String(t.text), due: due, area: String(t.area || ''), priority: String(t.priority || '') });
        if (due < today) out.overdue += 1; else out.dueToday += 1;
      });
    }
    S.getState().tasks.forEach(function (t) {
      if (!t || t.done) return;
      if (liveNotion && t.demo) return;
      var due = U.isDate(t.due) ? t.due : '';
      if (!keep(due)) return;
      out.local.push({ source: 'local', id: t.id, text: String(t.text || 'Untitled task'), due: due, area: '', priority: '' });
      if (due < today) out.overdue += 1; else out.dueToday += 1;
    });
    return out;
  }
  function prioRank(p) {
    var s = String(p || '').toLowerCase();
    if (s === 'high') return 0;
    if (s === 'medium') return 1;
    if (s === 'low') return 2;
    return 3;
  }
  function taskOrder(a, b) {
    if (a.due !== b.due) return a.due < b.due ? -1 : 1;
    var r = prioRank(a.priority) - prioRank(b.priority);
    if (r) return r;
    return String(a.text).localeCompare(String(b.text));
  }

  /* ---------- Planning Center ---------- */
  var pcoCache = { key: '', at: 0, loading: false, data: null, error: '' };

  function todayPcoPlan(today) {
    if (!can('worship') || !S.feed.hasLive('pco')) return null;
    var plans = S.feed.pcoPlans();
    for (var i = 0; i < plans.length; i++) {
      var p = plans[i];
      if (p && p.date === today && /^\d{3,14}$/.test(String(p.id == null ? '' : p.id).trim())) return p;
    }
    return null;
  }
  function fetchPco(plan, force) {
    if (!plan || !can('worship')) return;
    var key = String(plan.id) + '|' + String(plan.date);
    if (!force && pcoCache.key === key) {
      if (pcoCache.loading || pcoCache.data) return;
      if (pcoCache.error && Date.now() - pcoCache.at < 20000) return;
    }
    var A = window.PlannerAuth;
    if (!A || !A.isSignedIn()) {
      pcoCache = { key: key, at: Date.now(), loading: false, data: null, error: 'Sign in again to load the plan items.' };
      refreshOpen();
      return;
    }
    pcoCache = { key: key, at: Date.now(), loading: true, data: null, error: '' };
    refreshOpen();
    A.apiToken().then(function (token) {
      if (!token) throw new Error('signin');
      return fetch(PCO_API, {
        method: 'POST',
        headers: { apikey: ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pco-plan', plan_id: String(plan.id), date: String(plan.date) }),
        cache: 'no-store'
      });
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (out) {
        return { status: res.status, out: out };
      });
    }).then(function (r) {
      if (pcoCache.key !== key) return;
      if (r.status === 401) {
        pcoCache = { key: key, at: Date.now(), loading: false, data: null, error: 'Your sign-in ended. Reload the planner and sign in again.' };
      } else if (!r.out || !r.out.ok) {
        pcoCache = { key: key, at: Date.now(), loading: false, data: null, error: (r.out && r.out.message) || 'Could not load the plan items right now.' };
      } else {
        pcoCache = { key: key, at: Date.now(), loading: false, data: r.out, error: '' };
      }
      refreshOpen();
    }).catch(function () {
      if (pcoCache.key !== key) return;
      pcoCache = { key: key, at: Date.now(), loading: false, data: null, error: 'Could not reach the planner server. Check the connection and try again.' };
      refreshOpen();
    });
  }
  function pcoTimes(plan, data) {
    var out = [];
    function add(iso) {
      var txt = fmtTimeIso(iso);
      if (txt && out.indexOf(txt) === -1) out.push(txt);
    }
    if (data && Array.isArray(data.service_times) && data.service_times.length) {
      var svc = data.service_times.filter(function (t) { return t && String(t.time_type || '').toLowerCase() === 'service'; });
      var list = svc.length ? svc : data.service_times;
      list.forEach(function (t) { if (t && t.starts_at) add(t.starts_at); });
    }
    if (!out.length && plan && Array.isArray(plan.times)) {
      var feedSvc = plan.times.filter(function (t) { return t && t.startsAt && String(t.timeType || 'service').toLowerCase() === 'service'; });
      feedSvc.sort(function (a, b) { return Date.parse(a.startsAt) - Date.parse(b.startsAt); });
      feedSvc.forEach(function (t) { add(t.startsAt); });
    }
    return out;
  }
  function stripNotePrefix(content, cat) {
    var s = String(content == null ? '' : content).trim();
    if (!cat) return s;
    var names = [cat, 'Lights', 'Lighting', 'Director', 'Audio/Visual', 'Audio / Visual', 'Audio', 'AV']
      .filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < names.length; i++) {
      var nm = names[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp('^\\s*' + nm + '\\s*[:\\-\u2013\u2014]\\s*', 'i');
      if (re.test(s)) { s = s.replace(re, ''); break; }
    }
    return s.trim();
  }
  function pcoItems(data) {
    var items = Array.isArray(data && data.items) ? data.items : [];
    if (!items.length) return '<p class="tday-pco__msg">This plan has no items yet.</p>';
    var html = '<ul class="tday-pco__items">';
    items.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var time = it.starts_at ? fmtTimeIso(it.starts_at) : '';
      var title = String(it.title || 'Untitled item');
      var desc = String(it.description == null ? '' : it.description).trim();
      var notes = (Array.isArray(it.notes) ? it.notes : []).filter(function (n) {
        return n && (String(n.content == null ? '' : n.content).trim() || String(n.category_name || '').trim());
      });
      var timeHtml = time ? '<span class="tday-pco__time">' + esc(time) + '</span>' : '';
      if (!desc && !notes.length) {
        html += '<li class="tday-pco__item"><div class="tday-pco__row">' + timeHtml +
          '<span class="tday-pco__ititle">' + esc(title) + '</span></div></li>';
        return;
      }
      var detail = '';
      if (desc) detail += '<p class="tday-pco__desc">' + esc(desc) + '</p>';
      if (notes.length) {
        var noteHtml = notes.map(function (n) {
          var cat = String(n.category_name || '').trim();
          var val = stripNotePrefix(n.content, cat);
          if (!val && !cat) return '';
          return '<div class="tday-note"><dt>' + esc(cat || 'Note') + '</dt><dd>' + esc(val || '') + '</dd></div>';
        }).join('');
        if (noteHtml) detail += '<dl class="tday-notes">' + noteHtml + '</dl>';
      }
      html += '<li class="tday-pco__item"><details>' +
        '<summary>' + timeHtml +
          '<span class="tday-pco__ititle">' + esc(title) + '</span>' +
          '<span class="tday-pco__more">' + (notes.length ? 'Notes' : 'Details') + '</span>' +
          '<svg class="tday-pco__chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>' +
        '</summary>' +
        '<div class="tday-pco__detail">' + detail + '</div>' +
      '</details></li>';
    });
    html += '</ul>';
    return html;
  }

  /* ---------- section builders ---------- */
  function secHead(iconName, title, countText) {
    return '<div class="tday-sec__head">' +
      '<span class="tday-sec__icon" aria-hidden="true">' + sym(iconName) + '</span>' +
      '<h3 class="tday-sec__title">' + esc(title) + '</h3>' +
      (countText ? '<span class="tday-sec__count">' + esc(countText) + '</span>' : '') +
    '</div>';
  }
  function kpiTile(cls, label, num, sub, viz, warn) {
    return '<div class="tday-kpi tday-kpi--' + cls + (warn ? ' is-warn' : '') + '">' +
      '<span class="tday-kpi__label">' + esc(label) + '</span>' +
      '<span class="tday-kpi__num">' + esc(num) + '</span>' +
      (sub ? '<span class="tday-kpi__sub">' + esc(sub) + '</span>' : '') +
      (viz ? '<span class="tday-kpi__viz" aria-hidden="true">' + viz + '</span>' : '') +
    '</div>';
  }

  function evItem(e, timeText, cls, tag) {
    return '<li class="tday-ev' + cls + '">' +
      '<span class="tday-ev__time">' + esc(timeText) + '</span>' +
      '<span class="tday-ev__body">' +
        '<span class="tday-ev__row"><span class="tday-ev__title">' + esc(e.title || 'Untitled event') + '</span>' + (tag || '') + '</span>' +
        '<span class="tday-ev__meta"><i class="tday-ev__dot" style="--c:' + evColor(e) + '"></i>' + esc(evLabel(e)) + '</span>' +
      '</span>' +
    '</li>';
  }

  function timelineSection(events) {
    var html = '<section class="tday-sec" aria-labelledby="tdayCalH">' +
      '<div class="tday-sec__head">' +
        '<span class="tday-sec__icon" aria-hidden="true">' + sym('cal') + '</span>' +
        '<h3 class="tday-sec__title" id="tdayCalH">Today&rsquo;s calendar</h3>' +
        (events.length ? '<span class="tday-sec__count">' + events.length + (events.length === 1 ? ' event' : ' events') + '</span>' : '') +
      '</div>';
    if (!events.length) {
      return html + '<p class="tday-empty">Nothing on the calendar today. A quiet day is a gift.</p></section>';
    }
    var t = eventTimeline(events);
    var list = '<ul class="tday-tl">';
    t.allDay.forEach(function (e) {
      list += evItem(e, 'All day', ' is-allday', '');
    });
    t.timed.forEach(function (e, i) {
      var cls = '', tag = '';
      if (i === t.curIdx) {
        cls = ' is-now';
        tag = '<span class="tday-tag tday-tag--now">Now</span>';
      } else if (i === t.nextIdx) {
        cls = ' is-next';
        tag = '<span class="tday-tag tday-tag--next">Next</span>';
      } else if (minuteOf(e.time) + EVENT_MINUTES <= t.now) {
        cls = ' is-past';
      }
      list += evItem(e, fmtTime(e.time), cls, tag);
    });
    list += '</ul>';
    return html + list + '</section>';
  }

  function taskRow(r, today) {
    var overdue = r.due < today;
    var duePill = overdue
      ? '<span class="pill is-late">Overdue \u00b7 ' + esc(shortDate(r.due)) + '</span>'
      : '<span class="pill is-today">Due today</span>';
    var chips = '';
    if (r.priority) {
      var pr = r.priority.toLowerCase();
      var pc = pr === 'high' ? ' tday-chip--high' : pr === 'medium' ? ' tday-chip--med' : '';
      chips += '<span class="tday-chip' + pc + '">' + esc(r.priority) + ' priority</span>';
    }
    if (r.area) chips += '<span class="tday-chip">' + esc(r.area) + '</span>';
    var box = r.source === 'notion'
      ? '<input type="checkbox" data-today-notion="' + esc(r.id) + '" aria-label="Mark ' + esc(r.text) + ' done">'
      : '<input type="checkbox" data-check="task" data-id="' + esc(r.id) + '" aria-label="Mark ' + esc(r.text) + ' done">';
    return '<li class="tday-task' + (overdue ? ' is-late' : '') + '">' +
      '<label class="tday-check">' + box + '</label>' +
      '<div class="tday-task__body">' +
        '<p class="tday-task__text">' + esc(r.text) + '</p>' +
        '<div class="tday-task__meta">' + duePill + chips + '</div>' +
      '</div>' +
    '</li>';
  }

  function tasksSection(tasks, today) {
    var total = tasks.notion.length + tasks.local.length;
    var html = '<section class="tday-sec" aria-labelledby="tdayTaskH">' +
      '<div class="tday-sec__head">' +
        '<span class="tday-sec__icon" aria-hidden="true">' + sym('check-sq') + '</span>' +
        '<h3 class="tday-sec__title" id="tdayTaskH">Tasks for today</h3>' +
        (total ? '<span class="tday-sec__count">' + total + (total === 1 ? ' task' : ' tasks') + '</span>' : '') +
      '</div>';
    if (!total) {
      var line = tasks.liveNotion ? 'Nothing due today. You are all clear.' : 'Nothing due today. Notion tasks are not connected yet.';
      return html + '<p class="tday-empty">' + esc(line) + '</p></section>';
    }
    var rows = tasks.notion.concat(tasks.local).sort(taskOrder);
    html += '<ul class="tday-tasks">' + rows.map(function (r) { return taskRow(r, today); }).join('') + '</ul>';
    return html + '</section>';
  }

  function pcoSection(plan) {
    var html = '<section class="tday-sec" aria-labelledby="tdayPcoH">' +
      '<div class="tday-sec__head">' +
        '<span class="tday-sec__icon" aria-hidden="true">' + sym('sun') + '</span>' +
        '<h3 class="tday-sec__title" id="tdayPcoH">Planning Center</h3>' +
      '</div>';
    if (!plan) {
      var line = S.feed.hasLive('pco') ? 'No service plan for today.' : 'Planning Center is not connected yet.';
      return html + '<p class="tday-empty">' + esc(line) + '</p></section>';
    }
    var key = String(plan.id) + '|' + String(plan.date);
    var cache = pcoCache.key === key ? pcoCache : null;
    var apiData = cache && cache.data ? cache.data : null;
    var times = pcoTimes(plan, apiData);
    var title = String(plan.title || '').trim();
    var timesHtml = times.length
      ? '<div class="tday-pco__times"><span class="pco__label">Service times</span>' +
          times.map(function (t) { return '<span class="pco__time">' + esc(t) + '</span>'; }).join('') +
        '</div>'
      : '';
    var card = '<div class="tday-pco">' +
      '<div class="tday-pco__top"><div>' +
        '<p class="tday-pco__kicker">Greer 9am &amp; 11am Service</p>' +
        '<h4 class="tday-pco__title' + (title ? '' : ' is-quiet') + '">' + esc(title || 'Service plan for today') + '</h4>' +
      '</div><span class="srctag">Planning Center</span></div>' +
      timesHtml;
    if (cache && cache.loading) {
      card += '<p class="tday-pco__msg">Loading plan items\u2026</p>';
    } else if (cache && cache.error) {
      card += '<p class="tday-pco__msg is-err" role="status">' + esc(cache.error) +
        ' <button type="button" class="tday-pco__retry" data-action="today-pco-retry">Try again</button></p>';
    } else if (apiData) {
      card += pcoItems(apiData);
    } else {
      card += '<p class="tday-pco__msg">Loading plan items\u2026</p>';
    }
    card += '</div>';
    return html + card + '</section>';
  }

  function kpiRow(events, tasks, today) {
    var html = '';
    if (can('calendar')) {
      var t = eventTimeline(events);
      var sub;
      if (!events.length) sub = 'Nothing scheduled';
      else if (t.curIdx !== -1) sub = 'Now: ' + trunc(t.timed[t.curIdx].title, 36);
      else if (t.nextIdx !== -1) sub = 'Next: ' + trunc(t.timed[t.nextIdx].title, 30) + ' \u00b7 ' + fmtTime(t.timed[t.nextIdx].time);
      else if (t.timed.length) sub = 'All done for today';
      else sub = t.allDay.length === 1 ? 'One all-day event' : 'All-day events only';
      var dots = events.slice(0, 8).map(function (e) {
        return '<i class="tday-dot" style="--c:' + evColor(e) + '"></i>';
      }).join('') + (events.length > 8 ? '<span class="tday-dotmore">+' + (events.length - 8) + '</span>' : '');
      html += kpiTile('events', 'Events today', String(events.length), sub, dots, false);
    }
    if (tasks) {
      var total = tasks.dueToday + tasks.overdue;
      var tsub = total ? tasks.dueToday + ' due today' + (tasks.overdue ? ' \u00b7 ' + tasks.overdue + ' overdue' : '') : 'All clear';
      var tviz = '';
      if (total > 0) {
        var latePct = Math.round((tasks.overdue / total) * 100);
        tviz = '<span class="tday-bar tday-bar--tasks"><i class="is-late" style="width:' + latePct + '%"></i><i class="is-today" style="width:' + (100 - latePct) + '%"></i></span>';
      }
      html += kpiTile('tasks', 'Tasks due', String(total), tsub, tviz, tasks.overdue > 0);
    }
    if (can('calendar')) {
      var st = dayStats(events);
      html += kpiTile('free', 'Free time left', st.freeText, 'Until 10 PM', '<span class="tday-bar tday-bar--free"><i style="width:' + st.freePct + '%"></i></span>', false);
      var loadSub = st.timedCount
        ? fmtHours(st.booked) + ' booked \u00b7 ' + st.timedCount + ' timed ' + (st.timedCount === 1 ? 'event' : 'events') + ' \u00b7 1 h each'
        : 'No timed events';
      var loadCls = 'load' + (st.level === 2 ? ' is-steady' : st.level === 3 ? ' is-busy' : '');
      var segs = '';
      for (var i = 1; i <= 3; i++) segs += '<i' + (st.level >= i ? ' class="is-on"' : '') + '></i>';
      html += kpiTile(loadCls, 'Workload', st.loadLabel, loadSub, '<span class="tday-load">' + segs + '</span>', false);
    }
    return html;
  }

  /* ---------- weather ---------- */
  function renderWeather() {
    var el = $id('tdayWx');
    if (!el) return;
    var w = window.PlannerWeather && window.PlannerWeather.current ? window.PlannerWeather.current() : null;
    if (!w) {
      el.hidden = true;
      el.innerHTML = '';
      el.removeAttribute('aria-label');
      return;
    }
    el.hidden = false;
    el.innerHTML = '<span class="tday-wx__icon">' + w.icon + '</span>' +
      '<span class="tday-wx__temp">' + Math.round(w.t) + '\u00b0</span>' +
      '<span class="tday-wx__meta">' + esc(w.label) + ' \u00b7 H ' + Math.round(w.hi) + '\u00b0 L ' + Math.round(w.lo) + '\u00b0</span>';
    el.setAttribute('aria-label', 'Weather in Greer: ' + w.label + ', ' + Math.round(w.t) + ' degrees, high ' + Math.round(w.hi) + ', low ' + Math.round(w.lo));
  }

  /* ---------- dialog ---------- */
  var dlg = null;

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'tdaydlg';
    dlg.id = 'todayDialog';
    dlg.setAttribute('aria-labelledby', 'tdayTitle');
    dlg.innerHTML =
      '<div class="tday__wrap">' +
        '<header class="tday__head">' +
          '<div class="tday__headtop">' +
            '<p class="tday__kicker">Today at a glance</p>' +
            '<button type="button" class="iconbtn iconbtn--sm" data-action="today-close" aria-label="Close Today report">' + sym('x') + '</button>' +
          '</div>' +
          '<h2 class="tday__title" id="tdayTitle">Today</h2>' +
          '<div class="tday__subrow">' +
            '<p class="tday__greet" id="tdayGreet"></p>' +
            '<div class="tday__wx" id="tdayWx" role="img" aria-label="Weather in Greer" hidden></div>' +
          '</div>' +
        '</header>' +
        '<div class="tday__body" id="todayBody" tabindex="-1"></div>' +
        '<footer class="tday__foot">' +
          '<span class="tday__footnote" id="todayUpdated"></span>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="today-close">Close</button>' +
        '</footer>' +
      '</div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    return dlg;
  }

  function render(initial) {
    if (!dlg) return;
    var today = U.todayISO();
    var titleEl = $id('tdayTitle'), greetEl = $id('tdayGreet'), body = $id('todayBody');
    if (!titleEl || !greetEl || !body) return;
    titleEl.textContent = longDate(today);
    var nm = personName();
    greetEl.textContent = greetingNow() + (nm ? ', ' + nm : '') + '.';
    renderWeather();

    var scroll = initial ? 0 : body.scrollTop;
    var events = can('calendar') ? S.events.list(today) : [];
    var tasks = can('tasks') ? todayTasks(today) : null;
    var plan = can('worship') ? todayPcoPlan(today) : null;

    var html = '';
    var kpis = kpiRow(events, tasks, today);
    if (kpis) html += '<div class="tday-kpis">' + kpis + '</div>';
    if (can('calendar')) html += timelineSection(events);
    if (tasks) html += tasksSection(tasks, today);
    if (can('worship')) html += pcoSection(plan);
    body.innerHTML = html;
    body.scrollTop = scroll;

    var upd = $id('todayUpdated');
    if (upd) upd.textContent = 'Updated ' + fmtTimeIso(new Date().toISOString());

    if (plan) fetchPco(plan, false);
  }

  function refreshOpen() {
    if (dlg && dlg.open) render(false);
  }

  function open() {
    ensureDialog();
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', '');
    }
    render(true);
    if (window.PlannerWeather && window.PlannerWeather.refresh) {
      try { window.PlannerWeather.refresh(); } catch (e) { /* ignore */ }
    }
    setTimeout(function () {
      if (!dlg || !dlg.open) return;
      var b = dlg.querySelector('[data-action="today-close"]');
      if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }, 70);
  }
  function close() {
    if (!dlg) return;
    if (typeof dlg.close === 'function') { if (dlg.open) dlg.close(); }
    else dlg.removeAttribute('open');
  }

  /* ---------- wiring ---------- */
  function start() {
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!t) return;
      var a = t.dataset.action;
      if (a === 'today-open') { e.preventDefault(); open(); }
      else if (a === 'today-close') { close(); }
      else if (a === 'today-pco-retry') {
        var p = todayPcoPlan(U.todayISO());
        pcoCache = { key: '', at: 0, loading: false, data: null, error: '' };
        if (p) fetchPco(p, true);
      }
    });
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('input[data-today-notion]')) return;
      var id = t.getAttribute('data-today-notion');
      var api = window.PlannerNotionTasks;
      if (t.checked) {
        if (!api || !api.ready() || !api.markDone(id, { undo: true })) {
          t.checked = false;
          if (window.PlannerUI && window.PlannerUI.toast) window.PlannerUI.toast('Notion is not ready yet. Try again in a moment.');
        }
      } else {
        t.checked = true;
      }
    });
    S.subscribe(refreshOpen);
    if (S.feed.onUpdate) S.feed.onUpdate(refreshOpen);
    if (S.sync.onUpdate) S.sync.onUpdate(refreshOpen);
    window.addEventListener('planner:weather', refreshOpen);
    if (window.PlannerUI && window.PlannerUI.registerRerender) window.PlannerUI.registerRerender(refreshOpen);
    setInterval(refreshOpen, 60000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
