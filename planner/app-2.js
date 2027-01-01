/* Will's Planner — worship, house and car, family, tasks, habits. Needs app.js first. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S.util;
  var UI = window.PlannerUI;
  var DAY = 86400000;

  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var WEEK_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  function $id(id) { return document.getElementById(id); }
  function $sel(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function icon(name, cls) {
    return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function reduceMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  var today2 = U.todayISO();
  var habitWeek = 0;
  var goalError = '';
  var toast = UI.toast;

  /* ---------- date text helpers ---------- */
  function diffDays(iso) { return Math.round((U.parseISO(iso) - U.parseISO(today2)) / DAY); }
  function longDate(iso) {
    var d = U.parseISO(iso);
    return WEEKDAYS[d.getDay()] + ', ' + MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function shortDate(iso) {
    var d = U.parseISO(iso);
    return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function relDay(iso) {
    var n = diffDays(iso);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    if (n > 1) return 'In ' + n + ' days';
    return Math.abs(n) + ' days ago';
  }
  function dueText(iso) {
    var n = diffDays(iso);
    if (n === 0) return 'Due today';
    if (n === 1) return 'Due tomorrow';
    if (n === -1) return '1 day overdue';
    if (n < 0) return Math.abs(n) + ' days overdue';
    if (n <= 45) return 'In ' + n + ' days';
    return shortDate(iso);
  }
  function pillClass(iso) {
    var n = diffDays(iso);
    if (n === 0) return 'is-today';
    if (n < 0) return 'is-late';
    if (n <= 7) return 'is-soon';
    return '';
  }

  function refocus(selector) {
    requestAnimationFrame(function () {
      var el = $sel(selector);
      if (!el) return;
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    });
  }
  function focusNew(selector) {
    requestAnimationFrame(function () {
      var el = $sel(selector);
      if (!el) return;
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
      if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    });
  }

  /* =========================================================
     HOUSE & CAR
     ========================================================= */
  function homeRow(it) {
    var pill = it.due ? '<span class="pill ' + pillClass(it.due) + '">' + esc(dueText(it.due)) + '</span>' : '';
    return '<li class="dueitem">' +
      '<div class="dueitem__grow">' +
        '<input type="text" class="itemtext" data-edit="homeTitle" data-id="' + esc(it.id) + '" value="' + esc(it.title) + '" placeholder="What needs doing" aria-label="Chore or maintenance name" maxlength="90" autocomplete="off">' +
        '<input type="text" class="metatext" data-edit="homeMeta" data-id="' + esc(it.id) + '" value="' + esc(it.meta) + '" placeholder="How often (e.g. every 3 months)" aria-label="How often" maxlength="70" autocomplete="off">' +
      '</div>' +
      '<div class="dueitem__when">' + pill +
        '<input type="date" class="dateplain" data-change="homeDue" data-id="' + esc(it.id) + '" value="' + (it.due || '') + '" aria-label="Next due date for ' + esc(it.title || 'this item') + '">' +
      '</div>' +
      '<button type="button" class="delbtn" data-action="del-item" data-kind="home" data-id="' + esc(it.id) + '" aria-label="Delete ' + esc(it.title || 'item') + '">' + icon('trash') + '</button>' +
    '</li>';
  }

  function renderHome() {
    var items = S.getState().home;
    var html = '';
    S.HOME_GROUPS.forEach(function (g, gi) {
      var list = items.filter(function (x) { return x.group === g.id; }).sort(function (a, b) {
        var ad = a.due || '9999-12-31', bd = b.due || '9999-12-31';
        return ad < bd ? -1 : ad > bd ? 1 : 0;
      });
      html += '<div class="hgroup' + (gi ? ' hgroup--veh' : '') + '">' +
        '<h3 class="grouptitle">' + icon(g.id === 'house' ? 'home' : 'car') + '<span>' + esc(g.label) + '</span></h3>' +
        (list.length ? '<ul class="duelist">' + list.map(homeRow).join('') + '</ul>' : '<p class="empty empty--sm">Nothing on the list yet.</p>') +
        '<button type="button" class="addbtn addbtn--sm" data-action="add-home" data-group="' + g.id + '">' + icon('plus') + ' ' + (g.id === 'house' ? 'Add a chore' : 'Add maintenance') + '</button>' +
      '</div>';
    });
    $id('homeBody').innerHTML = html;
  }

  /* =========================================================
     FAMILY
     ========================================================= */
  function familyRow(it) {
    var t = S.familyType(it.type);
    var isPast = it.date < today2;
    return '<li class="famitem' + (isPast ? ' is-past' : '') + '" style="--c:' + t.color + '">' +
      '<span class="famdot" aria-hidden="true"></span>' +
      '<div class="famitem__grow">' +
        '<input type="text" class="itemtext" data-edit="familyTitle" data-id="' + esc(it.id) + '" value="' + esc(it.title) + '" placeholder="What is happening" aria-label="Family item" maxlength="90" autocomplete="off">' +
        '<div class="famitem__meta">' +
          '<input type="date" class="dateplain" data-change="familyDate" data-id="' + esc(it.id) + '" value="' + it.date + '" aria-label="Date for ' + esc(it.title || 'this item') + '">' +
          '<select class="typesel" data-change="familyType" data-id="' + esc(it.id) + '" aria-label="Type">' +
            S.FAMILY_TYPES.map(function (o) { return '<option value="' + o.id + '"' + (o.id === it.type ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') +
          '</select>' +
          '<span class="rel">' + esc(relDay(it.date)) + '</span>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="delbtn" data-action="del-item" data-kind="family" data-id="' + esc(it.id) + '" aria-label="Delete ' + esc(it.title || 'item') + '">' + icon('trash') + '</button>' +
    '</li>';
  }

  function renderFamily() {
    var items = S.getState().family.slice();
    var upcoming = items.filter(function (x) { return x.date >= today2; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var past = items.filter(function (x) { return x.date < today2; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var html = upcoming.length
      ? '<ul class="famlist">' + upcoming.map(familyRow).join('') + '</ul>'
      : '<p class="empty">Nothing coming up yet. Add a school day, playdate, birthday or date night.</p>';
    if (past.length) html += '<p class="sublabel">Past</p><ul class="famlist">' + past.map(familyRow).join('') + '</ul>';
    html += '<button type="button" class="addbtn addbtn--wide" data-action="add-family">' + icon('plus') + ' Add a family item</button>';
    $id('familyBody').innerHTML = html;
  }

  /* =========================================================
     TASKS
     ========================================================= */
  function taskRow(it) {
    var pill = it.due && !it.done ? '<span class="pill ' + pillClass(it.due) + '">' + esc(dueText(it.due)) + '</span>' : '';
    return '<li class="task' + (it.done ? ' is-done' : '') + '">' +
      '<label class="check"><input type="checkbox" data-check="task" data-id="' + esc(it.id) + '"' + (it.done ? ' checked' : '') + ' aria-label="Mark ' + esc(it.text || 'task') + ' done"></label>' +
      '<div class="task__grow">' +
        '<input type="text" class="checktext" data-edit="taskText" data-id="' + esc(it.id) + '" value="' + esc(it.text) + '" placeholder="What needs doing" aria-label="Task" maxlength="120" autocomplete="off">' +
        '<div class="task__meta">' + pill +
          '<input type="date" class="dateplain" data-change="taskDue" data-id="' + esc(it.id) + '" value="' + (it.due || '') + '" aria-label="Due date">' +
        '</div>' +
      '</div>' +
      '<button type="button" class="delbtn" data-action="del-item" data-kind="task" data-id="' + esc(it.id) + '" aria-label="Delete task">' + icon('trash') + '</button>' +
    '</li>';
  }

  /* Open tasks from Notion (read-only). Tap the Notion tag to open the task there. */
  function notionRow(t) {
    var due = U.isDate(t.due) ? t.due : '';
    var pill = due ? '<span class="pill ' + pillClass(due) + '">' + esc(dueText(due)) + '</span>' : '';
    return '<li class="task task--ext">' +
      '<span class="extmark" aria-hidden="true">' + icon('note') + '</span>' +
      '<div class="task__grow">' +
        '<p class="exttext">' + esc(t.text || 'Untitled task') + '</p>' +
        '<div class="task__meta">' + pill +
          (due ? '<span class="rel">' + shortDate(due) + '</span>' : '') +
          (t.area ? '<span class="rel">' + esc(t.area) + '</span>' : '') +
        '</div>' +
      '</div>' +
      (t.url ? '<a class="srctag srctag--link" href="' + esc(t.url) + '" target="_blank" rel="noopener" aria-label="Open this task in Notion">Notion</a>' : '<span class="srctag">Notion</span>') +
    '</li>';
  }

  function renderTasks() {
    var liveNotion = S.feed.hasLive('notion_tasks');
    var nt = liveNotion ? S.feed.notionTasks().filter(function (t) { return t && t.text; }).slice().sort(function (a, b) {
      var ad = U.isDate(a.due) ? a.due : '9999-12-31', bd = U.isDate(b.due) ? b.due : '9999-12-31';
      return ad < bd ? -1 : ad > bd ? 1 : 0;
    }) : [];
    /* Demo tasks step aside when Notion is live; local tasks Will typed stay. */
    var items = S.getState().tasks.filter(function (x) { return !(liveNotion && x.demo); });
    var open = items.filter(function (x) { return !x.done; }).sort(function (a, b) {
      var ad = a.due || '9999-12-31', bd = b.due || '9999-12-31';
      return ad < bd ? -1 : ad > bd ? 1 : 0;
    });
    var done = items.filter(function (x) { return x.done; });
    var FL = window.PlannerFold;
    function foldUl(listCls, key, id, arr, rowFn, noun) {
      return '<ul class="' + listCls + (FL ? ' foldlist' + FL.cls(key) : '') + '"' + (FL ? FL.listAttrs(key, id) : '') + '>' + arr.map(rowFn).join('') + '</ul>' +
        (FL ? FL.button(key, arr.length, id, noun) : '');
    }
    var html = '';
    if (nt.length) {
      html += '<p class="sublabel">From Notion <span>' + nt.length + '</span></p>' + foldUl('tasklist', 'tasks-notion', 'taskListNotion', nt, notionRow, 'tasks');
    }
    if (open.length) {
      if (nt.length) html += '<p class="sublabel">Your tasks</p>';
      html += foldUl('tasklist', 'tasks-open', 'taskListMine', open, taskRow, 'tasks');
    }
    if (!open.length && !nt.length) {
      html += '<div class="alldone">' + icon('check') + '<p>All clear. Nothing open right now.</p></div>';
    }
    if (done.length) {
      html += '<p class="sublabel">Done <span>' + done.length + '</span></p>' + foldUl('tasklist tasklist--done', 'tasks-done', 'taskListDone', done, taskRow, 'tasks');
    }
    html += '<button type="button" class="addbtn addbtn--wide" data-action="add-task">' + icon('plus') + ' Add a task</button>';
    $id('tasksBody').innerHTML = html;
  }

  /* =========================================================
     GOALS
     ========================================================= */
  function goalRow(g) {
    var shared = !!g.shared;
    return '<li class="task goal' + (g.done ? ' is-done' : '') + (shared ? ' is-shared' : '') + '" data-goal="' + esc(g.id) + '">' +
      '<label class="check"><input type="checkbox" data-check="goal" data-id="' + esc(g.id) + '"' + (g.done ? ' checked' : '') + ' aria-label="Mark ' + esc(g.text || 'goal') + ' done"></label>' +
      '<div class="task__grow">' +
        '<div class="goal__line">' +
          '<input type="text" class="checktext" data-edit="goalText" data-id="' + esc(g.id) + '" value="' + esc(g.text) + '" placeholder="What are you working toward" aria-label="Goal" maxlength="200" autocomplete="off">' +
          (shared ? '<span class="goaltag" title="Shown on both accounts">Shared</span>' : '') +
        '</div>' +
        '<label class="goalshare"><input type="checkbox" data-check="goalShared" data-id="' + esc(g.id) + '"' + (shared ? ' checked' : '') + '><span>Shared</span></label>' +
      '</div>' +
      '<button type="button" class="delbtn" data-action="del-item" data-kind="goal" data-id="' + esc(g.id) + '" aria-label="Delete goal">' + icon('trash') + '</button>' +
    '</li>';
  }

  function setGoalError(msg) {
    var next = msg || '';
    var changed = next !== goalError;
    goalError = next;
    var el = $id('goalMsg');
    if (el) {
      el.textContent = goalError;
      el.hidden = !goalError;
    }
    if (changed && goalError) toast(goalError);
  }

  function saveGoal() {
    S.save();
    if (S.didSaveFail && S.didSaveFail()) {
      setGoalError('Could not save that goal on this device. Check your browser storage and try again.');
      return false;
    }
    if (goalError) setGoalError('');
    return true;
  }

  function renderGoals() {
    var items = S.getState().goals.filter(U.goalVisible);
    var open = items.filter(function (g) { return !g.done; });
    var done = items.filter(function (g) { return g.done; });
    var html = '';
    if (open.length) html += '<ul class="tasklist goallist">' + open.map(goalRow).join('') + '</ul>';
    if (!open.length && !done.length) {
      html += '<p class="empty">No goals yet. Add a long-term goal to keep it in view.</p>';
    }
    if (done.length) {
      html += '<p class="sublabel">Reached <span>' + done.length + '</span></p><ul class="tasklist tasklist--done goallist">' + done.map(goalRow).join('') + '</ul>';
    }
    html += '<button type="button" class="addbtn addbtn--wide" data-action="add-goal">' + icon('plus') + ' Add a goal</button>';
    html += '<p class="goalmsg" id="goalMsg" role="alert"' + (goalError ? '' : ' hidden') + '>' + esc(goalError) + '</p>';
    $id('goalsBody').innerHTML = html;
  }

  /* =========================================================
     HABITS
     ========================================================= */
  function weekDays(offset) {
    var t = U.parseISO(today2);
    var start = U.addDays(t, -t.getDay() + offset * 7);
    var out = [];
    for (var i = 0; i < 7; i++) out.push(U.iso(U.addDays(start, i)));
    return out;
  }
  function habitStreak(habit, log) {
    var d = U.parseISO(today2);
    var e = log[U.iso(d)];
    if (!(e && e[habit])) d = U.addDays(d, -1);
    var n = 0;
    var guard = 0;
    while (guard++ < 400) {
      var entry = log[U.iso(d)];
      if (!(entry && entry[habit])) break;
      n++;
      d = U.addDays(d, -1);
    }
    return n;
  }
  function weekLabel(offset) {
    if (offset === 0) return 'This week';
    if (offset === -1) return 'Last week';
    if (offset === 1) return 'Next week';
    return offset < 0 ? Math.abs(offset) + ' weeks ago' : 'In ' + offset + ' weeks';
  }

  function renderHabits() {
    var log = S.getState().habits.log;
    var days = weekDays(habitWeek);
    var range = shortDate(days[0]) + ' \u2013 ' + shortDate(days[6]);
    var isThis = habitWeek === 0;

    var head = '<div class="habhead">' +
      '<div><p class="habweek">' + esc(weekLabel(habitWeek)) + '</p><p class="habrange">' + range + '</p></div>' +
      '<div class="habnav">' +
        '<button type="button" class="iconbtn iconbtn--sm" data-action="habit-prev" aria-label="Previous week">' + icon('chev-l') + '</button>' +
        '<button type="button" class="todaybtn todaybtn--sm" data-action="habit-today"' + (isThis ? ' disabled' : '') + '>This week</button>' +
        '<button type="button" class="iconbtn iconbtn--sm" data-action="habit-next" aria-label="Next week"' + (habitWeek >= 0 ? ' disabled' : '') + '>' + icon('chev-r') + '</button>' +
      '</div>' +
    '</div>';

    var dayHead = '<div class="habdayshead" aria-hidden="true">' + days.map(function (ds) {
      var d = U.parseISO(ds);
      return '<span class="habday' + (ds === today2 ? ' is-today' : '') + '"><b>' + WEEK_INITIAL[d.getDay()] + '</b><em>' + d.getDate() + '</em></span>';
    }).join('') + '</div>';

    var rows = S.HABITS.map(function (h) {
      var n = habitStreak(h.id, log);
      var cells = days.map(function (ds) {
        var on = !!(log[ds] && log[ds][h.id]);
        var future = ds > today2;
        return '<button type="button" class="habcell' + (on ? ' is-on' : '') + (ds === today2 ? ' is-today' : '') + '"' +
          ' data-action="habit-toggle" data-habit="' + h.id + '" data-date="' + ds + '" aria-pressed="' + on + '"' +
          ' aria-label="' + esc(h.label + ' on ' + longDate(ds)) + '"' + (future ? ' disabled' : '') + ' style="--c:' + h.color + '">' +
          icon('check') + '</button>';
      }).join('');
      return '<div class="habitrow">' +
        '<div class="habitrow__top">' +
          '<span class="habitrow__name"><strong>' + h.label + '</strong><small>' + h.meta + '</small></span>' +
          (n > 0 ? '<span class="streak" aria-label="' + n + ' day streak">' + n + '-day streak</span>' : '<span class="streak streak--none">Start a streak</span>') +
        '</div>' +
        '<div class="habitrow__days">' + cells + '</div>' +
      '</div>';
    }).join('');

    var entryToday = log[today2] || {};
    var side = '<aside class="habitside">' +
      '<label class="winfield">' +
        '<span class="winfield__label">Today&rsquo;s small win</span>' +
        '<textarea class="winfield__input" data-habit-win rows="2" maxlength="140" placeholder="One good thing from today&hellip;" aria-label="Today\'s small win">' + esc(entryToday.winText || '') + '</textarea>' +
      '</label>' +
      '<p class="habhint">Tap a circle to tick a habit for that day. A streak counts back from today, or from yesterday while today is still open.</p>' +
    '</aside>';

    $id('habitsBody').innerHTML = '<div class="card habitcard"><div class="habitweek">' + head + dayHead + rows + '</div>' + side + '</div>';
  }

  /* =========================================================
     EDIT HANDLERS
     ========================================================= */
  function findWorship(id) { return S.getState().worship.filter(function (w) { return w.id === id; })[0] || null; }
  function findHome(id) { return S.getState().home.filter(function (x) { return x.id === id; })[0] || null; }
  function findFamily(id) { return S.getState().family.filter(function (x) { return x.id === id; })[0] || null; }
  function findTask(id) { return S.getState().tasks.filter(function (x) { return x.id === id; })[0] || null; }
  function findGoal(id) { return S.getState().goals.filter(function (x) { return x.id === id && U.goalVisible(x); })[0] || null; }

  function updateText(kind, parent, id, value) {
    if (kind === 'worshipTitle') {
      var w = findWorship(id); if (w) w.title = value.slice(0, 90);
    } else if (kind === 'song' || kind === 'prep') {
      var sun = findWorship(parent); if (!sun) return;
      var arr = kind === 'song' ? sun.songs : sun.prep;
      var it = arr.filter(function (x) { return x.id === id; })[0];
      if (it) it.text = value.slice(0, 120);
    } else if (kind === 'homeTitle') {
      var h = findHome(id); if (h) h.title = value.slice(0, 90);
    } else if (kind === 'homeMeta') {
      var h2 = findHome(id); if (h2) h2.meta = value.slice(0, 70);
    } else if (kind === 'familyTitle') {
      var f = findFamily(id); if (f) f.title = value.slice(0, 90);
    } else if (kind === 'taskText') {
      var t = findTask(id); if (t) t.text = value.slice(0, 120);
    } else if (kind === 'goalText') {
      var g = findGoal(id); if (g) g.text = value.slice(0, 200);
    }
  }

  function onInput(e) {
    var t = e.target;
    if (t.dataset && t.dataset.edit) {
      updateText(t.dataset.edit, t.dataset.parent || '', t.dataset.id, t.value);
      if (t.dataset.edit === 'goalText') saveGoal();
      else S.save();
      return;
    }
    if (t.hasAttribute && t.hasAttribute('data-habit-win')) {
      var log = S.getState().habits.log;
      var entry = log[today2] || (log[today2] = { water: false, sleep: false, workout: false, win: false, winText: '' });
      entry.winText = t.value.slice(0, 140);
      if (entry.winText.trim() !== '') entry.win = true;
      S.save();
      /* Keep focus in the text area: update today's tick directly. */
      var cell = $sel('.habcell[data-habit="win"][data-date="' + today2 + '"]');
      if (cell) {
        cell.classList.toggle('is-on', !!entry.win);
        cell.setAttribute('aria-pressed', entry.win ? 'true' : 'false');
      }
    }
  }

  function onCheckChange(t) {
    var kind = t.dataset.check;
    if (kind === 'song' || kind === 'prep') {
      var w = findWorship(t.dataset.parent); if (!w) return;
      var arr = kind === 'song' ? w.songs : w.prep;
      var it = arr.filter(function (x) { return x.id === t.dataset.id; })[0];
      if (!it) return;
      it.done = t.checked;
      S.save();
      UI.renderWorship();
      refocus('input[type="checkbox"][data-check="' + kind + '"][data-id="' + t.dataset.id + '"]');
      toast(t.checked ? (kind === 'song' ? 'Song marked ready' : 'Prep step done') : (kind === 'song' ? 'Song marked not ready' : 'Prep step reopened'));
    } else if (kind === 'task') {
      var task = findTask(t.dataset.id); if (!task) return;
      task.done = t.checked;
      S.save();
      renderTasks();
      UI.renderHero();
      refocus('input[type="checkbox"][data-check="task"][data-id="' + t.dataset.id + '"]');
      toast(t.checked ? 'Task done' : 'Task reopened');
    } else if (kind === 'goal') {
      var goal = findGoal(t.dataset.id); if (!goal) return;
      goal.done = t.checked;
      var doneOk = saveGoal();
      renderGoals();
      refocus('input[type="checkbox"][data-check="goal"][data-id="' + t.dataset.id + '"]');
      if (doneOk) toast(t.checked ? 'Goal reached' : 'Goal reopened');
    } else if (kind === 'goalShared') {
      var sharedGoal = findGoal(t.dataset.id); if (!sharedGoal) return;
      sharedGoal.shared = !!t.checked;
      if (!sharedGoal.owner) sharedGoal.owner = U.accountEmail();
      var sharedOk = saveGoal();
      renderGoals();
      refocus('input[type="checkbox"][data-check="goalShared"][data-id="' + t.dataset.id + '"]');
      if (sharedOk) toast(t.checked ? 'Goal shared with both accounts' : 'Sharing turned off');
    }
  }

  function onFieldChange(t) {
    var change = t.dataset.change;
    var id = t.dataset.id;
    if (change === 'worshipDate') {
      var w = findWorship(id); if (!w || !U.isDate(t.value)) return;
      w.date = t.value;
      S.save(); UI.renderWorship();
      refocus('input[data-change="worshipDate"][data-id="' + id + '"]');
    } else if (change === 'homeDue') {
      var h = findHome(id); if (!h) return;
      h.due = U.isDate(t.value) ? t.value : '';
      S.save(); renderHome();
      refocus('input[data-change="homeDue"][data-id="' + id + '"]');
    } else if (change === 'familyDate') {
      var f = findFamily(id); if (!f || !U.isDate(t.value)) return;
      f.date = t.value;
      S.save(); renderFamily();
      refocus('input[data-change="familyDate"][data-id="' + id + '"]');
    } else if (change === 'familyType') {
      var f2 = findFamily(id); if (!f2) return;
      f2.type = S.familyType(t.value).id;
      S.save(); renderFamily();
      refocus('select[data-change="familyType"][data-id="' + id + '"]');
    } else if (change === 'taskDue') {
      var task = findTask(id); if (!task) return;
      task.due = U.isDate(t.value) ? t.value : '';
      S.save(); renderTasks(); UI.renderHero();
      refocus('input[data-change="taskDue"][data-id="' + id + '"]');
    }
  }

  function onChange(e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    if (t.type === 'checkbox' && t.dataset.check) { onCheckChange(t); return; }
    if (t.dataset.change) onFieldChange(t);
  }

  /* ---------- add items ---------- */
  function addWorship() {
    var list = S.getState().worship;
    var last = list.reduce(function (m, w) { return w.date > m ? w.date : m; }, today2);
    var w = { id: U.uid('sun'), date: U.nextSunday(last, false), title: '', songs: [], prep: [] };
    list.push(w);
    S.save();
    UI.renderWorship();
    focusNew('input[data-edit="worshipTitle"][data-id="' + w.id + '"]');
    toast('Sunday added');
  }

  function addCheck(kind, wid) {
    var w = findWorship(wid); if (!w) return;
    var it = { id: U.uid('i'), text: '', done: false };
    (kind === 'song' ? w.songs : w.prep).push(it);
    S.save();
    UI.renderWorship();
    focusNew('input[data-edit="' + kind + '"][data-id="' + it.id + '"]');
  }

  function addHome(group) {
    var valid = S.HOME_GROUPS.some(function (g) { return g.id === group; });
    var it = { id: U.uid('hm'), group: valid ? group : 'house', title: '', meta: '', due: U.addDaysISO(today2, 14) };
    S.getState().home.push(it);
    S.save();
    renderHome();
    focusNew('input[data-edit="homeTitle"][data-id="' + it.id + '"]');
    toast('Item added');
  }

  function addFamily() {
    var it = { id: U.uid('fm'), title: '', type: 'family', date: U.addDaysISO(today2, 7) };
    S.getState().family.push(it);
    S.save();
    renderFamily();
    focusNew('input[data-edit="familyTitle"][data-id="' + it.id + '"]');
    toast('Family item added');
  }

  function addTask() {
    var it = { id: U.uid('tk'), text: '', due: today2, done: false };
    S.getState().tasks.push(it);
    S.save();
    renderTasks();
    UI.renderHero();
    focusNew('input[data-edit="taskText"][data-id="' + it.id + '"]');
    toast('Task added');
  }

  function addGoal() {
    var it = { id: U.uid('goal'), text: '', done: false, shared: false, owner: U.accountEmail(), at: 0 };
    S.getState().goals.push(it);
    var ok = saveGoal();
    renderGoals();
    focusNew('input[data-edit="goalText"][data-id="' + it.id + '"]');
    if (ok) toast('Goal added');
  }

  /* ---------- delete items ---------- */
  function delItem(kind, parent, id) {
    var st = S.getState();
    if (kind === 'song' || kind === 'prep') {
      var w = findWorship(parent); if (!w) return;
      if (kind === 'song') w.songs = w.songs.filter(function (x) { return x.id !== id; });
      else w.prep = w.prep.filter(function (x) { return x.id !== id; });
      S.save(); UI.renderWorship();
      toast(kind === 'song' ? 'Song removed' : 'Prep step removed');
    } else if (kind === 'worship') {
      var sun = findWorship(id); if (!sun) return;
      if ((sun.songs.some(function (x) { return x.text; }) || sun.prep.some(function (x) { return x.text; })) &&
          !window.confirm('Remove this Sunday and its set list and prep steps?')) return;
      st.worship = st.worship.filter(function (x) { return x.id !== id; });
      S.save(); UI.renderWorship();
      toast('Sunday removed');
    } else if (kind === 'home') {
      st.home = st.home.filter(function (x) { return x.id !== id; });
      S.save(); renderHome();
      toast('Item removed');
    } else if (kind === 'family') {
      st.family = st.family.filter(function (x) { return x.id !== id; });
      S.save(); renderFamily();
      toast('Family item removed');
    } else if (kind === 'task') {
      st.tasks = st.tasks.filter(function (x) { return x.id !== id; });
      S.save(); renderTasks(); UI.renderHero();
      toast('Task removed');
    } else if (kind === 'goal') {
      st.goals = st.goals.filter(function (x) { return x.id !== id; });
      var delOk = saveGoal(); renderGoals();
      if (delOk) toast('Goal removed');
    }
  }

  function toggleHabit(habit, ds) {
    if (ds > today2) return;
    var log = S.getState().habits.log;
    var entry = log[ds] || (log[ds] = { water: false, sleep: false, workout: false, win: false, winText: '' });
    entry[habit] = !entry[habit];
    S.save();
    renderHabits();
    refocus('.habcell[data-habit="' + habit + '"][data-date="' + ds + '"]');
  }

  /* ---------- click delegation (worship, home, family, tasks, habits) ---------- */
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!t) return;
    var a = t.dataset.action;
    if (a === 'add-worship') addWorship();
    else if (a === 'add-song') addCheck('song', t.dataset.id);
    else if (a === 'add-prep') addCheck('prep', t.dataset.id);
    else if (a === 'add-home') addHome(t.dataset.home || t.dataset.group);
    else if (a === 'add-family') addFamily();
    else if (a === 'add-task') addTask();
    else if (a === 'add-goal') addGoal();
    else if (a === 'del-item') delItem(t.dataset.kind, t.dataset.parent || '', t.dataset.id);
    else if (a === 'habit-prev') { habitWeek = Math.max(habitWeek - 1, -52); renderHabits(); }
    else if (a === 'habit-next') { if (habitWeek < 0) { habitWeek += 1; renderHabits(); } }
    else if (a === 'habit-today') { habitWeek = 0; renderHabits(); }
    else if (a === 'habit-toggle') toggleHabit(t.dataset.habit, t.dataset.date);
  }

  /* =========================================================
     NAV + SCROLL SPY
     ========================================================= */
  function setupSpy() {
    var links = $all('.tab, .topnav__link');
    function mark(id) {
      links.forEach(function (a) { a.classList.toggle('is-active', a.getAttribute('href') === '#' + id); });
    }
    links.forEach(function (a) {
      a.addEventListener('click', function () {
        var id = (a.getAttribute('href') || '').slice(1);
        if (id) mark(id);
      });
    });
    if (!('IntersectionObserver' in window)) return;
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { visible[en.target.id] = en.isIntersecting ? en.intersectionRatio : 0; });
      var best = null, bestRatio = 0;
      Object.keys(visible).forEach(function (id) {
        if (visible[id] > 0 && (!best || visible[id] > bestRatio)) { best = id; bestRatio = visible[id]; }
      });
      if (best) mark(best);
    }, { rootMargin: '-35% 0px -45% 0px', threshold: [0, 0.01, 0.25, 0.5, 1] });
    $all('main section[id]').forEach(function (s) { io.observe(s); });
  }

  /* =========================================================
     START
     ========================================================= */
  function init() {
    renderHome();
    renderFamily();
    renderTasks();
    renderGoals();
    renderHabits();
    setupSpy();

    /* The live feed (Google Calendar, Notion, Planning Center) redraws these lists. */
    if (window.PlannerUI && window.PlannerUI.registerRerender) {
      window.PlannerUI.registerRerender(function () {
        renderHome();
        renderFamily();
        renderTasks();
        renderGoals();
        renderHabits();
      });
    }

    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);

    /* Enter in a single-line text input saves by leaving the field. */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('input[type="text"]') && !e.target.closest('#eventForm')) {
        e.preventDefault();
        e.target.blur();
      }
    });

    /* Stop the iOS double-tap zoom wobble on quick button taps. */
    document.addEventListener('dblclick', function (e) {
      if (e.target.closest && e.target.closest('button, .tab, .topnav__link')) e.preventDefault();
    }, { passive: false });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
