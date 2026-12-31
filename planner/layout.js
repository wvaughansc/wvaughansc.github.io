/* Will's Planner — editable layout and calendars.
   Layout: move sections up/down and hide/show them. Calendars: add, remove,
   show or hide calendars for the events you keep on this page. Both save with
   the planner data (localStorage) and sync when sync is on. */
(function () {
  'use strict';

  var S = window.PlannerStore;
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
  function toast(msg) {
    if (window.PlannerUI && window.PlannerUI.toast) window.PlannerUI.toast(msg);
  }

  var SEC_NAMES = {
    calendar: 'Calendar', goals: 'Goals', budget: 'Budget', worship: 'Worship',
    home: 'House & car', family: 'Family', tasks: 'Tasks', habits: 'Daily habits'
  };

  var editing = false;
  var calDlg = null;

  /* =========================================================
     LAYOUT
     ========================================================= */
  function applyNav(L) {
    var rank = {};
    L.order.forEach(function (id, i) { rank['#' + id] = i; });
    [$sel('.topnav__links'), $id('tabbar')].forEach(function (box) {
      if (!box) return;
      var items = $all('.topnav__link, .tab', box);
      items.forEach(function (a) {
        var id = (a.getAttribute('href') || '').slice(1);
        if (S.SECTIONS.indexOf(id) !== -1) a.hidden = L.hidden.indexOf(id) !== -1;
      });
      items.sort(function (a, b) {
        var ra = rank[a.getAttribute('href')], rb = rank[b.getAttribute('href')];
        return (ra == null ? 999 : ra) - (rb == null ? 999 : rb);
      });
      items.forEach(function (el) { box.appendChild(el); });
    });
  }

  function applyLayout() {
    var wrap = $sel('main.wrap');
    if (!wrap) return;
    var L = S.layout.get();
    var vis = L.order.filter(function (id) { return L.hidden.indexOf(id) === -1; });
    var anchor = $id('layoutTray') || $id('syncCard');

    L.order.forEach(function (id) {
      var sec = document.getElementById(id);
      if (!sec) return;
      sec.hidden = L.hidden.indexOf(id) === -1 ? false : true;
      if (anchor && anchor.parentNode === wrap) wrap.insertBefore(sec, anchor);
      else wrap.appendChild(sec);

      var old = $sel('.layctl', sec);
      if (old) old.remove();
      sec.classList.toggle('is-editmode', editing);
      if (!editing) return;

      var idx = vis.indexOf(id);
      var name = SEC_NAMES[id] || id;
      var ctl = document.createElement('div');
      ctl.className = 'layctl';
      ctl.innerHTML = '<span class="layctl__name">' + esc(name) + '</span>' +
        '<span class="layctl__btns">' +
          '<button type="button" class="iconbtn iconbtn--sm" data-action="layout-up" data-sec="' + id + '" aria-label="Move ' + esc(name) + ' up"' + (idx <= 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
          '<button type="button" class="iconbtn iconbtn--sm" data-action="layout-down" data-sec="' + id + '" aria-label="Move ' + esc(name) + ' down"' + (idx === -1 || idx >= vis.length - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="layout-hide" data-sec="' + id + '" aria-label="Hide ' + esc(name) + '"' + (vis.length <= 1 ? ' disabled' : '') + '>' + icon('eye-off') + '<span>Hide</span></button>' +
        '</span>';
      sec.insertBefore(ctl, sec.firstChild);
    });

    var tray = $id('layoutTray');
    if (tray) {
      var hiddenIds = L.order.filter(function (id) { return L.hidden.indexOf(id) !== -1; });
      tray.hidden = !(editing && hiddenIds.length);
      tray.innerHTML = hiddenIds.length
        ? '<p class="laytray__title">Hidden sections</p><ul class="laytray__list">' + hiddenIds.map(function (id) {
            return '<li><span class="laytray__name">' + esc(SEC_NAMES[id] || id) + '</span>' +
              '<button type="button" class="btn btn--ghost btn--sm" data-action="layout-show" data-sec="' + id + '">' + icon('eye') + '<span>Show</span></button></li>';
          }).join('') + '</ul>'
        : '';
    }

    var bar = $id('layoutBar');
    if (bar) {
      bar.hidden = !editing;
      if (editing) {
        bar.innerHTML = '<div class="layoutbar__text"><p class="layoutbar__title">Edit layout</p>' +
          '<p class="layoutbar__hint">Use the arrows to move a section. Hide the ones you do not use. Your layout saves as you go, and syncs when sync is on.</p></div>' +
          '<div class="layoutbar__acts"><button type="button" class="btn btn--ghost btn--sm" data-action="layout-reset">Reset</button>' +
          '<button type="button" class="btn btn--primary btn--sm" data-action="layout-done">Done</button></div>';
      } else {
        bar.innerHTML = '';
      }
    }
    document.body.classList.toggle('is-layout-editing', editing);
    $all('[data-action="layout-edit"]').forEach(function (b) { b.setAttribute('aria-pressed', editing ? 'true' : 'false'); });
    applyNav(L);
  }

  function focusSel(sel) {
    requestAnimationFrame(function () {
      var el = $sel(sel);
      if (!el || el.disabled) return;
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    });
  }

  function setEditing(on) {
    editing = !!on;
    applyLayout();
    if (editing) {
      var bar = $id('layoutBar');
      if (bar && bar.scrollIntoView) {
        var behavior = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth';
        bar.scrollIntoView({ block: 'start', behavior: behavior });
      }
      focusSel('[data-action="layout-done"]');
    } else {
      focusSel('.footlink[data-action="layout-edit"]');
    }
  }

  function refreshAll() {
    if (window.PlannerUI && window.PlannerUI.rerenderAll) window.PlannerUI.rerenderAll();
    else applyLayout();
  }

  /* =========================================================
     CALENDARS DIALOG
     ========================================================= */
  function renderCalList() {
    var ul = $id('calList');
    if (!ul) return;
    var g = S.feed.info('gcal');
    var off = S.layout.get().googleOff;
    var cals = S.calendars.list();
    var html = '<li class="calrow' + (off ? ' is-off' : '') + '">' +
      '<span class="caldot" style="--c:var(--sky)"></span>' +
      '<span class="calname"><b>Google Calendar</b><small>Live feed, read-only' +
        (g.live ? ' \u00b7 ' + g.count + (g.count === 1 ? ' event' : ' events') : '') +
        (off ? ' \u00b7 hidden' : '') + '</small></span>' +
      '<button type="button" class="iconbtn iconbtn--sm" data-action="cal-google-toggle" aria-pressed="' + (off ? 'false' : 'true') + '" aria-label="' + (off ? 'Show' : 'Hide') + ' Google Calendar" title="' + (off ? 'Show' : 'Hide') + ' Google Calendar">' + icon(off ? 'eye-off' : 'eye') + '</button>' +
      '</li>';
    html += cals.map(function (c) {
      var n = S.calendars.count(c.id);
      var sub = n ? n + (n === 1 ? ' event' : ' events') + ' on this planner' : 'No events yet';
      return '<li class="calrow' + (c.hidden ? ' is-off' : '') + '">' +
        '<span class="caldot" style="--c:' + esc(c.color) + '"></span>' +
        '<span class="calname"><b>' + esc(c.name) + '</b><small>' + sub + (c.hidden ? ' \u00b7 hidden' : '') + '</small></span>' +
        '<button type="button" class="iconbtn iconbtn--sm" data-action="cal-toggle" data-id="' + esc(c.id) + '" aria-pressed="' + (c.hidden ? 'false' : 'true') + '" aria-label="' + (c.hidden ? 'Show ' : 'Hide ') + esc(c.name) + '" title="' + (c.hidden ? 'Show' : 'Hide') + '">' + icon(c.hidden ? 'eye-off' : 'eye') + '</button>' +
        (cals.length > 1
          ? '<button type="button" class="iconbtn iconbtn--sm" data-action="cal-remove" data-id="' + esc(c.id) + '" aria-label="Remove ' + esc(c.name) + '" title="Remove">' + icon('trash') + '</button>'
          : '') +
        '</li>';
    }).join('');
    ul.innerHTML = html;
  }

  function pickDefaultColor() {
    var list = $all('input[name="calColor"]', $id('calColors'));
    if (!list.length) return;
    var idx = S.calendars.list().length % list.length;
    list.forEach(function (r, i) { r.checked = (i === idx); });
  }

  function openCals() {
    if (!calDlg) return;
    renderCalList();
    pickDefaultColor();
    var inp = $id('calName');
    if (inp) inp.value = '';
    if (typeof calDlg.showModal === 'function') { if (!calDlg.open) calDlg.showModal(); }
    else calDlg.setAttribute('open', '');
    setTimeout(function () {
      try { if (inp) inp.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }, 80);
  }
  function closeCals() {
    if (!calDlg) return;
    if (typeof calDlg.close === 'function') calDlg.close();
    else calDlg.removeAttribute('open');
  }

  function addCalendar() {
    var inp = $id('calName');
    var name = inp ? inp.value : '';
    var picked = $sel('input[name="calColor"]:checked', $id('calColors'));
    var cal = S.calendars.add(name, picked ? picked.value : '');
    if (!cal) {
      toast('Give the calendar a name');
      if (inp) inp.focus();
      return;
    }
    if (inp) inp.value = '';
    renderCalList();
    pickDefaultColor();
    refreshAll();
    toast('Calendar added');
    if (inp) inp.focus();
  }

  /* =========================================================
     EVENTS
     ========================================================= */
  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!t) return;
    var a = t.dataset.action;
    if (a === 'cals-open') { openCals(); }
    else if (a === 'layout-edit') { setEditing(!editing); }
    else if (a === 'layout-done') { setEditing(false); }
    else if (a === 'layout-up' || a === 'layout-down') {
      var secId = t.dataset.sec;
      if (S.layout.move(secId, a === 'layout-up' ? -1 : 1)) {
        refreshAll();
        focusSel('[data-action="' + a + '"][data-sec="' + secId + '"]');
      }
    }
    else if (a === 'layout-hide') {
      var hid = t.dataset.sec;
      if (!S.layout.hide(hid)) { toast('Keep at least one section on the page'); return; }
      refreshAll();
      toast((SEC_NAMES[hid] || 'Section') + ' hidden');
      focusSel('[data-action="layout-show"][data-sec="' + hid + '"]');
    }
    else if (a === 'layout-show') {
      var sid = t.dataset.sec;
      if (!S.layout.show(sid)) return;
      refreshAll();
      var sec = document.getElementById(sid);
      if (sec && sec.scrollIntoView) {
        var behavior = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth';
        sec.scrollIntoView({ block: 'start', behavior: behavior });
      }
      focusSel('[data-action="layout-up"][data-sec="' + sid + '"], [data-action="layout-hide"][data-sec="' + sid + '"]');
      toast((SEC_NAMES[sid] || 'Section') + ' shown');
    }
    else if (a === 'layout-reset') {
      S.layout.reset();
      refreshAll();
      toast('Layout reset');
      focusSel('[data-action="layout-done"]');
    }
    else if (a === 'cal-toggle') {
      var c = S.calendars.byId(t.dataset.id);
      if (!c) return;
      S.calendars.setHidden(c.id, !c.hidden);
      renderCalList();
      refreshAll();
      toast(c.name + (c.hidden ? ' hidden' : ' shown'));
      focusSel('[data-action="cal-toggle"][data-id="' + c.id + '"]');
    }
    else if (a === 'cal-remove') {
      var r = S.calendars.byId(t.dataset.id);
      if (!r) return;
      if (S.calendars.list().length <= 1) { toast('Keep at least one calendar'); return; }
      var msg = 'Remove the calendar "' + r.name + '"? Events in it on this planner are deleted. Events in Google Calendar are not changed.';
      if (!window.confirm(msg)) return;
      if (S.calendars.remove(r.id)) {
        renderCalList();
        refreshAll();
        toast('Calendar removed');
        focusSel('#calName');
      }
    }
    else if (a === 'cal-google-toggle') {
      var off = S.layout.get().googleOff;
      S.layout.setGoogleOff(!off);
      renderCalList();
      refreshAll();
      toast(off ? 'Google Calendar shown' : 'Google Calendar hidden');
      focusSel('[data-action="cal-google-toggle"]');
    }
  }

  function init() {
    calDlg = $id('calDialog');
    var colors = $id('calColors');
    if (colors) {
      colors.innerHTML = S.CAL_PALETTE.map(function (col, i) {
        return '<label class="swatch" style="--c:' + col + '"><input type="radio" name="calColor" value="' + col + '" aria-label="Color ' + (i + 1) + '"><span aria-hidden="true"></span></label>';
      }).join('');
    }
    if (calDlg) {
      calDlg.addEventListener('click', function (e) {
        if (e.target === calDlg || (e.target.closest && e.target.closest('[data-close]'))) closeCals();
      });
    }
    var form = $id('calForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        addCalendar();
      });
    }
    var nameInp = $id('calName');
    if (nameInp) {
      /* Enter adds the calendar (the page-wide Enter handler would only blur). */
      nameInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          addCalendar();
        }
      });
    }

    document.addEventListener('click', onClick);
    applyLayout();
    if (window.PlannerUI && window.PlannerUI.registerRerender) {
      window.PlannerUI.registerRerender(function () {
        applyLayout();
        if (calDlg && calDlg.open) renderCalList();
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
