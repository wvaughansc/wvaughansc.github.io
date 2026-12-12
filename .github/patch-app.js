/* One-off: swap the render functions in car-maintenance/app.js for the shop-bay markup. Safe to run twice. */
const fs = require('fs');
const p = 'car-maintenance/app.js';
let s = fs.readFileSync(p, 'utf8');

if (s.indexOf('function renderCarHead') !== -1) {
  console.log('already patched');
  process.exit(0);
}

function cut(startAnchor, endAnchor, replacement) {
  const a = s.indexOf(startAnchor);
  const b = s.indexOf(endAnchor);
  if (a === -1 || b === -1 || b <= a) {
    console.error('anchor missing: ' + startAnchor);
    process.exit(1);
  }
  s = s.slice(0, a) + replacement + s.slice(b);
}

function sub(oldText, newText) {
  const n = s.split(oldText).length - 1;
  if (n !== 1) {
    console.error('expected 1 match, got ' + n + ' for: ' + oldText.slice(0, 50));
    process.exit(1);
  }
  s = s.replace(oldText, newText);
}

const head = `  function renderCarHead() {
    var d = def();
    $('carName').textContent = d.name;
    var tagEl = $('carTag');
    if (d.tag) { tagEl.textContent = d.tag; tagEl.hidden = false; }
    else { tagEl.textContent = ''; tagEl.hidden = true; }
    $('carSub').textContent = d.detail + ' \u00b7 VIN ' + d.vin;
    $('carTabs').innerHTML = CAR_ORDER.map(function (id) {
      var cd = CARS[id], c = state.cars[id], on = id === ui.car;
      var mi = c.mileage ? fmtNum(c.mileage) + ' mi' : 'no mileage';
      return '<button type="button" data-car="' + id + '" aria-pressed="' + on + '">' +
        '<strong>' + esc(cd.year + ' ' + cd.short) + '</strong>' +
        '<span>' + esc(cd.tag || cd.detail.split('\u00b7')[0].trim()) + ' \u00b7 ' + mi + '</span>' +
        '</button>';
    }).join('');
  }

`;

const block = `  function detailText(item) {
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
    return esc(bits.join(' \u00b7 '));
  }

  function sideText(item) {
    var t = item.task, html = '';
    if (!t.once && item.miLeft != null) {
      html += '<span class="rowNum">' + fmtNum(Math.abs(item.miLeft)) + '</span>' +
        '<span class="rowUnit">' + (item.miLeft < 0 ? 'mi past' : 'mi to go') + '</span>';
    }
    if (item.dueDate) html += '<span class="rowDate">' + fmtMonthYear(item.dueDate) + '</span>';
    if (!html) html = '<span class="rowNum">\u2014</span><span class="rowUnit">open</span>';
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
        'role="checkbox" aria-checked="false" aria-label="Mark ' + esc(t.name) + ' done">' +
        '<span class="box" aria-hidden="true"></span></button>' +
      '<div class="rowMain">' +
        '<div class="rowName">' + esc(t.name) +
          (t.src ? '<span class="srcLbl">' + esc(t.src) + '</span>' : '') + labels +
        '</div>' +
        '<div class="rowDetail">' + detailText(item) + '</div>' +
        note +
      '</div>' +
      '<div class="rowSide">' + sideText(item) + '</div>' +
    '</article>';
  }

  function renderChecklist() {
    var items = allItems().filter(function (x) { return x.status; });
    var due = items.filter(function (x) { return x.status === 'overdue' || x.status === 'duenow'; });
    var coming = items.filter(function (x) { return x.status === 'upcoming'; });
    function byKey(a, b) { return sortKey(a) - sortKey(b); }
    due.sort(byKey);
    coming.sort(byKey);

    var c = car();
    var html = '<div class="printHead"><strong>' + esc(def().name) + '</strong> \u2014 ' + fmtNum(c.mileage) + ' mi \u2014 ' +
      (c.schedule === 'severe' ? 'severe' : 'normal') + ' schedule \u2014 printed ' + fmtDate(todayISO()) + '</div>';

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

`;

cut('  function renderTabs() {', '  function renderMileage() {', head);
cut('  function dueText(item) {', '  function renderSpecs() {', block);

sub("    $('mileageDate').value = c.mileageDate || todayISO();",
    "    $('mileageBig').textContent = c.mileage ? fmtNum(c.mileage) : '0';\n    $('mileageDate').value = c.mileageDate || todayISO();");
sub('    renderTabs();\n', '    renderCarHead();\n');
sub('    renderTabs(); renderMileage(); renderChecklist(); renderOdo();',
    '    renderCarHead(); renderMileage(); renderChecklist(); renderOdo();');

fs.writeFileSync(p, s, 'utf8');
console.log('patched app.js');
