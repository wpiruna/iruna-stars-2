/**
 * Draws the players again: opens Chrome without a window, bakes the atlas (hornear.js) and leaves
 * it in src/render/atlas/. Development only; see LEEME.md.
 *   node --experimental-websocket tools/atletas/hornear.mjs            everything
 *   node --experimental-websocket tools/atletas/hornear.mjs ver a.png float/0/1,shoot/2/6   a few, to look at them
 *   node --experimental-websocket tools/atletas/hornear.mjs capas dir float/0/1 [232]        their layers and measures (pages with dolls)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'src', 'render', 'atlas');
const [mode, shot, solo, size] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.gltf': 'model/gltf+json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atletas-'));
const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((ok) => { let log = ''; chrome.stderr.on('data', (d) => { log += d; const m = log.match(/127\.0\.0\.1:(\d+)\/devtools/); if (m) ok(m[1]); }); });
try {
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl); const waiting = new Map(); let id = 0;
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m.result ?? m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.error(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
  await new Promise((ok) => (ws.onopen = ok));
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1060, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/tools/atletas/hornear.html${solo ? `?solo=${solo}${size ? `&s=${size}` : ''}` : ''}` });
  for (let i = 0; !(await run('window.listo === true')); i++) { if (i > 1800) throw new Error('No termina'); if (i % 40 === 39) console.log(`${await run('window.hecho')} de ${await run('window.total')} dibujos`); await new Promise((ok) => setTimeout(ok, 500)); }
  console.log(await run('JSON.stringify(info)'));
  if (mode === 'ver') fs.writeFileSync(shot, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  else if (mode === 'capas') { fs.mkdirSync(shot, { recursive: true }); fs.writeFileSync(path.join(shot, 'capas.json'), await run('meta')); fs.writeFileSync(path.join(shot, 'capas.png'), Buffer.from((await run('lamina(0)')).split(',')[1], 'base64')); }
  else {
    fs.mkdirSync(out, { recursive: true }); for (const f of fs.readdirSync(out)) if (/^jugadores-\d+\.webp$/.test(f)) fs.rmSync(path.join(out, f));
    fs.writeFileSync(path.join(out, 'jugadores.json'), `${await run('meta')}\n`); let bytes = 0;
    for (let i = 0; i < (await run('info.laminas.length')); i++) { const png = Buffer.from((await run(`lamina(${i})`)).split(',')[1], 'base64'); const info = await sharp(png).webp({ quality: 66, alphaQuality: 80, effort: 6 }).toFile(path.join(out, `jugadores-${i}.webp`)); bytes += info.size; }
    const face = await sharp(Buffer.from((await run('retrato')).split(',')[1], 'base64')).webp({ quality: 82, effort: 6 }).toFile(path.join(out, 'miriam.webp'));
    console.log(`Láminas: ${(bytes / 1024).toFixed(0)} KB · retrato de Miriam: ${(face.size / 1024).toFixed(0)} KB`);
  }
  ws.close();
} finally { chrome.kill(); server.close(); }
await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(profile, { recursive: true, force: true });
