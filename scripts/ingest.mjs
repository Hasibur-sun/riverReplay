// Imports 3-hourly readings from the FFWC API and makes them a flood you can replay.
//   node scripts/ingest.mjs --id 2026-aug --title "Aug 2026" --from 2026-08-01 --to 2026-09-10 [--route trunk] [--stations 48,66]
import { pool } from './db.mjs';
const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1]; };
const { FFWC_BASE = 'https://api.ffwc.gov.bd/data_load', FFWC_KEY, FFWC_KEY_HEADER, FFWC_DELAY_MS = '1500' } = process.env;
const [id, from, to] = ['id', 'from', 'to'].map(arg), DAY = 864e5, day = s => Date.parse(s + 'T00:00:00Z');
if (!id || !(day(from) <= day(to))) { console.error('Need --id, --from YYYY-MM-DD and --to YYYY-MM-DD.'); process.exit(1); }
if (FFWC_KEY && !FFWC_KEY_HEADER) { console.error('Set FFWC_KEY_HEADER to the header name BWDB gave you with your key.'); process.exit(1); }
const headers = { accept: 'application/json', ...(FFWC_KEY && { [FFWC_KEY_HEADER]: FFWC_KEY }) };
const num = v => { const n = v == null || String(v).trim() === '' ? NaN : Number(v); return Number.isFinite(n) ? n : null; };   // the feed uses "-" and "#N/A"

const only = arg('stations')?.split(',').map(Number);
const { rows: stations } = await pool.query('select id, name from station where $1::int[] is null or id = any($1) order by id', [only ?? null]);
const got = new Map(); let failed = [];
for (const s of stations) {
  // Each call returns the 40 days up to a date, so walk back from the end.
  for (let end = day(to); end >= day(from); end -= 40 * DAY) {
    const url = `${FFWC_BASE}/observed-waterlevel-by-station-and-date/${s.id}/${new Date(end).toISOString().slice(0, 10)}/`;
    let res; try { res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) }); } catch (e) { failed.push(`${s.name}: ${e.message}`); continue; }
    if (res.status === 401 || res.status === 403) { console.error(`FFWC refused access (${res.status}). Register for the API with BWDB (api.support@bwdb.gov.bd) and set FFWC_KEY.`); process.exit(2); }
    if (!res.ok) { failed.push(`${s.name}: HTTP ${res.status}`); continue; }
    const body = await res.json(), list = Array.isArray(body) ? body : body.results ?? body.data ?? [];
    for (const r of list) {
      if (r.st_id != null && String(r.st_id) !== String(s.id)) continue;            // never mix gauges up
      const v = num(r.waterlevel), at = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)/.exec(r.wl_date ?? '');
      if (v == null || !at || at[1] < from || at[1] > to) continue;
      // FFWC writes Dhaka clock time, even where the text ends in Z.
      await pool.query('insert into reading values ($1,$2,$3,$4) on conflict (station_id, at) do update set level_m=$3, danger_m=$4', [s.id, `${at[1]}T${at[2]}:00+06:00`, v, num(r.dangerlevel)]);
      got.set(s.id, (got.get(s.id) ?? 0) + 1);
    }
    await new Promise(r => setTimeout(r, +FFWC_DELAY_MS));
  }
}
if (!got.size) { console.error('No readings came back, so no flood was created.', failed.slice(0, 5)); process.exit(3); }
const title = arg('title') ?? id, window = `(at at time zone 'Asia/Dhaka')::date between $2 and $3`;
const { rows: [top] } = await pool.query(`select s.name, s.river, round((level_m-danger_m)*100) cm, (at at time zone 'Asia/Dhaka')::date::text d from reading join station s on s.id=station_id where station_id=any($1) and danger_m is not null and ${window} order by level_m-danger_m desc limit 1`, [[...got.keys()], from, to]);
const head = !top ? `Readings from ${got.size} gauges.` : top.cm > 0 ? `The ${top.river} at ${top.name} rose furthest above danger, by ${top.cm} cm.` : `No gauge with readings passed its danger level.`;
await pool.query('delete from flood where id=$1', [id]);
await pool.query('insert into flood values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, title, from, to, from, 'readings', arg('route') ?? 'trunk', head, 'FFWC observed water levels, highest reading each day', 'https://ffwc.gov.bd']);
await pool.query(`insert into observation (flood_id, station_id, danger_m, peak_m, peak_date)
  select distinct on (station_id) $4, station_id, danger_m, level_m, (at at time zone 'Asia/Dhaka')::date from reading where station_id=any($1) and ${window} order by station_id, level_m desc, at`, [[...got.keys()], from, to, id]);
console.log(`${id}: ${got.size} of ${stations.length} gauges, ${[...got.values()].reduce((a, b) => a + b)} readings.`);
if (failed.length) console.log(`${failed.length} requests failed:\n  ${failed.slice(0, 20).join('\n  ')}`);
await pool.end();
