/* Sign-in for Will's Planner.
   Email + password through Supabase Auth, with an email sign-in link as a
   fallback. The session (access + refresh token) is saved on this device and
   refreshed automatically, so each device signs in once and stays signed in.
   No budget key, Plaid key, Notion token or sync code is ever typed on the
   page. All secrets live on the server. */
window.PlannerAuth = (function (global) {
  'use strict';

  var SUPABASE_URL = 'https://kbxpguoqmksmeegyazzy.supabase.co';
  var ANON_KEY = 'sb_publishable_fo5chxqgCQiBN1nZYuQhlQ__2EO2YLb'; /* public config */
  var AUTH_BASE = SUPABASE_URL + '/auth/v1';
  var BUDGET_API_URL = SUPABASE_URL + '/functions/v1/budget-api';
  var SESSION_KEY = 'wvPlanner.session.v1';
  var OLD_KEY_STORE = 'wvPlanner.budget.key.v1';
  var OWNER_EMAIL = 'wvaughan@gracechurchsc.org';
  var EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

  var refreshPromise = null;
  var losing = false;
  var sentEmail = '';
  var busy = false;
  var signinBound = false;

  function redirectTo() {
    var path = String(global.location && global.location.pathname || '/planner/');
    if (path.charAt(path.length - 1) !== '/') path = path.replace(/[^/]*$/, '');
    return global.location.origin + path;
  }

  function readSession() {
    try {
      var raw = global.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return null;
      if (typeof s.access !== 'string' || typeof s.refresh !== 'string' || typeof s.email !== 'string') return null;
      if (!s.email) return null;
      return {
        access: s.access, refresh: s.refresh, exp: Number(s.exp) || 0, email: s.email,
        name: typeof s.name === 'string' ? s.name.slice(0, 60) : '',
        role: typeof s.role === 'string' ? s.role : '',
        tabs: Array.isArray(s.tabs) ? s.tabs.filter(function (t) { return typeof t === 'string'; }) : null,
        widgets: Array.isArray(s.widgets) ? s.widgets.filter(function (t) { return typeof t === 'string'; }) : null
      };
    } catch (e) { return null; }
  }

  function saveSession(data, email, extra) {
    var prev = readSession();
    var same = !!(prev && prev.email === String(email || '').trim().toLowerCase());
    var s = {
      access: String(data.access_token || ''),
      refresh: String(data.refresh_token || ''),
      exp: Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600),
      email: String(email || '').trim().toLowerCase(),
      name: extra && typeof extra.name === 'string' ? extra.name.slice(0, 60) : (same ? (prev.name || '') : ''),
      role: extra && typeof extra.role === 'string' ? extra.role : (same ? prev.role : ''),
      tabs: extra && Array.isArray(extra.tabs) ? extra.tabs.slice() : (same && prev.tabs ? prev.tabs.slice() : null),
      widgets: extra && Array.isArray(extra.widgets) ? extra.widgets.slice() : (same && Array.isArray(prev.widgets) ? prev.widgets.slice() : null)
    };
    try { global.localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
    return s;
  }

  function clearSession() {
    try { global.localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  /* Remove every cached planner item on this device (feed, budget data, local copy, old keys). */
  function clearCaches() {
    try {
      var drop = [];
      for (var i = 0; i < global.localStorage.length; i++) {
        var k = global.localStorage.key(i);
        if (k && k.indexOf('wvPlanner.') === 0) drop.push(k);
      }
      for (var j = 0; j < drop.length; j++) global.localStorage.removeItem(drop[j]);
      global.localStorage.removeItem(OLD_KEY_STORE);
    } catch (e) { /* ignore */ }
  }

  function revokeQuiet(token) {
    if (!token) return;
    try {
      fetch(AUTH_BASE + '/logout', {
        method: 'POST',
        headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + token },
        cache: 'no-store'
      }).catch(function () {});
    } catch (e) { /* ignore */ }
  }

  /* Session ended or stopped working: wipe this device and show the sign-in screen. */
  function lost() {
    if (losing) return;
    losing = true;
    var s = readSession();
    if (s && s.access) revokeQuiet(s.access);
    clearCaches();
    if (global.location && global.location.reload) global.location.reload();
  }

  function apiToken(force) {
    var s = readSession();
    if (!s) return Promise.resolve('');
    if (!force && s.exp && s.exp > Math.floor(Date.now() / 1000) + 30) return Promise.resolve(s.access);
    if (!s.refresh) { clearSession(); return Promise.resolve(''); }
    if (refreshPromise) return refreshPromise;
    refreshPromise = fetch(AUTH_BASE + '/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh }),
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) throw new Error('refresh ' + res.status);
      return res.json();
    }).then(function (d) {
      if (!d || !d.access_token || !d.refresh_token) throw new Error('refresh');
      var email = (d.user && d.user.email) || s.email;
      var ns = saveSession(d, email);
      refreshPromise = null;
      return ns.access;
    }).catch(function () {
      refreshPromise = null;
      clearSession();
      lost();
      return '';
    });
    return refreshPromise;
  }

  function friendlySend(msg, status) {
    if (status === 429 || /rate limit/i.test(msg)) return 'Too many sign-in emails were sent just now. Wait a while, then try again.';
    if (/invalid.*email|email.*invalid/i.test(msg)) return 'Enter a valid email address.';
    return msg || 'Could not send the sign-in email. Try again.';
  }

  function sendEmail(email) {
    var e = String(email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return Promise.resolve({ ok: false, message: 'Enter a valid email address.' });
    var url = AUTH_BASE + '/otp?redirect_to=' + encodeURIComponent(redirectTo());
    return fetch(url, {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: e, create_user: true }),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (d) {
        if (res.ok) return { ok: true, email: e };
        var msg = (d && (d.msg || d.message || d.error_description || d.error)) || '';
        return { ok: false, message: friendlySend(msg, res.status) };
      });
    }).catch(function () {
      return { ok: false, message: 'Could not reach the sign-in service. Check your connection and try again.' };
    });
  }

  /* After Supabase accepts the sign-in, ask the planner server if this email is allowed. */
  function finishSignIn(data, email) {
    var e = String(email || '').trim().toLowerCase();
    saveSession(data, e);
    return fetch(BUDGET_API_URL, {
      method: 'POST',
      headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + data.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'access-check' }),
      cache: 'no-store'
    }).then(function (res) {
      if (res.status === 403) {
        clearSession();
        revokeQuiet(data.access_token);
        return { ok: false, message: 'This email is not on the planner access list, or it has no tabs yet. Ask Will to give it access, then try again.' };
      }
      if (!res.ok) {
        clearSession();
        return { ok: false, message: 'Sign-in could not be checked right now. Try again in a moment.' };
      }
      return res.json().catch(function () { return null; }).then(function (j) {
        if (j && j.ok && j.email && Array.isArray(j.tabs) && j.tabs.length) {
          saveSession(data, j.email, { role: j.role || '', tabs: j.tabs, name: typeof j.name === 'string' ? j.name : '', widgets: Array.isArray(j.widgets) ? j.widgets : [] });
          return { ok: true, email: j.email };
        }
        clearSession();
        return { ok: false, message: 'Sign-in could not be checked right now. Try again in a moment.' };
      });
    }).catch(function () {
      clearSession();
      return { ok: false, message: 'Could not reach the planner server. Check your connection and try again.' };
    });
  }

  /* Sign in with email and password (after a password is set). */
  function signInWithPassword(email, password) {
    var e = String(email || '').trim().toLowerCase();
    var p = String(password || '');
    if (!EMAIL_RE.test(e)) return Promise.resolve({ ok: false, message: 'Enter a valid email address.' });
    if (!p) return Promise.resolve({ ok: false, message: 'Enter your password. Or leave it empty and we email you a sign-in link.' });
    return fetch(AUTH_BASE + '/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: e, password: p }),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (d) {
        if (!res.ok || !d || !d.access_token) {
          var msg = (d && (d.msg || d.message || d.error_description || d.error)) || '';
          if (res.status === 429 || /rate limit/i.test(msg)) {
            return { ok: false, message: 'Too many tries just now. Wait a minute, then try again.' };
          }
          if (res.status === 400 || /invalid/i.test(msg)) {
            return { ok: false, message: 'That email and password did not match. Try again, or tap "Email me a sign-in link instead".' };
          }
          return { ok: false, message: msg || 'Could not sign you in. Try again.' };
        }
        return finishSignIn(d, (d.user && d.user.email) || e);
      });
    }).catch(function () {
      return { ok: false, message: 'Could not reach the sign-in service. Check your connection and try again.' };
    });
  }

  /* Fallback: ask Supabase Auth directly to change this session's password. */
  function directSetPassword(token, p) {
    return fetch(AUTH_BASE + '/user', {
      method: 'PUT',
      headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: p }),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (d) {
        if (res.ok && d && d.id) return { ok: true };
        var msg = (d && (d.msg || d.message || d.error_description || d.error)) || '';
        if (res.status === 429 || /rate limit/i.test(msg)) return { ok: false, message: 'Too many tries just now. Wait a minute, then try again.' };
        if (/should be different|same.*password/i.test(msg)) return { ok: false, message: 'That is already your password. Pick a new one.' };
        if (/weak|short|length|characters/i.test(msg)) return { ok: false, message: 'Use at least 8 characters. Mix letters and numbers.' };
        return { ok: false, message: msg || 'Could not save the password. Try again.' };
      });
    }).catch(function () {
      return { ok: false, message: 'Could not reach the sign-in service. Check your connection and try again.' };
    });
  }

  /* Save a password for the signed-in person. The planner server checks the
     allowlist and changes only this person's own sign-in (never another one).
     If the server route is not there yet, fall back to the direct sign-in call. */
  function setPassword(password) {
    var p = String(password || '');
    if (p.length < 8) return Promise.resolve({ ok: false, message: 'Use at least 8 characters for the password.' });
    var s = readSession();
    if (!s) return Promise.resolve({ ok: false, message: 'Sign in first, then set a password.' });
    return apiToken().then(function (token) {
      if (!token) return { ok: false, message: 'Sign in again, then set a password.' };
      return fetch(BUDGET_API_URL, {
        method: 'POST',
        headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-password', password: p }),
        cache: 'no-store'
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (res.ok && j && j.ok) return { ok: true };
          if (res.status === 401) return { ok: false, message: 'Sign in again, then set a password.' };
          if (j && (j.code === 'bad_request' || j.code === 'rate_limited' || j.code === 'forbidden')) {
            return { ok: false, message: j.message || 'Could not save the password. Try again.' };
          }
          return directSetPassword(token, p);
        });
      }).catch(function () {
        return directSetPassword(token, p);
      });
    });
  }

  /* Save this person's Home widgets and order on their own allowlist row. */
  function saveWidgets(list) {
    var want = Array.isArray(list) ? list.filter(function (x) { return typeof x === 'string'; }) : [];
    var s = readSession();
    if (!s) return Promise.resolve({ ok: false, message: 'Sign in first.' });
    return apiToken().then(function (token) {
      if (!token) return { ok: false, message: 'Sign in again to save your widgets.' };
      return fetch(BUDGET_API_URL, {
        method: 'POST',
        headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'access-widgets', widgets: want }),
        cache: 'no-store'
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (res.ok && j && j.ok) {
            var cur = readSession();
            if (cur) {
              var saved = Array.isArray(j.widgets) ? j.widgets : want;
              saveSession({ access_token: cur.access, refresh_token: cur.refresh, expires_in: Math.max(0, cur.exp - Math.floor(Date.now() / 1000)) }, cur.email, { widgets: saved });
              try { global.dispatchEvent(new CustomEvent('planner:widgets')); } catch (e) { /* ignore */ }
            }
            return { ok: true, widgets: Array.isArray(j.widgets) ? j.widgets : want };
          }
          return { ok: false, message: (j && j.message) || 'Could not save your widgets. Try again.' };
        });
      }).catch(function () {
        return { ok: false, message: 'Could not reach the planner server. Check your connection and try again.' };
      });
    });
  }

  function verifyCode(email, code) {
    var e = String(email || '').trim().toLowerCase();
    var t = String(code || '').replace(/\s+/g, '');
    if (!t) return Promise.resolve({ ok: false, message: 'Type the code from the email, or tap the link in the email.' });
    return fetch(AUTH_BASE + '/verify', {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'email', email: e, token: t }),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (d) {
        if (!res.ok || !d || !d.access_token) {
          var msg = (d && (d.msg || d.message || d.error_description || d.error)) || '';
          if (/expired|invalid/i.test(msg) || res.status === 401 || res.status === 403) {
            return { ok: false, message: 'That code is not right or it expired. Send a new email and try again.' };
          }
          return { ok: false, message: msg || 'Could not sign you in. Try again.' };
        }
        return finishSignIn(d, (d.user && d.user.email) || e);
      });
    }).catch(function () {
      return { ok: false, message: 'Could not reach the sign-in service. Check your connection and try again.' };
    });
  }

  /* ---------- sign-in screen ---------- */
  function $id(id) { return document.getElementById(id); }
  function showErr(id, msg) {
    var el = $id(id);
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  function showLockedError(msg) {
    if (document.documentElement.className.indexOf('auth-locked') === -1) document.documentElement.className += ' auth-locked';
    try { global.localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    showErr('signinErr', msg);
    var step1 = $id('signinStep1'), step2 = $id('signinStep2');
    if (step1) step1.hidden = false;
    if (step2) step2.hidden = true;
  }
  function setBusy(on) {
    busy = !!on;
    ['signinSend', 'signinLink', 'signinVerify', 'signinResend', 'signinChange'].forEach(function (id) {
      var b = $id(id);
      if (b) b.disabled = busy;
    });
  }
  function showStep1() {
    var step1 = $id('signinStep1'), step2 = $id('signinStep2');
    if (step1) step1.hidden = false;
    if (step2) step2.hidden = true;
    var pw = $id('signinPassword');
    if (pw) pw.value = '';
    showErr('signinErr', '');
    showErr('signinErr2', '');
  }
  function showStep2() {
    var step1 = $id('signinStep1'), step2 = $id('signinStep2');
    var to = $id('signinSentTo');
    if (to) to.textContent = sentEmail;
    if (step1) step1.hidden = true;
    if (step2) step2.hidden = false;
    showErr('signinErr', '');
    showErr('signinErr2', '');
    var code = $id('signinCode');
    if (code) { code.value = ''; try { code.focus(); } catch (e) { /* ignore */ } }
  }
  function doSend(email) {
    if (busy) return;
    showErr('signinErr', '');
    showErr('signinErr2', '');
    setBusy(true);
    sendEmail(email).then(function (r) {
      setBusy(false);
      if (!r.ok) { showErr('signinErr', r.message); return; }
      sentEmail = r.email;
      showStep2();
    });
  }
  function doPassword() {
    if (busy) return;
    var em = $id('signinEmail'), pw = $id('signinPassword');
    var email = em ? em.value : '', pass = pw ? pw.value : '';
    showErr('signinErr', '');
    showErr('signinErr2', '');
    setBusy(true);
    signInWithPassword(email, pass).then(function (r) {
      setBusy(false);
      if (!r.ok) { showErr('signinErr', r.message); return; }
      if (global.location && global.location.reload) global.location.reload();
    });
  }
  function doVerify() {
    if (busy) return;
    var codeEl = $id('signinCode');
    var code = codeEl ? codeEl.value : '';
    if (!String(code).trim()) {
      showErr('signinErr2', 'Tap the link in the email. If the email shows a code, type it here first.');
      return;
    }
    showErr('signinErr2', '');
    setBusy(true);
    verifyCode(sentEmail, code).then(function (r) {
      setBusy(false);
      if (!r.ok) { showErr('signinErr2', r.message); return; }
      if (global.location && global.location.reload) global.location.reload();
    });
  }

  function bindSignin() {
    if (signinBound) return;
    signinBound = true;
    var form = $id('signinForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var step2 = $id('signinStep2');
        if (step2 && !step2.hidden) { doVerify(); return; }
        var pw = $id('signinPassword');
        if (pw && pw.value) { doPassword(); return; }
        var em = $id('signinEmail');
        doSend(em ? em.value : '');
      });
    }
    var linkBtn = $id('signinLink');
    if (linkBtn) linkBtn.addEventListener('click', function () { if (busy) return; var em = $id('signinEmail'); doSend(em ? em.value : ''); });
    var resend = $id('signinResend');
    if (resend) resend.addEventListener('click', function () { if (sentEmail) doSend(sentEmail); });
    var change = $id('signinChange');
    if (change) change.addEventListener('click', function () { showStep1(); var em = $id('signinEmail'); if (em) { em.value = sentEmail; try { em.focus(); } catch (e) { /* ignore */ } } });
    var emailEl = $id('signinEmail');
    if (emailEl && OWNER_EMAIL) { /* no prefill: type the allowed email */ }
  }

  /* If the user tapped the sign-in link in the email, Supabase returns tokens in the URL hash. */
  function handleLinkTokens() {
    var h = String(global.location && global.location.hash || '');
    if (!/[#&]access_token=/.test(h)) return Promise.resolve(false);
    var params = {};
    h.replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
    });
    if (!params.access_token || !params.refresh_token) return Promise.resolve(false);
    try { global.history.replaceState(null, '', global.location.pathname + global.location.search); } catch (e) { /* ignore */ }
    var data = { access_token: params.access_token, refresh_token: params.refresh_token, expires_in: Number(params.expires_in) || 3600 };
    return fetch(AUTH_BASE + '/user', {
      method: 'GET',
      headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + data.access_token },
      cache: 'no-store'
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (u) {
      if (!u || !u.email) {
        showLockedError('That sign-in link expired or was already used. Send a new sign-in email.');
        return false;
      }
      return finishSignIn(data, u.email);
    }).then(function (r) {
      if (r === false) return false;
      if (r && r.ok) { global.location.reload(); return true; }
      showLockedError((r && r.message) || 'Could not sign you in.');
      return false;
    }).catch(function () {
      showLockedError('Could not reach the sign-in service. Check your connection and try again.');
      return false;
    });
  }

  /* Ask the server again which tabs this email has (tabs can change after sign-in). */
  function refreshAccess() {
    var s = readSession();
    if (!s) return Promise.resolve(false);
    return apiToken().then(function (token) {
      if (!token) return false;
      return fetch(BUDGET_API_URL, {
        method: 'POST',
        headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'access-check' }),
        cache: 'no-store'
      }).then(function (res) {
        if (res.status === 401 || res.status === 403) { lost(); return false; }
        if (!res.ok) return false;
        return res.json().then(function (j) {
          if (!j || !j.ok || !Array.isArray(j.tabs)) return false;
          var cur = readSession();
          if (!cur) return false;
          var newName = typeof j.name === 'string' ? j.name : '';
          var newWidgets = Array.isArray(j.widgets) ? j.widgets : [];
          var changed = (cur.role || '') !== (j.role || '') || JSON.stringify(cur.tabs || []) !== JSON.stringify(j.tabs) || (cur.name || '') !== newName || JSON.stringify(cur.widgets || []) !== JSON.stringify(newWidgets);
          var data = { access_token: cur.access, refresh_token: cur.refresh, expires_in: Math.max(0, cur.exp - Math.floor(Date.now() / 1000)) };
          saveSession(data, cur.email, { role: j.role || '', tabs: j.tabs, name: newName, widgets: newWidgets });
          if (changed) {
            try { global.dispatchEvent(new CustomEvent('planner:access')); } catch (e) { /* ignore */ }
          }
          return true;
        });
      });
    }).catch(function () { return false; });
  }

  function signOut() {
    lost();
  }

  function init() {
    try { global.localStorage.removeItem(OLD_KEY_STORE); } catch (e) { /* ignore */ }
    bindSignin();
    handleLinkTokens();
    refreshAccess();
    /* Tapping the email link in a tab that already has the planner open changes only the hash. */
    if (global.addEventListener) global.addEventListener('hashchange', function () { handleLinkTokens(); });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  /* Name for the greeting: the allowlist name, else the part before the @. */
  function displayName() {
    var s = readSession();
    if (!s) return '';
    var n = String(s.name || '').trim();
    if (n) return n;
    return String(s.email || '').split('@')[0] || '';
  }

  return {
    isSignedIn: function () { return !!readSession(); },
    email: function () { var s = readSession(); return s ? s.email : ''; },
    name: function () { var s = readSession(); return s ? s.name : ''; },
    displayName: displayName,
    role: function () { var s = readSession(); return s ? s.role : ''; },
    /* Tabs this person can open, or null when this device has not heard yet. */
    tabs: function () { var s = readSession(); return s && Array.isArray(s.tabs) ? s.tabs : null; },
    /* Home cards this person picked, in order. Empty means all cards. */
    widgets: function () { var s = readSession(); return s && Array.isArray(s.widgets) ? s.widgets : []; },
    can: function (tab) {
      var s = readSession();
      if (!s) return false;
      if (s.role === 'owner') return true;
      if (!Array.isArray(s.tabs)) return false;
      return s.tabs.indexOf(tab) !== -1;
    },
    refreshAccess: refreshAccess,
    apiToken: apiToken,
    sendEmail: sendEmail,
    signInWithPassword: signInWithPassword,
    setPassword: setPassword,
    saveWidgets: saveWidgets,
    verifyCode: verifyCode,
    signOut: signOut,
    lost: lost,
    clearCaches: clearCaches,
    SUPABASE_URL: SUPABASE_URL,
    ANON_KEY: ANON_KEY
  };
})(window);
