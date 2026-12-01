// The selection panel and the command card when selected units die: node test/sel-prune-test.mjs
// ui.js updates both in place (_pruneSel, _cardKeep) instead of building them again. This runs the real methods
// (cut out of src/ui/ui.js: the file itself needs a browser) on a small DOM and compares the result, node by node,
// with a fresh _buildSel / _renderCard of the same selection.
import fs from 'node:fs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; return !!c; };

// ---- a small DOM: elements, text, innerHTML of simple markup, the selectors the two methods use ----
let made = 0;
class Node {
  constructor(tag) { this.tag = tag; this.className = ''; this.attrs = ''; this.kids = []; this.parent = null; this.text = null; this.listeners = []; this.scrollTop = 0; made++; }
  get classList() { const n = this; const list = () => n.className.split(' ').filter(Boolean); return { toggle(c, on) { const s = new Set(list()); if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); n.className = [...s].join(' '); }, add(c) { this.toggle(c, true); }, remove(c) { this.toggle(c, false); }, contains: (c) => list().includes(c) }; }
  addEventListener(t) { this.listeners.push(t); }
  append(...ns) { for (const k of ns) { if (k.parent) k.remove(); k.parent = this; this.kids.push(k); } }
  remove() { if (this.parent) { this.parent.kids.splice(this.parent.kids.indexOf(this), 1); this.parent = null; } }
  get firstChild() { return this.kids[0] || null; }
  get lastChild() { return this.kids[this.kids.length - 1] || null; }
  get isConnected() { let n = this; while (n.parent) n = n.parent; return n === ROOT; }
  get textContent() { return this.text != null ? this.text : this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { if (this.tag === '#text') { this.text = String(v); return; } for (const k of this.kids) k.parent = null; this.kids = []; const t = new Node('#text'); t.text = String(v); this.append(t); }
  set innerHTML(html) {
    for (const k of this.kids) k.parent = null; this.kids = [];
    let cur = this; const re = /<(\/?)([a-zA-Z0-9]+)([^>]*?)(\/?)>|([^<]+)/g; let m;
    while ((m = re.exec(html))) {
      if (m[5] != null) { const t = new Node('#text'); t.text = m[5]; cur.append(t); continue; }
      if (m[1]) { cur = cur.parent; continue; }
      const n = new Node(m[2]); const cls = /class="([^"]*)"/.exec(m[3]); n.className = cls ? cls[1] : ''; n.attrs = m[3].replace(/\s*class="[^"]*"/, '').trim();
      cur.append(n); if (!m[4]) cur = n;
    }
  }
  _all(out = []) { for (const k of this.kids) { if (k.tag !== '#text') { out.push(k); k._all(out); } } return out; }
  querySelectorAll(sel) {   // '.a', '.a b' (descendant, by class or tag)
    const parts = sel.split(' '), is = (n, p) => (p[0] === '.' ? n.className.split(' ').includes(p.slice(1)) : n.tag === p);
    return this._all().filter((n) => { if (!is(n, parts[parts.length - 1])) return false; let a = n.parent; for (let i = parts.length - 2; i >= 0; i--) { while (a && !is(a, parts[i])) a = a.parent; if (!a) return false; a = a.parent; } return true; });
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
const ROOT = new Node('body');
// what is on screen: tags, classes, attributes, text, in order (plus the handlers a tile / button needs)
const dump = (n) => (n.tag === '#text' ? JSON.stringify(n.text) : `<${n.tag}.${n.className}${n.attrs ? ' ' + n.attrs : ''}${n.onclick ? ' onclick' : ''}${n.oncontextmenu ? ' ctx' : ''}${n._tipSpec ? ' tip=' + JSON.stringify(n._tipSpec()) : ''}${n.listeners.length ? ' on:' + n.listeners.join('+') : ''}>[${n.kids.map(dump).join('')}]`);

// ---- the real methods ----
const src = fs.readFileSync(new URL('../src/ui/ui.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error('ui.js layout changed: ' + from); return src.slice(a, b); };
const el = (tag, cls, html) => { const e = new Node(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const ico = (k) => `<svg class="gi"><use href="#gi-${k}"/></svg>`;
const NAMES = { spearman: 'Mızrakçı', archer: 'Okçu', knight: 'Şövalye', villager: 'Köylü', house: 'Ev' };
const scope = { el, ico, tr: (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => a[i]), esc: (s) => s, safe: (f, d) => { try { return f(); } catch (e) { return d; } }, UNITS: {}, BUILDINGS: {}, TECHS: {}, CLS_TR: {}, pHex: () => '#fff', SEL_TILES: 200, HOTKEYS: 'QWERTASDFGZXCVB'.split(''), CARD_GUARD_MS: 250,
  cmdHtml: new Function('return ' + cut('const cmdHtml = ', '\n').slice('const cmdHtml = '.length).replace(/;\s*$/, ''))() };
const body = cut('  _buildSel(ents) {', '  // ------------------------------------------------------------------ command card') + cut('  _renderCard(ents) {', '  _press(b) {');
const Panel = new Function(...Object.keys(scope), 'return class {\n' + body + '\n}')(...Object.values(scope));
function mk() {
  const u = new Panel();
  u.selEl = el('div', 'selpanel'); u.cardEl = el('div', 'card'); ROOT.append(u.selEl, u.cardEl);
  u._def = (e) => ({ name: NAMES[e.type], icon: ico((e.kind === 'unit' ? 'u-' : 'b-') + e.type) });
  u._tip = (node, fn) => { node._tipSpec = fn; };
  u._click = () => {}; u._hideTip = () => {}; u._me = () => 0; u.app = { selection: [], select() {} }; u.page = 'root';
  return u;
}

console.log('Selection panel');
{
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
  const types = ['spearman', 'archer', 'knight', 'villager'];
  let ents = Array.from({ length: 260 }, (_, i) => ({ id: 100 + i, kind: 'unit', type: types[i % 7 === 0 ? 3 : i % 3], hp: 40, maxHp: 40 }));
  const live = mk(); live._buildSel(ents);
  ok(live._selTiles.length === 200 && live._selChips.length === 4, 'built: 200 tiles of 260 units, 4 type chips');
  let same = true, aligned = true, steps = 0, reorders = 0, refills = 0, tilesMade = 0, falls = 0;
  const kills = [[5], [0], [259], [199, 200, 201], [3, 4, 5, 6, 7, 8, 9, 10]];
  while (ents.length > 2) {
    const k = kills[steps] || Array.from({ length: 1 + Math.floor(rnd() * (steps % 9 === 0 ? 25 : 3)) }, () => Math.floor(rnd() * ents.length));
    // (every 11th step: all units of one type at once)
    const dead = new Set(steps % 11 === 10 ? ents.filter((e) => e.type === ents[0].type).map((e) => e.id) : k.map((i) => ents[Math.min(i, ents.length - 1)].id));
    const next = ents.filter((e) => !dead.has(e.id)); if (next.length < 2) break;
    const before = live._selChips.map((c) => c.t).join(), tiles0 = live._selTiles.length, m0 = made;
    if (!live._pruneSel(next)) { falls++; live._buildSel(next); }
    tilesMade += made - m0;
    if (tiles0 === 200 && next.length >= 200) refills++;
    if (live._selChips.map((c) => c.t).join() !== before) reorders++;
    const fresh = mk(); fresh._buildSel(next);
    if (dump(live.selEl) !== dump(fresh.selEl)) { same = false; console.log('   differs at step', steps); break; }
    const mu = live._selMu; for (let i = 0; i < mu.length; i++) if (mu[i].parent._id !== next[i].id || mu[i].tag !== 'i') aligned = false;
    if (mu.length !== Math.min(200, next.length) || live._selIds.join() !== next.map((e) => e.id).join()) aligned = false;
    fresh.selEl.remove(); fresh.cardEl.remove();
    ents = next; steps++;
  }
  ok(same && steps > 40, 'after each of ' + steps + ' rounds of deaths the panel is node for node what a rebuild gives');
  ok(aligned, 'the health bars stay paired with their units');
  ok(reorders > 0 && refills > 0, 'covered: type chips changed places or left (' + reorders + '), hidden units moved up into the 200 (' + refills + ')');
  ok(falls === 0, 'never fell back to a rebuild');
  const u = mk(); const E = Array.from({ length: 150 }, (_, i) => ({ id: i + 1, kind: 'unit', type: types[i % 3], hp: 1, maxHp: 1 }));
  u._buildSel(E); const m1 = made; u._pruneSel(E.filter((e) => e.id !== 77)); const pr = made - m1;
  const m2 = made; u._buildSel(E.filter((e) => e.id !== 77)); const rb = made - m2;
  console.log('   one death in a 150-unit selection: nodes created ' + rb + ' (rebuild) -> ' + pr + ' (in place)');
  ok(pr <= 2 && rb > 500, 'one death creates no element, only the two changed count texts (a rebuild creates ' + rb + ' nodes)');
  // not this case -> false, and nothing was touched
  const v = mk(); v._buildSel(E); const d0 = dump(v.selEl);
  ok(v._pruneSel(E) === false && v._pruneSel(E.slice(0, 1)) === false && v._pruneSel([]) === false, 'same list, one unit left, nothing left -> rebuild');
  ok(v._pruneSel([E[3], E[2], E[5]]) === false, 'another order -> rebuild');
  ok(v._pruneSel(E.slice(0, 50).concat([{ id: 999, kind: 'unit', type: 'archer' }])) === false, 'a new unit in the list -> rebuild');
  ok(v._pruneSel(E.slice(1).map((e, i) => (i === 4 ? Object.assign({}, e, { type: e.type === 'knight' ? 'archer' : 'knight' }) : e))) === false, 'a unit changed its type -> rebuild');
  ok(v._pruneSel(E.slice(1).map((e) => Object.assign({}, e, { type: 'villager' }))) === false, 'a type without a chip -> rebuild');
  ok(dump(v.selEl) === d0, 'a refused update leaves the panel untouched');
  const w = mk(); const B = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, kind: 'building', type: 'house', hp: 1, maxHp: 1 }));
  w._buildSel(B); ok(w._pruneSel(B.slice(1)) === false, 'several buildings (another layout) -> rebuild');
  const x = mk(); const M = E.slice(0, 3).concat(B); x._buildSel(M);
  ok(x._pruneSel(B) === false, 'units + buildings, the units die: only buildings left -> rebuild');
}

console.log('Command card');
{
  const u = mk(); u._pruned = true;
  const mkSpecs = (lbl) => { const s = new Array(15).fill(null); s[0] = { icon: ico('x-move'), name: 'Yürü', run() {} }; s[1] = { icon: ico('x-stop'), name: 'Dur', lbl, active: () => true }; s[14] = { icon: ico('x-del'), name: 'Sil' }; return s; };
  let specs = mkSpecs('3'); u._specs = () => specs;
  u._renderCard([]); const nodes = u.buttons.map((b) => b && b.node), d0 = dump(u.cardEl);
  ok(u.buttons.filter(Boolean).length === 3 && u.cardEl.kids.length === 15, 'built: 3 buttons, 12 empty slots');
  u.buttons[1].node.classList.add('active');
  const s2 = mkSpecs('3'); delete s2[1].active; specs = s2; const m0 = made; u._renderCard([]);
  ok(made === m0 && u.buttons.every((b, i) => (b ? b.node === nodes[i] && b.spec === s2[i] : !nodes[i])), 'same card after a death: the buttons stay and carry the new specs');
  ok(u.buttons[1].node._tipSpec() === s2[1] && !u.buttons[1].node.classList.contains('active') && s2[0].hotkey === 'Q', 'tooltip and hotkey follow the new spec; a stale "active" mark is cleared');
  const fresh = mk(); fresh._specs = () => s2; fresh._renderCard([]);
  ok(dump(u.cardEl) === dump(fresh.cardEl), 'and the card is node for node what a rebuild gives');
  specs = mkSpecs('2'); u._renderCard([]);
  ok(u.buttons[1].node !== nodes[1] && dump(u.cardEl) !== d0, 'a button that looks different (label 3 -> 2): the card is built again');
  const n3 = u.buttons.map((b) => b && b.node); specs = mkSpecs('2'); specs[5] = { icon: 'x', name: 'Yeni' }; u._renderCard([]);
  ok(u.buttons[0].node !== n3[0] && !!u.buttons[5], 'another set of buttons: built again');
  const n4 = u.buttons.map((b) => b && b.node); u._pruned = false; u._renderCard([]);
  ok(u.buttons[0].node !== n4[0], 'any other refresh (not dead units) builds the card as before');
  u._pruned = true; u.page = 'build'; const n5 = u.buttons.map((b) => b && b.node); u._renderCard([]);
  ok(u.buttons[0].node !== n5[0] && u._cardGuardT > 0, 'a page switch builds the card and starts the click guard as before');
}

console.log(fails ? '\nFAILED: ' + fails : '\nALL OK');
process.exit(fails ? 1 : 0);
