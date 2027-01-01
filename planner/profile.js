/* Will's Planner — the signed-in person's own name and device settings.
   - Home greeting: the allowlist name for this person, else the part of the
     email before the @. Applies after every render of the header.
   - A member's tab layout stays on their own device: sync copies for members
     do not carry layout, so a sync must not reset it. */
(function () {
  'use strict';

  var A = window.PlannerAuth;
  var PC = window.PlannerCal;

  function displayName() {
    if (A && A.displayName) return A.displayName() || '';
    if (A && A.email) return String(A.email()).split('@')[0] || '';
    return '';
  }

  function fixGreeting() {
    var g = document.getElementById('greeting');
    if (!g) return;
    var m = /^([^,]+),/.exec(g.textContent || '');
    var greet = m ? m[1] : 'Welcome';
    var name = displayName() || 'there';
    var want = greet + ', ' + name + '.';
    if (g.textContent !== want) g.textContent = want;
  }

  /* Member layout: when a sync doc arrives without layout, keep the layout
     already saved on this device instead of resetting to the default. */
  if (PC && PC.normLayout && !PC.__profileLayout) {
    var origNormLayout = PC.normLayout;
    PC.normLayout = function (src) {
      if (src == null && A && A.role && A.role() === 'member') {
        try {
          var raw = JSON.parse(window.localStorage.getItem('wvPlanner.v1') || 'null');
          var lay = raw && Array.isArray(raw.layout) ? raw.layout[0] : (raw && raw.layout);
          if (lay && typeof lay === 'object') src = lay;
        } catch (e) { /* ignore */ }
      }
      return origNormLayout(src);
    };
    PC.__profileLayout = true;
  }

  function init() {
    fixGreeting();
    window.addEventListener('planner:access', fixGreeting);
    var g = document.getElementById('greeting');
    if (g && typeof window.MutationObserver === 'function') {
      try {
        new window.MutationObserver(fixGreeting).observe(g, { childList: true, characterData: true, subtree: true });
      } catch (e) { /* ignore */ }
    }
    setTimeout(fixGreeting, 0);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();
