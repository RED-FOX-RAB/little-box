// Aevum - the first load: index.html asks for every module of the game at once (modulepreload), so they download in
// parallel and not level by level. This checks that its list is the code's import graph (a module missing from the
// list is found late again, one that is gone would be downloaded for nothing), that three.js is preloaded at exactly
// the import map's addresses (another address would be a second download), and that nothing on the way to the menu
// waits in a module's top level for a download that starts late.
// When it fails after an import was added or removed: node tools/build-preload.mjs
// Run: node test/boot-preload-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, BEGIN, END, plan, listLines, importMap, resolveBare, stripComments } from '../tools/build-preload.mjs';

let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + t); };
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const p = plan();

console.log('the list in index.html');
const a = html.indexOf(BEGIN), b = html.indexOf(END);
const block = a >= 0 && b > a ? html.slice(html.indexOf('*/', a) + 2, b).split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim()) : [];
const want = listLines(p);
ok(block.length === 3 && block.every((l, i) => l === want[i]), 'the preload lists are the import graph of the code (else: node tools/build-preload.mjs)');
if (block.join('\n') !== want.join('\n')) {
  const got = new Set(block.join(' ').match(/[\w/-]+\.js/g) || []), need = new Set(want.join(' ').match(/[\w/-]+\.js/g) || []);
  console.log('       missing: ' + ([...need].filter((f) => !got.has(f)).join(' ') || '-') + '   gone: ' + ([...got].filter((f) => !need.has(f)).join(' ') || '-'));
}
ok(p.PRE[0] === 'main.js' && p.PRE.every((f) => fs.existsSync(path.join(ROOT, 'src', f))), 'every listed module exists, the entry first');
ok(p.PRE.includes('cloud/codec.js'), 'imports after // comments containing /* (e.g. src/cloud/sync.js -> codec.js) are found');
ok(p.PRE_MENU3.includes('ui/menu3.js') && p.PRE_MENU3.includes('ui/theme3.js'), 'the main menu\'s own modules are in the menu list');
ok(p.PRE_EN.length === 4 && !p.PRE_EN.some((f) => p.main.has('src/' + f)), 'the English dictionaries: four files, none of them in the static graph (Turkish players do not load them)');

console.log('three.js');
const map = importMap(html);
const links = [...html.matchAll(/<link rel="modulepreload" href="(https:[^"]+)">/g)].map((m) => m[1]);   // (the tags in the markup, not the ones the loader writes)
const ext = p.external.map((n) => resolveBare(n, map));
ok(/\/three@[\d.]+\/build\/three\.module\.min\.js$/.test(map.three || ''), 'the import map names the minified build');
ok(ext.every(Boolean) && ext.every((u) => links.includes(u)) && links.every((u) => ext.includes(u)), 'the <link> tags are exactly the three.js files the code imports, at the import map\'s addresses');
ok(html.indexOf('<script type="importmap">') < html.indexOf('<link rel="modulepreload"'), 'the import map comes before the first preload');

