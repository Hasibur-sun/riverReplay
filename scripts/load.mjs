// Creates the tables and loads public/data/replay.json. Safe to run again.
import { readFile } from 'node:fs/promises';
import { pool } from './db.mjs';
const here = p => new URL('../' + p, import.meta.url);
const db = await pool.connect();
try {
  await db.query('begin');
  await db.query(await readFile(here('db/schema.sql'), 'utf8'));
  const { stations, floods } = JSON.parse(await readFile(here('public/data/replay.json'), 'utf8'));
  for (const s of stations) await db.query(`insert into station values ($1,$2,$3,$4,$5,$6,$7) on conflict (id) do update set code=$2,name=$3,river=$4,district=$5,lat=$6,lon=$7`, [s.id, s.code, s.name, s.river, s.district, s.lat, s.lon]);
  for (const f of floods) {
    await db.query('delete from flood where id=$1', [f.id]);
    await db.query('insert into flood values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [f.id, f.title, f.start, f.end, f.focus, f.kind, f.route, f.headline, f.source, f.url]);
    for (const o of f.obs) {
      await db.query('insert into observation values ($1,$2,$3,$4,$5,$6,$7,$8)', [f.id, o.s, o.dl, o.peak, o.date, o.days, o.complete, o.note ?? null]);
      for (const [a, b] of o.periods) await db.query('insert into above_period values ($1,$2,$3,$4)', [f.id, o.s, a, b]);
      for (const [d, v] of o.readings) await db.query(`insert into reading values ($1,($2||' 09:00+06')::timestamptz,$3,$4) on conflict do nothing`, [o.s, d, v, o.dl]);
    }
  }
  await db.query('commit');
  console.log(`Loaded ${stations.length} gauges and ${floods.length} floods.`);
} catch (e) { await db.query('rollback'); throw e; } finally { db.release(); await pool.end(); }
