/* Will's Planner — Home tab (the hub). Small KPI cards from the tabs this
   person can open: an icon, a label, a number, a short bit of context, a
   progress bar where it helps, and a small cheer line. Tap a card to open
   that tab. Reads only local planner data and the feed; bank counts come
   from budget-api action "stats" (counts and month totals only, no bank
   details) and only when the Budget tab is allowed. */
window.PlannerHub = (function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S.util;
  var SPARK = '\u2726';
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
    var items = S.getState().goals;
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
    var cheer = opts.cheer || '';
    var pct = opts.pct;
    var subHtml = opts.subHtml || (sub ? esc(sub) : '');
    var aria = 'Open ' + (opts.name || label) + ': ' + main + (sub ? '. ' + stripTags(sub) : '') + '.';
    return '<button type="button" class="hubcard' + tone + '" data-action="tab-go" data-tab="' + tab + '" aria-label="' + esc(aria) + '">' +
      '<span class="hubcard__top">' + iconHtml + '<span class="hubcard__label">' + esc(label) + (opts.labelIcon ? '<span class="hubcard__daylight" aria-hidden="true">' + opts.labelIcon + '</span>' : '') + '</span><span class="hubcard__arrow" aria-hidden="true">' + sym('chev-r') + '</span></span>' +
      '<span class="hubcard__num">' + esc(main) + '</span>' +
      (subHtml ? '<span class="hubcard__sub">' + subHtml + '</span>' : '') +
      (typeof pct === 'number' ? '<span class="hubcard__bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' : '') +
      (cheer ? '<span class="hubcard__cheer"><span class="hubcard__spark" aria-hidden="true">' + SPARK + '</span>' + esc(cheer) + '</span>' : '') +
    '</button>';
  }

  function renderBudgetCard() {
    var slot = $id('hubBudgetSlot');
    if (!slot) return;
    var main = '\u2014', sub = '', cheer = '', pct = null;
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
      if (stats.uncategorized > 0 || over) {
        warn = true;
        cheer = over ? 'A little over this month. One small trim helps.' : 'A few taps and it is tidy.';
      } else {
        clear = true;
        cheer = 'All tidy. Nice work!';
      }
    } else if (statsErr) {
      sub = 'Could not load the budget counts';
    } else {
      sub = 'Loading\u2026';
    }
    slot.innerHTML = card('budget', iconSym('wallet'), main, 'Uncategorized charges', sub, { warn: warn, clear: clear, cheer: cheer, pct: pct });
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
    var html = '';

    if (can('calendar')) {
      var c = calCounts();
      var d = parseDate(today);
      var hour = new Date().getHours();
      var sub = longDay(today) + ' \u00b7 ' + c.week + (c.week === 1 ? ' event' : ' events') + ' in the next 7 days';
      var cheer = c.today > 0 ? 'Make today count.' : (c.week > 0 ? 'Room to breathe today.' : 'A clear day. Take a slow breath.');
      html += card('calendar', iconDate(d.getDate()), String(c.today), greetingNow(), sub, {
        name: 'Calendar', clear: c.today === 0, cheer: cheer,
        labelIcon: sym(hour >= 6 && hour < 19 ? 'sun' : 'moon')
      });
    }
    if (can('tasks')) {
      var t = taskCounts();
      var tsub = t.due ? (t.late ? t.late + ' overdue \u00b7 ' : '') + t.today + ' due today' : 'Nothing due today';
      var tcheer = !t.due ? 'All clear. Go enjoy the day.' : (t.late ? 'Start with one small task. You will feel better.' : 'Today\u2019s list is yours to win.');
      var tpct = t.totalToday > 0 ? pctOf(t.doneToday, t.totalToday) : null;
      if (tpct !== null && t.doneToday > 0) tsub += ' \u00b7 ' + t.doneToday + ' done';
      html += card('tasks', iconSym(t.late ? 'flame' : 'check-sq'), String(t.due), t.due === 1 ? 'Task due today or late' : 'Tasks due today or late', tsub, {
        warn: t.late > 0, clear: t.due === 0, cheer: tcheer, pct: tpct
      });
    }
    if (can('budget')) html += '<span id="hubBudgetSlot" class="hubcardwrap"></span>';
    if (can('worship')) {
      var w = worshipCounts();
      if (!w) {
        html += card('worship', iconPco(), '\u2014', 'Next Sunday', 'No Sunday planned yet', { cheer: 'Plan the songs, prepare the heart.' });
      } else if (w.isToday && w.times) {
        var wsub = esc(w.times) + (w.nextIso
          ? ' \u00b7 <span class="hubcard__count" data-countdown="' + esc(w.nextIso) + '">' + esc(countdownText(w.nextIso)) + '</span>'
          : ' \u00b7 all done for today');
        html += card('worship', iconPco(), 'Today', 'Sunday services', stripTags(wsub), {
          subHtml: wsub, pct: w.pct, name: 'Worship', cheer: 'Ready the songs, ready the heart.'
        });
      } else {
        var wline = (w.kind === 'local' ? w.title + ' \u00b7 ' + w.detail : w.detail);
        html += card('worship', iconPco(), shortDate(w.when), 'Next Sunday', wline, {
          pct: w.pct, cheer: 'Ready the songs, ready the heart.'
        });
      }
    }
    if (can('home')) {
      var h = homeCounts();
      var hsub = h.overdue ? h.overdue + ' overdue \u00b7 ' + h.week + ' due in 7 days' : h.week + ' due in the next 7 days';
      var hcheer = h.overdue ? 'One small fix now saves a big one later.' : 'Home is in good hands.';
      html += card('home', iconSym(h.isCar ? 'wrench' : 'home'), String(h.total), h.total === 1 ? 'House & car item' : 'House & car items', hsub, {
        warn: h.overdue > 0, clear: h.overdue === 0, cheer: hcheer
      });
    }
    if (can('family')) {
      var f = familyCounts();
      var fcheer = f.next ? 'Something to look forward to.' : 'Make time for the people you love.';
      html += card('family', iconSym('heart'), String(f.count), f.count === 1 ? 'Family item ahead' : 'Family items ahead', f.next ? 'Next: ' + f.next.title + ' \u00b7 ' + shortDate(f.next.date) : 'Nothing coming up', { cheer: fcheer });
    }
    if (can('habits')) {
      var hb = habitCounts();
      var hcheer = hb.done === hb.total ? 'Full house today. Well done!' : (hb.done === 0 ? 'Small steps count. Start with one.' : 'Keep the streak going.');
      var hsub = (hb.done === hb.total ? 'All done' : (hb.total - hb.done) + ' left today') + (hb.best > 0 ? ' \u00b7 best streak ' + hb.best + (hb.best === 1 ? ' day' : ' days') : '');
      html += card('habits', iconSym(hb.best >= 3 ? 'flame' : 'leaf'), hb.done + '/' + hb.total, 'Habits done today', hsub, {
        pct: pctOf(hb.done, hb.total), clear: hb.done === hb.total, cheer: hcheer
      });
    }
    if (can('goals')) {
      var g = goalCounts();
      var gcheer = !g.total ? 'Dream it. Then write it down.' : (g.done === g.total ? 'Every goal checked off. Amazing!' : (g.done > 0 ? 'One step closer. Keep going.' : 'One small step today moves it forward.'));
      html += card('goals', iconSym('target'), String(g.done), g.done === 1 ? 'Goal reached' : 'Goals reached', g.total ? g.open + ' open \u00b7 ' + g.total + ' total' : 'No goals yet', {
        pct: pctOf(g.done, g.total), clear: g.total > 0 && g.open === 0, cheer: gcheer
      });
    }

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
      setInterval(tickCountdowns, 30000);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
    else ready();
  }

  return { render: renderAll, onShow: onShow, refreshStats: refreshStats };
})();
