/* Will's Planner — budget section: monthly categories, Plaid-linked accounts
   and spending. Data layer lives in store.js (budget + budgetApi). Bank access
   tokens never reach this file; it only talks to the budget-api function with
   the private budget key saved on this device. Categories and merchant rules
   are stored by budget-api in planner_budget_config (same key as the budget). */
(function () {
  'use strict';

  var S = window.PlannerStore;
  var U = S.util;
  var UI = window.PlannerUI;
  var PB = window.PlannerBudgetCats;

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var LINK_KEY = 'wvPlanner.plaid.link.v1';
  var LINK_MAX_AGE = 4 * 3600 * 1000; /* a Plaid Link token lives 4 hours */
  var DATA_KEY = (S.budgetApi && S.budgetApi.dataKey) || 'wvPlanner.budget.data.v1';
  var today2 = U.todayISO();

  function $id(id) { return document.getElementById(id); }
  function $sel(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function icon(name, cls) {
    return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  var toast = UI && UI.toast ? UI.toast : function () {};

  function money(n) {
    var v = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
    var s = v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (Number(n) < 0 ? '-' : '') + '$' + s;
  }
  function shortDate(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return '';
    return MONTHS_SHORT[Math.max(0, Math.min(11, +p[1] - 1))] + ' ' + (+p[2]);
  }
  function monthLabel(mk) {
    var p = String(mk || '').split('-');
    if (p.length !== 2) return '';
    return MONTHS[Math.max(0, Math.min(11, +p[1] - 1))] + ' ' + p[0];
  }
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
  function parseMoney(v) {
    var raw = String(v == null ? '' : v).trim();
    var n = /^-?\d*\.?\d+$/.test(raw) ? Number(raw) : NaN;
    return isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 1000000) : 0;
  }

  /* ---------- view state ---------- */
  var data = null;      /* last good answer from budget-api */
  var dataAt = 0;
  var busy = '';        /* '', 'check', 'link', 'exchange', 'sync' */
  var note = null;      /* last failed call: { code, message, detail } */
  var showOlder = false;
  var pickColorFor = ''; /* category id with its color picker open */
  var newColor = PB.PALETTE[0];
  var saveWarn = '';    /* last failed save of categories/rules */

  function loadCache() {
    try {
      var raw = localStorage.getItem(DATA_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (obj && obj.data && typeof obj.data === 'object') {
        data = obj.data;
        dataAt = Number(obj.at) || 0;
      }
    } catch (e) { /* ignore */ }
  }
  function saveCache() {
    if (!data) return;
    try { localStorage.setItem(DATA_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* ignore */ }
  }
  function clearCache() {
    data = null;
    dataAt = 0;
    try { localStorage.removeItem(DATA_KEY); } catch (e) { /* ignore */ }
  }

  /* ---------- categories and merchant rules (helpers in budget-cats.js) ---------- */
  function defaultCats() { return PB.defaultCats(S); }
  function cats() {
    return data && Array.isArray(data.categories) ? data.categories : defaultCats();
  }
  function rules() {
    return data && Array.isArray(data.rules) ? data.rules : [];
  }
  function findCat(id, list) { return PB.findCat(id, list || cats()); }
  function catLabel(id, list) {
    var c = findCat(id, list);
    return c ? c.label : 'Not counted';
  }
  /* Make the working lists editable before a change, even from old cache. */
  function localCats() {
    if (!data) return null;
    if (!Array.isArray(data.categories)) data.categories = defaultCats();
    if (!Array.isArray(data.rules)) data.rules = [];
    return data.categories;
  }
  function overrides() {
    var m = {};
    S.getState().txcat.forEach(function (x) { m[x.id] = x.cat; });
    return m;
  }
  function txList() {
    return data && Array.isArray(data.transactions) ? data.transactions : [];
  }
  function txById(id) {
    var list = txList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function accountName(itemRow, accountId) {
    var items = data && Array.isArray(data.items) ? data.items : [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].id !== itemRow) continue;
      var accs = Array.isArray(items[i].accounts) ? items[i].accounts : [];
      for (var j = 0; j < accs.length; j++) {
        if (accs[j].account_id === accountId) return accs[j].name || 'Account';
      }
    }
    return '';
  }
  function acctBal(a) {
    if (!a || a.current == null || typeof a.current !== 'number') return 'Balance hidden';
    if (a.type === 'credit') return money(Math.abs(a.current)) + ' owed';
    if (a.type === 'loan') return money(Math.abs(a.current)) + ' owed';
    return money(a.current);
  }

  /* Money this month, per category, from the linked bank transactions. */
  function monthInfo() {
    var mk = today2.slice(0, 7);
    var ov = overrides();
    var list = cats();
    var byCat = {};
    var spent = 0;
    var count = 0;
    var total = 0;
    list.forEach(function (c) { byCat[c.id] = 0; total += Number(c.amount) || 0; });
    txList().forEach(function (t) {
      if (String(t.date || '').slice(0, 7) !== mk) return;
      var c = PB.pickCat(t, ov, list, rules(), S).cat;
      if (c === 'ignore' || !(c in byCat)) return;
      var amt = Number(t.amount) || 0;
      byCat[c] += amt;
      spent += amt;
      count += 1;
    });
    var limits = {};
    list.forEach(function (c) { limits[c.id] = Number(c.amount) || 0; });
    return { mk: mk, byCat: byCat, spent: spent, count: count, limits: limits, total: total, list: list };
  }

  /* ---------- save categories / rules to budget-api ---------- */
  function saveFailText(res, what) {
    if (res && res.detail && String(res.detail).indexOf('save_') === 0) {
      return 'The server could not save ' + what + '. Run the new SQL step in planner/BUDGET-SETUP.md.';
    }
    return 'Could not save ' + what + '. Check your connection, then try again.';
  }
  function persist(patch, what) {
    saveCache();
    return S.budgetApi.call('save-config', patch).then(function (res) {
      if (res && res.ok) {
        saveWarn = '';
        if (data) data.config = true;
        return true;
      }
      saveWarn = saveFailText(res, what || 'this change');
      return false;
    });
  }
  /* First run after this update: start from the default categories, keeping
     any monthly amounts already saved on this device. */
  function ensureConfig() {
    if (!data || data.config === false) return Promise.resolve();
    if (Array.isArray(data.categories) && Array.isArray(data.rules)) return Promise.resolve();
    var patch = {};
    if (!Array.isArray(data.categories)) { data.categories = defaultCats(); patch.categories = data.categories; }
    if (!Array.isArray(data.rules)) data.rules = [];
    if (!patch.categories) return Promise.resolve();
    return persist(patch, 'your categories').catch(function () {});
  }

  /* ---------- render: no key yet ---------- */
  function setupCard() {
    return '<div class="card budgetcard">' +
      '<p class="budget__title">Set up the budget</p>' +
      '<p class="budget__lead">A small budget for this page. Make categories with monthly amounts, then link your bank through Plaid to see spending by category. Plaid handles the bank login in its own window. This page never sees your bank password.</p>' +
      '<label class="field"><span class="field__label">Budget key <em>private</em></span>' +
        '<div class="keyrow"><input id="budgetKeyInput" class="field__input syncinput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste or make a private key">' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="budget-make-key">Make a key</button></div>' +
      '</label>' +
      '<p class="budget__hint">Make a long key (20+ characters). Save it here, and add the same value in Supabase as the function secret <code>BUDGET_KEY</code>. The key stays on this device only and is never synced.</p>' +
      '<div class="budget__row"><button type="button" class="btn btn--primary btn--sm" data-action="budget-save-key">Save key</button></div>' +
    '</div>';
  }

  function blockerCard(n) {
    var missing = String(n.detail || '');
    var html = '<div class="card budgetcard">';
    if (n.code === 'unauthorized') {
      html += '<p class="budget__title">Budget key</p>' +
        '<p class="budget__lead">The budget server did not accept the key saved on this device. Enter the key again.</p>' +
        '<div class="budget__row"><button type="button" class="btn btn--primary btn--sm" data-action="budget-change-key">Enter key again</button></div>';
    } else {
      var needBudget = missing.indexOf('BUDGET_KEY') !== -1;
      var needPlaid = missing.indexOf('PLAID_') !== -1 || !needBudget;
      html += '<p class="budget__title">Finish setup</p>' +
        '<p class="budget__lead">The budget server is live, but it still needs its keys on Supabase. ' + esc(n.message || '') + '</p>' +
        '<ol class="bsetup">' +
        (needBudget ? '<li>In Supabase: Project Settings &rarr; Edge Functions &rarr; Secrets. Add <code>BUDGET_KEY</code> with the same value as the budget key on this page.</li>' : '') +
        (needPlaid ? '<li>Add your Plaid keys as function secrets: <code>PLAID_CLIENT_ID</code>, <code>PLAID_SECRET</code>, and <code>PLAID_ENV</code> (use <code>production</code>).</li>' +
          '<li>In the Plaid dashboard: Developers &rarr; API &rarr; Allowed redirect URIs. Add <code>https://wvaughansc.github.io/planner/</code>.</li>' : '') +
        '</ol>' +
        '<p class="budget__hint">Full steps are in <code>planner/BUDGET-SETUP.md</code>.</p>' +
        '<div class="budget__row"><button type="button" class="btn btn--primary btn--sm" data-action="budget-check">Check again</button>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="budget-change-key">Change key</button></div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- render: main view ---------- */
  function summaryCard() {
    var m = monthInfo();
    var left = m.total - m.spent;
    var pct = m.total > 0 ? Math.min(100, Math.round(m.spent / m.total * 100)) : 0;
    var html = '<div class="card budgetcard bhero' + (m.total > 0 && left < 0 ? ' is-over' : '') + '">' +
      '<div class="bhero__row"><p class="budget__title">' + esc(monthLabel(m.mk)) + ' budget</p>' +
      (data && data.env === 'sandbox' ? '<span class="pill is-soon">Plaid test mode</span>' : '') + '</div>';
    if (m.total > 0) {
      html += '<p class="bhero__big">' + money(Math.abs(left)) + '<small>' + (left < 0 ? 'over budget' : 'left to spend') + '</small></p>' +
        '<div class="bbar' + (left < 0 ? ' is-over' : (pct >= 80 ? ' is-warm' : '')) + '"><i style="width:' + pct + '%"></i></div>' +
        '<p class="bhero__meta">' + money(m.spent) + ' spent of ' + money(m.total) + ' budgeted' +
          (m.count ? ' \u00b7 ' + m.count + (m.count === 1 ? ' purchase' : ' purchases') : '') + '</p>';
    } else {
      html += '<p class="bhero__big">' + money(m.spent) + '<small>spent so far</small></p>' +
        '<p class="bhero__meta">Set a monthly amount below to see what is left. Balances and spending come from your linked bank accounts.</p>';
    }
    html += '</div>';
    return html;
  }

  function catsCard() {
    var m = monthInfo();
    var warnSave = (data && data.config === false)
      ? '<p class="budget__note is-bad">Saving categories needs the new Supabase table. Run the SQL step in <code>planner/BUDGET-SETUP.md</code>.</p>'
      : (saveWarn ? '<p class="budget__note is-bad">' + esc(saveWarn) + '</p>' : '');
    return PB.catsCard({ list: m.list, byCat: m.byCat, limits: m.limits, pickColorFor: pickColorFor, newColor: newColor, warn: warnSave });
  }

  function accountsCard() {
    var items = data && Array.isArray(data.items) ? data.items : [];
    var busyLine = busy === 'link' ? 'Plaid is opening\u2026' : busy === 'exchange' ? 'Linking your bank\u2026' : busy === 'sync' ? 'Refreshing bank data\u2026' : '';
    var html = '<div class="card budgetcard"><div class="budget__head"><p class="budget__title">Linked accounts</p>' +
      (items.length ? '<button type="button" class="iconbtn iconbtn--sm" data-action="budget-sync" aria-label="Refresh bank data" title="Refresh bank data"' + (busy ? ' disabled' : '') + '>' + icon('refresh') + '</button>' : '') + '</div>';
    if (!items.length) {
      html += '<p class="budget__lead">Link a bank to pull balances and transactions. The login happens in Plaid\'s own window. This page never sees your bank password, and the link is read-only.</p>';
    } else {
      html += items.map(function (it) {
        var accs = (Array.isArray(it.accounts) ? it.accounts : []).map(function (a) {
          return '<li><span>' + esc(a.name || 'Account') + (a.mask ? '<small>\u2022\u2022' + esc(a.mask) + '</small>' : '') + '</span><b>' + esc(acctBal(a)) + '</b></li>';
        }).join('');
        var pill = it.status === 'login_required' ? '<span class="pill is-late">Sign in again</span>' : it.status === 'error' ? '<span class="pill is-late">Problem</span>' : '';
        return '<div class="bitem"><div class="bitem__top"><span class="bitem__name">' + esc(it.institution || 'Linked bank') + '</span>' + pill +
            '<button type="button" class="delbtn" data-action="budget-unlink" data-id="' + esc(it.id) + '" data-name="' + esc(it.institution || 'this bank') + '" aria-label="Unlink ' + esc(it.institution || 'bank') + '">' + icon('trash') + '</button></div>' +
          (accs ? '<ul class="bacc">' + accs + '</ul>' : '') +
          (it.status === 'login_required' ? '<p class="budget__note">This bank needs you to sign in again. Remove it, then link it again. Up to 10 links fit on the free plan.</p>' : '') +
          (it.status === 'error' ? '<p class="budget__note is-bad">Plaid could not refresh this bank (' + esc(it.error || 'error') + ').</p>' : '') +
          '</div>';
      }).join('');
      var synced = data && data.synced_at ? 'Updated ' + agoText(data.synced_at) + ' \u00b7 ' : '';
      html += '<p class="budget__hint">' + esc(synced) + 'Balances and transactions come from Plaid. Read-only, never payments.</p>';
    }
    if (busyLine) html += '<p class="budget__note">' + esc(busyLine) + '</p>';
    html += '<div class="budget__row">' +
      '<button type="button" class="btn btn--primary btn--sm" data-action="budget-link"' + (busy ? ' disabled' : '') + '>' + icon('plus') + ' ' + (items.length ? 'Link another bank' : 'Link a bank account') + '</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" data-action="budget-forget"' + (busy ? ' disabled' : '') + '>Forget key on this device</button>' +
      '</div></div>';
    return html;
  }

  function txCard() {
    var list = txList();
    var mk = today2.slice(0, 7);
    var ov = overrides();
    var catsNow = cats();
    if (!list.length) {
      return '<div class="card budgetcard"><div class="budget__head"><p class="budget__title">Spending</p></div>' +
        '<p class="empty empty--sm">No transactions yet. They show up here after you link a bank and Plaid sends them.</p></div>';
    }
    function row(t) {
      var pk = PB.pickCat(t, ov, catsNow, rules(), S);
      var manual = ov[t.id];
      var chosen = (manual && (manual === 'ignore' || findCat(manual, catsNow))) ? manual : 'auto';
      var eff = pk.cat;
      var amt = Number(t.amount) || 0;
      var cls = 'btx' + (eff === 'ignore' ? ' is-skip' : (amt < 0 ? ' is-in' : ''));
      var effLabel = eff === 'ignore' ? 'Not counted' : catLabel(eff, catsNow);
      var opts = '<option value="auto"' + (chosen === 'auto' ? ' selected' : '') + '>Auto: ' + esc(effLabel) + '</option>' +
        catsNow.map(function (c) { return '<option value="' + esc(c.id) + '"' + (chosen === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') +
        '<option value="ignore"' + (chosen === 'ignore' ? ' selected' : '') + '>Do not count</option>';
      var acct = accountName(t.item, t.account_id);
      return '<li class="' + cls + '"><div class="btx__main"><span class="btx__name">' + esc(t.name) + (t.pending ? '<span class="btx__tag">Pending</span>' : '') + '</span>' +
        '<span class="btx__meta">' + esc(shortDate(t.date)) + (acct ? ' \u00b7 ' + esc(acct) : '') + '</span></div>' +
        '<select class="typesel btx__cat" data-change="txCat" data-id="' + esc(t.id) + '" aria-label="Category for ' + esc(t.name) + '">' + opts + '</select>' +
        '<span class="btx__amt">' + (amt < 0 ? '+' : '') + money(Math.abs(amt)) + '</span></li>';
    }
    var cur = list.filter(function (t) { return String(t.date || '').slice(0, 7) === mk; });
    var old = list.filter(function (t) { return String(t.date || '').slice(0, 7) !== mk; });
    var FL = window.PlannerFold;
    function foldUl(key, id, arr, noun) {
      return '<ul class="btxlist' + (FL ? ' foldlist' + FL.cls(key) : '') + '"' + (FL ? FL.listAttrs(key, id) : '') + '>' + arr.map(row).join('') + '</ul>' +
        (FL ? FL.button(key, arr.length, id, noun) : '');
    }
    var html = '<div class="card budgetcard"><div class="budget__head"><p class="budget__title">Transactions</p><span class="pill">' + esc(monthLabel(mk)) + '</span></div>';
    if (cur.length) html += foldUl('budget-tx', 'txList', cur, 'transactions');
    else html += '<p class="empty empty--sm">No spending this month yet.</p>';
    if (old.length) {
      if (showOlder) {
        html += '<p class="sublabel">Earlier <span>' + old.length + '</span></p>' + foldUl('budget-old', 'txOldList', old, 'earlier transactions') +
          '<button type="button" class="addbtn addbtn--sm" data-action="budget-older">Show fewer</button>';
      } else {
        html += '<button type="button" class="addbtn addbtn--sm" data-action="budget-older">Show earlier transactions (' + old.length + ')</button>';
      }
    }
    html += '</div>';
    return html;
  }

  function rulesCard() {
    return PB.rulesCard({ rules: rules(), list: cats() });
  }

  function renderBudget() {
    var el = $id('budgetBody');
    if (!el) return;
    if (!S.budgetApi.hasKey()) { el.innerHTML = setupCard(); return; }
    if (note && (note.code === 'not_set_up' || note.code === 'unauthorized')) {
      el.innerHTML = blockerCard(note);
      return;
    }
    var warn = note ? '<p class="budget__note is-bad">' + esc(note.message || 'Something went wrong.') + (note.detail ? ' (' + esc(note.detail) + ')' : '') + '</p>' : '';
    el.innerHTML = (warn ? '<div class="card budgetcard">' + warn + '</div>' : '') +
      summaryCard() + catsCard() + accountsCard() + txCard() + rulesCard();
  }

  /* ---------- server calls ---------- */
  function loadData(syncFirst) {
    if (!S.budgetApi.hasKey()) { renderBudget(); return Promise.resolve(false); }
    var chain = Promise.resolve(null);
    if (syncFirst) {
      chain = S.budgetApi.call('sync').then(function (res) {
        if (res && !res.ok) note = res;
        return res;
      });
    }
    return chain.then(function () { return S.budgetApi.call('data'); }).then(function (res) {
      if (res && res.ok) {
        data = res;
        dataAt = Date.now();
        saveCache();
        note = null;
      } else if (res) {
        note = res;
        if (res.code === 'unauthorized' || res.code === 'not_set_up') clearCache();
      }
      busy = '';
      renderBudget();
      if (res && res.ok) {
        return ensureConfig().then(function () { renderBudget(); return true; });
      }
      return false;
    });
  }

  function autoLoad() {
    loadCache();
    renderBudget();
    if (!S.budgetApi.hasKey()) return;
    S.budgetApi.call('data').then(function (res) {
      if (res && res.ok) {
        data = res;
        dataAt = Date.now();
        saveCache();
        note = null;
        ensureConfig().then(function () { if (!busy) renderBudget(); });
        renderBudget();
      } else if (res) {
        note = res;
        if (res.code === 'unauthorized' || res.code === 'not_set_up') clearCache();
        renderBudget();
        return;
      }
      var items = data && Array.isArray(data.items) ? data.items : [];
      if (!items.length || busy) return;
      var last = data && data.synced_at ? Date.parse(data.synced_at) : 0;
      if (last && Date.now() - last < 30 * 60 * 1000) return;
      busy = 'sync';
      renderBudget();
      loadData(true);
    });
  }

  /* ---------- Plaid Link ---------- */
  function loadPlaidScript() {
    return new Promise(function (resolve, reject) {
      if (window.Plaid && typeof window.Plaid.create === 'function') { resolve(); return; }
      var s = document.createElement('script');
      s.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
      s.async = true;
      s.onload = function () {
        if (window.Plaid && typeof window.Plaid.create === 'function') resolve();
        else reject(new Error('Plaid did not load'));
      };
      s.onerror = function () { reject(new Error('Plaid script blocked')); };
      document.head.appendChild(s);
    });
  }
  function readLinkPending() {
    try {
      var o = JSON.parse(localStorage.getItem(LINK_KEY) || 'null');
      return o && typeof o.token === 'string' && o.token ? o : null;
    } catch (e) { return null; }
  }
  function writeLinkPending(tok) {
    try { localStorage.setItem(LINK_KEY, JSON.stringify({ token: tok, at: Date.now() })); } catch (e) { /* ignore */ }
  }
  function clearLinkPending() {
    try { localStorage.removeItem(LINK_KEY); } catch (e) { /* ignore */ }
  }
  function cleanOauthUrl() {
    try {
      if (!/[?&]oauth_state_id=/.test(window.location.search)) return;
      var q = window.location.search.replace(/^\?/, '').split('&').filter(function (p) { return p && p.indexOf('oauth_state_id=') !== 0; });
      window.history.replaceState(null, '', window.location.pathname + (q.length ? '?' + q.join('&') : '') + '#budget');
    } catch (e) { /* ignore */ }
  }

  function openPlaid(token, receivedRedirectUri) {
    loadPlaidScript().then(function () {
      var cfg = {
        token: token,
        onSuccess: function (publicToken) { onLinkDone(null, publicToken); },
        onExit: function (err) { onLinkDone(err || null, null); }
      };
      /* On return from a bank's own login page (OAuth), Plaid needs the full
         address it sent the browser back to, including oauth_state_id. */
      if (receivedRedirectUri) cfg.receivedRedirectUri = receivedRedirectUri;
      var handler = window.Plaid.create(cfg);
      handler.open();
    }).catch(function () {
      busy = '';
      clearLinkPending();
      cleanOauthUrl();
      renderBudget();
      toast('Could not open Plaid. Check your connection and try again.');
    });
  }

  function onLinkDone(err, publicToken) {
    clearLinkPending();
    cleanOauthUrl();
    if (publicToken) {
      busy = 'exchange';
      note = null;
      renderBudget();
      S.budgetApi.call('exchange', { public_token: publicToken }).then(function (res) {
        if (res && res.ok) {
          note = null;
          toast('Bank linked' + (res.institution ? ': ' + res.institution : ''));
          loadData(false);
        } else {
          note = res || { code: 'failed', message: 'Could not link the bank. Try again.' };
          busy = '';
          renderBudget();
          toast('Could not finish linking the bank');
        }
      });
      return;
    }
    busy = '';
    if (err && (err.display_message || err.error_message)) {
      note = { code: 'link', message: err.display_message || err.error_message };
      toast('Plaid closed. Nothing was linked.');
    }
    if (S.budgetApi.hasKey()) loadData(false);
    else renderBudget();
  }

  function linkBank() {
    if (busy) return;
    busy = 'link';
    note = null;
    renderBudget();
    S.budgetApi.call('link-token').then(function (res) {
      if (!res || !res.ok || !res.link_token) {
        note = res || { code: 'failed', message: 'Plaid could not start the bank login.' };
        busy = '';
        renderBudget();
        toast('Could not start Plaid');
        return;
      }
      writeLinkPending(res.link_token);
      openPlaid(res.link_token, null);
    });
  }

  /* If Plaid sent the browser back from a bank login page, pick the flow up again. */
  function resumeOauth() {
    if (!/[?&]oauth_state_id=/.test(window.location.search)) return false;
    var pending = readLinkPending();
    if (pending && Date.now() - pending.at < LINK_MAX_AGE && S.budgetApi.hasKey()) {
      busy = 'link';
      renderBudget();
      var href = window.location.href;
      var el = $id('budget');
      if (el && el.scrollIntoView) { try { el.scrollIntoView(); } catch (e) { /* ignore */ } }
      openPlaid(pending.token, href);
      return true;
    }
    clearLinkPending();
    cleanOauthUrl();
    return false;
  }

  /* ---------- category and rule actions ---------- */
  function addCat() {
    var list = localCats();
    if (!list) return;
    var nameEl = $id('newCatName');
    var amtEl = $id('newCatAmount');
    var label = nameEl ? nameEl.value.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
    if (!label) { toast('Add a category name'); if (nameEl) nameEl.focus(); return; }
    if (list.some(function (c) { return c.label.toLowerCase() === label.toLowerCase(); })) { toast('That category already exists'); return; }
    var id = 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    list.push({ id: id, label: label, amount: parseMoney(amtEl ? amtEl.value : ''), color: newColor });
    renderBudget();
    toast('Category added');
    persist({ categories: list }, 'the new category').then(function (ok) { if (!ok) renderBudget(); });
  }
  function removeCat(id) {
    var list = localCats();
    if (!list) return;
    var c = findCat(id, list);
    if (!c) return;
    if (list.length <= 1) { toast('Keep at least one category'); return; }
    if (!window.confirm('Remove the category "' + c.label + '"? Transactions in it move to another category until you pick one.')) return;
    data.categories = list.filter(function (x) { return x.id !== id; });
    var rs = rules().filter(function (r) { return r.cat !== id; });
    data.rules = rs;
    S.budget.dropTxCat(id);
    if (pickColorFor === id) pickColorFor = '';
    renderBudget();
    toast('Category removed');
    persist({ categories: data.categories, rules: rs }, 'the category change').then(function (ok) { if (!ok) renderBudget(); });
  }
  function setTxCategory(id, value) {
    var list = localCats();
    if (!list) return;
    var ids = list.map(function (c) { return c.id; });
    S.budget.setTxCat(id, value, ids);
    if (value === 'auto') { renderBudget(); toast('Category updated'); return; }
    var t = txById(id);
    var name = t ? String(t.merchant || t.name || '').replace(/\s+/g, ' ').trim() : '';
    var k = t ? S.budget.ruleKey(t.merchant, t.name) : '';
    var rs = rules().slice();
    if (k) {
      var label = name.slice(0, 60) || k;
      var hit = null;
      for (var i = 0; i < rs.length; i++) if (rs[i].k === k) { hit = rs[i]; break; }
      if (hit) { hit.cat = value; hit.label = label; }
      else rs.push({ k: k, label: label, cat: value });
      data.rules = rs;
    }
    renderBudget();
    toast(k ? 'Category saved. Next ' + name + ' charges sort here.' : 'Category updated');
    if (k) persist({ rules: rs }, 'the merchant rule').then(function (ok) { if (!ok) renderBudget(); });
  }

  /* ---------- key actions ---------- */
  function makeKey() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var buf = new Uint8Array(36);
    var out = '';
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
    else { for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < buf.length; j++) out += chars.charAt(buf[j] % chars.length);
    var inp = $id('budgetKeyInput');
    if (inp) { inp.value = out; inp.type = 'text'; }
    toast('Key made. Copy it, then save it here and on the server.');
  }
  function saveKey() {
    var inp = $id('budgetKeyInput');
    var k = inp ? inp.value.trim() : '';
    if (k.length < 20) { toast('Use a key of at least 20 characters'); return; }
    S.budgetApi.setKey(k);
    note = null;
    clearCache();
    busy = 'check';
    renderBudget();
    loadData(false).then(function (ok) {
      busy = '';
      if (ok) toast('Budget key saved');
      else renderBudget();
    });
  }
  function forgetKey() {
    if (!window.confirm('Forget the budget key and saved bank data on this device? Linked banks stay linked on the server.')) return;
    S.budgetApi.setKey('');
    clearCache();
    note = null;
    busy = '';
    renderBudget();
    toast('Budget key removed from this device');
  }

  /* ---------- events ---------- */
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!t) return;
    var a = t.dataset.action;
    if (a === 'budget-make-key') makeKey();
    else if (a === 'budget-save-key') saveKey();
    else if (a === 'budget-change-key') { S.budgetApi.setKey(''); note = null; busy = ''; clearCache(); renderBudget(); }
    else if (a === 'budget-check') {
      busy = 'check';
      note = null;
      renderBudget();
      loadData(false).then(function (ok) { busy = ''; if (ok) toast('Budget server is ready'); else renderBudget(); });
    }
    else if (a === 'budget-sync') {
      if (busy) return;
      busy = 'sync';
      note = null;
      renderBudget();
      loadData(true).then(function (ok) { toast(ok ? 'Bank data refreshed' : 'Could not refresh bank data'); });
    }
    else if (a === 'budget-link') linkBank();
    else if (a === 'budget-unlink') {
      if (busy) return;
      if (!window.confirm('Unlink ' + (t.dataset.name || 'this bank') + '? Its transactions are removed from the budget on all devices.')) return;
      busy = 'sync';
      renderBudget();
      S.budgetApi.call('unlink', { id: t.dataset.id }).then(function (res) {
        if (res && res.ok) { toast('Bank unlinked'); loadData(false); }
        else { note = res || { code: 'failed', message: 'Could not unlink the bank.' }; busy = ''; renderBudget(); toast('Could not unlink the bank'); }
      });
    }
    else if (a === 'budget-older') { showOlder = !showOlder; renderBudget(); }
    else if (a === 'budget-forget') forgetKey();
    else if (a === 'cat-add') addCat();
    else if (a === 'cat-remove') removeCat(t.dataset.id);
    else if (a === 'cat-pick-color') { pickColorFor = pickColorFor === t.dataset.id ? '' : t.dataset.id; renderBudget(); }
    else if (a === 'rule-remove') {
      var rs = rules().filter(function (r) { return r.k !== t.dataset.k; });
      data.rules = rs;
      renderBudget();
      toast('Merchant forgotten');
      persist({ rules: rs }, 'the merchant rule').then(function (ok) { if (!ok) renderBudget(); });
    }
  }

  function onBudgetChange(e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    var ch = t.dataset.change;
    if (ch === 'budgetLimit') {
      var cat = t.dataset.cat;
      var list = localCats();
      var c = list && findCat(cat, list);
      if (!c) return;
      c.amount = parseMoney(t.value);
      renderBudget();
      var inp = $sel('input[data-change="budgetLimit"][data-cat="' + cat + '"]');
      if (inp) { try { inp.focus({ preventScroll: true }); } catch (err) { inp.focus(); } }
      persist({ categories: list }, 'the amount').then(function (ok) { if (!ok) renderBudget(); });
    } else if (ch === 'catName') {
      var list2 = localCats();
      var c2 = list2 && findCat(t.dataset.id, list2);
      if (!c2) return;
      var label = String(t.value || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      if (!label) { toast('A category needs a name'); renderBudget(); return; }
      if (list2.some(function (x) { return x.id !== c2.id && x.label.toLowerCase() === label.toLowerCase(); })) { toast('That category already exists'); renderBudget(); return; }
      if (label === c2.label) return;
      c2.label = label;
      renderBudget();
      persist({ categories: list2 }, 'the new name').then(function (ok) { if (!ok) renderBudget(); });
    } else if (ch === 'catColor') {
      var list3 = localCats();
      var c3 = list3 && findCat(t.dataset.id, list3);
      if (!c3) return;
      c3.color = t.value;
      pickColorFor = '';
      renderBudget();
      persist({ categories: list3 }, 'the color').then(function (ok) { if (!ok) renderBudget(); });
    } else if (ch === 'newCatColor') {
      newColor = t.value;
    } else if (ch === 'txCat') {
      setTxCategory(t.dataset.id, t.value);
    } else if (ch === 'ruleCat') {
      var rs = rules().slice();
      var k = t.dataset.k;
      var hit = null;
      for (var i = 0; i < rs.length; i++) if (rs[i].k === k) { hit = rs[i]; break; }
      if (!hit) return;
      hit.cat = t.value;
      data.rules = rs;
      renderBudget();
      toast('Remembered category updated');
      persist({ rules: rs }, 'the merchant rule').then(function (ok) { if (!ok) renderBudget(); });
    }
  }

  function init() {
    renderBudget();
    if (UI && UI.registerRerender) {
      /* Sync pulls or other edits redraw the limits and category picks. */
      UI.registerRerender(function () { if (!busy) renderBudget(); });
    }
    document.addEventListener('click', onClick);
    document.addEventListener('change', onBudgetChange);
    if (S.budgetApi.hasKey()) {
      if (!resumeOauth()) autoLoad();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
