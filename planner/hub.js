/* Will's Planner — Home tab (the hub). Small counts from the tabs this person
   can open, as cards. Tap a card to open that tab. Reads only local planner
   data and the feed; bank counts come from budget-api action "stats" (counts
   only, no bank details) and only when the Budget tab is allowed. */
window.PlannerHub = (function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S.util;
  var DAY = 86400000;
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function $id(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function icon(name) {
    return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function can(tab) {
    return !!(window.PlannerTabs && window.PlannerTabs.canOpen(tab));
  }
  function diffDays(iso) {
    return Math.round((U.parseISO(iso) - U.parseISO(U.todayISO())) / DAY);
  }
  function shortDate(iso) {
    var d = U.parseISO(iso);
    return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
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
        stats = { uncategorized: Number(res.uncategorized) || 0, accounts: Number(res.accounts) || 0, linked: Number(res.linked) || 0 };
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
    var nt = live ? S.feed.notionTasks().filter(function (x) { return x && x.text; }) : [];
    nt.forEach(function (x) { open.push({ due: U.isDate(x.due) ? x.due : '' }); });
    S.getState().tasks.forEach(function (x) {
      if (x.done || (live && x.demo)) return;
      open.push({ due: U.isDate(x.due) ? x.due : '' });
    });
    var due = open.filter(function (x) { return x.due && x.due <= today; });
    var late = due.filter(function (x) { return x.due < today; }).length;
    return { due: due.length, today: due.length - late, late: late };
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
      var songsLeft = lw.songs.filter(function (x) { return !x.done; }).length;
      var prepLeft = lw.prep.filter(function (x) { return !x.done; }).length;
      return { when: lw.date, title: lw.title || 'Sunday plan', detail: songsLeft + (songsLeft === 1 ? ' song' : ' songs') + ' left \u00b7 ' + prepLeft + ' prep left', count: local.length };
    }
    if (pp) {
      return { when: pp.date, title: pp.title || 'Theme to come', detail: 'Planning Center plan', count: plans.length };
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
    return { total: items.length, overdue: overdue, week: week };
  }

  function familyCounts() {
    var today = U.todayISO();
    var up = S.getState().family.filter(function (f) { return f.date >= today; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { count: up.length, next: up[0] || null };
  }

  function habitCounts() {
    var log = S.getState().habits.log[U.todayISO()] || {};
    var done = 0;
    S.HABITS.forEach(function (h) { if (log[h.id]) done += 1; });
    return { done: done, total: S.HABITS.length };
  }

  function goalCounts() {
    var items = S.getState().goals;
    var done = items.filter(function (g) { return g.done; }).length;
    return { total: items.length, done: done, open: items.length - done };
  }

  /* ---------- card HTML ---------- */
  function card(tab, iconName, main, label, sub, tone) {
    return '<button type="button" class="hubcard' + (tone ? ' ' + tone : '') + '" data-action="tab-go" data-tab="' + tab + '" aria-label="Open ' + esc(label) + '">' +
      '<span class="hubcard__top"><span class="hubcard__icon">' + icon(iconName) + '</span><span class="hubcard__arrow" aria-hidden="true">' + icon('chev-r') + '</span></span>' +
      '<span class="hubcard__num">' + esc(main) + '</span>' +
      '<span class="hubcard__label">' + esc(label) + '</span>' +
      (sub ? '<span class="hubcard__sub">' + esc(sub) + '</span>' : '') +
    '</button>';
  }

  function renderBudgetCard() {
    var slot = $id('hubBudgetSlot');
    if (!slot) return;
    var main = '\u2014', sub = '';
    var tone = '';
    if (stats) {
      main = String(stats.uncategorized);
      sub = stats.linked ? stats.accounts + (stats.accounts === 1 ? ' bank account linked' : ' bank accounts linked') : 'No bank linked yet';
      if (stats.uncategorized > 0) tone = 'is-warn';
    } else if (statsErr) {
      sub = 'Could not load the budget counts';
    } else {
      sub = 'Loading\u2026';
    }
    slot.innerHTML = card('budget', 'wallet', main, 'Uncategorized charges', sub, tone);
  }

  function render() {
    var body = $id('hubBody');
    if (!body) return;
    var html = '';

    if (can('calendar')) {
      var c = calCounts();
      html += card('calendar', 'cal', String(c.today), c.today === 1 ? 'Event today' : 'Events today', c.week + (c.week === 1 ? ' event' : ' events') + ' in the next 7 days');
    }
    if (can('tasks')) {
      var t = taskCounts();
      var tsub = t.due ? (t.late ? t.late + ' overdue \u00b7 ' : '') + t.today + ' due today' : 'Nothing due today';
      html += card('tasks', 'check-sq', String(t.due), t.due === 1 ? 'Task due today or late' : 'Tasks due today or late', tsub, t.late ? 'is-warn' : '');
    }
    if (can('budget')) html += '<span id="hubBudgetSlot" class="hubcardwrap"></span>';
    if (can('worship')) {
      var w = worshipCounts();
      html += w
        ? card('worship', 'sun', shortDate(w.when), 'Next Sunday', w.title + ' \u00b7 ' + w.detail)
        : card('worship', 'sun', '\u2014', 'Next Sunday', 'No Sunday planned yet');
    }
    if (can('home')) {
      var h = homeCounts();
      var hsub = h.overdue ? h.overdue + ' overdue \u00b7 ' + h.week + ' due in 7 days' : h.week + ' due in the next 7 days';
      html += card('home', 'home', String(h.total), h.total === 1 ? 'House & car item' : 'House & car items', hsub, h.overdue ? 'is-warn' : '');
    }
    if (can('family')) {
      var f = familyCounts();
      html += card('family', 'heart', String(f.count), f.count === 1 ? 'Family item ahead' : 'Family items ahead', f.next ? 'Next: ' + f.next.title + ' \u00b7 ' + shortDate(f.next.date) : 'Nothing coming up');
    }
    if (can('habits')) {
      var hb = habitCounts();
      html += card('habits', 'drop', hb.done + '/' + hb.total, 'Habits done today', hb.done === hb.total ? 'All done' : (hb.total - hb.done) + ' left today');
    }
    if (can('goals')) {
      var g = goalCounts();
      html += card('goals', 'flag', String(g.done), g.total === 1 ? 'Goal reached' : 'Goals reached', g.total ? g.open + ' open \u00b7 ' + g.total + ' total' : 'No goals yet');
    }

    if (!html) html = '<p class="hubempty">No tabs are open for this email yet. Ask Will to give access.</p>';
    body.innerHTML = '<div class="hubgrid">' + html + '</div>';
    renderBudgetCard();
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
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
    else ready();
  }

  return { render: renderAll, onShow: onShow, refreshStats: refreshStats };
})();
