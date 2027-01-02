// The pictures of the tutorial (docs/TUTORIAL.md), taken from the simulated printer.
//   node serve.mjs            (in another window)
//   node --experimental-websocket docs/tutorial/shots.mjs [name ...]
// Each picture is made by pressing the screen as a finger does, so a picture that no longer fits the
// app ends the run with the words it did not find.  With names, only the scenes whose name has one.
import { readFileSync, renameSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, sleep } from '../../test/drive.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..');
const only = process.argv.slice(2);
let bad = 0;
// The printer of the demo that the tutorial links to, so that a picture shows what its reader finds there (what a scene says of the
// printer itself comes first, and counts); and always the same time of day, so that a picture that is made again is the same one
const NOW = /\/dockside\/app\/\?([^)\s]+)\)/.exec(readFileSync(join(here, '..', 'TUTORIAL.md'), 'utf8'))[1];
const CLOCK = `(()=>{const D=Date,off=new D(2026,11,28,10,24,5).getTime()-D.now();window.Date=class extends D{constructor(...a){super(...(a.length?a:[D.now()+off]))}static now(){return D.now()+off}};dockside.set({})})()`;
async function scene(name, query, fn) {
  if (only.length && !only.some((o) => name.includes(o))) return;
  const p = await open(`${query}&${NOW}`);
  await p.js(CLOCK);
  p.take = async (file) => { await sleep(350); await p.shot(`tutorial-${file}`); renameSync(join(root, 'shots', `tutorial-${file}.png`), join(here, `${file}.png`)); };
  try { await fn(p); console.log('ok    ', name); } catch (e) { bad++; console.log('FAILED', name, '\n', e.message); }
  await p.close();
}
mkdirSync(here, { recursive: true });

