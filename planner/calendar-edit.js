/* Will's Planner — change Google Calendar events from the Calendar tab.
   Tap a Google event to edit its title, date, time or note. A small button
   under the month adds an event on the chosen day. Changes go to Google
   Calendar through the planner's server, show at once, and carry an Undo.
   If Google refuses, the change rolls back with a short plain note. When
   the server is not set up, or there is no connection, Google events stay
   read-only exactly as before.

   The feed refreshes on a schedule, so a change is kept on this device
   until the feed shows it, then the saved copy is dropped. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  if (!S || !S.feed || !S.events) return;
  var U = S.util;
  var API = 'https://kbxpguoqmksmeegyazzy.supabase.co/functions/v1/calendar-events';
  var ANON = 'sb_publishable_fo5chxqgCQiBN1nZYuQhlQ__2EO2YLb';
  var KEY = 'wvPlanner.gcalEdits.v1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function clone(o) { return o ? { title: o.title, date: o.date, time: o.time, note: o.note } : null; }
  function fieldsOf(e) {
    return { title: String(e.title || ''), date: String(e.date || ''), time: String(e.time || ''), note: String(e.note || '') };
  }
  function same(a, b) {
    return !!a && !!b && a.title === b.title && a.date === b.date && a.time === b.time && a.note === b.note;
  }
  function byDateTime(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    var at = a.time || '99:99', bt = b.time || '99:99';
    if (at !== bt) return at < bt ? -1 : 1;
    return String(a.title || '').localeCompare(String(b.title || ''));
  }

  /* ---------- local record of changes ---------- */
  var data = { edits: {}, created: [] };
  try {
    var raw = localStorage.getItem(KEY);
    var parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      data.edits = parsed.edits && typeof parsed.edits === 'object' && !Array.isArray(parsed.edits) ? parsed.edits : {};
      data.created = Array.isArray(parsed.created) ? parsed.created.filter(function (c) { return c && c.lid && c.cur; }) : [];
    }
  } catch (e) { data = { edits: {}, created: [] }; }
  function saveData() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }

  /* Drop a local change once the live feed shows it. If the feed is still
     showing the old copy (or the event under its old id), the change stays. */
  function prune() {
    var info = S.feed.info('gcal');
    if (!info.live) return;
    var feedAt = Date.parse(info.at || '') || 0;
    if (!feedAt) return;
    var feed = S.feed.gcalEvents();
    var changed = false;
    Object.keys(data.edits).forEach(function (id) {
      var ed = data.edits[id];
      if (!ed || !ed.at || feedAt <= ed.at) return;
      var base = null;
      for (var i = 0; i < feed.length; i++) if (feed[i] && feed[i].id === id) { base = feed[i]; break; }
      if (!base) { delete data.edits[id]; changed = true; return; }
      if (same(fieldsOf(base), ed.cur)) { delete data.edits[id]; changed = true; }
    });
    if (data.created.length) {
      var kept = data.created.filter(function (c) {
        if (!c.at || feedAt <= c.at) return true;
        var ed = data.edits[c.lid];
        var want = ed && ed.cur ? ed.cur : c.cur;
        var hit = feed.some(function (f) {
          return f && same(fieldsOf(f), want);
        });
        return !hit;
      });
      if (kept.length !== data.created.length) { data.created = kept; changed = true; }
    }
    Object.keys(data.edits).forEach(function (id) {
      if (id.indexOf('google:new-') !== 0) return;
      if (!data.created.some(function (c) { return c.lid === id; })) { delete data.edits[id]; changed = true; }
    });
    if (changed) saveData();
  }

  function createdEvent(c) {
    var ed = data.edits[c.lid];
    var f = ed && ed.cur ? ed.cur : c.cur;
    return {
      id: c.lid, title: f.title, date: f.date, time: f.time, note: f.note,
      area: 'personal', cal: 'google', source: 'google', demo: false, gnew: true
    };
  }

  /* Every part of the page reads events through S.events.list / byId.
     Wrap them so a local change shows everywhere at once. */
  var origList = S.events.list, origById = S.events.byId;
  S.events.list = function (date) {
    var base = origList.apply(S.events, arguments);
    var L = S.layout && S.layout.get ? S.layout.get() : null;
    if (L && L.googleOff) return base;
    prune();
    var out = [];
    (base || []).forEach(function (e) {
      if (e && e.source === 'google' && data.edits[e.id] && data.edits[e.id].cur) {
        out.push(Object.assign({}, e, data.edits[e.id].cur, { id: e.id, source: 'google', cal: 'google', demo: false }));
      } else {
        out.push(e);
      }
    });
    data.created.forEach(function (c) { out.push(createdEvent(c)); });
    if (date) out = out.filter(function (e) { return e.date === date; });
    return out.sort(byDateTime);
  };
  S.events.byId = function (id) {
    var e = origById.call(S.events, id);
    if (e) {
      if (e.source === 'google' && data.edits[e.id] && data.edits[e.id].cur) {
        return Object.assign({}, e, data.edits[e.id].cur, { id: e.id, source: 'google', cal: 'google' });
      }
      return e;
    }
    for (var i = 0; i < data.created.length; i++) if (data.created[i].lid === id) return createdEvent(data.created[i]);
    return null;
  };

  /* ---------- server calls ---------- */
  function callApi(action, body) {
    var A = window.PlannerAuth;
    if (!A || !A.isSignedIn()) return Promise.resolve({ ok: false, code: 'unauthorized', message: 'Sign in to change events.' });
    return A.apiToken().then(function (token) {
      if (!token) return { ok: false, code: 'unauthorized', message: 'Sign in to change events.' };
      return fetch(API, {
        method: 'POST',
        headers: { apikey: ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ action: action }, body || {})),
        cache: 'no-store'
      }).then(function (res) {
        return res.json().catch(function () {
          return { ok: false, code: 'server', message: 'The planner server gave an odd answer. (' + res.status + ')' };
        }).then(function (out) {
          if (res.status === 401) {
            if (A.isSignedIn()) A.lost();
            return { ok: false, code: 'unauthorized', message: (out && out.message) || 'Sign in again.' };
          }
          return out;
        });
      });
    }).catch(function () {
      return { ok: false, code: 'network', message: 'Could not reach the planner server. Try again.' };
    });
  }

  /* ---------- toast with Undo ---------- */
  var toastTimer = null;
  var undoRef = null;
  function showToast(msg, opts) {
    var el = document.getElementById('toast');
    if (!el) return;
    opts = opts || {};
    undoRef = opts.undo ? { kind: opts.kind, id: opts.id } : null;
    el.innerHTML = esc(msg) + (opts.undo
      ? ' <button type="button" class="toast__act" data-gce-undo="1">Undo</button>'
      : '');
    el.classList.toggle('is-act', !!opts.undo);
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on', 'is-act'); undoRef = null; }, opts.undo ? 7000 : (opts.long ? 5200 : 2600));
  }

  /* ---------- readiness ---------- */
  var ready = false, checking = false, checkedAt = 0;
  var pending = {};

  function isLiveGcal() { return !!(S.feed.hasLive && S.feed.hasLive('gcal')); }
  function checkReady(force) {
    if (!isLiveGcal()) return;
    if (checking) return;
    if (!force && checkedAt && Date.now() - checkedAt < 60000) return;
    checking = true;
    checkedAt = Date.now();
    callApi('status').then(function (res) {
      checking = false;
      var next = !!(res && res.ok && res.ready);
      if (next !== ready) { ready = next; enhance(); }
      if (next) checkedAt = 0; /* ready: ask again only when the feed changes */
    }).catch(function () { checking = false; });
  }

  function rerender() {
    if (window.PlannerUI && window.PlannerUI.rerenderAll) window.PlannerUI.rerenderAll();
    enhance();
    if (window.PlannerHub && window.PlannerHub.render) window.PlannerHub.render();
  }

  /* ---------- dialog ---------- */
  var dlg = null, editingId = null, editingBase = null;
  function showErr(msg) {
    var el = document.getElementById('gceError');
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'sheet gcedlg';
    dlg.id = 'gceDialog';
    dlg.setAttribute('aria-labelledby', 'gceTitle');
    dlg.innerHTML =
      '<form id="gceForm" novalidate autocomplete="off">' +
        '<header class="sheet__head">' +
          '<h3 class="sheet__title" id="gceTitle">Edit Google Calendar event</h3>' +
          '<button type="button" class="iconbtn iconbtn--sm" data-gce-close aria-label="Close"><svg aria-hidden="true"><use href="#i-x"/></svg></button>' +
        '</header>' +
        '<p class="gcehint">Changes save to Google Calendar.</p>' +
        '<label class="field">' +
          '<span class="field__label">Title</span>' +
          '<input id="gceTitleIn" class="field__input" type="text" maxlength="90" placeholder="e.g. Worship rehearsal" enterkeyhint="done">' +
        '</label>' +
        '<div class="field-row">' +
          '<label class="field">' +
            '<span class="field__label">Date</span>' +
            '<input id="gceDate" class="field__input" type="date">' +
          '</label>' +
          '<label class="field">' +
            '<span class="field__label">Time <em>optional</em></span>' +
            '<input id="gceTime" class="field__input" type="time">' +
          '</label>' +
        '</div>' +
        '<label class="field">' +
          '<span class="field__label">Note <em>optional</em></span>' +
          '<textarea id="gceNote" class="field__input field__input--area" rows="2" maxlength="240" placeholder="Anything to remember"></textarea>' +
        '</label>' +
        '<p class="formerr" id="gceError" role="alert" hidden></p>' +
        '<div class="sheet__actions">' +
          '<span class="grow"></span>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-gce-close>Cancel</button>' +
          '<button type="submit" class="btn btn--primary btn--sm" id="gceSave">Save changes</button>' +
        '</div>' +
      '</form>';
    document.body.appendChild(dlg);
    var form = dlg.querySelector('#gceForm');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var title = dlg.querySelector('#gceTitleIn').value.replace(/\s+/g, ' ').trim();
      var date = dlg.querySelector('#gceDate').value;
      var time = (dlg.querySelector('#gceTime').value || '').slice(0, 5);
      var note = dlg.querySelector('#gceNote').value.replace(/\s+/g, ' ').trim().slice(0, 240);
      if (!title) { showErr('Give the event a title.'); dlg.querySelector('#gceTitleIn').focus(); return; }
      if (!U.isDate(date)) { showErr('Pick a date for the event.'); dlg.querySelector('#gceDate').focus(); return; }
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { showErr('Pick a valid time, or leave it empty for all day.'); return; }
      var next = { title: title, date: date, time: time, note: note };
      var id = editingId;
      var base = editingBase;
      closeDialog();
      if (id) {
        var prevState = data.edits[id] ? { cur: clone(data.edits[id].cur), prev: clone(data.edits[id].prev), at: data.edits[id].at } : null;
        applyEdit(id, base, next, prevState, { msg: 'Event updated', undo: true });
      } else {
        saveCreate(next);
      }
    });
    dlg.querySelectorAll('[data-gce-close]').forEach(function (b) { b.addEventListener('click', closeDialog); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) closeDialog(); });
    dlg.addEventListener('close', function () { editingId = null; editingBase = null; showErr(''); });
    dlg.querySelector('#gceTitleIn').addEventListener('input', function () { showErr(''); });
    return dlg;
  }
  function openEdit(ev) {
    ensureDialog();
    var f = fieldsOf(ev);
    editingId = ev.id;
    editingBase = clone(f);
    dlg.querySelector('#gceTitle').textContent = 'Edit Google Calendar event';
    dlg.querySelector('#gceSave').textContent = 'Save changes';
    dlg.querySelector('#gceTitleIn').value = f.title;
    dlg.querySelector('#gceDate').value = f.date;
    dlg.querySelector('#gceTime').value = f.time;
    dlg.querySelector('#gceNote').value = f.note;
    showErr('');
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    setTimeout(function () {
      try { dlg.querySelector('#gceTitleIn').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }, 80);
  }
  function openNew() {
    ensureDialog();
    var sel = document.querySelector('#calGrid .calcell.is-sel');
    var date = (sel && sel.getAttribute('data-date')) || U.todayISO();
    editingId = null;
    editingBase = null;
    dlg.querySelector('#gceTitle').textContent = 'New Google Calendar event';
    dlg.querySelector('#gceSave').textContent = 'Add event';
    dlg.querySelector('#gceTitleIn').value = '';
    dlg.querySelector('#gceDate').value = date;
    dlg.querySelector('#gceTime').value = '';
    dlg.querySelector('#gceNote').value = '';
    showErr('');
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    setTimeout(function () {
      try { dlg.querySelector('#gceTitleIn').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }, 80);
  }
  function closeDialog() {
    if (!dlg) return;
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  }

  /* ---------- save, undo, rollback ---------- */
  function applyEdit(id, match, set, prevState, opts) {
    opts = opts || {};
    if (!id || !match || !set || pending[id]) { enhance(); return; }
    var before = data.edits[id] ? { cur: clone(data.edits[id].cur), prev: clone(data.edits[id].prev), at: data.edits[id].at } : prevState;
    var original = (prevState && prevState.prev) ? prevState.prev : (data.edits[id] && data.edits[id].prev ? data.edits[id].prev : match);
    pending[id] = true;
    data.edits[id] = { cur: clone(set), prev: clone(original), at: Date.now() };
    saveData();
    rerender();
    callApi('update', { match: match, set: set }).then(function (res) {
      delete pending[id];
      if (res && res.ok) {
        var applied = (res.applied && res.applied.title) ? res.applied : set;
        data.edits[id] = { cur: clone(applied), prev: clone(original), at: Date.now() };
        saveData();
        rerender();
        showToast(opts.msg || 'Event updated', opts.undo ? { undo: true, kind: 'edit', id: id } : null);
      } else {
        if (before) data.edits[id] = before; else delete data.edits[id];
        saveData();
        rerender();
        showToast((res && res.message) || 'Google Calendar could not save that change. Try again.', { long: true });
      }
    }).catch(function () {
      delete pending[id];
      if (before) data.edits[id] = before; else delete data.edits[id];
      saveData();
      rerender();
      showToast('Could not reach the planner server. Try again.', { long: true });
    });
  }

  function saveCreate(set) {
    var lid = 'google:new-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var entry = { lid: lid, cur: clone(set), at: Date.now() };
    pending[lid] = true;
    data.created.push(entry);
    saveData();
    rerender();
    callApi('create', { set: set }).then(function (res) {
      delete pending[lid];
      if (res && res.ok) {
        entry.cur = (res.applied && res.applied.title) ? res.applied : set;
        entry.at = Date.now();
        saveData();
        rerender();
        showToast('Event added', { undo: true, kind: 'create', id: lid });
      } else {
        data.created = data.created.filter(function (c) { return c.lid !== lid; });
        saveData();
        rerender();
        showToast((res && res.message) || 'Google Calendar could not add that event. Try again.', { long: true });
      }
    }).catch(function () {
      delete pending[lid];
      data.created = data.created.filter(function (c) { return c.lid !== lid; });
      saveData();
      rerender();
      showToast('Could not reach the planner server. Try again.', { long: true });
    });
  }

  function undoEdit(id) {
    var ed = data.edits[id];
    if (!ed || pending[id]) return;
    var back = ed.prev;
    if (!back || same(back, ed.cur)) return;
    applyEdit(id, clone(ed.cur), clone(back), { cur: clone(ed.cur), prev: clone(back), at: ed.at }, { msg: 'Event changed back', undo: false });
  }

  function undoCreate(lid) {
    if (pending[lid]) return;
    var entry = null;
    for (var i = 0; i < data.created.length; i++) if (data.created[i].lid === lid) { entry = data.created[i]; break; }
    if (!entry) return;
    var snapshot = clone(entry.cur);
    pending[lid] = true;
    data.created = data.created.filter(function (c) { return c.lid !== lid; });
    saveData();
    rerender();
    showToast('Event removed', null);
    callApi('delete', { match: snapshot }).then(function (res) {
      delete pending[lid];
      if (res && res.ok) return;
      if (!data.created.some(function (c) { return c.lid === lid; })) {
        data.created.push({ lid: lid, cur: snapshot, at: Date.now() });
        saveData();
        rerender();
      }
      showToast((res && res.message) || 'Google Calendar could not remove that event. Try again.', { long: true });
    }).catch(function () {
      delete pending[lid];
      if (!data.created.some(function (c) { return c.lid === lid; })) {
        data.created.push({ lid: lid, cur: snapshot, at: Date.now() });
        saveData();
        rerender();
      }
      showToast('Could not reach the planner server. Try again.', { long: true });
    });
  }

  /* ---------- drawing touches on the Calendar tab ---------- */
  function enhance() {
    var cal = document.getElementById('calendar');
    if (!cal) return;
    cal.classList.toggle('is-gcedit', ready);
    if (ready) {
      var foot = cal.querySelector('.calfoot');
      if (foot && !foot.querySelector('[data-gce-new]')) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'addbtn addbtn--sm gce-new';
        btn.setAttribute('data-gce-new', '1');
        btn.setAttribute('aria-label', 'New Google Calendar event');
        btn.innerHTML = '<svg aria-hidden="true"><use href="#i-plus"/></svg> Google event';
        foot.insertBefore(btn, foot.firstChild);
      }
    }
    var rows = cal.querySelectorAll('button.ev[data-action="ev-open"]');
    for (var i = 0; i < rows.length; i++) {
      var b = rows[i];
      var ev = S.events.byId(b.getAttribute('data-id'));
      if (!ev) continue;
      var canEdit = ready && ev.source === 'google';
      b.classList.toggle('ev--edit', canEdit);
      if (canEdit) {
        var lbl = 'Edit ' + (ev.title || 'event') + ' in Google Calendar';
        if (b.getAttribute('aria-label') !== lbl) b.setAttribute('aria-label', lbl);
        if (b.getAttribute('title') !== 'Tap to edit in Google Calendar') b.setAttribute('title', 'Tap to edit in Google Calendar');
      }
    }
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-gce-new]') : null;
    if (t) {
      e.preventDefault();
      e.stopPropagation();
      openNew();
      return;
    }
    if (!ready) return;
    var b = e.target && e.target.closest ? e.target.closest('button.ev[data-action="ev-open"]') : null;
    if (!b) return;
    var ev = S.events.byId(b.getAttribute('data-id'));
    if (!ev || ev.source !== 'google') return;
    e.preventDefault();
    e.stopPropagation();
    openEdit(ev);
  }, true);

  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-gce-undo]') : null;
    if (!btn || !undoRef) return;
    e.preventDefault();
    e.stopPropagation();
    var ref = undoRef;
    undoRef = null;
    if (ref.kind === 'create') undoCreate(ref.id);
    else if (ref.kind === 'edit') undoEdit(ref.id);
  });

  /* ---------- start ---------- */
  function tick() {
    if (isLiveGcal()) { prune(); checkReady(false); }
    enhance();
  }
  function start() {
    var wrap = document.getElementById('calAgenda');
    if (window.MutationObserver && wrap) {
      var queued = false;
      var mo = new MutationObserver(function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () { queued = false; tick(); });
      });
      var calSec = document.getElementById('calendar');
      if (calSec) mo.observe(calSec, { childList: true, subtree: true });
    }
    if (S.feed.onUpdate) S.feed.onUpdate(function () { setTimeout(tick, 0); });
    if (window.PlannerUI && window.PlannerUI.registerRerender) window.PlannerUI.registerRerender(function () { enhance(); });
    tick();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
