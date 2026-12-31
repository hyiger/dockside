// The OpenPrintTag catalogue: the filaments of many brands, with their
// material and colour, to fill in one of your own (screens/catalogue.js).
// For a printer without Filament DB: with it on, Filament DB is the only list.
//
// The files are those database.openprinttag.org builds for its own pages:
// static JSON that every page may fetch.  They are not offered as an API and
// may change, so only brandOf() and shape() know what is in them.  What was
// fetched is kept at the printer (Moonraker's database, under "catalogue"),
// for every screen of it and for when the net is not there.  A copy older
// than a week is fetched again when the net answers.
import { readKept, keepKept } from './store.js';

export const SOURCE = 'https://database.openprinttag.org/api';
const WEEK = 7 * 864e5;
let base = SOURCE;
// (the simulated printer may be given other files: the tests' own)
export const useSource = (b) => { base = String(b).replace(/\/+$/, ''); };

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const colour = (c) => (/^#[0-9a-f]{6}/i.test(c || '') ? c.slice(0, 7).toLowerCase() : '#8d9399');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const range = (lo, hi) => (num(lo) != null || num(hi) != null ? [num(lo), num(hi)] : null);
// A material as the printer takes it in a name: capitals, digits and + _ -
const typeOf = (m) => String(m.type || String(m.abbreviation || '').split(/\s/)[0] || '').toUpperCase().replace(/[^A-Z0-9+_-]/g, '').slice(0, 16);

// One brand of the list: { slug, name, n } (n: how many materials it has)
export function brandOf(b) {
  if (!b || typeof b.slug !== 'string' || !SLUG.test(b.slug) || typeof b.name !== 'string' || !b.name.trim()) return null;
  const n = num(b.material_count) ?? 0;
  return n > 0 ? { slug: b.slug, name: b.name.trim(), n } : null;
}
// One material of a brand, as one of your own takes it, and where it is from.
// Only filaments (FFF); its name without the material in front ("ASA Jet
// Black" is the ASA "Jet Black"); without a material it is left to be chosen.
export function shape(m) {
  if (!m || m.class !== 'FFF' || typeof m.name !== 'string' || !m.name.trim()) return null;
  const type = typeOf(m), full = m.name.trim(), p = m.properties || {};
  const name = type && full.toUpperCase().startsWith(`${type} `) && full.length > type.length + 1 ? full.slice(type.length + 1).trim() : full;
  return { type, name, color: colour(m.primary_color?.color_rgba), uuid: typeof m.uuid === 'string' ? m.uuid : null, slug: typeof m.slug === 'string' ? m.slug : null,
    nozzle: range(p.min_print_temperature, p.max_print_temperature), bed: range(p.min_bed_temperature, p.max_bed_temperature) };
}

async function get(path) {
  const r = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(r.status === 404 ? 'Item not found in the catalog' : `The catalog returned HTTP status ${r.status}`);
  try { return await r.json(); } catch { throw new Error('The catalog returned an invalid list'); }
}

// What is kept at the printer, or else fetched: { at, list, kept, old }.
// kept: it is the printer's copy; old: a copy older than a week, because the
// net did not answer.  Without either, the reason it could not be fetched.
// (a copy with something else in it than what is written here is none: it is fetched again)
const sane = (x) => !!x && typeof x.name === 'string' && [x.slug, x.type, x.color].every((v) => v == null || typeof v === 'string');
// (sure: that copy can be from any page that writes to the printer.  What a page writes as it is, is looked at again)
const memo = new Map(), sure = (x) => ({ ...x, n: num(x.n) ?? 0, color: colour(x.color) });
async function load(key, path, each, again) {
  const had = memo.get(key) || (await readKept(key)).value;
  const have = had && Array.isArray(had.list) && num(had.at) && had.list.every(sane) ? { ...had, list: had.list.map(sure) } : null;
  if (have && !again && Date.now() - have.at < WEEK) { memo.set(key, have); return { ...have, kept: true }; }
  let got;
  try { got = await get(path); }
  catch (e) {
    if (have) return { ...have, kept: true, old: true };
    throw new Error(e.name === 'TimeoutError' || e instanceof TypeError ? 'Couldn’t reach the catalog. Check the printer’s internet connection.' : e.message);
  }
  if (!Array.isArray(got)) throw new Error('The catalog returned an invalid list');
  const fresh = { at: Date.now(), list: got.map(each).filter(Boolean) };
  memo.set(key, fresh); keepKept(key, fresh);
  return fresh;
}
export const brands = (again = false) => load('catalogue.brands', '/brands/basic.json', brandOf, again).then((r) => ({ ...r, list: [...r.list].sort((a, b) => a.name.localeCompare(b.name)) }));
export const materialsOf = (slug, again = false) => (SLUG.test(slug) ? load(`catalogue.brand.${slug}`, `/brands/${slug}/materials.json`, shape, again) : Promise.reject(new Error('Item not found in the catalog')));
// (for a test: as if this page had just been opened)
export const forget = () => memo.clear();
