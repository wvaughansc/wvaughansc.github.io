/* Car maintenance tracker — static, localStorage only. */
(function () {
  'use strict';

  var STORE = 'carMaintenance.v1';
  var DAY = 86400000;

  /* =======================================================================
     Vehicle definitions. Intervals in miles / months.
     Source: 2013 Toyota Tundra Warranty & Maintenance Guide (T-MMS-13Tundra);
     2012 Honda Odyssey owner's manual, Maintenance Minder (AK81212).
     Will chose some intervals himself; each job note says where.
     ======================================================================= */

  var CARS = {
    tundra: {
      id: 'tundra',
      short: 'Tundra',
      name: '2013 Toyota Tundra',
      year: '2013',
      detail: '4.6L V8 · 2WD · Double Cab',
      tag: '',
      vin: '',
      severe: 'Mostly short trips under 5 miles, towing, heavy loads, long idling, or dusty roads.',
      specs: [
        ['Engine', '4.6L V8, 1UR-FE'],
        ['Drive', '2WD, 6-speed automatic'],
        ['Oil grade', 'SAE 0W-20 (ILSAC GF-5)'],
        ['Oil capacity', '7.9 qt with filter (7.5 qt without)'],
        ['Oil filter', 'Toyota 04152-YZZA4 (cartridge element)'],
        ['Front rotors', '13.9 in (354 mm)'],
        ['Rear rotors', '13.6 in (345 mm)'],
        ['Lug pattern', '5 lug'],
        ['Coolant', 'Toyota Super Long Life, 50/50 premix']
      ],
      tasks: [
        {
          id: 'oil', name: 'Engine oil & filter', src: 'Toyota guide',
          miles: 5000, months: 6, sevMiles: 5000, sevMonths: 6,
          note: '0W-20, 7.9 qt with filter. Toyota 04152-YZZA4 cartridge element. Will chose 5,000 mi / 6 mo changes.',
          cost: '≈ $45 parts'
        },
        {
          id: 'rotate', name: 'Tire rotation', src: 'Toyota guide',
          miles: 5000, months: 6,
          note: '5 lug. Torque 83 ft-lb.',
          cost: 'free–$25'
        },
        {
          id: 'brakes', name: 'Brake inspection', src: 'Toyota guide',
          miles: 5000, months: 6,
          note: 'Visual check of pads and discs. Measure thickness and disc runout at the 30,000 mi services.',
          cost: '$0'
        },
        {
          id: 'airfilter', name: 'Engine air filter', src: 'Toyota guide',
          miles: 30000, months: 36,
          note: 'Change at 30,000 mi / 36 mo. Inspect at 15,000 mi and change sooner on dusty roads.',
          cost: '≈ $25'
        },
        {
          id: 'cabin', name: 'Cabin air filter', src: 'Toyota guide',
          miles: 30000, months: 36,
          note: 'Change at 30,000 mi / 36 mo. Inspect or clean at 15,000 mi.',
          cost: '≈ $20'
        },
        {
          id: 'coolant', name: 'Engine coolant', src: 'Toyota guide',
          firstMiles: 100000, firstMonths: 120, miles: 50000, months: 60,
          note: 'First change at 100,000 mi / 120 mo. Then every 50,000 mi / 60 mo. Inspect at every 15,000 mi visit.',
          cost: '≈ $40'
        },
        {
          id: 'plugs', name: 'Spark plugs', src: 'Toyota guide',
          miles: 120000, months: 144,
          note: 'Covered by the emissions warranty schedule.',
          cost: '≈ $70'
        },
        {
          id: 'belt', name: 'Drive belt — inspect', src: 'Toyota guide',
          firstMiles: 60000, firstMonths: 72, miles: 15000, months: 18,
          note: 'First inspect at 60,000 mi / 72 mo, then every 15,000 mi / 18 mo. Replace if worn or cracked.',
          cost: '≈ $45 if replaced'
        },
        {
          id: 'atf', name: 'Transmission fluid', src: 'Toyota guide',
          miles: 60000, months: 72, sevMiles: 60000, sevMonths: 72,
          note: 'Drain and refill every 60,000 mi / 72 mo.',
          sevNote: 'Towing: same 60,000 mi / 72 mo drain and refill.',
          cost: '≈ $60 fluid'
        },
        {
          id: 'diff', name: 'Rear differential oil', src: 'Toyota guide',
          miles: 30000, months: 36, sevMiles: 30000, sevMonths: 36,
          note: 'Change every 30,000 mi / 36 mo.',
          sevNote: 'Towing: same 30,000 mi / 36 mo change.',
          cost: '≈ $25'
        },
        {
          id: 'brakefluid', name: 'Brake fluid', src: 'Reminder',
          months: 30,
          note: 'Toyota prints no brake fluid interval for this truck. Will chose every 30 months (about 2-3 years).',
          warning: true,
          cost: '≈ $15'
        },
        {
          id: 'sticker', name: 'Clemson year sticker (property tax)', src: 'To do',
          once: true,
          note: 'Open item you keep meaning to do.'
        },
        {
          id: 'airpump', name: 'AIR pump / secondary air injection', src: 'To do',
          once: true,
          note: 'Open item: replace the secondary air injection pump.'
        }
      ]
    },

    odyssey: {
      id: 'odyssey',
      short: 'Odyssey',
      name: '2012 Honda Odyssey',
      year: '2012',
      detail: '3.5L V6 · Touring Elite · 6-speed automatic',
      tag: '',
      vin: '',
      severe: 'Mostly short trips, towing, stop-and-go traffic, dust or soot in the air, or very hot or very cold weather.',
      specs: [
        ['Engine', '3.5L V6, J35Z8'],
        ['Drive', 'Front wheel drive, 6-speed automatic'],
        ['Trim', 'Touring Elite'],
        ['Oil grade', 'SAE 0W-20'],
        ['Oil capacity', '4.5 qt with filter (4.2 qt without)'],
        ['Oil filter', 'Honda 15400-PLM-A02 (spin-on)'],
        ['Timing belt', 'Yes — belt and water pump'],
        ['Coolant', 'Honda Long Life Type 2, 50/50 premix'],
        ['Transmission fluid', 'Honda ATF DW-1, 3.6 qt (Touring)'],
        ['Spark plugs', 'NGK DILZKR7A11G']
      ],
      tasks: [
        {
          id: 'oil', name: 'Engine oil & filter', src: 'Minder A/B',
          miles: 5000, months: 6,
          note: '0W-20, 4.5 qt with filter. Honda 15400-PLM-A02 spin-on. Will chose 5,000 mi / 6 mo changes, below the Minder.',
          cost: '≈ $35 parts'
        },
        {
          id: 'rotate', name: 'Tire rotation', src: 'Minder 1',
          miles: 5000, months: 6,
          note: 'Check pressure and tread too.',
          cost: 'free–$25'
        },
        {
          id: 'airfilter', name: 'Engine air cleaner', src: 'Minder 2',
          miles: 30000, sevMiles: 15000,
          note: 'Change at 30,000 mi. Inspect at 15,000 mi; dusty roads: every 15,000 mi per the manual, use the Severe switch.',
          cost: '≈ $20'
        },
        {
          id: 'cabin', name: 'Dust & pollen filter', src: 'Minder 2',
          miles: 30000, sevMiles: 15000,
          note: 'Change at 30,000 mi; inspect or clean at 15,000 mi. Sooty city air: every 15,000 mi per the manual, use the Severe switch.',
          cost: '≈ $18'
        },
        {
          id: 'belt', name: 'Drive belt — inspect', src: 'Minder 2',
          firstMiles: 60000, firstMonths: 72, miles: 15000, months: 18,
          note: 'First inspect at 60,000 mi / 72 mo, then every 15,000 mi / 18 mo. Replace if cracked or glazed.',
          cost: '≈ $40 if replaced'
        },
        {
          id: 'brakes', name: 'Brake inspection', src: 'Minder B',
          miles: 10000, months: 6,
          note: 'Front and rear pads, parking brake adjustment, brake hoses and lines.',
          cost: '$0'
        },
        {
          id: 'atf', name: 'Transmission fluid (ATF DW-1)', src: 'Minder 3',
          miles: 60000,
          note: 'Drain and refill with Honda ATF DW-1, 3.6 qt on the Touring.',
          cost: '≈ $45'
        },
        {
          id: 'timing', name: 'Timing belt & water pump', src: 'Minder 4',
          miles: 105000, sevMiles: 60000,
          note: 'The Minder schedules this; the manual prints no fixed mileage. Very hot or very cold climates: every 60,000 mi. Do the water pump and tensioner with it.',
          cost: '≈ $220 parts'
        },
        {
          id: 'plugs', name: 'Spark plugs', src: 'Minder 4',
          miles: 105000,
          note: 'NGK DILZKR7A11G. Set with the timing belt service. Valve clearance check comes with this service.',
          cost: '≈ $90'
        },
        {
          id: 'coolant', name: 'Engine coolant (Type 2)', src: 'Minder 5',
          firstMiles: 100000, firstMonths: 120, miles: 50000, months: 60,
          note: 'Honda Long Life Type 2, premixed. First at 100,000 mi / 10 yr, then every 50,000 mi / 5 yr.',
          cost: '≈ $35'
        },
        {
          id: 'brakefluid', name: 'Brake fluid', src: 'Honda manual',
          months: 30,
          note: 'Honda says every 3 years. Will chose every 30 months, independent of the Minder. DOT 3.',
          cost: '≈ $15'
        }
      ]
    }
  };

  var CAR_ORDER = ['tundra', 'odyssey'];

  /* VIN and tag are not in this file. The password gate decrypts them into
     localStorage or sessionStorage as carVault.v1, and we read them here. */
  (function applyVault() {
    var v = null;
    try {
      var raw = localStorage.getItem('carVault.v1') || sessionStorage.getItem('carVault.v1') || '';
      v = raw ? JSON.parse(raw) : null;
    } catch (e) { v = null; }
    if (!v) return;
    CAR_ORDER.forEach(function (id) {
      if (!v[id]) return;
      if (v[id].vin) CARS[id].vin = v[id].vin;
      if (typeof v[id].tag === 'string') CARS[id].tag = v[id].tag;
    });
  })();

  /* ===================================================================== */
  /* State                                                                  */
  /* ===================================================================== */

  function blank() {
    var cars = {};
    CAR_ORDER.forEach(function (id) {
      cars[id] = { mileage: 0, mileageDate: '', baseline: null, schedule: 'normal', history: [], odo: [] };
    });
    return { version: 1, lastCar: 'tundra', cars: cars, jobInfo: {} };
  }

  function normJobInfo(src) {
    var out = {};
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    Object.keys(src).forEach(function (k) {
      var r = src[k];
      if (!r || typeof r !== 'object' || Array.isArray(r)) return;
      var cost = typeof r.cost === 'number' && isFinite(r.cost) && r.cost >= 0 ? Math.round(r.cost * 100) / 100 : null;
      var notes = typeof r.notes === 'string' ? r.notes : '';
      var at = typeof r.updatedAt === 'number' && isFinite(r.updatedAt) ? r.updatedAt : 0;
      if (cost == null && !notes && !at) return;
      out[k] = { cost: cost, notes: notes, updatedAt: at };
    });
    return out;
  }

  function load() {
    var base = blank(), saved;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) { saved = null; }
    if (!saved || typeof saved !== 'object' || !saved.cars) return base;
    if (CAR_ORDER.indexOf(saved.lastCar) !== -1) base.lastCar = saved.lastCar;
    CAR_ORDER.forEach(function (id) {
      var s = saved.cars[id];
      if (!s || typeof s !== 'object') return;
      var c = base.cars[id];
      c.mileage = num(s.mileage, 0);
      c.mileageDate = isDate(s.mileageDate) ? s.mileageDate : '';
      if (s.baseline && isDate(s.baseline.date)) c.baseline = { miles: num(s.baseline.miles, 0), date: s.baseline.date };
      c.schedule = s.schedule === 'severe' ? 'severe' : 'normal';
      c.history = Array.isArray(s.history) ? s.history.filter(validHist).map(normHist) : [];
      c.odo = Array.isArray(s.odo) ? s.odo.filter(function (o) { return o && isDate(o.date); })
        .map(function (o) { return { date: o.date, miles: num(o.miles, 0) }; }) : [];
    });
    base.jobInfo = normJobInfo(saved.jobInfo);
    return base;
  }

  function validHist(h) { return h && typeof h === 'object' && isDate(h.date) && typeof h.taskId === 'string'; }
  function normHist(h) {
    return {
      id: typeof h.id === 'string' ? h.id : uid(),
      taskId: h.taskId,
      taskName: typeof h.taskName === 'string' ? h.taskName : '',
      date: h.date,
      miles: num(h.miles, 0),
      notes: typeof h.notes === 'string' ? h.notes : '',
      cost: typeof h.cost === 'number' && isFinite(h.cost) ? h.cost : null
    };
  }

  var state = load();
  var ui = { car: state.lastCar };

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (e) { alert('Could not save. Browser storage may be full.'); }
    queuePush();
  }

  /* Tell the sync module that an entry was deleted on purpose, so a merge from
     another device cannot bring it back. The sync module keeps the marker. */
  function markDeleted(kind, id) {
    if (window.MaintSync && typeof window.MaintSync.deleted === 'function') {
      window.MaintSync.deleted(kind, id);
    }
  }

  /* ===================================================================== */
  /* Helpers                                                                */
  /* ===================================================================== */

  function num(v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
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
  function parseISO(iso) {
    var p = iso.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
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
  function daysBetween(aISO, bISO) {
    return Math.round((parseISO(bISO) - parseISO(aISO)) / DAY);
  }
  function money(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    return '$' + n.toLocaleString('en-US', {
      minimumFractionDigits: n % 1 ? 2 : 0,
      maximumFractionDigits: 2
    });
  }
  function car() { return state.cars[ui.car]; }
  function def() { return CARS[ui.car]; }

  /* Job-level cost and notes, kept for every future service of that job. */
  function jobKey(taskId) { return ui.car + ':' + taskId; }
  function getJobInfo(key) {
    var r = state.jobInfo && state.jobInfo[key];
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
    var info = getJobInfo(jobKey(taskId)), bits = [];
    if (typeof info.cost === 'number') bits.push('<span class="jobCostTag">Cost ' + esc(money(info.cost)) + '</span>');
    if (info.notes) {
      var first = info.notes.replace(/\s+/g, ' ').trim();
      var prev = first.length > 54 ? first.slice(0, 52) + '…' : first;
      bits.push('<span class="jobNoteTag">Note</span><span class="jobNotePrev">' + esc(prev) + '</span>');
    }
    return bits.length ? '<div class="jobInfoLine">' + bits.join('') + '</div>' : '';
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

  /* Latest completed record for a task. */
  function lastDone(c, taskId) {
    var best = null;
    c.history.forEach(function (h) {
      if (h.taskId !== taskId) return;
      if (!best || h.miles > best.miles || (h.miles === best.miles && h.date > best.date)) best = h;
    });
    return best;
  }

  /* Next scheduled point at or after `from`, counting from the first service. */
  function nextFromSchedule(first, repeat, from) {
    if (!repeat) return first;
    if (from < first) return first;
    var steps = Math.ceil((from - first + 1) / repeat);
    return first + steps * repeat;
  }

  function evaluate(task, carId) {
    var c = state.cars[carId || ui.car], iv = intervals(task, c.schedule);
    var last = lastDone(c, task.id);
    var cur = c.mileage;
    var base = c.baseline || { miles: cur, date: c.mileageDate || todayISO() };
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
    var miLeft = dueMiles != null ? dueMiles - cur : null;
    var status = null;

    if ((miLeft != null && miLeft < 0) || (days != null && days < 0)) status = 'overdue';
    else if ((miLeft != null && miLeft <= 1000) || (days != null && days <= 30)) status = 'duenow';
    else if ((miLeft != null && miLeft <= 10000) || (days != null && days <= 180)) status = 'upcoming';

    return { task: task, last: last, dueMiles: dueMiles, dueDate: dueDate, days: days, miLeft: miLeft,
             noRecord: !last, status: status };
  }

  function allItems() {
    return def().tasks.map(function (t) { return evaluate(t); });
  }

  function sortKey(x) {
    if (x.dueMiles != null) return x.dueMiles;
    if (x.days != null) return car().mileage + x.days * 40;
    return 0;
  }

  /* ===================================================================== */
  /* Add job                                                               */
  /* ===================================================================== */

  /* US drivers average about 13,500 miles a year, so 1,125 a month.
     When the odometer log has no usable trend, use that number. */
  var NATIONAL_MONTH = 1125;
  var ADD_WINDOW = 50000;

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

  /* Where a job falls on the odometer. Date-only jobs turn into miles. */
  function projectMiles(item) {
    if (item.dueMiles != null) return item.dueMiles;
    if (item.days == null) return null;
    var est = car().mileage + Math.max(0, item.days) / 30.44 * monthRate(car());
    return Math.round(est / 100) * 100;
  }

  function addJobList() {
    var c = car();
    return def().tasks
      .filter(function (t) { return !t.once; })
      .map(function (t) { return evaluate(t); })
      .map(function (it) {
        var at = projectMiles(it);
        return { task: it.task, at: at, left: at == null ? null : at - c.mileage };
      })
      .filter(function (x) { return x.at != null; })
      .sort(function (a, b) { return a.at - b.at; });
  }

  /* ===================================================================== */
  /* Rendering                                                              */
  /* ===================================================================== */

  var $ = function (id) { return document.getElementById(id); };

  function renderCarHead() {
    var d = def();
    $('carName').textContent = d.name;
    var tagEl = $('carTag');
    if (d.tag) { tagEl.textContent = d.tag; tagEl.hidden = false; }
    else { tagEl.textContent = ''; tagEl.hidden = true; }
    $('carSub').textContent = d.detail + (d.vin ? ' · VIN ' + d.vin : '');
    $('carTabs').innerHTML = CAR_ORDER.map(function (id) {
      var cd = CARS[id], c = state.cars[id], on = id === ui.car;
      var mi = c.mileage ? fmtNum(c.mileage) + ' mi' : 'no mileage';
      return '<button type="button" data-car="' + id + '" aria-pressed="' + on + '">' +
        '<strong>' + esc(cd.year + ' ' + cd.short) + '</strong>' +
        '<span>' + esc(cd.tag || cd.detail.split('·')[0].trim()) + ' · ' + mi + '</span>' +
        '</button>';
    }).join('');
  }

  function renderMileage() {
    var c = car();
    if (document.activeElement !== $('mileageInput')) $('mileageInput').value = c.mileage || '';
    $('mileageBig').textContent = c.mileage ? fmtNum(c.mileage) : '0';
    $('mileageDate').value = c.mileageDate || todayISO();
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

  function odoSorted(c) {
    return c.odo.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  function renderSchedule() {
    var c = car();
    Array.prototype.forEach.call(document.querySelectorAll('[data-schedule]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-schedule') === c.schedule));
    });
    var extra = ui.car === 'tundra'
      ? 'Severe: the short numbers are already set — oil 5,000 mi, rear diff 30,000 mi, transmission fluid 60,000 mi.'
      : 'Severe: air cleaner and cabin filter every 15,000 mi, timing belt every 60,000 mi.';
    $('scheduleNote').innerHTML = 'Severe means <b>mostly</b> short trips, towing, heavy loads or idling. ' +
      'If you only do it sometimes, keep Normal. ' + esc(extra);
  }

  function detailText(item) {
    var t = item.task, iv = intervals(t, car().schedule), bits = [];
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
    if (car().schedule === 'severe' && t.sevNote) {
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
    var items = allItems().filter(function (x) { return x.status; });
    var due = items.filter(function (x) { return x.status === 'overdue' || x.status === 'duenow'; });
    var coming = items.filter(function (x) { return x.status === 'upcoming'; });
    function byKey(a, b) {
      function rank(x) { return x.status === 'overdue' ? 0 : x.status === 'upcoming' ? 2 : 1; }
      return rank(a) - rank(b) || sortKey(a) - sortKey(b);
    }
    due.sort(byKey);
    coming.sort(byKey);

    var c = car();
    var html = '<div class="printHead"><strong>' + esc(def().name) + '</strong> — ' + fmtNum(c.mileage) + ' mi — ' +
      (c.schedule === 'severe' ? 'severe' : 'normal') + ' schedule — printed ' + fmtDate(todayISO()) + '</div>';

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
    var c = car(), list = addJobList();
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
    $('addJobHint').textContent = c.mileage
      ? soon.length + (soon.length === 1 ? ' job' : ' jobs') +
        ' in the next 50,000 miles. Pick one to reset its counter.'
      : 'Enter your mileage first. The list shows jobs due in the next 50,000 miles.';
  }

  function renderSpecs() {
    var d = def();
    var rows = d.specs.slice().map(function (s) {
      var cls = /Tag|VIN/.test(s[0]) ? ' class="mono"' : '';
      return '<div class="spec"><dt>' + esc(s[0]) + '</dt><dd' + cls + '>' + esc(s[1]) + '</dd></div>';
    }).join('');
    var tagRow = d.tag
      ? '<div class="spec"><dt>Tag</dt><dd class="mono">' + esc(d.tag) + '</dd></div>'
      : '';
    var vinRow = d.vin
      ? '<div class="spec" style="grid-column:1/-1"><dt>VIN</dt>' +
        '<dd><div class="vinRow"><span class="mono" id="vinText">' + esc(d.vin) + '</span>' +
        '<button type="button" class="copyBtn" data-action="copy-vin">Copy</button></div></dd></div>'
      : '';
    $('specsBody').innerHTML = '<dl class="specGrid">' + rows + tagRow + vinRow +
      '</dl>';
  }

  function renderHistory() {
    var c = car(), d = def();
    var h = c.history.slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : b.miles - a.miles;
    });
    $('histCount').textContent = h.length ? h.length + (h.length === 1 ? ' entry' : ' entries') : '';
    if (!h.length) {
      $('historyBody').innerHTML = '<div class="empty">No services logged yet. Tick a task above to start.</div>';
      return;
    }
    $('historyBody').innerHTML = h.map(function (e) {
      var t = d.tasks.filter(function (x) { return x.id === e.taskId; })[0];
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
    var c = car(), log = odoSorted(c).slice().reverse();
    if (!log.length) {
      $('odoBody').innerHTML = '<div class="empty">No mileage entries yet.</div>';
      return;
    }
    var asc = log.slice().reverse();
    $('odoBody').innerHTML = log.map(function (o) {
      var idx = asc.findIndex(function (x) { return x.date === o.date; });
      var prev = idx > 0 ? asc[idx - 1] : null;
      var diff = prev ? o.miles - prev.miles : null;
      return '<div class="odoRow">' +
        '<span class="odoDate">' + fmtDate(o.date) + '</span>' +
        '<span class="odoMiles">' + fmtNum(o.miles) + ' mi</span>' +
        '<span class="odoDiff">' + (diff != null && diff > 0 ? '+' + fmtNum(diff) : '') + '</span>' +
        '<button type="button" class="iconBtn del" data-action="del-odo" data-date="' + esc(o.date) + '" aria-label="Delete this mileage">✕</button>' +
      '</div>';
    }).join('') + '<p class="tiny">' + esc(rateText(c)) + '</p>';
  }

  function renderData() {
    var n = 0;
    CAR_ORDER.forEach(function (id) { n += state.cars[id].history.length; });
    $('dataStats').textContent = n + ' service entries stored. Export before you change phones.';
  }

  function renderAll() {
    renderCarHead();
    renderMileage();
    renderSchedule();
    renderChecklist();
    renderAddJob();
    renderSpecs();
    renderHistory();
    renderOdo();
    renderData();
    renderRemind();
  }

  /* ===================================================================== */
  /* Actions                                                                */
  /* ===================================================================== */

  function flash(text) {
    var el = $('saveNote');
    el.textContent = text;
    clearTimeout(flash.t);
    flash.t = setTimeout(function () { el.textContent = ''; }, 2200);
  }

  function setMileage() {
    var c = car();
    var v = $('mileageInput').value.replace(/[^0-9]/g, '');
    if (v === '') { $('mileageInput').focus(); return; }
    var miles = num(v, 0);
    var date = isDate($('mileageDate').value) ? $('mileageDate').value : todayISO();
    c.mileage = miles;
    c.mileageDate = date;
    if (!c.baseline) c.baseline = { miles: miles, date: date };
    if (c.baseline.miles > miles) c.baseline = { miles: miles, date: date };
    var found = false;
    c.odo.forEach(function (o) { if (o.date === date) { o.miles = miles; found = true; } });
    if (!found) c.odo.push({ date: date, miles: miles });
    save();
    $('mileageInput').blur();
    renderCarHead(); renderMileage(); renderChecklist(); renderOdo();
    flash('Saved');
  }

  /* --- service dialog --- */
  var dlg = $('logDialog');
  var mode = { kind: null, taskId: null, histId: null };

  function openLog(task) {
    mode = { kind: 'new', taskId: task.id, histId: null };
    $('dlgTitle').textContent = 'Log service';
    $('dlgTask').textContent = task.name;
    $('dlgDate').value = todayISO();
    $('dlgMiles').value = car().mileage || '';
    $('dlgCost').value = '';
    $('dlgNotes').value = '';
    $('dlgDelete').hidden = true;
    $('dlgSave').textContent = 'Save';
    dlg.showModal();
    setTimeout(function () { $('dlgMiles').focus(); $('dlgMiles').select(); }, 60);
  }

  function openEdit(entry) {
    mode = { kind: 'edit', taskId: entry.taskId, histId: entry.id };
    $('dlgTitle').textContent = 'Edit entry';
    $('dlgTask').textContent = entry.taskName;
    $('dlgDate').value = entry.date;
    $('dlgMiles').value = entry.miles;
    $('dlgCost').value = typeof entry.cost === 'number' ? entry.cost : '';
    $('dlgNotes').value = entry.notes || '';
    $('dlgDelete').hidden = false;
    $('dlgSave').textContent = 'Save change';
    dlg.showModal();
  }

  $('dlgCancel').addEventListener('click', function () { dlg.close(); });

  $('logForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var c = car();
    var date = isDate($('dlgDate').value) ? $('dlgDate').value : todayISO();
    var miles = num($('dlgMiles').value, 0);
    var notes = $('dlgNotes').value.trim();
    var costRaw = $('dlgCost').value.trim();
    var cost = null;
    if (costRaw !== '') {
      var parsed = parseFloat(costRaw);
      if (isFinite(parsed) && parsed >= 0) cost = Math.round(parsed * 100) / 100;
    }

    if (mode.kind === 'new') {
      var t = def().tasks.filter(function (x) { return x.id === mode.taskId; })[0];
      if (!t) return;
      c.history.push({ id: uid(), taskId: t.id, taskName: t.name, date: date, miles: miles, notes: notes, cost: cost });
      if (miles > c.mileage && c.mileage) { /* keep entered mileage as the current reading */ c.mileage = miles; c.mileageDate = date; }
    } else {
      c.history.forEach(function (h) {
        if (h.id === mode.histId) { h.date = date; h.miles = miles; h.notes = notes; h.cost = cost; }
      });
    }
    save();
    dlg.close();
    renderAll();
    flash(mode.kind === 'new' ? 'Service saved' : 'Entry updated');
  });

  $('dlgDelete').addEventListener('click', function () {
    if (!mode.histId) return;
    if (!confirm('Delete this service entry? The next due mileage will move back.')) return;
    var c = car();
    markDeleted('h', mode.histId);
    c.history = c.history.filter(function (h) { return h.id !== mode.histId; });
    save();
    dlg.close();
    renderAll();
    flash('Entry deleted');
  });

  /* ===================================================================== */
  /* Printable maintenance log                                              */
  /* ===================================================================== */

  function buildLog(ids) {
    var today = todayISO();
    return ids.map(function (id, idx) {
      var c = state.cars[id], d = CARS[id];
      var rows = c.history.slice().sort(function (a, b) {
        return a.date < b.date ? -1 : a.date > b.date ? 1 : a.miles - b.miles;
      });
      var total = 0;
      rows.forEach(function (e) { if (typeof e.cost === 'number') total += e.cost; });

      var body = rows.length ? rows.map(function (e) {
        var t = d.tasks.filter(function (x) { return x.id === e.taskId; })[0];
        var name = e.taskName || (t ? t.name : e.taskId);
        return '<tr>' +
          '<td>' + fmtDate(e.date) + '</td>' +
          '<td>' + fmtNum(e.miles) + '</td>' +
          '<td>' + esc(name) + '</td>' +
          '<td>' + esc(e.notes || '') + '</td>' +
          '<td>' + (typeof e.cost === 'number' ? money(e.cost) : '') + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="5" class="c-none">No completed services recorded for this car.</td></tr>';

      return '<section class="log-sheet"' + (idx ? ' style="break-before: page; page-break-before: always"' : '') + '>' +
        '<h1>' + esc(d.name) + '</h1>' +
        '<p class="log-sub">' + esc(d.detail) + '</p>' +
        '<p class="log-vin">VIN ' + esc(d.vin) + '</p>' +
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

  var printDlg = $('logPrintDialog');

  function openLogPrint() {
    $('printOneLabel').textContent = 'This car — ' + def().name;
    $('printLog').innerHTML = '';
    printDlg.showModal();
  }

  $('logPrintCancel').addEventListener('click', function () { printDlg.close(); });

  $('logPrintForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var picked = document.querySelector('input[name="which"]:checked');
    var ids = picked && picked.value === 'both' ? CAR_ORDER : [ui.car];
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
    infoKey = jobKey(task.id);
    var info = getJobInfo(infoKey);
    $('jiTitle').textContent = 'Job details';
    $('jiJob').textContent = task.name;
    $('jiCost').value = typeof info.cost === 'number' ? info.cost : '';
    $('jiNotes').value = info.notes || '';
    renderNotePreview();
    infoDlg.showModal();
  }

  $('jiNotes').addEventListener('input', renderNotePreview);
  $('jiCancel').addEventListener('click', function () { infoDlg.close(); });

  $('jobInfoForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!infoKey) return;
    var costRaw = $('jiCost').value.trim(), cost = null;
    if (costRaw !== '') {
      var p = parseFloat(costRaw);
      if (isFinite(p) && p >= 0) cost = Math.round(p * 100) / 100;
    }
    var notes = $('jiNotes').value.trim();
    if (!state.jobInfo) state.jobInfo = {};
    state.jobInfo[infoKey] = { cost: cost, notes: notes, updatedAt: Date.now() };
    save();
    infoDlg.close();
    renderAll();
    flash('Job details saved');
  });

  /* ===================================================================== */
  /* Events                                                                 */
  /* ===================================================================== */

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-car],[data-action],[data-schedule]');
    if (!el) return;

    if (el.hasAttribute('data-car')) {
      ui.car = el.getAttribute('data-car');
      state.lastCar = ui.car;
      save();
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (el.hasAttribute('data-schedule')) {
      car().schedule = el.getAttribute('data-schedule');
      save();
      renderSchedule();
      renderChecklist();
      return;
    }

    var action = el.getAttribute('data-action');
    if (action === 'tick') {
      var t = def().tasks.filter(function (x) { return x.id === el.getAttribute('data-task'); })[0];
      if (t) openLog(t);
    } else if (action === 'job-info') {
      var tInfo = def().tasks.filter(function (x) { return x.id === el.getAttribute('data-task'); })[0];
      if (tInfo) openJobInfo(tInfo);
    } else if (action === 'print-log') {
      openLogPrint();
    } else if (action === 'edit-hist') {
      var id = el.getAttribute('data-id');
      var entry = car().history.filter(function (h) { return h.id === id; })[0];
      if (entry) openEdit(entry);
    } else if (action === 'del-hist') {
      var id2 = el.getAttribute('data-id');
      if (!confirm('Delete this service entry?')) return;
      var c = car();
      markDeleted('h', id2);
      c.history = c.history.filter(function (h) { return h.id !== id2; });
      save();
      renderAll();
      flash('Entry deleted');
    } else if (action === 'del-odo') {
      var date = el.getAttribute('data-date');
      var c2 = car();
      markDeleted('o', date);
      c2.odo = c2.odo.filter(function (o) { return o.date !== date; });
      save();
      renderOdo();
      renderMileage();
    } else if (action === 'print') {
      window.print();
    } else if (action === 'copy-vin') {
      var vin = def().vin;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(vin).then(function () { flash('VIN copied'); },
          function () { flash(vin); });
      } else { flash(vin); }
    }
  });

  $('addJobSelect').addEventListener('change', function () {
    var id = this.value;
    this.value = '';
    if (!id) return;
    var t = def().tasks.filter(function (x) { return x.id === id; })[0];
    if (t) openLog(t);
  });

  $('saveMileage').addEventListener('click', setMileage);
  $('mileageInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') setMileage(); });
  $('mileageInput').addEventListener('change', function () { if (this.value !== '') setMileage(); });
  $('mileageDate').addEventListener('change', function () {
    var c = car();
    c.mileageDate = isDate(this.value) ? this.value : todayISO();
    save();
    renderMileage();
  });

  /* ---------- monthly email ---------- */
  var REMIND = 'carReminder.v1';
  var REMIND_TO = 'will102.mail@gmail.com';
  var REMIND_MPM = 1125;
  var pushTimer = null;

  function remindCfg() {
    try {
      var v = JSON.parse(localStorage.getItem(REMIND) || '{}');
      return { url: typeof v.url === 'string' ? v.url : '', synced: typeof v.synced === 'string' ? v.synced : '' };
    } catch (e) { return { url: '', synced: '' }; }
  }

  function saveRemind(cfg) {
    try { localStorage.setItem(REMIND, JSON.stringify(cfg)); } catch (e) {}
  }

  /* Only job dates and mileages go out. No VIN, no tag. */
  function reminderPayload() {
    var cars = {};
    CAR_ORDER.forEach(function (id) {
      var c = state.cars[id], d = CARS[id];
      cars[id] = {
        name: d.name,
        mileage: c.mileage,
        asOf: c.mileageDate || todayISO(),
        jobs: d.tasks.filter(function (t) { return !t.once; }).map(function (t) {
          var it = evaluate(t, id);
          return { id: t.id, name: t.name, dueMiles: it.dueMiles, dueDate: it.dueDate };
        })
      };
    });
    return { email: REMIND_TO, mpm: REMIND_MPM, cars: cars };
  }

  function pushReminder(sendNow) {
    var cfg = remindCfg();
    if (!cfg.url) return false;
    var body = reminderPayload();
    if (sendNow) body.sendNow = true;
    try {
      fetch(cfg.url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        keepalive: true
      }).catch(function () {});
    } catch (e) { return false; }
    if (!sendNow) {
      cfg.synced = todayISO();
      saveRemind(cfg);
    }
    return true;
  }

  function queuePush() {
    if (!remindCfg().url) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      if (pushReminder(false)) renderRemind();
    }, 4000);
  }

  function renderRemind() {
    var cfg = remindCfg();
    var inp = $('remindUrl');
    if (!inp) return;
    if (document.activeElement !== inp) inp.value = cfg.url;
    $('remindCount').textContent = cfg.url ? 'on' : 'off';
    $('remindNote').textContent = cfg.url
      ? 'Linked to the script. ' + (cfg.synced ? 'Last list sent ' + fmtDate(cfg.synced) + '.' : 'The list is sent when you save a change.')
      : 'Not linked yet. Copy the script, run it once, then paste the web app link here.';
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }

  $('copyScript').addEventListener('click', function () {
    fetch('reminder.gs', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(copyText)
      .then(function () { $('remindNote').textContent = 'Script copied. Paste it into script.new.'; })
      .catch(function () { $('remindNote').textContent = 'Could not copy. Open reminder.gs on GitHub and copy it.'; });
  });

  $('remindSave').addEventListener('click', function () {
    var url = $('remindUrl').value.trim(), cfg = remindCfg();
    if (url && !/^https:\/\/script\.google\.com\/macros\/s\/[^\s/]+\/exec$/.test(url)) {
      $('remindNote').textContent = 'That is not a web app link. Copy the link that ends in /exec.';
      return;
    }
    cfg.url = url;
    saveRemind(cfg);
    if (url) pushReminder(false);
    renderRemind();
    flash(url ? 'Email link saved' : 'Email link removed');
  });

  $('remindNow').addEventListener('click', function () {
    var cfg = remindCfg();
    if (!cfg.url) {
      $('remindNote').textContent = 'Save the web app link first.';
      return;
    }
    pushReminder(true);
    $('remindNote').textContent = 'Sent. Check ' + REMIND_TO + '. It can take a minute.';
  });

  /* ---------- export / import ---------- */
  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'car-maintenance-' + todayISO() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    flash('Exported');
  });

  $('importBtn').addEventListener('click', function () { $('importFile').click(); });

  $('importFile').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); }
      catch (err) { alert('That file is not valid JSON.'); return; }
      if (!data || typeof data !== 'object' || !data.cars) {
        alert('That file is not a car maintenance backup.'); return;
      }
      var count = 0;
      CAR_ORDER.forEach(function (id) { if (data.cars[id] && Array.isArray(data.cars[id].history)) count += data.cars[id].history.length; });
      if (!confirm('Import ' + count + ' service entries? This replaces the data on this device.')) return;
      localStorage.setItem(STORE, JSON.stringify(data));
      state = load();
      ui.car = state.lastCar;
      renderAll();
      flash('Imported');
    };
    reader.readAsText(file);
    this.value = '';
  });

  /* ---------- start ---------- */
  /* The sync module calls this after a merge so the lists repaint in place,
     with no page reload. */
  window.MaintApp = {
    reload: function () {
      state = load();
      if (CAR_ORDER.indexOf(ui.car) === -1) ui.car = state.lastCar;
      renderAll();
    }
  };

  if (!isDate($('mileageDate').value)) $('mileageDate').value = todayISO();
  renderAll();
  setTimeout(function () { if (pushReminder(false)) renderRemind(); }, 2500);
})();
