/* Will's Planner — Home tab (the hub). KPI cards from the tabs this
   person can open: a big icon, a label, a number, a short bit of context
   and a progress bar where it helps. Tap a card to open that tab.
   Reads only local planner data and the feed; bank counts come
   from budget-api action "stats" (counts and month totals only, no bank
   details) and only when the Budget tab is allowed. */
window.PlannerHub = (function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S.util;
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function $id(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function stripTags(s) { return String(s == null ? '' : s).replace(/<[^>]*>/g, ''); }
  function sym(name) {
    return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function can(tab) {
    return !!(window.PlannerTabs && window.PlannerTabs.canOpen(tab));
  }
  function parseDate(iso) { return U.parseISO(iso); }
  function shortDate(iso) {
    var d = parseDate(iso);
    return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function longDay(iso) {
    var d = parseDate(iso);
    return WEEKDAYS[d.getDay()] + ', ' + MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function pctOf(part, whole) {
    if (!whole || whole <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
  }
  function money(n) {
    var v = Math.round(Number(n) || 0);
    return '$' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function timeText(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + (m ? ':' + pad(m) : '') + ' ' + ap;
  }
  function countdownText(iso) {
    var diff = Date.parse(iso) - Date.now();
    if (isNaN(diff)) return '';
    if (diff <= 0) return 'starting now';
    var mins = Math.round(diff / 60000);
    if (mins < 60) return 'in ' + Math.max(1, mins) + ' min';
    var hrs = Math.floor(mins / 60), rem = mins % 60;
    if (hrs < 24) return 'in ' + hrs + 'h' + (rem ? ' ' + rem + 'm' : '');
    var days = Math.round(hrs / 24);
    return 'in ' + days + (days === 1 ? ' day' : ' days');
  }
  function greetingNow() {
    var h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }

  /* ---------- budget counts (cached a short time) ---------- */
  var stats = null, statsAt = 0, statsBusy = false, statsErr = false;

  function overrides() {
    var m = {};
    S.getState().txcat.forEach(function (x) { if (x && x.id) m[x.id] = x.cat; });
    return m;
  }
  function loadStats(force) {
    if (!can('budget') || !window.PlannerAuth || !window.PlannerAuth.isSignedIn()) return;
    if (statsBusy) return;
    if (!force && stats && Date.now() - statsAt < 60000) return;
    statsBusy = true;
    S.budgetApi.call('stats', { overrides: overrides() }).then(function (res) {
      statsBusy = false;
      if (res && res.ok) {
        stats = {
          uncategorized: Number(res.uncategorized) || 0,
          accounts: Number(res.accounts) || 0,
          linked: Number(res.linked) || 0,
          spent: Number(res.spent) || 0,
          budget: Number(res.budget) || 0
        };
        statsAt = Date.now();
        statsErr = false;
      } else {
        statsErr = true;
      }
      renderBudgetCard();
    }).catch(function () {
      statsBusy = false;
      statsErr = true;
      renderBudgetCard();
    });
  }

  /* ---------- counts ---------- */
  function calCounts() {
    var today = U.todayISO();
    var week = U.addDaysISO(today, 7);
    var list = S.events.list();
    var t = 0, w = 0;
    list.forEach(function (e) {
      if (e.date === today) t += 1;
      if (e.date >= today && e.date <= week) w += 1;
    });
    return { today: t, week: w };
  }

  function taskCounts() {
    var today = U.todayISO();
    var live = S.feed.hasLive('notion_tasks');
    var open = [];
    var doneToday = 0, totalToday = 0;
    var nt = live ? S.feed.notionTasks().filter(function (x) { return x && x.text; }) : [];
    nt.forEach(function (x) {
      var d = U.isDate(x.due) ? x.due : '';
      open.push({ due: d });
      if (d === today) totalToday += 1;
    });
    S.getState().tasks.forEach(function (x) {
      if (live && x.demo) return;
      var d = U.isDate(x.due) ? x.due : '';
      if (x.due === today) { totalToday += 1; if (x.done) doneToday += 1; }
      if (x.done) return;
      open.push({ due: d });
    });
    var due = open.filter(function (x) { return x.due && x.due <= today; });
    var late = due.filter(function (x) { return x.due < today; }).length;
    return { due: due.length, today: due.length - late, late: late, doneToday: doneToday, totalToday: totalToday };
  }

  function pcoServiceTimes(p) {
    return (Array.isArray(p.times) ? p.times : [])
      .filter(function (t) { return t && t.startsAt && t.timeType === 'service' && !isNaN(Date.parse(t.startsAt)); })
      .sort(function (a, b) { return Date.parse(a.startsAt) - Date.parse(b.startsAt); });
  }

  function worshipCounts() {
    var today = U.todayISO();
    var livePco = S.feed.hasLive('pco');
    var local = S.getState().worship.filter(function (w) { return !(livePco && w.demo) && w.date >= today; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var plans = livePco ? S.feed.pcoPlans().filter(function (p) { return p && U.isDate(p.date) && p.date >= today; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }) : [];
    var lw = local[0] || null;
    var pp = plans[0] || null;
    if (lw && (!pp || lw.date <= pp.date)) {
      var songsTotal = lw.songs.length;
      var songsDone = lw.songs.filter(function (x) { return x.done; }).length;
      var prepLeft = lw.prep.filter(function (x) { return !x.done; }).length;
      var detail = songsTotal ? songsDone + ' of ' + songsTotal + ' songs ready' : 'Sunday plan';
      return {
        when: lw.date, title: lw.title || 'Sunday plan', detail: detail, count: local.length, kind: 'local',
        pct: songsTotal ? pctOf(songsDone, songsTotal) : null, isToday: lw.date === today
      };
    }
    if (pp) {
      var svc = pcoServiceTimes(pp);
      var now = Date.now();
      var upcoming = svc.filter(function (t) { return Date.parse(t.startsAt) > now; });
      var songs = Array.isArray(pp.songs) ? pp.songs.length : 0;
      return {
        when: pp.date, title: pp.title || 'Theme to come',
        detail: songs ? songs + ' songs \u00b7 Planning Center plan' : 'Planning Center plan',
        count: plans.length, kind: 'pco', pct: null, isToday: pp.date === today,
        times: svc.map(function (t) { return timeText(t.startsAt); }).join(' \u00b7 '),
        nextIso: upcoming.length ? upcoming[0].startsAt : ''
      };
    }
    return null;
  }

  function homeCounts() {
    var today = U.todayISO();
    var items = S.getState().home;
    var overdue = 0, week = 0;
    items.forEach(function (h) {
      if (!h.due) return;
      if (h.due < today) overdue += 1;
      else if (h.due <= U.addDaysISO(today, 7)) week += 1;
    });
    var soon = items.filter(function (h) { return h.due && h.due <= U.addDaysISO(today, 7); })
      .sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; })[0] || null;
    var isCar = !!(soon && (soon.group === 'tundra' || soon.group === 'odyssey'));
    return { total: items.length, overdue: overdue, week: week, isCar: isCar };
  }

  function familyCounts() {
    var today = U.todayISO();
    var up = S.getState().family.filter(function (f) { return f.date >= today; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { count: up.length, next: up[0] || null };
  }

  function habitStreak(id, log, today) {
    var d = parseDate(today);
    var e = log[U.iso(d)];
    if (!(e && e[id])) d = U.addDays(d, -1);
    var n = 0, guard = 0;
    while (guard++ < 400) {
      var entry = log[U.iso(d)];
      if (!(entry && entry[id])) break;
      n += 1;
      d = U.addDays(d, -1);
    }
    return n;
  }

  function habitCounts() {
    var today = U.todayISO();
    var log = S.getState().habits.log;
    var dayLog = log[today] || {};
    var done = 0, best = 0;
    S.HABITS.forEach(function (h) {
      if (dayLog[h.id]) done += 1;
      var n = habitStreak(h.id, log, today);
      if (n > best) best = n;
    });
    return { done: done, total: S.HABITS.length, best: best };
  }

  function goalCounts() {
    var items = S.getState().goals.filter(U.goalVisible);
    var done = items.filter(function (g) { return g.done; }).length;
    return { total: items.length, done: done, open: items.length - done };
  }

  /* ---------- card icons ---------- */
  function iconSym(name, extra) {
    return '<span class="hubcard__icon' + (extra ? ' ' + extra : '') + '" aria-hidden="true">' + sym(name) + '</span>';
  }
  function iconDate(dayNum) {
    return '<span class="hubcard__icon hubcard__icon--date" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24"><rect x="3.2" y="4.2" width="17.6" height="16.6" rx="3.4" fill="rgba(122,214,166,0.18)" stroke="currentColor" stroke-width="1.6"/>' +
      '<path d="M3.2 9.3h17.6" stroke="currentColor" stroke-width="1.6"/>' +
      '<text x="12" y="17.4" text-anchor="middle" font-size="9.4" font-weight="700">' + esc(dayNum) + '</text></svg></span>';
  }
  function iconPco() {
    return '<span class="hubcard__icon hubcard__icon--pco" aria-hidden="true">' +
      '<svg viewBox="0 0 30 24"><text x="15" y="16.2" text-anchor="middle" font-size="10.6" font-weight="700" letter-spacing="-0.3">pco</text></svg></span>';
  }

  /* ---------- card HTML ---------- */
  function card(tab, iconHtml, main, label, sub, opts) {
    opts = opts || {};
    var tone = (opts.warn ? ' is-warn' : '') + (opts.clear ? ' is-clear' : '');
    var pct = opts.pct;
    var subHtml = opts.subHtml || (sub ? esc(sub) : '');
    var aria = 'Open ' + (opts.name || label) + ': ' + main + (sub ? '. ' + stripTags(sub) : '') + '.';
    return '<button type="button" class="hubcard' + tone + '" data-action="tab-go" data-tab="' + tab + '" data-widget="' + tab + '" aria-label="' + esc(aria) + '">' +
      '<span class="hubcard__top">' + iconHtml + '<span class="hubcard__arrow" aria-hidden="true">' + sym('chev-r') + '</span></span>' +
      '<span class="hubcard__label">' + esc(label) + (opts.labelIcon ? '<span class="hubcard__daylight" aria-hidden="true">' + opts.labelIcon + '</span>' : '') + '</span>' +
      '<span class="hubcard__num">' + esc(main) + '</span>' +
      (subHtml ? '<span class="hubcard__sub">' + subHtml + '</span>' : '') +
      (typeof pct === 'number' ? '<span class="hubcard__bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' : '') +
    '</button>';
  }

  /* ---------- Home widgets: each person's own cards and order ---------- */
  var WIDGET_IDS = ['calendar', 'tasks', 'budget', 'worship', 'home', 'family', 'habits', 'goals'];
  var WIDGET_META = {
    calendar: { name: 'Calendar', icon: 'cal' },
    tasks: { name: 'Tasks', icon: 'check-sq' },
    budget: { name: 'Budget', icon: 'wallet' },
    worship: { name: 'Worship', icon: 'sun' },
    home: { name: 'House & car', icon: 'home' },
    family: { name: 'Family', icon: 'heart' },
    habits: { name: 'Daily habits', icon: 'drop' },
    goals: { name: 'Goals', icon: 'flag' }
  };
  var widgetDlg = null;
  var widgetDraft = [];

  function authApi() { return window.PlannerAuth || null; }
  function accessibleWidgets() {
    return WIDGET_IDS.filter(function (id) { return can(id); });
  }
  function savedWidgets() {
    var A = authApi();
    return A && A.widgets ? A.widgets() : [];
  }
  function visibleWidgets() {
    var avail = accessibleWidgets();
    var saved = savedWidgets();
    if (!saved || !saved.length) return avail;
    var out = [];
    saved.forEach(function (id) { if (avail.indexOf(id) !== -1 && out.indexOf(id) === -1) out.push(id); });
    return out.length ? out : avail;
  }
  function fullWidgetOrder() {
    var avail = accessibleWidgets();
    var saved = savedWidgets();
    if (!saved || !saved.length) return avail.map(function (id) { return { id: id, on: true }; });
    var out = [];
    saved.forEach(function (id) {
      if (avail.indexOf(id) !== -1 && !out.some(function (x) { return x.id === id; })) out.push({ id: id, on: true });
    });
    avail.forEach(function (id) {
      if (!out.some(function (x) { return x.id === id; })) out.push({ id: id, on: false });
    });
    return out.length ? out : avail.map(function (id) { return { id: id, on: true }; });
  }
  function renderWidgetList() {
    var list = $id('widgetList');
    if (!list) return;
    var onCount = widgetDraft.filter(function (x) { return x.on; }).length;
    list.innerHTML = widgetDraft.map(function (w, i) {
      var meta = WIDGET_META[w.id] || { name: w.id, icon: 'grid' };
      var lastOn = w.on && onCount <= 1;
      return '<li class="widgetrow' + (w.on ? '' : ' is-off') + '" data-widget="' + w.id + '">' +
        '<label class="widgetrow__check">' +
          '<input type="checkbox" data-widget-toggle data-widget="' + w.id + '"' + (w.on ? ' checked' : '') + (lastOn ? ' disabled' : '') + ' aria-label="Show ' + esc(meta.name) + ' card">' +
          '<span class="widgetrow__icon" data-widget="' + w.id + '" aria-hidden="true">' + sym(meta.icon) + '</span>' +
          '<span class="widgetrow__name">' + esc(meta.name) + '</span>' +
        '</label>' +
        '<span class="widgetrow__btns">' +
          '<button type="button" class="iconbtn iconbtn--sm" data-action="widget-up" data-widget="' + w.id + '" aria-label="Move ' + esc(meta.name) + ' up"' + (i === 0 ? ' disabled' : '') + '>' + sym('up') + '</button>' +
          '<button type="button" class="iconbtn iconbtn--sm" data-action="widget-down" data-widget="' + w.id + '" aria-label="Move ' + esc(meta.name) + ' down"' + (i === widgetDraft.length - 1 ? ' disabled' : '') + '>' + sym('down') + '</button>' +
        '</span>' +
      '</li>';
    }).join('');
  }
  function saveWidgetDraft() {
    var A = authApi();
    if (!A || !A.saveWidgets) return;
    var visible = widgetDraft.filter(function (x) { return x.on; }).map(function (x) { return x.id; });
    A.saveWidgets(visible).then(function (r) {
      if (r && r.ok) {
        render();
        return;
      }
      widgetDraft = fullWidgetOrder();
      renderWidgetList();
      render();
      if (window.PlannerUI && window.PlannerUI.toast) window.PlannerUI.toast((r && r.message) || 'Could not save your widgets. Try again.');
    });
  }
  function openWidgets() {
    widgetDlg = $id('widgetDialog');
    if (!widgetDlg) return;
    widgetDraft = fullWidgetOrder();
    renderWidgetList();
    if (typeof widgetDlg.showModal === 'function') { if (!widgetDlg.open) widgetDlg.showModal(); }
    else widgetDlg.setAttribute('open', '');
  }
  function closeWidgets() {
    if (!widgetDlg) widgetDlg = $id('widgetDialog');
    if (!widgetDlg) return;
    if (typeof widgetDlg.close === 'function') widgetDlg.close();
    else widgetDlg.removeAttribute('open');
  }

  function renderBudgetCard() {
    var slot = $id('hubBudgetSlot');
    if (!slot) return;
    var main = '\u2014', sub = '', pct = null;
    var warn = false, clear = false;
    if (stats) {
      main = String(stats.uncategorized);
      var over = stats.budget > 0 && stats.spent > stats.budget;
      if (stats.budget > 0) {
        sub = money(stats.spent) + ' of ' + money(stats.budget) + ' spent this month';
        pct = pctOf(stats.spent, stats.budget);
        if (over) pct = 100;
      } else {
        sub = stats.linked ? stats.accounts + (stats.accounts === 1 ? ' bank account linked' : ' bank accounts linked') : 'No bank linked yet';
      }
      if (stats.uncategorized > 0 || over) warn = true;
      else clear = true;
    } else if (statsErr) {
      sub = 'Could not load the budget counts';
    } else {
      sub = 'Loading\u2026';
    }
    slot.innerHTML = card('budget', iconSym('wallet'), main, 'Uncategorized charges', sub, { warn: warn, clear: clear, pct: pct });
  }

  function tickCountdowns() {
    var list = document.querySelectorAll('[data-countdown]');
    for (var i = 0; i < list.length; i++) {
      var t = countdownText(list[i].getAttribute('data-countdown'));
      if (t) list[i].textContent = t;
    }
  }

  function render() {
    var body = $id('hubBody');
    if (!body) return;
    var today = U.todayISO();
    var builders = {
      calendar: function () {
        var c = calCounts();
        var d = parseDate(today);
        var hour = new Date().getHours();
        var sub = longDay(today) + ' \u00b7 ' + c.week + (c.week === 1 ? ' event' : ' events') + ' in the next 7 days';
        return card('calendar', iconDate(d.getDate()), String(c.today), greetingNow(), sub, {
          name: 'Calendar', clear: c.today === 0,
          labelIcon: sym(hour >= 6 && hour < 19 ? 'sun' : 'moon')
        });
      },
      tasks: function () {
        var t = taskCounts();
        var tsub = t.due ? (t.late ? t.late + ' overdue \u00b7 ' : '') + t.today + ' due today' : 'Nothing due today';
        var tpct = t.totalToday > 0 ? pctOf(t.doneToday, t.totalToday) : null;
        if (tpct !== null && t.doneToday > 0) tsub += ' \u00b7 ' + t.doneToday + ' done';
        return card('tasks', iconSym(t.late ? 'flame' : 'check-sq'), String(t.due), t.due === 1 ? 'Task due today or late' : 'Tasks due today or late', tsub, {
          warn: t.late > 0, clear: t.due === 0, pct: tpct
        });
      },
      budget: function () { return '<span id="hubBudgetSlot" class="hubcardwrap"></span>'; },
      worship: function () {
        var w = worshipCounts();
        if (!w) return card('worship', iconPco(), '\u2014', 'Next Sunday', 'No Sunday planned yet');
        if (w.isToday && w.times) {
          var wsub = esc(w.times) + (w.nextIso
            ? ' \u00b7 <span class="hubcard__count" data-countdown="' + esc(w.nextIso) + '">' + esc(countdownText(w.nextIso)) + '</span>'
            : ' \u00b7 all done for today');
          return card('worship', iconPco(), 'Today', 'Sunday services', stripTags(wsub), {
            subHtml: wsub, pct: w.pct, name: 'Worship'
          });
        }
        var wline = (w.kind === 'local' ? w.title + ' \u00b7 ' + w.detail : w.detail);
        return card('worship', iconPco(), shortDate(w.when), 'Next Sunday', wline, { pct: w.pct });
      },
      home: function () {
        var h = homeCounts();
        var hsub = h.overdue ? h.overdue + ' overdue \u00b7 ' + h.week + ' due in 7 days' : h.week + ' due in the next 7 days';
        return card('home', iconSym(h.isCar ? 'wrench' : 'home'), String(h.total), h.total === 1 ? 'House & car item' : 'House & car items', hsub, {
          warn: h.overdue > 0, clear: h.overdue === 0
        });
      },
      family: function () {
        var f = familyCounts();
        return card('family', iconSym('heart'), String(f.count), f.count === 1 ? 'Family item ahead' : 'Family items ahead', f.next ? 'Next: ' + f.next.title + ' \u00b7 ' + shortDate(f.next.date) : 'Nothing coming up');
      },
      habits: function () {
        var hb = habitCounts();
        var hsub = (hb.done === hb.total ? 'All done' : (hb.total - hb.done) + ' left today') + (hb.best > 0 ? ' \u00b7 best streak ' + hb.best + (hb.best === 1 ? ' day' : ' days') : '');
        return card('habits', iconSym(hb.best >= 3 ? 'flame' : 'leaf'), hb.done + '/' + hb.total, 'Habits done today', hsub, {
          pct: pctOf(hb.done, hb.total), clear: hb.done === hb.total
        });
      },
      goals: function () {
        var g = goalCounts();
        return card('goals', iconSym('target'), String(g.done), g.done === 1 ? 'Goal reached' : 'Goals reached', g.total ? g.open + ' open \u00b7 ' + g.total + ' total' : 'No goals yet', {
          pct: pctOf(g.done, g.total), clear: g.total > 0 && g.open === 0
        });
      }
    };
    var ids = visibleWidgets();
    var html = ids.map(function (id) { return builders[id] ? builders[id]() : ''; }).join('');

    if (!html) html = '<p class="hubempty">No tabs are open for this email yet. Ask Will to give access.</p>';
    body.innerHTML = '<div class="hubgrid">' + html + '</div>';
    renderBudgetCard();
    tickCountdowns();
  }

  function renderAll() {
    render();
    loadStats(false);
  }

  function onShow() {
    render();
    loadStats(false);
  }

  /* Fresh counts after a change on a tab, or after the feed/sync updates. */
  function refreshStats() { loadStats(true); }

  if (typeof document !== 'undefined') {
    var ready = function () {
      render();
      loadStats(true);
      if (window.PlannerUI && window.PlannerUI.registerRerender) {
        window.PlannerUI.registerRerender(function () { render(); loadStats(false); });
      }
      S.subscribe(function () { render(); });
      window.addEventListener('planner:widgets', function () { render(); });
      window.addEventListener('planner:access', function () { render(); });
      document.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
        if (!t) return;
        var a = t.dataset.action;
        if (a === 'widgets-open') { openWidgets(); return; }
        if (a === 'widgets-close') { closeWidgets(); return; }
        if (a === 'widgets-reset') {
          widgetDraft = accessibleWidgets().map(function (id) { return { id: id, on: true }; });
          renderWidgetList();
          saveWidgetDraft();
          return;
        }
        if (a === 'widget-up' || a === 'widget-down') {
          var id = t.dataset.widget;
          var i = widgetDraft.findIndex(function (x) { return x.id === id; });
          var j = i + (a === 'widget-up' ? -1 : 1);
          if (i < 0 || j < 0 || j >= widgetDraft.length) return;
          var tmp = widgetDraft[i]; widgetDraft[i] = widgetDraft[j]; widgetDraft[j] = tmp;
          renderWidgetList();
          saveWidgetDraft();
        }
      });
      var wlist = $id('widgetList');
      if (wlist) {
        wlist.addEventListener('change', function (e) {
          var cb = e.target && e.target.closest ? e.target.closest('input[data-widget-toggle]') : null;
          if (!cb) return;
          var id = cb.dataset.widget;
          var item = widgetDraft.filter(function (x) { return x.id === id; })[0];
          if (!item) return;
          var onCount = widgetDraft.filter(function (x) { return x.on; }).length;
          if (item.on && !cb.checked && onCount <= 1) { cb.checked = true; return; }
          item.on = cb.checked;
          renderWidgetList();
          saveWidgetDraft();
        });
      }
      var wdlg = $id('widgetDialog');
      if (wdlg) {
        wdlg.addEventListener('click', function (e) {
          if (e.target === wdlg) closeWidgets();
        });
      }
      setInterval(tickCountdowns, 30000);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
    else ready();
  }

  return { render: renderAll, onShow: onShow, refreshStats: refreshStats };
})();
