/* Parts tree — static, localStorage only. */
(function () {
  'use strict';

  var STORE = 'carParts.v1';

  var GROUPS = [
    'Engine', 'Filters', 'Ignition', 'Fuel', 'Cooling', 'Transmission',
    'Brakes', 'Suspension and steering', 'Electrical and battery',
    'Body and wipers', 'Tires and wheels'
  ];

  var CARS = {
    tundra: {
      id: 'tundra',
      tab: '2013 Tundra',
      name: '2013 Toyota Tundra',
      detail: '4.6L V8 · 2WD · Double Cab',
      vin: '',
      parts: [
        /* Engine */
        ['Engine', 'Serpentine drive belt', '90916-A2033', 'Runs the alternator and A/C. Inspect at 60,000 mi, then every 15,000; replace if cracked.'],
        ['Engine', 'Engine oil (spec, no part number)', 'SAE 0W-20', '7.9 qt with filter. Change with the oil filter.'],

        /* Filters */
        ['Filters', 'Oil filter (cartridge element)', '04152-YZZA4', 'Every oil change: 10,000 mi normal, 5,000 mi severe.'],
        ['Filters', 'Engine air filter', '17801-0S010', 'Replace every 30,000 mi or 36 months.'],
        ['Filters', 'Cabin air filter', '87139-07010', 'Replace at 30,000 mi or 36 months. Toyota\u2019s chart lists this number; some catalogs show 87139-50100, so compare with the old filter.', 'check the old filter'],

        /* Ignition */
        ['Ignition', 'Spark plug, iridium (8 needed)', '90919-01191', 'NGK SK20HR11. Replace at 120,000 mi or 144 months.'],

        /* Fuel */
        ['Fuel', 'Fuel filter', null, 'Toyota lists no serviceable fuel filter for this truck; the filter sits in the tank. Ask the dealer with the VIN.', 'check at dealer'],

        /* Cooling */
        ['Cooling', 'Coolant, Super Long Life premix', '00272-SLLC2', 'First change at 100,000 mi or 10 years, then every 50,000 mi or 5 years.'],
        ['Cooling', 'Thermostat with water inlet', '16031-0S010', 'Opens coolant to the radiator. Replace only on overheating or code P0128.'],

        /* Transmission */
        ['Transmission', 'Automatic transmission fluid WS', '00289-ATFWS', '6-speed automatic. Inspect at 30,000 mi; when towing, replace every 60,000 mi.'],
        ['Transmission', 'Rear differential gear oil 75W-85 GL-5', '08885-02506', '2WD rear axle. Inspect every 15,000 mi; when towing, replace every 30,000 mi.'],

        /* Brakes */
        ['Brakes', 'Front brake pads', '04465-0C020', 'Inspect every 5,000 mi; replace at the wear limit.'],
        ['Brakes', 'Front rotor 13.9 in (each, 2 needed)', '43512-0C020', 'Replace when below the thickness limit or warped.'],
        ['Brakes', 'Rear brake pads', '04466-0C010', 'Inspect every 5,000 mi.'],
        ['Brakes', 'Rear rotor 13.6 in (each, 2 needed)', '42431-0C011', 'Replace when below the thickness limit or warped.'],

        /* Suspension */
        ['Suspension and steering', 'Ball joints, tie rod ends, shocks', null, 'No part number confirmed here. Ask the dealer with the VIN.', 'check at dealer'],

        /* Electrical */
        ['Electrical and battery', 'Battery, group 24F (575 CCA)', '00544-24F60-575', 'Test every year. Group 27F is the Toyota heavy-duty option: 00544-27F60-710 (710 CCA).'],

        /* Body */
        ['Body and wipers', 'Wiper blade, driver', '85222-0C030', 'Whole blade assembly, about once a year.'],
        ['Body and wipers', 'Wiper blade, passenger', '85212-0C030', 'Whole blade assembly, about once a year.'],

        /* Tires */
        ['Tires and wheels', 'Tires and wheels', null, '5 lug wheels. Use the tire size on the driver\u2019s door placard.', 'check at dealer']
      ]
    },

    odyssey: {
      id: 'odyssey',
      tab: '2012 Odyssey',
      name: '2012 Honda Odyssey',
      detail: '3.5L V6 · Touring Elite',
      vin: '',
      parts: [
        /* Engine */
        ['Engine', 'Timing belt', '14400-RCA-A01', 'Minder code 4, about 105,000 mi. Replace the water pump and tensioner at the same time.'],
        ['Engine', 'Water pump', '19200-RDV-J01', 'Do it with the timing belt.'],
        ['Engine', 'Timing belt tensioner', '14520-RCA-A01', 'Do it with the timing belt.'],
        ['Engine', 'Drive belt', '56992-RV0-A05', 'Inspect at the Minder 2 service; replace if cracked or glazed.'],

        /* Filters */
        ['Filters', 'Oil filter (spin-on)', '15400-PLM-A02', 'Every oil change.'],
        ['Filters', 'Engine air cleaner element', '17220-RV0-A00', 'Minder code 2, about 30,000 mi; 15,000 mi on dusty roads.'],
        ['Filters', 'Dust and pollen filter', '80292-TZ3-A41', 'Minder code 2, about 30,000 mi; 15,000 mi in sooty city air.'],

        /* Ignition */
        ['Ignition', 'Spark plug (6 needed)', '12290-R71-L01', 'NGK DILZKR7A11G. Minder code 4, about 105,000 mi.'],

        /* Fuel */
        ['Fuel', 'Fuel filter', null, 'Honda lists no serviceable fuel filter interval; the filter is in the tank. Ask the dealer with the VIN.', 'check at dealer'],

        /* Cooling */
        ['Cooling', 'Coolant, Long Life Type 2 premix', 'OL999-9011', 'Minder code 5. First change at 100,000 mi or 10 years, then every 50,000 mi or 5 years.'],
        ['Cooling', 'Thermostat assembly', '19301-P8E-A10', 'Replace only if it sticks open or the engine overheats.'],

        /* Transmission */
        ['Transmission', 'Automatic transmission fluid DW-1', '08200-9008', 'Minder code 3. 3.6 qt for the Touring. Never mix with other fluid.'],
        ['Transmission', 'Power steering fluid', '08206-9002', 'Check at each fill; no change interval. Honda lists this number as discontinued, so ask the dealer what replaces it.', 'check at dealer'],

        /* Brakes */
        ['Brakes', 'Front brake pads', '45022-TK8-A01', 'Inspect at every B service; replace at the wear limit.'],
        ['Brakes', 'Front rotor (each, 2 needed)', '45251-TK8-A02', 'Replace on the thickness or runout limit.'],
        ['Brakes', 'Rear brake pads', '43022-TK8-A01', 'Inspect at every B service.'],
        ['Brakes', 'Rear rotor (each, 2 needed)', '42510-TK8-A01', 'Replace on the thickness limit.'],

        /* Suspension */
        ['Suspension and steering', 'Ball joints, tie rod ends, struts', null, 'No part number confirmed here. Ask the dealer with the VIN.', 'check at dealer'],

        /* Electrical */
        ['Electrical and battery', 'Battery, group 24F (630 CCA)', '31500-TK8-A2100M', 'Test every year.'],

        /* Body */
        ['Body and wipers', 'Wiper blade, driver 26 in', '76620-SHJ-A01', 'Whole blade about once a year; refill 76622-SDA-A01.'],
        ['Body and wipers', 'Wiper blade, passenger 22 in', '76630-SHJ-A01', 'Whole blade about once a year; refill 76632-SHJ-A01.'],
        ['Body and wipers', 'Wiper blade, rear 16 in', '76730-TK8-A21', 'Whole blade; refill 76622-S3Y-A01.'],

        /* Tires */
        ['Tires and wheels', 'Tires and wheels', null, 'Use the tire size on the driver\u2019s door placard.', 'check at dealer']
      ]
    }
  };

  var ORDER = ['tundra', 'odyssey'];

  /* The VIN comes from the password gate, not this file. */
  (function applyVault() {
    var v = null;
    try {
      var raw = localStorage.getItem('carVault.v1') || sessionStorage.getItem('carVault.v1') || '';
      v = raw ? JSON.parse(raw) : null;
    } catch (e) { v = null; }
    if (!v) return;
    ORDER.forEach(function (id) { if (v[id] && v[id].vin) CARS[id].vin = v[id].vin; });
  })();
  var $ = function (id) { return document.getElementById(id); };
  var topbar = document.querySelector('.topbar');
  function setBarHeight() {
    if (topbar) document.documentElement.style.setProperty('--bar-h', topbar.offsetHeight + 'px');
  }
  window.addEventListener('resize', setBarHeight);

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE));
      if (s && ORDER.indexOf(s.car) !== -1) return s.car;
    } catch (e) {}
    return 'tundra';
  }
  function save(id) {
    try { localStorage.setItem(STORE, JSON.stringify({ car: id })); } catch (e) {}
  }

  var carId = load();
  var openState = {};
  var searching = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function itemsFor(car) {
    var out = {};
    GROUPS.forEach(function (g) { out[g] = []; });
    car.parts.forEach(function (p) {
      if (!out[p[0]]) out[p[0]] = [];
      out[p[0]].push({ group: p[0], name: p[1], num: p[2], note: p[3], tag: p[4] || '' });
    });
    return out;
  }

  function renderTabs() {
    $('carTabs').innerHTML = ORDER.map(function (id) {
      var c = CARS[id], on = id === carId;
      return '<button type="button" data-car="' + id + '" aria-pressed="' + on + '">' +
        '<strong>' + esc(c.tab) + '</strong></button>';
    }).join('');
  }

  function partRow(p) {
    var isDealer = !p.num;
    var tag = p.tag ? '<span class="tag">' + esc(p.tag) + '</span>' : '';
    var numBlock = isDealer
      ? '<div class="pNum dealer">Check at the dealer</div>'
      : '<div class="pNum">' + esc(p.num) + '</div>';
    var copyBtn = isDealer
      ? ''
      : '<button type="button" class="copy" data-num="' + esc(p.num) + '" aria-label="Copy part number ' + esc(p.num) + '">Copy</button>';
    return '<article class="part" data-key="' + esc((p.name + ' ' + (p.num || 'check at dealer') + ' ' + p.note).toLowerCase()) + '">' +
      '<div class="pMain">' +
        '<div class="pName">' + esc(p.name) + tag + '</div>' +
        numBlock +
        '<div class="pNote">' + esc(p.note) + '</div>' +
      '</div>' + copyBtn +
    '</article>';
  }

  function render() {
    var car = CARS[carId];
    renderTabs();
    $('vinLine').textContent = car.name + (car.vin ? ' · VIN ' + car.vin : '');

    var map = itemsFor(car);
    var html = '';
    GROUPS.forEach(function (g, i) {
      var list = map[g] || [];
      if (!list.length) return;
      var open = openState[carId + '|' + g];
      if (open === undefined) open = i === 1; /* Filters open on first look */
      html += '<details class="group" data-group="' + esc(g) + '"' + (open ? ' open' : '') + '>' +
        '<summary><span class="dot" aria-hidden="true"></span>' +
          '<span class="gName">' + esc(g) + '</span>' +
          '<span class="gCount">' + list.length + '</span>' +
          '<span class="chev" aria-hidden="true">▾</span>' +
        '</summary>' +
        '<div class="rows">' + list.map(partRow).join('') + '</div>' +
      '</details>';
    });
    $('tree').innerHTML = html;

    var total = car.parts.length;
    $('countLine').textContent = total + ' parts in ' + GROUPS.filter(function (g) { return (map[g] || []).length; }).length + ' groups';
  }

  function applySearch() {
    var q = $('search').value.trim().toLowerCase();
    $('clearSearch').hidden = q === '';
    var rows = $('tree').querySelectorAll('.part');
    var shown = 0;
    var groupHits = {};

    Array.prototype.forEach.call(rows, function (row) {
      var hit = q === '' || row.getAttribute('data-key').indexOf(q) !== -1;
      row.hidden = !hit;
      if (hit) {
        shown++;
        var g = row.closest('.group');
        if (g) groupHits[g.getAttribute('data-group')] = true;
      }
    });

    var groups = $('tree').querySelectorAll('.group');
    Array.prototype.forEach.call(groups, function (g) {
      var on = q === '' || !!groupHits[g.getAttribute('data-group')];
      g.hidden = !on;
      if (q !== '') {
        g.open = true;
      } else {
        var saved = openState[carId + '|' + g.getAttribute('data-group')];
        if (saved !== undefined) g.open = saved;
      }
    });

    $('noMatch').hidden = shown !== 0;
    $('countLine').hidden = q !== '';
    searching = q !== '';
  }

  /* events */
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-car]');
    if (tab) {
      carId = tab.getAttribute('data-car');
      save(carId);
      render();
      $('search').value = '';
      applySearch();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    var copy = e.target.closest('.copy');
    if (copy) {
      var num = copy.getAttribute('data-num');
      copyText(num, copy);
      return;
    }

    var sum = e.target.closest('summary');
    if (sum) {
      var det = sum.parentElement;
      var key = carId + '|' + det.getAttribute('data-group');
      /* after the default toggle, record the new state */
      setTimeout(function () { openState[key] = det.open; }, 0);
    }
  });

  function copyText(text, btn) {
    function done() {
      var old = btn.textContent;
      btn.textContent = 'Copied';
      btn.classList.add('done');
      clearTimeout(btn._t);
      btn._t = setTimeout(function () {
        btn.textContent = old === 'Copied' ? 'Copy' : old;
        btn.classList.remove('done');
      }, 1300);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else {
      fallback();
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) {}
      document.body.removeChild(ta);
      done();
    }
  }

  $('search').addEventListener('input', function () {
    if (!searching) {
      /* remember which groups the user had open before the search */
      Array.prototype.forEach.call($('tree').querySelectorAll('.group'), function (g) {
        openState[carId + '|' + g.getAttribute('data-group')] = g.open;
      });
    }
    applySearch();
  });

  $('clearSearch').addEventListener('click', function () {
    $('search').value = '';
    applySearch();
    $('search').focus();
  });

  render();
  setBarHeight();
})();
