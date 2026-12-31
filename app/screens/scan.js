// A spool that is held to the printer's NFC reader (coreone/host/nfc-reader.sh of the Klipper port).
// The printer says what its tag is (printer.filament_stock.scan, with a number that goes up by one for
// each), and a scan does nothing by itself.  A choice of filament that is open takes it: it is chosen
// then as if it had been tapped, and what follows is the same, up to the button that is held.
import { s, onChange } from '../store.js';
import { ui } from '../ui.js';
import { choices } from './fils.js';
import { rollIn } from './fdb.js';
import { tint } from '../rules.js';

const stock = () => s.p.filament_stock || {};
// The number of the last scan (0: none since Klipper started, or the printer has no reader)
const scanNo = () => stock().scan?.number || 0;
// The number of the last tag that was read.  Whose it is can take seconds to find out, and its scan comes only
// then, with that number (scan.last of hyiger/coreone-indx-klipper#451; before that a scan is counted when it
// comes).  A choice notes it when it opens: what was held to the reader before that is not for it
export const scanMade = () => stock().scan?.last ?? scanNo();
// Is there a scan for what is open here (o.scan: what it has noted)?  free: it can take one now.  What is held to
// the reader while it can't is not for it either, also when it comes later.  (Klipper counts from 0 again when it starts)
export function scanFresh(o, free) {
  const no = scanNo(), made = scanMade(); o.shut = !free;
  if (!free || made < o.scan) { o.scan = made; return false; }
  if (no <= o.scan) return false;
  o.scan = no; return true;
}
// (noted when the printer says it, and not when the page is drawn: what lies over the choice can be gone by then)
onChange(() => { for (const o of [ui.picker, ui.sheet]) if (o?.shut) o.scan = scanMade(); });
// Is there a reader that works?
export const scans = () => stock().reader === true;
// (the reader tries a tag when it comes near, and not once more while it stays there)
const WHY = { unreadable: 'Couldn’t read the tag. Take the spool away, then hold it to the reader again for two seconds.', not_openprinttag: 'This isn’t an OpenPrintTag, so it doesn’t say which filament it is.', not_filament: 'This tag isn’t for a filament.' };
// What the last scan is, for these tools: { note } if it is nothing to choose, or { spool, known }.
// known: the printer can load its material.  A spool of the list is that one of the list
export function scanned(tools) {
  const { problem, spool: x, loadable } = stock().scan;
  if (problem || !x) return { note: WHY[problem] || WHY.unreadable };
  const at = rollIn(x.spool_id, tools); if (at >= 0) return { note: `That spool is in T${at}. Unload T${at} or mark it as empty first.` };
  const { key, own, ...listed } = (x.spool_id && choices().find((c) => c.db?.spool === x.spool_id)) || {};
  const db = x.filament_id || x.spool_id ? { db: { ...(x.filament_id ? { filament: x.filament_id } : {}), ...(x.spool_id ? { spool: x.spool_id } : {}) } } : {};
  return { known: !!loadable, spool: key ? { ...listed, type: x.type || listed.type } : { type: x.type || '', name: x.name || [x.vendor, x.type].filter(Boolean).join(' ') || 'Scanned filament', vendor: x.vendor || '', color: tint(x.color) || '#8fa6ad', left: x.left_g ?? null, ...db } };
}
