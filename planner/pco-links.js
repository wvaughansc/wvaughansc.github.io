/* Will's Planner — "Open in Planning Center" on each Planning Center plan.
   Uses the plan's real Planning Center address: the link the feed sends, or
   Planning Center's own plan page built from the plan's real id. Plans come
   from the live feed; nothing is invented and nothing is written to PCO. */
(function () {
  'use strict';

  var S = window.PlannerStore;
  if (!S || !S.feed) return;
  var U = S.util;

  function planUrl(p) {
    if (!p) return '';
    if (typeof p.url === 'string' && /^https:\/\/([a-z0-9-]+\.)?planningcenteronline\.com\//i.test(p.url.trim())) {
      return p.url.trim();
    }
    var id = p.id != null ? String(p.id).trim() : '';
    if (!/^\d{3,12}$/.test(id)) return '';
    return 'https://services.planningcenteronline.com/plans/' + id;
  }

  function enhance() {
    var body = document.getElementById('worshipBody');
    if (!body) return;
    if (!S.feed.hasLive('pco')) return;
    var today = U.todayISO();
    var plans = S.feed.pcoPlans().filter(function (p) {
      return p && U.isDate(p.date) && p.date >= today.slice(0, 8) + '01';
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).slice(0, 10);
    var cards = body.querySelectorAll('article.su--pco');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i], p = plans[i];
      if (!p) continue;
      var url = planUrl(p);
      if (!url) continue;
      var a = card.querySelector('a.pcoopen');
      if (a && a.getAttribute('href') === url) continue;
      if (a) a.remove();
      a = document.createElement('a');
      a.className = 'pcoopen';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', 'Open ' + (p.title || 'this plan') + ' in Planning Center (opens in a new tab)');
      a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5"/></svg><span>Open in Planning Center</span>';
      card.appendChild(a);
    }
  }

  function start() {
    var body = document.getElementById('worshipBody');
    if (window.MutationObserver && body) {
      var queued = false;
      var mo = new MutationObserver(function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () { queued = false; enhance(); });
      });
      mo.observe(body, { childList: true });
    }
    if (S.feed.onUpdate) S.feed.onUpdate(function () { setTimeout(enhance, 0); });
    if (window.PlannerUI && window.PlannerUI.registerRerender) window.PlannerUI.registerRerender(function () { enhance(); });
    enhance();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
