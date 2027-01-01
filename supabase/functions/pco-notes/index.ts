// pco-notes — Supabase Edge Function for Planning Center plan items and notes.
//
// Reads a Greer service plan (items, descriptions, categories, item notes) plus
// the matching Weekend Worship Hub page, and pushes selected note / teaching
// changes back to Planning Center. Every write can be undone with the saved old
// values. No email is sent from this function.
//
// Security:
//  - Every call needs a signed-in Supabase user token. The token is checked
//    with Supabase Auth, then the email must be active in planner_allowlist
//    with the worship tab (the owner always has it). Missing token -> 401;
//    not allowed -> 403.
//  - PCO_CLIENT_ID and PCO_CLIENT_SECRET are function secrets and never leave
//    the server. Only the Greer service type (1620967) is touched.
//
// Actions (POST JSON):
//   pco-plan  -> plan items, notes, categories, times, hub times, suggestions
//   pco-push  -> apply changed notes / teaching time, return old values (undo)
//   pco-undo  -> put saved old values back
//
// Plain JS in a .ts file so Node tests can import it with a mocked fetch.
// Deno.serve starts only inside Supabase.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ENV_KEYS = [
  'PCO_CLIENT_ID', 'PCO_CLIENT_SECRET', 'PCO_API_BASE',
  'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY',
];

const SERVICE_TYPE_ID = '1620967';
const HUB_BASE = 'https://sites.google.com/gracechurchsc.org/weekendhub/';
const ALL_TABS = ['calendar', 'goals', 'budget', 'worship', 'home', 'family', 'tasks', 'habits'];

