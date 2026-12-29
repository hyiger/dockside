// The time of a print: how long it has run, how long it still takes, and where that number comes from.  It is the
// same estimate as on Home (estimate in ui.js), and this dialog sends nothing.  A print that ends takes it along
// (app.js), so it is never about the one before.  It says which file it is, too, with all of its name: where the print is shown there
// is not always room for it, and two files can differ only in their last letters
import { s, job } from '../store.js';
import { btn, esc, hm, clock, estimate, leftText, finishText, wholeName, printing } from '../ui.js';

const share = (x) => `${Math.floor(x * 100)}%`;

// Where the time left comes from, in words.  What is assumed is said with it
function source(e) {
  const by = e.est ? `The slicer estimated ${hm(e.est)} for this file.` : '', gone = `${e.gone} of ${e.all} objects skipped`;
  const none = by || (e.unread ? 'Dockside couldn’t read the slicer’s estimate for this file.' : 'This file has no time estimate from the slicer.');
  if (e.by === 'skipped') return ['All objects are skipped. The printer runs through the rest of the file without printing, and how long that takes isn’t known.'];
  if (e.by === '') return [`${none} Dockside can estimate the time left once more than 2% of the file is printed.`];
  if (e.nearly) return [`The print is almost done. The file is at ${share(e.prog)}${e.est && e.run >= e.est ? ', and the slicer’s estimate is used up' : ''}.`];
  if (e.by === 'slicer') return [`${by} The time left is that, minus the time spent printing.`];
  if (e.by === 'file') return [`${none}${e.est ? ' The print has used that up, or nearly so, with much of the file still to go.' : ''} So the time left goes by the file: the first ${share(e.prog)} took ${hm(e.run)} of printing, and the rest is assumed to go at the same pace.`];
  const left = `${by} ${100 - Math.floor(e.prog * 100)}% of the file is left,`, so = e.far ? `The first ${share(e.prog)} took ${hm(e.run)} of printing, ${e.far > 0 ? 'longer' : 'less'} than the slicer expected. The rest is assumed to take as long as it expected.` : '';
  if (e.speed === 1 && !e.gone) return [`${left} so the time left is that share of it.`, so];
  return [`${left} and that share of the time is adjusted for:`, [e.speed !== 1 && `Print speed ${Math.round(e.speed * 100)}%.${e.speed > 1 ? ' The printer can’t go faster everywhere, so it may take longer.' : ''}`, e.gone > 0 && `${gone}. Each counts the same, so this is less accurate if their sizes differ.`, so].filter(Boolean)];
}

// When it began, from how long it has taken.  (kept while it is about the same: it would go to and fro between two minutes)
let began = { job: '', at: 0 };
const startedAt = (st) => { const at = Date.now() - (st.total_duration || 0) * 1000; if (began.job !== job() || Math.abs(began.at - at) > 5000) began = { job: job(), at }; return began.at; };
export function timesSheet(box) {
  const st = s.p.print_stats || {}, e = estimate(), paused = st.state === 'paused', cell = (what, is, dim) => `<div><dt>${what}</dt><dd class="${dim ? 'dimt' : ''}">${is}</dd></div>`;
  const finish = finishText(e), says = source(e), name = st.filename ? wholeName(st.filename) : '', close = btn('Close', 'sheet', { cls: 'primary' });
  if (!printing()) return box('Print details', `${name}<dl class="facts wrap spent">${cell('Total time', hm(st.total_duration || 0))}${cell('Active printing', hm(e.run))}</dl>`, close, 'wide');
  return box('Print details', `${name}<dl class="facts wrap spent">${cell('Started', clock(new Date(startedAt(st))))}${cell('Elapsed', hm(st.total_duration || 0))}${e.run > 0 ? cell('Active printing', hm(e.run)) : cell('Active printing', 'Not yet', true)}${e.sec === null ? cell('Time left', 'Unknown', true) : cell('Time left', leftText(e))}${finish ? cell('Estimated finish', finish) : cell('Estimated finish', paused ? 'Paused' : e.nearly ? 'Any moment' : 'Unknown', true)}</dl>
    <p>Elapsed includes heating and pauses. Active printing leaves them out.</p>
    <h3>How the time left is estimated</h3>${says.map((x) => (Array.isArray(x) ? `<ul class="need">${x.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : `<p>${esc(x)}</p>`)).join('')}
    ${paused ? `<p>The finish time depends on when you resume the print.${e.est && !e.seen ? ' This screen was opened during the pause, so it doesn’t know the print speed. The estimate assumes 100%.' : ''}</p>` : ''}`, close, 'wide');
}