console.log('what the loader writes');
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
function run({ sha = 'a'.repeat(40), host = 'aevum.example', search = '', lang = ['tr-TR'], stored = null } = {}) {
  const written = [];
  const document = {
    querySelector: () => ({ content: sha }), write: (s) => written.push(s), getElementById: () => null, documentElement: { classList: { add() {} } },
  };
  const ctx = vm.createContext({ window: {}, document, location: { hostname: host, search }, console, navigator: { languages: lang, language: lang[0] }, localStorage: { getItem: () => stored } });
  vm.runInContext(inline[1], ctx);
  return written.filter((w) => w.includes('modulepreload')).map((w) => /href="([^"]+)"/.exec(w)[1]);
}
const CDN = 'https://cdn.jsdelivr.net/gh/flickrz/aevum-rts@' + 'a'.repeat(40) + '/src/';
let w = run();
ok(w.length === p.PRE.length + p.PRE_MENU3.length && w.every((u) => u.startsWith(CDN)) && w[0] === CDN + 'main.js', 'live site, Turkish: ' + w.length + ' modules from jsDelivr at the deployed commit, none of them English');
ok(new Set(w).size === w.length, 'no module twice');
w = run({ lang: ['en-US'] });
ok(w.length === p.PRE.length + p.PRE_MENU3.length + 4 && w.includes(CDN + 'i18n/en-ui.js'), 'English browser: the four dictionaries too');
w = run({ lang: ['en-US'], stored: 'tr' });
ok(!w.some((u) => u.includes('/i18n/en-')), 'English browser, Turkish chosen in the settings: no dictionaries');
w = run({ lang: ['de-DE', 'tr'], stored: null });
ok(!w.some((u) => u.includes('/i18n/en-')), 'Turkish among the browser\'s languages: Turkish (as src/i18n.js decides)');
w = run({ search: '?eskimenu' });
ok(w.length === p.PRE.length, '?eskimenu: without the new menu\'s modules');
ok(run({ sha: '' }).length === 0 && run({ host: 'localhost' }).length === 0, 'no commit / a local server: nothing is preloaded from the CDN');

console.log('nothing waits in a module\'s top level');
const topAwait = (rel) => /^(?:const|let|var)?[^\n]*\bawait\b/m.test(stripComments(fs.readFileSync(path.join(ROOT, rel), 'utf8')).split(/\r?\n/).filter((l) => /^\S/.test(l) && !/^(async |export async |function |export function )/.test(l)).join('\n'));
const waits = [...p.main.keys()].filter((f) => f.startsWith('src/')).filter(topAwait);
ok(waits.length === 1 && waits[0] === 'src/i18n.js', 'only src/i18n.js awaits at the top level (the English texts, for English only): ' + waits.join(' '));
const icons = fs.readFileSync(path.join(ROOT, 'src/icons.js'), 'utf8');
ok(/export const spriteReady = loadSprite\(\);/.test(icons) && /window\.AEVUM_SPRITE/.test(icons) && /window\.AEVUM_SPRITE = import\(/.test(html), 'the icon sprite: started by index.html, taken by icons.js without holding the modules');

console.log('boot splash on errors');
function runBody({ code = 'https://cdn.jsdelivr.net/gh/flickrz/aevum-rts@' + 'a'.repeat(40) + '/', fail = () => false, fire = null } = {}) {
  let removed = 0;
  const splash = { remove() { removed++; } }, listeners = {}, scripts = [];
  const win = { AEVUM_CODE: code, addEventListener: (k, fn) => { (listeners[k] = listeners[k] || []).push(fn); } };
  const document = {
    getElementById: (id) => (id === 'boot-splash' && !removed ? splash : null),
    createElement: () => ({ type: '', src: '', onerror: null }),
    body: { appendChild: (s) => { scripts.push(s.src); if (fail(s.src) && s.onerror) s.onerror(); } },
  };
  vm.runInContext(inline[2], vm.createContext({ window: win, document, console: { warn() {} } }));
  if (fire && listeners[fire]) for (const fn of listeners[fire]) fn();
  return { removed, scripts };
}
let b0 = runBody({ fail: (s) => s.startsWith('https://') });
ok(b0.scripts.length === 2 && b0.removed === 0, 'CDN fails -> host fallback loads, splash stays until main.js runs');
b0 = runBody({ fail: () => true });
ok(b0.scripts.length === 2 && b0.removed === 1, 'both CDN and host fail -> splash is removed');
b0 = runBody({ code: './', fail: () => true });
ok(b0.scripts.length === 1 && b0.removed === 1, 'local host fails -> splash is removed');
b0 = runBody({ fire: 'error' });
ok(b0.removed === 1, 'uncaught error before boot -> splash is removed');
b0 = runBody({ fire: 'unhandledrejection' });
ok(b0.removed === 1, 'unhandled rejection before boot -> splash is removed');
const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
ok(/function showError\([^)]*\)\s*\{\s*hideSplash\(\);/.test(mainSrc), 'showError() dismisses the boot splash');

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