function readEnv() {
  const out = {};
  for (const k of ENV_KEYS) {
    let v = '';
    try {
      if (typeof Deno !== 'undefined' && Deno.env && Deno.env.get) v = Deno.env.get(k) || '';
    } catch (e) { v = ''; }
    out[k] = String(v).trim();
  }
  return out;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function fail(code, message, status = 200, extra) {
  return json({ ok: false, code, message, ...(extra || {}) }, status);
}

function str(v, max = 200) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function normEmail(v) {
  const email = str(v, 200).trim().toLowerCase();
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ? email : '';
}

function digits(v, min = 1, max = 20) {
  const s = typeof v === 'number' ? String(v) : str(v, max + 5).trim();
  return new RegExp('^\\d{' + min + ',' + max + '}$').test(s) ? s : '';
}

function isDate(v) {
  const s = str(v, 10).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function base64(text) {
  if (typeof btoa === 'function') return btoa(text);
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeDb(env, fetchImpl) {
  const url = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '';
  async function getRows(path) {
    const res = await fetchImpl(`${url}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error('db_' + res.status);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }
  return { getRows };
}

async function sessionUser(env, fetchImpl, token) {
  const url = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '';
  if (!url || !key || !token) return null;
  try {
    const res = await fetchImpl(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const email = data && typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    return email ? { id: str(data.id, 80), email } : null;
  } catch (e) { return null; }
}

async function allowedAccess(db, email) {
  if (!email) return null;
  const rows = await db.getRows(`planner_allowlist?select=email,role,active,tabs&email=eq.${encodeURIComponent(email)}&active=eq.true`);
  const row = rows.find((r) => String(r.email || '').toLowerCase() === email && r.active !== false);
  if (!row) return null;
  if (row.role === 'owner') return { role: 'owner', tabs: ALL_TABS.slice() };
  const tabs = Array.isArray(row.tabs) ? row.tabs.filter((t) => ALL_TABS.includes(t)) : [];
  if (!tabs.length) return null;
  return { role: 'member', tabs };
}

/* ---------- Planning Center client ---------- */
function pcoSecrets(env) {
  return { id: String(env.PCO_CLIENT_ID || '').trim(), secret: String(env.PCO_CLIENT_SECRET || '').trim() };
}

function makePco(env, fetchImpl) {
  const { id, secret } = pcoSecrets(env);
  const base = String(env.PCO_API_BASE || 'https://api.planningcenteronline.com/services/v2').replace(/\/+$/, '');
  const auth = 'Basic ' + base64(`${id}:${secret}`);
  async function request(method, path, body) {
    let res;
    try {
      res = await fetchImpl(base + path, {
        method,
        headers: {
          Authorization: auth,
          Accept: 'application/json',
          'User-Agent': 'wills-planner',
          ...(body != null ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body != null ? { body: JSON.stringify(body) } : {}),
      });
    } catch (e) {
      const err = new Error('network');
      err.status = 0;
      throw err;
    }
    let data = {};
    if (res.status !== 204) {
      try { data = await res.json(); } catch (e) { data = {}; }
    }
    if (!res.ok) {
      const err = new Error('pco_' + res.status);
      err.status = res.status;
      throw err;
    }
    return { status: res.status, data: data || {} };
  }
  async function getAll(path) {
    const perPage = 100;
    const out = [];
    for (let offset = 0; offset < 2000; offset += perPage) {
      const sep = path.includes('?') ? '&' : '?';
      const r = await request('GET', `${path}${sep}per_page=${perPage}&offset=${offset}`);
      const rows = Array.isArray(r.data.data) ? r.data.data : [];
      out.push(...rows);
      if (rows.length < perPage) break;
    }
    return out;
  }
  return { request, getAll };
}

function plainPcoError(e, what) {
  const st = e && e.status;
  if (st === 0) return what === 'read'
    ? 'Could not reach Planning Center to load the plan. Check the connection and try again.'
    : 'Could not reach Planning Center to save that change. Check the connection and try again.';
  if (st === 401 || st === 403) return 'Planning Center did not accept the planner\'s connection.';
  if (st === 404) return what === 'read' ? 'That plan was not found in Planning Center.' : 'That plan or item is no longer in Planning Center. Reload and try again.';
  if (st === 429) return 'Planning Center is busy right now. Wait a minute, then try again.';
  if (st === 400 || st === 422) return 'Planning Center refused that change. Check the values and try again.';
  return what === 'read' ? 'Could not load the plan from Planning Center.' : 'Could not save that change to Planning Center. Try again.';
}

/* ---------- plan data ---------- */
function categoryKind(name) {
  const s = String(name || '').toLowerCase().replace(/[^a-z]/g, '');
  if (s === 'lights' || s === 'lighting') return 'lights';
  if (s === 'director') return 'director';
  if (s === 'audiovisual' || s === 'audio' || s === 'audio/video' || s === 'av') return 'audio';
  return '';
}

function stripCategoryPrefix(content, categoryName) {
  let s = String(content == null ? '' : content).replace(/\r\n?/g, '\n').trim();
  const names = [categoryName, 'Lights', 'Lighting', 'Director', 'Audio/Visual', 'Audio / Visual', 'Audio', 'AV']
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const nm of names) {
    const re = new RegExp('^\\s*' + nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:\\-\\u2013\\u2014]\\s*', 'i');
    if (re.test(s)) { s = s.replace(re, ''); break; }
  }
  return s.trim();
}

function normText(s) {
  return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
}

function noteFromRow(row, catNameById) {
  const a = row.attributes || {};
  const rel = row.relationships || {};
  const catRel = rel.item_note_category && rel.item_note_category.data;
  const itemRel = rel.item && rel.item.data;
  const categoryId = catRel && catRel.id != null ? String(catRel.id) : (a.item_note_category_id != null ? String(a.item_note_category_id) : '');
  const itemId = itemRel && itemRel.id != null ? String(itemRel.id) : '';
  return {
    id: String(row.id),
    item_id: itemId,
    category_id: categoryId,
    category_name: String(a.category_name || catNameById.get(categoryId) || ''),
    content: String(a.content == null ? '' : a.content),
  };
}

function makePlanFetcher(pco, env, fetchImpl) {
  async function fetchCategories() {
    const rows = await pco.getAll(`/service_types/${SERVICE_TYPE_ID}/item_note_categories`);
    return rows
      .filter((r) => !(r.attributes && r.attributes.deleted_at))
      .map((r) => ({
        id: String(r.id),
        name: String((r.attributes && r.attributes.name) || '').trim(),
        sequence: Number(r.attributes && r.attributes.sequence) || 0,
      }))
      .filter((c) => c.name)
      .sort((a, b) => (a.sequence - b.sequence) || a.name.localeCompare(b.name));
  }

  async function fetchItems(planId, opts = {}) {
    const includeNotes = opts.notes !== false;
    const params = ['per_page=100', includeNotes ? 'include=item_notes,item_times' : 'include=item_times'];
    const r = await pco.request('GET', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items?${params.join('&')}`);
    const rows = Array.isArray(r.data.data) ? r.data.data : [];
    const included = Array.isArray(r.data.included) ? r.data.included : [];
    const catNameById = new Map();
    if (Array.isArray(opts.categories)) for (const c of opts.categories) catNameById.set(String(c.id), c.name);

    const notesByItem = new Map();
    const timesByItem = new Map();
    let includedNotes = false;
    for (const inc of included) {
      if (inc.type === 'ItemNote') {
        includedNotes = true;
        const n = noteFromRow(inc, catNameById);
        if (!n.item_id) continue;
        if (!notesByItem.has(n.item_id)) notesByItem.set(n.item_id, []);
        notesByItem.get(n.item_id).push(n);
      } else if (inc.type === 'ItemTime') {
        const a = inc.attributes || {};
        const itemRel = inc.relationships && inc.relationships.item && inc.relationships.item.data;
        const ptRel = inc.relationships && inc.relationships.plan_time && inc.relationships.plan_time.data;
        const itemId = itemRel && itemRel.id != null ? String(itemRel.id) : '';
        if (!itemId) continue;
        if (!timesByItem.has(itemId)) timesByItem.set(itemId, []);
        timesByItem.get(itemId).push({
          id: String(inc.id),
          plan_time_id: ptRel && ptRel.id != null ? String(ptRel.id) : '',
          length: Number(a.length) || 0,
          length_offset: Number(a.length_offset) || 0,
          exclude: !!a.exclude,
        });
      }
    }

    const rowsHaveNotesRel = rows.length > 0 && rows.every((row) => row.relationships && row.relationships.item_notes);
    if (includeNotes && !includedNotes && !rowsHaveNotesRel) {
      for (const row of rows) {
        const itemId = String(row.id);
        try {
          const nr = await pco.getAll(`/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}/item_notes`);
          const list = nr.map((n) => noteFromRow(n, catNameById)).filter((n) => n.category_id || n.category_name);
          notesByItem.set(itemId, list);
        } catch (e) { notesByItem.set(itemId, []); }
      }
    }

    return rows.map((row) => {
      const a = row.attributes || {};
      const itemId = String(row.id);
      return {
        id: itemId,
        sequence: Number(a.sequence) || 0,
        title: String(a.title || ''),
        description: String(a.description == null ? '' : a.description),
        length: Number(a.length) || 0,
        item_type: String(a.item_type || 'item'),
        service_position: String(a.service_position || 'during'),
        notes: (notesByItem.get(itemId) || []).slice().sort((x, y) => x.category_name.localeCompare(y.category_name)),
        item_times: timesByItem.get(itemId) || [],
      };
    }).sort((a, b) => (a.sequence - b.sequence) || a.title.localeCompare(b.title));
  }

  async function fetchPlanTimes(planId) {
    const paths = [
      `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/plan_times`,
      `/plans/${encodeURIComponent(planId)}/plan_times`,
    ];
    for (const path of paths) {
      try {
        const rows = await pco.getAll(path);
        const list = rows
          .map((r) => {
            const a = r.attributes || {};
            return {
              id: String(r.id),
              starts_at: String(a.starts_at || ''),
              ends_at: String(a.ends_at || ''),
              time_type: String(a.time_type || 'service'),
              name: String(a.name || ''),
            };
          })
          .filter((t) => t.starts_at && !isNaN(Date.parse(t.starts_at)))
          .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
        return list;
      } catch (e) { /* try the next path */ }
    }
    return [];
  }

  async function fetchRecentPlans(planId, date) {
    const before = encodeURIComponent(date + 'T23:59:59Z');
    const paths = [
      `/service_types/${SERVICE_TYPE_ID}/plans?filter=before&before=${before}&order=-sort_date&per_page=7`,
      `/service_types/${SERVICE_TYPE_ID}/plans?order=-sort_date&per_page=10`,
    ];
    for (const path of paths) {
      try {
        const r = await pco.request('GET', path);
        let rows = Array.isArray(r.data.data) ? r.data.data : [];
        rows = rows.map((row) => {
          const a = row.attributes || {};
          return { id: String(row.id), date: localDate(a.sort_date), title: String(a.title || '') };
        }).filter((p) => p.id !== String(planId) && (!p.date || p.date <= date) && p.date);
        if (rows.length) return rows.slice(0, 5);
      } catch (e) { /* try the next path */ }
    }
    return [];
  }
  return { fetchCategories, fetchItems, fetchPlanTimes, fetchRecentPlans };
}

function localDate(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  } catch (e) {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function effectiveLength(item, planTimeId) {
  const overrides = Array.isArray(item.item_times) ? item.item_times : [];
  const match = overrides.find((t) => t && t.plan_time_id && planTimeId && t.plan_time_id === planTimeId);
  if (match && Number.isFinite(Number(match.length)) && Number(match.length) > 0) return Number(match.length);
  return Math.max(0, Number(item.length) || 0);
}

function addTimeline(items, planTimes) {
  const sorted = items.slice().sort((a, b) => (a.sequence - b.sequence) || a.title.localeCompare(b.title));
  const services = planTimes.filter((t) => t && t.time_type === 'service');
  const svc = services[0] || null;
  const startMs = svc ? Date.parse(svc.starts_at) : NaN;
  const planTimeId = svc ? svc.id : '';
  const out = sorted.map((it) => ({ ...it, starts_at: '', ends_at: '', time_length: effectiveLength(it, planTimeId) }));
  if (!Number.isFinite(startMs)) return out;
  const pre = out.filter((it) => it.service_position === 'pre' || it.service_position === 'pre_service');
  const during = out.filter((it) => !pre.includes(it) && it.service_position !== 'post' && it.service_position !== 'post_service');
  const post = out.filter((it) => it.service_position === 'post' || it.service_position === 'post_service');
  let cursor = startMs;
  const preTotal = pre.reduce((n, it) => n + (it.time_length || 0) * 1000, 0);
  if (pre.length) {
    let pc = startMs - preTotal;
    for (const it of pre) {
      it.starts_at = new Date(pc).toISOString();
      pc += (it.time_length || 0) * 1000;
      it.ends_at = new Date(pc).toISOString();
    }
  }
  cursor = startMs;
  for (const it of during) {
    it.starts_at = new Date(cursor).toISOString();
    cursor += (it.time_length || 0) * 1000;
    it.ends_at = new Date(cursor).toISOString();
  }
  for (const it of post) {
    it.starts_at = new Date(cursor).toISOString();
    cursor += (it.time_length || 0) * 1000;
    it.ends_at = new Date(cursor).toISOString();
  }
  return out;
}

function collectSuggestions(planItems, recentPlanItems, categories) {
  const catNameById = new Map(categories.map((c) => [String(c.id), c.name]));
  const out = { lights: [], director: [], audio: [] };
  function add(note) {
    const catName = note.category_name || catNameById.get(String(note.category_id)) || '';
    const kind = categoryKind(catName);
    if (!kind) return;
    const value = stripCategoryPrefix(note.content, catName);
    if (!value) return;
    const arr = out[kind];
    if (arr.length < 30 && !arr.some((v) => v.toLowerCase() === value.toLowerCase())) arr.push(value);
  }
  for (const group of recentPlanItems) {
    for (const it of group || []) for (const n of it.notes || []) add(n);
  }
  for (const it of planItems || []) for (const n of it.notes || []) add(n);
  return out;
}

/* ---------- Weekend Worship Hub ---------- */
function hubPageUrl(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return '';
  return `${HUB_BASE}${Number(m[2])}-${Number(m[3])}-${m[1]}`;
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function htmlToText(html) {
  let s = String(html || '');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|li|ul|ol|tr|h[1-6]|section|article|header|footer)>/gi, '\n');
  s = s.replace(/<[^>]*>/g, '');
  return decodeHtml(s);
}

function parseHubHtml(html) {
  const text = htmlToText(html);
  function pick(label) {
    const re = new RegExp(label + '\\s*[-\\u2013\\u2014:]\\s*(\\d{1,3}:\\d{2}(?::\\d{2})?)', 'i');
    const m = re.exec(text);
    return m ? m[1] : '';
  }
  const full = pick('Full\\s+Length');
  const prayer_start = pick('Prayer\\s+Start');
  const prayer_length = pick('Prayer\\s+Length');
  return { full, prayer_start, prayer_length, found: !!(full && prayer_start && prayer_length) };
}

async function fetchHub(date, fetchImpl) {
  const url = hubPageUrl(date);
  if (!url) return { found: false, url: '', full: '', prayer_start: '', prayer_length: '' };
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WillsPlanner/1.0)', Accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
    });
    if (!res.ok) return { found: false, url, full: '', prayer_start: '', prayer_length: '', status: res.status };
    const html = await res.text();
    const parsed = parseHubHtml(html);
    return { url, ...parsed };
  } catch (e) {
    return { found: false, url, full: '', prayer_start: '', prayer_length: '', error: 'network' };
  }
}

