// Words are typed on the screen itself: the display of the printer has no
// keyboard.  One line at a time, with the keys below it; a keyboard that is
// there (a browser) types into the same line.
//
//   openKeys({ title, value, max, upper, only, hints, note, done })
//
// upper: capitals only (a material).  only: the characters it takes.
// plain: no capital by itself at the beginning of a word (what is searched for).
// secret: what is typed is not shown (a connection string with its password).
// pad: a number is typed: the ten digits, large.  back(): when it is left without Done.
// over: the value is one thing, as a number or a code, and no words: what is typed or pasted first takes its place.  Delete
// corrects it, and Done keeps it.  (a pad: by itself.  A digit behind the old number would make another one that nobody meant)
// hints: words to take with one tap.  done(value): what is done with it.
import { ui, set, acts, esc, btn, back } from '../ui.js';
import { blind } from '../gestures.js';

const LAYERS = { abc: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], num: ['1234567890', '-+_/.,#&()', "'!?:%@="] };
export const openKeys = (o) => set({ keys: { layer: 'abc', max: 30, hints: [], ...o, value: String(o.value || ''), shift: !o.value && !o.plain && !o.secret, ...(o.pad ? { layer: 'num', only: /\d/, shift: false } : {}), old: !!(o.pad || o.over) && !!o.value } });

const put = (c) => {
  const k = ui.keys; if (!k) return;
  const ch = k.upper || k.shift ? c.toUpperCase() : c, was = k.old ? '' : k.value;
  if ((k.only && !k.only.test(ch)) || (ch === ' ' && (!was || was.endsWith(' ')))) return set({});
  if (was.length >= k.max) return set({ keys: { ...k, full: true } });
  // (a name begins each word with a capital, as most names of colours do)
  set({ keys: { ...k, value: was + ch, shift: ch === ' ' && !k.plain, old: false, full: false } });
};
// Pasted, in a browser: as it is, up to what the line takes
const paste = (text) => {
  const k = ui.keys; if (!k) return;
  let v = k.old ? '' : k.value, full = false;
  for (const c of String(text).replace(/[\r\n\t]+/g, k.secret ? '' : ' ')) { const ch = k.upper ? c.toUpperCase() : c; if (k.only && !k.only.test(ch)) continue; if (v.length < k.max) v += ch; else full = true; }
  if (v || !k.old) set({ keys: { ...k, value: v, shift: false, old: false, full } });
};
acts.key = (c) => put(c);
acts.keyspace = () => put(' ');
acts.keydel = () => { const k = ui.keys; if (!k) return; const value = k.value.slice(0, -1); set({ keys: { ...k, value, shift: !k.plain && (!value || value.endsWith(' ')), old: false, full: false } }); };
acts.keyshift = () => ui.keys && set({ keys: { ...ui.keys, shift: !ui.keys.shift } });
acts.keylayer = () => ui.keys && set({ keys: { ...ui.keys, layer: ui.keys.layer === 'abc' ? 'num' : 'abc' } });
acts.keyhint = (i) => { const k = ui.keys; if (!k) return; set({ keys: null }); k.done(k.hints[+i]); };
acts.keydone = () => { const k = ui.keys; if (!k) return; set({ keys: null }); k.done(k.value.trim()); };
acts.keyback = () => { const k = ui.keys; set({ keys: null }); k?.back?.(); };

export function typing() {
  const k = ui.keys, rows = LAYERS[k.layer], up = k.upper || k.shift, abc = k.layer === 'abc', line = k.old ? `<mark>${esc(k.value)}</mark>` : esc(k.secret ? '•'.repeat(k.value.length) : k.value);
  const key = (c) => `<button class="key" data-act="key" data-arg="${esc(c)}">${esc(abc && up ? c.toUpperCase() : c)}</button>`;
  if (k.pad) {
    return `<header>${back('keyback')}<h1>${esc(k.title)}</h1><span class="sub">${esc(k.note || '')}</span></header>
   <div class="typed" aria-live="polite"><b>${line}<i class="caret"></i>${esc(k.unit || '')}</b><span>${esc([k.full ? `Up to ${k.max} digits` : '', k.says?.(k.value)].filter(Boolean).join('. '))}</span></div>
   <div class="keys pad">${['123', '456', '789'].map((r) => `<div>${[...r].map(key).join('')}</div>`).join('')}<div><button class="key" data-act="keydel" aria-label="Delete last digit">Delete</button>${key('0')}${btn('Done', 'keydone', { cls: 'primary' })}</div></div>`;
  }
  return `<header>${back('keyback')}<h1>${esc(k.title)}</h1><span class="sub">${esc(k.note || '')}</span></header>
   <div class="typed" ${k.secret ? '' : 'aria-live="polite"'}><b>${line}<i class="caret"></i></b><span>${k.value.length} of ${k.max}</span></div>
   <div class="hints">${k.hints.slice(0, 18).map((h, i) => `<button class="chip" data-act="keyhint" data-arg="${i}">${esc(h)}</button>`).join('')}</div>
   <div class="keys"><div>${[...rows[0]].map(key).join('')}</div><div>${[...rows[1]].map(key).join('')}</div>
    <div>${abc && !k.upper ? `<button class="key wide ${k.shift ? 'on' : ''}" data-act="keyshift" aria-label="Uppercase letter" aria-pressed="${!!k.shift}">Shift</button>` : ''}${[...rows[2]].map(key).join('')}<button class="key wide" data-act="keydel" aria-label="Delete last character">Delete</button></div>
    <div><button class="key wide" data-act="keylayer">${abc ? '123' : 'abc'}</button><button class="key space" data-act="keyspace" aria-label="Space">Space</button>${btn('Done', 'keydone', { cls: 'primary' })}</div></div>`;
}

// A keyboard that is there.  Before everything else, so that Enter and the
// space bar do not press the key of this page that has the focus.  Only
// while this page is the one on the screen and nothing lies over it (a
// question of the printer, a fault, the steps of a filament change): then
// the keys are for that.  And never Enter or the space bar on a button that
// is no key of it: STOP and the pages at the left are pressed with them, and
// so are Back, which must not save what somebody gives up, and a suggestion.
addEventListener('keydown', (e) => {
  if (!ui.keys || blind(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  const page = document.querySelector('main.v-keys');
  if (!page || page.hasAttribute('inert')) return;
  const own = e.target instanceof Element && e.target !== document.body && (!page.contains(e.target) || e.target.matches('button:not(.key)'));
  if (own && (e.key === 'Enter' || e.key === ' ')) return;
  const act = e.key === 'Enter' ? 'keydone' : e.key === 'Escape' ? 'keyback' : e.key === 'Backspace' ? 'keydel' : e.key.length === 1 ? 'key' : null;
  if (!act) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'key') { const k = ui.keys; if (!k.upper && e.key !== e.key.toLowerCase()) k.shift = true; else if (!k.upper && /[a-z]/.test(e.key)) k.shift = false; put(e.key.toLowerCase() === e.key.toUpperCase() ? e.key : e.key.toLowerCase()); } else acts[act]();
}, true);
addEventListener('paste', (e) => {
  const page = document.querySelector('main.v-keys');
  if (!ui.keys || !page || page.hasAttribute('inert')) return;
  e.preventDefault(); paste(e.clipboardData?.getData('text') || '');
});
