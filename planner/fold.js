/* Will's Planner — fold long lists: show the first 10 rows, then a button
   to show the rest or fold them away again. Expanded state lives in memory,
   so a fresh page load starts folded. Lists render all rows; CSS hides rows
   after the 10th while folded, and the button slides the list height. */
window.PlannerFold = (function () {
  'use strict';

  var LIMIT = 10;
  var open = {};

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function isOpen(key) { return open[key] === true; }
  function cls(key) { return isOpen(key) ? '' : ' is-folded'; }
  function listAttrs(key, id) { return ' id="' + esc(id) + '" data-fold-list="' + esc(key) + '"'; }
  function label(key, total) {
    return isOpen(key) ? 'Show fewer' : 'Show ' + (total - LIMIT) + ' more';
  }
  function aria(key, total, noun) {
    return isOpen(key) ? 'Show fewer ' + noun : 'Show all ' + total + ' ' + noun;
  }
  function button(key, total, listId, noun) {
    total = Number(total) || 0;
    noun = noun || 'items';
    if (total <= LIMIT) return '';
    return '<button type="button" class="foldbtn" data-fold="' + esc(key) + '" data-fold-total="' + total + '" data-fold-noun="' + esc(noun) + '" aria-expanded="' + (isOpen(key) ? 'true' : 'false') + '" aria-controls="' + esc(listId) + '" aria-label="' + esc(aria(key, total, noun)) + '">' +
      '<span class="foldbtn__tx" data-fold-text>' + label(key, total) + '</span>' +
      '<svg class="foldbtn__chev" aria-hidden="true"><use href="#i-down"/></svg></button>';
  }

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  /* Slide the list height from the old value to the new value. */
  function slide(el, from, to) {
    if (!el.animate || reduceMotion()) return;
    if (el._foldAnim) { try { el._foldAnim.cancel(); } catch (err) { /* ignore */ } el._foldAnim = null; }
    el.style.overflow = 'hidden';
    var a = el.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 240, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' });
    el._foldAnim = a;
    function done() {
      if (el._foldAnim !== a) return;
      el._foldAnim = null;
      el.style.height = '';
      el.style.overflow = '';
    }
    a.onfinish = done;
    a.oncancel = done;
  }
  function toggle(btn) {
    var key = btn.getAttribute('data-fold');
    var list = document.querySelector('[data-fold-list="' + key + '"]');
    var total = Number(btn.getAttribute('data-fold-total')) || 0;
    var noun = btn.getAttribute('data-fold-noun') || 'items';
    var next = !isOpen(key);
    if (next) open[key] = true; else delete open[key];
    btn.setAttribute('aria-expanded', next ? 'true' : 'false');
    btn.setAttribute('aria-label', aria(key, total, noun));
    var tx = btn.querySelector('[data-fold-text]');
    if (tx) tx.textContent = label(key, total);
    if (!list) return;
    var from = list.getBoundingClientRect().height;
    if (list._foldAnim) {
      list.style.height = from + 'px';
      try { list._foldAnim.cancel(); } catch (err) { /* ignore */ }
      list._foldAnim = null;
    }
    if (next) list.classList.remove('is-folded'); else list.classList.add('is-folded');
    list.style.height = '';
    list.style.overflow = '';
    var to = list.getBoundingClientRect().height;
    slide(list, from, to);
  }
  function onClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-fold]') : null;
    if (btn) toggle(btn);
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', onClick);
  }

  return { LIMIT: LIMIT, isOpen: isOpen, cls: cls, listAttrs: listAttrs, label: label, button: button, toggle: toggle };
})();
