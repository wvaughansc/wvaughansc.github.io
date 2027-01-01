/* Will's Planner — budget category and merchant-rule helpers plus the HTML
   for the categories card and the remembered-merchants card. Loaded before
   budget.js. Pure helpers: no network, no storage. */
window.PlannerBudgetCats = (function () {
  'use strict';

  var PALETTE = ['#5cc08b', '#7ad6a6', '#7fb5d8', '#d9b56b', '#e69a63', '#e58a7a', '#c9a6e6', '#cf8fb0', '#8fc7a6', '#f2c684', '#a3b6c9'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function money(n) {
    var v = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
    var s = v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (Number(n) < 0 ? '-' : '') + '$' + s;
  }
  function icon(name) {
    return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  /* Default categories, keeping monthly amounts already saved on this device. */
  function defaultCats(S) {
    var lim = {};
    S.getState().budget.forEach(function (b) { lim[b.cat] = b.limit || 0; });
    return S.BUDGET_CATS.map(function (c, i) {
      return { id: c.id, label: c.label, amount: lim[c.id] || 0, color: c.color || PALETTE[i % PALETTE.length] };
    });
  }
  function findCat(id, list) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  /* An auto or rule category the user removed falls back to 'other'. */
  function fitCat(id, list) {
    if (id === 'ignore') return 'ignore';
    if (findCat(id, list)) return id;
    if (findCat('other', list)) return 'other';
    return list.length ? list[0].id : 'ignore';
  }
  /* Plaid personal finance category -> one of our budget categories.
     Money in and transfers are not spending, so they are skipped ('ignore'). */
  function autoCat(primary, detailed) {
    var p = String(primary || '').toUpperCase();
    var d = String(detailed || '').toUpperCase();
    if (!p) return 'other';
    if (p === 'INCOME' || p === 'TRANSFER_IN' || p === 'TRANSFER_OUT') return 'ignore';
    if (p === 'LOAN_PAYMENTS') return d.indexOf('MORTGAGE') !== -1 ? 'bills' : 'ignore';
    if (p === 'FOOD_AND_DRINK') return d.indexOf('GROCERIES') !== -1 ? 'groceries' : 'dining';
    if (p === 'TRANSPORTATION') return 'transport';
    if (p === 'RENT_AND_UTILITIES' || p === 'INSURANCE' || p === 'BANK_FEES') return 'bills';
    if (p === 'GENERAL_MERCHANDISE') return d.indexOf('SUPERSTORE') !== -1 ? 'groceries' : 'shopping';
    if (p === 'HOME_IMPROVEMENT') return 'home';
    if (p === 'ENTERTAINMENT' || p === 'TRAVEL') return 'fun';
    if (p === 'EDUCATION') return 'family';
    if (p === 'MEDICAL') return 'health';
    if (p === 'PERSONAL_CARE') return 'shopping';
    if (p === 'GOVERNMENT_AND_NON_PROFIT') return 'giving';
    return 'other';
  }
  function ruleFor(rules, t, S) {
    var k = S.budget.ruleKey(t.merchant, t.name);
    if (!k) return null;
    for (var i = 0; i < rules.length; i++) if (rules[i] && rules[i].k === k) return rules[i];
    return null;
  }
  /* Order: pick on this transaction, then merchant rule, then bank category. */
  function pickCat(t, ov, list, rules, S) {
    var manual = ov[t.id];
    if (manual && (manual === 'ignore' || findCat(manual, list))) return { cat: manual, why: 'manual' };
    var r = ruleFor(rules, t, S);
    if (r && (r.cat === 'ignore' || findCat(r.cat, list))) return { cat: r.cat, why: 'rule' };
    var auto = autoCat(t.primary, t.detailed);
    if (auto === 'ignore') return { cat: 'ignore', why: 'auto' };
    return { cat: fitCat(auto, list), why: 'auto' };
  }

  function swatches(name, chosen, change, extra) {
    return PALETTE.map(function (col) {
      return '<label class="swatch"><input type="radio" name="' + name + '" value="' + col + '" data-change="' + change + '"' + (extra || '') + (col === chosen ? ' checked' : '') + '><span style="background:' + col + '"></span></label>';
    }).join('');
  }

  /* o = { list, byCat, limits, pickColorFor, newColor, warn } */
  function catsCard(o) {
    var list = o.list;
    var rows = list.map(function (c) {
      var lim = Number(o.limits[c.id]) || 0;
      var spent = Number(o.byCat[c.id]) || 0;
      var pct = lim > 0 ? Math.min(100, Math.round(spent / lim * 100)) : 0;
      var over = lim > 0 && spent > lim;
      var cls = 'bcat' + (over ? ' is-over' : '') + (lim > 0 || spent ? '' : ' is-idle');
      var meta = lim > 0
        ? '<span>' + (over ? '<b>' + money(spent - lim) + ' over</b>' : '<b>' + money(lim - spent) + ' left</b>') + '</span><span>' + money(spent) + ' of ' + money(lim) + '</span>'
        : '<span>' + (spent ? money(spent) + ' spent' : 'No spending yet') + '</span><span>No amount set</span>';
      var pick = o.pickColorFor === c.id
        ? '<div class="colorpick bcat__colors" role="radiogroup" aria-label="Color for ' + esc(c.label) + '">' + swatches('bcatColor', c.color || PALETTE[0], 'catColor', ' data-id="' + esc(c.id) + '"') + '</div>'
        : '';
      return '<li class="' + cls + '" data-cat="' + esc(c.id) + '">' +
        '<div class="bcat__top">' +
          '<button type="button" class="bcat__dot" style="background:' + esc(c.color || '#8fc7a6') + '" data-action="cat-pick-color" data-id="' + esc(c.id) + '" aria-label="Change color for ' + esc(c.label) + '" aria-expanded="' + (o.pickColorFor === c.id ? 'true' : 'false') + '"></button>' +
          '<input class="bcat__nm" type="text" maxlength="30" autocomplete="off" data-change="catName" data-id="' + esc(c.id) + '" value="' + esc(c.label) + '" aria-label="Name for category ' + esc(c.label) + '">' +
          '<label class="bcat__limit">$<input type="text" inputmode="decimal" autocomplete="off" data-change="budgetLimit" data-cat="' + esc(c.id) + '" value="' + (lim > 0 ? esc(String(lim)) : '') + '" placeholder="0" aria-label="Monthly amount for ' + esc(c.label) + '"></label>' +
          '<button type="button" class="delbtn" data-action="cat-remove" data-id="' + esc(c.id) + '" aria-label="Remove category ' + esc(c.label) + '">' + icon('trash') + '</button>' +
        '</div>' + pick +
        (lim > 0 ? '<div class="bbar bcat__bar' + (over ? ' is-over' : (pct >= 80 ? ' is-warm' : '')) + '"><i style="width:' + pct + '%"></i></div>' : '') +
        '<div class="bcat__meta">' + meta + '</div></li>';
    }).join('');
    var addForm = '<div class="bcatadd">' +
      '<p class="sublabel">Add a category</p>' +
      '<div class="bcatadd__row">' +
        '<input id="newCatName" class="field__input" type="text" maxlength="30" autocomplete="off" placeholder="Name, e.g. Kids" enterkeyhint="done">' +
        '<label class="bcat__limit">$<input id="newCatAmount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Monthly amount for the new category"></label>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="cat-add">' + icon('plus') + ' Add</button>' +
      '</div>' +
      '<div class="colorpick" id="newCatColors" role="radiogroup" aria-label="New category color">' + swatches('newCatColor', o.newColor, 'newCatColor', '') + '</div>' +
      '</div>';
    return '<div class="bsec"><div class="budget__head"><p class="budget__title">Budget categories</p></div>' +
      (o.warn || '') +
      (list.length ? '<ul class="blist">' + rows + '</ul>' : '<p class="empty empty--sm">No categories yet. Add one below.</p>') +
      addForm + '</div>';
  }

  /* o = { rules, list } */
  function rulesCard(o) {
    var rs = o.rules;
    if (!rs.length) return '';
    var list = o.list;
    var rows = rs.map(function (r) {
      var opts = list.map(function (c) { return '<option value="' + esc(c.id) + '"' + (r.cat === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') +
        '<option value="ignore"' + (r.cat === 'ignore' ? ' selected' : '') + '>Do not count</option>';
      return '<li class="brule"><div class="brule__main"><span class="brule__name">' + esc(r.label || r.k) + '</span>' +
        '<span class="brule__meta">New charges sort here by themselves</span></div>' +
        '<select class="typesel btx__cat" data-change="ruleCat" data-k="' + esc(r.k) + '" aria-label="Category for ' + esc(r.label || r.k) + '">' + opts + '</select>' +
        '<button type="button" class="delbtn" data-action="rule-remove" data-k="' + esc(r.k) + '" aria-label="Forget ' + esc(r.label || r.k) + '">' + icon('trash') + '</button></li>';
    }).join('');
    var FL = window.PlannerFold;
    return '<div class="bsec"><div class="budget__head"><p class="budget__title">Remembered merchants</p><span class="pill">' + rs.length + '</span></div>' +
      '<p class="budget__lead">When you pick a category for a charge, the page remembers the merchant. New charges from the same merchant sort into that category.</p>' +
      '<ul class="btxlist' + (FL ? ' foldlist' + FL.cls('budget-rules') : '') + '"' + (FL ? FL.listAttrs('budget-rules', 'budgetRulesList') : '') + '>' + rows + '</ul>' +
      (FL ? FL.button('budget-rules', rs.length, 'budgetRulesList', 'merchants') : '') + '</div>';
  }

  return {
    PALETTE: PALETTE,
    defaultCats: defaultCats,
    autoCat: autoCat,
    findCat: findCat,
    fitCat: fitCat,
    ruleFor: ruleFor,
    pickCat: pickCat,
    catsCard: catsCard,
    rulesCard: rulesCard
  };
})();
