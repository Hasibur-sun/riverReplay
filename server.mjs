// Serves the page. /data/replay.json comes from Postgres, everything else from public/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './scripts/db.mjs';
const root = fileURLToPath(new URL('./public', import.meta.url)), port = process.env.PORT || 3000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
createServer(async (req, res) => {
  const send = (code, type, body) => res.writeHead(code, { 'content-type': /^(image|font)/.test(type) ? type : type + '; charset=utf-8', 'cache-control': 'no-cache' }).end(body);
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/data/replay.json') return send(200, types['.json'], (await pool.query('select doc::text from replay')).rows[0].doc);
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + '/') || !types[extname(file)]) return send(404, 'text/plain', 'Not found');
    send(200, types[extname(file)], await readFile(file));
  } catch (e) { const gone = e.code === 'ENOENT'; if (!gone) console.error(e); send(gone ? 404 : e instanceof URIError ? 400 : 500, 'text/plain', gone ? 'Not found' : 'Server error'); }
}).listen(port, () => console.log(`River Replay: http://localhost:${port}`));
