// Aevum - what the static server hands out (server.js servedPath): the game (page, icons, manifest, style.css, src/**,
// assets/**) and nothing else in its folder: not the server, tools, tests, nor local files the repo ignores (a
// service-account key, drafts/), which a LAN address or a tunnel (baslat-online.bat) would put on the internet.
// Run: node test/serve-scope-test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 6900 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
// a fake key next to the game, as a contributor following CONTRIBUTING.md might keep one (the repo ignores the name)
const KEY = path.join(ROOT, 'serve-scope-test-firebase-sa.json');
fs.writeFileSync(KEY, '{"private_key":"not a real key"}');
const srv = await new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), AEVUM_NO_AUTH: '1', AEVUM_SA: '', AEVUM_SECRET: '' }), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  const to = setTimeout(() => reject(new Error('server did not start: ' + out)), 8000);
  p.stdout.on('data', (d) => { out += d; if (out.includes('calisiyor')) { clearTimeout(to); resolve(p); } });
  p.stderr.on('data', (d) => { out += d; });
});
const status = async (u) => { const r = await fetch(base + u); await r.arrayBuffer(); return r.status; };
try {
  for (const u of ['/', '/index.html', '/style.css', '/manifest.webmanifest', '/favicon.ico', '/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/src/main.js', '/src/ui/menu2.css', '/assets/LICENSE.md']) {
    ok(await status(u) === 200, 'served: ' + u);
  }
  ok(await status('/src/nope.js') === 404, 'a missing file under src/ is a 404');
  for (const u of ['/serve-scope-test-firebase-sa.json', '/server.js', '/srv/identity.mjs', '/srv/admin-page.html', '/tools/announce.mjs', '/test/net-test.mjs', '/package.json', '/render.yaml', '/README.md', '/baslat.bat', '/drafts/x.md', '/docs/HANDOFF.md', '/src/../server.js', '/src/..%5cserver.js', '/assets/..%2fserver.js', '/.gitignore']) {
    ok(await status(u) === 403, 'not served: ' + u);
  }
  ok((await fetch(base + '/admin')).status === 200, '/admin (its own route) still answers');
} catch (e) {
  fails++; console.log('  FAIL ' + (e && e.stack || e));
} finally {
  srv.kill();
  try { fs.unlinkSync(KEY); } catch { /* ignore */ }
}
console.log(fails ? `\n${fails} FAILED, ${passes} passed` : `\nALL ${passes} PASSED`);
process.exit(fails ? 1 : 0);
