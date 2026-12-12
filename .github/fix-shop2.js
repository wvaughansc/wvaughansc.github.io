/* One-off: print-friendly cards, one checkbox colour. */
const fs = require('fs');
const p = 'car-maintenance/styles.css';
let css = fs.readFileSync(p, 'utf8');
const remove = [
  '.row.is-due .tick .box { border-color: var(--text); }\n',
  '.row.is-upcoming .tick .box { border-color: #4A4F55; }\n'
];
remove.forEach(function (line) {
  if (css.indexOf(line) === -1) { console.error('missing: ' + line); process.exit(1); }
  css = css.replace(line, '');
});
css += '\n/* ---------- print: neutral cards ---------- */\n@media print {\n  .card, details.card, details.card > summary, .specGrid, .spec, .hist, .rowEmpty {\n    background: #fff !important;\n    color: #000 !important;\n    border-color: #bbb !important;\n  }\n  .spec dt, .spec dd, .count, .chev, .histName, .histMeta, .histNote, .srcLbl, .stmt, .tiny, .foot p { color: #000 !important; }\n  .copyBtn, .iconBtn, .empty { display: none !important; }\n}\n';
fs.writeFileSync(p, css, 'utf8');
console.log('fixed css');
