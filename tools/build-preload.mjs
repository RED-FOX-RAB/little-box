// Aevum - the list of modules index.html asks for at once (<link rel="modulepreload">).
// Without it the browser finds the game's modules level by level: main.js, then what it imports, then what those
// import ... and only after all of them the main menu's own modules: 7 request waves one after the other before the
// first menu. With the list every module starts to download with the page, in parallel.
// The list is the static import graph of src/main.js, plus the main menu's modules (ui.js imports them on demand) and,
// for an English browser, the four dictionaries (i18n.js imports them on demand). three.js and its add-ons are
// <link> tags in index.html's head, at the import map's addresses.
// After adding or removing an import:   node tools/build-preload.mjs        (rewrites the list in index.html)
// Numbers only (requests, bytes, depth): node tools/build-preload.mjs --stats
// test/boot-preload-test.mjs fails when index.html's list and the code have drifted apart.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = 'src/main.js';
const MENU = ['src/ui/theme3.js', 'src/ui/menu3.js'];   // (ui.js: import('./theme3.js') -> import('./menu3.js'))
const I18N = 'src/i18n.js';
export const BEGIN = '/* PRELOAD-BEGIN', END = '/* PRELOAD-END */';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// single pass so /* inside a // comment (e.g. a glob like users/{uid}/**) never swallows code down to a later */
export const stripComments = (s) => s.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '/' ? '' : m));
// {st: static imports, dy: import('...') calls} of one module, as paths from the repository root (bare names kept)
export function importsOf(rel) {
  const src = stripComments(read(rel)), st = new Set(), dy = new Set();
  const res = (s) => (s.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), s)) : s);
  for (const m of src.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g)) st.add(res(m[1]));
  for (const m of src.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) dy.add(res(m[1]));
  return { st: [...st], dy: [...dy] };
}
// every module reached from `roots` by static imports: Map(module -> depth), breadth first
export function closure(roots) {
  const depth = new Map(roots.map((r) => [r, 0]));
  for (let q = roots.slice(); q.length;) {
    const next = [];
    for (const f of q) {
      if (!f.startsWith('src/')) continue;   // (three and its add-ons: not ours to read)
      for (const d of importsOf(f).st) if (!depth.has(d)) { depth.set(d, depth.get(f) + 1); next.push(d); }
    }
    q = next;
  }
  return depth;
}
export function plan() {
  const main = closure([ENTRY]), menu = closure(MENU);
  const own = (m) => [...m.keys()].filter((f) => f.startsWith('src/'));
  const ext = (m) => [...m.keys()].filter((f) => !f.startsWith('src/'));
  const short = (list) => list.map((f) => f.slice(4));
  const en = importsOf(I18N).dy.filter((f) => /^src\/i18n\/en-[a-z]+\.js$/.test(f));
  return {
    main, menu,
    PRE: short(own(main)),
    PRE_MENU3: short(own(menu).filter((f) => !main.has(f))),
    PRE_EN: short(en),
    external: [...new Set(ext(main).concat(ext(menu)))],
  };
}
// the three lines index.html holds between PRELOAD-BEGIN and PRELOAD-END
export function listLines(p = plan()) {
  return ['PRE', 'PRE_MENU3', 'PRE_EN'].map((k) => '  var ' + k + " = '" + p[k].join(' ') + "';");
}
// the import map of index.html: {three: url, 'three/addons/': url}
export function importMap(html) {
  const m = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  return m ? JSON.parse(m[1]).imports : {};
}
export function resolveBare(name, map) {
  if (map[name]) return map[name];
  for (const k of Object.keys(map)) if (k.endsWith('/') && name.startsWith(k)) return map[k] + name.slice(k.length);
  return null;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const p = plan();
  if (process.argv.includes('--stats')) {
    const size = (f) => fs.statSync(path.join(ROOT, f)).size;
    const sum = (list) => list.reduce((a, f) => a + size('src/' + f), 0);
    const lv = [];
    for (const d of p.main.values()) lv[d] = (lv[d] || 0) + 1;
    console.log('static graph of ' + ENTRY + ': ' + p.main.size + ' modules (' + p.external.length + ' of them three.js files), ' + sum(p.PRE) + ' bytes of own source');
    console.log('  found level by level: ' + lv.map((n, d) => 'depth ' + d + ': ' + n).join(', '));
    console.log('main menu modules outside that graph: ' + p.PRE_MENU3.join(' ') + ' (' + sum(p.PRE_MENU3) + ' bytes)');
    console.log('English only: ' + p.PRE_EN.join(' ') + ' (' + sum(p.PRE_EN) + ' bytes)');
  } else {
    const file = path.join(ROOT, 'index.html');
    const html = fs.readFileSync(file, 'utf8'), eol = html.includes('\r\n') ? '\r\n' : '\n';
    const a = html.indexOf(BEGIN), b = html.indexOf(END);
    if (a < 0 || b < a) { console.error('index.html: no PRELOAD-BEGIN / PRELOAD-END block'); process.exit(1); }
    const head = html.slice(a, html.indexOf('*/', a) + 2);
    const out = html.slice(0, a) + head + eol + listLines(p).join(eol) + eol + '  ' + html.slice(b);
    if (out !== html) fs.writeFileSync(file, out);
    console.log((out !== html ? 'index.html rewritten: ' : 'index.html already up to date: ') + p.PRE.length + ' + ' + p.PRE_MENU3.length + ' + ' + p.PRE_EN.length + ' modules');
  }
}
