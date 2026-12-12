/* One-off: align the coming-up class name with app.js, style empty states, sort overdue first. */
const fs = require('fs');

const cssPath = 'car-maintenance/styles.css';
let css = fs.readFileSync(cssPath, 'utf8');

if (css.indexOf('.row.is-coming') === -1 && css.indexOf('.row.is-upcoming') === -1) {
  console.error('coming-up rule missing');
  process.exit(1);
}
css = css.split('.row.is-coming').join('.row.is-upcoming');
css += '\n/* empty states in history and odometer */\n.empty {\n  background: var(--dim);\n  border: 1px solid var(--line-soft);\n  border-radius: var(--radius);\n  padding: 14px;\n  color: var(--muted);\n  font-size: 13px;\n}\n';
fs.writeFileSync(cssPath, css, 'utf8');

const jsPath = 'car-maintenance/app.js';
let js = fs.readFileSync(jsPath, 'utf8');
const oldB = "    function byKey(a, b) { return sortKey(a) - sortKey(b); }";
const newB = "    function byKey(a, b) {\n      function rank(x) { return x.status === 'overdue' ? 0 : x.status === 'upcoming' ? 2 : 1; }\n      return rank(a) - rank(b) || sortKey(a) - sortKey(b);\n    }";
if (js.indexOf(oldB) === -1) {
  console.error('byKey anchor missing');
  process.exit(1);
}
js = js.replace(oldB, newB);
fs.writeFileSync(jsPath, js, 'utf8');
console.log('fixed');
