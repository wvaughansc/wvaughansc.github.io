/* Car maintenance tracker — static, localStorage only. */
(function () {
  'use strict';

  var STORE = 'carMaintenance.v1';
  var DAY = 86400000;

  /* =======================================================================
     Vehicle definitions. Intervals in miles / months.
     Source: 2013 Toyota Tundra Warranty & Maintenance Guide (T-MMS-13Tundra);
     2012 Honda Odyssey owner's manual, Maintenance Minder (AK81212).
     ======================================================================= */

  var CARS = {
    tundra: {
      id: 'tundra',
      short: 'Tundra',
      name: '2013 Toyota Tundra',
      year: '2013',
      detail: '4.6L V8 · 2WD · Double Cab',
      tag: '221DQH',
      vin: '5TFRM5F17DX055907',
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
        ['Coolant', 'Toyota Super Long Life, 50/50 premix'],
        ['Tag', '221DQH']
      ],
      tasks: [
        {
          id: 'oil', name: 'Engine oil & filter', src: 'Toyota guide',
          miles: 10000, months: 12, sevMiles: 5000, sevMonths: 6,
          note: '0W-20, 7.9 qt with filter. Toyota 04152-YZZA4 cartridge element. Severe: every 5,000 mi no matter which oil.',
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
          note: 'Dusty roads: inspect at every 5,000 mi visit.',
          cost: '≈ $25'
        },
        {
          id: 'cabin', name: 'Cabin air filter', src: 'Toyota guide',
          miles: 30000, months: 36,
          note: 'Clean at 15,000 mi / 18 mo, replace at 30,000 mi / 36 mo, then every 30,000.',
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
          note: 'Toyota publishes no replacement interval: inspect only and replace if worn or cracked.',
          cost: '≈ $45 if replaced'
        },
        {
          id: 'atf', name: 'Transmission fluid', src: 'Toyota guide',
          miles: 30000, months: 36, sevMiles: 60000, sevMonths: 72,
          note: 'Normal schedule: inspect level and condition, no replacement interval.',
          sevNote: 'Towing: replace the fluid every 60,000 mi / 72 mo.',
          cost: '≈ $60 fluid'
        },
        {
          id: 'diff', name: 'Rear differential oil', src: 'Toyota guide',
          miles: 15000, months: 18, sevMiles: 30000, sevMonths: 36,
          note: 'Normal schedule: inspect only, no replacement interval.',
          sevNote: 'Towing: replace every 30,000 mi / 36 mo.',
          cost: '≈ $25'
        },
        {
          id: 'brakefluid', name: 'Brake fluid', src: 'Reminder',
          months: 36,
          note: 'Toyota prints no brake fluid interval for this truck. 36 months is a common shop practice, not a Toyota spec.',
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
      vin: '5FNRL5H98CB024809',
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
          miles: 10000, months: 12,
          note: '0W-20, 4.5 qt with filter. Honda 15400-PLM-A02 spin-on. The Minder sets the miles; change at least once a year.',
          cost: '≈ $35 parts'
        },
        {
          id: 'rotate', name: 'Tire rotation', src: 'Minder 1',
          miles: 10000,
          note: 'Comes with the Minder service. Check pressure and tread too.',
          cost: 'free–$25'
        },
        {
          id: 'airfilter', name: 'Engine air cleaner', src: 'Minder 2',
          miles: 30000, sevMiles: 15000,
          note: 'Dusty roads: the manual says every 15,000 mi — use the Severe switch.',
          cost: '≈ $20'
        },
        {
          id: 'cabin', name: 'Dust & pollen filter', src: 'Minder 2',
          miles: 30000, sevMiles: 15000,
          note: 'Sooty city air: every 15,000 mi, per the manual.',
          cost: '≈ $18'
        },
        {
          id: 'belt', name: 'Drive belt — inspect', src: 'Minder 2',
          miles: 30000,
          note: 'Inspect with the Minder 2 service; replace if cracked or glazed.',
          cost: '≈ $40 if replaced'
        },
        {
          id: 'brakes', name: 'Brake inspection', src: 'Minder B',
          miles: 20000,
          note: 'Roughly every other oil service, when the Minder shows B. Front and rear pads, parking brake adjustment, brake hoses and lines.',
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
          note: 'NGK DILZKR7A11G. Valve clearance check comes with this service.',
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
          months: 36,
          note: 'Published: replace every 3 years, independent of the Minder. DOT 3.',
          cost: '≈ $15'
        }
      ]
    }
  };

  var CAR_ORDER = ['tundra', 'odyssey'];

  /* ===================================================================== */
  /* State                                                                  */
  /* ===================================================================== */

  function blank() {
    var cars = {};
    CAR_ORDER.forEach(function (id) {
      cars[id] = { mileage: 0, mileageDate: '', baseline: null, schedule: 'normal', history: [], odo: [] };
    });
    return { version: 1, lastCar: 'tundra', cars: cars };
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

  function evaluate(task) {
    var c = car(), iv = intervals(task, c.schedule);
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
    return def().tasks.map(evaluate);
  }

  function sortKey(x) {
    if (x.dueMiles != null) return x.dueMiles;
    if (x.days != null) return car().mileage + x.days * 40;
    return 0;
  }

  /* ===================================================================== */
  /* Rendering                                                              */
  /* ===================================================================== */

  var $ = function (id) { return document.getElementById(id); };

  function renderTabs() {
    $('carTabs').innerHTML = CAR_ORDER.map(function (id) {
      var d = CARS[id], c = state.cars[id], on = id === ui.car;
      var mi = c.mileage ? fmtNum(c.mileage) + ' mi' : 'no mileage';
      return '<button type="button" data-car="' + id + '" aria-pressed="' + on + '">' +
        '<strong>' + esc(d.year + ' ' + d.short) + '</strong>' +
        '<span class="tag">' + esc(d.tag || d.detail.split('·')[0].trim()) + ' · ' + mi + '</span>' +
        '</button>';
    }).join('');
  }

  function renderMileage() {
    var c = car();
    if (document.activeElement !== $('mileageInput')) $('mileageInput').value = c.mileage || '';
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
      ? 'Severe: oil every 5,000 mi / 6 mo, rear diff every 30,000 mi, transmission fluid every 60,000 mi.'
      : 'Severe: air cleaner and cabin filter every 15,000 mi, timing belt every 60,000 mi.';
    $('scheduleNote').innerHTML = 'Severe means <b>mostly</b> short trips, towing, heavy loads or idling. ' +
      'If you only do it sometimes, keep Normal. ' + esc(extra);
  }

  function dueText(item) {
    var bits = [];
    if (item.task.once) return 'Open item — tick when done';
    if (item.dueMiles != null) bits.push('Next at ' + fmtNum(item.dueMiles) + ' mi');
    if (item.dueDate) bits.push(fmtMonthYear(item.dueDate));
    if (!bits.length) return 'No interval';
    return bits.join(' <span class="sep">·</span> ');
  }

  function subText(item) {
    var t = item.task, iv = intervals(t, car().schedule), bits = [];
    if (item.task.once) {
      bits.push('One-time item');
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
    }
    if (item.miLeft != null) {
      var n = Math.abs(item.miLeft);
      bits.push(item.miLeft < 0 ? fmtNum(n) + ' mi past' : fmtNum(n) + ' mi to go');
    }
    if (item.days != null) {
      var d = Math.abs(item.days);
      bits.push(item.days < 0 ? d + ' days past' : 'in ' + d + ' days');
    }
    if (item.last) bits.push('last ' + fmtNum(item.last.miles) + ' mi on ' + fmtMonthYear(item.last.date));
    return bits.join(' · ');
  }

  function taskCard(item, tone) {
    var t = item.task;
    var chips = '<span class="chip">' + esc(t.src) + '</span>';
    if (item.noRecord) chips += '<span class="chip warn">no record</span>';
    if (t.warning) chips += '<span class="chip warn">not a published interval</span>';

    var cost = t.cost ? '<div class="cost">Parts: ' + esc(t.cost) + '</div>' : '';
    var note = t.note ? '<div class="noteLine">' + esc(t.note) + '</div>' : '';
    var sevNote = (car().schedule === 'severe' && t.sevNote) ? '<div class="noteLine">' + esc(t.sevNote) + '</div>' : '';

    return '<article class="task is-' + tone + '">' +
      '<button type="button" class="tick" data-action="tick" data-task="' + esc(t.id) + '" ' +
        'role="checkbox" aria-checked="false" aria-label="Mark ' + esc(t.name) + ' done">' +
        '<span class="tickInner" aria-hidden="true">✓</span></button>' +
      '<div class="taskBody">' +
        '<div class="taskName">' + esc(t.name) + chips + '</div>' +
        '<div class="dueLine">' + dueText(item) + '</div>' +
        '<div class="subLine">' + esc(subText(item)) + '</div>' +
        note + sevNote + cost +
      '</div></article>';
  }

  function renderChecklist() {
    var items = allItems().filter(function (x) { return x.status; });
    var groups = { overdue: [], duenow: [], upcoming: [] };
    items.forEach(function (x) { groups[x.status].push(x); });
    Object.keys(groups).forEach(function (k) { groups[k].sort(function (a, b) { return sortKey(a) - sortKey(b); }); });

    var c = car();
    var head = '<div class="printHead"><strong>' + esc(def().name) + '</strong> — ' + fmtNum(c.mileage) + ' mi — ' +
      (c.schedule === 'severe' ? 'severe' : 'normal') + ' schedule — printed ' + fmtDate(todayISO()) + '</div>';

    var total = items.length;
    var msg = c.mileage
      ? '<b>' + groups.overdue.length + '</b> overdue · <b>' + groups.duenow.length + '</b> due now · <b>' +
        groups.upcoming.length + '</b> coming up (next 10,000 mi)'
      : 'Enter your mileage to see what is due.';

    var html = head + '<div class="summary"><span class="summaryText">' + msg + '</span>' +
      '<span class="summaryBtns">' +
        '<button type="button" class="printBtn" data-action="print">Print checklist</button>' +
        '<button type="button" class="printBtn" data-action="print-log">Print maintenance log</button>' +
        '<a class="printBtn" href="parts.html">Parts list</a>' +
      '</span></div>';

    function bucket(key, cls, label) {
      var list = groups[key];
      if (!list.length) return '';
      return '<section class="bucket ' + cls + '"><h3 class="bucketHead"><span class="dot"></span>' + label +
        ' <span class="n">' + list.length + '</span></h3>' +
        list.map(function (x) { return taskCard(x, cls.replace('b-', '')); }).join('') + '</section>';
    }

    html += bucket('overdue', 'b-red', 'Overdue');
    html += bucket('duenow', 'b-amber', 'Due now');
    html += bucket('upcoming', 'b-blue', 'Coming up');

    if (!total && c.mileage) {
      html += '<div class="empty">Nothing due in the next 10,000 miles or 6 months.</div>';
    } else if (!c.mileage) {
      html += '<div class="empty">Type the mileage above and press Save.</div>';
    }
    $('checklist').innerHTML = html;
  }

  function renderSpecs() {
    var d = def();
    var rows = d.specs.slice().map(function (s) {
      var cls = /Tag|VIN/.test(s[0]) ? ' class="mono"' : '';
      return '<div class="spec"><dt>' + esc(s[0]) + '</dt><dd' + cls + '>' + esc(s[1]) + '</dd></div>';
    }).join('');
    $('specsBody').innerHTML = '<dl class="specGrid">' + rows +
      '<div class="spec" style="grid-column:1/-1"><dt>VIN</dt>' +
      '<dd><div class="vinRow"><span class="mono" id="vinText">' + esc(d.vin) + '</span>' +
      '<button type="button" class="copyBtn" data-action="copy-vin">Copy</button></div></dd></div>' +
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
          '<button type="button" class="iconBtn del" data-action="del-hist" data-id="' + esc(e.id) + '">✕</button>' +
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
    renderTabs();
    renderMileage();
    renderSchedule();
    renderChecklist();
    renderSpecs();
    renderHistory();
    renderOdo();
    renderData();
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
    renderTabs(); renderMileage(); renderChecklist(); renderOdo();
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
      c.history = c.history.filter(function (h) { return h.id !== id2; });
      save();
      renderAll();
      flash('Entry deleted');
    } else if (action === 'del-odo') {
      var date = el.getAttribute('data-date');
      var c2 = car();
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

  $('saveMileage').addEventListener('click', setMileage);
  $('mileageInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') setMileage(); });
  $('mileageInput').addEventListener('change', function () { if (this.value !== '') setMileage(); });
  $('mileageDate').addEventListener('change', function () {
    var c = car();
    c.mileageDate = isDate(this.value) ? this.value : todayISO();
    save();
    renderMileage();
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
  if (!isDate($('mileageDate').value)) $('mileageDate').value = todayISO();
  renderAll();
})();
