/* Will's Planner — page logic and rendering. Data lives in store.js. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S.util;
  var DAY = 86400000;

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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
  /* Calendar color and name for an event. Google events use their area color. */
  function evColor(e) {
    if (e.source === 'google') return S.areaDef(e.area).color;
    var c = S.calById(e.cal);
    return c ? c.color : S.areaDef(e.area).color;
  }
  function evCalName(e) {
    if (e.source === 'google') return 'Google Calendar';
    var c = S.calById(e.cal);
    return c ? c.name : S.areaDef(e.area).label;
  }

  var today = U.todayISO();
  var cal = (function () {
    var d = U.parseISO(today);
    return { y: d.getFullYear(), m: d.getMonth(), sel: today, anim: '' };
  })();
  var habitWeek = 0;
  var eventEditingId = null;
  var today2 = today; /* stays fixed for this visit */

  /* ---------- date text helpers ---------- */
  function diffDays(iso) { return Math.round((U.parseISO(iso) - U.parseISO(today2)) / DAY); }
  function longDate(iso) {
    var d = U.parseISO(iso);
    return WEEKDAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate();
  }
  function longDateYear(iso) {
    var d = U.parseISO(iso);
    return WEEKDAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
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
  function fmtTime(t) {
    if (!t) return '';
    var p = t.split(':'), h = +p[0], m = p[1] || '00';
    var ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + m + ' ' + ampm;
  }
  function fmtTimeShort(t) {
    if (!t) return '';
    var p = t.split(':'), h = +p[0], m = p[1] || '00';
    var ampm = h >= 12 ? 'p' : 'a';
    h = h % 12; if (h === 0) h = 12;
    return h + (m === '00' ? '' : ':' + m) + ampm;
  }
  function nowHM() {
    var d = new Date();
    return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes());
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $id('toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2300);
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
     HERO
     ========================================================= */
  function nextEvent() {
    var all = S.events.list();
    var hm = nowHM();
    var laterToday = all.filter(function (e) { return e.date === today2 && (!e.time || e.time >= hm); })[0];
    if (laterToday) return laterToday;
    return all.filter(function (e) { return e.date > today2; })[0] || null;
  }

  function renderHero() {
    var h = new Date().getHours();
    var greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    $id('greeting').textContent = greet + ', Will.';
    $id('heroDate').textContent = longDate(today2);

    var evsToday = S.events.list(today2);
    var next = nextEvent();
    var liveNotion = S.feed.hasLive('notion_tasks');
    var open = liveNotion ? S.feed.notionTasks() : S.getState().tasks.filter(function (t) { return !t.done; });
    var dueSoon = open.filter(function (t) { return t.due && diffDays(t.due) <= 3; }).length;

    var chips = [];
    chips.push('<span class="chip"><i class="chip__dot" aria-hidden="true"></i>' +
      (evsToday.length ? evsToday.length + (evsToday.length === 1 ? ' event' : ' events') + ' today' : 'Open day today') + '</span>');
    if (next) {
      var when = next.date === today2
        ? (next.time ? fmtTime(next.time) : 'today')
        : shortDate(next.date) + (next.time ? ' · ' + fmtTime(next.time) : '');
      var label = next.date === today2 ? when : shortDate(next.date) + (next.time ? ' ' + fmtTimeShort(next.time) : '');
      chips.push('<span class="chip chip--next">Next: ' + esc(next.title) + ' · ' + label + '</span>');
    }
    if (dueSoon) chips.push('<span class="chip">' + dueSoon + (dueSoon === 1 ? ' task' : ' tasks') + ' due soon</span>');
    $id('heroChips').innerHTML = chips.join('');
  }

  /* =========================================================
     CALENDAR
     ========================================================= */
  function shiftMonth(delta) {
    var d = new Date(cal.y, cal.m + delta, 1);
    cal.y = d.getFullYear();
    cal.m = d.getMonth();
    var td = U.parseISO(today2);
    cal.sel = (td.getFullYear() === cal.y && td.getMonth() === cal.m) ? today2 : U.iso(new Date(cal.y, cal.m, 1));
    cal.anim = delta > 0 ? 'anim-next' : 'anim-prev';
    renderCalendar();
  }

  function goToday() {
    var td = U.parseISO(today2);
    cal.y = td.getFullYear();
    cal.m = td.getMonth();
    cal.sel = today2;
    cal.anim = 'anim-pop';
    renderCalendar();
  }

  function renderCalendar() {
    var byDate = {};
    S.events.list().forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });

    var first = new Date(cal.y, cal.m, 1);
    var start = U.addDays(first, -first.getDay());

    var wd = WEEK_INITIAL.map(function (x, i) {
      return '<span class="calwd" aria-hidden="true">' + WEEKDAYS_SHORT[i].slice(0, 1) + '<span class="calwd__full">' + WEEKDAYS_SHORT[i].slice(1) + '</span></span>';
    }).join('');
    /* Simpler weekday row: Sun Mon ... */
    wd = WEEKDAYS_SHORT.map(function (w, i) {
      return '<span class="calwd" aria-hidden="true"><span class="calwd__long">' + w + '</span><span class="calwd__short">' + WEEK_INITIAL[i] + '</span></span>';
    }).join('');

    var cells = '';
    for (var i = 0; i < 42; i++) {
      var d = U.addDays(start, i);
      var ds = U.iso(d);
      var evs = byDate[ds] || [];
      var inMonth = d.getMonth() === cal.m;
      var cls = 'calcell' + (inMonth ? '' : ' is-out') + (ds === today2 ? ' is-today' : '') + (ds === cal.sel ? ' is-sel' : '');
      var dots = evs.slice(0, 3).map(function (e) {
        return '<i style="--c:' + evColor(e) + '"></i>';
      }).join('') + (evs.length > 3 ? '<i class="more"></i>' : '');
      var pills = evs.slice(0, 2).map(function (e) {
        return '<span class="calpill" style="--c:' + evColor(e) + '">' + esc(e.title) + '</span>';
      }).join('') + (evs.length > 2 ? '<span class="calmore">+' + (evs.length - 2) + ' more</span>' : '');
      cells += '<button type="button" class="' + cls + '" data-action="cal-day" data-date="' + ds + '" aria-pressed="' + (ds === cal.sel) + '"' +
        ' aria-label="' + esc(longDateYear(ds) + ', ' + evs.length + ' event' + (evs.length === 1 ? '' : 's')) + '">' +
        '<span class="calnum">' + d.getDate() + '</span>' +
        '<span class="caldots" aria-hidden="true">' + dots + '</span>' +
        '<span class="calpills" aria-hidden="true">' + pills + '</span>' +
        '</button>';
    }

    $id('calTitle').textContent = MONTHS[cal.m] + ' ' + cal.y;
    var grid = $id('calGrid');
    grid.className = 'calgrid' + (cal.anim ? ' ' + cal.anim : '');
    grid.innerHTML = wd + cells;
    cal.anim = '';
    renderAgenda();
    renderDateNight();
  }

  /* ---------- date night card ---------- */
  function nextDateNight() {
    var hm = nowHM();
    return S.events.list().filter(function (e) {
      return /date\s*night/i.test(e.title) && (e.date > today2 || (e.date === today2 && (!e.time || e.time >= hm)));
    })[0] || null;
  }

  function renderDateNight() {
    var el = $id('dateNightCard');
    if (!el) return;
    var dn = nextDateNight();
    if (dn) {
      var a = S.areaDef(dn.area);
      el.innerHTML = '<div class="dn__top"><p class="dn__kicker">' + icon('heart') + ' Date night</p>' +
          '<span class="pill ' + pillClass(dn.date) + '">' + esc(relDay(dn.date)) + '</span></div>' +
        '<p class="dn__when">' + esc(longDate(dn.date)) + (dn.time ? ' \u00b7 ' + esc(fmtTime(dn.time)) : '') + '</p>' +
        '<p class="dn__title">' + esc(dn.title) + '</p>' +
        (dn.note ? '<p class="dn__note">' + esc(dn.note) + '</p>' : '') +
        '<div class="dn__actions">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="ev-open" data-id="' + esc(dn.id) + '">' + (dn.source === 'local' ? 'Edit details' : 'See details') + '</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="date-night-plan">Plan another</button>' +
        '</div>';
    } else {
      el.innerHTML = '<p class="dn__kicker">' + icon('heart') + ' Date night</p>' +
        '<p class="dn__empty">No date night on the calendar yet.</p>' +
        '<button type="button" class="btn btn--primary dn__plan" data-action="date-night-plan">' + icon('cal') + ' Plan a date</button>';
    }
  }

  function planDateNight() {
    var t = U.parseISO(today2);
    var add = (6 - t.getDay() + 7) % 7; /* next Saturday, or today if it is Saturday */
    openEvent(null, { title: 'Date Night', date: U.addDaysISO(today2, add), time: '18:30', note: '', area: 'family' });
  }

  function renderAgenda() {
    var evs = S.events.list(cal.sel);
    var isToday = cal.sel === today2;
    var html = '<div class="agenda__head">' +
      '<div><p class="agenda__kicker">' + (isToday ? 'Today' : esc(relDay(cal.sel))) + '</p>' +
      '<p class="agenda__day">' + longDate(cal.sel) + '</p></div>' +
      '<span class="agenda__count">' + (evs.length ? evs.length + (evs.length === 1 ? ' event' : ' events') : '') + '</span>' +
      '</div>';

    if (evs.length) {
      var FL = window.PlannerFold;
      var akey = 'agenda-' + cal.sel;
      html += '<ul class="evlist' + (FL ? ' foldlist' + FL.cls(akey) : '') + '"' + (FL ? FL.listAttrs(akey, 'agendaList') : '') + '>' + evs.map(function (e) {
        var color = evColor(e);
        return '<li><button type="button" class="ev" data-action="ev-open" data-id="' + esc(e.id) + '" style="--c:' + color + '" aria-label="' + (e.source === 'local' ? 'Edit ' : 'See details: ') + esc(e.title) + '">' +
          '<span class="ev__time">' + (e.time ? fmtTime(e.time) : 'All day') + '</span>' +
          '<span class="ev__body"><span class="ev__title">' + esc(e.title) + '</span>' +
          (e.note ? '<span class="ev__note">' + esc(e.note) + '</span>' : '') + '</span>' +
          '<span class="ev__area">' + esc(evCalName(e)) + '</span>' +
          '</button></li>';
      }).join('') + '</ul>';
      if (FL) html += FL.button(akey, evs.length, 'agendaList', 'events');
    } else {
      html += '<div class="agenda__empty">' +
        '<svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><circle cx="20" cy="25" r="8" stroke="currentColor" stroke-width="1.8"/><path d="M20 6v4M8.5 11.5l2.8 2.8M31.5 11.5l-2.8 2.8M4 25h4M32 25h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M7 35c4-2.4 8-2.4 13 0s10 2.4 14 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '<p>Nothing on the calendar.<span>A quiet day is a gift.</span></p></div>';
    }

    html += '<button type="button" class="addbtn addbtn--wide" data-action="ev-new">' + icon('plus') + ' Add an event on this day</button>';
    $id('calAgenda').innerHTML = html;
  }

  /* ---------- event editor sheet ---------- */
  var dlg = null;

  function buildCals(ev) {
    /* Read-only Google events show their own calendar; local events show the calendars you keep. */
    var readonly = !!(ev && ev.source !== 'local');
    var list = readonly
      ? [{ id: ev.cal || 'google', name: 'Google Calendar', color: S.areaDef(ev.area).color }]
      : S.calendars.list().map(function (c) { return { id: c.id, name: c.name, color: c.color }; });
    $id('evAreas').innerHTML = list.map(function (c) {
      return '<label class="areachip" style="--c:' + esc(c.color) + '"><input type="radio" name="evCal" value="' + esc(c.id) + '"' + (readonly ? ' disabled' : '') + '><span>' + esc(c.name) + '</span></label>';
    }).join('');
  }
  function setCal(id) {
    $all('input[name="evCal"]', $id('evAreas')).forEach(function (r) { r.checked = (r.value === id); });
  }
  function getCal() {
    var r = $sel('input[name="evCal"]:checked', $id('evAreas'));
    if (r) return r.value;
    var first = S.calendars.list()[0];
    return first ? first.id : '';
  }
  function defaultCal(pre) {
    var want = pre && pre.cal ? pre.cal : (pre && pre.area ? 'cal-' + pre.area : '');
    if (want && S.calById(want)) return want;
    var first = S.calendars.list()[0];
    return first ? first.id : '';
  }
  function showEvError(msg) {
    var el = $id('evError');
    el.textContent = msg;
    el.hidden = !msg;
  }

  function setDialogReadonly(ro) {
    ['evTitle', 'evDate', 'evTime', 'evNote'].forEach(function (id) { $id(id).disabled = ro; });
    $all('input[name="evCal"]', $id('evAreas')).forEach(function (r) { r.disabled = ro; });
    $id('evSave').hidden = ro;
  }

  function openEvent(id, prefill) {
    var ev = id ? S.events.byId(id) : null;
    if (id && !ev) return;
    /* Events from Google Calendar are read-only here. Tap one to see its details. */
    var readonly = !!(ev && ev.source !== 'local');
    var pre = !ev && prefill ? prefill : null;
    eventEditingId = ev && !readonly ? ev.id : null;
    $id('evDlgTitle').textContent = readonly ? 'Google Calendar event' : ev ? 'Edit event' : pre ? 'New date night' : 'New event';
    $id('evSave').textContent = ev ? 'Save changes' : pre ? 'Add date night' : 'Add event';
    $id('evTitle').value = ev ? ev.title : pre ? (pre.title || '') : '';
    $id('evDate').value = ev ? ev.date : pre ? (pre.date || cal.sel) : cal.sel;
    $id('evTime').value = ev ? ev.time : pre ? (pre.time || '') : '';
    $id('evNote').value = ev ? ev.note : pre ? (pre.note || '') : '';
    buildCals(ev);
    setCal(ev ? (readonly ? (ev.cal || 'google') : ev.cal) : defaultCal(pre));
    $id('evDelete').hidden = !ev || readonly;
    setDialogReadonly(readonly);
    showEvError('');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    if (!readonly) {
      setTimeout(function () {
        try { $id('evTitle').focus({ preventScroll: true }); } catch (e) { $id('evTitle').focus(); }
      }, 80);
    }
  }

  function closeEvent() {
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  }

  function bindEventDialog() {
    dlg = $id('eventDialog');

    $id('eventForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $id('evTitle').value.trim();
      var date = $id('evDate').value;
      var time = ($id('evTime').value || '').slice(0, 5);
      var note = $id('evNote').value.trim();
      var cal = getCal();
      if (!title) { showEvError('Give the event a title.'); $id('evTitle').focus(); return; }
      if (!U.isDate(date)) { showEvError('Pick a date for the event.'); $id('evDate').focus(); return; }
      if (!cal) { showEvError('Add a calendar first.'); return; }

      var saved;
      if (eventEditingId) {
        saved = S.events.update(eventEditingId, { title: title, date: date, time: time, note: note, cal: cal });
        toast('Event updated');
      } else {
        saved = S.events.add({ title: title, date: date, time: time, note: note, cal: cal });
        toast('Event added');
      }
      closeEvent();
      if (saved) {
        var d = U.parseISO(saved.date);
        cal.y = d.getFullYear(); cal.m = d.getMonth(); cal.sel = saved.date; cal.anim = 'anim-pop';
      }
      renderCalendar();
      renderHero();
    });

    $id('evDelete').addEventListener('click', function () {
      if (!eventEditingId) return;
      S.events.remove(eventEditingId);
      closeEvent();
      toast('Event deleted');
      renderCalendar();
      renderHero();
    });

    $all('[data-close]', dlg).forEach(function (b) {
      b.addEventListener('click', closeEvent);
    });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) closeEvent();
    });
    dlg.addEventListener('close', function () {
      eventEditingId = null;
      setDialogReadonly(false);
      showEvError('');
    });
    $id('evTitle').addEventListener('input', function () { showEvError(''); });
  }

  /* =========================================================
     WORSHIP
     ========================================================= */
  function worshipCard(w) {
    var doneSongs = w.songs.filter(function (x) { return x.done; }).length;
    var donePrep = w.prep.filter(function (x) { return x.done; }).length;

    function rows(kind, items, placeholder) {
      return items.map(function (it) {
        var label = kind === 'song' ? 'Song ready' : 'Prep step done';
        return '<li class="checkrow' + (it.done ? ' is-done' : '') + '">' +
          '<label class="check"><input type="checkbox" data-check="' + kind + '" data-parent="' + esc(w.id) + '" data-id="' + esc(it.id) + '"' +
          (it.done ? ' checked' : '') + ' aria-label="' + label + '"></label>' +
          '<input type="text" class="checktext" data-edit="' + kind + '" data-parent="' + esc(w.id) + '" data-id="' + esc(it.id) + '" value="' + esc(it.text) + '"' +
          ' placeholder="' + placeholder + '" aria-label="' + placeholder + '" maxlength="120" autocomplete="off">' +
          '<button type="button" class="delbtn delbtn--sm" data-action="del-item" data-kind="' + kind + '" data-parent="' + esc(w.id) + '" data-id="' + esc(it.id) + '" aria-label="Remove ' + (kind === 'song' ? 'song' : 'prep step') + '">' + icon('x') + '</button>' +
          '</li>';
      }).join('');
    }

    return '<article class="su" data-id="' + esc(w.id) + '">' +
      '<div class="su__top">' +
        '<label class="dchip">' + icon('cal') +
          '<input type="date" data-change="worshipDate" data-id="' + esc(w.id) + '" value="' + w.date + '" aria-label="Sunday date">' +
        '</label>' +
        '<span class="pill ' + pillClass(w.date) + '">' + esc(relDay(w.date)) + '</span>' +
        '<span class="grow"></span>' +
        '<button type="button" class="delbtn" data-action="del-item" data-kind="worship" data-id="' + esc(w.id) + '" aria-label="Delete this Sunday">' + icon('trash') + '</button>' +
      '</div>' +
      '<input type="text" class="titleplain" data-edit="worshipTitle" data-id="' + esc(w.id) + '" value="' + esc(w.title) + '" placeholder="Set title or theme" aria-label="Set title or theme" maxlength="90" autocomplete="off">' +
      '<div class="su__cols">' +
        '<div class="block">' +
          '<p class="blocklabel">Set list <span>' + doneSongs + ' of ' + w.songs.length + ' ready</span></p>' +
          (w.songs.length ? '<ul class="checklist">' + rows('song', w.songs, 'Song title') + '</ul>' : '<p class="empty empty--sm">No songs yet.</p>') +
          '<button type="button" class="addbtn addbtn--sm" data-action="add-song" data-id="' + esc(w.id) + '">' + icon('plus') + ' Add song</button>' +
        '</div>' +
        '<div class="block">' +
          '<p class="blocklabel">Prep steps <span>' + donePrep + ' of ' + w.prep.length + ' done</span></p>' +
          (w.prep.length ? '<ul class="checklist">' + rows('prep', w.prep, 'Prep step') + '</ul>' : '<p class="empty empty--sm">No prep steps yet.</p>') +
          '<button type="button" class="addbtn addbtn--sm" data-action="add-prep" data-id="' + esc(w.id) + '">' + icon('plus') + ' Add prep step</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* ---------- Planning Center plans (read-only, live) ---------- */
  function pcoTime(t) {
    var d = new Date(t.startsAt);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + (m ? ':' + U.pad(m) : '') + ' ' + ap;
  }
  function pcoCard(p) {
    var svc = (Array.isArray(p.times) ? p.times : []).filter(function (t) { return t && t.startsAt && t.timeType === 'service'; });
    var times = svc.map(function (t) { return '<span class="pco__time">' + esc(pcoTime(t)) + '</span>'; }).join('');
    var title = p.title || 'Theme to come';
    var songs = Array.isArray(p.songs) ? p.songs : [];
    var songsHtml = songs.length ? '<p class="pco__label pco__label--songs">Set list</p><ul class="pco__songs">' +
      songs.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' : '';
    return '<article class="su su--pco">' +
      '<div class="su__top">' +
        '<span class="dchip dchip--static">' + icon('cal') + '<span class="dchip__date">' + esc(longDate(p.date)) + '</span></span>' +
        '<span class="pill ' + pillClass(p.date) + '">' + esc(relDay(p.date)) + '</span>' +
        '<span class="grow"></span>' +
        '<span class="srctag">Planning Center</span>' +
      '</div>' +
      '<h3 class="su__title' + (p.title ? '' : ' is-quiet') + '">' + esc(title) + '</h3>' +
      (times ? '<div class="pco__times"><span class="pco__label">Greer services</span>' + times + '</div>' : '') +
      songsHtml +
    '</article>';
  }

  function renderWorship() {
    var livePco = S.feed.hasLive('pco');
    var plans = livePco ? S.feed.pcoPlans().filter(function (p) { return p && U.isDate(p.date) && p.date >= today2.slice(0, 8) + '01'; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).slice(0, 10) : [];
    var local = S.getState().worship.slice()
      .filter(function (w) { return !(livePco && w.demo); })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

    var html = '';
    if (livePco && plans.length) {
      html += '<p class="sublabel">Upcoming plans <span>' + plans.length + '</span></p>' + plans.map(pcoCard).join('');
    }
    if (local.length) {
      if (livePco && plans.length) html += '<p class="sublabel">Your Sundays</p>';
      html += local.map(worshipCard).join('');
    }
    if (!html) html = '<div class="card"><p class="empty">No Sundays planned yet. Add one to start the set list and prep steps.</p></div>';
    html += '<button type="button" class="addbtn addbtn--wide" data-action="add-worship">' + icon('plus') + ' Add a Sunday</button>';
    $id('worshipBody').innerHTML = html;
  }

  /* =========================================================
     LIVE FEED STATUS BAR
     ========================================================= */
  function agoText(isoStr) {
    var t = Date.parse(isoStr);
    if (isNaN(t)) return '';
    var mins = Math.round((Date.now() - t) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' min ago';
    var hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + (hrs === 1 ? ' hr ago' : ' hrs ago');
    var d = new Date(t);
    return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function renderFeedBar() {
    var el = $id('feedBar');
    if (!el) return;
    var meta = S.feed.meta();
    var g = S.feed.info('gcal'), n = S.feed.info('notion_tasks'), p = S.feed.info('pco');
    var titles = {
      gcal: g.live ? g.count + (g.count === 1 ? ' event' : ' events') + ' \u00b7 ' : '',
      notion_tasks: n.live ? n.count + (n.count === 1 ? ' task' : ' tasks') + ' \u00b7 ' : '',
      pco: p.live ? p.count + (p.count === 1 ? ' plan' : ' plans') + ' \u00b7 ' : ''
    };
    function row(name, kind) {
      var f = S.feed.info(kind);
      var when = f.at ? agoText(f.at) : '';
      var state = f.live ? (f.stale ? 'showing saved copy' : 'live') + (when ? ' \u00b7 ' + when : '') : 'not connected yet';
      var cls = f.live && !f.stale ? 'is-live' : (f.found ? 'is-stale' : 'is-off');
      return '<li class="feedrow ' + cls + '"><i class="feeddot" aria-hidden="true"></i><span class="feedname">' + esc(name) + '</span>' +
        '<span class="feedstate">' + esc((f.live ? titles[kind] : '') + state) + '</span></li>';
    }
    var note = '';
    if (meta.loaded && !meta.online) note = '<p class="feednote">The feed did not answer just now. Showing saved data.</p>';
    el.innerHTML = '<div class="feedbar__head"><p class="feedbar__title">Live data</p>' +
      '<button type="button" class="iconbtn iconbtn--sm" data-action="feed-refresh" aria-label="Refresh live data" title="Refresh live data">' + icon('refresh') + '</button></div>' +
      '<ul class="feedlist">' + row('Google Calendar', 'gcal') + row('Notion tasks', 'notion_tasks') + row('Planning Center', 'pco') + '</ul>' + note;
  }

  /* ---------- sync between devices ---------- */
  function fmtAgoMs(ms) {
    var mins = Math.round((Date.now() - ms) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' min ago';
    var hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + (hrs === 1 ? ' hr ago' : ' hrs ago');
    return MONTHS_SHORT[new Date(ms).getMonth()] + ' ' + new Date(ms).getDate();
  }

  function renderSync() {
    var el = $id('syncCard');
    if (!el) return;
    var m = S.sync.status();
    var html;
    if (!m.code) {
      html = '<div class="feedbar__head"><p class="feedbar__title">Sync between devices</p></div>' +
        '<p class="syncnote">Your own items are saved on this device only. Turn on sync to keep them the same on your phone and computer.</p>' +
        '<div class="syncrow"><button type="button" class="btn btn--primary btn--sm" data-action="sync-create">Turn on sync</button></div>' +
        '<div class="syncjoin"><input id="syncCodeInput" class="field__input syncinput" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Or paste the sync code from your other device" aria-label="Sync code from your other device">' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="sync-connect">Connect</button></div>';
    } else {
      var note, warn = '';
      if (m.state === 'saving') note = 'Saving\u2026';
      else if (m.state === 'ok') note = 'Synced' + (m.at ? ' \u00b7 ' + fmtAgoMs(m.at) : '');
      else if (m.state === 'offline') { note = 'Sync is not reachable. Your changes stay on this device and will sync later.'; warn = ' is-warn'; }
      else { note = 'Sync had a problem. Your changes stay on this device.'; warn = ' is-warn'; }
      html = '<div class="feedbar__head"><p class="feedbar__title">Sync between devices</p>' +
          '<button type="button" class="iconbtn iconbtn--sm" data-action="sync-now" aria-label="Sync now" title="Sync now">' + icon('refresh') + '</button></div>' +
        '<p class="syncnote">On. Enter this code on your other devices. Keep it private.</p>' +
        '<div class="synccode"><input id="syncCodeValue" class="field__input syncinput syncinput--code" type="text" readonly value="' + esc(m.code) + '" aria-label="Sync code" onfocus="this.select()">' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="sync-copy">Copy</button></div>' +
        '<p class="syncstate' + (warn || (m.state === 'ok' ? ' is-on' : '')) + '" role="status">' + esc(note) + '</p>' +
        '<div class="syncrow"><button type="button" class="btn btn--ghost btn--sm" data-action="sync-off">Turn off sync</button></div>';
    }
    el.innerHTML = html;
  }

  function fallbackCopy(text) {
    var el = $id('syncCodeValue');
    if (!el) return false;
    try { el.focus(); el.select(); el.setSelectionRange(0, text.length); return document.execCommand('copy'); } catch (e) { return false; }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  /* Re-render everything after the feed arrives, unless Will is typing. */
  var rerenders = [];
  function isEditing() {
    var a = document.activeElement;
    if (!a) return false;
    var tag = (a.tagName || '').toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') return false;
    return !a.closest('.calbar') && !a.closest('.habnav') && !a.closest('.feedbar');
  }
  function rerenderAll() {
    renderHero();
    renderCalendar();
    renderWorship();
    renderFeedBar();
    renderSync();
    rerenders.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
  }
  var feedPending = false;
  function onFeedUpdate() {
    if (isEditing() || (dlg && dlg.open)) { feedPending = true; return; }
    feedPending = false;
    rerenderAll();
  }

  /* ---------- click delegation (calendar) ---------- */
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!t) return;
    var a = t.dataset.action;
    if (a === 'cal-prev') shiftMonth(-1);
    else if (a === 'cal-next') shiftMonth(1);
    else if (a === 'cal-today') goToday();
    else if (a === 'cal-day') { cal.sel = t.dataset.date; cal.anim = ''; renderCalendar(); }
    else if (a === 'ev-new') { if (!cal.sel) cal.sel = today2; openEvent(null); }
    else if (a === 'ev-open') openEvent(t.dataset.id);
    else if (a === 'feed-refresh') {
      S.feed.refresh().then(function (ok) { toast(ok ? 'Live data updated' : 'Could not reach the feed. Showing saved data.'); });
    }
    else if (a === 'date-night-plan') planDateNight();
    else if (a === 'sync-create') {
      S.sync.create().then(function (ok) {
        renderSync();
        toast(ok ? 'Sync is on' : 'Could not reach sync. Check your connection and try again.');
      });
    }
    else if (a === 'sync-connect') {
      var inp = $id('syncCodeInput');
      var code = S.sync.normalizeCode(inp ? inp.value : '');
      if (code.length < 16) { toast('Enter the full sync code'); return; }
      S.sync.connect(code).then(function (ok) {
        renderSync();
        toast(ok ? 'Connected. Your items are now shared.' : 'Could not connect. Check the code and try again.');
      });
    }
    else if (a === 'sync-copy') {
      copyText(S.sync.status().code).then(function (done) { toast(done ? 'Sync code copied' : 'Select the code and copy it'); });
    }
    else if (a === 'sync-off') {
      if (window.confirm('Turn off sync on this device? Your items stay on this device, but they stop sharing with your other devices.')) {
        S.sync.disconnect();
        renderSync();
        toast('Sync is off on this device');
      }
    }
    else if (a === 'sync-now') {
      S.sync.now().then(function (ok) { renderSync(); toast(ok ? 'Synced' : 'Sync is not reachable right now.'); });
    }
  }

  /* Shared with app-2.js (worship, home, family, tasks, habits). */
  window.PlannerUI = {
    renderHero: renderHero, renderWorship: renderWorship, toast: toast, onFeed: onFeedUpdate,
    registerRerender: function (fn) { if (typeof fn === 'function') rerenders.push(fn); },
    rerenderAll: rerenderAll
  };

  function onFocusOut(e) {
    if (!feedPending) return;
    if (e.target && e.target.closest && e.target.closest('#eventDialog')) return;
    setTimeout(function () { if (feedPending && !isEditing() && !(dlg && dlg.open)) { feedPending = false; rerenderAll(); } }, 0);
  }

  function init() {
    bindEventDialog();
    renderHero();
    renderCalendar();
    renderWorship();
    renderFeedBar();
    renderSync();
    document.addEventListener('click', onClick);
    document.addEventListener('focusout', onFocusOut);
    S.feed.onUpdate(onFeedUpdate);
    /* When sync changes anything (a pull, or a save state), redraw. */
    S.sync.onUpdate(onFeedUpdate);
    /* Cached feed data is already applied. Ask for fresh data now. */
    S.feed.refresh();
    /* If this device already has a sync code, pull the shared copy. */
    S.sync.start();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
