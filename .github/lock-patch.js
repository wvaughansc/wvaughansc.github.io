/* One-off: remove the VIN and tag from the source files and read them from the
   encrypted vault instead. Run by .github/workflows/lock-patch.yml, then deleted. */
const fs = require('fs');
const path = require('path');

function rep(file, from, to) {
  const p = path.join(process.cwd(), 'car-maintenance', file);
  const src = fs.readFileSync(p, 'utf8');
  const hits = src.split(from).length - 1;
  if (hits !== 1) throw new Error('pattern count ' + hits + ' in ' + file + ': ' + from.slice(0, 70));
  fs.writeFileSync(p, src.replace(from, to));
  console.log('patched', file, '->', from.split('\n')[0].trim().slice(0, 50));
}

/* ---------- app.js ---------- */
rep('app.js',
  "      tag: '221DQH',\n      vin: '5TFRM5F17DX055907',",
  "      tag: '',\n      vin: '',");

rep('app.js',
  "        ['Coolant', 'Toyota Super Long Life, 50/50 premix'],\n        ['Tag', '221DQH']",
  "        ['Coolant', 'Toyota Super Long Life, 50/50 premix']");

rep('app.js',
  "      tag: '',\n      vin: '5FNRL5H98CB024809',",
  "      tag: '',\n      vin: '',");

rep('app.js',
  "  var CAR_ORDER = ['tundra', 'odyssey'];\n",
  "  var CAR_ORDER = ['tundra', 'odyssey'];\n" +
  "\n" +
  "  /* VIN and tag are not in this file. The password gate decrypts them into\n" +
  "     localStorage or sessionStorage as carVault.v1, and we read them here. */\n" +
  "  (function applyVault() {\n" +
  "    var v = null;\n" +
  "    try {\n" +
  "      var raw = localStorage.getItem('carVault.v1') || sessionStorage.getItem('carVault.v1') || '';\n" +
  "      v = raw ? JSON.parse(raw) : null;\n" +
  "    } catch (e) { v = null; }\n" +
  "    if (!v) return;\n" +
  "    CAR_ORDER.forEach(function (id) {\n" +
  "      if (!v[id]) return;\n" +
  "      if (v[id].vin) CARS[id].vin = v[id].vin;\n" +
  "      if (typeof v[id].tag === 'string') CARS[id].tag = v[id].tag;\n" +
  "    });\n" +
  "  })();\n");

rep('app.js',
  "    $('carSub').textContent = d.detail + ' \u00b7 VIN ' + d.vin;",
  "    $('carSub').textContent = d.detail + (d.vin ? ' \u00b7 VIN ' + d.vin : '');");

rep('app.js',
  "    $('specsBody').innerHTML = '<dl class=\"specGrid\">' + rows +\n" +
  "      '<div class=\"spec\" style=\"grid-column:1/-1\"><dt>VIN</dt>' +\n" +
  "      '<dd><div class=\"vinRow\"><span class=\"mono\" id=\"vinText\">' + esc(d.vin) + '</span>' +\n" +
  "      '<button type=\"button\" class=\"copyBtn\" data-action=\"copy-vin\">Copy</button></div></dd></div>' +\n" +
  "      '</dl>';",
  "    var tagRow = d.tag\n" +
  "      ? '<div class=\"spec\"><dt>Tag</dt><dd class=\"mono\">' + esc(d.tag) + '</dd></div>'\n" +
  "      : '';\n" +
  "    var vinRow = d.vin\n" +
  "      ? '<div class=\"spec\" style=\"grid-column:1/-1\"><dt>VIN</dt>' +\n" +
  "        '<dd><div class=\"vinRow\"><span class=\"mono\" id=\"vinText\">' + esc(d.vin) + '</span>' +\n" +
  "        '<button type=\"button\" class=\"copyBtn\" data-action=\"copy-vin\">Copy</button></div></dd></div>'\n" +
  "      : '';\n" +
  "    $('specsBody').innerHTML = '<dl class=\"specGrid\">' + rows + tagRow + vinRow +\n" +
  "      '</dl>';");

/* ---------- parts.js ---------- */
rep('parts.js',
  "      vin: '5TFRM5F17DX055907',\n      parts: [",
  "      vin: '',\n      parts: [");

rep('parts.js',
  "      vin: '5FNRL5H98CB024809',\n      parts: [",
  "      vin: '',\n      parts: [");

rep('parts.js',
  "  var ORDER = ['tundra', 'odyssey'];\n",
  "  var ORDER = ['tundra', 'odyssey'];\n" +
  "\n" +
  "  /* The VIN comes from the password gate, not this file. */\n" +
  "  (function applyVault() {\n" +
  "    var v = null;\n" +
  "    try {\n" +
  "      var raw = localStorage.getItem('carVault.v1') || sessionStorage.getItem('carVault.v1') || '';\n" +
  "      v = raw ? JSON.parse(raw) : null;\n" +
  "    } catch (e) { v = null; }\n" +
  "    if (!v) return;\n" +
  "    ORDER.forEach(function (id) { if (v[id] && v[id].vin) CARS[id].vin = v[id].vin; });\n" +
  "  })();\n");

rep('parts.js',
  "    $('vinLine').textContent = car.name + ' \u00b7 VIN ' + car.vin;",
  "    $('vinLine').textContent = car.name + (car.vin ? ' \u00b7 VIN ' + car.vin : '');");

/* ---------- checks ---------- */
for (const f of ['app.js', 'parts.js']) {
  const text = fs.readFileSync(path.join(process.cwd(), 'car-maintenance', f), 'utf8');
  for (const secret of ['5TFRM5F17DX055907', '5FNRL5H98CB024809', '221DQH']) {
    if (text.includes(secret)) throw new Error(secret + ' still in ' + f);
  }
}
console.log('ok: no personal detail left in the source');
