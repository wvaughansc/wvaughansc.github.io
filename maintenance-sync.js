/* Cloud sync for the car and house trackers.
   The page talks straight to Supabase (Postgres plus an email login), so the
   same log shows on every device. Row level security keeps each account to its
   own rows. Setup: run maintenance-sync.sql, then fill in
   maintenance-sync-config.js.

   The merge never drops an entry. Both copies are compared entry by entry:
   - Service history entries join by id, in both apps.
   - Car odometer entries join by date, and the current mileage only goes up.
   - The schedule and edited text follow whichever copy was written last.
   - The hidden list joins, so a job never disappears by accident.
   - House custom jobs and facts join too.
   - Job details (cost and notes) join by key, and the newer record wins, so a
     copy from a device without job details never clears them.
   A delete is recorded as a small marker, so a merge cannot bring the entry
   back. Markers are capped and only hold ids.

   How it joins in without changes to the log code:
   - boot() watches the storage key the tracker writes, stamps the time on each
     save, and merges with the cloud a second later.
   - boot() loads the tracker script only after the first merge, so both copies
     are already together before the page reads them.
   - The page also merges when it comes back into view, when it goes online, on
     a short timer, and when the tab gets focus.

   Nothing is sent anywhere until the page is signed in. With no connection the
   local log keeps saving, and the merge runs when the connection returns. */