/* ---------- duration / description helpers ---------- */
const TIME_RE = /^\d{1,3}:\d{2}(?::\d{2})?$/;

function durationSeconds(text) {
  const s = String(text || '').trim();
  if (!TIME_RE.test(s)) return NaN;
  const parts = s.split(':').map(Number);
  if (parts.length === 2) {
    if (parts[1] > 59) return NaN;
    return parts[0] * 60 + parts[1];
  }
  if (parts[1] > 59 || parts[2] > 59) return NaN;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function teachingDescription(full, prayerStart, prayerLength) {
  return `Full Length - ${full}\nPrayer Start - ${prayerStart}\nPrayer Length - ${prayerLength}`;
}

function isTeachingItem(item) {
  return /^\s*(video\s*)?teaching\b/i.test(String(item && item.title || ''));
}

/* ---------- main handler ---------- */
export async function handlePcoNotes(req, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const env = deps.env || readEnv();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('bad_request', 'Use POST.', 405);

  const authz = req.headers.get('authorization') || '';
  const bearer = /^Bearer\s+(.+)$/i.exec(authz);
  const token = bearer ? bearer[1].trim() : '';
  if (!token) return fail('unauthorized', 'Sign in first.', 401);

  const db = makeDb(env, fetchImpl);
  const user = await sessionUser(env, fetchImpl, token);
  if (!user) return fail('unauthorized', 'Your sign-in ended. Sign in again.', 401);
  let access = null;
  try { access = await allowedAccess(db, user.email); } catch (e) { access = null; }
  if (!access) return fail('forbidden', 'This account does not have planner access.', 403);
  if (!access.tabs.includes('worship')) return fail('forbidden', 'You do not have access to the Worship tab.', 403);

  let body = {};
  try { body = await req.json(); } catch (e) { body = {}; }
  if (!body || typeof body !== 'object') body = {};
  const action = str(body.action, 40);

  const secrets = pcoSecrets(env);
  const pcoReady = !!(secrets.id && secrets.secret);
  function noPco() {
    return fail('not_set_up', 'Planning Center is not set up on the server yet.', 200, 'PCO_CLIENT_ID,PCO_CLIENT_SECRET');
  }

  const pco = makePco(env, fetchImpl);
  const plans = makePlanFetcher(pco, env, fetchImpl);

  /* ---------- read plan + notes + hub ---------- */
  if (action === 'pco-plan') {
    if (!pcoReady) return noPco();
    const planId = digits(body.plan_id, 3, 14);
    const date = str(body.date, 10).trim();
    if (!planId) return fail('bad_request', 'Missing plan.', 400);
    if (!isDate(date)) return fail('bad_request', 'Missing plan date.', 400);
    try {
      const [categories, planTimes, hub] = await Promise.all([
        plans.fetchCategories(),
        plans.fetchPlanTimes(planId),
        fetchHub(date, fetchImpl),
      ]);
      const items = await plans.fetchItems(planId, { categories, notes: true });
      // Make sure fallback note category names are filled in from the category list.
      const catNameById = new Map(categories.map((c) => [String(c.id), c.name]));
      for (const it of items) {
        for (const n of it.notes) {
          if (!n.category_name && catNameById.has(String(n.category_id))) n.category_name = catNameById.get(String(n.category_id));
        }
      }
      let recent = [];
      try {
        const recentPlans = await plans.fetchRecentPlans(planId, date);
        const got = await Promise.all(recentPlans.map(async (p) => {
          try { return await plans.fetchItems(p.id, { categories, notes: true }); } catch (e) { return []; }
        }));
        recent = got;
      } catch (e) { recent = []; }
      const timed = addTimeline(items, planTimes);
      const suggestions = collectSuggestions(timed, recent, categories);
      const svc = planTimes.find((t) => t.time_type === 'service') || planTimes[0] || null;
      return json({
        ok: true,
        plan: { id: planId, date, service_type_id: SERVICE_TYPE_ID },
        service_start: svc ? svc.starts_at : '',
        service_times: planTimes,
        items: timed,
        categories,
        hub,
        suggestions,
      });
    } catch (e) {
      console.error('pco-notes: read failed', e && e.status, e && e.message);
      return fail('failed', plainPcoError(e, 'read'), 200);
    }
  }

  /* ---------- push selected changes ---------- */
  if (action === 'pco-push') {
    if (!pcoReady) return noPco();
    const planId = digits(body.plan_id, 3, 14);
    if (!planId) return fail('bad_request', 'Missing plan.', 400);
    const rawList = Array.isArray(body.items) ? body.items : [];
    if (!rawList.length) return fail('bad_request', 'Nothing is ticked or changed.', 400);
    if (rawList.length > 60) return fail('bad_request', 'Too many items in one push.', 400);
    const applied = [];
    const ops = [];
    try {
      const categories = await plans.fetchCategories();
      const catNameById = new Map(categories.map((c) => [String(c.id), c.name]));
      const current = await plans.fetchItems(planId, { categories, notes: true });
      const byId = new Map(current.map((it) => [it.id, it]));
      for (const raw of rawList) {
        if (!raw || typeof raw !== 'object') continue;
        const itemId = digits(raw.id, 1, 20);
        const cur = itemId && byId.get(itemId);
        if (!cur) return fail('bad_request', 'One item in this plan is no longer there. Reload and try again.', 400);

        const patch = {};
        const old = {};
        const fields = [];
        if (raw.description !== undefined) {
          if (typeof raw.description !== 'string') return fail('bad_request', 'The teaching description is not valid.', 400);
          const desc = str(raw.description.replace(/\r\n?/g, '\n'), 2000).trim();
          if (normText(desc) !== normText(cur.description)) {
            patch.description = desc;
            old.old_description = cur.description;
            fields.push('description');
          }
        }
        if (raw.length !== undefined) {
          const len = Number(raw.length);
          if (!Number.isFinite(len) || len < 0 || len > 86400 || Math.floor(len) !== len) {
            return fail('bad_request', 'The teaching length is not valid.', 400);
          }
          if (len !== Number(cur.length)) {
            patch.length = len;
            old.old_length = Number(cur.length);
            fields.push('length');
          }
        }
        if (Object.keys(patch).length) {
          await pco.request('PATCH', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}`, {
            data: { type: 'Item', attributes: patch },
          });
          ops.push({ kind: 'item', item_id: itemId, ...old });
        }

        const updates = Array.isArray(raw.note_updates) ? raw.note_updates : [];
        if (updates.length > 30) return fail('bad_request', 'Too many notes in one item.', 400);
        const seenCats = new Set();
        for (const up of updates) {
          if (!up || typeof up !== 'object') continue;
          const catId = digits(up.category_id, 1, 20);
          if (!catId || !catNameById.has(catId) || seenCats.has(catId)) continue;
          seenCats.add(catId);
          const content = str(String(up.content == null ? '' : up.content).replace(/\r\n?/g, '\n'), 1000).trim();
          const catName = catNameById.get(catId);
          const existing = (cur.notes || []).find((n) => String(n.category_id) === catId);
          if (existing) {
            if (normText(existing.content) === normText(content)) continue;
            await pco.request('PATCH', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}/item_notes/${encodeURIComponent(existing.id)}`, {
              data: { type: 'ItemNote', attributes: { content } },
            });
            ops.push({ kind: 'note-update', item_id: itemId, note_id: existing.id, old_content: existing.content });
            fields.push('note:' + catName);
          } else if (content !== '') {
            const catNum = Number(catId);
            const res = await pco.request('POST', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}/item_notes`, {
              data: { type: 'ItemNote', attributes: { content, item_note_category_id: Number.isFinite(catNum) ? catNum : catId } },
            });
            const newId = res.data && res.data.data && res.data.data.id != null ? String(res.data.data.id) : '';
            if (!newId) throw Object.assign(new Error('missing_note_id'), { status: 500 });
            ops.push({ kind: 'note-create', item_id: itemId, note_id: newId, category_id: catId });
            fields.push('new-note:' + catName);
          }
        }
        if (fields.length) applied.push({ item_id: itemId, title: cur.title, fields });
      }
      if (!ops.length) return json({ ok: true, applied: [], unchanged: true, undo: null });
      return json({
        ok: true,
        applied,
        undo: { v: 1, plan_id: planId, at: now(), ops },
      });
    } catch (e) {
      console.error('pco-notes: push failed', e && e.status, e && e.message);
      return fail('failed', plainPcoError(e, 'write'), 200, ops.length ? { undo: { v: 1, plan_id: planId, at: now(), ops } } : undefined);
    }
  }

  /* ---------- undo a push ---------- */
  if (action === 'pco-undo') {
    if (!pcoReady) return noPco();
    const planId = digits(body.plan_id, 3, 14);
    const undo = body.undo && typeof body.undo === 'object' ? body.undo : null;
    if (!planId || !undo || !Array.isArray(undo.ops)) return fail('bad_request', 'Nothing to undo.', 400);
    if (String(undo.plan_id || '') !== planId) return fail('bad_request', 'That undo does not match this plan.', 400);
    const rawOps = undo.ops.slice().reverse();
    if (rawOps.length > 200) return fail('bad_request', 'Too many undo steps.', 400);
    let done = 0;
    let at = 0;
    try {
      for (; at < rawOps.length; at++) {
        const op = rawOps[at];
        if (!op || typeof op !== 'object') continue;
        const itemId = digits(op.item_id, 1, 20);
        if (!itemId) return fail('bad_request', 'That undo data is not valid.', 400);
        if (op.kind === 'item') {
          const patch = {};
          if (op.old_description !== undefined) patch.description = str(String(op.old_description == null ? '' : op.old_description).replace(/\r\n?/g, '\n'), 2000);
          if (op.old_length !== undefined && Number.isFinite(Number(op.old_length))) patch.length = Math.max(0, Math.floor(Number(op.old_length)));
          if (!Object.keys(patch).length) continue;
          await pco.request('PATCH', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}`, {
            data: { type: 'Item', attributes: patch },
          });
        } else if (op.kind === 'note-update') {
          const noteId = digits(op.note_id, 1, 20);
          if (!noteId) return fail('bad_request', 'That undo data is not valid.', 400);
          const content = str(String(op.old_content == null ? '' : op.old_content).replace(/\r\n?/g, '\n'), 1000).trim();
          await pco.request('PATCH', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}/item_notes/${encodeURIComponent(noteId)}`, {
            data: { type: 'ItemNote', attributes: { content } },
          });
        } else if (op.kind === 'note-create') {
          const noteId = digits(op.note_id, 1, 20);
          if (!noteId) return fail('bad_request', 'That undo data is not valid.', 400);
          await pco.request('DELETE', `/service_types/${SERVICE_TYPE_ID}/plans/${encodeURIComponent(planId)}/items/${encodeURIComponent(itemId)}/item_notes/${encodeURIComponent(noteId)}`);
        }
        done += 1;
      }
      return json({ ok: true, undone: done });
    } catch (e) {
      console.error('pco-notes: undo failed', e && e.status, e && e.message);
      const remaining = rawOps.slice(at).reverse();
      return fail('failed', plainPcoError(e, 'write'), 200, {
        ...(done ? { undone: done } : {}),
        ...(remaining.length ? { remaining: { v: 1, plan_id: planId, at: Number(undo.at) || now(), ops: remaining } } : {}),
      });
    }
  }

  return fail('bad_request', 'Unknown action.', 400);
}

if (typeof Deno !== 'undefined' && Deno.serve) {
  Deno.serve((req) => handlePcoNotes(req).catch((e) => {
    console.error('pco-notes: unhandled', e && e.message);
    return json({ ok: false, code: 'failed', message: 'Something went wrong. Try again.' }, 200);
  }));
}
