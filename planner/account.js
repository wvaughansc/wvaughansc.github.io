/* Account card: who is signed in, sign out on this device, and (for the owner)
   the small list of emails allowed to open the planner. */
window.PlannerAccount = (function (global) {
  'use strict';
  var S = global.PlannerStore, A = global.PlannerAuth;
  var people = null, role = '', me = '', note = '', noteBad = false, busy = false, started = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $id(id) { return document.getElementById(id); }
  function toast(msg) {
    if (global.PlannerUI && global.PlannerUI.toast) global.PlannerUI.toast(msg);
  }

  function render() {
    var el = $id('accountCard');
    if (!el || !A || !A.isSignedIn()) return;
    var typed = '';
    var act = document.activeElement;
    if (act && act.id === 'accessEmailInput') typed = act.value;
    var email = me || A.email();
    var html = '<div class="feedbar__head"><p class="feedbar__title">Account</p></div>' +
      '<p class="syncnote">Signed in as <strong>' + esc(email) + '</strong>. This device stays signed in.</p>' +
      '<div class="syncrow"><button type="button" class="btn btn--ghost btn--sm" data-action="account-signout"' + (busy ? ' disabled' : '') + '>Sign out on this device</button></div>';
    if (role === 'owner' && Array.isArray(people)) {
      html += '<div class="accessblock"><p class="syncnote accessblock__title">People with access</p>' +
        '<ul class="accesslist">' + people.map(function (p) {
          var own = p.role === 'owner';
          return '<li><span class="accessmail">' + esc(p.email) + '</span>' +
            (own ? '<span class="pill is-soon">Owner</span>' : '<button type="button" class="delbtn" data-action="access-remove" data-email="' + esc(p.email) + '" aria-label="Remove access for ' + esc(p.email) + '"' + (busy ? ' disabled' : '') + '>Remove</button>') +
            '</li>';
        }).join('') + '</ul>' +
        '<form id="accessForm" class="accessadd" novalidate autocomplete="off">' +
          '<input id="accessEmailInput" class="field__input syncinput" type="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="Add a person by email" aria-label="Email to allow">' +
          '<button type="submit" class="btn btn--ghost btn--sm"' + (busy ? ' disabled' : '') + '>Add person</button>' +
        '</form>' +
        '<p class="accessnote' + (noteBad ? ' is-bad' : '') + '" role="status">' + esc(note || 'They sign in with this email and a one-time sign-in email.') + '</p></div>';
    }
    el.innerHTML = html;
    var inp = $id('accessEmailInput');
    if (inp && typed) inp.value = typed;
  }

  function loadAccess() {
    if (!S || !S.budgetApi || !A || !A.isSignedIn()) return;
    S.budgetApi.call('access-list').then(function (res) {
      if (res && res.ok) {
        people = res.people || [];
        role = res.role || '';
        me = res.me || A.email();
      } else if (res && res.code === 'forbidden') {
        role = 'member';
        people = null;
      }
      render();
    }).catch(function () {});
  }

  function addPerson() {
    if (busy) return;
    var inp = $id('accessEmailInput');
    var email = inp ? inp.value.trim().toLowerCase() : '';
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
      note = 'Enter a valid email address.';
      noteBad = true;
      render();
      return;
    }
    busy = true;
    note = '';
    noteBad = false;
    render();
    S.budgetApi.call('access-add', { email: email }).then(function (res) {
      busy = false;
      if (res && res.ok) {
        people = res.people || people;
        note = 'Added ' + email + '. They can now sign in with this email.';
        noteBad = false;
        var input = $id('accessEmailInput');
        if (input) input.value = '';
        toast('Access added');
      } else {
        note = (res && res.message) || 'Could not add that person. Try again.';
        noteBad = true;
        toast('Could not add that person');
      }
      render();
    }).catch(function () {
      busy = false;
      note = 'Could not reach the planner server. Try again.';
      noteBad = true;
      render();
    });
  }

  function removePerson(email) {
    if (busy || !email) return;
    if (!global.confirm('Remove access for ' + email + '? They can no longer open the planner.')) return;
    busy = true;
    note = '';
    noteBad = false;
    render();
    S.budgetApi.call('access-remove', { email: email }).then(function (res) {
      busy = false;
      if (res && res.ok) {
        people = res.people || people;
        note = 'Removed ' + email + '.';
        noteBad = false;
        toast('Access removed');
      } else {
        note = (res && res.message) || 'Could not remove that person. Try again.';
        noteBad = true;
        toast('Could not remove that person');
      }
      render();
    }).catch(function () {
      busy = false;
      note = 'Could not reach the planner server. Try again.';
      noteBad = true;
      render();
    });
  }

  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!t) return;
    var a = t.dataset.action;
    if (a === 'account-signout') {
      if (global.confirm('Sign out on this device? Saved planner data on this device is cleared.')) A.signOut();
    } else if (a === 'access-remove') {
      removePerson(t.dataset.email || '');
    }
  }
  function onSubmit(e) {
    var f = e.target;
    if (!f || f.id !== 'accessForm') return;
    e.preventDefault();
    addPerson();
  }

  function init() {
    if (started) return;
    started = true;
    if (!A || !A.isSignedIn()) return;
    me = A.email();
    render();
    loadAccess();
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    if (global.PlannerUI && global.PlannerUI.registerRerender) global.PlannerUI.registerRerender(render);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  return { render: render, reload: loadAccess };
})(window);
