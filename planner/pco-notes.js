/* Will's Planner — Update Notes for Planning Center plans.
   Opens a panel for one plan: every item in order, its time, title, current
   description and the current value for each note category. He can tick
   items or change values, check the teaching time found on the Weekend
   Planner page, see a short preview, then push only those changes to
   Planning Center. The old values are kept so Undo can put them back. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S && S.util;
  if (!S || !U) return;

  var API = 'https://kbxpguoqmksmeegyazzy.supabase.co/functions/v1/pco-notes';
  var ANON = 'sb_publishable_fo5chxqgCQiBN1nZYuQhlQ__2EO2YLb';
  var UNDO_KEY = 'wvPlanner.pcoUndo.v1';
  var TIME_RE = /^\d{1,3}:\d{2}(?::\d{2})?$/;
  var LIGHT_SCENES = ['Pre-Service', 'E1', 'E2', 'E3', 'T1', 'T2', 'R1', 'R2', 'R3', 'MED', 'Video Teaching', 'Live Teaching', 'Baptism', 'Video', 'Communion Setup', 'Communion'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function $id(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function norm(s) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim(); }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + pad(m) + ' ' + ap;
  }
  function fmtDur(sec) {
    var n = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(n / 60), s = n % 60;
    return m + ':' + pad(s);
  }
  function fmtDelta(sec) {
    var n = Math.round(Number(sec) || 0);
    if (!n) return '0:00';
    var sign = n > 0 ? '+' : '-';
    var a = Math.abs(n);
    return sign + Math.floor(a / 60) + ':' + pad(a % 60);
  }
  function parseDur(text) {
    var s = String(text || '').trim();
    if (!TIME_RE.test(s)) return NaN;
    var p = s.split(':').map(Number);
    if (p.length === 2) return p[1] > 59 ? NaN : p[0] * 60 + p[1];
    if (p[1] > 59 || p[2] > 59) return NaN;
    return p[0] * 3600 + p[1] * 60 + p[2];
  }
  function cleanDuration(text) {
    var s = String(text || '').trim();
    if (!TIME_RE.test(s)) return '';
    var p = s.split(':').map(Number);
    if (p.length === 2 && p[1] <= 59) return p[0] + ':' + pad(p[1]);
    if (p.length === 3 && p[1] <= 59 && p[2] <= 59) return p[0] + ':' + pad(p[1]) + ':' + pad(p[2]);
    return '';
  }
  function isTeaching(item) { return /^\s*(video\s*)?teaching\b/i.test(String(item && item.title || '')); }

  function categoryKind(name) {
    var s = String(name || '').toLowerCase().replace(/[^a-z]/g, '');
    if (s === 'lights' || s === 'lighting') return 'lights';
    if (s === 'director') return 'director';
    if (s === 'audiovisual' || s === 'audio' || s === 'av') return 'audio';
    return '';
  }
  /* Map a saved Lights value onto the fixed scene list when every part matches.
     Free text that does not map stays as a custom value. */
  function parseLights(val) {
    var s = String(val == null ? '' : val).trim();
    if (!s) return { selected: [], custom: false };
    var parts = s.split('/').map(function (p) { return p.trim(); });
    if (!parts.length || parts.some(function (p) { return !p; })) return { selected: [], custom: true };
    var byKey = {};
    LIGHT_SCENES.forEach(function (scene) { byKey[scene.toLowerCase()] = scene; });
    var chosen = {};
    for (var i = 0; i < parts.length; i++) {
      var hit = byKey[parts[i].toLowerCase()];
      if (!hit) return { selected: [], custom: true };
      chosen[hit] = true;
    }
    var selected = LIGHT_SCENES.filter(function (scene) { return chosen[scene]; });
    return { selected: selected, custom: false };
  }
  function lightsSummary(val) {
    var s = String(val == null ? '' : val).trim();
    if (!s) return { text: 'Choose scenes', empty: true, custom: false };
    var parsed = parseLights(s);
    if (parsed.custom) return { text: s, empty: false, custom: true };
    return { text: parsed.selected.join(' / '), empty: false, custom: false };
  }
  function stripPrefix(content, categoryName) {
    var s = String(content == null ? '' : content).replace(/\r\n?/g, '\n').trim();
    var names = [categoryName, 'Lights', 'Lighting', 'Director', 'Audio/Visual', 'Audio / Visual', 'Audio', 'AV']
      .filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < names.length; i++) {
      var nm = names[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp('^\\s*' + nm + '\\s*[:\\-\\u2013\\u2014]\\s*', 'i');
      if (re.test(s)) { s = s.replace(re, ''); break; }
    }
    return s.trim();
  }
  function primaryRank(name) {
    var k = categoryKind(name);
    return k === 'lights' ? 0 : k === 'director' ? 1 : k === 'audio' ? 2 : 3;
  }
  /* Show Lights, Director and Audio/Visual for every item, plus any other
     category that already has a note in this plan. */
  function visibleCategories(data) {
    var all = Array.isArray(data && data.categories) ? data.categories : [];
    var used = {};
    var items = Array.isArray(data && data.items) ? data.items : [];
    items.forEach(function (it) {
      (it.notes || []).forEach(function (n) { if (n && n.category_id != null) used[String(n.category_id)] = true; });
    });
    return all.filter(function (c) { return categoryKind(c.name) || used[String(c.id)]; })
      .slice()
      .sort(function (a, b) {
        return (primaryRank(a.name) - primaryRank(b.name)) || ((Number(a.sequence) || 0) - (Number(b.sequence) || 0)) || String(a.name).localeCompare(String(b.name));
      });
  }
  function parseTeachingDescription(desc) {
    var text = String(desc || '');
    function pick(label) {
      var re = new RegExp(label + '\\s*[-\\u2013\\u2014:]\\s*(\\d{1,3}:\\d{2}(?::\\d{2})?)', 'i');
      var m = re.exec(text);
      return m ? m[1] : '';
    }
    return {
      full: pick('Full\\s+Length'),
      start: pick('Prayer\\s+Start'),
      length: pick('Prayer\\s+Length')
    };
  }

  /* ---------- saved undo values (per plan, last 7 days) ---------- */
  function readUndoStore() {
    try {
      var raw = localStorage.getItem(UNDO_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch (e) { return {}; }
  }
  function writeUndoStore(store) {
    try { localStorage.setItem(UNDO_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  }
  function loadUndo(planId) {
    var store = readUndoStore();
    var hit = store[planId];
    var cutoff = Date.now() - 7 * 86400000;
    var changed = false;
    Object.keys(store).forEach(function (k) {
      if (!store[k] || Number(store[k].at) < cutoff) { delete store[k]; changed = true; }
    });
    if (changed) writeUndoStore(store);
    return hit && Array.isArray(hit.ops) && hit.ops.length ? hit : null;
  }
  function saveUndo(planId, undo) {
    if (!undo || !Array.isArray(undo.ops) || !undo.ops.length) return;
    var store = readUndoStore();
    store[planId] = undo;
    writeUndoStore(store);
  }
  function dropUndo(planId) {
    var store = readUndoStore();
    delete store[planId];
    writeUndoStore(store);
  }

  /* ---------- server call ---------- */
  function callApi(action, body) {
    var A = window.PlannerAuth;
    if (!A || !A.isSignedIn()) return Promise.resolve({ ok: false, code: 'unauthorized', message: 'Sign in to update notes.' });
    return A.apiToken().then(function (token) {
      if (!token) return { ok: false, code: 'unauthorized', message: 'Sign in to update notes.' };
      return fetch(API, {
        method: 'POST',
        headers: { apikey: ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ action: action }, body || {})),
        cache: 'no-store'
      }).then(function (res) {
        return res.json().catch(function () {
          return { ok: false, code: 'server', message: 'The planner server gave an odd answer. Try again.' };
        }).then(function (out) {
          if (res.status === 401) {
            if (A.isSignedIn()) A.lost();
            return { ok: false, code: 'unauthorized', message: (out && out.message) || 'Sign in again.' };
          }
          return out || { ok: false, code: 'server', message: 'The planner server gave an odd answer. Try again.' };
        });
      });
    }).catch(function () {
      return { ok: false, code: 'network', message: 'Could not reach the planner server. Check the connection and try again.' };
    });
  }

  /* ---------- state ---------- */
  var dlg = null;
  var state = null;

  function newState(planId, date, title) {
    return {
      planId: planId, date: date, title: title || '',
      data: null, values: {}, initial: {}, selected: {}, noteExists: {},
      teachOn: false, teach: { full: '', start: '', length: '' },
      teachInitial: { full: '', start: '', length: '' },
      teachItemId: '',
      undo: loadUndo(planId),
      busy: false, loading: false, error: '', message: '',
      dirtyPreview: null
    };
  }

  function buildStateFromData(data, keep) {
    var st = keep;
    st.data = data;
    st.values = {}; st.initial = {}; st.selected = {}; st.noteExists = {};
    st.teachOn = false; st.teachItemId = '';
    st.teach = { full: '', start: '', length: '' };
    st.teachInitial = { full: '', start: '', length: '' };
    var cats = visibleCategories(data);
    var items = Array.isArray(data.items) ? data.items : [];
    items.forEach(function (it) {
      var vals = {}, init = {}, exists = {};
      var notes = Array.isArray(it.notes) ? it.notes : [];
      cats.forEach(function (cat) {
        var found = null;
        for (var i = 0; i < notes.length; i++) {
          if (String(notes[i].category_id) === String(cat.id)) { found = notes[i]; break; }
        }
        var val = found ? stripPrefix(found.content, cat.name) : '';
        vals[cat.id] = val;
        init[cat.id] = val;
        exists[cat.id] = !!found;
      });
      st.values[it.id] = vals;
      st.initial[it.id] = init;
      st.noteExists[it.id] = exists;
      st.selected[it.id] = false;
      if (!st.teachItemId && isTeaching(it)) {
        st.teachItemId = it.id;
        var hub = data.hub && data.hub.found ? data.hub : null;
        var fromDesc = parseTeachingDescription(it.description);
        var t = hub
          ? { full: cleanDuration(hub.full), start: cleanDuration(hub.prayer_start), length: cleanDuration(hub.prayer_length) }
          : { full: cleanDuration(fromDesc.full), start: cleanDuration(fromDesc.start), length: cleanDuration(fromDesc.length) };
        st.teach = { full: t.full, start: t.start, length: t.length };
        st.teachInitial = { full: t.full, start: t.start, length: t.length };
      }
    });
    st.dirtyPreview = null;
    return st;
  }

  function pickItemFor(itemId, card) {
    if (!state) return;
    if (!state.selected[itemId]) {
      state.selected[itemId] = true;
      var cb = dlg && dlg.querySelector('input[data-pco-item][data-item="' + cssEsc(itemId) + '"]');
      if (cb) cb.checked = true;
    }
    if (card) card.classList.add('is-picked');
  }

  /* ---------- suggestions for pick lists ---------- */
  function datalistValues(kind, data) {
    var out = [];
    function add(v) {
      var s = String(v || '').trim();
      if (!s) return;
      if (out.length < 40 && !out.some(function (x) { return x.toLowerCase() === s.toLowerCase(); })) out.push(s);
    }
    var sug = data && data.suggestions ? data.suggestions[kind] : [];
    (Array.isArray(sug) ? sug : []).forEach(add);
    var cats = Array.isArray(data && data.categories) ? data.categories : [];
    var items = Array.isArray(data && data.items) ? data.items : [];
    items.forEach(function (it) {
      var cat = cats.filter(function (c) { return categoryKind(c.name) === kind; })[0];
      if (!cat) return;
      var vals = state && state.values && state.values[it.id];
      if (vals && vals[cat.id]) add(vals[cat.id]);
    });
    return out;
  }

  /* ---------- build changes / preview ---------- */
  function buildChanges() {
    var st = state;
    var data = st.data;
    var items = Array.isArray(data.items) ? data.items : [];
    var cats = visibleCategories(data);
    var byId = {};
    items.forEach(function (it) { byId[it.id] = it; });
    var requests = [];
    var byReq = {};
    var lines = [];
    var error = '';

    function reqFor(itemId) {
      if (!byReq[itemId]) {
        byReq[itemId] = { id: itemId, title: byId[itemId] ? byId[itemId].title : '', note_updates: [] };
        requests.push(byReq[itemId]);
      }
      return byReq[itemId];
    }

    items.forEach(function (it) {
      if (!st.selected[it.id]) return;
      var vals = st.values[it.id] || {}, init = st.initial[it.id] || {}, exists = st.noteExists[it.id] || {};
      cats.forEach(function (cat) {
        var nowVal = String(vals[cat.id] == null ? '' : vals[cat.id]).trim();
        var oldVal = String(init[cat.id] == null ? '' : init[cat.id]).trim();
        if (nowVal === oldVal) return;
        if (!exists[cat.id] && nowVal === '') return; /* never create an empty note */
        var req = reqFor(it.id);
        req.note_updates.push({ category_id: String(cat.id), content: nowVal });
        lines.push({
          item: it.title || 'Item',
          text: cat.name + ': ' + (oldVal ? oldVal : exists[cat.id] ? '(empty)' : '(no note)') + ' \u2192 ' + (nowVal ? nowVal : '(clear)')
        });
      });
    });

    var teaching = st.teachItemId ? byId[st.teachItemId] : null;
    if (teaching && st.teachOn) {
      var full = cleanDuration(st.teach.full), start = cleanDuration(st.teach.start), len = cleanDuration(st.teach.length);
      if (!full || !start || !len) {
        error = 'Type times like 43:17 for Full Length, Prayer Start and Prayer Length.';
      } else {
        var fullSec = parseDur(full);
        if (!isFinite(fullSec) || fullSec <= 0) {
          error = 'Full Length must be a time like 43:17.';
        } else {
          var desc = 'Full Length - ' + full + '\nPrayer Start - ' + start + '\nPrayer Length - ' + len;
          var oldLen = Number(teaching.length) || 0;
          var descChanged = norm(desc) !== norm(teaching.description);
          var lenChanged = fullSec !== oldLen;
          if (descChanged || lenChanged) {
            var req = reqFor(teaching.id);
            req.description = desc;
            req.length = fullSec;
            var when = teaching.starts_at ? fmtTime(teaching.starts_at) : '';
            if (lenChanged) {
              lines.push({
                item: teaching.title || 'Teaching',
                text: 'Length ' + (oldLen ? fmtDur(oldLen) : 'none') + ' \u2192 ' + fmtDur(fullSec) + (when ? ' \u00b7 starts ' + when : '') + ' \u00b7 later items move to match'
              });
            }
            if (descChanged) {
              lines.push({ item: teaching.title || 'Teaching', text: 'Description updated to Full Length ' + full + ', Prayer Start ' + start + ', Prayer Length ' + len });
            }
          }
        }
      }
    }

    var requestsOut = requests.filter(function (r) {
      return (r.note_updates && r.note_updates.length) || r.description !== undefined || r.length !== undefined;
    }).map(function (r) {
      var o = { id: r.id };
      if (r.note_updates && r.note_updates.length) o.note_updates = r.note_updates;
      if (r.description !== undefined) o.description = r.description;
      if (r.length !== undefined) o.length = r.length;
      return o;
    });
    return { requests: requestsOut, lines: lines, error: error };
  }

  /* ---------- dialog shell ---------- */
  function ensureDialog() {
    if (dlg) return dlg;
    dlg = $id('pcoNotesDialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'sheet pconotedlg';
    dlg.id = 'pcoNotesDialog';
    dlg.setAttribute('aria-labelledby', 'pcoNotesTitle');
    dlg.innerHTML = '<div class="pconote__wrap" id="pcoNotesWrap"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) { closeDialog(); return; }
      var lc = e.target && e.target.closest ? e.target.closest('[data-pco-lights-clear]') : null;
      if (lc) {
        var lcItem = lc.getAttribute('data-item'), lcCat = lc.getAttribute('data-cat');
        var lcPanel = lc.closest('.pnote-lights__panel');
        if (lcPanel) {
          var lcBoxes = lcPanel.querySelectorAll('input[data-pco-light]');
          for (var li = 0; li < lcBoxes.length; li++) lcBoxes[li].checked = false;
        }
        applyLightsChange(lcPanel, lcItem, lcCat, '');
        return;
      }
      var t = e.target && e.target.closest ? e.target.closest('[data-pco-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-pco-act');
      if (act === 'close') closeDialog();
      else if (act === 'push') doPush();
      else if (act === 'undo') doUndo();
      else if (act === 'retry') {
        if (state && !state.busy) {
          state.busy = true;
          renderLoading('Reading the plan from Planning Center\u2026');
          loadPlan();
        }
      }
    });
    dlg.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !state) return;
      if (t.hasAttribute('data-pco-note')) {
        var itemId = t.getAttribute('data-item'), catId = t.getAttribute('data-cat');
        if (!state.values[itemId]) state.values[itemId] = {};
        state.values[itemId][catId] = t.value;
        pickItemFor(itemId, t.closest ? t.closest('.pnoteitem') : null);
        refreshPreview();
      } else if (t.hasAttribute('data-pco-teach')) {
        var f = t.getAttribute('data-pco-teach');
        if (f === 'full' || f === 'start' || f === 'length') {
          state.teach[f] = t.value;
          refreshPreview();
        }
      }
    });
    dlg.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !state) return;
      if (t.hasAttribute('data-pco-item')) {
        var id = t.getAttribute('data-item');
        state.selected[id] = !!t.checked;
        var card = t.closest ? t.closest('.pnoteitem') : null;
        if (card) card.classList.toggle('is-picked', !!t.checked);
        refreshPreview();
      } else if (t.hasAttribute('data-pco-light')) {
        var panel = t.closest ? t.closest('.pnote-lights__panel') : null;
        if (!panel) return;
        var lItem = t.getAttribute('data-item'), lCat = t.getAttribute('data-cat');
        var selected = [];
        var boxes = panel.querySelectorAll('input[data-pco-light]');
        for (var bi = 0; bi < boxes.length; bi++) if (boxes[bi].checked) selected.push(boxes[bi].value);
        applyLightsChange(panel, lItem, lCat, selected.join(' / '));
      } else if (t.hasAttribute('data-pco-teaching')) {
        state.teachOn = !!t.checked;
        refreshPreview();
      }
    });
    return dlg;
  }
  function cssEsc(s) {
    if (window.CSS && window.CSS.escape) return window.CSS.escape(String(s));
    return String(s).replace(/["\\]/g, '\\$&');
  }
  function applyLightsChange(panel, itemId, catId, newVal) {
    if (!state) return;
    if (!state.values[itemId]) state.values[itemId] = {};
    state.values[itemId][catId] = newVal;
    var card = panel && panel.closest ? panel.closest('.pnoteitem') : null;
    pickItemFor(itemId, card);
    var dd = panel && panel.closest ? panel.closest('details.pnote-lights__dd') : null;
    if (dd) {
      var summary = lightsSummary(newVal);
      var btn = dd.querySelector('.pnote-lights__btn');
      var txt = dd.querySelector('.pnote-lights__btn span');
      if (btn) btn.classList.toggle('is-custom', !!summary.custom);
      if (txt) {
        txt.textContent = summary.text;
        txt.className = summary.empty ? 'is-empty' : (summary.custom ? 'is-custom' : '');
      }
      var hint = dd.parentNode ? dd.parentNode.querySelector('.pnote-lights__hint') : null;
      if (hint) hint.hidden = !summary.custom;
    }
    refreshPreview();
  }

  function renderLoading(text) {
    var wrap = $id('pcoNotesWrap');
    if (!wrap) return;
    wrap.innerHTML = '<div class="pconote__head"><div><p class="pconote__kicker">Planning Center</p><h3 class="pconote__title" id="pcoNotesTitle">Update Notes</h3></div>' +
      '<button type="button" class="iconbtn iconbtn--sm" data-pco-act="close" aria-label="Close Update Notes"><svg aria-hidden="true"><use href="#i-x"/></svg></button></div>' +
      '<div class="pconote__body"><p class="pconote__loading">' + esc(text || 'Loading the plan\u2026') + '</p></div>';
  }

  function render() {
    var wrap = $id('pcoNotesWrap');
    if (!wrap || !state) return;
    var data = state.data;
    if (!data) { renderLoading('Loading the plan\u2026'); return; }
    var items = Array.isArray(data.items) ? data.items : [];
    var cats = visibleCategories(data);
    var hub = data.hub || {};
    var planDate = state.date;
    var title = state.title || data.plan && data.plan.title || '';

    var html = '<div class="pconote__head">' +
      '<div><p class="pconote__kicker">Planning Center \u00b7 Greer services</p>' +
      '<h3 class="pconote__title" id="pcoNotesTitle">Update Notes</h3>' +
      '<p class="pconote__sub">' + esc(fmtPlanDate(planDate)) + (title ? ' \u00b7 ' + esc(title) : '') + '</p></div>' +
      '<button type="button" class="iconbtn iconbtn--sm" data-pco-act="close" aria-label="Close Update Notes"><svg aria-hidden="true"><use href="#i-x"/></svg></button>' +
      '</div>';

    html += '<div class="pconote__body">';
    html += '<p class="pconote__hint">These are the notes and times in Planning Center now. Tick an item or change a value. Only ticked or changed items are sent when you push.</p>';
    if (state.error) html += '<p class="pconote__err" role="alert">' + esc(state.error) + '</p>';
    if (state.message) html += '<p class="pconote__ok" role="status">' + esc(state.message) + '</p>';

    if (!items.length) {
      html += '<p class="pconote__empty">This plan has no items yet.</p>';
    }

    // Pick lists for the Director and Audio/Visual note fields.
    var lists = { director: datalistValues('director', data), audio: datalistValues('audio', data) };
    Object.keys(lists).forEach(function (kind) {
      if (!lists[kind].length) return;
      html += '<datalist id="pcoList-' + kind + '">' + lists[kind].map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join('') + '</datalist>';
    });

    items.forEach(function (it) {
      var teaching = it.id === state.teachItemId;
      var time = it.starts_at ? fmtTime(it.starts_at) : '';
      html += '<section class="pnoteitem' + (state.selected[it.id] ? ' is-picked' : '') + (teaching ? ' is-teaching' : '') + '" data-pco-itemcard="' + esc(it.id) + '">';
      html += '<div class="pnoteitem__top">' +
        '<label class="pnotecheck"><input type="checkbox" data-pco-item data-item="' + esc(it.id) + '"' + (state.selected[it.id] ? ' checked' : '') + ' aria-label="Include ' + esc(it.title || 'this item') + '"><span>Include</span></label>' +
        (time ? '<span class="pnoteitem__time">' + esc(time) + '</span>' : '') +
        '<h4 class="pnoteitem__title">' + esc(it.title || 'Untitled item') + '</h4>' +
        '</div>';
      if (String(it.description || '').trim()) {
        html += '<p class="pnoteitem__desc">' + esc(String(it.description).trim()) + '</p>';
      }
      html += '<div class="pnoteitem__notes">';
      cats.forEach(function (cat) {
        var kind = categoryKind(cat.name);
        var val = state.values[it.id] ? state.values[it.id][cat.id] : '';
        var origVal = state.initial[it.id] ? state.initial[it.id][cat.id] : '';
        var exists = state.noteExists[it.id] ? !!state.noteExists[it.id][cat.id] : false;
        var id = 'pcoN-' + it.id + '-' + cat.id;
        if (kind === 'lights') {
          var parsed = parseLights(val);
          var summary = lightsSummary(val);
          var picked = {};
          parsed.selected.forEach(function (scene) { picked[scene] = true; });
          var sceneOpts = LIGHT_SCENES.map(function (scene) {
            return '<label class="pnote-lights__opt"><input type="checkbox" data-pco-light data-item="' + esc(it.id) + '" data-cat="' + esc(cat.id) + '" value="' + esc(scene) + '"' + (picked[scene] ? ' checked' : '') + '><span>' + esc(scene) + '</span></label>';
          }).join('');
          html += '<div class="pnote-lights">' +
            '<span class="pnotefield__label">' + esc(cat.name) + (exists ? '' : ' <em>no note yet</em>') + '</span>' +
            (String(origVal).trim() ? '<p class="pnote-lights__current">In Planning Center now: <b' + (summary.custom ? ' class="is-custom"' : '') + '>' + esc(origVal) + '</b></p>' : '') +
            '<details class="pnote-lights__dd">' +
              '<summary class="pnote-lights__btn' + (summary.custom ? ' is-custom' : '') + '" aria-label="Choose lighting scenes for ' + esc(it.title || 'this item') + '">' +
                '<span class="' + (summary.empty ? 'is-empty' : (summary.custom ? 'is-custom' : '')) + '">' + esc(summary.text) + '</span>' +
                '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>' +
              '</summary>' +
              '<div class="pnote-lights__panel" role="group" aria-label="Lighting scenes for ' + esc(it.title || 'this item') + '">' + sceneOpts +
                '<div class="pnote-lights__foot"><button type="button" class="pnote-lights__clear" data-pco-lights-clear data-item="' + esc(it.id) + '" data-cat="' + esc(cat.id) + '">Clear Lights</button></div>' +
              '</div>' +
            '</details>' +
            '<p class="pnote-lights__hint"' + (summary.custom ? '' : ' hidden') + '>Not on the scene list. Pick scenes to replace it, or clear it before pushing.</p>' +
            '</div>';
          return;
        }
        var listAttr = kind && lists[kind] && lists[kind].length ? ' list="pcoList-' + kind + '"' : '';
        var ph = kind === 'director' ? 'Type a director note' : (kind === 'audio' ? 'Type an audio/visual note' : 'Type a note');
        if (!exists) ph = 'No note yet \u2014 type to add';
        html += '<label class="pnotefield' + (exists ? '' : ' is-new') + '" for="' + esc(id) + '">' +
          '<span class="pnotefield__label">' + esc(cat.name) + (exists ? '' : ' <em>no note yet</em>') + '</span>' +
          '<input id="' + esc(id) + '" type="text" autocomplete="off" maxlength="500" data-pco-note data-item="' + esc(it.id) + '" data-cat="' + esc(cat.id) + '" value="' + esc(val) + '" placeholder="' + esc(ph) + '"' + listAttr + '>' +
          '</label>';
      });
      html += '</div>';

      if (teaching) {
        var hubFound = !!hub.found;
        var hubText = hubFound
          ? 'Weekend Planner: Full Length ' + hub.full + ' \u00b7 Prayer Start ' + hub.prayer_start + ' \u00b7 Prayer Length ' + hub.prayer_length
          : 'Not found on Weekend Planner. Type the times by hand.';
        html += '<div class="pnote-teach">' +
          '<div class="pnote-teach__head">' +
            '<label class="pnotecheck pnotecheck--teach"><input type="checkbox" data-pco-teaching' + (state.teachOn ? ' checked' : '') + '><span>Include teaching time in the push</span></label>' +
            '<span class="pnote-hub' + (hubFound ? '' : ' is-missing') + '">' + esc(hubText) + '</span>' +
            (hub.url ? '<a class="pnote-hub__link" href="' + esc(hub.url) + '" target="_blank" rel="noopener noreferrer">Open Weekend Planner page</a>' : '') +
          '</div>' +
          '<div class="pnote-teach__fields">' +
            '<label class="pnotefield" for="pcoTeachFull"><span class="pnotefield__label">Full Length</span><input id="pcoTeachFull" type="text" inputmode="numeric" autocomplete="off" data-pco-teach="full" value="' + esc(state.teach.full) + '" placeholder="43:17"></label>' +
            '<label class="pnotefield" for="pcoTeachStart"><span class="pnotefield__label">Prayer Start</span><input id="pcoTeachStart" type="text" inputmode="numeric" autocomplete="off" data-pco-teach="start" value="' + esc(state.teach.start) + '" placeholder="42:09"></label>' +
            '<label class="pnotefield" for="pcoTeachLen"><span class="pnotefield__label">Prayer Length</span><input id="pcoTeachLen" type="text" inputmode="numeric" autocomplete="off" data-pco-teach="length" value="' + esc(state.teach.length) + '" placeholder="1:08"></label>' +
          '</div>' +
          '<p class="pnote-teach__hint">This updates the teaching item\'s description and length in Planning Center. Later items move to match the new length.</p>' +
          '</div>';
      }
      html += '</section>';
    });
    html += '</div>';

    html += '<div class="pconote__foot">' +
      '<div class="pconote__preview" id="pcoNotesPreview" aria-live="polite"></div>' +
      '<div class="pconote__actions">' +
        '<button type="button" class="btn btn--ghost btn--sm" data-pco-act="undo" id="pcoUndoBtn"' + (state.undo ? '' : ' hidden') + '>Undo</button>' +
        '<span class="grow"></span>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-pco-act="close">Close</button>' +
        '<button type="button" class="btn btn--primary btn--sm" data-pco-act="push" id="pcoPushBtn">Push to PCO</button>' +
      '</div></div>';
    wrap.innerHTML = html;
    refreshPreview();
  }

  function refreshPreview() {
    if (!state || !state.data) return;
    var box = $id('pcoNotesPreview');
    var btn = $id('pcoPushBtn');
    var undoBtn = $id('pcoUndoBtn');
    if (undoBtn) undoBtn.hidden = !state.undo;
    if (!box || !btn) return;
    var res = buildChanges();
    var html = '';
    if (res.error) {
      html = '<p class="pconote__preverr">' + esc(res.error) + '</p>';
    } else if (!res.lines.length) {
      html = '<p class="pconote__previewempty">Tick an item or change a value to see what will change.</p>';
    } else {
      html = '<p class="pconote__previewtitle">Will change (' + res.lines.length + ')</p><ul class="pconote__previewlist">' +
        res.lines.map(function (l) { return '<li><strong>' + esc(l.item) + '</strong> \u2014 ' + esc(l.text) + '</li>'; }).join('') + '</ul>';
    }
    box.innerHTML = html;
    btn.disabled = state.busy || !!res.error || !res.requests.length;
    btn.textContent = state.busy ? 'Pushing\u2026' : 'Push to PCO';
    btn.setAttribute('aria-disabled', btn.disabled ? 'true' : 'false');
  }

  function fmtPlanDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return days[d.getDay()] + ', ' + months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  /* ---------- open / load / push / undo ---------- */
  function openPlan(planId, date, title) {
    if (!/^\d{3,14}$/.test(String(planId || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return;
    ensureDialog();
    state = newState(String(planId), String(date), title || '');
    state.loading = true;
    state.busy = true;
    renderLoading('Reading the plan from Planning Center\u2026');
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
    else dlg.setAttribute('open', '');
    loadPlan();
  }
  function closeDialog() {
    if (!dlg) return;
    if (typeof dlg.close === 'function') { if (dlg.open) dlg.close(); }
    else dlg.removeAttribute('open');
  }

  function loadPlan() {
    var my = state;
    return callApi('pco-plan', { plan_id: my.planId, date: my.date }).then(function (res) {
      if (state !== my) return;
      my.loading = false;
      if (!res || !res.ok) {
        my.data = null;
        my.busy = false;
        renderLoading('Could not load the plan from Planning Center.');
        var wrap = $id('pcoNotesWrap');
        if (wrap) {
          var body = wrap.querySelector('.pconote__body');
          if (body) {
            body.innerHTML = '<p class="pconote__err" role="alert">' + esc((res && res.message) || 'Could not load the plan from Planning Center. Try again.') + '</p>' +
              '<button type="button" class="btn btn--primary btn--sm" data-pco-act="retry">Try again</button>';
          }
        }
        return;
      }
      my.busy = false;
      buildStateFromData(res, my);
      render();
    });
  }

  function doPush() {
    if (!state || state.busy) return;
    var res = buildChanges();
    if (res.error || !res.requests.length) { refreshPreview(); return; }
    state.busy = true;
    state.error = '';
    state.message = '';
    refreshPreview();
    var my = state;
    callApi('pco-push', { plan_id: my.planId, items: res.requests }).then(function (out) {
      if (state !== my) return;
      my.busy = false;
      if (out && out.ok) {
        if (out.undo) { my.undo = out.undo; saveUndo(my.planId, out.undo); }
        my.message = out.unchanged ? 'Nothing needed to change.' : 'Saved to Planning Center.';
        my.error = '';
        reloadAfterWrite();
      } else {
        if (out && out.undo) { my.undo = out.undo; saveUndo(my.planId, out.undo); }
        my.error = (out && out.message) || 'Could not save to Planning Center. Try again.';
        my.message = '';
        refreshPreview();
      }
    });
  }

  function doUndo() {
    if (!state || state.busy || !state.undo) return;
    state.busy = true;
    state.error = '';
    state.message = '';
    refreshPreview();
    var my = state;
    callApi('pco-undo', { plan_id: my.planId, undo: my.undo }).then(function (out) {
      if (state !== my) return;
      my.busy = false;
      if (out && out.ok) {
        my.undo = null;
        dropUndo(my.planId);
        my.message = 'Changes undone. Planning Center is back to how it was.';
        my.error = '';
        reloadAfterWrite();
      } else {
        my.error = (out && out.message) || 'Could not undo the changes. Try again.';
        my.message = '';
        if (out && out.remaining && Array.isArray(out.remaining.ops) && out.remaining.ops.length) {
          my.undo = out.remaining;
          saveUndo(my.planId, out.remaining);
        }
        refreshPreview();
      }
    });
  }

  function reloadAfterWrite() {
    var my = state;
    if (!my) return;
    var keepMsg = my.message, keepErr = my.error, keepUndo = my.undo;
    callApi('pco-plan', { plan_id: my.planId, date: my.date }).then(function (res) {
      if (state !== my) return;
      if (res && res.ok) {
        buildStateFromData(res, my);
        my.undo = keepUndo;
      }
      my.message = keepMsg;
      my.error = keepErr;
      render();
    });
  }

  function start() {
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-action="pco-notes-open"]') : null;
      if (!t) return;
      e.preventDefault();
      openPlan(t.getAttribute('data-plan-id'), t.getAttribute('data-plan-date'), t.getAttribute('data-plan-title') || '');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
