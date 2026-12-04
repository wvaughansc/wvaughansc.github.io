/* Sunday Keys Patches — week picker + prompt cards */

const weekSelect = document.getElementById('weekSelect');
const weekMeta = document.getElementById('weekMeta');
const cardsEl = document.getElementById('cards');

let sets = null;
let prompts = {};

const normalize = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const toDate = (iso) => new Date(`${iso}T12:00:00`);
const fmtDate = (iso) =>
  toDate(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

function lookupPrompt(title) {
  const key = normalize(title);
  if (prompts[key]) return prompts[key];

  // fall back to a loose match ("Hark The Herald Angels Sing" vs "... (Live)")
  const keys = Object.keys(prompts);
  const hit = keys.find((k) => key.includes(k) || k.includes(key));
  return hit ? prompts[hit] : null;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function currentWeek(weeks) {
  const today = startOfToday();
  const upcoming = weeks
    .filter((w) => toDate(w.date) >= today)
    .sort((a, b) => toDate(a.date) - toDate(b.date));
  if (upcoming.length) return upcoming[0];
  return weeks.slice().sort((a, b) => toDate(b.date) - toDate(a.date))[0];
}

function optionLabel(week, isCurrent) {
  const parts = [fmtDate(week.date)];
  if (week.title && week.title !== week.serviceType) parts.push(week.title);
  return parts.join(' — ') + (isCurrent ? '  (this week)' : '');
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function emptyState(title, sub) {
  const wrap = el('div', 'empty');
  wrap.append(el('span', 'empty-icon', '⌘'));
  wrap.append(el('div', null, title));
  if (sub) wrap.append(el('div', 'empty-sub', sub));
  return wrap;
}

function renderWeek(week) {
  cardsEl.replaceChildren();
  weekMeta.replaceChildren();

  if (!week) {
    cardsEl.append(
      emptyState('No sets found yet.', 'Add weeks to data/sets.json or run the Planning Center sync.')
    );
    return;
  }

  const songs = week.songs || [];
  const count = songs.length;
  weekMeta.append(
    el('strong', null, count === 1 ? '1 song' : `${count} songs`),
    document.createTextNode(` · ${fmtDate(week.date)}${week.serviceType ? ` · ${week.serviceType}` : ''}`)
  );

  if (!count) {
    cardsEl.append(
      emptyState(
        'No songs have been added to this plan yet.',
        'The set for this week has not been published in Planning Center.'
      )
    );
    return;
  }

  songs.forEach((song, i) => {
    const card = el('div', 'card');
    card.style.animationDelay = `${Math.min(i * 0.06, 0.3)}s`;

    const header = el('div', 'song-header');
    header.append(el('span', 'song-number', `Track ${song.track || i + 1}`));
    header.append(el('span', 'song-dot'));
    card.append(header);
    card.append(el('div', 'song-name', song.title));

    const match = lookupPrompt(song.title);

    if (!match || !match.prompt) {
      card.append(el('div', 'no-match', '⚠ No matching prompt found in database'));
    } else {
      const label = el('div', 'label');
      label.append(el('span', 'label-icon', '◈'), document.createTextNode('Patch Prompt'));
      card.append(label);

      const box = el('div', 'prompt-box', match.prompt);
      box.dataset.prompt = 'true';
      card.append(box);

      const btn = el('button', 'copy-btn');
      btn.type = 'button';
      btn.innerHTML = '<span class="btn-icon">⊕</span> Copy Prompt';
      btn.addEventListener('click', () => copyPrompt(box.textContent, btn));
      card.append(btn);

      if (match.notes) {
        const notesLabel = el('div', 'label');
        notesLabel.style.marginTop = '16px';
        notesLabel.append(el('span', 'label-icon', '♩'), document.createTextNode('Notes'));
        card.append(notesLabel);
        card.append(el('div', 'notes-box', match.notes));
      }
    }

    cardsEl.append(card);
  });
}

function showCopied(btn) {
  const original = btn.innerHTML;
  btn.innerHTML = '<span class="btn-icon">✓</span> Copied!';
  btn.classList.add('copied');
  setTimeout(() => {
    btn.innerHTML = original;
    btn.classList.remove('copied');
  }, 2000);
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
  document.body.append(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (err) {
    ok = false;
  }
  ta.remove();
  return ok;
}

function copyPrompt(text, btn) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(
      () => showCopied(btn),
      () => fallbackCopy(text) && showCopied(btn)
    );
  } else if (fallbackCopy(text)) {
    showCopied(btn);
  }
}

function selectedFromUrl(weeks) {
  const id = new URLSearchParams(location.search).get('week');
  return id ? weeks.find((w) => w.id === id || w.date === id) : null;
}

function syncUrl(week) {
  const url = new URL(location.href);
  url.searchParams.set('week', week.id);
  history.replaceState(null, '', url);
}

async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
}

async function init() {
  try {
    const [setsData, promptsData] = await Promise.all([
      loadJSON('data/sets.json'),
      loadJSON('data/prompts.json'),
    ]);
    sets = setsData;
    prompts = promptsData.prompts || promptsData;
  } catch (err) {
    cardsEl.append(
      emptyState(
        'Could not load the set data.',
        `${err.message}. If you opened this file directly from disk, serve it over http instead.`
      )
    );
    weekSelect.disabled = true;
    return;
  }

  const weeks = (sets.weeks || [])
    .filter((w) => w && w.date)
    .sort((a, b) => toDate(b.date) - toDate(a.date));

  if (!weeks.length) {
    renderWeek(null);
    weekSelect.disabled = true;
    return;
  }

  const thisWeek = currentWeek(weeks);
  const initial = selectedFromUrl(weeks) || thisWeek;

  weekSelect.replaceChildren();
  weeks.forEach((week) => {
    const option = document.createElement('option');
    option.value = week.id;
    option.textContent = optionLabel(week, week === thisWeek);
    weekSelect.append(option);
  });
  weekSelect.value = initial.id;

  const show = (week) => {
    renderWeek(week);
    if (week) syncUrl(week);
  };

  weekSelect.addEventListener('change', () => {
    show(weeks.find((w) => w.id === weekSelect.value) || null);
  });

  show(initial);
}

init();
