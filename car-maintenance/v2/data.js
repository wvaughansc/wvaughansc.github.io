/* Account storage and sync for the car tracker (v2).
   One private row per signed-in user in Supabase table car_tracker_state.
   The page only ever asks for its own user_id. Row Level Security in
   supabase-setup.sql is the real wall that stops one account reading another.
   A local copy is kept under a key that includes the user id so two accounts on
   one browser never share a cache. */
window.CarData = (function () {
  'use strict';

  var CFG = window.CAR_V2_CONFIG || {};
  var TABLE = CFG.table || 'car_tracker_state';
  var client = window.CarAuth && window.CarAuth.client;
  var MARK_MAX = 500;
  var MARK_KEYS = ['c', 'h', 'o', 'p', 'j'];

  var userId = '';
  var email = '';
  var localKey = '';
  var state = null;
  var replacePending = false;
  var lastSyncedSig = '';
  var listeners = [];
  var statusListeners = [];
  var status = { kind: 'loading', text: 'Loading your garage…' };
  var syncPromise = null;
  var queued = false;
  var pushTimer = null;
  var pollTimer = null;
  var timersStarted = false;

  function uid(prefix) { return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function s(v, max) { return typeof v === 'string' ? v.slice(0, max || 4000) : ''; }
  function n(v) { var x = parseInt(v, 10); return isNaN(x) || x < 0 ? 0 : x; }
  function ts(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; }
  function costOrNull(v) {
    if (typeof v === 'number' && isFinite(v) && v >= 0) return Math.round(v * 100) / 100;
    return null;
  }
  function isDate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ---------- state shape ---------- */
  function blankState() {
    return { version: 2, lastCar: '', cars: {}, _deleted: { c: [], h: [], o: [], p: [], j: [] }, updatedAt: 0 };
  }

  function cleanIds(x) {
    var out = [];
    arr(x).forEach(function (id) {
      if (typeof id === 'string' && id && out.indexOf(id) === -1) out.push(id);
    });
    return out.slice(-MARK_MAX);
  }

  function normMarks(src) {
    var m = obj(src), out = {};
    MARK_KEYS.forEach(function (k) { out[k] = cleanIds(m[k]); });
    return out;
  }

  function hasMarks(m) {
    return MARK_KEYS.some(function (k) { return m[k].length > 0; });
  }

  function normVehicle(src) {
    var v = obj(src);
    return {
      year: s(v.year, 8), make: s(v.make, 60), model: s(v.model, 80),
      trim: s(v.trim, 80), engine: s(v.engine, 80), drive: s(v.drive, 40),
      body: s(v.body, 60), vin: s(v.vin, 24), source: s(v.source, 20)
    };
  }

  function normJob(src, i) {
    var j = obj(src);
    return {
      id: s(j.id, 80) || ('job-' + i),
      name: s(j.name, 120) || 'Job',
      src: s(j.src, 60) || 'Your choice',
      miles: n(j.miles), months: n(j.months),
      firstMiles: n(j.firstMiles), firstMonths: n(j.firstMonths),
      sevMiles: n(j.sevMiles), sevMonths: n(j.sevMonths),
      once: !!j.once, warning: !!j.warning,
      note: s(j.note, 1200), sevNote: s(j.sevNote, 1200),
      cost: s(j.cost, 40),
      hidden: !!j.hidden, custom: !!j.custom, legacy: !!j.legacy,
      starterId: s(j.starterId, 80), updatedAt: ts(j.updatedAt)
    };
  }

  function normJobInfo(src) {
    var from = obj(src), out = {};
    Object.keys(from).forEach(function (k) {
      var r = obj(from[k]);
      var cost = costOrNull(r.cost);
      var notes = s(r.notes, 2000);
      var at = ts(r.updatedAt);
      if (cost == null && !notes && !at) return;
      out[s(k, 100)] = { cost: cost, notes: notes, updatedAt: at };
    });
    return out;
  }

  function normHistory(src) {
    var out = [];
    arr(src).forEach(function (h, i) {
      h = obj(h);
      if (!isDate(h.date) || typeof h.taskId !== 'string' || !h.taskId) return;
      out.push({
        id: s(h.id, 80) || ('h-' + h.date + '-' + i),
        taskId: s(h.taskId, 80), taskName: s(h.taskName, 120),
        date: h.date, miles: n(h.miles), notes: s(h.notes, 1200),
        cost: costOrNull(h.cost), updatedAt: ts(h.updatedAt)
      });
    });
    return out;
  }

  function normOdo(src, carId) {
    var out = [], seen = {};
    arr(src).forEach(function (o) {
      o = obj(o);
      if (!isDate(o.date)) return;
      var id = s(o.id, 100) || ('odo-' + carId + '-' + o.date);
      if (seen[id]) return;
      seen[id] = 1;
      out.push({ id: id, date: o.date, miles: n(o.miles), updatedAt: ts(o.updatedAt) });
    });
    return out;
  }

  function normPart(src, i) {
    var p = obj(src);
    return {
      id: s(p.id, 100) || ('p-' + i),
      group: s(p.group, 60) || 'Other',
      name: s(p.name, 120) || 'Part',
      number: s(p.number, 80),
      note: s(p.note, 1200),
      url: s(p.url, 500),
      cost: costOrNull(p.cost),
      tag: s(p.tag, 40),
      updatedAt: ts(p.updatedAt)
    };
  }

  function normSpecs(src) {
    var out = [];
    arr(src).forEach(function (row) {
      if (arr(row).length >= 2) out.push([s(row[0], 60), s(row[1], 300)]);
    });
    return out;
  }

  function normCar(src, id) {
    var c = obj(src), v = normVehicle(c.vehicle);
    return {
      id: id,
      created: isDate(c.created) ? c.created : todayISO(),
      nickname: s(c.nickname, 60),
      shortName: s(c.shortName, 60),
      vehicle: v,
      tag: s(c.tag, 40),
      specs: normSpecs(c.specs),
      scheduleMode: c.scheduleMode === 'severe' ? 'severe' : 'normal',
      jobSet: s(c.jobSet, 20) || 'starter',
      sourceNote: s(c.sourceNote, 600),
      partsSource: s(c.partsSource, 800),
      severityNote: s(c.severityNote, 500),
      mileage: n(c.mileage),
      mileageDate: isDate(c.mileageDate) ? c.mileageDate : '',
      baseline: c.baseline && isDate(c.baseline.date)
        ? { miles: n(c.baseline.miles), date: c.baseline.date } : null,
      history: normHistory(c.history),
      odo: normOdo(c.odo, id),
      jobs: arr(c.jobs).map(normJob),
      jobInfo: normJobInfo(c.jobInfo),
      parts: arr(c.parts).map(normPart),
      updatedAt: ts(c.updatedAt)
    };
  }

  function normState(src) {
    var d = obj(src);
    if (!d || typeof d !== 'object' || !d.cars || typeof d.cars !== 'object' || Array.isArray(d.cars)) return blankState();
    var out = blankState();
    Object.keys(d.cars).forEach(function (id) {
      if (!id || !d.cars[id] || typeof d.cars[id] !== 'object') return;
      out.cars[id] = normCar(d.cars[id], id);
    });
    out._deleted = normMarks(d._deleted);
    out.lastCar = typeof d.lastCar === 'string' && out.cars[d.lastCar] ? d.lastCar : (Object.keys(out.cars)[0] || '');
    out.updatedAt = ts(d.updatedAt);
    return out;
  }

  /* ---------- merge two copies without losing entries ---------- */
  function unionMarks(a, b) {
    var out = {}, x = normMarks(a && a._deleted), y = normMarks(b && b._deleted);
    MARK_KEYS.forEach(function (k) {
      var list = [];
      x[k].concat(y[k]).forEach(function (id) { if (list.indexOf(id) === -1) list.push(id); });
      out[k] = list.slice(-MARK_MAX);
    });
    return out;
  }

  function recStamp(rec, key) { return key ? ts(rec && rec[key]) : 0; }

  function unionRecords(aList, bList, idKey, aNewer, dead, stampKey) {
    var out = [], at = {};
    function put(e, fromA) {
      if (!e || typeof e !== 'object') return;
      var id = typeof e[idKey] === 'string' ? e[idKey] : '';
      if (!id || (dead && dead.indexOf(id) !== -1)) return;
      if (!own(at, id)) {
        at[id] = { i: out.length, rec: e, fromA: fromA };
        out.push(e);
        return;
      }
      var cur = at[id];
      var tNew = recStamp(e, stampKey), tCur = recStamp(cur.rec, stampKey);
      var take = tNew > tCur || (tNew === tCur && fromA === aNewer);
      if (take) { cur.rec = e; cur.fromA = fromA; out[cur.i] = e; }
    }
    arr(aList).forEach(function (e) { put(e, true); });
    arr(bList).forEach(function (e) { put(e, false); });
    return out;
  }

  function mergeJobInfo(a, b) {
    var x = obj(a), y = obj(b), out = {}, keys = {};
    Object.keys(x).forEach(function (k) { keys[k] = 1; });
    Object.keys(y).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var ra = obj(x[k]), rb = obj(y[k]);
      var ha = x[k] && typeof x[k] === 'object';
      var hb = y[k] && typeof y[k] === 'object';
      if (!ha) { out[k] = rb; return; }
      if (!hb) { out[k] = ra; return; }
      out[k] = ts(ra.updatedAt) >= ts(rb.updatedAt) ? ra : rb;
    });
    return normJobInfo(out);
  }

  function mergeCar(a, b, aNewer, marks) {
    var newer = aNewer ? a : b, older = aNewer ? b : a;
    var out = clone(newer);
    out.mileage = Math.max(n(a.mileage), n(b.mileage));
    if (n(a.mileage) > n(b.mileage)) out.mileageDate = a.mileageDate;
    else if (n(b.mileage) > n(a.mileage)) out.mileageDate = b.mileageDate;
    else out.mileageDate = newer.mileageDate || older.mileageDate;
    if (a.baseline && b.baseline) out.baseline = a.baseline.miles <= b.baseline.miles ? clone(a.baseline) : clone(b.baseline);
    else out.baseline = clone(a.baseline || b.baseline || null);
    out.history = unionRecords(a.history, b.history, 'id', aNewer, marks.h, 'updatedAt');
    out.odo = unionRecords(a.odo, b.odo, 'id', aNewer, marks.o, 'updatedAt');
    out.parts = unionRecords(a.parts, b.parts, 'id', aNewer, marks.p, 'updatedAt');
    out.jobs = unionRecords(a.jobs, b.jobs, 'id', aNewer, marks.j, 'updatedAt');
    out.jobInfo = mergeJobInfo(a.jobInfo, b.jobInfo);
    out.updatedAt = Math.max(ts(a.updatedAt), ts(b.updatedAt));
    return out;
  }

  function mergeStates(aSrc, bSrc) {
    var a = normState(aSrc), b = normState(bSrc);
    var aNewer = ts(a.updatedAt) >= ts(b.updatedAt);
    var marks = unionMarks(a, b);
    var out = blankState();
    var ids = {}, order = [];
    Object.keys(a.cars).forEach(function (id) { if (!own(ids, id)) { ids[id] = 1; order.push(id); } });
    Object.keys(b.cars).forEach(function (id) { if (!own(ids, id)) { ids[id] = 1; order.push(id); } });
    order.forEach(function (id) {
      if (marks.c.indexOf(id) !== -1) return;
      var x = a.cars[id], y = b.cars[id];
      if (!x) out.cars[id] = clone(y);
      else if (!y) out.cars[id] = clone(x);
      else out.cars[id] = mergeCar(x, y, aNewer, marks);
    });
    out.lastCar = (a.lastCar && out.cars[a.lastCar]) ? a.lastCar : ((b.lastCar && out.cars[b.lastCar]) ? b.lastCar : (Object.keys(out.cars)[0] || ''));
    out._deleted = marks;
    out.updatedAt = Math.max(ts(a.updatedAt), ts(b.updatedAt));
    return out;
  }

  /* Stable text for comparing content. Device-local updatedAt and lastCar do
     not count as a change. */
  function stable(v, top) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(function (x) { return stable(x, false); }).join(',') + ']';
    var keys = Object.keys(v).sort();
    var parts = [];
    keys.forEach(function (k) {
      if (k === 'updatedAt') return;
      if (top && (k === 'lastCar')) return;
      parts.push(JSON.stringify(k) + ':' + stable(v[k], false));
    });
    return '{' + parts.join(',') + '}';
  }
  function sig(doc) { return stable(doc, true); }

  function hasContent(doc) {
    if (!doc) return false;
    if (Object.keys(obj(doc.cars)).length) return true;
    return hasMarks(normMarks(doc._deleted));
  }

  /* ---------- local copy ---------- */
  function replaceFlagKey() { return localKey + '.replace'; }
  function setReplacePending(on) {
    replacePending = !!on;
    try {
      if (on) localStorage.setItem(replaceFlagKey(), '1');
      else localStorage.removeItem(replaceFlagKey());
    } catch (e) {}
  }

  function readLocal() {
    try {
      var raw = localStorage.getItem(localKey);
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (!d || d.version !== 2) return null;
      return normState(d);
    } catch (e) { return null; }
  }
  function writeLocal(doc) {
    try { localStorage.setItem(localKey, JSON.stringify(doc)); }
    catch (e) { setStatus('error', 'Browser storage is full or blocked. This change may not stay after you close the page.'); }
  }

  /* ---------- status ---------- */
  function setStatus(kind, text) {
    status = { kind: kind, text: text };
    statusListeners.forEach(function (fn) { try { fn(status); } catch (e) {} });
  }
  function errorInfo(err) {
    var text = String((err && (err.message || err.error_description || err.error || err.details)) || err || '');
    if (/relation .* does not exist|42P01|PGRST205|Could not find the table|schema cache/i.test(text)) {
      return { kind: 'error', text: 'Cloud table missing. Run supabase-setup.sql in Supabase.' };
    }
    if (/row-level security|permission denied|42501/i.test(text)) {
      return { kind: 'error', text: 'The database refused access. Check the access rules in supabase-setup.sql.' };
    }
    if (/Failed to fetch|NetworkError|Load failed|fetch|offline/i.test(text)) {
      return { kind: 'local', text: 'Saved on this device. No connection to sync.' };
    }
    return { kind: 'error', text: 'Saved on this device. Sync failed. ' + (text || 'Try again later.') };
  }

  function notify() {
    listeners.forEach(function (fn) { try { fn(state); } catch (e) {} });
  }

  /* ---------- cloud row ---------- */
  function fetchRemote() {
    return client.from(TABLE).select('data, updated_at').eq('user_id', userId).maybeSingle().then(function (res) {
      if (res.error) throw res.error;
      return res.data && res.data.data ? normState(res.data.data) : null;
    });
  }

  function pushRemote(doc) {
    return client.from(TABLE).upsert({
      user_id: userId, data: doc, updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' }).then(function (res) {
      if (res.error) throw res.error;
      return true;
    });
  }

  async function runSync() {
    if (!state) return false;
    /* A restore-from-backup must overwrite the cloud copy, not merge with old
       delete markers that would hide the restored items again. */
    if (replacePending) {
      var replaceSig = sig(state);
      try { await pushRemote(state); }
      catch (err) {
        var rinfo = errorInfo(err);
        setStatus(rinfo.kind, rinfo.text);
        return false;
      }
      setReplacePending(false);
      lastSyncedSig = replaceSig;
      setStatus('synced', 'Saved to your account.');
      return true;
    }
    var remote;
    try { remote = await fetchRemote(); }
    catch (err) {
      var info = errorInfo(err);
      setStatus(info.kind, info.text);
      return false;
    }
    var merged = mergeStates(state, remote);
    var localSig = sig(state);
    var mergedSig = sig(merged);
    var remoteSig = remote ? sig(remote) : '';
    var changedLocal = mergedSig !== localSig;
    var needPush = !remote ? hasContent(merged) : mergedDigest(merged, remote);
    if (changedLocal) {
      state = merged;
      if (state.lastCar && !state.cars[state.lastCar]) state.lastCar = Object.keys(state.cars)[0] || '';
      writeLocal(state);
      notify();
    }
    if (needPush) {
      var pushedSig = sig(state);
      try { await pushRemote(state); }
      catch (err2) {
        var info2 = errorInfo(err2);
        setStatus(info2.kind, info2.text);
        return false;
      }
      lastSyncedSig = pushedSig;
    } else {
      lastSyncedSig = sig(state);
    }
    setStatus('synced', 'Saved to your account.');
    return true;
  }

  function mergedDigest(merged, remote) {
    return sig(merged) !== sig(remote);
  }

  function syncNow() {
    if (!client || !userId || !state) return Promise.resolve(false);
    if (syncPromise) { queued = true; return syncPromise; }
    syncPromise = runSync().catch(function (err) {
      var info = errorInfo(err);
      setStatus(info.kind, info.text);
      return false;
    }).then(function (ok) {
      syncPromise = null;
      if (queued) {
        queued = false;
        clearTimeout(pushTimer);
        pushTimer = setTimeout(function () { pushTimer = null; syncNow(); }, 80);
      }
      return ok;
    });
    return syncPromise;
  }

  function queuePush() {
    if (!client || !userId) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { pushTimer = null; syncNow(); }, 600);
  }

  /* ---------- public operations ---------- */
  function commit() {
    if (!state) return;
    state.updatedAt = Date.now();
    writeLocal(state);
    setStatus('saving', 'Saving…');
    queuePush();
  }

  /* Remember a deleted entry so a merge from another device cannot bring it back. */
  function markDeleted(kind, id) {
    if (!state || MARK_KEYS.indexOf(kind) === -1 || typeof id !== 'string' || !id) return false;
    var m = normMarks(state._deleted);
    if (m[kind].indexOf(id) === -1) {
      m[kind].push(id);
      if (m[kind].length > MARK_MAX) m[kind] = m[kind].slice(-MARK_MAX);
    }
    state._deleted = m;
    return true;
  }

  /* Car tab choice is kept on this device and does not need a cloud push. */
  function saveUi() {
    if (!state) return;
    writeLocal(state);
  }

  function importAdd(incoming) {
    var inc = normState(incoming);
    var merged = mergeStates(state, inc);
    if (inc.lastCar && inc.cars[inc.lastCar] && (!state.lastCar || !state.cars[state.lastCar])) merged.lastCar = inc.lastCar;
    state = merged;
    state.updatedAt = Date.now();
    writeLocal(state);
    notify();
    setStatus('saving', 'Saving…');
    queuePush();
    return state;
  }

  function importReplace(incoming) {
    var inc = normState(incoming);
    var old = state || blankState();
    var marks = { c: [], h: [], o: [], p: [], j: [] };
    Object.keys(old.cars).forEach(function (cid) {
      var oldCar = old.cars[cid], newCar = inc.cars[cid];
      if (!newCar) { marks.c.push(cid); return; }
      ['h', 'o', 'p', 'j'].forEach(function (k) {
        var listKey = k === 'h' ? 'history' : k === 'o' ? 'odo' : k === 'p' ? 'parts' : 'jobs';
        var newIds = {};
        newCar[listKey].forEach(function (item) { newIds[item.id] = 1; });
        oldCar[listKey].forEach(function (item) { if (!newIds[item.id]) marks[k].push(item.id); });
      });
    });
    inc._deleted = marks;
    inc.lastCar = inc.lastCar && inc.cars[inc.lastCar] ? inc.lastCar : (Object.keys(inc.cars)[0] || '');
    inc.updatedAt = Date.now();
    state = inc;
    writeLocal(state);
    setReplacePending(true);
    notify();
    setStatus('saving', 'Saving…');
    queuePush();
    return state;
  }

  async function signOut() {
    clearTimeout(pushTimer);
    var saved = state ? (sig(state) === lastSyncedSig) : true;
    if (client && userId && state && !saved) {
      var ok = await syncNow();
      saved = ok && sig(state) === lastSyncedSig;
    }
    if (!saved) {
      if (!window.confirm('The latest changes could not be saved to your account. Sign out anyway? Changes that were not synced will be removed from this device.')) return false;
    }
    try { if (window.CarAuth && window.CarAuth.signOut) await window.CarAuth.signOut(); } catch (e) {}
    try {
      if (localKey) {
        localStorage.removeItem(localKey);
        localStorage.removeItem(replaceFlagKey());
      }
    } catch (e) {}
    location.replace('./');
    return true;
  }

  /* ---------- start ---------- */
  async function start() {
    if (!client) throw new Error((window.CarAuth && window.CarAuth.failure) || 'Sign-in service is not ready.');
    var session = await window.CarAuth.requireSession();
    userId = session.user.id;
    email = session.user.email || '';
    localKey = 'carV2.' + userId;
    var localDoc = readLocal();
    state = localDoc || blankState();
    lastSyncedSig = sig(blankState());
    try { replacePending = !!localDoc && localStorage.getItem(replaceFlagKey()) === '1'; } catch (e) { replacePending = false; }

    try {
      if (replacePending) {
        var replaceSig = sig(state);
        await pushRemote(state);
        setReplacePending(false);
        lastSyncedSig = replaceSig;
        setStatus('synced', 'Saved to your account.');
      } else {
      var remote = await fetchRemote();
      if (remote) {
        var merged = mergeStates(state, remote);
        state = merged;
        writeLocal(state);
        if (sig(state) !== sig(remote)) {
          var pushedSig = sig(state);
          await pushRemote(state);
          lastSyncedSig = pushedSig;
        } else {
          lastSyncedSig = sig(state);
        }
        setStatus('synced', 'Saved to your account.');
      } else if (hasContent(state)) {
        var s0 = sig(state);
        await pushRemote(state);
        lastSyncedSig = s0;
        setStatus('synced', 'Saved to your account.');
      } else {
        lastSyncedSig = sig(state);
        setStatus('synced', 'Signed in. Add a car to start.');
      }
      }
    } catch (err) {
      var info = errorInfo(err);
      setStatus(info.kind, info.text);
    }

    if (!timersStarted) {
      timersStarted = true;
      pollTimer = setInterval(function () {
        if (document.visibilityState === 'visible') syncNow();
      }, 30000);
      window.addEventListener('online', function () { syncNow(); });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') syncNow();
      });
    }
    return state;
  }

  var ready = start();

  return {
    ready: ready,
    getState: function () { return state; },
    getUser: function () { return { id: userId, email: email }; },
    commit: commit,
    markDeleted: markDeleted,
    saveUi: saveUi,
    importAdd: importAdd,
    importReplace: importReplace,
    syncNow: syncNow,
    signOut: signOut,
    subscribe: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    onStatus: function (fn) {
      if (typeof fn === 'function') { statusListeners.push(fn); try { fn(status); } catch (e) {} }
    },
    getStatus: function () { return status; },
    mergeStates: mergeStates,
    normState: normState,
    blankState: blankState,
    uid: uid
  };
})();
