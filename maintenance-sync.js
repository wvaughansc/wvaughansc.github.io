/* Cloud sync for the car and house trackers.
   The page talks straight to Supabase (Postgres plus an email login), so the
   same log shows on every device. Row level security keeps each account to its
   own rows. Setup: run maintenance-sync.sql, then fill in
   maintenance-sync-config.js.

   How it joins in without changes to app.js or house.js:
   - boot() watches the storage key the tracker writes, stamps the time on each
     save, and sends it up.
   - boot() loads the tracker script only after the first look at the cloud, so
     a copy from another device is in place before the page reads it.

   Nothing is sent anywhere until the page is signed in. */
(function () {
  'use strict';

  var CFG = window.MAINT_SYNC_CONFIG || {};
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  var TABLE = 'tracker_state';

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
  var pullPromise = null;
  var pushTimer = null;
  var appLoaded = false;
  var guard = null;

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
    if (/Failed to fetch|NetworkError|Load failed/i.test(text)) return 'No connection to the cloud.';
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

  function localStamp() {
    var d = readLocal();
    return d && typeof d.updatedAt === 'number' ? d.updatedAt : 0;
  }

  function writeLocal(obj) {
    try {
      var set = origSet || Storage.prototype.setItem;
      set.call(localStorage, storeKey, JSON.stringify(obj));
    } catch (e) {}
  }

  function localEmpty() {
    var d = readLocal();
    if (!d) return true;
    if (typeof hasData === 'function') {
      try { return !!hasData(d); } catch (e) { return false; }
    }
    return false;
  }

  /* Stamp every save of the tracker's key, then queue a send. Other keys pass
     straight through. */
  function installHook() {
    if (origSet) return;
    origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== storeKey) return origSet.call(this, key, value);
      var out;
      try {
        var obj = JSON.parse(value);
        obj.updatedAt = Date.now();
        out = origSet.call(this, key, JSON.stringify(obj));
        queuePush();
      } catch (e) {
        out = origSet.call(this, key, value);
      }
      return out;
    };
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
        else if (event === 'SIGNED_IN') { paint(); }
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

  function writeRow(data, stamp) {
    var u = user();
    if (!u) return Promise.resolve(false);
    return client.from(TABLE)
      .upsert({ user_id: u.id, app: appName, data: data, updated_at: stamp }, { onConflict: 'user_id,app' })
      .then(function (res) {
        if (res.error) throw res.error;
        return true;
      });
  }

  /* The newer copy wins. An empty device takes the cloud copy even when its
     own blank save is newer, so a first visit cannot wipe a real log. */
  function pull(quiet) {
    if (!client || !user()) return Promise.resolve(false);
    if (pullPromise) return pullPromise;
    if (!quiet) { note = 'Checking the cloud…'; paint(); }
    pullPromise = readRow().then(function (row) {
      var local = readLocal();
      var mine = localStamp();
      var theirs = row && typeof row.updated_at === 'number' ? row.updated_at : 0;

      if (row && row.data && (theirs > mine || (theirs > 0 && localEmpty()))) {
        writeLocal(row.data);
        note = 'Loaded the copy from the cloud.';
        if (appLoaded) { location.reload(); return 'pulled'; }
        return 'pulled';
      }
      if (!local) { note = 'Signed in. This log is kept in the cloud from now on.'; return 'same'; }
      if (mine >= theirs) {
        return writeRow(local, mine || Date.now()).then(function () {
          note = 'Sent this device\'s copy to the cloud.';
          return 'pushed';
        });
      }
      note = 'This device already matches the cloud.';
      return 'same';
    }).catch(function (err) {
      note = 'Could not sync. ' + reason(err);
      return false;
    }).then(function (out) {
      pullPromise = null;
      paint();
      return out;
    });
    return pullPromise;
  }

  function queuePush() {
    if (!client || !user()) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, 1000);
  }

  function pushNow() {
    if (!client || !user()) return Promise.resolve(false);
    var local = readLocal();
    if (!local) return Promise.resolve(false);
    var stamp = localStamp() || Date.now();
    return writeRow(local, stamp).then(function () {
      note = '';
      setNote('');
      return true;
    }).catch(function (err) {
      note = 'Not saved to the cloud. ' + reason(err);
      paint();
      return false;
    });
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
      pull(false);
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
      html = '<p class="stmt">Signed in as <b>' + esc(u.email || '') + '</b>. Every change goes to the cloud, and the newer copy loads when you open the page on another device.</p>' +
        '<div class="btnRow">' +
          '<button type="button" class="ghost" data-sync="pull"' + (busy ? ' disabled' : '') + '>Check now</button>' +
          '<button type="button" class="ghost" data-sync="out">Sign out</button>' +
        '</div>' +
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
    else if (act === 'pull') { note = 'Checking the cloud…'; paint(); pull(false); }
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

  window.MaintSync = {
    /* opts: { app, store, container, script, hasData } */
    boot: function (opts) {
      appName = opts.app;
      storeKey = opts.store;
      appScript = opts.script;
      container = opts.container;
      hasData = opts.hasData;
      installHook();
      paint();
      guard = setTimeout(loadApp, 4000);
      start().then(function () {
        paint();
        if (!user()) { loadApp(); return null; }
        return pull(true).then(loadApp);
      }).catch(function (err) {
        if (err && err.message !== 'no config') note = 'Could not start sync. ' + reason(err);
        paint();
        loadApp();
      });
      return window.MaintSync;
    },
    push: queuePush,
    pull: function () { return pull(false); },
    signedIn: function () { return !!user(); }
  };
})();
