/* Account card: who is signed in, set a password, sign out on this device,
   and (for the owner) the small list of emails allowed to open the planner. */
window.PlannerAccount = (function (global) {
  'use strict';
  var S = global.PlannerStore, A = global.PlannerAuth;
  var TABS = [
    { id: 'calendar', label: 'Calendar' }, { id: 'worship', label: 'Worship' }, { id: 'home', label: 'House & car' },
    { id: 'family', label: 'Family' }, { id: 'tasks', label: 'Tasks' }, { id: 'habits', label: 'Habits' },
    { id: 'budget', label: 'Budget' }, { id: 'goals', label: 'Goals' }
  ];
  var people = null, role = '', me = '', note = '', noteBad = false, busy = false, started = false;
  var pwNote = '', pwBad = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $id(id) { return document.getElementById(id); }
  function toast(msg) {
    if (global.PlannerUI && global.PlannerUI.toast) global.PlannerUI.toast(msg);
  }
  function emailPrefix(email) {
    return String(email || '').split('@')[0] || 'Name';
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
      '<div class="accessblock pwblock"><p class="syncnote accessblock__title">Password</p>' +
        '<p class="accessnote accessnote--top">Set a password once. After that you sign in with your email and password, with no email needed. It works on every device. Each person sets their own password.</p>' +
        '<form id="pwForm" class="pwform" novalidate autocomplete="off">' +
          '<input id="pwInput" class="field__input syncinput" type="password" autocomplete="new-password" placeholder="New password (8+ characters)" aria-label="New password" minlength="8"' + (busy ? ' disabled' : '') + '>' +
          '<button type="submit" class="btn btn--ghost btn--sm"' + (busy ? ' disabled' : '') + '>Save password</button>' +
        '</form>' +
        '<p class="accessnote' + (pwBad ? ' is-bad' : '') + '" role="status">' + esc(pwNote || 'No password set yet. You can still sign in with an email link.') + '</p>' +
      '</div>' +
      '<div class="syncrow"><button type="button" class="btn btn--ghost btn--sm" data-action="account-signout"' + (busy ? ' disabled' : '') + '>Sign out on this device</button></div>';
    if (role === 'owner' && Array.isArray(people)) {
      function boxes(email, chosen) {
        return '<div class="tabpicks" role="group" aria-label="Tabs for ' + esc(email) + '">' + TABS.map(function (t) {
          return '<label class="tabpick"><input type="checkbox" data-tabpick="' + t.id + '" data-email="' + esc(email) + '"' +
            (chosen.indexOf(t.id) !== -1 ? ' checked' : '') + (busy ? ' disabled' : '') + '><span>' + esc(t.label) + '</span></label>';
        }).join('') + '</div>';
      }
      html += '<div class="accessblock"><p class="syncnote accessblock__title">People with access</p>' +
        '<p class="accessnote accessnote--top">Names show in the Home greeting. Leave a name empty to use the part of the email before the @. Tick the tabs each person can open. Changes save at once. People without a tick cannot sign in.</p>' +
        '<ul class="accesslist">' + people.map(function (p) {
          var own = p.role === 'owner';
          var chosen = Array.isArray(p.tabs) ? p.tabs : [];
          return '<li class="accessrow"><div class="accessrow__top"><span class="accessmail">' + esc(p.email) + '</span>' +
            (own ? '<span class="pill is-soon">Owner \u00b7 all tabs</span>' : '<button type="button" class="delbtn" data-action="access-remove" data-email="' + esc(p.email) + '" aria-label="Remove access for ' + esc(p.email) + '"' + (busy ? ' disabled' : '') + '>Remove</button>') +
            '</div>' +
            '<label class="namefield"><span class="namefield__label">Greeting name</span>' +
              '<input class="field__input syncinput nameinput" type="text" maxlength="40" autocomplete="off" spellcheck="false" data-nameinput data-email="' + esc(p.email) + '" value="' + esc(p.name || '') + '" placeholder="' + esc(emailPrefix(p.email)) + '" aria-label="Name shown in the greeting for ' + esc(p.email) + '"' + (busy ? ' disabled' : '') + '>' +
            '</label>' + (own ? '' : boxes(p.email, chosen)) + '</li>';
        }).join('') + '</ul>' +
        '<form id="accessForm" class="accessadd" novalidate autocomplete="off">' +
          '<input id="accessEmailInput" class="field__input syncinput" type="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="Add a person by email" aria-label="Email to allow">' +
          '<label class="namefield"><span class="namefield__label">Name for the greeting (optional)</span>' +
            '<input id="accessNameInput" class="field__input syncinput nameinput" type="text" maxlength="40" autocomplete="off" spellcheck="false" placeholder="e.g. Kala" aria-label="Name for the new person"></label>' +
          '<div class="tabpicks tabpicks--new" role="group" aria-label="Tabs for the new person">' + TABS.map(function (t) {
            return '<label class="tabpick"><input type="checkbox" id="newtab-' + t.id + '" data-newtab="' + t.id + '"><span>' + esc(t.label) + '</span></label>';
          }).join('') + '</div>' +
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

  function savePassword() {
    if (busy || !A || !A.setPassword) return;
    var inp = $id('pwInput');
    var pw = inp ? inp.value : '';
    if (String(pw).length < 8) {
      pwNote = 'Use at least 8 characters for the password.';
      pwBad = true;
      render();
      return;
    }
    busy = true;
    pwNote = '';
    pwBad = false;
    render();
    A.setPassword(pw).then(function (res) {
      busy = false;
      if (res && res.ok) {
        pwNote = 'Password saved. Next time, sign in with your email and password. Keep it somewhere safe.';
        pwBad = false;
        toast('Password saved');
      } else {
        pwNote = (res && res.message) || 'Could not save the password. Try again.';
        pwBad = true;
        toast('Could not save the password');
      }
      render();
    }).catch(function () {
      busy = false;
      pwNote = 'Could not reach the sign-in service. Try again.';
      pwBad = true;
      render();
    });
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
    var newTabs = TABS.map(function (t) { return t.id; }).filter(function (id) {
      var box = $id('newtab-' + id);
      return !!(box && box.checked);
    });
    var nameInp = $id('accessNameInput');
    var newName = nameInp ? nameInp.value.trim() : '';
    busy = true;
    note = '';
    noteBad = false;
    render();
    S.budgetApi.call('access-add', { email: email, name: newName, tabs: newTabs }).then(function (res) {
      busy = false;
      if (res && res.ok) {
        people = res.people || people;
        var added = people.filter(function (p) { return p.email === email; })[0];
        var label = added && added.name ? ' as ' + added.name : '';
        note = newTabs.length
          ? 'Added ' + email + label + ' with ' + newTabs.length + (newTabs.length === 1 ? ' tab.' : ' tabs.') + ' They can sign in with this email.'
          : 'Added ' + email + label + ' with no tabs yet. Tick the tabs they can open.';
        noteBad = false;
        var input = $id('accessEmailInput');
        if (input) input.value = '';
        var nameInput = $id('accessNameInput');
        if (nameInput) nameInput.value = '';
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

  function setName(email, raw) {
    if (busy || !email) return;
    var person = (people || []).filter(function (p) { return p.email === email; })[0];
    var name = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, 40);
    if (person && (person.name || '') === name) return;
    busy = true;
    note = '';
    noteBad = false;
    render();
    S.budgetApi.call('access-name', { email: email, name: name }).then(function (res) {
      busy = false;
      if (res && res.ok) {
        people = res.people || people;
        note = name
          ? 'Saved the greeting name for ' + email + '.'
          : 'Cleared the name for ' + email + '. The greeting uses the part before the @.';
        noteBad = false;
        toast('Name saved');
        if (A && A.email && A.email() === email && A.refreshAccess) A.refreshAccess();
      } else {
        note = (res && res.message) || 'Could not save that name. Try again.';
        noteBad = true;
        toast('Could not save that name');
      }
      render();
    }).catch(function () {
      busy = false;
      note = 'Could not reach the planner server. Try again.';
      noteBad = true;
      render();
    });
  }

  function setTabs(email, tabs) {
    if (busy || !email) return;
    busy = true;
    note = '';
    noteBad = false;
    render();
    S.budgetApi.call('access-tabs', { email: email, tabs: tabs }).then(function (res) {
      busy = false;
      if (res && res.ok) {
        people = res.people || people;
        note = tabs.length
          ? 'Saved tabs for ' + email + '.'
          : 'Saved. ' + email + ' has no tabs now and cannot sign in.';
        noteBad = false;
        toast('Tab access saved');
      } else {
        note = (res && res.message) || 'Could not change tab access. Try again.';
        noteBad = true;
        toast('Could not change tab access');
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
    if (!f) return;
    if (f.id === 'pwForm') { e.preventDefault(); savePassword(); return; }
    if (f.id !== 'accessForm') return;
    e.preventDefault();
    addPerson();
  }
  function onChange(e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    if ('nameinput' in t.dataset) { setName(t.dataset.email || '', t.value); return; }
    if (!t.dataset.tabpick) return;
    var email = t.dataset.email || '';
    var person = (people || []).filter(function (p) { return p.email === email; })[0];
    if (!person) return;
    var cur = Array.isArray(person.tabs) ? person.tabs.slice() : [];
    var id = t.dataset.tabpick;
    if (t.checked) { if (cur.indexOf(id) === -1) cur.push(id); }
    else cur = cur.filter(function (x) { return x !== id; });
    var order = TABS.map(function (x) { return x.id; });
    cur.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
    setTabs(email, cur);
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
    document.addEventListener('change', onChange);
    if (global.PlannerUI && global.PlannerUI.registerRerender) global.PlannerUI.registerRerender(render);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  return { render: render, reload: loadAccess };
})(window);
