// A filament of your own from the OpenPrintTag catalogue: a brand, then one
// of its filaments, and the editor has its material, name, vendor and colour
// (screens/fils.js).  ui.cat: { brand, q, type, list, at, kept, old, error, busy }.
// brand: null for the list of brands, else { slug, name }.
import { ui, set, acts, esc, btn, back, materials, sameAs, radio, radios } from '../ui.js';
import { brands, materialsOf } from '../catalogue.js';
import { openKeys } from './keys.js';

let ask = 0;   // what was asked for last: an older answer does not count
function fetchList(again = false) {
  const c = ui.cat; if (!c) return;
  const n = ++ask, brand = c.brand;
  set({ cat: { ...c, busy: true, error: null } });
  (brand ? materialsOf(brand.slug, again) : brands(again)).then(
    (r) => n === ask && ui.cat && set({ cat: { ...ui.cat, busy: false, list: r.list, at: r.at, kept: !!r.kept, old: !!r.old } }),
    (e) => n === ask && ui.cat && set({ cat: { ...ui.cat, busy: false, list: null, error: e.message } }));
}
acts.catopen = () => { if (!ui.fil || (ui.fil.saving && !ui.fil.saving.refused)) return; set({ cat: { brand: null, q: '', type: null, list: null } }); fetchList(); };
acts.catback = () => { ask++; set({ cat: ui.cat?.brand ? { brand: null, q: '', type: null, list: null } : null }); if (ui.cat) fetchList(); };
acts.catbrand = (slug) => { const b = ui.cat?.list?.find((x) => x.slug === slug); if (!b || ui.cat.brand) return; set({ cat: { brand: { slug: b.slug, name: b.name }, q: '', type: null, list: null } }); fetchList(); };
acts.catagain = () => fetchList(true);
acts.cattype = (t) => ui.cat && set({ cat: { ...ui.cat, type: t || null } });
acts.catfind = () => ui.cat && openKeys({ title: ui.cat.brand ? `Search ${ui.cat.brand.name}` : 'Search brands', value: ui.cat.q, max: 24, plain: true, done: (v) => ui.cat && set({ cat: { ...ui.cat, q: v.trim() } }) });
acts.catclear = () => ui.cat && set({ cat: { ...ui.cat, q: '' } });
// The one chosen goes into the editor, which is still to be saved
acts.catpick = (i) => {
  const c = ui.cat, m = c?.brand && c.list?.[+i]; if (!m || !ui.fil) return;
  const opt = { uuid: m.uuid, slug: m.slug, brand: c.brand.slug, nozzle: m.nozzle, bed: m.bed };
  set({ cat: null, fil: { ...ui.fil, type: m.type, name: m.name, vendor: c.brand.name, color: m.color, opt } });
};

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const has = (q, ...text) => !q || text.some((t) => String(t || '').toLowerCase().includes(q.toLowerCase()));
const asOf = (c) => (c.at ? `${c.old ? 'Cached on' : 'As of'} ${new Date(c.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : '');
export function catalogue() {
  const c = ui.cat, q = c.q;
  const find = `${q ? btn(`“${q}” ×`, 'catclear', { cls: 'slim' }) : ''}${btn('Search', 'catfind', { cls: 'slim' })}`;
  const head = (title, sub) => `<header>${back('catback')}<h1>${esc(title)}</h1><span class="sub">${esc(sub)}</span><div class="r">${find}${c.list || c.error ? btn('Refresh', 'catagain', { cls: 'slim', off: c.busy }) : ''}</div></header>`;
  const why = c.error ? `<p class="empty">${esc(c.error)} Go back to enter the filament details manually.</p>` : c.busy && !c.list ? '<p class="empty">Loading catalog…</p>' : '';
  if (!c.brand) {
    const list = (c.list || []).filter((b) => has(q, b.name));
    return `${head('Catalog', c.list ? `OpenPrintTag · ${many(c.list.length, 'brand')}${c.at ? `. ${asOf(c)}` : ''}` : 'OpenPrintTag')}
     <div class="brands scroll">${list.map((b) => `<button class="trow" data-act="catbrand" data-arg="${esc(b.slug)}"><span>${esc(b.name)}</span><b class="dimt">${b.n}</b></button>`).join('')}${why || (c.list && !list.length ? `<p class="empty">No brands match “${esc(q)}.”</p>` : '')}</div>`;
  }
  // (the materials are those of the whole brand, not of what a search left:
  // one that is chosen can always be seen, and put away)
  const every = (c.list || []).map((m, i) => ({ ...m, i })), types = materials(every.map((m) => m.type).filter(Boolean)).filter((t) => every.some((m) => sameAs(m.type, t))), type = c.type;
  const list = every.filter((m) => has(q, m.name, m.type) && (!type || sameAs(m.type, type)));
  const tile = (m) => `<button class="sp" data-act="catpick" data-arg="${m.i}"><i style="background:${esc(m.color)}"></i><strong>${esc(m.name)}</strong><span>${esc(m.type || 'Material unspecified')}</span></button>`;
  return `${head(c.brand.name, c.list ? `${many(c.list.length, 'filament')}${c.at ? `. ${asOf(c)}` : ''}` : 'OpenPrintTag')}
   ${types.length > 1 ? `<div class="types ${types.length > 9 ? 'many scroll' : ''}" ${radios('Material')}><button class="chip ${type ? '' : 'on'}" ${radio(!type)} data-act="cattype" data-arg="">All</button>${types.map((t) => `<button class="chip ${t === type ? 'on' : ''}" ${radio(t === type)} data-act="cattype" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
   <div class="spools scroll">${list.map(tile).join('')}${why || (c.list && !list.length ? `<p class="empty">${q && type ? `No ${esc(type)} filaments match “${esc(q)}.”` : q ? `No filaments match “${esc(q)}.”` : type ? `No ${esc(type)} filaments found.` : 'This brand has no filaments in the catalog.'}</p>` : '')}</div>`;
}
