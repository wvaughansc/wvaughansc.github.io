/* Sign-in page. Invite-only: there is no sign-up form here. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var auth = window.CarAuth;
  var recovery = /(^|[#&?])type=recovery\b/.test(location.hash + '&' + location.search);

  function say(el, text, bad) {
    var e = $(el);
    if (!e) return;
    e.textContent = text || '';
    e.classList.toggle('bad', !!bad);
  }

  function showForm(which) {
    $('gateForm').hidden = which !== 'login';
    $('forgotForm').hidden = which !== 'forgot';
    $('resetForm').hidden = which !== 'reset';
  }

  showForm('login');

  if (!auth || !auth.client) {
    say('note', (auth && auth.failure) || 'Could not load the sign-in service. Check your connection and reload.', true);
    $('go').disabled = true;
    return;
  }

  auth.client.auth.onAuthStateChange(function (event) {
    if (event === 'PASSWORD_RECOVERY') {
      recovery = true;
      showForm('reset');
      say('resetNote', 'Type a new password for your account.', false);
    }
  });

  auth.client.auth.getSession().then(function (res) {
    var session = res && res.data ? res.data.session : null;
    if (recovery) {
      showForm('reset');
      if (!session) say('resetNote', 'This reset link may have expired. Request a new one from the sign-in page.', true);
      return;
    }
    if (session && session.user) location.replace('garage.html');
  }).catch(function () {});

  /* Sign in */
  $('gateForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('email').value.trim(), password = $('password').value;
    if (!email || email.indexOf('@') < 1) { say('note', 'Type your email address.', true); $('email').focus(); return; }
    if (!password) { say('note', 'Type your password.', true); $('password').focus(); return; }
    $('go').disabled = true;
    say('note', 'Signing in…', false);
    auth.signIn(email, password).then(function (res) {
      if (res && res.error) throw res.error;
      if (!res || !res.data || !res.data.session) {
        say('note', 'Could not sign in. Ask Will to check your account.', true);
        $('go').disabled = false;
        return;
      }
      $('password').value = '';
      location.replace('garage.html');
    }).catch(function (err) {
      $('go').disabled = false;
      say('note', auth.friendly(err), true);
    });
  });

  /* Forgot password */
  $('forgotToggle').addEventListener('click', function () {
    $('forgotEmail').value = $('email').value.trim();
    say('forgotNote', '', false);
    showForm('forgot');
  });
  $('forgotBack').addEventListener('click', function () {
    say('note', '', false);
    showForm('login');
  });
  $('forgotForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('forgotEmail').value.trim();
    if (!email || email.indexOf('@') < 1) { say('forgotNote', 'Type your email address.', true); return; }
    $('forgotGo').disabled = true;
    say('forgotNote', 'Sending…', false);
    auth.resetPassword(email).then(function (res) {
      if (res && res.error) throw res.error;
      say('forgotNote', 'If that email has an account, a reset link is on its way. Check spam too. If no link comes, ask Will to reset your password.', false);
      $('forgotGo').disabled = false;
    }).catch(function (err) {
      $('forgotGo').disabled = false;
      say('forgotNote', auth.friendly(err), true);
    });
  });

  /* Password recovery form */
  $('resetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var p1 = $('newPassword').value, p2 = $('newPassword2').value;
    if (p1.length < 8) { say('resetNote', 'Use a password with 8 characters or more.', true); $('newPassword').focus(); return; }
    if (p1 !== p2) { say('resetNote', 'The two passwords do not match.', true); $('newPassword2').focus(); return; }
    $('resetGo').disabled = true;
    say('resetNote', 'Saving…', false);
    auth.updatePassword(p1).then(function (res) {
      if (res && res.error) throw res.error;
      $('newPassword').value = '';
      $('newPassword2').value = '';
      say('resetNote', 'Password changed. Opening your garage…', false);
      location.replace('garage.html');
    }).catch(function (err) {
      $('resetGo').disabled = false;
      say('resetNote', auth.friendly(err), true);
    });
  });
})();
