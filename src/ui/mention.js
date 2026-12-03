import { tr } from '../i18n.js';
import { CHAT_MAX, FB_MAX, chatMax } from '../chatlog.js';
// Aevum - @claude in the chat inputs (lobby and in-game): typing "@" opens a small list with @claude (arrow keys +
// Enter/Tab, or a click), and while typing, @claude is highlighted inside the input itself (a mirror of the text
// drawn over the input, whose own text is made transparent). A line with @claude is feedback for the developer.
// Also keeps the input's maxLength matched to what is actually kept (CHAT_MAX = 200 normally, FB_MAX = 1000 with
// @claude) and shows the remaining character count near the limit so nothing is clipped silently.
const OPTIONS = [{ tag: '@claude', label: tr('Geliştiriciye hata / öneri gönder') }];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const hasClaude = (t) => /@claude/i.test(String(t || ''));
export function chatLimitState(text) {
  const s = String(text || '');
  const max = chatMax(s);
  const rem = max - s.length;
  const warn = max >= FB_MAX ? 100 : 40;
  return { max, rem, show: rem <= warn, near: rem <= 20 && rem > 0, over: rem <= 0 };
}

// wraps the input -> the wrapper to put in the page instead of the input
export function withMention(input) {
  const wrap = document.createElement('div'); wrap.className = 'mn-wrap';
  const mirror = document.createElement('div'); mirror.className = 'mn-mirror'; mirror.setAttribute('aria-hidden', 'true');
  const count = document.createElement('span'); count.className = 'mn-count hidden'; count.setAttribute('aria-live', 'polite');
  const pop = document.createElement('div'); pop.className = 'mn-pop hidden'; pop.setAttribute('role', 'listbox');
  wrap.append(input, mirror, count, pop);
  let styled = false, sel = 0, token = null;   // token: {start, end} of the "@xx" being typed

  // the mirror copies the input's text box exactly (font, padding, border width) once the input is on the page
  const copyStyle = () => {
    if (!input.isConnected || typeof getComputedStyle !== 'function') return;
    const cs = getComputedStyle(input);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'textIndent', 'boxSizing']) mirror.style[k] = cs[k];
    const innerH = input.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    if (innerH > 0) mirror.style.lineHeight = innerH + 'px';
    if (!styled) {
      mirror.style.color = (cs.color && cs.color !== 'transparent' && cs.color !== 'rgba(0, 0, 0, 0)') ? cs.color : 'var(--ink)';
      styled = true;
    }
  };
  const sync = () => { mirror.scrollLeft = input.scrollLeft; };
  const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : fn());
  const draw = () => {
    const v = String(input.value || '');
    const st = chatLimitState(v);
    if (input.maxLength !== st.max) input.maxLength = st.max;
    count.classList.toggle('hidden', !st.show);
    if (st.show) {
      count.textContent = String(st.rem);
      count.classList.toggle('near', st.near);
      count.classList.toggle('over', st.over);
      count.title = st.rem < 0
        ? tr('{0} karakter sınırı aşıldı ({1} fazla)', st.max, -st.rem)
        : tr('{0} karakter kaldı (en fazla {1})', st.rem, st.max);
    } else {
      count.textContent = '';
      count.classList.remove('near', 'over');
      count.title = '';
    }
    const on = v.includes('@');
    if (on) {
      copyStyle();
      mirror.innerHTML = esc(v.replace(/[\r\n]+/g, ' ')).replace(/@claude/gi, '<span class="mn-hit">$&</span>') + ' ';
      raf(sync);
    } else mirror.textContent = '';
    wrap.classList.toggle('mn-on', on);
    wrap.classList.toggle('mn-claude', hasClaude(v));
  };

  // the list: open while the word at the caret is "@" + the start of an option
  const close = () => { token = null; pop.classList.add('hidden'); };
  const options = () => {
    const pos = input.selectionStart ?? input.value.length;
    const m = /(^|\s)@(\w*)$/.exec(input.value.slice(0, pos));
    if (!m) return [];
    const q = m[2].toLowerCase();
    const list = OPTIONS.filter((o) => o.tag.slice(1).startsWith(q) && o.tag.slice(1) !== q);
    if (list.length) token = { start: pos - q.length - 1, end: pos };
    return list;
  };
  const openList = () => {
    const list = options();
    if (!list.length) { close(); return; }
    sel = Math.min(sel, list.length - 1);
    pop.textContent = '';
    list.forEach((o, k) => {
      const it = document.createElement('div');
      it.className = 'mn-item' + (k === sel ? ' on' : ''); it.setAttribute('role', 'option');
      const b = document.createElement('b'); b.textContent = o.tag;
      const s = document.createElement('span'); s.textContent = o.label;
      it.append(b, s);
      it.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); pick(o); };   // (keeps the focus in the input)
      it.onmouseenter = () => { sel = k; pop.querySelectorAll('.mn-item').forEach((x, j) => x.classList.toggle('on', j === k)); };
      pop.append(it);
    });
    pop.classList.remove('hidden');
  };
  const pick = (o) => {
    if (!token) return;
    const v = input.value, rest = v.slice(token.end).replace(/^\w*/, '');
    const before = v.slice(0, token.start) + o.tag + ' ';
    input.value = before + rest.replace(/^ /, '');
    input.setSelectionRange(before.length, before.length);
    close(); draw(); input.focus();
  };

  // runs before the chat's own Enter / Escape handling (a capture listener on the target fires first)
  input.addEventListener('keydown', (ev) => {
    if (pop.classList.contains('hidden')) return;
    const n = pop.children.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { sel = (sel + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; openList(); }
    else if (ev.key === 'Enter' || ev.key === 'Tab') { const list = options(); if (list[sel]) pick(list[sel]); }
    else if (ev.key === 'Escape') close();
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation();
  }, true);
  input.addEventListener('paste', (ev) => {
    const txt = ev.clipboardData && ev.clipboardData.getData && ev.clipboardData.getData('text');
    if (!txt) return;
    const s = input.selectionStart ?? input.value.length, e = input.selectionEnd ?? s;
    const next = String(input.value || '').slice(0, s) + txt + String(input.value || '').slice(e);
    input.maxLength = chatMax(next);
  });
  input.addEventListener('input', () => { sel = 0; draw(); openList(); });
  for (const t of ['keyup', 'click', 'scroll', 'select']) input.addEventListener(t, () => { raf(sync); if (t !== 'scroll' && t !== 'select') { if (String(input.value || '').includes('@')) openList(); else close(); } });
  input.addEventListener('blur', () => setTimeout(close, 120));
  // the chat clears the input after sending (value set from code fires no input event)
  const desc = typeof HTMLInputElement !== 'undefined' && Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (desc && desc.get && desc.set) {
    Object.defineProperty(input, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); draw(); } });
  }
  draw();
  return wrap;
}

export default { withMention, hasClaude, chatLimitState };
