#!/usr/bin/env node
/**
 * Pull upcoming Sunday sets from Planning Center Services into data/sets.json.
 *
 * Credentials come from a Personal Access Token (never commit them):
 *   export PCO_APP_ID=...      # Application ID
 *   export PCO_SECRET=...      # Secret
 *   npm run sync
 *
 * Optional:
 *   PCO_SERVICE_TYPE="Sunday Morning"   name (or numeric id) of the service type
 *   PCO_WEEKS_BACK=2  PCO_WEEKS_AHEAD=8  how far either side of today to include
 *
 * Prompts are not stored in sets.json; they live in data/prompts.json keyed by
 * song title, so syncing never overwrites the prompts you have written.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'https://api.planningcenteronline.com/services/v2';
const OUT = path.join(process.cwd(), 'data', 'sets.json');

const APP_ID = process.env.PCO_APP_ID;
const SECRET = process.env.PCO_SECRET;
const SERVICE_TYPE = process.env.PCO_SERVICE_TYPE || 'Sunday Morning';
const WEEKS_BACK = Number(process.env.PCO_WEEKS_BACK ?? 2);
const WEEKS_AHEAD = Number(process.env.PCO_WEEKS_AHEAD ?? 8);

if (!APP_ID || !SECRET) {
  console.error('Missing credentials. Set PCO_APP_ID and PCO_SECRET (Planning Center → Developer → Personal Access Tokens).');
  process.exit(1);
}

const AUTH = `Basic ${Buffer.from(`${APP_ID}:${SECRET}`).toString('base64')}`;

async function get(pathname, params = {}) {
  const url = new URL(BASE + pathname);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const res = await fetch(url, {
    headers: { Authorization: AUTH, Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`GET ${url.pathname} → ${res.status} ${res.statusText}: ${(await res.text()).slice(0, 300)}`);
  }
  return res.json();
}

async function resolveServiceType() {
  if (/^\d+$/.test(SERVICE_TYPE)) return { id: SERVICE_TYPE, name: `Service type ${SERVICE_TYPE}` };

  const { data } = await get('/service_types', { per_page: 100 });
  const wanted = SERVICE_TYPE.trim().toLowerCase();
  const match =
    data.find((st) => st.attributes.name.trim().toLowerCase() === wanted) ||
    data.find((st) => st.attributes.name.toLowerCase().includes(wanted));

  if (!match) {
    const names = data.map((st) => `"${st.attributes.name}"`).join(', ');
    throw new Error(`Service type "${SERVICE_TYPE}" not found. Available: ${names}`);
  }
  return { id: match.id, name: match.attributes.name };
}

function planDate(plan) {
  const raw = plan.attributes.sort_date || (plan.attributes.dates || '');
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

async function songsForPlan(serviceTypeId, planId) {
  const { data } = await get(`/service_types/${serviceTypeId}/plans/${planId}/items`, {
    per_page: 100,
    include: 'song',
  });

  const songs = [];
  for (const item of data) {
    if (item.attributes.item_type !== 'song') continue;
    const title = (item.attributes.title || '').trim();
    if (!title) continue;
    songs.push({ track: songs.length + 1, title });
  }
  return songs;
}

async function main() {
  const serviceType = await resolveServiceType();
  console.log(`Service type: ${serviceType.name} (${serviceType.id})`);

  const { data: plans } = await get(`/service_types/${serviceType.id}/plans`, { per_page: 100 });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = new Date(today);
  from.setDate(from.getDate() - WEEKS_BACK * 7);
  const to = new Date(today);
  to.setDate(to.getDate() + WEEKS_AHEAD * 7);

  const inRange = plans
    .map((plan) => ({ plan, date: planDate(plan) }))
    .filter(({ date }) => date && new Date(`${date}T12:00:00`) >= from && new Date(`${date}T12:00:00`) <= to)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  if (!inRange.length) {
    console.warn('No plans found in the requested date range. Check the service type and plan dates.');
  }

  const weeks = [];
  for (const { plan, date } of inRange) {
    const songs = await songsForPlan(serviceType.id, plan.id);
    console.log(`  ${date}  ${plan.attributes.title || '(untitled plan)'}  — ${songs.length} song(s)`);
    weeks.push({
      id: plan.id,
      date,
      title: plan.attributes.title || serviceType.name,
      serviceType: serviceType.name,
      seriesTitle: plan.attributes.series_title || null,
      songs,
    });
  }

  weeks.reverse(); // newest first, matching the dropdown order

  const payload = {
    serviceType: serviceType.name,
    generatedAt: new Date().toISOString(),
    source: 'planning-center',
    weeks,
  };

  await writeFile(OUT, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`\nWrote ${weeks.length} week(s) to ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => {
  console.error(`\nSync failed: ${err.message}`);
  process.exit(1);
});