await scene('home', 'tools=8', async (p) => {
  await p.see('Galaxy Black'); await p.take('home');
  await p.tap('4 PETG'); await p.see('Pick up tool'); await p.take('tool');
  await p.tap('Nothing in this tool?'); await p.see('Mark tool 4 as empty?'); await p.take('tool-empty');
});
await scene('unload', 'speed=2', async (p) => {
  await p.tap('1 PLA'); await p.tap('Unload'); await p.see('Hold to start'); await p.take('unload-start');
  await p.tap('Unload tool 1'); await p.see('Filament still detected'); await p.take('unload-pull');
});
// (the spools of Filament DB, and one that is held to the reader; all of them made up)
await scene('load with a scan', 'speed=2&fdb=on', async (p) => {
  await p.tap('6 Empty'); await p.see('Pick up tool'); await p.take('tool-none'); await p.tap('Load'); await p.see('Which filament should go in tool 6?'); await p.see('Jungle Green'); await p.take('load-choose');
  await p.js(`sim.holdSpool({ id: 'sp-3' })`); await p.see('Hold to start'); await p.see('Jungle Green'); await p.take('load-scanned'); await p.tap('Back'); await p.tap('Back');
  await p.sim('push'); await p.see('Hold the spool to the reader'); await sleep(500); await p.js(`sim.holdSpool({ id: 'sp-3' })`); await p.see('PLA in tool 6'); await sleep(500); await p.take('ask-scanned');
});
await scene('filament change', 'speed=2', async (p) => {
  await p.tap('4 PETG'); await p.tap('Change'); await p.see('Which filament should go in tool 4?'); await p.take('change-material');
  await p.tap('PLA'); await p.see('Teal'); await p.take('change-color');
  await p.tap('Teal'); await p.see('Hold to start'); await p.take('change-start');
  await p.tap('Change tool 4'); await p.see('Pull the old filament out of tool 4'); await p.take('change-pull'); await p.tap('Continue');
  await p.see('Filament detected at the inlet'); await p.take('change-push'); await p.tap('Continue');
  await p.see('Did filament come out'); await p.take('change-check'); await p.tap('Yes');
  await p.see('Tool 4 is loaded'); await p.take('change-done'); await p.tap('Done');
});
await scene('several tools', 'speed=4', async (p) => {
  await p.press('1 PLA'); await p.see('Tool 1'); await p.tap('5 TPU'); await p.see('2 tools'); await p.take('select');
});
await scene('preheat', 'speed=4', async (p) => {
  await p.tap('Preheat'); await p.ready('Heat bed and T3'); await p.take('preheat');
});
await scene('files', 'speed=3', async (p) => {
  await p.tap('Files'); await p.see('fan_duct'); await sleep(300); await p.take('files');
  await p.tap('cable_clip_4x'); await p.see('Start print'); await p.take('file');
  await p.tap('Back'); await p.tap('cable_clip_petg'); await p.see('Tool mismatches'); await p.take('file-mismatch');
  await p.tap('Match tools'); await p.see('Reset to sliced settings'); await p.take('file-matched');
  await p.tap('Back'); await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.tap('0 PLA'); await p.see('Switch to T2'); await p.tap('Switch to T2'); await p.take('file-row');
  await p.tap('Done'); await p.see('then T2, 365 g'); await p.take('file-backup');
});
await scene('start later', 'speed=3', async (p) => {
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.tap('Start later'); await p.see('Set time'); await p.take('later');
  await p.tap('Set time'); await p.see('Today'); await p.take('later-time');
});
await scene('print', 'speed=2&scene=print', async (p) => {
  await p.see('cable_clip_4x'); await p.see(/4\d\s*%/); await p.take('print');
  await p.tap('Adjust'); await p.see('Done'); await p.take('print-adjust'); await p.tap('Done');
  await p.tap('Cancel print'); await p.see('Keep printing'); await p.take('print-cancel'); await p.tap('Keep printing');
  await p.tap('Enlarge preview'); await p.tap('Bed'); await p.see('loose object'); await p.tap('2'); await p.see('Object 2'); await p.take('print-object');
});
await scene('plate', 'speed=3', async (p) => {
  await p.sim('print'); await p.see('Printing'); for (let i = 0; i < 4; i++) { await p.sim('skip'); await sleep(250); }
  await p.see('Remove the print from the plate'); await p.see(/Bed temperature is \d+°/); await p.take('plate');
});
await scene('questions', 'speed=3', async (p) => {
  await p.sim('push'); await p.see('choose the material'); await sleep(500); await p.take('ask-load');
  await p.tap('PC'); await p.tap('Any PC'); await p.tap('Load tool 6'); await p.see('Load PC into tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await p.tap('Done');
});
await scene('full bin', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('binfull'); await p.see('Go on anyway'); await sleep(600); await p.take('ask-bin'); await p.tap('Later'); await p.tap('Resume'); await p.see('Go on anyway'); await sleep(600); await p.tap('Emptied'); await p.see('Printing', 20000);
});
await scene('pauses', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('tangled'); await p.see('filament is stuck'); await sleep(500); await p.take('pause-stuck'); await p.tap('Close'); await p.tap('Resume'); await p.see('Printing');
  await p.sim('fan'); await p.see('The heat break fan isn'); await sleep(500); await p.take('pause-fan'); await p.tap('Close'); await p.js('sim.more.fan();0'); await p.gone('The heat break fan stopped turning'); await p.tap('Resume'); await p.see('Printing', 20000);
  await p.sim('nofeed'); await p.see("Tool 1 isn't feeding"); await sleep(500); await p.take('pause-empty'); await p.tap('Load again'); await p.see('Pull it out of the tool by hand'); await p.take('pause-change');
});
await scene('cold pull', 'speed=6', async (p) => {
  await p.tap('Care'); await p.tap('Cold pull'); await p.see('Cold pull'); await sleep(300); await p.take('cold-pick'); await p.tap('T1'); await p.see('Unload the tool');
  for (const w of ['Remove the PTFE', 'Filament check', 'Ready to flush', 'Did melted PLA', 'Ready to pull']) { await p.tap('Continue'); await p.see(w, 40000); await sleep(520); if (/PTFE|Ready/.test(w)) await p.take(/PTFE/.test(w) ? 'cold-tube' : 'cold-pull'); }
  for (const w of ['Remove the filament by hand', 'Cold pull complete']) { await p.tap('Continue'); await p.see(w, 40000); await sleep(520); } await p.take('cold-done');
});
await scene('problem', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('lost'); await p.see('fell off the head'); await p.ready('Pick up T'); await p.take('problem');
});
await scene('failed change', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('nopark'); await p.ready('Turn off nozzle heater', 9000); await p.take('change-failed'); await p.tap('Turn off nozzle heater'); await p.gone('Turn off nozzle heater'); await p.tap('Later'); await p.tap('Finish tool change'); await p.ready('Try again', 9000); await p.tap('Try again'); await p.see('Printing', 20000);
});
await scene('stop', 'speed=1', async (p) => {
  await p.tap('STOP'); await p.see('AGAIN'); await p.take('stop');
  await p.tap('AGAIN'); await p.see('Emergency stop activated'); await p.ready('Restart firmware'); await p.take('stop-done');
});
await scene('control', 'speed=4', async (p) => {
  await p.tap('Control'); await p.see('Not homed'); await p.take('control');
  await p.tap('Extruder'); await p.see('too cold'); await p.tap('Heat to 230'); await p.see('stays in place', 30000); await p.tap('60 mm'); await p.take('control-feed');
  await p.fingers([p.line([1100, 45], [850, 45])], 200); await p.see('Part cooling'); await p.take('control-air');
});
await scene('care', 'speed=6', async (p) => {
  await p.tap('Care'); await sleep(300); await p.take('care');
  await p.tap('Calibration'); await p.see('Pressure advance'); await p.take('calibration');
});
await scene('setup', 'speed=8&scene=fresh', async (p) => {
  await p.see('Setup starts with a self-test', 20000); await p.take('setup-offer');
  await p.tap('Start'); await p.see('Self-test: no problems found', 30000); await p.take('setup-selftest');
  await p.tap('Continue'); await p.see('Calibrate the printer'); await p.tap('Start'); await p.see('1 of 9: Homing'); await p.take('setup-step');
});
await scene('settings', 'speed=4', async (p) => {
  await p.tap('Settings'); await p.see('Brightness'); await p.take('settings');
});
process.exit(bad ? 1 : 0);
