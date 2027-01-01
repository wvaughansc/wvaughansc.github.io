/* Will's Planner — small motion touches: a short spring pulse when a button
   or card is pressed. Everything is off when the device asks for reduced
   motion. Page slides are in layout.js and the styles. */
(function () {
  'use strict';
  function reduce() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  var SEL = 'button, .hubcard, .tab, .topnav__link, .calcell, .habcell, .foldbtn, .check, .footlink';
  function clearEl(el) {
    if (el && el._pulseT) { clearTimeout(el._pulseT); el._pulseT = null; }
  }
  function pop(t) {
    if (!t || t.disabled || reduce()) return;
    if (t.classList.contains('is-pulse')) {
      t.classList.remove('is-pulse');
      void t.offsetWidth;
    }
    t.classList.add('is-pulse');
    clearEl(t);
    t._pulseT = setTimeout(function () { t.classList.remove('is-pulse'); t._pulseT = null; }, 340);
  }
  function pulse(e) {
    var t = e.target && e.target.closest ? e.target.closest(SEL) : null;
    pop(t);
  }
  function onEnd(e) {
    if (e.animationName !== 'press-pop') return;
    var t = e.target && e.target.classList && e.target.classList.contains('is-pulse') ? e.target : null;
    if (t) { t.classList.remove('is-pulse'); clearEl(t); }
  }
  document.addEventListener('pointerdown', pulse, { passive: true });
  document.addEventListener('animationend', onEnd);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (t) pop(t);
  });
})();
