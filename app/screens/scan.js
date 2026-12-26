// A spool that is held to the printer's NFC reader (coreone/host/nfc-reader.sh of the Klipper port).
// The printer says what its tag is (printer.filament_stock.scan, with a number that goes up by one for
// each), and a scan does nothing by itself.  A choice of filament that is open takes it: it is chosen
// then as if it had been tapped, and what follows is the same, up to the button that is held.
import { s } from '../store.js';
import { choices } from './fils.js';
import { rollIn } from './fdb.js';

const stock = () => s.p.filament_stock || {};
// The number of the last scan (0: none since Klipper started, or the printer has no reader).  A choice
// notes it when it opens: what was held to the reader before that is not for it
export const scanNo = () => stock().scan?.number || 0;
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
  return { known: !!loadable, spool: key ? { ...listed, type: x.type || listed.type } : { type: x.type || '', name: x.name || [x.vendor, x.type].filter(Boolean).join(' ') || 'Scanned filament', vendor: x.vendor || '', color: x.color || '#8fa6ad', left: x.left_g ?? null, ...db } };
}
