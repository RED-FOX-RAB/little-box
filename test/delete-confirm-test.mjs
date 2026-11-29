// Delete confirmation dialog (owner approved 2026-11-29): node test/delete-confirm-test.mjs
import { readFileSync } from 'node:fs';
import { ask, askOpen, deleteConfirmText } from '../src/ui/ask.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// 1) Pure deleteConfirmText rules
ok(deleteConfirmText([]) === null, 'empty selection -> no confirm');
ok(deleteConfirmText([{ id: 1, kind: 'unit', type: 'villager', done: true }]) === null, 'single unit deletes at once');
ok(deleteConfirmText([{ id: 2, kind: 'building', type: 'house', done: true }]) === null, 'single house deletes at once');
ok(deleteConfirmText([{ id: 3, kind: 'building', type: 'castle', done: true }]) === null, 'single non-TC building deletes at once');
ok(deleteConfirmText([{ id: 4, kind: 'building', type: 'towncenter', done: false }]) === null, 'single unfinished TC foundation deletes at once');
ok(deleteConfirmText([{ id: 5, kind: 'building', type: 'towncenter', done: true }]) === 'Şehir Merkezi silinsin mi?', 'single finished Town Center asks');
ok(deleteConfirmText([{ id: 1, kind: 'unit', type: 'villager' }, { id: 2, kind: 'unit', type: 'spearman' }]) === '2 seçili birim ve bina silinsin mi?', '2 units ask with exact message');
ok(deleteConfirmText([
  { id: 1, kind: 'unit', type: 'villager' },
  { id: 2, kind: 'building', type: 'house', done: true },
  { id: 3, kind: 'building', type: 'barracks', done: true },
]) === '3 seçili birim ve bina silinsin mi?', 'mixed 3 entities ask with exact count');

// 2) DOM dialog behavior: Enter confirms, Esc cancels, click Sil/Vazgeç, focusOk vs default danger
{
  const listeners = new Map();
  let active = null;
  function mkEl(tag) {
    const e = {
      tagName: tag.toUpperCase(), className: '', innerHTML: '', textContent: '', type: '',
      children: [], listeners: new Map(), removed: false,
      setAttribute() {},
      append(...nodes) { for (const n of nodes) { n.parent = e; e.children.push(n); } },
      remove() { e.removed = true; if (e.parent) { const i = e.parent.children.indexOf(e); if (i >= 0) e.parent.children.splice(i, 1); } },
      addEventListener(ev, fn) { if (!e.listeners.has(ev)) e.listeners.set(ev, []); e.listeners.get(ev).push(fn); },
      focus() { active = e; },
    };
    return e;
  }
  const uiRoot = mkEl('div');
  globalThis.document = {
    body: uiRoot,
    get activeElement() { return active; },
    getElementById(id) { return id === 'ui' ? uiRoot : null; },
    createElement: mkEl,
  };
  globalThis.window = {
    addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); },
    removeEventListener(ev, fn) { const a = listeners.get(ev); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
  };
  const key = (k) => {
    const ev = { key: k, preventDefault() {}, stopImmediatePropagation() {} };
    for (const fn of (listeners.get('keydown') || []).slice()) fn(ev);
  };
  const tick = () => new Promise(r => setTimeout(r, 0));

  // Enter confirms when focusOk: true (even with danger: true)
  const p1 = ask({ title: 'Emin misin?', text: '4 seçili birim ve bina silinsin mi?', ok: 'Sil', cancel: 'Vazgeç', danger: true, focusOk: true });
  await tick();
  ok(askOpen() === true, 'askOpen() is true while dialog is shown');
  const ov1 = uiRoot.children[0], btns1 = ov1.children[0].children[0].children;
  ok(btns1[0].textContent === 'Vazgeç' && btns1[1].textContent === 'Sil', 'dialog has Vazgeç and Sil buttons');
  ok(active === btns1[1], 'focusOk: true focuses Sil button');
  key('Enter');
  ok((await p1) === true, 'Enter confirms delete dialog');
  ok(askOpen() === false && uiRoot.children.length === 0, 'dialog closed cleanly after Enter');

  // Escape cancels
  const p2 = ask({ title: 'Emin misin?', text: 'Şehir Merkezi silinsin mi?', ok: 'Sil', cancel: 'Vazgeç', danger: true, focusOk: true });
  await tick();
  key('Escape');
  ok((await p2) === false, 'Escape cancels delete dialog');
  ok(askOpen() === false, 'askOpen() false after Escape');

  // Default danger: true (without focusOk) still focuses Vazgeç and Enter cancels
  const p3 = ask({ title: 'Test', text: 'Danger default', ok: 'Sil', cancel: 'Vazgeç', danger: true });
  await tick();
  const ov3 = uiRoot.children[0], btns3 = ov3.children[0].children[0].children;
  ok(active === btns3[0], 'default danger dialog still focuses Vazgeç');
  key('Enter');
  ok((await p3) === false, 'default danger dialog Enter still cancels');

  delete globalThis.document;
  delete globalThis.window;
}

// 3) Both command card "Sil" (hotkey B) and Delete key route through confirmDelete
{
  const uiSrc = readFileSync(new URL('../src/ui/ui.js', import.meta.url), 'utf8');
  const inpSrc = readFileSync(new URL('../src/input.js', import.meta.url), 'utf8');
  ok(/run:\s*\(\)\s*=>\s*this\.confirmDelete\(ids\)/.test(uiSrc), 'command card Sil button calls ui.confirmDelete(ids)');
  ok(/if\s*\(k === 'Delete'\)[\s\S]{0,200}confirmDelete\(app\.selection\)/.test(inpSrc), 'Delete key calls app.ui.confirmDelete(app.selection)');
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
