/* Will's Planner — actions on each Planning Center plan card.
   "Update Notes" opens the plan notes panel; "Open in Planning Center" uses
   the plan's real Planning Center address (the link the feed sends, or
   Planning Center's own plan page built from the plan's real id). Plans come
   from the live feed; nothing is invented. */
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

  function actionBox(card) {
    var box = card.querySelector('.pcoactions');
    if (!box) {
      box = document.createElement('div');
      box.className = 'pcoactions';
      card.appendChild(box);
    }
    return box;
  }

  function updateButton(box, p) {
    var id = p && p.id != null ? String(p.id).trim() : '';
    var existing = box.querySelector('button.pcoupdate');
    if (existing && existing.getAttribute('data-plan-id') === id) return;
    if (existing) existing.remove();
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pcoupdate';
    btn.setAttribute('data-action', 'pco-notes-open');
    btn.setAttribute('data-plan-id', id);
    btn.setAttribute('data-plan-date', String(p.date || ''));
    btn.setAttribute('data-plan-title', String(p.title || ''));
    btn.setAttribute('aria-label', 'Update notes for ' + (p.date || 'this plan'));
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.5" width="14" height="17" rx="2.8"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/></svg><span>Update Notes</span>';
    var link = box.querySelector('a.pcoopen');
    if (link) box.insertBefore(btn, link); else box.appendChild(btn);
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
      var id = p.id != null ? String(p.id).trim() : '';
      if (!/^\d{3,12}$/.test(id)) continue;
      var box = actionBox(card);
      var url = planUrl(p);
      var a = box.querySelector('a.pcoopen');
      if (url) {
        if (!a) {
          a = document.createElement('a');
          a.className = 'pcoopen';
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          box.appendChild(a);
        }
        if (a.getAttribute('href') !== url) a.href = url;
        a.setAttribute('aria-label', 'Open ' + (p.title || 'this plan') + ' in Planning Center (opens in a new tab)');
        if (!a.querySelector('span')) {
          a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5"/></svg><span>Open in Planning Center</span>';
        }
      } else if (a) {
        a.remove();
      }
      updateButton(box, p);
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
