/* Sign-in helpers for the invite-only car tracker.
   Accounts are made by Will in Supabase. This file has no sign-up call and no
   shared password. */
(function () {
  'use strict';

  var CFG = window.CAR_V2_CONFIG || {};
  var client = null;
  var failure = '';
  if (!window.supabase || !window.supabase.createClient) {
    failure = 'Could not load the sign-in service. Check your connection and reload the page.';
  } else if (!CFG.url || !CFG.anonKey) {
    failure = 'The sign-in settings are missing.';
  } else {
    try { client = window.supabase.createClient(CFG.url, CFG.anonKey); }
    catch (e) { failure = 'Could not start the sign-in service.'; }
  }

  function friendly(err) {
    var text = String((err && (err.message || err.error_description || err.error)) || err || '');
    if (/Invalid login credentials/i.test(text)) return 'Wrong email or password.';
    if (/Email not confirmed/i.test(text)) return 'This email is not confirmed yet. Ask Will to confirm it.';
    if (/Email address not authorized/i.test(text)) return 'Email sending is not set up yet. Ask Will to add your account or reset your password.';
    if (/rate limit|too many/i.test(text)) return 'Too many tries. Wait a few minutes and try again.';
    if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(text)) return 'Cannot reach the sign-in service. Check your connection.';
    if (/Password should be/i.test(text)) return 'Use a longer password.';
    if (/Auth session missing|JWT expired|invalid refresh/i.test(text)) return 'Your session ended. Sign in again.';
    return text || 'Something went wrong. Try again.';
  }

  function requireSession() {
    if (!client) return Promise.reject(new Error(failure));
    return client.auth.getSession().then(function (res) {
      if (res && res.error) throw res.error;
      var session = res && res.data ? res.data.session : null;
      if (!session || !session.user) {
        location.replace('./');
        return new Promise(function () {});
      }
      client.auth.onAuthStateChange(function (event, s) {
        if (event === 'SIGNED_OUT' || !s) location.replace('./');
      });
      return session;
    });
  }

  function signIn(email, password) {
    if (!client) return Promise.reject(new Error(failure));
    return client.auth.signInWithPassword({ email: email, password: password });
  }

  function resetPassword(email) {
    if (!client) return Promise.reject(new Error(failure));
    var redirect = new URL('index.html', location.href).href;
    return client.auth.resetPasswordForEmail(email, { redirectTo: redirect });
  }

  function signOut() {
    if (!client) return Promise.resolve();
    return client.auth.signOut();
  }

  function updatePassword(password) {
    if (!client) return Promise.reject(new Error(failure));
    return client.auth.updateUser({ password: password });
  }

  window.CarAuth = {
    client: client,
    failure: failure,
    friendly: friendly,
    requireSession: requireSession,
    signIn: signIn,
    resetPassword: resetPassword,
    signOut: signOut,
    updatePassword: updatePassword
  };
})();