(function () {
  'use strict';

  var CFG = window.MAINT_SYNC_CONFIG || {};
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  var TABLE = 'tracker_state';
  var POLL_MS = 30000;
  var MARK_MAX = 300;

  var client = null;
  var libPromise = null;
  var session = null;
  var busy = false;
  var note = '';
  var draft = { email: '', password: '' };

  var appName = '';
  var storeKey = '';
  var appScript = '';
  var container = null;
  var hasData = null;
  var origSet = null;
  var syncPromise = null;
  var queued = false;
  var pushTimer = null;
  var appLoaded = false;
  var guard = null;
  var timer = null;

  /* Ids Will deleted on purpose. A merge never brings these back. */
  var deleted = { h: [], c: [], o: [] };
  var deferredApply = false;

  var lastCheck = 0;
  var lastGot = 0;
  var lastSent = 0;
  var lastWay = '';

  function configured() { return !!(CFG.url && CFG.anonKey); }
  function user() { return session && session.user ? session.user : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function reason(err) {
    var text = String((err && (err.message || err.error_description || err.error)) || '');
    if (/Invalid login credentials/i.test(text)) return 'Wrong email or password.';
    if (/Email not confirmed/i.test(text)) return 'Open the email we sent, confirm the account, then sign in.';
    if (/already registered/i.test(text)) return 'That email already has an account. Use Sign in.';
    if (/at least 6 characters/i.test(text)) return 'The password needs 6 characters or more.';
    if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(text)) return 'No connection to the cloud. This device keeps its own copy.';
    if (/relation .* does not exist/i.test(text)) return 'The table is missing. Run maintenance-sync.sql in Supabase.';
    return text || 'Something went wrong.';
  }

  /* ---------- the copy on this device ---------- */
  function readLocal() {
    try {
      var raw = localStorage.getItem(storeKey);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function stamp(doc) {
    return doc && typeof doc.updatedAt === 'number' ? doc.updatedAt : 0;
  }

  function writeLocal(obj) {
    try {
      var set = origSet || Storage.prototype.setItem;
      set.call(localStorage, storeKey, JSON.stringify(obj));
    } catch (e) {}
  }

  /* Everything but the time stamp, so a merge that changes nothing compares
     equal and does not touch the page. */
  function sig(doc) {
    if (!doc) return '';
    try {
      return JSON.stringify(doc, function (k, v) { return k === 'updatedAt' ? undefined : v; });
    } catch (e) { return ''; }
  }

  function sizeOf(d) {
    if (!d || typeof d !== 'object') return 0;
    var n = 0;
    function add(x) { n += Array.isArray(x) ? x.length : 0; }
    if (appName === 'car') {
      var cars = d.cars && typeof d.cars === 'object' ? d.cars : {};
      Object.keys(cars).forEach(function (id) {
        if (!cars[id] || typeof cars[id] !== 'object') return;
        add(cars[id].history); add(cars[id].odo);
      });
    } else {
      add(d.history); add(d.custom); add(d.hidden);
      if (d.facts && typeof d.facts === 'object') n += Object.keys(d.facts).length;
    }
    if (d.jobInfo && typeof d.jobInfo === 'object') n += Object.keys(d.jobInfo).length;
    return n;
  }

  function arr(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  /* ---------- delete markers ---------- */
  function cleanIds(x) {
    return Array.isArray(x) ? x.filter(function (id) { return typeof id === 'string'; }).slice(-MARK_MAX) : [];
  }

  function loadMarks() {
    var d = readLocal();
    var m = d && d._deleted && typeof d._deleted === 'object' ? d._deleted : {};
    deleted = { h: cleanIds(m.h), c: cleanIds(m.c), o: cleanIds(m.o) };
  }

  function hasMarks() {
    return deleted.h.length > 0 || deleted.c.length > 0 || deleted.o.length > 0;
  }

  function marksOf(d) {
    var m = d && d._deleted && typeof d._deleted === 'object' ? d._deleted : {};
    return { h: cleanIds(m.h), c: cleanIds(m.c), o: cleanIds(m.o) };
  }

  /* Delete markers from this device and from the cloud, so a delete on one
     device holds on the other. */
  function unionMarks(a, b) {
    var parts = [{ h: deleted.h, c: deleted.c, o: deleted.o }, marksOf(a), marksOf(b)];
    var out = { h: [], c: [], o: [] };
    ['h', 'c', 'o'].forEach(function (k) {
      parts.forEach(function (p) {
        p[k].forEach(function (id) { if (out[k].indexOf(id) === -1) out[k].push(id); });
      });
      out[k] = out[k].slice(-MARK_MAX);
    });
    return out;
  }

  /* Called by the log code just before it saves a delete. */
  function markDeleted(kind, id) {
    if (!deleted[kind] || typeof id !== 'string' || !id) return false;
    if (deleted[kind].indexOf(id) !== -1) return false;
    deleted[kind].push(id);
    if (deleted[kind].length > MARK_MAX) deleted[kind] = deleted[kind].slice(-MARK_MAX);
    var d = readLocal();
    if (d && typeof d === 'object') { d._deleted = deleted; writeLocal(d); }
    queuePush();
    return true;
  }

  /* Stamp every save of the tracker's key, keep the delete markers, then
     queue a merge. Other keys pass straight through. */
  function installHook() {
    if (origSet) return;
    origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== storeKey) return origSet.call(this, key, value);
      var out;
      try {
        var cur = readLocal();
        if (cur && cur._deleted) { deleted = {
          h: cleanIds(cur._deleted.h), c: cleanIds(cur._deleted.c), o: cleanIds(cur._deleted.o) }; }
        var doc = JSON.parse(value);
        doc.updatedAt = Date.now();
        if (hasMarks()) doc._deleted = deleted;
        out = origSet.call(this, key, JSON.stringify(doc));
        queuePush();
      } catch (e) {
        out = origSet.call(this, key, value);
      }
      return out;
    };
  }

  /* ---------- merging ---------- */

  /* Join two lists by a key. An entry on one side only is always kept. When
     both sides hold the same key, the copy from the newer document wins. */
  function unionBy(aList, bList, key, aNewer, dead) {
    var out = [], at = {};
    function put(e, first) {
      if (!e || typeof e !== 'object') return;
      var id = typeof e[key] === 'string' ? e[key] : '';
      if (!id) return;
      if (dead && dead.indexOf(id) !== -1) return;
      if (at[id] == null) { at[id] = out.length; out.push(e); return; }
      if (!first && !aNewer) out[at[id]] = e;
    }
    arr(aList).forEach(function (e) { put(e, true); });
    arr(bList).forEach(function (e) { put(e, false); });
    return out;
  }

  /* Same idea for a plain map: keys join, clashes go to the newer document. */
  function mergeMap(x, y, aNewer, dead) {
    var out = {}, keys = {}, xo = obj(x), yo = obj(y);
    Object.keys(xo).forEach(function (k) { keys[k] = 1; });
    Object.keys(yo).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (dead && dead.indexOf(k) !== -1) return;
      var hx = own(xo, k), hy = own(yo, k);
      if (hx && hy) out[k] = aNewer ? xo[k] : yo[k];
      else out[k] = hx ? xo[k] : yo[k];
    });
    return out;
  }

  /* Job cost and notes: keys join, and each job takes the record with the
     later stamp. A side with no record for a job never clears it. */
  function mergeJobInfo(a, b) {
    var x = obj(a), y = obj(b), out = {}, keys = {};
    Object.keys(x).forEach(function (k) { keys[k] = 1; });
    Object.keys(y).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var ra = x[k] && typeof x[k] === 'object' && !Array.isArray(x[k]) ? x[k] : null;
      var rb = y[k] && typeof y[k] === 'object' && !Array.isArray(y[k]) ? y[k] : null;
      if (!ra) { out[k] = rb; return; }
      if (!rb) { out[k] = ra; return; }
      var ta = typeof ra.updatedAt === 'number' ? ra.updatedAt : 0;
      var tb = typeof rb.updatedAt === 'number' ? rb.updatedAt : 0;
      out[k] = ta >= tb ? ra : rb;
    });
    return out;
  }

  function n(v) { var i = parseInt(v, 10); return isNaN(i) ? 0 : i; }

  function mergeCar(a, b) {
    a = obj(a); b = obj(b);
    var aNewer = stamp(a) >= stamp(b);
    var newer = aNewer ? a : b, older = aNewer ? b : a;
    var ca = obj(a.cars), cb = obj(b.cars), ids = {}, cars = {}, out;

    Object.keys(ca).forEach(function (k) { ids[k] = 1; });
    Object.keys(cb).forEach(function (k) { ids[k] = 1; });

    Object.keys(ids).forEach(function (id) {
      var x = obj(ca[id]), y = obj(cb[id]);
      if (!Object.keys(x).length) { cars[id] = y; return; }
      if (!Object.keys(y).length) { cars[id] = x; return; }
      var nx = aNewer ? x : y, od = aNewer ? y : x;
      var c = {};
      Object.keys(nx).forEach(function (k) { c[k] = nx[k]; });
      Object.keys(od).forEach(function (k) { if (!own(c, k)) c[k] = od[k]; });

      /* Mileage only goes up, and it keeps its own date. */
      var mx = n(x.mileage), my = n(y.mileage);
      if (mx > my) { c.mileage = x.mileage; c.mileageDate = x.mileageDate; }
      else if (my > mx) { c.mileage = y.mileage; c.mileageDate = y.mileageDate; }
      else c.mileageDate = nx.mileageDate || od.mileageDate;

      /* The baseline is the first reading. Keep the lower one. */
      var bx = x.baseline, by = y.baseline;
      if (bx && by) c.baseline = n(bx.miles) <= n(by.miles) ? bx : by;
      else c.baseline = bx || by || null;

      c.schedule = nx.schedule === 'severe' ? 'severe' : 'normal';
      c.history = unionBy(x.history, y.history, 'id', aNewer, deleted.h);
      c.odo = unionBy(x.odo, y.odo, 'date', aNewer, deleted.o);
      cars[id] = c;
    });

    out = {};
    Object.keys(older).forEach(function (k) { out[k] = older[k]; });
    Object.keys(newer).forEach(function (k) { out[k] = newer[k]; });
    out.cars = cars;
    out.version = newer.version || older.version || 1;
    var info = mergeJobInfo(a.jobInfo, b.jobInfo);
    if (Object.keys(info).length) out.jobInfo = info; else delete out.jobInfo;
    /* Which car tab is open is this device's own choice. */
    if (typeof a.lastCar === 'string') out.lastCar = a.lastCar;
    return out;
  }

  function mergeHouse(a, b) {
    a = obj(a); b = obj(b);
    var aNewer = stamp(a) >= stamp(b);
    var newer = aNewer ? a : b, older = aNewer ? b : a;
    var out = {};
    Object.keys(older).forEach(function (k) { if (k !== '_deleted' && k !== 'updatedAt') out[k] = older[k]; });
    Object.keys(newer).forEach(function (k) { if (k !== '_deleted' && k !== 'updatedAt') out[k] = newer[k]; });

    out.history = unionBy(a.history, b.history, 'id', aNewer, deleted.h);
    out.custom = unionBy(a.custom, b.custom, 'id', aNewer, deleted.c);
    out.edits = mergeMap(a.edits, b.edits, aNewer, deleted.c);
    out.facts = mergeMap(a.facts, b.facts, aNewer, null);

    /* A job hidden on either side stays hidden. */
    var hidden = [];
    arr(a.hidden).concat(arr(b.hidden)).forEach(function (id) {
      if (typeof id === 'string' && hidden.indexOf(id) === -1 && deleted.c.indexOf(id) === -1) hidden.push(id);
    });
    out.hidden = hidden;

    var info = mergeJobInfo(a.jobInfo, b.jobInfo);
    if (Object.keys(info).length) out.jobInfo = info; else delete out.jobInfo;

    out.version = newer.version || older.version || 1;
    /* The filter and search box on this device stay as they are. */
    out.view = a.view || b.view || { sort: 'due', cat: 'all', status: 'all', q: '' };
    return out;
  }

  function mergeDocs(a, b) {
    deleted = unionMarks(a, b);
    var out = appName === 'car' ? mergeCar(a, b) : mergeHouse(a, b);
    if (hasMarks()) { out._deleted = { h: deleted.h.slice(), c: deleted.c.slice(), o: deleted.o.slice() }; }
    else delete out._deleted;
    return out;
  }

  /* ---------- supabase ---------- */
  function loadLib() {
    if (libPromise) return libPromise;
    libPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = LIB;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Failed to fetch')); };
      document.head.appendChild(s);
    });
    return libPromise;
  }

  function start() {
    if (!configured()) return Promise.reject(new Error('no config'));
    return loadLib().then(function () {
      if (!window.supabase || !window.supabase.createClient) throw new Error('Failed to fetch');
      if (!client) client = window.supabase.createClient(CFG.url, CFG.anonKey);
      return client.auth.getSession();
    }).then(function (res) {
      session = (res && res.data && res.data.session) || null;
      client.auth.onAuthStateChange(function (event, s) {
        session = s || null;
        if (event === 'SIGNED_OUT') { note = 'Signed out. This device keeps its own copy.'; paint(); }
        else if (event === 'SIGNED_IN') { paint(); syncNow({ quiet: true }); }
      });
      return true;
    });
  }

  function readRow() {
    var u = user();
    if (!u) return Promise.resolve(null);
    return client.from(TABLE).select('data, updated_at')
      .eq('user_id', u.id).eq('app', appName).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        return res.data || null;
      });
  }

  function writeRow(data, stampValue) {
    var u = user();
    if (!u) return Promise.resolve(false);
    return client.from(TABLE)
      .upsert({ user_id: u.id, app: appName, data: data, updated_at: stampValue }, { onConflict: 'user_id,app' })
      .then(function (res) {
        if (res.error) throw res.error;
        return true;
      });
  }

  /* ---------- one merge, one push ---------- */
  function syncNow(opts) {
    opts = opts || {};
    if (!client || !user()) return Promise.resolve(false);
    if (syncPromise) { queued = true; return syncPromise; }

    syncPromise = readRow().then(function (row) {
      var local = readLocal();
      var remote = row && row.data && typeof row.data === 'object' ? row.data : null;
      var merged = mergeDocs(local, remote);

      var changedLocal = local ? sig(merged) !== sig(local) : sizeOf(merged) > 0;
      var changedRemote = remote ? sig(merged) !== sig(remote) : sizeOf(merged) > 0;
      var got = changedLocal ? Math.max(0, sizeOf(merged) - sizeOf(local)) : 0;
      var sent = changedRemote ? Math.max(0, sizeOf(merged) - sizeOf(remote)) : 0;

      merged.updatedAt = (changedLocal || changedRemote)
        ? Date.now()
        : Math.max(stamp(local), stamp(remote));

      if (changedLocal) writeLocal(merged);

      lastCheck = Date.now();
      lastGot = got;
      lastSent = sent;
      lastWay = changedLocal && changedRemote ? 'both'
        : changedLocal ? 'got'
          : changedRemote ? 'sent' : 'pass';
      note = '';

      if (changedLocal && appLoaded) applyToPage();

      if (!changedRemote) { paint(); return true; }
      return writeRow(merged, merged.updatedAt).then(function () {
        paint();
        return true;
      });
    }).catch(function (err) {
      if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(String((err && err.message) || ''))) {
        lastWay = 'offline';
      }
      note = 'Could not sync. ' + reason(err);
      paint();
      return false;
    }).then(function (out) {
      syncPromise = null;
      /* A change arrived while this merge was running: run once more. */
      if (queued) { queued = false; setTimeout(function () { syncNow({ quiet: true }); }, 60); }
      return out;
    });

    return syncPromise;
  }

  function pushNow() { return syncNow({ quiet: true }); }

  function queuePush() {
    if (!client || !user()) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, 800);
  }

  function dialogOpen() { return !!document.querySelector('dialog[open]'); }

  /* Repaint the log from the merged copy. Never reloads under Will's fingers. */
  function applyToPage() {
    if (!appLoaded) return;
    if (dialogOpen()) { deferredApply = true; return; }
    deferredApply = false;
    if (window.MaintApp && typeof window.MaintApp.reload === 'function') {
      try { window.MaintApp.reload(); return; } catch (e) {}
    }
    location.reload();
  }

  /* ---------- load the tracker ---------- */
  function loadApp() {
    if (appLoaded) return;
    appLoaded = true;
    clearTimeout(guard);
    if (!appScript) return;
    var s = document.createElement('script');
    s.src = appScript;
    document.body.appendChild(s);
  }

  /* ---------- sign in and out ---------- */
  function withCreds(kind) {
    var email = draft.email.trim();
    var password = draft.password;
    if (!email || email.indexOf('@') === -1) { note = 'Type your email address.'; paint(); focus('email'); return; }
    if (!password) { note = 'Type your password.'; paint(); focus('password'); return; }
    if (!client) { note = 'Not connected yet. Reload the page.'; paint(); return; }
    busy = true;
    note = kind === 'up' ? 'Making the account…' : 'Signing in…';
    paint();
    var call = kind === 'up'
      ? client.auth.signUp({ email: email, password: password })
      : client.auth.signInWithPassword({ email: email, password: password });
    call.then(function (res) {
      if (res.error) throw res.error;
      busy = false;
      draft.password = '';
      if (!res.data || !res.data.session) {
        note = 'Account made. Open the email we sent, confirm it, then press Sign in.';
        paint();
        return;
      }
      session = res.data.session;
      note = 'Signed in.';
      paint();
      syncNow({ quiet: false });
    }).catch(function (err) {
      busy = false;
      note = reason(err);
      paint();
    });
  }

  function signOut() {
    if (!client) return;
    busy = true;
    paint();
    client.auth.signOut().then(function () {
      busy = false;
      session = null;
      note = 'Signed out. This device keeps its own copy.';
      lastWay = ''; lastCheck = 0;
      paint();
    }).catch(function () { busy = false; paint(); });
  }

  /* ---------- the card ---------- */
  function q(sel) { return container ? container.querySelector(sel) : null; }
  function focus(which) { var el = q('[data-sync-field="' + which + '"]'); if (el) el.focus(); }

  function setNote(text) {
    var el = q('[data-sync-note]');
    if (el) { el.textContent = text; return; }
    if (text) { note = text; paint(); }
  }

  function keepDraft() {
    var e = q('[data-sync-field="email"]');
    var p = q('[data-sync-field="password"]');
    if (e) draft.email = e.value;
    if (p) draft.password = p.value;
  }

  function timeText(ts) {
    if (!ts) return '';
    var d = new Date(ts), now = new Date();
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (!h) h = 12;
    var t = h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
    if (d.toDateString() !== now.toDateString()) {
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return months[d.getMonth()] + ' ' + d.getDate() + ', ' + t;
    }
    return t;
  }

  function countText(k) {
    return k > 0 ? k + (k === 1 ? ' entry' : ' entries') : 'a change';
  }

  function statusText() {
    if (!lastCheck) return 'Not checked yet.';
    var out = 'Last checked ' + timeText(lastCheck);
    if (lastWay === 'got') out += ' · received ' + countText(lastGot);
    else if (lastWay === 'sent') out += ' · sent ' + countText(lastSent);
    else if (lastWay === 'both') out += ' · received ' + countText(lastGot) + ' and sent ' + countText(lastSent);
    else if (lastWay === 'pass') out += ' · both copies match';
    else if (lastWay === 'offline') out += ' · no connection';
    return out + '.';
  }

  function paint() {
    if (!container) return;
    keepDraft();
    var u = user();
    var html;

    if (!configured()) {
      html = '<p class="stmt">Cloud sync is not set up yet. Add the project link and the public key in <b>maintenance-sync-config.js</b>, then reload.</p>';
    } else if (!u) {
      html = '<p class="stmt">Sign in to keep one copy of this log on every device. Use the same email and password on each one.</p>' +
        '<label class="field"><span>Email</span>' +
          '<input type="email" data-sync-field="email" inputmode="email" autocomplete="username" ' +
          'autocapitalize="off" spellcheck="false" placeholder="you@example.com" value="' + esc(draft.email) + '"></label>' +
        '<label class="field"><span>Password</span>' +
          '<input type="password" data-sync-field="password" autocomplete="current-password" ' +
          'placeholder="6 characters or more"></label>' +
        '<div class="btnRow">' +
          '<button type="button" class="ghost" data-sync="in"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Please wait…' : 'Sign in') + '</button>' +
          '<button type="button" class="ghost" data-sync="up"' + (busy ? ' disabled' : '') + '>Create account</button>' +
        '</div>' +
        '<p class="tiny" data-sync-note>' + esc(note) + '</p>';
    } else {
      html = '<p class="stmt">Signed in as <b>' + esc(u.email || '') + '</b>. Each change joins the copy in the cloud within a second. The page also checks when you come back to it, and on a short timer.</p>' +
        '<div class="btnRow">' +
          '<button type="button" class="ghost" data-sync="pull"' + (busy ? ' disabled' : '') + '>Check now</button>' +
          '<button type="button" class="ghost" data-sync="out">Sign out</button>' +
        '</div>' +
        '<p class="tiny" data-sync-status role="status">' + esc(statusText()) + '</p>' +
        '<p class="tiny" data-sync-note>' + esc(note) + '</p>';
    }

    container.innerHTML = html;
    var pw = q('[data-sync-field="password"]');
    if (pw && draft.password) pw.value = draft.password;
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-sync]') : null;
    if (!el || !container || !container.contains(el)) return;
    var act = el.getAttribute('data-sync');
    keepDraft();
    if (act === 'in') withCreds('in');
    else if (act === 'up') withCreds('up');
    else if (act === 'out') signOut();
    else if (act === 'pull') syncNow({ quiet: false });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !container) return;
    var t = e.target;
    if (!t || !t.getAttribute || !t.getAttribute('data-sync-field')) return;
    e.preventDefault();
    keepDraft();
    withCreds('in');
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute || !container || !container.contains(t)) return;
    var f = t.getAttribute('data-sync-field');
    if (f === 'email') draft.email = t.value;
    else if (f === 'password') draft.password = t.value;
  });

  /* A dialog closing counts as "done typing": catch up, then repaint if a
     merge landed while it was open. */
  document.addEventListener('close', function () {
    if (deferredApply) applyToPage();
    syncNow({ quiet: true });
  }, true);

  function watch() {
    if (timer) return;
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') syncNow({ quiet: true });
    });
    window.addEventListener('focus', function () { syncNow({ quiet: true }); });
    window.addEventListener('online', function () { syncNow({ quiet: true }); });
    timer = setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      if (dialogOpen()) return;
      syncNow({ quiet: true });
    }, POLL_MS);
  }

  window.MaintSync = {
    /* opts: { app, store, container, script, hasData } */
    boot: function (opts) {
      appName = opts.app;
      storeKey = opts.store;
      appScript = opts.script;
      container = opts.container;
      hasData = opts.hasData;
      loadMarks();
      installHook();
      paint();
      guard = setTimeout(loadApp, 4000);
      watch();
      start().then(function () {
        paint();
        if (!user()) { loadApp(); return null; }
        return syncNow({ quiet: true }).then(loadApp);
      }).catch(function (err) {
        if (err && err.message !== 'no config') note = 'Could not start sync. ' + reason(err);
        paint();
        loadApp();
      });
      return window.MaintSync;
    },
    push: queuePush,
    pull: function () { return syncNow({ quiet: false }); },
    /* Called by the log code before it saves a delete. */
    deleted: markDeleted,
    merge: function (a, b) { return mergeDocs(a, b); },
    signedIn: function () { return !!user(); }
  };
})();
