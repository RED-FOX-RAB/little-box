// Edge scroll unit test (windowed, Opera GX inset viewport, Mac fullscreen top margin, leave stop):
// node test/edge-scroll-test.mjs
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); else console.log('  ok', m); };

// Minimal DOM harness for Input
const makeTarget = () => {
  const map = new Map();
  return {
    style: {},
    classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { if (!map.has(type)) map.set(type, []); map.get(type).push(fn); },
    dispatch(type, ev = {}) { for (const fn of map.get(type) || []) fn(ev); },
    appendChild() {},
    getBoundingClientRect() { return rect; },
  };
};
let rect = { left: 48, top: 0, width: 1200, height: 800 };
const win = makeTarget(), doc = makeTarget(), canvas = makeTarget();
let focused = true;
doc.hasFocus = () => focused;
doc.hidden = false;
doc.documentElement = { clientWidth: 1248, clientHeight: 800, classList: { contains: () => false, add() {}, remove() {} } };
doc.body = makeTarget();
doc.createElement = () => makeTarget();
doc.getElementById = () => canvas;
win.innerWidth = 1280; win.innerHeight = 820;
globalThis.window = win;
globalThis.document = doc;

const { Input } = await import('../src/input.js');
const pans = [];
const app = {
  game: { map: { size: 128 }, me: 0, getEntity: () => null },
  demo: false,
  paused: false,
  selection: [],
  ui: { settings: { edgePan: true } },
  renderer: { canvas, cam: { tx: 64, tz: 64, dist: 30, yaw: 0, pitch: 0.87 } },
};
const inp = new Input(app);
inp.pan = (dx, dz, s) => pans.push({ dx, dz, s });

const probe = (x, y) => {
  pans.length = 0;
  win.dispatch('mousemove', { clientX: x, clientY: y, shiftKey: false, target: canvas });
  inp.update(0.1);
  return pans[0] || null;
};

// 1) All 4 sides work relative to canvas rect (e.g., Opera GX left sidebar offset left=48, width=1200, height=800)
const left = probe(48 + 10, 400);
ok(left && left.dx < 0 && left.dz === 0, 'left edge scrolls left inside inset canvas');
const right = probe(48 + 1200 - 10, 400);
ok(right && right.dx > 0 && right.dz === 0, 'right edge scrolls right even when innerWidth > canvas width');
const top = probe(600, 24);
ok(top && top.dz > 0 && top.dx === 0, 'top edge scrolls up early enough for Mac fullscreen (y=24)');
const bottom = probe(600, 800 - 10);
ok(bottom && bottom.dz < 0 && bottom.dx === 0, 'bottom edge scrolls down even when innerHeight > canvas height');
const mid = probe(600, 400);
ok(!mid, 'center does not scroll');

// 2) Leaving the window stops scrolling immediately (mouseout with null relatedTarget, mouseleave, blur)
probe(600, 5);
win.dispatch('mouseout', { relatedTarget: null });
pans.length = 0; inp.update(0.1);
ok(pans.length === 0, 'mouseout to outside window stops edge scroll');

probe(600, 5);
doc.dispatch('mouseleave', {});
pans.length = 0; inp.update(0.1);
ok(pans.length === 0, 'mouseleave stops edge scroll');

probe(600, 5);
win.dispatch('blur', {});
pans.length = 0; inp.update(0.1);
ok(pans.length === 0, 'blur stops edge scroll');

// 3) Moving outside canvas rect (e.g. into Opera GX sidebar x=10 < rect.left=48) stops scrolling
const sidebar = probe(10, 400);
ok(!sidebar, 'mouse in browser sidebar outside canvas does not scroll');

// 4) Right-drag formation arrow clears on blur, reset, and mousemove when right button is no longer held
inp.fdrag = { x0: 100, y0: 100, x: 10, z: 10, units: [1], active: true };
inp.fline.style.display = 'block';
win.dispatch('blur', {});
ok(!inp.fdrag && inp.fline.style.display === 'none', 'formation drag arrow clears on blur');

inp.fdrag = { x0: 100, y0: 100, x: 10, z: 10, units: [1], active: true };
inp.fline.style.display = 'block';
win.dispatch('mousemove', { clientX: 200, clientY: 200, buttons: 0, shiftKey: false, target: canvas });
ok(!inp.fdrag && inp.fline.style.display === 'none', 'formation drag arrow clears if right button released off-window');

if (fails.length) { console.log('FAIL', fails); process.exit(1); }
console.log('ALL OK');
