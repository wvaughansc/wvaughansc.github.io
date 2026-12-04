/* Planning Center set bar for the Sunday Keys Patch Prompt Builder.
   Loaded by widgets/sunday_keys_builder.html; shows the songs for the
   Planning Center set of whichever week is selected. */

(function () {
  'use strict';

  var API = 'https://wvaughansc-github-io.vercel.app/api/planning-center';
  var weeks = [];
  var select = null;
  var meta = null;
  var songsEl = null;

  function dateOf(iso) {
    return new Date(iso + 'T12:00:00');
  }

  function fmt(iso) {
    return dateOf(iso).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function currentWeek(list) {
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var upcoming = list
      .filter(function (w) { return dateOf(w.date) >= today; })
      .sort(function (a, b) { return dateOf(a.date) - dateOf(b.date); });
    if (upcoming.length) return upcoming[0];
    return list.slice().sort(function (a, b) { return dateOf(b.date) - dateOf(a.date); })[0];
  }

  function span(className, text) {
    var node = document.createElement('span');
    node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderWeek(week) {
    songsEl.textContent = '';
    meta.textContent = '';
    meta.className = 'pco-meta';

    if (!week) return;

    var songs = week.songs || [];
    meta.textContent =
      (songs.length === 1 ? '1 song' : songs.length + ' songs') + ' \u00b7 ' + fmt(week.date);

    if (!songs.length) {
      var empty = document.createElement('div');
      empty.className = 'pco-msg';
      empty.textContent = 'No songs have been added to this plan yet.';
      songsEl.appendChild(empty);
      return;
    }

    songs.forEach(function (song, i) {
      var row = document.createElement('div');
      row.className = 'pco-song';
      row.appendChild(span('pco-song-num', 'Track ' + (song.track || i + 1)));
      row.appendChild(span('pco-song-title', song.title));
      songsEl.appendChild(row);
    });
  }

  function choose(week) {
    if (!week) return;
    select.value = week.id;
    renderWeek(week);
    try {
      localStorage.setItem('pcoWeekId', week.id);
    } catch (e) { /* storage can be unavailable in embeds */ }
  }

  function build() {
    var bar = document.createElement('div');
    bar.className = 'pco-bar';

    var label = document.createElement('label');
    label.className = 'pco-label';
    label.setAttribute('for', 'pcoWeek');
    label.textContent = 'Planning Center set';

    select = document.createElement('select');
    select.id = 'pcoWeek';
    select.className = 'pco-select';
    select.disabled = true;
    var loading = document.createElement('option');
    loading.textContent = 'Loading sets\u2026';
    select.appendChild(loading);
    select.addEventListener('change', function () {
      choose(weeks.find(function (w) { return w.id === select.value; }));
    });

    meta = document.createElement('div');
    meta.id = 'pcoMeta';
    meta.className = 'pco-meta';

    songsEl = document.createElement('div');
    songsEl.id = 'pcoSongs';
    songsEl.className = 'pco-songs';

    bar.appendChild(label);
    bar.appendChild(select);
    bar.appendChild(meta);
    bar.appendChild(songsEl);
    return bar;
  }

  function fail(err) {
    console.error('Planning Center load failed:', err);
    select.textContent = '';
    var option = document.createElement('option');
    option.textContent = 'Planning Center unavailable';
    select.appendChild(option);
    select.disabled = true;
    meta.textContent = err && err.message ? err.message : 'Could not load Planning Center sets.';
    meta.className = 'pco-meta pco-msg error';
  }

  function load() {
    fetch(API, { headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data.error || 'Planning Center API returned ' + res.status);
          return data;
        });
      })
      .then(function (data) {
        weeks = (data.weeks || [])
          .filter(function (w) { return w && w.date; })
          .sort(function (a, b) { return dateOf(b.date) - dateOf(a.date); });

        if (!weeks.length) throw new Error('No sets found in the Planning Center date range.');

        var thisWeek = currentWeek(weeks);

        select.textContent = '';
        weeks.forEach(function (week) {
          var option = document.createElement('option');
          option.value = week.id;
          option.textContent = fmt(week.date) + (week === thisWeek ? '  (this week)' : '');
          select.appendChild(option);
        });
        select.disabled = false;

        var initial = thisWeek;
        try {
          var savedId = localStorage.getItem('pcoWeekId');
          var saved = savedId && weeks.find(function (w) { return w.id === savedId; });
          if (saved) initial = saved;
        } catch (e) { /* ignore */ }

        choose(initial);
      })
      .catch(fail);
  }

  function mount() {
    if (document.getElementById('pcoWeek')) return;
    var container = document.querySelector('.container');
    if (!container) return;
    var anchor = container.querySelector('.prompt-output-area');
    container.insertBefore(build(), anchor || container.firstChild);
    load();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
