/* Parts page (v2) — each user keeps their own parts list for each car. */
(function () {
  'use strict';

  var CarData = window.CarData;
  var GROUPS = [
    'Engine', 'Filters', 'Ignition', 'Fuel', 'Cooling', 'Transmission',
    'Brakes', 'Suspension and steering', 'Electrical and battery',
    'Body and wipers', 'Tires and wheels'
  ];
  var $ = function (id) { return document.getElementById(id); };
  var topbar = $('topbar');

  var state = null;
  var carId = '';
  var openState = {};
  var searching = false;
  var editingPartId = null;
  var deferred = false;
  var dlg = $('partDialog');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function money(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function uid() { return CarData.uid('part'); }
  function carLabel(c) {
    return c.shortName || c.nickname || [c.vehicle.year, c.vehicle.model].filter(Boolean).join(' ') || 'Car';
  }
  function vehicleName(c) {
    return [c.vehicle.year, c.vehicle.make, c.vehicle.model].filter(Boolean).join(' ');
  }
  function choiceKey() { return 'carV2.partsCar.' + (CarData.getUser().id || ''); }
  function saveChoice() { try { localStorage.setItem(choiceKey(), carId); } catch (e) {} }

  function ensureCarId() {
    if (carId && state.cars[carId]) return;
    var saved = '';
    try { saved = localStorage.getItem(choiceKey()) || ''; } catch (e) {}
    if (saved && state.cars[saved]) carId = saved;
    else if (state.lastCar && state.cars[state.lastCar]) carId = state.lastCar;
    else carId = Object.keys(state.cars)[0] || '';
  }

  function setBarHeight() {
    if (topbar) document.documentElement.style.setProperty('--bar-h', topbar.offsetHeight + 'px');
  }

  function renderTabs() {
    var ids = Object.keys(state.cars);
    $('carTabs').innerHTML = ids.map(function (id) {
      var c = state.cars[id], on = id === carId;
      return '<button type="button" data-car="' + esc(id) + '" aria-pressed="' + on + '">' +
        '<strong>' + esc(carLabel(c)) + '</strong></button>';
    }).join('');
  }

  function allGroups(car) {
    var out = GROUPS.slice();
    car.parts.forEach(function (p) {
      if (p.group && out.indexOf(p.group) === -1) out.push(p.group);
    });
    return out;
  }

  function itemsFor(car) {
    var out = {};
    allGroups(car).forEach(function (g) { out[g] = []; });
    car.parts.forEach(function (p) {
      if (!out[p.group]) out[p.group] = [];
      out[p.group].push(p);
    });
    return out;
  }

  function safeUrl(url) {
    if (!url) return '';
    try {
      var u = new URL(url);
      return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
    } catch (e) { return ''; }
  }

  function partRow(p) {
    var tag = p.tag ? '<span class="tag">' + esc(p.tag) + '</span>' : '';
    var numBlock = p.number ? '<div class="pNum">' + esc(p.number) + '</div>' : '';
    var meta = [];
    if (typeof p.cost === 'number') meta.push('<span class="pCost">' + esc(money(p.cost)) + '</span>');
    var link = safeUrl(p.url);
    if (link) meta.push('<a class="pLink" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Open link</a>');
    var copyBtn = p.number
      ? '<button type="button" class="copy" data-num="' + esc(p.number) + '" aria-label="Copy part number ' + esc(p.number) + '">Copy</button>'
      : '';
    var key = (p.name + ' ' + (p.number || '') + ' ' + (p.note || '') + ' ' + (p.group || '')).toLowerCase();
    return '<article class="part" data-key="' + esc(key) + '">' +
      '<div class="pMain">' +
        '<div class="pName">' + esc(p.name) + tag + '</div>' +
        numBlock +
        (meta.length ? '<div class="pMeta">' + meta.join('') + '</div>' : '') +
        (p.note ? '<div class="pNote">' + esc(p.note) + '</div>' : '') +
      '</div>' +
      '<div class="pBtns">' + copyBtn +
        '<button type="button" class="copy" data-action="edit-part" data-id="' + esc(p.id) + '">Edit</button>' +
      '</div>' +
    '</article>';
  }

  function footerText(car) {
    if (car && car.partsSource) return car.partsSource;
    return 'Part names, numbers, links and prices here are notes saved by the signed-in user.';
  }

  function render() {
    if (!state) return;
    ensureCarId();
    var ids = Object.keys(state.cars);
    renderTabs();
    if (!ids.length) {
      $('vinLine').textContent = '';
      $('searchWrap').hidden = true;
      $('addPartBtn').hidden = true;
      $('countLine').textContent = '';
      $('tree').innerHTML = '';
      $('noMatch').hidden = true;
      $('partsEmpty').hidden = true;
      $('noCars').hidden = false;
      $('partsFoot').textContent = footerText(null);
      setBarHeight();
      return;
    }
    $('noCars').hidden = true;
    $('searchWrap').hidden = false;
    $('addPartBtn').hidden = false;

    var car = state.cars[carId];
    var line = [];
    if (car.nickname) line.push(car.nickname);
    line.push(vehicleName(car));
    if (car.vehicle.trim) line.push(car.vehicle.trim);
    if (car.vehicle.vin) line.push('VIN ' + car.vehicle.vin);
    $('vinLine').textContent = line.filter(Boolean).join(' · ');
    $('partsFoot').textContent = footerText(car);

    var map = itemsFor(car);
    var html = '';
    allGroups(car).forEach(function (g, i) {
      var list = map[g] || [];
      if (!list.length) return;
      var open = openState[carId + '|' + g];
      if (open === undefined) open = i === 1;
      html += '<details class="group" data-group="' + esc(g) + '"' + (open ? ' open' : '') + '>' +
        '<summary><span class="dot" aria-hidden="true"></span>' +
          '<span class="gName">' + esc(g) + '</span>' +
          '<span class="gCount">' + list.length + '</span>' +
          '<span class="chev" aria-hidden="true">▾</span>' +
        '</summary>' +
        '<div class="rows">' + list.map(partRow).join('') + '</div>' +
      '</details>';
    });
    $('#tree').innerHTML = html;

    var total = car.parts.length;
    var groupsUsed = allGroups(car).filter(function (g) { return (map[g] || []).length; }).length;
    $('countLine').textContent = total + (total === 1 ? ' part' : ' parts') + ' in ' + groupsUsed +
      (groupsUsed === 1 ? ' group' : ' groups');
    $('partsEmpty').hidden = total > 0;
    $('tree').hidden = total === 0;
    $('noMatch').hidden = true;
    $('countLine').hidden = false;
    applySearch();
    setBarHeight();
  }

  function applySearch() {
    if (!state || !Object.keys(state.cars).length) return;
    var q = $('search').value.trim().toLowerCase();
    $('clearSearch').hidden = q === '';
    var rows = $('tree').querySelectorAll('.part');
    var shown = 0, groupHits = {};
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
      if (q !== '') g.open = true;
      else {
        var saved = openState[carId + '|' + g.getAttribute('data-group')];
        if (saved !== undefined) g.open = saved;
      }
    });
    $('noMatch').hidden = shown !== 0 || q === '' || $('tree').hidden;
    $('countLine').hidden = q !== '' || $('tree').hidden;
    searching = q !== '';
  }

  function showError(text) {
    var e = $('partError');
    e.textContent = text || '';
    e.hidden = !text;
  }

  function openPart(id) {
    var car = state.cars[carId];
    var p = id ? car.parts.filter(function (x) { return x.id === id; })[0] : null;
    editingPartId = p ? p.id : null;
    showError('');
    $('partDlgTitle').textContent = p ? 'Edit part' : 'Add a part';
    $('partName').value = p ? p.name : '';
    $('partGroup').value = p && Array.prototype.some.call($('partGroup').options, function (o) { return o.value === p.group; }) ? p.group : 'Filters';
    $('partNumber').value = p ? p.number : '';
    $('partUrl').value = p ? p.url : '';
    $('partCost').value = p && typeof p.cost === 'number' ? p.cost : '';
    $('partNote').value = p ? p.note : '';
    $('partDelete').hidden = !p;
    $('partSave').textContent = p ? 'Save part' : 'Add part';
    dlg.showModal();
    setTimeout(function () { $('partName').focus(); }, 60);
  }

  function readPartForm() {
    var name = $('partName').value.trim();
    if (!name) { showError('Type a part name.'); $('partName').focus(); return null; }
    var rawUrl = $('partUrl').value.trim();
    var url = '';
    if (rawUrl) {
      var candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl;
      try {
        var u = new URL(candidate);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad');
        url = u.href;
      } catch (e) {
        showError('Type a web link that starts with http:// or https://.');
        $('partUrl').focus();
        return null;
      }
    }
    var costRaw = $('partCost').value.trim(), cost = null;
    if (costRaw !== '') {
      var p = parseFloat(costRaw);
      if (!isFinite(p) || p < 0) { showError('Cost must be 0 or more.'); $('partCost').focus(); return null; }
      cost = Math.round(p * 100) / 100;
    }
    return {
      name: name, group: $('partGroup').value || 'Other', number: $('partNumber').value.trim(),
      url: url, cost: cost, note: $('partNote').value.trim()
    };
  }

  function savePartForm(e) {
    e.preventDefault();
    var car = state.cars[carId];
    if (!car) return;
    var f = readPartForm();
    if (!f) return;
    var now = Date.now();
    if (editingPartId) {
      car.parts.forEach(function (p) {
        if (p.id !== editingPartId) return;
        p.name = f.name; p.group = f.group; p.number = f.number; p.url = f.url;
        p.cost = f.cost; p.note = f.note; p.updatedAt = now;
      });
    } else {
      car.parts.push({
        id: uid(), group: f.group, name: f.name, number: f.number, url: f.url,
        cost: f.cost, note: f.note, tag: '', updatedAt: now
      });
    }
    car.updatedAt = now;
    CarData.commit();
    dlg.close();
    render();
  }

  function deletePart() {
    if (!editingPartId) return;
    var car = state.cars[carId];
    if (!car) return;
    if (!confirm('Delete this part from ' + (carLabel(car)) + '?')) return;
    CarData.markDeleted('p', editingPartId);
    car.parts = car.parts.filter(function (p) { return p.id !== editingPartId; });
    car.updatedAt = Date.now();
    CarData.commit();
    dlg.close();
    render();
  }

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
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  function onExternal() {
    if (document.querySelector('dialog[open]')) { deferred = true; return; }
    state = CarData.getState();
    render();
  }
  function flushDeferred() {
    if (!deferred || document.querySelector('dialog[open]')) return;
    deferred = false;
    state = CarData.getState();
    render();
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-car]');
      if (tab) {
        var id = tab.getAttribute('data-car');
        if (!state.cars[id]) return;
        carId = id;
        saveChoice();
        render();
        $('search').value = '';
        applySearch();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      var copy = e.target.closest('.copy[data-num]');
      if (copy) {
        copyText(copy.getAttribute('data-num'), copy);
        return;
      }
      var act = e.target.closest('[data-action]');
      if (act && act.getAttribute('data-action') === 'edit-part') {
        openPart(act.getAttribute('data-id'));
        return;
      }
      var sum = e.target.closest('summary');
      if (sum) {
        var det = sum.parentElement;
        var key = carId + '|' + det.getAttribute('data-group');
        setTimeout(function () { openState[key] = det.open; }, 0);
      }
    });

    $('search').addEventListener('input', function () {
      if (!searching) {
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
    $('addPartBtn').addEventListener('click', function () {
      if (!state || !state.cars[carId]) return;
      openPart(null);
    });
    $('partsSignOut').addEventListener('click', function () { CarData.signOut(); });
    $('partCancel').addEventListener('click', function () { dlg.close(); });
    $('partDelete').addEventListener('click', deletePart);
    $('partForm').addEventListener('submit', savePartForm);
    dlg.addEventListener('close', function () { setTimeout(flushDeferred, 0); });
    window.addEventListener('resize', setBarHeight);
  }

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
    ensureCarId();
    bind();
    CarData.subscribe(onExternal);
    $('boot').hidden = true;
    $('main').hidden = false;
    render();
  }).catch(showBootError);
})();
