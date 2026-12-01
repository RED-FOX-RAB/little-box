// Aevum - the working state of menu buttons (src/ui/busy.js): marked on the click, second click ignored, cleared when
// the work settles, heavy work after a paint.   node test/busy-test.mjs
const mk = () => { const s = new Set(); const e = { children: [], attrs: {}, isConnected: true, classList: { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) }, setAttribute(k, v) { e.attrs[k] = v; }, removeAttribute(k) { delete e.attrs[k]; }, append(c) { e.children.push(c); c.remove = () => { e.children.splice(e.children.indexOf(c), 1); }; } }; return e; };
globalThis.document = { createElement: () => ({ className: '' }) };
const { withBusy, isBusy, busyOn } = await import('../src/ui/busy.js');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const b = mk(); let runs = 0, rel;
const p = withBusy(b, () => { runs++; return new Promise((r) => { rel = r; }); });
ok(b.classList.contains('is-busy') && b.children.length === 1 && b.attrs['aria-busy'] === 'true', 'marked at once, before any await');
ok((await withBusy(b, () => { runs++; })) === undefined && runs <= 1, 'second click ignored');
await Promise.resolve(); rel(7);
ok((await p) === 7 && !isBusy(b) && !b.classList.contains('is-busy') && b.children.length === 0 && !('aria-busy' in b.attrs), 'cleared when settled');
const c = mk(); let threw = false;
try { await withBusy(c, async () => { throw new Error('x'); }); } catch { threw = true; }
ok(threw && !isBusy(c) && c.children.length === 0, 'cleared on rejection');
const d = mk(); let ran = false; const t0 = Date.now();
await withBusy(d, () => { ran = true; }, { paint: true });
ok(ran, 'paint: runs after the wait (no rAF here: timer) in ' + (Date.now() - t0) + ' ms');
const e = mk(); e.isConnected = false; ran = false;
await withBusy(e, () => { ran = true; }, { paint: true });
ok(!ran, 'paint: skipped when the button left the page');
const o = { disabled: false }, f = mk();
const q = withBusy(f, () => new Promise((r) => setTimeout(r, 10)), { also: [o] });
ok(o.disabled === true, 'also: disabled meanwhile'); await q; ok(o.disabled === false, 'also: enabled again');
ok(busyOn(mk(), 5) === 5, 'busyOn passes a plain value');
const stub = { classList: {} }; await withBusy(stub, () => 1); ok(true, 'a stub element without classList.add does not throw');
process.exit(fails ? 1 : 0);
