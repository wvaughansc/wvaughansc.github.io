/* Password gate. The vault holds the VIN and tag encrypted; the password is never stored. */
(function () {
  'use strict';

  var KEY = 'carVault.v1';
  var FILE = 'vault.enc';
  var HOME = 'garage.html';
  var $ = function (id) { return document.getElementById(id); };

  function unb64(str) {
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function readSaved() {
    var raw = '';
    try { raw = localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || ''; } catch (e) { raw = ''; }
    if (!raw) return null;
    try {
      var v = JSON.parse(raw);
      return v && v.tundra && v.tundra.vin ? v : null;
    } catch (e) { return null; }
  }

  function say(text, bad) {
    var el = $('note');
    el.textContent = text;
    if (bad) el.classList.add('bad'); else el.classList.remove('bad');
  }

  var saved = readSaved();
  if (saved) { location.replace(HOME); return; }

  if (!(window.crypto && window.crypto.subtle)) {
    say('This browser cannot unlock the page. Use a current browser over https.', true);
    $('gateForm').addEventListener('submit', function (e) { e.preventDefault(); });
    return;
  }

  async function unlock(password, stay) {
    var res = await fetch(FILE, { cache: 'no-store' });
    if (!res.ok) throw new Error('vault missing');
    var box = await res.json();
    var salt = unb64(box.salt);
    var iv = unb64(box.iv);
    var base = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: box.it || 210000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    var plain;
    try {
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, unb64(box.data));
    } catch (e) {
      throw new Error('wrong password');
    }
    var obj = JSON.parse(new TextDecoder().decode(plain));
    if (!obj || !obj.tundra || !obj.tundra.vin) throw new Error('vault broken');
    var json = JSON.stringify(obj);
    try {
      if (stay) { localStorage.setItem(KEY, json); sessionStorage.removeItem(KEY); }
      else { sessionStorage.setItem(KEY, json); }
    } catch (e) { throw new Error('no storage'); }
    location.replace(HOME);
  }

  $('gateForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $('pw').value;
    if (!pw) { say('Type the password.', true); $('pw').focus(); return; }
    $('go').disabled = true;
    say('Checking…', false);
    unlock(pw, $('stay').checked).then(function () {
      say('Open.', false);
    }).catch(function (err) {
      $('go').disabled = false;
      $('pw').select();
      if (err && err.message === 'wrong password') say('Wrong password. Try again.', true);
      else if (err && err.message === 'vault missing') say('The vault file did not load. Reload the page.', true);
      else say('Could not open the page. Reload and try again.', true);
    });
  });

  $('pw').focus();
})();
