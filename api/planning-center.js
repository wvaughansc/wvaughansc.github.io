// api/planning-center.js
//
// Returns the upcoming Sunday sets from Planning Center Services so the
// Sunday Keys builder can show the songs for whichever week is selected.
//
// Credentials live in the project environment (Vercel → Settings →
// Environment Variables), never in the page. Names match the ones used by
// notion-sync's deploy workflow, with the older names accepted too:
//   PCO_CLIENT_ID / PCO_APP_ID          Personal Access Token client_id
//   PCO_CLIENT_SECRET / PCO_SECRET      that token's secret
//   PCO_SERVICE_TYPE_ID                 optional numeric service type id
//   PCO_SERVICE_TYPE                    optional service type name (or id)
// Defaults to the Greer services (id 1620967) when neither is set.

const BASE = 'https://api.planningcenteronline.com/services/v2';
const MAX_WEEKS = 12;
// Greer 9:00am & 10:45am Service. Override with PCO_SERVICE_TYPE_ID.
const DEFAULT_SERVICE_TYPE = '1620967';

function envFirst(names) {
  for (const name of names) {
    const value = (process.env[name] || '').trim();
    if (value) return value;
  }
  return '';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const APP_ID = envFirst(['PCO_APP_ID', 'PCO_CLIENT_ID']);
  const SECRET = envFirst(['PCO_SECRET', 'PCO_CLIENT_SECRET']);
  const SERVICE_REF = envFirst(['PCO_SERVICE_TYPE_ID', 'PCO_SERVICE_TYPE']) || DEFAULT_SERVICE_TYPE;

  const WEEKS_BACK = Number(process.env.PCO_WEEKS_BACK ?? 2);
  const WEEKS_AHEAD = Number(process.env.PCO_WEEKS_AHEAD ?? 8);

  if (!APP_ID || !SECRET) {
    return res.status(500).json({
      error:
        'Planning Center is not configured. Add PCO_CLIENT_ID and PCO_CLIENT_SECRET (or PCO_APP_ID and PCO_SECRET) to the environment variables.',
    });
  }

  const AUTH = 'Basic ' + Buffer.from(APP_ID + ':' + SECRET).toString('base64');

  async function pco(path, params = {}) {
    const url = new URL(BASE + path);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    const response = await fetch(url, {
      headers: { Authorization: AUTH, Accept: 'application/json' },
    });

    if (response.status === 401) {
      throw new Error(
        'Planning Center rejected the credentials (401). PCO_CLIENT_ID must be the client_id of a Personal Access Token and PCO_CLIENT_SECRET that same token\u2019s secret.'
      );
    }

    if (response.status === 403) {
      throw new Error(
        'Planning Center refused access (403). The token\u2019s user can log in but cannot read Services data \u2014 check their Services permissions.'
      );
    }

    if (response.status === 404 && path.startsWith('/service_types/')) {
      throw new Error(
        'Planning Center has no service type with id "' + SERVICE_REF + '". Check PCO_SERVICE_TYPE_ID.'
      );
    }

    if (!response.ok) {
      const body = await response.text();
      throw new Error('Planning Center ' + response.status + ': ' + body.slice(0, 200));
    }
    return response.json();
  }

  async function resolveServiceType() {
    if (/^\d+$/.test(SERVICE_REF)) {
      const { data } = await pco('/service_types/' + SERVICE_REF);
      return data;
    }

    const { data: types } = await pco('/service_types', { per_page: 100 });
    const wanted = SERVICE_REF.toLowerCase();
    const match =
      types.find((t) => t.attributes.name.trim().toLowerCase() === wanted) ||
      types.find((t) => t.attributes.name.toLowerCase().includes(wanted));

    if (!match) {
      const names = types.map((t) => t.attributes.name.trim() + ' (id ' + t.id + ')');
      const shown = names.slice(0, 10).join(', ');
      const extra = names.length > 10 ? ' and ' + (names.length - 10) + ' more' : '';
      const err = new Error(
        'Service type "' + SERVICE_REF + '" was not found. Set PCO_SERVICE_TYPE_ID to one of: ' + shown + extra + '.'
      );
      err.available = types.map((t) => t.attributes.name);
      throw err;
    }
    return match;
  }

  function planDate(plan) {
    const raw = plan.attributes.sort_date || plan.attributes.dates || '';
    if (!raw) return null;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
  }

  try {
    const type = await resolveServiceType();

    const { data: plans } = await pco('/service_types/' + type.id + '/plans', { per_page: 100 });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const from = new Date(today);
    from.setDate(from.getDate() - WEEKS_BACK * 7);
    const to = new Date(today);
    to.setDate(to.getDate() + WEEKS_AHEAD * 7);

    const inRange = plans
      .map((plan) => ({ plan, date: planDate(plan) }))
      .filter(({ date }) => {
        if (!date) return false;
        const d = new Date(date + 'T12:00:00');
        return d >= from && d <= to;
      })
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(-MAX_WEEKS);

    const weeks = [];
    for (const { plan, date } of inRange) {
      const { data: items } = await pco(
        '/service_types/' + type.id + '/plans/' + plan.id + '/items',
        { per_page: 100, include: 'song' }
      );

      const songs = items
        .filter((item) => item.attributes.item_type === 'song' && (item.attributes.title || '').trim())
        .map((item, index) => ({
          track: index + 1,
          title: item.attributes.title.trim(),
        }));

      weeks.push({
        id: plan.id,
        date,
        title: plan.attributes.title || type.attributes.name,
        songs,
      });
    }

    // Drop trailing placeholder plans that have no songs yet, so the picker
    // is not headed by empty future weeks.
    const lastWithSongs = weeks.map((w) => w.songs.length > 0).lastIndexOf(true);
    const listed = lastWithSongs >= 0 ? weeks.slice(0, lastWithSongs + 1) : weeks;
    listed.reverse();

    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=300');
    return res.status(200).json({
      serviceType: type.attributes.name,
      serviceTypeId: type.id,
      generatedAt: new Date().toISOString(),
      weeks: listed,
    });
  } catch (err) {
    const status = err.available ? 404 : 502;
    return res.status(status).json({
      error: err.message,
      ...(err.available ? { serviceTypes: err.available } : {}),
    });
  }
}
