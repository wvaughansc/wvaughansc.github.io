// api/planning-center.js
//
// Returns the upcoming Sunday sets from Planning Center Services so the
// Sunday Keys builder can show the songs for whichever week is selected.
//
// Credentials live in the project environment (Vercel → Settings →
// Environment Variables), never in the page:
//   PCO_APP_ID        Personal Access Token client_id (username for Basic auth)
//   PCO_SECRET        the same token's secret (password for Basic auth)
//   PCO_SERVICE_TYPE  optional, default "Sunday Morning" (name or id)
//   PCO_WEEKS_BACK    optional, default 2
//   PCO_WEEKS_AHEAD   optional, default 8

const BASE = 'https://api.planningcenteronline.com/services/v2';
const MAX_WEEKS = 12;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const rawAppId = process.env.PCO_APP_ID || '';
  const rawSecret = process.env.PCO_SECRET || '';
  const APP_ID = rawAppId.trim();
  const SECRET = rawSecret.trim();
  const wasTrimmed = rawAppId !== APP_ID || rawSecret !== SECRET;

  const SERVICE_TYPE = process.env.PCO_SERVICE_TYPE || 'Sunday Morning';
  const WEEKS_BACK = Number(process.env.PCO_WEEKS_BACK ?? 2);
  const WEEKS_AHEAD = Number(process.env.PCO_WEEKS_AHEAD ?? 8);

  if (!APP_ID || !SECRET) {
    return res.status(500).json({
      error:
        'Planning Center is not configured. Add PCO_APP_ID and PCO_SECRET to the environment variables.',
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
        'Planning Center rejected the credentials (401). PCO_APP_ID must be the client_id of a Personal Access Token and PCO_SECRET that same token\u2019s secret.' +
          (wasTrimmed ? ' Surrounding whitespace was trimmed from the values.' : '')
      );
    }

    if (response.status === 403) {
      throw new Error(
        'Planning Center refused access (403). The token\u2019s user can log in but cannot read Services data \u2014 check their Services permissions.'
      );
    }

    if (!response.ok) {
      const body = await response.text();
      throw new Error('Planning Center ' + response.status + ': ' + body.slice(0, 200));
    }
    return response.json();
  }

  function planDate(plan) {
    const raw = plan.attributes.sort_date || plan.attributes.dates || '';
    if (!raw) return null;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
  }

  try {
    const { data: types } = await pco('/service_types', { per_page: 100 });
    const wanted = SERVICE_TYPE.trim().toLowerCase();
    const type =
      types.find((t) => t.attributes.name.trim().toLowerCase() === wanted) ||
      types.find((t) => t.attributes.name.toLowerCase().includes(wanted));

    if (!type) {
      return res.status(404).json({
        error: 'Service type "' + SERVICE_TYPE + '" was not found in Planning Center.',
        serviceTypes: types.map((t) => t.attributes.name),
      });
    }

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

    weeks.reverse();

    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=300');
    return res.status(200).json({
      serviceType: type.attributes.name,
      generatedAt: new Date().toISOString(),
      weeks,
    });
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
}
