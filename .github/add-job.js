/* One-off: adds the "Add job" drop-down to the live tracker files.
   Run from the repo root. Exits non-zero if an anchor is not found once. */
const fs = require('fs');
const ROOT = process.env.CH_ROOT || 'car-maintenance';

function edit(file, pairs) {
  const path = ROOT + '/' + file;
  let s = fs.readFileSync(path, 'utf8');
  pairs.forEach(function (pair) {
    const n = s.split(pair[0]).length - 1;
    if (n !== 1) {
      console.error(file + ': expected 1 match, found ' + n + ' for: ' + pair[0].slice(0, 60));
      process.exit(1);
    }
    s = s.replace(pair[0], pair[1]);
  });
  fs.writeFileSync(path, s);
  console.log('patched ' + file);
}

const JS_BLOCK = `  /* ===================================================================== */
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
      .map(evaluate)
      .map(function (it) {
        var at = projectMiles(it);
        return { task: it.task, at: at, left: at == null ? null : at - c.mileage };
      })
      .filter(function (x) { return x.at != null; })
      .sort(function (a, b) { return a.at - b.at; });
  }`;

const JS_RENDER = `  function renderAddJob() {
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

`;

const CSS_BLOCK = `/* ---------- add job ---------- */
.addJob { margin-top: 16px; }
.addJobField { position: relative; margin-top: 8px; }
.addJobField select {
  width: 100%;
  height: 52px;
  padding: 0 38px 0 12px;
  background: var(--btn);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--text);
  font: 700 13.5px/1.35 inherit;
  font-family: inherit;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}
.addJobField select:focus-visible { outline: 2px solid var(--yellow); outline-offset: 2px; }
.addJobChev {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
  color: var(--orange);
  font: 11px/1 var(--mono);
}
.addJobHint { margin-top: 8px; font-size: 12px; line-height: 1.4; color: var(--muted); }

`;

const HTML_BLOCK = `  <div class="addJob">
    <label class="label" for="addJobSelect">Add job</label>
    <div class="addJobField">
      <select id="addJobSelect" aria-describedby="addJobHint"></select>
      <span class="addJobChev" aria-hidden="true">▾</span>
    </div>
    <p class="addJobHint" id="addJobHint"></p>
  </div>

`;

edit('app.js', [
  [
    "  function sortKey(x) {\n    if (x.dueMiles != null) return x.dueMiles;\n    if (x.days != null) return car().mileage + x.days * 40;\n    return 0;\n  }",
    "  function sortKey(x) {\n    if (x.dueMiles != null) return x.dueMiles;\n    if (x.days != null) return car().mileage + x.days * 40;\n    return 0;\n  }\n\n" + JS_BLOCK
  ],
  ['  function renderSpecs() {', JS_RENDER + '  function renderSpecs() {'],
  [
    '    renderSchedule();\n    renderChecklist();\n    renderSpecs();',
    '    renderSchedule();\n    renderChecklist();\n    renderAddJob();\n    renderSpecs();'
  ],
  [
    "  $('saveMileage').addEventListener('click', setMileage);",
    "  $('addJobSelect').addEventListener('change', function () {\n    var id = this.value;\n    this.value = '';\n    if (!id) return;\n    var t = def().tasks.filter(function (x) { return x.id === id; })[0];\n    if (t) openLog(t);\n  });\n\n  $('saveMileage').addEventListener('click', setMileage);"
  ]
]);

edit('styles.css', [
  ['/* ---------- schedule switch ---------- */', CSS_BLOCK + '/* ---------- schedule switch ---------- */'],
  [
    '  .pageHead, .hazard, .mileageCard, .scheduleCard, .actionRow, #dataCard, #odoCard,',
    '  .pageHead, .hazard, .mileageCard, .scheduleCard, .actionRow, .addJob, #dataCard, #odoCard,'
  ]
]);

edit('garage.html', [
  [
    '  <section id="checklist" aria-live="polite"></section>\n\n  <div class="actionRow">',
    '  <section id="checklist" aria-live="polite"></section>\n\n' + HTML_BLOCK + '  <div class="actionRow">'
  ],
  ['<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css?v=2">'],
  ['<script src="app.js"></script>', '<script src="app.js?v=2"></script>']
]);
