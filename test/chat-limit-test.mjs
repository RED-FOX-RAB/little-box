// Chat input maxLength (200 normal, 1000 with @claude) & remaining counter: node test/chat-limit-test.mjs
import { readFileSync } from 'node:fs';
import { CHAT_MAX, FB_MAX, chatMax } from '../src/chatlog.js';

// Minimal DOM shim for headless Node testing of withMention
function mkEl(tag) {
  const classes = new Set();
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    value: '',
    maxLength: -1,
    scrollLeft: 0,
    clientHeight: 28,
    isConnected: false,
    title: '',
    textContent: '',
    innerHTML: '',
    selectionStart: null,
    selectionEnd: null,
    classList: {
      add(...a) { for (const c of a) classes.add(c); },
      remove(...a) { for (const c of a) classes.delete(c); },
      toggle(c, on) { const v = on === undefined ? !classes.has(c) : !!on; if (v) classes.add(c); else classes.delete(c); return v; },
      contains(c) { return classes.has(c); },
    },
    set className(s) { classes.clear(); for (const c of String(s || '').split(/\s+/)) if (c) classes.add(c); },
    get className() { return [...classes].join(' '); },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    append(...nodes) { for (const n of nodes) this.children.push(n); },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    dispatch(type, ev = {}) { for (const fn of (listeners.get(type) || [])) fn(ev); },
    focus() {},
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
  };
  return el;
}
globalThis.document = { createElement: (t) => mkEl(t) };

const { withMention, chatLimitState } = await import('../src/ui/mention.js');

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// 1) Pure helper checks
ok(CHAT_MAX === 200 && FB_MAX === 1000, 'constants CHAT_MAX=200, FB_MAX=1000');
{
  const s0 = chatLimitState('');
  ok(s0.max === 200 && s0.rem === 200 && !s0.show, 'empty: max 200, hidden');
  const s1 = chatLimitState('a'.repeat(159));
  ok(s1.max === 200 && s1.rem === 41 && !s1.show, '159 chars: counter hidden');
  const s2 = chatLimitState('a'.repeat(160));
  ok(s2.max === 200 && s2.rem === 40 && s2.show && !s2.near && !s2.over, '160 chars: counter shown (40 left)');
  const s3 = chatLimitState('a'.repeat(185));
  ok(s3.max === 200 && s3.rem === 15 && s3.show && s3.near && !s3.over, '185 chars: counter near (15 left)');
  const s4 = chatLimitState('a'.repeat(200));
  ok(s4.max === 200 && s4.rem === 0 && s4.show && s4.over, '200 chars: counter at 0 (over/at limit)');
  const s5 = chatLimitState('@claude ' + 'x'.repeat(250));
  ok(s5.max === 1000 && s5.rem === 742 && !s5.show, '@claude 258 chars: max 1000, hidden');
  const s6 = chatLimitState('@CLAUDE ' + 'x'.repeat(900));
  ok(s6.max === 1000 && s6.rem === 92 && s6.show && !s6.over, '@CLAUDE 908 chars: max 1000, shown (92 left)');
  const s7 = chatLimitState('x'.repeat(250));
  ok(s7.max === 200 && s7.rem === -50 && s7.show && s7.over, '250 non-@claude chars: rem -50, over');
}

// 2) Live input wiring via withMention: maxLength stays FB_MAX (1000) so pasting & tagging @claude later never loses text
{
  const inp = mkEl('input');
  inp.maxLength = FB_MAX;
  const wrap = withMention(inp);
  const count = wrap.children.find((c) => c.classList.contains('mn-count'));
  ok(!!count, 'withMention creates .mn-count badge');
  ok(inp.maxLength === FB_MAX, 'initial maxLength stays FB_MAX (1000)');
  ok(count.classList.contains('hidden'), 'counter starts hidden');

  // typing near 200
  inp.value = 'a'.repeat(175);
  inp.dispatch('input');
  ok(inp.maxLength === FB_MAX, 'maxLength remains FB_MAX so @claude can still be typed later');
  ok(!count.classList.contains('hidden') && count.textContent === '25', 'shows 25 remaining at 175 chars');

  // pasting or typing >200 untagged chars stays intact and shows negative overage
  inp.value = 'a'.repeat(600);
  inp.dispatch('input');
  ok(inp.maxLength === FB_MAX && inp.value.length === 600, '600-char untagged draft is not truncated in input');
  ok(!count.classList.contains('hidden') && count.textContent === '-400' && count.classList.contains('over'), 'shows -400 overage until tagged with @claude');

  // write first, tag @claude after -> switches to 1000 limit cleanly with all text kept
  inp.value = '@claude ' + inp.value;
  inp.dispatch('input');
  ok(inp.maxLength === FB_MAX && inp.value.length === 608, 'tagging @claude after writing keeps all 608 chars');
  ok(count.classList.contains('hidden'), 'counter hides once @claude raises limit to 1000 with 392 left');

  // approaching 1000 with @claude shows counter
  inp.value = '@claude ' + 'a'.repeat(980);
  inp.dispatch('input');
  ok(!count.classList.contains('hidden') && count.textContent === '12' && count.classList.contains('near'), 'shows 12 remaining near 1000');

  // removing @claude while >200 chars shows negative overage while keeping maxLength at FB_MAX
  inp.value = 'a'.repeat(260);
  inp.dispatch('input');
  ok(inp.maxLength === FB_MAX, 'maxLength stays FB_MAX when @claude removed');
  ok(!count.classList.contains('hidden') && count.textContent === '-60' && count.classList.contains('over'), 'shows -60 overage in over state');

  // clearing hides counter
  inp.value = '';
  inp.dispatch('input');
  ok(inp.maxLength === FB_MAX && count.classList.contains('hidden'), 'hides counter when cleared');
}

// 3) All chat inputs in ui.js and gchat-ui.js keep FB_MAX and enforce chatMax on send
{
  const gchat = readFileSync(new URL('../src/ui/gchat-ui.js', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui/ui.js', import.meta.url), 'utf8');
  ok((gchat.match(/inp\.maxLength = FB_MAX/g) || []).length === 2, 'gchat-ui.js sets FB_MAX on both general and room chat inputs');
  ok(/i\.maxLength = FB_MAX/.test(ui), 'ui.js sets FB_MAX on in-game chat input');
  ok((gchat.match(/raw\.length > lim/g) || []).length === 2 && /raw\.length > lim/.test(ui), 'send handlers check raw.length > chatMax(raw) without silent clipping');
  ok(chatMax('hello') === 200 && chatMax('hi @claude') === 1000, 'chatMax agrees');
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
