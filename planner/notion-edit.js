/* Will's Planner — change Notion tasks from the Tasks tab.
   Adds a check box (mark done) and a status picker to each task that comes
   from Notion. Status names come from the Tasks database itself. A change
   shows at once; if Notion refuses, the row goes back and a short, plain
   note says why. When the server is not set up, or there is no connection,
   the list stays read-only, exactly like before. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  if (!S || !S.feed) return;
  var U = S.util;
  var API = 'https://kbxpguoqmksmeegyazzy.supabase.co/functions/v1/notion-tasks';
  var ANON = 'sb_publishable_fo5chxqgCQiBN1nZYuQhlQ__2EO2YLb';
  var EDITS_KEY = 'wvPlanner.notionEdits.v1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* ---------- local record of changes ----------
     Keeps an instant change across reloads until a newer feed arrives, and
     keeps a finished task from popping back while the feed catches up. */
  var edits = {};
  try {
    var rawEdits = localStorage.getItem(EDITS_KEY);
    var parsedEdits = rawEdits ? JSON.parse(rawEdits) : null;
    edits = parsedEdits && typeof parsedEdits === 'object' && !Array.isArray(parsedEdits) ? parsedEdits : {};
  } catch (e) { edits = {}; }
  function saveEdits() {
    try { localStorage.setItem(EDITS_KEY, JSON.stringify(edits)); } catch (e) { /* ignore */ }
  }
  function pruneEdits() {
    var at = Date.parse(S.feed.info('notion_tasks').at || '') || 0;
    if (!at) return;
    var changed = false;
    Object.keys(edits).forEach(function (id) {
      var e = edits[id];
      if (e && Number(e.at) > 0 && at > Number(e.at)) { delete edits[id]; changed = true; }
    });
    if (changed) saveEdits();
  }

  /* Wrap the feed's Notion task list so every part of the page (Tasks list,
     Home cards, hero) sees the same instant changes. */
  var rawNotionTasks = S.feed.notionTasks;
  if (typeof rawNotionTasks === 'function' && !S.feed._ntEditWrapped) {
    S.feed.notionTasks = function () {
      var list = rawNotionTasks.apply(S.feed, arguments);
      pruneEdits();
      if (!Array.isArray(list) || !list.length) return list || [];
      var out = [];
      list.forEach(function (t) {
        if (!t) return;
        var e = t.id && edits[t.id];
        if (e && e.status) {
          if (e.isDone) return; /* finished tasks leave the open list at once */
          out.push(Object.assign({}, t, { status: e.status, local: true }));
        } else {
          out.push(t);
        }
      });
      return out;
    };
    S.feed._ntEditWrapped = true;
  }

  /* ---------- server calls ---------- */
  function callApi(action, body) {
    var A = window.PlannerAuth;
    if (!A || !A.isSignedIn()) return Promise.resolve({ ok: false, code: 'unauthorized', message: 'Sign in to change tasks.' });
    return A.apiToken().then(function (token) {
      if (!token) return { ok: false, code: 'unauthorized', message: 'Sign in to change tasks.' };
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

  var nt = {
    ready: false, busy: false, failed: false, options: [], current: {},
    doneStatus: 'Done', defaultStatus: '', at: 0, feedAt: 0, pending: {}
  };

  function isLive() { return !!(S.feed.hasLive && S.feed.hasLive('notion_tasks')); }
  function loadStatuses(force) {
    if (!isLive() || nt.busy) return;
    if (!force && (nt.ready || nt.failed) && Date.now() - nt.at < 5 * 60000) return;
    nt.busy = true;
    nt.at = Date.now();
    callApi('statuses').then(function (res) {
      nt.busy = false;
      if (res && res.ok && Array.isArray(res.options) && res.options.length) {
        nt.ready = true;
        nt.failed = false;
        nt.options = res.options;
        nt.current = res.current && typeof res.current === 'object' ? res.current : {};
        nt.doneStatus = res.doneStatus || 'Done';
        nt.defaultStatus = res.defaultStatus || res.options[0].name;
        nt.at = Date.now();
        enhance();
      } else {
        /* Not set up, no access, or offline: stay read-only and quiet. */
        nt.failed = true;
      }
    }).catch(function () { nt.busy = false; nt.failed = true; });
  }

  /* ---------- reading and drawing a row ---------- */
  function statusOf(t) {
    var e = t.id && edits[t.id];
    if (e && e.status) return e.status;
    if (t.id && nt.current[t.id]) return nt.current[t.id];
    if (t.status) return t.status;
    return nt.defaultStatus || 'Not Done';
  }
  function groupOf(name) {
    for (var i = 0; i < nt.options.length; i++) if (nt.options[i].name === name) return nt.options[i].group || '';
    return '';
  }
  function toneOf(name) {
    if (name === nt.doneStatus) return ' is-done';
    return /progress/i.test(groupOf(name)) ? ' is-doing' : '';
  }
  function sortTasks(a, b) {
    var ad = U.isDate(a.due) ? a.due : '9999-12-31';
    var bd = U.isDate(b.due) ? b.due : '9999-12-31';
    return ad < bd ? -1 : ad > bd ? 1 : 0;
  }

  function decorate(row, t) {
    var pending = !!(t.id && nt.pending[t.id]);
    var status = statusOf(t);
    row.setAttribute('data-nt-row', t.id);
    row.classList.toggle('is-pending', pending);
    if (pending) row.setAttribute('aria-busy', 'true'); else row.removeAttribute('aria-busy');

    var check = row.querySelector('input[data-nt-check]');
    if (!check) {
      var label = document.createElement('label');
      label.className = 'check ncheck';
      label.innerHTML = '<input type="checkbox" data-nt-check="' + esc(t.id) + '" aria-label="' +
        esc('Mark ' + (t.text || 'task') + ' done in Notion') + '">';
      var mark = row.querySelector('.extmark');
      if (mark && mark.parentNode === row) row.replaceChild(label, mark);
      else row.insertBefore(label, row.firstChild);
      check = label.querySelector('input');
    }
    check.checked = status === nt.doneStatus;
    check.disabled = pending;

    var meta = row.querySelector('.task__meta');
    var sel = row.querySelector('select[data-nt-status]');
    if (!sel && meta) {
      sel = document.createElement('select');
      sel.className = 'ntstatus';
      sel.setAttribute('data-nt-status', t.id);
      sel.setAttribute('aria-label', 'Status for ' + (t.text || 'task') + ' in Notion');
      sel.innerHTML = nt.options.map(function (o) {
        return '<option value="' + esc(o.name) + '">' + esc(o.name) + '</option>';
      }).join('');
      meta.appendChild(sel);
    }
    if (sel) {
      if (nt.options.every(function (o) { return o.name !== status; })) {
        var extra = document.createElement('option');
        extra.value = status;
        extra.textContent = status;
        sel.appendChild(extra);
      }
      sel.value = status;
      sel.className = 'ntstatus' + toneOf(status);
      sel.disabled = pending;
    }
  }

  /* Notion rows draw in the same order as the feed list, so pair them up by
     position and confirm the words match before touching a row. */
  function enhance() {
    if (!nt.ready || !isLive()) return;
    var ul = document.getElementById('taskListNotion');
    if (!ul) return;
    var rows = Array.prototype.slice.call(ul.children).filter(function (el) {
      return el && el.tagName === 'LI' && el.classList.contains('task--ext');
    });
    if (!rows.length) return;
    var tasks = S.feed.notionTasks().filter(function (t) { return t && t.text; }).slice().sort(sortTasks);
    var used = [];
    rows.forEach(function (row, i) {
      var textEl = row.querySelector('.exttext');
      var want = textEl ? textEl.textContent : '';
      var pick = -1;
      if (tasks[i] && !used[i] && (tasks[i].text || 'Untitled task') === want) {
        pick = i;
      } else {
        for (var k = 0; k < tasks.length; k++) {
          if (!used[k] && (tasks[k].text || 'Untitled task') === want) { pick = k; break; }
        }
      }
      if (pick === -1) return;
      used[pick] = true;
      decorate(row, tasks[pick]);
    });
  }

  /* ---------- making a change ---------- */
  function rerender() {
    if (window.PlannerUI && window.PlannerUI.rerenderAll) window.PlannerUI.rerenderAll();
    enhance();
  }
  function focusStatus(id) {
    requestAnimationFrame(function () {
      var el = document.querySelector('select[data-nt-status="' + id + '"]');
      if (!el || el.disabled) return;
      try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    });
  }

  var toastTimer = null;
  var undoId = '';
  function showToast(msg, opts) {
    var el = document.getElementById('toast');
    if (!el) return;
    opts = opts || {};
    undoId = opts.undo ? (opts.id || '') : '';
    el.innerHTML = esc(msg) + (opts.undo
      ? ' <button type="button" class="toast__act" data-nt-undo="1">Undo</button>'
      : '');
    el.classList.toggle('is-act', !!opts.undo);
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on', 'is-act'); undoId = ''; }, opts.undo ? 6500 : (opts.long ? 5200 : 2600));
  }

  function setStatus(id, status, opts) {
    opts = opts || {};
    if (!id || !status || nt.pending[id]) { enhance(); return; }
    var prevEdit = edits[id] ? Object.assign({}, edits[id]) : null;
    var prev = prevEdit && prevEdit.status ? prevEdit.status : (nt.current[id] || nt.defaultStatus || '');
    var isDone = status === nt.doneStatus;
    nt.pending[id] = true;
    edits[id] = { status: status, prev: prev, isDone: isDone, at: Date.now() };
    saveEdits();
    rerender();
    callApi('update', { page_id: id, status: status }).then(function (res) {
      delete nt.pending[id];
      if (res && res.ok) {
        var applied = res.status || status;
        var nowDone = !!res.done || applied === nt.doneStatus;
        nt.current[id] = applied;
        if (applied !== status || nowDone !== isDone) {
          edits[id] = { status: applied, prev: prev, isDone: nowDone, at: Date.now() };
          saveEdits();
        }
        rerender();
        if (!nowDone) focusStatus(id);
        var msg = opts.msg || (nowDone ? 'Task marked done' : 'Status set to ' + applied);
        showToast(msg, (nowDone || opts.undo) ? { undo: true, id: id } : null);
      } else {
        if (prevEdit) edits[id] = prevEdit; else delete edits[id];
        saveEdits();
        rerender();
        showToast((res && res.message) || 'Notion could not save that change. Try again.', { long: true });
      }
    }).catch(function () {
      delete nt.pending[id];
      if (prevEdit) edits[id] = prevEdit; else delete edits[id];
      saveEdits();
      rerender();
      showToast('Could not reach the planner server. Try again.', { long: true });
    });
  }

  function undo() {
    var id = undoId;
    if (!id || nt.pending[id]) return;
    var edit = edits[id];
    if (!edit) return;
    var back = edit.prev || nt.defaultStatus || '';
    if (!back || back === edit.status) return;
    var msg = back === nt.doneStatus ? 'Task marked done' : (edit.isDone ? 'Task is open again' : 'Status set to ' + back);
    setStatus(id, back, { undo: false, msg: msg });
  }

  /* ---------- events ---------- */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('input[data-nt-check]')) {
      if (t.checked && nt.ready) setStatus(t.getAttribute('data-nt-check'), nt.doneStatus, { undo: true });
      else enhance();
    } else if (t.matches('select[data-nt-status]')) {
      if (nt.ready && t.value) setStatus(t.getAttribute('data-nt-status'), t.value, { undo: true });
      else enhance();
    }
  });
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-nt-undo]') : null;
    if (btn) { e.preventDefault(); undo(); }
  });

  /* Small hook for the Today report so its check boxes use the same path. */
  window.PlannerNotionTasks = {
    ready: function () { return !!nt.ready; },
    markDone: function (id, opts) {
      if (!nt.ready || !id) return false;
      setStatus(String(id), nt.doneStatus, opts || { undo: true });
      return true;
    }
  };

  /* ---------- start ---------- */
  function tick() {
    if (!isLive()) return;
    var saved = S.feed.meta().savedAt || 0;
    if (saved && saved !== nt.feedAt) { nt.feedAt = saved; loadStatuses(true); }
    else loadStatuses(false);
    enhance();
  }
  function start() {
    var body = document.getElementById('tasksBody');
    if (body && window.MutationObserver) {
      var queued = false;
      var mo = new MutationObserver(function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () { queued = false; tick(); });
      });
      mo.observe(body, { childList: true });
    }
    if (S.feed.onUpdate) S.feed.onUpdate(function () { setTimeout(tick, 0); });
    tick();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
