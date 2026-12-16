/* Car maintenance tracker (v2) — account app with a garage for any number of cars. */
(function () {
  'use strict';

  var DAY = 86400000;
  var NATIONAL_MONTH = 1125;
  var ADD_WINDOW = 50000;
  var NHTSA = 'https://vpic.nhtsa.dot.gov/api/vehicles/';
  var CarData = window.CarData;
  var CarSchedule = window.CarSchedule;

  var state = null;
  var ui = { car: '' };
  var deferredExternal = false;
  var flashTimer = null;

  var $ = function (id) { return document.getElementById(id); };

  function uid(prefix) { return CarData.uid(prefix); }
  function num(v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseISO(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtNum(n) { return (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('en-US'); }
  function fmtDate(iso) {
    if (!isDate(iso)) return '—';
    var d = parseISO(iso);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }
  function fmtMonthYear(iso) {
    if (!isDate(iso)) return '—';
    var d = parseISO(iso);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months[d.getMonth()] + ' ' + d.getFullYear();
  }
  function addMonths(iso, months) {
    var p = iso.split('-'), y = +p[0], m = +p[1] - 1, day = +p[2];
    var target = new Date(y, m + months, 1);
    var last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, last));
    return target.getFullYear() + '-' + pad(target.getMonth() + 1) + '-' + pad(target.getDate());
  }
  function daysBetween(aISO, bISO) { return Math.round((parseISO(bISO) - parseISO(aISO)) / DAY); }
  function money(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    return '$' + n.toLocaleString('en-US', {
      minimumFractionDigits: n % 1 ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  /* ---------- car labels ---------- */
  function vehicleName(c) {
    return [c.vehicle.year, c.vehicle.make, c.vehicle.model].filter(Boolean).join(' ');
  }
  function displayName(c) {
    return c.nickname || vehicleName(c) || 'Car';
  }
  function tabTitle(c) {
    return c.shortName || c.nickname || [c.vehicle.year, c.vehicle.model].filter(Boolean).join(' ') || 'Car';
  }
  function tabSub(c) {
    var bits = [];
    if (c.nickname || c.shortName) bits.push(vehicleName(c));
    else if (c.vehicle.trim) bits.push(c.vehicle.trim);
    else if (c.vehicle.engine) bits.push(c.vehicle.engine);
    bits.push(c.mileage ? fmtNum(c.mileage) + ' mi' : 'no mileage');
    return bits.filter(Boolean).join(' · ');
  }
  function subLine(c) {
    var v = c.vehicle, bits = [];
    if (c.nickname) bits.push(vehicleName(c));
    [v.engine, v.drive, v.trim].forEach(function (x) { if (x) bits.push(x); });
    if (v.vin) bits.push('VIN ' + v.vin);
    return bits.filter(Boolean).join(' · ');
  }
  function logSub(c) {
    var v = c.vehicle;
    return [v.engine, v.drive, v.trim].filter(Boolean).join(' · ');
  }

  function cur() { return state.cars[ui.car]; }
  function findJob(taskId, c) {
    c = c || cur();
    if (!c) return null;
    for (var i = 0; i < c.jobs.length; i++) if (c.jobs[i].id === taskId) return c.jobs[i];
    return null;
  }
  function touch(c) { c.updatedAt = Date.now(); }
  function commit() { CarData.commit(); }
  function markDeleted(kind, id) { CarData.markDeleted(kind, id); }

  function ensureCar() {
    var ids = Object.keys(state.cars);
    if (ui.car && state.cars[ui.car]) return;
    if (state.lastCar && state.cars[state.lastCar]) ui.car = state.lastCar;
    else ui.car = ids[0] || '';
    state.lastCar = ui.car;
  }

  /* ===================================================================== */
  /* Due calculation                                                        */
  /* ===================================================================== */

  function intervals(task, schedule) {
    var out = {
      miles: task.miles || 0,
      months: task.months || 0,
      firstMiles: task.firstMiles != null ? task.firstMiles : (task.miles || 0),
      firstMonths: task.firstMonths != null ? task.firstMonths : (task.months || 0)
    };
    if (schedule === 'severe') {
      if (task.sevMiles) { out.miles = task.sevMiles; if (!task.firstMiles) out.firstMiles = task.sevMiles; }
      if (task.sevMonths) { out.months = task.sevMonths; if (!task.firstMonths) out.firstMonths = task.sevMonths; }
    }
    return out;
  }

  function lastDone(c, taskId) {
    var best = null;
    c.history.forEach(function (h) {
      if (h.taskId !== taskId) return;
      if (!best || h.miles > best.miles || (h.miles === best.miles && h.date > best.date)) best = h;
    });
    return best;
  }

  function nextFromSchedule(first, repeat, from) {
    if (!repeat) return first;
    if (from < first) return first;
    var steps = Math.ceil((from - first + 1) / repeat);
    return first + steps * repeat;
  }

  function evaluate(task, carId) {
    var c = state.cars[carId || ui.car];
    if (!c) return { task: task, last: null, dueMiles: null, dueDate: null, noRecord: false, status: null };
    var iv = intervals(task, c.scheduleMode);
    var last = lastDone(c, task.id);
    var current = c.mileage;
    var base = c.baseline || { miles: current, date: c.mileageDate || todayISO() };
    var dueMiles = null, dueDate = null;

    if (task.once) {
      return { task: task, last: last, dueMiles: null, dueDate: null, noRecord: false, status: last ? null : 'duenow' };
    }

    if (last) {
      if (iv.miles) dueMiles = last.miles + iv.miles;
      if (iv.months) dueDate = addMonths(last.date, iv.months);
    } else {
      if (iv.miles || iv.firstMiles) {
        dueMiles = nextFromSchedule(iv.firstMiles || iv.miles, iv.miles || iv.firstMiles, base.miles);
      }
      if (iv.months || iv.firstMonths) dueDate = addMonths(base.date, iv.firstMonths || iv.months);
    }

    var today = todayISO();
    var days = dueDate ? daysBetween(today, dueDate) : null;
    var miLeft = dueMiles != null ? dueMiles - current : null;
    var status = null;

    if ((miLeft != null && miLeft < 0) || (days != null && days < 0)) status = 'overdue';
    else if ((miLeft != null && miLeft <= 1000) || (days != null && days <= 30)) status = 'duenow';
    else if ((miLeft != null && miLeft <= 10000) || (days != null && days <= 180)) status = 'upcoming';

    return { task: task, last: last, dueMiles: dueMiles, dueDate: dueDate, days: days, miLeft: miLeft,
      noRecord: !last, status: status };
  }

  function allItems() {
    var c = cur();
    if (!c) return [];
    return c.jobs.filter(function (t) { return !t.hidden; }).map(function (t) { return evaluate(t); });
  }
  function sortKey(x) {
    if (x.dueMiles != null) return x.dueMiles;
    if (x.days != null) return cur().mileage + x.days * 40;
    return 0;
  }

  function monthRate(c) {
    var log = odoSorted(c);
    if (log.length >= 2) {
      var days = daysBetween(log[0].date, log[log.length - 1].date);
      if (days >= 14) {
        var per = (log[log.length - 1].miles - log[0].miles) / days * 30.44;
        if (per > 0) return per;
      }
    }
    return NATIONAL_MONTH;
  }
  function projectMiles(item, c) {
    if (item.dueMiles != null) return item.dueMiles;
    if (item.days == null) return null;
    var est = c.mileage + Math.max(0, item.days) / 30.44 * monthRate(c);
    return Math.round(est / 100) * 100;
  }
  function addJobList() {
    var c = cur();
    return c.jobs
      .filter(function (t) { return !t.once && !t.hidden; })
      .map(function (t) { return evaluate(t); })
      .map(function (it) {
        var at = projectMiles(it, c);
        return { task: it.task, at: at, left: at == null ? null : at - c.mileage };
      })
      .filter(function (x) { return x.at != null; })
      .sort(function (a, b) { return a.at - b.at; });
  }

  function odoSorted(c) {
    return c.odo.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  /* ===================================================================== */
  /* Job-level cost and notes                                               */
  /* ===================================================================== */

  function getJobInfo(taskId) {
    var c = cur(), r = c && c.jobInfo ? c.jobInfo[taskId] : null;
    return r ? { cost: r.cost, notes: r.notes } : { cost: null, notes: '' };
  }
  function linkify(text) {
    var safe = esc(text || '');
    return safe.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/g, function (m) {
      var trail = '';
      while (/[.,;:!?)]$/.test(m)) { trail = m.slice(-1) + trail; m = m.slice(0, -1); }
      var url = /^www\./i.test(m) ? 'https://' + m : m;
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + m + '</a>' + trail;
    });
  }
  function jobInfoTags(taskId) {
    var info = getJobInfo(taskId), bits = [];
    if (typeof info.cost === 'number') bits.push('<span class="jobCostTag">Cost ' + esc(money(info.cost)) + '</span>');
    if (info.notes) {
      var first = info.notes.replace(/\s+/g, ' ').trim();
      var prev = first.length > 54 ? first.slice(0, 52) + '…' : first;
      bits.push('<span class="jobNoteTag">Note</span><span class="jobNotePrev">' + esc(prev) + '</span>');
    }
    return bits.length ? '<div class="jobInfoLine">' + bits.join('') + '</div>' : '';
  }

  /* ===================================================================== */
  /* Rendering                                                              */
  /* ===================================================================== */

  function renderSyncStatus(st) {
    st = st || CarData.getStatus();
    var e = $('syncStatus'), n = $('dataSyncNote');
    if (e) {
      e.textContent = st.text;
      e.classList.toggle('is-bad', st.kind === 'error' || st.kind === 'local');
    }
    if (n) n.textContent = st.kind === 'synced' ? 'Cloud sync is on.' : st.text;
  }

  function renderCarHead() {
    var ids = Object.keys(state.cars);
    var c = cur();
    var tagEl = $('carTag');
    if (!c) {
      $('carName').textContent = 'Your garage';
      $('carSub').textContent = 'No cars yet.';
      tagEl.hidden = true;
      $('carTabs').innerHTML = '';
      $('addCarBtn').hidden = true;
      return;
    }
    $('addCarBtn').hidden = false;
    $('carName').textContent = displayName(c);
    if (c.tag) { tagEl.textContent = c.tag; tagEl.hidden = false; }
    else { tagEl.textContent = ''; tagEl.hidden = true; }
    $('carSub').textContent = subLine(c);
    $('carTabs').innerHTML = ids.map(function (id) {
      var cd = state.cars[id], on = id === ui.car;
      return '<button type="button" data-car="' + esc(id) + '" aria-pressed="' + on + '">' +
        '<strong>' + esc(tabTitle(cd)) + '</strong>' +
        '<span>' + esc(tabSub(cd)) + '</span>' +
        '</button>';
    }).join('');
  }

  function renderMileage() {
    var c = cur();
    if (!c) return;
    if (document.activeElement !== $('mileageInput')) $('mileageInput').value = c.mileage || '';
    $('mileageBig').textContent = c.mileage ? fmtNum(c.mileage) : '0';
    $('mileageDate').value = isDate(c.mileageDate) ? c.mileageDate : todayISO();
    $('mileageRate').textContent = rateText(c);
  }

  function rateText(c) {
    var log = odoSorted(c);
    if (log.length < 2) return log.length ? 'One mileage logged' : 'No mileage logged yet';
    var first = log[0], last = log[log.length - 1];
    var days = daysBetween(first.date, last.date);
    if (days < 1) return 'Logged ' + log.length + ' times';
    var perMonth = (last.miles - first.miles) / days * 30.44;
    if (perMonth <= 0) return 'Logged ' + log.length + ' times';
    return '≈ ' + fmtNum(Math.round(perMonth)) + ' mi/month over ' + log.length + ' logs';
  }

  function renderSchedule() {
    var c = cur();
    if (!c) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-schedule]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-schedule') === c.scheduleMode));
    });
    var basis = c.jobSet === 'legacy'
      ? 'Severe values apply only to jobs that have them. Use Edit jobs & intervals to change any job.'
      : 'This starter list uses general intervals. It is not a factory schedule for your car. Check your owner’s manual. Changes you make are marked “Your choice”.';
    var extra = c.scheduleMode === 'severe' && c.jobSet === 'legacy' && c.severityNote ? ' ' + c.severityNote : '';
    $('scheduleNote').innerHTML = 'Severe means <b>mostly</b> short trips, towing, heavy loads or idling. ' +
      'If you only do it sometimes, keep Normal. ' + esc(basis + extra);
    $('sourceFoot').textContent = c.jobSet === 'legacy' && c.sourceNote
      ? c.sourceNote
      : 'Starter schedules are general examples, not factory recommendations. Check your owner’s manual for your car before service.';
  }

  function detailText(item) {
    var t = item.task, iv = intervals(t, cur().scheduleMode), bits = [];
    if (t.once) {
      bits.push('one-time item');
    } else {
      var every = [];
      if (iv.miles) every.push(fmtNum(iv.miles) + ' mi');
      if (iv.months) every.push(iv.months + ' mo');
      var line = every.length ? 'every ' + every.join(' or ') : '';
      if (t.firstMiles && t.firstMiles !== iv.miles) {
        line = 'first at ' + fmtNum(t.firstMiles) + ' mi' +
          (t.firstMonths ? ' / ' + t.firstMonths + ' mo' : '') + ', then ' + line;
      } else if (t.firstMonths && t.firstMonths !== iv.months && !t.firstMiles) {
        line = 'first at ' + t.firstMonths + ' mo, then ' + line;
      }
      bits.push(line || 'no interval');
      if (item.dueMiles != null) bits.push('next ' + fmtNum(item.dueMiles) + ' mi');
    }
    if (t.cost) bits.push(t.cost);
    return esc(bits.join(' · '));
  }

  function sideText(item) {
    var t = item.task, html = '';
    if (!t.once && item.miLeft != null) {
      html += '<span class="rowNum">' + fmtNum(Math.abs(item.miLeft)) + '</span>' +
        '<span class="rowUnit">' + (item.miLeft < 0 ? 'mi past' : 'mi to go') + '</span>';
    }
    if (item.dueDate) html += '<span class="rowDate">' + fmtMonthYear(item.dueDate) + '</span>';
    if (!html) html = '<span class="rowNum">—</span><span class="rowUnit">open</span>';
    return html;
  }

  function taskCard(item) {
    var t = item.task;
    var cls = 'row is-' + (item.status === 'duenow' ? 'due' : item.status);
    var labels = '';
    if (item.noRecord) labels += '<span class="tagLbl">No record</span>';
    if (t.warning) labels += '<span class="tagLbl">Not a published interval</span>';

    var note = t.note ? '<div class="rowNote">' + esc(t.note) + '</div>' : '';
    if (cur().scheduleMode === 'severe' && t.sevNote) {
      note += '<div class="rowNote">' + esc(t.sevNote) + '</div>';
    }

    return '<article class="' + cls + '">' +
      '<button type="button" class="tick" data-action="tick" data-task="' + esc(t.id) + '" ' +
        'aria-haspopup="dialog" aria-label="Log ' + esc(t.name) + ' as done">' +
        '<span class="box" aria-hidden="true"></span></button>' +
      '<button type="button" class="rowOpen" data-action="job-info" data-task="' + esc(t.id) + '" aria-haspopup="dialog">' +
        '<div class="rowMain">' +
          '<div class="rowName">' + esc(t.name) +
            (t.src ? '<span class="srcLbl">' + esc(t.src) + '</span>' : '') + labels +
          '</div>' +
          '<div class="rowDetail">' + detailText(item) + '</div>' +
          note +
          jobInfoTags(t.id) +
        '</div>' +
        '<div class="rowSide">' + sideText(item) + '</div>' +
      '</button>' +
    '</article>';
  }

  function renderChecklist() {
    var c = cur();
    if (!c) return;
    if (!c.jobs.some(function (t) { return !t.hidden; })) {
      $('checklist').innerHTML = '<div class="secHead"><h2 class="secLabel">Due now</h2><span class="badge">0</span></div>' +
        '<p class="rowEmpty">No jobs yet. Use Edit jobs &amp; intervals below to add a job or restore a hidden one.</p>';
      return;
    }
    var items = allItems().filter(function (x) { return x.status; });
    var due = items.filter(function (x) { return x.status === 'overdue' || x.status === 'duenow'; });
    var coming = items.filter(function (x) { return x.status === 'upcoming'; });
    function byKey(a, b) {
      function rank(x) { return x.status === 'overdue' ? 0 : x.status === 'upcoming' ? 2 : 1; }
      return rank(a) - rank(b) || sortKey(a) - sortKey(b);
    }
    due.sort(byKey);
    coming.sort(byKey);

    var html = '<div class="printHead"><strong>' + esc(vehicleName(c)) + '</strong> — ' + fmtNum(c.mileage) + ' mi — ' +
      (c.scheduleMode === 'severe' ? 'severe' : 'normal') + ' schedule — printed ' + fmtDate(todayISO()) + '</div>';

    html += '<div class="secHead"><h2 class="secLabel">Due now</h2><span class="badge">' + due.length + '</span></div>';
    html += due.length
      ? '<div class="rows">' + due.map(taskCard).join('') + '</div>'
      : '<p class="rowEmpty">' + (c.mileage ? 'Nothing due now.' : 'Type the mileage above and press Save.') + '</p>';

    html += '<div class="secHead"><h2 class="secLabel">Coming up</h2><span class="secCount">' + coming.length + '</span></div>';
    html += coming.length
      ? '<div class="rows">' + coming.map(taskCard).join('') + '</div>'
      : '<p class="rowEmpty">' + (c.mileage ? 'Nothing in the next 10,000 miles or 6 months.' : 'Enter your mileage to see what is due.') + '</p>';

    $('checklist').innerHTML = html;
  }

  function renderAddJob() {
    var sel = $('addJobSelect');
    if (!sel) return;
    var c = cur(), list = addJobList();
    var soon = list.filter(function (x) { return x.left <= ADD_WINDOW; });
    var later = list.filter(function (x) { return x.left > ADD_WINDOW; });

    function opt(x) {
      return '<option value="' + esc(x.task.id) + '">' +
        esc(x.task.name + ' — ' + fmtNum(x.at) + ' mi') + '</option>';
    }

    var html = '<option value="">Pick a job you did today…</option>';
    html += '<optgroup label="Next 50,000 miles">' +
      (soon.length ? soon.map(opt).join('') : '<option value="" disabled>None in this range</option>') +
      '</optgroup>';
    if (later.length) html += '<optgroup label="Further out">' + later.map(opt).join('') + '</optgroup>';
    sel.innerHTML = html;
    sel.value = '';
    $('addJobHint').textContent = !c.jobs.some(function (t) { return !t.once && !t.hidden; })
      ? 'Add a repeating job in Edit jobs & intervals first.'
      : c.mileage
        ? soon.length + (soon.length === 1 ? ' job' : ' jobs') +
          ' in the next 50,000 miles. Pick one to log it done today.'
        : 'Enter your mileage first. The list shows jobs due in the next 50,000 miles.';
  }

  function renderSpecs() {
    var c = cur();
    if (!c) return;
    var v = c.vehicle, rows = [];
    if (c.specs && c.specs.length) {
      rows = c.specs.slice();
    } else {
      [['Year', v.year], ['Make', v.make], ['Model', v.model], ['Trim', v.trim],
        ['Engine', v.engine], ['Drive', v.drive], ['Body', v.body], ['Nickname', c.nickname]]
        .forEach(function (s) { if (s[1]) rows.push(s); });
    }
    var html = rows.map(function (s) {
      var cls = /Vin|VIN|Tag|Nickname/.test(s[0]) ? ' class="mono"' : '';
      return '<div class="spec"><dt>' + esc(s[0]) + '</dt><dd' + cls + '>' + esc(s[1]) + '</dd></div>';
    }).join('');
    if (c.tag) html += '<div class="spec"><dt>Tag</dt><dd class="mono">' + esc(c.tag) + '</dd></div>';
    if (v.vin) {
      html += '<div class="spec" style="grid-column:1/-1"><dt>VIN</dt>' +
        '<dd><div class="vinRow"><span class="mono" id="vinText">' + esc(v.vin) + '</span>' +
        '<button type="button" class="copyBtn" data-action="copy-vin">Copy</button></div></dd></div>';
    }
    var actions = '<div class="specActions">' +
      '<button type="button" class="ghost" data-action="edit-car">Edit car details</button>' +
      '</div>';
    $('specsBody').innerHTML = '<dl class="specGrid">' + html + '</dl>' + actions;
  }

  function renderHistory() {
    var c = cur();
    if (!c) return;
    var h = c.history.slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : b.miles - a.miles;
    });
    $('histCount').textContent = h.length ? h.length + (h.length === 1 ? ' entry' : ' entries') : '';
    if (!h.length) {
      $('historyBody').innerHTML = '<div class="empty">No services logged yet. Tick a job above to start.</div>';
      return;
    }
    $('historyBody').innerHTML = h.map(function (e) {
      var t = findJob(e.taskId, c);
      var name = e.taskName || (t ? t.name : e.taskId);
      var cost = typeof e.cost === 'number' ? ' · parts ' + money(e.cost) : '';
      return '<div class="hist">' +
        '<div class="histMain">' +
          '<div class="histName">' + esc(name) + '</div>' +
          '<div class="histMeta">' + fmtDate(e.date) + ' · ' + fmtNum(e.miles) + ' mi' + cost + '</div>' +
          (e.notes ? '<div class="histNote">' + esc(e.notes) + '</div>' : '') +
        '</div>' +
        '<div class="histBtns">' +
          '<button type="button" class="iconBtn" data-action="edit-hist" data-id="' + esc(e.id) + '">Edit</button>' +
          '<button type="button" class="iconBtn del" data-action="del-hist" data-id="' + esc(e.id) + '" aria-label="Delete entry">✕</button>' +
        '</div></div>';
    }).join('');
  }

  function renderOdo() {
    var c = cur();
    if (!c) return;
    var log = odoSorted(c).reverse();
    if (!log.length) {
      $('odoBody').innerHTML = '<div class="empty">No mileage entries yet.</div>';
      return;
    }
    var asc = log.slice().reverse();
    $('odoBody').innerHTML = log.map(function (o) {
      var idx = asc.findIndex(function (x) { return x.id === o.id; });
      var prev = idx > 0 ? asc[idx - 1] : null;
      var diff = prev ? o.miles - prev.miles : null;
      return '<div class="odoRow">' +
        '<span class="odoDate">' + fmtDate(o.date) + '</span>' +
        '<span class="odoMiles">' + fmtNum(o.miles) + ' mi</span>' +
        '<span class="odoDiff">' + (diff != null && diff > 0 ? '+' + fmtNum(diff) : '') + '</span>' +
        '<button type="button" class="iconBtn del" data-action="del-odo" data-id="' + esc(o.id) + '" aria-label="Delete this mileage">✕</button>' +
      '</div>';
    }).join('') + '<p class="tiny">' + esc(rateText(c)) + '</p>';
  }

  function renderData() {
    var cars = Object.keys(state.cars).length, n = 0, parts = 0, jobs = 0;
    Object.keys(state.cars).forEach(function (id) {
      var c = state.cars[id];
      n += c.history.length;
      parts += c.parts.length;
      jobs += c.jobs.length;
    });
    $('dataStats').textContent = cars + (cars === 1 ? ' car' : ' cars') + ' · ' + n +
      (n === 1 ? ' service entry' : ' service entries') + ' · ' + jobs +
      (jobs === 1 ? ' job' : ' jobs') + ' · ' + parts + (parts === 1 ? ' part' : ' parts') + '.';
  }

  function renderAll() {
    if (!state) return;
    ensureCar();
    var ids = Object.keys(state.cars);
    var has = ids.length > 0;
    $('emptyGarage').hidden = has;
    $('carArea').hidden = !has;
    renderCarHead();
    renderSyncStatus();
    if (has) {
      renderMileage();
      renderSchedule();
      renderChecklist();
      renderAddJob();
      renderSpecs();
      renderHistory();
      renderOdo();
      renderData();
    }
    checkLegacy();
  }

  function flash(text) {
    var e = $('saveNote');
    if (!e) return;
    e.textContent = text;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { e.textContent = ''; }, 2200);
  }

  /* ===================================================================== */
  /* Mileage and odometer                                                   */
  /* ===================================================================== */

  function setMileage() {
    var c = cur();
    if (!c) return;
    var v = $('mileageInput').value.replace(/[^0-9]/g, '');
    if (v === '') { $('mileageInput').focus(); return; }
    var miles = num(v, 0);
    var date = isDate($('mileageDate').value) ? $('mileageDate').value : todayISO();
    c.mileage = miles;
    c.mileageDate = date;
    if (!c.baseline) c.baseline = { miles: miles, date: date };
    if (c.baseline.miles > miles) c.baseline = { miles: miles, date: date };
    var found = false;
    c.odo.forEach(function (o) {
      if (o.date === date) { o.miles = miles; o.updatedAt = Date.now(); found = true; }
    });
    if (!found) c.odo.push({ id: uid('odo'), date: date, miles: miles, updatedAt: Date.now() });
    touch(c);
    commit();
    $('mileageInput').blur();
    renderCarHead(); renderMileage(); renderChecklist(); renderOdo(); renderData();
    flash('Saved');
  }

  /* ===================================================================== */
  /* Service dialog                                                         */
  /* ===================================================================== */

  var logDlg = $('logDialog');
  var printDlg = $('logPrintDialog');
  var logMode = { kind: null, taskId: null, histId: null };

  function openLog(task) {
    logMode = { kind: 'new', taskId: task.id, histId: null };
    $('dlgTitle').textContent = 'Log service';
    $('dlgTask').textContent = task.name;
    $('dlgDate').value = todayISO();
    $('dlgMiles').value = cur().mileage || '';
    $('dlgCost').value = '';
    $('dlgNotes').value = '';
    $('dlgDelete').hidden = true;
    $('dlgSave').textContent = 'Save';
    logDlg.showModal();
    setTimeout(function () { $('dlgMiles').focus(); $('dlgMiles').select(); }, 60);
  }

  function openEdit(entry) {
    logMode = { kind: 'edit', taskId: entry.taskId, histId: entry.id };
    $('dlgTitle').textContent = 'Edit entry';
    $('dlgTask').textContent = entry.taskName || (findJob(entry.taskId) || {}).name || '';
    $('dlgDate').value = entry.date;
    $('dlgMiles').value = entry.miles;
    $('dlgCost').value = typeof entry.cost === 'number' ? entry.cost : '';
    $('dlgNotes').value = entry.notes || '';
    $('dlgDelete').hidden = false;
    $('dlgSave').textContent = 'Save change';
    logDlg.showModal();
  }

  function readLogForm() {
    var date = isDate($('dlgDate').value) ? $('dlgDate').value : todayISO();
    var miles = num($('dlgMiles').value, 0);
    var notes = $('dlgNotes').value.trim();
    var costRaw = $('dlgCost').value.trim(), cost = null;
    if (costRaw !== '') {
      var parsed = parseFloat(costRaw);
      if (isFinite(parsed) && parsed >= 0) cost = Math.round(parsed * 100) / 100;
    }
    return { date: date, miles: miles, notes: notes, cost: cost };
  }

  /* ===================================================================== */
  /* Printable maintenance log                                              */
  /* ===================================================================== */

  function openLogPrint() {
    var n = Object.keys(state.cars).length;
    $('printOneLabel').textContent = 'This car — ' + (vehicleName(cur()) || displayName(cur()));
    $('printAllLabel').textContent = n === 1 ? 'All cars (1 car)' : 'All ' + n + ' cars, one page each';
    var one = document.querySelector('input[name="which"][value="one"]');
    if (one) one.checked = true;
    $('printLog').innerHTML = '';
    printDlg.showModal();
  }

  function buildLog(ids) {
    var today = todayISO();
    return ids.map(function (id, idx) {
      var c = state.cars[id];
      if (!c) return '';
      var rows = c.history.slice().sort(function (a, b) {
        return a.date < b.date ? -1 : a.date > b.date ? 1 : a.miles - b.miles;
      });
      var total = 0;
      rows.forEach(function (e) { if (typeof e.cost === 'number') total += e.cost; });

      var body = rows.length ? rows.map(function (e) {
        var t = findJob(e.taskId, c);
        var name = e.taskName || (t ? t.name : e.taskId);
        return '<tr>' +
          '<td>' + fmtDate(e.date) + '</td>' +
          '<td>' + fmtNum(e.miles) + '</td>' +
          '<td>' + esc(name) + '</td>' +
          '<td>' + esc(e.notes || '') + '</td>' +
          '<td>' + (typeof e.cost === 'number' ? money(e.cost) : '') + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="5" class="c-none">No completed services recorded for this car.</td></tr>';

      var vin = c.vehicle.vin ? '<p class="log-vin">VIN ' + esc(c.vehicle.vin) + '</p>' : '';
      return '<section class="log-sheet"' + (idx ? ' style="break-before: page; page-break-before: always"' : '') + '>' +
        '<h1>' + esc(vehicleName(c) || displayName(c)) + '</h1>' +
        (logSub(c) ? '<p class="log-sub">' + esc(logSub(c)) + '</p>' : '') +
        vin +
        '<p class="log-meta">Printed ' + fmtDate(today) + ' · Current mileage ' + fmtNum(c.mileage) + ' mi</p>' +
        '<table class="log-table">' +
          '<thead><tr><th>Date</th><th>Mileage</th><th>Service</th><th>Notes</th><th>Parts</th></tr></thead>' +
          '<tbody>' + body + '</tbody>' +
        '</table>' +
        '<p class="log-total">' + rows.length + (rows.length === 1 ? ' entry' : ' entries') +
          ' · Recorded parts cost: ' + money(total) + '</p>' +
      '</section>';
    }).join('');
  }

  /* ===================================================================== */
  /* Job details dialog                                                     */
  /* ===================================================================== */

  var infoDlg = $('jobInfoDialog');
  var infoKey = null;

  function renderNotePreview() {
    var text = $('jiNotes').value.trim();
    var box = $('jiPreview');
    if (!text) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<span class="notePrevLbl">Shown like this</span>' + linkify(text).replace(/\n/g, '<br>');
  }

  function openJobInfo(task) {
    infoKey = task.id;
    var info = getJobInfo(infoKey);
    $('jiTitle').textContent = 'Job details';
    $('jiJob').textContent = task.name;
    $('jiCost').value = typeof info.cost === 'number' ? info.cost : '';
    $('jiNotes').value = info.notes || '';
    renderNotePreview();
    infoDlg.showModal();
  }

  /* ===================================================================== */
  /* Edit jobs dialog                                                       */
  /* ===================================================================== */

  var jobsDlg = $('jobsDialog');
  var jobEditDlg = $('jobEditDialog');
  var editingJobId = null;
  var editingIsNew = false;

  function intervalSummary(job) {
    if (job.once) return 'One-time item';
    var bits = [];
    if (job.miles) bits.push(fmtNum(job.miles) + ' mi');
    if (job.months) bits.push(job.months + ' mo');
    var text = bits.length ? 'Every ' + bits.join(' or ') : 'No interval';
    if (job.firstMiles || job.firstMonths) {
      var first = [];
      if (job.firstMiles) first.push(fmtNum(job.firstMiles) + ' mi');
      if (job.firstMonths) first.push(job.firstMonths + ' mo');
      text = 'First at ' + first.join(' / ') + ', then ' + text.replace(/^Every /, 'every ');
    }
    if (job.sevMiles || job.sevMonths) {
      var sev = [];
      if (job.sevMiles) sev.push(fmtNum(job.sevMiles) + ' mi');
      if (job.sevMonths) sev.push(job.sevMonths + ' mo');
      text += ' · Severe: ' + sev.join(' or ');
    }
    return text;
  }

  function renderJobsList() {
    var c = cur();
    if (!c) return;
    $('jobsIntro').textContent = c.jobSet === 'legacy'
      ? 'Your jobs came from the old tracker. Changes you save are marked “Your choice”. Hidden jobs stay in your history and can be restored.'
      : 'These are generic starter jobs, not a factory schedule for your car. Changes you save are marked “Your choice”. Hidden jobs stay in your history and can be restored.';
    function row(job) {
      var label = job.hidden ? 'Restore' : 'Hide';
      return '<div class="jobEditRow' + (job.hidden ? ' is-hidden' : '') + '">' +
        '<div class="jobEditMain">' +
          '<div class="jobEditName">' + esc(job.name) +
            (job.src ? '<span class="srcLbl">' + esc(job.src) + '</span>' : '') +
            (job.hidden ? '<span class="tagLbl">Hidden</span>' : '') +
          '</div>' +
          '<div class="rowDetail">' + esc(intervalSummary(job)) + '</div>' +
        '</div>' +
        '<div class="jobEditBtns">' +
          '<button type="button" class="iconBtn" data-action="job-edit" data-job="' + esc(job.id) + '">Edit</button>' +
          '<button type="button" class="iconBtn" data-action="job-toggle-hide" data-job="' + esc(job.id) + '">' + label + '</button>' +
        '</div>' +
      '</div>';
    }
    var visible = c.jobs.filter(function (j) { return !j.hidden; });
    var hidden = c.jobs.filter(function (j) { return j.hidden; });
    var html = visible.length ? visible.map(row).join('') : '<p class="rowEmpty">No visible jobs. Add one below.</p>';
    if (hidden.length) {
      html += '<p class="jobsSub">Hidden jobs</p>' + hidden.map(row).join('');
    }
    $('jobsList').innerHTML = html;
  }

  function showJobError(text) {
    var e = $('jeError');
    e.textContent = text || '';
    e.hidden = !text;
  }

  function syncOnceFields() {
    $('jeIntervals').hidden = $('jeOnce').checked;
  }

  function openJobEdit(job) {
    editingIsNew = !job;
    editingJobId = job ? job.id : null;
    showJobError('');
    $('jeTitle').textContent = job ? 'Edit job' : 'Add a job';
    $('jeJob').textContent = job ? job.name : 'New jobs are marked “Your choice”.';
    $('jeName').value = job ? job.name : '';
    $('jeOnce').checked = job ? !!job.once : false;
    $('jeMiles').value = job && job.miles ? job.miles : '';
    $('jeMonths').value = job && job.months ? job.months : '';
    $('jeFirstMiles').value = job && job.firstMiles ? job.firstMiles : '';
    $('jeFirstMonths').value = job && job.firstMonths ? job.firstMonths : '';
    $('jeSevMiles').value = job && job.sevMiles ? job.sevMiles : '';
    $('jeSevMonths').value = job && job.sevMonths ? job.sevMonths : '';
    $('jeNote').value = job ? job.note : '';
    $('jeCost').value = job ? job.cost : '';
    $('jeReset').hidden = !(job && job.starterId);
    $('jeSave').textContent = job ? 'Save job' : 'Add job';
    syncOnceFields();
    jobEditDlg.showModal();
    setTimeout(function () { $('jeName').focus(); }, 60);
  }

  function intBox(id) {
    var raw = $(id).value.trim();
    if (raw === '') return 0;
    var n = Number(raw);
    if (!isFinite(n) || n < 0 || Math.floor(n) !== n) return null;
    return n;
  }

  function sameAsStarter(job, st) {
    return job.name === st.name &&
      (job.miles || 0) === (st.miles || 0) && (job.months || 0) === (st.months || 0) &&
      (job.firstMiles || 0) === (st.firstMiles || 0) && (job.firstMonths || 0) === (st.firstMonths || 0) &&
      (job.sevMiles || 0) === (st.sevMiles || 0) && (job.sevMonths || 0) === (st.sevMonths || 0) &&
      !!job.once === !!st.once && (job.note || '') === (st.note || '') &&
      (job.cost || '') === (st.cost || '') && (job.sevNote || '') === (st.sevNote || '');
  }

  function saveJobForm(e) {
    e.preventDefault();
    var c = cur();
    if (!c) return;
    var name = $('jeName').value.trim();
    if (!name) { showJobError('Type a job name.'); $('jeName').focus(); return; }
    var once = $('jeOnce').checked;
    var miles = intBox('jeMiles'), months = intBox('jeMonths');
    var firstMiles = intBox('jeFirstMiles'), firstMonths = intBox('jeFirstMonths');
    var sevMiles = intBox('jeSevMiles'), sevMonths = intBox('jeSevMonths');
    if (miles === null || months === null || firstMiles === null || firstMonths === null ||
        sevMiles === null || sevMonths === null) {
      showJobError('Intervals must be whole numbers, 0 or more.');
      return;
    }
    if (once) { miles = months = firstMiles = firstMonths = sevMiles = sevMonths = 0; }
    if (!once && !miles && !months) {
      showJobError('Add miles, months, or both for a repeating job. Or tick One-time item.');
      return;
    }
    var note = $('jeNote').value.trim();
    var cost = $('jeCost').value.trim();
    var now = Date.now();

    if (!editingIsNew && editingJobId) {
      var job = findJob(editingJobId, c);
      if (!job) { showJobError('That job is no longer here.'); return; }
      job.name = name;
      job.once = once;
      job.miles = miles; job.months = months;
      job.firstMiles = firstMiles; job.firstMonths = firstMonths;
      job.sevMiles = sevMiles; job.sevMonths = sevMonths;
      job.note = note; job.cost = cost;
      var st = job.starterId ? CarSchedule.byStarter(job.starterId) : null;
      if (st && sameAsStarter(job, st)) {
        job.src = 'Starter guide';
        job.custom = false;
      } else {
        job.src = 'Your choice';
        job.custom = true;
        if (!job.legacy) job.warning = false;
      }
      job.updatedAt = now;
    } else {
      c.jobs.push({
        id: uid('job'), name: name, src: 'Your choice',
        miles: miles, months: months, firstMiles: firstMiles, firstMonths: firstMonths,
        sevMiles: sevMiles, sevMonths: sevMonths,
        once: once, warning: false, note: note, sevNote: '', cost: cost,
        hidden: false, custom: true, legacy: false, starterId: '', updatedAt: now
      });
    }
    touch(c);
    commit();
    jobEditDlg.close();
    renderJobsList();
    renderAll();
    flash(editingIsNew ? 'Job added' : 'Job saved');
  }

  function resetJobToStarter() {
    if (!editingJobId) return;
    var c = cur(), job = findJob(editingJobId, c);
    if (!job || !job.starterId) return;
    var st = CarSchedule.byStarter(job.starterId);
    if (!st) return;
    if (!confirm('Reset this job to the starter values? Your history for it stays.')) return;
    ['name', 'miles', 'months', 'firstMiles', 'firstMonths', 'sevMiles', 'sevMonths', 'note', 'cost'].forEach(function (k) {
      job[k] = k === 'miles' || k === 'months' || k === 'firstMiles' || k === 'firstMonths' || k === 'sevMiles' || k === 'sevMonths'
        ? (st[k] || 0) : (st[k] || '');
    });
    job.once = !!st.once;
    job.sevNote = '';
    job.src = 'Starter guide';
    job.custom = false;
    job.warning = false;
    job.hidden = false;
    job.updatedAt = Date.now();
    touch(c);
    commit();
    jobEditDlg.close();
    renderJobsList();
    renderAll();
    flash('Job reset');
  }

  function toggleJobHidden(jobId) {
    var c = cur(), job = findJob(jobId, c);
    if (!job) return;
    job.hidden = !job.hidden;
    job.updatedAt = Date.now();
    touch(c);
    commit();
    renderJobsList();
    renderAll();
    flash(job.hidden ? 'Job hidden' : 'Job restored');
  }

  /* ===================================================================== */
  /* Car dialog: pick list, VIN decode, edit                               */
  /* ===================================================================== */

  var carDlg = $('carDialog');
  var carEditId = null;
  var carAddMode = 'pick';
  var carPickManual = false;
  var carVinBody = '';
  var nhtsaMakes = [];
  var makesPromise = null;
  var modelQuery = '';

  var MAKE_KEEP = {
    'BMW': 'BMW', 'GMC': 'GMC', 'MINI': 'MINI', 'KIA': 'Kia', 'FIAT': 'Fiat', 'BYD': 'BYD',
    'MG': 'MG', 'RAM': 'RAM', 'UD': 'UD', 'MERCEDES-BENZ': 'Mercedes-Benz', 'BYD AUTO': 'BYD'
  };
  function prettyMake(raw) {
    var key = String(raw || '').toUpperCase();
    if (MAKE_KEEP[key]) return MAKE_KEEP[key];
    return String(raw || '').toLowerCase().split(/([ -])/).map(function (part) {
      if (part === ' ' || part === '-') return part;
      return part ? part.charAt(0).toUpperCase() + part.slice(1) : part;
    }).join('');
  }
  function uniqueSorted(list) {
    var seen = {}, out = [];
    list.forEach(function (x) {
      var k = String(x || '').trim();
      if (!k || seen[k.toLowerCase()]) return;
      seen[k.toLowerCase()] = 1;
      out.push(k);
    });
    return out;
  }

  function setupCarDialog() {
    var top = new Date().getFullYear() + 1;
    var html = '<option value="">Choose year</option>';
    for (var y = top; y >= 1980; y--) html += '<option value="' + y + '">' + y + '</option>';
    $('carYear').innerHTML = html;
    $('carMake').innerHTML = '<option value="">Loading makes…</option>';
    $('carModel').innerHTML = '<option value="">Choose year and make first</option>';
  }

  function loadMakes() {
    if (nhtsaMakes.length) return Promise.resolve(nhtsaMakes);
    if (makesPromise) return makesPromise;
    var cached = null;
    try {
      var raw = localStorage.getItem('carV2.nhtsaMakes');
      if (raw) {
        var box = JSON.parse(raw);
        if (box && Array.isArray(box.list) && box.list.length && Date.now() - box.at < 7 * DAY) cached = box.list;
      }
    } catch (e) { cached = null; }

    function apply(list) {
      nhtsaMakes = uniqueSorted(list).sort(function (a, b) {
        return prettyMake(a).localeCompare(prettyMake(b));
      });
      $('carMake').innerHTML = '<option value="">Choose make</option>' + nhtsaMakes.map(function (m) {
        return '<option value="' + esc(m) + '">' + esc(prettyMake(m)) + '</option>';
      }).join('');
      $('carPickNote').textContent = 'Year, make and model choices come from the free NHTSA list for US vehicles.';
      updatePickVisibility();
    }

    if (cached) { apply(cached); return Promise.resolve(nhtsaMakes); }

    $('carMake').innerHTML = '<option value="">Loading makes…</option>';
    makesPromise = fetch(NHTSA + 'GetMakesForVehicleType/car?format=json')
      .then(function (r) { if (!r.ok) throw new Error('NHTSA ' + r.status); return r.json(); })
      .then(function (d) {
        var list = (d && d.Results ? d.Results : []).map(function (x) { return x.MakeName; }).filter(Boolean);
        if (!list.length) throw new Error('no makes');
        try { localStorage.setItem('carV2.nhtsaMakes', JSON.stringify({ at: Date.now(), list: list })); } catch (e) {}
        apply(list);
        return nhtsaMakes;
      })
      .catch(function () {
        nhtsaMakes = [];
        carPickManual = true;
        $('carPickNote').textContent = 'The NHTSA make list did not load. Type the make and model instead.';
        updatePickVisibility();
        return [];
      })
      .then(function (list) { makesPromise = null; return list; });
    return makesPromise;
  }

  function updatePickVisibility() {
    $('carMakeWrap').hidden = carPickManual;
    $('carModelWrap').hidden = carPickManual;
    $('carManualPick').hidden = !carPickManual;
    var other = !carPickManual && $('carModel').value === '__other__';
    $('carModelOtherWrap').hidden = !other;
    var btn = $('carTypeInstead');
    if (!nhtsaMakes.length) {
      btn.hidden = true;
    } else {
      btn.hidden = false;
      btn.textContent = carPickManual ? 'Use the NHTSA list instead' : 'Can’t find it? Type the make and model';
    }
  }

  function loadModels() {
    if (carPickManual) { updatePickVisibility(); return; }
    var year = $('carYear').value, make = $('carMake').value;
    if (!year || !make) {
      $('carModel').innerHTML = '<option value="">Choose year and make first</option>';
      updatePickVisibility();
      return;
    }
    var q = year + '|' + make;
    modelQuery = q;
    $('carModel').innerHTML = '<option value="">Loading models…</option>';
    $('carPickNote').textContent = 'Loading models from NHTSA…';
    fetch(NHTSA + 'GetModelsForMakeYear/make/' + encodeURIComponent(make) + '/modelyear/' + encodeURIComponent(year) + '?format=json')
      .then(function (r) { if (!r.ok) throw new Error('NHTSA ' + r.status); return r.json(); })
      .then(function (d) {
        if (q !== modelQuery) return;
        var models = uniqueSorted((d && d.Results ? d.Results : []).map(function (x) { return x.Model_Name; })).sort(function (a, b) { return a.localeCompare(b); });
        if (!models.length) {
          $('carModel').innerHTML = '<option value="__other__">No models found — type one</option>';
          $('carPickNote').textContent = 'No model list came back for that year and make. Type the model.';
        } else {
          $('carModel').innerHTML = '<option value="">Choose model</option>' + models.map(function (m) {
            return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
          }).join('') + '<option value="__other__">Other / type it</option>';
          $('carPickNote').textContent = 'Year, make and model choices come from the free NHTSA list for US vehicles.';
        }
        updatePickVisibility();
      })
      .catch(function () {
        if (q !== modelQuery) return;
        $('carModel').innerHTML = '<option value="__other__">Could not load models — type one</option>';
        $('carPickNote').textContent = 'Could not load the NHTSA model list. Type the model instead.';
        updatePickVisibility();
      });
  }

  function setCarMode(mode) {
    carAddMode = mode === 'vin' ? 'vin' : 'pick';
    Array.prototype.forEach.call($('carModeTabs').querySelectorAll('[data-carmode]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-carmode') === carAddMode));
    });
    $('carModePicker').hidden = carAddMode !== 'pick';
    $('carModeVin').hidden = carAddMode !== 'vin';
    showCarError('');
    if (carAddMode === 'pick') { loadMakes(); updatePickVisibility(); }
  }

  function showCarError(text) {
    var e = $('carError');
    e.textContent = text || '';
    e.hidden = !text;
  }
  function showVinError(text) {
    var e = $('carVinError');
    e.textContent = text || '';
    e.hidden = !text;
  }

  function normalizeDrive(text) {
    var d = String(text || '').trim();
    if (!d) return '';
    var up = d.toUpperCase();
    if (up.indexOf('FWD') !== -1 || up.indexOf('FRONT') !== -1) return 'FWD';
    if (up.indexOf('RWD') !== -1 || up.indexOf('REAR') !== -1) return 'RWD';
    if (up.indexOf('AWD') !== -1 || up.indexOf('ALL-WHEEL') !== -1 || up.indexOf('ALL WHEEL') !== -1) return 'AWD';
    if (up.indexOf('4WD') !== -1 || up.indexOf('4-WHEEL') !== -1 || up.indexOf('4 WHEEL') !== -1 || up.indexOf('FOUR-WHEEL') !== -1) return '4WD';
    return d;
  }

  function formatEngine(r) {
    var disp = String(r.DisplacementL || '').trim();
    var cyl = String(r.EngineCylinders || '').trim();
    var fuel = String(r.FuelTypePrimary || '').trim();
    if (disp && isFinite(parseFloat(disp))) {
      var liters = parseFloat(disp).toFixed(1);
      return liters + 'L' + (cyl ? ' ' + cyl + '-cyl' : '');
    }
    if (/electric/i.test(fuel)) return 'Electric';
    return String(r.EngineModel || '').trim();
  }

  function fillVinResult(r, vin) {
    $('carVinYear').value = String(r.ModelYear || '').trim();
    $('carVinMake').value = prettyMake(r.Make || '');
    $('carVinModel').value = String(r.Model || '').trim();
    $('carVinTrim').value = String(r.Trim || r.Series || '').trim();
    $('carVinEngine').value = formatEngine(r);
    $('carVinDrive').value = normalizeDrive(r.DriveType);
    carVinBody = String(r.BodyClass || '').trim();
    $('carVinResults').hidden = false;
    var code = String(r.ErrorCode || '');
    var missing = !r.Make || !r.Model || !r.ModelYear;
    var note = missing
      ? 'NHTSA could not decode this VIN. Check the VIN, or switch to Pick details.'
      : 'Decoded. Check these details and fix anything that is blank or wrong.' +
        (code && code !== '0' ? ' NHTSA reported a VIN check-digit warning.' : '');
    $('carVinResultNote').textContent = note;
    showVinError('');
  }

  function decodeVin() {
    var vin = $('carVinInput').value.trim().toUpperCase();
    $('carVinInput').value = vin;
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      showVinError('Type a 17-character VIN. It cannot contain I, O or Q.');
      return;
    }
    showVinError('');
    var btn = $('carVinDecode');
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = 'Decoding…';
    fetch(NHTSA + 'DecodeVinValues/' + encodeURIComponent(vin) + '?format=json')
      .then(function (r) { if (!r.ok) throw new Error('NHTSA ' + r.status); return r.json(); })
      .then(function (d) {
        var row = d && d.Results && d.Results[0];
        if (!row) throw new Error('No result');
        fillVinResult(row, vin);
      })
      .catch(function () {
        showVinError('Could not reach NHTSA. Check your connection, or switch to Pick details.');
      })
      .then(function () { btn.disabled = false; btn.textContent = old; });
  }

  function resetCarFields() {
    $('carYear').value = '';
    $('carMake').value = '';
    $('carMakeText').value = '';
    $('carModel').innerHTML = '<option value="">Choose year and make first</option>';
    $('carModelText').value = '';
    $('carModelOther').value = '';
    $('carTrim').value = '';
    $('carEngine').value = '';
    $('carDrive').value = '';
    $('carNickname').value = '';
    $('carVinInput').value = '';
    $('carVinYear').value = '';
    $('carVinMake').value = '';
    $('carVinModel').value = '';
    $('carVinTrim').value = '';
    $('carVinEngine').value = '';
    $('carVinDrive').value = '';
    $('carVinResultNote').textContent = '';
    $('carVinResults').hidden = true;
    carVinBody = '';
    showVinError('');
    showCarError('');
    carPickManual = false;
    modelQuery = '';
  }

  function openCarAdd() {
    carEditId = null;
    resetCarFields();
    $('carDlgTitle').textContent = 'Add a car';
    $('carDlgHint').textContent = 'US vehicles only. Pick the year, make and model, or decode a VIN.';
    $('carModeTabs').hidden = false;
    $('carEditFields').hidden = true;
    $('carDelete').hidden = true;
    $('carSave').textContent = 'Add car';
    $('carPickNote').textContent = 'Year, make and model choices come from the free NHTSA list for US vehicles.';
    if (nhtsaMakes.length) {
      $('carMake').innerHTML = '<option value="">Choose make</option>' + nhtsaMakes.map(function (m) {
        return '<option value="' + esc(m) + '">' + esc(prettyMake(m)) + '</option>';
      }).join('');
    } else {
      $('carMake').innerHTML = '<option value="">Loading makes…</option>';
    }
    setCarMode('pick');
    if (!nhtsaMakes.length) loadMakes();
    carDlg.showModal();
  }

  function openCarEdit(id) {
    var c = state.cars[id];
    if (!c) return;
    carEditId = id;
    resetCarFields();
    $('carDlgTitle').textContent = 'Edit car';
    $('carDlgHint').textContent = 'Update the details for this car. Its history and notes stay.';
    $('carModeTabs').hidden = true;
    $('carModePicker').hidden = true;
    $('carModeVin').hidden = true;
    $('carEditFields').hidden = false;
    $('carDelete').hidden = false;
    $('carSave').textContent = 'Save car';
    $('carEditYear').value = c.vehicle.year || '';
    $('carEditMake').value = c.vehicle.make || '';
    $('carEditModel').value = c.vehicle.model || '';
    $('carEditTrim').value = c.vehicle.trim || '';
    $('carEditEngine').value = c.vehicle.engine || '';
    $('carEditDrive').value = c.vehicle.drive || '';
    $('carEditVin').value = c.vehicle.vin || '';
    $('carNickname').value = c.nickname || '';
    carDlg.showModal();
  }

  function readVehicleFields(prefix) {
    return {
      year: $(prefix + 'Year').value.trim(),
      make: $(prefix + 'Make').value.trim(),
      model: $(prefix + 'Model').value.trim(),
      trim: $(prefix + 'Trim').value.trim(),
      engine: $(prefix + 'Engine').value.trim(),
      drive: $(prefix + 'Drive').value.trim()
    };
  }

  function validYear(y) {
    return /^\d{4}$/.test(y) && +y >= 1900 && +y <= 2100;
  }
  function validVin(vin) { return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin); }

  function submitCarForm(e) {
    e.preventDefault();
    showCarError('');
    var nickname = $('carNickname').value.trim();
    var now = Date.now();

    if (carEditId) {
      var c = state.cars[carEditId];
      if (!c) { showCarError('That car is no longer here.'); return; }
      var v = readVehicleFields('carEdit');
      var vin = $('carEditVin').value.trim().toUpperCase();
      if (!validYear(v.year)) { showCarError('Type a four-digit year.'); return; }
      if (!v.make || !v.model) { showCarError('Make and model are required.'); return; }
      if (vin && !validVin(vin)) { showCarError('A VIN must have 17 characters and cannot contain I, O or Q.'); return; }
      c.vehicle.year = v.year;
      c.vehicle.make = v.make;
      c.vehicle.model = v.model;
      c.vehicle.trim = v.trim;
      c.vehicle.engine = v.engine;
      c.vehicle.drive = v.drive;
      c.vehicle.vin = vin;
      c.nickname = nickname;
      touch(c);
      commit();
      carDlg.close();
      renderAll();
      flash('Car saved');
      return;
    }

    var vehicle, vinVal = '';
    if (carAddMode === 'pick') {
      var year = $('carYear').value;
      var make, model;
      if (carPickManual) {
        make = $('carMakeText').value.trim();
        model = $('carModelText').value.trim();
      } else {
        make = $('carMake').value.trim();
        var pickedModel = $('carModel').value;
        model = pickedModel === '__other__' ? $('carModelOther').value.trim() : pickedModel.trim();
      }
      if (!validYear(year)) { showCarError('Choose a year.'); return; }
      if (!make) { showCarError('Choose a make or type it in.'); return; }
      if (!model) { showCarError('Choose a model or type it in.'); return; }
      vehicle = {
        year: year, make: make, model: model,
        trim: $('carTrim').value.trim(), engine: $('carEngine').value.trim(),
        drive: $('carDrive').value.trim(), body: '', vin: '', source: 'pick'
      };
    } else {
      if ($('carVinResults').hidden) { showCarError('Decode the VIN first, or switch to Pick details.'); return; }
      vinVal = $('carVinInput').value.trim().toUpperCase();
      if (!validVin(vinVal)) { showCarError('Type a valid 17-character VIN.'); return; }
      vehicle = readVehicleFields('carVin');
      vehicle.body = carVinBody;
      vehicle.vin = vinVal;
      vehicle.source = 'vin';
      if (!validYear(vehicle.year)) { showCarError('Check the model year. Type a four-digit year.'); return; }
      if (!vehicle.make || !vehicle.model) { showCarError('Check the make and model. Both are required.'); return; }
    }

    var id = uid('car');
    var car = {
      id: id, created: todayISO(), nickname: nickname, shortName: '',
      vehicle: vehicle, tag: '', specs: [],
      scheduleMode: 'normal', jobSet: 'starter', sourceNote: '', partsSource: '', severityNote: '',
      mileage: 0, mileageDate: todayISO(), baseline: null,
      history: [], odo: [], jobs: CarSchedule.fresh(), jobInfo: {}, parts: [],
      updatedAt: now
    };
    state.cars[id] = car;
    ui.car = id;
    state.lastCar = id;
    commit();
    carDlg.close();
    renderAll();
    flash('Car added');
  }

  function removeCurrentCar() {
    if (!carEditId) return;
    var c = state.cars[carEditId];
    if (!c) return;
    var n = c.history.length;
    if (!confirm('Remove ' + displayName(c) + ' and its ' + n + ' service ' + (n === 1 ? 'entry' : 'entries') + ' from your account? This cannot be undone.')) return;
    CarData.markDeleted('c', carEditId);
    delete state.cars[carEditId];
    state.lastCar = '';
    ensureCar();
    commit();
    carDlg.close();
    renderAll();
    flash('Car removed');
  }

  /* ===================================================================== */
  /* Import old tracker data                                                */
  /* ===================================================================== */

  function readOldState() {
    try {
      var raw = localStorage.getItem('carMaintenance.v1');
      if (!raw) return null;
      var d = JSON.parse(raw);
      return d && typeof d === 'object' && d.cars ? d : null;
    } catch (e) { return null; }
  }

  var legacyConverted = null;

  function checkLegacy() {
    var box = $('legacyCard');
    if (!box) return;
    var old = readOldState();
    var sum = old && window.CarLegacy ? window.CarLegacy.summary(old) : null;
    if (!sum || state.cars.tundra || state.cars.odyssey) {
      box.hidden = true;
      legacyConverted = null;
      return;
    }
    legacyConverted = window.CarLegacy.convert(old, window.CarLegacy.readVault());
    if (!legacyConverted) { box.hidden = true; return; }
    var vault = window.CarLegacy.readVault();
    var hasVin = !!(vault && vault.tundra && vault.tundra.vin);
    var text = 'This browser still has the old tracker data: ' + sum.cars + ' cars, ' + sum.entries +
      ' service entries and ' + sum.parts + ' parts. Import it into this account. The old pages stay as they are.';
    text += hasVin
      ? ' VINs and tags will come from the unlocked old page.'
      : ' Tip: open and unlock the old page in this tab first to include the old VINs and tags.';
    $('legacyText').textContent = text;
    box.hidden = false;
  }

  function importLegacy() {
    if (!legacyConverted) {
      var old = readOldState();
      legacyConverted = window.CarLegacy.convert(old, window.CarLegacy.readVault());
    }
    if (!legacyConverted) { alert('The old tracker data could not be read.'); return; }
    if (state.cars.tundra || state.cars.odyssey) {
      alert('The old cars are already in this account.');
      $('legacyCard').hidden = true;
      return;
    }
    var count = 0;
    Object.keys(legacyConverted.cars).forEach(function (id) { count += legacyConverted.cars[id].history.length; });
    if (!confirm('Import the old Tundra and Odyssey with ' + count + ' service entries, notes and parts into this account?')) return;
    state = CarData.importAdd(legacyConverted);
    ui.car = state.cars.tundra ? 'tundra' : (state.cars.odyssey ? 'odyssey' : ui.car);
    state.lastCar = ui.car;
    CarData.saveUi();
    legacyConverted = null;
    renderAll();
    flash('Old cars imported');
  }

  /* ===================================================================== */
  /* Export / import backup                                                 */
  /* ===================================================================== */

  function countHistory(doc) {
    var n = 0;
    Object.keys(doc.cars || {}).forEach(function (id) {
      if (doc.cars[id] && Array.isArray(doc.cars[id].history)) n += doc.cars[id].history.length;
    });
    return n;
  }

  function exportBackup() {
    var blob = new Blob([JSON.stringify(CarData.getState(), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'car-maintenance-' + todayISO() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    flash('Exported');
  }

  function importBackupFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); }
      catch (err) { alert('That file is not valid JSON.'); return; }
      if (!data || typeof data !== 'object' || !data.cars || typeof data.cars !== 'object') {
        alert('That file is not a car maintenance backup.'); return;
      }
      if (data.version === 2) {
        var norm = CarData.normState(data);
        var cars = Object.keys(norm.cars).length, entries = countHistory(norm);
        if (!confirm('Import ' + cars + ' cars and ' + entries + ' service entries? This replaces the cars, jobs and history in this account with the backup.')) return;
        state = CarData.importReplace(norm);
        ui.car = '';
        ensureCar();
        renderAll();
        flash('Imported');
        return;
      }
      if (data.cars.tundra || data.cars.odyssey) {
        var converted = window.CarLegacy.convert(data, window.CarLegacy.readVault() || {});
        if (!converted) { alert('That old backup could not be read.'); return; }
        var n = countHistory(converted);
        if (!confirm('This is an old backup. Add the old Tundra and Odyssey with ' + n + ' service entries to this account?')) return;
        state = CarData.importAdd(converted);
        ui.car = '';
        ensureCar();
        renderAll();
        flash('Old backup added');
        return;
      }
      alert('That file is not a car maintenance backup.');
    };
    reader.readAsText(file);
  }

  /* ===================================================================== */
  /* Events                                                                 */
  /* ===================================================================== */

  function flushDeferred() {
    if (!deferredExternal || document.querySelector('dialog[open]')) return;
    deferredExternal = false;
    state = CarData.getState();
    if (!state) return;
    ui.car = state.cars[ui.car] ? ui.car : '';
    ensureCar();
    renderAll();
  }

  function onExternal() {
    if (document.querySelector('dialog[open]')) { deferredExternal = true; return; }
    state = CarData.getState();
    ensureCar();
    renderAll();
  }

  function bindEvents() {
    document.addEventListener('click', function (e) {
      var cm = e.target.closest('[data-carmode]');
      if (cm) { setCarMode(cm.getAttribute('data-carmode')); return; }

      var el = e.target.closest('[data-car],[data-action],[data-schedule]');
      if (!el) return;

      if (el.hasAttribute('data-car')) {
        var nextId = el.getAttribute('data-car');
        if (!state.cars[nextId]) return;
        ui.car = nextId;
        state.lastCar = nextId;
        CarData.saveUi();
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (el.hasAttribute('data-schedule')) {
        var c = cur();
        if (!c) return;
        c.scheduleMode = el.getAttribute('data-schedule') === 'severe' ? 'severe' : 'normal';
        touch(c);
        commit();
        renderSchedule();
        renderChecklist();
        return;
      }

      var action = el.getAttribute('data-action');
      if (action === 'tick') {
        var t = findJob(el.getAttribute('data-task'));
        if (t) openLog(t);
      } else if (action === 'job-info') {
        var tInfo = findJob(el.getAttribute('data-task'));
        if (tInfo) openJobInfo(tInfo);
      } else if (action === 'print-log') {
        openLogPrint();
      } else if (action === 'edit-hist') {
        var id = el.getAttribute('data-id');
        var entry = cur().history.filter(function (h) { return h.id === id; })[0];
        if (entry) openEdit(entry);
      } else if (action === 'del-hist') {
        var id2 = el.getAttribute('data-id');
        if (!confirm('Delete this service entry?')) return;
        markDeleted('h', id2);
        cur().history = cur().history.filter(function (h) { return h.id !== id2; });
        touch(cur());
        commit();
        renderAll();
        flash('Entry deleted');
      } else if (action === 'del-odo') {
        var odoId = el.getAttribute('data-id');
        markDeleted('o', odoId);
        cur().odo = cur().odo.filter(function (o) { return o.id !== odoId; });
        touch(cur());
        commit();
        renderOdo();
        renderMileage();
        renderChecklist();
      } else if (action === 'print') {
        window.print();
      } else if (action === 'copy-vin') {
        var vin = cur().vehicle.vin;
        if (!vin) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(vin).then(function () { flash('VIN copied'); }, function () { flash(vin); });
        } else { flash(vin); }
      } else if (action === 'customize-jobs') {
        if (!cur()) return;
        renderJobsList();
        jobsDlg.showModal();
      } else if (action === 'jobs-close') {
        jobsDlg.close();
      } else if (action === 'job-add') {
        openJobEdit(null);
      } else if (action === 'job-edit') {
        var jobId = el.getAttribute('data-job');
        var job = findJob(jobId);
        if (job) openJobEdit(job);
      } else if (action === 'job-toggle-hide') {
        toggleJobHidden(el.getAttribute('data-job'));
      } else if (action === 'add-car') {
        openCarAdd();
      } else if (action === 'edit-car') {
        openCarEdit(ui.car);
      } else if (action === 'sign-out') {
        CarData.signOut();
      }
    });

    $('addJobSelect').addEventListener('change', function () {
      var id = this.value;
      this.value = '';
      if (!id) return;
      var t = findJob(id);
      if (t && !t.hidden) openLog(t);
    });

    $('saveMileage').addEventListener('click', setMileage);
    $('mileageInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') setMileage(); });
    $('mileageInput').addEventListener('change', function () { if (this.value !== '') setMileage(); });
    $('mileageDate').addEventListener('change', function () {
      var c = cur();
      if (!c) return;
      c.mileageDate = isDate(this.value) ? this.value : todayISO();
      touch(c);
      commit();
      renderMileage();
    });

    /* log dialog */
    $('dlgCancel').addEventListener('click', function () { logDlg.close(); });
    $('logForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var c = cur();
      if (!c) return;
      var f = readLogForm();
      if (logMode.kind === 'new') {
        var t = findJob(logMode.taskId, c);
        if (!t) return;
        c.history.push({
          id: uid('h'), taskId: t.id, taskName: t.name, date: f.date,
          miles: f.miles, notes: f.notes, cost: f.cost, updatedAt: Date.now()
        });
        if (f.miles > c.mileage && c.mileage) { c.mileage = f.miles; c.mileageDate = f.date; }
      } else {
        c.history.forEach(function (h) {
          if (h.id === logMode.histId) {
            h.date = f.date; h.miles = f.miles; h.notes = f.notes; h.cost = f.cost; h.updatedAt = Date.now();
          }
        });
      }
      touch(c);
      commit();
      logDlg.close();
      renderAll();
      flash(logMode.kind === 'new' ? 'Service saved' : 'Entry updated');
    });
    $('dlgDelete').addEventListener('click', function () {
      if (!logMode.histId) return;
      if (!confirm('Delete this service entry? The next due mileage will move back.')) return;
      var c = cur();
      markDeleted('h', logMode.histId);
      c.history = c.history.filter(function (h) { return h.id !== logMode.histId; });
      touch(c);
      commit();
      logDlg.close();
      renderAll();
      flash('Entry deleted');
    });

    /* print log dialog */
    $('logPrintCancel').addEventListener('click', function () { printDlg.close(); });
    $('logPrintForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var picked = document.querySelector('input[name="which"]:checked');
      var ids = picked && picked.value === 'all' ? Object.keys(state.cars) : [ui.car];
      $('printLog').innerHTML = buildLog(ids);
      printDlg.close();
      document.body.classList.add('log-print');
      var done = function () {
        document.body.classList.remove('log-print');
        window.removeEventListener('afterprint', done);
        clearTimeout(done.t);
      };
      window.addEventListener('afterprint', done);
      done.t = setTimeout(done, 90000);
      window.print();
    });

    /* job details dialog */
    $('jiNotes').addEventListener('input', renderNotePreview);
    $('jiCancel').addEventListener('click', function () { infoDlg.close(); });
    $('jobInfoForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!infoKey || !cur()) return;
      var costRaw = $('jiCost').value.trim(), cost = null;
      if (costRaw !== '') {
        var p = parseFloat(costRaw);
        if (isFinite(p) && p >= 0) cost = Math.round(p * 100) / 100;
      }
      var notes = $('jiNotes').value.trim();
      if (!cur().jobInfo) cur().jobInfo = {};
      cur().jobInfo[infoKey] = { cost: cost, notes: notes, updatedAt: Date.now() };
      touch(cur());
      commit();
      infoDlg.close();
      renderAll();
      flash('Job details saved');
    });

    /* jobs dialog */
    $('jeOnce').addEventListener('change', syncOnceFields);
    $('jeCancel').addEventListener('click', function () { jobEditDlg.close(); });
    $('jeReset').addEventListener('click', resetJobToStarter);
    $('jobEditForm').addEventListener('submit', saveJobForm);

    /* car dialog */
    $('carCancel').addEventListener('click', function () { carDlg.close(); });
    $('carForm').addEventListener('submit', submitCarForm);
    $('carDelete').addEventListener('click', removeCurrentCar);
    $('carTypeInstead').addEventListener('click', function () {
      carPickManual = !carPickManual;
      if (carPickManual) { $('carMakeText').value = ''; $('carModelText').value = ''; }
      updatePickVisibility();
    });
    $('carYear').addEventListener('change', loadModels);
    $('carMake').addEventListener('change', loadModels);
    $('carModel').addEventListener('change', updatePickVisibility);
    $('carVinInput').addEventListener('input', function () {
      this.value = this.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '').slice(0, 17);
    });
    $('carVinDecode').addEventListener('click', decodeVin);

    /* legacy import */
    $('legacyImportBtn').addEventListener('click', importLegacy);

    /* export / import */
    $('exportBtn').addEventListener('click', exportBackup);
    $('importBtn').addEventListener('click', function () { $('importFile').click(); });
    $('importFile').addEventListener('change', function () {
      var file = this.files && this.files[0];
      if (file) importBackupFile(file);
      this.value = '';
    });

    Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (d) {
      d.addEventListener('close', function () { setTimeout(flushDeferred, 0); });
    });
  }

  /* ===================================================================== */
  /* Start                                                                  */
  /* ===================================================================== */

  function showBootError(err) {
    var b = $('boot');
    if (!b) return;
    b.classList.add('is-bad');
    b.textContent = window.CarAuth && window.CarAuth.friendly
      ? window.CarAuth.friendly(err)
      : 'Could not open the page. Reload and try again.';
  }

  CarData.ready.then(function () {
    state = CarData.getState();
    var user = CarData.getUser();
    if ($('acctEmail')) $('acctEmail').textContent = user.email || '';
    if ($('footEmail')) $('footEmail').textContent = user.email || '';
    setupCarDialog();
    bindEvents();
    ensureCar();
    CarData.onStatus(renderSyncStatus);
    CarData.subscribe(onExternal);
    $('boot').hidden = true;
    $('main').hidden = false;
    renderAll();
  }).catch(showBootError);
})();
