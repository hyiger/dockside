import http from 'node:http';
import { open, sleep } from './drive.mjs';
import { relay } from './fake-go2rtc.mjs';
const only = process.argv.slice(2);
let bad = 0, unopened = 0;
const audits = {};
// (PRINTER=415, 414 or next: all of them with that version of the printer, see app/sim/next.js, but for those
// that are about another one.  port=before: what Dockside does for a printer that leaves it to it, and the newer ones
// do or refuse themselves, see the tests that begin with 232, 251 and 417.  keep=0: a printer from before that)
const AS = process.env.PRINTER;
async function test(name, query, fn) {
  if (only.length && !only.some((o) => name.includes(o))) return;
  let p; try { p = await open(AS && !/\b(port|keep)=/.test(query) ? `${query}&port=${AS}` : query); unopened = 0; }
  catch (e) { bad++; console.log('FAILED', name, '\n', e.message); if (++unopened > 2) { console.log('\nThe page does not come. Does the server run (node serve.mjs)?'); process.exit(1); } return; }
  p.look = async (shot) => { await p.shot(shot); const a = await p.audit(); if (a.length) audits[shot] = a; };
  try { await fn(p); if (p.problems.length) throw new Error(p.problems.join('\n')); console.log('ok    ', name); }
  catch (e) { bad++; console.log('FAILED', name, '\n', e.message); await p.shot('failed-' + name.replace(/\W+/g, '-')).catch(() => {}); }
  await p.close();
}
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };

// The clock of the page goes on by that many seconds.  (What is due is counted from when it was set, by this clock)
const LATER = (secs) => `(()=>{window.clock0||=Date.now.bind(Date);Date.now=()=>clock0()+${secs}*1000;dispatchEvent(new PointerEvent('pointerdown'));dockside.set({})})()`;   // (with a touch, or the display goes dark)
// ... until a scheduled print is that many milliseconds ahead
const TILL = (p, ms) => p.js(`(()=>{window.clock0||=Date.now.bind(Date);const on=(window.clockOn||0)+dockside.s.plate.due.at-Date.now()-${ms};window.clockOn=on;Date.now=()=>clock0()+on;dispatchEvent(new PointerEvent('pointerdown'));dockside.set({})})()`);
await test('home, 8 and 4 tools', 'tools=8', async (p) => { await p.see('Galaxy Black'); await p.look('home-8'); });
await test('home with 4 tools', 'tools=4', async (p) => { await p.see('Galaxy Black'); await p.look('home-4'); eq(await p.js(`document.querySelectorAll('.k').length`), 4, 'cards'); });

await test('filament change', 'speed=2', async (p) => {
  await p.tap('4 PETG'); await p.look('tool-sheet'); await p.tap('Change'); await p.see('Which filament should go in tool 4?');
  await p.tap('PLA'); await p.look('filament-spools'); await p.tap('Teal'); await p.see('Hold to start'); await p.tap('0.6 HF'); await p.look('filament-review');
  await p.brush('Change tool 4'); await sleep(300); eq(await p.js('sim.o.extruder.target'), 0, 'a short touch must not start');
  await p.tap('Change tool 4'); await p.see(/heating to 230/); await p.look('change-1-unload');
  await p.see('Pull the old filament out of tool 4'); await p.look('change-2-pull'); await p.tap('Continue');
  await p.see('Push the filament into the tool'); await sleep(550); await p.tap('Continue'); await p.see('sees no filament'); await p.look('change-3-refused');
  await p.see('Filament detected at the inlet'); await p.look('change-3-push'); await p.tap('Continue'); await p.see(/heating to 215/); await p.look('change-4-feed');
  await p.see('Did filament come out'); await p.look('change-5-check'); await p.tap('Feed again'); await p.see(/heating|heater/); await p.see('Did filament come out'); await p.tap('Yes');
  await p.see('Tool 4 is loaded'); await p.look('change-6-done'); await p.tap('Done'); await p.see('Teal');
  eq(await p.js('[sim.o.filaments.loaded[4],sim.o.indx_nozzles.nozzles[4].diameter,sim.spoolsKept[4].name]'), ['PLA', .6, 'Teal'], 'tool 4');
});
await test('long press and sweep select several', 'speed=4', async (p) => {
  await p.press('1 PLA'); await p.see('Tool 1'); eq(await p.js('[...dockside.ui.sel]'), [1], 'after a long press'); await p.tap('5 TPU'); await p.see('2 tools'); await p.look('home-select'); await p.tap('5 TPU'); await p.see('Tool 1'); await p.tap('Done selecting'); await p.see('Print a file');
  const a = await p.find('0 PLA'), b = await p.find('2 PLA'); await p.fingers([[...Array(14).fill([a.x, a.y]), ...p.line([a.x, a.y], [b.x, b.y])]], 1300); eq(await p.js('[...dockside.ui.sel].sort()'), [0, 1, 2], 'after a sweep');
  await p.fingers([p.line([300, 560], [520, 565])], 200); await p.see('Print a file');
  await p.tap('Select'); await p.tap('All empty tools'); await p.see('Tool 6');
});
await test('load of all empty tools', 'speed=4&tools=8', async (p) => {
  await p.js(`sim.o.filaments.loaded[5]='---',sim.o.indx_filament_sensors.filament_detected[5]=false`); await sleep(400);
  await p.tap('Select'); await p.tap('All empty tools'); await p.tap('Load 2 empty'); await p.tap('Azure Blue'); await p.tap('Load 2 tools');
  for (const n of [5, 6]) { await p.see(`into tool ${n}`); await p.see('Filament detected'); if (n === 5) await p.look('load-several'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); }
  await p.see('Tools 5, 6 are loaded'); await p.tap('Done'); eq(await p.js('[sim.o.filaments.loaded[5],sim.o.filaments.loaded[6],sim.spoolsKept[5].name,sim.spoolsKept[6].name]'), ['PLA', 'PLA', 'Azure Blue', 'Azure Blue'], 'tools');
});
await test('change of several tools, 4 tools', 'speed=4&tools=4', async (p) => {
  await p.press('1 Active'); await p.tap('2 PLA'); await p.look('home-4-select'); await p.tap('Change filament (2)'); await p.tap('PETG'); await p.tap('Jet Black'); await p.tap('Change 2 tools');
  await p.see('Change the filament in tools 1, 2'); await p.look('change-several'); await p.tap('Continue');
  for (const n of [1, 2]) { await p.see(`into tool ${n}`); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); }
  await p.see('Tools 1, 2 are loaded'); eq(await p.js('sim.o.filaments.loaded.slice(0,4)'), ['PLA', 'PETG', 'PETG', 'PETG'], 'loaded');
});
await test('abort, and back by a flick', 'speed=4', async (p) => {
  await p.tap('1 PLA'); await p.tap('Change'); await p.tap('Lipstick Red'); await p.see('Hold to start'); await p.fingers([p.line([400, 400], [640, 405])], 200); await p.see('Which filament should go in'); await p.tap('Lipstick Red');
  await p.tap('Change tool 1'); await p.see('Pull the old'); await p.tap('Abort'); await p.see('Ready');
});
await test('unload and purge', 'speed=4', async (p) => {
  await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await p.see('Filament still detected'); await p.see('No filament detected'); await p.look('unload-done'); await p.tap('Done');
  await p.tap('2 PLA'); await p.tap('Purge'); await p.tap('Purge tool 2'); await p.see('Purge complete'); await p.tap('Done');
  await p.press('0 PLA'); await p.tap('5 TPU'); await p.tap('Unload'); await p.tap('Unload 2 tools'); await p.see('Unload tool 0'); await p.see('Unload tool 5'); await p.see('Tools 0, 5 are unloaded'); await p.tap('Done');
});
await test('tool sheet: pick up, nozzle, drag down', 'speed=4', async (p) => {
  await p.tap('2 PLA'); await p.tap('Nozzle 0.4'); await p.look('nozzle'); await p.tap('0.6 HF'); await p.tap('Set 0.6 HF'); await p.see('Not measured'); await p.fingers([p.line([700, 200], [705, 480])]); await p.gone('In dock');
  await p.tap('2 PLA'); await p.tap('Pick up'); await p.see('T2 in printhead'); await p.tap('2 Active'); await p.tap('Park tool'); await p.see('No tool in printhead');
});
await test('temperatures, nozzle and bed each on its own', 'speed=4', async (p) => {
  await p.tap('Bed'); await p.ready('PETG'); await p.look('heat-bed'); await p.tap('PETG'); await p.slide('heat', -0.125); await p.see('Heat to 70 °C'); await p.tap('Heat to 70 °C'); await p.see('to 70°'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [0, 70], 'bed alone');
  await p.tap('Nozzle T3'); await p.look('heat-nozzle'); await p.tap('PLA'); await p.tap('Heat to 215 °C'); await p.see('to 215°'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [215, 70], 'nozzle alone');
  await p.tap('Nozzle T3'); await p.tap('Off'); await p.tap('Turn off'); await p.gone('to 215'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [0, 70], 'nozzle off');
});
await test('print, pause, adjust, change, cancel', 'speed=2&scene=print', async (p) => {
  await p.see('cable_clip_4x'); await p.see(/4\d\s*%/); await p.look('print'); await p.tap('Pause'); await p.see('Paused'); await p.look('print-paused'); await p.ready('Resume'); await p.tap('Resume'); await p.gone('Paused');   // (in a pause there is no speed to set)
  await p.tap('Adjust'); await p.slide('speed', .2); await p.see('120%'); await sleep(300); eq(await p.js('sim.o.gcode_move.speed_factor'), 1.2, 'speed'); await p.look('print-adjust'); await p.tap('100%'); await p.tap('Done');
  await p.tap('Change filament on T'); await p.look('print-change'); await p.tap('Change filament'); await p.see('55 mm back'); await p.look('m600-swap'); await p.see('No filament detected at the inlet'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Is only the new color'); await sleep(500); await p.look('m600-check'); await p.tap('Resume print');
  await p.see('Printing'); await p.tap('Cancel print'); await p.look('print-cancel'); await p.tap('Cancel print'); await p.see('Canceled'); await sleep(400); await p.tap('Close'); await p.see('Ready');
});
await test('pinch on the picture and the bed, skip an object', 'speed=2&scene=print', async (p) => {
  await p.see('4 objects'); await p.tap('Enlarge preview'); await p.look('view-picture'); await p.pinch(700, 400, 120, 420); const k = await p.js('dockside.ui.zoom.k'); if (k < 3 || k > 4) throw new Error('pinch gave ' + k); await p.look('view-zoomed');
  await p.fingers([p.line([700, 400], [560, 330])]); await p.pinch(700, 400, 500, 80); eq(await p.js('dockside.ui.zoom.k'), 1, 'pinched back');
  await p.tap('Bed'); await p.see('loose object'); await p.look('view-bed'); await p.tap('2'); await p.see('Object 2'); await p.look('view-object'); await p.brush('Skip this object'); eq(await p.js('sim.o.exclude_object.excluded_objects.length'), 0, 'short touch'); await p.tap('Skip this object'); await p.see('skipped'); await p.look('view-skipped');
  await p.tap('Back'); await p.see('3 objects');
});
await test('runout while on another page', 'speed=3&scene=print', async (p) => { await p.see('Printing'); await p.tap('Control'); await p.see('disabled during a print'); await p.look('control-printing'); await p.tap('Care'); await p.sim('runout'); await p.see('Filament change, tool'); await p.look('runout'); });
await test('files, start, finish', 'speed=3', async (p) => {
  await p.tap('Files'); await p.see('fan_duct'); await sleep(300); await p.look('files'); await p.pinch(700, 400, 400, 180); await p.look('files-small'); if (await p.js('dockside.ui.cols') < 5) throw new Error('pinch on the files'); await p.pinch(700, 400, 100, 420); eq(await p.js('dockside.ui.cols'), 2, 'columns'); await p.js('dockside.set({cols:4})'); await p.press('runout_test'); await p.see('Start later'); await p.look('file-menu'); await p.tap('Delete'); await p.see('permanently deletes the file'); await p.tap('Delete'); await p.gone('runout_test'); await p.tap('checker8_clean'); await sleep(250); await p.look('file-mismatch'); await p.tap('Back'); await p.tap('cable_clip_4x'); await sleep(250); await p.look('file-ready');
  await p.tap('Start later'); await p.look('later'); await p.tap('2 h'); await p.see('is scheduled'); await p.look('home-later'); await p.tap('Cancel'); await p.gone('is scheduled');
  await p.tap('Print a file'); await p.tap('cable_clip_4x'); await p.tap('Start print'); await p.see('Preparing'); await p.look('print-heating'); await p.see('Printing', 40000); for (let i = 0; i < 5; i++) { await p.sim('skip'); await sleep(250); } await p.see('Finished'); await p.look('print-finished'); await p.tap('Print again'); await p.see('Start print');
});
await test('prompts: autoload and waste bin', 'speed=3', async (p) => {
  await p.sim('push'); await p.see('Choose the material'); await p.look('prompt-autoload'); await sleep(500); await p.tap('PC'); await p.see('Which filament is in tool 6?'); await p.tap('Any PC'); await p.tap('Load tool 6'); await p.see('Load PC into tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await p.tap('Done');
  await p.sim('binfull'); await p.see('The waste bin is full'); await p.look('prompt-bin'); await sleep(500); await p.tap('Later'); await p.see('Ready'); await p.sim('binfull'); await p.see('waste bin is full'); await sleep(500); await p.tap('Emptied'); await p.see('Ready'); eq(await p.js('sim.o.save_variables.variables.wastebin_fill'), 0, 'fill');
});
await test('autoload: filament pushed into an empty tool gets its vendor and color too', 'speed=3', async (p) => {
  await p.sim('push'); await p.see('Choose the material'); await sleep(500); await p.look('prompt-autoload-choose'); await p.tap('Another material'); await p.see('Which filament is in tool 6?');
  if ((await p.text()).includes('Choose the material')) throw new Error('the offer is drawn over the picker');
  await p.tap('Back'); await p.see('Choose the material');   // (the offer waits: back to it)
  await p.tap('Another material'); await p.tap('PETG'); await sleep(200);
  const pick = await p.js(`(()=>{const b=document.querySelector('.spools .sp:not(.add)');return [b.dataset.arg,b.querySelector('strong').innerText,b.querySelector('span').innerText,getComputedStyle(b.querySelector('i')).backgroundColor]})()`);
  await p.tap(pick[1]); await p.see('Hold to start'); await p.see('Make sure the filament reaches the drive gears'); await p.look('autoload-review');
  if (await p.js(`!!document.querySelector('.nozrow')`)) throw new Error('a nozzle choice the offer can not pass on');
  await p.brush('Load tool 6'); await sleep(300); if (!(await p.text()).includes('Hold to start')) throw new Error('a short touch must not start');
  await p.tap('Load tool 6'); await p.see('Load PETG into tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Yes'); await p.see('Tool 6 is loaded');
  const kept = await p.js('sim.spoolsKept[6]'); eq([await p.js('sim.o.filaments.loaded[6]'), kept?.name, kept?.type], ['PETG', pick[1], 'PETG'], 'the spool that was chosen is kept');
  const rgb = (h) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
  eq([!!kept.vendor && (pick[1].startsWith(kept.vendor) || pick[2].includes(kept.vendor)), rgb(kept.color)], [true, pick[3]], 'with its vendor and color');
  // Another offer while the page of that load is still up: the choice is shown, not that page
  await p.js(`sim.prompt('Filament in tool 7',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS TOOL=7|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=7 FILAMENT=PLA|primary'])`); await p.see('Choose the material:'); await sleep(500);
  await p.tap('Another material'); await p.see('Which filament is in tool 7?'); eq(await p.js('dockside.ui.flow'), null, 'the page of the load that is over is put away');
  // The offer goes away, here because the printer ends it: so does the choice
  await p.js('sim.end()'); await sleep(600);
  if ((await p.text()).includes('Which filament is in tool 7?')) throw new Error('the picker of an offer that is over stays');
  eq(await p.js('dockside.ui.picker'), null, 'no picker');
});
await test('autoload: filament pushed in while its load is being chosen here does not ask again', 'speed=3', async (p) => {
  await p.js(`dockside.ui.sel=new Set([6]); dockside.acts.pick('load')`); await p.see('Which filament should go in tool 6?');
  await p.sim('push'); await sleep(1200); eq(await p.js('dockside.s.prompt?.title'), 'Filament in tool 6', 'the printer offers');
  if ((await p.text()).includes('Choose the material')) throw new Error('the offer is drawn over the load that is being chosen');
  await p.tap('Back'); await p.see('Choose the material');   // (backed out of the choice: the offer is there)
  await p.js(`dockside.ui.sel=new Set([6]); dockside.acts.pick('load')`); await p.see('Which filament should go in tool 6?'); await sleep(300);
  if ((await p.text()).includes('Choose the material')) throw new Error('the offer is drawn over the load that is chosen again');
  await p.tap('PLA'); await p.tap('Teal'); await p.see('Make sure the filament reaches the drive gears'); await p.tap('0.6 HF'); await p.look('autoload-while-choosing');
  if ((await p.text()).includes('Choose the material')) throw new Error('the offer is drawn over the review');
  await p.js(`sim.lines=[]; const run=sim.run.bind(sim); sim.run=(l)=>(sim.lines.push(l), run(l))`);
  await p.tap('Load tool 6'); await p.see('Load PLA into tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await p.tap('Done');
  eq(await p.js('[sim.o.filaments.loaded[6],sim.o.indx_nozzles.nozzles[6].diameter,sim.spoolsKept[6].name]'), ['PLA', .6, 'Teal'], 'loaded as chosen, with its nozzle');
  eq((await p.js('sim.lines')).slice(0, 2), [await p.js('`_AUTOLOAD_DISMISS TOOL=6 OFFER=${sim.offer}`'), 'LOAD_FILAMENT TOOL=6 FILAMENT=PLA NOZZLE=0.6HF'], 'the offer is answered, then the load chosen here runs');
});
await test('autoload: an answer that the printer refuses leaves the offer to be answered again', 'speed=3', async (p) => {
  await p.js(`sim._AUTOLOAD_LOAD = async (a) => { throw new Error('That prompt to load tool ' + a.TOOL + ' has expired. To load the tool, run LOAD_FILAMENT TOOL=' + a.TOOL); }`);
  await p.sim('push'); await p.see('Choose the material'); await sleep(500); await p.tap('Another material'); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6');
  await p.see('Operation failed'); await sleep(3600);
  eq(await p.js(`[...document.querySelectorAll('.dlg button')].map((b)=>b.disabled)`), [false, false, false, false, false, false, false], 'every button of the offer can be pressed again');
  await p.tap('Not now'); await p.see('Operation failed'); await p.tap('Close'); await p.see('Ready');
  // The same through a load that was being chosen when the filament came
  await p.js(`sim.end(); sim._AUTOLOAD_DISMISS = async () => { throw new Error('Refused') }`); await p.js(`dockside.ui.sel=new Set([6]); dockside.acts.pick('load')`); await p.see('Which filament should go in tool 6?');
  await p.js(`sim.prompt('Filament in tool 6',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS TOOL=6|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA|primary'])`); await sleep(600);
  await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Operation failed'); await sleep(3600);
  eq(await p.js(`[...document.querySelectorAll('.dlg button')].map((b)=>b.disabled)`), [false, false, false], 'and here');
});
await test('autoload: after a print, the choice for the offer comes in front of its summary', 'speed=3', async (p) => {
  for (const state of ['complete', 'cancelled', 'error']) {
    await p.js(`sim.end(); sim.o.print_stats.state=${JSON.stringify(state)}; sim.publish()`); await sleep(400); eq(await p.js(`!!dockside.ui.picker`), false, 'no choice yet');
    await p.js(`sim.prompt('Filament in tool 6',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS TOOL=6|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA|primary'])`); await p.see('Choose the material:'); await sleep(500);
    await p.tap('Another material'); await p.see('Which filament is in tool 6?'); await p.look(`autoload-after-${state}`);
    await p.tap('Back'); await p.see('Choose the material:');
  }
});
await test('autoload: the choice for the offer comes in front of the editor and a preview, which wait behind it', 'speed=3', async (p) => {
  const offer = () => p.js(`sim.prompt('Filament in tool 6',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS TOOL=6|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA|primary'])`);
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.tap('Name'); await p.key('x');
  await offer(); await p.see('Choose the material:'); await sleep(500); await p.tap('Another material'); await p.see('Which filament is in tool 6?'); await p.look('autoload-over-editor');
  await p.tap('Back'); await p.see('Choose the material:'); await p.tap('Not now'); await sleep(600);
  eq([await p.js('dockside.ui.keys?.value'), await p.js('dockside.ui.view')], ['x', 'settings'], 'the editor is back with what was typed');
  // A new filament made from the choice opens on top of it; the editor from before waits until that is closed
  await offer(); await p.see('Choose the material:'); await sleep(500); await p.tap('Another material'); await p.see('Which filament is in tool 6?');
  await p.tap('Add filament'); await sleep(400); if ((await p.text()).includes('Which filament is in tool 6?')) throw new Error('the new filament is not drawn over the choice');
  eq(await p.js('dockside.ui.keys?.value ?? null'), null, 'the editor of the new filament is empty');
  await p.js('sim.end()'); await sleep(600); eq(await p.js('dockside.ui.picker'), null, 'the offer is over, and so is the choice');
  eq(await p.js('dockside.ui.keys?.value ?? null'), null, 'what is open stays open');
  await p.js('dockside.set({keys:null,fil:null})'); await sleep(400); eq(await p.js('dockside.ui.keys?.value'), 'x', 'then the editor from before is back');
  // A preview of a file
  await p.js('dockside.set({keys:null,fil:null,fils:null,view:"files"})'); await p.js(`dockside.acts.view('cable_clip_petg.gcode')`); await sleep(500);
  await offer(); await p.see('Choose the material:'); await sleep(500); await p.tap('Another material'); await p.see('Which filament is in tool 6?');
  await p.tap('Back'); await p.see('Choose the material:'); eq(await p.js('dockside.ui.viewer?.file'), 'cable_clip_petg.gcode', 'the preview is back');
});
await test('a prompt from before the screen started', 'speed=2', async (p) => { await p.js(`sim.up=false; sim.scenarios.push(); sim.emit('close'); sim.start()`); await p.see('Choose the material'); });
await test('cold pull', 'speed=6', async (p) => {
  await p.tap('Care'); await p.look('care'); await p.tap('Cold pull'); await p.look('cold-pick'); await p.tap('T1'); await p.see('Unload the tool'); await p.look('cold-1'); await sleep(500);
  for (const w of ['Remove the PTFE', 'Filament check', 'Ready to flush', 'Did melted PLA', 'Ready to pull', 'Remove the filament by hand', 'Cold pull complete']) { await p.tap('Continue'); await p.see(w, 40000); await sleep(520); if (/Ready to pull/.test(w)) await p.look('cold-pull'); }
  await p.tap('Finish'); await p.see('Clean the nozzle');
});
await test('faults: lost and unknown nozzle', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('lost'); await p.see('fell off the head'); await p.ready('Pick up T'); await p.look('fault-lost'); await p.tap('Pick up T'); await p.gone('fell off'); await p.see('Paused'); await p.ready('Resume'); await p.tap('Resume'); await p.gone('Paused'); await p.look('print-resumed');
  await p.tap('Cancel print'); await p.tap('Cancel print'); await p.see('Canceled'); await sleep(400); await p.tap('Close'); await p.sim('unknown'); await p.see('Which nozzle'); await p.tap('3'); await p.ready('Park in dock 3'); await p.look('fault-unknown'); await p.tap('Park in dock 3'); await p.see('No tool in printhead');
});
await test('faults: shutdown, stop, connection', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('shutdown'); await p.see('Timer too close'); await p.look('fault-shutdown'); await p.tap('Restart firmware'); await p.see('is starting'); await p.see('Ready');
  await p.tap('STOP'); await p.see('Tap again within 4 seconds'); await p.look('stop-armed'); await p.see('STOP'); await sleep(4200); eq(await p.js('sim.o.webhooks.state'), 'ready', 'one tap must not stop');
  await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); await p.look('stop-done'); await p.tap('Restart firmware'); await p.see('Ready');
  await p.sim('offline'); await p.see('Printer connection lost'); await p.look('fault-offline'); await p.see('Ready');
});
// A hand in a hurry: what a browser makes no tap of is a press of STOP all the same
await test('STOP with a second finger on the glass, or one that slips', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); const { x, y } = await p.find('STOP'), rest = [700, 330, 1], state = () => p.js('sim.o.webhooks.state');
  const again = async () => { await p.see('Emergency stop activated'); await p.tap('Restart firmware'); await p.see('Ready'); await p.see('STOP'); };
  // a finger is on the page already, or comes down after the one on STOP
  await p.hands([['Start', [rest]], ['Start', [rest, [x, y, 2]]], ['End', [], 300]]); await p.see('AGAIN'); eq(await state(), 'ready', 'one press');
  await p.hands([['Start', [[x, y, 2]]], ['Start', [[x, y, 2], rest]], ['End', [], 300]]); await again();
  // it stays there.  (the browser that is driven here can not lift one of two: that one is told to the page)
  await p.hands([['Start', [rest]]]); const second = () => p.js(`(async()=>{for(const n of ['pointerdown','pointerup']){document.elementFromPoint(${x},${y}).dispatchEvent(new PointerEvent(n,{bubbles:true,pointerId:77,isPrimary:false,clientX:${x},clientY:${y}}));await new Promise((f)=>setTimeout(f,80))}})()`);
  await second(); await p.see('AGAIN'); eq(await state(), 'ready', 'one press beside a finger that stays'); await sleep(200); await second(); await p.hands([['End', []]]); await again();
  // it slips, further than a tap may
  for (let i = 0; i < 2; i++) await p.hands([['Start', [[x - 20, y - 20]], 30], ['Move', [[x, y]], 30], ['Move', [[x + 25, y + 20]], 30], ['End', [], 250]]);
  await again();
});
await test('STOP: a palm is one press, and a finger that leaves it none', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); const { x, y } = await p.find('STOP'), a = [x - 30, y, 0], b = [x + 30, y, 1], state = () => p.js('sim.o.webhooks.state'), armed = () => p.js('!!dockside.ui.armed');
  // two spots of one hand, that lift together or one after the other
  await p.hands([['Start', [a]], ['Start', [a, b]], ['End', [], 400]]); eq([await armed(), await state()], [true, 'ready'], 'both at once'); await sleep(4000);
  await p.js(`(async()=>{const on=(n,id,x)=>document.elementFromPoint(x,${y}).dispatchEvent(new PointerEvent(n,{bubbles:true,pointerId:id,isPrimary:id===70,clientX:x,clientY:${y}})),wait=(ms)=>new Promise((f)=>setTimeout(f,ms));on('pointerdown',70,${a[0]});on('pointerdown',71,${b[0]});await wait(80);on('pointerup',70,${a[0]});await wait(500);on('pointerup',71,${b[0]})})()`); eq([await armed(), await state()], [true, 'ready'], 'one after the other'); await sleep(4000);
  // it goes off the button before it lifts
  await p.hands([['Start', [[x, y]], 30], ['Move', [[x + 200, y - 100]], 30], ['Move', [[x + 400, y - 200]], 30], ['End', [], 400]]); eq([await armed(), await p.js('dockside.ui.view')], [false, 'home'], 'let go beside it');
  // a hold that is under way ends with it
  await p.js(`window.ran=[];const run=sim.run.bind(sim);sim.run=(l)=>{ran.push(l);return run(l)};sim.finish('complete');sim.publish();0`); await p.tap('Control'); const h = await p.find('Home Hold');
  await p.hands([['Start', [[h.x, h.y, 1]], 100], ['Start', [[h.x, h.y, 1], [x, y, 2]], 900], ['End', [], 300]]); eq([await armed(), (await p.js('ran')).filter((l) => /HOME/.test(l))], [true, []], 'STOP during a hold');
  // and what a finger does after it is a tap as ever
  await p.tap('Files'); eq(await p.js('dockside.ui.view'), 'files', 'the next tap');
});
await test('stop works inside a flow', 'speed=1', async (p) => { await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await p.see(/Unloading/); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); });
await test('control: home, map, arrows, fans', 'speed=4', async (p) => {
  await p.tap('Control'); await p.look('control-move'); await p.tap('Home Hold'); await p.gone('Not homed'); await p.tap('X plus'); await p.see('135.0'); await p.look('control-homed');
  const at = await p.js(`(()=>{const r=document.querySelector('.bed .area').getBoundingClientRect();return[r.x+r.width*.25,r.y+r.height*.25]})()`);
  await p.touch(...at, 80); await sleep(400); eq(await p.js('Math.round(sim.o.gcode_move.gcode_position[0])'), 135, 'a tap must not move'); await p.touch(...at, 650); await sleep(1200); const [x, y] = await p.js('sim.o.gcode_move.gcode_position'); if (Math.abs(x - 64) > 4 || Math.abs(y - 152) > 4) throw new Error(`the head is at ${x} ${y}`); await p.look('control-sent');
  await p.fingers([p.line([1100, 45], [850, 45])], 200); await p.see('Retract'); await sleep(300); await p.fingers([p.line([1100, 45], [850, 45])], 200); await p.see('Part cooling'); await p.slide('chamber', .6); await p.see('60%'); await sleep(400); eq(await p.js('sim.o["fan_generic chamber_fans"].speed'), .6, 'fans'); await p.look('control-air');
});
const cal = async (p, name) => { await p.tap('Care'); await p.tap('Calibration'); await p.tap(name); };
await test('calibration: list, offsets, save', 'speed=6', async (p) => {
  await p.tap('Care'); await p.look('care'); await p.fingers([p.line([900, 45], [600, 45])], 200); await p.see('Pressure advance'); await p.look('cal-list');
  await p.tap('6 Tool offsets'); await p.look('cal-offsets'); await p.tap('Measure T4'); await p.see('Measuring T0'); await p.look('cal-offsets-run'); await p.see('Tool offsets measured', 40000); await p.look('cal-offsets-done');
  await p.tap('Done'); await p.see('Unsaved changes — Tool offsets'); await p.look('cal-unsaved'); await p.tap('Save'); await p.tap('Save'); await p.see('is starting'); await p.see('Pressure advance'); await p.gone('Unsaved changes'); await p.see('All measured');
});
await test('calibration: a result that is not saved is lost', 'speed=8&tools=4', async (p) => {
  await cal(p, '3 Docks'); await p.tap('2'); await p.look('cal-docks-4'); await p.tap('Measure dock 2'); await p.see('Push the printhead into dock 2'); await p.look('cal-dock-hand'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); await p.see('oosen each silver dock screw'); await p.tap('Done'); await p.see('Unsaved changes — Docks');
  await p.tap('STOP'); await p.tap('AGAIN'); await p.tap('Restart firmware'); await p.see('Vibrations', 20000); await p.gone('Unsaved changes');
});
await test('calibration: docks, refused, again, next, give up', 'speed=6&scene=fresh', async (p) => {
  await p.see('is starting'); await p.see('Not set up', 20000); await p.see('Setup starts with a self-test', 20000); await p.tap("Don't ask again"); await sleep(300); await cal(p, '3 Docks'); await p.see('Not measured'); await p.look('cal-docks'); await p.see('Measure 8 docks'); await p.tap('Measure 8 docks'); await p.see('Push the printhead into dock 0', 20000); await p.js('sim.more.slip.call(sim)'); await p.tap('Measure dock'); await p.see('more than 1.0 mm from where it should be', 20000); await p.look('cal-dock-refused');
  await p.tap('Retry dock 0'); await p.see('Push the printhead into dock 0', 20000); await p.tap('Measure dock'); await p.see('Dock 0 measured', 20000); await p.look('cal-dock-next'); await p.tap('Continue to dock 1'); await p.see('Push the printhead into dock 1', 20000); await p.tap('Cancel calibration'); await p.see(/Move the printhead away from dock\s1/); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('1 dock measured'); await p.look('cal-docks-done'); await p.tap('Done'); await p.see('7 of 8 still unmeasured');
  await p.look('cal-new');
});
await test('calibration: sensors, homing, bin', 'speed=6', async (p) => {
  await cal(p, '1 Filament sensors'); await p.look('cal-sensors'); await p.tap('All tools loaded'); await p.see('Filament sensors calibrated'); await p.tap('Done');
  await p.tap('2 Homing'); await p.look('cal-homing'); await p.tap('Start'); await p.see('Homing calibrated', 20000); await p.look('cal-homing-done'); await p.tap('Done');
  await p.tap('5 Bin position'); await p.look('cal-bin'); await p.tap('Start'); await p.see('Waste bin located', 20000); await p.look('cal-bin-done'); await p.tap('Done'); await p.see('Unsaved changes — Filament sensors, Homing, Bin position');
});
await test('calibration: heaters', 'speed=3', async (p) => { await cal(p, '4 Heater test'); await p.look('cal-heaters'); await p.tap('Start'); await sleep(3500); await p.look('cal-heaters-run'); await p.see('Both heaters passed', 60000); await p.look('cal-heaters-done'); });
await test('calibration: bed', 'speed=6', async (p) => { await cal(p, '7 Bed mesh'); await p.look('cal-bed-60'); await p.tap('Cold'); await p.ready('Start', 30000); await p.look('cal-bed'); await p.tap('Start'); await p.see(/Probe point 2\d of 49/, 40000); await p.look('cal-bed-run'); await p.see('height difference', 30000); await p.look('cal-bed-done'); await p.tap('Done'); await p.see('mm height difference'); });
await test('calibration: vibrations', 'speed=4', async (p) => { await cal(p, '8 Vibrations'); await p.look('cal-shaper'); await p.tap('Start'); await p.see(/X at \d+ Hz/, 30000); await p.look('cal-shaper-run'); await p.see('Resonance measured', 40000); await p.look('cal-shaper-done'); await p.see('5800'); });
await test('calibration: pressure advance, stopped between two tools', 'speed=5', async (p) => {
  await cal(p, '9 Pressure advance'); await p.look('cal-pa'); await p.tap('0 PLA'); await p.tap('Measure 6 tools'); await p.see('Stop after this tool', 20000); await p.look('cal-pa-run'); await p.tap('Stop after this tool'); await p.see('1 tool measured', 40000); await p.look('cal-pa-done');
  await p.tap('Repeat'); await p.tap('All loaded tools'); await p.tap('1 PLA'); await p.tap('2 PLA'); await p.tap('3 PETG'); await p.tap('4 PETG'); await p.tap('0 PLA'); await p.tap('Measure 2 tools'); await p.see('No result for T5', 60000); await p.look('cal-pa-failed');
});
await test('calibration: stop in the middle, and locked in a print', 'speed=1', async (p) => {
  await cal(p, '8 Vibrations'); await p.tap('Start'); await sleep(800); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); await p.tap('Restart firmware'); await p.see('Pressure advance', 20000); await p.sim('print'); await p.tap('2 Homing'); await p.see('Print in progress'); let ok = false; try { await p.find('Start'); } catch { ok = true; } if (!ok) throw new Error('Start can be pressed in a print');
});
await test('calibration: nothing moves before the way out of the bin', 'speed=8', async (p) => {
  // As on the printer today: it does not have the SCREEN_ macros
  await p.js(`(()=>{window.ran=[];const run=sim.run.bind(sim);sim.run=(l)=>{const c=l.trim().split(/\s/)[0];if(!c)return run(l);ran.push(c);if(c.startsWith('SCREEN_'))return Promise.reject(new Error('Unknown command:"'+c+'"'));return run(l)}})()`);
  for (const [name, go] of [['2 Homing', 'Start'], ['3 Docks', 'All docks'], ['4 Heater test', 'Start'], ['5 Bin position', 'Start'], ['6 Tool offsets', 'Measure all'], ['7 Bed mesh', 'Start'], ['8 Vibrations', 'Start'], ['9 Pressure advance', 'Measure 7 tools']]) {
    await cal(p, name); await p.js('ran.length=0'); await p.tap(go); if (go === 'All docks') await p.tap('Measure 8 docks'); await p.see('No result'); await p.see('Unknown command'); const ran = await p.js('ran'); if (ran.length !== 1 || !ran[0].startsWith('SCREEN_')) throw new Error(`${name} sent ${ran}`); await p.tap('Back to calibration');
  }
  eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target,sim.o.toolhead.homed_axes]'), [0, 0, ''], 'the printer');
});
await test('tools of a file: match, swap, take over, print', 'speed=4', async (p) => {
  await p.tap('Files'); await p.tap('cable_clip_petg'); await p.see('Tool mismatches (1 of 2)'); await p.look('map-before'); await p.tap('Match tools'); await p.see('Reset to sliced settings'); eq(await p.js('dockside.ui.map.to.slice(0,2)'), [4, 1], 'matched'); await p.look('map-after');
  await p.tap('1 PLA'); await p.see('Tool 1 in the file'); await p.look('map-sheet'); await p.tap('2 PLA'); await p.see('Vanilla White'); await p.tap('Switch to T0'); await p.look('map-join'); await p.tap('Done'); await p.see('then T0');
  await p.tap('Reset to sliced settings'); await p.see('mismatches'); await p.tap('Match tools'); await p.tap('1 PLA'); await p.tap('0 PLA'); await p.tap('Switch to T2'); await p.tap('Done'); await p.tap('Start print'); await p.see(/Getting ready|Printing/); await sleep(400);
  eq(await p.js('[sim.o.indx_tool_mapping.enabled,sim.o.indx_tool_mapping.gcode_to_tool.slice(0,2),sim.o.indx_tool_mapping.joins,[...sim.job.used]]'), [true, [4, 0], [[0, 2]], [4, 0]], 'sent'); eq(await p.js('[...new Set(sim.o.indx_tool_mapping.gcode_to_tool)].length'), 8, 'every tool once'); await p.look('print-mapped');
  await p.see('Printing', 60000); await p.js('sim.hold(0)'); await sleep(300); await p.tap('0 PLA'); await p.see('Switch to T2'); await p.look('tool-join'); await p.tap('Close'); await p.sim('runout'); await p.see('T2 goes on for T0'); await sleep(2500); eq(await p.js('[...sim.job.used]'), [4, 2], 'after the join');
  await p.tap('Cancel print'); await p.tap('Cancel print'); await p.see('Canceled'); await sleep(900); eq(await p.js('[sim.o.indx_tool_mapping.enabled,sim.o.indx_tool_mapping.joins.length]'), [false, 0], 'forgotten after the print');
});
await test('tools of a file: 4 tools, and a file for 8', 'speed=4&tools=4', async (p) => {
  await p.tap('Files'); await p.tap('checker8_clean'); await p.see('a printer with 4 tools'); await p.look('map-none'); let ok = false; try { await p.find('Print anyway'); } catch { ok = true; } if (!ok) throw new Error('a print that can not work can be started');
});
await test('tools of a file: printer without the mapping', 'speed=4', async (p) => {
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);return m==='printer.objects.list'?{objects:r.objects.filter(x=>x!=='indx_tool_mapping')}:r};window.ran=[];const run=sim.run.bind(sim);sim.run=(l)=>{ran.push(l);return run(l)};sim.restart()})()`); await p.see('is starting'); await p.see('Ready', 20000);
  // (another start of Klipper: nobody knows what ran before it, so the plate is asked for again)
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Tool assignments are fixed'); await p.tap('Plate is clear'); await p.tap('Start print'); await p.see(/Getting ready|Printing/); if ((await p.js('ran')).some((l) => /^M86/.test(l))) throw new Error('a mapping was sent');
});
// --- Filament DB: the spools of the owner's inventory, through the printer's bridge --
await test('Filament DB: one of its spools goes into a tool, and the printer knows which', 'speed=4&fdb=on', async (p) => {
  await p.tap('6 Empty'); await p.tap('Load'); await p.see('Prusament PLA Jungle Green'); await p.look('fdb-spools');
  const tiles = await p.js(`[...document.querySelectorAll('.spools .sp')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())`);
  eq(tiles, ['Prusament PLA Galaxy Black Roll 1, 853 g', 'Prusament PLA Galaxy Black Roll 2, 1000 g', 'Prusament PLA Jungle Green 238 g', 'Any PLA No color'], 'only its spools, nothing to add');
  await p.tap('Prusament PLA Jungle Green'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await sleep(400);
  const kept = await p.js('sim.spoolsKept[6]'); eq([kept.name, kept.type, kept.left, kept.db], ['Prusament PLA Jungle Green', 'PLA', 238, { filament: 'fdb-pla-2', spool: 'sp-3' }], 'what the screen keeps');
  eq(await p.js('(({changes,...x})=>x)(sim.o.filaments.slots[6])'), { material: 'PLA', vendor: 'Prusament', name: 'Prusament PLA Jungle Green', color: '#2e7d4f', filament_id: 'fdb-pla-2', spool_id: 'sp-3' }, 'what the printer has');
  await p.tap('Done'); await p.tap('6 PLA'); await p.see('238 g');
});
await test('Filament DB: the printer takes a print off its spool', 'speed=4&fdb=on', async (p) => {
  await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Prusament PLA Jungle Green'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await sleep(400); await p.tap('Done');
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Filament DB'); await p.see('Deduct filament used by each print');
  await p.tap('Deduct filament used by each print'); await p.see('Filament usage tracking enabled'); await p.see('No prints recorded yet'); eq(await p.js('sim.fdb.record'), true, 'switched on at the bridge'); await p.look('fdb-record');
  // A print with tool 6 ends: the bridge records it, and the screen hears of it
  await p.js(`(()=>{sim.job={used:[6]};sim.o.virtual_sdcard.progress=1;sim.fdbRecord({job_id:'00002A',filename:'gcodes/clip.gcode',metadata:{filament_weights:[12.5]}},'completed');sim.job=null})()`);
  await p.see('clip, ', 4000); await p.see('12.5 g used by T6 (Prusament PLA Jungle Green)');
  // One whose answer was lost, and that the print history does not tell of: maybe recorded, not "not recorded"
  await p.js(`(()=>{const l=sim.fdb.last;sim.fdb.last={...l,job:'00002B',file:'hook.gcode',result:'unsure',message:'Filament DB may have it already, and its print history does not say: look at the weights of its spools',tools:[]};sim.notify('notify_agent_event',{agent:'filament_db',event:'recorded',data:sim.fdb.last});sim.fdb.last=l})()`);
  await p.see('hook, ', 4000); await p.see('recording unconfirmed'); eq(await p.js("[...document.querySelectorAll('p')].filter((e) => e.innerText.includes('hook')).map((e) => e.innerText.includes('not recorded'))"), [false], 'not said to be not recorded');
  await p.tap('Home'); await p.tap('6 PLA'); await p.see('226 g'); await p.tap('Close');
  // Off: the grams are as weighed
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Filament DB'); await p.tap('Deduct filament used by each print'); await p.see('Filament usage tracking disabled'); eq(await p.js('sim.fdb.record'), false, 'off at the bridge');
  // Moonraker writes every request into its log: no connection string from this screen
  await p.js('sim.fdb.logs=true'); await p.tap('Refresh now'); await sleep(300); await p.tap('Connection string'); await p.see('Use SSH to connect'); await p.see('filament-db.sh connect');
  eq(await p.js('!!dockside.ui.keys'), false, 'no keyboard for it'); await p.tap('OK');
});
await test('Filament DB: in a filament change of a print, another roll of the same filament is told apart', 'speed=4&fdb=on', async (p) => {
  const change = async () => { await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back'); }, on = async () => { await p.see('Filament detected'); await p.tap('Continue'); await p.see('Is only the new color'); await sleep(550); await p.tap('Resume print'); await p.see('Printing'); await sleep(400); };
  const tiles = () => p.js(`[...document.querySelectorAll('.spin button')].map((b)=>b.innerText.replace(/\\s+/g,' ').trim())`);
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'), kept = () => p.js(`sim.spoolsKept[${n}]`), slot = () => p.js(`sim.o.filaments.slots[${n}]`);
  // the tool prints from roll 1 of Galaxy Black, as Filament DB has it
  const r1 = { type: 'PLA', name: 'Prusament PLA Galaxy Black', vendor: 'Prusament', color: '#2f3137', id: 'dsp-1', left: 853, label: 'Roll 1', where: 'Drybox A', db: { filament: 'fdb-pla-1', spool: 'sp-1' } };
  await p.js(`(()=>{const r=${JSON.stringify(r1)};sim.keepSpool(${n},r);dockside.s.spools[${n}]=r;dockside.set({})})()`);
  // it runs out: roll 1 is not offered again, roll 2 of the same is, first, with its roll and what is on it
  await change(); await p.tap('Which spool are you loading?'); await p.see(`Which spool are you loading into tool ${n}?`); await sleep(300); await p.look('fdb-change');
  eq(await tiles(), ['Same filament, unlisted spool Prusament PLA Galaxy Black', 'Prusament PLA Galaxy Black Roll 2, 1000 g, Shelf', 'Prusament PLA Jungle Green 238 g, Drybox A', 'Other PLA No color'], 'each roll by itself, the one that came out left out');
  await p.tap('Prusament PLA Galaxy Black'); await p.see('New spool'); await p.see('Roll 2'); await on();
  eq([(await kept()).db, (await kept()).label, (await kept()).left, (await slot()).spool_id, (await slot()).filament_id], [{ filament: 'fdb-pla-1', spool: 'sp-2' }, 'Roll 2', 1000, 'sp-2', 'fdb-pla-1'], 'roll 2, at the screen and at the printer');
  // nobody says which spool goes in: the printer forgets the roll that ran out, as the screen does
  await change(); await on(); eq([await kept(), (({ material, changes, ...x }) => [material, Object.values(x).every((v) => v == null)])(await slot())], [null, ['PLA', true]], 'no spool at the screen, and none at the printer, which keeps the material');
  await p.js(`(()=>{const r=${JSON.stringify(r1)};sim.keepSpool(${n},r);dockside.s.spools[${n}]=r;sim.o.filaments.slots[${n}]={material:'PLA',vendor:r.vendor,name:r.name,color:r.color,filament_id:'fdb-pla-1',spool_id:'sp-1'};dockside.set({})})()`);
  // a roll that Filament DB does not have yet: the filament is known, the roll is not
  await change(); await p.tap('Which spool are you loading?'); await sleep(300); eq((await tiles())[1], 'Prusament PLA Galaxy Black Roll 2, 1000 g, Shelf', 'roll 1 again, as it was put back for this test'); await p.tap('Same filament, unlisted spool'); await p.see('New spool'); await on();
  eq([(await kept()).name, (await kept()).db, 'id' in await kept(), 'left' in await kept(), (await slot()).filament_id, (await slot()).spool_id || ''], ['Prusament PLA Galaxy Black', { filament: 'fdb-pla-1' }, false, false, 'fdb-pla-1', ''], 'the filament, and no roll');
});
await test('Filament DB: an answer of the bridge that is older than its switch does not switch it on again', 'speed=4&fdb=on', async (p) => {
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Filament DB'); await p.see('4 filaments and 5 active spools');
  // the inventory is asked for, and its answer waits (as it was then: on, with its spools); meanwhile it is switched off
  await p.js(`(()=>{const c=sim.call.bind(sim);window.held=[];sim.call=(m,q)=>{if(m!=='server.extensions.request'||q.method!=='inventory'||window.let)return c(m,q);let a;try{a=Promise.resolve(c(m,q))}catch(e){a=Promise.reject(e)}a.catch(()=>{});return new Promise((r)=>window.held.push(()=>r(a)))}})()`);
  await p.tap('Refresh now'); await sleep(300); eq(await p.js('held.length'), 1, 'an answer waits'); await p.tap('Filament DB spools'); await p.see('Filament DB is off'); eq(await p.js('[sim.fdb.on,dockside.s.fdb.enabled]'), [false, false], 'off');
  await p.js(`(()=>{window.let=1;for(const f of held)f()})()`); await sleep(900); eq(await p.js('[dockside.s.fdb.enabled,(dockside.s.fdb.items||[]).length]'), [false, 0], 'still off after the old answer, and none of its spools'); await p.see('Filament DB is off');
  await p.tap('Home'); await p.tap('6 Empty'); await p.tap('Load'); await p.see('Add filament');
});
await test('Filament DB: a bridge that comes after the screen, switched off, can be reached and switched on', 'speed=4&fdb=none', async (p) => {
  await p.tap('Settings'); await p.tap('Filaments'); await p.see(' saved'); eq([await p.js('dockside.s.fdb?.none'), (await p.text()).includes('Filament DB')], [true, false], 'no bridge, and nothing of it on the page');
  // the bridge connects to Moonraker later, and says that it is there and off
  await p.js(`(async()=>{const {INVENTORY}=await import('./sim/data.js');sim.fdb={on:false,connection:true,items:structuredClone(INVENTORY),fetched_at:'2026-12-19T09:30:00+00:00'};sim.fdbTell()})()`);
  await p.ready('Filament DB', 8000); eq(await p.js('[!!dockside.s.fdb.none,dockside.s.fdb.enabled]'), [false, false], 'known now, and off');
  await p.tap('Filament DB'); await p.see('Filament DB is off'); await p.tap('Filament DB spools'); await p.see('4 filaments and 5 active spools', 8000);
});
await test('Filament DB: off and on, a connection string, forgotten', 'speed=4&fdb=on', async (p) => {
  await p.tap('Settings'); await p.see('5 spools in Filament DB'); await p.tap('Filaments'); await p.see('5 spools from Filament DB'); await p.look('fdb-list');
  await p.tap('Prusament PLA Galaxy Black'); await p.see('Edit spools in Filament DB');
  await p.tap('Filament DB'); await p.see('4 filaments and 5 active spools'); await p.look('fdb-page');
  // Off: the screen's own list again
  await p.tap('Filament DB spools'); await p.see('Filament DB is off'); eq(await p.js('sim.fdb.on'), false, 'switched off');
  await p.tap('Home'); await p.tap('6 Empty'); await p.tap('Load'); await p.see('Add filament'); await p.see('Teal'); await p.tap('Settings');
  // A connection string: pasted, not shown, and what is none is refused
  await p.tap('Filaments'); await p.tap('Filament DB'); await p.tap('Connection string'); await p.see('won’t display it again');
  await p.js(`(()=>{const d=new DataTransfer();d.setData('text/plain','postgres://nothing');document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true}))})()`);
  await p.tap('Done'); await p.see('no connection string of MongoDB'); await p.tap('OK');
  await p.tap('Connection string');
  await p.js(`(()=>{const d=new DataTransfer();d.setData('text/plain','mongodb+srv://someone:pa55word@cluster0.example.net/filament-db\\n');document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true}))})()`);
  const typed = await p.js(`document.querySelector('.typed b').innerText`); if (/pa55word|mongodb/.test(typed) || !/^•{60,}/.test(typed)) throw new Error('the string is shown: ' + typed);
  eq(await p.js('dockside.ui.keys.value'), 'mongodb+srv://someone:pa55word@cluster0.example.net/filament-db', 'what was pasted');
  await p.tap('Done'); await p.see('Connection string saved');
  if ((await p.text()).includes('pa55word')) throw new Error('the string is on the page');
  await p.tap('Filament DB spools'); await p.see('4 filaments and 5 active spools'); eq(await p.js('sim.fdb.on'), true, 'on again');
  // Forgotten: off, and the switch waits for a new one
  await p.tap('Forget the connection string'); await p.tap('Forget'); await p.see('Filament DB is off');
  eq(await p.js(`[sim.fdb.on, sim.fdb.connection, document.querySelector('[data-act="fdbswitch"]').disabled]`), [false, false, true], 'forgotten');
});
await test('settings', 'speed=4', async (p) => {
  await p.tap('Settings'); await p.see('192.0.2.42'); await p.look('settings'); await p.slide('bright', -.45); await sleep(200); eq(await p.js('dockside.s.prefs.bright'), 60, 'brightness'); await p.tap('2:30 PM'); await p.tap('Home'); await p.see(/[AP]M/); await p.look('home-12h'); await p.tap('Settings'); await p.tap('14:30'); await p.slide('bright', .5);
  await p.tap('Offer to load new filament'); await sleep(300); await p.sim('push'); await sleep(600); if ((await p.text()).includes('Choose the material')) throw new Error('offered although it is off'); await p.js('sim.restart()'); await p.see('is starting'); await p.see('Brightness', 20000); await sleep(500); eq(await p.js(`sim.o['gcode_macro AUTOLOAD'].enabled`), false, 'told again after a start');
  await p.tap('About and messages'); await p.look('about'); await p.tap('Close');
  await p.tap('Shut down Pi'); await p.see('Shut down the Raspberry Pi?'); await p.look('switch-off'); await p.tap('Back'); await p.tap('Restart Pi'); await p.tap('Restart Pi'); await p.see('Restarting the Raspberry Pi'); await p.see('Brightness', 20000); await p.tap('Shut down Pi'); const b = await p.js(`(()=>{const r=[...document.querySelectorAll('.dlg .btn')].at(-1).getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); await p.touch(...b); await p.see('Raspberry Pi shutting down'); await p.look('switched-off');
});
await test('dark screen: sleeps, wakes, shows the print', 'speed=3', async (p) => {
  await p.tap('Settings'); await p.tap('Sleep now'); await p.gone('Brightness'); await p.look('dark-idle'); await p.touch(640, 360); await p.see('Brightness'); await p.js('dockside.s.prefs.sleep=.03'); await p.gone('Brightness', 6000); await p.touch(64, 640); await p.see('Brightness'); eq(await p.js('dockside.ui.armed'), 0, 'the tap that wakes is no STOP');
  await p.sim('push'); await sleep(200); await p.see('Choose the material'); await sleep(3500); await p.see('Choose the material'); await p.tap('Not now'); await p.gone('Brightness', 6000); await p.sim('print'); await p.see('Settings'); await p.see('left', 6000); await p.look('dark-print'); await p.sim('runout'); await p.see('Filament change, tool');
});
await test('care: tool changer', 'speed=6', async (p) => { await p.tap('Care'); await p.look('care'); await p.tap('Tool changer'); await p.look('changer'); });
// --- what the first review found ---------------------------------------
await test('a question about one tool is not for the next', 'speed=1&scene=print', async (p) => {
  await p.js(`(()=>{window.ran=[];const run=sim.run.bind(sim);sim.run=(l)=>{ran.push(l);return run(l)}})()`);
  await p.see('Printing'); await p.tap('Change filament on T1'); await p.see('filament in tool 1?'); await p.js('sim.hold(2)'); await p.see('The printhead no longer holds T1'); await p.look('tool-moved'); await p.js('sim.hold(1)'); await sleep(400); await p.see('no longer holds'); await p.tap('Close');
  await p.tap('Nozzle T1'); await p.tap('Off'); await p.js('sim.hold(2);sim.o.extruder.target=215'); await p.see('The printhead no longer holds T1'); await p.tap('Close');
  // the tool changes while the finger is on the button
  await p.tap('Change filament on T2'); const b = await p.find('Change filament'); await Promise.all([p.touch(b.x, b.y, 900), sleep(200).then(() => p.js('sim.hold(1)'))]); await sleep(300);
  eq(await p.js(`[ran.filter(l=>/M600|M104|TOOL_TEMP/.test(l)),sim.o.print_stats.state]`), [[], 'printing'], 'sent'); await p.js(`dockside.acts.sheet('')`); await p.see('Change filament on T1');
  // and when the change is quicker than the screen, the command says which tool it means
  await p.tap('Nozzle T1'); await p.tap('Off'); await p.js(`sim.o.extruder.target=215;sim.hold(2);dockside.s.p.indx_toolchanger.tool=1;dockside.acts.hgo()`); await sleep(300); eq(await p.js('[ran.at(-1),sim.o.extruder.target]'), ['SET_INDX_TOOL_TEMPERATURE TOOL=1 TARGET=0', 215], 'the nozzle that prints');
});
await test('faults: later, and back to it', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('lost'); await p.see('fell off the head'); await p.tap('Later'); await p.gone('fell off'); await p.look('fault-later'); await p.tap('Files'); await p.tap('Print'); await p.tap('Recover nozzle'); await p.see('fell off'); await p.tap('Later'); await p.tap('Control'); await p.look('control-fault'); await p.tap('Recover nozzle');
  await p.ready('Pick up T'); await p.tap('Pick up T'); await p.gone('fell off'); await p.tap('Print'); await p.ready('Resume'); await p.tap('Resume'); await p.gone('Paused'); await sleep(400); await p.js('sim.hold(1)'); await sleep(400); await p.sim('lost'); await p.see('Tool 1 fell off'); await p.tap('Later');
  await p.js(`sim.hold(1);sim.o.indx_toolchanger.notice=null`); await sleep(500); await p.sim('lost'); await p.see('Tool 1 fell off');
});
await test('faults: which tool it was is not known', 'speed=3&scene=print&port=before', async (p) => {
  await p.see('Printing'); await p.sim('lost'); await p.js(`sim.o.indx_toolchanger.notice='The head lost its nozzle'`); await p.see('The head lost its nozzle'); await p.ready('Dock 1'); await p.tap('Dock 1'); await p.look('fault-lost-which'); await p.tap('Pick up T1'); await p.see('Resume');
  // the unknown one went into its dock: the print needs a tool again
  await p.tap('Pause').catch(() => {}); await p.sim('unknown'); await p.see('Which nozzle'); await p.tap('Later'); await p.see('Unknown nozzle'); await p.look('print-unknown'); await p.tap('Recover nozzle'); await p.tap('Dock 1'); await p.ready('Park in dock 1'); await p.tap('Park in dock 1'); await p.see('Pick up a tool'); await sleep(400); await p.tap('Pick up a tool'); await p.see('Which tool was printing?'); await p.tap('Dock 1'); await p.look('pick-sheet'); await p.tap('Pick up T1'); await p.see('Resume'); await sleep(400); await p.ready('Resume'); await p.tap('Resume'); await p.gone('Paused');
});
await test('home: an unknown nozzle stays in sight', 'speed=3&tools=4', async (p) => { await p.sim('unknown'); await p.see('Which nozzle'); await p.tap('Later'); await p.see('Unknown nozzle in the printhead'); await p.look('home-unknown'); await p.tap('Recover nozzle'); await p.see('Which nozzle'); });
await test('start later: the same answer everywhere', 'speed=2&tools=4', async (p) => {
  const menu = async (f, why) => { await p.press(f); await p.see(why); const off = await p.js(`document.querySelector('.dlg [data-act=later]').disabled`); await p.look('file-menu-' + why.split(' ')[0].toLowerCase()); await p.tap('Close'); eq(off, true, f + ' can be started later'); };
  await p.tap('Files'); await menu('checker8_clean', 'Required tool unavailable'); await p.js(`dockside.set({sheet:{k:'later',file:'checker8_clean.gcode'}});dockside.acts.laterrun(60)`); await sleep(400); eq(await p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), '', 'sent'); await p.js(`dockside.acts.sheet('')`);
  await p.press('cable_clip_petg'); await p.tap('Start later'); await p.see('mismatches'); await p.look('later-mismatch'); await p.tap('1 h'); await p.see('is scheduled');
  await p.tap('Files'); await menu('cable_clip_4x', 'Another print is scheduled'); await p.tap('cable_clip_4x'); await p.see('Another print is scheduled'); await p.look('file-waits');
});
await test('numbers can be read on every tool', 'scene=print', async (p) => {
  await p.see('Printing'); await sleep(300);
  const low = await p.js(`(async()=>{const {contrast,faded,ink}=await import('./ui.js');const hex=(c)=>'#'+c.match(/\\d+/g).slice(0,3).map(v=>(+v).toString(16).padStart(2,'0')).join('');const out=[...document.querySelectorAll('.cell .sw:not(.none)')].map(e=>{const c=getComputedStyle(e);return [e.innerText,+contrast(hex(c.color),hex(c.backgroundColor)).toFixed(2),getComputedStyle(e.parentElement).opacity]}).filter(x=>x[1]<3||x[2]!=='1');
    for(let i=0;i<4096;i++){const h='#'+[i>>8,i>>4&15,i&15].map(v=>(v*17).toString(16).padStart(2,'0')).join('');for(const b of [h,faded(h)])if(contrast(ink(b),b)<3)out.push(b)}return out})()`);
  eq(low, [], 'too weak'); await p.look('print-strip');
});
await test('files: names and tools at every size', 'speed=4', async (p) => {
  await p.js(`sim.files?.push?.(0)&&sim.files.pop()`).catch(() => {}); await p.tap('Files'); await p.see('fan_duct');
  await p.js(`dockside.s.files.push({...dockside.s.files[0],path:'a/wall_bracket_for_the_filament_dryer_left_0.25mm_PETG_v12.gcode',meta:{...dockside.s.files[0].meta,estimated_time:86000,uses:[0,1,2,3,4,5,6,7].map(tool=>({tool}))}})`);
  for (const n of [2, 3, 4, 5, 6]) { await p.js(`dockside.set({cols:${n}})`); await sleep(150); await p.look('files-' + n);
    eq(await p.js(`[...document.querySelectorAll('.f')].filter(f=>{const r=f.getBoundingClientRect(),s=f.querySelector('strong'),lines=Math.round(s.getBoundingClientRect().height/parseFloat(getComputedStyle(s).lineHeight));return lines>2||[...f.querySelectorAll('strong,.fm span')].some(e=>{const q=e.getBoundingClientRect();return q.right>r.right-8||q.bottom>r.bottom-6||e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline'})}).map(f=>f.innerText)`), [], n + ' columns'); await p.see('v12'); }
});
await test('objects: a button, and with the keyboard', 'speed=2&scene=print', async (p) => {
  // (the one that is being printed says so in its name since #315, and which one that is goes by the time)
  const at = async () => (await p.at()).replace(/, printing now$/, '');
  await p.see('4 objects'); await p.tap('4 objects'); await p.see('loose object'); await p.focus('.obj'); eq(await at(), 'Object 1', 'focus'); await p.key('Tab'); eq(await at(), 'Object 2', 'next'); await p.key('Enter'); await p.see('Object 2'); await p.look('view-object-key'); await p.focus('[data-act=skip]'); await p.key('Enter'); eq(await p.js('sim.o.exclude_object.excluded_objects.length'), 0, 'a short Enter'); await p.key('Enter', { ms: 750 }); await p.see('skipped'); eq(await p.js('sim.o.exclude_object.excluded_objects.length'), 1, 'held');
});
await test('STOP with a key: held is one, twice is two', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); await p.focus('.stop'); await p.key('Enter', { repeat: 8 }); await p.see('AGAIN'); eq(await p.js('sim.o.webhooks.state'), 'ready', 'a key held down'); await sleep(4200); await p.key(' ', { repeat: 5 }); eq(await p.js('sim.o.webhooks.state'), 'ready', 'the space bar held down'); await sleep(4200);
  await p.key('Enter'); await p.key('Enter'); await p.see('Emergency stop activated');
});
await test('dialogs with the keyboard', 'speed=3', async (p) => {
  await p.focus('.k[data-arg="3"]'); await p.key('Enter'); eq(await p.at(), 'Tool 3 In printhead', 'the title'); eq(await p.js(`[document.querySelector('[role=dialog]').getAttribute('aria-labelledby'),!!document.querySelector('main').inert,document.querySelector('.stop').matches('[inert] *')]`), ['dlg-title', true, false], 'dialog');
  const seen = []; for (let i = 0; i < 30; i++) { await p.key('Tab'); seen.push(await p.js(`document.activeElement.closest('main')?'main':document.activeElement.closest('.dlg')?'dialog':document.activeElement.className.includes('stop')?'stop':''`)); } eq([seen.includes('main'), seen.includes('dialog'), seen.includes('stop')], [false, true, true], 'where Tab goes');
  // (from inside the dialog, wherever that many Tabs have led)
  await p.focus('.dlg [data-act=nzone]'); await p.key('Escape'); eq(await p.js('[dockside.ui.sheet,document.activeElement.dataset.arg,document.activeElement.className.includes("k ")]'), [null, '3', true], 'back');
  // one dialog after another: Enter held down does not answer the second
  await p.tap('Files'); await p.press('runout_test'); await p.focus('.dlg [data-act=del]'); await p.key('Enter', { repeat: 4 }); await p.see('permanently deletes the file'); eq(await p.js(`dockside.s.files.some(f=>f.path==='runout_test.gcode')`), true, 'still there'); await p.key('Escape');
  // a question that has to be answered stays, and STOP keeps the focus
  await p.focus('.stop'); await p.sim('push'); await p.see('Choose the material'); eq(await p.at(), 'STOP', 'focus'); await p.key('Escape'); await p.see('Choose the material');
});
await test('bars with the keyboard', 'speed=2&scene=print', async (p) => {
  await p.js(`(()=>{window.ran=[];const run=sim.run.bind(sim);sim.run=(l)=>{ran.push(l);return run(l)}})()`);
  await p.see('Adjust'); await p.tap('Adjust'); await p.focus('[data-slide=speed]'); eq(await p.js(`['min','max','now','text'].map(k=>document.activeElement.getAttribute('aria-value'+k))`), ['50', '150', '100', '100%'], 'bar'); await p.key('ArrowRight', { repeat: 3 }); eq(await p.js(`document.activeElement.getAttribute('aria-valuetext')`), '120%', 'shown'); await sleep(700); await p.key('ArrowLeft'); await sleep(900); eq(await p.js(`[ran.filter(l=>/M220/.test(l)),sim.o.gcode_move.speed_factor]`), [['M220 S120', 'M220 S115'], 1.15], 'sent'); await p.look('bar-key'); await p.tap('Done');
  await p.tap('Bed'); await p.focus('[data-slide=heat]'); await p.key('Home'); await p.key('ArrowUp'); await p.key('ArrowUp'); await p.key('Tab'); await p.see('Heat to 10 °C'); eq(await p.js(`ran.some(l=>/M140/.test(l))`), false, 'only held'); await p.key('Escape');
  await p.tap('Settings'); await p.focus('[data-slide=bright]'); await p.key('ArrowLeft'); await sleep(600); eq(await p.js('dockside.s.prefs.bright'), 90, 'brightness');
});
await test('the page around it: a scenario brings the screen back', 'page&speed=2', async (p) => {
  const all = () => p.js(`(()=>{const r=document.getElementById('screen').getBoundingClientRect(),m=document.getElementById('more').getBoundingClientRect();return r.top>=0&&r.bottom<innerHeight+1&&m.bottom<=innerHeight})()`);
  for (const [w, h, touch] of [[844, 390, true], [667, 375, true], [1180, 820, true], [1440, 800, false], [1280, 720, false]]) { await p.size(w, h, touch, 'wide'); await sleep(400); eq(await all(), true, `all of it in a window of ${w} x ${h}`); }
  const press = async (sel) => { await p.js(`document.querySelector('${sel}').scrollIntoView({block:'center',behavior:'instant'})`); await sleep(250); await p.js(`document.querySelector('${sel}').click()`); await sleep(900); };
  await press('[data-sim=print]'); eq([await p.js('scrollY'), await all()], [0, true], 'after the print'); await press('[data-sim=lost]'); await p.see('fell off'); eq(await p.js(`(()=>{const r=document.querySelector('.dlg').getBoundingClientRect();return [scrollY,r.top>0&&r.bottom<innerHeight]})()`), [0, true], 'the dialog'); await p.shot('page');
  await p.js(`document.getElementById('more').click()`); await sleep(900); eq(await p.js(`document.querySelector('[data-sim=lost]').getBoundingClientRect().top<innerHeight`), true, 'the list'); await p.shot('page-list');
});
// What is sent to the printer, from here on
const ear = (p) => p.js(`(()=>{window.ran=[];const run=sim.run.bind(sim);sim.run=(l)=>{ran.push(l);return run(l)}})()`), ran = (p, re) => p.js(`ran.filter(l=>${re}.test(l))`);
await test('a hold ends when something covers it', 'speed=3', async (p) => {
  const during = (press, ms, fn) => Promise.all([press, sleep(ms).then(fn)]), home = '[data-act=home]';
  await ear(p); await p.tap('Control'); let b = await p.find('Home');
  await during(p.touch(b.x, b.y, 1000), 200, () => p.sim('push')); await p.see('Choose the material'); eq(await ran(p, /SCREEN_HOME/), [], 'a question came'); await sleep(550); await p.tap('Not now');
  await p.focus(home); await during(p.key('Enter', { ms: 1000 }), 200, () => p.focus('.stop')); eq(await ran(p, /SCREEN_HOME/), [], 'the focus went to STOP');
  await p.focus(home); await during(p.key('Enter', { ms: 1000 }), 200, () => p.js(`dispatchEvent(new Event('blur'))`)); eq(await ran(p, /SCREEN_HOME/), [], 'another window');
  // a bar under the finger is not sent either, and a long press selects nothing
  await p.tap('Fans and light'); const r = await p.js(`(()=>{const r=document.querySelector('[data-slide=fan]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await p.js(`sim.o.indx_filament_sensors.filament_detected[6]=false`); await during(p.fingers([p.line([r.x, r.y], [r.x + 200, r.y])], 1000), 300, () => p.sim('push')); await p.see('Choose the material'); eq(await ran(p, /M106/), [], 'a bar'); await sleep(550); await p.tap('Not now');
  await p.tap('Home'); await p.js(`sim.o.indx_filament_sensors.filament_detected[6]=false`); b = await p.find('1 PLA'); await during(p.touch(b.x, b.y, 900), 200, () => p.sim('push')); await p.see('Choose the material'); eq(await p.js('[dockside.ui.selecting,dockside.ui.sel.size]'), [false, 0], 'a long press'); await sleep(550); await p.tap('Not now');
  await p.tap('Control'); await p.tap('Move'); await p.focus(home); await p.key('Enter', { ms: 800 }); eq((await ran(p, /SCREEN_HOME/)).length, 1, 'held to the end');
});
await test('a bar goes on from its own value', 'speed=2&scene=print', async (p) => {
  const says = () => p.js(`document.activeElement.getAttribute('aria-valuetext')`);
  await p.see('Adjust'); await ear(p);
  await p.tap('Adjust'); await p.focus('[data-slide=speed]'); await p.key('ArrowRight'); await sleep(350); await p.slide('speed', .2); await p.see('125%'); await sleep(350); await p.focus('[data-slide=speed]'); await p.key('ArrowRight'); eq(await says(), '130%', 'after a finger');
  await sleep(450); await p.tap('100%'); await p.see('100%'); await sleep(300); await p.focus('[data-slide=speed]'); await p.key('ArrowRight'); eq(await says(), '105%', 'after the button'); await sleep(450); await p.key('ArrowRight'); eq(await says(), '110%', 'one after the other');
  await sleep(450); eq(await ran(p, /M220/), ['M220 S105', 'M220 S125', 'M220 S130', 'M220 S100', 'M220 S105', 'M220 S110'], 'sent'); await p.key('Escape');
  // the bed's number stays with the bed, and goes with its dialog
  const bed = async () => { await p.js(`dockside.set({sheet:{k:'heat',what:'bed',value:0}})`); await sleep(60); await p.focus('[data-slide=heat]'); };
  await bed(); await p.key('End'); eq(await says(), '120°', 'bed'); await p.key('Escape'); await p.js(`dockside.set({sheet:{k:'heat',what:'nozzle',tool:dockside.s.p.indx_toolchanger.tool,value:0}})`); await sleep(60); await p.focus('[data-slide=heat]'); await p.key('ArrowUp'); eq(await says(), '5°', 'nozzle'); await p.key('Escape');
  await bed(); await p.key('End'); await p.key('Escape'); await bed(); await p.key('ArrowUp'); eq(await says(), '5°', 'the bed again');
});
await test('files: a card is called by its whole name', '', async (p) => {
  await p.tap('Files'); await p.see('fan_duct'); await p.js(`for(const x of ['left','right'])dockside.s.files.push({...dockside.s.files[0],path:'a/wall_bracket_for_the_filament_dryer_'+x+'_0.25mm_PETG_v12.gcode',meta:{...dockside.s.files[0].meta,estimated_time:1320,uses:[{tool:0}]}});dockside.set({cols:6})`); await sleep(200);
  eq(await p.js(`[...document.querySelectorAll('.f')].slice(-2).map(f=>f.getAttribute('aria-label'))`), ['a/wall_bracket_for_the_filament_dryer_left_0.25mm_PETG_v12, 22 min', 'a/wall_bracket_for_the_filament_dryer_right_0.25mm_PETG_v12, 22 min'], 'names');
});
await test('the page around it: the way back stays in view', 'page', async (p) => {
  const back = () => p.js(`(()=>{const m=document.getElementById('more'),r=m.getBoundingClientRect(),h=document.querySelector('#bench h2').getBoundingClientRect();return [r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===m&&/^Back/.test(m.textContent),h.top>=r.bottom||h.left>=r.right||h.right<=r.left]})()`);
  for (const [w, h, touch] of [[390, 844, true], [320, 568, true], [768, 1024, true], [844, 390, true], [1180, 820, true], [1280, 720, false]]) {
    await p.size(w, h, touch, 'wide'); await p.js('scrollTo({top:0,behavior:"instant"})'); await sleep(400); await p.js(`document.getElementById('more').click()`); await sleep(900);
    eq(await back(), [true, true], `${w} x ${h}`); if (w === 390) await p.shot('page-upright');
    await p.js('scrollTo({top:1e5,behavior:"instant"})'); await sleep(250); eq((await back())[0], true, `${w} x ${h}, at the end`); await p.js(`document.getElementById('more').click()`); await sleep(900); eq(await p.js('scrollY'), 0, 'back');
  }
});
// --- preheat, history, readings, feeding, the plate, stock -------------
const dead = async (p, label) => { try { await p.find(label); } catch { return; } throw new Error(`"${label}" can be pressed`); };
// The printer starts again without some of its objects, commands or calls
const without = async (p, { objects = [], commands = [], calls = [] }) => {
  await p.js(`(()=>{const a=sim.answer.bind(sim),O=${JSON.stringify(objects)},C=${JSON.stringify(commands)},M=${JSON.stringify(calls)};sim.answer=async(m,q)=>{if(M.includes(m))throw new Error('Method not found');const r=await a(m,q);if(m==='printer.objects.list')return{objects:r.objects.filter(x=>!O.includes(x))};if(m==='printer.gcode.help')for(const c of C)delete r[c];return r};sim.restart()})()`);
  await p.see('is starting'); await p.see('Ready', 20000); await sleep(300);
};
await test('preheat: bed alone, bed and a nozzle, cool down', 'speed=4', async (p) => {
  await ear(p); await dead(p, 'Cool down'); await p.tap('Preheat'); await p.ready('Heat bed and T3'); await p.look('preheat'); await p.tap('Bed only'); await p.tap('ASA'); await p.see('Unchanged'); await p.look('preheat-bed');
  await p.brush('Heat the bed'); await sleep(300); eq(await ran(p, '/M140/'), [], 'a short touch'); await p.tap('Heat the bed'); await p.see('to 100°'); eq(await p.js('[sim.o.heater_bed.target,sim.o.extruder.target,sim.o.indx_toolchanger.tool]'), [100, 0, 3], 'bed alone');
  await p.tap('Preheat'); await p.tap('T5 TPU'); await p.see('The printer will pick up T5 first'); await p.tap('PC'); await p.see('T5 has TPU loaded. You selected PC.'); await p.look('preheat-other'); await p.tap('TPU'); await p.see(`TPU uses the printer’s FLEX preset`); await p.tap('Heat bed and T5'); await p.see('Nozzle T5'); await p.see('to 240°');
  eq(await p.js('[sim.o.heater_bed.target,sim.o.extruder.target,sim.o.indx_toolchanger.tool]'), [50, 240, 5], 'bed and T5');
  await p.js('sim.o.indx_toolchanger.targets[1]=200'); await p.tap('Cool down'); await p.gone('to 240°'); eq(await p.js('[sim.o.heater_bed.target,sim.o.extruder.target,...new Set(sim.o.indx_toolchanger.targets)]'), [0, 0, 0], 'all off'); await dead(p, 'Cool down');
  // a tool that can not be picked: nothing heats.  And not in a print
  await p.js(`sim.SCREEN_PICK=async()=>{throw new Error('It can not be picked')}`); await p.tap('Preheat'); await p.tap('T0'); await p.tap('Heat bed and T0'); await p.see('can not be picked'); eq(await p.js('sim.o.heater_bed.target'), 0, 'the bed'); await p.tap('OK');
  await p.tap('Preheat'); await p.sim('print'); await p.see('Printing'); await sleep(400); await dead(p, 'Heat bed'); await p.js(`dockside.acts.sheet('')`); await sleep(200); eq(/Preheat|Cool down/.test(await p.text()), false, 'in a print');
});
await test('preheat with 4 tools', 'tools=4', async (p) => { await p.look('home-4-heat'); await p.tap('Preheat'); await p.look('preheat-4'); });
await test('files: folders, by name', 'speed=4', async (p) => {
  const names = () => p.js(`[...document.querySelectorAll('.f')].map(f=>f.dataset.arg.replace('.gcode',''))`);
  await p.tap('Files'); await p.see('fan_duct'); eq((await names()).slice(0, 2), ['runout_test', 'm600_test'], 'newest first'); eq((await names()).length, 10, 'all of them');
  await p.tap('A–Z'); eq(await names(), ['brackets', 'calibration', 'benchy4_224', 'cable_clip_4x', 'cable_clip_petg', 'checker8_clean', 'fan_duct_asa_tpu', 'm600_test', 'runout_test'], 'by name'); await p.look('files-az');
  await p.tap('brackets'); eq(await names(), ['brackets/hook_small', 'brackets/shelf_bracket_v3'], 'folder'); await p.look('files-folder'); await p.tap('brackets/hook_small, 9 min'); await p.see('Start print'); await p.tap('Back'); eq((await names()).length, 2, 'still in the folder'); await p.fingers([p.line([400, 500], [700, 505])], 200); eq((await names()).length, 9, 'out of it');
});
await test('history: how it went, and again', 'speed=4', async (p) => {
  await p.tap('Files'); await p.tap('History'); for (const w of ['Finished', 'Canceled', 'Error', 'Printer stopped', 'file deleted', '24.6 g']) await p.see(w); await p.look('printed'); await dead(p, 'spool_holder_v2');
  await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.tap('Back'); await p.see('spool_holder_v2');
  await p.sim('print'); await sleep(600); await p.see('Printing now'); await p.js(`dockside.acts.go('home')`); await p.tap('Cancel print'); await p.tap('Cancel print'); await p.see('Canceled'); await p.tap('Files'); await sleep(300); eq(await p.js(`(t=>[t.includes('Printing now'),t.includes('Canceled')])(document.querySelector('.job').innerText)`), [false, true], 'the new one');
  // deleted after it was printed
  await p.js(`sim.call('server.files.delete_file',{path:'gcodes/cable_clip_4x.gcode'})`); await p.see('file deleted'); await sleep(400); await dead(p, 'cable_clip_4x');
});
await test('history: no list, an empty one, one that can not be read', 'speed=6', async (p) => {
  await without(p, { calls: ['server.history.list'] }); await p.tap('Files'); await p.tap('History'); await p.see('Print history is unavailable'); await p.look('printed-none');
  await p.js(`(()=>{const a=sim.answer.bind(sim);window.broken=true;sim.jobs=[];sim.answer=(m,q)=>m!=='server.history.list'?a(m,q):broken?Promise.reject(new Error('Timeout')):Promise.resolve({count:0,jobs:[]})})()`); await p.tap('Newest'); await p.tap('History'); await p.see('Couldn’t load print history'); await p.look('printed-failed'); await p.js('window.broken=false'); await p.tap('Try again'); await p.see('No prints yet');
});
const reading = (p, label) => p.js(`[...document.querySelectorAll('.rd')].find(r=>r.firstChild.innerText===${JSON.stringify(label)})?.lastChild.innerText.trim()`);
await test('readings: 8 tools, live, lost connection', 'speed=4', async (p) => {
  await p.tap('Care'); await p.tap('Readings'); await p.look('readings'); eq([await reading(p, 'X'), await reading(p, 'Active tool'), await reading(p, 'Door'), await reading(p, 'Chamber')], ['Not homed', 'T3', 'Not reported by this printer', 'Set to 0%. RPM unavailable.'], 'readings');
  eq(await p.js(`document.querySelectorAll('.dk').length`), 8, 'docks'); await p.js(`sim.o.indx_filament_sensors.filament_detected[6]=true;sim.o.indx_filament_sensors.filament_detected[1]=false;sim.o.toolhead.homed_axes='xy'`); await p.see('marked empty'); await p.see('recorded as PLA'); eq(await p.js(`[...document.querySelectorAll('.dk small')].filter((e) => e.innerText).map((e) => e.innerText.replace(/ (PLA|PETG|ASA|TPU)$/, '') + ': ' + e.classList.contains('w')).sort()`), ['in printhead: false', 'marked empty: true', 'recorded as: true'], 'a mismatch is a warning, the tool in the printhead is not'); eq([(await reading(p, 'X')).slice(0, 5), await reading(p, 'Z')], ['Homed', 'Not homed'], 'homed');
  await p.sim('offline'); await p.see('may be out of date'); await p.look('readings-old'); eq(await p.js(`document.querySelectorAll('.see h2 em').length`), 4, 'each part says so'); await p.tap('Back'); await p.see('Printer connection lost'); await p.look('offline'); await p.tap('Last readings'); await p.see('may be out of date'); await p.see('Live', 20000);
});
await test('readings: 4 tools, and what is missing', 'speed=6&tools=4', async (p) => {
  await p.js(`sim.boot=(b=>function(){b.call(this);this.o['gcode_button door']={state:'RELEASED'};this.o.indx_head.heatbreak_fan_rpm=undefined})(sim.boot)`);
  await without(p, { objects: ['indx_filament_sensors', 'fan_generic dock_fan'] }); await p.js(`dockside.s.p.indx_head.heatbreak_fan_rpm=null;dockside.s.p.indx_head.print_fan_rpm=null`); await p.tap('Care'); await p.tap('Readings'); eq([await p.js(`document.querySelectorAll('.dk').length`), await reading(p, 'Docks'), await reading(p, 'Door')], [4, 'Not reported by this printer', 'Open'], 'readings'); await p.see('Not reported'); await p.look('readings-4');
  await p.js(`dockside.s.p.toolhead.homed_axes=null;dockside.set({})`); await p.see('No current reading'); await p.js(`sim.o['gcode_button door'].state='PRESSED'`); await p.see('Closed');
});
await test('readings: from a fault and back', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('lost'); await p.see('fell off the head'); await p.look('fault-readings'); await p.tap('Readings'); await p.see('Printer readings'); await sleep(600); await p.look('readings-fault'); await p.tap('Recover nozzle'); await p.see('fell off the head'); await p.tap('Readings'); await p.tap('Back'); await p.see('fell off the head');
  // another question of the printer does not wait behind it
  await p.tap('Readings'); await p.sim('binfull'); await p.see('fell off the head'); await p.tap('Later'); await p.see('The waste bin is full'); await sleep(550); await p.tap('Later');
  await p.sim('shutdown'); await p.see('Timer too close'); await p.tap('Last readings'); await p.see('Printer stopped'); await p.tap('Back'); await p.tap('Restart firmware'); await p.see('Home', 20000);
});
// (what a printer that looks itself is told beside the command: NEEDS.md, 45 and 47.  The tests of that are in socket.mjs)
const alone = (l) => (AS === 'needs' ? l.filter((x) => !/^_PRINT_CHECK /.test(x)).map((x) => x.replace(/ MAX_BACK=\S+/, '')) : l);
await test('feed by hand: cold, hot, another tool', 'speed=4', async (p) => {
  await ear(p); await p.tap('1 PLA'); await p.see('Pick up this tool first'); await dead(p, 'Manual feed'); await p.tap('Close'); await p.tap('3 Active'); await p.look('tool-feed'); await p.tap('Manual feed'); await p.see('too cold to feed filament'); await dead(p, 'Extrude'); await dead(p, 'Retract'); await p.look('feed-cold');
  await p.tap('Heat to 230 °C'); await p.see('The printhead stays in place'); await p.tap('10 mm'); await p.tap('Extrude'); await p.see('10 mm extruded so far'); await p.tap('2 mm'); await p.tap('Retract'); await p.see('8 mm extruded so far'); await p.look('feed-hot'); eq(alone(await ran(p, '/SCREEN_FEED/')), ['SCREEN_FEED TOOL=3 LENGTH=10', 'SCREEN_FEED TOOL=3 LENGTH=-2'], 'sent');
  // the printer has the last word on what is too cold
  await p.js(`sim.SCREEN_FEED=async()=>{throw new Error('Extrude below minimum temp')}`); await p.tap('Extrude'); await p.see('Extrude below minimum temp'); await p.tap('OK'); await p.see('8 mm extruded');
  // hot enough for Klipper, not for this filament
  await p.js(`delete sim.SCREEN_FEED;sim.o.extruder.target=190`); await p.see('too cold to feed filament', 20000); if (!await p.js('sim.o.extruder.can_extrude')) throw new Error('colder than meant'); await dead(p, 'Extrude');
  await p.js('ran.length=0;sim.hold(1)'); await p.see('The printhead no longer holds T3'); eq(await ran(p, '/FEED|TEMPERATURE/'), [], 'nothing for the other tool');
});
await test('feed and stuck nozzle: a printer without the commands', 'speed=4', async (p) => {
  await without(p, { commands: ['SCREEN_FEED', 'INDX_RELEASE_NOZZLE'] }); await p.tap('3 Active'); await p.tap('Manual feed'); await p.see('doesn’t include SCREEN_FEED'); await dead(p, 'Extrude'); await p.look('feed-none'); await p.tap('Done');
  await p.tap('Care'); await p.tap('Stuck nozzle'); await p.see('This printer doesn’t support'); await dead(p, 'Start'); await p.look('stuck-none');
});
await test('stuck nozzle: the printer asks, a known nozzle and an unknown one', 'speed=4', async (p) => {
  const start = async () => { await p.tap('Care'); await p.tap('Stuck nozzle'); await p.see('ask for confirmation before moving'); };
  await ear(p); await start(); await p.look('stuck'); await p.brush('Start'); await sleep(300); eq(await p.js('!!dockside.s.prompt'), false, 'a short touch'); await p.tap('Start'); await p.see('Dock 3 must be empty'); await sleep(550); await p.look('stuck-ask');
  await p.brush('Release'); await sleep(300); eq(await ran(p, '/_RELEASE_NOZZLE_RUN/'), [], 'a short touch on the answer'); await p.tap('Cancel'); await p.gone('must be empty'); eq(await p.js('sim.o.indx_toolchanger.tool'), 3, 'nothing moved');
  await start(); await p.tap('Start'); await p.see('Dock 3 must be empty'); await sleep(550); await p.tap('Release'); await p.gone('must be empty'); await sleep(1200); eq([await ran(p, '/_RELEASE_NOZZLE_RUN/'), await p.js('sim.o.indx_toolchanger.tool')], [['_RELEASE_NOZZLE_RUN DOCK=3'], -1], 'in its dock');
  // a nozzle that the printer does not know: one button for each dock
  await p.js(`sim.o.indx_head.nozzle_present='present';ran.length=0;sim.script('INDX_RELEASE_NOZZLE')`); await p.see('Which dock did it come from?'); await sleep(550); await p.look('stuck-which'); await p.brush('Dock 5'); await sleep(300); eq(await ran(p, '/_RELEASE_NOZZLE_RUN/'), [], 'a short touch on a dock'); await p.tap('Dock 5'); await p.gone('Which dock'); eq(await ran(p, '/_RELEASE_NOZZLE_RUN/'), ['_RELEASE_NOZZLE_RUN DOCK=5'], 'that dock');
});
const cancel = async (p) => { await p.ready('Cancel print'); await p.tap('Cancel print'); await p.tap('Cancel print'); await p.see('Canceled'); await sleep(900); };
await test('the plate: after a print, before the next', 'speed=3', async (p) => {
  await p.sim('print'); await p.see('Printing'); for (let i = 0; i < 4; i++) { await p.sim('skip'); await sleep(250); } await p.see('Finished'); await p.see('Remove the print from the plate'); await p.see(/Bed temperature is \d+°/); await p.look('plate'); await p.tap('Print again'); await p.see('Is the plate clear?'); await dead(p, 'Start print'); await p.look('plate-file');
  await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(400); eq(await p.js('sim.o.print_stats.state'), 'complete', 'not started'); await p.tap('Plate is clear'); await p.tap('Start print'); await p.see('Preparing'); eq(await p.js('sim.db.plate.clear'), false, 'asked again'); await p.see('Printing', 60000);
  await cancel(p); await p.see('Remove the print from the plate'); await p.see(/Bed temperature is \d+°/); await p.tap('Plate is clear'); await p.see('The plate is clear'); await p.look('plate-clear'); await p.tap('Close'); await p.see('Print a file'); await p.tap('Print a file'); await p.tap('cable_clip_4x'); await p.find('Start print'); await p.tap('Back'); await p.tap('Home');
  // closed without saying so, and after a stop: it is still asked
  await p.sim('print'); await p.see('Printing'); await p.sim('shutdown'); await p.see('Timer too close'); await p.tap('Restart firmware'); await p.see('Ready', 20000); await p.tap('Files'); await p.press('m600_test, 9 min'); await p.see('Is the plate clear?'); await p.tap('Open'); await dead(p, 'Start print'); await p.tap('Plate is clear'); await p.find('Start print');
});
await test('the plate: a delayed print waits for it', 'speed=3', async (p) => {
  const set = () => p.js(`sim.o['gcode_macro PRINT_AFTER'].file`);
  await ear(p); await p.tap('Files'); await p.tap('m600_test, 9 min'); await p.tap('Start later'); await p.tap('4 h'); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); eq(await set(), 'm600_test.gcode', 'while it prints'); await cancel(p);
  eq(await set(), '', 'taken back'); await p.see(/m600_test\s+due \d/); await p.look('plate-waits'); await p.tap('Close'); await p.see('needs a clear plate'); await p.see('Preheat'); await p.look('plate-waits-home'); await p.tap('Files'); await p.press('cable_clip_4x'); await p.see('Is the plate clear?'); await p.tap('Close'); await p.tap('Home');
  await p.tap('Plate is clear'); await p.see(/m600_test\s+is scheduled/); eq(await set(), 'm600_test.gcode', 'set again'); const min = +/MINUTES=(\d+)/.exec((await ran(p, '/PRINT_AFTER FILE/')).at(-1))[1]; if (min < 235 || min > 240) throw new Error('starts in ' + min);
  // its time went by while the plate was full: nothing starts by itself
  await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); await p.js('sim.db.plate={...sim.db.plate,wait:{...sim.db.plate.wait,at:Date.now()-1000}};dockside.s.plate.wait.at=sim.db.plate.wait.at;ran.length=0;dockside.set({})'); await sleep(400); await p.tap('Plate is clear'); await p.see('Start print'); eq(await ran(p, '/PRINT_AFTER|SDCARD/'), [], 'sent'); eq(await p.js('dockside.ui.file'), 'm600_test.gcode', 'its page');
  // and one that nobody wants any more
  await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.tap('Close'); await p.see('Preheat'); await p.tap('Cancel'); await p.gone('needs a clear plate'); eq(await p.js('sim.db.plate.wait'), null, 'forgotten');
});
await test('the plate: the printer asks by itself', 'speed=3', async (p) => {
  await ear(p); await p.js(`sim.script('PRINT_AFTER FILE="m600_test.gcode" HOURS=1\\n_PRINT_AFTER_START')`); await p.see('m600_test.gcode is due to start'); await sleep(550); await p.look('plate-asks');
  await p.brush('Start print'); await sleep(300); eq(await ran(p, '/_PRINT_AFTER_CLEAR/'), [], 'a short touch'); await p.tap('Cancel print'); await p.gone('is due to start'); eq(await p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), '', 'dropped');
  await p.js(`sim.script('PRINT_AFTER FILE="m600_test.gcode" HOURS=1\\n_PRINT_AFTER_START')`); await p.see('m600_test.gcode is due to start'); await sleep(550); await p.tap('Start print'); await p.see('Preparing'); await p.see('Printing', 60000); await cancel(p);
  // nobody has said here that the plate is clear: the screen holds it back, and the question goes
  await p.js(`sim.script('PRINT_AFTER FILE="cable_clip_4x.gcode" HOURS=1\\n_PRINT_AFTER_START')`); await p.see(/cable_clip_4x\s+needs a clear plate/); await p.gone('is due to start'); eq(await p.js(`[sim.o['gcode_macro PRINT_AFTER'].asking,dockside.s.prompt]`), [false, null], 'one question, not two');
});
await test('stock: too little, a backup, other tools, not known', 'speed=4', async (p) => {
  await p.tap('Files'); await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.see('6 g left'); await p.find('Print anyway'); await p.look('stock-short'); await p.tap('Start later'); await p.see('T0 has 6 g left and needs 9.2 g'); await p.look('stock-later'); await p.tap('Back');
  await p.tap('0 PLA'); await p.look('stock-sheet'); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('then T2, 365 g'); await p.gone('too little'); await p.find('Start print'); await p.look('stock-backup');
  await p.js('dockside.s.spools[2].left=3;dockside.set({})'); await p.see('T0 has too little filament'); await p.js('dockside.s.spools[2].left=null;dockside.set({})'); await p.gone('too little');   // 6 + 3 are not enough; nobody knows is no shortage
  await p.tap('Reset to sliced settings'); await p.see('too little'); await p.tap('0 PLA'); await p.tap('1 PLA'); await p.tap('Done'); await p.see('812 g left'); await p.gone('too little'); await p.find('Start print'); await p.tap('Back');
  await p.tap('cable_clip_petg'); await p.tap('Match tools'); await p.see('Amount unknown'); await p.gone('too little'); await p.look('stock-unknown'); await p.js('for(const x of dockside.s.spools)if(x)delete x.left;dockside.set({})'); await sleep(200); eq(await p.js(`document.querySelectorAll('.mrow').length===document.querySelector('.needs').innerText.split('Amount unknown').length-1`), true, 'nothing is known');
});
await test("the display's own light", 'speed=4&light=1', async (p) => {
  await p.js(`window.lit=[];window.fetch=async(u,o)=>{if(u!=='/light'||o.method!=='PUT')throw new Error(u);lit.push(JSON.parse(o.body).level);return{ok:true,json:async()=>({light:true})}}`);
  const is = async (l, what) => { const end = Date.now() + 4000; while ((await p.js('lit.at(-1)')) !== l) { if (Date.now() > end) throw new Error(`${what}: ${await p.js('lit.at(-1)')}, not ${l}`); await sleep(50); } };
  await p.tap('Settings'); await p.see('Brightness'); eq(await p.js(`document.querySelectorAll('.shade').length`), 0, 'black layers');
  await p.js('dockside.acts["slide-bright"](40)'); await is(40, 'less bright');
  await p.tap('Sleep now'); await is(0, 'dark'); await p.touch(640, 360); await is(40, 'awake again');
  await p.sim('print'); await sleep(1500); await p.js('dockside.acts.dark()'); await is(20, 'the progress of a print'); await p.touch(640, 360); await is(40, 'awake in a print');
  const n = await p.js('lit.length'); await sleep(21000); if (await p.js('lit.length') <= n) throw new Error('not told that the page is alive');
});
// --- what a review found: issues 25 to 34 --------------------------------
const EVIL = `"><img src=x onerror="window.hit=true">`;
const clean = async (p, what) => { await sleep(150); eq([await p.js('!!window.hit'), await p.js(`document.querySelectorAll('#screen img[src=x]').length`)], [false, 0], what); };
await test('names from the printer stay text', 'speed=4', async (p) => {
  const E = JSON.stringify(EVIL);
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.files.list')return[{path:${E}+'/nested/part.gcode',modified:9e9,size:1},...await a(m,q)];if(m==='server.files.metadata'&&q.filename.includes('nested'))return{estimated_time:60,filament_type:[${E}],filament_colors:[${E}],referenced_tools:[0],thumbnails:[]};return a(m,q)};sim.notify('notify_filelist_changed',{})})()`);
  await p.tap('Files'); await p.see('part'); await clean(p, 'the newest'); await p.tap('A–Z'); await p.see('onerror'); await clean(p, 'the folders');
  await p.js(`document.querySelector('.f.dir[data-arg*=onerror]').click()`); await p.see('1 file'); await clean(p, 'the folder'); await p.js(`document.querySelector('.f.dir').click()`); await p.see('part'); await clean(p, 'the folder in it');
  eq(await p.js(`document.querySelector('.back').dataset.arg`), EVIL, 'the way back'); await p.js(`document.querySelector('.f[data-arg*=part]').click()`); await p.see(')'); await clean(p, 'the file'); await p.tap('Delete'); await p.see('permanently deletes'); await clean(p, 'the question'); await p.tap('Keep file'); await p.tap('Back'); await p.tap('Back'); await p.see('1 file'); await clean(p, 'back');
  await p.js(`(()=>{const x=${E};dockside.s.spools=dockside.s.spools.map(()=>({type:x,name:x,vendor:x,color:x}));sim.o.display_status.message=x;sim.o.filaments.loaded=sim.o.filaments.loaded.map(()=>x);sim.jobs[0].filename=x;dockside.s.sys={hostname:x,klipper:x,moonraker:x};dockside.acts.go('home')})()`);
  for (const v of ['home', 'files', 'control', 'care', 'settings']) { await p.js(`dockside.acts.go('${v}')`); await clean(p, v); }
  await p.js(`dockside.acts.go('home');dockside.acts.tool(3)`); await clean(p, 'a tool'); await p.js(`dockside.acts.sheet('about')`); await clean(p, 'about'); await p.js(`dockside.acts.sheet('');sim.respond('!! '+${E})`); await p.see('Printer rejected the command'); await clean(p, 'an error'); await p.tap('OK');
  await p.js(`sim.prompt(${E},[${E}],[${E}+'|X|primary'],[${E}+'|Y'])`); await p.see('onerror'); await clean(p, 'a question');
});
await test('a question that was open when a print began', 'speed=4', async (p) => {
  await p.js(`window.calls=[];(()=>{const c=sim.call.bind(sim);sim.call=(m,q)=>{calls.push(q?.script||m);return c(m,q)}})()`); const sent = () => p.js(`calls.filter(c=>/machine|restart|SAVE_CONFIG|HEATERS|delete|print\\.cancel/i.test(c))`);
  const stop = async () => { await p.js(`sim.script('CANCEL_PRINT')`); await sleep(700); await p.js(`dockside.acts.closejob()`); await sleep(400); };
  for (const [go, yes] of [['power("off")', 'Shut down Pi'], ['power("reboot")', 'Restart Pi'], ['power("klipper")', 'Restart Klipper'], ['calsave()', 'Save'], ['del("benchy4_224.gcode")', 'Delete']]) {
    await p.js(`dockside.acts.go('settings');dockside.acts.${go}`); await p.find(yes); await p.sim('print'); await p.see('A new print has started'); if (go === 'power("off")') await p.look('asked-before');
    await p.js(`dockside.acts.yes()`); await sleep(200); eq(await sent(), [], yes); await p.tap('Close'); await stop();
  }
  // pressed in the same moment as the print begins, before anything is drawn
  await p.js(`dockside.acts.go('settings');dockside.acts.power('reboot')`); await p.find('Restart Pi'); await p.js(`dockside.s.p.print_stats={...dockside.s.p.print_stats,state:'printing'};dockside.acts.yes()`); await sleep(200); eq(await sent(), [], 'at once'); await p.js(`dockside.acts.sheet('');dockside.s.p.print_stats={...dockside.s.p.print_stats,state:'standby'}`);
  // while the heaters go off, and before the status has said anything
  const late = (when) => p.js(`(()=>{const a=sim.answer.bind(sim);let n=0;sim.answer=async(m,q)=>m==='printer.objects.query'&&q.objects.print_stats&&++n>=${when}?{status:{print_stats:{state:'printing'}}}:a(m,q);window.back=()=>{sim.answer=a}})()`);
  const heat = async () => { const l = await sent(); await p.js('calls.length=0;back()'); return l; };
  await late(2); await p.js(`dockside.acts.power('off')`); await p.tap('Shut down Pi'); await p.see('Print in progress. Restart or shutdown canceled'); eq(await heat(), [], 'right before the heaters: it keeps its heat');
  await late(3); await p.js(`dockside.acts.power('off')`); await p.tap('Shut down Pi'); await p.see('after the heaters turned off'); await p.look('stays-on'); eq(await heat(), ['_SCREEN_CHECK\nTURN_OFF_HEATERS'], 'between the heaters and the end'); await p.see('Sleep now');
  for (const [go, yes, says] of [['power("off")', 'Shut down Pi', 'Restart or shutdown canceled'], ['power("klipper")', 'Restart Klipper', 'Restart or shutdown canceled'], ['calsave()', 'Save', 'Save after the print ends']]) { await p.gone('A print '); await late(1); await p.js(`dockside.acts.${go}`); await p.tap(yes); await p.see(says); eq(await heat(), [], yes + ', asked again'); }
  // the other way round: the print that it was about is over
  await p.js(`dockside.acts.go('home')`); await p.sim('print'); await p.see('Printing'); await p.js('dockside.acts.cancel()'); await p.see('Cancel this print?'); await p.js(`sim.script('CANCEL_PRINT')`); await p.see('That print has ended'); await p.js('dockside.acts.yes()'); await sleep(200); eq(await sent(), [], 'cancel'); await p.tap('Close');
  // and one that is still good
  await p.js(`dockside.acts.closejob()`); await sleep(400); await p.js(`dockside.acts.go('settings');dockside.acts.power('klipper')`); await p.tap('Restart Klipper'); await sleep(200); eq(await sent(), ['printer.firmware_restart'], 'the answer counts');
});
await test('a cold pull that another screen ends', 'speed=8', async (p) => {
  await p.js(`sim.script('COLD_PULL TOOL=6')`); await p.see('Have light-colored PLA ready'); await p.js(`sim.script('_COLD_PULL_ABORT')`); await p.see('Ready');
  await p.js(`sim.cp(6,'none');sim.prompt('Cold pull complete',['Inspect the tip'],['Finish|_COLD_PULL_FINISH|primary'])`); await p.see('Inspect the tip'); await p.js(`sim.script('_COLD_PULL_FINISH')`); await p.see('Waste bin'); eq(await p.js('dockside.ui.flow'), null, 'over'); await p.tap('Home'); await p.see('Ready');
  // one that goes on is not over
  await p.js(`sim.speed=2;sim.script('COLD_PULL TOOL=6')`); await p.see('Have light-colored PLA ready'); await p.js(`void sim.script('_COLD_PULL_PICK')`); await p.see('can’t be paused'); await sleep(900); await p.see('Cold pull'); await p.see('Remove the PTFE tube'); await p.js(`sim.script('_COLD_PULL_ABORT')`); await p.see('Ready');
});
await test('a cold pull whose question is gone can be ended', 'speed=6', async (p) => {
  await ear(p); const step = () => p.js(`sim.o['gcode_macro COLD_PULL'].step`), put = () => p.js(`sim.respond('// action:prompt_end')`);
  // led from this screen, and the question put away in another interface
  await p.js(`dockside.acts.coldrun(1)`); await p.see('Unload the tool'); await sleep(550); await p.tap('Continue'); await p.see('Press down the blue fitting', 40000); await sleep(300); await put(); await p.see('The cold pull of T1 isn’t finished', 9000); eq(await p.js('dockside.ui.flow'), null, 'nothing waits here'); await p.look('cold-gone'); await p.tap('Back');
  await p.see('T1 isn’t finished'); await p.look('cold-gone-care'); await p.tap('Home'); await p.see('The cold pull of T1 isn’t finished'); await p.look('cold-gone-home'); await p.js('ran.length=0'); await p.tap('End cold pull'); await p.see('turns off the nozzle heater'); await p.tap('End cold pull'); await p.see('Cold pull ended');
  eq([await step(), await ran(p, '/COLD/'), await p.js('sim.o.extruder.target')], ['none', ['_COLD_PULL_ABORT PULL=1'], 0], 'ended, that one'); await p.gone('isn’t finished');
  // a step that was begun elsewhere and runs has its question at its end: nothing is offered meanwhile
  await p.js(`sim.speed=2;sim.script('COLD_PULL TOOL=2')`); await p.see('Unload the tool'); await p.js(`(()=>{const w=sim._COLD_PULL_PICK;sim._COLD_PULL_PICK=async function(...a){this.end();await new Promise(r=>setTimeout(r,5000));return w.apply(this,a)};void sim.script('_COLD_PULL_PICK PULL=2')})()`); await sleep(4500); eq(await p.js(`/isn’t finished|End cold pull/.test(document.getElementById('screen').innerText)`), false, 'it runs'); await p.see('Press down the blue fitting', 20000); await sleep(550); await p.tap('Abort'); await p.see('Ready');
  // a printer that does not count them
  await p.js(`sim.script('COLD_PULL TOOL=2');delete dockside.s.p['gcode_macro COLD_PULL'].pull;ran.length=0`); await p.see('Unload the tool'); await p.js(`delete dockside.s.p['gcode_macro COLD_PULL'].pull`); await put(); await p.see('End cold pull', 9000); await p.js(`delete dockside.s.p['gcode_macro COLD_PULL'].pull`); await p.tap('End cold pull'); await p.see('Cold pull ended'); eq(await ran(p, '/ABORT/'), ['_COLD_PULL_ABORT'], 'without a number');
});
await test('a question of something else while a step is open', 'speed=6', async (p) => {
  const other = (t = 'Something else') => p.js(`sim.prompt(${JSON.stringify(t)},['Look at it.'],['Seen|_AUTOLOAD_DISMISS|primary'])`);
  // over the page of a load that is done
  await p.js(`sim.o.filaments.loaded=sim.o.filaments.loaded.map((x,i)=>i>5?'---':x);sim.o.indx_filament_sensors.filament_detected[7]=false`); await p.see('Tap to load'); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(900);
  // ... and one before that: the load still waits when it is answered
  await other(); await p.see('Look at it.'); await sleep(550); await p.look('covered'); await p.tap('Seen'); await p.gone('Look at it.'); await p.see('Push the filament'); await p.tap('Continue'); await p.see('can’t be paused'); await other('While it works'); await p.see('While it works'); await p.tap('Seen'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded');
  await p.js(`sim.prompt('Filament in tool 7',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=7 FILAMENT=PLA|primary'])`); await p.see('Choose the material:'); await p.tap('Not now'); await p.gone('Choose the material:'); await p.see('Tool 6 is loaded');
  await p.js(`sim.o.indx_filament_sensors.filament_detected[7]=true;sim.prompt('Filament in tool 7',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=7 FILAMENT=PLA|primary'])`); await p.see('Choose the material:'); await p.tap('PLA'); await p.see('Which filament is in tool 7?'); await p.tap('Any PLA'); await p.tap('Load tool 7'); await p.see('into tool 7'); await sleep(900); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 7 is loaded'); eq(await p.js('[dockside.s.spools[6].name,dockside.s.spools[7].name]'), ['Teal', 'No color set'], 'the colour of the one before'); await p.tap('Done');
  // a question that is open when the work ends does not keep the page
  await p.tap('0 PLA'); await p.tap('Purge'); await p.tap('Purge tool 0'); await p.see('can’t be paused'); await other('At the end'); await p.see('At the end'); await p.js('sim.mutex'); await sleep(300); await p.tap('Seen'); await p.gone('At the end'); await p.gone('can’t be paused');
});
await test('match for me finds the way that fits all', 'tools=4', async (p) => {
  const match = (have, want, noz = []) => p.js(`(()=>{const {s,acts,ui,set}=dockside,n=${JSON.stringify(noz)};s.p.filaments={...s.p.filaments,loaded:${JSON.stringify(have)}};s.p.indx_nozzles={...s.p.indx_nozzles,nozzles:${JSON.stringify(have)}.map((_,i)=>({diameter:n[i]||.4}))};s.spools=[];s.files=[{path:'m.gcode',modified:1,meta:{nozzle_diameter:[.4],uses:${JSON.stringify(want)}.map((type,tool)=>({tool,type,color:null,weight:1})).filter(u=>u.type!==null)}}];acts.mapauto('m.gcode');const to=ui.map.to;set({map:null});return to})()`);
  eq(await match(['ASA', 'PETG', 'PLA', 'PLA'], ['PLA', 'PLA', 'PETG', 'ASA']), [2, 3, 1, 0], 'the one of the issue'); eq(await match(['ASA', 'PLA', 'PETG', 'PC'], ['PLA', 'PETG', 'PC', 'ASA']), [1, 2, 3, 0], 'a ring of four');
  eq(await match(['PLA', 'PETG', 'PLA', 'ASA'], ['', 'PLA', null, null], [.4, .4, .6, .4]), [1, 0, 2, 3], 'the only one that fits another'); eq(await match(['PLA', 'PETG', 'PLA', 'ASA'], ['PLA', 'PETG', 'PLA', 'ASA']), [0, 1, 2, 3], 'what fits stays'); eq((await match(['PLA', 'PETG', 'ASA', 'ASA'], ['PETG', 'PC', 'PLA', null])).slice(0, 3), [1, 3, 0].map((x, i) => i === 1 ? 2 : x), 'as many as can be');
  eq([...await match(['PLA', 'PLA', 'PLA', 'ASA'], ['ASA', 'PC', 'PC', 'PLA'])].sort(), [0, 1, 2, 3], 'every tool once');
});
await test('a start that fails leaves no tools swapped', 'speed=6&keep=0', async (p) => {
  await ear(p); const map = () => p.js('[sim.o.indx_tool_mapping.enabled,sim.o.indx_tool_mapping.gcode_to_tool[0]]');
  await p.js(`(()=>{window.fail=true;const f=sim.SDCARD_PRINT_FILE;sim.SDCARD_PRINT_FILE=async function(a){if(fail){fail=false;throw new Error('File not found')}return f.call(sim,a)}})()`);
  await p.tap('Files'); await p.tap('cable_clip_petg'); await p.tap('Match tools'); await p.tap('Start print').catch(() => p.tap('Print anyway')); await p.see('File not found'); await sleep(300); eq(await map(), [false, 0], 'after the failed start'); eq((await ran(p, '/M863 E1/')).length, 1, 'it was set'); await p.tap('OK');
  // set by another screen: before a delayed print is sent, right before its time, and when the plate is said to be clear
  const set = () => p.js(`sim.script('M863 M P4 L0\\nM863 M P0 L4\\nM863 E1')`);
  await set(); await sleep(400); await p.tap('Files'); await p.tap('m600_test, 9 min'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); eq(await map(), [false, 0], 'when it is set');
  await set(); await sleep(600); eq(await map(), [true, 4], 'left alone before its time'); await p.js(LATER(3580)); await sleep(400); eq(await map(), [false, 0], 'right before its time'); await p.js(LATER(0));
  await p.js(`dockside.s.plate.due.at=Date.now()+9e5`); await set(); await p.js(`sim.script('_PRINT_AFTER_START')`); await p.see('is due to start'); await p.tap('Start print'); await p.see('Preparing'); eq(await map(), [false, 0], 'when it starts'); await p.see('Printing', 60000); eq(await p.js('sim.job.used[0]'), 0, 'the tool that prints');
  eq(await ran(p, '/INDX_TOOL_MAPPING/'), [], 'a printer from before is not asked to note anything');
});
// --- 69, 70, 71: what the screen says without knowing it ------------------
// (the simulated printer stands still, and the screen is told what it has to show)
const still = (p) => p.js(`sim.publish=()=>{};sim.tick=()=>{}`), told = async (p, js) => { await p.js(`(()=>{const s=dockside.s;${js};dockside.set({})})()`); await sleep(350); };
await test('71: the time left of a print that overruns the slicer', 'speed=1', async (p) => {
  const dd = () => p.js(`[...document.querySelectorAll('.prog dl dd')].slice(0,2).map(d=>d.innerText.trim())`), job = (est, run, prog, state = 'printing') => told(p, `s.files.find(f=>f.path===s.p.print_stats.filename).meta.estimated_time=${est};Object.assign(s.p.print_stats,{print_duration:${run},state:'${state}'});s.p.virtual_sdcard.progress=${prog}`);
  await p.sim('print'); await p.see('Printing'); await still(p);
  await job(3600, 600, .2); eq((await dd())[0], '50 min', 'by the slicer'); if (/about|--/.test((await dd())[1])) throw new Error('done at: ' + (await dd())[1]);
  // twice the slicer's time has run, and the file is at 40%
  await job(3600, 7200, .4); let [left, at] = await dd(); eq(left, 'about 3 h 0 min', 'overrun'); if (!/^about \d/.test(at)) throw new Error('done at: ' + at); await p.look('print-overrun');
  await job(3600, 3590, .4); eq((await dd())[0], 'about 1 h 30 min', 'seconds before the slicer\'s time is over');
  await job(3600, 3700, .99); eq(await dd(), ['Less than 1 min', '--'], 'overrun at the very end');
  await job(0, 600, .5); eq((await dd())[0], 'about 10 min', 'no time from the slicer'); await job(0, 30, .01); eq(await dd(), ['--', '--'], 'too early to say');
  await job(3600, 600, .2, 'paused'); eq(await dd(), ['50 min', '--'], 'paused: no end that anybody knows');
});
await test('70: a summary is good only when every reading says so', 'speed=4', async (p) => {
  const card = () => p.js(`[...document.querySelectorAll('.cal')].find(b=>b.innerText.includes('Filament sensors')).innerText.replace(/\\s+/g,' ')`), sensors = (v) => told(p, `s.p.indx_filament_sensors.sensors=${v}`);
  await p.tap('Care'); await p.tap('Calibration'); if (!/All sensors calibrated/.test(await card())) throw new Error(await card()); await still(p);
  await sensors(`Array(8).fill('disconnected')`); if (!/8 disconnected/.test(await card()) || /All sensors calibrated/.test(await card())) throw new Error('no sensors: ' + await card());
  await sensors(`['has_filament','no_filament','not_calibrated','disconnected','has_filament']`); if (!/1 uncalibrated, 1 disconnected, 3 without readings/.test(await card())) throw new Error('a part of them: ' + await card()); await p.look('cal-sensors-partly');
  await sensors('undefined'); if (!/No current reading/.test(await card())) throw new Error('no list: ' + await card());
  await sensors(`['has_filament','no_filament','no_filament','has_filament','no_filament','has_filament','has_filament','no_filament']`); if (!/All sensors calibrated/.test(await card())) throw new Error('all of them: ' + await card());
  // the fan of the head, on the sheet of the tool changer
  const fan = async (v) => { await told(p, `s.p.indx_head.heatbreak_fan_ok=${v};dockside.acts.sheet('changer')`); return p.js(`[...document.querySelectorAll('.dlg .facts div')].find(d=>d.innerText.includes('Heat break fan')).querySelector('dd').innerText`); };
  eq([await fan('true'), await fan('undefined'), await fan('false')], ['OK', 'No reading', 'Fan fault'], 'the fan');
  await told(p, `delete s.p.indx_head.latched_faults;s.p.indx_toolchanger.stats={}`); eq(await p.js(`[...document.querySelectorAll('.dlg .facts dd')].map(d=>d.innerText).filter(t=>t==='None'||t==='0')`), [], 'nothing that was not said'); await p.look('changer-unknown');
});
// --- 67: the materials are those that the printer reports ---------------------
await test('67: every material of the printer can be loaded', 'speed=6', async (p) => {
  const chips = () => p.js(`[...document.querySelectorAll('.types .chip')].map(b=>b.innerText)`);
  await ear(p); await p.tap('6 Empty'); await p.tap('Load'); eq(await chips(), ['PLA', 'PETG', 'ASA', 'ABS', 'TPU', 'PC', 'PA', 'HIPS', 'PP', 'PVB'], 'all of them, the usual ones first, one button for a material with several names'); await p.look('materials');
  await p.tap('HIPS'); await p.tap('Any HIPS'); await p.see('Insert the HIPS'); await p.tap('Load tool 6'); await p.see('Push the filament'); eq(await ran(p, '/LOAD_FILAMENT/'), ['LOAD_FILAMENT TOOL=6 FILAMENT=HIPS'], 'under its name');
});
await test('67: a printer with its own materials, and without PLA', 'speed=6', async (p) => {
  const chips = () => p.js(`[...document.querySelectorAll('.types .chip')].map(b=>[b.innerText,b.classList.contains('on')])`);
  await ear(p); await told(p, `s.p.filaments={...s.p.filaments,available:['FLEX','PETG','PETG-CF']}`); await p.tap('6 Empty'); await p.tap('Load'); eq(await chips(), [['PETG', true], ['FLEX', false], ['PETG-CF', false]], 'what there is, and one of them chosen');
  // its name for TPU is FLEX: the spools of TPU are those, and FLEX is what the printer is told
  await p.tap('FLEX'); await p.see('Any FLEX'); const tpu = await p.js(`(async()=>{const {LIBRARY}=await import('./library.js');return LIBRARY.find(x=>x.type==='TPU').name})()`); await p.tap(tpu); await p.tap('Load tool 6'); await p.see('Push the filament'); eq(await ran(p, '/LOAD_FILAMENT/'), ['LOAD_FILAMENT TOOL=6 FILAMENT=FLEX'], 'the name that the printer said');
});
await test('67: many materials', 'speed=6', async (p) => {
  await told(p, `s.p.filaments={...s.p.filaments,available:[...s.p.filaments.available,'PETG-CF','PLA-CF','PA-CF','PA11','PCTG','PEKK','PPS','ASA-GF']}`); await p.tap('6 Empty'); await p.tap('Load'); await p.see('PEKK'); await p.look('materials-many');
  await p.tap('PEKK'); await p.tap('Any PEKK'); await p.see('Insert the PEKK'); await p.tap('Back'); await p.tap('Back'); await p.tap('Preheat'); await p.see('PEKK'); await p.look('preheat-many');
});
// --- 68: preheat with the temperatures that the printer has -------------------
await test('68: preheat takes the printer\'s temperatures', 'speed=6', async (p) => {
  const goal = () => p.js(`[...document.querySelectorAll('.goal b')].map(b=>b.innerText)`), head = () => p.js(`document.querySelector('.dlg h2 em')?.innerText||''`), heat = () => p.js('[sim.o.heater_bed.target,sim.o.extruder.target]');
  await ear(p); await p.tap('Preheat'); await p.ready('Heat bed and T3'); eq([await goal(), await head()], [['85°', '230°'], 'PETG printer preset'], 'its own PETG');
  // changed in the configuration of the printer
  await p.tap('Back'); await p.js(`sim.profiles.PETG=[260,90]`); await p.tap('Preheat'); await p.see('260°'); eq([await goal(), await head()], [['90°', '260°'], 'PETG printer preset, from the printer configuration'], 'a changed one'); await p.look('preheat-own');
  await p.tap('Heat bed and T3'); await p.see('to 260°'); eq(await heat(), [90, 260], 'heated to them'); await p.tap('Cool down'); await p.gone('to 260°');
  // a material of its own, and one that takes the temperatures of another
  await p.js(`sim.profiles['PETG-CF']=[265,95];sim.o.filaments.loaded[4]='PETG-CF';sim.o.filaments.loaded[0]='PLA-CF'`); await sleep(400); await p.tap('Preheat'); await p.tap('T4 PETG-CF'); await p.see('265°'); eq([await goal(), await head()], [['95°', '265°'], 'PETG-CF printer preset, from the printer configuration'], 'its own material');
  await p.tap('T0 PLA-CF'); await p.see('215°'); eq([await goal(), await head()], [['60°', '215°'], `PLA-CF uses the printer’s PLA preset`], 'from the one it begins with');
  // ... which is one of the printer's built-in ones only: not the PETG-CF of its configuration, and not a material of that alone
  await p.js(`sim.profiles.MYMAT=[250,70];sim.o.filaments.loaded[2]='PETG-CF2';sim.o.filaments.loaded[7]='MYMAT-X'`); await sleep(400); await p.tap('Back'); await p.tap('Preheat'); await p.tap('T2 PETG-CF2'); await p.see('260°'); eq([await goal(), await head(), await p.js('sim.temps("PETG-CF2")')], [['90°', '260°'], `PETG-CF2 uses the printer’s PETG preset, from the printer configuration`, [260, 90]], 'the built-in one, as the printer has it');
  await p.tap('T7 MYMAT-X'); await p.see('No preset for MYMAT-X'); eq(await p.js('sim.temps("MYMAT-X")'), null, 'as the printer'); await dead(p, 'Heat bed'); await p.tap('T4 PETG-CF');
  // a tool in its dock is picked up first, and gets its own
  await p.tap('T4 PETG-CF'); await p.see('The printer will pick up T4 first'); await p.js('ran.length=0'); await p.tap('Heat bed and T4'); await p.see('Nozzle T4'); eq(await ran(p, '/SCREEN_PICK|M140|SET_INDX_TOOL_TEMPERATURE/'), ['SCREEN_PICK TOOL=4', 'M140 S95', 'SET_INDX_TOOL_TEMPERATURE TOOL=4 TARGET=265'], 'sent'); await p.tap('Cool down');
  // one that the printer has no temperatures for: nothing is taken in their place
  await p.js(`sim.o.filaments.loaded[1]='XYZ'`); await sleep(400); await p.tap('Preheat'); await p.tap('T1 XYZ'); await p.see('No preset for XYZ'); await dead(p, 'Heat bed'); await p.look('preheat-none'); await p.tap('Set bed temperature'); await p.see('Heat to'); await p.tap('Back');
  // and when the printer does not say them
  await p.js(`(()=>{const c=sim.call.bind(sim);window.nolist=true;sim.call=(m,q)=>q?.script==='LIST_FILAMENTS'&&window.nolist?Promise.reject(new Error('Timeout')):c(m,q)})()`); await p.tap('Preheat'); await p.see('Couldn’t retrieve temperature presets (Timeout)'); await dead(p, 'Heat bed'); await p.look('preheat-unread'); await p.js(`window.nolist=false`); await p.tap('Try again'); await p.ready('Heat bed and T4'); eq((await goal()).length, 2, 'read again');
});
// --- 79: a hardened nozzle -----------------------------------------------------
await test('79: whether a nozzle is hardened is shown, and can be said', 'speed=6', async (p) => {
  const noz = (n) => p.js(`(()=>{const z=sim.o.indx_nozzles.nozzles[${n}];return [z.diameter,z.high_flow,z.hardened,sim.o.indx_nozzles.stale_offsets[${n}]]})()`);
  await ear(p); await p.tap('2 PLA'); await p.see('0.4 mm HF'); await p.tap('Nozzle 0.4'); await p.see('Current nozzle is 0.4 mm HF, not hardened'); await dead(p, 'No changes'); await p.tap('Hardened'); await p.look('nozzle-hardened'); await p.tap('Set 0.4 HF, hardened');
  await p.see('0.4 mm HF, hardened'); eq([await ran(p, '/SET_NOZZLE/'), await noz(2)], [['SET_NOZZLE TOOL=2 HARDENED=1'], [.4, true, true, true]], 'only what was changed is told, and the rest stays');
  // another size: it stays hardened, in the printer and in the simulated one
  await p.js('ran.length=0'); await p.tap('Nozzle 0.4'); await p.see('Current nozzle is 0.4 mm HF, hardened'); await p.tap('0.8'); await p.tap('Set 0.8, hardened'); await p.see('0.8 mm, hardened'); eq([await ran(p, '/SET_NOZZLE/'), await noz(2)], [['SET_NOZZLE TOOL=2 DIAMETER=0.8 HIGH_FLOW=0'], [.8, false, true, true]], 'the size alone');
  // and back to brass, with another size at once
  await p.js('ran.length=0'); await p.tap('Nozzle 0.8'); await p.tap('Not hardened'); await p.tap('0.4 HF'); await p.tap('Set 0.4 HF'); await p.see('0.4 mm HF'); await p.gone(', hardened'); eq([await ran(p, '/SET_NOZZLE/'), await noz(2)], [['SET_NOZZLE TOOL=2 DIAMETER=0.4 HIGH_FLOW=1 HARDENED=0'], [.4, true, false, true]], 'all of it at once');
  // a load that names another nozzle says nothing of that: it stays as it was
  await p.js(`sim.o.indx_nozzles.nozzles[6].hardened=true`); await p.tap('Close'); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Any PLA'); await p.tap('0.6 HF'); await p.tap('Load tool 6'); await p.see('Push the filament'); eq((await noz(6)).slice(0, 3), [.6, true, true], 'after a load');
});
await test('69: the spool that was named, when the last line of the change comes late', 'speed=4', async (p) => {
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'), type = await p.js(`sim.o.filaments.loaded[${n}]`), was = await p.js(`sim.spoolsKept[${n}].name`);
  const other = await p.js(`(async()=>{const {LIBRARY}=await import('./library.js');return LIBRARY.find(x=>x.type==='${type}'&&x.name!==${JSON.stringify(was)}).name})()`);
  // the status says that the change is over, the page of its steps is put away, and only then the line comes
  await p.js(`(()=>{const r=sim.respond.bind(sim);sim.respond=(t)=>{if(/Filament change of tool/.test(t))setTimeout(()=>r(t),1200);else r(t)}})();sim.script('M600').catch(()=>{})`);
  await p.see('55 mm back'); await p.tap('Which spool are you loading?'); await p.tap(other); await p.see('New spool'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Is only the new color'); await sleep(550); await p.tap('Resume print'); await p.see('Printing'); await sleep(500);
  eq(await p.js('dockside.ui.flow'), null, 'the page is put away before the line'); await sleep(1500); eq(await p.js(`sim.spoolsKept[${n}]?.name`), other, 'the spool that was named');
});
// --- your own filaments: a list, an edit screen, a keyboard, colours --------------
const type = async (p, text) => { for (const c of text) { if (c === ' ') await p.tap('Space'); else { const lower = c.toLowerCase(), want = c !== lower, is = await p.js(`!!dockside.ui.keys.shift`); if (/[a-z]/i.test(c) && want && !is) await p.tap('Shift'); if (!/[a-z]/i.test(c) && await p.js(`dockside.ui.keys.layer`) === 'abc') await p.tap('123'); if (/[a-z]/i.test(c) && await p.js(`dockside.ui.keys.layer`) === 'num') await p.tap('abc'); const b = await p.js(`(()=>{const b=[...document.querySelectorAll('.key[data-act="key"]')].find(b=>b.dataset.arg===${JSON.stringify(lower)}),r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); await p.touch(b.x, b.y); } } };
await test('editor: a filament of your own, typed on the screen', 'speed=6', async (p) => {
  const own = () => p.js('Object.entries(sim.db.filaments||{}).map(([id,x])=>({...x,id}))');
  await p.tap('Settings'); await p.tap('Filaments'); await p.see('0 saved'); await p.look('fils-list'); await p.tap('Add filament'); await p.see('New filament'); await dead(p, 'Add'); await p.look('fils-new');
  await p.tap('Name'); await p.see('Color name'); await p.look('keys-empty'); await type(p, 'Moss green 2'); await p.see('Moss Green 2'); await p.look('keys-typed'); await p.tap('Delete'); await p.tap('Delete'); await p.tap('Done'); await p.see('Moss Green');
  await p.tap('Vendor'); await p.see('Prusament'); await p.tap('Polymaker'); await p.see('PLA, Polymaker');
  await p.tap('Material'); await p.see('Choose a printer material'); await p.look('keys-material'); await p.tap('PETG'); await p.see('For PETG, the printer sets the nozzle to 230 °C and the bed to 85 °C');
  await p.tap('Color'); await p.see('Use this color'); await p.look('colour'); await p.js(`dockside.acts.swatch('#1f6b3a')`); await p.slide('lum', .1); await p.look('colour-set'); const c = await p.js('dockside.ui.hue.color'); await p.tap('Use this color'); await p.see(c.toUpperCase()); await p.look('fils-filled');
  await p.tap('Add'); await p.see('1 saved'); await p.see('Moss Green'); await sleep(300); const [x] = await own(); eq([x.type, x.name, x.vendor, x.color, !!x.id, (await own()).length, await p.js('"id" in Object.values(sim.db.filaments)[0]')], ['PETG', 'Moss Green', 'Polymaker', c, true, 1, false], 'kept at the printer, as an entry of its own'); await p.look('fils-one');
  // it can be loaded, and the tool has it
  await p.tap('Home'); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('PETG'); await p.see('Custom'); await p.look('picker-own'); await p.tap('Custom Moss Green'); await p.tap('Load tool 6'); await p.see('Push the filament'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await p.tap('Done'); await sleep(300);
  eq(await p.js('[sim.spoolsKept[6].name,sim.spoolsKept[6].color,sim.spoolsKept[6].id===Object.keys(sim.db.filaments)[0]]'), ['Moss Green', c, true], 'in the tool');
  // changed: the tool shows it; deleted: the tool keeps its colour
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Custom Moss Green'); await p.see('Edit filament'); await p.tap('Name'); await type(p, ' dark'); await p.tap('Done'); await p.tap('Save'); await p.see('Moss Green Dark'); await sleep(300); eq(await p.js('[Object.values(sim.db.filaments)[0].name,sim.spoolsKept[6].name,Object.keys(sim.db.filaments||{}).length]'), ['Moss Green Dark', 'Moss Green Dark', 1], 'changed, in the tool too'); eq(await p.js('[sim.o.filaments.slots[6].name,sim.o.filaments.slots[6].vendor,sim.o.filaments.slots[6].color]'), ['Moss Green Dark', 'Polymaker', c], 'and at the printer, for whatever else reads it');
  await p.tap('Custom Moss Green Dark'); await p.tap('Delete'); await p.see('Delete Moss Green Dark?'); await p.tap('Delete'); await p.see('0 saved'); await sleep(300); eq(await p.js('[Object.keys(sim.db.filaments||{}).length,sim.spoolsKept[6].name]'), [0, 'Moss Green Dark'], 'deleted');
});
await test('editor: from the list to load from, with a keyboard, and a colour by its code', 'speed=6', async (p) => {
  const keys = async (text) => { for (const c of text) await p.key(c); };
  await ear(p); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('ASA'); await p.tap('Add filament'); await p.see('New filament'); await p.see('For ASA, the printer sets the nozzle to 260 °C');
  // a keyboard that is there types into the same line; Enter takes it, Escape leaves it as it was
  await p.tap('Name'); await keys('Sky'); await p.key(' '); await keys('blue'); await p.see('Sky blue'); await p.key('Backspace', { repeat: 0 }); await p.key('Enter'); await p.see('New filament'); await p.see('Sky blu');
  await p.tap('Name'); await keys('xx'); await p.key('Escape'); await p.see('New filament'); eq(await p.js('dockside.ui.fil.name'), 'Sky blu', 'left as it was');
  // a material of one's own: capitals, and only what the printer takes in a name
  await p.tap('Material'); await p.js(`dockside.ui.keys.value=''`); await keys('asa-gf!'); await p.see('ASA-GF'); eq(await p.js('dockside.ui.keys.value'), 'ASA-GF', 'no other characters'); await p.key('Enter'); await p.see(`For ASA-GF, the printer sets the nozzle to 260 °C and the bed to 100 °C, using the ASA preset`); await p.see(`isn’t in the printer’s material list`);
  // the colour by its code
  await p.tap('Color'); await p.tap('Enter hex code'); await p.see('Hex color code'); await p.js(`dockside.ui.keys.value=''`); await keys('12ab'); await p.key('Enter'); await p.see('six-digit hex color code'); await p.tap('Enter hex code'); await p.js(`dockside.ui.keys.value=''`); await keys('12ab34zz'); eq(await p.js('dockside.ui.keys.value'), '12AB34', 'six of them, of a code'); await p.key('Enter'); await p.see('#12AB34'); await p.tap('Use this color'); await p.see('#12AB34');
  // kept: it is the one that goes in, under its own material
  await p.tap('Add'); await p.see('Load tool 6'); await p.see('Insert the ASA-GF'); await p.tap('Load tool 6'); await p.see('Push the filament'); eq(await ran(p, '/LOAD_FILAMENT/'), ['LOAD_FILAMENT TOOL=6 FILAMENT=ASA-GF'], 'sent'); eq(await p.js('[Object.values(sim.db.filaments)[0].type,Object.values(sim.db.filaments)[0].name,Object.values(sim.db.filaments)[0].color]'), ['ASA-GF', 'Sky blu', '#12ab34'], 'kept');
});
// --- the OpenPrintTag catalogue: a filament of your own without typing it in (test/opt: invented files) --
const catTiles = (p, sel) => p.js(`[...document.querySelectorAll('${sel}')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())`);
await test('catalogue: a filament of your own from OpenPrintTag', 'speed=6&catalogue=/test/opt', async (p) => {
  const keys = async (text) => { for (const c of text) await p.key(c); };
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.tap('From catalog'); await p.see('OpenPrintTag · 2 brands'); await p.look('cat-brands');
  eq(await catTiles(p, '.brands .trow'), ['Example Works 4', 'Nordline 2'], 'brands with filaments, by name, none with a slug that is not one');
  await p.tap('Search'); await keys('nord'); await p.key('Enter'); await p.see('“nord” ×'); eq(await catTiles(p, '.brands .trow'), ['Nordline 2'], 'searched'); await p.tap('“nord” ×'); await p.see('Example Works');
  await p.tap('Example Works'); await p.see('3 filaments'); await p.look('cat-brand');
  eq(await catTiles(p, '.spools .sp'), ['Night Blue PETG', 'Sunflower PLA', 'Mystery Grey Material unspecified'], 'its filaments only, without the material in front of the name');
  await p.js(`dockside.acts.cattype('PLA')`); await p.gone('Night Blue'); eq(await catTiles(p, '.spools .sp'), ['Sunflower PLA'], 'one material'); await p.js(`dockside.acts.cattype('')`);
  // a material chosen, and a search that finds only another one: the materials are still there, and the one chosen can be put away
  await p.js(`dockside.acts.cattype('PETG')`); await p.tap('Search'); await keys('sunflower'); await p.key('Enter'); await p.see('No PETG filaments match “sunflower.”');
  eq(await catTiles(p, '.types .chip'), ['All', 'PLA', 'PETG'], 'the materials of the brand'); await p.tap('All'); await p.see('Sunflower'); eq(await catTiles(p, '.spools .sp'), ['Sunflower PLA'], 'found'); await p.tap('“sunflower” ×'); await p.see('Night Blue');
  await p.tap('Night Blue'); await p.see('New filament'); await p.see('Source — OpenPrintTag catalog, which lists nozzle 230–250°, bed up to 90°.'); await p.see('For PETG, the printer sets the nozzle to 230 °C'); await p.look('cat-filled');
  eq(await p.js('[dockside.ui.fil.type,dockside.ui.fil.name,dockside.ui.fil.vendor,dockside.ui.fil.color]'), ['PETG', 'Night Blue', 'Example Works', '#1c2f6b'], 'filled in');
  await p.tap('Add'); await p.see('1 saved'); await sleep(300);
  const opt = { uuid: '00000000-0000-5000-8000-0000000000a1', slug: 'example-works-petg-night-blue', brand: 'example-works', nozzle: [230, 250], bed: [null, 90] };
  const x = await p.js('Object.values(sim.db.filaments)[0]'); eq([x.type, x.name, x.vendor, x.color, x.opt], ['PETG', 'Night Blue', 'Example Works', '#1c2f6b', opt], 'kept, with where it is from');
  eq(await p.js(`[sim.db.catalogue.brands.list.length,sim.db.catalogue.brand['example-works'].list.length,Date.now()-sim.db.catalogue.brand['example-works'].at<60000]`), [2, 3, true], 'the catalogue kept at the printer');
  // changed: it is still from there, and the catalogue is for new ones only
  await p.tap('Custom Night Blue'); await p.see('Edit filament'); await p.see('Source — OpenPrintTag catalog'); await dead(p, 'From catalog'); await p.tap('Save'); await sleep(300);
  eq(await p.js('Object.values(sim.db.filaments)[0].opt'), opt, 'after an edit');
});
await test('catalogue: from the load screen, the printer\'s copy without the net, a material not given', 'speed=6&catalogue=/test/opt', async (p) => {
  const week = 8 * 864e5, cat = (b) => p.js(`(async()=>{const c=await import('./catalogue.js');c.forget();c.useSource(${JSON.stringify(b)})})()`);
  // the printer has a copy from 8 days ago, and the catalogue can not be reached
  await p.js(`sim.db.catalogue={brands:{at:Date.now()-${week},list:[{slug:'example-works',name:'Example Works',n:4}]},brand:{'example-works':{at:Date.now()-${week},list:[{type:'',name:'Mystery Grey',color:'#7d8288',uuid:'u-3',slug:'example-works-mystery-grey',nozzle:null,bed:null}]}}}`);
  await cat('http://127.0.0.1:9');
  await p.tap('6 Empty'); await p.tap('Load'); await p.tap('ASA'); await p.tap('Add filament'); await p.tap('From catalog'); await p.see('OpenPrintTag · 1 brand. Cached on'); await p.tap('Example Works'); await p.see('1 filament. Cached on');
  await p.tap('Mystery Grey'); await p.see('The catalog doesn’t specify a material. Select one.'); await p.see('Source — OpenPrintTag catalog.'); await dead(p, 'Add');
  await p.tap('Material'); await p.tap('PLA'); await p.see('For PLA, the printer sets the nozzle to'); await p.tap('Add'); await p.see('Load tool 6'); await sleep(300);
  const x = await p.js('Object.values(sim.db.filaments)[0]'); eq([x.type, x.name, x.vendor, x.opt.uuid], ['PLA', 'Mystery Grey', 'Example Works', 'u-3'], 'kept, from the printer\'s copy');
  eq(await p.js(`sim.db.catalogue.brands.at<Date.now()-${week - 60000}`), true, 'the old copy stays, as nothing newer came');
  await p.js('dockside.set({picker:null,sheet:null,flow:null})');
  // no copy and no net: it says so, and a filament is typed in instead
  await p.js('sim.db.catalogue=null'); await cat('http://127.0.0.1:9');
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.tap('From catalog'); await p.see('Couldn’t reach the catalog'); await p.look('cat-offline'); await p.tap('Back'); await p.see('New filament');
  // the net is back: fetched again, and kept
  await cat('/test/opt'); await p.tap('From catalog'); await p.see('OpenPrintTag · 2 brands'); await sleep(300); eq(await p.js('sim.db.catalogue.brands.list.length'), 2, 'kept');
});
await test('catalogue: none while Filament DB is on', 'speed=4&fdb=on&catalogue=/test/opt', async (p) => {
  await p.tap('Settings'); await p.tap('Filaments'); await p.see('spools from Filament DB'); await p.js('dockside.acts.filnew()'); await p.see('New filament'); await dead(p, 'From catalog');
});
await test('editor: a keyboard that is there still presses STOP, and waits behind a question of the printer', 'speed=6', async (p) => {
  const val = () => p.js('dockside.ui.keys?.value');
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.tap('Name'); await p.key('a'); await p.key('b'); eq(await val(), 'ab', 'typed');
  // the focus on STOP: Enter and the space bar are for STOP, not for the line
  await p.focus('.stop'); await p.key('Enter'); await p.see('Tap again within 4 seconds'); eq([await val(), await p.js('!!dockside.ui.keys')], ['ab', true], 'Enter went to STOP'); await sleep(4300); await p.gone('Tap again within 4 seconds');
  await p.focus('.stop'); await p.key(' '); await p.see('Tap again within 4 seconds'); eq(await val(), 'ab', 'the space bar too'); await sleep(4300);
  await p.focus('nav [data-arg="files"]'); await p.key('Enter'); await p.see('cable_clip'); eq(await p.js('dockside.ui.keys'), null, 'a page at the left');
  // a question of the printer lies over the line: the keys are for the question
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.tap('Name'); await p.key('x'); await p.js(`sim.prompt('A question',['Of the printer'],['Fine|_AUTOLOAD_DISMISS|primary'])`); await p.see('Of the printer'); await sleep(600);
  await p.key('y'); await p.key('Backspace'); eq(await val(), 'x', 'nothing is typed behind it'); await p.key('Enter'); await sleep(300); eq([await val(), await p.js('!!dockside.ui.keys')], ['x', true], 'and Enter does not take the line');
  await p.tap('Fine'); await p.gone('Of the printer'); await p.key('y'); await p.see('xy'); await p.key('Enter'); await p.see('New filament'); eq(await p.js('dockside.ui.fil.name'), 'xy', 'afterwards it goes on');
});
await test('editor: the examples, a copy of one, and putting them away', 'speed=6', async (p) => {
  await p.tap('Settings'); await p.tap('Filaments'); await p.see('examples'); await p.tap('PETG'); await p.tap('Ocean Blue'); await p.see('Copy filament'); await p.tap('Name'); await p.tap('Delete'); await p.tap('Done'); await p.tap('Add'); await p.see('1 saved'); await p.tap('All'); await p.see('Custom');
  eq(await p.js('[Object.values(sim.db.filaments)[0].name,Object.values(sim.db.filaments)[0].type,"left" in Object.values(sim.db.filaments)[0]]'), ['Ocean Blu', 'PETG', false], 'a copy, without what was made up');
  await p.tap('Hide examples'); await p.see('Show examples'); await p.gone('Galaxy Black'); await sleep(300); eq(await p.js('sim.db.examples_hidden'), true, 'kept'); await p.look('fils-own-only');
  await p.tap('Home'); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('PETG'); await p.see('Ocean Blu'); eq(await p.js(`[...document.querySelectorAll('.spools .sp strong')].map(x=>x.innerText)`), ['Ocean Blu', 'Any PETG', 'Add filament'], 'in the list to load from too');
});
await test('69: the spool after a filament change in a print', 'speed=4', async (p) => {
  const spool = () => p.js('sim.spoolsKept[sim.o.indx_toolchanger.tool]'), change = async () => { await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back'); }, on = async () => { await p.see('Filament detected'); await p.tap('Continue'); await p.see('Is only the new color'); await sleep(550); await p.tap('Resume print'); await p.see('Printing'); await sleep(300); };
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'), was = await spool(), type = await p.js(`sim.o.filaments.loaded[${n}]`);
  // somebody says which spool goes in: of the same material only
  await change(); await p.see('Which spool are you loading?'); await p.look('m600-which'); await p.tap('Which spool are you loading?'); await p.see(`Which spool are you loading into tool ${n}?`); await sleep(300); await p.look('m600-spools');
  eq(await p.js(`[...document.querySelectorAll('.spin button')].length>3`), true, 'spools to choose from'); const other = await p.js(`(async()=>{const {LIBRARY}=await import('./library.js');return LIBRARY.find(x=>x.type==='${type}'&&x.name!==${JSON.stringify(was.name)}).name})()`);
  await p.tap(other); await p.see('New spool'); await p.see(other); await on(); eq((await spool()).name, other, 'the spool that was named'); eq(Object.keys(await spool()).filter((k) => k === 'same' || k === 'plain'), [], 'nothing of the sheet is kept');
  // the same kind, from another spool: its colour stays, and what was left on the old one does not
  await change(); await p.tap('Which spool are you loading?'); await p.tap('Same filament, new spool'); await p.see('New spool'); await on(); eq([(await spool()).name, 'left' in await spool()], [other, false], 'the same kind');
  // nobody says anything: it is not known any more
  await change(); await on(); eq(await spool(), null, 'not said'); await p.js(`dockside.acts.tool(${n})`).catch(() => {}); await p.see('No color set');
});
await test('editor: a calibration that another screen begins has the page, and the typed word waits', 'speed=5', async (p) => {
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.tap('Name'); await type(p, 'Moss'); await p.see('Color name');
  await p.js(`sim.script('INDX_DOCK_CALIBRATE DOCK=5')`); await p.see('Push the printhead into dock 5'); await p.find('Measure dock'); eq(await p.js(`!!document.querySelector('main.v-keys')`), false, 'no keyboard over it');
  await p.key('x'); eq(await p.js('dockside.ui.keys.value'), 'Moss', 'a key that is pressed now is not typed');
  await p.js(`sim.script('INDX_DOCK_ABORT')`); await p.see(/Move the printhead away from dock\s5/); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('Color name', 20000); eq(await p.js('dockside.ui.keys.value'), 'Moss', 'the word is still there'); await p.tap('Done'); await p.see('Moss');
});
await test('editor: an answer of the printer that is older than a change here does not undo it', 'speed=6', async (p) => {
  const own = () => p.js('dockside.s.own.list.map((x)=>x.name)');
  await p.tap('Settings'); await p.tap('Filaments'); await p.see('0 saved');
  // the list is asked for, and its answer waits; meanwhile one is added here
  await p.js(`(()=>{const c=sim.call.bind(sim);window.held=[];sim.call=(m,q)=>{if(m!=='server.database.get_item'||q.key!=='filaments'||window.let)return c(m,q);let a;try{a=Promise.resolve(c(m,q))}catch(e){a=Promise.reject(e)}a.catch(()=>{});return new Promise((r)=>window.held.push(()=>r(a)))}})()`);   // (answered as it is now, and told later)
  await p.js(`dockside.acts.fils()`); await sleep(200); await p.tap('Add filament'); await p.tap('Name'); await type(p, 'Moss'); await p.tap('Done'); await p.tap('Add'); await p.see('1 saved'); eq(await own(), ['Moss'], 'added');
  eq(await p.js('held.length>0'), true, 'an answer still waits'); await p.js(`(()=>{window.let=1;for(const f of held)f()})()`); await sleep(800); eq([await own(), await p.js('Object.keys(sim.db.filaments).length')], [['Moss'], 1], 'still there after the old answer');
});
await test('editor: a change to your filament leaves a tool alone that has another spool by now', 'speed=6', async (p) => {
  const J = JSON.stringify, A = { type: 'PLA', name: 'First', vendor: 'Example', color: '#112233', id: 'aa1' }, B = { type: 'PLA', name: 'Second', vendor: 'Example', color: '#445566' };
  await p.see('Galaxy Black'); await p.js(`sim.db.filaments={aa1:{type:'PLA',name:'First',vendor:'Example',color:'#112233',at:1}};for(const n of [2,3]){sim.keepSpool(n,${J(A)});dockside.s.spools[n]=${J(A)}}`);
  // another screen puts another spool into tool 2, and this screen has not read it
  await p.js(`sim.keepSpool(2,${J(B)})`);
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Custom First'); await p.see('Edit filament'); await p.tap('Name'); await type(p, ' again'); await p.tap('Done'); await p.tap('Save'); await p.see('First Again'); await sleep(700);
  eq(await p.js('[sim.spoolsKept[2].name,sim.spoolsKept[3].name,dockside.s.spools[2].name,dockside.s.spools[3].name,sim.spoolsKept[2].id||null]'), ['Second', 'First Again', 'Second', 'First Again', null], 'tool 2 keeps the other spool, tool 3 has the new name');
  eq(await p.js('[sim.o.filaments.slots[2].name,sim.o.filaments.slots[3].name]'), [null, 'First Again'], 'the printer is told of tool 3 only');
});
await test('editor: in a filament change of a print, what another screen added, and your own stays your own', 'speed=4', async (p) => {
  const spool = () => p.js('sim.spoolsKept[sim.o.indx_toolchanger.tool]'), change = async () => { await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back'); }, on = async () => { await p.see('Filament detected'); await p.tap('Continue'); await p.see('Is only the new color'); await sleep(550); await p.tap('Resume print'); await p.see('Printing'); await sleep(300); };
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'), mat = await p.js(`sim.o.filaments.loaded[${n}]`);
  // another screen adds one of this material, after this one has read the list
  await change(); eq(await p.js('dockside.s.own.list.length'), 0, 'none yet'); await p.js(`sim.db.filaments={zz1:{type:${JSON.stringify(mat)},name:'Late Lilac',vendor:'Example',color:'#b090d0',at:1}}`);
  await p.tap('Which spool are you loading?'); await p.see('Late Lilac'); await p.tap('Late Lilac'); await p.see('New spool'); await on(); eq([(await spool()).name, (await spool()).id], ['Late Lilac', 'zz1'], 'the one of the other screen');
  // the same kind again: it is still that filament of your own, and a change to it reaches the tool
  await change(); await p.tap('Which spool are you loading?'); await p.tap('Same filament, new spool'); await p.see('New spool'); await on(); eq([(await spool()).name, (await spool()).id, 'left' in await spool()], ['Late Lilac', 'zz1', false], 'the same kind keeps who it is');
  await p.tap('Settings'); await p.tap('Filaments'); await p.see('1 saved'); await p.tap('Custom Late Lilac'); await p.see('Edit filament'); await p.tap('Name'); await type(p, ' mist'); await p.tap('Done'); await p.tap('Save'); await p.see('Late Lilac Mist'); await sleep(600);
  eq((await spool()).name, 'Late Lilac Mist', 'the tool has the new name');
});
// --- 64: a printer that notes the mapping with a delayed print -------------
await test('64: a delayed print keeps the tools that were looked at', 'speed=6', async (p) => {
  await ear(p); const map = () => p.js('(m=>[m.enabled,m.gcode_to_tool[0],m.joins.length])(sim.o.indx_tool_mapping)'), kept = () => p.js('sim.kept&&[sim.kept.enabled,sim.kept.gcode_to_tool[0],sim.kept.joins.length]');
  const set = () => p.js(`sim.script('M863 M P4 L0\\nM863 M P0 L4\\nM863 E1\\nM864 J A2 B3')`);
  // another screen has left a mapping and a join: the printer notes them with the delayed print, and after them what was looked at here
  await set(); await sleep(400); eq(await map(), [true, 4, 1], 'left by another screen'); await p.tap('Files'); await p.tap('m600_test, 9 min'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled');
  eq((await ran(p, '/PRINT_AFTER FILE|M86[34] R|INDX_TOOL_MAPPING/')).map((l) => l.split(' ').slice(0, 2).join(' ')), ['PRINT_AFTER FILE="m600_test.gcode"', 'M863 R', 'M864 R', 'INDX_TOOL_MAPPING KEEP=1'], 'in this order');
  eq(await map(), [false, 0, 0], 'when it is set'); eq(await kept(), [false, 0, 0], 'what the printer noted');
  // somebody maps again while it waits: that is for another print, the screen leaves it, and the printer puts back its own
  await set(); await sleep(600); await p.js(LATER(3580)); await sleep(500); eq(await map(), [true, 4, 1], 'left alone right before its time'); await p.js(LATER(0));
  await p.js(`dockside.s.plate.due.at=Date.now()+9e5`); await p.js(`sim.script('_PRINT_AFTER_START')`); await p.see('is due to start'); await sleep(550); await p.tap('Start print'); await p.see('Preparing');
  await p.see('Printing', 60000); eq(await p.js('[sim.job.used[0],sim.o.indx_tool_mapping.kept]'), [0, false], 'the tool that prints');
});
await test('64: a delayed print that the printer refuses changes no tools', 'speed=6', async (p) => {
  await ear(p); const map = () => p.js('(m=>[m.enabled,m.gcode_to_tool[0],m.joins.length,m.kept])(sim.o.indx_tool_mapping)');
  await p.js(`sim.script('M863 M P4 L0\\nM863 M P0 L4\\nM863 E1\\nM864 J A2 B3')`); await sleep(400);
  // a print begins in the moment in which the delayed one is sent
  await p.js(`(()=>{const r=sim.script.bind(sim);sim.script=(t)=>{if(/PRINT_AFTER FILE/.test(t))sim.scenarios.print();return r(t)}})()`);
  await p.tap('Files'); await p.tap('m600_test, 9 min'); await p.tap('Start later'); await p.tap('1 h'); await p.see('not while a print is running'); await sleep(300);
  eq(await map(), [true, 4, 1, false], 'the print that runs keeps its tools'); eq(await ran(p, '/M86[34] R|INDX_TOOL_MAPPING/'), [], 'nothing after the refusal'); eq(await p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), '', 'not set');
});
await test('a dock that waits for the hand, after a lost connection', 'speed=5', async (p) => {
  const at = () => p.js('sim.o.indx_toolchanger.calibrating'), begin = async () => { await p.js(`dockside.acts.go('care');dockside.acts.cal('docks');dockside.acts.calpick(0)`); if (!await p.js('dockside.ui.cal.pick.includes(0)')) await p.js('dockside.acts.calpick(0)'); await p.js('dockside.acts.calrun()'); await p.see('Push the printhead into dock 0'); };
  await begin(); await p.sim('offline'); await p.see('Printer connection lost'); await p.see('Push the printhead into dock 0', 20000); await p.look('dock-again'); eq(await at(), 0, 'the printer waits'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); eq(await at(), null, 'measured'); await sleep(2300); await p.see('1 dock measured'); await p.tap('Done');
  await begin(); await p.sim('offline'); await p.see('Printer connection lost'); await p.see('Push the printhead into dock 0', 20000); await p.tap('Cancel calibration'); await p.see(/Move the printhead away from dock\s0/); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('Step 3 of 9'); await sleep(2300); await p.see('Step 3 of 9'); eq(await at(), null, 'given up');
  // begun, and answered, by another screen
  await p.js(`dockside.acts.go('home');sim.script('INDX_DOCK_CALIBRATE DOCK=5')`); await p.see('Push the printhead into dock 5'); await p.js(`sim.script('INDX_DOCK_ABORT')`); await p.see(/Move the printhead away from dock\s5/); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('Step 3 of 9'); await p.tap('Back'); await p.tap('Home'); await p.see('Ready');
});
await test('one answer of the printer with many lines', 'speed=4', async (p) => {
  const n = await p.js('dockside.s.log.length');
  await p.js(`sim.respond(['// Looking','// at it','// action:prompt_begin Multi-line question','// action:prompt_text Continue after checking the printer.','// action:prompt_footer_button Continue|_AUTOLOAD_DISMISS|primary','// action:prompt_show','// Done'].join('\\n'))`); await p.see('Multi-line question'); await p.see('Continue after checking'); eq(await p.js(`dockside.s.log.slice(${n})`), ['// Looking\n// at it', '// Done'], 'the rest');
  // also when it was asked before this screen was there
  await p.sim('offline'); await p.see('Printer connection lost'); await p.see('Multi-line question', 20000); await p.tap('Continue'); await p.gone('Multi-line question');
  await p.js(`sim.respond('// first\\n!! It went wrong\\n// after')`); await p.see('It went wrong'); eq(await p.js('dockside.s.errors.at(-1).text'), 'It went wrong', 'only the error'); await p.tap('OK');
});
await test('long questions can be read and answered', 'speed=4', async (p) => {
  const body = () => p.js(`(b=>[b.scrollTop>0,b.hasAttribute('data-more'),getComputedStyle(b).touchAction])(document.querySelector('.dlg .body'))`), text = 'Check the printer and carefully confirm that the filament is in the right place before continuing.';
  await p.js(`sim.prompt('A long question',Array.from({length:8},(_,i)=>(i+1)+'. ${text}'),['Continue|_AUTOLOAD_DISMISS|primary','Cancel|_AUTOLOAD_DISMISS|secondary'])`); await p.see('A long question'); await p.look('long-question'); eq(await body(), [false, true, 'pan-y'], 'before');
  eq(await p.js(`(r=>r.top>=0&&r.bottom<=720)(document.querySelector('.dlg').getBoundingClientRect())`), true, 'on the screen'); await p.fingers([p.line([700, 500], [700, 200])]); await sleep(300); eq((await body())[0], true, 'scrolled by a finger'); await p.look('long-question-end'); await p.tap('Cancel'); await p.gone('A long question');
  await p.js(`sim.respond('!! '+Array.from({length:24},(_,i)=>'line '+i+' of the error').join('\\n'))`); await p.see('Printer rejected the command'); await p.look('long-error'); eq((await body()).slice(0, 2), [false, true], 'from its beginning'); await p.tap('OK'); await p.gone('Printer rejected the command');
  // a short one is still put away with a finger, anywhere on it
  await p.tap('1 PLA'); await p.see('Manual feed'); eq((await body()).slice(1), [false, 'none'], 'a short one'); const r = await p.js(`(r=>[r.x+r.width/2,r.y+60])(document.querySelector('.dlg .body').getBoundingClientRect())`); await p.fingers([p.line(r, [r[0], r[1] + 260])]); await p.gone('Manual feed');
});
// --- issues 35 to 53 -----------------------------------------------------
// The calls that a test wants to see, and those that are to fail (a regular
// expression on the method or the script, and what the printer says)
const spy = (p) => p.js(`(()=>{window.calls=[];window.fail=[];const c=sim.call.bind(sim);sim.call=(m,q)=>{const t=q?.script||m;calls.push(t);const x=fail.find(([r])=>new RegExp(r).test(t));return x?Promise.reject(new Error(x[1])):c(m,q)}})()`), calls = (p, re) => p.js(`calls.filter(c=>${re}.test(c))`);
const loadNr = (p) => p.js(`sim.o['gcode_macro LOAD_FILAMENT'].load`);   // (one count for every question the printer asks, not 1, 2, 3)
// Another client replaces a file: the list says so, and what is in it is new
const replace = (p, path, meta, wait = 0) => p.js(`(()=>{const a=sim.answer.bind(sim),P=${JSON.stringify(path)};sim.answer=async(m,q)=>{if(m==='server.files.list')return(await a(m,q)).map(f=>f.path===P?{...f,modified:f.modified+60}:f);if(m==='server.files.metadata'&&q.filename===P){await new Promise(r=>setTimeout(r,${wait}));const M=${JSON.stringify(meta)};if(!M)throw new Error('Metadata not available');return{...await a(m,q),...M}}return a(m,q)};sim.notify('notify_filelist_changed',{})})()`);
await test('35: a file that is replaced while its tools are chosen', 'speed=4', async (p) => {
  await p.tap('Files'); await p.tap('runout_test'); await p.tap('0 PLA'); await p.see('Tool 0 in the file'); await replace(p, 'runout_test.gcode', { referenced_tools: [2] }, 300); await p.see('This file has changed'); await p.look('map-replaced');
  await p.js(`dockside.acts.mapto('0,1');dockside.acts.mapjoin('0,2')`); eq(await p.js('dockside.ui.map'), null, 'a choice that was still on its way');
  await p.tap('STOP'); await p.see('AGAIN'); await p.see('Tap again within 4 seconds'); await sleep(4200); await p.see('STOP'); await p.js('sim.o.heater_bed.target=77'); await p.tap('Close'); await p.see('2 PLA'.slice(2)); eq(await p.js(`document.querySelector('.mrow').dataset.arg`), '2', 'the new row'); await p.tap('Home'); await p.see('to 77°');
  // gone altogether, and one whose content the printer does not know
  await p.tap('Files'); await p.tap('m600_test, 9 min'); await p.tap('0 PLA'); await p.see('Tool 0 in the file'); await p.js(`sim.call('server.files.delete_file',{path:'gcodes/m600_test.gcode'})`); await p.see('This file has changed'); await p.tap('Close'); await p.see('no longer available'); await p.tap('Back'); await p.see('fan_duct');
  await p.tap('cable_clip_4x'); await p.tap('1 PLA'); await p.see('Tool 1 in the file'); await replace(p, 'cable_clip_4x.gcode', null); await p.see('This file has changed'); await p.tap('Close'); await p.see('Couldn’t read this file'); await dead(p, 'Start print');
});
await test('36: a backup that does not fit any more', 'speed=4', async (p) => {
  const pick = async () => { await p.tap('0 PLA'); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('then T2, 365 g'); await p.see('Ready to print'); }, start = (was) => p.js(`sim.o.filaments.loaded[2]=${JSON.stringify(was)}`);
  await ear(p); await p.tap('Files'); await p.tap('runout_test');
  await pick(); await start('PETG'); await p.see('T2: PETG loaded'); await p.see('T0 has too little filament'); await p.find('Print anyway'); await p.look('backup-other'); await p.tap('0 PLA'); await p.see('Choose another backup tool'); await p.look('backup-choose'); await dead(p, 'Switch to T2'); await p.tap('Done'); await start('PLA'); await sleep(400); await p.see('too little');
  await pick(); await p.gone('T2: '); await start('---'); await p.see('T2: empty'); await p.see('too little'); await start('PLA'); await sleep(400);
  await pick(); await p.js(`sim.script('SET_NOZZLE TOOL=2 DIAMETER=0.6 HIGH_FLOW=0')`); await p.see('T2: 0.6 mm nozzle'); await p.see('too little'); await p.js(`sim.script('SET_NOZZLE TOOL=2 DIAMETER=0.4 HIGH_FLOW=1')`); await sleep(400); await p.js(`sim.o.indx_nozzles.stale_offsets[2]=false;sim.publish()`); await sleep(300);   // (and measured again)
  // changed in the moment of the start, before the screen has heard of it
  await pick(); await p.js(`sim.publish=()=>{};sim.o.filaments.loaded[2]='PETG';ran.length=0`); await p.tap('Start print'); await p.see('The print settings changed'); await p.see('T2: PETG loaded'); await p.see('too little'); eq([await ran(p, '/M864 J|SDCARD/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'sent');
});
await test('37: the nozzle of a tool while a print begins', 'speed=4', async (p) => {
  const is = () => p.js('[sim.o.indx_nozzles.nozzles[0].diameter,sim.o.indx_nozzles.stale_offsets[0]]'); await spy(p);
  await p.tap('0 PLA'); await p.tap('Nozzle 0.4'); await p.see('Nozzle for tool 0'); await p.sim('print'); await p.see('A new print has started'); await p.js(`dockside.acts.nzpick('0.6,1');dockside.acts.nzset()`); await sleep(300); eq(await is(), [.4, false], 'the nozzle'); await p.tap('Close'); await cancel(p); await p.tap('Close'); await p.see('Ready');
  await p.tap('0 PLA'); await p.tap('Nozzle 0.4'); await p.js(`sim.publish=()=>{};sim.scenarios.print()`); await p.tap('0.6 HF'); await p.tap('Set 0.6 HF'); await p.see('A new print has started'); eq([await is(), await calls(p, '/SET_NOZZLE/')], [[.4, false], []], 'before the screen knows'); await p.js(`delete sim.publish`); await p.tap('Close');
  await cancel(p); await p.tap('Close'); await p.see('Ready'); await p.tap('0 PLA'); await p.tap('Nozzle 0.4'); await p.js(`fail.push(['objects.query','Timeout'])`); await p.tap('0.6 HF'); await p.tap('Set 0.6 HF'); await p.see('Nozzle settings weren’t updated'); await p.tap('OK'); await p.js('fail.length=0'); await p.tap('Set 0.6 HF'); await p.see('Not measured'); eq(await is(), [.6, true], 'changed');
});
const bedLevel = async (p) => { await cal(p, '7 Bed mesh'); }, heat = (p) => p.js('[sim.o.extruder.target,sim.o.heater_bed.target,Math.max(...sim.o.indx_toolchanger.targets)]');
await test('38: no heat stays on after a bed level that failed', 'speed=8', async (p) => {
  for (const [what, js] of [['Probe failed', `sim.BED_MESH_CALIBRATE=async()=>{throw new Error('Probe failed')}`], ['Purge failed', `sim.INDX_CLEAN_NOZZLE=async()=>{sim.o.extruder.target=sim.o.indx_toolchanger.targets[3]=215;throw new Error('Purge failed')}`]]) {
    await p.js(js); await bedLevel(p); await p.tap('Start'); await p.see('No result', 40000); await p.see(what); await p.see('The heaters are off'); eq(await heat(p), [0, 0, 0], what); await p.look('cal-bed-failed'); await p.tap('Back to calibration'); }
  // the printer neither says whether a print runs nor turns them off: then the page says what is still hot
  await p.js(`delete sim.INDX_CLEAN_NOZZLE`); await spy(p); await p.js(`sim.BED_MESH_CALIBRATE=async()=>{for(let i=0;i<99;i++)fail.push(['objects.query','Timeout']);const run=sim.run;sim.run=function(l){if(l==='_SCREEN_CHECK')throw new Error('Busy');return run.call(this,l)};window.lets=()=>{fail.length=0;sim.run=run};throw new Error('Probe failed')}`); await bedLevel(p); await p.tap('Start'); await p.see('Heaters weren’t turned off', 40000); await sleep(600); await p.js('lets()'); await p.tap('OK'); await p.see('No result'); await p.see('The nozzle is set to 170° and the bed is set to 60°'); await p.look('cal-bed-hot'); await p.tap('Cool down'); await p.see('The heaters are off'); eq(await heat(p), [0, 0, 0], 'cooled down');
  // a print that began meanwhile keeps its heat, and a stopped printer is left alone
  await p.tap('Back to calibration'); await p.js(`fail.length=0;sim.BED_MESH_CALIBRATE=async()=>{sim.begin({path:'cable_clip_4x.gcode',meta:{filament_weights:[1],estimated_time:999,first_layer_bed_temp:60,object_height:1,layer_height:.2}},0);throw new Error('Probe failed')}`); await bedLevel(p); await p.tap('Start'); await p.see('No result', 40000); await sleep(300); eq((await heat(p)).slice(0, 2), [215, 60], 'a print');
  await p.js(`sim.script('CANCEL_PRINT');sim.restart()`); await p.see('is starting'); await p.see('Pressure advance', 20000); await p.js(`sim.BED_MESH_CALIBRATE=async()=>{sim.shutdown('Lost communication');throw new Error('Probe failed')};calls.length=0`); await bedLevel(p); await p.tap('Start'); await p.see('Lost communication', 40000); await sleep(400); eq(await calls(p, '/^M1[04]|TEMPERATURE/'), [], 'after a stop');
});
await test('39: cleaning the nozzle heats first, and leaves the bin', 'speed=4', async (p) => {
  await ear(p); await p.js(`(()=>{window.hot=[];const b=sim.bin.bind(sim);sim.bin=(x)=>{hot.push(sim.o.extruder.temperature>228);b(x)}})()`);
  await p.tap('Care'); await p.tap('Clean the nozzle'); await p.see('T3 heats up over the waste bin'); await p.look('clean'); await p.brush('Clean'); await sleep(300); eq(await ran(p, '/./'), [], 'a short touch'); await p.tap('Clean Hold'); await p.see('Cleaning the nozzle'); await p.see('heating to 230°'); await p.see('cooling to 170°', 30000); await p.look('clean-cools'); await p.see('Cleaning complete', 30000); await p.look('clean-done');
  eq([await ran(p, '/./'), await p.js('hot'), await heat(p), await p.js('sim.o.indx_toolchanger.tool')], [['SCREEN_PICK TOOL=3', 'INDX_CLEAN_NOZZLE FOR_PROBING=1', 'M104 S0', 'SCREEN_PARK'], [true], [0, 0, 0], -1], 'sent, hot, off and in its dock'); await p.tap('Done');
  await p.tap('Care'); await p.tap('Clean the nozzle'); await p.see('Pick up a tool first'); await dead(p, 'Clean Hold'); await p.tap('Back'); await p.js('sim.hold(6)'); await p.tap('Clean the nozzle'); await p.see('Load filament into T6 before purging'); await dead(p, 'Clean Hold'); await p.look('clean-empty'); await p.tap('Back');
  // it fails with the nozzle hot
  await p.js(`sim.hold(3);sim.bin=()=>{throw new Error('The motor skipped')}`); await sleep(300); await p.tap('Clean the nozzle'); await p.tap('Clean Hold'); await p.see('Operation failed', 30000); await p.see('The motor skipped'); await p.see('The nozzle heater is off'); await p.see('may still be in the waste bin'); eq(await heat(p), [0, 0, 0], 'after a failure'); await p.look('clean-failed'); await p.tap('Close');
  // the sequence alone, as it was sent before, pushes nothing through a cold nozzle
  await p.js('sim.o.extruder.temperature=40'); await sleep(300); await p.js(`sim.script('INDX_CLEAN_NOZZLE SEQUENCE=purge_clean').catch(()=>{})`); await p.see('Extrude below minimum temp'); await p.tap('OK');
});
await test('40: "Cold" is for a bed that is cold', 'speed=6', async (p) => {
  await ear(p); await p.js(`Object.assign(sim.o.heater_bed,{target:85,temperature:85})`); await bedLevel(p); await p.see('The bed is at 85°.'); await p.look('cal-bed-60'); await p.tap('Cold'); await p.see('has a target of 85°'); await dead(p, 'Start'); await p.look('cal-bed-warm'); await p.js('dockside.acts.calrun()'); await sleep(300); eq(await ran(p, '/MESH/'), [], 'sent');
  await p.tap('Turn off bed heater'); await p.see('is cooling'); await dead(p, 'Start'); await p.js(`(()=>{const b=sim.BED_MESH_CALIBRATE.bind(sim);sim.BED_MESH_CALIBRATE=async()=>{window.at=[sim.o.heater_bed.target,sim.o.heater_bed.temperature];await b()}})()`); await p.js('sim.o.heater_bed.temperature=41'); await p.ready('Start', 30000); await p.tap('Start'); await p.see(/Probe point \d+ of 49/, 30000); const [t, was] = await p.js('window.at'); if (t !== 0 || was > 40.5) throw new Error(`probed at ${was}, target ${t}`);
  await p.see('height difference', 30000); eq(await heat(p), [0, 0, 0], 'afterwards');
});
await test('41: results of pressure advance that come late', 'speed=8', async (p) => {
  const only = async (n) => { await cal(p, '9 Pressure advance'); await p.js(`dockside.set({cal:{...dockside.ui.cal,pick:[${n}]}})`); await p.tap(`Measure T${n}`); };
  // the status says it a second later than the command is done
  await p.js(`(()=>{const pub=sim.publish.bind(sim);sim.publish=()=>{const o=sim.o.indx_pressure_advance;if(window.hush)return;pub()};const c=sim.INDX_PA_CALIBRATE.bind(sim);sim.INDX_PA_CALIBRATE=async(a)=>{window.temp=a.TEMP;window.hush=true;setTimeout(()=>{window.hush=false},1200);await c(a)};})()`);
  await only(0); await p.see('1 tool measured', 30000); const v = await p.js('sim.o.indx_pressure_advance.results[0].toFixed(4)'); eq([await p.js('typeof dockside.ui.cal.results[0]'), (await p.text()).includes(v), (await p.text()).includes('No result for')], ['number', true, false], 'measured'); await p.tap('Done');
  // one that fails after it went well before: not the old value
  await p.js(`sim.o.indx_pressure_advance.results[5]=.033`); await sleep(400); await only(5); await p.see('No result for T5', 30000); await p.see('0 tools measured'); eq([(await p.text()).includes('0.0330'), await p.js('window.temp')], [false, '240'], 'the old value, and the heat'); await p.look('cal-pa-again'); await p.tap('Done');
  await spy(p); await p.js(`(()=>{const c=sim.INDX_PA_CALIBRATE;sim.INDX_PA_CALIBRATE=async(a)=>{await c(a);fail.push(['objects.query','Timeout'])}})();sim.profiles['PETG-CF']=[260,90];sim.o.filaments.loaded[4]='PETG-CF'`); await sleep(400); await only(4); await p.see('No reading for T4', 30000); await p.see('No data'); eq(await p.js('window.temp'), '260', 'the heat of its own profile');
});
await test('42: what macros say begins with echo:', 'speed=6', async (p) => {
  await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await sleep(300); eq(await p.js('[sim.spoolsKept[6]?.name,sim.store.some(x=>x.message==="echo: Tool 6 is loaded.")]'), ['Teal', true], 'its colour'); await p.tap('Done');
  // answered, or given up, by somebody else
  await p.js(`sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await p.see('into tool 1'); await p.js(`sim.o.indx_filament_sensors.filament_detected[1]=true;sim.script('_LOAD_FILAMENT_RUN')`); await p.see('Did filament'); await p.js(`sim.script('_LOAD_FILAMENT_DONE')`); await p.see('Ready'); eq(await p.js('[dockside.ui.flow,dockside.s.running]'), [null, 0], 'over');
  await p.js(`sim.script('LOAD_FILAMENT TOOL=2 FILAMENT=PLA')`); await p.see('into tool 2'); await p.js(`sim.script('_LOAD_FILAMENT_ABORT')`); await p.see('Ready'); await p.js(`sim.script('CHANGE_FILAMENT TOOL=4 FILAMENT=PLA')`); await p.see('Pull the old filament out of tool 4', 30000); await p.js(`sim.script('_CHANGE_FILAMENT_ABORT')`); await p.see('Ready');
  await p.tap('Settings'); await p.tap('About and messages'); await p.see('Change aborted'); eq(/echo:|\/\//.test(await p.js(`document.querySelector('.dlg pre').innerText`)), false, 'marks in the list');
});
await test('43: a delayed print whose file was replaced', 'speed=3&tools=4', async (p) => {
  const set = () => p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), wait = async (f) => { await p.js(`dockside.acts.go('files')`); await p.tap(f); await p.tap('Start later'); await p.tap('4 h'); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); };
  await wait('m600_test, 9 min'); await p.tap('Plate is clear'); await p.see(/m600_test\s+is scheduled/); eq(await set(), 'm600_test.gcode', 'the same file'); await p.js(`sim.script('PRINT_AFTER CANCEL=1')`); await p.gone('is scheduled'); await p.tap('Close');
  await wait('m600_test, 9 min'); await replace(p, 'm600_test.gcode', { referenced_tools: [6] }); await sleep(300); await p.tap('Plate is clear'); await p.see('m600_test won’t start automatically'); await p.see('The file has changed since you scheduled it'); await p.look('plate-replaced'); eq([await set(), await p.js('sim.db.plate.wait')], ['', null], 'not set'); await p.tap('Close'); await p.see('Required tool unavailable'); await p.tap('Back');
  await wait('runout_test, 22 min'); await p.js(`sim.call('server.files.delete_file',{path:'gcodes/runout_test.gcode'})`); await p.tap('Plate is clear'); await p.see('The file was deleted'); eq(await set(), '', 'a file that is gone'); await p.tap('Close'); await p.see('no longer available'); await p.tap('Back');
  // the same file, and nobody says what is in it
  await wait('cable_clip_petg'); await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.files.metadata')throw new Error('Metadata not available');return a(m,q)};for(const f of dockside.s.files)if(f.path==='cable_clip_petg.gcode')f.meta=null})()`); await p.tap('Plate is clear'); await p.see('Couldn’t read the file details'); eq(await set(), '', 'not read');
});
await test('44: a lost nozzle while the print still runs', 'speed=2&scene=print', async (p) => {
  const lose = () => p.js(`(()=>{const tc=sim.o.indx_toolchanger,t=Math.max(tc.tool,1);sim.hold(-1);sim.o.extruder.target=0;tc.notice='The head lost the nozzle of T'+t})()`);
  await p.see('Printing'); await p.js(`(()=>{const P=sim.PAUSE.bind(sim);window.ok=false;sim.PAUSE=async()=>{if(!window.ok)throw new Error('Pause failed');await P()}})()`); await lose(); await p.js(`sim.script('PAUSE').catch(()=>{})`); await p.see('The print is still running'); await p.see('Pause failed'); await p.look('lost-runs'); await sleep(1500);
  const t = await p.text(); if (/is paused|by hand|pick it up/.test(t)) throw new Error('It sends a hand into a printer that prints'); await p.find('STOP');
  await p.tap('Pause the print'); await sleep(300); await p.see('Pause failed'); await p.js('window.ok=true'); await p.ready('Pause the print'); await p.tap('Pause the print'); await p.see('The print is paused.'); await p.ready('Pick up T'); await p.look('lost-paused'); eq((await p.text()).includes('Pause failed'), false, 'an error that is over');
  // paused, says the state, and the head is still on its way
  await p.js(`(()=>{const t=sim.tick.bind(sim);sim.tick=(d)=>{t(d);if(window.drive)sim.o.motion_report.live_velocity=50};window.drive=true})()`); await p.see('Recovery will continue once motion stops'); await dead(p, 'Pick up T'); await dead(p, 'Pick up tool'); await p.look('lost-moves'); await p.js('window.drive=false'); await p.ready('Pick up T'); await p.tap('Pick up T'); await p.gone('fell off'); await cancel(p); await p.tap('Close');
  await p.see('Ready'); await p.js('sim.hold(1)'); await lose(); await p.ready('Pick up T'); if (/\bprint/i.test((await p.js(`document.querySelector('.dlg .body').innerText`)).replace(/printhead/gi, ''))) throw new Error('There is no print');
});
await test('46: switching off when a check or the heaters fail', 'speed=4', async (p) => {
  await spy(p); const sent = () => calls(p, '/machine\\.(re|sh)|restart|SAVE_CONFIG/'), ask = async (go, yes) => { await p.js(`calls.length=0;dockside.acts.go('settings');dockside.acts.${go}`); await p.tap(yes); };
  for (const [go, yes, says] of [['power("reboot")', 'Restart Pi', 'Restart or shutdown canceled'], ['power("off")', 'Shut down Pi', 'Restart or shutdown canceled'], ['power("klipper")', 'Restart Klipper', 'Restart or shutdown canceled'], ['calsave()', 'Save', 'Changes weren’t saved']]) { await p.js(`fail=[['objects.query','Timeout']]`); await ask(go, yes); await p.see(says); await p.see('Couldn’t check whether a print is active (Timeout)'); if (yes === 'Save') await p.look('not-saved'); await sleep(150); eq(await sent(), [], yes); await p.tap('OK'); }
  await p.js(`fail=[['TURN_OFF_HEATERS','Heater bed is not there']]`); await ask('power("off")', 'Shut down Pi'); await p.see('Couldn’t turn off the heaters. Heater bed is not there'); await p.look('not-off'); await sleep(200); eq(await sent(), [], 'with the heaters on'); await p.tap('OK'); await p.see('Sleep now');
  // a Klipper that has stopped is started again without any of it
  await p.js(`fail=[['objects.query','Timeout']];sim.shutdown('Timer too close');calls.length=0`); await p.see('Timer too close'); await p.tap('Restart firmware'); await p.see('is starting'); eq(await sent(), ['printer.firmware_restart'], 'a restart');
});
// --- a print that a host streams: print_stats stays at standby, the changer says it
const hostOn = (p, on = true) => p.js(`sim.hostJob(${on})`);
await test('103, 104: a print of a host locks what moves, starts or ends', 'speed=4', async (p) => {
  await spy(p); await hostOn(p);
  // Control: nothing moves, the motors stay on, and STOP stays
  await p.tap('Control'); await p.see('Manual movement is disabled during a print'); await dead(p, 'Motors off'); await p.find('STOP'); await p.look('host-control');
  await p.js(`calls.length=0;dockside.acts.motors();dockside.acts.home();dockside.acts.jog('X1')`); await sleep(300); eq(await calls(p, '/M84|SCREEN_/'), [], 'from Control');
  // Files: no second print, and no tool mapping is sent for one
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Print in progress'); await dead(p, 'Start print'); await p.look('host-file');
  await p.js(`calls.length=0;dockside.acts.start('cable_clip_4x.gcode')`); await sleep(400); eq(await calls(p, '/M86[34]|print\\.start|PRINT_AFTER/'), [], 'a start while a host prints');
  // ... also one that a host begins after the page said Ready, before the screen heard of it
  // (a print of a host takes the plate too)
  await hostOn(p, false); await p.see('Is the plate clear?'); await p.tap('Plate is clear'); await p.see('Ready to print'); await p.js(`window.pub=sim.publish;sim.publish=()=>{};sim.hostJob(true);calls.length=0`); await p.tap('Start print'); await sleep(600);
  eq([await calls(p, '/M86[34]|print\\.start/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'a start as a host print begins'); await p.js('sim.publish=pub'); await p.see('Print in progress'); await sleep(600);
  await p.js(`sim.hostJob(false)`); await p.see('Is the plate clear?'); await p.tap('Plate is clear'); await p.see('Ready to print'); await p.js(`sim.publish=()=>{};sim.hostJob(true);calls.length=0`); await p.tap('Start later'); await p.tap('1 h'); await sleep(600); eq(await calls(p, '/M86[34]|PRINT_AFTER/'), [], 'scheduled as a host print begins'); await p.js('sim.publish=pub'); await p.js(`dockside.set({sheet:null})`);
  // Settings: the buttons are off, and a question that was open checks again
  await p.tap('Settings'); await dead(p, 'Shut down Pi'); await p.look('host-settings');
  for (const k of ['off', 'reboot', 'klipper']) { await p.js(`calls.length=0;dockside.acts.power('${k}')`); await p.tap({ off: 'Shut down Pi', reboot: 'Restart Pi', klipper: 'Restart Klipper' }[k]); await p.see('Print in progress. Restart or shutdown canceled.'); await sleep(300); eq(await calls(p, '/TURN_OFF|machine\\.|firmware_restart/'), [], k); }
  // a print that a host begins while the heaters go off
  await hostOn(p, false); await p.js(`window.T=sim.TURN_OFF_HEATERS;sim.TURN_OFF_HEATERS=async function(){await T.call(sim);sim.hostJob(true)};calls.length=0;dockside.acts.power('off')`); await p.see('Shut down the Raspberry Pi?'); await p.js('dockside.acts.yes()'); await p.see('A print started after the heaters turned off');
  eq(await calls(p, '/machine\\./'), [], 'shut down as a host print began'); await p.js('sim.TURN_OFF_HEATERS=T');
  // a changer that does not answer whether a print runs: nothing is done
  await hostOn(p, false); await p.js(`(()=>{const a=sim.answer.bind(sim);window.mute=true;sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='printer.objects.query'&&window.mute&&r.status.indx_toolchanger){r.status.indx_toolchanger={tool:r.status.indx_toolchanger.tool}}return r}})()`);
  await p.js(`calls.length=0;dockside.acts.power('reboot')`); await p.see('Restart the Raspberry Pi?'); await p.js('dockside.acts.yes()'); await p.see('tool changer status unavailable'); eq(await calls(p, '/machine\\./'), [], 'unknown');
  // ... nor a start or a schedule (an answer without it leaves the idle of before)
  await p.tap('OK'); await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); if (await p.js(`document.body.innerText.includes('Is the plate clear?')`)) await p.tap('Plate is clear'); await p.see('Ready to print');
  await p.js('calls.length=0'); await p.tap('Start print'); await p.see('Couldn’t check whether a print is active'); await p.tap('OK'); await p.tap('Start later'); await p.tap('1 h'); await p.see('Print wasn’t scheduled'); await p.tap('OK');
  eq(await calls(p, '/M86[34]|print\\.start|PRINT_AFTER/'), [], 'a start without an answer'); await p.js('window.mute=false');
});
await test('102: a lost nozzle while a host prints, without a pause', 'speed=2', async (p) => {
  const lose = () => p.js(`(()=>{const tc=sim.o.indx_toolchanger;sim.hold(-1);sim.o.extruder.target=0;tc.notice='The head lost the nozzle of T1'})()`);
  await p.js('sim.hold(1)'); await hostOn(p); await p.js(`(()=>{const P=sim.PAUSE.bind(sim);window.ok=false;sim.PAUSE=async()=>{if(!window.ok)throw new Error('Pause failed');await P()}})()`); await lose(); await p.see('The print is still running'); await sleep(1600);
  const t = await p.text(); if (/is paused|by hand|pick it up/i.test(t)) throw new Error('It sends a hand into a printer that a host prints with'); await dead(p, 'Pick up T'); await p.look('lost-host');
  // a pause that fails, then one that the printer makes
  await p.tap('Pause the print'); await p.see('Pause failed'); await sleep(1200); await dead(p, 'Pick up T'); await p.js('window.ok=true'); await p.ready('Pause the print'); await p.tap('Pause the print'); await p.ready('Pick up T'); await p.see('The print is paused.');
  // the head moves again while the question is open
  await p.js(`(()=>{const t=sim.tick.bind(sim);sim.tick=(d)=>{t(d);if(window.drive)sim.o.motion_report.live_velocity=50};window.drive=true})()`); await p.see('Recovery will continue once motion stops'); await dead(p, 'Pick up T'); await p.js('window.drive=false'); await p.ready('Pick up T');
  // a pause that the printer does not say: unknown, so nobody reaches in
  await p.js(`delete sim.o.pause_resume.is_paused;sim.sent.pause_resume={}`); await p.js(`dockside.s.p.pause_resume={};dockside.set({})`); await sleep(1500); await dead(p, 'Pick up T');
});
await test('117: a bed level that fails leaves heat it did not set', 'speed=8', async (p) => {
  await spy(p);
  // the bed was at 60 before: a refused first move turns nothing off
  await p.js(`sim.o.heater_bed.target=60;sim.o.extruder.target=sim.o.indx_toolchanger.targets[Math.max(0,sim.o.indx_toolchanger.tool)]=220;fail.push(['^SCREEN_HOME','Not now'])`); await bedLevel(p); await p.tap('Start'); await p.see('No result', 40000); await sleep(400);
  eq([await calls(p, '/^M140 S0$|TARGET=0/'), (await heat(p)).slice(0, 2)], [[], [220, 60]], 'heat from before'); await p.tap('Back to calibration');
  // a host that begins to print while it fails keeps its heat
  await p.js(`fail.length=0;sim.o.heater_bed.target=0;sim.BED_MESH_CALIBRATE=async()=>{sim.hostJob(true);throw new Error('Probe failed')};calls.length=0`); await bedLevel(p); await p.tap('Start'); await p.see('No result', 40000); await sleep(400);
  eq(await calls(p, '/^M140 S0$|TARGET=0/'), [], 'a host print began');
  // ... and while it runs nothing starts
  await p.tap('Back to calibration'); await p.tap('7 Bed mesh').catch(() => {}); await dead(p, 'Start'); await p.js(`calls.length=0;dockside.acts.calrun()`); await sleep(400); eq(await calls(p, '/SCREEN_|M190|BED_MESH/'), [], 'a calibration in a host print');
});
await test('105: a print of a host takes the plate', 'speed=4', async (p) => {
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Ready to print');
  await hostOn(p); await p.see('Print in progress'); await hostOn(p, false); await p.see('Is the plate clear?'); eq(await p.js('dockside.s.plate.clear'), false, 'the plate after a host print');
});
await test('105: a print while the screen was off takes the plate', 'speed=3', async (p) => {
  const clear = () => p.js('dockside.s.plate.clear'), done = async () => { await p.sim('print'); await p.see('Printing'); for (let i = 0; i < 4; i++) { await p.sim('skip'); await sleep(250); } await p.see('Finished'); };
  await done(); await p.tap('Plate is clear'); await p.see('The plate is clear'); const d = await p.js('sim.o.print_stats.total_duration');
  // the same file again, as long, while the screen is off
  await p.sim('offline'); await p.see('Printer connection lost'); await p.js(`sim.scenarios.print();sim.finish('complete');sim.o.print_stats.total_duration=${d}`); eq(await p.js('sim.o.print_stats.job_count'), 2, 'the second print');
  await p.gone('Printer connection lost'); await sleep(600); eq(await clear(), false, 'after the same file again'); await p.see('Remove the print from the plate'); await p.look('plate-offline-again');
  // a host's print that was over before the screen came back
  await p.tap('Plate is clear'); await p.see('The plate is clear'); await p.sim('offline'); await p.see('Printer connection lost'); await p.js('sim.hostJob(true);sim.hostJob(false)'); await p.gone('Printer connection lost'); await sleep(600); eq(await clear(), false, 'after a host print');
  // another start of Klipper: nobody knows what ran before it
  await p.tap('Plate is clear'); await p.see('The plate is clear'); await p.js('sim.restart()'); await p.see('is starting'); await p.gone('is starting'); await sleep(600); eq(await clear(), false, 'after a restart');
  // and nothing else takes it: a reconnect alone keeps it
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.tap('Plate is clear'); await p.see('Ready to print'); await p.sim('offline'); await p.see('Printer connection lost'); await p.gone('Printer connection lost'); await sleep(600); eq(await clear(), true, 'after a reconnect alone'); await p.see('Ready to print');
});
await test('106: the bed map after G92 and SET_GCODE_OFFSET', 'speed=4', async (p) => {
  await spy(p); const at = () => p.js(`(()=>{const r=document.querySelector('.bed .area').getBoundingClientRect();return[r.x+r.width*.25,r.y+r.height*.25]})()`), where = () => p.js('sim.machine().slice(0,2).map(Math.round)');
  await p.tap('Control'); await p.tap('Home Hold'); await p.gone('Not homed'); await sleep(300);
  for (const [what, cmd] of [['G92', 'G92 X85 Y125'], ['SET_GCODE_OFFSET', 'SET_GCODE_OFFSET X=12 Y=-7']]) {
    await p.js(`sim.script('G90\\nG1 X125 Y105')`); await sleep(600); await p.js(`sim.script('${cmd}')`); await sleep(500);
    await p.js('calls.length=0'); const [x, y] = await at(); await p.touch(x, y, 650); await sleep(1400);
    const [mx, my] = await where(); if (Math.abs(mx - 64) > 4 || Math.abs(my - 152) > 4) throw new Error(`${what}: the head went to ${mx} ${my}, ${JSON.stringify(await calls(p, '/SCREEN_MOVE/'))}`);
    await p.js(`sim.script('G92 X'+sim.machine()[0]+' Y'+sim.machine()[1])`); await p.js('sim.shift=[0,0,0,0]'); await sleep(300);
  }
  // where the head is on the machine is not known: nothing moves by the map or the arrows
  await p.js(`(()=>{sim.publish=()=>{};delete dockside.s.p.gcode_move.position;dockside.set({})})()`); await p.see('Printhead position unknown'); eq(await p.js(`[...document.querySelectorAll('.jog')].filter(b=>!b.disabled).length`), 0, 'arrows that can be pressed'); await p.look('map-unknown');
  await p.js('calls.length=0'); const [x, y] = await p.js(`(()=>{const r=document.querySelector('.map svg').getBoundingClientRect();return[r.x+r.width*.3,r.y+r.height*.3]})()`); await p.touch(x, y, 650); await sleep(800); eq(await calls(p, '/SCREEN_MOVE/'), [], 'without a position');
});
await test('111: STOP ends a start that waits for the printer', 'speed=4', async (p) => {
  await spy(p); await p.js(`(()=>{const a=sim.answer.bind(sim);window.hold=false;sim.answer=async(m,q)=>{if(m==='server.files.list'&&window.hold){window.held=true;await new Promise(r=>window.letGo=r)}return a(m,q)}})()`);
  const press = async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.see('Ready to print'); await p.js('window.held=false;window.hold=true;calls.length=0'); await p.tap('Start print'); for (let i = 0; i < 40 && !(await p.js('window.held')); i++) await sleep(100); eq(await p.js('window.held'), true, 'waits for the file list'); };
  const after = async (what) => { await p.js('window.hold=false;window.letGo()'); await sleep(900); eq([await calls(p, '/M86[34]|print\\.start/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], what); };
  // STOP that does not reach the printer
  await press(); await p.js(`fail.push(['emergency_stop','Printer did not answer'])`); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Couldn’t send STOP'); await after('after a STOP that failed'); await p.look('stop-start-failed');
  await p.js('fail.length=0;dockside.acts.unhalt()'); await p.see('STOP was pressed or the printer stopped before the print started'); await p.tap('OK');
  // STOP that does, and the printer started again before the answer
  await press(); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); await p.tap('Restart firmware'); await p.see('is starting'); for (let i = 0; i < 100 && (await p.js('dockside.s.klippy')) !== 'ready'; i++) await sleep(200); eq(await p.js('dockside.s.klippy'), 'ready', 'started again'); await after('after STOP and a restart'); await p.see('STOP was pressed or the printer stopped before the print started');
});
await test('107: a Cancel question for one print does not cancel the next of the same file', 'speed=2&scene=print', async (p) => {
  await spy(p); await p.see('Printing'); await p.ready('Cancel print'); await p.tap('Cancel print'); await p.see('Cancel this print?');
  // one ends and the next of the same file begins, between two statuses
  await p.js(`(()=>{const pub=sim.publish;sim.publish=()=>{};sim.finish('complete');sim.scenarios.print();sim.publish=pub;calls.length=0})()`); eq(await p.js('sim.o.print_stats.job_count'), 2, 'the next print');
  await sleep(600); await p.see('That print has ended'); await p.look('cancel-other-job'); await dead(p, 'Keep printing'); await p.js('dockside.acts.yes&&dockside.ui.sheet?.run&&dockside.acts.yes()'); await sleep(300);
  eq([await calls(p, '/print\\.cancel|CANCEL_PRINT/'), await p.js('sim.o.print_stats.state')], [[], 'printing'], 'the next print'); await p.tap('Close');
  // a pause and a resume are the same print
  await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js(`sim.script('PAUSE')`); await sleep(1500); await p.js(`sim.script('RESUME')`); await sleep(1500); await p.see('Cancel this print?'); await p.tap('Cancel print'); await p.see('Canceled');
});
await test('108: a delayed print whose file was sent again with its time kept', 'speed=3&tools=4', async (p) => {
  const set = () => p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), wait = async (f) => { await p.js(`dockside.acts.go('files')`); await p.tap(f); await p.tap('Start later'); await p.tap('4 h'); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); };
  await ear(p); await wait('m600_test, 9 min'); const before = await p.js(`dockside.s.files.find(f=>f.path==='m600_test.gcode')`);
  await p.js(`(()=>{const a=sim.answer.bind(sim),P='m600_test.gcode';sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='server.files.list')return r.map(f=>f.path===P?{...f,size:f.size+400}:f);if(m==='server.files.metadata'&&q.filename===P)return{...r,size:r.size+400,filament_type:'PETG'};return r};sim.notify('notify_filelist_changed',{})})()`); await sleep(600);
  const after = await p.js(`dockside.s.files.find(f=>f.path==='m600_test.gcode')`); eq([after.modified === before.modified, after.size - before.size], [true, 400], 'the same time, another size');
  await p.js('ran.length=0'); await p.tap('Plate is clear'); await p.see('m600_test won’t start automatically'); await p.see('The file has changed since you scheduled it'); eq([await set(), await ran(p, '/PRINT_AFTER FILE|M86[34]/')], ['', []], 'not set');
  // one that was kept before the size was: not known
  await p.tap('Close'); await wait('m600_test, 9 min'); await p.js(`(()=>{const rev=dockside.s.files.find(f=>f.path==='m600_test.gcode').modified;sim.db.plate={...sim.db.plate,wait:{...sim.db.plate.wait,rev}};dockside.s.plate.wait.rev=rev})()`); await p.tap('Plate is clear'); await p.see('Couldn’t verify whether the file has changed'); eq(await set(), '', 'a revision of before');
});
// (a newer printer gets the print's number with it)
const plain = (x) => x.replace(/^RESUME JOB=\d+$/, 'printer.print.resume');
await test('109: Resume after M25, after PAUSE, and unknown', 'speed=2&scene=print', async (p) => {
  await spy(p); await p.see('Printing'); const resume = async () => { await p.js('calls.length=0'); await p.ready('Resume'); await p.tap('Resume'); await sleep(900); return (await calls(p, '/^M24$|RESUME|print\\.resume/')).map(plain); };
  await p.js(`sim.script('M25')`); await p.see('Paused'); eq(await p.js('[sim.o.print_stats.state,sim.o.pause_resume.is_paused]'), ['paused', false], 'M25');
  eq(await resume(), ['M24'], 'after M25'); await p.see('Printing'); eq(await p.js('sim.o.print_stats.state'), 'printing', 'goes on');
  await p.js(`sim.script('PAUSE')`); await p.see('Paused'); eq(await resume(), ['printer.print.resume'], 'after PAUSE'); await p.see('Printing');
  await p.js(`sim.script('M25').then(()=>sim.script('PAUSE'))`); await p.see('Paused'); await sleep(900); eq(await resume(), ['printer.print.resume'], 'PAUSE after M25');
  await p.see('Printing'); await p.js(`sim.script('M25')`); await p.see('Paused'); await p.js(`fail.push(['objects.query','Timeout'])`); eq(await resume(), [], 'unknown'); await p.see('Couldn’t check how the print was paused'); eq(await p.js('sim.o.print_stats.state'), 'paused', 'still paused');
  // STOP while Resume waits for that answer, and STOP does not get through
  await p.tap('OK'); await p.js(`fail.length=0;(()=>{const a=sim.answer.bind(sim);window.wait=true;sim.answer=async(m,q)=>{if(m==='printer.objects.query'&&q.objects.pause_resume&&window.wait){window.held=true;await new Promise(r=>window.letGo=r)}return a(m,q)}})()`);
  await p.js('calls.length=0;window.held=false'); await p.ready('Resume'); await p.tap('Resume'); for (let i = 0; i < 40 && !(await p.js('window.held')); i++) await sleep(100);
  await p.js(`fail.push(['emergency_stop','Printer did not answer'])`); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Couldn’t send STOP'); await p.js('window.wait=false;window.letGo()'); await sleep(900);
  eq([await calls(p, '/^M24$|RESUME|print\\.resume/'), await p.js('sim.o.print_stats.state')], [[], 'paused'], 'after STOP');
});
await test('112: Manual feed of the tool that a print took', 'speed=6', async (p) => {
  await ear(p); await p.js(`sim.hold(3)`); await sleep(300);
  for (const kind of ['printing', 'paused']) {
    await p.js(`dockside.acts.go('home');dockside.acts.feed(3)`); await p.see('Manual feed'); await p.tap('Heat to 230 °C'); await p.ready('Turn off heater');
    await p.js(`(()=>{sim.begin({path:'cable_clip_4x.gcode',meta:{filament_weights:[0,0,0,1],estimated_time:999,first_layer_bed_temp:60,object_height:1,layer_height:.2}},.1);sim.hold(3);${kind === 'paused' ? "sim.o.pause_resume.is_paused=true;sim.o.print_stats.state='paused';" : ''}ran.length=0})()`);
    await p.see('A new print has started'); await dead(p, 'Turn off heater'); await p.js(`dockside.ui.sheet&&dockside.acts.feedheat(0)`); await sleep(300); eq(await ran(p, '/TARGET=0|SCREEN_FEED/'), [], kind); await p.look('feed-print-' + kind);
    await p.tap('Close'); await p.js(`sim.script('CANCEL_PRINT')`); await sleep(800);
  }
});
await test('110: a backup whose inlet sensor says it has no filament', 'speed=4', async (p) => {
  const pick = async () => { await p.tap('0 PLA'); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('then T2, 365 g'); await p.see('Ready to print'); }, inlet = (on) => p.js(`sim.o.indx_filament_sensors.filament_detected[2]=${on}`);
  await ear(p); await p.tap('Files'); await p.tap('runout_test'); await p.see('T0 has too little filament');
  // when it is chosen
  await inlet(false); await sleep(500); await p.tap('0 PLA'); await p.see('Tool 0 in the file'); await dead(p, 'Switch to T2'); await p.look('backup-no-inlet'); await p.tap('Done'); await inlet(true); await sleep(500);
  // after it was chosen
  await pick(); await inlet(false); await p.see('T0 has too little filament'); await p.see('no filament at its inlet'); await p.find('Print anyway'); await inlet(true); await sleep(500);
  // in the check right before the start, before the screen has heard of it
  await pick(); await p.js(`sim.publish=()=>{};sim.o.indx_filament_sensors.filament_detected[2]=false;ran.length=0`); await p.tap('Start print'); await p.see('The print settings changed'); await p.see('too little');
  eq([await ran(p, '/M864 J|SDCARD/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'sent');
});
await test('114: an offset warning that the start itself finds', 'speed=4', async (p) => {
  await ear(p); await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Ready to print');
  await p.js(`sim.publish=()=>{};sim.o.indx_nozzles.stale_offsets[1]=true;ran.length=0`); await p.tap('Start print'); await p.see('The print settings changed'); await p.see('Check offsets');
  eq([await ran(p, '/M86[34]|SDCARD/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'a new warning');
  // a warning that was there to see already: the start goes on
  await p.js('delete sim.publish'); await sleep(500); await p.see('Check offsets'); await p.tap('Start print'); await sleep(1500); eq(await p.js('sim.o.print_stats.state'), 'printing', 'a warning seen before');
});
await test('118: a spool that Filament DB does not have any more', 'speed=4&fdb=on', async (p) => {
  const read = async () => { await p.js('dockside.acts.fdbread()'); await sleep(700); }, roll = (n, f, sp) => p.js(`(()=>{const s=dockside.s;s.spools[${n}]={...(s.spools[${n}]||{}),name:'Galaxy Black',vendor:'Prusament',color:'#2f3137',left:300,db:{filament:'${f}',spool:'${sp}'}};dockside.set({})})()`);
  await p.js(`sim.fdb.items[0].spools[0].left_g=3`); await read(); await roll(0, 'fdb-pla-1', 'sp-1');
  await p.tap('Files'); await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.find('Print anyway');
  // gone from its list: 300 g from when it was chosen do not come back
  await p.js(`window.inv=sim.fdb.items;sim.fdb.items=[]`); await read(); await p.see('Amount unknown on T0'); await p.see('Spool not in Filament DB'); await p.find('Print anyway'); await p.look('fdb-spool-gone');
  if ((await p.text()).includes('300 g')) throw new Error('the weight from when it was chosen');
  // and back
  await p.js('sim.fdb.items=inv'); await read(); await p.see('T0 has too little filament');
  // a backup whose spool is gone covers nothing
  await p.tap('0 PLA'); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('Ready to print'); await roll(2, 'fdb-pla-2', 'sp-3'); await p.js(`sim.fdb.items=sim.fdb.items.filter(f=>f.id!=='fdb-pla-2')`); await read(); await p.see('T0 has too little filament');
});
await test('119: file details that say nothing of the tools', 'speed=4', async (p) => {
  await ear(p); await p.js(`(()=>{const a=sim.answer.bind(sim),P='cable_clip_4x.gcode';window.M=null;window.v=0;sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='server.files.list')return r.map(f=>f.path===P?{...f,modified:f.modified+window.v}:f);if(m==='server.files.metadata'&&q.filename===P&&window.M)return window.M;return r}})()`);
  const as = async (meta) => { await p.js(`window.M=${JSON.stringify(meta)};window.v++;sim.notify('notify_filelist_changed',{})`); await sleep(700); };
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Ready to print');
  for (const [what, meta] of [['an empty answer', {}], ['only the size and the time', { filename: 'cable_clip_4x.gcode', size: 1840220, modified: 1766000000 }]]) {
    await as(meta); await p.see('Couldn’t read this file'); await p.find('Try again'); await dead(p, 'Start print'); await dead(p, 'Start later'); await p.look('file-no-tools');
    await p.js(`ran.length=0;dockside.acts.start('cable_clip_4x.gcode')`); await sleep(500); eq(await ran(p, '/M86[34]|SDCARD|PRINT_AFTER/'), [], what);
  }
  // one that does say T0 alone
  await as({ referenced_tools: [0], filament_weights: [2], filament_type: 'PLA', estimated_time: 600 }); await p.see('Ready to print'); await p.find('0 PLA');
});
const till = async (p, what, ms = 8000) => { for (const end = Date.now() + ms; !(await p.js(what)); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); };
// The database takes nothing while the spool of a tool is forgotten, and the next try comes when the load is over
await test('130: a spool that could not be forgotten at once does not come back', 'speed=6', async (p) => {
  await spy(p); const kept = () => p.js(`[sim.spoolsKept[1]?.name??null,dockside.s.spools[1]?.name??null]`), refuse = () => p.js(`fail.push(['post_item','Disk full'],['delete_item','Disk full'])`), again = () => p.js(`fail.length=0`);
  const old = `{type:'PLA',name:'Old Red',vendor:'Example',color:'#aa0000'}`, name = (x) => p.js(`sim.keepSpool(1,{type:'PLA',name:'${x}',color:'#112233'});sim.script('SET_FILAMENT_SPOOL TOOL=1 NAME="${x}" COLOR=112233')`);
  const load = async () => { await p.js(`void sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await p.see('Push the filament'); await till(p, 'sim.o.indx_filament_sensors.filament_detected[1]'); await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await p.see('Did filament'); await p.js(`void sim.script('_LOAD_FILAMENT_DONE')`); await sleep(700); };
  const start = async () => { await p.js(`dockside.setSpool(1,${old})`); await sleep(300); eq(await kept(), ['Old Red', 'Old Red'], 'before'); await refuse(); };
  // led from elsewhere, and nobody names what was loaded
  await start(); await load(); eq((await kept())[0], 'Old Red', 'refused until the load is over'); await again(); await sleep(6000); eq(await kept(), [null, null], 'forgotten all the same');
  // the same, and another screen named it before the next try: that name stays
  await start(); await load(); await name('Named There'); await sleep(300); await again(); await sleep(6000); eq(await kept(), ['Named There', 'Named There'], 'named meanwhile');
  // the same spool goes in again, and is named again
  await start(); await load(); await p.js(`sim.keepSpool(1,${old});sim.script('SET_FILAMENT_SPOOL TOOL=1 NAME="Old Red" VENDOR=Example COLOR=aa0000')`); await sleep(300); await again(); await sleep(6000); eq(await kept(), ['Old Red', 'Old Red'], 'the same spool, named again');
  // forgotten at the unload, and loaded and named elsewhere before the next try
  await start(); await p.js(`void sim.script('UNLOAD_FILAMENT TOOL=1')`); await till(p, `dockside.s.p.filaments.loaded[1]==='---'`); await sleep(900); eq((await kept())[0], 'Old Red', 'the unload was refused too'); await load(); await name('Named After'); await sleep(300); await again(); await sleep(6000); eq(await kept(), ['Named After', 'Named After'], 'after an unload');
  // the wish to forget the old one reaches the database late, when the load is over and another screen has named the new one: it takes away the old one only
  await p.js(`(()=>{const c=sim.call;window.letIn=null;sim.call=async(m,q)=>{if(!window.letIn&&/(delete|post)_item/.test(m)&&/^tool_spools/.test(q.key))await new Promise(f=>window.letIn=f);return c.call(sim,m,q)}})()`); await p.js('window.letIn=()=>{}'); await p.js(`dockside.setSpool(1,${old})`); await sleep(400); await p.js('window.letIn=null'); await load(); await till(p, 'window.letIn'); eq((await kept())[0], 'Old Red', 'held back'); await name('Named First'); await sleep(300); await p.js('letIn()'); await sleep(1500); eq(await kept(), ['Named First', 'Named First'], 'a wish that comes late'); eq(await p.js(`Object.entries(sim.db.tool_spools).filter(([k,x])=>/^1_/.test(k)&&x.spool.name==='Old Red').length`), 0, 'and the old one is gone');
  // another screen had named a spool that this one has not read yet: that one is over too
  await start(); await again(); await sleep(900); await p.js(`sim.keepSpool(1,{type:'PLA',name:'Not Read Here',color:'#0000aa',left:400})`); eq(await kept(), ['Not Read Here', 'Old Red'], 'not read here'); await load(); await sleep(1500); eq(await kept(), [null, null], 'one that was not read here');
  // ... and it finds out late what there is to forget: the load is over, the new one is named in the database, and the printer has not heard of it yet
  await p.js(`dockside.setSpool(1,${old})`); await sleep(1200); await p.js(`(()=>{const c=sim.call;window.letRead=null;let on=true;sim.call=async(m,q)=>{if(on&&/get_item/.test(m)&&q.key==='tool_spools'){on=false;await new Promise(f=>window.letRead=f)}return c.call(sim,m,q)}})()`);
  await load(); await till(p, 'window.letRead'); await p.js(`sim.keepSpool(1,{type:'PLA',name:'Named Second',color:'#112233'})`); await p.js('letRead()'); await sleep(1500); eq(await p.js('sim.spoolsKept[1]?.name'), 'Named Second', 'not taken for an old one'); await name('Named Third'); await sleep(1500); eq(await kept(), ['Named Third', 'Named Third'], 'and it is read');
  // the connection is lost, and a load has begun and was fed when it is back
  await p.js(`dockside.setSpool(1,${old})`); await sleep(400); await p.js(`sim.up=false;sim.emit('close');void sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); const lf = `sim.o['gcode_macro LOAD_FILAMENT']`;
  await till(p, `${lf}.waiting&&sim.o.indx_filament_sensors.filament_detected[1]`); await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await till(p, `${lf}.check`); eq((await kept())[0], 'Old Red', 'nobody was there'); await p.js('sim.start()'); await till(p, 'dockside.s.synced', 20000); await sleep(800); eq(await kept(), [null, null], 'forgotten when the connection is back'); await p.js(`void sim.script('_LOAD_FILAMENT_DONE')`); await sleep(2500); eq(await kept(), [null, null], 'and after the load');
});
// STOP that does not reach the printer, while something waits for an answer: "held" is a request that is held back
const holdBack = (p, re) => p.js(`(()=>{const c=sim.call;window.held=0;window.letGo=()=>{};let on=true;sim.call=async(m,q)=>{const t=m+' '+JSON.stringify(q||{});const r=c.call(sim,m,q);if(on&&${re}.test(t)){on=false;window.held++;await new Promise(f=>window.letGo=f)}return r}})()`);
const stopFails = async (p) => { await p.js(`fail.push(['emergency_stop','Printer did not answer'])`); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Couldn’t send STOP'); };
const holds = async (p) => { for (let i = 0; i < 80 && !(await p.js('held')); i++) await sleep(100); eq(await p.js('held'), 1, 'waits for the answer'); };
await test('113: a spool list that could not be read is not written over', 'speed=4', async (p) => {
  await spy(p); const names = () => p.js('[sim.spoolsKept[1]?.name,sim.spoolsKept[2]?.name]'), put = (n, name) => p.js(`dockside.setSpool(${n},{name:'${name}',type:'PLA',color:'#118899',left:700})`);
  // another screen has saved another spool for T2 meanwhile
  await p.js(`sim.keepSpool(2,{name:'Other Red',type:'PLA',color:'#c0392b',left:500})`);
  await p.js(`fail.push(['get_item','Timeout'])`); await put(1, 'New Teal'); await sleep(800);
  // (each tool has its own record: naming one needs no list, and leaves the others alone)
  eq(await names(), ['New Teal', 'Other Red'], 'saved, with the other screen’s'); await p.js('fail.length=0');
  // a write that fails is not taken for one that worked
  await p.js(`fail.push(['post_item','Disk full'])`); await put(1, 'Newer Blue'); await sleep(800); await p.see('Filament not saved'); await p.look('spool-unsaved'); eq((await names())[0], 'New Teal', 'not saved yet'); await p.see('Newer Blue'.slice(0, 5)).catch(() => {});
  eq(await p.js('dockside.s.spools[1].name'), 'Newer Blue', 'kept here'); await p.js('fail.length=0'); await sleep(6000); eq((await names())[0], 'Newer Blue', 'saved later');
  // a choice of a moment (an unload in M600) that is over before it could be saved: the retry leaves the other screen's
  await p.js(`window.ok=true;fail.push(['post_item','Disk full'])`); await p.js(`dockside.setSpool(2,null,()=>window.ok)`); await sleep(800);
  await p.js(`window.ok=false;sim.keepSpool(2,{name:'Replacement Gray',type:'PLA',color:'#888888',left:900});fail.length=0`); await sleep(6000); eq((await names())[1], 'Replacement Gray', 'a choice that was over');
  // ... and a save of another tool before that retry does not write it either
  await p.js(`window.ok=true;fail.push(['post_item','Disk full'])`); await p.js(`dockside.setSpool(2,null,()=>window.ok)`); await sleep(800);
  await p.js(`window.ok=false;sim.keepSpool(2,{name:'Replacement Gray',type:'PLA',color:'#888888',left:900});fail.length=0`); await put(1, 'Other Tool Blue'); await sleep(800);
  eq(await names(), ['Other Tool Blue', 'Replacement Gray'], 'a save of another tool');
  // a filament that is edited while its choice waits to be saved: the edit is what is saved
  await p.js(`fail.push(['post_item','Disk full'])`); await p.js(`dockside.setSpool(1,{id:'own-edit',name:'Before Edit',type:'PLA',color:'#123456',left:700})`); await sleep(800); await p.js('fail.length=0');
  await p.js(`dockside.renameSpools({id:'own-edit',name:'After Edit',vendor:'',color:'#654321'})`); await sleep(6500);
  eq([await p.js('[sim.spoolsKept[1]?.name,sim.spoolsKept[1]?.color]'), await p.js('dockside.s.spools[1].name')], [['After Edit', '#654321'], 'After Edit'], 'an edit of a choice that waits');
  // ... also when the edit itself can not read the list: the printer still hears of it when the choice is saved
  await p.js(`fail.push(['post_item','Disk full'])`); await p.js(`dockside.setSpool(1,{id:'own-edit2',name:'Second Before',type:'PLA',color:'#123456',left:700})`); await sleep(800);
  await p.js(`fail.length=0;fail.push(['get_item','Timeout'])`); await p.js(`dockside.renameSpools({id:'own-edit2',name:'Second After',vendor:'',color:'#abcdef'})`); await sleep(500); await p.js('fail.length=0;calls.length=0'); await sleep(6500);
  eq([await p.js('sim.spoolsKept[1]?.name'), (await calls(p, '/SET_FILAMENT_SPOOL TOOL=1/')).some((c) => /Second After/.test(c) && /ABCDEF/i.test(c))], ['Second After', true], 'the printer told of the edit');
  // ... and when it is edited while its first save is under way, which works, and only the edit's own read fails
  await p.js(`(()=>{const a=sim.answer.bind(sim);let k=0;window.second=true;sim.answer=async(m,q)=>{if(m==='server.database.get_item'&&q.key==='tool_spools'&&window.second&&++k===1){window.second=false;throw new Error('Timeout')}return a(m,q)}})()`);
  await p.js(`calls.length=0;dockside.setSpool(1,{id:'own-edit3',name:'Third Before',type:'PLA',color:'#123456',left:700});dockside.renameSpools({id:'own-edit3',name:'Third After',vendor:'',color:'#fedcba'})`); await sleep(3500);
  eq([await p.js('window.second'), await p.js('sim.spoolsKept[1]?.name'), (await calls(p, '/SET_FILAMENT_SPOOL TOOL=1/')).some((c) => /Third After/.test(c) && /FEDCBA/i.test(c))], [false, 'Third After', true], 'an edit during the first save');
  // a spool that is forgotten when a load begins, and the answer to that comes when the load is over and another screen has named the new one: the printer keeps that name
  await p.js(`calls.length=0;window.ok=true;sim.script('SET_FILAMENT_SPOOL TOOL=2 VENDOR="Elsewhere" NAME="Named There" COLOR=112233')`); await sleep(500); await holdBack(p, '/(post|delete)_item.*tool_spools\\.2/'); await p.js(`void dockside.setSpool(2,null,()=>window.ok)`); await holds(p); await p.js(`calls.length=0;window.ok=false;sim.keepSpool(2,{name:'Named There',type:'PLA',color:'#112233'});letGo()`); await sleep(900);
  eq([await calls(p, '/SET_FILAMENT_SPOOL/'), await p.js('sim.o.filaments.slots[2].name'), await p.js('dockside.s.spools[2]?.name')], [[], 'Named There', 'Named There'], 'an answer after its moment');
  // the connection goes while a save waits: the choice stays on the screen, and is saved when it is back
  await p.js(`fail.push(['post_item','Disk full'])`); await put(1, 'Kept Green'); await sleep(800); await p.sim('offline'); await p.see('Printer connection lost'); await p.js('fail.length=0');
  await p.gone('Printer connection lost'); await sleep(2500); eq([await p.js('dockside.s.spools[1].name'), (await names())[0]], ['Kept Green', 'Kept Green'], 'after the connection came back');
});
await test('115: the bed mesh result is what the printer measured', 'speed=8', async (p) => {
  await spy(p); const want = () => p.js('(()=>{const v=sim.o.bed_mesh.probed_matrix.flat();return (Math.max(...v)-Math.min(...v)).toFixed(2)})()'), again = async () => { await p.js('dockside.set({cal:null})'); await bedLevel(p); await p.tap('Start'); };
  // the status comes after the end of the script, and the screen has an older bed
  await p.js(`sim.o.bed_mesh.probed_matrix=[[]];dockside.s.p.bed_mesh={...dockside.s.p.bed_mesh,probed_matrix:[[0,0.9],[0.1,0.2]]};window.pub=sim.publish;sim.publish=()=>{}`);
  await bedLevel(p); await p.tap('Start'); await p.see('height difference', 60000); const d = await want(); if (d === '0.00' || d === '0.90') throw new Error('the simulated mesh ' + d); await p.see(`${d} mm height difference`); await p.look('bed-result-late'); await p.js('sim.publish=pub');
  // it can not be read: no number
  await p.js(`(()=>{const B=sim.BED_MESH_CALIBRATE;window.B=B;sim.BED_MESH_CALIBRATE=async function(a){await B.call(sim,a);fail.push(['objects.query','Timeout'])}})()`); await again(); await p.see('No measurements received', 60000); await p.gone('mm height difference'); await p.js('fail.length=0');
  // a bed that is flat says so
  await p.js(`sim.BED_MESH_CALIBRATE=async function(a){await window.B.call(sim,a);sim.o.bed_mesh.probed_matrix=sim.o.bed_mesh.probed_matrix.map(r=>r.map(()=>0))}`); await again(); await p.see('0.00 mm height difference', 60000);
});
await test('autoload: a material in the offer leads on to its vendor and color, and loads nothing yet', 'speed=3', async (p) => {
  await ear(p); await p.sim('push'); await p.see('Choose the material'); await sleep(550); await p.tap('PETG'); await p.see('Which filament is in tool 6?'); await sleep(600);
  eq([await ran(p, '/LOAD/'), await p.js('sim.o.filaments.loaded[6]'), await p.js(`document.querySelector('.types .on').innerText`)], [[], '---', 'PETG'], 'nothing sent, and that material is chosen'); await p.look('autoload-type');
  await p.tap('Back'); await p.see('Choose the material'); await p.tap('PLA'); await p.see('Which filament is in tool 6?'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(550); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await p.tap('Done');
  eq([await ran(p, '/LOAD_FILAMENT TOOL|AUTOLOAD_LOAD/'), await p.js('sim.spoolsKept[6].name')], [['_AUTOLOAD_LOAD TOOL=6 OFFER=41 FILAMENT=PLA'], 'Teal'], 'loaded once, with its color');
});
// (with a printer from before #417, which notes the material when the load begins: see 417 for the newer one)
await test('a load that is aborted leaves the tool empty', 'speed=3&port=before', async (p) => {
  const has = (n) => p.js(`[sim.o.filaments.loaded[${n}],sim.spoolsKept[${n}]??null]`), clears = () => ran(p, '/CLEAR_FILAMENT/'); await ear(p);
  // from the printer's offer, with the filament still at the sensor: the offer does not come back by itself
  await p.sim('push'); await p.see('Choose the material'); await sleep(550); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6'); await sleep(900); eq((await has(6))[0], 'PLA', 'noted when the load begins');
  await p.tap('Abort'); await p.see('Tool 6 is marked as empty'); await sleep(600); eq([await has(6), await clears()], [['---', null], ['CLEAR_FILAMENT TOOL=6']], 'after the offer'); await p.see('Filament in'); await p.look('abort-empty');
  // from the tool's own page
  await p.js('ran.length=0'); await p.tap('6 Active'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6'); await sleep(900); await p.tap('Abort'); await p.see('Ready'); await sleep(900); eq([await has(6), await clears()], [['---', null], ['CLEAR_FILAMENT TOOL=6']], 'from its page');
  // an Abort that the printer does not take: the load goes on, and nothing is cleared
  await p.js(`ran.length=0;window.A=sim._LOAD_FILAMENT_ABORT;sim._LOAD_FILAMENT_ABORT=async()=>{throw new Error('This button is from the prompt of an earlier load')}`); await p.tap('6 Active'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6'); await sleep(900); await p.tap('Abort'); await p.see('an earlier load'); await sleep(600); eq([(await has(6))[0], await clears()], ['PLA', []], 'refused');
  // one that comes after somebody else has finished that load: the tool is loaded, and stays so
  await p.js(`sim._LOAD_FILAMENT_ABORT=async function(){this.end();this.o['gcode_macro LOAD_FILAMENT'].waiting=false;this.respond('echo: There is no load to abort')}`); await p.ready('Abort'); await p.tap('Abort'); await sleep(1500); eq([(await has(6))[0], await clears()], ['PLA', []], 'too late');
  // ... and that Abort is over with: another load of that tool, begun and aborted elsewhere, clears nothing here
  await p.js(`sim._LOAD_FILAMENT_ABORT=A;dockside.set({flow:null})`); for (const pause of [0, 3500]) { await sleep(pause); await p.js(`sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA')`); await p.see('Load PLA into tool 6'); await sleep(400); await p.js(`sim.script('_LOAD_FILAMENT_ABORT')`); await sleep(1200); eq([(await has(6))[0], await clears()], ['PLA', []], 'aborted elsewhere, ' + pause); }
});
await test('an abort of a load that began elsewhere, in a tool with filament, clears nothing', 'speed=4&port=before', async (p) => {
  await ear(p); await p.js(`sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await p.see('into tool 1', 20000); await sleep(900); await p.tap('Abort'); await p.see('Ready'); await sleep(900);
  // (the material stays.  Which spool it is is not known any more: the printer forgets that when a load begins, and so do the screens)
  eq([await p.js('sim.o.filaments.loaded[1]'), await p.js('sim.spoolsKept[1]'), await ran(p, '/CLEAR_FILAMENT/')], ['PLA', null, []], 'its material');
});
await test('a tool with no filament in it is marked as empty from its page', 'speed=4', async (p) => {
  const has = (n) => p.js(`[sim.o.filaments.loaded[${n}],sim.spoolsKept[${n}]??null]`), row = () => p.js(`document.querySelector('.dlg [data-act=forget] span')?.innerText`); await ear(p);
  // its sensor sees none
  await p.js('sim.o.indx_filament_sensors.filament_detected[1]=false'); await sleep(500); await p.tap('1 PLA'); await p.see('No filament at sensor'); await p.look('tool-no-filament'); await p.tap('No filament at sensor'); await p.see('Mark tool 1 as empty?'); await p.see('PLA, Lipstick Red'); await p.see('Nothing moves or heats'); await p.look('tool-forget');
  await p.tap('Back'); await sleep(400); eq([(await has(1))[0], await ran(p, '/./')], ['PLA', []], 'asked only');
  await p.tap('1 PLA'); await p.tap('No filament at sensor'); await p.see('Mark tool 1 as empty?'); await p.tap('Mark as empty'); await p.see('Tap to load'); await sleep(500); eq([await has(1), alone(await ran(p, '/./'))], [['---', null], ['CLEAR_FILAMENT TOOL=1']], 'cleared, and nothing else sent');
  await p.tap('1 Empty'); await p.see('Load'); eq(await row() ?? null, null, 'nothing to clear'); await p.tap('Close');
  // its sensor sees some: it says so, and points to Unload.  One without a sensor that works: just asked
  await p.tap('2 PLA'); eq(await row(), 'Nothing in this tool?', 'with filament'); await p.tap('Nothing in this tool?'); await p.see('still sees filament in this tool'); await p.see('use Unload'); await p.look('tool-forget-seen'); await p.tap('Back');
  await p.js('sim.cal.sensors[2]=false;sim.o.indx_filament_sensors.filament_detected[2]=false'); await sleep(500); await p.tap('2 PLA'); eq(await row(), 'Nothing in this tool?', 'no sensor'); await p.tap('Nothing in this tool?'); await p.see('Nothing moves or heats'); if ((await p.text()).includes('still sees filament')) throw new Error('a sensor that is not calibrated'); await p.js('ran.length=0');
  // a load of it begins elsewhere while it is asked: its material stays
  await p.js(`window.yes=dockside.ui.sheet.run;sim.script('LOAD_FILAMENT TOOL=2 FILAMENT=PLA')`); await p.see('Load PLA into tool 2', 20000); await p.js('yes()'); await sleep(500); eq([(await has(2))[0], await ran(p, '/CLEAR_FILAMENT/')], ['PLA', []], 'a load meanwhile');
  await p.js(`sim.script('_LOAD_FILAMENT_ABORT')`); await sleep(1500); await p.js(`ran.length=0;dockside.set({flow:null,sheet:null});dockside.acts.forget(2)`); await p.see('Mark tool 2 as empty?');
  // a print begins while it is asked
  await p.sim('print'); await p.see('A new print has started'); await p.js('dockside.acts.yes()'); await sleep(300); eq([(await has(2))[0], await ran(p, '/CLEAR_FILAMENT/')], ['PLA', []], 'in a print');
});
await test('a printer without CLEAR_FILAMENT', 'speed=4', async (p) => {
  await p.js(`dockside.s.cmds=new Set([...dockside.s.cmds].filter(c=>c!=='CLEAR_FILAMENT'));dockside.set({})`); await p.tap('1 PLA'); await p.see('Manual feed'); if ((await p.text()).includes('Mark as empty')) throw new Error('offered'); 
});
await test('126: STOP ends a calibration that waits, also when STOP fails', 'speed=8', async (p) => {
  await spy(p); const after = async (what) => { await p.js('calls.length=0;letGo()'); await sleep(1500); eq(await calls(p, '/SCREEN_|INDX_|M190|BED_MESH|PROBE/'), [], what); await p.js('fail.length=0;dockside.acts.unhalt()'); await p.see('STOP was pressed'); await p.see('No more commands were sent'); };
  // pressure advance of several tools, between the pick and the heat
  await holdBack(p, '/objects.query.*active_tool.*has_parameters/'); await cal(p, '9 Pressure advance'); await p.tap('Measure 7 tools'); await holds(p); await stopFails(p); await after('pressure advance, held'); await p.look('cal-stopped'); eq((await heat(p))[0], 0, 'nothing heats');
  // ... and while the first tool is measured: the command ends, the next tool is not begun, and nothing parks
  await p.js(`dockside.set({cal:null});sim.INDX_PA_CALIBRATE=()=>new Promise(r=>window.letGo=r)`); await cal(p, '9 Pressure advance'); await p.tap('Measure 7 tools'); await p.js('held=0'); for (let i = 0; i < 80 && !(await calls(p, '/INDX_PA_CAL/')).length; i++) await sleep(100); await sleep(300); await stopFails(p); await after('during the first tool');
  // the bed, cold
  await p.js(`dockside.set({cal:null});sim.o.heater_bed.temperature=25;sim.o.heater_bed.target=0`); await sleep(300); await holdBack(p, '/objects.query.*heater_bed/'); await bedLevel(p); await p.tap('Cold'); await p.tap('Start'); await holds(p); await stopFails(p); await after('cold bed');
});
await test('127: STOP ends a restart or shutdown that waits', 'speed=4', async (p) => {
  await spy(p); const sent = () => calls(p, '/machine\\.|restart|SAVE_CONFIG/');
  // STOP works, and the answer that no print runs comes after it: the printer stays stopped
  await holdBack(p, '/objects.query.*print_stats/'); await p.js(`dockside.acts.go('settings');dockside.acts.power('klipper')`); await p.see('Restart Klipper?'); await p.js('dockside.acts.yes()'); await holds(p); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); await p.js('calls.length=0;letGo()'); await sleep(1500);
  eq([await sent(), await p.js('sim.o.webhooks.state')], [[], 'shutdown'], 'after a stop that worked'); await p.see('Emergency stop activated'); await p.tap('Restart firmware'); await p.see('is starting'); await p.see('Sleep now', 20000).catch(() => {}); await p.js('dockside.s.errors.length=0;dockside.set({})');
  // STOP fails: in the check before, in the one after the heaters, and before saving
  for (const [what, go, first, says] of [['reboot', `power('reboot')`, true, 'Restart or shutdown canceled'], ['the second check of a shutdown', `power('off')`, false, 'Restart or shutdown canceled'], ['saving', 'calsave()', true, 'Changes weren’t saved']]) {
    if (first) await holdBack(p, '/objects.query.*print_stats/'); else await p.js(`(()=>{const T=sim.TURN_OFF_HEATERS;window.held=0;window.letGo=()=>{};sim.TURN_OFF_HEATERS=async function(){await T.call(this);sim.TURN_OFF_HEATERS=T;window.held++;await new Promise(f=>window.letGo=f)}})()`);
    await p.js(`dockside.acts.go('settings');dockside.acts.${go}`); await sleep(300); await p.js('dockside.acts.yes()'); await holds(p); await stopFails(p); await p.js('calls.length=0;letGo()'); await sleep(900); eq(await sent(), [], what); await p.js('fail.length=0;dockside.acts.unhalt()'); await p.see(says); await p.see('STOP was pressed'); await p.tap('OK');
  }
});
await test('128: Home during a print that a host sends', 'speed=4', async (p) => {
  await ear(p); const heats = `sim.o.extruder.target=215;sim.o.heater_bed.target=60;sim.o.indx_toolchanger.targets[3]=215;sim.publish()`; await hostOn(p); await p.js(heats);
  await p.see('Printing'); await p.see('A computer is sending this print'); await dead(p, 'Cool down'); await dead(p, 'Preheat'); await p.find('STOP'); if (/\bReady\b/.test(await p.text())) throw new Error('it says Ready'); await p.look('host-home');
  await p.js('ran.length=0;dockside.acts.cooldown()'); await sleep(400); eq([await ran(p, '/TURN_OFF/'), (await heat(p)).slice(0, 2)], [[], [215, 60]], 'running');
  await p.js(`sim.script('PAUSE')`); await p.see('Paused'); await p.see('Resume it there'); await dead(p, 'Cool down'); await p.js('dockside.acts.cooldown()'); await sleep(300); eq(await ran(p, '/TURN_OFF/'), [], 'paused'); await p.js(`sim.script('RESUME')`); await sleep(500);
  await hostOn(p, false); await p.see('Ready'); await p.ready('Cool down'); await p.tap('Cool down'); await sleep(500); eq((await heat(p)).slice(0, 2), [0, 0], 'over');
});
await test('129: a print of a host ends what was being prepared', 'speed=4', async (p) => {
  await ear(p); const none = async (what) => { await sleep(500); eq([await ran(p, '/FILAMENT|LOAD_|UNLOAD|COLD_PULL|SCREEN_|INDX_CLEAN|INDX_RELEASE/'), await p.js('dockside.ui.flow')], [[], null], what); };
  await p.tap('1 PLA'); await p.tap('Unload'); await p.see('Unload tool 1'); await hostOn(p); await p.see('The filament choice was closed'); eq(await p.js('dockside.ui.picker'), null, 'closed'); await none('the review');
  // held in the same moment, before anything is drawn
  await hostOn(p, false); await sleep(400); await p.tap('1 PLA'); await p.tap('Unload'); await p.see('Unload tool 1'); await p.js(`dockside.s.p.indx_toolchanger={...dockside.s.p.indx_toolchanger,host_print:true,print_active:true};dockside.acts.run()`); await none('at once'); await hostOn(p); await sleep(300);
  await p.tap('Care'); await p.tap('Cold pull'); await p.see('Select a tool for the cold pull'); await dead(p, 'T0'); await p.js('dockside.acts.coldrun(0)'); await none('cold pull'); await p.js('dockside.acts.cleanrun();dockside.acts.stuckgo();dockside.acts.park();dockside.acts.pickup(1)'); await none('the rest');
  // and free again
  await hostOn(p, false); await sleep(400); await p.js('dockside.acts.sheet("")'); await p.tap('Home'); await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await p.see(/Unloading/); eq(await ran(p, '/UNLOAD_FILAMENT/'), ['UNLOAD_FILAMENT TOOL=1'], 'when it is over');
});
await test('133: a lost nozzle needs proof that the head stands still', 'speed=2', async (p) => {
  const lose = () => p.js(`(()=>{const tc=sim.o.indx_toolchanger;sim.hold(-1);sim.o.extruder.target=0;tc.notice='The head lost the nozzle of T1'})()`), wary = async (what) => { await sleep(2600); if (/by hand/i.test(await p.text())) throw new Error('It sends a hand in: ' + what); await dead(p, 'Pick up T1'); };
  // crawling, by its speed and by its place
  await p.js(`(()=>{const t=sim.tick.bind(sim);window.x=100;window.m=()=>{x+=.1;return{live_position:[x,100,50,0],live_velocity:.4}};sim.tick=(d)=>{t(d);if(window.m)Object.assign(sim.o.motion_report,m())}})()`); await p.js('sim.hold(1)'); await sleep(200); await lose(); await p.see('fell off'); await wary('0.4 mm/s'); await p.look('lost-crawls');
  await p.js('window.m=()=>{x+=.1;return{live_position:[x,100,50,0],live_velocity:0}}'); await wary('a place that changes');
  await p.js('window.m=null'); await p.ready('Pick up T1'); await p.see('by hand');
  // it moves again, and what is told is missing or null
  await p.js('window.m=()=>({live_velocity:5})'); await p.see('Recovery will continue once motion stops'); await p.js('window.m=()=>({live_velocity:null})'); await p.see('isn’t reporting whether the printhead is moving'); await wary('no speed'); await p.look('lost-unknown');
  await p.js(`window.m=null;sim.o.motion_report.live_velocity=0;window.keep=sim.o.motion_report;delete sim.o.motion_report;sim.tick=()=>{};delete dockside.s.p.motion_report;dockside.set({})`); await wary('no motion report');
  // a stand still that the last status says, and a fresh question does not
  await p.js(`sim.o.motion_report={...keep,live_velocity:0};dockside.s.p.motion_report={...sim.o.motion_report};sim.publish=()=>{};sim.o.motion_report={...sim.o.motion_report,live_velocity:3};dockside.set({})`); await wary('a status of before');
  await p.js('sim.o.motion_report.live_velocity=0'); await p.ready('Pick up T1');
  // a question that catches a move which the status never tells of, on a page that is drawn all the time: over when it is over, and not said for ever
  await p.js(`(()=>{const a=sim.answer.bind(sim);window.flick=true;sim.answer=async(m,q)=>{const r=await a(m,q);if(window.flick&&r?.status?.motion_report)r.status.motion_report={...r.status.motion_report,live_velocity:5};return r};window.D=setInterval(()=>dockside.set({}),150);window.v=(x)=>{dockside.s.p.motion_report={...dockside.s.p.motion_report,live_velocity:x};dockside.set({})};v(5)})()`); await p.see('Recovery will continue once motion stops'); await p.js('v(0)'); await sleep(1800); await dead(p, 'Pick up T1');
  await p.js('window.flick=false'); await p.ready('Pick up T1', 2500); await p.js('clearInterval(D)');
});
await test('132: a hold on Start print is for what the button said when it began', 'speed=4', async (p) => {
  const during = (press, ms, fn) => Promise.all([press, sleep(ms).then(fn)]);
  await ear(p); const sent = () => ran(p, '/M86[34]|SDCARD/'), open = async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.see('Ready to print'); await p.js('ran.length=0'); return p.find('Start print'); };
  let b = await open(); await during(p.touch(b.x, b.y, 900), 150, () => p.js(`sim.o.filaments.loaded[1]='PETG';sim.publish()`)); await sleep(900); eq([await sent(), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'changed while it was held'); await p.see('Check it, then hold again'); await p.find('Print anyway'); await p.look('hold-changed');
  // a new hold, with the warning seen, starts it
  await p.tap('Print anyway'); await p.see(/Preparing|Printing|Getting ready/); await p.js(`sim.script('CANCEL_PRINT')`); await sleep(900); await p.js(`dockside.acts.closejob();sim.o.filaments.loaded[1]='PLA'`); await sleep(500); await p.js('dockside.acts.plateok()'); await sleep(300);
  // changed, and the hold ends before that is drawn
  b = await open(); await p.js(`window.D=dockside.acts.start;dockside.acts.start=(x,o)=>{dockside.s.p.filaments={...dockside.s.p.filaments,loaded:dockside.s.p.filaments.loaded.map((t,i)=>i===1?'PETG':t)};return D(x,o)}`); await p.touch(b.x, b.y, 900); await sleep(700); eq(await sent(), [], 'not drawn yet'); await p.see('The print settings changed'); await p.js('dockside.acts.start=D'); await p.js(`sim.o.filaments.loaded[1]='---';sim.publish()`); await sleep(300); await p.js(`sim.o.filaments.loaded[1]='PLA';sim.publish()`); await sleep(400);
  // and with the keyboard
  await open(); await p.focus('.acts [data-act=start]'); await during(p.key('Enter', { repeat: 12 }), 150, () => p.js(`sim.o.filaments.loaded[1]='PETG';sim.publish()`)); await sleep(900); eq([await sent(), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'with the keyboard');
});
await test('134: a delayed print that the printer takes only in part', 'speed=4', async (p) => {
  await ear(p); const set = () => p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), due = () => p.js('dockside.s.plate.due??null'), sched = async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.tap('Start later'); await p.tap('1 h'); }, back = async () => { await p.tap('OK'); await p.js('dockside.set({sheet:null})'); };
  await p.js(`window.own={M863:sim.M863,M864:sim.M864,K:sim.INDX_TOOL_MAPPING,P:sim.PRINT_AFTER};window.no=async()=>{throw new Error('Not this one')}`);
  // each of the lines after the first: it is canceled again
  for (const [what, js] of [['M863', 'sim.M863=no'], ['M864', 'sim.M863=own.M863;sim.M864=no'], ['KEEP', `sim.M864=own.M864;let k=0;sim.INDX_TOOL_MAPPING=async function(a){if(a.KEEP&&++k===2)throw new Error('Not this one');return own.K.call(sim,a)}`]]) { await p.js(js); await sched(); await p.see('was canceled'); await p.see('Not this one'); await p.see('Print wasn’t scheduled'); eq([await set(), await due()], ['', null], what); if (what === 'M863') await p.look('later-refused'); await back(); }
  // the cancel is refused as well: it says that it may start
  await p.js(`sim.INDX_TOOL_MAPPING=own.K;sim.M863=no;sim.PRINT_AFTER=async function(a){if(a.CANCEL)throw new Error('Not now');return own.P.call(sim,a)}`); await sched(); await p.see('may still start by itself'); eq([await set(), await due()], ['cable_clip_4x.gcode', null], 'still set'); await p.look('later-may-start'); await p.js(`sim.PRINT_AFTER=own.P;sim.M863=own.M863;sim.script('PRINT_AFTER CANCEL=1')`); await back(); await sleep(400);
  // the first line refused: nothing was set, and nothing is canceled
  await p.js(`ran.length=0;sim.PRINT_AFTER=no`); await sched(); await p.see('Print wasn’t scheduled'); await p.see('Not this one'); eq([await set(), await ran(p, '/CANCEL/')], ['', []], 'the first line'); await back(); await p.js('sim.PRINT_AFTER=own.P');
  // one that waits for the plate stays there when it is refused, and can be tried again
  await sched(); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); await p.js('sim.M863=no'); await p.tap('Plate is clear'); await p.see('was canceled'); eq([await set(), (await p.js('sim.db.plate.wait'))?.file], ['', 'cable_clip_4x.gcode'], 'waits on'); await p.tap('OK'); await p.js('sim.M863=own.M863;dockside.acts.plateok()'); await p.see('Scheduled for'); eq([await set(), await p.js('sim.db.plate.wait')], ['cable_clip_4x.gcode', null], 'at the second try');
  // canceled on Home while the printer is setting it: it is gone from the printer too, whether the screen has seen it set there or not
  await p.js(`sim.script('PRINT_AFTER CANCEL=1')`); await sleep(400);
  for (const seen of [false, true]) {
    await p.js(`dockside.acts.closejob()`); await sched(); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); await p.tap('Close'); await p.see('Preheat');
    if (!seen) await p.js('window.pub=sim.publish;sim.publish=()=>{}'); await holdBack(p, '/PRINT_AFTER FILE/'); await p.js('void dockside.acts.plateok()'); await holds(p); await sleep(400); eq(await set(), 'cable_clip_4x.gcode', 'the printer has it');
    eq(await p.js(`[...document.querySelectorAll('#screen .chip')].filter(b=>b.innerText==='Cancel').length`), 1, 'one Cancel'); await p.js(`dockside.acts.unwait()`); await p.js('sim.publish=window.pub||sim.publish;letGo()'); await p.see('The scheduled print was canceled'); await sleep(500); eq([await set(), await p.js('sim.db.plate.wait'), /Scheduled for|is scheduled/.test(await p.text())], ['', null, false], `canceled, ${seen ? 'seen' : 'not seen'}`); await p.js('delete sim.publish'); }
  // one that waits, and that the printer would neither set whole nor give back: Cancel on Home asks the printer again
  await sched(); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); await p.tap('Close'); await p.js(`sim.M863=no;sim.PRINT_AFTER=async function(a){if(a.CANCEL)throw new Error('Not now');return own.P.call(sim,a)};dockside.acts.plateok()`); await p.see('may still start by itself'); eq(await set(), 'cable_clip_4x.gcode', 'still set there'); await p.tap('OK'); await p.js('sim.M863=own.M863;sim.PRINT_AFTER=own.P'); await sleep(400); await p.tap('Cancel'); await sleep(500); eq([await set(), await p.js('sim.db.plate.wait')], ['', null], 'canceled at the printer');
});
await test('135: heat, change and adjustments are for the print they were opened in', 'speed=4', async (p) => {
  await ear(p); const next = () => p.js(`(()=>{const pub=sim.publish;sim.publish=()=>{};const t=sim.o.indx_toolchanger.tool;sim.finish('complete');sim.scenarios.print();sim.hold(t);sim.publish=pub;ran.length=0})()`);
  // opened without a print
  await p.js(`dockside.acts.heat('bed')`); await p.see('Turn off'); await p.sim('print'); await p.see('A new print has started'); await p.js('ran.length=0;dockside.acts.hgo()'); await sleep(300); eq(await ran(p, '/M140|TEMPERATURE/'), [], 'the bed'); await p.tap('Close');
  // the keys of a temperature, typed when the print began.  (in this print: opened anew it works)
  await p.see('Printing'); await p.js(`dockside.acts.heat('bed')`); await p.see('currently'); await p.js('dockside.acts.hkeys()'); await p.see('Heat the bed to'); await next(); await sleep(500); await p.js(`dockside.ui.keys.done('70')`); await p.see('That print has ended'); eq(await ran(p, '/M140/'), [], 'the keys'); await p.js('dockside.set({sheet:null,keys:null})');
  // the change, and the bars
  const n = await p.js('sim.o.indx_toolchanger.tool'); await p.js(`dockside.set({sheet:{k:'m600',tool:${n}}})`); await p.see('Change filament in tool'); await next(); await p.see('That print has ended'); await p.js(`dockside.acts.m600go(${n})`); await sleep(300); eq(await ran(p, '/M600/'), [], 'the change'); await p.tap('Close');
  await p.js(`dockside.acts.adjust()`); await p.see('Adjust this print'); await sleep(300); await next(); await p.see('That print has ended'); await p.js(`dockside.acts['slide-speed'](125);dockside.acts['slide-flow'](110);dockside.acts['slide-fan'](20)`); await sleep(300); eq(await ran(p, '/M22|M106/'), [], 'the bars'); await p.tap('Close');
  // the same print through a pause, and a sheet that was opened anew
  await p.js(`dockside.acts.adjust()`); await p.see('Adjust this print'); await p.js(`sim.script('PAUSE')`); await sleep(1200); await p.js(`sim.script('RESUME')`); await sleep(1200); await p.see('Adjust this print'); await p.js(`dockside.acts['slide-speed'](125)`); await sleep(300); eq(await ran(p, '/M220/'), ['M220 S125'], 'the same print');
});
await test('136: Delete and Start later are for the file they were opened for', 'speed=4', async (p) => {
  await spy(p); const sent = () => calls(p, '/delete_file|PRINT_AFTER FILE/'), there = () => p.js(`dockside.s.files.some(f=>f.path==='cable_clip_4x.gcode')`), F = 'cable_clip_4x.gcode';
  // from its page and from the menu of a long press, replaced while the dialog is open
  for (const [what, open] of [['the page', async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); }], ['the menu', async () => { await p.js(`dockside.acts.go('files')`); await p.press('cable_clip_4x'); }]]) for (const [act, says] of [['Delete', 'permanently deletes'], ['Start later', 'Clear the plate before scheduling']]) {
    await open(); await p.tap(act); await p.see(says); await p.js(`calls.length=0;sim.resend('${F}')`); await p.see('This file has changed'); await p.js(`dockside.acts.yes();dockside.acts.laterrun(60)`).catch(() => {}); await sleep(400); eq([await sent(), await there()], [[], true], `${what}, ${act}`); if (act === 'Delete') await p.look('delete-replaced'); await p.tap('Close'); await sleep(200); }
  // replaced, and the screen has not heard of it
  for (const [act, says, go, title] of [['Delete', 'permanently deletes', 'dockside.acts.yes()', 'File wasn’t deleted'], ['Start later', 'Clear the plate before scheduling', 'dockside.acts.laterrun(60)', 'Print wasn’t scheduled']]) {
    await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.see('Ready to print'); await p.tap(act); await p.see(says); await p.js(`(()=>{const n=sim.notify;sim.notify=()=>{};sim.resend('${F}');sim.notify=n;calls.length=0})()`); await p.js(go); await p.see(title); await p.see('The file was replaced'); eq([await sent(), await there()], [[], true], 'unheard ' + act); await p.tap('OK'); await p.js('dockside.set({sheet:null})'); }
  // the list can not be read, and then the file itself, as it was reviewed
  await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.tap('Delete'); await p.js(`fail.push(['files.list','Timeout']);calls.length=0`); await p.js('dockside.acts.yes()'); await p.see('Couldn’t check whether the file has changed'); eq(await sent(), [], 'not known'); await p.js('fail.length=0'); await p.tap('OK'); await sleep(300);
  await p.tap('Try again'); await p.see('Ready to print', 20000); await p.tap('Delete'); await p.see('permanently deletes'); await p.js('dockside.acts.yes()'); await p.see('File deleted'); eq(await there(), false, 'deleted');
});
await test('137: a file sent again with its time and size kept is read again', 'speed=4', async (p) => {
  await spy(p); const F = 'cable_clip_4x.gcode', sent = () => calls(p, '/M86[34]|print\\.start/'), reads = () => p.js(`calls.filter(c=>c==='server.files.metadata').length`), uses = () => p.js(`dockside.s.files.find(f=>f.path==='${F}').meta?.uses.map(u=>u.tool)`);
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Ready to print');
  // the printer says so
  await p.js(`calls.length=0;sim.edit('${F}',{referenced_tools:[7]})`); await sleep(700); eq([await uses(), await reads() > 0], [[7], true], 'read again'); await p.see('Tool mismatches'); await p.look('file-edited');
  // it says nothing: the start asks, and shows it first
  await p.js(`sim.edit('${F}',{referenced_tools:[1,2]})`); await p.see('Ready to print'); await p.js(`calls.length=0;sim.edit('${F}',{referenced_tools:[7]},false)`); await p.tap('Start print'); await p.see('The print settings changed'); await p.see('Tool mismatches'); eq([await sent(), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'nobody said so');
  // an answer to a question from before comes late
  await p.js(`sim.edit('${F}',{referenced_tools:[1,2]})`); await p.see('Ready to print'); await holdBack(p, '/files.metadata.*cable_clip_4x/'); await p.js(`sim.edit('${F}',{referenced_tools:[1,2]})`); for (let i = 0; i < 40 && !(await p.js('held')); i++) await sleep(50); await p.js(`sim.edit('${F}',{referenced_tools:[0]})`); await sleep(500); await p.js('letGo()'); await sleep(900); eq(await uses(), [0], 'a late answer');
  // the list has a newer version by the time an answer about the old one comes, and the next in line is another file: that answer is not for the new one
  await p.js(`(()=>{const a=sim.answer.bind(sim),gate={};window.gate=gate;sim.answer=async(m,q)=>{const r=await a(m,q),g=m==='server.files.metadata'&&gate[q.filename];if(g){g.n++;await g.wait}return r};window.shut=(f)=>{let go;gate[f]={n:0,wait:new Promise(r=>{go=r})};gate[f].go=go};window.openUp=(f)=>{const g=gate[f];delete gate[f];g.go()};window.quiet=(fn)=>{const n=sim.notify;sim.notify=()=>{};fn();sim.notify=n}})()`);
  await p.js(`calls.length=0;sim.edit('${F}',{referenced_tools:[1,2]})`); await sleep(900); eq(await uses(), [1, 2], 'before'); await p.see('Ready to print'); await p.js(`sim.edit('${F}',{referenced_tools:[0]},false);shut('${F}')`); await p.tap('Start print'); for (let i = 0; i < 40 && !(await p.js(`gate['${F}'].n`)); i++) await sleep(50); eq(await p.js(`gate['${F}'].n`), 1, 'the start asks');
  await p.js(`shut('m600_test.gcode');sim.resend('m600_test.gcode')`); for (let i = 0; i < 40 && !(await p.js(`gate['m600_test.gcode'].n`)); i++) await sleep(50); eq(await p.js(`gate['m600_test.gcode'].n`), 1, 'the reader is at another file');
  await p.js(`quiet(()=>sim.resend('${F}'));sim.edit('${F}',{referenced_tools:[7]},false);sim.notify('notify_filelist_changed',{action:'create_file'})`); await sleep(400);
  await p.js(`openUp('${F}')`); await sleep(400); eq(await p.js(`dockside.s.files.find(f=>f.path==='${F}').meta`), null, 'an answer about the version before'); await p.js(`openUp('m600_test.gcode')`); await sleep(700); eq([await uses(), await sent()], [[7], []], 'the new one is read, and nothing started'); await p.js(`dockside.set({sheet:null});dockside.acts.fopen('${F}')`);
  // a delayed print of it, that waits for the plate
  await p.js(`sim.edit('${F}',{referenced_tools:[1,2]})`); await p.see('Ready to print'); await p.tap('Start later'); await p.tap('4 h'); await p.see('is scheduled'); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate'); await p.js(`calls.length=0;sim.edit('${F}',{referenced_tools:[7]})`); await sleep(500); await p.tap('Plate is clear'); await p.see('The file has changed since you scheduled it'); eq(await calls(p, '/PRINT_AFTER FILE/'), [], 'the delayed print');
  await p.js(`sim.edit('${F}',{referenced_tools:[1,2]},false)`);
});
await test('138: a tool whose sensor sees no filament is not ready', 'speed=4', async (p) => {
  await ear(p); const inlet = (n, v) => p.js(`sim.o.indx_filament_sensors.filament_detected[${n}]=${v};sim.publish()`);
  await inlet(1, false); await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('No filament at the sensor of T1'); await p.see('No filament at sensor'); await p.find('Print anyway'); await p.look('file-sensor-empty'); await p.tap('Start later'); await p.see('the sensor of T1 sees none'); await p.tap('Back');
  await inlet(1, true); await p.see('Ready to print');
  // empty in the check right before the start
  await p.js('sim.publish=()=>{};sim.o.indx_filament_sensors.filament_detected[1]=false;ran.length=0'); await p.tap('Start print'); await p.see('The print settings changed'); await p.see('No filament at the sensor of T1'); eq([await ran(p, '/M86|SDCARD/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'while it starts'); await p.js('delete sim.publish');
  // a sensor that says nothing to go by: not calibrated, switched off
  await p.js('sim.cal.sensors[1]=false;sim.publish()'); await p.see('Ready to print'); await p.js('sim.cal.sensors[1]=true;sim.o.indx_filament_sensors.enabled=Array(8).fill(true);sim.publish()'); await p.see('No filament at the sensor of T1'); await p.js('sim.o.indx_filament_sensors.enabled=sim.o.indx_filament_sensors.enabled.map((e,i)=>i!==1);sim.publish()'); await p.see('Ready to print');
  // the tool that does the work of T1 counts, not T1
  await p.js(`sim.o.indx_filament_sensors.enabled[1]=true;sim.publish()`); await p.see('No filament at the sensor of T1'); await p.tap('1 PLA'); await p.see('Tool 1 in the file'); await p.js(`dockside.acts.mapto('1,0')`); await p.tap('Done'); await p.gone('No filament at the sensor of T1');
});
await test('139: one choice for several tools is a filament, and no roll', 'speed=8&fdb=on', async (p) => {
  await ear(p); const kept = (n) => p.js(`sim.spoolsKept[${n}]`), slot = (n) => p.js(`sim.o.filaments.slots[${n}].spool_id`), step = async (n) => { await p.see(`into tool ${n}`, 20000); await sleep(700); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(600); await p.tap('Yes'); };
  await p.js(`sim.o.filaments.loaded[5]='---';sim.o.indx_filament_sensors.filament_detected[5]=false`); await sleep(500); await p.js(`dockside.ui.sel=new Set([5,6]);dockside.acts.pick('load')`); await p.see('Which filament should go in tools 5, 6?'); const t = await p.text(); if (/853 g|238 g/.test(t)) throw new Error('rolls are offered'); await p.see('2 spools'); await p.look('fdb-many');
  await p.tap('Prusament PLA Jungle Green'); await p.see('doesn’t know which spool'); await p.look('fdb-many-review'); await p.tap('Load 2 tools'); await step(5); await step(6); await p.see('are loaded', 20000); await sleep(400);
  for (const n of [5, 6]) { const k = await kept(n); eq([k.name, k.db, k.left ?? null, await slot(n)], ['Prusament PLA Jungle Green', { filament: 'fdb-pla-2' }, null, null], `tool ${n}`); } if ((await ran(p, '/SPOOL_ID/')).length) throw new Error('a roll was told'); eq((await ran(p, '/FILAMENT_ID=fdb-pla-2/')).length, 2, 'the filament was');
  // a change of several, and one tool alone, which has its roll
  await p.tap('Done'); await p.js(`dockside.ui.sel=new Set([0,1]);dockside.acts.pick('change')`); await p.see('Which filament should go in tools 0, 1?'); await p.see('2 spools'); await p.tap('Back'); await p.js('dockside.acts.selend()');
  await p.js(`dockside.ui.sel=new Set([0]);dockside.acts.pick('change')`); await p.see('238 g'); await p.tap('Back'); await p.js('dockside.acts.selend()');
});
await test('140: Filament DB goes away, and its weights do not come back up', 'speed=4&fdb=on', async (p) => {
  const read = async () => { await p.js('dockside.acts.fdbread()'); await sleep(700); }; await p.js(`(()=>{const x={type:'PLA',name:'Galaxy Black',vendor:'Prusament',color:'#2f3137',left:853,db:{filament:'fdb-pla-1',spool:'sp-1'}};sim.keepSpool(0,x);dockside.s.spools[0]=x;sim.fdb.items[0].spools[0].left_g=3;dockside.set({})})()`); await read();
  await p.tap('Files'); await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.see('3 g at last weighing');
  await p.js('window.F=sim.fdb;sim.fdb=null'); await read(); await p.see('T0 has too little filament'); await p.see('3 g when last read'); await p.find('Print anyway'); if ((await p.text()).includes('853')) throw new Error('the weight from when it was chosen'); await p.look('fdb-away');
  // back, and weighed anew
  await p.js('sim.fdb=F;sim.fdb.items[0].spools[0].left_g=500'); await read(); await p.see('Ready to print'); await p.see('500 g');
  // the spool is taken out of Filament DB, which has none at all then, and it goes away after that: its weight does not come back
  await p.js('window.I=sim.fdb.items;sim.fdb.items=[]'); await read(); await p.see('Spool not in Filament DB'); await p.js('sim.fdb=null'); await read(); await p.see('Filament DB unavailable'); await p.see('Amount unknown'); if (/500 g/.test(await p.text())) throw new Error('a spool that was taken out weighs again');
  await p.js('sim.fdb=F;sim.fdb.on=false'); await read(); if (/500 g/.test(await p.text())) throw new Error('... with Filament DB off'); await p.js('sim.fdb.on=true;sim.fdb.items=I'); await read(); await p.see('500 g');
  // away from the start: nothing is known
  await p.js('sim.fdb=null;dockside.s.fdbLast=null'); await read(); await p.see('Amount unknown'); await p.see('Filament DB unavailable'); await p.find('Print anyway');
  await p.js('sim.fdb=F'); await read(); await p.see('Ready to print');
});
await test('141: a filament that could not be saved changes nothing', 'speed=4', async (p) => {
  await spy(p); const names = () => p.js(`[sim.db.filaments?.abc?.name??null,sim.spoolsKept[0]?.name,sim.o.filaments.slots[0].name,dockside.s.own.list.find(x=>x.id==='abc')?.name??null]`), F = `{type:'PLA',name:'Test Spool',vendor:'Example',color:'#222222'}`;
  await p.js(`(()=>{sim.db.filaments={abc:{...${F},at:1}};sim.keepSpool(0,{id:'abc',...${F}});sim.start()})()`); await sleep(1200); await p.js(`dockside.setSpool(0,{id:'abc',...${F}})`); await sleep(400); eq(await names(), ['Test Spool', 'Test Spool', 'Test Spool', 'Test Spool'], 'before');
  const edit = async (name) => { await p.js(`dockside.acts.go('settings')`); await p.tap('Filaments'); await p.tap('Custom Test Spool'); await p.see('Edit filament').catch(() => {}); await p.js(`dockside.ui.fil.name=${JSON.stringify(name)};dockside.set({})`); };
  // an edit
  await edit('Changed Name'); await p.js(`fail.push(['post_item','Disk full'])`); await p.js('dockside.acts.filsave()'); await p.see('Changes not saved'); if ((await p.text()).includes('Filament updated')) throw new Error('it says updated'); eq([await names(), await p.js('dockside.ui.fil?.name')], [['Test Spool', 'Test Spool', 'Test Spool', 'Test Spool'], 'Changed Name'], 'refused, and the draft is there'); await p.look('edit-refused');
  await p.tap('OK'); await p.js('fail.length=0;dockside.acts.filsave()'); await p.see('Filament updated'); await sleep(500); eq(await names(), ['Changed Name', 'Changed Name', 'Changed Name', 'Changed Name'], 'at the second try');
  // a new one, that a load waits for: nothing goes on with it
  await p.js(`window.then=0;dockside.acts.go('home');dockside.ui.sel=new Set([6]);dockside.acts.pick('load')`); await p.tap('Add filament'); await p.js(`Object.assign(dockside.ui.fil,{name:'Fresh Blue',color:'#0000ff'});fail.push(['post_item','Disk full']);dockside.acts.filsave()`); await p.see('Changes not saved'); eq([await p.js(`dockside.s.own.list.some(x=>x.name==='Fresh Blue')`), await p.js('dockside.ui.picker.to'), await p.js('dockside.ui.fil.name')], [false, null, 'Fresh Blue'], 'a new one'); await p.tap('OK'); await p.js('fail.length=0;dockside.acts.filsave()'); await p.see('Hold to start'); eq(await p.js('dockside.ui.picker.to.name'), 'Fresh Blue', 'and then it goes on'); await p.js('dockside.set({picker:null})');
  // Back while it is saved, and another one is opened and saved: the first answer is not about the second
  const slow = (n) => p.js(`(()=>{const c=sim.call;window.gate=[];let left=${n};sim.call=(m,q)=>m==='server.database.post_item'&&/^filaments/.test(q.key)&&left-->0?new Promise((ok,no)=>gate.push({ok:()=>ok(c.call(sim,m,q)),no:()=>no({message:'Disk full'})})):c.call(sim,m,q)})()`);
  await p.js(`dockside.acts.go('settings')`); await p.tap('Filaments'); await slow(2);
  const add = async (name) => { await p.js('dockside.acts.filnew()'); await p.js(`dockside.ui.fil.name='${name}';void dockside.acts.filsave()`); await sleep(150); };
  await add('First One'); await p.js('dockside.acts.filname();dockside.acts.filcolor();dockside.acts.catopen();dockside.acts.fildel()'); eq(await p.js('[!!dockside.ui.keys,!!dockside.ui.hue,!!dockside.ui.cat,!!dockside.ui.sheet]'), [false, false, false, false], 'not changed while it is saved'); await p.js('dockside.acts.filback()'); await add('Second One'); await p.js('gate[0].ok()'); await p.see('Filament added'); await sleep(300);
  eq(await p.js(`[dockside.ui.fil?.name,!!dockside.ui.fil?.saving,dockside.s.own.list.some(x=>x.name==='First One')]`), ['Second One', true, true], 'the second one is still open');
  await p.js('gate[1].no()'); await p.see('Changes not saved'); eq(await p.js(`[dockside.ui.fil?.name,dockside.ui.fil?.saving,dockside.s.own.list.some(x=>x.name==='Second One')]`), ['Second One', false, false], 'and keeps its draft'); await p.tap('OK'); await p.js('dockside.acts.filsave()'); await till(p, `dockside.s.own.list.some(x=>x.name==='Second One')&&!dockside.ui.fil`);
  // the printer's question about filament that was pushed in comes over an editor whose save waits: the answer is for that editor all the same
  for (const [name, yes] of [['Third One', false], ['Fourth One', true]]) {
    await p.js(`dockside.acts.go('settings')`); await p.tap('Filaments'); await slow(1); await add(name); await p.js(`sim.o.filaments.loaded[6]='---';sim.o.indx_filament_sensors.filament_detected[6]=false`); await sleep(400); await p.js('sim.scenarios.push()'); await p.see('Filament in tool 6'); await p.tap('PETG'); await p.see('Which filament is in tool 6?'); eq(await p.js('!!dockside.ui.fil'), false, 'the editor waits');
    await p.js(`gate[0].${yes ? 'ok' : 'no'}()`); await sleep(400); await p.js('dockside.acts.unpick()'); await sleep(1300); await p.tap('Not now');   // (the question shows the refusal, too)
    await sleep(500); if (!yes) { await p.see('Your changes are still here'); await p.look('edit-refused-later'); }
    if (yes) { eq([await p.js('!!dockside.ui.fil'), await p.js(`dockside.s.own.list.some(x=>x.name==='Fourth One')`)], [false, true], 'saved while it waited'); continue; }
    eq(await p.js('dockside.ui.fil?.name'), name, 'back with its draft'); await p.js('dockside.acts.filname()'); eq(await p.js('!!dockside.ui.keys'), true, 'and it can be changed'); await p.js('dockside.set({keys:null})'); await p.js('dockside.acts.filsave()'); await till(p, `dockside.s.own.list.some(x=>x.name==='Third One')&&!dockside.ui.fil`);
  }
  // one that is deleted
  await p.js(`dockside.acts.go('settings')`); await p.tap('Filaments'); await p.tap('Custom Changed Name'); await p.js(`fail.push(['delete_item','Disk full']);dockside.acts.fildel()`); await p.see('This removes the filament'); await p.js('dockside.acts.yes()'); await p.see('Changes not saved'); eq((await names()).at(-1), 'Changed Name', 'still there'); await p.tap('OK'); await p.js('fail.length=0;dockside.acts.fildel()'); await p.see('This removes the filament'); await p.js('dockside.acts.yes()'); await p.see('Filament deleted'); eq((await names())[0], null, 'deleted');
  // a deletion that takes long: what it deletes is not changed or saved meanwhile, in its editor or from the list
  await p.js(`(()=>{const c=sim.call;window.bin=[];sim.call=(m,q)=>m==='server.database.delete_item'&&/^filaments/.test(q.key)?new Promise((ok,no)=>bin.push({ok:()=>ok(c.call(sim,m,q)),no:()=>no({message:'Disk full'})})):c.call(sim,m,q)})()`);
  const del = async () => { await p.js('dockside.acts.fildel()'); await p.see('This removes the filament'); await p.js('void dockside.acts.yes()'); await sleep(200); };
  await p.tap('Custom Second One'); await del(); await p.js(`dockside.acts.filname();dockside.acts.filcolor();dockside.acts.catopen();dockside.acts.fildel();void dockside.acts.filsave()`); await sleep(200); eq(await p.js('[!!dockside.ui.keys,!!dockside.ui.hue,!!dockside.ui.cat,!!dockside.ui.sheet,!!dockside.ui.fil?.saving]'), [false, false, false, false, true], 'locked while it is deleted');
  await p.js('dockside.acts.filback()'); await p.tap('Custom Second One'); await p.see('Still saving'); eq(await p.js('!!dockside.ui.fil'), false, 'not opened from the list either'); await p.js('bin[0].no()'); await p.see('Changes not saved'); await p.tap('OK'); eq(await p.js(`dockside.s.own.list.some(x=>x.name==='Second One')`), true, 'refused: still there');
  await sleep(1500); await p.tap('Custom Second One'); await del(); await p.js('bin[1].no()'); await p.see('Changes not saved'); await p.tap('OK'); await p.see('This filament wasn’t deleted'); await del(); await p.js('bin[2].ok()'); await p.see('Filament deleted'); eq([await p.js('!!dockside.ui.fil'), await p.js(`dockside.s.own.list.some(x=>x.name==='Second One')`)], [false, false], 'deleted at the last try');
});
await test('142: no heat above what the printer allows', 'speed=4', async (p) => {
  await ear(p); const heats = () => ran(p, '/M140|TEMPERATURE|SCREEN_PICK/'), limit = async (bed, nozzle) => { await p.js(`sim.o.configfile.settings.heater_bed.max_temp=${bed};sim.o.configfile.settings.extruder.max_temp=${nozzle};sim.notify('notify_klippy_ready')`); await sleep(1200); eq(await p.js('dockside.s.limits'), { nozzle, bed }, 'the limits'); };
  await p.see('Ready'); await limit(75, 235); await p.js(`dockside.acts.heat('bed')`); await p.see('85°, max. 75°'); await dead(p, 'PETG'); await p.look('heat-max'); await p.js('dockside.acts.hset(85);dockside.acts.hgo()'); await sleep(300); if ((await heats()).some((x) => /85/.test(x))) throw new Error('sent'); await p.js('dockside.set({sheet:null});ran.length=0');
  await p.js(`dockside.acts.heat('nozzle')`); await p.see('max. 235°'); await dead(p, 'ASA'); await p.js('dockside.set({sheet:null})');
  // both at once, of a material that wants more
  await p.js(`dockside.acts.preheat();dockside.acts.phtype('PETG');dockside.acts.phon(-1)`); await p.see('The bed preset is 85 °C, and this printer allows 75 °C at most'); await dead(p, 'Heat the bed'); await p.look('preheat-max'); await p.js('dockside.acts.phgo()'); await sleep(300); eq(await heats(), [], 'preheat'); await p.js('dockside.set({sheet:null})');
  // at the limit exactly, and a limit that is lower when it is sent
  await limit(85, 290); await p.js(`dockside.acts.heat('bed')`); await p.tap('PETG'); await p.tap('Heat to 85 °C'); await sleep(300); eq(await heats(), ['M140 S85'], 'at the limit'); await p.js(`ran.length=0;dockside.acts.heat('bed')`); await p.see('currently'); await p.js(`dockside.acts.hset(80);dockside.s.limits={...dockside.s.limits,bed:60};dockside.acts.hgo()`); await sleep(300); eq([await heats(), await p.js('dockside.ui.sheet.value')], [[], 60], 'lower by now');
});
await test('143: a file whose details never come does not hold up the others', 'speed=4', async (p) => {
  await spy(p); await p.tap('Files'); await p.see('fan_duct'); await sleep(800); const F = 'cable_clip_4x.gcode', of = (f) => p.js(`(()=>{const x=dockside.s.files.find(f=>f.path==='${f}');return[!!x.meta,!!x.failed]})()`);
  await p.js(`(()=>{const a=sim.answer.bind(sim);window.mute=true;window.late=[];sim.answer=(m,q)=>m==='server.files.metadata'&&q.filename==='${F}'&&window.mute?new Promise(r=>late.push(()=>r({referenced_tools:[7],filament_weights:[0,0,0,0,0,0,0,9]}))):a(m,q)})()`);
  await p.js(`sim.resend('${F}')`); await sleep(200); await p.js(`sim.resend('m600_test.gcode')`); await sleep(1500); eq(await of('m600_test.gcode'), [false, false], 'waits its turn'); await sleep(15000); eq([await of(F), await of('m600_test.gcode')], [[false, true], [true, false]], 'given up, and the next one read');
  // asked again, it answers, and the first answer comes after that one
  await p.tap('cable_clip_4x'); await p.see('Couldn’t read this file'); await p.js('window.mute=false'); await p.tap('Try again'); await p.see('Ready to print'); await p.js('late.forEach(f=>f())'); await sleep(500); eq(await p.js(`dockside.s.files.find(f=>f.path==='${F}').meta.uses.map(u=>u.tool)`), [1, 2], 'a late answer');
});
// A print that begins, and ends, at another screen or at a host
const BEGINS = { host: ['sim.hostJob(true);sim.publish()', 'sim.hostJob(false);sim.publish()'], file: ['sim.scenarios.print();sim.publish()', `sim.finish('cancelled');sim.publish()`] };
const knows = (p, on = true) => till(p, `${on ? '' : '!'}(['printing','paused'].includes(dockside.s.p.print_stats.state)||dockside.s.p.indx_toolchanger.print_active)`);
await test('155: a print that begins ends a calibration that waits', 'speed=8', async (p) => {
  await spy(p); const sent = () => calls(p, '/SCREEN_|INDX_|M190|M140|M104|BED_MESH|SET_INDX|TURN_OFF/');
  const ends = async (what, [begin, end]) => { await p.js(begin); await knows(p); await p.js('calls.length=0;letGo()'); await p.see('A print started, so the calibration stopped'); await sleep(900); eq(await sent(), [], what); await p.js(end); await knows(p, false); await sleep(600); eq(await sent(), [], what + ', when it is over'); await p.js(`dockside.set({cal:null});sim.o.extruder.target=0;sim.o.heater_bed.target=0`); };
  for (const [kind, how] of Object.entries(BEGINS)) {
    // the filament of the first tool is asked for, then the bed that has to be cold
    await holdBack(p, '/objects.query.*active_tool.*has_parameters/'); await cal(p, '9 Pressure advance'); await p.tap('Measure 7 tools'); await holds(p); await ends(`pressure advance, ${kind}`, how); eq((await heat(p))[0], 0, 'the nozzle');
    await p.js(`sim.o.heater_bed.temperature=25;sim.o.heater_bed.target=0`); await sleep(400); await holdBack(p, '/objects.query.*heater_bed/'); await bedLevel(p); await p.tap('Cold'); await p.tap('Start'); await holds(p); await ends(`cold bed, ${kind}`, how);
  }
  // a tool is measured: no next one, and nothing parks.  Also when the print is over again by then
  await p.js(`window.PA=sim.INDX_PA_CALIBRATE;sim.INDX_PA_CALIBRATE=()=>{sim.INDX_PA_CALIBRATE=PA;window.held++;return new Promise(r=>window.letGo=r)};window.held=0`); await cal(p, '9 Pressure advance'); await p.tap('Measure 7 tools'); await holds(p); await p.js(BEGINS.host[0]); await knows(p); await p.js(BEGINS.host[1]); await knows(p, false); await p.js('calls.length=0;letGo()'); await p.see('A print started, so the calibration stopped'); await sleep(600); eq(await sent(), [], 'a print that was short'); await p.look('cal-print'); await p.js('dockside.set({cal:null})');
  // a temperature is asked for: that question is over, and no tool after it is fetched
  await p.js(`sim.o.filaments.loaded[0]='PEEK'`); await cal(p, '9 Pressure advance'); await p.tap('Measure 7 tools'); await p.see('Set the nozzle temperature for T0'); await p.js(BEGINS.host[0]); await p.js('calls.length=0'); await p.see('A print started, so the calibration stopped'); await sleep(600); eq(await sent(), [], 'the question'); await p.js(BEGINS.host[1]); await knows(p, false);
  // between two docks
  await p.js(`dockside.set({cal:{k:'docks',state:'next',at:0,queue:[1],results:{0:true},lines:[],hist:[],pick:[0,1],bed:60}})`); await p.ready('Continue to dock 1'); await p.js(BEGINS.host[0]); await knows(p); await sleep(300); await dead(p, 'Continue to dock 1'); await p.js('calls.length=0;dockside.acts.docknext();dockside.acts.dockin()'); await sleep(300); eq(await sent(), [], 'the next dock');
});
await test('156: the tool of a paused print is asked for in that pause only', 'speed=4&scene=print&port=before', async (p) => {
  await ear(p); const empty = async () => { await p.ready('Pause'); await p.tap('Pause'); await p.ready('Resume'); await p.js('sim.hold(-1);sim.publish()'); await p.ready('Pick up a tool'); await p.tap('Pick up a tool'); await p.see('Which tool was printing?'); await p.tap('Dock 2'); await p.find('Pick up T2'); }, none = async (what) => { await sleep(500); eq(await ran(p, '/SCREEN_PICK/'), [], what); };
  // it goes on elsewhere: told before the button is held, and in the moment that it is sent
  await empty(); await p.look('pick-paused'); await p.js(`sim.hold(1);sim.o.print_stats.state='printing';sim.o.pause_resume.is_paused=false;sim.publish()`); await p.see('No tool needs to be picked up'); await p.look('pick-over'); await dead(p, 'Pick up T2'); await p.js('dockside.acts.repick(2)'); await none('printing'); await p.tap('Close');
  await p.js('sim.publish=((f)=>()=>window.mute||f.call(sim))(sim.publish)'); await empty(); await p.js(`window.mute=true;dockside.s.p.print_stats={...dockside.s.p.print_stats,state:'printing'};dockside.acts.repick(2)`); await none('as it is sent'); await p.js(`dockside.s.p.print_stats={...dockside.s.p.print_stats,state:'paused'};window.mute=false;dockside.set({sheet:null})`);
  // a changer that is at work, and a tool that somebody picked up
  await p.tap('Pick up a tool'); await p.tap('Dock 2'); await p.js('sim.o.indx_toolchanger.busy=true;sim.publish()'); await p.see('No tool needs to be picked up'); await p.js('sim.o.indx_toolchanger.busy=false;sim.publish()'); await sleep(400); await dead(p, 'Pick up T2'); await p.tap('Close');
  // the same file again: another print, paused and empty as well
  await p.ready('Pick up a tool'); await p.tap('Pick up a tool'); await p.tap('Dock 2'); await p.js(`sim.finish('complete');sim.scenarios.print();sim.o.print_stats.state='paused';sim.o.pause_resume.is_paused=true;sim.hold(-1);sim.publish()`); await p.see('That print has ended'); await p.js('dockside.acts.repick(2)'); await none('the next print'); await p.tap('Close');
  // and in its own pause it does it
  await p.tap('Pick up a tool'); await p.tap('Dock 2'); await p.tap('Pick up T2'); await p.ready('Resume'); eq(await ran(p, '/SCREEN_PICK/'), ['SCREEN_PICK TOOL=2'], 'its own pause');
});
await test('160: a print that begins while the last check is on its way ends a restart, a shutdown and a save', 'speed=4', async (p) => {
  await spy(p); const sent = () => calls(p, '/machine\\.|restart|SAVE_CONFIG/');
  for (const [kind, [begin, end]] of Object.entries(BEGINS)) for (const what of [`power('klipper')`, `power('reboot')`, `power('off')`, 'calsave()']) {
    await p.js(`dockside.acts.go('settings');dockside.acts.${what}`); await sleep(200); await holdBack(p, '/objects.query.*print_stats/'); await p.js('calls.length=0;dockside.acts.yes()'); await holds(p); await p.js(begin); await knows(p); await p.js('letGo()'); await p.see('Print in progress'); await sleep(500);
    eq([await sent(), await p.js('sim.o.webhooks.state')], [[], 'ready'], `${what}, ${kind}`); await p.js(end); await knows(p, false); await p.js(`dockside.set({toast:null})`);
  }
  // the nozzle of a tool: the same check
  await p.js(`dockside.acts.nzone(2)`); await p.tap('0.6 HF'); await holdBack(p, '/objects.query.*print_stats/'); await p.tap('Set 0.6 HF'); await holds(p); await p.js(BEGINS.host[0]); await knows(p); await p.js('letGo()'); await sleep(500); eq(await calls(p, '/SET_NOZZLE/'), [], 'the nozzle'); await p.js(BEGINS.host[1]); await knows(p, false); await p.js('dockside.set({sheet:null})');
  // one that began and ended while it waited: asked again, and then done
  await p.js(`dockside.acts.power('klipper')`); await sleep(200); await holdBack(p, '/objects.query.*print_stats/'); await p.js('calls.length=0;dockside.acts.yes()'); await holds(p); await p.js(BEGINS.host[0]); await knows(p); await p.js(BEGINS.host[1]); await knows(p, false); await p.js('letGo()'); await p.see('is starting'); eq([(await calls(p, '/objects.query.*print_stats|^printer.objects.query/')).length > 1, (await sent()).length], [true, 1], 'asked again');
});
await test('161: Resume is for the print that it was pressed for', 'speed=4&scene=print', async (p) => {
  await spy(p); const goes = async () => (await calls(p, '/print.resume|^M24|^RESUME/')).map(plain);
  for (const [kind, kept] of [['PAUSE', true], ['M25', false]]) {
    await p.ready('Pause'); await p.js(`sim.script('${kind}')`); await p.ready('Resume'); await sleep(900); await holdBack(p, '/objects.query.*job_count/'); await p.js('calls.length=0'); await p.tap('Resume'); await holds(p);
    await p.js(`sim.o.pause_resume.is_paused=false;sim.finish('complete');sim.scenarios.print();sim.o.print_stats.state='paused';sim.o.pause_resume.is_paused=${kept};sim.publish()`); await sleep(500); await p.js('letGo()'); await p.see('The print status changed'); await sleep(500); eq([await goes(), await p.js('sim.o.print_stats.state')], [[], 'paused'], kind);
    // the print that is paused now goes on when it is asked for
    await p.ready('Resume'); await p.tap('Resume'); await p.ready('Pause'); eq(await goes(), [kept ? 'printer.print.resume' : 'M24'], kind + ', its own');
  }
  // it went on elsewhere, and paused again for something else
  await p.js(`sim.script('PAUSE')`); await p.ready('Resume'); await sleep(900); await holdBack(p, '/objects.query.*job_count/'); await p.js('calls.length=0'); await p.tap('Resume'); await holds(p); await p.js(`sim.script('RESUME')`); await till(p, `dockside.s.p.print_stats.state==='printing'`); await p.js(`sim.script('PAUSE')`); await till(p, `dockside.s.p.print_stats.state==='paused'`); await p.js('letGo()'); await p.see('The print status changed'); eq(await goes(), [], 'another pause');
});
await test('163: an answer that is older than what the printer has told since does not undo it', 'speed=4', async (p) => {
  await spy(p); const starts = () => calls(p, '/M863|M864|SDCARD_PRINT|PRINT_AFTER|^M84/'), open = async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.see('Start print'); if ((await p.text()).includes('Is the plate clear?')) await p.tap('Plate is clear'); await p.see('Ready to print'); }, held1 = async () => { await holdBack(p, '/objects.query.*filaments/'); await p.js('calls.length=0'); await p.tap('Start print'); await holds(p); };
  // a host begins to print: it stays known, and what it locks stays locked
  await open(); await held1(); await p.js(BEGINS.host[0]); await knows(p); await sleep(500); await p.js('letGo()'); await sleep(700); eq([await p.js('dockside.s.p.indx_toolchanger.host_print'), await starts()], [true, []], 'a host'); await p.js(`dockside.acts.go('control')`); await sleep(300); await p.js('dockside.acts.motors()'); await sleep(300); eq(await starts(), [], 'Motors off'); await p.js(BEGINS.host[1]); await knows(p, false);
  // the filament of a tool is pulled out
  await open(); await held1(); await p.js('sim.o.indx_filament_sensors.filament_detected[1]=false;sim.publish()'); await p.see('No filament at the sensor of T1'); await p.see('Print anyway'); await p.js('letGo()'); await p.see('The print settings changed'); await sleep(500); eq([await starts(), await p.js('dockside.s.p.indx_filament_sensors.filament_detected[1]')], [[], false], 'the sensor'); await p.see('Print anyway');
  // ... and another material goes in
  await p.js('sim.o.indx_filament_sensors.filament_detected[1]=true;sim.publish()'); await p.see('Ready to print'); await held1(); await p.js(`sim.o.filaments.loaded[1]='TPU';sim.publish()`); await sleep(500); await p.js('letGo()'); await p.see('The print settings changed'); eq([await starts(), await p.js('dockside.s.p.filaments.loaded[1]')], [[], 'TPU'], 'the material'); await p.js(`sim.o.filaments.loaded[1]='PLA';sim.publish()`); await p.see('Ready to print');
  // an answer without the tools, or without what is in them, is none
  for (const cut of ['delete r.status.filaments;delete r.status.indx_filament_sensors', 'r.status.indx_filament_sensors={}', 'delete r.status.filaments.loaded']) {
    await p.js(`window.A||=sim.answer;sim.answer=async function(m,q){const r=structuredClone(await A.call(sim,m,q));if(m==='printer.objects.query'&&q.objects.filaments!==undefined&&q.objects.print_stats!==undefined){${cut}}return r};calls.length=0`); await p.tap('Start print'); await p.see('Couldn’t check which filaments are loaded'); eq(await starts(), [], cut); await p.tap('OK'); await sleep(200);
  }
  await p.js('sim.answer=A'); await p.tap('Start print'); await p.see(/Preparing|Printing/); eq((await calls(p, '/SDCARD_PRINT_FILE/')).length, 1, 'and with all of it');
});
await test('164: Skip this object is for the print that it was chosen in', 'speed=4&scene=print', async (p) => {
  await ear(p); const skipped = () => p.js('sim.o.exclude_object.excluded_objects'), again = `sim.finish('complete');sim.scenarios.print();sim.publish()`, two = async () => { await p.see('Tap a loose object'); const b = await p.js(`(()=>{const r=document.querySelectorAll('.obj')[1].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); await p.touch(b.x, b.y); return p.find('Skip this object'); };
  await p.see('Printing'); await p.tap('4 objects'); let b = await two();
  // the same file begins again under the finger, and once more in the moment that it is sent
  const down = p.touch(b.x, b.y, 900); await sleep(200); await p.js(again); await down; await sleep(300); eq([await skipped(), await ran(p, '/EXCLUDE/')], [[], []], 'held over the end'); await p.see('Tap a loose object');
  await two(); await p.js(`dockside.s.p.print_stats={...dockside.s.p.print_stats,job_count:99};dockside.acts.skip('CABLE_CLIP_ID_0_COPY_1')`); await sleep(300); eq(await ran(p, '/EXCLUDE/'), [], 'as it is sent'); await p.js('dockside.s.p.print_stats={...sim.o.print_stats};dockside.set({})'); await p.see('Tap a loose object');
  // over a pause and its resume it is the same print
  b = await two(); await p.js(`sim.script('PAUSE')`); await till(p, `dockside.s.p.print_stats.state==='paused'`); await p.see('Object 2'); await p.ready('Skip this object'); await p.tap('Skip this object'); await p.see('skipped'); eq(await skipped(), ['CABLE_CLIP_ID_0_COPY_1'], 'its own');
});
await test('169: a load is for tools that are still empty', 'speed=4', async (p) => {
  await ear(p); const loads = () => ran(p, '/LOAD_|CHANGE_|UNLOAD/'), fills = (n, x) => `sim.o.filaments.loaded[${n}]='${x}';sim.o.indx_filament_sensors.filament_detected[${n}]=true;sim.keepSpool(${n},{type:'${x}',name:'Other'});sim.publish()`, empty = (...ns) => p.js(`for(const n of ${JSON.stringify(ns)}){sim.o.filaments.loaded[n]='---';sim.o.indx_filament_sensors.filament_detected[n]=false}sim.publish()`);
  const choose = async () => { await p.tap('6 Empty'); await p.tap('Load'); await p.tap('PLA'); await p.tap('Teal'); await p.find('Load tool 6'); };
  await choose(); await p.js(fills(6, 'PETG')); await p.see('Tool 6 has PETG now'); await p.see('In dock'); await p.look('load-taken'); await dead(p, 'Load tool 6'); eq([await loads(), await p.js('sim.o.filaments.loaded[6]')], [[], 'PETG'], 'one tool'); await p.js('dockside.set({sheet:null})');
  // in the moment that it is sent, before anything is drawn
  await empty(6); await p.see('Empty'); await choose(); await p.js(`dockside.s.p.filaments={...dockside.s.p.filaments,loaded:dockside.s.p.filaments.loaded.map((x,i)=>i===6?'PETG':x)};dockside.acts.run()`); await sleep(400); eq(await loads(), [], 'as it is sent'); await p.js('dockside.s.p.filaments={...sim.o.filaments};dockside.set({sheet:null})');
  // several, and one of them has something else now
  await empty(5, 6); await sleep(400); await p.tap('Select'); await p.tap('All empty tools'); await p.tap('Load 2 empty'); await p.tap('Azure Blue'); await p.find('Load 2 tools'); await p.js(fills(5, 'TPU')); await p.see('Tool 5 has TPU now'); eq(await loads(), [], 'several'); await p.js('dockside.set({sheet:null})');
  // what is to be changed is another material, or gone
  await p.tap('1 PLA'); await p.tap('Unload'); await p.find('Unload tool 1'); await empty(1); await p.see('Tool 1 is empty now'); eq(await loads(), [], 'an unload'); await p.js('dockside.set({sheet:null})');
  // the printer's offer: the sensor sees filament and no material is told, which is as it should be
  await p.js(fills(1, 'PLA')); await sleep(400); await p.sim('push'); await p.see('Choose the material'); await sleep(500); await p.tap('PETG'); await p.tap('Any PETG'); await p.tap('Load tool 6'); await p.see('Load PETG into tool 6'); eq(await loads(), ['_AUTOLOAD_LOAD TOOL=6 OFFER=41 FILAMENT=PETG'], 'an offer');
});
await test('170: no setup of the printer during a print of a host', 'speed=8', async (p) => {
  await ear(p); const steps = () => ran(p, '/SETUP|CALIBRATE|_CAL_|_ST_|SELFTEST/'); await p.js(`sim.keep('calibrate_next','docks');sim.publish()`); await p.ready('Resume setup');
  await p.js(BEGINS.host[0]); await p.see('A computer is sending this print'); await dead(p, 'Resume setup'); await p.js(`for(const x of ['go','start','test'])dockside.acts.setup(x)`); await sleep(400); eq(await steps(), [], 'from Home'); await p.look('setup-host'); await cal(p, '1 Filament').catch(() => {}); await p.js(BEGINS.host[1]); await knows(p, false);
  // it begins when the question is open: no way on, and the way out is there
  await p.js(`dockside.acts.go('home')`); await p.ready('Resume setup'); await p.tap('Resume setup'); await p.see('Calibration, next'); await sleep(550); await p.js(BEGINS.host[0]); await p.see('Setup can continue after it ends'); await p.look('setup-waits'); await dead(p, 'Continue'); await dead(p, 'Start over'); await p.js(`ran.length=0;dockside.acts.prompt('_CAL_GO STEP=docks')`); await sleep(400); eq([await steps(), await p.js('sim.o.indx_toolchanger.calibrating')], [[], null], 'the question'); await p.tap('Close'); await p.gone('Calibration, next'); eq(await steps(), ['_CAL_CLOSE'], 'the way out');
  // paused, a host has the printer as well
  await p.js(`ran.length=0;sim.script('PAUSE')`); await p.see('Resume it there'); await dead(p, 'Resume setup'); await p.js(`dockside.acts.setup('go')`); await sleep(300); eq(await steps(), [], 'paused'); await p.js(`sim.o.pause_resume.is_paused=false;${BEGINS.host[1]}`); await knows(p, false); await p.ready('Resume setup'); await p.tap('Resume setup'); await p.see('Calibration, next');
});
await test('170: a printer that is not set up offers it only when nothing prints', 'speed=8&scene=fresh', async (p) => {
  await ear(p); if (await p.js('!!dockside.s.prompt')) { await sleep(550); await p.tap('Not now'); } await p.ready('Set up this printer'); await p.js(BEGINS.host[0]); await knows(p); await sleep(300); await dead(p, 'Set up this printer'); await p.js(`ran.length=0;dockside.acts.setup('start')`); await sleep(300); eq(await ran(p, '/./'), [], 'a new one'); await p.js(BEGINS.host[1]); await p.ready('Set up this printer');
});
await test('171: the cleaning is for the tool and the filament that it names', 'speed=8', async (p) => {
  await ear(p); const none = async (what) => { await sleep(500); eq([await ran(p, '/SCREEN_|INDX_CLEAN|M104/'), await p.js('sim.o.extruder.target')], [[], 0], what); };
  await p.tap('Care'); await p.tap('Clean the nozzle'); await p.see('T3 heats up over the waste bin'); let b = await p.find('Clean Hold'), down = p.touch(b.x, b.y, 900); await sleep(150); await p.js('sim.hold(1);sim.publish()'); await down; await p.see('The printhead no longer holds T3'); await none('held over a change'); await p.look('clean-gone'); await p.tap('Close');
  // in the moment that it is sent
  await p.js('sim.hold(3);sim.publish()'); await sleep(400); await p.tap('Clean the nozzle'); await p.see('T3 heats up'); await p.js('dockside.s.p.indx_toolchanger={...dockside.s.p.indx_toolchanger,tool:1};dockside.acts.cleanrun()'); await none('as it is sent'); await p.js('dockside.s.p.indx_toolchanger={...sim.o.indx_toolchanger};dockside.set({sheet:null})');
  // another filament in the same tool
  await p.tap('Clean the nozzle'); await p.see('T3 heats up'); await p.js(`sim.o.filaments.loaded[3]='PC';sim.publish()`); await p.see('The filament in T3 changed'); await none('another filament'); await p.tap('Close'); await p.js(`sim.o.filaments.loaded[3]='PETG';sim.publish()`); await sleep(400);
  // it asked for a tool, and one is there now: that one
  await p.js('sim.hold(-1);sim.publish()'); await sleep(400); await p.tap('Clean the nozzle'); await p.see('Pick up a tool first'); await p.js('sim.hold(3);sim.publish()'); await p.see('T3 heats up'); await p.tap('Clean Hold'); await p.see('Clean tool 3'); eq((await ran(p, '/SCREEN_PICK|INDX_CLEAN/')).slice(0, 2), ['SCREEN_PICK TOOL=3', 'INDX_CLEAN_NOZZLE FOR_PROBING=1'].slice(0, (await ran(p, '/SCREEN_PICK|INDX_CLEAN/')).length), 'T3');
});
await test('175: the display stays on, or sleeps, for a print of a host too', 'speed=4', async (p) => {
  const later = (min) => p.js(`(()=>{const R=window.RealDate||=Date;window.by=(window.by||0)+${min}*60000;window.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+by)}static now(){return R.now()+by}}})()`), asleep = () => p.js('dockside.ui.sleep');
  await p.js(`dockside.s.prefs.print='on'`); await p.js(BEGINS.host[0]); await knows(p); await sleep(1200); await later(12); await sleep(1500); eq(await asleep(), false, 'a host prints');
  // its end wakes nobody, and counts as a touch: the time runs from there
  await p.js(BEGINS.host[1]); await knows(p, false); await sleep(1500); eq(await asleep(), false, 'right after it'); await later(6); await sleep(1300); eq(await asleep(), false, 'six minutes'); await later(6); await sleep(1300); eq(await asleep(), true, 'twelve minutes');
  // its begin wakes the display
  await p.js(BEGINS.host[0]); await sleep(1500); eq(await asleep(), false, 'another print begins'); await p.js(`dockside.s.prefs.print='dark'`); await later(12); await sleep(1500); eq(await asleep(), true, 'with the screen off in a print');
});
await test('159: a lost nozzle is taken back by hand only when the heater is off', 'speed=6', async (p) => {
  await ear(p); const hand = async () => /by hand/i.test(await p.text()), up1 = () => ran(p, '/SCREEN_PICK/'); await p.js('sim.hold(1);sim.publish()'); await sleep(300); await p.sim('lost'); await p.see('by hand'); await p.see('The heater is off, but the nozzle may still be hot'); await p.ready('Pick up T1');
  // somebody else heats it: no hand goes in, and nothing is picked up
  await p.js(`sim.script('M104 S215')`); await p.see('The nozzle heater is on, set to 215 °C'); await p.look('lost-heats'); eq(await hand(), false, 'heated'); await dead(p, 'Pick up T1'); await p.js('dockside.acts.repick(1)'); await sleep(300); eq(await up1(), [], 'heated');
  // off again: it is hot still, and says so
  await p.tap('Turn off nozzle heater'); await p.see('by hand'); await p.see('may still be hot'); eq((await ran(p, '/M104/')).at(-1), 'M104 S0', 'off'); await p.ready('Pick up T1');
  // in the moment that it is sent
  await p.js(`dockside.s.p.extruder={...dockside.s.p.extruder,target:215};dockside.acts.repick(1)`); await sleep(200); eq(await up1(), [], 'as it is sent'); await p.js(`dockside.s.p.extruder={...sim.o.extruder};dockside.set({})`); await p.see('by hand');
  // the status says off and the printer, when asked, does not say; and the other way round
  await p.js(`window.A=sim.answer;sim.answer=async function(m,q){const r=await A.call(sim,m,q);return q?.objects?.motion_report&&r?.status?.extruder?{...r,status:{...r.status,extruder:{}}}:r}`); await p.see('isn’t reporting whether the nozzle heater is off'); eq(await hand(), false, 'not said'); await dead(p, 'Pick up tool'); await p.look('lost-heat-unknown');
  await p.js(`sim.answer=async function(m,q){const r=await A.call(sim,m,q);return q?.objects?.motion_report&&r?.status?.extruder?{...r,status:{...r.status,extruder:{target:240}}}:r}`); await p.see('set to 240 °C'); eq(await hand(), false, 'said when asked');
  await p.js('sim.answer=A'); await p.ready('Pick up T1'); await p.tap('Pick up T1'); await till(p, 'ran.some((l)=>/SCREEN_PICK TOOL=1/.test(l))');
});
await test('162: a stand still of before the connection was lost does not count, and a place has three numbers', 'speed=2', async (p) => {
  const locked = async (what) => { if (/by hand/i.test(await p.text())) throw new Error('It sends a hand in: ' + what); await dead(p, 'Pick up T1'); };
  await p.js('sim.hold(1);sim.publish()'); await sleep(200); await p.sim('lost'); await p.ready('Pick up T1');
  // the same fault at the same place, on a new connection whose first answer does not come
  const back = async () => { await p.js(`sim.up=false;sim.emit('close')`); await p.see('Printer connection lost'); await sleep(1400); await holdBack(p, '/objects.query.*motion_report/'); await p.js('sim.start()'); await holds(p); await sleep(700); await p.see('fell off'); };
  await back(); await locked('before the first answer'); await p.look('lost-again'); await p.js('letGo()'); await sleep(500); await locked('half a second'); await p.ready('Pick up T1'); await p.see('by hand');
  // an answer that was on its way when Klipper started again
  await holdBack(p, '/objects.query.*motion_report/'); await holds(p); await p.js(`sim.notify('notify_klippy_ready')`); await sleep(100); await p.js('letGo()'); await sleep(400); await locked('another start'); await p.ready('Pick up T1');
  // no place, or half of one
  for (const at of ['[]', '[100]', '[100,100]', '[100,100,null]', 'null']) { await p.js(`window.T||=sim.tick;sim.tick=function(d){T.call(sim,d);sim.o.motion_report={...sim.o.motion_report,live_velocity:0,live_position:${at}}};sim.o.motion_report={...sim.o.motion_report,live_position:${at}};sim.publish()`); await p.see('isn’t reporting whether the printhead is moving'); await sleep(1500); await locked(at); }
  await p.js(`sim.tick=function(d){T.call(sim,d);sim.o.motion_report={...sim.o.motion_report,live_velocity:0,live_position:[100,100,50,0]}}`); await sleep(500); await locked('not a second yet'); await p.ready('Pick up T1');
});
await test('166: every heat stays at or below what the printer allows', 'speed=4', async (p) => {
  await ear(p); const heats = () => ran(p, '/M140|M190|M104|TEMPERATURE|INDX_PA|^SCREEN_|BED_MESH/'), limit = async (bed, nozzle) => { await p.js(`sim.o.configfile.settings.heater_bed.max_temp=${bed};sim.o.configfile.settings.extruder.max_temp=${nozzle};sim.notify('notify_klippy_ready')`); await till(p, `dockside.s.limits?.bed===${bed}&&dockside.s.limits.nozzle===${nozzle}`); await p.js('ran.length=0'); };
  // feeding by hand: T3 has PETG, 230 °C
  await limit(120, 225); await p.js('dockside.acts.feed(3)'); await p.see('The nozzle preset is 230 °C, and this printer allows 225 °C at most'); await p.find('Set temperature'); await p.look('feed-limit'); await p.js('dockside.acts.feedheat(230)'); await sleep(300); eq(await heats(), [], 'feeding by hand'); await p.js('dockside.acts.feedheat(0)'); await sleep(200); eq(await heats(), ['SET_INDX_TOOL_TEMPERATURE TOOL=3 TARGET=0'], 'off always goes'); await p.js('dockside.set({sheet:null})');
  await limit(120, 230); await p.js('dockside.acts.feed(3)'); await p.tap('Heat to 230 °C'); await sleep(300); eq(await heats(), ['SET_INDX_TOOL_TEMPERATURE TOOL=3 TARGET=230'], 'at the limit'); await p.js(`sim.script('M104 S0');dockside.set({sheet:null})`);
  // the bed mesh: what is too hot can not be chosen, nor started
  await limit(75, 290); await bedLevel(p); await dead(p, '85°'); await dead(p, '105°'); await p.js(`dockside.acts.calbed(85)`); await p.see('The bed temperature is 85 °C, and this printer allows 75 °C at most'); await p.look('mesh-limit'); await dead(p, 'Start'); await p.js('dockside.acts.calrun()'); await sleep(400); eq(await heats(), [], 'the bed mesh'); await p.tap('60°'); await p.ready('Start'); await p.js('dockside.set({cal:null})');
  await limit(85, 290); await bedLevel(p); await p.tap('85°'); await p.tap('Start'); await till(p, `ran.some((l)=>l==='M190 S85')`); await p.js('dockside.set({cal:null})');
});
await test('167: no heat before the limits of this start are read', 'speed=4', async (p) => {
  await ear(p); const heats = () => ran(p, '/M140|TEMPERATURE|^SCREEN_/'); await holdBack(p, '/objects.query.*settings/'); await p.js(`sim.o.configfile.settings.heater_bed.max_temp=65;sim.o.heater_bed.target=50;sim.notify('notify_klippy_ready')`); await holds(p); await till(p, 'dockside.s.synced'); await p.js('ran.length=0');
  await p.js(`dockside.acts.heat('bed')`); await p.see('Reading the printer’s temperature limits'); await p.look('limits-read'); await p.js('dockside.acts.hset(85)'); await sleep(150); await dead(p, 'Heat to 85 °C'); await p.js('dockside.acts.hgo()'); await sleep(300); eq(await heats(), [], 'the bed');
  await p.js(`dockside.set({sheet:null});dockside.acts.preheat()`); await p.see('Preheat'); await sleep(500); await p.js('dockside.acts.phgo()'); await sleep(200); await p.js(`dockside.set({sheet:null});dockside.acts.feed(3)`); await sleep(200); await p.js('dockside.acts.feedheat(230)'); await sleep(200); await p.js('dockside.set({sheet:null})'); await bedLevel(p); await p.see('Reading the printer’s temperature limits'); await dead(p, 'Start'); await p.js('dockside.acts.calrun()'); await sleep(200); eq(await heats(), [], 'every other heat');
  // off goes, and so does STOP
  await p.js(`dockside.set({cal:null});dockside.acts.heat('bed');dockside.acts.hset(0)`); await p.tap('Turn off'); await sleep(200); eq(await heats(), ['M140 S0'], 'off'); await p.find('STOP');
  // they come: 85 °C is too much now
  await p.js('ran.length=0;letGo()'); await till(p, 'dockside.s.limits?.bed===65'); await p.js(`dockside.acts.heat('bed')`); await sleep(300); await dead(p, 'PETG'); await p.js('dockside.acts.hset(65)'); await p.tap('Heat to 65 °C'); await sleep(200); eq(await heats(), ['M140 S65'], 'the new limit');
  // a configuration that says nothing of it: what a Core One takes, as before
  await p.js(`window.A=sim.answer;sim.answer=async function(m,q){const r=structuredClone(await A.call(sim,m,q));if(q?.objects?.configfile?.includes?.('settings')){delete r.status.configfile.settings.extruder;delete r.status.configfile.settings.heater_bed}return r};sim.notify('notify_klippy_ready')`); await till(p, 'dockside.s.limits&&dockside.s.limits.bed===null'); await p.js(`ran.length=0;dockside.acts.heat('bed');dockside.acts.hset(85)`); await p.tap('Heat to 85 °C'); await sleep(200); eq(await heats(), ['M140 S85'], 'not said');
});
await test('172: a question at the start that gets no answer holds up nothing else', 'speed=4', async (p) => {
  await spy(p); const again = async (never) => { await p.js(`(()=>{window.C||=sim.answer;window.mute=${never};calls.length=0;sim.answer=function(m,q){const t=m+' '+JSON.stringify(q||{});return mute&&mute.test(t)?(window.late||=[],new Promise((r)=>late.push(()=>r(C.call(sim,m,q))))):C.call(sim,m,q)};sim.up=false;sim.emit('close');sim.start()})()`); await sleep(100); await till(p, 'dockside.s.synced'); };
  // the list of the commands
  await again('/gcode.help/'); await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.see('Start print'); await p.ready('Start later'); eq([await p.js('dockside.s.listed'), await p.js('!!dockside.s.limits'), (await calls(p, '/files.list/')).length > 0], [true, true, true], 'the files are there');
  // each of the others: the page goes on without it, and asks again
  for (const [never, has, comes] of [['/gcode_store/', 'dockside.s.listed&&dockside.s.limits&&dockside.s.cmds', 'true'], ['/settings/', 'dockside.s.listed&&dockside.s.cmds&&!dockside.s.limits', '!!dockside.s.limits'], ['/database.get_item.*prefs/', 'dockside.s.listed&&dockside.s.limits', 'true'], ['/database.get_item.*spools/', 'dockside.s.listed&&dockside.s.limits', '!!dockside.s.spools[1]'], ['/history.list/', 'dockside.s.listed&&dockside.s.limits', 'true']]) {
    await again(never); await till(p, `dockside.s.synced&&${has}`); if (never === '/settings/') { await p.js(`dockside.acts.heat('bed');dockside.acts.hset(60)`); await p.see('hasn’t reported its temperature limits yet', 14000); await p.look('limits-late'); await dead(p, 'Heat to 60 °C'); await p.js('dockside.set({sheet:null})'); } await p.js('window.mute=null'); await till(p, comes, 15000);
  }
  // an answer that belongs to the connection of before is not taken
  await p.js(`window.late=[]`); await again('/gcode.help/'); await till(p, 'late.length===1'); await p.js(`window.mute=null;window.C2=C;sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.synced&&dockside.s.cmds'); await p.js(`dockside.s.cmds=new Set(['NOW']);late.forEach((f)=>f())`); await sleep(500); eq(await p.js(`dockside.s.cmds.has('NOW')`), true, 'a late answer');
});
// --- 184, 185, 193, 197, 198: an answer that is old when it comes, or a refusal that is over in a moment -----
const back = (p, re, first = '0') => p.js(`sim.up=false;sim.emit('close');${first}`).then(() => holdBack(p, re)).then(() => p.js('sim.start()')).then(() => holds(p)).then(() => till(p, 'dockside.s.synced'));
const ask184 = (...x) => x.map((l) => `sim.respond('// action:prompt_${l}');`).join('');
const Q184 = ['begin Which one?', 'text Take one of these', 'footer_button This one|M118 this|primary', 'show'];
await test('184: the console of before does not take away a question of now, nor bring back one that is over', 'speed=4', async (p) => {
  const title = () => p.js('dockside.s.prompt?.title??null');
  // asked since: it stays
  await back(p, '/gcode_store/'); await p.js(ask184(...Q184)); await p.see('Take one of these'); await p.js('letGo()'); await sleep(500); eq(await title(), 'Which one?', 'it stays'); await p.find('This one');
  // over since: it does not come back
  await back(p, '/gcode_store/'); eq(await title(), null, 'not known yet'); await p.js(ask184('end')); await sleep(200); await p.js('letGo()'); await sleep(500); eq(await title(), null, 'it is over');
  // half of it in the answer, half of it since; and some of it in both
  await back(p, '/gcode_store/', ask184(Q184[0], Q184[1])); await p.js(ask184(Q184[2], Q184[3])); await sleep(200); eq(await title(), null, 'the half alone is nothing'); await p.js('letGo()'); await p.see('Take one of these'); eq(await p.js('[dockside.s.prompt.texts,dockside.s.prompt.footer.map(b=>b.label)]'), [['Take one of these'], ['This one']], 'both halves'); await p.js(ask184('end')); await p.gone('Take one of these');
  await p.js(`window.own=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.gcode_store')await new Promise(r=>setTimeout(r,400));return own(m,q)}`); await back(p, '/gcode_store/', ask184(Q184[0], Q184[1])); await p.js(ask184(Q184[2], Q184[3])); await sleep(700); await p.js('letGo()'); await p.see('Take one of these'); eq(await p.js('dockside.s.prompt.footer.map(b=>b.label)'), ['This one'], 'once');
  // what was refused at this moment stays to be read
  await p.js('sim.answer=own'); await back(p, '/gcode_store/'); await p.js(`sim.respond('!! Not that')`); await p.see('Not that'); await p.js('letGo()'); await sleep(400); eq(await p.js('dockside.s.errors.map(e=>e.text)'), ['Not that'], 'the error'); await p.js(`dockside.s.errors.length=0;${ask184('end')}`);
  // the first question gets no answer, and the answer to the second is the old one
  await back(p, '/gcode_store/'); await sleep(10500); await holdBack(p, '/gcode_store/'); await holds(p); await p.js(ask184(...Q184)); await p.see('Take one of these'); await p.js('letGo()'); await sleep(500); eq(await title(), 'Which one?', 'after a second try');
});
await test('185: a setting that was chosen while the saved ones were read stays', 'speed=4', async (p) => {
  await ear(p); await p.js(`sim.db.prefs={autoload:true,sleep:30,bright:55}`); await back(p, '/get_item.*"prefs"/'); await p.js('ran.length=0'); await p.tap('Settings'); await p.tap('Offer to load new filament'); await sleep(500); eq(await ran(p, '/AUTOLOAD/'), ['AUTOLOAD ENABLE=0'], 'off');
  await p.js('letGo()'); await sleep(900); eq([(await ran(p, '/AUTOLOAD/')).filter((l) => l !== 'AUTOLOAD ENABLE=0'), await p.js(`[sim.o['gcode_macro AUTOLOAD'].enabled,dockside.s.prefs.autoload,dockside.s.prefs.sleep,dockside.s.prefs.bright]`), await p.js('sim.db.prefs')], [[], [false, false, 30, 55], { autoload: false, sleep: 30, bright: 55 }], 'it stays off, and the other settings are the saved ones');
  // the connection goes before it is kept: it is kept with the next one
  await p.js(`window.own=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.database.post_item'&&q.key==='prefs.sleep')throw new Error('Lost');return own(m,q)};dockside.acts.psleep(60)`); await sleep(300); eq(await p.js('sim.db.prefs.sleep'), 30, 'not kept'); await p.js(`sim.answer=own;sim.up=false;sim.emit('close');sim.start()`); await till(p, 'sim.db.prefs.sleep===60'); eq(await p.js('dockside.s.prefs.sleep'), 60, 'and shown');
  // what another screen sets later counts
  await p.js(`sim.db.prefs.sleep=5;sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.prefs.sleep===5');
});
await test('193: the spools as they were read first do not come back over later ones', 'speed=4', async (p) => {
  await spy(p); await p.js(`sim.keepSpool(1,{type:'PLA',vendor:'Polymaker',name:'Lipstick Red',color:'#c1272d',left:600})`); await back(p, '/get_item.*"tool_spools"/'); await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x');
  await p.js(`sim.keepSpool(1,{type:'PLA',vendor:'Polymaker',name:'Orange',color:'#ff8000',left:5});void sim.script('SET_FILAMENT_SPOOL TOOL=1 VENDOR="Polymaker" NAME="Orange" COLOR=ff8000')`); await p.see('T1 has too little filament'); await sleep(400); await p.js('letGo()'); await sleep(700);
  await p.see('T1 has too little filament'); await p.see('Print anyway'); eq(await p.js('[dockside.s.spools[1].name,dockside.s.spools[1].left]'), ['Orange', 5], 'the later one'); await p.look('spool-read-late');
  // a choice of this screen that was saved in the meantime
  await holdBack(p, '/get_item.*"tool_spools"/'); await p.js(`void sim.script('SET_FILAMENT_SPOOL TOOL=2 VENDOR="Elsewhere"')`); await holds(p); await p.js(`dockside.setSpool(1,{type:'PLA',vendor:'Polymaker',name:'Teal',color:'#17857f',left:700})`); await till(p, `Object.values(sim.db.tool_spools).some(x=>x.spool?.name==='Teal')`); await sleep(400); await p.js('letGo()'); await sleep(700); eq(await p.js('dockside.s.spools[1].name'), 'Teal', 'what was chosen here');
});
await test('197: an older list does not take the place of a newer one', 'speed=4', async (p) => {
  const late = async (re, change, seen, what) => {
    // (the older one comes late, and the older one fails late)
    for (const fails of [false, true]) {
      await p.js(`window.own=sim.call;window.held=0;window.first=true;sim.call=async function(m,q){const t=m;if(first&&${re}.test(t)){first=false;held++;const r=await own.call(sim,m,q);await new Promise(f=>window.letGo=f);if(${fails})throw new Error('Not now');return r}return own.call(sim,m,q)}`);
      await p.js(change[0]); await holds(p); await p.js(change[1]); await till(p, seen); await p.js('letGo()'); await sleep(400); eq(await p.js(`!!(${seen})`), true, `${what}, ${fails ? 'a late failure' : 'a late answer'}`); await p.js(`sim.call=own;${change[2]}`); await sleep(400);
    }
    // the newest one fails: there is nothing newer to wait for
    await p.js(`window.own=sim.answer;sim.answer=async function(m,q){if(${re}.test(m))throw new Error('Not now');return own.call(sim,m,q)};${change[0]}`); await sleep(400); eq(await p.js(what === 'history' ? 'dockside.s.history.failed' : 'dockside.s.cams.length===1'), true, `${what}, the newest one (cameras that could not be read stay)`); await p.js('sim.answer=own');
  };
  const cam = `[{name:'Test cam',enabled:true,service:'mjpegstreamer',snapshot_url:'http://127.0.0.1:9/snap',stream_url:'',flip_horizontal:false,flip_vertical:false,rotation:0}]`;
  await late('/webcams.list/', [`sim.notify('notify_webcams_changed',{})`, `sim.cams=${cam};sim.notify('notify_webcams_changed',{})`, 'sim.cams=[]'], 'dockside.s.cams.length===1', 'cameras');
  await late('/history.list/', [`sim.notify('notify_history_changed',{})`, `sim.jobs.unshift({...sim.jobs[0],job_id:'NEW',status:'in_progress'});sim.notify('notify_history_changed',{})`, 'sim.jobs.shift()'], `dockside.s.history.jobs[0].job_id==='NEW'`, 'history');
});
await test('198: a configuration that can not be read in this moment is not one without limits', 'speed=4', async (p) => {
  await ear(p); const heats = () => ran(p, '/TEMPERATURE|M104|M109/');
  await p.js(`sim.o.configfile.settings.extruder.max_temp=225;window.A=sim.answer;window.no=true;sim.answer=async function(m,q){if(no&&q?.objects?.configfile?.includes?.('settings'))throw new Error('Not now');return A.call(sim,m,q)};sim.notify('notify_klippy_ready')`); await sleep(300); await till(p, 'dockside.s.synced'); await sleep(500);
  eq(await p.js('dockside.s.limits'), null, 'not known'); await p.js('ran.length=0;dockside.acts.feed(3)'); await p.see('hasn’t reported its temperature limits yet'); await p.js('dockside.acts.feedheat(230)'); await sleep(300); eq(await heats(), [], 'no heat'); await p.js(`dockside.set({sheet:null});dockside.acts.heat('head');dockside.acts.hset(0)`); await p.tap('Turn off'); await sleep(300); eq((await heats()).length, 1, 'off goes');
  await p.js('ran.length=0;window.no=false'); await till(p, 'dockside.s.limits?.nozzle===225', 9000); await p.js('dockside.set({sheet:null});dockside.acts.feed(3)'); await p.see('225 °C at most'); await p.js('dockside.acts.feedheat(230)'); await sleep(300); eq(await heats(), [], 'and it is too hot for this printer');
});
// --- 186, 187, 189, 194, 195: hands on: what a question, a choice and a tool are about -------
const onlyPa = async (p, n) => { await cal(p, '9 Pressure advance'); await p.js(`dockside.set({cal:{...dockside.ui.cal,pick:${JSON.stringify([n].flat())}}})`); await p.tap('Measure '); };
const BUSY186 = 'Print in progress. You can continue after it ends.';
const inPrint186 = async (p, labels, cmds, look) => {
  await sleep(600); await p.js('sim.hostJob(true);sim.publish();calls.length=0'); await p.see(BUSY186); for (const l of labels) await dead(p, l); if (look) await p.look(look);
  const target = await p.js('sim.o.extruder.target'); for (const c of cmds) await p.js(`dockside.acts.prompt('${c}')`); await sleep(300);
  eq([await calls(p, '/_(LOAD|CHANGE|COLD)/'), await p.js('sim.o.extruder.target')], [[], target], `nothing is sent for ${labels}`);
};
const noPrint186 = async (p, label) => { await p.js('sim.hostJob(false);sim.publish()'); await p.gone(BUSY186); await p.ready(label); };
// (a printer from #429 on ends its last question with an Abort of its own)
const endLoad = async (p) => p.tap(await p.js('!!sim.lastAbort') ? 'Abort' : 'End load');
for (const [port, of] of [['', ''], ['&port=next', ' (#429)']]) await test(`186: the steps of a load do not go on in a print${of}`, `speed=8${port}`, async (p) => {
  await spy(p); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Filament detected at the inlet', 20000);
  await inPrint186(p, ['Continue'], ['_LOAD_FILAMENT_RUN'], 'load-in-print'); await p.ready('Abort');
  await noPrint186(p, 'Continue'); await p.tap('Continue'); await p.see('Did filament come out', 20000);
  // this question has no way out of its own before #429.  The print keeps its heat
  await inPrint186(p, ['Yes', 'Feed again'], ['_LOAD_FILAMENT_DONE', '_LOAD_FILAMENT_AGAIN'], 'load-in-print-check'); await p.js('sim.o.extruder.target=210;sim.publish()');
  await endLoad(p); await p.gone('Did filament come out'); eq([await calls(p, '/_LOAD/'), await p.js('sim.o.extruder.target'), await p.js(`sim.o['gcode_macro LOAD_FILAMENT'].check`), await p.js('dockside.ui.flow')], [[`_LOAD_FILAMENT_ABORT LOAD=${await loadNr(p)}`], 210, false, null], 'ended');
  // an Abort is one all the same
  await noPrint186(p, 'Care'); await p.js(`dockside.ui.sel=new Set([1]);dockside.acts.pick('change')`); await p.tap('Teal'); await p.tap('Change tool 1'); await p.see('Pull the old filament out', 20000);
  await inPrint186(p, ['Continue'], ['_CHANGE_FILAMENT_LOAD']); await noPrint186(p, 'Continue'); await p.js('sim.hostJob(true);sim.publish()'); await p.see(BUSY186); await p.tap('Abort'); await p.gone('Pull the old filament out'); eq(await calls(p, '/_CHANGE/'), ['_CHANGE_FILAMENT_ABORT'], 'aborted');
  // several, and the offer of the printer
  await noPrint186(p, 'Care'); await p.js(`dockside.ui.sel=new Set([2,3]);dockside.acts.pick('change')`); await p.tap('Teal').catch(() => 0); await p.js(`dockside.ui.picker&&!dockside.ui.picker.to&&!dockside.ui.picker.done&&dockside.acts.spool(document.querySelector('.spools .sp').dataset.arg)`); await p.tap('Change 2 tools'); await p.see('Change the filament in tools 2, 3', 30000);
  await inPrint186(p, ['Continue'], ['_CHANGE_ALL_LOAD']); await p.tap('Abort'); await p.gone('Change the filament in tools'); await noPrint186(p, 'Care');
});
await test('186: nor do those of a cold pull', 'speed=20', async (p) => {
  await spy(p); await p.js(`dockside.acts.coldrun(1)`);
  for (const [see, cmd] of [['Have light-colored PLA ready, and stay', 'PICK'], ['Press down the blue fitting', 'FILAMENT'], ['through the top port until', 'FLUSH'], ['watch the nozzle tip', 'PURGE'], ['Did melted PLA come out', 'PACK'], [/pull/i, 'PULL'], ['Pull the strand out', 'DOCK']]) {
    await p.see(see, 30000); if (cmd === 'PULL') await p.see('Ready to pull', 30000); await inPrint186(p, ['Continue'], [`_COLD_PULL_${cmd}`], cmd === 'DOCK' && 'cold-in-print');
    if (cmd === 'DOCK') { await p.tap('End cold pull'); await p.gone('Pull the strand out'); eq([await calls(p, '/_COLD/'), await p.js(`sim.o['gcode_macro COLD_PULL'].step`)], [['_COLD_PULL_ABORT PULL=1'], 'none'], 'ended'); break; }
    await noPrint186(p, 'Continue'); await p.tap('Continue');
  }
});
await test('187: a load that began elsewhere has nothing of the spool that was chosen here', 'speed=8', async (p) => {
  await spy(p); const run = (x) => p.js(`void sim.script('${x}')`), slot = (n) => p.js(`sim.o.filaments.slots[${n}]?.name??null`), kept = (n) => p.js(`sim.spoolsKept[${n}]?.name??null`), told = () => calls(p, '/SET_FILAMENT_SPOOL TOOL=. .*NAME/');
  const begin = async () => { await p.js('dockside.set({flow:null,picker:null});calls.length=0'); await p.js(`dockside.ui.sel=new Set([6]);dockside.acts.pick('load')`); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Filament detected at the inlet', 20000); };
  const done = async (n) => { await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].waiting&&sim.o['gcode_macro LOAD_FILAMENT'].tool===${n}&&sim.o.indx_filament_sensors.filament_detected[${n}]`, 20000); await sleep(400); await run('_LOAD_FILAMENT_RUN'); await p.see('Did filament come out', 20000); await sleep(300); await run('_LOAD_FILAMENT_DONE'); await p.gone('Did filament come out'); await till(p, 'sim.o.indx_toolchanger.tool<0', 20000); await sleep(1500); };
  // another tool
  await begin(); await run('UNLOAD_FILAMENT TOOL=1'); await till(p, `sim.o.filaments.loaded[1]==='---'`, 20000); await run('LOAD_FILAMENT TOOL=1 FILAMENT=PLA'); await p.see('into tool 1', 20000); await sleep(400);
  eq(await p.js('[dockside.ui.flow.tool,dockside.ui.flow.tools,dockside.ui.flow.to??null]'), [1, [1], null], 'the steps are of tool 1'); await p.look('load-elsewhere'); await done(1); eq([await told(), await slot(1), await kept(1)], [[], null, null], 'tool 1 has no name');
  // the same tool once more, and another material where the printer gives no numbers
  await p.js(`sim.o.filaments.loaded[6]='---';sim.publish()`); await sleep(300); await begin(); const nr = await loadNr(p); await run('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].load>${nr}`, 20000); await done(6); eq([await told(), await slot(6)], [[], null], 'the other load of tool 6');
  await p.js(`Object.defineProperty(sim,'loadNo',{get:()=>''});sim.o.filaments.loaded[6]='---';sim.publish()`); await sleep(300); await begin(); await run('LOAD_FILAMENT TOOL=6 FILAMENT=PETG'); await p.see('Load PETG into tool 6', 20000); await done(6); eq(await p.js('sim.o.filaments.loaded[6]'), 'PETG', 'the material'); eq([await told(), await slot(6)], [[], null], 'PETG is not the PLA');
  // and once it is named, the next load of it is another one
  await p.js(`sim.o.filaments.loaded[6]='---';sim.publish()`); await sleep(300); await begin(); await done(6); eq([(await told()).length, await slot(6), await kept(6)], [1, 'Teal', 'Teal'], 'the one that was chosen');
});
await test('187: several tools with one choice, whatever the printer says when', 'speed=8', async (p) => {
  // (the question comes before the macro says which tools it is about: the choice is not lost by that)
  await p.js(`sim.o.filaments.loaded[5]='---';sim.o.indx_filament_sensors.filament_detected[5]=false;sim.publish()`); await sleep(400);
  await p.js(`(()=>{const lf=sim.o['gcode_macro LOAD_FILAMENT'],n=sim.notify.bind(sim);sim.notify=(m,...a)=>{const x=a[0]?.['gcode_macro LOAD_FILAMENT'];if(m==='notify_status_update'&&x){delete a[0]['gcode_macro LOAD_FILAMENT'];setTimeout(()=>n(m,{'gcode_macro LOAD_FILAMENT':x},0),600)}return n(m,...a)}})()`);
  await p.js(`dockside.ui.sel=new Set([5,6]);dockside.acts.pick('load')`); await p.tap('Teal'); await p.tap('Load 2 tools');
  for (const n of [5, 6]) { await p.see(`into tool ${n}`, 20000); await till(p, `sim.o.indx_filament_sensors.filament_detected[${n}]`); await sleep(1200); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(1200); await p.tap('Yes'); }
  await p.see('are loaded', 20000); await sleep(600); eq(await p.js(`[5,6].map(n=>[sim.o.filaments.slots[n]?.name,sim.spoolsKept[n]?.name])`), [['Teal', 'Teal'], ['Teal', 'Teal']], 'both have it');
});
await test('189: pressure advance is measured with the tool and the temperature of now', 'speed=6', async (p) => {
  await ear(p); const pa = () => ran(p, '/INDX_PA_CALIBRATE/'), late = async (n) => { await p.js('ran.length=0'); await holdBack(p, '/objects.query .*active_tool/'); await onlyPa(p, n); await holds(p); await p.js('sim.publish()'); await till(p, `dockside.s.p.indx_toolchanger.tool===${n}&&dockside.s.p.filaments.active_tool===${n}`, 20000); };
  // another tool while the answer about T0 is on its way
  await late(0); await p.js(`sim.script('SCREEN_PICK TOOL=3').then(()=>sim.publish())`); await till(p, 'dockside.s.p.indx_toolchanger.tool===3&&dockside.s.p.filaments.active_tool===3', 20000); await p.js('letGo()'); await p.see('The printhead holds T3. Expected T0. No measurement was taken.', 20000); await p.look('pa-other-tool'); eq(await pa(), [], 'nothing was heated');
  // another material of the same tool: its own temperature
  await p.tap('Back to calibration'); await late(0); await p.js(`sim.o.filaments.loaded[0]='PETG';sim.publish()`); await till(p, `dockside.s.p.filaments.name==='PETG'`); await p.js('letGo()'); await p.see('1 tool measured', 40000); eq(await pa(), ['INDX_PA_CALIBRATE TEMP=230 FEEDRATE=5'], 'as PETG');
  // and one that is picked when the command waits already: the tool is said again in the same script
  await p.js(`(()=>{const c=sim.call.bind(sim);sim.call=async(m,q)=>{if(/INDX_PA_CALIBRATE/.test(q?.script||'')){window.sent=q.script;await sim.script('SCREEN_PICK TOOL=2')}return c(m,q)}})()`); await p.tap('Done'); await onlyPa(p, 1); await p.see('1 tool measured', 40000); eq([await p.js('sent.split(String.fromCharCode(10))[0]'), await p.js('sim.o.indx_pressure_advance.results[2]??null')], ['SCREEN_PICK TOOL=1', null], 'T1 and not T2');
});
await test('194: a stuck nozzle goes into the dock of the nozzle that is in the head now', 'speed=6', async (p) => {
  await ear(p); const sent = () => ran(p, '/_RELEASE_NOZZLE_RUN/'), ask = async (see) => { await p.js(`void sim.script('INDX_RELEASE_NOZZLE')`); await p.see(see); await sleep(600); }, press = async (dock) => { await p.js(`dockside.acts.prompt('_RELEASE_NOZZLE_RUN DOCK=${dock}')`); await sleep(300); eq(await sent(), [], `dock ${dock} is not sent`); };
  const known = 'Dock 3 must be empty', gone = async (x) => { await p.tap('Cancel'); await p.gone(x); };
  // another tool since; and the first one again
  await ask(known); await p.ready('Release'); await p.js(`void sim.script('SCREEN_PICK TOOL=1')`); await p.see('The printhead now holds T1. Cancel, then start again.', 20000); await dead(p, 'Release'); await p.look('stuck-other-tool'); await press(3); await gone(known);
  await p.js(`void sim.script('SCREEN_PICK TOOL=3')`); await till(p, 'dockside.s.p.indx_toolchanger.tool===3', 20000);
  // a print, while it runs and when it is over
  await ask(known); await p.js('sim.o.extruder.target=210;sim.hostJob(true);sim.publish()'); await p.see(BUSY186); await dead(p, 'Release'); await p.look('stuck-in-print'); await press(3); eq(await p.js('sim.o.extruder.target'), 210, 'the heat of the print'); await p.js('sim.hostJob(false);sim.publish()'); await p.see('A print has started since this question'); await dead(p, 'Release'); await press(3); await gone(known);
  // no nozzle any more
  await ask(known); await p.js(`sim.o.indx_head.nozzle_present='absent';sim.publish()`); await p.see('The printhead isn’t holding a nozzle.'); await dead(p, 'Release'); await press(3); await gone(known);
  // one that the printer does not know: the same, and one that came in its place
  await p.js(`sim.hold(-1);sim.o.indx_head.nozzle_present='present';sim.publish()`); await sleep(400); const which = 'Which dock did it come from?';
  await ask(which); await p.ready('Dock 5'); await p.js('sim.hostJob(true);sim.publish()'); await p.see(BUSY186); await dead(p, 'Dock 5'); await press(5); await p.js('sim.hostJob(false);sim.publish()'); await p.see('A print has started since this question'); await gone(which);
  await ask(which); await p.js(`sim.o.indx_head.nozzle_present='absent';sim.publish()`); await p.see('isn’t holding a nozzle'); await p.js(`sim.o.indx_head.nozzle_present='present';sim.publish()`); await p.see('The nozzle in the printhead has changed since this question'); await dead(p, 'Dock 5'); await press(5); await gone(which);
  await ask(which); await p.js('sim.hold(1);sim.publish()'); await p.see('has changed since this question'); await press(1); await gone(which);
  // and as it is asked
  await p.js(`sim.hold(3);sim.o.indx_head.nozzle_present='present';sim.publish()`); await sleep(400); await ask(known); await p.tap('Release'); await p.gone(known); await sleep(1200); eq([await sent(), await p.js('sim.o.indx_toolchanger.tool')], [['_RELEASE_NOZZLE_RUN DOCK=3'], -1], 'in its dock');
});
await test('195: a roll that only the printer has in a tool can not go into another one', 'speed=8&fdb=on', async (p) => {
  await ear(p); const mark = `sim.script('SET_FILAMENT_SPOOL TOOL=1 VENDOR="Prusament" NAME="Prusament PLA Jungle Green" COLOR=2e7d4f FILAMENT_ID=fdb-pla-2 SPOOL_ID=sp-3')`, roll = () => p.js(`[...document.querySelectorAll('.spools .sp')].filter(b=>/Jungle Green/.test(b.innerText)).map(b=>[b.disabled,/In T1\\./.test(b.innerText)])`);
  const pick = async () => { await p.js(`dockside.set({flow:null,picker:null});dockside.ui.sel=new Set([6]);dockside.acts.pick('load')`); await p.see('tool 6?'); await p.tap('PLA'); await sleep(200); };
  await pick(); eq(await roll(), [[false, false]], 'free'); await p.tap('Prusament PLA Jungle Green'); await p.see('Load tool 6');
  // told while the choice is made: the last look finds it
  await p.js(mark); await sleep(900); eq(await p.js(`[sim.o.filaments.slots[1].spool_id,!!dockside.s.spools[1],dockside.s.spools[1]?.db?.spool??null]`), ['sp-3', true, null], 'the record of this screen has no roll');
  await p.tap('Load tool 6'); await p.see('This spool is in T1'); eq(await ran(p, '/LOAD_FILAMENT/'), [], 'nothing is loaded'); await sleep(200); eq(await roll(), [[true, true]], 'and it is said'); await p.look('fdb-roll-printer');
  // told during the load: the filament is named, and the roll is not
  await p.js(`sim.script('SET_FILAMENT_SPOOL TOOL=1')`); await sleep(900); await pick(); await p.tap('Prusament PLA Jungle Green'); await p.tap('Load tool 6'); await p.see('into tool 6', 20000); await sleep(700); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await p.js(mark); await sleep(900); await p.tap('Yes'); await p.see('Tool 6 is loaded', 20000); await sleep(600);
  eq(await p.js(`[1,6].map(n=>[sim.o.filaments.slots[n].filament_id,sim.o.filaments.slots[n].spool_id])`), [['fdb-pla-2', 'sp-3'], ['fdb-pla-2', null]], 'one roll, one tool');
});
// --- 157: a delayed print whose file was replaced before its time -------------
const sched157 = async (p, f = 'cable_clip_4x') => { await p.js(`dockside.acts.go('files')`); await p.tap(f); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); await sleep(300); };
const armed157 = (p) => p.js(`sim.o['gcode_macro PRINT_AFTER'].file`);
await test('157: a scheduled print whose file was replaced is canceled, and set again only after another look', 'speed=4', async (p) => {
  await ear(p); const due = () => p.js('dockside.s.plate.due??null');
  // (sent again with the time and the size of before, and with another time)
  for (const [how, go] of [['the same time', () => p.js(`sim.edit('cable_clip_4x.gcode',{referenced_tools:[7],filament_type:'ASA',filament_weights:[0,0,0,0,0,0,0,12]})`)], ['another time', () => replace(p, 'cable_clip_4x.gcode', { referenced_tools: [1] })]]) {
    await sched157(p); eq(await armed157(p), 'cable_clip_4x.gcode', `${how}: set`); const { id } = await due(); eq(id, await p.js(`sim.o['gcode_macro PRINT_AFTER'].id`), 'with the number of the printer'); await p.js('ran.length=0');
    await go(); await p.see('was canceled'); await p.see('Review the new file'); if (how === 'the same time') await p.look('later-replaced');
    eq([await armed157(p), await ran(p, '/PRINT_AFTER/'), await due(), await p.js('sim.db.plate.wait??null')], ['', [`PRINT_AFTER CANCEL=1 ID=${id}`], null, null], `${how}: that one, and nothing set again`); await p.tap('OK'); await p.gone('is scheduled');
    // looked at and set again: it stays
    await sched157(p); await sleep(1500); eq(await armed157(p), 'cable_clip_4x.gcode', `${how}: the new file, after a look`); await p.tap('Cancel'); await p.gone('is scheduled'); await sleep(300); eq([await armed157(p), await due()], ['', null], 'canceled on Home');
  }
});
await test('157: a printer that does not cancel it: Dockside says that it may still start, and tries again', 'speed=4', async (p) => {
  await sched157(p); await p.js(`window.own=sim.PRINT_AFTER;sim.PRINT_AFTER=async function(a){if(a.CANCEL)throw new Error('Not now');return own.call(sim,a)};sim.edit('cable_clip_4x.gcode',{referenced_tools:[7]})`);
  await p.see('It may still start by itself'); await p.see('Not now'); await p.look('later-replaced-armed'); await p.tap('OK'); await p.js(`dockside.acts.go('home')`); await p.see('was replaced and may still start'); await p.gone('Scheduled to start in', 8000); await p.look('later-replaced-home');
  await p.js('sim.PRINT_AFTER=own'); await p.see('was canceled', 12000); eq(await armed157(p), '', 'canceled at last');
});
await test('157: a printer that does not count its delayed prints', 'speed=4', async (p) => {
  await p.js(`delete sim.o['gcode_macro PRINT_AFTER'].id;window.own=sim.PRINT_AFTER;sim.PRINT_AFTER=async function(a){if('ID' in a)throw new Error('ID?');return own.call(sim,a)};delete dockside.s.p['gcode_macro PRINT_AFTER'].id`);
  await sched157(p); await p.js(`sim.edit('cable_clip_4x.gcode',{referenced_tools:[7]})`); await p.see('was canceled'); eq(await armed157(p), '', 'canceled'); await p.tap('OK');
  await sched157(p); await sleep(1500); eq(await armed157(p), 'cable_clip_4x.gcode', 'the new file stays set');
});
// (Codex on 180: what is asked right before it is set takes its time too, and the moment that was chosen can pass)
await test('157: a time that passes while Dockside still asks schedules nothing', 'speed=4', async (p) => {
  const at = async (ms) => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.tap('Start later'); await sleep(300); await p.js(`dockside.set({sheet:{...dockside.ui.sheet,at:Date.now()+${ms}}});ran.length=0;void dockside.acts.laterrun('at')`); }, sets = () => ran(p, '/PRINT_AFTER FILE/');
  await ear(p); await p.js(`window.own=sim.call;window.slow={};sim.call=async function(m,a){const x=slow[m+' '+(a?.key??'')];if(x)await new Promise(r=>setTimeout(r,x));return own.call(sim,m,a)}`);
  // the record of the plate comes late
  await p.js(`slow['server.database.get_item plate']=3000`); await at(6500); await p.see('That time has passed', 9000); await sleep(400); eq([await armed157(p), await sets()], ['', []], 'nothing is set'); await p.js('slow={};dockside.set({sheet:null})');
  // ... or the note of one before, that the printer has not any more, is slow to go
  await sched157(p); await p.js(`sim.o['gcode_macro PRINT_AFTER'].file=''`); await p.gone('is scheduled'); eq(await p.js('dockside.s.plate.due.file'), 'cable_clip_4x.gcode', 'noted still'); await p.js(`slow['server.database.post_item plate.due']=3000`); await at(6500); await p.see('That time has passed', 9000); await p.js('slow={}'); await sleep(400);
  eq([await armed157(p), await sets(), await p.js('sim.db.plate.due??null')], ['', [], null], 'nothing is set, and nothing is noted'); await p.see('Print a file');
  // time enough: the wait counts from the moment of sending
  await p.js(`slow['server.database.get_item plate']=2000`); await at(20000); await p.see('Scheduled for', 9000); const [one] = await sets(), secs = +/SECONDS=(\d+)/.exec(one)?.[1]; eq([/MINUTES=0 /.test(one), secs >= 16 && secs <= 18], [true, true], `it counts from there: ${one}`);
});
// --- 165: a choice that is tried again does not go over a newer one ------------
await test('165: a spool that is saved late does not replace the one that another screen named since', 'speed=4', async (p) => {
  const names = (n) => p.js(`[sim.spoolsKept[${n}]?.name,sim.o.filaments.slots[${n}]?.name,dockside.s.spools[${n}]?.name]`);
  await p.js(`(()=>{const c=sim.call;window.full=true;sim.call=async(m,q)=>{if(window.full&&/post_item/.test(m)&&/^tool_spools/.test(q.key))throw new Error('Disk full');return c.call(sim,m,q)}})()`);
  await p.js(`void dockside.setSpool(0,{type:'PLA',name:'First',color:'#ff0000'})`); await p.see('Filament not saved'); await p.tap('OK');
  await p.js(`sim.keepSpool(0,{type:'PLA',name:'Second',color:'#ffffff'});sim.script('SET_FILAMENT_SPOOL TOOL=0 NAME="Second" COLOR=ffffff');window.full=false`); await sleep(7000); eq(await names(0), ['Second', 'Second', 'Second'], 'the newer one');
  // nothing in between: the first one is saved after all
  await p.js(`window.full=true;void dockside.setSpool(1,{type:'PLA',name:'Third',color:'#00ff00'})`); await p.see('Filament not saved'); await p.tap('OK'); await p.js('window.full=false'); await sleep(7000); eq(await names(1), ['Third', 'Third', 'Third'], 'saved at the second try');
});
// --- 168: one roll is in one tool --------------------------------------------
await test('168: a roll that is in a tool can not be loaded into another one', 'speed=8&fdb=on', async (p) => {
  await ear(p); await p.js(`sim.o.filaments.loaded[5]='---';sim.o.indx_filament_sensors.filament_detected[5]=false;sim.publish()`); await sleep(500);
  const pick = async (n, kind = 'load') => { await p.js(`dockside.set({flow:null,picker:null});dockside.ui.sel=new Set([${n}]);dockside.acts.pick('${kind}')`); await p.see(`tool ${n}?`); await p.tap('PLA'); await sleep(200); }, step = async (n) => { await p.see(`into tool ${n}`, 20000); await sleep(700); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(600); await p.tap('Yes'); await p.see(`Tool ${n} is loaded`, 20000); await sleep(500); };
  const rolls = () => p.js(`Object.fromEntries([...document.querySelectorAll('.spools .sp')].filter(b=>/ g/.test(b.innerText)).map(b=>[b.querySelector('span').innerText,b.disabled]))`), slot = (n) => p.js(`sim.o.filaments.slots[${n}]?.spool_id||''`);
  await pick(6); eq(Object.values(await rolls()).every((x) => x === false), true, 'all of them are free'); await p.tap('Prusament PLA Jungle Green'); await p.tap('Load tool 6'); await step(6); eq(await slot(6), 'sp-3', 'tool 6');
  // the same roll again: it says where it is.  Another roll of a filament that is in a tool is free
  await pick(5); const now = await rolls(), busy = Object.keys(now).filter((k) => now[k]); eq([busy.length, /^In T6\. /.test(busy[0])], [1, true], 'the one in tool 6'); await p.look('fdb-roll-taken');
  await p.js(`dockside.acts.spool([...document.querySelectorAll('.spools .sp')].find(b=>b.disabled).dataset.arg)`); await p.see('This spool is in T6'); eq(await p.js('dockside.ui.picker.to'), null, 'not taken'); await p.gone('This spool is in T6', 6000);
  await p.js(`dockside.acts.spool([...document.querySelectorAll('.spools .sp')].find(b=>b.innerText.includes('Roll 1')).dataset.arg)`); await p.tap('Load tool 5'); await step(5); eq(await slot(5), 'sp-1', 'roll 1 of Galaxy Black');
  await pick(4, 'change'); const two = await rolls(); eq([Object.keys(two).filter((k) => two[k]).length, two[Object.keys(two).find((k) => /Roll 2/.test(k))]], [2, false], 'roll 2 of the same filament');
  // chosen, and by then another screen has loaded it: nothing begins
  await p.js(`dockside.acts.spool([...document.querySelectorAll('.spools .sp')].find(b=>b.innerText.includes('Roll 2')).dataset.arg)`); await p.see('Hold to start'); await p.js(`(()=>{const r={type:'PLA',name:'Prusament PLA Galaxy Black',color:'#2f3137',db:{filament:'fdb-pla-1',spool:'sp-2'}};sim.keepSpool(0,r);dockside.s.spools[0]=r;dockside.set({});ran.length=0})()`);
  await p.tap('Change tool 4'); await p.see('This spool is in T0'); await sleep(300); eq([await ran(p, '/CHANGE_FILAMENT/'), await p.js('dockside.ui.picker?.to??null')], [[], null], 'another one is to be chosen'); await p.look('fdb-roll-gone');
  // a tool that is empty has none
  await p.js(`sim.o.filaments.loaded[6]='---';sim.publish()`); await sleep(400); eq(Object.entries(await rolls()).filter(([, x]) => x).some(([k]) => /T6/.test(k)), false, 'tool 6 is empty');
});
await test('168: in a filament change of a print, a roll of another tool is not offered', 'speed=4&fdb=on', async (p) => {
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'), other = n ? 0 : 1;
  await p.js(`(()=>{const r={type:'PLA',name:'Prusament PLA Jungle Green',color:'#2e7d4f',db:{filament:'fdb-pla-2',spool:'sp-3'}};sim.o.filaments.loaded[${other}]='PLA';sim.keepSpool(${other},r);dockside.s.spools[${other}]=r;sim.publish();dockside.set({})})()`);
  await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back'); await p.tap('Which spool are you loading?'); await sleep(300); await p.look('fdb-change-taken');
  eq(await p.js(`[...document.querySelectorAll('.spin button')].filter(b=>b.disabled).map(b=>b.innerText.replace(/\\s+/g,' ').trim())`), [`Prusament PLA Jungle Green In T${other}. 238 g, Drybox A`], 'one is taken');
});
// --- 173: a database that takes nothing is not one that has kept it -----------
// --- 182 to 192: what is looked at right before a print is started or scheduled -----
const at182 = async (p) => { await sched157(p); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.tap('Close'); await p.see('needs a clear plate'); await sleep(400); };
const guest = async (p) => { await p.js('sim.hostJob(true);sim.publish()'); await sleep(250); await p.js('sim.hostJob(false);sim.publish()'); await sleep(250); };   // (a print that is over before anybody looks)
const PLATE = '/database.get_item.*"plate"/', ARMED = '/objects.query.*PRINT_AFTER/', setsOf = (p) => calls(p, '/PRINT_AFTER FILE|M863|M864|SDCARD_PRINT/');
// (the screen reads the record of the plate now and then by itself: what is held back below has to be the read of the tap)
const noPoll = (p) => p.js(`(()=>{const t=window.setTimeout.bind(window);window.setTimeout=(f,ms,...a)=>/if \\(!setting\\) await syncPlate/.test(String(f))?0:t(f,ms,...a)})()`);
await test('182: a plate is clear as it was at the tap: a print that ran since is not under it', 'speed=4', async (p) => {
  await noPoll(p); await at182(p); await spy(p);
  for (const [what, asks] of [['the record of the plate', PLATE], ['the file', '/files.metadata/'], ['the delayed print that is set', ARMED]]) {
    await holdBack(p, asks); await p.js('calls.length=0'); await p.tap('Plate is clear'); await holds(p); await guest(p); await p.js('letGo()'); await p.see('Another print ran after you confirmed the plate'); if (asks === PLATE) await p.look('plate-print-since'); await sleep(700);
    eq([await setsOf(p), await p.js('[sim.db.plate.clear,sim.db.plate.wait?.file]'), await armed157(p)], [[], [false, 'cable_clip_4x.gcode'], ''], `${what}: nothing is set, and it still waits`); await p.tap('OK'); await p.see('needs a clear plate');
  }
  await p.tap('Plate is clear'); await p.see('is scheduled'); await sleep(400); eq([await armed157(p), await p.js('[sim.db.plate.clear,sim.db.plate.mark.hosts,sim.db.plate.wait]')], ['cable_clip_4x.gcode', [true, 3, null]], 'and after another look it is set');
});
await test('183: a print that was scheduled elsewhere while Dockside asked stays', 'speed=4', async (p) => {
  await spy(p); const timer = () => p.js(`(({file,id,delay})=>[file,id,delay])(sim.o['gcode_macro PRINT_AFTER'])`), start = async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.tap('Start later'); await p.js('calls.length=0'); };
  // the answer is older than what the printer has told since
  await start(); await holdBack(p, ARMED); await p.tap('1 h'); await holds(p); await p.js(`void sim.script('PRINT_AFTER FILE="m600_test.gcode" MINUTES=15')`); for (let i = 0; i < 30 && (await p.js(`dockside.s.p['gcode_macro PRINT_AFTER'].file`)) !== 'm600_test.gcode'; i++) await sleep(100);
  await p.js('letGo()'); await p.see('scheduled on another screen meanwhile'); await sleep(500); eq([await timer(), await setsOf(p)], [['m600_test.gcode', 41, 900], []], 'the other one'); await p.see(/m600_test\s+is scheduled/); await p.look('later-other');
  await p.tap('Cancel'); await p.gone('is scheduled'); await sleep(300);
  // the answer says it, and the notice of it comes later
  await start(); await p.js(`window.own=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await own(m,q);return m==='printer.objects.query'&&q.objects['gcode_macro PRINT_AFTER']?{status:{'gcode_macro PRINT_AFTER':{file:'m600_test.gcode',id:9,delay:900}}}:r}`); await p.tap('1 h'); await p.see('scheduled on another screen meanwhile'); await sleep(300); eq(await setsOf(p), [], 'as the printer answers');
  // one that was set and canceled in the meantime has taken a number, and is in nobody's way
  await p.js('sim.answer=own'); await start(); await holdBack(p, ARMED); await p.tap('1 h'); await holds(p); await p.js(`void sim.script('PRINT_AFTER FILE="m600_test.gcode" MINUTES=15\\nPRINT_AFTER CANCEL=1')`); await sleep(600); await p.js('letGo()'); await p.see(/cable_clip_4x\s+is scheduled/); await sleep(300); eq([(await timer())[1], await p.js('sim.db.plate.due.id')], [43, 43], 'its own number');
});
await test('190: a file that was replaced while Dockside asked is not scheduled at all', 'speed=4', async (p) => {
  await spy(p); const start = async () => { await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.tap('Start later'); await p.js('calls.length=0'); };
  await start(); await holdBack(p, PLATE); await p.tap('1 h'); await holds(p); await p.js(`sim.edit('cable_clip_4x.gcode',{referenced_tools:[7],filament_type:'ASA'})`); await p.see('This file has changed'); await p.see('No command was sent'); await p.js('letGo()'); await p.see('The file was replaced'); await sleep(600); eq([await calls(p, '/PRINT_AFTER|M863|M864/'), await armed157(p)], [[], ''], 'known before the last question: nothing goes out'); await p.tap('OK');
  await start(); await holdBack(p, ARMED); await p.tap('1 h'); await holds(p); await p.js(`sim.edit('cable_clip_4x.gcode',{referenced_tools:[1],filament_type:'PLA'})`); await sleep(500); await p.js('letGo()'); await p.see('The file was replaced'); await sleep(600); eq([await calls(p, '/script.*PRINT_AFTER|M863|M864/'), await armed157(p)], [[], ''], 'and right before it goes out'); await p.tap('OK');
  await start(); await p.tap('1 h'); await p.see('is scheduled'); eq(await armed157(p), 'cable_clip_4x.gcode', 'after a look at the new one');
});
await test('192: a file that was replaced while Dockside was away, with the time and size of before', 'speed=4', async (p) => {
  await spy(p); await sched157(p); await sleep(400); eq(await p.js('JSON.parse(sim.db.plate.due.need)[0].map(u=>u[0])'), [1, 2], 'its tools are noted'); const away = async (fn) => { await p.js(`sim.up=false;sim.emit('close')`); await p.js(fn); await sleep(200); await p.js('calls.length=0;sim.start()'); };
  // the same file: it stays
  await away('0'); await p.see('is scheduled'); await sleep(1200); eq([await armed157(p), (await calls(p, '/files.metadata/')).length], ['cable_clip_4x.gcode', 1], 'looked at once, and it stays');
  // the printer does not say what is in it at first
  await away(`sim.edit('cable_clip_4x.gcode',{referenced_tools:[7],filament_type:'ASA'},false);window.own=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.files.metadata')throw new Error('Metadata not available');return own(m,q)}`); await p.see('is scheduled'); await sleep(900); eq(await armed157(p), 'cable_clip_4x.gcode', 'nothing is known yet');
  await p.js('sim.answer=own'); await p.see('was canceled', 9000); eq([await armed157(p), await p.js('sim.db.plate.due')], ['', null], 'that one is canceled'); await p.tap('OK');
  // one that waits for the plate
  await at182(p); await away(`sim.edit('cable_clip_4x.gcode',{referenced_tools:[3],filament_type:'PETG'},false)`); await p.see('needs a clear plate'); await sleep(600); await p.tap('Plate is clear'); await p.see('won’t start automatically'); await p.see('has changed since you scheduled it'); eq(await armed157(p), '', 'not set again');
});
await test('191: a hold on Start print is for the spool that it names', 'speed=4', async (p) => {
  await spy(p); await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Lipstick Red'); const tag = () => p.js(`document.querySelector('[data-act="start"]').dataset.tag`), was = await tag();
  await p.js('sim.o.extruder.temperature=80;sim.o.heater_bed.temperature=50;sim.publish()'); await sleep(400); eq(await tag(), was, 'temperatures are nothing to it');
  const b = await p.find('Start print'); await p.js('calls.length=0'); await Promise.all([p.touch(b.x, b.y, 1000), sleep(200).then(() => p.js(`(()=>{sim.keepSpool(1,{type:'PLA',vendor:'Polymaker',name:'Orange',color:'#ff8000',left:600});void sim.script('SET_FILAMENT_SPOOL TOOL=1 VENDOR="Polymaker" NAME="Orange" COLOR=ff8000')})()`))]);
  await p.see('Orange'); await p.see('This changed while you were holding'); await sleep(400); eq(await setsOf(p), [], 'nothing starts'); eq(await tag() === was, false, 'another spool is another start');
  // another one, and the record of it is slow to come: the printer has its name, and nobody knows yet that there is too little on it
  await p.js(`window.own=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.database.get_item'&&q.key==='tool_spools')await new Promise(r=>setTimeout(r,2500));return own(m,q)};sim.keepSpool(1,{type:'PLA',vendor:'Polymaker',name:'Teal',color:'#17857f',left:5});void sim.script('SET_FILAMENT_SPOOL TOOL=1 VENDOR="Polymaker" NAME="Teal" COLOR=17857f')`); await sleep(500);
  await p.tap('Start print'); await p.see('The print settings changed', 8000); await p.see('T1 has too little filament'); await sleep(300); eq(await setsOf(p), [], 'nothing starts with it');
  // a third one, and there is enough on it: the page shows it from the printer, and that one is used
  await p.js(`sim.keepSpool(1,{type:'PLA',vendor:'Polymaker',name:'Plum',color:'#772255',left:500});void sim.script('SET_FILAMENT_SPOOL TOOL=1 VENDOR="Polymaker" NAME="Plum" COLOR=772255')`); await p.see('Plum'); await p.js('calls.length=0'); await p.tap('Start print'); await p.see(/Preparing|Printing/); eq((await calls(p, '/SDCARD_PRINT_FILE/')).length, 1, 'and a new hold starts it'); await p.js('sim.answer=own');
});
await test('188: an answer that leaves out the tool of the print is none', 'speed=4', async (p) => {
  await spy(p); await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Ready to print'); const saw = await p.js('dockside.s.p.indx_filament_sensors.filament_detected');
  for (const cut of ['r.status.indx_filament_sensors.filament_detected=[true]', 'r.status.indx_filament_sensors.filament_detected[1]=null', 'r.status.filaments.loaded=["PLA"]', 'r.status.indx_nozzles.nozzles.length=1', 'delete r.status.indx_filament_sensors.sensors', 'r.status.indx_filament_sensors.sensors=["ok"]']) {
    await p.js(`window.A||=sim.answer;sim.answer=async function(m,q){const r=structuredClone(await A.call(sim,m,q));if(m==='printer.objects.query'&&q.objects.filaments!==undefined&&q.objects.print_stats!==undefined){${cut}}return r};calls.length=0`);
    // (and once more: what was cut has not taken the place of what was known)
    for (const n of [1, 2]) { await p.tap('Start print'); await p.see('Couldn’t check which filaments are loaded'); eq([await setsOf(p), await p.js('dockside.s.p.indx_filament_sensors.filament_detected')], [[], saw], `${cut}, press ${n}`); await p.tap('OK'); await sleep(200); }
  }
  // a sensor that is switched off, or was never calibrated, says nothing and holds up nothing
  await p.js(`sim.answer=A;window.B=sim.sensorStates.bind(sim);sim.sensorStates=()=>{B();const f=sim.o.indx_filament_sensors;f.enabled=Array(8).fill(true);f.enabled[1]=false;f.sensors=[...f.sensors];f.sensors[2]='not_calibrated';f.filament_detected=[...f.filament_detected];f.filament_detected[1]=null;f.filament_detected[2]=null};sim.publish()`); await sleep(500); await p.tap('Start print'); await p.see(/Preparing|Printing/); eq((await calls(p, '/SDCARD_PRINT_FILE/')).length, 1, 'it prints');
});
await test('173: a printer that has no way to save a filament says so, and the draft stays', 'speed=6', async (p) => {
  await p.js(`(()=>{const c=sim.call;window.code=-32601;window.words='Method not found';sim.call=async(m,q)=>{if(window.code&&/database\\.(post|delete)_item/.test(m)&&/^filaments/.test(q.key))throw Object.assign(new Error(window.words),{code:window.code});return c.call(sim,m,q)}})()`);
  await p.js(`dockside.acts.go('settings')`); await p.tap('Filaments'); const add = async (name) => { await p.tap('Add filament'); await p.js(`Object.assign(dockside.ui.fil,{type:'PLA',name:'${name}',color:'#0000ff'});dockside.set({});void dockside.acts.filsave()`); };
  for (const [code, words] of [[-32601, 'Method not found'], [404, 'Not Found']]) {
    await p.js(`window.code=${code};window.words='${words}'`); await add('Draft Blue'); await p.see('Changes not saved'); await p.see(words); if ((await p.text()).includes('Filament added')) throw new Error('it says added');
    eq(await p.js(`[dockside.ui.fil?.name,!!dockside.ui.fil?.saving,dockside.s.own.list.some(x=>x.name==='Draft Blue')]`), ['Draft Blue', false, false], `${code}: the draft`); await p.tap('OK'); await p.js('dockside.set({fil:null})');
  }
  await p.js('window.code=0'); await add('Kept Blue'); await p.see('Filament added'); const id = await p.js(`dockside.s.own.list.find(x=>x.name==='Kept Blue').id`), del = async () => { await p.js(`dockside.set({fil:null,sheet:null})`); await p.tap('Custom Kept Blue'); await p.tap('Delete'); await p.see('This removes the filament'); await p.js('dockside.acts.yes()'); };
  // a delete that the printer does not know: it is still there.  One that is gone already is deleted
  await p.js(`window.code=-32601;window.words='Method not found'`); await del(); await p.see('Changes not saved'); await p.tap('OK'); eq([await p.js(`dockside.s.own.list.some(x=>x.id==='${id}')`), await p.js(`!!sim.db.filaments['${id}']`)], [true, true], 'not deleted');
  await p.js(`window.code=0;delete sim.db.filaments['${id}']`); await del(); await p.see('Filament deleted'); eq(await p.js(`dockside.s.own.list.some(x=>x.id==='${id}')`), false, 'gone already');
});
// --- 176: numbers of a file that come as text ---------------------------------
await test('176: the weights of a file as text, or as nothing that can be read', 'speed=4', async (p) => {
  const open = async (meta) => { await p.js(`sim.edit('cable_clip_4x.gcode',${JSON.stringify(meta)})`); await sleep(500); await p.js(`dockside.set({view:'files',file:'cable_clip_4x.gcode'})`); await p.see('Estimated time'); await sleep(200); return p.js(`[document.querySelector('.facts').innerText.replace(/\\s+/g,' '),[...document.querySelectorAll('[data-act="maptool"]')].map(b=>b.innerText.replace(/\\s+/g,' '))]`); };
  let [facts, rows] = await open({ filament_weight_total: '23.46', filament_weights: ['0', '15.25', '8.21'], referenced_tools: ['1', '2'] }); eq([/23\.5 g/.test(facts), rows.length, rows.some((x) => /15\.3 g/.test(x)), rows.some((x) => /8\.2 g/.test(x))], [true, 2, true, true], 'numbers as text'); await p.look('file-text-numbers');
  [facts, rows] = await open({ filament_weight_total: 'a lot', filament_weights: ['', 'x', null], referenced_tools: [1, 2], first_layer_bed_temp: 'warm' }); eq([/Filament --/.test(facts), /Bed --/.test(facts), rows.length, rows.some((x) => /\d\.\d g/.test(x))], [true, true, 2, false], 'not known'); if (/NaN/.test(await p.text())) throw new Error('NaN');
  await p.js(`dockside.set({file:null});dockside.acts.go('home')`); await p.sim('print'); await p.see('Printing');
});
await test('145: a stream without a picture is not live', 'speed=4', async (p) => {
  // (a camera whose stream answers and sends nothing, until "on")
  // (a JPEG, as cameras send: of very small pictures of other kinds the browser shows none)
  const jpg = Buffer.from(await p.js(`(()=>{const c=document.createElement('canvas');c.width=64;c.height=48;const x=c.getContext('2d');for(let i=0;i<64;i+=4){x.fillStyle='hsl('+i*6+',80%,50%)';x.fillRect(i,0,4,48)}return c.toDataURL('image/jpeg').split(',')[1]})()`), 'base64'); let on = false, asked = 0; const open = new Set();
  const part = Buffer.concat([Buffer.from(`Content-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`), jpg, Buffer.from('\r\n--abc\r\n')]);
  const cam = http.createServer((q, r) => { if (q.url.startsWith('/snap')) { r.writeHead(200, { 'Content-Type': 'image/jpeg' }); return r.end(jpg); } asked++; open.add(r); r.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=abc' }); r.flushHeaders(); if (on) { r.write('--abc\r\n'); for (let i = 0; i < 3; i++) setTimeout(() => r.write(part), i * 150); } });
  await new Promise((r) => cam.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${cam.address().port}`;
  try {
    await p.js(`sim.cams=[{name:'Test cam',enabled:true,service:'mjpegstreamer',snapshot_url:'${at}/snap',stream_url:'${at}/stream?action=stream',flip_horizontal:false,flip_vertical:false,rotation:0}];sim.notify('notify_webcams_changed',{webcams:[]})`); await sleep(500); await p.tap('Camera'); await p.see('Snapshot every 2 s'); await p.tap('Video stream'); await p.see('Connecting'); if (/Video stream|Live/.test(await p.js(`document.querySelector('.obar span').innerText`))) throw new Error('it says live'); await p.look('cam-connects');
    await p.see('isn’t sending video', 16000); await p.see('No image'); const n = asked; eq(n >= 2 && n <= 3, true, `asked again, ${n} times`); await p.look('cam-silent'); await p.find('Snapshots');
    // it sends: live, and it says so
    on = true; await p.gone('isn’t sending video', 16000); await sleep(300); eq(/Video stream/.test(await p.js(`document.querySelector('.obar span').innerText`)), true, 'it runs'); await p.tap('Snapshots'); await p.see('Snapshot every 2 s');
  } finally { for (const r of open) r.destroy(); cam.close(); }
});
await test('174: a video stream is not called live, and can be asked for anew', 'speed=4', async (p) => {
  const jpg = async (hue) => Buffer.from(await p.js(`(()=>{const c=document.createElement('canvas');c.width=64;c.height=48;const x=c.getContext('2d');for(let i=0;i<64;i+=4){x.fillStyle='hsl('+(${hue}+i*2)+',80%,50%)';x.fillRect(i,0,4,48)}return c.toDataURL('image/jpeg').split(',')[1]})()`), 'base64'), a = await jpg(0), b = await jpg(180);
  const part = (x) => Buffer.concat([Buffer.from(`Content-Type: image/jpeg\r\nContent-Length: ${x.length}\r\n\r\n`), x, Buffer.from('\r\n--abc\r\n')]), open = new Set(), timers = new Set(); let how = 'stalls', asked = 0;
  const cam = http.createServer((q, r) => { if (q.url.startsWith('/snap')) { r.writeHead(200, { 'Content-Type': 'image/jpeg' }); return r.end(a); } asked++; open.add(r); r.on('close', () => open.delete(r)); r.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=abc' }); r.flushHeaders(); if (how === 'silent') return; r.write('--abc\r\n');
    if (how === 'stalls') for (let i = 0; i < 15; i++) r.write(part(a)); else { const t = setInterval(() => (r.destroyed ? clearInterval(t) : r.write(part(b))), 200); timers.add(t); } });
  await new Promise((r) => cam.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${cam.address().port}`, bar = () => p.js(`document.querySelector('.obar span').innerText`), hue = () => p.js(`document.querySelector('img[data-cam]')?.dataset.key`);
  try {
    await p.js(`sim.cams=[{name:'Test cam',enabled:true,service:'mjpegstreamer',snapshot_url:'${at}/snap',stream_url:'${at}/stream?action=stream',flip_horizontal:false,flip_vertical:false,rotation:0}];sim.notify('notify_webcams_changed',{webcams:[]})`); await sleep(500); await p.tap('Camera'); await p.see('Snapshot every 2 s'); await p.tap('Video stream');
    // it begins and then sends nothing: nobody can tell, so nothing is promised
    await p.see('If it looks frozen'); await sleep(13000); eq([/Video stream/.test(await bar()), /live/i.test(await p.text()), asked], [true, false, 1], 'after 13 s'); await p.look('cam-stream');
    // asked for anew: a new connection, and the old one is closed
    how = 'runs'; const was = await hue(); await p.tap('Refresh'); await sleep(1500); eq([asked, open.size, await hue() === was, /Video stream/.test(await bar())], [2, 1, false, true], 'again'); await sleep(11000); eq([asked, /isn’t/.test(await p.text())], [2, false], 'the same picture again and again is no fault');
    // ... and when nothing comes then, that is said, and not the old picture shown
    how = 'silent'; await p.tap('Refresh'); await sleep(600); eq(/Connecting/.test(await bar()), true, 'not there yet'); await p.see('isn’t sending video', 16000); how = 'runs'; await p.gone('isn’t sending video', 16000); await sleep(400); eq(/Video stream/.test(await bar()), true, 'there again'); await p.tap('Snapshots'); await p.see('Snapshot every 2 s'); await sleep(500); eq(open.size, 0, 'no stream behind the snapshots');
    await p.tap('Video stream'); await p.see('If it looks frozen'); await sleep(400); eq(open.size, 1, 'one stream'); await p.js(`dockside.set({viewer:null});dockside.acts.go('home')`); await sleep(2500); eq(open.size, 0, 'none when the page is left');
  } finally { for (const t of timers) clearInterval(t); for (const r of open) r.destroy(); cam.close(); }
});
// --- a delayed start: after a while, or at a time ----------------------------
// (the page has the time zone and the clock that are given, and the clock runs on from there)
const clockIs = async (p, zone, local) => { await p.zone(zone); await p.js(`(()=>{const R=window.RealDate||=Date,by=new R('${local}').getTime()-R.now();window.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+by)}static now(){return R.now()+by}};dockside.s.prefs.sleep=0;dockside.set({})})()`); await sleep(150); };
const when = (p) => p.js(`(()=>{const [a,b]=document.querySelector('.when').children;return [a.innerText,b.innerText]})()`), waitSent = async (p) => { const l = (await ran(p, '/PRINT_AFTER FILE/')).at(-1), n = (k) => +(new RegExp(`${k}=(\\d+)`).exec(l)?.[1] || 0); return n('MINUTES') * 60 + n('SECONDS'); };
const toLater = async (p) => { await p.js(`dockside.acts.go('files')`); await p.tap('m600_test, 9 min'); await p.tap('Start later'); await p.see('Clear the plate before scheduling'); }, steps = async (p, ...list) => { for (const x of list) await p.tap(x); await sleep(100); };
await test('start later: short waits as well', 'speed=4', async (p) => {
  await ear(p); await toLater(p); eq(await p.js(`[...document.querySelectorAll('.dlg .group button')].map(b=>b.innerText)`), ['5 min', '15 min', '30 min', '1 h', '2 h', '4 h', '6 h', '8 h', '12 h', 'Set time'], 'offered'); await p.look('later-waits'); await p.tap('Back');
  for (const [label, secs] of [['5 min', 300], ['30 min', 1800], ['12 h', 43200]]) { await toLater(p); await p.tap(label); await p.see(`Scheduled to start in ${label}`); await p.see('is scheduled'); eq([await waitSent(p), await p.js(`sim.o['gcode_macro PRINT_AFTER'].delay`)], [secs, secs], label); await p.tap('Cancel'); await p.gone('is scheduled'); }
});
await test('start later: at a time, today or tomorrow', 'speed=4', async (p) => {
  await ear(p); await clockIs(p, 'America/New_York', '2026-12-23T21:10:20'); await toLater(p); await p.tap('Set time'); eq(await when(p), ['22:15', 'Today, Wednesday, in 1 h 5 min'], 'at first'); await p.look('later-time');
  await steps(p, '+1 h', '+1 h', '−5 min', '−1 min'); eq(await when(p), ['00:09', 'Tomorrow, Thursday, in 2 h 59 min'], 'past midnight');
  // once around, both ways: every time comes once, within 24 hours
  await steps(p, '−1 h', '−1 h', '−1 h'); eq(await when(p), ['21:09', 'Tomorrow, Thursday, in 23 h 59 min'], 'before now is tomorrow'); await steps(p, '+5 min'); eq(await when(p), ['21:14', 'Today, Wednesday, in 4 min'], 'and more than a day is today');
  await steps(p, ...Array(10).fill('+1 h')); eq(await when(p), ['07:14', 'Tomorrow, Thursday, in 10 h 4 min'], 'in the morning'); await p.look('later-morning');
  await p.tap('Start at 07:14'); await p.see('Scheduled for 07:14 tomorrow'); await p.see('is scheduled for 07:14 tomorrow'); const left = 10 * 3600 + 3 * 60 + 40 - await waitSent(p); if (left < 0 || left > 15) throw new Error('off by ' + left); await p.look('home-tomorrow');
  // (a long name leaves room for the time, and so does a clock with AM and PM)
  await p.js(`(()=>{const f='a_'+'long_'.repeat(20)+'name.gcode',was=dockside.s.p['gcode_macro PRINT_AFTER'].file;dockside.s.files.push({...dockside.s.files.find((x)=>x.path===was),path:f});dockside.s.p['gcode_macro PRINT_AFTER'].file=f;dockside.s.plate.due.file=f;dockside.s.prefs.h24=false;dockside.set({})})()`); await p.see('is scheduled for 7:14 AM tomorrow'); eq(await p.js(`[...document.querySelectorAll('header h1,header .late>span:last-child,header .r b')].map(e=>[e.scrollWidth<=e.clientWidth+1,e.getBoundingClientRect().height<48])`), [[true, true], [true, true], [true, true]], 'what may not be cut'); await p.shot('home-tomorrow-long');
  await clockIs(p, 'America/New_York', '2026-12-24T00:05:00'); await p.see(/is scheduled for 7:14 AM(?! tomorrow)/);
});
await test('start later: a time that passes while it is looked at', 'speed=4', async (p) => {
  await ear(p); await clockIs(p, 'America/New_York', '2026-12-23T21:10:20'); await toLater(p); await p.tap('Set time'); await steps(p, '−1 h', '−1 min', '−1 min', '−1 min'); eq(await when(p), ['21:12', 'Today, Wednesday, in 2 min'], 'soon');
  await clockIs(p, 'America/New_York', '2026-12-23T21:12:03'); eq(await when(p), ['21:12', 'That time has passed'], 'over'); await dead(p, 'Schedule'); await p.js(`dockside.acts.laterrun('at')`); await p.see('Choose another time'); eq(await ran(p, '/PRINT_AFTER/'), [], 'nothing sent'); await p.look('later-passed');
  await steps(p, '+5 min'); eq(await when(p), ['21:17', 'Today, Wednesday, in 5 min'], 'and on'); await p.tap('Back'); await p.see('Clear the plate before scheduling'); await p.tap('Back'); await p.see('Start print');
  // ... or while the printer is asked what it has
  await p.tap('Start later'); await p.tap('Set time'); await steps(p, '−1 h', '−1 min'); await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.files.list')await new Promise(r=>setTimeout(r,900));return a(m,q)}})()`); const at = (await when(p))[0]; await p.js(`void dockside.acts.laterrun('at')`); await clockIs(p, 'America/New_York', `2026-12-23T${at}:01`); await p.see('Choose another time'); eq(await ran(p, '/PRINT_AFTER/'), [], 'nothing sent then either');
});
await test('start later: the night the clocks change', 'speed=4', async (p) => {
  await ear(p); await clockIs(p, 'America/New_York', '2026-10-31T22:30:00'); await toLater(p); await p.tap('Set time'); await steps(p, '−5 min'); eq((await when(p))[0], '23:30', 'at first'); const seen = [];
  for (let i = 0; i < 4; i++) { await steps(p, '+1 h'); seen.push((await when(p))[0]); }
  eq(seen, ['00:30', '01:30', '01:30', '02:30'], 'an hour comes twice'); eq((await when(p))[1], 'Tomorrow, Sunday, in 5 h 0 min', 'five hours, not four'); await p.tap('Start at 02:30'); await p.see('is scheduled for 02:30 tomorrow'); const left = 5 * 3600 - await waitSent(p); if (left < 0 || left > 15) throw new Error('off by ' + left); await p.tap('Cancel'); await p.gone('is scheduled');
  await clockIs(p, 'America/New_York', '2027-03-13T23:00:00'); await toLater(p); await p.tap('Set time'); await steps(p, '−5 min', '+1 h', '+1 h'); eq(await when(p), ['03:00', 'Tomorrow, Sunday, in 3 h 0 min'], 'and one does not come'); await steps(p, '−1 h'); eq((await when(p))[0], '01:00', 'also on the way back'); await p.tap('Close');
  // that day has 23 hours: less than 24 hours from now can be the day after it
  await clockIs(p, 'America/New_York', '2027-03-13T23:30:00'); await toLater(p); await p.tap('Set time'); await steps(p, '−1 h', '−5 min', '−5 min'); eq(await when(p), ['00:25', 'Monday, in 23 h 55 min'], 'the day after tomorrow'); await steps(p, '−1 h'); eq(await when(p), ['23:25', 'Tomorrow, Sunday, in 22 h 55 min'], 'and tomorrow'); await steps(p, '+1 h'); await p.tap('Start at 00:25'); await p.see('Scheduled for 00:25 on Monday'); await p.see('is scheduled for 00:25 on Monday');
});
// --- the display of the printer ----------------------------------------------
await test('153: the rows of a file hold long names, and a file without materials', '', async (p) => {
  const fits = async (what) => { const a = (await p.audit()).filter((x) => !/^cut: (part_|Panorama|Professional)/.test(x)); eq(a, [], what); };   // (a headline that ends in "..." is meant)
  const file = async (uses, more = '') => { await p.js(`(()=>{const f=dockside.s.files.find(x=>/m600_test/.test(x.path));f.meta={...f.meta,uses:${JSON.stringify(uses.map(([tool, type = '', weight = .3]) => ({ tool, type, color: null, weight })))}};${more}dockside.set({view:'files',file:f.path})})()`); await sleep(400); };
  const name = (n, x, left = 1000) => p.js(`dockside.setSpool(${n},{type:'PLA',vendor:'Example Polymers',name:'${x}',color:'#1030e0',left:${left}})`);
  await name(0, 'Panorama PLA Matte Sapphire Blue'); await p.js(`dockside.s.plate={...dockside.s.plate,clear:false}`);
  await file([[0], [1]]); await p.see('Any material'); await p.see('1000 g left'); await fits('two tools'); await p.look('rows-long');
  // the plate has to be cleared first: a delayed start is there and says so, like the start
  eq(await p.js(`[...document.querySelectorAll('.acts button')].map(b=>[b.dataset.act,b.disabled])`), [['plateok', false], ['later', true], ['start', true]], 'the buttons'); eq(await p.js(`document.querySelector('.acts [data-act=later]').innerText.replace(/\\s+/g,' ')`), 'Start later Is the plate clear?', 'the reason');
  await p.tap('Plate is clear'); await sleep(300); eq(await p.js(`[...document.querySelectorAll('.acts button')].map(b=>[b.dataset.act,b.disabled])`), [['later', false], ['start', false]], 'and after that');
  // more rows than there is room for: they are scrolled, and not pressed together
  for (const n of [0, 1, 2, 3, 4, 5, 7]) await name(n, n % 2 ? 'Professional PLA Translucent Forest Green' : 'Panorama PLA Matte Sapphire Blue', n === 5 ? 1 : 1000);
  await file([0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n, n === 2 ? 'PETG-ESD' : '', 123.4])); await fits('eight tools'); eq(await p.js(`(()=>{const u=document.querySelector('.needs ul');return u.scrollHeight>u.clientHeight+100})()`), true, 'scrolled'); await p.look('rows-eight');
  // a file name of one long word: the way back keeps its size, and the dialogs hold it
  await file([[0]], `f.path='part_'+'long_'.repeat(20)+'m600_test.gcode';`); await fits('a long file name'); eq(await p.js(`Math.round(document.querySelector('.back').getBoundingClientRect().width)`), 72, 'the way back');
  await p.tap('Start later'); await p.see('Clear the plate before scheduling'); await fits('its delayed start'); await p.shot('later-long'); await p.js('dockside.set({sheet:null})');
});
await test('153: the display has no arrow until a mouse is moved', 'light=1', async (p) => {
  const is = () => p.js(`(c=>[c.contains('touch'),c.contains('mouse'),getComputedStyle(document.querySelector('nav button')).cursor.slice(0,4)])(document.documentElement.classList)`), at = (x, type = 'mouse', kind = 'pointermove') => p.js(`document.body.dispatchEvent(new PointerEvent('${kind}',{pointerType:'${type}',screenX:${x},screenY:9,bubbles:true}))`);
  eq(await is(), [true, false, 'none'], 'none'); await at(600); await at(600); eq(await is(), [true, false, 'none'], 'one that is there and stays where it is'); await at(620); eq(await is(), [false, true, 'url('], 'moved'); await at(300, 'touch', 'pointerdown'); eq(await is(), [true, false, 'none'], 'a finger'); await at(300, 'touch'); await at(310, 'touch'); eq((await is())[0], true, 'that moves'); await at(620); eq((await is())[0], true, 'and the mouse where it was');
});
await test('153: in a browser the arrow is left alone', '', async (p) => { eq(await p.js(`[document.documentElement.className.includes('touch'),getComputedStyle(document.querySelector('nav button')).cursor]`), [false, 'pointer'], 'as it was'); });
await test('146: a light that did not go on is tried again', 'speed=4&light=1', async (p) => {
  await p.js(`window.lit=[];window.bad=true;window.fetch=async(u,o)=>{const l=JSON.parse(o.body).level;lit.push(l);return window.bad==='500'?{ok:false,json:async()=>({light:true})}:{ok:true,json:async()=>({light:!(window.bad&&l>0)})}}`);
  await p.tap('Settings'); await p.tap('Sleep now'); await sleep(1500); await p.js('lit.length=0;dockside.acts.wake()'); await sleep(3400); const n = await p.js('lit'); eq([n.length >= 3, n.every((l) => l === 100)], [true, true], `tried again: ${n}`);
  // another level meanwhile is the one that is tried, an error of the server counts as well, and then it is done
  await p.js(`lit.length=0;window.bad='500';dockside.s.prefs.bright=60;dockside.set({})`); await sleep(2400); eq([(await p.js('lit')).length >= 2, (await p.js('lit')).slice(1).every((l) => l === 60)], [true, true], 'the new level'); await p.js('window.bad=false'); await sleep(1500); await p.js('lit.length=0'); await sleep(2500); eq(await p.js('lit'), [], 'set, and left alone');
});
await test('48: many notices about the files, one reading', '', async (p) => {
  await p.tap('Files'); await p.see('fan_duct'); await sleep(300);
  await p.js(`(()=>{window.got=[];window.now=0;window.most=0;window.lists=0;window.rev=1;const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.files.list'){lists++;await new Promise(r=>setTimeout(r,10));return Array.from({length:30},(_,i)=>({path:'n'+i+'.gcode',size:1,modified:i===7?rev:1}))}if(m==='server.files.metadata'){got.push(q.filename);most=Math.max(most,++now);await new Promise(r=>setTimeout(r,20));now--;return{estimated_time:60*(q.filename==='n7.gcode'?rev:1),referenced_tools:[0]}}return a(m,q)}})()`);
  await p.js(`for(let i=0;i<10;i++)sim.notify('notify_filelist_changed',{})`); await p.js(`(async()=>{for(let i=0;i<6;i++){await new Promise(r=>setTimeout(r,60));sim.notify('notify_filelist_changed',{})}})()`); await sleep(1800); eq(await p.js('[got.length,new Set(got).size,most,dockside.s.files.filter(f=>f.meta).length]'), [30, 30, 1, 30], 'read'); if (await p.js('lists') > 9) throw new Error('lists: ' + await p.js('lists'));
  await p.js(`got.length=0;rev=5;sim.notify('notify_filelist_changed',{})`); await sleep(400); eq(await p.js(`[got,dockside.s.files.find(f=>f.path==='n7.gcode').meta.estimated_time]`), [['n7.gcode'], 300], 'the one that changed');
  // replaced while it is being read: what comes for the old one is not for the new one
  await p.js(`rev=6;sim.notify('notify_filelist_changed',{});setTimeout(()=>{rev=9;sim.notify('notify_filelist_changed',{})},15)`); await sleep(500); eq(await p.js(`dockside.s.files.find(f=>f.path==='n7.gcode').meta.estimated_time`), 540, 'the last one');
});
await test('49: objects with a space in the name', 'speed=2&scene=print', async (p) => {
  await ear(p); const name = (i, n) => p.js(`sim.o.exclude_object={...sim.o.exclude_object,objects:sim.o.exclude_object.objects.map((o,i)=>i===${i}?{...o,name:${JSON.stringify(n)}}:o)}`), out = () => p.js('sim.o.exclude_object.excluded_objects');
  // (the one that is being printed says so in its name)
  const pick = async (n) => p.tap(await p.js(`document.querySelectorAll('[data-act=object]')[${n - 1}].getAttribute('aria-label')`));
  await p.see('4 objects'); await name(0, 'LEFT CLIP'); await name(1, 'LEFT'); await name(2, 'A "B" \\C'); await p.see('4 objects'); await sleep(400); await p.tap('4 objects'); await p.see('loose object'); await pick(1); await p.see('left clip'); await p.tap('Skip this object'); await p.see('skipped'); eq([await out(), (await ran(p, '/EXCLUDE/')).map((x) => x.replace(/ JOB=\d+$/, ''))], [['LEFT CLIP'], ['EXCLUDE_OBJECT NAME="LEFT CLIP"']], 'the one');
  await pick(3); await p.tap('Skip this object'); await p.see('skipped'); eq(await out(), ['LEFT CLIP', 'A "B" \\C'], 'quotes'); await p.js(`sim.script('EXCLUDE_OBJECT NAME=LEFT CLIP').catch(()=>{})`); await p.see('Malformed command');
});
await test('50: a printer that does not go on by itself', 'speed=4&runout=m600', async (p) => {
  await p.tap('Files'); await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.tap('0 PLA'); await p.see('follow the printer’s prompts to change it'); await dead(p, 'Switch to T2'); await p.look('no-join');
  // chosen all the same (on the page as it was before the printer started again)
  await p.js(`dockside.acts.mapjoin('0,2')`); await p.tap('Done'); await p.see('T0 has too little filament'); await p.see('won’t switch automatically'); await p.find('Print anyway'); await p.look('no-join-row'); await p.tap('1 PLA').catch(() => {});
  await p.js(`sim.script('M864 R\\nM864 J A1 B2')`); await p.js(`dockside.acts.go('home')`); await p.sim('print'); await p.see('Printing'); await p.js('sim.hold(1)'); await sleep(400); await p.tap('1 PLA'); await p.see('Prompt for filament'); await p.tap('Close'); await p.sim('runout'); await p.see('Filament change, tool 1');
});
await test('51: feeding by hand with the heat of the filament in it', 'speed=6', async (p) => {
  await ear(p); const feed = async () => { await p.tap('3 Active'); await p.tap('Manual feed'); }; await p.js(`sim.profiles['PETG-CF']=[260,90];sim.o.filaments.loaded[3]='PETG-CF'`); await p.see('PETG-CF');
  await feed(); await p.see('PETG-CF preset of 260 °C'); await p.look('feed-own'); await p.tap('Heat to 260 °C'); await p.see('The printhead stays in place', 20000); await p.tap('Extrude'); await p.see('5 mm extruded'); await p.tap('Turn off heater'); await sleep(300); await p.tap('Done');
  await p.js(`sim.o.filaments.loaded[3]='PLA';sim.profiles.PLA=[225,60];sim.o.extruder.temperature=30`); await p.see('Ready'); await sleep(400); await feed(); await p.see('PLA preset of 225 °C'); await p.tap('Heat to 225 °C'); await p.see('The printhead stays in place', 20000); eq(await ran(p, '/TEMPERATURE/'), [260, 0, 225].map((x) => `SET_INDX_TOOL_TEMPERATURE TOOL=3 TARGET=${x}`), 'heated to'); await p.tap('Turn off heater'); await sleep(300); await p.tap('Done');
  await p.js(`sim.o.filaments.loaded[3]='PEI-1010';sim.o.extruder.temperature=30`); await p.see('PEI-1010'); await feed(); await p.see('No preset for PEI-1010'); await dead(p, 'Extrude'); await p.look('feed-unknown'); await p.tap('Set temperature'); await p.see('Nozzle T3'); await p.tap('ASA'); await p.tap('Heat to 260 °C'); await p.see('Manual feed'); await p.see('The printhead stays in place', 20000); await p.find('Extrude');
});
// What the printer is at before it comes to the next command: it ends when it is told
const hold = (p) => p.js(`(()=>{sim.SLOW=()=>new Promise(r=>{window.release=r});sim.script('SLOW')})()`), release = (p) => p.js('release()');
await test('55: one answer for each question', 'speed=4', async (p) => {
  const twice = async (label, cmd) => { await sleep(550); await calls(p, '/./'); await p.js('calls.length=0'); await hold(p); await p.tap(label); await sleep(600); await dead(p, label); await p.js(`dockside.acts.prompt('${cmd}')`); await sleep(400); eq((await calls(p, `/${cmd}/`)).map((x) => x.split(' ')[0]), [cmd], label); };   // (with the number of the load behind it)
  await spy(p); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Filament detected at the inlet', 20000);
  await twice('Continue', '_LOAD_FILAMENT_RUN'); await p.see('Response sent. The printer will process it'); await p.look('flow-sent'); await release(p); await p.see(/heating to/); await p.see('Did filament come out', 30000); eq(await p.js('dockside.s.errors.length'), 0, 'errors');
  await twice('Feed again', '_LOAD_FILAMENT_AGAIN'); await release(p); await p.see(/heating|heater/); await p.see('Did filament come out', 30000); await p.ready('Feed again');
  // a question that covers it meanwhile does not open it again
  await twice('Yes', '_LOAD_FILAMENT_DONE'); await p.js(`(()=>{for(const x of ['begin Something else','text Look','footer_button OK|SHUT','show'])sim.respond('// action:prompt_'+x)})()`); await p.see('Something else'); await p.js(`sim.respond('// action:prompt_end')`); await sleep(400); await dead(p, 'Yes'); await release(p); await p.see('Tool 6 is loaded', 30000); await p.tap('Done');
  // refused: the same answer again
  await p.js(`sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await p.see('into tool 1', 20000); await p.js(`sim.o.indx_filament_sensors.filament_detected[1]=false;sim.hand=()=>{}`); await sleep(550); await p.tap('Continue'); await p.see('sees no filament'); await p.js('sim.o.indx_filament_sensors.filament_detected[1]=true'); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament come out', 30000);
  // the command is done, and that the question is closed comes a second later
  await p.js(`(()=>{const n=sim.notify.bind(sim),e=sim.end.bind(sim);sim.late=[];sim.notify=(m,...a)=>m==='notify_gcode_response'?void setTimeout(()=>n(m,...a),1500):n(m,...a)})()`); await sleep(600); await p.js('calls.length=0'); await p.tap('Yes'); await sleep(900); await dead(p, 'Yes'); await p.see('Tool 1 is loaded', 20000); eq(await calls(p, '/_LOAD_FILAMENT/'), [`_LOAD_FILAMENT_DONE LOAD=${await loadNr(p)}`], 'late'); await p.js('delete sim.notify'); await p.tap('Done');
});
await test('55: giving up while the printer is busy', 'speed=4', async (p) => {
  await spy(p); await p.js(`sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await p.see('into tool 1', 20000); await sleep(550); await hold(p); await p.tap('Abort'); await sleep(400); await dead(p, 'Abort'); await dead(p, 'Continue'); await release(p); await p.see('Ready'); eq([await p.js('dockside.ui.flow'), await calls(p, '/_LOAD/')], [null, [`_LOAD_FILAMENT_ABORT LOAD=${await loadNr(p)}`]], 'given up');
  // the question of a print
  await p.sim('print'); await p.see('Printing'); await p.sim('m600').catch(() => {}); await p.js(`sim.o['gcode_macro M600'].step||sim.script('M600')`); await p.see('Filament change, tool', 40000); await sleep(4000); await sleep(550); await p.ready('Continue'); await p.tap('Continue'); await p.see('Is only the new color', 40000); await sleep(550); await p.js('calls.length=0'); await hold(p); await p.tap('Resume print'); await sleep(500); await dead(p, 'Resume print'); await dead(p, 'Purge more'); await p.js(`dockside.acts.prompt('_PRINT_CHANGE_RESUME')`); await release(p); await p.see('Printing', 20000); eq(await calls(p, '/_PRINT_CHANGE/'), ['_PRINT_CHANGE_RESUME'], 'resumed once');
});
await test('56: a file that was replaced while the connection was lost', 'speed=4&tools=4', async (p) => {
  const lose = () => p.js(`sim.up=false;sim.emit('close')`), list = (js) => p.js(`(()=>{const a=sim.base||=sim.answer.bind(sim);sim.answer=async(m,q)=>{${js};return a(m,q)}})()`), started = () => calls(p, '/SDCARD_PRINT|M863|PRINT_AFTER/');
  await spy(p); await p.tap('Files'); await p.tap('m600_test, 9 min'); await p.see('Ready to print'); await lose(); await p.gone('Ready to print');
  // the status is there, the list is not yet
  await list(`if(m==='server.files.list'){await new Promise(r=>{window.letgo=r});return(await a(m,q)).map(f=>f.path==='m600_test.gcode'?{...f,modified:f.modified+60}:f)}if(m==='server.files.metadata'&&q.filename==='m600_test.gcode')return{...await a(m,q),referenced_tools:[6]}`);
  await p.js('sim.start()'); await p.see('Reading file…'); eq(await p.js('[dockside.s.synced,dockside.s.listed]'), [true, null], 'the status, and no list'); await dead(p, 'Start print'); await dead(p, 'Start later'); await p.look('file-unlisted'); await p.js(`dockside.acts.start('m600_test.gcode')`); await sleep(300); eq(await started(), [], 'sent');
  await p.js('letgo()'); await p.see('Required tool unavailable'); await dead(p, 'Start print');
  // the printer does not say it at all, and then it does
  await lose(); await list(`if(m==='server.files.list')throw new Error('Timeout')`); await p.js('sim.start()'); await p.see('Couldn’t read this file'); await p.see('without the printer’s file list'); await p.look('file-nolist'); await dead(p, 'Start print'); await list(''); await p.tap('Try again'); await p.see('Ready to print'); await p.ready('Start print');
  // replaced, and no notice of it: it is asked before the start
  await list(`if(m==='server.files.list')return(await a(m,q)).map(f=>f.path==='m600_test.gcode'?{...f,modified:f.modified+90}:f)`); await p.tap('Start print'); await p.see('The print settings changed'); eq(await started(), [], 'another version');
  await list(`if(m==='server.files.list')throw new Error('Timeout')`); await p.ready('Try again').catch(() => {}); await p.js('dockside.s.listed=true;dockside.set({})'); await p.tap('Start print'); await p.see('Print didn’t start'); eq(await started(), [], 'no list'); await p.tap('OK');
  // the same for one that starts later
  await list(''); await p.tap('Try again'); await p.see('Ready to print'); await p.ready('Start later'); await p.tap('Start later'); await list(`if(m==='server.files.list')return(await a(m,q)).map(f=>f.path==='m600_test.gcode'?{...f,modified:f.modified+120}:f)`); await p.tap('4 h'); await p.see('The file was replaced'); eq(await started(), [], 'later'); await p.tap('OK');
  await p.ready('Start print'); await p.tap('Start print'); await p.see('Printing', 20000); eq((await started()).at(-1).split('\n').at(-1), 'SDCARD_PRINT_FILE FILENAME="m600_test.gcode"', 'and then it starts');
});
await test('166: pressure advance looks at the limit before a tool is fetched', 'speed=4', async (p) => {
  await ear(p); const heats = () => ran(p, '/M104|TEMPERATURE|INDX_PA|SCREEN_/'); await p.js(`sim.profiles.PLA=[300,60]`); await cal(p, '9 Pressure advance'); await p.see('T0 needs 300 °C, T1 needs 300 °C, T2 needs 300 °C, and this printer allows 290 °C at most'); await p.look('pa-limit'); await dead(p, 'Measure 7 tools'); await p.js('dockside.acts.calrun()'); await sleep(400); eq(await heats(), [], 'nothing moves');
  await p.js(`dockside.set({cal:{...dockside.ui.cal,pick:[3]}})`); await p.tap('Measure T3'); await till(p, `ran.some((l)=>/INDX_PA_CALIBRATE TEMP=230/.test(l))`); await p.see('1 tool measured', 40000);
  // a list that the printer does not give: the tool in the head says what it needs, and nothing heats
  await p.js(`dockside.set({cal:null});dockside.s.profiles=null;dockside.s.cmds.delete('LIST_FILAMENTS');ran.length=0`); await onlyPa(p, 0); await p.see('T0 can’t be measured. The nozzle preset is 300 °C'); eq(await ran(p, '/INDX_PA|TEMPERATURE/'), [], 'nothing heats');
  // a temperature that somebody chooses: none above the limit
  await p.js(`sim.o.configfile.settings.extruder.max_temp=250;sim.o.filaments.loaded[0]='PEEK';sim.notify('notify_klippy_ready')`); await till(p, 'dockside.s.limits?.nozzle===250'); await onlyPa(p, 0); await p.see('Set the nozzle temperature for T0'); await dead(p, '255°'); await p.js('dockside.acts.caltemp(290)'); await sleep(200); eq(await p.js('dockside.ui.cal.temp'), null, 'above'); await p.tap('250°'); await p.find('Heat to 250 °C'); await p.tap('Skip T0');
});
await test('57: no guess at the heat of a filament', 'speed=8', async (p) => {
  const heated = () => ran(p, '/PA_CALIBRATE/'); await ear(p); await spy(p);
  // its profile can not be read: one of its own, and PLA with another heat
  for (const [n, type, own] of [[4, 'PETG-CF', [260, 90]], [0, 'PLA', [225, 60]]]) { await p.js(`sim.profiles[${JSON.stringify(type)}]=${JSON.stringify(own)};sim.o.filaments.loaded[${n}]=${JSON.stringify(type)};fail.push(['objects.query','Timeout'])`); await sleep(400); await onlyPa(p, n); await p.see(`Couldn’t read the temperature settings for T${n}`, 30000); await p.look('cal-pa-noprofile'); eq([await heated(), await p.js('sim.o.extruder.target')], [[], 0], type); await p.js('fail.length=0'); await p.tap('Try again'); await p.tap(`Measure T${n}`); await p.see('1 tool measured', 30000); eq(await heated(), [`INDX_PA_CALIBRATE TEMP=${own[0]} FEEDRATE=5`], 'the second time'); await p.tap('Done'); await p.js('ran.length=0'); }
  // another tool is in the head
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);if(window.other&&m==='printer.objects.query'&&q.objects.filaments)return{...r,status:{...r.status,filaments:{...r.status.filaments,active_tool:2}}};return r};window.other=true})()`); await onlyPa(p, 1); await p.see('The printhead holds T2. Expected T1.', 30000); eq(await heated(), [], 'another tool'); await p.js('window.other=false'); await p.tap('Back to calibration');
  // the printer has no profile: somebody chooses, or leaves it out
  await p.js(`sim.o.filaments.loaded[1]='PEI-1010';sim.o.filaments.loaded[2]='WOOD'`); await sleep(400); await onlyPa(p, [1, 2]); await p.see('Set the nozzle temperature for T1', 30000); await p.see('No temperature preset for PEI-1010'); await dead(p, 'Choose a temperature'); await p.look('cal-pa-heat'); await p.js('dockside.acts.calheat()'); await sleep(200); eq(await heated(), [], 'nothing chosen');
  await p.tap('275°'); await p.look('cal-pa-heat-on'); await p.brush('Heat to 275 °C'); await sleep(300); eq(await heated(), [], 'a short touch'); await p.tap('Heat to 275 °C'); await p.see('Set the nozzle temperature for T2', 30000); await p.tap('Skip T2'); await p.see('1 tool measured', 30000); await p.see('Skipped'); await p.look('cal-pa-skipped'); eq(await heated(), ['INDX_PA_CALIBRATE TEMP=275 FEEDRATE=5'], 'as chosen'); await p.tap('Done');
  // another filament was set while it was asked: that one counts
  await p.js('ran.length=0'); await onlyPa(p, 1); await p.see('Set the nozzle temperature for T1', 30000); await p.js(`sim.o.filaments.loaded[1]='PETG'`); await p.tap('290°'); await p.tap('Heat to 290 °C'); await p.see('1 tool measured', 30000); eq(await heated(), ['INDX_PA_CALIBRATE TEMP=230 FEEDRATE=5'], 'its own');
});
await test('58: a pressure advance of 0 is a result', 'speed=8', async (p) => {
  const says = (n, v, why = null) => p.js(`(()=>{const o=sim.o.indx_pressure_advance;o.results=o.results.map((x,i)=>i===${n}?${JSON.stringify(v)}:x);o.failures=o.failures.map((x,i)=>i===${n}?${JSON.stringify(why)}:x)})()`);
  await p.js(`(()=>{const c=sim.INDX_PA_CALIBRATE.bind(sim);sim.INDX_PA_CALIBRATE=async(a)=>{await c(a);const t=sim.o.indx_toolchanger.tool,o=sim.o.indx_pressure_advance,v={0:[0,null],1:[.031,null],2:[null,null],3:[null,'no_force']}[t];o.results=o.results.map((x,i)=>i===t?v[0]:x);o.failures=o.failures.map((x,i)=>i===t?v[1]:x)}})()`);
  await onlyPa(p, [0]); await p.see('1 tool measured', 30000); await p.see('0.0000'); eq([await p.js('dockside.ui.cal.results'), /Not read|did not say/.test(await p.text())], [{ 0: 0 }, false], 'zero'); await p.look('cal-pa-zero'); await p.tap('Done'); await p.see('1 tool measured'); await p.tap('9 Pressure advance'); await p.tap('0 PLA'); await p.see('0.0000'); await p.tap('Back');
  await onlyPa(p, [0, 1, 2, 3]); await p.see('2 tools measured', 60000); await p.see('No result for T3'); await p.see('No reading for T2'); eq(await p.js('dockside.ui.cal.results'), { 0: 0, 1: .031, 2: 'unread', 3: 'failed' }, 'all four'); await p.look('cal-pa-four'); await p.tap('Done'); await p.see('2 tools measured');
  await says(1, null); await says(0, null); await sleep(400); await p.see('Not measured');
});
// --- 74: the first setup, which the printer leads itself ---------------------------
const guide = (p) => p.js(`[sim.o['gcode_macro CALIBRATE_PRINTER'].step,sim.vars.calibrate_next??null]`);
await test('74: a new printer says so, and its own setup leads from the self-test to the first steps', 'speed=8&scene=fresh', async (p) => {
  // the printer offers it by itself; put away, Home still says what is the matter
  await p.see('Setup starts with a self-test', 20000); await p.look('setup-offer'); await p.tap('Not now'); await p.see('Not set up'); await p.see('No docks have been calibrated yet');
  if (/\bReady\b/.test(await p.text())) throw new Error('a printer that is not set up is called ready'); await p.look('setup-home-new'); await p.find('Set up this printer'); eq(await p.js(`[...document.querySelectorAll('.home .btn')].some((b)=>b.innerText.includes('Print a file'))`), false, 'no print from Home yet');
  await p.tap('Care'); await p.tap('Calibration'); await p.see('Self-test'); await p.look('setup-care-new'); eq(await p.js(`document.querySelectorAll('.cal:not([disabled])').length`), 9, 'the nine steps stay');
  // the self-test, and on to the calibration
  await p.tap('Set up this printer'); await p.see('Setup starts with a self-test'); await p.tap('Start'); await p.see('Self-test: no problems found', 30000); await p.see('All good: boards, temperatures, load cell, filament sensors, fans.'); await p.look('setup-selftest');
  await p.tap('Continue'); await p.see('Calibrate the printer'); await p.tap('Start'); await p.see('1 of 9: Homing'); await p.look('setup-step-1'); eq(await guide(p), ['home', null], 'at the first step');
  await p.tap('Start'); await p.see('Is the head at the back left?', 20000); await p.tap('Yes, measure');
  // what was measured is saved, Klipper starts anew, and the next question comes by itself
  await p.see('is starting', 30000); await p.see('2 of 9: Docks', 30000); eq(await p.js('sim.o.corexy_home_refine.calibrated&&!sim.o.configfile.save_config_pending'), true, 'homing is kept'); await p.look('setup-step-2');
  // stopped: Home says where it stands, and goes on from there
  await p.tap('Stop'); await p.see('Setup stopped before Docks'); await p.look('setup-care-stopped'); await p.tap('Home'); await p.see('Setup stopped'); await p.see('Next step — Docks'); await p.look('setup-home-stopped'); eq(await p.js(`document.querySelector('[data-act=setup]').classList.contains('alarm')`), false, 'steps that are left are no alarm'); eq(await guide(p), ['none', 'docks'], 'stopped at the docks');
  await p.tap('Resume setup'); await p.see('Calibration, next: Docks'); await p.tap('Continue'); await p.see('2 of 9: Docks'); await p.tap('Stop'); await p.see('Setup stopped');
});
await test('74: the docks of the setup are answered to the printer, and it goes to its end', 'speed=8&scene=fresh', async (p) => {
  const sent = () => p.js('ran.filter((l)=>/DOCK|_CAL_/.test(l))');
  await p.see('Setup starts with a self-test', 20000); await p.js(`window.ran=[];(()=>{const r=sim.run.bind(sim);sim.run=(l)=>{ran.push(l.trim());return r(l)}})()`);
  await p.tap('Calibration only'); await p.see('Calibrate the printer'); await p.tap('One step'); await p.see('Which step?'); await p.look('setup-steps'); await p.tap('Close');
  await p.js(`sim.script('CALIBRATE_PRINTER STEP=docks')`); await p.see('2 of 9: Docks'); await p.tap('Start'); await p.see('Push the head into dock 0', 30000); await p.look('setup-dock');
  // (the page of this screen for a dock stays away: its buttons would measure behind the printer's back)
  eq([await p.js('dockside.ui.cal'), await p.js(`!!document.querySelector('.dlg.plain')`), (await p.text()).includes('Measure dock')], [null, true, false], 'the question of the printer, not the page of the screen');
  // a dock that is refused: the printer asks what now, with what went wrong, and the same dock comes again
  await p.js('sim.nudge=true'); await p.tap('Measure'); await p.see('That did not work', 30000); await p.see('more than 1.0mm away'); await p.look('setup-failed'); await p.tap('Try again'); await p.see('Push the head into dock 0', 30000);
  await p.tap('Measure'); await p.see('Push the head into dock 1', 30000); eq((await sent()).filter((l) => /^INDX_DOCK_(ACCEPT|ABORT)/.test(l)), [], 'nothing past the printer\'s own macros');
  // stopped with the head at a dock: Home warns before anything homes, and the setup asks for it first
  await p.tap('Stop'); await p.see('Calibration stopped'); await p.see('Some measurements have not been saved yet'); await p.tap('Close'); await p.see('Setup stopped'); await p.see('Move the printhead to the center by hand first'); await p.look('setup-home-aside'); eq(await p.js(`document.querySelector('[data-act=setup]').classList.contains('alarm')`), true, 'a head at a dock with the motors off is one');
  await p.tap('Resume setup'); await p.see('Calibration, next: Docks'); await p.tap('Continue'); await p.see('Push the head to the middle'); await p.tap("It's in the middle"); await p.see('2 of 9: Docks');
  await p.tap('Missing only'); for (let d = 1; d < 8; d++) { await p.see(`Push the head into dock ${d}`, 30000); await p.tap('Measure'); }
  await p.see('Loosen the dock screws', 30000); await p.tap('Stop'); await p.see('Calibration stopped'); await p.tap('Close'); await p.see('The dock screws are still tight'); await p.look('setup-home-screws'); await p.tap('Resume setup'); await p.tap('Continue'); await p.see('2 of 9: Docks'); await p.tap('Missing only'); await p.see('Loosen the dock screws'); await p.tap('All loosened'); await p.see('is starting', 30000); await p.see('3 of 9: Tool change', 30000); eq(await p.js('sim.o.indx_toolchanger.docks.filter(Boolean).length'), 8, 'eight docks kept');
  // the rest left out: it ends, and the printer is an ordinary one
  for (const n of ['4 of 9: Bed height', '5 of 9: Filament sensors', '6 of 9: Waste bin', '7 of 9: Bed heater', '8 of 9: Nozzle offsets', '9 of 9: Vibrations']) { await p.tap('Skip'); await p.see(n); }
  await p.tap('Skip'); await p.see('The printer is calibrated'); await p.tap('Close'); await p.see('Ready'); await p.find('Print a file'); eq(await guide(p), ['none', 'none'], 'done');
  await p.tap('Care'); await p.tap('Calibration'); await p.see('Guided setup'); await p.find('Repeat setup'); await p.look('setup-care-done');
});
await test('74: the steps after a restart find the printer not homed, and still run to the end', 'speed=10', async (p) => {
  // (every step that measured something is saved with a restart of Klipper: the next one begins with nothing homed)
  await p.see('Ready'); await p.js(`sim.script('CALIBRATE_PRINTER STEP=bin')`); await p.see('6 of 9: Waste bin'); await p.tap('Start'); await p.see('is starting', 90000); await p.see('7 of 9: Bed heater', 30000);
  await p.tap('Start'); await p.see('is starting', 60000); await p.see('8 of 9: Nozzle offsets', 30000); eq(await p.js('sim.o.toolhead.homed_axes'), '', 'not homed after the restart');
  await p.tap('Nozzles are clean'); await p.see('is starting', 240000); await p.see('9 of 9: Vibrations', 30000); if ((await p.text()).includes('That did not work')) throw new Error('the offsets failed');
  await p.tap('Start'); await p.see('is starting', 240000); await p.see('The printer is calibrated', 30000); await p.tap('Close'); await p.see('Ready'); eq(await p.js(`[sim.o['gcode_macro CALIBRATE_PRINTER'].step,sim.vars.calibrate_next,dockside.s.errors.length]`), ['none', 'none', 0], 'done, and nothing went wrong');
});
await test('74: the heaters of the self-test: the bed alone fetches no tool and heats no nozzle', 'speed=8', async (p) => {
  await p.see('Ready'); await p.js('sim.pick(-1,true)'); eq(await p.js('sim.o.indx_toolchanger.tool'), -1, 'the head is empty'); await p.js(`window.hot=0;setInterval(()=>{hot=Math.max(hot,sim.o.extruder.target)},50)`);
  await p.tap('Care'); await p.tap('Calibration'); await p.tap('Self-test'); await p.tap('Start'); await p.see('Self-test: no problems found', 30000); await p.tap('Test the heaters');
  await p.see("There's no tool in the head, so the nozzle test will be skipped"); eq((await p.text()).includes('Bed and nozzle'), false, 'no nozzle to choose'); await p.look('setup-heaters'); await p.tap('Bed only');
  await p.see('Heaters: no problems found', 60000); await p.see('Nozzle: not tested.'); await p.see(/Bed: good\. \d+C after 60s/); eq(await p.js('[sim.o.indx_toolchanger.tool,hot,sim.o.indx_heater_selftest.nozzle,sim.o.indx_heater_selftest.bed]'), [-1, 0, 'untested', 'passed'], 'no tool, no heat at the nozzle, and nothing said of it');
  // with a tool in the head both can be asked for
  await p.tap('Close'); await p.js('sim.pick(2,true)'); await p.see('Guided setup'); await p.tap('Self-test'); await p.tap('Start'); await p.see('Self-test: no problems found', 30000); await p.tap('Test the heaters'); await p.see('The nozzle of tool 2 can be tested too'); await p.tap('Bed and nozzle');
  await p.see('Heaters: no problems found', 90000); await p.see('Nozzle: good.'); eq(await p.js('[sim.o.indx_toolchanger.tool,hot,sim.o.indx_heater_selftest.nozzle]'), [2, 280, 'passed'], 'both');
});
await test('74: a question that is not on this screen, a self-test that fails, and a printer without any of it', 'speed=8', async (p) => {
  await p.see('Ready'); await p.tap('Care'); await p.tap('Calibration'); await p.see('Guided setup');
  // a step asks, and this screen has lost the question: it can be brought up, and no step of Care crosses it
  await p.js(`sim.script('CALIBRATE_PRINTER STEP=sensors')`); await p.see('5 of 9: Filament sensors'); await p.js(`dockside.s.prompt=null;dockside.set({})`); await p.see('Setup is waiting for your response at 5 of 9: Filament sensors');
  eq(await p.js(`document.querySelectorAll('.cal:not([disabled])').length`), 0, 'no step of Care meanwhile'); await p.look('setup-care-waits'); await p.tap('Show prompt'); await p.see('either every tool must be empty'); await p.tap('Stop'); await p.see('Setup stopped before Filament sensors');
  await p.tap('Home'); await p.see('Setup stopped'); await p.find('Print a file'); await p.tap('Care');
  // the self-test alone, with a fan that does not turn
  await p.js(`sim.fails='fans'`); await p.tap('Self-test'); await p.see('Each fan will run at full speed'); await p.tap('Start'); await p.see('Self-test: 1 of 5 failed', 30000); await p.see('Fans: FAILED. The print fan does not turn'); await p.look('setup-selftest-failed');
  eq(await p.js(`[...document.querySelectorAll('.dlg button')].some((b)=>b.innerText.trim()==='Continue')`), false, 'no way on past a failure'); await p.tap('Close');
  // a printer whose firmware has none of it: the nine steps, and nothing is promised
  await p.js(`sim.noSetup=true;sim.vars={};sim.restart()`); await p.see('is starting'); await p.see('For initial calibration, run steps 1 through 9', 20000); eq([(await p.text()).includes('Self-test'), await p.js(`document.querySelectorAll('.cal:not([disabled])').length`)], [false, 9], 'only the nine steps'); await p.tap('Home'); await p.see('Ready');
});
// --- 73: a tool that does not fit is put right from the page of the file ------------
const rowBad = (p) => p.js(`[...document.querySelectorAll('.mrow')].filter((b)=>b.querySelector('em.w svg')).map((b)=>+b.dataset.arg)`);
await test('73: a wrong filament is changed from the file, and the file is here again with what was chosen', 'speed=6', async (p) => {
  await p.tap('Files'); await p.tap('cable_clip_petg'); await p.see('Tool mismatches (1 of 2)'); eq(await rowBad(p), [0], 'tool 0 in the file');
  // something is chosen for the other tool first: that has to be there afterwards
  await p.js('dockside.acts.maptool(1)'); await p.see('Tool 1 in the file'); await p.tap('2 PLA'); await p.tap('Done'); eq(await p.js('dockside.ui.map.to[1]'), 2, 'a choice');
  await p.js('dockside.acts.maptool(0)'); await p.see('T0 has PLA'); await p.look('fix-sheet'); await p.tap('Change'); await p.see('Which filament should go in tool 0?'); eq(await p.js('[dockside.ui.picker.type,dockside.ui.view]'), ['PETG', 'home'], 'the material of the file is the one offered');
  // left again without doing it: back at the file
  await p.tap('Back'); await p.see('Tool mismatches (1 of 2)'); eq(await p.js('[dockside.ui.view,dockside.ui.file,dockside.ui.map.to[1],dockside.ui.back]'), ['files', 'cable_clip_petg.gcode', 2, null], 'back, with the choice');
  // and done: its steps, and the file again
  await p.js('dockside.acts.maptool(0)'); await p.tap('Change'); const spool = await p.js(`document.querySelector('.spools .sp:not(.add) strong, .spools .sp:not(.add) span')?.innerText.trim()`); await p.js(`document.querySelector('.spools .sp:not(.add)').click()`).catch(() => {}); if (!await p.js('!!dockside.ui.picker.to')) await p.tap(spool);
  await p.tap('Change tool 0'); eq(/Start print|Print anyway|Start later/.test(await p.text()), false, 'no start while it runs'); await p.see('Pull the old filament out of tool 0', 30000); await p.tap('Continue'); await p.see('Filament detected at the inlet', 30000); await p.tap('Continue'); await p.see('Did filament come out', 30000); await p.tap('Yes'); await p.see('Tool 0 is loaded', 30000); await p.tap('Done');
  await p.see('cable_clip_petg'); await p.see(/Ready to print|Filament matches|too little/); eq([await p.js('[dockside.ui.view,dockside.ui.file,dockside.ui.map.to[1]]'), await rowBad(p), await p.js('sim.o.filaments.loaded[0]')], [['files', 'cable_clip_petg.gcode', 2], [], 'PETG'], 'the same file, the choice, and nothing that does not fit'); await p.look('fix-done');
});
await test('73: an empty tool is loaded from the file, and a file that was sent again is looked at anew', 'speed=6', async (p) => {
  await p.tap('Files'); await p.tap('cable_clip_petg'); await p.see('mismatches'); await p.js('dockside.acts.maptool(0)'); await p.tap('6 Empty'); await p.see('T6 is empty'); await p.look('fix-empty'); eq(await p.js('dockside.ui.map.to[0]'), 6, 'the empty tool is taken');
  await p.tap('Load PETG'); await p.see('Which filament should go in tool 6?'); eq(await p.js('dockside.ui.picker.type'), 'PETG', 'PETG'); await p.js(`document.querySelector('.spools .sp:not(.add)').click()`).catch(() => {}); if (!await p.js('!!dockside.ui.picker.to')) await p.tap(await p.js(`document.querySelector('.spools .sp:not(.add)').innerText.trim().split('\\n')[0]`));
  await p.tap('Load tool 6'); await p.see('Filament detected', 30000);
  // meanwhile the slicer sends the file again: what was chosen was for the other one
  await p.js(`sim.resend('cable_clip_petg.gcode')`); await p.tap('Continue'); await p.see('Did filament', 30000); await p.tap('Yes'); await p.see('Tool 6 is loaded', 30000); await p.tap('Done');
  await p.see('The file changed. Tool assignments have been reset'); await p.see('cable_clip_petg'); eq(await p.js('[dockside.ui.view,dockside.ui.map]'), ['files', null], 'as sliced again'); await p.see('Tool mismatches (1 of 2)');
});
// --- 76: one file among many ---------------------------------------------------------
const typed = async (p, text) => { for (const c of text) { if (c === ' ') await p.tap('Space'); else if (/[a-z]/.test(c)) await p.tap(c); else { await p.tap('123'); await p.tap(c); await p.tap('abc'); } } };
await test('76: a file is found by a part of its name among 310, and the list is where it was after a look at it', 'speed=4', async (p) => {
  await p.tap('Files'); await p.see('10 on printer'); await p.js('sim.library(300)'); await p.see('310 on printer', 20000);
  await p.tap('Search by name'); await p.see('Search files'); await p.look('find-keys'); await typed(p, 'hook v2'); eq(await p.js('dockside.ui.keys.value'), 'hook v2', 'no capitals by themselves'); await p.tap('Done');
  await p.see('15 of 310'); await p.see('“hook v2”'); await p.look('find-found'); eq(await p.js(`[...document.querySelectorAll('.files .f strong')].every((x)=>/hook_\\d+_v2/.test(x.innerText.replace(/\\s/g,'')))`), true, 'only those');
  // down the list, into a file, and back: the same place, the same search
  await p.js(`document.querySelector('.files.scroll').scrollTop=420`); await sleep(200); const name = await p.js(`[...document.querySelectorAll('.files .f')].find((b)=>b.getBoundingClientRect().top>120).dataset.arg`); await p.js(`dockside.acts.file(${JSON.stringify(name)})`); await p.see('Hold to start'); await p.tap('Back'); await p.see('15 of 310');
  eq(await p.js(`[document.querySelector('.files.scroll').scrollTop,dockside.ui.find]`), [420, 'hook v2'], 'where it was');
  // a folder counts as well, and capitals do not
  await p.tap('Search by name'); for (let i = 0; i < 7; i++) await p.tap('Delete'); await typed(p, 'fixtures gear'); await p.tap('Done'); await p.see(/\d+ of 310/); eq(await p.js(`[...document.querySelectorAll('.files .f')].every((b)=>b.dataset.arg.startsWith('fixtures/2026/gear_'))&&document.querySelectorAll('.files .f').length>0`), true, 'by folder and name');
  // nothing found says so, and has a way back to all
  await p.tap('Search by name'); await typed(p, ' zzz'); await p.tap('Done'); await p.see('0 of 310'); await p.see('No files match'); await p.look('find-none'); await p.tap('Show all files'); await p.see('310 on printer'); eq(await p.js('dockside.ui.find'), '', 'all again');
});
await test('76: only files of a material or a number of tools, files that are not read yet, and 310 of them without a wait', 'speed=4', async (p) => {
  await p.tap('Files'); await p.js('sim.library(300)'); await p.see('310 on printer', 20000); await p.js(`(async()=>{while(dockside.s.files.some((f)=>!f.meta&&!f.failed))await new Promise((r)=>setTimeout(r,200))})()`);
  await p.tap('Filter files by material or number of tools'); await p.see('Filter files'); eq(await p.js(`[...document.querySelectorAll('.dlg .srow>span')].map((e)=>e.textContent)`), ['Material', 'Tools'], 'what each row chooses'); await p.look('find-filter'); await p.tap('TPU'); await p.tap('Done'); await p.see(/TPU/); const n = await p.js(`dockside.s.files.filter((f)=>f.meta.uses.some((u)=>u.type==='TPU')).length`);
  await p.see(`${n} of 310`); eq(await p.js(`document.querySelectorAll('.files .f').length`), n, 'as many as have it');
  await p.tap('Filter files by material or number of tools'); await p.tap('One tool'); await p.tap('Done'); await p.see('one tool'); eq(await p.js(`[...document.querySelectorAll('.files .f')].length===dockside.s.files.filter((f)=>f.meta.uses.length===1&&f.meta.uses[0].type==='TPU').length`), true, 'both at once');
  // what the printer has not told of is not left out, and not taken for a match
  await p.js(`(()=>{for(const f of dockside.s.files.slice(0,4)){f.meta=null;f.failed=true}dockside.set({})})()`); await p.see('4 pending'); eq(await p.js(`[...document.querySelectorAll('.files .f')].filter((b)=>b.innerText.includes('Details pending')).length`), 4, 'four that say so'); await p.look('find-unread');
  await p.tap('Back'); await p.see('310 on printer');
  // the whole list is drawn, and drawn again, in a time that nobody notices; nothing works while nothing happens
  const ms = await p.js(`(async()=>{const t=performance.now();for(let i=0;i<5;i++){dockside.set({});await new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(r)))}return (performance.now()-t)/5})()`);
  if (ms > 150) throw new Error(`the list of 310 takes ${Math.round(ms)} ms to draw again`); const busy = await p.busy(2); if (busy > .25) throw new Error(`the list of 310 keeps the processor at ${busy.toFixed(2)}`);
});
// --- 77: a temperature to the degree -----------------------------------------------
await test('77: a temperature is typed to the degree, within what the printer allows, and still held to heat', 'speed=4', async (p) => {
  const type = (v) => `Enter a temperature. Current target is ${v ? v + ' degrees' : 'off'}.`;
  await p.see('Ready'); await p.js(`dockside.acts.heat('nozzle')`); await p.see('Heat to'); eq(await p.js('dockside.s.limits'), { nozzle: 290, bed: 120 }, 'the limits of the printer'); await p.look('heat-sheet');
  await p.tap(type(0)); await p.see('Heat nozzle T'); await p.see('Max 290 °C'); for (const c of '217') await p.tap(c); await p.look('heat-pad'); await p.tap('Done');
  await p.see('Heat to 217 °C'); await p.look('heat-217'); eq(await p.js('[dockside.ui.sheet.value,sim.o.extruder.target]'), [217, 0], 'chosen, not heated yet');
  await p.tap('Increase by 1 °C'); await p.tap('Increase by 1 °C'); await p.tap('Decrease by 1 °C'); eq(await p.js('dockside.ui.sheet.value'), 218, 'by one');
  // too much is cut to the most, and said; leaving the keys leaves the number
  await p.tap(type(218)); for (let i = 0; i < 3; i++) await p.tap('Delete'); for (const c of '999') await p.tap(c); await p.see('Maximum is 290 °C'); await p.tap('Done'); await p.see('The maximum setting for this heater is 290 °C'); eq(await p.js('dockside.ui.sheet.value'), 290, 'the most');
  await p.tap(type(290)); await p.tap('Delete'); await p.tap('Back'); eq(await p.js('[dockside.ui.sheet.value,!!dockside.ui.keys]'), [290, false], 'left as it was');
  // a keyboard that is there: digits, no letters, Enter and Escape
  await p.tap(type(290)); for (let i = 0; i < 3; i++) await p.key('Backspace'); for (const c of '215') await p.key(c); await p.key('x'); await p.key('Enter'); eq(await p.js('dockside.ui.sheet.value'), 215, 'typed on a keyboard');
  await p.tap(type(215)); await p.key('7'); await p.key('Escape'); eq(await p.js('[dockside.ui.sheet?.value,!!dockside.ui.keys]'), [215, false], 'Escape leaves it');
  // a short touch does not heat; held, it does, to the degree
  await p.tap('Increase by 1 °C'); await p.tap('Increase by 1 °C'); await p.brush('Heat to 217 °C'); await sleep(300); eq(await p.js('sim.o.extruder.target'), 0, 'not by a touch'); await p.tap('Heat to 217 °C'); await sleep(600); eq(await p.js('sim.o.extruder.target'), 217, 'held: 217');
  // the bed has a limit of its own; a printer that says none is told so
  await p.js(`dockside.acts.heat('bed')`); await p.tap(type(0)); await p.see('Max 120 °C'); for (const c of '150') await p.tap(c); await p.tap('Done'); eq(await p.js('dockside.ui.sheet.value'), 120, 'the most of the bed'); await p.tap(type(120)); for (let i = 0; i < 3; i++) await p.tap('Delete'); for (const c of '63') await p.tap(c); await p.tap('Done'); await p.tap('Heat to 63 °C'); await sleep(600); eq(await p.js('sim.o.heater_bed.target'), 63, 'the bed at 63');
  await p.js(`dockside.s.limits={nozzle:null,bed:null};dockside.acts.heat('nozzle')`); await p.tap(/./.test('') ? '' : await p.js(`document.querySelector('[data-act=hkeys]').getAttribute('aria-label')`)); await p.see('estimated');
});
// --- 78: the camera of the printer -------------------------------------------------
await test('78: a camera is offered when the printer has one, fetched only while it is looked at, and says when it does not answer', 'speed=4&scene=print', async (p) => {
  const img = () => p.js(`document.querySelector('img[data-cam]')?.getAttribute('src')||''`), asked = () => p.js(`performance.getEntriesByType('resource').filter((e)=>e.name.includes('sim/camera.svg')||e.name.includes('sim/none.svg')).length`);
  await p.see('Printing'); eq([(await p.text()).includes('Camera'), await asked()], [false, 0], 'no camera, nothing offered and nothing fetched');
  await p.js('sim.scenarios.camera()'); await p.see('Camera'); await p.look('cam-print'); eq(await asked(), 0, 'not before somebody looks');
  // a picture every two seconds, with how the print stands and the way to pause; STOP stays
  await p.tap('Camera'); await p.see('Snapshot every 2 s', 8000); const a = await img(); if (!/sim\/camera\.svg\?dockside=\d+$/.test(a)) throw new Error('not the picture of the camera: ' + a); await p.look('cam-view');
  eq(await p.js(`[!!document.querySelector('.zoomer'),!!document.querySelector('.stop:not([disabled])'),/[0-9]+%/.test(document.querySelector('.obar').innerText)]`), [false, true, true], 'no picture of the model in its place; STOP and the progress are there');
  await sleep(2600); const b = await img(); if (a === b) throw new Error('the picture is not fetched anew');
  // the moving picture only when it is asked for
  await p.tap('Video stream'); await p.see('If it looks frozen'); eq(/dockside=/.test(await img()), false, 'the stream itself'); await p.tap('Snapshots'); await p.see('Snapshot every 2 s', 8000);
  // the browser shows something else: no picture, also not the moving one; and it comes again when the page is seen
  const seen = (how) => p.js(`(()=>{Object.defineProperty(document,'visibilityState',{value:'` + how + `',configurable:true});document.dispatchEvent(new Event('visibilitychange'))})()`);
  await p.tap('Video stream'); await p.see('If it looks frozen'); await seen('hidden'); await sleep(300); eq(await img(), '', 'no stream while nobody sees it'); await sleep(2500); eq(await img(), '', 'and none comes by itself');
  await seen('visible'); await sleep(300); eq((await img()).endsWith('sim/camera.svg'), true, 'the stream again'); await p.tap('Snapshots'); await p.see('Snapshot every 2 s', 8000);
  await p.tap('Pause'); await p.see('paused', 20000); eq(await p.js('sim.o.print_stats.state'), 'paused', 'paused from here');
  // left: no picture element, and nothing is fetched any more
  await p.tap('Back'); await p.see('Paused'); eq(await img(), '', 'gone with the page'); await sleep(2500); const n = await asked(); await sleep(4500); eq(await asked(), n, 'nothing fetched while nobody looks');
  // a camera that does not answer says so, and is not replaced by another picture
  await p.js(`sim.cams[0].snapshot_url='sim/none.svg';sim.notify('notify_webcams_changed',{})`); await sleep(400); await p.tap('Camera'); await p.see('The camera isn’t responding', 10000); await p.see('No image'); await p.look('cam-none'); eq(await p.js(`!!document.querySelector('.zoomer')`), false, 'no other picture instead');
  // taken away while it is looked at: the picture of the file again, and no way to a camera
  await p.js('sim.scenarios.camera()'); await p.gone('The camera isn’t responding'); eq([await p.js(`!!document.querySelector('.zoomer')`), (await p.text()).includes('Camera')], [true, false], 'back at the picture in the file');
  // and there again while the page is still open: its picture comes by itself
  await p.js('sim.scenarios.camera()'); await p.see('Snapshot every 2 s', 10000); eq((await img()).includes('sim/camera.svg?dockside='), true, 'fetched again');
  // a camera that is turned by a quarter: the whole picture is in the page, upright
  const inside = () => p.js(`(()=>{const a=document.querySelector('img[data-cam]').getBoundingClientRect(),b=document.querySelector('.stage.cam').getBoundingClientRect();return [a.left>=b.left-1,a.right<=b.right+1,a.top>=b.top-1,a.bottom<=b.bottom+1,Math.round(a.height)>=Math.round(b.height)-2]})()`);
  await p.js(`sim.cams[0].rotation=90;sim.notify('notify_webcams_changed',{})`); await sleep(2600); eq(await inside(), [true, true, true, true, true], 'turned, and all of it in the page, as high as the page'); await p.look('cam-turned');
  await p.js(`sim.cams[0].rotation=0;sim.notify('notify_webcams_changed',{})`); await sleep(600); eq((await inside()).slice(0, 4), [true, true, true, true], 'and not turned');
});
// (not on a page that came over https, as the public one: a browser does not fetch a picture over
// plain http from there, and the slow camera of this test is a server of this computer)
if (!/^https:/.test(process.env.DOCKSIDE || '')) await test('78: a camera that is slow is waited for, and not asked again before it has answered', 'speed=4&scene=print', async (p) => {
  // (a camera that takes three and a half seconds for a picture: more than the two between pictures)
  const { createServer } = await import('node:http'), { readFileSync } = await import('node:fs'), svg = readFileSync(new URL('../app/sim/camera.svg', import.meta.url));
  let asked = 0, open = 0, most = 0; const slow = createServer((q, r) => { asked++; most = Math.max(most, ++open); const t = setTimeout(() => { open--; r.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); r.end(svg); }, 3500); r.on('close', () => { if (!r.writableEnded) { clearTimeout(t); open--; } }); });
  await new Promise((r) => slow.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${slow.address().port}/slow.svg`;
    await p.see('Printing'); await p.js(`sim.scenarios.camera();sim.cams[0].snapshot_url=sim.cams[0].stream_url=${JSON.stringify(url)};sim.notify('notify_webcams_changed',{})`); await p.ready('Camera', 8000); await p.tap('Camera');
    await p.see('Requesting snapshot'); await p.see('Snapshot every 2 s', 9000); eq([asked, most], [1, 1], 'one question, answered, before the next');
    await sleep(8000); if (asked < 2 || most > 1) throw new Error(`asked ${asked} times, ${most} at once`); if ((await p.text()).includes('does not answer') || (await p.text()).includes('No image')) throw new Error('a slow camera is taken for a dead one');
  } finally { slow.close(); slow.closeAllConnections?.(); }
});
// --- 66: a narrow window, as a phone's -----------------------------------------------
// What is on the glass, in its real size: nothing to tap below 44 px, no text below 12.5,
// nothing beside the window, and the page no wider than it
const thin = (p) => p.js(`(()=>{const out=[],W=innerWidth,say=(b)=>(b.innerText||b.getAttribute('aria-label')||'').replace(/\\s+/g,' ').trim().slice(0,30);if(document.documentElement.scrollWidth>W+1)out.push('the page is wider than the window');
  for(const b of document.querySelectorAll('#screen button')){const r=b.getBoundingClientRect();if(!r.width)continue;if((r.width<(b.matches('.keys:not(.pad) .key')?30:43.5))||r.height<43.5)out.push('small '+Math.round(r.width)+'x'+Math.round(r.height)+': '+say(b));if(r.left<-1||r.right>W+1)out.push('beside the window: '+say(b))}
  for(const e of document.querySelectorAll('#screen *')){if(e.closest('svg'))continue;if(![...e.childNodes].some((n)=>n.nodeType===3&&n.data.trim()))continue;const c=getComputedStyle(e),r=e.getBoundingClientRect();if(!r.width)continue;if(parseFloat(c.fontSize)*(e.currentCSSZoom||1)<12.5)out.push('tiny text: '+say(e));if(r.right>W+1||r.left<-1)out.push('text beside the window: '+say(e));if(e.scrollWidth>e.clientWidth+1&&c.display!=='inline'&&e.clientWidth&&c.textOverflow!=='ellipsis'&&!e.querySelector('.x'))out.push('cut: '+say(e))}return [...new Set(out)]})()`);
const shape = (p) => p.js(`[document.documentElement.className,(()=>{const r=document.querySelector('nav .stop').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1})(),Math.round(scrollY)]`);
// fits: that holds for what is shown now, in whatever window.  fine: on a phone (the picture is refused on any other page)
const fits = async (p, what) => { await sleep(350); await p.shot(what); const a = await thin(p); if (a.length) throw new Error(`${what}: ${a.join(' | ')}`); }, fine = (p, what) => fits(p, 'narrow-' + what);
// These words are in the window as it is, whole, without scrolling, and nothing lies over them
const reads = async (p, ...words) => { for (const w of words) { const no = await p.js(`(()=>{const W=${JSON.stringify(w)},e=[...document.querySelectorAll('#screen *')].filter((x)=>x.innerText?.replace(/\\s+/g,' ').includes(W)).at(-1);if(!e)return 'not there';const g=document.createRange();g.selectNodeContents(e);for(const r of g.getClientRects()){if(!r.width)continue;if(r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1)return 'outside the window';const o=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!e.contains(o)&&!o?.contains(e))return 'covered'}return ''})()`); if (no) throw new Error(`"${w}" can't be read: ${no}`); } };
for (const [Q, on] of [['speed=4', ''], ['page&narrow&speed=4', ', on a phone']]) await test(`start later: one that waits for the plate until after midnight${on}`, Q, async (p) => {
  if (on) await p.size(390, 844, true); await ear(p); await clockIs(p, 'America/New_York', '2026-12-23T21:10:20'); await sched157(p); await p.js(`(()=>{const at=new Date('2026-12-24T12:57:00-05:00').getTime(),w={...dockside.s.plate.due,at};dockside.s.prefs.h24=false;sim.PRINT_AFTER({CANCEL:'1'});sim.db.plate={...sim.db.plate,clear:false,due:null,wait:w};Object.assign(dockside.s.plate,{clear:false,due:null,wait:w});dockside.acts.go('home');dockside.set({})})()`);
  await p.see('due 12:57 PM tomorrow, needs a clear plate'); await sleep(3500); eq(await p.js(`[...document.querySelectorAll('header .late>span')].map((e)=>e.scrollWidth<=e.clientWidth+1)`), [true, true], 'nothing is cut'); if (on) await fine(p, 'plate-waits-tomorrow-phone'); else await p.look('plate-waits-tomorrow');
});
await test('153: a phone has the three buttons of a file as well', 'page&narrow', async (p) => {
  await p.size(390, 844); await sleep(400); await p.js(`dockside.setSpool(0,{type:'PLA',name:'Panorama PLA Matte Sapphire Blue',color:'#1030e0',left:1000});dockside.s.plate={...dockside.s.plate,clear:false};const f=dockside.s.files.find(x=>/m600_test/.test(x.path));f.meta={...f.meta,uses:[{tool:0,type:'',color:null,weight:.3}]};dockside.set({view:'files',file:f.path})`); await sleep(400);
  eq(await p.js(`(()=>{const [a,b,c]=[...document.querySelectorAll('.acts button')].map(x=>x.getBoundingClientRect());return [a.width>300,a.bottom<=b.top,Math.round(b.top)===Math.round(c.top),c.right<=390]})()`), [true, true, true, true], 'one, and two below it'); eq(await thin(p), [], 'all of it fits'); await p.shot('rows-phone');
});
await test('66: on a phone, Home, a print, the files and what opens over them are one column, with STOP at hand', 'page&narrow&speed=4', async (p) => {
  await p.size(390, 844, true); await sleep(600); eq(await shape(p), ['narrow', true, 0], 'narrow, STOP in the window'); await fine(p, 'home');
  await p.js('scrollTo(0,400)'); await sleep(200); eq((await shape(p))[1], true, 'STOP stays where it is when the page is scrolled'); await p.js('scrollTo(0,0)');
  await p.js('dockside.acts.tool(3)'); await p.see('Tool 3'); await fine(p, 'tool'); await p.tap('Close'); await p.js(`dockside.acts.heat('bed')`); await p.see('Heat to'); await fine(p, 'heat'); await p.tap('Back');
  // the files: two beside each other, a file, its tools; back where the list was
  await p.tap('Files'); await p.see('on printer'); await fine(p, 'files'); eq(await p.js(`getComputedStyle(document.querySelector('.files')).gridTemplateColumns.split(' ').length`), 2, 'two files in a row');
  await p.js('scrollTo(0,300)'); await sleep(200); await p.js(`dockside.acts.file('cable_clip_petg.gcode')`); await p.see('Hold to start'); eq((await shape(p))[2], 0, 'a file begins at its top'); await fine(p, 'file');
  await p.js('dockside.acts.maptool(0)'); await p.see('Tool 0 in the file'); await fine(p, 'map'); await p.tap('Done'); await p.tap('Back'); await p.see('on printer'); await sleep(300); eq((await shape(p))[2], 300, 'the list where it was');
  await p.tap('Search by name'); await p.see('Search files'); eq((await shape(p))[0], 'narrow', 'the keyboard is narrow too'); await p.tap('Back'); await sleep(300); eq((await shape(p))[0], 'narrow', 'and the files');
  // a print, its camera, a question of the printer, a fault
  await p.tap('Home'); await p.sim('print'); await p.see('Printing'); await p.js('sim.scenarios.camera()'); await p.ready('Camera', 8000); await fine(p, 'print'); await p.find('Pause'); await p.find('Cancel print');
  await p.tap('Camera'); await p.see('Snapshot every 2 s', 10000); await fine(p, 'camera'); await p.tap('Bed'); await p.see('Tap a loose object'); await fine(p, 'bed'); await p.tap('Back');
  await p.sim('lost'); await p.see('fell off the head', 20000); await fine(p, 'fault'); eq((await shape(p))[1], true, 'STOP beside the fault');
});
await test('66: on a phone a finger scrolls the page, and a bar follows the finger', 'page&narrow&speed=4', async (p) => {
  await p.size(390, 844, true); await sleep(600); eq((await shape(p))[0], 'narrow', 'narrow');
  // (a finger, not a script: up over the tools, and the page goes with it)
  const far = () => p.js('Math.round(document.documentElement.scrollHeight-innerHeight)'), most = await far(); if (most < 60) throw new Error('Home is not longer than the window: nothing to scroll');
  await p.fingers([p.line([195, 640], [195, 260])], 400); await sleep(500); const y = await p.js('Math.round(scrollY)'); if (y < Math.min(150, most - 3)) throw new Error(`a finger moved the page by ${y} px of ${most}`);
  await p.fingers([p.line([195, 260], [195, 700])], 400); await sleep(500); eq(await p.js('Math.round(scrollY)'), 0, 'and back to the top');
  // a tap after it still presses what is under the finger
  await p.js('scrollTo(0,0)'); await p.tap('Files'); await p.see('on printer'); await p.fingers([p.line([195, 640], [195, 300])], 400); await sleep(500); if (await p.js('scrollY') < Math.min(150, await far() - 3)) throw new Error('the files are not scrolled by a finger'); await p.tap('Home'); await p.see('Ready');
  // the bar of a heater: half of its width is half of what it goes to, not more
  await p.js(`dockside.acts.heat('bed')`); await p.see('Heat to'); await p.slide('heat', .5); await sleep(300); eq(await p.js('dockside.ui.sheet.value'), 60, 'half of 120 for half of the bar'); await p.slide('heat', -.25); await sleep(300); eq(await p.js('dockside.ui.sheet.value'), 30, 'and a quarter back');
  // the large picture is not the page: two fingers make it larger, and the page stays where it is
  await p.tap('Back'); await p.tap('Files'); await p.js(`dockside.acts.file('cable_clip_4x.gcode')`); await p.see('Hold to start'); await p.tap('Enlarge preview'); await sleep(400); const s0 = await p.js('scrollY');
  const st = await p.js(`(()=>{const r=document.querySelector('.stage').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); await p.pinch(st.x, st.y, 60, 220); await sleep(400); if (!(await p.js('dockside.ui.zoom.k') > 1.5)) throw new Error('two fingers do not make the picture larger'); eq(await p.js('scrollY'), s0, 'the page stayed');
});
await test('66: held sideways the pages are at the left, and a window of the display is not narrow', 'page&narrow&speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.size(844, 390, true); await sleep(600); eq(await shape(p), ['narrow low', true, 0], 'low, STOP in the window'); await fine(p, 'low-print');
  eq(await p.js(`(()=>{const n=document.querySelector('nav').getBoundingClientRect();return [n.left<1,n.height>=innerHeight-1,n.width<innerWidth/4]})()`), [true, true, true], 'the pages down the left side');
  await p.tap('Files'); await p.see('on printer'); await fine(p, 'low-files'); if (await p.js(`getComputedStyle(document.querySelector('.files')).gridTemplateColumns.split(' ').length`) < 3) throw new Error('room for more than two files in a row');
  // a tablet, upright: narrow too, with more beside each other; a window as wide as the display: the wide screen
  await p.size(768, 1024, true); await sleep(600); eq((await shape(p))[0], 'narrow', 'a small tablet upright'); await fine(p, 'tablet-files');
  await p.size(1280, 720, false); await sleep(600); eq((await shape(p))[0], '', 'as wide as the display'); await p.size(1024, 600, true); await sleep(600); eq((await shape(p))[0], '', '1024 x 600 is the wide screen, made to fit');
});
// (every other page: through its own action, and the steps of a load as somebody goes through them)
await test('66: on a phone, Control, Care, the calibrations, Settings, the filaments and the keyboard are one column too', 'page&narrow&speed=6&beeper=1', async (p) => {
  await p.size(390, 844, true); await sleep(600); const A = (js) => p.js('dockside.acts.' + js);
  await p.tap('Control'); await A(`ctab('move')`); await p.see('Not homed'); await fine(p, 'control'); eq((await shape(p))[0], 'narrow', 'Control is narrow'); await p.tap('Fans and light'); await p.see('Part cooling'); await fine(p, 'control-air');
  await p.tap('Care'); await p.see('Cold pull'); await fine(p, 'care'); await p.tap('Calibration'); await p.see('Pressure advance'); await fine(p, 'cal-list');
  for (const k of ['sensors', 'homing', 'docks', 'heaters', 'bin', 'offsets', 'bed', 'shaper', 'pa']) { await A(`cal('${k}')`); await sleep(200); await fine(p, 'cal-' + k); await A('uncal()'); }
  // a page that opens from a scrolled one begins at its top: a calibration from the end of its list, the editor, the keyboard
  const top = async (what) => { await sleep(300); eq((await shape(p))[2], 0, what + ' begins at its top'); };
  await p.size(360, 640, true); await sleep(600); await p.js('scrollTo(0,document.documentElement.scrollHeight)'); await sleep(200); if ((await shape(p))[2] < 60) throw new Error('the list of calibrations is not scrolled'); await p.tap('6 Tool offsets'); await top('a calibration'); await A('uncal()'); await p.size(390, 844, true); await sleep(600);
  await A('readings()'); await p.see('Printer readings'); await fine(p, 'readings'); await A('unread()');
  for (const k of ['cold', 'changer', 'about']) { await A(`sheet('${k}')`); await sleep(200); await fine(p, 'sheet-' + k); await p.js(`dockside.set({sheet:null})`); }
  await p.tap('Settings'); await p.see('Brightness'); await fine(p, 'settings'); await p.tap('Filaments'); await p.see('Add filament'); await fine(p, 'fils');
  await p.js('scrollTo(0,document.documentElement.scrollHeight)'); await sleep(200); if ((await shape(p))[2] < 60) throw new Error('the filaments are not scrolled'); await p.tap('Add filament'); await p.see('New filament'); await top('the editor'); await fine(p, 'fil-new');
  // (a catalog with many brands and long names, as the real one: the printer's copy, the net not reached)
  const names = ['Example Works', 'Nordline', 'Fiberthree Industrial Polymers', 'Atlas Filament Company', 'Brightwave Materials', 'Coastline Plastics', 'Kestrel Engineering Polymers', 'Meridian 3D', 'Orchard Extrusion Labs'];
  await p.js(`sim.db.catalogue={brands:{at:Date.now(),list:${JSON.stringify(names.map((name, i) => ({ slug: 'b' + i, name, n: 10 + i })))}},brand:{b0:{at:Date.now(),list:[{type:'PLA',name:'Mystery Grey',color:'#7d8288',uuid:'u-3',slug:'b0-grey',nozzle:null,bed:null}]}}};(async()=>{const c=await import('./catalogue.js');c.forget();c.useSource('http://127.0.0.1:9')})()`);
  await p.tap('From catalog'); await p.see('OpenPrintTag · 9 brands', 10000); await fine(p, 'cat-brands'); await p.tap('Example Works'); await p.see(/\d+ filaments?/, 10000); await fine(p, 'cat-brand'); await p.tap('Back'); await p.tap('Back'); await p.see('New filament'); await p.tap('Color'); await p.see('Use this color'); await fine(p, 'hue'); await p.tap('Back');
  await p.tap('Name'); await p.see('Color name'); await fine(p, 'keys'); await type(p, 'Moss'); await p.see('Moss'); await p.tap('Done'); await p.see('Moss');
  // the keyboard held sideways too
  await p.tap('Vendor'); await p.see('Prusament'); await p.size(844, 390, true); await sleep(600); eq((await shape(p))[0], 'narrow low', 'low'); await fine(p, 'low-keys'); eq(await p.js(`document.querySelector('.keys .primary').getBoundingClientRect().bottom<=innerHeight+1`), true, 'all of the keyboard in the window'); await p.tap('Done');
  await p.tap('Back'); await p.tap('Back'); await p.tap('Control'); await A(`ctab('move')`); await p.see('Not homed'); await fine(p, 'low-control'); eq(await p.js(`[...document.querySelectorAll('.move .pad .jog,.move .homeb')].every((b)=>{const r=b.getBoundingClientRect();return r.bottom<=innerHeight+1})`), true, 'the arrows in the window, beside the map');
});
await test('66: on a phone the steps of a load say first what to do, and a calibration that runs fits', 'page&narrow&speed=6&tools=8', async (p) => {
  await p.size(390, 844, true); await sleep(600); await p.js(`sim.o.filaments.loaded[5]='---',sim.o.indx_filament_sensors.filament_detected[5]=false`); await sleep(500);
  await p.js('dockside.acts.tool(5)'); await sleep(300); await fine(p, 'empty-tool'); await p.tap('Load'); await p.see('Which filament should go in tool 5?'); await fine(p, 'pick-material'); await p.tap('PETG'); await p.tap('Jet Black'); await p.see('Load tool 5'); await fine(p, 'load-ask');
  await p.tap('Load tool 5'); await p.see('Load PETG into tool 5', 15000); await fine(p, 'load-run');
  // what to do, and the way on, are in the window without scrolling
  eq(await p.js(`(()=>{const h=document.querySelector('.flow .say h2').getBoundingClientRect(),b=document.querySelector('main>.acts .primary').getBoundingClientRect(),n=document.querySelector('nav').getBoundingClientRect();return [h.top>=0,b.bottom<=n.top+1,scrollY]})()`), [true, true, 0], 'the instruction and the button above the pages');
  await p.see('Filament detected', 30000); await p.tap('Continue'); await p.see('Did filament', 30000); await fine(p, 'load-did'); await p.tap('Yes'); await p.see('Done'); await p.tap('Done');
  await p.js(`dockside.acts.cal('heaters')`); await p.tap('Start'); await sleep(2500); await fine(p, 'cal-run'); await p.see('Both heaters passed the test', 120000); await fine(p, 'cal-done'); await p.tap('Done');
  // a shutdown and a lost connection: the reason and the way back in the window
  await p.sim('shutdown'); await p.see('Timer too close'); await fine(p, 'shutdown'); await p.find('Restart firmware'); await p.tap('Restart firmware'); await p.see('Pressure advance', 20000);
  await p.js(`sim.up=false; sim.emit('close')`); await sleep(2500); await fine(p, 'lost'); await p.js('sim.start()'); await p.see('Pressure advance', 20000);
});
// (every dialog, idle and during a print; the results of vibrations and of pressure advance)
const each = async (p, kinds, more = {}) => { for (const k of kinds) { await p.js(`dockside.set({sheet:${JSON.stringify({ k, tool: 2, n: 2, type: 'PLA', file: 'cable_clip_petg.gcode', title: 'A question', text: 'Text', yes: 'Yes', ...more[k] })}})`); await fine(p, 'sheet-' + k); if (!(await p.js('!!document.querySelector(".over .dlg")'))) throw new Error(k + ': no dialog'); await p.js('dockside.set({sheet:null})'); await sleep(150); } };
await test('66: on a phone every dialog fits, idle and during a print', 'page&narrow&speed=6', async (p) => {
  await p.size(390, 844, true); await sleep(600);
  await p.tap('Files'); await p.see('on printer'); await p.js(`dockside.acts.lib('done')`); await sleep(500); if (!(await p.js('document.querySelectorAll(".job").length'))) throw new Error('no history'); await fine(p, 'history'); await p.tap('Home');
  await each(p, ['confirm', 'map', 'lfilter', 'tool', 'pick', 'heat', 'preheat', 'feed', 'stuck', 'fmenu', 'later', 'nzone', 'cold', 'clean', 'notset', 'bin', 'changer', 'about'], { feed: { tool: 3, n: 3 } }); await each(p, ['later'], { later: { at: Date.now() + 5e7 } });
  // held sideways: the same dialogs, low and wide
  await p.size(844, 390, true); await sleep(600); await each(p, ['confirm', 'tool', 'pick', 'heat', 'preheat', 'nzone', 'later', 'changer', 'about'], {}); await each(p, ['later'], { later: { at: Date.now() + 5e7 } }); await p.size(390, 844, true); await sleep(600);
  eq(await p.js(`(()=>{dockside.set({sheet:{k:'feed',tool:3,n:3}});return new Promise((r)=>setTimeout(()=>r(document.querySelector('.over .dlg h2').innerText.startsWith('Manual feed')),400))})()`), true, 'the feed of the tool in the printhead, not a notice'); await p.js('dockside.set({sheet:null})');
  await p.sim('print'); await p.see('Printing'); await each(p, ['adjust', 'm600', 'fmenu', 'tool']);
  // a filament change in the print: its steps, and the spools to choose from
  await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back', 30000); await fine(p, 'm600'); await p.tap('Which spool are you loading?'); await p.see('Which spool are you loading into tool'); await fine(p, 'm600-spools');
});
await test('66: on a phone the results of vibrations and pressure advance fit', 'page&narrow&speed=5', async (p) => {
  await p.size(390, 844, true); await sleep(600);
  await p.js(`dockside.acts.cal('shaper')`); await p.tap('Start'); await p.see(/X at \d+ Hz/, 30000); await fine(p, 'shaper-run'); await p.see('Resonance measured', 40000); await fine(p, 'shaper-done'); await p.tap('Done');
  await p.js(`dockside.acts.cal('pa')`); await p.tap('0 PLA'); await p.tap('Measure 6 tools'); await p.see('Stop after this tool', 20000); await fine(p, 'pa-run'); await p.tap('Stop after this tool'); await p.see('1 tool measured', 40000); await fine(p, 'pa-done');
});
await test('66: the page of the prototype keeps the whole screen in the window', 'page&speed=4', async (p) => {
  await p.size(390, 844, true, 'wide'); await sleep(600); eq(await p.js(`[document.documentElement.className,document.getElementById('screen').getBoundingClientRect().width<=innerWidth+1,getComputedStyle(document.getElementById('more')).display!=='none']`), ['', true, true], 'not narrow: all of the screen, and the button to the things to try');
});
await test('66: the display itself is never narrow', 'speed=4', async (p) => {
  await p.size(390, 844, true, 'wide'); await sleep(600); eq([await p.js('document.documentElement.className'), await p.js(`document.getElementById('screen').getBoundingClientRect().width`)], ['', 1280], 'the kiosk is 1280 wide whatever the window');
});
// --- the things to try below the screen of the prototype ------------------------------
// Each scenario that the README names has its button there, and the button does it
await test('the page around it: more files and a camera can be asked for below the screen', 'page&speed=4', async (p) => {
  const press = (name) => p.js(`document.querySelector('#bench [data-sim="${name}"]').click()`);
  eq(await p.js(`['library','camera'].map((n)=>document.querySelector('#bench [data-sim="'+n+'"]')?.innerText.trim())`), ['Add 300 files', 'Toggle camera'], 'both are there');
  await press('library'); await p.tap('Files'); await p.see('310 on printer', 20000);
  await p.tap('Home'); await p.sim('print'); await p.see('Printing'); eq((await p.text()).includes('Camera'), false, 'no camera yet'); await press('camera'); await p.ready('Camera', 8000); await press('camera'); await sleep(600); eq((await p.text()).includes('Camera'), false, 'and off again');
});
// --- the live camera: go2rtc, as the printer of the user has it ----------------------
// A relay of this computer stands for it (test/fake-go2rtc.mjs): Moonraker lists it as Mainsail does,
// "webrtc-go2rtc" with .../stream.html?src=<name>, and its websocket gives a moving test picture
const listCam = (p, url, more = '') => p.js(`sim.cams=[{name:'Buddy3D',enabled:true,service:'webrtc-go2rtc',stream_url:${JSON.stringify(url)},snapshot_url:''${more}}];sim.notify('notify_webcams_changed',{})`);
const clip = (p) => p.js(`(()=>{const v=document.querySelector('video[data-cam]');return v?{t:v.currentTime,w:v.videoWidth,src:v.getAttribute('src')||''}:null})()`);
await test('the live camera: from Home at any time, its moving picture, and nothing while nobody looks', 'speed=4', async (p) => {
  const r = relay(7311);
  try {
    await p.see('Ready'); eq(await p.js(`!!document.querySelector('[data-act=viewcam]')`), false, 'no camera, no button');
    await listCam(p, r.url); await p.ready('Camera', 8000); await p.look('livecam-home'); eq(r.open(), 0, 'nothing asked of the camera before somebody looks');
    // opened: the moving picture by itself, Live once it moves, and no single pictures to choose
    await p.tap('Camera'); await p.see('Connecting'); eq((await p.text()).includes('Live'), false, 'not Live before a picture'); await p.see('Live', 10000); await sleep(1200); const a = await clip(p);
    if (!(a.w === 320 && a.t > .3 && a.src.startsWith('blob:'))) throw new Error('no moving picture: ' + JSON.stringify(a));
    eq([r.asked.length, /avc1/.test(r.asked[0]), (await p.text()).includes('Live video'), (await p.text()).includes('Picture\n')], [1, true, false, false], 'one connection that says what it can play; nothing else to choose'); await p.look('livecam');
    // the browser shows something else: the connection ends, and is made again when the page is seen
    const seen = (how) => p.js(`(()=>{Object.defineProperty(document,'visibilityState',{value:'` + how + `',configurable:true});document.dispatchEvent(new Event('visibilitychange'))})()`);
    await seen('hidden'); await sleep(500); eq([r.open(), (await clip(p))?.src || ''], [0, ''], 'nothing while nobody sees it'); await seen('visible'); await p.see('Live', 10000); eq(r.open(), 1, 'and again');
    // the screen goes dark on the camera's page: the connection ends, and is made again when it wakes
    await p.js(`dockside.acts.dark()`); await sleep(1600); eq(r.open(), 0, 'nothing while the screen is dark'); await p.js(`dockside.acts.wake()`); await sleep(150); eq((await p.text()).includes('Live'), false, 'not Live from before the dark'); await p.see('Live', 15000); eq(r.open(), 1, 'and again when it wakes');
    // the relay goes away: said, and the picture comes back by itself
    r.cut(); await p.see('The camera isn’t responding', 5000); await p.look('livecam-gone'); await p.see('Live', 15000); eq(r.open(), 1, 'connected again by itself');
    // a relay that answers and then gives nothing: not Live, and after ten seconds said so
    r.mute = true; r.cut(); await p.see('The camera isn’t responding', 5000); await sleep(3600); eq(r.open(), 1, 'connected again');
    for (let i = 0; i < 4; i++) { await sleep(1000); const s = await p.text(); if (s.includes('Live')) throw new Error('Live without a picture'); if (!s.includes('The camera isn’t responding')) throw new Error('the error went without a picture'); }
    r.mute = false; r.cut(); await p.see('Live', 15000);
    // the relay says it can not reach the camera and leaves the connection open: said, and tried again until it can
    r.refuse = true; r.cut(); await p.see('The camera isn’t responding', 5000); await sleep(4000); if (r.asked.length < 4) throw new Error(`not asked again after an error: ${r.asked.length}`);
    r.refuse = false; await p.see('Live', 15000);
    // another camera in its place: the one that was played is ended, the other one is played and named
    const r2 = relay(7314, { name: 'other' });
    try {
      await p.js(`sim.cams=[{name:'Chamber',enabled:true,service:'webrtc-go2rtc',stream_url:${JSON.stringify(r2.url)},snapshot_url:''}];sim.notify('notify_webcams_changed',{})`);
      await p.see('Chamber', 5000); await sleep(600); eq([r.open(), r2.open()], [0, 1], 'the old connection ended at once, the new one made'); await p.see('Live', 15000); eq((await p.text()).includes('Buddy3D'), false, 'not the old one under its name');
      await listCam(p, r.url); await p.see('Buddy3D', 5000); await p.see('Live', 15000);
    } finally { r2.stop(); }
    // the browser can not play what came, and the relay stays connected: begun anew all the same
    const before = r.asked.length; await p.js(`document.querySelector('video[data-cam]').dispatchEvent(new Event('error'))`); await p.see('The camera isn’t responding', 3000);
    await p.see('Live', 15000); eq([r.asked.length > before, r.open()], [true, 1], 'asked anew, on one connection');
    // left: no connection
    await p.tap('Back'); await p.see('Ready'); await sleep(400); eq(r.open(), 0, 'gone with the page');
    // in a print the page of the print has it, beside the picture of the model
    await p.sim('print'); await p.see('Printing'); eq(await p.js(`!!document.querySelector('header [data-act=viewcam]')`), false, 'not twice in a print'); await p.tap('Camera'); await p.see('Live', 10000); await p.find('Preview'); await p.find('Pause');
  } finally { r.stop(); }
});
await test('the live camera: a relay that is not there, and a browser that can not play it', 'speed=4', async (p) => {
  await listCam(p, 'http://127.0.0.1:7312/stream.html?src=buddy'); await p.ready('Camera', 8000); await p.tap('Camera'); await p.see('The camera isn’t responding', 8000); eq(await clip(p), null, 'no picture');
  await p.tap('Back'); await p.js(`window.couldPlay=MediaSource.isTypeSupported;MediaSource.isTypeSupported=()=>false`); await p.tap('Camera'); await p.see('This browser can’t play the camera stream', 5000);
  // a kind of camera that this screen does not know says so, and is not taken for one without pictures
  await p.tap('Back'); await p.js(`sim.cams=[{name:'Other',enabled:true,service:'hlsstream',stream_url:'http://127.0.0.1:7313/stream.m3u8',snapshot_url:''}];sim.notify('notify_webcams_changed',{})`); await sleep(500); await p.tap('Camera'); await p.see('Dockside doesn’t support hlsstream yet', 5000);
  // and when a camera that can be played takes its place, the page says Live, and nothing of the other one
  const r = relay(7315);
  try { await p.js(`MediaSource.isTypeSupported=window.couldPlay`); await listCam(p, r.url); await p.see('Live', 15000); const s = await p.text(); eq([s.includes('doesn’t support'), s.includes('No image')], [false, false], 'nothing said of the camera before'); } finally { r.stop(); }
});
// --- 72: what a screen reader is told -------------------------------------------
// Asked of the tree that the browser gives a screen reader, not of the style classes
const heard = async (p, role, name) => { const n = (await p.ax()).filter((x) => x.role === role && (name instanceof RegExp ? name.test(x.name) : x.name === name)); if (n.length !== 1) throw new Error(`${n.length} times ${role} "${name}" for a screen reader`); return n[0]; };
const state = async (p, role, names, what = 'checked') => { const all = await p.ax(); return names.map((name) => all.find((x) => x.role === role && x.name === name)?.[what]); };
await test('72: a screen reader is told which choice holds, also when the printer changes it', 'speed=4', async (p) => {
  await p.tap('Settings'); await p.see('Brightness'); await heard(p, 'radiogroup', 'During a print'); await heard(p, 'radiogroup', 'Clock'); await heard(p, 'radiogroup', 'Minutes before the screen sleeps');
  eq(await state(p, 'radio', ['Show progress', 'Screen off', 'Stay on', '14:30', '2:30 PM']), ['true', 'false', 'false', 'true', 'false'], 'as it starts');
  await p.tap('Stay on'); await p.tap('2:30 PM'); eq(await state(p, 'radio', ['Show progress', 'Screen off', 'Stay on', '14:30', '2:30 PM']), ['false', 'false', 'true', 'false', 'true'], 'after two taps');
  const sw = 'Offer to load new filament'; eq((await heard(p, 'switch', sw)).checked, 'true', 'the switch');
  await p.tap('Offer to load new filament'); await sleep(500); eq((await heard(p, 'switch', sw)).checked, 'false', 'switched off');
  await p.js(`sim.AUTOLOAD({ENABLE:'1'})`); await sleep(800); eq((await heard(p, 'switch', sw)).checked, 'true', 'switched on from somewhere else');
  eq(await p.js(`[...document.querySelectorAll('nav [aria-current]')].map((b)=>b.getAttribute('aria-current')+' '+b.innerText.trim())`), ['page Settings'], 'the page at the left');
  await heard(p, 'slider', 'Brightness');   // the bar was told before, and still is
});
// The prompts of hyiger/coreone-indx-klipper#420 and #421, line by line as the printer sends them
const STUCK = { stuck: ["begin Tool 1's filament is stuck", 'text The print is paused. The extruder is pulling hard, but the filament hardly moves.', "text Check that the spool turns freely. If it doesn't, free the filament at the spool or in the tube.", 'text If the spool does turn freely, the nozzle may be partly clogged. Do a cold pull after the print.', 'text Close this message to resume the print or change the filament.', 'footer_button Close|_FILAMENT_STUCK_CLOSE|primary', 'show'],
  empty: ["begin Tool 1 isn't feeding", 'text The print is paused because no filament is coming out of tool 1.', 'text The filament may have snapped, been ground down by the gears, or not been pushed in far enough.', 'text Choose Load again to unload it and start over. If the end is chewed up, trim it first.', 'footer_button Load again|M600 TOOL=1|primary', 'footer_button Close|_FILAMENT_STUCK_CLOSE|secondary', 'show'] };
const stuck = async (p, k) => { await ear(p); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js(`sim._FILAMENT_STUCK_CLOSE=async()=>{sim.end()};void sim.script('PAUSE')`); await till(p, 'sim.o.pause_resume.is_paused', 20000); await p.js(`(()=>{for(const x of ${JSON.stringify(STUCK[k])})sim.respond('// action:prompt_'+x)})()`); await sleep(600); };
await test('420: a stuck filament says so over the paused print, and Close leaves the pause to be resumed', 'speed=4&scene=print', async (p) => {
  await stuck(p, 'stuck'); await p.see("Tool 1's filament is stuck"); await p.see('Check that the spool turns freely'); await p.look('stuck-filament'); await p.tap('Close'); await p.gone('Check that the spool turns freely');
  eq([(await ran(p, '/STUCK|RESUME|M600|CANCEL/')), await p.js('[sim.o.pause_resume.is_paused,dockside.s.errors.length]')], [['_FILAMENT_STUCK_CLOSE'], [true, 0]], 'closed, and still paused'); await p.ready('Resume');
});
await test('420: that prompt ends by itself when the print goes on', 'speed=4&scene=print', async (p) => {
  await stuck(p, 'stuck'); await p.see("Tool 1's filament is stuck"); await p.js(`void sim.script('RESUME')`); await sleep(200); await p.js('sim.end()'); await p.gone('Check that the spool turns freely'); await till(p, `sim.o.print_stats.state==='printing'`, 20000); eq(await ran(p, '/STUCK/'), [], 'nobody closed it');
});
await test('421: no filament from a tool: Load again starts the filament change of that tool in the paused print', 'speed=4&scene=print', async (p) => {
  await stuck(p, 'empty'); await p.see("Tool 1 isn't feeding"); await p.see('trim it first'); await p.look('no-filament'); await p.tap('Load again'); await till(p, `ran.some((x)=>x.split(' JOB=')[0]==='M600 TOOL=1')`, 5000); await p.gone('trim it first');
  eq([await ran(p, '/STUCK|RESUME|CANCEL/'), await p.js('dockside.s.errors.map(e=>e.text)')], [[], []], 'nothing else, and no error'); await p.look('no-filament-load-again');
});
await test('beeper: the switch in the settings, what it sounds like, and after a restart', 'speed=4&beeper=1', async (p) => {
  const sw = 'Beep when the printer needs you', is = () => p.js(`[sim.o.indx_beeper.enabled,sim.o.indx_beeper.needs_user]`), shown = async () => (await heard(p, 'switch', sw)).checked;
  await ear(p); await p.tap('Settings'); await p.see(sw); await p.look('settings-beeper'); eq(await shown(), 'true', 'the printer starts with it on');
  await p.tap(sw); await sleep(400); eq([await is(), await ran(p, '/BEEPER/'), await shown()], [[false, 0], ['BEEPER ENABLE=0'], 'false'], 'off, without a sound');
  await p.js('ran.length=0;sim.restart()'); await p.see('is starting'); await p.see('Brightness', 20000); await sleep(500); eq([await is(), await ran(p, '/BEEPER/'), await shown()], [[false, 0], [], 'false'], 'the printer keeps it, and nothing is sent');
  await p.tap(sw); await sleep(400); eq([await is(), await ran(p, '/BEEPER/'), await shown()], [[true, 1], ['BEEPER ENABLE=1 TEST=1'], 'true'], 'on, and it is heard');
  // switched somewhere else
  await p.js(`void sim.script('BEEPER ENABLE=0')`); await sleep(500); eq(await shown(), 'false', 'what the console did');
});
await test('beeper: in a print it can be switched too', 'speed=4&beeper=1&scene=print', async (p) => {
  await ear(p); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js(`dockside.acts.go('settings')`); await p.see('Beep when the printer needs you'); await p.tap('Beep when the printer needs you'); await sleep(400); await p.tap('Beep when the printer needs you'); await sleep(400);
  eq([await ran(p, '/BEEPER/'), await p.js(`[sim.o.indx_beeper.enabled,sim.o.print_stats.state,dockside.s.errors.length]`)], [['BEEPER ENABLE=0', 'BEEPER ENABLE=1 TEST=1'], [true, 'printing', 0]], 'off and on');
});
await test('beeper: a printer that has none has no switch', 'speed=4', async (p) => {
  await p.tap('Settings'); await p.see('Offer to load new filament'); await sleep(300); eq((await p.text()).includes('Beep when'), false, 'not shown');
});
await test('72: tabs, tools chosen together, and the choices of a page', 'speed=4&tools=8', async (p) => {
  const cards = async () => (await p.ax()).filter((x) => x.role === 'button' && x.pressed !== undefined && x.name !== 'Chamber light').map((x) => x.pressed).sort().join(' ');
  await p.see('Galaxy Black'); eq(await cards(), '', 'a card opens its tool: nothing to choose yet');
  const lamp = (await heard(p, 'button', 'Chamber light')).pressed; await p.tap('Chamber light'); await sleep(600); eq([lamp, (await heard(p, 'button', 'Chamber light')).pressed].sort(), ['false', 'true'], 'the light, before and after a tap');
  await p.press('4 PETG'); await sleep(300); eq(await cards(), 'false false false false false false false true', 'one of eight chosen');
  eq((await heard(p, 'button', /^4\s*PETG/)).pressed, 'true', 'and it is tool 4');
  await p.tap('Files'); await p.see('Newest'); await heard(p, 'tablist', 'Files'); eq(await state(p, 'tab', ['Newest', 'A–Z', 'History'], 'selected'), ['true', 'false', 'false'], 'the list as it starts');
  await p.tap('A–Z'); eq(await state(p, 'tab', ['Newest', 'A–Z', 'History'], 'selected'), ['false', 'true', 'false'], 'by name');
  await p.tap('Control'); await heard(p, 'tablist', 'Control'); await heard(p, 'radiogroup', 'Step size (mm)'); const was = await state(p, 'radio', ['1', '10', '50']); eq(was.filter((x) => x === 'true').length, 1, 'one step holds: ' + was);
  await p.tap('50'); eq(await state(p, 'radio', ['1', '10', '50']), ['false', 'false', 'true'], 'the step of 50');
  await p.tap('Care'); await heard(p, 'tablist', 'Care'); eq(await state(p, 'tab', ['Maintenance', 'Calibration'], 'selected'), ['true', 'false'], 'care');
});
// === the review of 2026-12-24 (202 to 228) =====================================
// A hold that something comes in between of, 210 ms after the finger is down
const heldWhile = async (p, label, js) => { const b = await p.ready(label); await Promise.all([p.touch(b.x, b.y, 760), sleep(210).then(() => p.js(js))]); await sleep(250); await p.gone('This changed while you were holding', 9000); };
const starts = (p) => ran(p, '/SDCARD_PRINT_FILE|PRINT_AFTER FILE|M86[34]|INDX_TOOL_MAPPING/');
const openFile = async (p, path, see = 'Start print') => { await p.js(`dockside.acts.go('files');dockside.acts.fopen(${JSON.stringify(path)})`); await p.see(see); await sleep(250); };
const allTags = async (p, what) => { const none = await p.js(`[...document.querySelectorAll('#screen [data-hold]')].filter(b=>b.dataset.tag===undefined).map(b=>b.dataset.act+' '+(b.dataset.arg||''))`); eq(none, [], `${what}: a hold that does not say what it is about`); };
await test('202: a print that a computer sends comes before the last one of this printer', 'speed=4&scene=print', async (p) => {
  for (const [end, go] of [['Canceled', () => cancel(p)], ['Finished', () => p.js(`sim.finish('complete');sim.publish()`)], ['Print stopped due to an error', () => p.js(`sim.finish('error');sim.publish()`)]]) {
    if (end !== 'Canceled') { await p.js('sim.hostJob(false);sim.publish()'); await p.see(/Canceled|Finished/); await p.sim('print'); await p.see('Printing'); await sleep(400); }
    await go(); await p.see(end); await p.js('sim.hostJob(true);sim.publish()'); await p.see('A computer is sending this print'); await p.gone('Remove the print'); await dead(p, 'Plate is clear'); await dead(p, 'Print again'); await dead(p, 'Close'); if (end === 'Finished') await p.look('host-over-old');
    await ear(p); await p.js(`dockside.acts.closejob();dockside.acts.plateok()`); await sleep(300); eq([await ran(p, '/SDCARD_RESET_FILE/'), await p.js('dockside.s.plate.clear')], [[], false], `${end}: nothing of the old print is sent or said`);
    // paused at the computer: the same
    await p.js('sim.o.pause_resume.is_paused=true;sim.publish()'); await sleep(400); await dead(p, 'Plate is clear'); await p.js('sim.o.pause_resume.is_paused=false;sim.publish()');
  }
  await p.js('sim.hostJob(false);sim.publish()'); await sleep(400); await openFile(p, 'cable_clip_4x.gcode', 'Is the plate clear?'); await dead(p, 'Start print');
});
await test('203: the dock that is measured is the one that somebody saw', 'speed=4', async (p) => {
  await ear(p); const accept = () => ran(p, '/INDX_DOCK_ACCEPT/'), at = (n) => `sim.o.indx_toolchanger.calibrating=${n};sim.publish()`;
  await p.js(at(2)); await p.see('Push the printhead into dock 2'); await allTags(p, 'dock'); await heldWhile(p, 'Measure dock', at(5)); await p.see('Push the printhead into dock 5'); eq(await accept(), [], 'another dock during the hold');
  // it was said, and not drawn or not told to this screen yet
  await p.js(`(()=>{const n=sim.notify.bind(sim);window.own=n;sim.notify=(m,...a)=>m==='notify_status_update'?undefined:n(m,...a);sim.o.indx_toolchanger.calibrating=1;dockside.acts.dockin('5')})();0`); await p.see('The dock calibration changed'); eq(await accept(), [], 'another dock that this screen has not heard of');
  await p.js(`sim.o.indx_toolchanger.calibrating=1;sim.publish()`); await p.see('Push the printhead into dock 1'); await p.js(`(()=>{const c=sim.answer.bind(sim);window.real=c;sim.answer=async(m,q)=>{if(m==='printer.objects.query')throw new Error('Timeout');return c(m,q)}})();dockside.acts.dockin('1');0`); await p.see('Nothing was sent'); eq(await accept(), [], 'nobody knows'); await p.see('Checking dock 1', 5000);
  await p.js('sim.answer=real;sim.notify=own;sim.publish()'); await p.see('Push the printhead into dock 1', 5000); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); eq((await accept()).length, 1, 'the one that is shown');
});
await test('204: preheat sends the temperatures that were shown', 'speed=4', async (p) => {
  await ear(p); const heat = () => ran(p, '/M140|SET_INDX_TOOL_TEMPERATURE|SCREEN_PICK/'); await p.tap('Preheat'); await p.ready('Heat bed and T3'); await allTags(p, 'preheat'); await p.tap('Back');
  // the list that is asked for now is another one than the last: nothing can be held before it is there
  await p.js(`sim.profiles.PETG=[280,105]`); await holdBack(p, '/LIST_FILAMENTS/'); await p.tap('Preheat'); await holds(p); await sleep(200); await dead(p, 'Heat bed and T3'); eq((await p.text()).includes('230°'), false, 'the old ones are not shown'); await p.js('letGo()'); await p.ready('Heat bed and T3'); await p.see('280°');
  // another one during the hold
  await heldWhile(p, 'Heat bed and T3', `dockside.s.profiles={list:{...dockside.s.profiles.list,PETG:{nozzle:250,bed:95}}};dockside.set({})`); eq(await heat(), [], 'other temperatures during the hold'); await p.see('250°'); await p.tap('Heat bed and T3'); await p.see('to 250°'); eq((await heat()).join(), 'M140 S95,SET_INDX_TOOL_TEMPERATURE TOOL=3 TARGET=250', 'as shown');
  // a list that does not come
  await p.tap('Cool down'); await sleep(500); await p.js(`ran.length=0;(()=>{const c=sim.call.bind(sim);window.owncall=c;sim.call=(m,q)=>q?.script==='LIST_FILAMENTS'?new Promise((_,no)=>setTimeout(()=>no(new Error('Timeout')),700)):c(m,q)})()`);
  await p.tap('Preheat'); await sleep(200); await dead(p, 'Heat bed and T3'); await p.see('Couldn’t retrieve temperature presets'); await dead(p, 'Heat bed and T3'); eq(await heat(), [], 'nothing without it'); await p.js('sim.call=owncall'); await p.tap('Try again'); await p.ready('Heat bed and T3');
});
await test('205: the number of a delayed print is the one that the printer gave', 'speed=4', async (p) => {
  await ear(p); const m = () => p.js(`(({file,id})=>[file,id])(sim.o['gcode_macro PRINT_AFTER'])`), due = () => p.js('dockside.s.plate.due??null');
  await p.js('sim.question();sim.question()'); await sched157(p); const [, a] = await m(); eq((await due()).id, a, 'after other questions'); await p.js(`ran.length=0;sim.question();sim.question()`); await p.js(`dockside.acts.go('home')`); await p.tap('Cancel'); await p.gone('is scheduled'); await sleep(300); eq(await ran(p, '/PRINT_AFTER/'), [`PRINT_AFTER CANCEL=1 ID=${a}`], 'canceled by its own number');
  // the answer about it does not come: it is not guessed, and it is noted when the printer says it
  await p.js(`window.fine=sim.answer.bind(sim);window.mute=false;sim.answer=async(m,q)=>{if(mute&&m==='printer.objects.query'&&q.objects['gcode_macro PRINT_AFTER'])throw new Error('Timeout');return fine(m,q)};(()=>{const n=sim.notify.bind(sim);window.kept=[];window.own=n;sim.notify=(m,...a)=>mute&&m==='notify_status_update'?void kept.push([m,...a]):n(m,...a);const r=sim.PRINT_AFTER;sim.PRINT_AFTER=async function(x){mute=true;return r.call(sim,x)}})()`);
  await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await p.tap('1 h'); await till(p, 'dockside.s.plate.due', 15000); const d = await due(); eq([d?.file, d?.id ?? null, d?.delay > 3500], ['cable_clip_4x.gcode', null, true], 'noted without a number'); await p.js('mute=false;for(const x of kept)own(...x)'); await till(p, 'dockside.s.plate.due?.id!=null'); eq(await p.js(`[dockside.s.plate.due.id,'delay' in dockside.s.plate.due]`), [(await m())[1], false], 'and with it when it is known');
});
await test('206: a delayed print is only set when the printer says that none is', 'speed=4', async (p) => {
  await ear(p); await p.js(`window.fine=sim.answer.bind(sim);window.how=null;window.asks=0;sim.answer=async(m,q)=>{if(how&&m==='printer.objects.query'&&q.objects['gcode_macro PRINT_AFTER']){asks++;return how()}return fine(m,q)}`);
  for (const [what, how] of [['refused', `()=>{throw new Error('Timeout')}`], ['without the file', `()=>({status:{'gcode_macro PRINT_AFTER':{delay:0}}})`], ['without the object', '()=>({status:{}})']]) {
    // (somebody else has set one, and this screen has not heard of it)
    await openFile(p, 'cable_clip_4x.gcode'); await p.js(`ran.length=0;asks=0;window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);Object.assign(sim.o['gcode_macro PRINT_AFTER'],{file:'m600_test.gcode',id:7,delay:900});how=${how}`);
    await p.tap('Start later'); await p.tap('1 h'); await p.see('Couldn’t check whether another print is scheduled'); eq([await starts(p), await p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), await p.js('asks>0')], [[], 'm600_test.gcode', true], what); if (what === 'refused') await p.look('later-unknown');
    await p.tap('OK'); await p.js(`how=null;sim.notify=own;Object.assign(sim.o['gcode_macro PRINT_AFTER'],{file:'',delay:0});sim.publish()`); await sleep(400);
  }
  await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); eq(await armed157(p), 'cable_clip_4x.gcode', 'and when it says so');
});
await test('207: the tools of a print and its start can not be separated', 'speed=4&port=before', async (p) => {
  await ear(p); await openFile(p, 'm600_test.gcode'); await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Done'); await sleep(200);
  // somebody else sets the tools back as soon as anything of it is done
  await p.js(`window.sent=[];(()=>{const c=sim.call.bind(sim);sim.call=async(m,q)=>{if(m==='printer.print.start')sent.push(m);if(/M863 E1/.test(q?.script||'')){sent.push(q.script);const r=await c(m,q);await c('printer.gcode.script',{script:'M863 R'});sim.publish();await new Promise(f=>setTimeout(f,450));return r}return c(m,q)}})()`);
  await p.tap('Start print'); await sleep(1500); eq(await p.js('[sent.length,/M863 E1[^]*SDCARD_PRINT_FILE FILENAME="m600_test.gcode"/.test(sent[0]),sim.job?.used]'), [1, true, [0]], 'one script, and the printer goes by what was set after it'); await p.see('changed on another screen while the print was starting'); await p.look('start-mapping-changed');
});
await test('207: a start that is refused takes back its own tools, and not those of somebody else', 'speed=4', async (p) => {
  await p.js(`sim.SDCARD_PRINT_FILE=async()=>{throw new Error('Unable to open file')}`); const go = async () => { await openFile(p, 'm600_test.gcode'); await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Done'); await sleep(200); await p.tap('Start print'); await p.see('Unable to open file'); await sleep(500); await p.tap('OK'); return p.js('[sim.o.indx_tool_mapping.enabled,sim.o.indx_tool_mapping.gcode_to_tool[0]]'); };
  eq(await go(), [false, 0], 'as sliced again'); await p.js(`sim.SDCARD_PRINT_FILE=async()=>{await sim.M863({P:'3',L:'0'});sim.publish();throw new Error('Unable to open file')}`); eq(await go(), [true, 3], 'what another screen has set stays');
});
await test('208: nothing is printed by an amount that could not be checked', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'cable_clip_4x.gcode'); await p.see('812 g'); await p.js(`sim.db.tool_spools||={};sim.keepSpool(1,{name:'New',color:'#ff0000',type:'PLA',left:1});window.fine=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{if(no&&m==='server.database.get_item'&&q.key==='tool_spools')throw new Error('Timeout');return fine(m,q)}`);
  await p.tap('Start print'); await p.see('Couldn’t check how much filament is left'); eq(await starts(p), [], 'not now'); await p.look('start-stock-unread'); await p.tap('OK'); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await p.tap('1 h'); await p.see('Couldn’t check how much filament is left'); eq(await starts(p), [], 'and not later'); await p.tap('OK');
  await p.js('no=false'); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start print').catch(() => {}); await p.see('T1 has too little filament'); await sleep(300); eq(await starts(p), [], 'what it says now is looked at first');
});
await test('209: a roll that another tool has got during a filament change stays there', 'speed=8&fdb=on&scene=print', async (p) => {
  await ear(p); await p.see('Printing'); await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back', 20000); await p.tap('Which spool are you loading?'); await p.tap('Prusament PLA Jungle Green'); await p.see('New spool');
  await p.js(`sim.script('SET_FILAMENT_SPOOL TOOL=0 VENDOR="Prusament" NAME="Prusament PLA Jungle Green" COLOR=2e7d4f FILAMENT_ID=fdb-pla-2 SPOOL_ID=sp-3')`); await p.see('Filament detected', 20000); await p.tap('Continue'); await p.see('Is only the new color', 20000); await sleep(900); await p.tap('Resume print'); await p.see('Check the spool in T1', 20000);
  await sleep(800); eq(await p.js(`[0,1].map(n=>[sim.o.filaments.slots[n]?.filament_id,sim.o.filaments.slots[n]?.spool_id??null])`), [['fdb-pla-2', 'sp-3'], ['fdb-pla-2', null]], 'one roll, one tool'); await p.look('m600-roll-taken');
});
await test('210: an answer to an offer to load carries the number of that offer', 'speed=6', async (p) => {
  await ear(p); const loads = () => ran(p, '/_AUTOLOAD|LOAD_FILAMENT/'), offer = (n, t = 6) => p.js(`(()=>{sim.offer=${n};sim.o.indx_filament_sensors.filament_detected[${t}]=true;sim.prompt('Filament in tool ${t}',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS TOOL=${t} OFFER=${n}|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=${t} FILAMENT=PLA OFFER=${n}|primary','PETG|_AUTOLOAD_LOAD TOOL=${t} FILAMENT=PETG OFFER=${n}|primary'])})()`);
  const choose = async () => { await p.see('Choose the material'); await sleep(550); await p.tap('PLA'); await p.tap('Teal'); await p.see('Load tool 6'); };
  // the next offer for the same tool: the choice was for the one before
  await offer(61); await choose(); await p.js('sim.end()'); await offer(62); await p.see('Choose the material'); eq((await p.text()).includes('Hold to start'), false, 'the review is gone'); eq(await loads(), [], 'nothing is sent');
  // the same, during the hold
  await choose(); await p.js('ran.length=0'); const b = await p.find('Load tool 6'); await Promise.all([p.touch(b.x, b.y, 760), sleep(210).then(() => p.js('sim.end()')).then(() => offer(63))]); await sleep(300); eq(await loads(), [], 'another offer during the hold');
  await p.see('Choose the material'); await choose(); await p.tap('Load tool 6'); await p.see('into tool 6', 20000); eq((await loads())[0], '_AUTOLOAD_LOAD TOOL=6 OFFER=63 FILAMENT=PLA', 'with its number');
});
await test('210: a printer whose offers have no number', 'speed=6', async (p) => {
  await ear(p); await p.js(`sim.o.indx_filament_sensors.filament_detected[6]=true;sim.prompt('Filament in tool 6',['Choose the material:'],['Not now|_AUTOLOAD_DISMISS|secondary'],['PLA|_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA|primary'])`); await p.see('Choose the material'); await sleep(550); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('into tool 6', 20000); eq((await ran(p, '/_AUTOLOAD_LOAD/')), ['_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA'], 'as it was asked');
});
await test('211: after a new connection the plate counts when its record was read', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'cable_clip_4x.gcode'); await p.ready('Start print'); await p.js(`sim.up=false;sim.emit('close')`); await sleep(300); await p.js(`sim.db.plate={...sim.db.plate,clear:false,job:null}`); await holdBack(p, '/get_item.*"plate"/'); await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(900); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); eq(await p.js('dockside.s.plate.unread??false'), true, 'not read yet');
  await dead(p, 'Start print'); await dead(p, 'Start later'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(400); eq(await starts(p), [], 'nothing before it is read'); await p.js('letGo()'); await p.see('Is the plate clear?'); await dead(p, 'Start print'); eq(await p.js('dockside.s.plate.clear'), false, 'occupied, as the record says');
  // it can not be read at the last look: what was said here in this connection holds, nothing else does
  await p.js(`sim.db.plate={...sim.db.plate,clear:true};sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.synced&&dockside.s.plate.unread===undefined||dockside.s.plate.unread===false'); await openFile(p, 'cable_clip_4x.gcode'); await p.js(`window.fine=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{if(no&&m==='server.database.get_item'&&q.key==='plate')throw new Error('Timeout');return fine(m,q)}`);
  await p.tap('Start later'); await p.tap('1 h'); await p.see('Couldn’t check with the printer whether the plate is clear'); eq(await starts(p), [], 'not scheduled'); await p.tap('OK'); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(800); eq(await starts(p), [], 'not started');
});
await test('213: a list of the sensors that is too short is no answer, from the first one on', 'speed=4', async (p) => {
  await ear(p); await p.js(`window.fine=sim.answer.bind(sim);window.cut=true;sim.answer=async(m,q)=>{const r=await fine(m,q);if(cut&&r?.status?.indx_filament_sensors)r.status={...r.status,indx_filament_sensors:{...r.status.indx_filament_sensors,filament_detected:[true]}};return r};(()=>{const n=sim.notify.bind(sim);sim.notify=(m,a,...b)=>n(m,cut&&m==='notify_status_update'&&a.indx_filament_sensors?{...a,indx_filament_sensors:{...a.indx_filament_sensors,filament_detected:[true]}}:a,...b)})();sim.up=false;sim.emit('close');delete dockside.s.p.indx_filament_sensors;sim.start()`);
  await till(p, 'dockside.s.synced'); await sleep(600); await openFile(p, 'cable_clip_4x.gcode', 'No sensor reading for T1, T2'); await p.see('No reading from T1’s sensor'); await dead(p, 'Match tools'); await dead(p, 'Start print'); await p.look('sensor-short'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(500); eq(await starts(p), [], 'nothing is started');
  await p.js('cut=false'); await p.tap('Try again'); await p.see('Ready to print'); await p.tap('Start print'); await sleep(800); eq((await ran(p, '/SDCARD_PRINT_FILE/')).length, 1, 'with a whole one');
});
await test('214: a tool whose dock was never measured can not print', 'speed=4', async (p) => {
  await ear(p); await p.js('sim.o.indx_toolchanger.docks=sim.o.indx_toolchanger.docks.map((d,i)=>i===2?null:d);sim.publish()'); await openFile(p, 'cable_clip_4x.gcode', 'Dock not measured for T2'); await p.see('T2’s dock isn’t measured'); await dead(p, 'Start print'); await dead(p, 'Print anyway'); await dead(p, 'Start later'); await p.look('dock-unmeasured'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(500); eq(await starts(p), [], 'nothing is started');
  // another tool that has one can take its place, and it is not one to go on for another
  await p.js(`dockside.acts.maptool('2')`); await p.see('Dock not measured'); await p.tap('0 PLA'); await p.tap('Done'); await p.gone('Dock not measured'); await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await p.js(`dockside.acts.maptool('0')`); await sleep(200); await dead(p, 'Switch to T2'); await p.tap('Done');
  // it is found by the last look, too
  await p.js('sim.o.indx_toolchanger.docks=sim.o.indx_toolchanger.docks.map((d)=>d||[0,0]);sim.publish()'); await sleep(300); await openFile(p, 'cable_clip_4x.gcode'); await p.js(`window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);sim.o.indx_toolchanger.docks=sim.o.indx_toolchanger.docks.map((d,i)=>i===1?null:d)`); await p.tap('Start print'); await p.see('Dock not measured for T1'); eq(await starts(p), [], 'nothing is started');
  // one that says nothing of docks prints as before
  await p.js(`sim.notify=own;delete sim.o.indx_toolchanger.docks;delete dockside.s.p.indx_toolchanger.docks;sim.publish()`); await sleep(300); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start print'); await sleep(800); eq((await ran(p, '/SDCARD_PRINT_FILE/')).length, 1, 'a printer that does not tell');
});
await test('214: a printer that is not set up starts nothing', 'speed=4&scene=fresh', async (p) => { await ear(p); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.tap('Plate is clear').catch(() => {}); await p.see('Dock not measured for'); await dead(p, 'Start print'); await dead(p, 'Print anyway'); await dead(p, 'Start later'); await p.find('Measure docks'); });
await test('215: the offsets of a tool that goes on for another', 'speed=4', async (p) => {
  await ear(p); const stale = (on) => p.js(`sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===2?${on}:x);sim.publish()`), joined = async () => { await openFile(p, 'runout_test.gcode', 'T0 '); await p.js(`dockside.acts.maptool('0')`); await p.tap('Switch to T2'); await p.tap('Done'); await sleep(200); };
  // where the printer only warns, it is said, and counts
  await joined(); await p.see('Ready to print'); await stale(true); await p.see('then T2, check offsets'); await p.look('backup-offsets'); eq((await p.text()).includes('Ready to print'), false, 'not simply ready'); await p.js(`dockside.acts.maptool('0')`); await p.see('The offsets for T2 aren’t measured'); await p.tap('Done');
  // found by the last look: another look first
  await stale(false); await p.see('Ready to print'); await p.js(`window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===2)`); await p.tap('Start print'); await p.see('then T2, check offsets'); eq(await starts(p), [], 'nothing is started'); await p.js('sim.notify=own'); await p.tap('Start print').catch(() => p.tap('Print anyway')); await sleep(900); eq(await ran(p, '/M864 J|SDCARD_PRINT/'), ['M864 J A0 B2', 'SDCARD_PRINT_FILE FILENAME="runout_test.gcode"'], 'after another look');
});
await test('215: a printer that declines a tool without offsets', 'speed=4', async (p) => {
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='printer.objects.query'&&r.status?.configfile?.settings?.indx_nozzles)r.status.configfile.settings.indx_nozzles.stale_offsets='error';else if(m==='printer.objects.query'&&r.status?.configfile?.settings)r.status.configfile.settings.indx_nozzles={stale_offsets:'error'};return r};sim.up=false;sim.emit('close');sim.start()})()`); await till(p, `dockside.s.synced&&dockside.s.stalePolicy==='error'`);
  await openFile(p, 'runout_test.gcode', 'T0 '); await p.js(`dockside.acts.maptool('0')`); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('Ready to print'); await p.js(`sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===2);sim.publish()`); await p.see('T0 has too little filament'); await p.see('offsets aren’t measured'); await p.look('backup-declined'); await p.js(`dockside.acts.maptool('0')`); await sleep(200); await dead(p, 'Switch to T2');
});
await test('216: a delayed print is set by what the printer has now', 'speed=4', async (p) => {
  await ear(p); const mute = (js) => p.js(`window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);${js}`), again = async () => { await p.js('sim.notify=own;sim.publish();ran.length=0;dockside.s.errors=[]'); await sleep(300); };
  await openFile(p, 'cable_clip_4x.gcode'); await mute(`sim.o.filaments.loaded[1]='ASA';sim.o.indx_filament_sensors.filament_detected[1]=false`); await p.tap('Start later'); await p.tap('1 h'); await p.see('ASA loaded'); eq([await starts(p), await armed157(p)], [[], ''], 'other filament than was shown'); await p.look('later-changed');
  // at a time that is set
  await again(); await p.js(`sim.o.filaments.loaded[1]='PLA';sim.o.indx_filament_sensors.filament_detected[1]=true;sim.publish()`); await sleep(300); await openFile(p, 'cable_clip_4x.gcode'); await mute(`sim.o.indx_filament_sensors.filament_detected[2]=false`); await p.tap('Start later'); await p.tap('Set time'); await p.tap('Start at'); await p.see('The print settings changed'); eq([await starts(p), await armed157(p)], [[], ''], 'and at a set time');
  // it can not be asked
  await again(); await p.js(`sim.o.indx_filament_sensors.filament_detected[2]=true;sim.publish()`); await sleep(300); await openFile(p, 'cable_clip_4x.gcode'); await p.js(`window.fine=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{if(no&&m==='printer.objects.query'&&q.objects.filaments!==undefined)throw new Error('Timeout');return fine(m,q)}`); await p.tap('Start later'); await p.tap('1 h'); await p.see('Couldn’t check which filaments are loaded'); eq(await starts(p), [], 'nobody knows'); await p.tap('OK');
  await p.js('no=false'); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); eq(await armed157(p), 'cable_clip_4x.gcode', 'as it was looked at');
});
await test('217: a file for one tool that says only what it needs in all', 'speed=4', async (p) => {
  await p.js(`sim.edit('runout_test.gcode',{filament_weights:null,referenced_tools:[0]})`); await sleep(500); await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); eq(await p.js(`dockside.s.files.find(f=>f.path==='runout_test.gcode').meta.uses.map(u=>[u.tool,u.weight])`), [[0, 9.2]], 'all of it is for T0'); await p.look('weight-total');
  await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Done'); await p.see('Ready to print');
  // which of two tools gets what is not said: nothing is made up
  await p.js(`sim.edit('cable_clip_4x.gcode',{filament_weights:null,referenced_tools:[1,2],filament_weight_total:40})`); await sleep(500); await openFile(p, 'cable_clip_4x.gcode'); eq(await p.js(`dockside.s.files.find(f=>f.path==='cable_clip_4x.gcode').meta.uses.map(u=>!(u.weight>0))`), [true, true], 'two tools, no amounts');
});
await test('219: a print whose file was paused by itself is paused fully before the nozzle is picked up', 'speed=4&scene=print', async (p) => {
  await ear(p); const sent = () => ran(p, '/^(PAUSE|RESUME|M24)/'), lost = () => p.js(`(()=>{const tc=sim.o.indx_toolchanger;sim.hold(-1);sim.o.extruder.target=0;tc.notice='The head lost the nozzle of T1';sim.o.motion_report.live_velocity=0;sim.publish()})()`);
  await p.see('Printing'); await p.js(`sim.script('M25')`); await p.see('Paused'); await lost(); await p.see('hasn’t confirmed a full pause'); await p.look('fault-half-paused'); await allTags(p, 'half a pause'); await sleep(3500); await dead(p, 'Pick up'); eq(await sent(), [], 'nothing by itself');
  // the job that it was asked for is over meanwhile
  await p.js(`(()=>{const c=sim.answer.bind(sim);window.fine=c;sim.answer=async(m,q)=>{const r=await c(m,q);if(m==='printer.objects.query'&&q.objects.pause_resume)r.status.print_stats={...r.status.print_stats,state:'cancelled'};return r}})()`); await p.tap('Pause fully'); await p.see('The print status changed'); eq(await sent(), [], 'another state'); await p.js('sim.answer=fine'); await sleep(300);
  await p.tap('Pause fully'); await p.see(/Pick up T1|Pick up the nozzle|Pick up/); await till(p, 'sim.o.pause_resume.is_paused'); eq((await sent()).map((x) => x.replace(/ JOB=\d+$/, '')), ['PAUSE'], 'one pause'); await p.look('fault-paused');
});
await test('219: a printer that does not tell of a pause', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(`delete sim.o.pause_resume.is_paused;dockside.s.p.pause_resume={};sim.o.print_stats.state='paused';sim.hold(-1);sim.o.extruder.target=0;sim.o.indx_toolchanger.notice='The head lost the nozzle of T1';sim.publish()`); await p.see('isn’t reporting whether the print is fully paused'); await dead(p, 'Pause fully'); await p.look('fault-untold');
});
await test('220: a picture is shown with the camera that it came from', 'speed=4', async (p) => {
  await p.sim('camera'); await p.ready('Camera', 8000); await p.tap('Camera'); await till(p, `document.querySelector('img[data-cam]')?.naturalWidth>0`); await p.see(/Snapshot|Live/); const cams = (l) => p.js(`sim.cams=${JSON.stringify(l)};sim.notify('notify_webcams_changed',{})`), A = { name: 'Chamber', enabled: true, service: 'mjpegstreamer', snapshot_url: 'sim/camera.svg', stream_url: 'sim/camera.svg' }, B = { name: 'Overhead', enabled: true, service: 'mjpegstreamer', snapshot_url: '', stream_url: 'sim/camera.svg?other=1' }, src = () => p.js(`document.querySelector('img[data-cam]')?.getAttribute('src')??null`);
  await cams([B]); await p.see('No snapshot URL is configured'); eq(await src(), null, 'the picture of the one before is gone'); await sleep(2500); eq(await src(), null, 'and stays away'); await p.look('cam-replaced');
  // another place in the list is no other camera
  await cams([A]); await till(p, `document.querySelector('img[data-cam]')?.naturalWidth>0`); await cams([B, A]); await sleep(700); await p.see('Chamber'); eq([(await src())?.startsWith('sim/camera.svg?'), (await p.text()).includes('Overhead')], [true, false], 'the same one is shown on');
  // the same name with another address, whose picture never comes
  await cams([{ ...A, snapshot_url: 'http://10.255.255.1/snap' }]); await sleep(600); await p.see(/Connecting|isn’t responding/); eq(await p.js(`[...document.querySelectorAll('img[data-cam]')].some(i=>i.naturalWidth>0)`), false, 'not the old picture'); await cams([]); await sleep(600); eq(await src(), null, 'no camera, no picture');
});
await test('221: objects whose place the file does not tell are chosen by name', 'speed=4&scene=print', async (p) => {
  await ear(p); await p.see('4 objects'); await p.js(`(()=>{const e=sim.o.exclude_object;window.all=e.objects;sim.o.exclude_object={...e,objects:e.objects.map(({name})=>({name})),current_object:e.objects[0].name};sim.publish()})()`); await p.tap('4 objects'); await p.see('Position unknown for all objects'); await p.see('Printing now'); await p.look('objects-named'); eq(await p.js(`document.querySelectorAll('.olist button').length`), 4, 'each has a button');
  await p.js(`document.querySelectorAll('.olist button')[1].focus()`); await p.key('Enter'); await sleep(200); eq(await p.js('dockside.ui.object'), 'CABLE_CLIP_ID_0_COPY_1', 'by the keyboard'); await p.tap('Skip this object'); await p.see('Skipped'); eq((await ran(p, '/EXCLUDE_OBJECT/')).map((x) => x.replace(/ JOB=\d+$/, '')), ['EXCLUDE_OBJECT NAME="CABLE_CLIP_ID_0_COPY_1"'], 'by its name');
  // some with and some without
  await p.js(`(()=>{const e=sim.o.exclude_object;sim.o.exclude_object={...e,objects:all.map((o,i)=>i<2?o:{name:o.name})};sim.publish()})()`); await sleep(400); eq(await p.js(`[document.querySelectorAll('.obj').length,document.querySelectorAll('.olist button').length]`), [2, 2], 'drawn or listed'); await p.look('objects-mixed'); await p.js(`sim.o.exclude_object={...sim.o.exclude_object,objects:all};sim.publish()`); await sleep(400); eq(await p.js(`document.querySelectorAll('.olist').length`), 0, 'no list when all are drawn');
});
await test('222: a file that is opened anew has its tools as sliced, however it is opened', 'speed=4', async (p) => {
  await openFile(p, 'm600_test.gcode'); await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Done'); await sleep(150); eq(await p.js('dockside.ui.map.to[0]'), 2, 'chosen'); await p.tap('Home'); await p.tap('Files'); await p.press('m600_test, 9 min'); await sleep(200); await p.tap('Open'); await p.see('Start print'); eq([await p.js('dockside.ui.map?.to?.[0]??0'), (await p.text()).includes('Reset to sliced settings')], [0, false], 'not kept');
});
await test('223: FLEX and TPU are one material for a printer that has one preset for them', 'speed=4', async (p) => {
  await p.js(`sim.o.filaments.loaded[5]='FLEX';sim.publish();sim.edit('m600_test.gcode',{referenced_tools:[5],filament_type:'TPU',filament_weights:[0,0,0,0,0,2.4]})`); await sleep(600); await openFile(p, 'm600_test.gcode'); eq((await p.text()).includes('mismatch'), false, 'the same');
  // a printer that has another one for each
  await p.js(`sim.profiles.TPU=[220,45];dockside.acts.preheat()`); await sleep(600); await p.js(`dockside.set({sheet:null})`); await openFile(p, 'm600_test.gcode', 'Tool mismatches');
});
await test('224: a setting that the printer does not keep is said, and tried again', 'speed=4', async (p) => {
  await p.js(`window.fine=sim.answer.bind(sim);window.no=true;window.posts=[];sim.answer=async(m,q)=>{if(m==='server.database.post_item'&&/^prefs/.test(q.key)){posts.push(q.value);if(no)throw new Error('Database locked')}return fine(m,q)}`); await p.tap('Settings'); await p.js(`dockside.acts.ph24('false')`); await p.see('Changes aren’t saved on the printer yet'); await p.look('settings-unsaved'); eq(await p.js('sim.db.prefs?.h24??null'), null, 'not kept');
  await till(p, 'posts.length>1', 12000); await p.js(`dockside.acts.ph24('true')`); await sleep(200); await p.js(`dockside.acts.ph24('false')`); await p.js('no=false;posts.length=0'); await p.tap('Save again'); await p.gone('Changes aren’t saved'); eq([await p.js('sim.db.prefs.h24'), await p.js('posts')], [false, [false]], 'the last choice, once'); await p.reload(); await p.see('Ready'); await sleep(500);
  // an older one that takes long can not come after a newer one
  await p.js(`(()=>{const a=sim.answer.bind(sim);window.log=[];sim.answer=async(m,q)=>{if(m==='server.database.post_item'&&q.key==='prefs.sleep'){const v=q.value;await new Promise(f=>setTimeout(f,v===30?900:20));log.push(v)}return a(m,q)}})()`); await p.js(`dockside.acts.psleep(30)`); await sleep(100); await p.js(`dockside.acts.psleep(60)`); await sleep(1800); eq(await p.js('[log.at(-1),sim.db.prefs.sleep]'), [60, 60], 'the newer one is last');
});
const inside225 = (p) => p.js(`(()=>{const b=document.querySelector('.dlg .body'),r=b.getBoundingClientRect();return [b.scrollHeight<=b.clientHeight+1,[...b.querySelectorAll('button')].every(x=>{const q=x.getBoundingClientRect();return q.top>=r.top-1&&q.bottom<=r.bottom+1&&q.height>=64})]})()`);
await test('225: the page of one tool shows its last row of buttons', 'speed=4', async (p) => {
  await openFile(p, 'cable_clip_petg.gcode', 'Tool mismatches'); await p.tap('Match tools'); await p.js(`dockside.acts.maptool('1')`); await p.see('Unload'); await sleep(200); eq(await inside225(p), [true, true], 'eight tools'); await p.look('map-sheet-row');
  await p.js(`sim.db.tool_spools||={};sim.keepSpool(3,{name:'A Very Long Name Of A Filament In A Color',color:'#336699',type:'PETG'});sim.publish()`); await sleep(500); eq(await inside225(p), [true, true], 'a long name, no weight');
});
await test('225: ... and with four tools', 'speed=4&tools=4', async (p) => { await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.js(`dockside.acts.maptool('1')`); await p.see('Unload'); await sleep(200); eq(await inside225(p), [true, true], 'four tools'); });
await test('226: a tool without filament at its sensor can be exchanged for one that has some', 'speed=4', async (p) => {
  const seen = (n, on) => p.js(`sim.o.indx_filament_sensors.filament_detected[${n}]=${on};sim.publish()`); await seen(0, false); await openFile(p, 'm600_test.gcode', 'No filament at the sensor of T0'); await p.js(`dockside.acts.maptool('0')`); await p.see('No filament at sensor'); await p.see('its sensor sees no filament'); await p.look('map-empty-inlet'); await p.tap('Done');
  await p.tap('Match tools'); await p.see('Ready to print'); const to = await p.js('dockside.ui.map.to[0]'); eq([1, 2].includes(to), true, `a PLA that is there: T${to}`);
  // none that is better: it is not offered
  await p.tap('Reset to sliced settings'); await seen(1, false); await seen(2, false); await p.see('No filament at the sensor of T0'); await sleep(200); await dead(p, 'Match tools');
});
await test('227: a tool that waits to go on for another says so on the page of the print', 'speed=4&scene=print', async (p) => {
  const cell = (n) => p.js(`[...document.querySelectorAll('.cell')][${n}].innerText.replace(/\\s+/g,' ').trim()`), joins = (j) => p.js(`sim.o.indx_tool_mapping={...sim.o.indx_tool_mapping,joins:${JSON.stringify(j)}};sim.publish()`);
  await p.see('Printing'); await joins([[1, 2], [4, 6]]); await p.see('Backup T1'); eq([await cell(2), await cell(6), await cell(3)], ['2 PLA Backup T1', '6 Empty Backup T4', '3 PETG'], 'two of them'); await p.look('print-backups'); await p.tap('2 PLA'); await p.see('Backup for T1'); await p.see('Ready'); await p.look('tool-backup'); await p.js('dockside.set({sheet:null})'); await p.js(`dockside.acts.tool(4)`); await p.see('Switch to T6. Check T6: no filament at its inlet'); await p.js('dockside.set({sheet:null})');
  // the tool that prints is no backup any more, and none are left when they are taken back
  await p.js('sim.hold(2);sim.publish()'); await sleep(400); eq(await cell(2), '2 PLA', 'it prints'); await joins([]); await p.gone('Backup T'); await joins([[1, 2]]); await still(p); await told(p, `delete s.p.indx_tool_mapping`); eq(await cell(2), '2 PLA', 'a printer without them');
});
const samples = (p, js) => p.js(`import('./screens/heat.js').then(({trail})=>{trail.length=0;const now=Date.now(),put=(ago,x)=>trail.push({t:now-ago*1000,...x});${js};dockside.acts.readings('heat')})`);
await test('228: how the temperatures went over the last minutes', 'speed=4', async (p) => {
  const row = (k) => p.js(`[...document.querySelectorAll('.hrow')][${k}].firstChild.innerText.replace(/\\s+/g,' ').trim()`), said = (k) => p.js(`[...document.querySelectorAll('.hrow')][${k}].querySelector('.hchart')?.getAttribute('aria-label')??null`);
  await ear(p); await p.tap('Care'); await p.tap('Readings'); await p.tap('Temperatures'); await p.see('Chamber'); await p.see('Collecting readings'); await p.look('heat-new'); await till(p, `import('./screens/heat.js').then(({trail})=>trail.length>1)`, 12000);
  await p.js('sim.o.extruder.target=230;sim.o.heater_bed.target=85;sim.publish()'); await sleep(200);   // (what they went is told of the targets that there are now)
  await samples(p, `for(let a=300;a>0;a-=3)put(a,a===150?{gap:true}:{n:a>200?0:3,nozzle:[230-a*.5,230],bed:[60,85],chamber:[40-(300-a)*.1,null]})`); await p.see('Rising: '); await p.look('heat'); eq([/Rising: 1[3-5]° in \d+ s/.test(await row(0)), /Steady, 25° below target/.test(await row(1)), /Falling: 3° in \d+ s/.test(await row(2))], [true, true, true], `${await row(0)} | ${await row(1)} | ${await row(2)}`);
  eq([/Tool changes: T3\./.test(await said(0)), await p.js(`document.querySelectorAll('.hrow')[0].querySelector('.ln').getAttribute('d').split('M').length-1`), await p.js(`document.querySelectorAll('.hrow')[1].querySelector('.ln').getAttribute('d').split('M').length-1`)], [true, 3, 2], 'a tool change and a gap: the line is not drawn over them');
  await p.js('sim.o.heater_bed.target=0;sim.publish()'); await sleep(200); await samples(p, `for(let a=60;a>0;a-=3)put(a,{n:3,nozzle:[230,230],bed:[41,0],chamber:null})`); await p.see('Steady at target'); 
  await p.sim('offline'); await p.see('Not updating'); await p.look('heat-lost'); await p.see('Live', 20000); await sleep(400); eq(await p.js(`import('./screens/heat.js').then(({trail})=>trail.filter(x=>x.gap).length)`), 1, 'one gap'); eq(await ran(p, '/./'), [], 'nothing is sent for it');
  // the bound, and the way from the home page
  await p.js(`import('./screens/heat.js').then(({trail})=>{for(let i=0;i<900;i++)trail.unshift({t:Date.now()-700000-i*3000,gap:true})})`); await till(p, `import('./screens/heat.js').then(({trail})=>trail.length<=203)`, 8000);
  await still(p); await told(p, `delete s.p['temperature_sensor chamber']`); eq([await row(2), await said(2)], ['Chamber -- Not reported by this printer', null], 'no sensor in the chamber');
});
await test('228: from the page of a print, and on a phone', 'speed=4&scene=print&page&narrow', async (p) => { await p.see('Printing'); await p.tap('Chamber'); await p.see('Printer readings'); await p.see('Nozzle T1'); await p.tap('Back'); await p.see('Time left'); await p.size(390, 844); await sleep(400); await samples(p, `for(let a=300;a>0;a-=3)put(a,{n:1,nozzle:[215,215],bed:[60,60],chamber:[33,null]})`); await p.see('Steady at target'); await fine(p, 'heat'); });
// The same causes as in 202 to 228, found in other places
const quiet = (p, js) => p.js(`window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);${js}`), loud = async (p) => { await p.js('sim.notify=own;sim.publish()'); await sleep(300); };
// (a print of somebody else begins in the moment in which this script arrives)
const beaten = (p, re) => p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&${re}.test(t)){on=false;sim.scenarios.print()}return c(t)}})()`);
await test('again: a finished unload or cleaning does not ask for hands in a print that has begun', 'speed=4', async (p) => {
  await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await p.see('Tool 1 is unloaded'); await p.look('unload-over'); await p.sim('print'); await p.see('A print has started. Keep your hands out of the printer'); await p.see('Printing'); eq(await p.js('dockside.ui.flow'), null, 'its page is closed');
});
await test('again: what a failed step says is kept when a print begins', 'speed=4', async (p) => {
  await p.js(`sim.UNLOAD_FILAMENT=async()=>{throw new Error('Extrude below minimum temp')}`); await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await till(p, `dockside.ui.flow?.state==='failed'`); await p.js('dockside.s.errors=[]'); await p.sim('print'); await p.see('A print has started since. Keep your hands out'); await p.see('Extrude below minimum temp');
});
const setupLeft = (p, js) => p.js(`sim.o.save_variables.variables={...sim.o.save_variables.variables,${js}};sim.publish()`);
await test('again: no tool is fetched while the screws of the docks are tight', 'speed=4', async (p) => {
  await ear(p); await setupLeft(p, `calibrate_screws:1,calibrate_next:'heaters'`); await sleep(300); const none = async (what) => { await sleep(300); eq(await p.js(`ran.filter(l=>/SCREEN_PICK|SCREEN_PARK|LOAD_FIL|UNLOAD|CHANGE_FIL|PURGE|COLD_PULL|SDCARD|PRINT_AFTER|M140|CLEAN|INDX_/.test(l))`), [], what); };
  await openFile(p, 'cable_clip_4x.gcode', 'Dock screws are tight'); await dead(p, 'Start print'); await dead(p, 'Print anyway'); await dead(p, 'Start later'); await p.find('Resume setup'); await p.look('screws-tight'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await none('no print');
  await p.js(`dockside.acts.pickup(1)`); await p.see('The dock screws are still tight'); await p.js(`dockside.acts.park()`); await none('no tool'); await p.js(`dockside.acts.go('home');dockside.acts.tool(1)`); await p.tap('Unload'); await p.tap('Unload tool 1'); await none('no unload'); await p.js(`dockside.set({picker:null,sheet:null})`);
  await p.js(`dockside.acts.preheat()`); await p.ready('Heat bed and T3').then(() => p.tap('Heat bed and T3')); await sleep(400);
  // homing, and what is at the bed alone, goes on
  await p.js(`ran.length=0;dockside.set({sheet:null});dockside.acts.home()`); await sleep(400); eq(await ran(p, '/SCREEN_HOME/'), ['SCREEN_HOME'], 'homing');
  // with an empty head it would fetch one
  await p.js(`sim.hold(-1);sim.publish()`); await sleep(400); await p.js(`ran.length=0;dockside.acts.home()`); await sleep(400); eq(await ran(p, '/SCREEN_HOME/'), [], 'not with an empty head'); await p.js(`sim.hold(3);sim.publish()`); await sleep(300);
  // and when it is done, all of it
  await setupLeft(p, 'calibrate_screws:0'); await sleep(400); await openFile(p, 'cable_clip_4x.gcode'); await p.find('Start print');
});
await test('again: nothing moves while the printhead may be in a dock', 'speed=4&port=before', async (p) => {
  await ear(p); await setupLeft(p, 'calibrate_aside:1'); await sleep(300); for (const a of ['home()', 'park()', 'pickup(2)', `jog('X 10')`]) await p.js(`dockside.acts.${a}`); await p.see('The printhead may be in a dock'); await sleep(300); eq(await ran(p, '/./'), [], 'nothing is sent'); await openFile(p, 'cable_clip_4x.gcode', 'Printhead may be in a dock');
  await p.js(`sim.o.toolhead.homed_axes='xy';sim.publish()`); await sleep(2000); await openFile(p, 'cable_clip_4x.gcode'); await p.js('dockside.acts.pickup(2)'); await sleep(400); eq((await ran(p, '/SCREEN_PICK/')).length, 1, 'homed since: it can not be there');
});
await test('again: the pages of a calibration ask for no hands in a print', 'speed=4', async (p) => {
  await cal(p, '3 Docks'); await p.see('Tighten the silver screw'); await p.js('sim.hostJob(true);sim.publish()'); await p.see('Keep your hands out of the printer'); eq((await p.text()).includes('silver screw'), false, 'no screws'); await p.look('cal-print'); await p.js('sim.hostJob(false);sim.publish()'); await p.see('Tighten the silver screw');
  await p.js(`dockside.set({cal:{...dockside.ui.cal,state:'result',results:{1:true}}})`); await sleep(200); await p.js('sim.hostJob(true);sim.publish()'); await p.see('What’s left to do is shown here after the print ends'); eq(/[Tt]ighten|[Ll]oosen/.test(await p.text()), false, 'nothing to do by hand');
});
await test('again: after a dock is given up, the printhead is moved away by hand first', 'speed=4', async (p) => {
  await ear(p); await cal(p, '3 Docks'); await p.tap('2'); await p.tap('Measure dock 2'); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await sleep(200); await p.js('dockside.acts.dockabort()'); await p.see(/Move the printhead away from dock\s2/); await p.see('to the middle of the bed'); await p.look('dock-aside'); await sleep(400); await p.see(/Move the printhead away from dock\s2/); eq(await ran(p, '/SCREEN_HOME/').then((l) => l.length), 1, 'no other home yet'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away');
  // one that was found too far off has been homed: nothing is to be done by hand
  await p.js('sim.nudge=true'); await p.ready('Measure dock 2'); await p.tap('Measure dock 2'); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await p.ready('Measure dock'); await p.js(`dockside.acts.dockin('2')`); await p.see('more than 1.0 mm from where it should be', 20000); await p.find('Retry dock 2'); eq((await p.text()).includes('Move the printhead away'), false, 'it has been homed');
});
await test('again: the plate is not for hands while the printer still moves', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(`(()=>{const c=sim.CANCEL_PRINT.bind(sim);sim.CANCEL_PRINT=async()=>{await c();await sim.wait(8)}})()`); await p.tap('Cancel print'); await p.tap('Cancel print'); await p.see('The printer is still moving'); eq((await p.text()).includes('Remove the print from the plate'), false, 'not yet'); await dead(p, 'Plate is clear'); await p.look('plate-moving'); await p.see('Remove the print from the plate'); await p.find('Plate is clear');
  await p.js(`sim.o.idle_timeout.state='Printing';sim.publish()`); await p.see('The printer is still moving'); await p.js('dockside.acts.plateok()'); await sleep(300); eq(await p.js('dockside.s.plate.clear'), false, 'whoever says it');
});
await test('again: a sensor board that has stopped answering says nothing of the filament', 'speed=4', async (p) => {
  await p.js(`sim.o.indx_filament_sensors.state='no_answer';sim.publish()`); await openFile(p, 'cable_clip_4x.gcode', 'No sensor reading for'); await dead(p, 'Start print'); await dead(p, 'Print anyway'); await p.js(`sim.o.indx_filament_sensors.state='ok';sim.publish()`); await p.find('Start print').catch(() => p.ready('Start print'));
  await p.js(`(()=>{const f=sim.sensorStates.bind(sim);sim.sensorStates=()=>{f();sim.o.indx_filament_sensors.sensors=sim.o.indx_filament_sensors.sensors.map((x,i)=>i===1?'unknown':x)};sim.publish()})()`); await p.see('No sensor reading for T1');
});
await test('again: a printer that refuses tools without offsets prints with none', 'speed=4', async (p) => {
  await ear(p); await p.js(`dockside.s.stalePolicy='error';sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===1);sim.publish()`); await sleep(300); await openFile(p, 'cable_clip_4x.gcode', 'Offsets not measured for T1'); await dead(p, 'Start print'); await dead(p, 'Print anyway'); await dead(p, 'Start later'); await p.look('offsets-unmeasured'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(400); eq(await starts(p), [], 'nothing is started');
  await p.js(`sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map(()=>true);sim.publish()`); await p.ready('Measure offsets'); await p.tap('Measure offsets'); await p.see('Tool offsets'); await p.js(`dockside.s.stalePolicy='warn';dockside.set({})`); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.find('Start print').catch(() => p.find('Print anyway'));
});
await test('again: a scheduled print whose tools have changed is said, and does not start by itself', 'speed=4', async (p) => {
  await sched157(p); const due = (ms) => p.js(LATER(3600 - ms / 1000)), asa = (on) => p.js(`sim.o.filaments.loaded[1]=${on ? `'ASA'` : `'PLA'`};sim.publish()`); await p.js(`dockside.acts.go('home')`); await p.see('is scheduled for'); await asa(true); await p.see('scheduled, but T1: ASA loaded'); await p.look('late-tools'); await sleep(6000); eq(await armed157(p), 'cable_clip_4x.gcode', 'an hour before: it can be put right'); await asa(false); await p.gone('scheduled, but');
  // shortly before: not for a moment only
  await due(60000); await asa(true); await sleep(1500); await asa(false); await sleep(6000); eq(await armed157(p), 'cable_clip_4x.gcode', 'a moment does not count'); await asa(true); await p.see('no longer matches the tools (T1: ASA loaded), so the scheduled print was canceled', 15000); eq(await armed157(p), '', 'canceled');
});
await test('again: too little filament does not cancel a scheduled print, and a deleted file does', 'speed=4&fdb=on', async (p) => {
  await sched157(p); await p.js(LATER(3540)); await p.js(`dockside.acts.go('home')`); await p.js(`dockside.acts.go('files')`); await p.js(`dockside.acts.del('cable_clip_4x.gcode')`); await p.see('that print won’t start without it'); await p.look('delete-scheduled'); await p.tap('Delete'); await p.see('was deleted after it was scheduled, so the scheduled print was canceled', 15000); eq(await armed157(p), '', 'canceled');
});
await test('again: what is noted as seen for a scheduled print is said when it is set', 'speed=4', async (p) => {
  await p.js(`sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===2);sim.publish()`); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.tap('Start later'); await p.see('T2: offsets not measured'); await p.see('this one is dropped'); await p.look('later-offsets'); await p.tap('1 h'); await p.see('is scheduled'); eq(await p.js('dockside.s.plate.due.seen'), ['T2: offsets not measured'], 'seen');
});
await test('again: a backup with a lesser nozzle is said', 'speed=4', async (p) => {
  await p.js(`sim.o.indx_nozzles.nozzles[2]={...sim.o.indx_nozzles.nozzles[2],high_flow:false};sim.publish()`); await openFile(p, 'runout_test.gcode', 'T0 '); await p.js(`dockside.acts.maptool('0')`); await p.tap('Switch to T2'); await p.see('The nozzle in T2 isn’t high-flow'); await p.look('backup-nozzle'); await p.tap('Done'); await p.see('then T2, check nozzle');
});
await test('again: a pause that no print has can be ended', 'speed=4', async (p) => {
  await ear(p); await p.js(`sim.o.pause_resume.is_paused=true;sim.publish()`); await p.see('Paused without a print'); await p.tap('End pause'); await p.see('nothing is printing'); await p.look('loose-pause'); await p.tap('End pause'); await p.see('Ready'); eq([await ran(p, '/PAUSE/'), await p.js('sim.o.pause_resume.is_paused')], [['CLEAR_PAUSE'], false], 'ended');
  // the pause of a print has no such button, and one that has become a print's is not ended
  await p.js(`sim.o.pause_resume.is_paused=true;sim.publish()`); await p.ready('End pause'); await p.tap('End pause'); await p.js('sim.hostJob(true);sim.publish()'); await sleep(400); await p.js(`dockside.acts.yes()`); await sleep(300); eq((await ran(p, '/PAUSE/')).length, 1, 'not of a print'); eq((await p.text()).includes('End pause'), false, 'no button');
});
await test('again: which materials the printer loads', 'speed=4', async (p) => {
  eq(await p.js(`import('./ui.js').then(({loadable})=>['PLA','PETG-CF','TPU-95A','TPU','PLA+','PCTG','PPS','PAHT','NYLON 6','Wood'].map(x=>loadable(x)))`), [true, true, true, true, true, false, false, false, true, false], 'by the rule of the printer');
  eq(await p.js(`(async()=>{await dockside.acts.preheat();await new Promise(r=>setTimeout(r,600));const {profileOf}=await import('./ui.js');return ['TPU-95A','PETG-CF','Wood'].map(x=>profileOf(x)?.from??null)})()`), ['FLEX', 'PETG', null], 'and whose temperatures');
});
await test('again: a tool that has taken over is no backup any more', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(`sim.o.indx_tool_mapping={...sim.o.indx_tool_mapping,joins:[[1,0]],enabled:true};sim.publish()`); await p.see('Backup T1'); await p.js(`sim.o.indx_tool_mapping={...sim.o.indx_tool_mapping,gcode_to_tool:sim.o.indx_tool_mapping.gcode_to_tool.map((x)=>x===1?0:x===0?-1:x)};sim.publish()`); await p.gone('Backup T1');
});
await test('again: a file that was sent again is not the one that was printed', 'speed=4', async (p) => {
  await p.js(`dockside.acts.go('files')`); await p.tap('History'); await sleep(300); const row = () => p.text(); const name = await p.js(`sim.jobs.find(j=>dockside.s.files.some(f=>f.path===j.filename)).filename`); eq((await row()).includes('replaced since'), false, 'the same'); await p.js(`sim.resend(${JSON.stringify(name)})`); await p.see('file replaced since'); await p.look('printed-replaced');
});
// --- what is sent, and when
await test('again: a start that comes too late changes no tools of the print that runs', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'm600_test.gcode'); await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Done'); await sleep(200); await beaten(p, '/SDCARD_PRINT_FILE/'); await p.tap('Start print'); await p.see('do this while a print is running'); await sleep(400); eq([await p.js('sim.o.indx_tool_mapping.enabled'), await ran(p, '/M86|SDCARD/')], [false, []], 'as they were');
});
await test('again: closing, switching the motors off and heating do not reach a print that has just begun', 'speed=4', async (p) => {
  await ear(p); const over = async () => { await p.js(`sim.job=null;Object.assign(sim.o.print_stats,{state:'standby',filename:''});sim.o.toolhead.homed_axes='xyz';sim.publish()`); await sleep(400); await p.js(`ran.length=0;dockside.s.errors=[]`); };
  for (const [re, js, what] of [['/SDCARD_RESET/', 'closejob()', 'Close'], ['/M84/', 'motors()', 'the motors']]) { await over(); await beaten(p, re); await p.js(`dockside.acts.${js}`); await p.see('do this while a print is running'); eq(await ran(p, re), [], what); }
  await over(); await beaten(p, '/M140/'); await p.js(`dockside.acts.heat('bed')`); await p.see('Heat'); await p.js(`dockside.ui.sheet.value=60;dockside.acts.hgo()`); await p.see('do this while a print is running'); eq(await ran(p, '/M140/'), [], 'the bed');
  // what turns heat off asks first
  await over(); await p.js(`sim.o.heater_bed.target=60;sim.publish()`); await sleep(300); await quiet(p, 'sim.scenarios.print()'); await p.js('dockside.acts.cooldown()'); await p.see('Print in progress'); eq(await ran(p, '/TURN_OFF/'), [], 'the heaters'); await loud(p); await over(); await p.js('dockside.acts.cooldown()'); await sleep(400); eq(await ran(p, '/TURN_OFF/'), ['TURN_OFF_HEATERS'], 'at rest');
  // (nobody knows: the printer looks itself)
  await p.js(`(()=>{const c=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='printer.objects.query')throw new Error('Timeout');return c(m,q)}})();ran.length=0;dockside.acts.cooldown()`); await sleep(600); eq(await ran(p, '/TURN_OFF|_SCREEN_CHECK/'), ['_SCREEN_CHECK', 'TURN_OFF_HEATERS'], 'off, as nothing prints'); await p.js('ran.length=0'); await quiet(p, 'sim.scenarios.print()'); await p.js('dockside.acts.cooldown()'); await p.see('do this while a print is running'); eq(await ran(p, '/TURN_OFF/'), [], 'and not in a print');
});
await test('again: an old port without its own check gets the same commands as before', 'speed=4', async (p) => {
  await ear(p); await p.js(`dockside.s.cmds.delete('_SCREEN_CHECK');dockside.acts.motors()`); await sleep(300); eq(await ran(p, '/./'), ['M84'], 'no check');
});
await test('again: a delayed print that is refused changes nobody’s tools', 'speed=4', async (p) => {
  await ear(p); await sched157(p); await p.js(`sim._PRINT_AFTER_START()`); await p.see('Is the plate clear?'); await p.js(`delete sim.o.indx_tool_mapping.kept;delete dockside.s.p.indx_tool_mapping.kept;sim.o.indx_tool_mapping.enabled=true;sim.publish();sim.o['gcode_macro PRINT_AFTER'].id+=5`); await sleep(300); await p.js('ran.length=0'); await p.tap('Start print'); await sleep(600); eq([await ran(p, '/M86/'), await p.js('sim.o.indx_tool_mapping.enabled')], [[], true], 'nothing before the answer is taken');
});
await test('again: a dock that was tapped is no answer to the next question', 'speed=4', async (p) => {
  await p.sim('unknown'); await p.see('Dock 1').catch(() => {}); await p.js(`dockside.acts.guess('1')`); await sleep(200); eq(await p.js('dockside.ui.guess'), 1, 'chosen'); await p.js(`sim.o.indx_toolchanger.state='ready';sim.hold(3);sim.publish()`); await p.see('Ready'); await p.sim('unknown'); await sleep(600); eq(await p.js('dockside.ui.guess'), null, 'asked anew');
});
await test('again: the map sends no distance while the printhead is on its way', 'speed=1', async (p) => {
  await ear(p); await p.js(`sim.o.toolhead.homed_axes='xyz';sim.publish();dockside.acts.go('control')`); await sleep(300); await p.js(`sim.o.idle_timeout.state='Printing';sim.publish()`); await sleep(300); await p.js(`dockside.acts.sendto('',{x:50,y:50})`); await p.see('The printer is still moving'); eq(await ran(p, '/SCREEN_MOVE|G1/'), [], 'nothing');
});
await test('again: a tap counts for the button that the finger came down on', 'speed=4', async (p) => {
  // the light is off, and somebody else turns it on under the finger
  await ear(p); await p.see('Ready'); const at = JSON.parse(await p.js(`(()=>{const r=document.querySelector('[data-act="light"]').getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()`)); await Promise.all([p.touch(...at, 420), sleep(120).then(() => p.js(`sim.o['led chamber_light'].color_data=[[0,0,0,.5]];sim.publish()`))]); await p.see('This has just changed. Check it, then tap again.'); eq(await ran(p, '/SET_LED/'), [], 'it stays on'); await p.touch(...at); await sleep(300); eq(await ran(p, '/SET_LED/'), ['SET_LED LED=chamber_light WHITE=0'], 'and off, when that is what is meant');
  // STOP is what it is
  await p.tap('Files'); await p.see('on printer');
});
await test('again: the light and the switches do what they said when they were tapped', 'speed=4', async (p) => {
  await ear(p); await p.js(`dockside.acts.light('1')`); await sleep(200); await p.js(`dockside.acts.light('1')`); await sleep(300); eq(await ran(p, '/SET_LED/'), Array(2).fill('SET_LED LED=chamber_light WHITE=0.5'), 'on, twice'); await p.js(`ran.length=0;dockside.acts.pauto('1');dockside.acts.pauto('1')`); await sleep(300); eq(await ran(p, '/AUTOLOAD/').then((l) => [...new Set(l)]), ['AUTOLOAD ENABLE=1'], 'autoload');
});
await test('again: “Plate is clear” says which waiting print it sets again', 'speed=4', async (p) => {
  await sched157(p); await p.js(`dockside.acts.go('home');dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, 'dockside.s.plate.wait', 9000); await p.js(`dockside.s.plate.wait.at=Date.now()+3600000`); await openFile(p, 'm600_test.gcode', 'Plate is clear'); await p.see('Schedules cable_clip_4x again'); await p.look('plate-other');
});
await test('again: the results that are saved are the ones that were read', 'speed=4', async (p) => {
  await ear(p); const pend = (o) => p.js(`sim.o.configfile={...sim.o.configfile,save_config_pending:true,save_config_pending_items:${JSON.stringify(o)}};sim.publish()`); await pend({ corexy_home_refine: { calibrated_origin: '1,2' } }); await sleep(300); await p.js('dockside.acts.calsave()'); await p.see('Save the results?'); await pend({ corexy_home_refine: { calibrated_origin: '1,2' }, bed_mesh: { points: '1' } }); await p.js('dockside.acts.yes()'); await p.see('The unsaved results changed'); await p.see('Save the results?'); eq(await ran(p, '/SAVE_CONFIG/'), [], 'not yet');
});
await test('again: a tool is not noted as empty when something came in meanwhile', 'speed=4', async (p) => {
  await ear(p); await p.js(`sim.o.indx_filament_sensors.filament_detected[1]=false;sim.publish()`); await sleep(300); await p.js(`dockside.acts.forget('1')`); await p.see('Mark'); await p.js(`sim.o.indx_filament_sensors.filament_detected[1]=true;sim.publish()`); await sleep(400); await p.js('dockside.acts.yes()'); await sleep(300); eq(await ran(p, '/CLEAR_FIL|SET_FIL/'), [], 'the sensor sees some');
});
// --- an answer that does not come, or is not whole, is no "all is well"
const cutOff = (p, ms = 400) => p.js(`sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),${ms})`), again = async (p) => { await till(p, `dockside.s.link==='up'&&dockside.s.synced`, 15000); await sleep(700); };
const refuse = (p, re) => p.js(`(()=>{const a=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{if(no&&${re}.test(m+' '+JSON.stringify(q||{})))throw new Error('Timeout');return a(m,q)}})()`);
await test('again: a restart is only sent to a printer that has stopped', 'speed=4', async (p) => {
  await spy(p); await p.js('dockside.acts.restart()'); await sleep(200); eq(await calls(p, '/restart/'), [], 'it is ready'); await p.sim('shutdown'); await p.see('Printer shut down');
  // with the connection gone nobody knows any more that nothing prints
  await p.js(`sim.up=false;sim.emit('close')`); await p.see('Printer connection lost'); eq(await p.js(`import('./store.js').then((m)=>m.jobNow()).then((r)=>r.runs)`), null, 'not "none runs"'); await p.js('sim.start()'); await p.see('Printer shut down'); await p.tap('Restart firmware'); await p.see('Ready', 20000); eq(await calls(p, '/restart/'), ['printer.firmware_restart'], 'once');
});
await test('again: a question from before a restart is not asked again', 'speed=4', async (p) => {
  await p.js(`sim.o.filaments.loaded[6]='---';sim.scenarios.push()`); await p.see('Filament in tool 6'); await p.js('sim.restart()'); await p.see('Ready', 20000); await sleep(600); eq((await p.text()).includes('Filament in tool 6'), false, 'after the restart'); await cutOff(p); await again(p); eq(await p.js('!!dockside.s.prompt'), false, 'nor after another connection');
  // one that is still open is
  await p.js(`sim.scenarios.push()`); await p.see('Filament in tool 6'); await cutOff(p); await again(p); await p.see('Filament in tool 6');
});
await test('again: spools that could not be read anew are said to be old ones', 'speed=4&fdb=on', async (p) => {
  await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Filament DB'); await p.see('5 active spools'); await refuse(p, '/inventory/'); await cutOff(p); await again(p); await p.js(`dockside.acts.go('settings')`); await p.see('5 spools last read'); await p.tap('Filaments'); await p.tap('Filament DB'); await p.see('Couldn’t read the spools from Filament DB'); await p.see('Showing the 5 spools last retrieved'); await p.look('fdb-unread'); eq(await p.js(`import('./ui.js').then((m)=>[m.fdbNow(),dockside.s.fdb.items.length])`), [false, 4], 'not of now'); await p.js('no=false'); await p.see('5 active spools', 15000);
  await p.js(`(()=>{const f=sim.fdbStatus.bind(sim);sim.fdbStatus=()=>({...f(),stale:true});sim.fdbTell()})()`); await p.see('Filament DB isn’t up to date');
});
await test('again: a status without all of its parts is asked for again', 'speed=4', async (p) => {
  await p.js(`(()=>{const a=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{const r=await a(m,q);if(no&&m==='printer.objects.subscribe'){const {indx_filament_sensors,...status}=r.status;return{...r,status}}return r}})()`); await cutOff(p); await p.see('Checking printer status'); await p.see('didn’t report all of its status (indx_filament_sensors)', 15000); await p.look('status-part'); await p.js('no=false'); await p.see('Ready', 20000);
});
await test('again: a delayed print whose cancellation was cut off waits for the plate', 'speed=4', async (p) => {
  await sched157(p); await p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&/PRINT_AFTER CANCEL/.test(t)){on=false;return c(t).then(()=>{sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),500);throw new Error('Connection lost')})}return c(t)}})();dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await sleep(800); await again(p); await till(p, 'dockside.s.plate.wait?.file', 9000); eq([await p.js('dockside.s.plate.wait.file'), await armed157(p)], ['cable_clip_4x.gcode', ''], 'it waits'); await p.js(`dockside.acts.go('home')`); await p.see('cable_clip_4x'); await p.tap('Plate is clear'); await till(p, `sim.o['gcode_macro PRINT_AFTER'].file`); eq(await armed157(p), 'cable_clip_4x.gcode', 'and is set again');
});
await test('again: a setting that was not read changes nothing at the printer', 'speed=4', async (p) => {
  await p.js(`sim.db.prefs={...sim.db.prefs,autoload:false}`); await cutOff(p); await again(p); await till(p, `!sim.o['gcode_macro AUTOLOAD'].enabled`); await p.js(`sim.o['gcode_macro AUTOLOAD'].enabled=true;sim.publish()`); await ear(p); await refuse(p, '/get_item.*prefs/'); await cutOff(p); await again(p); await sleep(600); eq([await ran(p, '/AUTOLOAD/'), await p.js(`sim.o['gcode_macro AUTOLOAD'].enabled`)], [[], true], 'as it is');
});
await test('again: a printer that says nothing of a calibration has no result of it', 'speed=4', async (p) => {
  await p.tap('Care'); await p.tap('Calibration'); await p.see('All measured'); await still(p); await told(p, `s.p.indx_toolchanger={...s.p.indx_toolchanger,docks:undefined};s.p.corexy_home_refine={};s.p.indx_nozzles={...s.p.indx_nozzles,stale_offsets:undefined}`); const t = await p.text(); eq([t.includes('All measured'), t.includes('Not calibrated'), (t.match(/No current reading/g) || []).length >= 3], [false, false, true], 'neither done nor missing'); await p.look('cal-untold'); await p.tap('Home'); await sleep(200); eq((await p.text()).includes('Set up'), false, 'no new printer');
});
await test('again: files are only gone when the list was read', 'speed=4', async (p) => {
  await p.js(`dockside.acts.go('files')`); await p.tap('History'); await p.see('file deleted'); await refuse(p, '/server.files.list/'); await p.js('dockside.s.files=null'); await cutOff(p); await again(p); await p.js(`dockside.acts.go('files')`); await p.tap('Newest').catch(() => {}); await p.see('Couldn’t read the file list', 20000); await p.look('files-unread-list'); await p.tap('History'); await p.see('file deleted'); const n = async () => (await p.text()).split('file deleted').length - 1; eq(await n(), 1, 'what the history itself says'); await p.look('files-unread'); await p.js('no=false;dockside.acts.reread()'); await till(p, 'dockside.s.listed'); await sleep(300); eq(await n(), 1, 'and with the list');
});
await test('again: a camera stays when the list of them does not come', 'speed=4', async (p) => {
  await p.sim('camera'); await p.ready('Camera', 8000); await refuse(p, '/webcams/'); await cutOff(p); await again(p); await sleep(400); await p.find('Camera'); await p.js(`no=false;sim.cams=[]`); await till(p, `dockside.s.cams.length===0`, 9000);
});
await test('again: offsets that the last look does not tell are not taken for measured', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'cable_clip_4x.gcode'); await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='printer.objects.query'&&r.status?.indx_nozzles&&q.objects.filaments!==undefined){const {stale_offsets,...n}=r.status.indx_nozzles;r.status={...r.status,indx_nozzles:n}}return r}})()`); await p.tap('Start print'); await p.see('Couldn’t check which filaments are loaded'); eq(await starts(p), [], 'nothing is started');
});
await test('again: after a refused start, tools that could not be checked are said', 'speed=4', async (p) => {
  await openFile(p, 'm600_test.gcode'); await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Done'); await sleep(200); await p.js(`sim.SDCARD_PRINT_FILE=async()=>{no=true;throw new Error('Unable to open file')}`); await refuse(p, '/objects.query.*indx_tool_mapping/'); await p.js('no=false'); await p.tap('Start print'); await p.see('Check the tool assignments'); await p.see('Unable to open file'); await p.look('start-unchecked');
});
await test('again: a network address that was not read is not “none”', 'speed=4', async (p) => {
  await p.tap('Settings'); await p.see('192.0.2.42'); await p.js('dockside.s.sys={}'); await refuse(p, '/system_info/'); await cutOff(p); await again(p); await p.see('Couldn’t read the network address'); await p.js('no=false'); await p.see('192.0.2.42', 12000); await p.js(`dockside.s.sys={...dockside.s.sys,network:{}};dockside.set({})`); await p.see('No IP address');
});
await test('again: two names of one material with other temperatures are told apart without asking', 'speed=4', async (p) => {
  await p.js(`sim.profiles.TPU=[220,45];sim.o.filaments.loaded[5]='FLEX';sim.publish();sim.edit('m600_test.gcode',{referenced_tools:[5],filament_type:'TPU',filament_weights:[0,0,0,0,0,2.4]})`); await sleep(600); eq(await p.js('dockside.s.profiles'), null, 'not read yet'); await p.js(`dockside.acts.go('files');dockside.acts.fopen('m600_test.gcode')`); await p.see('Tool mismatches');
});
await test('again: a shutdown whose answer is lost with the connection is one', 'speed=4', async (p) => {
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='machine.shutdown'){sim.up=false;sim.emit('close');throw new Error('Connection lost')}return a(m,q)}})()`); await p.js(`dockside.acts.power('off')`); await sleep(300); await p.js(`dockside.acts.yes()`); await p.see('Raspberry Pi shutting down'); await sleep(600); await p.see('Wait for the green light');
});
await test('again: the new pages on a phone', 'speed=4&page&narrow&port=before', async (p) => {
  await p.size(390, 844, true); await sleep(600); eq((await shape(p))[0], 'narrow', 'narrow'); await p.js(`sim.o.pause_resume.is_paused=true;sim.publish()`); await p.see('Paused without a print'); await fine(p, 'loose-pause'); await p.js(`sim.o.pause_resume.is_paused=false;sim.publish()`); await setupLeft(p, `calibrate_screws:1,calibrate_next:'heaters'`); await openFile(p, 'cable_clip_4x.gcode', 'Dock screws are tight'); await fine(p, 'screws-tight'); await setupLeft(p, 'calibrate_screws:0'); await sleep(300);
  await p.js(`dockside.acts.go('home');sim.script('INDX_DOCK_CALIBRATE DOCK=2')`); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await p.ready('Measure dock'); await p.js(`sim.missed=true;dockside.acts.dockin('2')`); await p.see('didn’t come to a stop', 20000); await p.see('to the middle of the bed'); await fine(p, 'dock-aside'); await p.js('sim.hostJob(true);sim.publish()'); await p.see('Keep your hands out'); await fine(p, 'cal-print'); await p.js(`sim.hostJob(false);sim.publish()`); await p.ready('It’s in the middle'); await p.tap('It’s in the middle');
  await p.js(`dockside.acts.go('files')`); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.tap('Plate is clear').catch(() => {}); await sleep(400); await sched157(p); await p.js(`dockside.acts.go('home');sim.o.filaments.loaded[1]='ASA';sim.publish()`); await p.see('scheduled, but T1: ASA loaded'); await fine(p, 'late-tools');
});
// (what two readers found in the changes above)
const AWAY = /Move the printhead away from dock\s\d/, dockHand = async (p) => { await cal(p, '3 Docks'); await p.tap('2'); await p.tap('Measure dock 2'); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await p.see('Push the printhead into dock'); await sleep(200); };
await test('again: a dock that was given up is not forgotten when Klipper restarts, and over when X and Y are homed', 'speed=4&port=before', async (p) => {
  await dockHand(p); await p.js('dockside.acts.dockabort()'); await p.see(AWAY); await p.js('sim.restart()'); await sleep(300); await p.see(AWAY, 20000);
  // homed at another screen: the text is over by itself, and says nothing of hands while the head moves
  await p.js(`sim.script('SCREEN_HOME AXES=XY')`); await p.see('Keep your hands out'); eq((await p.text()).includes('pull it straight out'), false, 'no hands while it moves'); await p.gone('Move the printhead away'); await p.js('sim.restart()'); await p.see('Ready', 20000).catch(() => {}); await sleep(1200); eq(AWAY.test(await p.text()), false, 'nothing is due any more');
  // it waits for the hand when Klipper restarts
  await dockHand(p); await p.js('sim.restart()'); await p.see(AWAY, 20000); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away'); await p.js('sim.restart()'); await sleep(1500); eq(AWAY.test(await p.text()), false, 'said once');
});
await test('again: a home that has only begun does not take the head out of a dock', 'speed=2&port=before', async (p) => {
  await dockHand(p); await p.js('dockside.acts.dockabort()'); await p.see(AWAY); await p.js(`sim.homeFails=true;void sim.script('SCREEN_HOME AXES=XY').catch(()=>{})`); await till(p, `sim.o.toolhead.homed_axes.includes('xy')`); await p.see('Keep your hands out'); await till(p, `!sim.o.toolhead.homed_axes.includes('x')`, 20000); await sleep(2200); await p.see(AWAY); eq(await p.js('sim.db.plate.dock'), 2, 'the note is there');
  await p.see('The X and Y motors are on'); await p.see('Homing failed'); await p.tap('OK'); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.see('pull it straight out'); await p.js('sim.restart()'); await sleep(400); await p.see(AWAY, 20000);
  // another screen has said that it is out
  await p.js('sim.db.plate={...sim.db.plate,dock:null}'); await p.gone('Move the printhead away');
  // a long print is no home: it is over in it, and not back after it with the motors off
  await p.js(`sim.script('INDX_DOCK_CALIBRATE DOCK=2')`); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await sleep(200); await p.js('dockside.acts.dockabort()'); await p.see(AWAY); await p.js(`sim.o.toolhead.homed_axes='xyz';sim.hostJob(true);sim.o.idle_timeout.state='Printing';sim.publish()`); await sleep(2200); eq(await p.js('sim.db.plate.dock'), 2, 'it has just begun'); await p.js(`(()=>{const n=Date.now.bind(Date);Date.now=()=>n()+95000})();sim.publish()`); await till(p, 'sim.db.plate.dock===null'); await p.js(`sim.o.toolhead.homed_axes='';sim.hostJob(false);sim.o.idle_timeout.state='Ready';sim.publish()`); await sleep(800); eq(AWAY.test(await p.text()), false, 'nothing is due');
});
await test('again: a dock that could not be measured: the motors go off before anybody moves the head', 'speed=4&port=before', async (p) => {
  await ear(p); await dockHand(p); await p.js('sim.missed=true;dockside.acts.dockin("2")'); await p.see('Dock 2 wasn’t measured. The printhead didn’t come to a stop in it.', 20000); await p.see(AWAY); await p.tap('Show printer message'); await p.see("didn't come to a stop in dock 2"); await p.tap('Hide printer message'); await p.see('The X and Y motors are off'); eq((await ran(p, '/SET_STEPPER_ENABLE/')).length, 2, 'both'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('No result'); await p.find('Retry dock 2');
  // they stay on: that is said, and nobody is asked to move it
  await p.js(`window.off=sim.SET_STEPPER_ENABLE;sim.SET_STEPPER_ENABLE=async()=>{throw new Error('Lost communication')}`); await p.tap('Retry dock 2'); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await p.ready('Measure dock'); await p.js('sim.missed=true;dockside.acts.dockin("2")'); await p.see('The X and Y motors are on. Turn them off', 20000); await dead(p, 'It’s in the middle'); eq((await p.text()).includes('pull it straight out'), false, 'not yet'); await p.js('dockside.s.errors=[]'); await p.look('dock-motors-on');
  await p.js('sim.SET_STEPPER_ENABLE=off'); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.see('The X and Y motors are off'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('No result');
});
await test('again: a print has the screen, also when the head was not moved away from a dock', 'speed=4', async (p) => {
  await dockHand(p); await p.js('dockside.acts.dockabort()'); await p.see(AWAY); await p.js('sim.hostJob(true);sim.publish()'); await p.see('Print in progress'); await p.ready('Home'); await p.tap('Home'); await sleep(300); eq(await p.js('dockside.ui.view'), 'home', 'to the page of the print'); eq(AWAY.test(await p.text()), false, 'and it stays there');
  await p.js('sim.hostJob(false);sim.publish()'); await p.see(AWAY);
});
await test('again: a nozzle is not parked while the head may be in a dock', 'speed=4&port=before', async (p) => {
  await ear(p); await setupLeft(p, 'calibrate_aside:1'); await sleep(300); await p.js('dockside.set({guess:2});dockside.acts.parkin()'); await p.see('The printhead may be in a dock'); await sleep(300); eq(await ran(p, '/INDX_PARK/'), [], 'nothing is sent');
});
await test('again: a mouse that is let go beside its button calls the tap off, without a word', 'speed=4', async (p) => {
  await p.size(1280, 720, false); await p.tap('Preheat'); await sleep(300); const b = await p.find('Cancel').catch(() => p.find('Back')); const at = JSON.parse(await p.js(`(()=>{const r=document.querySelector('.dlg h2').getBoundingClientRect();return JSON.stringify([r.x+4,r.y+4])})()`));
  await p.mouse([b.x, b.y], at); await sleep(300); eq([await p.js('dockside.ui.sheet?.k'), (await p.text()).includes('This has just changed')], ['preheat', false], 'open, and no word');
});
await test('again: without a tool there are no readings of a nozzle to collect', 'speed=4', async (p) => {
  await p.js('sim.hold(-1);sim.publish()'); await p.see('Ready'); await p.tap('Care'); await p.js(`dockside.acts.go('home')`); await p.tap('Chamber'); await p.see('Temperatures'); await p.tap('Temperatures').catch(() => {}); await p.see('No tool in the printhead');
  await p.js(`sim.o.indx_toolchanger.state='unknown_nozzle';sim.publish();dockside.set({})`); await sleep(400); const says = await p.js(`document.querySelector('.hrow span')?.innerText||''`); if (says && says !== 'Unknown nozzle in the printhead') throw new Error(says);
});
await test('again: a print that waits for the plate is not asked after during another print', 'speed=4', async (p) => {
  await sched157(p); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`); await p.sim('print'); await p.see('Printing'); await sleep(1500); await p.js(`(()=>{window.asked=0;const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.database.get_item'&&/^plate/.test(q.key))asked++;return a(m,q)}})()`); await sleep(5000); const n = await p.js('asked'); if (n > 1) throw new Error(`asked ${n} times in 5 s`);
  await cancel(p); await p.see('needs a clear plate'); await p.js('asked=0'); await sleep(3500); if (!(await p.js('asked'))) throw new Error('not asked again after the print');
});
await test('again: a start that was cut off may have begun: that is said, and not "start it again"', 'speed=4', async (p) => {
  await openFile(p, 'cable_clip_4x.gcode'); await p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&/SDCARD_PRINT_FILE/.test(t)){on=false;return c(t).then(()=>{sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),900);throw new Error('Connection lost')})}return c(t)}})()`); await p.tap('Start print'); await p.see('The print may be running. Check the printer', 15000); eq((await p.text()).includes('Start it again if you still want it'), false, 'not twice'); eq(await p.js('sim.printing'), true, 'it runs');
});
await test('again: a start that ended in a stop of the printer does not say that it may be running', 'speed=4', async (p) => {
  await openFile(p, 'cable_clip_4x.gcode'); await p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&/SDCARD_PRINT_FILE/.test(t)){on=false;sim.shutdown('MCU lost');throw new Error('Klipper has shut down')}return c(t)}})()`); await p.tap('Start print'); await till(p, `dockside.s.errors.some((e)=>/so that print has ended/.test(e.text))`, 15000); eq(await p.js(`dockside.s.errors.some((e)=>/may be running/.test(e.text))`), false, 'it does not run');
});
await test('again: a print that waits stays when Filament DB can not be read', 'speed=4&fdb=on', async (p) => {
  const roll = `{type:'PLA',name:'Galaxy Black',vendor:'Prusament',color:'#2f3137',left:853,db:{filament:'fdb-pla-1',spool:'sp-1'}}`; await p.js(`sim.keepSpool(0,${roll});dockside.s.spools[0]=${roll};dockside.set({})`); await sleep(500); await sched157(p, 'm600_test, 9 min'); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`);
  await p.js(`(()=>{const a=sim.answer.bind(sim);window.fdbIs=null;sim.answer=async(m,q)=>{if(m!=='server.extensions.request')return a(m,q);if(!fdbIs)throw new Error('Timeout');return fdbIs}})();dockside.s.fdbLast=null;dockside.s.fdb={enabled:true,state:'connecting',items:null,unread:true};dockside.acts.go('home')`); await sleep(300); await p.tap('Plate is clear'); await p.see('Couldn’t check how much filament is left on T0'); eq([await p.js('dockside.s.plate.wait?.file'), await armed157(p)], ['m600_test.gcode', ''], 'it still waits');
  // (the bridge itself is not there: such a spool came over one, so that is no answer either)
  await p.js(`dockside.s.errors=[];dockside.s.plate.clear=false;dockside.s.fdb={none:true};dockside.set({})`); await sleep(300); await p.tap('Plate is clear'); await p.see('Couldn’t check how much filament is left on T0'); eq(await p.js('dockside.s.plate.wait?.file'), 'm600_test.gcode', 'nor then');
  // it answers, and that spool is not there any more: that is known, and said
  await p.js(`dockside.s.errors=[];dockside.s.plate.clear=false;dockside.s.fdb=window.fdbIs={enabled:true,installed:true,state:'answering',items:[]};dockside.set({})`); await sleep(300); await p.tap('Plate is clear'); await till(p, `!dockside.s.plate.wait`); eq((await p.text()).includes('Couldn’t check how much filament'), false, 'nothing to try again');
});
await test('again: whether two names are one material is not guessed when the printer does not say it', 'speed=4', async (p) => {
  await ear(p); await p.js(`sim.o.filaments.loaded[5]='FLEX';sim.publish();sim.edit('m600_test.gcode',{referenced_tools:[5],filament_type:'TPU',filament_weights:[0,0,0,0,0,2.4]})`); await sleep(600); await p.js(`window.no=true;(()=>{const c=sim.script.bind(sim);sim.script=(t)=>no&&/LIST_FILAMENTS/.test(t)?Promise.reject(new Error('Timeout')):c(t)})();dockside.s.profiles=null;dockside.s.profilesNote=''`); await openFile(p, 'm600_test.gcode'); await p.tap('Start print'); await p.see('Couldn’t check whether the printer treats these materials alike (Timeout)'); await p.see('change the tool’s material to the one in the file'); eq(await ran(p, '/SDCARD/'), [], 'not started');
  await p.js('no=false;dockside.s.errors=[];dockside.set({})'); await sleep(200); await p.tap('Start print'); await p.see('Preparing'); eq((await ran(p, '/SDCARD/')).length, 1, 'and then it does');
});
await test('again: "Plate is clear" that could not be kept yet stays said when the record can be read again', 'speed=4', async (p) => {
  await openFile(p, 'cable_clip_4x.gcode'); await refuse(p, '/database.*plate/'); await p.tap('Start print'); await p.see('Couldn’t check with the printer whether the plate is clear'); await p.js('sim.db.plate={...sim.db.plate,clear:false};dockside.s.errors=[];dockside.acts.plateok()'); await sleep(400); eq(await p.js('dockside.s.plate.clear'), true, 'said'); await p.js('no=false'); await sleep(4500); eq(await p.js('[dockside.s.plate.clear,sim.db.plate.clear]'), [true, true], 'and kept');
  // said since a new connection, and the record is read only then: the full plate that it holds is the older word
  await refuse(p, '/database.*plate/'); await p.js(`sim.emit('close');setTimeout(()=>sim.start(),300)`); await sleep(1500); await till(p, 'dockside.s.plate.unread===true', 15000); await p.js('dockside.s.errors=[];dockside.acts.plateok()'); await sleep(300); await p.js('sim.db.plate={...sim.db.plate,clear:false};no=false'); await sleep(4500); eq(await p.js('[dockside.s.plate.clear,sim.db.plate.clear]'), [true, true], 'the later word');
});
await test('again: heat is not turned off unasked where the printer can not look for a print itself', 'speed=4', async (p) => {
  await ear(p); await p.js(`sim.o.heater_bed.target=60;sim.publish();dockside.s.cmds.delete('_SCREEN_CHECK');(()=>{const c=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='printer.objects.query')throw new Error('Timeout');return c(m,q)}})();dockside.acts.cooldown()`); await p.see('Heaters weren’t turned off'); eq(await ran(p, '/TURN_OFF/'), [], 'nobody knows');
});
// === the review of 2026-12-24 (232 to 244): the fixed benchmark ================
// One reproduction for each fault, step by step and with nothing left to chance, and the same steps without
// the fault (docs/SAFETY.md has the list).  One of them again: node test/run.mjs 233
// Right before a script that fits is run, something happens at the printer: the moment that no question of
// this screen can cover
const atScript = (p, re, js) => p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&${re}.test(t)){on=false;return Promise.resolve((async()=>{${js}})()).then(()=>c(t))}return c(t)}})()`);
// ... and one that is on its way for a while: letGo() delivers it
const onItsWay = (p, re) => p.js(`(()=>{const c=sim.script.bind(sim);window.way=0;window.letGo=()=>{};let on=true;sim.script=(t)=>{if(on&&${re}.test(t)){on=false;window.way++;return new Promise((f)=>{window.letGo=f}).then(()=>c(t))}return c(t)}})()`);
// Another panel gave up the measuring of dock 2: the printer knows nothing of it any more, and the record does
const GIVEN_UP = `sim.o.toolhead.homed_axes='';sim.xy(false);sim.db.plate={...sim.db.plate,dock:2}`;
// (somebody has said that the head is out.  Was it taken: the record is clear, the question gone, and so is the print that
// was scheduled.  If it was not, what hangs)
// (the printer can be at something of its own for a moment just then, such as taking back a scheduled print: the button is
// grey for as long, and is tapped again)
const middle283 = async (p) => { for (let i = 0; i < 4; i++) { await p.ready('It’s in the middle', 15000); await p.tap('It’s in the middle').catch(() => {}); await sleep(500); if (await p.js('(sim.db.plate?.dock??null)===null')) return; } };
const out283 = async (p, ms = 9000) => { for (const end = Date.now() + ms; ;) { const x = await p.js(`({record:sim.db.plate?.dock??null,here:dockside.s.plate?.dock??null,asks:document.getElementById('screen').innerText.includes('Move the printhead away'),timer:sim.o['gcode_macro PRINT_AFTER'].file,running:dockside.s.running,errors:dockside.s.errors.map(e=>e.text),toast:dockside.ui.toast?.text??''})`); if (x.record === null && x.here === null && !x.asks && !x.timer) return; if (Date.now() > end) throw new Error('The printhead still counts as in the dock: ' + JSON.stringify(x)); await sleep(50); } };
const moves = (p) => ran(p, '/SDCARD_PRINT_FILE|PRINT_AFTER FILE|SCREEN_|G28|M863 M/'), mapping = (p) => p.js(`(({enabled,gcode_to_tool,joins})=>[enabled,gcode_to_tool[0],joins])(sim.o.indx_tool_mapping)`);
await test('232: no print starts while the head may still be in a dock', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'cable_clip_4x.gcode'); await p.js(GIVEN_UP); await p.tap('Start print'); await p.see(AWAY); await sleep(600); eq([await moves(p), await p.js('sim.printing')], [[], false], 'nothing is started'); await p.look('dock-before-start');
  // said, and then it starts
  await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away'); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start print'); await p.see('Preparing'); eq((await ran(p, '/SDCARD/')).length, 1, 'once it is out');
});
await test('232: no print is scheduled while the head may still be in a dock', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await p.js(GIVEN_UP); await p.tap('1 h'); await p.see(AWAY); await sleep(600); eq([await moves(p), await armed157(p)], [[], ''], 'nothing is scheduled');
  // homed: the printer knows where it is
  await p.js(`sim.script('SCREEN_HOME AXES=XY')`); await p.gone('Move the printhead away'); await sched157(p); eq(await armed157(p), 'cable_clip_4x.gcode', 'once X and Y are homed');
});
await test('232: a print that is scheduled already does not start into a dock', 'speed=4&port=before', async (p) => {
  await ear(p); await sched157(p); const id = await p.js(`sim.o['gcode_macro PRINT_AFTER'].id`);
  // a dock that is measured as it should be leaves it alone
  await dockHand(p); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); await sleep(2500); eq(await armed157(p), 'cable_clip_4x.gcode', 'measured: it stays');
  await p.tap('Done'); await dockHand(p); await sleep(2500); eq(await armed157(p), 'cable_clip_4x.gcode', 'the printer looks for the hand itself'); await p.tap('Cancel calibration'); await till(p, `!sim.o['gcode_macro PRINT_AFTER'].file`, 9000); await p.see('may be in dock 2, so the scheduled print was canceled'); await p.look('dock-scheduled'); eq(await ran(p, '/PRINT_AFTER CANCEL/'), [`PRINT_AFTER CANCEL=1 ID=${id}`], 'that one, once');
});
await test('232: ... nor when the printer does not take it back, and that is said', 'speed=4&port=before', async (p) => {
  await ear(p); await sched157(p); await p.js(`window.real=sim.PRINT_AFTER;sim.PRINT_AFTER=async(a)=>{if(a.CANCEL)throw new Error('Busy');return real.call(sim,a)}`); await dockHand(p); await p.tap('Cancel calibration'); await p.see('It may still start by itself', 12000); eq(await armed157(p), 'cable_clip_4x.gcode', 'it has it still'); await p.js('sim.PRINT_AFTER=real;dockside.s.errors=[]'); await till(p, `!sim.o['gcode_macro PRINT_AFTER'].file`, 15000);
});
await test('232: a dock that is read late, after a new connection, and with "Plate is clear"', 'speed=4&port=before', async (p) => {
  await ear(p); await sched157(p); await p.js(`sim.up=false;sim.emit('close')`); await sleep(300); await p.js(GIVEN_UP); await holdBack(p, '/get_item.*"plate"/'); await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(900); await p.js('letGo()'); await p.see(AWAY, 20000); await till(p, `!sim.o['gcode_macro PRINT_AFTER'].file`, 9000); await p.js('dockside.s.errors=[]'); await middle283(p); await out283(p);
  // one that waits for the plate is not set again either
  await sched157(p); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`); await p.js(`dockside.acts.go('home');ran.length=0;${GIVEN_UP}`); await p.ready('Plate is clear'); await p.tap('Plate is clear'); await p.see(AWAY); await sleep(800); eq([await moves(p), await armed157(p)], [[], ''], 'not set again');
});
await test('232: the record can not be read, and nobody knows where the head is', 'speed=4&port=before', async (p) => {
  await ear(p); await refuse(p, '/database.*plate/'); await p.js(`sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.synced'); await sleep(900); await p.js('dockside.s.errors=[];dockside.acts.plateok()'); await sleep(300); const go = async () => { await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); };
  await go(); await p.see('Check the printhead'); await dead(p, 'Start print'); await dead(p, 'Start later'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(400); eq(await moves(p), [], 'not known');
  // nor is it moved from another page.  Somebody looks, and says so
  await p.js(`dockside.acts.home()`); await p.see('Is the printhead clear of the docks?'); await p.look('head-unknown'); await p.tap('Back'); eq(await moves(p), [], 'not homed'); await go(); await p.tap('Check'); await p.see('Is the printhead clear of the docks?'); await p.ready('It’s clear'); await p.tap('It’s clear'); await p.ready('Start print'); await p.tap('Start print'); await p.see('Preparing'); eq((await ran(p, '/SDCARD/')).length, 1, 'it is clear');
});
await test('232: ... and the question goes away by itself when that is known', 'speed=4&port=before', async (p) => {
  await ear(p); await refuse(p, '/database.*plate/'); await p.js(`sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.synced'); await sleep(900); await p.js('dockside.s.errors=[];dockside.acts.home()'); await p.see('Is the printhead clear of the docks?'); await p.js('no=false'); await p.gone('Is the printhead clear of the docks?'); await p.js('dockside.acts.home()'); await till(p, `sim.o.toolhead.homed_axes==='xyz'`); eq((await moves(p)).length > 0, true, 'and it homes');
});
await test('233: what tidies up after a print does not reach the next one', 'speed=4&scene=print', async (p) => {
  const old = `Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[[1,2]]});sim.publish()`, next = `for(const l of [...(sim.o.print_stats.state==='error'?['SDCARD_RESET_FILE']:[]),'M863 R','M864 R','M863 M P2 L0','M863 E1','M864 J A2 B1','SDCARD_PRINT_FILE FILENAME="m600_test.gcode"'])await sim.run(l);sim.publish()`;
  for (const [i, end] of [`sim.finish('complete')`, `sim.finish('cancelled')`, `sim.finish('error')`].entries()) {
    if (i) { await p.js(`sim.finish('complete');sim.publish()`); await sleep(1500); await p.sim('print'); await p.see('Printing'); await sleep(400); }
    await p.js(old); await sleep(400); await onItsWay(p, '/^(?!.*SDCARD)[^]*M863 R/'); await p.js(`${end};sim.publish()`); await sleep(2500); await p.js(`(async()=>{${next}})()`); await p.js('letGo()'); await sleep(900);
    eq([await mapping(p), await p.js('sim.printing')], [[true, 2, [[2, 1]]], true], `${end}: the tools of the new print`); eq(await p.js('dockside.s.errors.length'), 0, 'and no word of it');
  }
});
await test('233: ... and is not sent at all when somebody has chosen other tools since', 'speed=4&scene=print&port=before', async (p) => {
  await ear(p); await p.js(`Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[[1,2]]});sim.publish()`); await sleep(400);
  // (the printer still ends the print.  What is set then is not told of: only the last look can see it)
  await p.js(`window.own=sim.notify.bind(sim);sim.o.idle_timeout={state:'Printing'};sim.finish('complete');sim.publish()`); await till(p, `dockside.s.p.print_stats.state==='complete'`); await p.js(`sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[3,1,2,0,4,5,6,7],joins:[]});sim.o.idle_timeout={state:'Ready'};own('notify_status_update',{idle_timeout:{state:'Ready'}})`); await sleep(2500); eq([await ran(p, '/M86[34]/'), await mapping(p)], [[], [true, 3, []]], 'not its own any more');
  // the control: a print that is over takes its own tools with it
  await p.js(`sim.notify=own;sim.publish()`); await p.sim('print'); await sleep(500); await p.js(`Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[[1,2]]});sim.publish()`); await sleep(400); await p.js(`ran.length=0;sim.finish('complete');sim.publish()`); await till(p, '!sim.o.indx_tool_mapping.enabled'); eq([await mapping(p), (await ran(p, '/^(_SCREEN_CHECK|M86[34])/')).join()], [[false, 0, []], '_SCREEN_CHECK,M863 R,M864 R'], 'looked at by the printer first');
  // a printer that can not look itself: nothing is sent unasked, and the next start from here does it
  await p.sim('print'); await sleep(500); await p.js(`dockside.s.cmds.delete('_SCREEN_CHECK');Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[]});sim.publish()`); await sleep(400); await p.js(`ran.length=0;sim.finish('complete');sim.publish()`); await sleep(2500); eq(await ran(p, '/M86[34]/'), [], 'left alone');
});
// (found by test/order.mjs, seed 107)
await test('233: ... nor when the end of the print was not seen', 'speed=4', async (p) => {
  await ear(p); const set = (joins) => `Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[0,2,1,3,4,5,6,7],joins:${joins}})`; await p.js(`${set('[[1,3]]')};sim.o.print_stats.state='printing';sim.publish()`); await sleep(400);
  // the connection is gone while it ends, and somebody sets tools for the next one before it is back
  await p.js(`sim.up=false;sim.emit('close');sim.o.print_stats.state='complete';${set('[]')};sim.start()`); await till(p, 'dockside.s.synced'); await sleep(2500); eq([await mapping(p), await ran(p, '/M86[34]/')], [[true, 0, []], []], 'left as they are');
  // and with the connection there: in the same moment as the end
  await p.js(`${set('[[1,3]]')};sim.o.print_stats.state='printing';sim.publish()`); await sleep(400); await p.js(`sim.o.print_stats.state='complete';${set('[]')};sim.publish()`); await sleep(2500); eq(await ran(p, '/M86[34]/'), [], 'in one notice');
});
await test('233: a scheduled print has its tools put back only while nothing prints', 'speed=4&keep=0', async (p) => {
  await ear(p); await sched157(p); await onItsWay(p, '/M863 R/'); await p.js(`Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[]});sim.publish()`); await p.js(LATER(3560)); await till(p, 'way>0'); await p.js(`(async()=>{for(const l of ['M863 R','M863 M P2 L0','M863 E1','SDCARD_PRINT_FILE FILENAME="m600_test.gcode"'])await sim.run(l);sim.publish();letGo()})()`); await sleep(900); eq([await mapping(p), await p.js('sim.printing')], [[true, 2, []], true], 'the tools of the print that runs');
});
await test('234: Cool down never reaches a print that began meanwhile', 'speed=4', async (p) => {
  await ear(p); const heat = () => p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), warm = `sim.o.extruder.target=215;sim.o.heater_bed.target=70;sim.publish()`;
  const jobs = { 'a computer': `sim.hostJob(true);${warm}`, 'a file': `sim.o.print_stats.state='printing';${warm}`, 'a paused one': `sim.o.print_stats.state='paused';sim.o.pause_resume.is_paused=true;${warm}` };
  for (const [who, js] of Object.entries(jobs)) {
    await p.js(`dockside.acts.go('home');sim.hostJob(false);sim.o.print_stats.state='standby';sim.o.pause_resume.is_paused=false;${warm}`); await sleep(400); await atScript(p, '/TURN_OFF_HEATERS/', js); await p.tap('Cool down'); await sleep(900); eq(await heat(), [215, 70], `${who}: its heat stays on`); eq(await p.js('dockside.s.errors.length'), 0, 'that the printer said no is no error');
  }
  // (an error of another command in that moment is told)
  await p.js(`sim.hostJob(false);sim.o.print_stats.state='standby';sim.o.pause_resume.is_paused=false;${warm}`); await sleep(400); await atScript(p, '/TURN_OFF_HEATERS/', `sim.hostJob(true);sim.respond('!! Another thing went wrong');${warm}`); await p.tap('Cool down'); await p.see('Another thing went wrong'); eq(await p.js(`dockside.s.errors.map(e=>e.text)`), ['Another thing went wrong'], 'and only that one'); await p.js('dockside.acts.ok()');
  // one heater, and the bed before a calibration
  await p.js(`sim.hostJob(false);sim.o.print_stats.state='standby';sim.o.pause_resume.is_paused=false;${warm}`); await sleep(400); await atScript(p, '/M140 S0/', `sim.hostJob(true);${warm}`); await p.js('dockside.acts.bedoff()'); await sleep(700); eq(await heat(), [215, 70], 'the bed alone');
  // the control: nothing prints
  await p.js(`sim.hostJob(false);${warm}`); await sleep(400); await p.tap('Cool down'); await sleep(700); eq(await heat(), [0, 0], 'off');
  // and in the middle of something that waits for a hand, where the printer refuses all that is for a printer at rest
  await p.js(`${warm};sim.o['gcode_macro LOAD_FILAMENT'].waiting=true;sim.o['gcode_macro LOAD_FILAMENT'].tool=3`); await p.js('dockside.acts.cooldown()'); await sleep(900); eq([await heat(), await p.js('dockside.s.errors.length')], [[0, 0], 0], 'heat goes off there, too');
});
const roll1 = `{type:'PLA',name:'Galaxy Black',vendor:'Prusament',color:'#2f3137',left:853,db:{filament:'fdb-pla-1',spool:'sp-1'}}`;
await test('235: a change in Filament DB that is still being read counts', 'speed=4&fdb=on', async (p) => {
  await ear(p); const less = (g) => `for(const f of sim.fdb.items)for(const x of f.spools)if(x.id==='sp-1')x.left_g=${g};sim.notify('notify_agent_event',{agent:'filament_db',event:'inventory',data:{}})`;
  await p.js(`sim.keepSpool(0,${roll1});dockside.s.spools[0]=${roll1};dockside.set({})`); await sleep(500);
  for (const [what, go] of [['Start print', async () => {}], ['1 h', () => p.tap('Start later')]]) {
    await openFile(p, 'm600_test.gcode', 'Ready to print'); await go(); await holdBack(p, '/extensions.request.*inventory/'); await p.js(less(1)); await holds(p); await p.tap(what); await sleep(700); eq(await starts(p), [], `${what}: not while it is read`); await p.js('letGo()'); await p.see('T0 has too little filament'); await sleep(300); eq(await starts(p), [], `${what}: another look first`); await p.look('stock-changed'); await p.js(`dockside.set({sheet:null});dockside.s.errors=[];${less(853)}`); await sleep(500);
  }
  // it can not be read: that is no amount, and somebody can still print
  await openFile(p, 'm600_test.gcode', 'Ready to print'); await p.js(`window.no=true;(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(no&&m==='server.extensions.request')throw new Error('Timeout');return a(m,q)}})()`); await p.tap('Start print'); await p.see('853 g when last read'); eq(await starts(p), [], 'said first'); await p.tap('Start print'); await p.see('Preparing'); eq((await ran(p, '/SDCARD/')).length, 1, 'and then printed');
});
await test('235: a spool that nothing changed starts as before, and so does a printer without Filament DB', 'speed=4&fdb=on', async (p) => {
  await ear(p); await p.js(`sim.keepSpool(0,${roll1});dockside.s.spools[0]=${roll1};dockside.set({})`); await sleep(500); await openFile(p, 'm600_test.gcode', 'Ready to print'); await p.tap('Start print'); await p.see('Preparing'); eq((await ran(p, '/SDCARD/')).length, 1, 'printed');
});
await test('236: only a tool that took over in this print explains other tools', 'speed=4&port=before', async (p) => {
  await ear(p); const WARN = 'changed on another screen while the print was starting', go = async (js) => {
    await openFile(p, 'm600_test.gcode'); await p.js(`dockside.acts.maptool('0')`); await p.tap('2 PLA'); await p.tap('Switch to T1'); await p.tap('Done'); await sleep(200);
    await p.js(`window.plain||=sim.call.bind(sim);sim.call=async(m,q)=>{const r=await plain(m,q);if(/M863 E1/.test(q?.script||'')){${js};sim.publish();await new Promise(f=>setTimeout(f,350))}return r}`); await p.tap('Start print'); await sleep(1600); const said = await p.js(`dockside.s.errors.some((e)=>e.text.includes(${JSON.stringify(WARN)}))`);
    await p.js(`sim.call=plain;dockside.s.errors=[];sim.finish('complete');sim.publish()`); await sleep(2200); await p.js(`dockside.acts.plateok()`); await sleep(300); return said;
  };
  for (const was of ['null', '0', '4']) { await p.js(`sim.o.indx_filament_sensors.runout_tool=${was};sim.publish()`); eq(await go(`await plain('printer.gcode.script',{script:'M863 R\\nM864 R'})`), true, `an old runout of ${was}: said`); }
  const over = `const m=sim.o.indx_tool_mapping;m.gcode_to_tool=m.gcode_to_tool.map((x)=>x===2?1:x===1?-1:x);m.join_count++;sim.o.indx_filament_sensors.runout_tool=2`;
  eq(await go(over), false, 'T1 took over for T2: nothing to say'); eq(await go(`${over};m.gcode_to_tool=m.gcode_to_tool.map((x,i)=>i===0?5:x===5?-1:x)`), true, 'and somebody changed the tools besides'); eq(await go(''), false, 'the control');
});
const strict = (p, js) => p.js(`(()=>{const a=sim.answer.bind(sim);window.cfgHold=true;sim.answer=async(m,q)=>{const cfg=m==='printer.objects.query'&&q.objects.configfile?.includes?.('settings');if(cfg)while(cfgHold){${js}await new Promise(f=>setTimeout(f,60))}const r=await a(m,q);if(cfg)r.status.configfile.settings.indx_nozzles=window.policy===undefined?undefined:{stale_offsets:policy};return r};sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===1);sim.up=false;sim.emit('close');sim.start()})()`);
await test('237: how the printer takes offsets that are not measured is waited for', 'speed=4', async (p) => {
  await ear(p); await p.js(`window.policy='error'`); await strict(p, ''); await till(p, 'dockside.s.synced'); await sleep(900); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await dead(p, 'Start print'); await dead(p, 'Print anyway'); await dead(p, 'Start later'); await p.see('Checking the printer’s offset setting'); await p.look('offsets-policy-reading'); await p.js(`dockside.acts.start('cable_clip_4x.gcode')`); await sleep(600); eq(await starts(p), [], 'nothing before it is known');
  await p.js('cfgHold=false'); await p.see('Offsets not measured for T1'); await dead(p, 'Start print');
  for (const how of [`'warn'`, `'off'`, 'undefined']) { await p.js(`window.policy=${how};ran.length=0;cfgHold=true;sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.synced'); await sleep(500); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await dead(p, 'Start print'); await p.js('cfgHold=false'); await p.ready('Start print'); }
  await p.tap('Start print'); await p.see('Preparing'); eq((await ran(p, '/SDCARD/')).length, 1, 'where the printer only warns, or has no such setting');
});
await test('237: ... and said when it can not be read', 'speed=4', async (p) => {
  await ear(p); await p.js(`window.policy='warn'`); await strict(p, `throw new Error('Timeout');`); await till(p, 'dockside.s.synced'); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.see('Couldn’t read the printer’s offset setting', 20000); await dead(p, 'Start print'); await dead(p, 'Start later'); eq(await starts(p), [], 'nothing'); await p.js('cfgHold=false'); await p.ready('Start print', 60000);
});
await test('238: what a backup nozzle lacks is looked at before the start', 'speed=4', async (p) => {
  await ear(p); const joined = async () => { await openFile(p, 'runout_test.gcode', 'T0 '); await p.js(`dockside.acts.maptool('0')`); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('Ready to print'); await sleep(200); };
  const both = `for(const n of [0,2])Object.assign(sim.o.indx_nozzles.nozzles[n],{high_flow:true,hardened:true});sim.o.indx_nozzles={...sim.o.indx_nozzles};sim.publish()`;
  for (const k of ['high_flow', 'hardened']) {
    const lacks = `sim.o.indx_nozzles={...sim.o.indx_nozzles,nozzles:sim.o.indx_nozzles.nozzles.map((x,i)=>i===2?{...x,${k}:false}:x)}`;
    // at the last look
    await p.js(both); await sleep(300); await joined(); await p.js(`window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);${lacks}`); await p.tap('Start print'); await p.see('check nozzle'); await sleep(400); eq(await starts(p), [], `${k}: looked at first`); await p.js('sim.notify=own;sim.publish()');
    // during the hold
    await p.js(both); await sleep(400); await joined(); await heldWhile(p, 'Start print', `${lacks};sim.publish()`); await p.see('check nozzle'); eq(await starts(p), [], `${k}: during the hold`);
  }
  // it is seen now, and somebody may go on with it
  await p.tap('Start print').catch(() => p.tap('Print anyway')); await sleep(900); eq(await ran(p, '/M864 J|SDCARD_PRINT/'), ['M864 J A0 B2', 'SDCARD_PRINT_FILE FILENAME="runout_test.gcode"'], 'accepted');
});
await test('239: a tool takes over only where a runout is noticed', 'speed=4', async (p) => {
  await ear(p); const fs = (js) => p.js(`${js};sim.publish()`), can = async (yes, what) => { await sleep(300); await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await p.js(`dockside.acts.maptool('0')`); await sleep(250); if (yes) await p.find('Switch to T2'); else await dead(p, 'Switch to T2'); if (what === 'startup_only') { await p.see('T0 has no working filament sensor, so'); await p.look('no-runout'); } await p.tap('Done'); };
  for (const [what, js, back] of [['startup_only', `sim.o.indx_filament_sensors.state='startup_only'`, `sim.o.indx_filament_sensors.state='ok'`], ['disabled', `sim.o.indx_filament_sensors.enabled=Array.from({length:8},(_,i)=>i!==0)`, `sim.o.indx_filament_sensors.enabled=Array(8).fill(true)`]]) { await fs(js); await can(false, what); await fs(back); await can(true, 'ok'); }
  // chosen while it worked, and lost since: the grams of the other one do not count any more
  await p.js(`dockside.acts.maptool('0')`); await p.tap('Switch to T2'); await p.tap('Done'); await p.see('Ready to print'); await fs(`sim.o.indx_filament_sensors.state='startup_only'`); await p.see('T0 has too little filament'); await p.js(`dockside.acts.maptool('0')`); await p.see('T0 has no working filament sensor, so'); eq((await p.text()).includes('Choose another'), false, 'no other one can do it either'); await p.tap('Done'); await p.tap('Print anyway'); await p.see('Preparing'); eq(await ran(p, '/M864 J/'), [], 'no promise is sent');
});
await test('239: ... and the print page says so when it stops being noticed', 'speed=4&scene=print', async (p) => {
  await p.js(`sim.o.indx_tool_mapping.joins=[[1,2]];sim.publish()`); await sleep(500); const said = () => p.text(); eq(/won’t|can’t|no active/i.test(await said()), false, 'as long as it works'); await p.js(`sim.o.indx_filament_sensors.state='no_answer';sim.publish()`); await sleep(500); await p.js(`dockside.acts.tool(1)`); await p.see('If filament runs out'); await p.see(/T2 can’t take over: T1 has no working filament sensor/); await p.look('takeover-lost');
});
await test('240: readings of sensors that nobody reads any more are not live', 'speed=4', async (p) => {
  await p.js(`dockside.acts.readings('')`); await p.see('Filament detected'); const n = async (t) => (await p.text()).split(t).length - 1, seen = await n('Filament detected'); await p.gone('No answer from the sensor board');
  await p.js(`sim.o.indx_filament_sensors.state='no_answer';sim.publish()`); await p.see('No answer from the sensor board'); eq(await p.js(`[...document.querySelectorAll('.dk strong.good')].length`), 0, 'none is good'); eq(await n('Filament detected'), 0, 'nor said as if it were now'); await p.look('sensors-no-answer'); await p.see('Heat break fan');
  await p.js(`sim.o.indx_filament_sensors.state='startup_only';sim.publish()`); await p.see('Read only when Klipper started'); eq(await n('Filament detected'), 0, 'neither'); await p.look('sensors-startup'); await p.js(`sim.o.indx_filament_sensors.state='ok';sim.publish()`); await p.gone('Read only when Klipper started'); eq(await n('Filament detected'), seen, 'it answers again, with the same values');
});
const m600 = async (p) => { await p.see('Printing'); await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back', 20000); await p.tap('Which spool are you loading?'); await p.tap('Prusament PLA Jungle Green'); await p.see('New spool'); };
const m600end = async (p) => { await p.see('Filament detected', 20000); await p.tap('Continue'); await p.see('Is only the new color', 20000); await sleep(900); await p.tap('Resume print'); }, green = `{type:'PLA',name:'Prusament PLA Jungle Green',vendor:'Prusament',color:'#2e7d4f',left:600,db:{filament:'fdb-pla-2',spool:'sp-3'}}`;
const rolls = (p, n) => p.js(`(()=>{const o=sim.db.tool_spools||{},at={};for(const [k,v] of Object.entries(o)){const t=parseInt(k,10);if(v?.spool&&(!at[t]||v.at>at[t].at))at[t]=v}return [0,1].map((t)=>[at[t]?.spool?.db?.filament??null,at[t]?.spool?.db?.spool??null])})()`);
for (const slots of [0, 1]) await test(`241: nobody knows which tool has a roll${slots ? ', on a printer that keeps names' : ''}`, `speed=8&fdb=on&scene=print&slots=${slots}`, async (p) => {
  await m600(p); await p.js(`sim.keepSpool(0,${green});window.no=true;(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(no&&m==='server.database.get_item'&&q.key==='tool_spools')throw new Error('Timeout');return a(m,q)}})()`); await m600end(p); await p.see('Check the spool in T1', 20000); await p.see('its remaining weight isn’t tracked'); await p.look('m600-roll-unknown');
  await p.js(`no=false;dockside.s.errors=[]`); await sleep(6500); eq(await rolls(p), [['fdb-pla-2', 'sp-3'], ['fdb-pla-2', null]], 'the roll is in one tool'); await p.see('Printing');
});
await test('241: the answer comes after three seconds, and two screens name the same roll', 'speed=8&fdb=on&scene=print&slots=0', async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);window.slow=true;sim.answer=async(m,q)=>{if(slow&&m==='server.database.get_item'&&q.key==='tool_spools')await new Promise(f=>setTimeout(f,4200));return a(m,q)}})();sim.keepSpool(0,${green})`); await m600end(p); await p.see('couldn’t check whether another tool has the spool', 5500); await p.js('slow=false'); await sleep(6500); eq(await rolls(p), [['fdb-pla-2', 'sp-3'], ['fdb-pla-2', null]], 'late is not known');
});
await test('241: the other screen writes in the same moment', 'speed=8&fdb=on&scene=print&slots=0', async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);let on=true;sim.answer=async(m,q)=>{const r=await a(m,q);if(on&&m==='server.database.post_item'&&/^tool_spools\\.1/.test(q.key)&&q.value?.spool?.db?.spool==='sp-3'){on=false;sim.keepSpool(0,${green})}return r}})()`); await m600end(p); await p.see('Check the spool in T1', 20000); await sleep(1500); eq((await rolls(p))[1], ['fdb-pla-2', null], 'not two of them');
});
await test('241: another screen names a newer roll for this tool during the look after it: that one stays', 'speed=8&fdb=on&scene=print&slots=1', async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);let put=false;window.on=true;sim.answer=async(m,q)=>{if(m==='server.database.post_item'&&/^tool_spools\\.1/.test(q.key)&&q.value?.spool?.db?.spool==='sp-3')put=true;else if(on&&put&&m==='server.database.get_item'&&q.key==='tool_spools'){on=false;sim.o.filaments.slots[1]={...sim.o.filaments.slots[1],vendor:'Prusament',name:'Prusament PLA Jungle Green',spool_id:'sp-3'};sim.publish();await new Promise((f)=>setTimeout(f,400));sim.keepSpool(0,${green});sim.keepSpool(1,{type:'PLA',name:'Galaxy Black',vendor:'Prusament',color:'#2f3137',left:853,db:{filament:'fdb-pla-1',spool:'sp-1'}})}return a(m,q)}})()`); await m600end(p); await till(p, '!on', 20000); await sleep(3000); eq([await rolls(p), await p.js(`dockside.s.spools[1]?.db?.spool`), await p.js('dockside.s.errors.length')], [[['fdb-pla-2', 'sp-3'], ['fdb-pla-1', 'sp-1']], 'sp-1', 0], 'the newer one');
});
await test('241: a roll that is free is kept with its weight', 'speed=8&fdb=on&scene=print&slots=0', async (p) => { await m600(p); await m600end(p); await p.see('Printing', 20000); await sleep(1800); eq([(await rolls(p))[1], await p.js('dockside.s.errors.length')], [['fdb-pla-2', 'sp-3'], 0], 'the control'); });
const SHOWS = `sim.o.stepper_enable.steppers`, PUSH = 'Push the printhead into dock 2';
await test('242: nobody is asked to push the head while a motor is on, or nobody knows', 'speed=4', async (p) => {
  await ear(p); await dockHand(p); await p.see(PUSH); await p.see('The X and Y motors are off'); const accept = () => ran(p, '/INDX_DOCK_ACCEPT/'), off = `${SHOWS}={...${SHOWS},stepper_x:false,stepper_y:false}`;
  for (const [what, js, says] of [['X', `${SHOWS}={...${SHOWS},stepper_x:true}`, 'motors are on'], ['Y', `${SHOWS}={...${SHOWS},stepper_y:true}`, 'motors are on'], ['both', `${SHOWS}={...${SHOWS},stepper_x:true,stepper_y:true}`, 'motors are on'], ['nobody knows', `${SHOWS}={stepper_z:false}`, 'Couldn’t read whether'], ['it moves', `sim.o.idle_timeout={state:'Printing'}`, 'The printer is moving'], ['it is busy', `sim.o.indx_toolchanger.busy=true`, 'Keep your hands out']]) {
    await p.js(`${js};sim.publish()`); await p.gone(PUSH); await p.see(says); eq(await p.js(`!!document.querySelector('.way')`), false, `${what}: no arrow says push`); await dead(p, 'Measure dock'); if (what === 'both') await p.look('dock-hand-motors'); if (what !== 'it is busy') await p.find('Cancel calibration'); await p.find('STOP'); await p.js(`dockside.acts.dockin('2')`); await sleep(300); eq(await accept(), [], `${what}: nothing is measured`);
    await p.js(`sim.o.idle_timeout={state:'Ready'};sim.o.indx_toolchanger.busy=false;${off};sim.publish()`); await p.see(PUSH); eq(await p.js(`!!document.querySelector('.way')`), true, 'the arrow is back');
  }
  // during the hold, and at the last look, when its notice has not come
  await heldWhile(p, 'Measure dock', `${SHOWS}={...${SHOWS},stepper_y:true};sim.publish()`); eq(await accept(), [], 'during the hold'); await p.js(`${off};sim.publish()`); await p.ready('Measure dock');
  await p.js(`window.own=sim.notify.bind(sim);sim.notify=(m,...a)=>m==='notify_status_update'?undefined:own(m,...a);${SHOWS}={...${SHOWS},stepper_x:true}`); await p.tap('Measure dock'); await p.see('motors are on'); eq(await accept(), [], 'at the last look'); await p.js(`${SHOWS}={stepper_z:false}`); await p.js(`sim.notify=own;${off};sim.publish()`); await p.ready('Measure dock');
  // the control
  await p.tap('Measure dock'); await p.see('1 dock measured', 20000); eq((await accept()).length, 1, 'measured');
});
await test('242: the way out of a dock step whose motors came on', 'speed=4', async (p) => {
  await ear(p); await dockHand(p); await p.js(`${SHOWS}={...${SHOWS},stepper_x:true,stepper_y:true};sim.publish()`); await p.see('motors are on'); await p.tap('Cancel calibration'); await p.see(AWAY); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.see('The X and Y motors are off'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await dockHand(p); await p.tap('Measure dock'); await p.see('1 dock measured', 20000);
  // nobody knows there, either: that is not "off"
  await p.tap('Done'); await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await p.js(`${SHOWS}={stepper_z:false};sim.publish()`); await p.see('Couldn’t read whether'); eq(/The X and Y motors are off/.test(await p.text()), false, 'not said'); await p.find('Turn motors off'); await p.look('dock-aside-unknown');
});
await test('243: an object is never skipped by its neighbor', 'page&narrow&speed=2&scene=print', async (p) => {
  const NAME = 'UTILITY_WALL_BRACKET_MOUNT_LEFT_HAND_VERSION_2026_ID_0_COPY_', set = (mix) => p.js(`sim.o.exclude_object={...sim.o.exclude_object,excluded_objects:[],objects:[0,1,2,3,4,5].slice(0,${mix ? 6 : 4}).map((i)=>${mix}&&i<2?{name:'PLACED_'+i,center:[85+i*60,100],polygon:[[70+i*60,85],[100+i*60,85],[100+i*60,115],[70+i*60,115]]}:{name:'${NAME}'+i})};sim.publish()`);
  const over = (label) => p.js(`(()=>{const out=[];for(const b of document.querySelectorAll('.olist button')){b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!b.contains(h))out.push(b.innerText.slice(0,40)+' -> '+(h?.closest('button')?.dataset.act||h?.className||h?.tagName))}return out})()`);
  await p.see('Printing'); for (const [w, h, touch] of [[390, 844, true], [844, 390, true], [1280, 720, true]]) for (const mix of [false, true]) for (const big of [false, true]) {
    await p.size(w, h, touch); await set(mix); await p.js(`dockside.set({object:null});dockside.acts.viewbed('cable_clip_4x.gcode');document.getElementById('big')?.remove();${big ? `document.head.insertAdjacentHTML('beforeend','<style id="big">.olist .chip{font-size:34px!important}</style>')` : ''}`); await sleep(500);
    const what = `${w}x${h}${mix ? ', some placed' : ''}${big ? ', large text' : ''}`, first = `${NAME}${mix ? 2 : 0}`; await p.js(`dockside.acts.object('${first}')`); await p.see('Skip this object'); await sleep(250); if (w < 1000) eq((await shape(p))[0], h > w ? 'narrow' : 'narrow low', what); await p.js('scrollTo(0,99999)'); await sleep(150); eq(await over(), [], `${what}: each name is what a finger gets`);
    // a finger that rests on the last name: that one is chosen, or nothing, and nothing is skipped
    const b = await p.js(`(()=>{const l=[...document.querySelectorAll('.olist button')].at(-1);l.scrollIntoView({block:'nearest'});const r=l.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); await p.touch(b.x, b.y, 770); await sleep(300); eq(await p.js('sim.o.exclude_object.excluded_objects'), [], `${what}: nothing is skipped`); if (!big) await p.shot(`bed-names-${w}${mix ? '-mixed' : ''}`);
  }
  // the control: the one that is chosen, by its own button
  await p.size(390, 844, true); await p.js(`document.getElementById('big')?.remove();dockside.set({object:null});dockside.acts.viewbed('cable_clip_4x.gcode');dockside.acts.object('${NAME}3')`); await p.see('Skip this object'); await sleep(300); await p.tap('Skip this object'); await sleep(500); eq(await p.js('sim.o.exclude_object.excluded_objects'), [`${NAME}3`], 'that one'); await p.size(1280, 720, true);
});
await test('244: a trend belongs to the tool and the target that are shown', 'speed=4', async (p) => {
  const row = () => p.js(`(()=>{const r=document.querySelector('.hrow');return [r.querySelector('h2').innerText,r.querySelector('span').innerText.trim(),r.querySelector('svg')?.getAttribute('aria-label')||'']})()`);
  await p.js(`(async()=>{const {trail}=await import(performance.getEntriesByType('resource').map((r)=>r.name).find((n)=>/screens\\/heat\\.js/.test(n)));window.trail=trail;window.fill=(n,v,to)=>{trail.length=0;for(let i=60;i>0;i--)trail.push({t:Date.now()-i*3000,n,nozzle:[v,to],bed:[24,0],chamber:[24,null]})}})()`); await p.js(`sim.hold(3);sim.o.extruder.temperature=210;sim.o.extruder.target=210;sim.publish();fill(3,210,210);dockside.acts.readings('heat')`); await sleep(400); eq((await row()).slice(0, 2), ['Nozzle T3', 'Steady at target'], 'as long as it is so');
  // between two samples: another tool
  await p.js(`fill(3,210,210);sim.hold(5);sim.o.extruder.temperature=92;sim.o.extruder.target=235;sim.publish()`); await sleep(310); let [t, says, aria] = await row(); eq([t, says], ['Nozzle T5', 'Collecting readings'], 'nothing is known of T5 yet'); if (/210/.test(aria) && !/T3/.test(aria)) throw new Error(`the range of T3 is told as that of T5: ${aria}`); await p.look('trend-new-tool');
  // ... and the same tool with another target
  await p.js(`sim.hold(3);sim.o.extruder.temperature=210;sim.o.extruder.target=210;sim.publish();fill(3,210,210)`); await sleep(400); eq((await row())[1], 'Steady at target', 'again'); await p.js(`fill(3,210,210);sim.o.extruder.target=250;sim.publish()`); await sleep(310); eq((await row())[1], 'Collecting readings', 'the target is new'); await p.js(`sim.o.extruder.target=0;sim.publish()`); await sleep(400);
  // enough of the new one: said again
  await p.js(`sim.hold(5);sim.o.extruder.temperature=235;sim.o.extruder.target=235;sim.publish();fill(5,235,235)`); await sleep(400); [t, says, aria] = await row(); eq([t, says], ['Nozzle T5', 'Steady at target'], 'when there is something to say');
});
// --- a second look at 232 to 244: the same faults, one step further on --------------------------------------
await test('232: a home, a tool change and a move that come after a print has begun are refused by the printer', 'speed=4', async (p) => {
  const no = (l) => p.js(`sim.script(${JSON.stringify(l)}).then(()=>'',(e)=>e.message)`), ALL = ['SCREEN_HOME', 'SCREEN_PICK TOOL=1', 'SCREEN_PARK', 'SCREEN_MOVE X=1', 'SCREEN_FEED TOOL=3 LENGTH=5'], all = async (re, what) => { for (const l of ALL) if (!re.test(await no(l))) throw new Error(`${what}: ${l} is not refused`); };
  await p.js('sim.hostJob(true)'); await all(/print from a host/, 'a computer prints'); await p.js('sim.hostJob(false)'); await p.js(`void sim.script('COLD_PULL TOOL=1')`); await sleep(400); await all(/cold pull is waiting/, 'a cold pull'); await p.js(`void sim.script('_COLD_PULL_ABORT')`); await sleep(300);
  // this screen sends one while its notices are late: what the printer says of it is shown, and the print keeps its heat
  await quiet(p, `sim.o.extruder.target=230;sim.o.heater_bed.target=80;sim.hostJob(true)`); await p.js(`dockside.acts.pickup('1')`); await p.see('do this while a print from a host is running'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [230, 80], 'its heat');
});
const SYNC = `(async()=>{const m=await import('./store.js');await m.syncPlate()})()`, given = async (p) => { await p.js(`${GIVEN_UP};sim.publish()`); await p.js(SYNC); await sleep(500); }, soonDue = (p, ms = 80000) => TILL(p, ms), CLEAR = 'Is the printhead clear of the docks?';
await test('232: no answer to a question of the printer brings the head out of a dock by a home', 'speed=4', async (p) => {
  await ear(p); for (const [ask, re] of [['COLD_PULL TOOL=1', '/_COLD_PULL_PICK/'], ['CHANGE_FILAMENT TOOL=1 FILAMENT=PLA', '/_CHANGE_FILAMENT_LOAD/']]) {
    await p.js(`void sim.script('${ask}')`); await till(p, '!!dockside.s.prompt', 20000); await sleep(900); await given(p); await p.js('ran.length=0'); await p.tap('Continue'); await p.see(CLEAR); await sleep(300); eq([await ran(p, re), await p.js('sim.o.toolhead.homed_axes')], [[], ''], ask); await p.look('head-over-question');
    await p.ready('It’s clear'); await p.tap('It’s clear'); await sleep(300); eq(await p.js('sim.db.plate.dock'), null, 'said'); await p.tap(ask.startsWith('COLD') ? 'Stop' : 'Abort'); await p.see('Ready', 20000); await sleep(600);   // (the way out is open)
  }
});
await test('232: ... nor does the answer about an unknown nozzle, and with the motors on it is not "clear"', 'speed=4&port=before', async (p) => {
  await ear(p); await refuse(p, '/database.*plate/'); await p.js(`sim.up=false;sim.emit('close');sim.o.toolhead.homed_axes='';sim.xy(false);Object.assign(sim.o.indx_toolchanger,{state:'unknown_nozzle',tool:-1});sim.start()`); await again(p); await p.js(`ran.length=0;dockside.acts.guess('3')`); await p.ready('Park in dock 3', 8000); await p.tap('Park in dock 3'); await p.see(CLEAR); eq(await ran(p, '/PARK|G28|SCREEN_/'), [], 'it is asked first, where it can be seen');
  await p.js(`no=false;sim.o.indx_toolchanger.state='ok';sim.o.indx_toolchanger.tool=3;sim.publish()`); await p.js(`dockside.acts.sheet()`); await given(p); await p.see(AWAY); await p.js(`sim.xy(true);sim.publish();void sim.script('COLD_PULL TOOL=1')`); await till(p, '!!dockside.s.prompt', 20000); await sleep(900); await p.tap('Continue'); await p.see(CLEAR); await p.see('The X and Y motors are on'); await dead(p, 'It’s clear'); await p.look('head-motors-on');
  await p.js('dockside.acts.headclear()'); eq(await p.js('sim.db.plate.dock'), 2, 'nobody has moved it'); await p.js('ran.length=0'); await p.tap('Turn motors off'); await p.see('A cold pull is waiting'); eq([await ran(p, '/^_SCREEN_CHECK/'), await ran(p, '/SET_STEPPER_ENABLE/'), await p.js('sim.o.stepper_enable.steppers.stepper_x')], [['_SCREEN_CHECK'], [], true], 'the printer has the last word');
  // the question goes first, and then they go off.  (the page has said it for long enough: it isn't said again)
  await sleep(1300); await p.tap('Back'); await sleep(600); await p.tap('Stop'); await p.see('The X and Y motors are on', 20000); await p.ready('Turn motors off', 9000); await p.tap('Turn motors off'); await p.see('The X and Y motors are off'); await p.js(`dockside.acts.headask()`); await p.ready('It’s clear'); await p.tap('It’s clear'); await sleep(300); eq(await p.js('sim.db.plate.dock'), null, 'now it is');
});
await test('232: a note of a dock that is kept late does not go over a newer one', 'speed=4&port=before', async (p) => {
  await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await p.ready('It’s in the middle'); await refuse(p, '/post_item.*plate/'); await p.tap('It’s in the middle'); await sleep(400); eq(await p.js('sim.db.plate.dock'), 2, 'not written');
  await p.js(`sim.up=false;sim.emit('close')`); await sleep(300); await p.js(`no=false;sim.db.plate={...sim.db.plate,dock:3};sim.o.toolhead.homed_axes='';sim.xy(false);sim.start()`); await again(p); await p.see(/Move the printhead away from dock\s3/); await sleep(1500); eq(await p.js('sim.db.plate.dock'), 3, 'what another screen has noted since');
  // (its own is written then)
  await p.js(`sim.db.plate={...sim.db.plate,dock:3}`); await refuse(p, '/post_item.*plate/'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await sleep(300); await p.js(`sim.up=false;sim.emit('close')`); await sleep(300); await p.js('no=false;sim.start()'); await again(p); await till(p, 'sim.db.plate.dock===null', 9000);
});
await test('232: "It’s clear" is over for the page behind the printer’s own setup, too', 'speed=1', async (p) => {
  await given(p); await p.see(AWAY); await p.js(`(async()=>{await sim.script('CALIBRATE_PRINTER')})()`); await p.see('Calibrate the printer'); await p.js(`void sim.script(dockside.s.prompt.footer.concat(dockside.s.prompt.groups.flat()).find((b)=>b.label==='Start').gcode)`); await p.see('1 of 9'); await sleep(700); await p.tap('Start'); await p.see(CLEAR); await p.ready('It’s clear'); await p.tap('It’s clear'); await sleep(400); eq(await p.js('dockside.ui.cal?.state'), 'intro', 'the head is out'); await sleep(300); await p.tap('Start'); await sleep(700); eq(AWAY.test(await p.text()), false, 'not said while it homes');
});
await test('232: a print that is due, and hands that are not done', 'speed=6&port=before', async (p) => {
  const file = () => armed157(p), left = (js) => p.js(`${js};sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish()`);
  // a dock is being measured: the printer refuses a start itself
  await sched157(p); await soonDue(p); await dockHand(p); await sleep(6500); eq([await file(), await p.js('dockside.s.errors.length')], ['cable_clip_4x.gcode', 0], 'it is not canceled for that'); await p.js(`dockside.acts.dockabort()`); await p.see(AWAY); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await sleep(300); await p.js(`dockside.acts.go('home')`);
  // the printer's own setup has left the head in one
  await left(`sim.keep('calibrate_aside',1)`); await p.see('can’t start while the printhead may be in a dock', 15000); await p.see('Tap Resume setup on the Home page, then schedule it again'); eq(await file(), '', 'canceled, for what it is'); await p.look('late-setup-left'); await p.tap('OK');
  await p.js(`sim.keep('calibrate_aside',0);sim.o.toolhead.homed_axes='xyz';sim.publish()`); await sleep(2000); await sched157(p); await p.js(`sim.keep('calibrate_screws',1);sim.publish()`); await p.see('dock screws are still tight'); await sleep(6000); eq(await file(), 'cable_clip_4x.gcode', 'there is time'); await soonDue(p); await p.see('can’t start while the dock screws are tight', 15000);
});
await test('232: ... also one that was set at a console', 'speed=6&port=before', async (p) => {
  await p.js(`sim.keep('calibrate_aside',1);sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish()`); await sleep(400); await p.js(`void sim.script('PRINT_AFTER FILE=cable_clip_4x.gcode MINUTES=1')`); await p.see('can’t start while the printhead may be in a dock', 15000); eq(await armed157(p), '', 'it would home in there');
});
await test('232: whether the head is in a dock can not be read: asked in time, and no reason to cancel', 'speed=4&port=before', async (p) => {
  await sched157(p); await p.js(`sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish()`); await soonDue(p); await refuse(p, '/database.*"plate/'); await p.js(`sim.up=false;sim.emit('close');sim.start()`); await again(p); await p.js(`dockside.s.errors=[];dockside.acts.plateok()`); await p.see(CLEAR, 9000); await sleep(6500); eq(await armed157(p), 'cable_clip_4x.gcode', 'it stays'); await p.ready('It’s clear'); await p.tap('It’s clear'); await sleep(400); await p.gone('check the printhead'); await sleep(1500); eq((await p.text()).includes(CLEAR), false, 'once');
});
await test('232: a print is taken back for what is so now', 'speed=4&port=before', async (p) => {
  await ear(p); await sched157(p); await p.js(`(()=>{const c=sim.PRINT_AFTER;window.block=true;sim.PRINT_AFTER=async(a)=>{if(a.CANCEL&&block)throw new Error('Busy');return c.call(sim,a)}})()`); await given(p); await p.see('It may still start by itself', 12000); await p.tap('OK'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await sleep(300); await refuse(p, '/get_item.*plate/'); await p.js('block=false;ran.length=0'); await sleep(6500);
  eq([await armed157(p), await ran(p, '/CANCEL/'), await p.js('dockside.s.errors.length')], ['cable_clip_4x.gcode', [], 0], 'the head is out: it stays, also when the record can not be read');
});
await test('232: what stands between somebody and "Resume setup" is said', 'speed=8', async (p) => {
  await sched157(p); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.see('needs a clear plate', 15000); await p.js(`sim.keep('calibrate_screws',1);sim.publish()`); await sleep(1500); await p.tap('Plate is clear'); await p.see('Close the last print on the Home page, then tap Resume setup'); await p.tap('Close'); await p.see('Resume setup');
});
await test('232: a slow answer about the motors takes no button away', 'speed=4', async (p) => {
  await dockHand(p); await p.js(`sim.o.stepper_enable.steppers={stepper_z:false};sim.publish();(()=>{const c=sim.answer.bind(sim);window.asked=0;sim.answer=async(m,q)=>{if(m==='printer.objects.query'&&/stepper_enable/.test(JSON.stringify(q))){asked++;await new Promise(r=>setTimeout(r,2500))}return c(m,q)}})()`); let off = 0; for (let i = 0; i < 60; i++) { await sleep(120); if (await p.js(`[...document.querySelectorAll('.acts button')].find((b)=>/Cancel cal/.test(b.innerText)).disabled`)) off++; } eq([off, await p.js('asked>0')], [0, true], 'it can be canceled all the time');
});
await test('234: a printer that has not said which commands it has is asked again, and looks itself', 'speed=4', async (p) => {
  await ear(p); await p.js(`(()=>{const a=sim.answer.bind(sim);window.noHelp=true;sim.answer=async(m,q)=>{if(m==='printer.gcode.help'&&noHelp)throw new Error('Busy');return a(m,q)}})();dockside.s.cmds=null;sim.up=false;sim.emit('close');sim.start()`); await again(p); eq(await p.js('dockside.s.cmds===null'), true, 'not known');
  await p.js(`sim.o.extruder.target=215;sim.o.heater_bed.target=70;sim.publish()`); await sleep(200); await p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&/TURN_OFF/.test(t)){on=false;sim.hostJob(true)}return c(t)}})();dockside.acts.cooldown()`); await sleep(900); eq([await ran(p, '/TURN_OFF/'), await p.js('sim.o.heater_bed.target')], [[], 70], 'a print of a computer keeps its heat'); await p.js('noHelp=false'); await till(p, `!!dockside.s.cmds?.has('_SCREEN_CHECK')`, 20000);
});
await test('234: heat that stays on is said, whatever the reason', 'speed=4', async (p) => {
  const cool = (js) => p.js(`(async()=>{const S=await import('./store.js');sim.o.heater_bed.target=85;sim.publish();await new Promise(r=>setTimeout(r,200));${js};await S.coolAfter({bed:85})})()`);
  await cool(`dockside.s.cmds.delete('_SCREEN_CHECK');const a=sim.answer.bind(sim);window.n=0;sim.answer=async(m,q)=>{if(m==='printer.objects.query'&&n++>0)throw new Error('Timeout');return a(m,q)}`); await p.see('Heaters weren’t turned off'); await p.see('Tap Cool down on the Home page'); eq(await p.js('sim.o.heater_bed.target'), 85, 'nobody knows if a print has it'); await p.look('heat-stays');
  await p.js(`dockside.s.errors=[];dockside.s.cmds.add('_SCREEN_CHECK');n=0`); await cool('n=1'); await sleep(400); eq([await p.js('sim.o.heater_bed.target'), await p.js('dockside.s.errors.length')], [0, 0], 'a printer that looks itself is asked all the same');
});
const FDBROLL = `{type:'PLA',name:'Galaxy Black',vendor:'Prusament',color:'#2f3137',left:853,db:{filament:'fdb-pla-1',spool:'sp-1'}}`, bridge = (p, js) => p.js(`(()=>{const a=sim.answer.bind(sim);window.inv=0;sim.answer=async(m,q)=>{if(m==='server.extensions.request'){inv++;${js}}return a(m,q)}})()`), withRoll = async (p) => { await ear(p); await p.js(`sim.keepSpool(0,${FDBROLL});dockside.s.spools[0]=${FDBROLL};dockside.set({})`); await sleep(500); }, isOff = (p, l) => p.js(`[...document.querySelectorAll('.acts button')].find((b)=>b.innerText.includes(${JSON.stringify(l)}))?.disabled??null`);
await test('235: Start says that it waits for the filament amounts, and is over when somebody leaves', 'speed=4&fdb=on', async (p) => {
  await withRoll(p); await openFile(p, 'm600_test.gcode'); await bridge(p, 'await new Promise(f=>setTimeout(f,2500))'); await p.tap('Start print'); await p.see('Checking the filament amounts'); eq(await isOff(p, 'Start print'), true, 'one start at a time'); await p.look('start-waits');
  await p.js(`dockside.acts.go('control')`); await sleep(3500); eq(await ran(p, '/SDCARD_PRINT/'), [], 'nobody waits for a print any more'); await p.see('didn’t start because you left the page'); await p.tap('OK'); await openFile(p, 'm600_test.gcode'); await p.tap('Start print'); await p.see('Preparing', 9000); eq((await ran(p, '/SDCARD_PRINT/')).length, 1, 'and who stays gets it');
});
await test('235: a bridge that hangs holds a start up for some seconds, and a slow reading of it not at all', 'speed=4&fdb=on', async (p) => {
  await withRoll(p); await openFile(p, 'm600_test.gcode'); await bridge(p, `if(!q.arguments?.refresh)return a(m,q);await new Promise(()=>{})`); await p.js(`void import('./store.js').then((S)=>S.readFdb(true))`); await sleep(200); const t = Date.now(); await p.tap('Start print'); await p.see('Preparing', 4000); eq(Date.now() - t < 4000, true, 'what the bridge has is enough');
  await p.js(`sim.finish('cancelled');sim.publish()`); await p.see('Canceled'); await sleep(600); await p.tap('Close'); await p.js('dockside.acts.plateok()'); await sleep(300); await openFile(p, 'm600_test.gcode'); await bridge(p, 'await new Promise(()=>{})'); await p.js('ran.length=0'); await p.tap('Start print'); await p.see('Review them before continuing', 9000); await p.see('g when last read'); eq(await ran(p, '/SDCARD_PRINT/'), [], 'said first'); await sleep(300); await p.tap('Start print'); await p.see('Preparing', 5000);
});
const waitsPlate = async (p, f = 'm600_test.gcode') => { await openFile(p, f); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); await sleep(400); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`); await sleep(400); await p.js('ran.length=0'); };
await test('235: a print that waits for the plate is set by the amounts of now', 'speed=4&fdb=on', async (p) => {
  const less = (g) => `for(const f of sim.fdb.items)for(const x of f.spools)if(x.id==='sp-1')x.left_g=${g};sim.notify('notify_agent_event',{agent:'filament_db',event:'inventory',data:{}})`;
  // the last question before it is sent: less is told of just then, and what is there comes later
  await withRoll(p); await waitsPlate(p); await p.js(`(()=>{const a=sim.answer.bind(sim);let on=true,slow=false;sim.answer=async(m,q)=>{if(m==='printer.objects.query'&&q.objects['gcode_macro PRINT_AFTER']&&on){on=false;slow=true;${less(1)}}const r=await a(m,q);if(m==='server.extensions.request'&&slow){slow=false;await new Promise(f=>setTimeout(f,1200))}return r}})()`); await p.tap('Plate is clear'); await p.see('amounts are still being updated', 9000); eq([await ran(p, '/PRINT_AFTER FILE/'), await p.js('dockside.s.plate.wait?.file')], [[], 'm600_test.gcode'], 'it goes on waiting'); await p.tap('OK'); await sleep(1500); await p.js('dockside.acts.plateok()'); await p.see('low filament', 9000); eq(await ran(p, '/PRINT_AFTER FILE/'), [], 'and is not set with too little');
});
await test('235: ... and not by amounts of before without a word', 'speed=4&fdb=on', async (p) => {
  await withRoll(p); await waitsPlate(p); await bridge(p, `throw new Error('Timeout')`); await p.tap('Plate is clear'); await p.see('Couldn’t check how much filament is left on T0', 9000); eq([await ran(p, '/PRINT_AFTER FILE/'), await p.js('dockside.s.plate.wait?.file')], [[], 'm600_test.gcode'], 'it waits');
  // (somebody who has seen "when last read" and schedules it: then it is not held up for that)
  await p.tap('OK'); await p.js(`dockside.acts.unwait()`); await sleep(400); await openFile(p, 'm600_test.gcode'); await p.see('when last read'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled', 15000); await sleep(400); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait`); await sleep(400); await p.js('ran.length=0'); await p.tap('Plate is clear'); await till(p, `!!sim.o['gcode_macro PRINT_AFTER'].file`, 15000);
});
await test('236: a print that waits is judged by the tools of its slicer, not by those chosen on its page', 'speed=4', async (p) => {
  await ear(p); await waitsPlate(p, 'cable_clip_4x.gcode'); const choose = async () => { await openFile(p, 'cable_clip_4x.gcode'); await p.js(`dockside.acts.maptool('1')`); await p.tap('0 PLA'); await p.tap('Done'); await p.js(`dockside.acts.go('home')`); await sleep(300); }, docks = async (n) => { await p.js(`sim.o.indx_toolchanger.docks=Array.from({length:8},(_,i)=>i===${n}?null:[i,1]);sim.publish()`); await sleep(400); };
  await docks(1); await choose(); await p.tap('Plate is clear'); await p.see('T1’s dock isn’t measured', 9000); eq(await ran(p, '/PRINT_AFTER FILE/'), [], 'T1 is what it prints with'); await p.js(`dockside.acts.sheet();dockside.acts.go('home')`); await docks(-1); await waitsPlate(p, 'cable_clip_4x.gcode'); await docks(0); await choose(); await p.tap('Plate is clear'); await p.see('is scheduled', 9000); eq((await ran(p, '/PRINT_AFTER FILE/')).length, 1, 'T0 has no part in it');
});
await test('237: an offset setting that could not be read hides no empty tool', 'speed=4', async (p) => {
  await p.js(`sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===1);sim.publish()`); await sleep(300); await sched157(p); await refuse(p, '/objects.query.*settings/'); await p.js(`if(!sim.o.configfile)sim.o.configfile={settings:{},save_config_pending:false,save_config_pending_items:{}};sim.up=false;sim.emit('close');sim.start()`); await again(p); await till(p, `dockside.s.stalePolicy==='failed'`, 20000);
  await p.js(`sim.o.filaments.loaded=sim.o.filaments.loaded.map((x,i)=>i===2?'---':x);sim.o.indx_filament_sensors.filament_detected=sim.o.indx_filament_sensors.filament_detected.map((x,i)=>i===2?false:x);sim.publish()`); await soonDue(p); await p.see('no longer matches the tools (T2: Empty)', 15000); eq(await armed157(p), '', 'it does not start with an empty tool');
});
await test('233: the tools of a print go back also when it is closed at once, or the printer is not ready to', 'speed=4&scene=print&port=before', async (p) => {
  const MAP = `Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[[1,2]]});sim.publish()`, back = () => till(p, '!sim.o.indx_tool_mapping.enabled', 12000), again = async () => { await p.sim('print'); await p.see('Time left', 15000); await sleep(400); await p.js(MAP); await sleep(500); };
  await p.see('Time left'); await p.js(MAP); await sleep(600); await p.js(`window.moves=true;Object.defineProperty(sim.o.idle_timeout,'state',{enumerable:true,configurable:true,get:()=>moves?'Printing':'Ready',set(){}});sim.finish('complete');sim.publish()`); await p.see('Finished'); await sleep(500); await p.tap('Close'); await sleep(400); eq(await p.js('sim.o.indx_tool_mapping.enabled'), true, 'not while it moves'); await p.js(`moves=false;sim.publish()`); await back(); await p.js(`delete sim.o.idle_timeout.state;sim.o.idle_timeout.state='Ready'`);
  await again(); await p.js(`(()=>{const a=sim.answer.bind(sim);let on=true;sim.answer=async(m,q)=>{if(on&&m==='printer.objects.query'){on=false;throw new Error('Timeout')}return a(m,q)}})();sim.finish('complete');sim.publish()`); await back();
  await again(); await p.js(`Object.assign(sim.o['gcode_macro LOAD_FILAMENT'],{waiting:true,tool:3});sim.finish('complete');sim.publish()`); await sleep(1500); eq([await p.js('sim.o.indx_tool_mapping.enabled'), await p.js('dockside.s.errors.length')], [true, 0], 'refused, and nobody has to read that'); await p.js(`sim.o['gcode_macro LOAD_FILAMENT'].waiting=false;sim.publish()`); await back();
});
const noReads = (p) => p.js(`window.no=true;(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(no&&m==='server.database.get_item'&&q.key==='tool_spools')throw new Error('Timeout');return a(m,q)}})()`), ONE = [['fdb-pla-2', 'sp-3'], ['fdb-pla-2', null]], MINE = [[null, null], ['fdb-pla-2', 'sp-3']], Q241 = 'speed=8&fdb=on&scene=print&slots=';
await test('241: where a roll is becomes known: it is this tool’s, with its weight, and nothing is left to read', `${Q241}1`, async (p) => {
  await m600(p); await noReads(p); await m600end(p); await p.see('Check the spool in T1', 20000); await p.js('no=false'); await till(p, `dockside.s.spools[1]?.db?.spool==='sp-3'`, 12000); await sleep(900); eq([await rolls(p), await p.js('dockside.s.errors.length'), await p.js(`import('./ui.js').then((U)=>U.tool(1).left)`)], [MINE, 0, 238], 'settled'); eq(await p.js(`sim.o.filaments.slots[1].spool_id`), 'sp-3', 'the printer knows it, too'); await p.gone('Check the spool in T1');
});
await test('241: ... also when every answer takes four seconds', `${Q241}0`, async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.database.get_item'&&q.key==='tool_spools')await new Promise(f=>setTimeout(f,4200));return a(m,q)}})()`); await m600end(p); await p.see('Check the spool in T1', 20000); for (let i = 0; i < 60 && JSON.stringify(await rolls(p)) !== JSON.stringify(MINE); i++) await sleep(500); eq(await rolls(p), MINE, 'an answer is an answer');
});
await test('241: ... also when the page was loaded anew since', `${Q241}0`, async (p) => {
  await m600(p); await noReads(p); await m600end(p); await p.see('Check the spool in T1', 20000); await till(p, `Object.values(sim.db.tool_spools||{}).some((x)=>x?.spool?.db?.maybe==='sp-3')`, 9000); const kept = await p.js('JSON.stringify(sim.db.tool_spools)');
  const q = await open('speed=4&fdb=on', process.env.DOCKSIDE); try { await q.js(`sim.db.tool_spools=${kept};sim.notify('notify_agent_event',{});void import('./store.js').then((S)=>S.readSpools())`); await till(q, `dockside.s.spools[1]?.db?.spool==='sp-3'`, 12000); eq(await rolls(q), MINE, 'any screen settles it'); } finally { await q.close(); }
});
await test('241: a roll that could be written only later, and is in another tool by then', `${Q241}0`, async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{if(no&&m==='server.database.post_item'&&/tool_spools/.test(q.key))throw new Error('Timeout');return a(m,q)}})()`); await m600end(p); await p.see('Filament not saved', 20000); await p.js(`sim.keepSpool(0,${green});dockside.s.errors=[];no=false`); await p.see('has been assigned to T0 meanwhile', 15000); await sleep(600); eq(await rolls(p), ONE, 'one roll, one tool');
});
await test('241: ... or the connection went while it was written', `${Q241}0`, async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);let on=true;sim.answer=async(m,q)=>{if(on&&m==='server.database.post_item'&&/^tool_spools\\.1_/.test(q.key)&&q.value?.spool?.db?.spool==='sp-3'){on=false;sim.up=false;sim.emit('close');sim.keepSpool(0,${green});setTimeout(()=>sim.start(),1500);throw new Error('Not connected')}return a(m,q)}})()`); await m600end(p); await p.see('has been assigned to T0 meanwhile', 30000); await sleep(600); eq(await rolls(p), ONE, 'one roll, one tool');
});
await test('241: ... or the look after it was refused', `${Q241}0`, async (p) => {
  await m600(p); await p.js(`(()=>{const a=sim.answer.bind(sim);let on=true;window.no=false;sim.answer=async(m,q)=>{if(no&&m==='server.database.get_item'&&q.key==='tool_spools')throw new Error('Timeout');const r=await a(m,q);if(on&&m==='server.database.post_item'&&/^tool_spools\\.1/.test(q.key)&&q.value?.spool?.db?.spool==='sp-3'){on=false;sim.keepSpool(0,${green});no=true;setTimeout(()=>{no=false},4000)}return r}})()`); await m600end(p); await p.see('has been assigned to T0 meanwhile', 30000); await sleep(600); eq(await rolls(p), ONE, 'one roll, one tool');
});
await test('241: what another screen has said of the tool since stays', `${Q241}0`, async (p) => {
  await m600(p); await noReads(p); await m600end(p); await p.see('Check the spool in T1', 20000); await sleep(500); await p.js(`sim.up=false;sim.emit('close');no=false;sim.keepSpool(1,{type:'PLA',name:'Prusament PLA Jungle Green',vendor:'Prusament',color:'#2e7d4f',same:true,db:{filament:'fdb-pla-2'}});setTimeout(()=>sim.start(),1500)`); await sleep(9000); eq([(await rolls(p))[1], await p.js('dockside.s.errors.length')], [['fdb-pla-2', null], 0], 'a roll that is on no list, and the message is over');
});
await test('242: the picture of a dock points nowhere unless somebody may push', 'speed=4', async (p) => {
  const way = () => p.js(`!!document.querySelector('.way')`); await cal(p, '3 Docks'); await p.tap('2'); await p.tap('5'); await p.tap('Measure 2 docks'); await till(p, `dockside.ui.cal?.state==='hand'`, 20000); await p.see('Push the printhead'); await p.ready('Measure dock'); eq(await way(), true, 'push'); await p.tap('Measure dock'); await till(p, `dockside.ui.cal?.state==='next'`, 15000); await sleep(400); eq(await way(), false, 'measured, and the motors are on');
  await p.js(`(()=>{const r=sim.run.bind(sim);sim.run=async(l)=>{if(/^INDX_DOCK_CALIBRATE/.test(l))throw new Error('Dock 5: no such thing');return r(l)}})()`); await p.tap('Continue to dock 5'); await till(p, `dockside.ui.cal?.state==='failed'`, 15000); await sleep(300); eq(await way(), false, 'nor when it failed');
});
await test('240: the calibration of the sensors does not speak of now when the readings are not', 'speed=4', async (p) => {
  const is = async (x) => { await p.js(`sim.o.indx_filament_sensors.state='${x}';sim.publish()`); await sleep(300); }; await p.js(`dockside.acts.go('care')`); await is('ok'); await cal(p, '1 Filament sensors'); await p.see('shows the current sensor readings'); await is('no_answer'); await p.see('has to answer again before the printer can calibrate'); await p.look('sensors-no-answer'); await is('startup_only'); await p.see('Then restart Klipper before you calibrate'); await p.gone('shows the current sensor readings'); await p.look('sensors-startup');
  await p.tap('All tools loaded'); await p.see('Filament sensors calibrated', 15000); await p.see('restart Klipper, and see that the sensor reads Empty'); await p.look('sensors-startup-done');
});
// === hyiger/dockside#251: the port as it is to become (app/sim/next.js) =========
// The same pages with a printer that looks for itself.  What the port of today does with them is above
const NEXT = `speed=4&port=${AS === 'next' ? AS : '415'}`, PORTS = [[NEXT, ''], ['speed=4&port=414', ' (#414 alone)']], IN = `sim.o.indx_toolchanger.head_in_dock`, asideSent = (p) => ran(p, '/INDX_DOCK_ASIDE/');
await test('251: a dock that was given up: the printer keeps it over a restart, and is told when the head is out', NEXT, async (p) => {
  await ear(p); await dockHand(p); eq(await p.js(IN), 2, 'the printer knows it'); await p.tap('Cancel calibration'); await p.see(AWAY); eq(await p.js(`sim.db.plate?.dock??null`), null, 'no second note of it');
  await p.js('sim.restart()'); await sleep(5000); await p.see(AWAY, 20000); await p.ready('It’s in the middle'); await p.look('dock-next-aside'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away'); eq([await asideSent(p), await p.js(IN)], [['INDX_DOCK_ASIDE DOCK=2'], null], 'told');
  await p.js('dockside.acts.home()'); await p.see('Is the plate clear?'); await p.ready('Plate is clear'); await p.tap('Plate is clear'); await till(p, `sim.o.toolhead.homed_axes==='xyz'`, 15000);   // (Klipper has started again, and nobody knows)
});
await test('251: ... and as long as the printer does not take that, the question stays', NEXT, async (p) => {
  // (#303: what the printer refuses it with ends in a direction for a hand, and is kept for hours.  So it is said in Dockside's own words, without one)
  await ear(p); await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await atScript(p, '/INDX_DOCK_ASIDE/', 'sim.xy(true)'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.see('The printer turned them off. Nothing was confirmed'); eq(await p.js('dockside.s.errors.length'), 1, 'said once'); eq((await p.text()).includes('INDX_DOCK_ASIDE'), false, 'no command to type'); eq(await p.js(`[${IN},sim.o.stepper_enable.steppers.stepper_x]`), [2, false], 'the printer has turned them off'); await p.js('dockside.s.errors=[];dockside.set({})'); await p.see(AWAY); await p.js(`ran.length=0;dockside.acts.start('cable_clip_4x.gcode')`); await sleep(800); eq([await moves(p), await p.js('sim.printing')], [[], false], 'no print');
  await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await till(p, `${IN}===null`); await p.gone('Move the printhead away');
});
await test('251: ... and motors that are on can be turned off first: the printer looks for a print there itself', NEXT, async (p) => {
  const on = `${SHOWS}={...${SHOWS},stepper_x:true,stepper_y:true};sim.publish()`, held = () => p.js(`[${SHOWS}.stepper_x,${SHOWS}.stepper_y]`);
  await ear(p); await dockHand(p); await p.js(on); await p.see('motors are on'); await p.tap('Cancel calibration'); await p.see(AWAY); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.see('The X and Y motors are off'); eq([await held(), await p.js(IN), await p.js('dockside.s.errors.length')], [[false, false], 2, 0], 'off, and the head is where it was');
  // from Control, too
  await p.js(on); await sleep(300); await p.js('ran.length=0;dockside.acts.motors()'); await sleep(500); eq([await held(), await p.js('dockside.s.errors.length'), await ran(p, '/M84/')], [[false, false], 0, ['M84']], 'M84');
  // a print that begins in that moment keeps them, however they are turned off
  for (const [act, re] of [['dockfree', '/SET_STEPPER_ENABLE/'], ['motors', '/M84/']]) {
    await p.js(on); await sleep(300); await atScript(p, re, `Object.defineProperty(sim,'occupied',{configurable:true,get:()=>true})`); await p.js(`dockside.acts.${act}()`); await sleep(700); eq(await held(), [true, true], `${act}: not under a print`); if (act === 'motors') await p.see('not while a print is running or paused'); else await p.see('Print in progress'); await p.js(`delete sim.occupied;dockside.s.errors=[];dockside.set({})`); await sleep(200);
  }
  await p.see(AWAY); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away'); await till(p, `${IN}===null`);
});
await test('251: a dock noted before the printer could keep it is asked for as before', NEXT, async (p) => {
  await ear(p); await p.js(GIVEN_UP); await p.js(`sim.up=false;sim.emit('close');sim.start()`); await p.see(AWAY, 20000); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away'); await till(p, `!sim.db.plate.dock`); eq(await asideSent(p), [], 'the printer has nothing to be told');
});
await test('251: ... and what its setup noted before then is no word of now', NEXT, async (p) => {
  await p.js(`sim.o.save_variables.variables={...sim.o.save_variables.variables,calibrate_aside:1};sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish()`); await sleep(500); await p.js(`dockside.acts.go('home')`); await sleep(300); const t = await p.text(); eq([/Resume setup|Setup stopped|may be in a dock/.test(t)], [false], 'nothing is asked for'); await p.js('dockside.acts.home()'); await till(p, `sim.o.toolhead.homed_axes==='xyz'`, 15000);
});
await test('251: "It’s clear", where a question of the printer hides the page', NEXT, async (p) => {
  await ear(p); await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await p.js('dockside.acts.headask()'); await p.see('Is the printhead clear of the docks?'); await p.ready('It’s clear'); await p.tap('It’s clear'); await till(p, `${IN}===null`); await p.gone('Is the printhead clear'); eq(await asideSent(p), ['INDX_DOCK_ASIDE DOCK=2'], 'told');
});
await test('251: the motors came on while the head was out of hand: the printer asks for the push once more', NEXT, async (p) => {
  await ear(p); await dockHand(p); await atScript(p, '/INDX_DOCK_ACCEPT/', 'sim.xy(true)'); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('wasn’t measured. The X and Y motors were on'); await p.see(PUSH); const words = await p.text(); eq([words.includes('INDX_'), words.split('until it stops').length], [false, 2], 'one set of steps, and no command to type'); await p.look('dock-next-again'); await p.tap('Show printer message'); await p.see('then run INDX_DOCK_ACCEPT'); await p.tap('Hide printer message'); await p.gone('INDX_DOCK_ACCEPT'); eq([await p.js('sim.o.indx_toolchanger.calibrating'), await p.js('dockside.s.errors.length')], [2, 0], 'the same dock waits');
  await sleep(2500); await p.see(PUSH); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); eq([await ran(p, '/INDX_DOCK_ACCEPT/'), await p.js(IN), await asideSent(p)], [['INDX_DOCK_ACCEPT DOCK=2', 'INDX_DOCK_ACCEPT DOCK=2'], null, []], 'measured, and nothing is asked');
});
await test('251: another dock waits by the time the command comes: nothing is measured', NEXT, async (p) => {
  await ear(p); await dockHand(p); const docks = await p.js('JSON.stringify(sim.o.indx_toolchanger.docks)'); await atScript(p, '/INDX_DOCK_ACCEPT/', `sim.o.indx_toolchanger.calibrating=5;sim.publish()`); await p.tap('Measure dock'); await p.see('into dock 5', 9000); eq([await p.js('JSON.stringify(sim.o.indx_toolchanger.docks)') === docks, await p.js('sim.o.indx_toolchanger.calibrating')], [true, 5], 'dock 5 waits still');
});
await test('251: a dock that was found too far away: the head is out, and nobody is asked for it', NEXT, async (p) => {
  await ear(p); await dockHand(p); await p.js('sim.nudge=true'); await p.tap('Measure dock'); await p.see('so nothing was saved', 20000); await p.tap('Show printer message'); await p.see('Nothing was stored'); await sleep(1500); eq([await p.js('dockside.ui.cal.state'), await p.js(IN)], ['failed', null], 'no question');
});
await test('251: ... nor for one where it did not stop', NEXT, async (p) => {
  await ear(p); await dockHand(p); await p.js('sim.missed=true'); await p.tap('Measure dock'); await p.see('didn’t come to a stop', 20000); eq((await p.text()).includes('INDX_'), false, 'no command to type'); await sleep(1500); eq([await p.js('dockside.ui.cal.state'), await p.js(IN)], ['failed', null], 'no question');
});
await test('251: ... but when it did not get out of the dock', NEXT, async (p) => {
  await ear(p); await dockHand(p); await p.js('sim.stuck=true'); await p.tap('Measure dock'); await p.see(AWAY, 20000); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await till(p, `${IN}===null`); eq(await p.js('dockside.ui.cal.state'), 'failed', 'and then what went wrong');
});
await test('251: another screen measures a dock: this one does not ask for the head meanwhile', NEXT, async (p) => {
  await p.js(`dockside.acts.go('home')`); await p.js(`void sim.script('INDX_DOCK_CALIBRATE DOCK=3')`); await p.see('into dock 3', 20000); await p.js(`window.saw=[];setInterval(()=>saw.push([dockside.ui.cal?.state,dockside.s.p.indx_toolchanger.calibrating,dockside.s.p.indx_toolchanger.head_in_dock,dockside.s.p.toolhead.homed_axes,sim.o.indx_toolchanger.calibrating].join()),30);void sim.script('INDX_DOCK_ACCEPT DOCK=3')`); await till(p, `${IN}===null`, 20000); await sleep(1500); eq(await p.js(`[...new Set(saw)].filter((x)=>/aside/.test(x))`), [], 'never');
});
await test('251: a scheduled print and a dock: there is time to move the head until shortly before', NEXT, async (p) => {
  await ear(p); await sched157(p); await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await sleep(2500); eq(await armed157(p), 'cable_clip_4x.gcode', 'kept'); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await till(p, `${IN}===null`); await sleep(1500); eq(await armed157(p), 'cable_clip_4x.gcode', 'and starts as it was to');
  // nobody has moved it, and the time comes
  await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await p.js(LATER(3540)); await till(p, `!sim.o['gcode_macro PRINT_AFTER'].file`, 15000); await p.see('may be in dock 2, so the scheduled print was canceled');
});
await test('251: ... one that this screen knows nothing of is refused by the printer', NEXT, async (p) => {
  await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await p.js(`sim.o['gcode_macro PRINT_AFTER'].file='m600_test.gcode';void sim.late('m600_test.gcode');sim.o['gcode_macro PRINT_AFTER'].file='';sim.publish()`); await p.see("wasn't started: the head may still be in dock 2"); eq(await p.js('sim.printing'), false, 'not started');
});
await test('251: a printer with #414 alone: the dock is noted here, as before', 'speed=4&port=414', async (p) => {
  await ear(p); await sched157(p); eq(await p.js(`[sim.o.indx_toolchanger.head_in_dock===undefined,sim.o.indx_tool_mapping.job]`), [true, null], 'its fields'); await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await till(p, 'sim.db.plate.dock===2'); await till(p, `!sim.o['gcode_macro PRINT_AFTER'].file`, 9000); await p.js('dockside.s.errors=[];dockside.set({})'); await p.ready('It’s in the middle', 9000); await p.tap('It’s in the middle'); await till(p, 'sim.db.plate.dock===null'); eq(await asideSent(p), [], 'it has no command for it');
});
for (const [Q, on] of PORTS) await test(`251: the tools of a print are put back by the printer, and this screen sends nothing${on}`, Q, async (p) => {
  await ear(p); await p.js(`sim.script('M863 M P2 L0\\nM863 E1\\nM864 J A2 B3')`); await p.sim('print'); await p.see('Printing'); eq(await p.js('sim.o.indx_tool_mapping.job!==null'), true, 'they are of this print'); await p.js('ran.length=0'); await cancel(p); await sleep(2500); eq([await ran(p, '/M86[34]/'), await mapping(p)], [[], [false, 0, []]], 'as sliced again');
  // set for the next one, after that: left alone
  await p.js(`sim.script('M863 M P2 L0\\nM863 E1')`); await sleep(2500); eq([await ran(p, '/M863 R/'), await mapping(p)], [[], [true, 2, []]], 'for the next print');
});
for (const [Q, on] of PORTS) await test(`251: another screen has scheduled a print since the last look: it stays${on}`, Q, async (p) => {
  await ear(p); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await atScript(p, '/PRINT_AFTER FILE/', `await sim.PRINT_AFTER({FILE:'m600_test.gcode',MINUTES:'15'})`); await p.tap('1 h'); await p.see('Print wasn’t scheduled', 15000); await sleep(800); eq([await armed157(p), await p.js(`sim.o['gcode_macro PRINT_AFTER'].delay`), await ran(p, '/CANCEL|M86[34]/')], ['m600_test.gcode', 900, []], 'the other one, as it was set');
  // ... or one that was set and canceled: what waits is known no more, and somebody looks again
  await p.js(`dockside.s.errors=[];sim.PRINT_AFTER({CANCEL:'1'})`); await sleep(600); await openFile(p, 'cable_clip_4x.gcode'); await p.tap('Start later'); await atScript(p, '/PRINT_AFTER FILE/', `await sim.PRINT_AFTER({FILE:'m600_test.gcode',MINUTES:'15'});await sim.PRINT_AFTER({CANCEL:'1'})`); await p.tap('1 h'); await p.see('Print wasn’t scheduled', 15000); eq(await armed157(p), '', 'nothing is set');
});
await test('251: the printer’s own setup asks for the head itself, and once', NEXT, async (p) => {
  const middle = "It's in the middle", clear = 'Is the printhead clear of the docks?', quiet = async (what) => { await sleep(2500); const t = await p.text(); eq([AWAY.test(t), t.includes(clear)], [false, false], what); };
  await ear(p); await p.js(`dockside.acts.go('home');void sim.script('CALIBRATE_PRINTER STEP=docks')`); await p.see('2 of 9: Docks'); await sleep(700); await p.tap('Start'); await p.see('Push the head into dock 0', 30000); await sleep(700); await p.tap('Skip dock'); await p.see('Push the head to the middle'); await quiet('its question is the one'); await p.tap(middle); await p.see('Push the head into dock 1', 30000); eq(await asideSent(p), [], 'the setup says it itself');
  // stopped there: the question that says so takes the answer, and no page of this screen asks behind it
  await sleep(700); await p.tap('Stop'); await p.see('Calibration stopped'); await quiet('one question'); await p.look('dock-next-stopped'); await p.tap(middle); await till(p, `${IN}===null`); await quiet('answered'); await p.see('Resume setup');
  // ... or left open: Home says it, also after a restart, and whoever wants to move the head is asked
  await p.tap('Resume setup'); await p.see('Calibration, next: Docks'); await sleep(700); await p.tap('Continue'); await p.see('2 of 9: Docks'); await sleep(700); await p.tap('Start'); await p.see('Push the head into dock 0', 30000); await sleep(700); await p.tap('Stop'); await p.see('Calibration stopped'); await sleep(700); await p.tap('Close'); await p.see('Move the printhead to the center by hand first'); await p.js('sim.restart()'); await sleep(5000); await p.see('Move the printhead to the center by hand first', 20000); await quiet('Home says it'); await p.look('dock-next-home');
  await p.js('ran.length=0;dockside.acts.home()'); await p.see(clear); await p.js('dockside.set({sheet:null});dockside.acts.setup("test")'); await p.see(clear); eq(await ran(p, '/./'), [], 'nothing is sent'); await p.js('dockside.set({sheet:null})');
  // the setup goes on, and asks for it
  await p.tap('Resume setup'); await p.see('Calibration, next: Docks'); await sleep(700); await p.tap('Continue'); await p.see('Push the head to the middle'); await sleep(700); await p.tap(middle); await p.see('2 of 9: Docks'); eq(await p.js(IN), null, 'said');
});
await test('251: a page from before notes the dock, too: the printer’s word goes for it', NEXT, async (p) => {
  await sched157(p); await dockHand(p); await p.tap('Cancel calibration'); await p.see(AWAY); await p.js(`sim.db.plate={...sim.db.plate,dock:2};dockside.s.plate.dock=2;dockside.set({})`); await sleep(300); await p.js(`void sim.script('INDX_DOCK_ASIDE')`); await p.gone('Move the printhead away'); await till(p, `sim.db.plate.dock===null`); await sleep(2500); eq([await armed157(p), await p.js('dockside.s.errors.length')], ['cable_clip_4x.gcode', 0], 'the print stays');
});
for (const [Q, on] of PORTS) await test(`251: two screens set the same print again at once: the first one stays${on}`, Q, async (p) => {
  await ear(p); await sched157(p); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`); await p.js(`dockside.acts.go('home')`); await p.ready('Plate is clear'); await p.js('ran.length=0');
  await p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=async(t)=>{if(on&&/^PRINT_AFTER FILE/m.test(t)){on=false;const w=dockside.s.plate.wait;await c(t);const g=sim.o['gcode_macro PRINT_AFTER'];sim.db.plate={...sim.db.plate,clear:true,wait:null,due:{...w,id:g.id}};sim.publish()}return c(t)}})()`); await p.tap('Plate is clear'); await p.see('Another screen has scheduled this print meanwhile', 15000); await p.see('is scheduled for', 15000); await sleep(1500); eq([await armed157(p), await ran(p, '/CANCEL/'), await p.js('dockside.s.errors.map((x)=>x.title+x.text).join()'), await p.js('dockside.s.plate.wait??null')], ['cable_clip_4x.gcode', [], '', null], 'one is set');
});
for (const [Q, on] of PORTS) await test(`251: a print is scheduled, set again after a full plate, and starts${on}`, Q, async (p) => {
  await ear(p); await sched157(p); const [one] = await ran(p, '/PRINT_AFTER FILE/'); eq(/ AFTER=0$/.test(one), true, one); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`); const id = await p.js(`sim.o['gcode_macro PRINT_AFTER'].id`); await p.js(`dockside.acts.go('home')`); await p.ready('Plate is clear'); await p.tap('Plate is clear'); await till(p, `sim.o['gcode_macro PRINT_AFTER'].file==='cable_clip_4x.gcode'`, 15000); eq((await ran(p, '/PRINT_AFTER FILE/')).at(-1).endsWith(` AFTER=${id}`), true, 'after the one that was taken back');
});
// --- 245 to 247: which file, with which tools, and a print of a computer in the dark ----------------------------
// Files that are there beside those of the simulated printer, all alike but for their folder
const twins = (p, paths, meta = 'm600_test.gcode') => p.js(`(()=>{const P=${JSON.stringify(paths)},a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='server.files.list')return[...P.map((path,i)=>({path,modified:9e9-i,size:1000+i,permissions:'rw'})),...await a(m,q)];if(m==='server.files.metadata'&&P.includes(q.filename))return{...await a(m,{filename:'${meta}'}),filename:q.filename,modified:9e9-P.indexOf(q.filename),size:1000+P.indexOf(q.filename)};return a(m,q)};sim.notify('notify_filelist_changed',{})})()`);
const LEFT = 'a-very-long-folder-name-for-the-parts-of-the-left-side/version-2026-12', TWINS = ['production/cover.gcode', 'prototype/cover.gcode', 'cover.gcode', 'customers/first/rev2/lid.gcode', 'customers/second/rev2/lid.gcode', `${LEFT}/bracket_with_a_long_name.gcode`, `${LEFT.replace('left', 'right')}/bracket_with_a_long_name.gcode`, 'alone/single.gcode'];
for (const [name, q, size] of [['on the display', 'speed=4', null], ['on a phone', 'page&narrow&speed=4', [390, 844, true]]]) await test(`245: files of one name are told apart, ${name}`, q, async (p) => {
  const pic = (name) => (size ? fine(p, name) : p.look(name));
  if (size) await p.size(...size); await ear(p); await twins(p, TWINS); await p.js(`dockside.acts.go('files')`); await p.see('lid'); await sleep(900);
  const tiles = () => p.js(`[...document.querySelectorAll('.f')].slice(0,8).map(b=>[b.querySelector('strong').innerText.trim(),b.querySelector('.in')?.innerText.trim()||'',b.getAttribute('aria-label').split(',')[0]])`), bare = (x) => x.replace('.gcode', '');
  for (const n of [4, 6, 2]) {
    await p.js(`dockside.set({cols:${n}})`); await sleep(200); const l = await tiles(); eq(l.map((x) => x[2]), TWINS.map(bare), 'the whole name for who hears it'); eq(l.map((x) => x[1]).slice(0, 5), ['production', 'prototype', 'top folder', '…/first/rev2', '…/second/rev2'], 'as much as tells them apart');
    if (!l[5][1].includes('left') || !l[6][1].includes('right') || new Set(l.map((x) => x.slice(0, 2).join())).size !== 8) throw new Error(`alike: ${JSON.stringify(l)}`); eq(l[7][1], '', 'and nothing where there is no other'); await pic(`twins-${n}`);
  }
  await p.js('dockside.set({cols:4})'); await p.js(`dockside.acts.lib('name')`); await p.js(`dockside.acts.dir('production')`); await sleep(200); eq((await tiles()).map((x) => x[1]), [''], 'a list of one folder says it already'); await p.js(`dockside.acts.lib('new')`);
  await openFile(p, TWINS[5]); eq((await p.js(`document.querySelector('.path').innerText`)).replace(/\s+/g, ' '), `Folder ${LEFT}`, 'the whole folder'); await pic(`twin-long`);
  await openFile(p, TWINS[0]); await p.see('production'); await p.tap('Start later'); await p.see('scheduling production/cover.'); await pic(`twin-later`); await p.tap('Set time'); await p.see('production/cover starts by itself'); await p.tap('Back'); await p.tap('30 min'); await p.see('production/cover'); await p.see('is scheduled for');
  eq((await ran(p, '/^PRINT_AFTER/')).map((l) => /FILE="([^"]*)"/.exec(l)[1]), [TWINS[0]], 'the one that was chosen'); await p.tap('production/cover'); await p.see('Starts at'); eq((await p.js(`document.querySelector('.dlg .path').innerText`)).replace(/\s+/g, ' '), 'Folder production', 'in the dialog about it'); await pic(`twin-pending`); await p.tap('Back');
  // it waits for the plate: still that one
  await p.js(`(async()=>{await sim.SDCARD_PRINT_FILE({FILENAME:'m600_test.gcode'});sim.publish();await new Promise(r=>setTimeout(r,600));sim.finish('complete');sim.publish()})()`); await p.see('production/cover', 15000); await p.see('needs a clear plate');
});
const PLAN = async (p) => { await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await p.js(`dockside.acts.maptool('0')`); await sleep(200); await p.js(`dockside.acts.mapto('0,2')`); await sleep(100); await p.tap('Switch to T1'); await p.tap('Done'); await p.see('Ready to print'); await p.tap('Start later'); await p.see('Clear the plate'); }, map3 = (p) => p.js(`(({enabled,gcode_to_tool,joins})=>[!!enabled,gcode_to_tool[0],joins])(sim.o.indx_tool_mapping)`), itsTime = (p) => p.js(`(async()=>{const m=sim.o['gcode_macro PRINT_AFTER'],f=m.file;m.file='';await sim.late(f);sim.publish()})()`), dueIn = TILL;
const PLANNED = [true, 2, [[2, 1]]], SLICED = [false, 0, []];
await test('246: a print starts later with the tools and the backup that were chosen for it', 'speed=4', async (p) => {
  await ear(p); await PLAN(p); eq(await p.js(`document.querySelector('.dlg .brief .nums').getAttribute('aria-label')`), 'Tool 0 in the file, T2 in the printer, backup T1', 'what was changed'); await p.look('plan-later'); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400);
  eq([await map3(p), await p.js(`[sim.kept.gcode_to_tool[0],sim.kept.joins]`)], [SLICED, [2, [[2, 1]]]], 'kept with it, and not set for anything else'); await p.tap('runout_test'); await p.see('Starts at'); await p.see('Backup T1, PLA Lipstick Red'); await p.look('plan-pending'); await p.tap('Back');
  await itsTime(p); await p.see('Preparing'); await sleep(3000); eq([await map3(p), await p.js('dockside.s.errors.length')], [PLANNED, 0], 'it prints with them'); await p.js(`sim.finish('complete');sim.publish()`); await p.see('Finished'); await sleep(1500); eq(await map3(p), SLICED, 'and nothing after it does');
});
await test('246: ... also after another print, and with a clear plate again', 'speed=4', async (p) => {
  await ear(p); await PLAN(p); await p.tap('2 h'); await p.see('is scheduled for'); await sleep(400);
  await p.js(`(async()=>{await sim.SDCARD_PRINT_FILE({FILENAME:'m600_test.gcode'});sim.publish()})()`); await p.see('Preparing'); eq(await map3(p), SLICED, 'the other one prints as it is sliced'); await p.js(`sim.finish('complete');sim.publish()`); await p.see('needs a clear plate', 15000); await sleep(600);
  eq(await p.js(`[dockside.s.plate.wait?.plan.to[0],dockside.s.plate.wait?.plan.join]`), [2, { 2: 1 }], 'it waits with them'); await p.tap('runout_test'); await p.see('Backup T1'); await p.see('It needs a clear plate'); await p.look('plan-waits'); await p.tap('Back'); await p.js('ran.length=0'); await p.tap('Plate is clear'); await p.see('is scheduled for', 15000); await sleep(500);
  eq([await map3(p), await p.js(`[sim.kept.gcode_to_tool[0],sim.kept.joins]`), (await ran(p, '/M864 J/'))], [SLICED, [2, [[2, 1]]], ['M864 J A2 B1']], 'set again with them'); await p.js(`dockside.acts.closejob?.()`); await p.js('dockside.acts.sheet("pending")'); await p.see('Backup T1'); await p.tap('Cancel print'); await sleep(600); eq([await armed157(p), await map3(p)], ['', SLICED], 'canceled');
});
await test('246: what was looked at has to be so when it starts', 'speed=4', async (p) => {
  await PLAN(p); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400);
  // another color in the backup: said at once, and only shortly before is it canceled
  await p.js(`dockside.setSpool(1,{type:'PLA',name:'Azure Blue',vendor:'Prusament',color:'#2060d0'})`); await p.see('scheduled, but T1 has different filament now'); await p.tap('runout_test'); await p.see('T1 has different filament now'); await p.look('plan-other'); await p.tap('Back'); await sleep(6000); eq(await armed157(p), 'runout_test.gcode', 'it can be put right');
  await dueIn(p, 60000); await p.see('no longer matches the tools (T1 has different filament now)', 15000); eq([await armed157(p), await map3(p)], ['', SLICED], 'canceled');
});
await test('246: ... and so has the printer to have it still', 'speed=4', async (p) => {
  await PLAN(p); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400);
  // somebody at a console puts back what was kept: that is for one start only
  await p.js(`(async()=>{await sim.run('INDX_TOOL_MAPPING RESTORE=1');sim.publish()})()`); await p.see('lost its tool assignments at the printer, so the scheduled print was canceled', 15000); eq(await armed157(p), '', 'canceled');
});
await test('246: ... and one that starts with others all the same is said', 'speed=4', async (p) => {
  await PLAN(p); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400); await p.js(`(async()=>{await sim.run('INDX_TOOL_MAPPING KEEP=1');sim.publish()})()`); await sleep(400); await itsTime(p); await p.see('started with other tool assignments than you chose', 9000); await p.look('plan-others');
});
await test('246: ... and one whose setting was cut off is not kept', 'speed=4&port=before', async (p) => {
  await PLAN(p); await p.js(`(()=>{const run=sim.script.bind(sim);sim.script=async(x)=>{const r=await run(x);if(/PRINT_AFTER FILE/.test(x)){sim.script=run;sim.up=false;sim.emit('close');throw new Error('Connection lost')}return r}})()`); await p.tap('1 h'); await p.see('Printer connection lost', 9000); await p.js('sim.start()'); await p.see('may not have its tool assignments because the connection was lost, so the scheduled print was canceled', 20000); eq(await armed157(p), '', 'canceled');
});
await test('246: ... but it waits with them when the plate is not clear', 'speed=4', async (p) => {
  await PLAN(p); await p.js(`(()=>{const run=sim.script.bind(sim);sim.script=async(x)=>{const r=await run(x);if(/PRINT_AFTER FILE/.test(x)){sim.script=run;sim.up=false;sim.emit('close');throw new Error('Connection lost')}return r}})()`); await p.tap('1 h'); await p.see('Printer connection lost', 9000); await p.js('sim.db.plate={...sim.db.plate,clear:false,job:null,mark:null};sim.start()'); await p.see('needs a clear plate', 20000); await sleep(1500); await p.js('dockside.s.errors=[];dockside.set({})'); eq([await armed157(p), await p.js('dockside.s.plate.wait?.plan.to[0]')], ['', 2], 'taken back');
  await p.ready('Plate is clear'); await p.tap('Plate is clear'); await p.see('is scheduled for', 15000); eq([await armed157(p), await p.js('sim.kept.gcode_to_tool[0]')], ['runout_test.gcode', 2], 'set again, with its tools');
});
await test('246: a printer that can not keep them says so', 'speed=4&keep=0', async (p) => {
  await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await p.js(`dockside.acts.maptool('0')`); await sleep(200); await p.js(`dockside.acts.mapto('0,2')`); await p.tap('Done'); await p.see('Original tool assignments only'); await dead(p, 'Start later'); await p.tap('Reset to sliced settings'); await sleep(200); await p.tap('Start later'); await p.see('Clear the plate'); eq(await p.js(`!!document.querySelector('.brief')`), false, 'as it is sliced');
});
// Another print ran before its time: it waits for the plate
const afterOther = async (p) => { await p.js(`(async()=>{await sim.SDCARD_PRINT_FILE({FILENAME:'m600_test.gcode'});sim.publish()})()`); await p.see('Preparing'); await p.js(`sim.finish('complete');sim.publish()`); await p.see('needs a clear plate', 15000); await sleep(600); };
const planned = async (p, when = '1 h') => { await PLAN(p); await p.tap(when); await p.see('is scheduled for'); await sleep(400); };
await test('246: one that the printer does not start leaves its tools to nobody', 'speed=4', async (p) => {
  await ear(p); await planned(p); await p.js(`sim.o.print_stats.state='error';sim.publish()`); await sleep(500); await p.js('ran.length=0');
  // its time comes: the printer puts the tools back, and refuses the file as the last print is not closed
  await p.js(`(async()=>{const m=sim.o['gcode_macro PRINT_AFTER'],f=m.file;m.file='';await sim.late(f).catch(()=>{});sim.publish()})()`); await till(p, 'sim.o.indx_tool_mapping.gcode_to_tool[0]===0', 9000); eq([await map3(p), await p.js('sim.o.print_stats.state')], [SLICED, 'error'], 'the next print is as it is sliced');
});
await test('246: a print after one that ended with an error', 'speed=4', async (p) => {
  await ear(p); await p.js(`sim.o.print_stats.state='error';sim.publish()`); await sleep(400); await p.js(`dockside.acts.plateok()`); await sleep(600); await openFile(p, 'm600_test.gcode'); await p.tap('Start print'); await p.see('Preparing', 15000); eq((await ran(p, '/SDCARD_RESET_FILE|SDCARD_PRINT_FILE/')).map((l) => l.split(' ')[0]), ['SDCARD_RESET_FILE', 'SDCARD_PRINT_FILE'], 'the last one is closed first');
  await p.js(`sim.finish('complete');sim.o.print_stats.state='error';sim.publish()`); await sleep(1500); await p.js(`dockside.acts.plateok()`); await sleep(600); await p.js('ran.length=0'); await sched157(p); eq((await ran(p, '/SDCARD_RESET_FILE|^PRINT_AFTER/')).map((l) => l.split(' ')[0]), ['PRINT_AFTER', 'SDCARD_RESET_FILE'], 'also for a later one, behind the line that a print refuses'); await itsTime(p); await p.see('Preparing', 15000);
});
await test('246: a tool that did not fit is put right before it starts', 'speed=4', async (p) => {
  await p.js(`(()=>{sim.o.filaments.loaded[2]='---';sim.o.indx_filament_sensors.filament_detected[2]=false;dockside.setSpool(2,null);sim.publish()})()`); await sleep(600); await openFile(p, 'cable_clip_4x.gcode', 'Print anyway'); await p.js(`dockside.acts.maptool('1')`); await sleep(200); await p.js(`dockside.acts.mapto('1,0')`); await sleep(100); await p.tap('Done'); await p.tap('Start later'); await p.see('Resolve these tool mismatches'); await p.tap('1 h'); await p.see('scheduled'); await sleep(500);
  await p.js(`(()=>{sim.o.filaments.loaded[2]='PLA';sim.o.indx_filament_sensors.filament_detected[2]=true;dockside.setSpool(2,{type:'PLA',name:'Vanilla White',vendor:'Prusament',color:'#f1efe8',left:800});sim.publish()})()`); await p.see('is scheduled for'); await dueIn(p, 80000); await sleep(8000); eq([await armed157(p), await p.js('dockside.s.errors.length')], ['cable_clip_4x.gcode', 0], 'it was asked for, and starts');
});
await test('246: another version of the file does not get the tools of the one before', 'speed=4', async (p) => {
  await planned(p, '2 h'); await afterOther(p); await p.js(`sim.edit('runout_test.gcode',{filament_type:'PLA;PLA;PLA',filament_colors:['#2f3137','#c9252d','#f1efe8'],filament_weights:[4,0,5],referenced_tools:[0,2]})`); await sleep(1500); await p.tap('Plate is clear'); await p.see('won’t start automatically', 15000); await sleep(400); eq(await p.js(`dockside.ui.map?.to??null`), null, 'nothing is chosen for it');
});
await test('246: the same file is printed at once while it is scheduled', 'speed=4', async (p) => {
  await planned(p); await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await p.tap('Print anyway'); await p.see('Preparing', 15000); await sleep(2500); await p.js(`(()=>{const m=sim.o['gcode_macro PRINT_AFTER'];m.file='';sim.publish()})()`); await sleep(3500); eq(await p.js('dockside.s.errors.map(e=>e.title)'), [], 'the printer drops the later one, and this one is no other than was chosen');
});
await test('246: what the printer does at a runout is not known yet', 'speed=4', async (p) => {
  const late = () => p.js(`(()=>{const a=sim.answer.bind(sim);window.hold=true;sim.answer=async(m,q)=>{if(m==='printer.objects.query'&&q.objects?.configfile&&hold)throw new Error('busy');return a(m,q)};sim.up=false;sim.emit('close');dockside.s.runout=undefined;sim.start()})()`);
  await planned(p); await late(); await p.see('is scheduled for', 15000); await dueIn(p, 80000); await sleep(8000); eq([await armed157(p), await p.js('dockside.s.errors.length')], ['runout_test.gcode', 0], 'no reason to cancel it'); await p.js('dockside.acts.sheet("pending")'); await p.tap('Cancel print'); await sleep(600);
  await p.js('hold=false'); await planned(p, '2 h'); await afterOther(p); await late(); await p.see('needs a clear plate', 15000); await sleep(1500); await p.tap('Plate is clear'); await p.see('Couldn’t check whether the printer switches to the backup by itself', 15000); await p.tap('OK'); await p.see('Confirm the plate again'); await p.look('plate-again'); eq(await p.js('!!dockside.s.plate.wait?.plan'), true, 'it goes on waiting'); await p.js('hold=false'); await till(p, 'dockside.s.runout!==undefined', 15000); await p.ready('Plate is clear'); await p.tap('Plate is clear'); await p.see('is scheduled for', 15000);
});
await test('246: a filament that gets its name, or a better one, is no other', 'speed=4', async (p) => {
  await p.js(`dockside.setSpool(2,{id:'own1',type:'PLA',name:'Vanila White',vendor:'Prusament',color:'#f1efe8',left:365})`); await sleep(500); await planned(p); await p.js(`dockside.renameSpools({id:'own1',type:'PLA',name:'Vanilla White',vendor:'Prusament',color:'#f1efe8'})`); await sleep(1500); await dueIn(p, 80000); await sleep(7500); eq([await armed157(p), await p.js('dockside.s.errors.length')], ['runout_test.gcode', 0], 'the same roll');
  await p.js(`dockside.setSpool(2,{id:'own2',type:'PLA',name:'Vanilla White',vendor:'Prusament',color:'#f1efe8',left:365})`); await p.see('no longer matches the tools (T2 has different filament now)', 15000);
});
await test('246: cut off while it is set again, and it waits on with its tools', 'speed=4&port=before', async (p) => {
  await planned(p, '2 h'); await afterOther(p); await p.js(`(()=>{const run=sim.script.bind(sim);sim.script=async(x)=>{const r=await run(x);if(/PRINT_AFTER FILE/.test(x)){sim.script=run;sim.up=false;sim.emit('close');throw new Error('Connection lost')}return r}})()`); await p.tap('Plate is clear'); await p.see('Printer connection lost', 9000); await p.js('sim.start()'); await p.see('It’s scheduled again after you confirm that the plate is clear', 20000); await p.tap('OK'); await p.see('needs a clear plate'); eq([await armed157(p), await p.js(`dockside.s.plate.wait?.plan.to[0]`)], ['', 2], 'with them'); await p.ready('Plate is clear'); await p.tap('Plate is clear'); await p.see('is scheduled for', 15000);
});
await test('246: the printer said yes, and the connection breaks right after', 'speed=4', async (p) => {
  await PLAN(p); await p.js(`(()=>{window.done=false;const run=sim.script.bind(sim);sim.script=async(x)=>{const r=await run(x);if(/PRINT_AFTER FILE/.test(x))done=true;return r};const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(done&&m==='printer.objects.query'&&q.objects?.['gcode_macro PRINT_AFTER']){done=false;sim.up=false;sim.emit('close');throw new Error('Connection lost')}return a(m,q)}})()`); await p.tap('1 h'); await p.see('Printer connection lost', 9000); await p.js('sim.start()'); await sleep(9000); eq([await armed157(p), await p.js('dockside.s.errors.length'), await p.js('sim.kept.gcode_to_tool[0]')], ['runout_test.gcode', 0, 2], 'it is set, with its tools');
});
await test('246: with eight tools the times are there to choose from', 'speed=4', async (p) => {
  await p.js(`(()=>{const N=['Galaxy Black','Lipstick Red','Vanilla White','Ocean Blue','Signal Yellow','Leaf Green','Azure Blue','Prusa Orange'];sim.o.filaments.loaded=Array(8).fill('PLA');sim.o.indx_filament_sensors.filament_detected=Array(8).fill(true);for(let i=0;i<8;i++)dockside.setSpool(i,{type:'PLA',name:N[i],vendor:'Prusament',color:'#3050a'+i,left:i===1?.5:200});sim.publish()})()`); await sleep(1500); await openFile(p, 'checker8_clean.gcode', 'Start later'); await p.js(`dockside.acts.maptool('0')`); await sleep(200); await p.js(`dockside.acts.mapto('0,3')`); await sleep(100); await p.js(`dockside.set({sheet:null})`);
  const seen = (q) => p.js(`(()=>{const b=document.querySelector('.dlg .body').getBoundingClientRect(),r=document.querySelector('.dlg ${q}').getBoundingClientRect();return Math.max(0,Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top))/r.height>.97})()`);
  await p.tap('Start later'); await p.see('The others are as sliced'); eq([await seen('.body p.w'), await seen('.group')], [true, true], 'the warning and the times'); await p.look('plan-eight'); await p.js('dockside.acts.latertime()'); await sleep(300); eq([await seen('.body p.w'), await seen('.group')], [true, true], 'at a time too'); await p.look('plan-eight-at');
});
await test('246: ... and on a phone', 'page&narrow&speed=4', async (p) => {
  await p.size(390, 844, true); await PLAN(p); await fine(p, 'plan-phone'); await p.js('dockside.acts.latertime()'); await sleep(300); await fine(p, 'plan-phone-at');
});
await test('246: not scheduled after all: what was chosen for it stays', 'speed=4', async (p) => {
  await PLAN(p); await p.js(`(()=>{const a=sim.answer.bind(sim);window.no=true;sim.answer=async(m,q)=>{if(no&&m==='printer.objects.query'&&q.objects?.['gcode_macro PRINT_AFTER'])throw new Error('Busy');return a(m,q)}})()`); await p.tap('1 h'); await p.see('Print wasn’t scheduled', 9000); await p.js('no=false'); await p.tap('OK'); await p.see('Ready to print'); eq(await p.js('dockside.ui.map?.to[0]'), 2, 'for another try');
});
await test('245: files of the history that are deleted are told apart too', 'speed=4', async (p) => {
  await p.js(`(()=>{const j=sim.jobs[0],t=Date.now()/1000;sim.jobs.unshift({...j,job_id:'A1',filename:'production/cover.gcode',start_time:t-60},{...j,job_id:'A2',filename:'prototype/cover.gcode',start_time:t-90});sim.notify('notify_history_changed',{})})()`); await sleep(600); await p.js(`dockside.acts.go('files');dockside.acts.lib('done')`); await p.see('file deleted'); eq(await p.js(`[...document.querySelectorAll('.job small')].slice(0,2).map(x=>x.innerText.split(',')[0])`), ['production', 'prototype'], 'by their folders');
});
await test('247: the dark screen tells of a print from a computer', 'speed=4&light=1', async (p) => {
  await p.js(`window.lit=[];window.fetch=async(u,o)=>{lit.push(JSON.parse(o.body).level);return{ok:true,json:async()=>({light:true})}}`); const level = async (l, what) => { const end = Date.now() + 4000; while ((await p.js('lit.at(-1)')) !== l) { if (Date.now() > end) throw new Error(`${what}: ${await p.js('lit.at(-1)')}, not ${l}`); await sleep(50); } }, night = () => p.js(`document.querySelector('.night')?.innerText.replace(/\\s+/g,' ').trim()??null`), dark = async () => { await p.js('dockside.acts.dark()'); await sleep(250); };
  // a print of a file before it: nothing of that is left
  await p.sim('print'); await p.see('Printing'); await sleep(900); await dark(); if (!/^\d+%/.test(await night())) throw new Error(`a file: ${await night()}`); await level(20, 'a file'); await p.js(`sim.finish('complete');sim.publish()`); await p.see('Finished', 15000); await level(100, 'awake at its end');
  await p.js(BEGINS.host[0]); await knows(p); await sleep(1300); await dark(); eq(/^Printing from computer T\d, \d+°$/.test(await night()), true, await night()); await level(20, 'a computer'); await p.look('dark-host');
  await p.js(`sim.o.pause_resume.is_paused=true;sim.publish()`); await sleep(1300); eq(await night(), null, 'its pause wakes the screen'); await dark(); eq((await night()).startsWith('Paused by computer'), true, await night()); await level(20, 'paused'); await p.js(`sim.o.pause_resume.is_paused=false;sim.publish()`); await sleep(1300); eq(await night(), null, 'and so does its going on');
  for (const [pref, says, l] of [['dark', /^\d+:\d\d/, 0], ['show', /^Printing from computer/, 20]]) { await p.js(`dockside.s.prefs.print='${pref}'`); await dark(); eq(says.test(await night()), true, `${pref}: ${await night()}`); await level(l, pref); await p.js('dockside.acts.wake()'); await sleep(150); }
  await dark(); await p.js(`sim.up=false;sim.emit('close')`); await p.see('Printer connection lost'); eq(await night(), null, 'no contact'); await level(100, 'no contact'); await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(1500);
  await dark(); await p.js(BEGINS.host[1]); await knows(p, false); await sleep(1300); eq(await night(), null, 'its end wakes the screen'); await dark(); eq(/^\d+:\d\d/.test(await night()), true, 'nothing prints'); await level(0, 'nothing prints');
});
// === hyiger/dockside#251 with the tools of 246: a printer that says which it keeps ===
for (const [Q, on] of PORTS) await test(`251: the printer says which tools it keeps for a scheduled print${on}`, Q, async (p) => {
  const kept = () => p.js(`(({kept,kept_tools:t,kept_joins:j})=>[kept,t?.[0]??null,j])(sim.o.indx_tool_mapping)`);
  await planned(p); eq([await kept(), await map3(p)], [[true, 2, [[2, 1]]], SLICED], 'put away, and no other print has them'); await sleep(7000); eq([await armed157(p), await p.js('dockside.s.errors.length')], ['runout_test.gcode', 0], 'as they were chosen');
  // somebody at a console has it keep others: seen before it starts
  await p.js(`(async()=>{await sim.run('INDX_TOOL_MAPPING KEEP=1');sim.publish()})()`); await p.see('lost its tool assignments at the printer, so the scheduled print was canceled', 15000); eq([await armed157(p), await kept()], ['', [false, null, null]], 'canceled');
});
for (const [Q, on] of PORTS) await test(`251: ... also one that has waited for the plate, and waits for it no more${on}`, Q, async (p) => {
  await planned(p, '2 h'); await p.js(`dockside.s.plate.clear=false;sim.db.plate={...sim.db.plate,clear:false};dockside.set({})`); await till(p, `!!dockside.s.plate.wait&&!sim.o['gcode_macro PRINT_AFTER'].file`); await p.js(`dockside.acts.go('home')`); await p.ready('Plate is clear'); await p.js(`(()=>{const run=sim.script.bind(sim);sim.script=async(x)=>{const r=await run(x);if(/PRINT_AFTER FILE/.test(x)){sim.script=run;sim.up=false;sim.emit('close');throw new Error('Connection lost')}return r}})()`);
  await p.tap('Plate is clear'); await p.see('Printer connection lost', 9000); await p.js('sim.start()'); await p.see('is scheduled for', 20000); await sleep(7000); eq([await armed157(p), await p.js('dockside.s.plate.wait??null'), await p.js('dockside.s.errors.length')], ['runout_test.gcode', null, 0], 'it is set'); await p.gone('needs a clear plate');
});
for (const [Q, on] of PORTS) await test(`251: ... so one whose setting was cut off can stay${on}`, Q, async (p) => {
  await PLAN(p); await p.js(`(()=>{const run=sim.script.bind(sim);sim.script=async(x)=>{const r=await run(x);if(/PRINT_AFTER FILE/.test(x)){sim.script=run;sim.up=false;sim.emit('close');throw new Error('Connection lost')}return r}})()`); await p.tap('1 h'); await p.see('Printer connection lost', 9000); await p.js('sim.start()'); await p.see('is scheduled for', 20000); await sleep(8000); eq([await armed157(p), await p.js('dockside.s.errors.length'), await p.js('!!dockside.s.plate.due.plan.lost')], ['runout_test.gcode', 0, false], 'it has its tools'); await itsTime(p); await p.see('Preparing', 15000); await sleep(3000); eq([await p.js('sim.o.indx_tool_mapping.gcode_to_tool[0]'), await p.js('dockside.s.errors.length')], [2, 0], 'and prints with them');
});
// --- a third look at 232 to 244 --------------------------------------------------
const noRecord = async (p) => { await refuse(p, '/get_item.*"plate/'); await p.js(`sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish();sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),300)`); await again(p); };
await test('232: the head is asked for in time also where nobody has said that the plate is clear', 'speed=4&port=before', async (p) => {
  await sched157(p); await noRecord(p); await soonDue(p, 300000); await p.see(CLEAR, 15000); eq(await armed157(p), 'cable_clip_4x.gcode', 'it stays'); await p.ready('It’s clear'); await p.tap('It’s clear'); await p.gone(CLEAR);
  // a page that was loaded since: when that print is due can not be read either
  await p.js(`dockside.s.plate={unread:true};dockside.s.era++;sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),300)`); await again(p); await p.see(CLEAR, 15000);
});
await test('232: ... not for a moment, right after a connection', 'speed=4', async (p) => {
  await sched157(p); await noRecord(p); await soonDue(p, 300000); await sleep(1500); eq((await p.text()).includes(CLEAR), false, 'the answer may be on its way'); await p.js('no=false'); await sleep(7000); eq((await p.text()).includes(CLEAR), false, 'and came');
});
await test('232: that question wakes the screen', 'speed=4&port=before', async (p) => {
  await sched157(p); await noRecord(p); await p.js(`dockside.acts.go('home');dockside.set({sleep:true})`); await sleep(300); eq(await p.js('dockside.ui.sleep'), true, 'asleep'); await soonDue(p, 500000); await p.see(CLEAR, 15000); await sleep(1200); eq(await p.js('dockside.ui.sleep'), false, 'and stays awake');
});
await test('232: with the record unread and the motors on, nobody is told to pull', 'speed=4&port=before', async (p) => {
  await ear(p); await noRecord(p); await p.js('sim.xy(true);sim.publish();dockside.acts.headask()'); await p.see('The X and Y motors are on'); await p.ready('Turn motors off'); eq((await p.text()).includes('It’s clear'), false, 'not yet'); await p.tap('Turn motors off'); await p.ready('It’s clear'); await p.tap('It’s clear'); await p.gone(CLEAR);
});
await test('232: motors that do not go off are said in that question, where one of the printer is open', 'speed=4', async (p) => {
  await ear(p); await given(p); await p.see(AWAY); await p.js(`sim.xy(true);sim.publish();void sim.script('COLD_PULL TOOL=1')`); await till(p, '!!dockside.s.prompt', 20000); await sleep(900); await p.tap('Continue'); await p.see(CLEAR); await p.tap('Turn motors off'); await p.see('A cold pull is waiting for its next step'); await p.look('head-motors-refused'); eq(await p.js('sim.o.stepper_enable.steppers.stepper_x'), true, 'they are on');
  // (a print that begins in just that moment, as the question ends: it keeps its motors)
  await p.js(`(()=>{const c=sim._SCREEN_CHECK.bind(sim);sim._SCREEN_CHECK=async(a)=>{try{return await c(a)}finally{sim._SCREEN_CHECK=c;setTimeout(()=>{sim.o['gcode_macro COLD_PULL'].step='none';sim.scenarios.print()},0)}}})()`); await p.tap('Turn motors off'); await till(p, 'sim.o.print_stats.state==="printing"'); await sleep(900); eq(await p.js('sim.o.stepper_enable.steppers.stepper_x'), true, 'and stay on');
});
await test('232: a print set at a console, and the screws of the docks are tight', 'speed=6&port=before', async (p) => {
  await p.js(`sim.keep('calibrate_screws',1);sim.publish()`); await sleep(400); await p.js(`void sim.script('PRINT_AFTER FILE=cable_clip_4x.gcode MINUTES=3')`); await p.see('can’t start while the dock screws are tight', 15000); eq(await armed157(p), '', 'canceled');
});
await test('232: ... but not for a setup that goes on', 'speed=4', async (p) => {
  await ear(p); await sched157(p); await p.js(`sim.keep('calibrate_screws',1);Object.assign(sim.o['gcode_macro CALIBRATE_PRINTER'],{step:'zoffset',running:false});sim.publish()`); await sleep(600); await soonDue(p, 80000); await sleep(8000); eq([await armed157(p), await ran(p, '/CANCEL/')], ['cable_clip_4x.gcode', []], 'it can be done in time');
  await p.js(`sim.o['gcode_macro CALIBRATE_PRINTER'].step='none';sim.publish()`); await p.see('can’t start while the dock screws are tight', 12000);
});
await test('235: a slow list of the files takes no time from the spools', 'speed=4&fdb=on', async (p) => {
  await withRoll(p); await openFile(p, 'm600_test.gcode'); await p.js(`(()=>{const c=sim.call;sim.call=async(m,q)=>{const w=/server\\.files\\.list/.test(m)?7000:m==='server.extensions.request'?400:0;if(w)await new Promise(f=>setTimeout(f,w));return c.call(sim,m,q)}})()`); await p.tap('Start print'); await p.see('Preparing', 20000); eq((await ran(p, '/SDCARD_PRINT_FILE/')).length, 1, 'it starts');
});
await test('244: Start held twice while the first is still being checked', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'm600_test.gcode'); await p.js(`(()=>{const c=sim.call;sim.call=async(m,q)=>{if(/get_item/.test(m)&&/spools/.test(q?.key||''))await new Promise(f=>setTimeout(f,3000));return c.call(sim,m,q)}})()`); await p.tap('Start print'); await sleep(700); await p.tap('Start print'); await p.see('still checking the print'); await p.see('Preparing', 15000); await sleep(3500); eq([(await ran(p, '/SDCARD_PRINT_FILE/')).length, await p.js('dockside.s.errors.length')], [1, 0], 'one start, and nothing says that it did not');
});
await test('235: Filament DB is switched off while a print waits for the plate', 'speed=4&fdb=on', async (p) => {
  await withRoll(p); await waitsPlate(p); await p.js(`void dockside.acts.fdbswitch('0')`); await till(p, `dockside.s.fdb.enabled===false`, 15000); await sleep(1500); await p.js(`dockside.s.errors=[];dockside.acts.go('home')`); await p.ready('Plate is clear'); await p.tap('Plate is clear'); await till(p, `sim.o['gcode_macro PRINT_AFTER'].file==='m600_test.gcode'`, 15000);
});
for (const [port, of] of [['', ''], ['&port=next', ' (#429)']]) await test(`232: a load that waits behind tight screws has a way out${of}`, `speed=4${port}`, async (p) => {
  await ear(p); await p.js(`sim.keep('calibrate_screws',1);sim.publish()`); await sleep(800); await p.js(`void sim.script('LOAD_FILAMENT TOOL=0 FILAMENT=PLA')`); await till(p, '!!dockside.s.prompt', 40000); await sleep(800); await p.js(`void sim.script('_LOAD_FILAMENT_RUN LOAD='+sim.o['gcode_macro LOAD_FILAMENT'].load)`); await p.see('Feed again', 60000); await p.look('load-behind-screws'); await endLoad(p); await p.gone('Feed again'); eq(await ran(p, '/_LOAD_FILAMENT_(DONE|AGAIN)/'), [], 'nothing is parked');
});
// Every hold says what it is about, so that one that means something else since does not go off
await test('every button that is held is tied to what it showed', 'speed=1', async (p) => {
  const src = await p.js(`(async()=>{const list=performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/\\/app\\/(screens\\/)?[a-z]+\\.js/.test(n));const out=[];for(const u of list){const t=await(await fetch(u)).text();for(const l of t.split('\\n'))for(const m of l.matchAll(/hold: true/g)){const a=l.lastIndexOf('btn(',m.index),part=l.slice(Math.max(0,a),l.indexOf('})',m.index)+2);if(!/\\btag\\b/.test(part))out.push(u.split('/').at(-1).split('?')[0]+': '+part.slice(0,110))}}return out})()`);
  eq(src, [], 'holds without a tag');
});
// --- the port that notes a load when it feeds (hyiger/coreone-indx-klipper#417, #418) ---------------------
const FED = 'speed=5&port=next', OLD417 = `{type:'PLA',name:'Old Red',vendor:'Example',color:'#aa0000'}`, there417 = (p, n) => p.js(`[sim.o.filaments.loaded[${n}],sim.o.filaments.slots[${n}]?.name??null,sim.spoolsKept[${n}]?.name??null,dockside.s.spools[${n}]?.name??null]`);
const named417 = async (p) => { await ear(p); await p.js(`dockside.setSpool(1,${OLD417})`); await till(p, `sim.o.filaments.slots[1]?.name==='Old Red'&&sim.spoolsKept[1]?.name==='Old Red'`); await p.js('ran.length=0'); };
const asks417 = async (p, n = 1, type = 'PETG') => { await p.js(`void sim.script('LOAD_FILAMENT TOOL=${n} FILAMENT=${type}')`); await p.see(`Load ${type} into tool ${n}`, 20000); await till(p, `sim.o.indx_filament_sensors.filament_detected[${n}]`); await sleep(500); };
const forgets = (p) => ran(p, '/^(CLEAR_FILAMENT|SET_FILAMENT_SPOOL)/');
await test('417: a load that is aborted before it feeds leaves the tool its spool', FED, async (p) => {
  await named417(p); await asks417(p); eq(await there417(p, 1), ['PLA', 'Old Red', 'Old Red', 'Old Red'], 'while it waits'); await p.tap('Abort'); await p.see('Ready'); await sleep(1200);
  eq([await there417(p, 1), await forgets(p)], [['PLA', 'Old Red', 'Old Red', 'Old Red'], []], 'aborted here'); await asks417(p); await p.js(`void sim.script('_LOAD_FILAMENT_ABORT')`); await p.gone('into tool 1'); await sleep(1200); eq([await there417(p, 1), await forgets(p)], [['PLA', 'Old Red', 'Old Red', 'Old Red'], []], 'aborted elsewhere');
});
await test('417: ... and an empty tool empty, with what the printer knows of it', FED, async (p) => {
  await ear(p); await p.js('sim.removed[6]=true'); await p.sim('push'); await p.see('Choose the material'); await sleep(550); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6'); await sleep(900); await p.tap('Abort'); await p.see('Ready'); await sleep(1500);
  eq([(await there417(p, 6)).slice(0, 2), await p.js('sim.removed[6]'), await forgets(p)], [['---', null], true, []], 'nothing was fed');
});
await test('417: what was in the tool is over when the load feeds', FED, async (p) => {
  await named417(p); await asks417(p); await p.tap('Continue'); await p.see('Did filament come out', 20000); await sleep(900); eq(await there417(p, 1), ['PETG', null, null, null], 'fed'); await p.js(`void sim.script('_LOAD_FILAMENT_ABORT')`); await sleep(1500); eq(await there417(p, 1), ['PETG', null, null, null], 'aborted after that');
});
await test('418: a spool that the printer names itself stays named there, and what was here is over', `${FED}&fdb=on`, async (p) => {
  const JUNGLE = ['PLA', 'Prusament PLA Jungle Green', null, null], load = `LOAD_FILAMENT TOOL=1 SPOOL=sp-3`; await named417(p); await p.js(`void sim.script('${load}')`); await p.see('Load PLA into tool 1', 20000); await till(p, `sim.o.indx_filament_sensors.filament_detected[1]`); await sleep(500); eq((await there417(p, 1))[1], 'Old Red', 'it waits');
  await p.tap('Continue'); await p.see('Did filament come out', 20000); await sleep(1200); eq([await there417(p, 1), await forgets(p)], [JUNGLE, []], 'fed');
  // nobody was there when it was fed
  await p.js(`void sim.script('_LOAD_FILAMENT_DONE')`); await p.see('Ready', 20000); await named417(p); await p.js(`sim.up=false;sim.emit('close');void sim.script('${load}')`); await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].waiting&&sim.o.indx_filament_sensors.filament_detected[1]`, 20000); await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].check`, 20000);
  await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(1500); eq([await there417(p, 1), await forgets(p)], [JUNGLE, []], 'fed while nobody was there');
});
await test('417: ... also for a page that came while the load waited', FED, async (p) => {
  await named417(p); await p.js(`sim.up=false;sim.emit('close');void sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PETG')`); await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].waiting&&sim.o.indx_filament_sensors.filament_detected[1]`, 20000); await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(900); eq(await there417(p, 1), ['PLA', 'Old Red', 'Old Red', 'Old Red'], 'it waits still');
  await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await p.see('Did filament come out', 20000); await sleep(1200); eq(await there417(p, 1), ['PETG', null, null, null], 'the old spool is not the new filament');
});
await test('417: ... and for one that came when it had been fed', FED, async (p) => {
  await named417(p); await p.js(`sim.up=false;sim.emit('close');void sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PETG')`); await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].waiting&&sim.o.indx_filament_sensors.filament_detected[1]`, 20000); await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await till(p, `sim.o['gcode_macro LOAD_FILAMENT'].check`, 20000); eq((await there417(p, 1))[2], 'Old Red', 'nobody was there'); await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(1500); eq(await there417(p, 1), ['PETG', null, null, null], 'forgotten now');
});
// (another screen, or the printer's own, does the whole load, and this one was not there at the end, or not at all)
const elsewhere = async (p, script) => { await p.js(`void sim.script('${script}')`); await till(p, `${LOAD417}.waiting&&sim.o.indx_filament_sensors.filament_detected[1]`, 20000); }, LOAD417 = `sim.o['gcode_macro LOAD_FILAMENT']`;
const finishes = async (p) => { await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await till(p, `${LOAD417}.check`, 20000); await p.js(`void sim.script('_LOAD_FILAMENT_DONE')`); await till(p, `!${LOAD417}.check&&sim.o.indx_toolchanger.tool!==1`, 20000); };
const gone417 = (p) => p.js(`sim.up=false;sim.emit('close')`), back417 = async (p) => { await p.js('sim.start()'); await till(p, 'dockside.s.synced'); await sleep(1500); };
await test('417: ... and for one that was away until it was over', `${FED}&fdb=on`, async (p) => {
  // it saw the load wait, and lost its connection
  await named417(p); await elsewhere(p, 'LOAD_FILAMENT TOOL=1 FILAMENT=PETG'); await sleep(500); await gone417(p); await finishes(p); await back417(p); eq([await there417(p, 1), await forgets(p)], [['PETG', null, null, null], []], 'the end was missed');
  // it saw nothing of it, and the printer has a spool
  await named417(p); await gone417(p); await elsewhere(p, 'LOAD_FILAMENT TOOL=1 SPOOL=sp-3'); await finishes(p); await back417(p); eq([await there417(p, 1), await forgets(p)], [['PLA', 'Prusament PLA Jungle Green', null, null], []], 'all of it was missed');
  // what is named after that load stays, however often the page comes back
  await named417(p); for (const what of ['again', 'and again']) { await gone417(p); await sleep(300); await back417(p); eq(await there417(p, 1), ['PLA', 'Old Red', 'Old Red', 'Old Red'], what); }
});
await test('418: the record of the very spool that the printer loads stays', `${FED}&fdb=on`, async (p) => {
  const JUNGLE = `{type:'PLA',name:'Prusament PLA Jungle Green',vendor:'Prusament',color:'#2e7d4f',db:{filament:'fdb-pla-2',spool:'sp-3'}}`, is = ['PLA', ...Array(3).fill('Prusament PLA Jungle Green')];
  await ear(p); await p.js(`dockside.setSpool(1,${JUNGLE})`); await till(p, `sim.o.filaments.slots[1]?.spool_id==='sp-3'&&sim.spoolsKept[1]?.name`); await elsewhere(p, 'LOAD_FILAMENT TOOL=1 SPOOL=sp-3'); await finishes(p); await sleep(1200); eq(await there417(p, 1), is, 'seen');
  await gone417(p); await elsewhere(p, 'LOAD_FILAMENT TOOL=1 SPOOL=sp-3'); await finishes(p); await back417(p); eq(await there417(p, 1), is, 'and not seen');
});
await test('417: a load that stops with an error is taken once', FED, async (p) => {
  await named417(p); await p.js(`sim.feed=async()=>{throw new Error('Extrude below minimum temp')}`); await elsewhere(p, 'LOAD_FILAMENT TOOL=1 FILAMENT=PETG'); await p.js(`void sim.script('_LOAD_FILAMENT_RUN')`); await till(p, `${LOAD417}.fed`); await sleep(1200); eq([await there417(p, 1), await p.js(`${LOAD417}.active`)], [['PETG', null, null, null], true], 'fed, and not over for the printer');
  for (const what of [`{type:'PETG',name:'Roll',vendor:'Example',color:'#0000aa',db:{filament:'x',spool:'y'}}`, `{type:'PETG',name:'Own Blue',vendor:'Example',color:'#0000aa'}`]) { await p.js(`dockside.setSpool(1,${what})`); await sleep(1200); } eq(await there417(p, 1), ['PETG', 'Own Blue', 'Own Blue', 'Own Blue'], 'what is named then stays');
});
await test('418: the questions of the printer’s own screen, seen from here', `${FED}&fdb=on`, async (p) => {
  await ear(p); await p.sim('push'); await p.see('Choose the material'); await p.js(`void sim.script('_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA OFFER='+sim.offer+' CHOOSE=1')`); await p.see('Which Prusament PLA is it?'); await p.look('418-which'); eq(await p.js(`[...document.querySelectorAll('.dlg button')].map(b=>b.innerText.trim())`), ['Galaxy Black 853 g\nHold', 'Galaxy Black 1000 g\nHold', 'Jungle Green\nHold', 'Not listed\nHold', 'Back', 'Not now'], 'its buttons');
  await sleep(550); await p.tap('Back'); await p.see('Choose the material'); await p.js(`void sim.script('_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA OFFER='+sim.offer+' CHOOSE=1')`); await p.see('Which Prusament PLA is it?'); await sleep(550); await p.tap('Jungle Green'); await p.see('Load PLA into tool 6', 20000); await p.see('Filament detected'); await sleep(500); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(550); await p.tap('Yes'); await p.see('Tool 6 is loaded', 20000); await sleep(1500);
  eq([(await there417(p, 6)).slice(0, 2), await forgets(p)], [['PLA', 'Prusament PLA Jungle Green'], []], 'the printer keeps the spool');
});
// --- the spool that the printer has from elsewhere (NEEDS.md 35) --------------------------------------------
// (tile: what Home shows of a tool.  known: what the printer and the record of the screens have.  names: SET_FILAMENT_SPOOL, as another screen or the console sends it)
const tile = (p, n) => p.js(`(()=>{const b=document.querySelector('.tools [data-arg="${n}"]');return b.innerText.replace(/\\s+/g,' ').trim()})()`), JUNGLE35 = 'TOOL=1 VENDOR="Prusament" NAME="Prusament PLA Jungle Green" COLOR=2e7d4f FILAMENT_ID=fdb-pla-2 SPOOL_ID=sp-3';
const known35 = (p, n = 1) => p.js(`[sim.o.filaments.slots[${n}]?.name??null,sim.spoolsKept[${n}]?.name??null]`), has35 = async (p, n, name, what) => { const t = await tile(p, n); if (!t.includes(name)) throw new Error(`${what}: the tile says ${t}, not ${name}`); };
const names35 = (p, script) => p.js(`void sim.script(${JSON.stringify(`SET_FILAMENT_SPOOL ${script}`)})`);
const chooses = async (p, n = 6, kind = 'load') => { await p.js(`dockside.set({flow:null,picker:null});dockside.ui.sel=new Set([${[n].flat()}]);dockside.acts.pick('${kind}')`); await sleep(300); }, picked = (p) => p.js(`(({type,to,note,offer})=>[type,to?.name??null,!!note,offer??null])(dockside.ui.picker||{})`);
await test('35: a spool that was chosen at the printer’s own screen is shown', `${FED}&fdb=on`, async (p) => {
  await ear(p); await elsewhere(p, 'LOAD_FILAMENT TOOL=1 SPOOL=sp-3'); await finishes(p); await p.js('dockside.set({flow:null})'); await sleep(1200); await has35(p, 1, 'Jungle Green', 'on Home'); eq([await known35(p), await forgets(p)], [['Prusament PLA Jungle Green', null], []], 'and nothing is written for it'); await p.look('35-home');
  await p.tap('1 PLA'); await p.see('238 g'); await p.look('35-tool'); await p.js('dockside.set({sheet:null})'); await chooses(p); await p.see('In T1.'); await p.tap('Back'); await p.see('Ready');
  // the page comes anew
  await gone417(p); await back417(p); await has35(p, 1, 'Jungle Green', 'after the connection was lost');
});
await test('35: the one that came last counts, whoever said it', `${FED}&fdb=on`, async (p) => {
  await named417(p); await has35(p, 1, 'Old Red', 'said here'); await names35(p, JUNGLE35); await sleep(700); await has35(p, 1, 'Jungle Green', 'named at the console since');
  // said here again: at once, and nothing of the old one comes back while the printer is told
  await p.js(`window.seen=[];window.eye=setInterval(()=>{const t=document.querySelector('.tools [data-arg="1"]')?.innerText||'';const w=/Jungle/.test(t)?'green':/Old Red/.test(t)?'red':'none';if(seen.at(-1)!==w)seen.push(w)},20);dockside.setSpool(1,${OLD417})`); await sleep(3000); eq([await p.js('clearInterval(eye),seen.filter((x,i)=>i||x!=="green")'), await known35(p)], [['red'], ['Old Red', 'Old Red']], 'said here since');
  // the same roll as before is named there once more
  await names35(p, JUNGLE35); await sleep(700); await has35(p, 1, 'Jungle Green', 'and there again');
});
await test('35: a printer that does not take the spool that was said here', `${FED}&fdb=on`, async (p) => {
  await named417(p); await names35(p, JUNGLE35); await sleep(700); await p.js(`sim.tookSpool=sim.SET_FILAMENT_SPOOL;sim.SET_FILAMENT_SPOOL=()=>{throw new Error('not now')};dockside.setSpool(1,${OLD417})`); await sleep(2500); eq(await known35(p), ['Prusament PLA Jungle Green', 'Old Red'], 'refused'); await has35(p, 1, 'Old Red', 'it stays here');
  await gone417(p); await back417(p); await has35(p, 1, 'Old Red', 'also for a page that comes later'); await p.js('sim.SET_FILAMENT_SPOOL=sim.tookSpool'); await names35(p, 'TOOL=1 NAME="Third" COLOR=0000aa'); await sleep(700); await has35(p, 1, 'Third', 'another one that is named there since');
});
await test('35: a record from before Dockside noted what the printer had', FED, async (p) => {
  await named417(p); await p.js(`(()=>{const l=sim.db.tool_spools;for(const k in l)if(k.startsWith('1_'))delete l[k].there})()`); await names35(p, 'TOOL=1 NAME="Third" COLOR=0000aa'); await gone417(p); await back417(p); await has35(p, 1, 'Third', 'the printer’s');
  await names35(p, 'TOOL=1 VENDOR=Example NAME="Old Red" COLOR=#AA0000'); await sleep(700); await has35(p, 1, 'Old Red', 'the same'); eq(await p.js(`dockside.s.p.filaments.slots[1].name`), 'Old Red', 'both');
});
await test('35: a change to one of your own filaments leaves what the printer has since', FED, async (p) => {
  await ear(p); await p.js(`dockside.setSpool(1,{id:'own1',type:'PLA',name:'Mine',vendor:'Example',color:'#aa0000'})`); await till(p, `sim.o.filaments.slots[1]?.name==='Mine'`); await names35(p, 'TOOL=1 NAME="Third" COLOR=0000aa'); await sleep(2000); await p.js(`ran.length=0;dockside.renameSpools({id:'own1',type:'PLA',name:'Mine too',vendor:'Example',color:'#aa0000'})`); await sleep(1500);
  eq([await forgets(p), (await known35(p))[0]], [[], 'Third'], 'the printer is told nothing'); await has35(p, 1, 'Third', 'shown');
});
await test('35: a filament change of a print knows the spool that only the printer had', 'speed=4&fdb=on', async (p) => {
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'); await p.js(`(()=>{for(const k in sim.db.tool_spools||{})if(k.startsWith('${n}_'))delete sim.db.tool_spools[k];if(sim.db.spools)sim.db.spools[${n}]=null;dockside.s.spools[${n}]=null})()`); await names35(p, JUNGLE35.replace('TOOL=1', `TOOL=${n}`)); await sleep(700);
  await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back'); await p.tap('Which spool are you loading?'); await p.see('Same filament, unlisted spool'); const list = await p.js(`[...document.querySelectorAll('.spin button')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())`); eq([list[0], list.some((x) => /238 g/.test(x))], ['Same filament, unlisted spool Prusament PLA Jungle Green', false], 'what came out');
  await p.tap('Back'); await p.see('Filament detected'); await sleep(600); eq((await known35(p, n)), [null, null], 'and it is in the tool no more');
});
await test('35: a page that comes during a filament change leaves the spool that was named at the printer', 'speed=4&fdb=on&port=next', async (p) => {
  await ear(p); await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'); await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back', 20000); await sleep(800); await names35(p, JUNGLE35.replace('TOOL=1', `TOOL=${n}`)); await sleep(800); await p.js('ran.length=0'); await gone417(p); await back417(p);
  eq([(await known35(p, n))[0], await p.js(`ran.filter(l=>/^SET_FILAMENT_SPOOL/.test(l))`)], ['Prusament PLA Jungle Green', []], 'it stays');
});
await test('35: what the printer has forgotten since is not shown', `${FED}&fdb=on`, async (p) => {
  const JUNGLE = `{type:'PLA',name:'Prusament PLA Jungle Green',vendor:'Prusament',color:'#2e7d4f',db:{filament:'fdb-pla-2',spool:'sp-3'}}`, shows = (n) => p.js(`dockside.ui&&document.querySelector('.tools [data-arg="${n}"]').innerText.replace(/\\s+/g,' ')`);
  await p.js(`dockside.setSpool(1,${JUNGLE})`); await till(p, `sim.o.filaments.slots[1]?.spool_id==='sp-3'`); await sleep(1800); await names35(p, 'TOOL=1'); await sleep(700); await has35(p, 1, 'No color set', 'forgotten at the console'); await gone417(p); await back417(p); await has35(p, 1, 'No color set', 'also for a page that comes later');
  // another one there, this roll in another tool, and then none: it does not come back
  await p.js(`dockside.setSpool(1,${JUNGLE})`); await till(p, `sim.o.filaments.slots[1]?.spool_id==='sp-3'`); await sleep(1800); await names35(p, 'TOOL=1 NAME="Third" COLOR=0000aa'); await sleep(500); await p.js(`dockside.setSpool(2,${JUNGLE})`); await sleep(1800); await names35(p, 'TOOL=1'); await sleep(700); await has35(p, 1, 'No color set', 'one roll'); await has35(p, 2, 'Jungle Green', 'in one tool');
  // the same filament, and another roll that has no number
  await p.js(`dockside.setSpool(1,null)`); await sleep(1800); await names35(p, JUNGLE35.replace('TOOL=1', 'TOOL=2').replace(' SPOOL_ID=sp-3', '')); await sleep(700); await p.js(`document.querySelector('.tools [data-arg="2"]').click()`); await p.see('Tool 2'); await p.see('Jungle Green'); if ((await p.text()).includes('238 g')) throw new Error('it still counts the old roll');
});
await test('35: a view-only page does not bring back the spool that came out', `${FED}&fdb=on`, async (p) => {
  await named417(p); await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'); await p.js(`dockside.setSpool(${n},{type:'PLA',name:'Old Red',vendor:'Example',color:'#aa0000'})`); await till(p, `sim.o.filaments.slots[${n}]?.name==='Old Red'`); await sleep(1800);
  await p.js(`sim.control=false;dockside.set({})`); await p.see('View only'); await p.js(`void sim.script('M600')`); await till(p, `/unloaded/.test(sim.o['gcode_macro M600'].step||'')`, 20000); await sleep(600);
  eq(await p.js(`[dockside.spoolNow(${n})?.name??null,sim.o.filaments.slots[${n}].name]`), [null, 'Old Red'], 'the printer still has it, and this page shows none');
});
// --- a spool that is held to the printer's reader (hyiger/coreone-indx-klipper#423) ---------------------------
const NFC = `${FED}&fdb=on&reader=1`, held423 = async (p, x) => { await p.js(`sim.holdSpool(${JSON.stringify(x)})`); await sleep(500); }, PLA423 = { id: 'sp-3' }, PETG423 = { spool: { type: 'PETG', vendor: 'Examplevendor', name: 'Examplevendor PETG Sea Blue', color: '#1c72c4' } }, PCTG423 = { spool: { type: 'PCTG', vendor: 'Examplevendor', name: 'Examplevendor PCTG Clear', color: '#cfd8d8' } };
const sent423 = (p) => p.js(`ran.filter(l=>!/^(M118|RESPOND)/.test(l))`);
await test('nfc: the printer’s question says which spool it is, and its Load is held', NFC, async (p) => {
  await ear(p); await p.sim('push'); await p.see('Hold the spool to the reader'); await p.look('nfc-offer'); await held423(p, PLA423); await p.see('Prusament PLA Jungle Green, 238 g left'); await p.look('nfc-question'); eq(await p.js(`[...document.querySelectorAll('.dlg button')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())`), ['Another spool', 'Not now', 'Load Hold'], 'its buttons');
  await sleep(550); await p.brush('Load'); await sleep(600); eq(await sent423(p), [], 'a scan sends nothing, and neither does a short tap');
  await p.tap('Load'); await p.see('Load PLA into tool 6', 20000); eq((await sent423(p))[0], await p.js(`'_AUTOLOAD_SPOOL TOOL=6 OFFER='+sim.offer+' FILAMENT=PLA SCAN=1'`), 'the answer'); await p.see('Filament detected'); await sleep(500); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(550); await p.tap('Yes'); await p.see('Tool 6 is loaded', 20000); await p.see('Prusament PLA Jungle Green'); await p.tap('Done'); await sleep(500); await has35(p, 6, 'Jungle Green', 'on Home');
});
await test('nfc: a scan chooses the filament while an offer is being answered here', NFC, async (p) => {
  await ear(p); await p.sim('push'); await p.see('choose the material'); await sleep(550); await p.tap('PETG'); await p.see('Or hold the spool to the reader'); await p.look('nfc-choice'); await held423(p, PLA423); await p.see('Load tool 6'); eq(await picked(p), ['PLA', 'Prusament PLA Jungle Green', false, 6], 'chosen'); await p.look('nfc-chosen');
  // another one, and then one that can not be read: that changes nothing
  await held423(p, PETG423); eq(await picked(p), ['PETG', 'Examplevendor PETG Sea Blue', false, 6], 'the later one'); await held423(p, { problem: 'unreadable' }); await p.see('Couldn’t read the tag. Take the spool away'); eq(await picked(p), ['PETG', 'Examplevendor PETG Sea Blue', true, 6], 'not read'); await p.look('nfc-unread'); eq(await sent423(p), [], 'nothing was sent');
  await p.tap('Load tool 6'); await p.see('Load PETG into tool 6', 20000); eq((await sent423(p))[0], await p.js(`'_AUTOLOAD_LOAD TOOL=6 OFFER='+sim.offer+' FILAMENT=PETG'`), 'the answer'); await p.see('Filament detected'); await sleep(500); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(550); await p.tap('Yes'); await p.see('Tool 6 is loaded', 20000); await sleep(900); eq(await known35(p, 6), Array(2).fill('Examplevendor PETG Sea Blue'), 'a spool that is not in Filament DB');
});
// A print whose filament does not come (hyiger/coreone-indx-klipper#421)
await test('stuck: a tangled spool pauses the print, and Close leaves it paused', 'port=next&speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('tangled'); await p.see("Tool 1's filament is stuck"); await sleep(600); await p.shot('stuck'); await p.tap('Close'); await p.gone('filament is stuck'); await p.see('Paused');
  await p.sim('tangled'); await p.see("Tool 1's filament is stuck"); await p.js(`void sim.script('RESUME')`); await p.gone('filament is stuck'); await p.see('Printing');
});
await test('stuck: the change that the printer offers for a tool without filament is held', 'port=next&speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(`window.ran=[];const r=sim.run.bind(sim);sim.run=(l)=>{ran.push(l);return r(l)}`); await p.sim('nofeed'); await p.see("Tool 1 isn't feeding"); await sleep(600); await p.shot('stuck-empty');
  await p.brush('Load again'); await sleep(500); eq(await p.js(`ran.filter((l)=>/M600/.test(l))`), [], 'a tap changes nothing'); await p.see("Tool 1 isn't feeding");
  await p.tap('Load again'); await p.see('Filament change, tool 1'); eq(await p.js(`ran.filter((l)=>/M600/.test(l))`), ['M600 TOOL=1 JOB=1'], 'held, and for this print');
});
await test('nfc: a hold on Load is for the spool that it showed', NFC, async (p) => {
  await ear(p); await chooses(p); await held423(p, PLA423); const b = await p.find('Load tool 6'); await p.js(`setTimeout(()=>sim.holdSpool(${JSON.stringify(PETG423)}),200)`); await p.touch(b.x, b.y, 1100); await sleep(500); eq([await sent423(p), (await picked(p))[1]], [[], 'Examplevendor PETG Sea Blue'], 'another spool in the middle of it');
  // (also one that can not be used, when there is a warning already: what was chosen stays, and has to be held anew)
  for (const problem of ['unreadable', 'not_filament']) { await p.js(`setTimeout(()=>sim.holdSpool({problem:'${problem}'}),200)`); const d = await p.find('Load tool 6'); await p.touch(d.x, d.y, 1100); await sleep(500); eq([await sent423(p), (await picked(p)).slice(1, 3)], [[], ['Examplevendor PETG Sea Blue', true]], problem); }
  await p.js(`dockside.set({picker:null})`); await p.sim('push'); await p.see('choose the material'); await held423(p, PLA423); await p.see('PLA in tool 6'); await sleep(550); const c = await p.find('Load'); await p.js(`setTimeout(()=>sim.holdSpool(${JSON.stringify(PETG423)}),200)`); await p.touch(c.x, c.y, 1100); await sleep(500); eq(await sent423(p), [], 'and in the printer’s question'); await p.see('PETG in tool 6');
});
await test('nfc: what was held to the reader before is not for this choice', NFC, async (p) => {
  await ear(p); await held423(p, PLA423); await chooses(p); eq(await picked(p), ['PLA', null, false, null], 'from before'); await held423(p, PETG423); eq((await picked(p))[1], 'Examplevendor PETG Sea Blue', 'since');
  // not while a new filament is being written, nor for an unload; and Klipper counts from 0 again when it starts
  await p.tap('Back'); await p.tap('Add filament').catch(() => p.js(`dockside.acts.spoolnew()`)); await sleep(300); await held423(p, PLA423); eq((await picked(p))[1], null, 'in the editor'); await p.js('dockside.set({fil:null,keys:null,picker:null})'); await chooses(p, 0, 'unload'); await held423(p, PLA423); eq((await picked(p))[1], null, 'an unload'); await p.js('dockside.set({picker:null})'); await held423(p, PETG423); await sleep(300); await p.see('Ready'); eq(await p.js('ran.filter(l=>/TOOL=|SPOOL|^(G|M|T)\\d/.test(l))'), [], 'nothing is sent');
  await chooses(p); await p.js(`sim.o.filament_stock.scan={number:0,match:null,problem:null,spool:null,loadable:false}`); await sleep(500); eq((await picked(p))[1], null, 'none yet'); await held423(p, PLA423); eq((await picked(p))[1], 'Prusament PLA Jungle Green', 'its first one');
});
await test('nfc: a spool that is in another tool, and a tag of something else', NFC, async (p) => {
  await ear(p); await names35(p, JUNGLE35); await sleep(600); await p.js('ran.length=0'); await chooses(p); await held423(p, PLA423); await p.see('That spool is in T1'); eq(await picked(p), ['PLA', null, true, null], 'nothing is chosen'); await p.look('nfc-taken'); await held423(p, { problem: 'not_openprinttag' }); await p.see('isn’t an OpenPrintTag'); await held423(p, { problem: 'not_filament' }); await p.see('isn’t for a filament'); await held423(p, { problem: 'something new' }); await p.see('Couldn’t read the tag'); await p.tap('PETG'); await p.gone('Couldn’t read the tag');
  await p.js('dockside.set({picker:null})'); await chooses(p, 1, 'change'); await held423(p, PLA423); eq((await picked(p))[1], 'Prusament PLA Jungle Green', 'the tool that it is in'); eq(await sent423(p), [], 'nothing was sent');
});
await test('nfc: a material that the printer does not know', NFC, async (p) => {
  await ear(p); await chooses(p); await held423(p, PCTG423); await p.see('doesn’t know PCTG'); await p.look('nfc-strange'); eq(await picked(p), ['PLA', null, true, null], 'nothing is chosen'); await p.tap('PETG'); await p.tap('Examplevendor PCTG Clear'); eq(await picked(p), ['PETG', 'Examplevendor PCTG Clear', false, null], 'as PETG'); await p.tap('Load tool 6'); await p.see('Load PETG into tool 6', 20000); eq((await sent423(p))[0], 'LOAD_FILAMENT TOOL=6 FILAMENT=PETG', 'sent');
  await p.see('Filament detected', 20000); await sleep(500); await p.tap('Abort'); await p.see('Ready', 20000); await chooses(p); await held423(p, { spool: { vendor: 'Examplevendor', color: '#123456' } }); await p.see('doesn’t say which material'); await p.see('Examplevendor');
  // the printer's own question for it
  await p.js(`dockside.set({picker:null});sim.o.indx_filament_sensors.filament_detected[6]=false`); await sleep(400); await p.sim('push'); await p.see('choose the material'); await held423(p, PCTG423); await p.see('No settings for PCTG'); await p.look('nfc-question-strange'); eq(await p.js(`[...document.querySelectorAll('.dlg [data-hold]')].length`), 5, 'each of them is held');
});
await test('nfc: the new filament of a change', NFC, async (p) => {
  await ear(p); await chooses(p, 0, 'change'); await held423(p, PETG423); await p.see('Change tool 0'); await p.tap('Change tool 0'); await p.see('Pull', 20000); eq((await sent423(p))[0], 'CHANGE_FILAMENT TOOL=0 FILAMENT=PETG', 'a change'); 
});
await test('nfc: several tools, and a load that began here before the filament was pushed in', NFC, async (p) => {
  await ear(p); await chooses(p, [1, 2], 'change'); await held423(p, PLA423); await p.see('Change 2 tools'); await p.see('Dockside doesn’t know which spool goes into which tool'); await p.js('dockside.set({picker:null})');
  await chooses(p); await p.sim('push'); await sleep(600); await held423(p, PLA423); await p.see('Load tool 6'); eq([await picked(p), await p.js(`!!document.querySelector('.dlg')`)], [['PLA', 'Prusament PLA Jungle Green', false, null], false], 'the offer waits behind it'); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6', 20000); eq((await sent423(p)).slice(0, 2), await p.js(`['_AUTOLOAD_DISMISS TOOL=6 OFFER='+sim.offer,'LOAD_FILAMENT TOOL=6 FILAMENT=PLA SPOOL=sp-3']`), 'one answer, one load');   // (since hyiger/dockside#308 the printer is told which spool, so that each screen knows it)
});
await test('nfc: the new spool of a filament change in a print', NFC, async (p) => {
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'); await p.js(`sim.o.filaments.loaded[${n}]='PLA';sim.slots()`); await sleep(600); await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back', 20000); await p.tap('Which spool are you loading?'); await p.see('Or hold the spool to the reader'); await p.look('nfc-m600');
  await held423(p, PETG423); await p.see('That spool is PETG'); await p.look('nfc-m600-other'); await held423(p, PLA423); await p.see('New spool'); await p.see('Jungle Green'); await p.see('Filament detected', 20000); await sleep(550); await p.tap('Continue'); await p.see('Is only the new color', 20000); await sleep(900); await p.tap('Resume print'); await till(p, `sim.o.filaments.slots[${n}]?.spool_id==='sp-3'`, 20000);
});
await test('nfc: a spool for the printer’s question about another tool is not for the choice behind it', NFC, async (p) => {
  await ear(p); await p.js(`dockside.setSpool(1,null);sim.o.filaments.loaded[1]='---';sim.slots();sim.o.indx_filament_sensors.filament_detected[1]=false`); await sleep(600); await chooses(p); await p.tap('Prusament PLA Galaxy Black'); await p.see('Load tool 6'); const was = await picked(p);
  await p.js(`sim.o.indx_filament_sensors.filament_detected[1]=true;sim.offers(1)`); await p.see('Filament in tool 1'); await held423(p, PETG423); await p.see('PETG in tool 1'); eq(await picked(p), was, 'the choice for tool 6'); await sleep(550); await p.tap('Not now'); await p.see('Load tool 6'); await p.see('Galaxy Black'); await held423(p, PLA423); eq((await picked(p))[1], 'Prusament PLA Jungle Green', 'and the next one is for it');
});
await test('nfc: the printer’s name of a material goes out, and its own list is held too', NFC, async (p) => {
  await ear(p); await p.js(`(()=>{const f=dockside.s.fdb.items.find(x=>x.spools.some(r=>r.id==='sp-3'));f.type='TPU 95A';dockside.set({})})()`); await chooses(p); await p.js(`(()=>{const s=sim.o.filament_stock;s.scan={number:s.scan.number+1,match:'spool',problem:null,loadable:true,spool:{spool_id:'sp-3',filament_id:'fdb-pla-2',type:'TPU95A',vendor:'Prusament',name:'Prusament TPU 95A Green',color:'#2e7d4f',left_g:238}}})()`); await sleep(500); eq((await picked(p))[0], 'TPU95A', 'chosen'); await p.tap('Load tool 6'); await till(p, `ran.some(l=>/^LOAD_FILAMENT/.test(l))`); eq(await p.js(`ran.find(l=>/^LOAD_FILAMENT/.test(l))`), 'LOAD_FILAMENT TOOL=6 FILAMENT=TPU95A', 'sent');
});
await test('418: the load from the printer’s own list of spools is held', `${FED}&fdb=on`, async (p) => {
  await ear(p); await p.sim('push'); await p.see('Choose the material'); await p.js(`void sim.script('_AUTOLOAD_LOAD TOOL=6 FILAMENT=PLA OFFER='+sim.offer+' CHOOSE=1')`); await p.see('Which Prusament PLA is it?'); await sleep(550); await p.js('ran.length=0'); for (const b of ['Jungle Green', 'Not listed']) await p.brush(b); await sleep(400); eq(await sent423(p), [], 'a short tap'); await p.tap('Not listed'); await p.see('Load PLA into tool 6', 20000);
});
await test('nfc: a tool change is no scan, and only a printer with a reader has one', NFC, async (p) => { await p.tap('5 TPU'); await p.tap('Pick up tool'); await till(p, 'sim.o.indx_toolchanger.tool===5', 20000); eq(await p.js('sim.o.filament_stock.scan.number'), 0, 'nobody held one'); eq(await p.js(`document.querySelector('[data-sim="spool"]').hidden`), false, 'its button'); });
await test('nfc: a printer without a reader says nothing of one', `${FED}&fdb=on`, async (p) => { await chooses(p); await p.see('Which filament should go in tool 6?'); if ((await p.text()).includes('reader')) throw new Error('it speaks of a reader'); eq(await p.js(`document.querySelector('[data-sim="spool"]').hidden`), true, 'nor the page around it'); });
// To home Z the bed rises to the nozzle.  Nobody but the user knows whether a print is still on it
await test('plate: Home and a cold pull ask for it after a print', 'speed=20&scene=print', async (p) => {
  await p.see('Printing'); await ear(p); await p.js(`sim.finish('complete');sim.o.toolhead.homed_axes='';sim.publish();0`); await p.tap('Control'); const homes = () => ran(p, '/SCREEN_HOME|COLD_PULL/');
  await p.tap('Home Hold'); await p.see('Is the plate clear?'); await sleep(300); eq(await homes(), [], 'not before the answer'); await p.look('plate-first'); await p.tap('Back'); await p.gone('Is the plate clear?'); eq(await homes(), [], 'Back');
  // the answer is held, as what it starts
  await p.tap('Home Hold'); await p.see('Is the plate clear?'); await p.brush('Plate is clear'); await sleep(300); eq(await homes(), [], 'a short touch'); await p.tap('Plate is clear'); await till(p, 'ran.some(l=>/SCREEN_HOME/.test(l))'); await p.gone('Is the plate clear?');
  // said once, it holds until the next print, on every page
  await p.see('135.0').catch(() => {}); await till(p, '!dockside.s.running'); await p.js('ran.length=0'); await p.tap('Home Hold'); await till(p, 'ran.some(l=>/SCREEN_HOME/.test(l))'); eq(await p.js('!!dockside.ui.sheet'), false, 'asked once'); await till(p, '!dockside.s.running');
  await p.js(`void sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"');0`); await till(p, `sim.o.print_stats.state==='printing'`); await sleep(400); await p.js(`sim.finish('cancelled');sim.o.toolhead.homed_axes='xy';sim.publish();0`); await sleep(400);
  // the first step of a cold pull homes Z as well
  await p.js(`ran.length=0;dockside.acts.coldrun(2)`); await p.see('Is the plate clear?'); eq(await homes(), [], 'cold pull'); await p.tap('Plate is clear'); await p.see('Have light-colored PLA ready'); eq(await homes(), ['COLD_PULL TOOL=2'], 'and then it begins');
});
await test('plate: Home with Z homed for a cold pull, and a print that waits for the plate', 'speed=20&scene=print', async (p) => {
  await p.see('Printing'); await ear(p); await p.js(`sim.finish('complete');sim.o.toolhead.homed_axes='xyz';sim.publish();0`); await sleep(300); await p.js(`dockside.acts.coldrun(2)`); await p.see('Have light-colored PLA ready'); await p.js(`sim.script('_COLD_PULL_ABORT')`); await p.gone('Have light-colored PLA ready');
  // that one is not set again by the way: it goes on waiting
  await p.js(`dockside.s.plate=sim.db.plate={...sim.db.plate,wait:{file:'cable_clip_4x.gcode',at:Date.now()+9e6,rev:null}};dockside.acts.home();0`); await p.see('Is the plate clear?'); await p.see('Hold to continue'); await p.tap('Plate is clear'); await till(p, 'ran.some(l=>/SCREEN_HOME/.test(l))'); eq([await p.js('dockside.s.plate.wait?.file'), await ran(p, '/PRINT_AFTER/')], ['cable_clip_4x.gcode', []], 'it waits still');
  // a print that begins while the question is open answers it
  await till(p, '!dockside.s.running'); await p.js(`ran.length=0;dockside.acts.home()`); await p.see('Is the plate clear?'); await p.js(`void sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"');0`); await p.see('A new print has started'); await p.js('dockside.acts.platego()'); await sleep(300); eq(await ran(p, '/SCREEN_HOME/'), [], 'a print has begun');
});
await test('chamber: too hot is said in a print, and what it did stays until it was read', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); const is = ({ temperature, ...o }) => p.js(`sim.o.chamber_protection={...${JSON.stringify(o)},get temperature(){return ${temperature}},set temperature(v){}};sim.publish();0`);   // (the simulated chamber has a temperature of its own)
  await is({ state: 'overheating', temperature: 61.4, recovery_temp: 55 }); await p.see('Chamber at 61 °C: fans at full speed'); eq(await p.js('dockside.s.errors.length'), 0, 'no window for that');
  await p.js(`sim.finish('cancelled')`); await is({ state: 'critical', temperature: 65.8 }); await p.see('Chamber too hot'); await p.see('The chamber reached 66 °C.'); await p.see('is below 55 °C'); await p.look('chamber-critical');
  await is({ state: 'ok', temperature: 54 }); await sleep(400); await p.see('Chamber too hot'); await p.tap('OK'); await p.gone('Chamber too hot'); await p.see('Canceled');
  await is({ state: 'critical', temperature: null }); await p.see('Chamber temperature lost'); await p.tap('OK'); await p.see('Chamber temperature unavailable: heaters off, fans at full speed'); await is({ state: 'critical', temperature: 70 }); await sleep(500); eq(await p.js('dockside.s.errors.length'), 0, 'said once');
});
await test('errors: a question of the printer does not take one away that nobody has read', 'speed=2', async (p) => {
  await p.see('Ready'); const e = (t, ago = 0, title = '') => p.js(`(()=>{dockside.s.errors.push({text:${JSON.stringify(t)},at:Date.now()-${ago},...(${JSON.stringify(title)}?{title:${JSON.stringify(title)}}:{})});dockside.set({});return 0})()`);
  await e('Heater bed stays on', 20000); await p.see('Heater bed stays on'); await e('Move out of range', 100); await p.sim('push'); await p.see('Choose the material'); eq(await p.js('dockside.s.prompt.why'), 'Move out of range', 'the reason of the question');
  await p.js(`sim.script('RESPOND TYPE=command MSG=action:prompt_end')`); await p.see('Heater bed stays on'); eq((await p.text()).includes('Move out of range'), false, 'that one was said'); await e('Check the motors', 0, 'Motors weren’t turned off'); await p.see('Before that:'); await p.see('Heater bed stays on'); await p.look('errors-two'); await p.tap('OK'); await p.gone('Check the motors'); await sleep(300); eq((await p.text()).includes('Heater bed'), false, 'OK is for all that is shown');
  // a print that ended with an error says which
  await p.js(`sim.finish('error');sim.o.print_stats.message='Invented: heater fault';sim.publish();0`); await p.see('Print stopped due to an error'); await p.see('Invented: heater fault');
});
await test('calibration: the lock is tight before the nozzle touches or shakes, and fans that are not there', 'speed=20&port=next', async (p) => {
  await p.see('Ready'); await ear(p); await cal(p, '5 Bin position'); await p.tap('Start'); await till(p, 'ran.some(l=>/INDX_CLEANER_CALIBRATE/.test(l))'); eq((await ran(p, '/FINISH_LOCK|G4|CLEANER_CAL/')), ['INDX_FINISH_LOCK', 'G4 P5000', 'INDX_CLEANER_CALIBRATE'], 'bin'); await till(p, `dockside.ui.cal.state==='result'`, 20000);
  await p.js(`dockside.set({cal:null});ran.length=0;dockside.s.cmds.delete('INDX_FINISH_LOCK');0`); await cal(p, '8 Vibrations'); await p.see('Clear the bed'); await p.tap('Start'); await till(p, 'ran.some(l=>/SHAPER_CALIBRATE/.test(l))', 20000); eq((await ran(p, '/FINISH_LOCK|SHAPER_CAL/')), ['SHAPER_CALIBRATE'], 'a printer that has no such command'); await till(p, `dockside.ui.cal.state==='result'`, 20000);   // (as long as it runs, its page comes back)
  await p.js(`dockside.set({cal:null,view:'control'});0`); await p.tap('Fans'); await p.see('Air filter'); await p.js(`delete sim.o['fan_generic filtration_fan'];dockside.s.have.delete('fan_generic filtration_fan');dockside.set({});0`); await p.gone('Air filter'); await p.see('Chamber fans');
});
// --- a print: what waits for the printer, and what is only for this one ------------------------------
// (as Klipper: while a print heats up no other command is done.  They wait for that)
const HEATS = `(()=>{const f=sim.script.bind(sim);sim.heating=true;sim.script=async(t)=>{while(sim.heating)await new Promise(r=>setTimeout(r,50));return f(t);}})()`;
await test('print: Pause and Cancel can be pressed while it heats up, and what waits is said', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); await p.js(HEATS); const off = () => p.js(`Object.fromEntries([...document.querySelectorAll('#screen .acts button')].map(b=>[b.dataset.act,b.disabled]))`);
  await p.js(`dockside.acts.light();0`); await p.see('Sent. The printer finishes the current step first.', 4000); let o = await off(); eq([o.pause, o.cancel, o.m600], [false, false, true], 'the light waits, and holds up neither');
  await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js('dockside.acts.yes()'); await p.see('Cancel sent. The printer finishes the current step first. STOP ends it now.', 4000); await p.look('print-cancel-sent'); o = await off(); eq([o.pause, o.cancel], [true, true], 'not twice');
  await p.js('sim.heating=false;0'); await p.see('Canceled'); eq((await p.text()).includes('sent.'), false, 'it is over');
});
await test('print: a pause that waits, and the word is not there for one that begins at once', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); await p.js(HEATS); await p.tap('Pause'); await p.see('Pause sent. The printer finishes the current step first.', 4000); eq(await p.js(`document.querySelector('[data-act="cancel"]').disabled`), false, 'Cancel stays'); await p.js('sim.heating=false;0'); await p.see('Paused');
  await p.ready('Resume'); await p.press('Resume'); await p.see('Printing'); await p.js(`window.words=[];setInterval(()=>words.push(document.querySelector('header .sub').innerText),40);0`); await p.tap('Pause'); await p.see('Paused'); eq(await p.js(`words.some(w=>/sent/i.test(w))`), false, 'nothing to say');
});
// (port=before: a printer that leaves them as they are, so this is Dockside's own doing.  The printer's own: 277)
await test('print: speed and flow in a pause, on the print page, and not for the next print', 'speed=4&scene=print&port=before', async (p) => {
  await p.see('Printing'); await ear(p); await p.js(`sim.script('M220 S130\\nM221 S95');0`); await p.see('Speed 130%, Flow 95%'); await p.look('print-pace');
  await p.tap('Pause'); await p.see('Paused'); await p.tap('Adjust'); await p.see('You can change the speed and flow after you resume the print'); eq(await p.js(`[...document.querySelectorAll('.over [data-slide]')].map(x=>x.dataset.slide)`), ['fan'], 'only the fan'); await p.look('adjust-paused'); await p.tap('Done');
  await p.press('Resume'); await p.see('Speed 130%, Flow 95%'); eq(await p.js('[sim.o.gcode_move.speed_factor,sim.o.gcode_move.extrude_factor]'), [1.3, .95], 'as before');
  await p.js(`sim.finish('complete');0`); await p.see('Finished'); await p.tap('Files'); await p.js(`dockside.set({view:'files',file:'runout_test.gcode'})`); await p.tap('Plate is clear'); await p.ready('Print anyway'); await p.js(`ran.length=0;0`); await p.press('Print anyway'); await till(p, 'ran.some(l=>/SDCARD_PRINT_FILE/.test(l))');
  eq(await ran(p, '/^M22[01]/'), ['M220 S100', 'M221 S100'], 'with the start'); eq(await p.js('[sim.o.gcode_move.speed_factor,sim.o.gcode_move.extrude_factor]'), [1, 1], 'as it was sliced');
});
await test('print: time left goes by the speed that is set, and by the objects that are left', 'speed=1&scene=print', async (p) => {
  await p.see('Printing'); const left = () => p.js(`(()=>{const t=[...document.querySelectorAll('.prog dd')][0].innerText,m=/(?:(\\d+) h )?(\\d+) min/.exec(t);return [/^about/.test(t),(+m[1]||0)*60+ +m[2]]})()`);
  const [a0, was] = await left(); eq(a0, false, 'the slicer’s own time'); const prog = await p.js(`[sim.o.virtual_sdcard.progress,dockside.s.files.find(f=>f.path===sim.o.print_stats.filename).meta.estimated_time]`), rest = prog[1] * (1 - prog[0]) / 60;
  await p.js(`sim.script('M220 S150');0`); await sleep(500); const [a1, fast] = await left(); eq([a1, Math.abs(fast - rest / 1.5) <= 2], [true, true], `150 %: ${fast} of ${was} min`);
  await p.js(`sim.script('PAUSE');0`); await p.see('Paused'); await sleep(400); eq(Math.abs((await left())[1] - rest / 1.5) <= 2, true, 'a pause has a speed of its own'); await p.js(`sim.script('RESUME');0`); await p.see('Printing');
  await p.js(`sim.script('M220 S100');sim.o.exclude_object.excluded_objects=sim.o.exclude_object.objects.slice(0,2).map(o=>o.name);sim.publish();0`); await sleep(500); eq([Math.abs((await left())[1] - rest / 2) <= 2], [true], 'two of four are left out');
});
await test('messages: the word of a step that failed does not stay for the next print', 'speed=4', async (p) => {
  await p.see('Ready'); await p.js(`sim.o.display_status.message='Unloading T1';sim.publish();0`); await sleep(500); eq((await p.text()).includes('Unloading T1'), false, 'nothing works'); await p.js(`sim.begin(sim.fileOf?.('runout_test.gcode')||{path:'runout_test.gcode',...{}},0)`).catch(() => {});
  await p.js(`sim.o.display_status.message='Unloading T1';sim.o.print_stats.state='printing';sim.o.print_stats.filename='runout_test.gcode';sim.publish();0`); await p.see('runout_test'); eq((await p.text()).includes('Unloading T1'), false, 'not for this one'); await p.js(`sim.o.display_status.message='Heating';sim.publish();0`); await p.see('Heating');
});
await test('nozzles: the size for each tool is read from the file, and not that of the first', 'speed=4&nozzles', async (p) => {
  await p.see('Ready'); await p.js(`(async()=>{const {FILES}=await import('./sim/data.js');window.F=(n)=>FILES.find(f=>f.path===n);F('cable_clip_4x.gcode').nozzles=[.4,.6,.4,.4,.4,.4,.4,.4]})()`); await p.js(`sim.o.indx_nozzles.nozzles[1]={diameter:.6,high_flow:false,hardened:false};sim.publish();0`);
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Start print'); await sleep(400); eq((await p.text()).includes('mm nozzle'), false, 'T1 is sliced for 0.6 and has it');
  await p.js(`dockside.acts.go('files');sim.o.indx_nozzles.nozzles[1]={diameter:.4,high_flow:false,hardened:false};sim.publish();0`); await p.tap('cable_clip_4x'); await p.see('0.4 mm nozzle'); await p.see('Tool mismatches (1 of 2)');
  // one whose end can't be read
  await p.js(`dockside.acts.go('files');F('benchy4_224.gcode').nozzles=false;sim.o.indx_nozzles.nozzles[2]={diameter:.6,high_flow:false,hardened:false};sim.publish();dockside.set({view:'files',file:'benchy4_224.gcode'})`); await p.see('0.6 mm nozzle?'); await p.look('nozzle-unread');
});
await test('schedule: a restart of Klipper is said to cancel it, before and after', 'speed=4', async (p) => {
  await p.see('Ready'); await p.js(`dockside.acts.later('runout_test.gcode');0`); await p.see('Start later'); await p.tap('2 h'); await p.see('is scheduled for'); await sleep(600);
  await p.js(`dockside.acts.power('klipper')`); await p.see('This also cancels the scheduled print of runout_test'); await p.look('restart-scheduled'); await p.js('dockside.acts.yes()'); await p.see('Scheduled print canceled', 15000); await p.see('The printer restarted, which cancels a scheduled print'); await p.tap('OK'); await sleep(500); eq(await p.js('[dockside.s.plate.due??null,dockside.s.errors.length]'), [null, 0], 'said once, and forgotten');
});
await test('schedule: its time counts from when it was set, whatever the clock of that screen says', 'speed=4', async (p) => {
  await p.see('Ready'); await sleep(400); // another screen, three hours ahead, sets one for in 60 s: here the tool doesn't fit any more
  await p.js(`(async()=>{await sim.script('PRINT_AFTER FILE="runout_test.gcode" SECONDS=60');const m=sim.o['gcode_macro PRINT_AFTER'],f=dockside.s.files.find(f=>f.path==='runout_test.gcode');sim.db.plate={...sim.db.plate,due:{file:m.file,at:Date.now()+3*36e5,rev:f.modified+':'+f.size,id:m.id}};dockside.s.plate={...dockside.s.plate,due:sim.db.plate.due};sim.o.filaments.loaded=sim.o.filaments.loaded.map((x,i)=>i?x:'ASA');sim.publish()})()`);
  await p.see('no longer matches the tools', 9000); eq(await p.js(`sim.o['gcode_macro PRINT_AFTER'].file`), '', 'taken back in time');
});
await test('calibration: a dock that is tried again goes on with the others', 'speed=6&scene=fresh', async (p) => {
  await p.see('is starting'); await p.see('Not set up', 20000); await p.see('Setup starts with a self-test', 20000); await p.tap("Don't ask again"); await sleep(300);
  // (as Klipper: what it says, and the answer to a command, come before the status that goes with it)
  await p.js(`sim.respond=(t)=>{sim.store.push({message:t,type:'response',time:Date.now()/1000});sim.notify('notify_gcode_response',t)};0`);
  await cal(p, '3 Docks'); await p.see('Measure 8 docks'); await p.tap('Measure 8 docks'); await p.see('Push the printhead into dock 0', 20000); await p.js('sim.more.slip.call(sim)'); await sleep(400); await p.tap('Measure dock'); await p.see('more than 1.0 mm from where it should be', 20000);
  await sleep(400); await p.tap('Retry dock 0'); await p.see('Push the printhead into dock 0', 20000); eq(await p.js('dockside.ui.cal.queue'), [1, 2, 3, 4, 5, 6, 7], 'the others'); await sleep(400); await p.tap('Measure dock'); await p.see('Dock 0 measured', 20000); await p.ready('Continue to dock 1');
});
await test('control: chamber fans that the printer controls itself', 'speed=4', async (p) => {
  await p.see('Ready'); await p.tap('Control'); await p.js(`dockside.acts.ctab('air')`); await p.see('Chamber fans'); eq(await p.js(`document.querySelector('[data-slide="chamber"]').getAttribute('aria-disabled')`), 'false', 'no target');
  await p.js(`sim.o.chamber_cooling={target:20,temperature:27};sim.o['fan_generic chamber_fans'].speed=.4;dockside.s.p.chamber_cooling=sim.o.chamber_cooling;sim.publish();0`); await p.see('Chamber fans (automatic)'); await p.see('The print asks for a chamber of 20 °C'); eq(await p.js(`document.querySelector('[data-slide="chamber"]').getAttribute('aria-disabled')`), 'true', 'not by hand'); await p.look('chamber-auto');
});
// --- a load or a change, and somebody at another screen or in Mainsail --------------------------------
// (as Klipper: what it says comes before the status that goes with it.  The simulator has it the other way round)
const SAYS1ST = `sim.respond=(t)=>{sim.store.push({message:t,type:'response',time:Date.now()/1000});sim.notify('notify_gcode_response',t)};0`;
const chosen6 = async (p, name = 'Teal') => { await p.js(`dockside.ui.sel=new Set([6]);dockside.acts.pick('load');0`); await p.see('Which filament'); await p.tap('PLA'); await p.tap(name); await p.tap('Load tool 6'); };
const flowIs = (p) => p.js(`(({kind,state,step}={})=>[kind??null,state??null,step??null])(dockside.ui.flow||{})`);
await test('steps: a question that is closed in Mainsail is asked again while the macro waits for it', 'speed=4&closed', async (p) => {
  await p.see('Ready'); await p.js(SAYS1ST); await chosen6(p); await p.see('Load PLA into tool 6'); await p.see('Continue'); await p.js(`sim.script('RESPOND TYPE=command MSG="action:prompt_end"').catch(()=>sim.respond('// action:prompt_end'));0`); await p.gone('Continue', 3000).catch(() => {});
  await p.ready('Continue', 9000); eq(await flowIs(p), ['load', 'ask', 'push'], 'asked again'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await till(p, `sim.spoolsKept?.[6]?.name==='Teal'`);
});
await test('steps: the same in the filament change of a print', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(SAYS1ST); await p.js(`void sim.script('M600');0`); await p.ready('Continue', 20000); await p.js(`sim.respond('// action:prompt_end');0`); await p.gone('Continue', 3000); await p.ready('Continue', 9000); eq(await flowIs(p), ['m600', 'ask', 'swap'], 'asked again');
});
for (const at of ['swap', 'check']) await test(`steps: a print that is canceled elsewhere takes its filament change away (${at})`, 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(SAYS1ST); await p.js(`void sim.script('M600');0`); await p.ready('Continue', 20000); if (at === 'check') { await p.see('Filament detected', 9000); await p.tap('Continue'); await p.ready('Resume print', 20000); }
  await sleep(600); await p.js(`sim.script('CANCEL_PRINT');0`); await p.see('Canceled', 6000); await p.ready('Print again', 4000); eq([await flowIs(p), await p.js('dockside.s.prompt')], [[null, null, null], null], 'the way is free');
  // the same for a page that comes later and hears the question from the console
  await p.js(`sim.up=false;sim.emit('close');sim.start();0`); await p.see('Canceled', 9000); await p.ready('Print again', 6000); eq(await p.js('dockside.s.prompt'), null, 'not again');
});
await test('steps: a row of loads that is aborted elsewhere is over here too', 'speed=4&row', async (p) => {
  await p.see('Ready'); await p.js(SAYS1ST); await p.js(`sim.o.filaments.loaded[7]='---';sim.publish();0`); await sleep(400); await p.js(`dockside.ui.sel=new Set([6,7]);dockside.acts.pick('load')`); await p.see('Which filament'); await p.tap('PLA'); await p.tap('Any PLA'); await p.tap('Load 2 tools'); await p.ready('Continue', 20000);
  await p.js(`sim.script('_LOAD_FILAMENT_ABORT');0`); await p.see('Ready', 3000); eq(await flowIs(p), [null, null, null], 'over');
});
await test('steps: a load that fails after an answer from elsewhere says so and can be closed', 'speed=4&fails', async (p) => {
  await p.see('Ready'); await p.js(SAYS1ST); await chosen6(p); await p.ready('Continue', 20000); await till(p, 'dockside.ui.flow.tool===6');
  await p.js(`sim.script((sim._LOAD_FILAMENT_RUN=async function(){this.end();this.o['gcode_macro LOAD_FILAMENT'].waiting=false;throw new Error('X and Y are not homed any more')},'_LOAD_FILAMENT_RUN')).catch(e=>sim.respond('!! '+e.message));0`);
  await p.see('X and Y are not homed any more', 9000); await p.see('Operation failed', 9000); await p.see('tool 6'); await p.look('flow-failed-elsewhere'); await p.tap('Close'); await p.see('Ready');
});
await test('steps: the spool that was chosen survives a lost connection', 'speed=4&cut', async (p) => {
  await p.see('Ready'); await p.js(SAYS1ST); await chosen6(p); await p.ready('Continue', 20000); const cut = async () => { await p.js(`sim.up=false;sim.emit('close');0`); await p.see('Printer connection lost'); await p.js('sim.start()'); };
  await cut(); await p.ready('Continue', 9000); await p.see('Filament detected'); await sleep(600); await p.tap('Continue'); await p.see('Did filament', 9000); await cut(); await p.ready('Yes', 9000); await sleep(600); await p.tap('Yes'); await p.see('Tool 6 is loaded', 9000); await sleep(400); eq(await p.js('sim.spoolsKept[6]?.name'), 'Teal', 'the one that was chosen');
  // but not for another load of that tool: the number tells it
  await p.tap('Done'); await p.js(`sim.script('CLEAR_FILAMENT TOOL=6');sim.o.indx_filament_sensors.filament_detected[6]=false;dockside.setSpool(6,null);0`); await sleep(500); await chosen6(p); await p.ready('Continue', 20000);
  await p.js(`sim.up=false;sim.emit('close');0`); await p.see('Printer connection lost'); await p.js(`(async()=>{await sim.script('_LOAD_FILAMENT_ABORT');await sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA')})();0`); await sleep(2500); await p.js('sim.start()'); await p.ready('Continue', 20000); eq(await p.js('dockside.ui.flow.to?.name??null'), null, 'somebody else’s');
});
await test('steps: a load that is refused, as another screen is at that tool, keeps nothing of its own', 'speed=2&refused', async (p) => {
  await p.see('Ready'); await p.js(SAYS1ST); await p.js(`(()=>{const f=sim.LOAD_FILAMENT.bind(sim);let on=0;sim.LOAD_FILAMENT=async(a)=>{if(on++)throw new Error('LOAD_FILAMENT: the load of tool 6 waits for an answer: finish it, or _LOAD_FILAMENT_ABORT ends it');return f(a)}})()`);
  await p.js(`dockside.ui.sel=new Set([6]);dockside.acts.pick('load');0`); await p.see('Which filament'); await p.tap('PLA'); await p.tap('Teal'); await p.js(HEATS.replace('sim.script=async(t)=>{', 'sim.script=async(t)=>{if(!/TOOL=6 F/.test(t))return f(t);')); await p.tap('Load tool 6'); await p.js(`sim.run('LOAD_FILAMENT TOOL=6 FILAMENT=PLA');0`); await p.ready('Continue', 20000); await p.js('sim.heating=false;0'); await sleep(900);
  eq([await flowIs(p), await p.js('dockside.ui.flow.to?.name??null')], [['load', 'ask', 'push'], null], 'the other one’s load'); await p.see('waits for an answer');
});
await test('klippy: every start has its own minute', 'speed=1', async (p) => {
  const starts = async () => { const saw = new Set(); void p.js(`void sim.script('SAVE_CONFIG').catch(()=>{});0`); for (const end = Date.now() + 9000; Date.now() < end && !(saw.has('starting') && saw.has('Ready')); await sleep(80)) { const x = await p.text(); if (x.includes('The printer is starting')) saw.add('starting'); if (x.includes('hasn’t started')) saw.add('hangs'); if (saw.has('starting') && x.includes('Ready')) saw.add('Ready'); } return [...saw]; };
  await p.see('Ready'); eq(await starts(), ['starting', 'Ready'], 'the first'); await p.js(`(()=>{const n=Date.now.bind(Date);Date.now=()=>n()+70000})()`); await sleep(300); await p.see('Ready'); eq(await starts(), ['starting', 'Ready'], 'one more, 70 s later');
});
await test('print: a cancel that waits while Resume heats up is said', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); await p.tap('Pause'); await p.see('Paused'); await p.ready('Resume'); await sleep(600);
  await p.js(`(()=>{const f=sim.script.bind(sim);let q=Promise.resolve();sim.hot=false;sim.script=(t)=>{const r=q.then(async()=>{if(/^RESUME/.test(t)){while(!sim.hot)await new Promise(r=>setTimeout(r,50))}return f(t)});q=r.catch(()=>{});return r}})();0`);
  await p.tap('Resume'); await sleep(1500); if ((await p.text()).includes('finishes the current step')) throw new Error('nobody sent a cancel'); await p.ready('Cancel print'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js('dockside.acts.yes();0'); await p.see('Cancel sent. The printer finishes the current step first', 5000); await p.js('sim.hot=true;0'); await p.see('Canceled', 15000);
});
// --- the printer notes the tool of a pause, and watches the fan of its head (#427 to #435 of the port)
const paused434 = async (p) => { await p.ready('Pause'); await p.tap('Pause'); await p.ready('Resume'); eq(await p.js('dockside.s.p.pause_resume.paused_tool'), 1, 'the tool of the pause'); };
await test('434: a paused print goes on with the tool it was paused with', 'speed=4&scene=print&port=next', async (p) => {
  await ear(p); await paused434(p); await p.js('sim.hold(3);sim.publish()'); await p.see('Paused with T1, but T3 is in the printhead'); await p.look('pause-wrong-tool'); await dead(p, 'Resume'); await dead(p, 'Change filament on T3');
  await p.brush('Pick up T1'); await sleep(300); await p.js('dockside.acts.fetch(2)'); await sleep(300); eq(await ran(p, '/PICK/'), [], 'a short touch, and another tool');
  await p.tap('Pick up T1'); await p.ready('Resume'); eq(await ran(p, '/PICK/'), ['INDX_PICK_TOOL TOOL=1'], 'that one'); await p.gone('but T3'); await p.tap('Resume'); await p.gone('Paused'); await p.see('Printing');
  // none in the head: which one it is needs no question
  await paused434(p); await p.js('sim.hold(-1);sim.publish()'); await p.ready('Pick up a tool'); await p.tap('Pick up a tool'); await p.see('Pick up T1?'); await p.see('paused with T1'); eq((await p.text()).includes('Which tool was printing'), false, 'no choice'); await p.look('pause-pick-known');
  await p.js('dockside.acts.repick(2)'); await sleep(300); eq(await ran(p, '/SCREEN_PICK/'), [], 'not another one'); await p.tap('Pick up T1'); await p.ready('Resume'); eq(await ran(p, '/SCREEN_PICK/'), ['SCREEN_PICK TOOL=1'], 'picked up'); await p.tap('Resume'); await p.gone('Paused');
});
await test('434: a print that was paused with an empty head resumes without a tool', 'speed=4&scene=print&port=next', async (p) => {
  await ear(p); await p.see('Printing'); await p.js('sim.hold(-1);sim.publish()'); await p.ready('Pause'); await p.tap('Pause'); await p.ready('Resume'); await p.look('pause-empty-head'); await dead(p, 'Pick up a tool');
  await p.tap('Resume'); await p.gone('Paused'); eq([await p.js('sim.o.print_stats.state'), await ran(p, '/PICK/')], ['printing', []], 'it prints on');
});
await test('434: a tool that the print was given in its pause is the right one', 'speed=4&scene=print&port=next', async (p) => {
  await paused434(p); await p.js(`(()=>{const m=sim.o.indx_tool_mapping;m.enabled=true;m.gcode_to_tool=m.gcode_to_tool.map((x)=>x===1?3:x===3?-1:x);sim.hold(3);sim.publish()})()`); await sleep(600); await p.ready('Resume'); await p.ready('Pick up T1'); await p.look('pause-mapped-tool'); eq((await p.text()).includes('but T3'), false, 'no warning'); await p.tap('Resume'); await p.gone('Paused'); await p.see('Printing');
});
await test('434: after a tool change that failed the printer asks which tool it was', 'speed=4&scene=print&port=next', async (p) => {
  await ear(p); await p.see('Printing'); await p.js(`sim.hold(-1);sim.o.indx_toolchanger.notice='The head lost its nozzle';sim.publish()`); await sleep(300); await p.js(`sim.script('PAUSE').then(()=>0)`); await p.see('The head lost its nozzle'); await p.see('The nozzle fell off'); await p.tap('Later'); await p.js(`sim.o.indx_toolchanger.notice=null;sim.publish()`);
  await p.ready('Pick up a tool'); await p.tap('Pick up a tool'); await p.see('Which tool was printing?'); await p.tap('Dock 1'); await p.tap('Pick up T1'); await p.ready('Resume'); await p.tap('Resume'); await p.gone('Paused');
});
await test('434: the fan of the printhead stops in a print', 'speed=4&scene=print&port=next', async (p) => {
  await p.see('Printing'); await p.js('sim.more.fan();0'); await p.see('The heat break fan isn'); await sleep(600); await p.look('fan-print'); await p.tap('Close'); await p.see('The heat break fan stopped turning'); eq((await p.text()).includes('Heat break fan stopped\n'), false, 'said once');
  await p.js('sim.more.fan();0'); await p.gone('The heat break fan stopped turning'); await p.ready('Resume'); await p.tap('Resume'); await p.gone('Paused');
  // the question goes with a print that is canceled
  await p.see('Printing'); await p.js('sim.more.fan();0'); await p.see('The heat break fan isn'); await p.js(`void sim.script('CANCEL_PRINT')`); await p.see('Canceled'); await p.gone('Check the fan for debris'); eq(await p.js('sim.o.print_stats.state'), 'cancelled', 'canceled');
});
await test('434: ... and without a print, when the nozzle goes off', 'speed=4&port=next', async (p) => {
  await p.see('Ready'); await p.js('sim.o.extruder.target=200;sim.publish()'); await sleep(400); await p.js('sim.more.fan();0'); await p.see('Heat break fan stopped'); await p.see('keeps the nozzle heater off'); await p.look('fan-idle'); eq(await p.js('sim.o.extruder.target'), 0, 'off');
  await p.tap('OK'); await p.see('The heat break fan stopped turning'); await p.js(`sim.up=false;sim.emit('close');sim.start()`); await p.see('The heat break fan stopped turning', 20000); await sleep(800); eq((await p.text()).includes('Check the fan for debris'), false, 'known before: only its line'); await p.js('sim.more.fan();0'); await p.gone('The heat break fan stopped turning');
  // and after a restart of the printer
  await p.js('sim.restart()'); await p.see('is starting'); await p.see('Ready', 20000); await sleep(400); await p.js('sim.more.fan();0'); await p.see('The heat break fan stopped turning');
});
await test('429: a load is aborted at its last question', 'speed=4&port=next', async (p) => {
  await ear(p); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.look('load-check-abort');
  await p.tap('Abort'); await p.see('Ready', 20000); eq((await ran(p, '/_LOAD_FILAMENT_ABORT/')).length, 1, 'aborted'); eq(await p.js('[sim.o.filaments.loaded[6],sim.o.extruder.target]'), ['---', 0], 'the tool was empty before, and is again');
});
await test('429: ... and what was fed comes out again with Unload, for the material that is in there', 'speed=4&port=next', async (p) => {
  await ear(p); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Abort'); await p.see('Ready', 20000); await sleep(500); await p.look('load-aborted-home');
  await p.js('ran.length=0;dockside.acts.tool(6)'); await p.tap('Unload'); await p.see('Which filament is in tool 6'); await dead(p, 'Unload tool 6'); await p.look('take-out'); await p.tap('PETG'); await p.ready('Unload tool 6'); await p.look('take-out-petg');
  await p.brush('Unload tool 6'); await sleep(300); eq(await p.js('ran.length'), 0, 'a short touch'); await p.tap('Unload tool 6'); await p.see('Pull', 20000); await sleep(400); await p.look('take-out-done');
  eq([await ran(p, '/FILAMENT/'), await p.js('sim.o.filaments.loaded[6]')], [['SET_FILAMENT TOOL=6 TYPE=PETG', 'UNLOAD_FILAMENT TOOL=6'], '---'], 'the material first'); await p.tap('Done'); await p.see('Ready');
  // (not where the sensor sees nothing, nor for a print that has begun since, nor a tool that was loaded meanwhile)
  await till(p, '!sim.o.indx_filament_sensors.filament_detected[6]', 5000); await p.js('sim.publish();dockside.acts.tool(6)'); await p.ready('Load'); eq((await p.text()).includes('Unload'), false, 'nothing there'); await p.tap('Close');
  await p.js(`sim.o.indx_filament_sensors.filament_detected[6]=true;sim.publish();ran.length=0;dockside.acts.tool(6)`); await p.tap('Unload'); await p.tap('PLA'); await p.js(`sim.o.filaments.loaded[6]='PLA';sim.publish()`); await p.tap('Unload tool 6'); await p.see('This tool changed meanwhile'); eq(await ran(p, '/FILAMENT/'), [], 'nothing sent');
});
await test('435: a change whose last step fails goes on from its last question', 'speed=4&scene=print&port=next', async (p) => {
  await p.see('Printing'); await p.js(`void sim.script('M600')`); await p.see('pull', 20000); await p.see('Filament detected', 20000); await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(500); await p.js('sim.fails=true'); await p.tap('Resume print'); await p.see('Move out of range', 10000); await p.ready('Continue change'); await p.look('change-fails'); await p.brush('Continue change'); await sleep(300); await p.see('Operation failed');
  eq((await p.text()).includes('last question'), false, 'where it stopped'); await p.tap('Continue change'); await p.see('Purge more', 10000); await sleep(600); await p.tap('Resume print'); await p.gone('Paused', 20000); await p.see('Printing');
});
const changing = async (p) => { await ear(p); await p.see('Printing'); await p.js(`void sim.script('M600')`); await p.see('55 mm back', 20000); await p.see('Filament detected', 20000); await sleep(550); };
await test('435: a nozzle that comes off in a filament change: the printer fetches it and goes on', 'speed=4&scene=print&port=next', async (p) => {
  await changing(p); await p.js('sim.scenarios.lost();sim.publish()'); await p.see('Tool 1 fell off the head'); await p.see('The filament change continues after that', 10000); await p.look('change-lost');
  // put away for later: its page has the way back, and not the answers that the printer refuses
  await p.tap('Later'); await p.see('Return the nozzle to its dock first'); await dead(p, 'Continue'); await p.ready('Cancel print'); await p.look('change-lost-later'); await p.tap('Recover nozzle'); await p.see('Tool 1 fell off the head');
  await p.ready('Pick up T1 from its dock', 10000); await p.brush('Pick up T1 from its dock'); await sleep(300); eq(await ran(p, '/PICK|M600 TOOL/'), [], 'a short touch'); await p.tap('Pick up T1 from its dock'); await p.see('55 mm back', 10000);
  eq([await ran(p, '/PICK|M600 TOOL/'), await p.js('sim.o.indx_toolchanger.tool')], [['M600 TOOL=1 CHANGE=1 JOB=1'], 1], 'one command'); await sleep(600); await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(600); await p.tap('Resume print'); await p.gone('Paused', 20000); await p.see('Printing');
});
await test('435: ... with a printer from before that', 'speed=4&scene=print&port=before', async (p) => {
  await changing(p); await p.js('sim.scenarios.lost();sim.publish()'); await p.see('The filament change continues after that', 10000); await p.ready('Pick up T1 from its dock', 10000); await p.tap('Pick up T1 from its dock'); await p.see('55 mm back', 10000);
  eq(await ran(p, '/PICK|M600 TOOL/'), ['SCREEN_PICK TOOL=1', 'M600 TOOL=1'], 'both'); await sleep(600); await p.tap('Continue'); await p.see('Purge more', 20000);
});
await test('435: a change that has stopped goes on from the page of the print, and never in one that prints', 'speed=4&scene=print&port=next', async (p) => {
  await changing(p); await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(600); await p.js('sim.fails=true'); await p.tap('Resume print'); await p.see('Operation failed', 10000); await p.tap('Close');
  await p.see('The filament change isn’t finished'); await p.ready('Continue change'); await dead(p, 'Resume'); await dead(p, 'Change filament'); await p.look('change-open'); await p.brush('Continue change'); await sleep(300); eq(await ran(p, '/M600 TOOL/'), [], 'a short touch');
  await p.tap('Continue change'); await p.see('Purge more', 10000); await sleep(600);
  // stopped once more, but out of the bin: the print can go on as well, here or elsewhere, and then there is nothing to continue
  await p.js(`sim.fails='out'`); await p.tap('Resume print'); await p.see('Operation failed', 10000); await p.ready('Continue change'); await p.js(`void sim.script('RESUME')`); await till(p, `sim.o.print_stats.state==='printing'`, 10000); await sleep(400);
  await dead(p, 'Continue change'); await p.js('ran.length=0;dockside.acts.changeon()'); await sleep(400); eq(await ran(p, '/M600/'), [], 'not in a print that runs'); await p.tap('Close'); await p.see('Printing');
  // nor in a later pause, or the next print: what is left of that change is none of theirs
  await p.tap('Pause'); await p.ready('Resume'); eq(await p.js(`sim.o['gcode_macro M600'].step`), 'resuming', 'still noted'); await dead(p, 'Continue change'); await p.ready('Change filament on T1'); await p.js('dockside.acts.changeon()'); await sleep(300); eq(await ran(p, '/M600/'), [], 'nor in a later pause');
});
await test('435: a change that stopped out of the bin leaves both ways on', 'speed=4&scene=print&port=next', async (p) => {
  await changing(p); await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(600); await p.js(`sim.fails='out'`); await p.tap('Resume print'); await p.see('Operation failed', 10000); await p.tap('Close');
  await p.ready('Resume'); await p.ready('Continue change'); await p.look('change-open-out'); await p.tap('Resume'); await p.gone('Paused'); await p.see('Printing');
});
await test('435: a nozzle that somebody took out of the bin goes back before the question is answered', 'speed=4&scene=print&port=next', async (p) => {
  await changing(p); await p.js('sim.o.indx_nozzle_cleaner.in_cleaner=false;sim.publish()'); await p.ready('Continue change'); const answers = `document.querySelectorAll('[data-act=prompt]').length`; eq(await p.js(answers), 0, 'no answer that the printer refuses'); await p.ready('Cancel print'); await p.see('isn’t in the waste bin'); await p.look('change-out-of-bin'); await p.tap('Continue change'); await till(p, `${answers}>0`, 10000); await sleep(600); await p.tap('Continue'); await p.see('Purge more', 20000);
});
await test('434: the fan does not hide what a print ended with', 'speed=4&scene=print&port=next', async (p) => {
  await p.see('Printing'); await p.js(`sim.more.fan();0`); await p.see('The heat break fan isn'); await sleep(600); await p.tap('Close'); await p.ready('Resume'); await p.tap('Resume'); await p.tap('It’s fixed, resume'); await p.gone('Paused'); await p.see('The heat break fan stopped turning'); await p.js(`sim.finish('error');sim.o.print_stats.message='Example error of the printer';sim.publish()`); await p.see('Example error of the printer');
});
await test('434: a tool that the mapped print uses too: both ways are there', 'speed=4&scene=print&port=next', async (p) => {
  await ear(p); await paused434(p); await p.js(`(()=>{const m=sim.o.indx_tool_mapping;m.enabled=true;sim.hold(3);sim.publish()})()`); await p.see('Paused with T1, but T3 is in the printhead'); await p.ready('Pick up T1'); await p.tap('Resume'); await p.see('The print was paused with tool 1, and tool 3 is in the head'); await p.tap('OK');
  await p.tap('Pick up T1'); await p.gone('but T3'); await p.ready('Change filament on T1'); await p.tap('Resume'); await p.gone('Paused');
});
await test('434: a head that a tool change has left in a dock', 'speed=4&port=next', async (p) => {
  await p.see('Ready'); await p.js(`sim.o.indx_toolchanger.head_in_dock=7;sim.publish()`); await sleep(400); await p.js('dockside.acts.headask()'); await p.see('It may still be in dock 7, after a calibration or a tool change'); await p.look('head-in-dock');
});
// --- the review of 2026-12-26 (hyiger/dockside#287) ---
const SIZES274 = (p, js = '') => p.js(`(async()=>{const {FILES}=await import('./sim/data.js');window.F=(n)=>FILES.find(f=>f.path===n);sim.o.indx_nozzles.nozzles[2]={diameter:.6,high_flow:false,hardened:false};sim.o.indx_nozzles.nozzles[3]={diameter:.4,high_flow:false,hardened:false};${js};sim.publish()})()`), B274 = 'cable_clip_4x.gcode';
await test('274: nozzle sizes that can’t be read are something to look at, now and later', 'speed=4&nozzles', async (p) => {
  await p.see('Ready'); await ear(p); await SIZES274(p, `F('${B274}').nozzles=false`); await openFile(p, B274, 'Check the nozzle size of T2'); await p.see('T2 has a 0.6 mm nozzle'); await p.see('Print anyway'); eq((await p.text()).includes('Ready to print'), false, 'not ready'); await p.look('sizes-unread');
  await p.tap('Start later'); await p.see('T2: nozzle size couldn’t be checked'); await p.look('sizes-unread-later'); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400); eq(await p.js('dockside.s.plate.due.seen'), ['T2: nozzle size couldn’t be checked'], 'noted as seen');
  // what somebody has seen does not cancel it
  await dueIn(p, 60000); await sleep(6500); eq(await armed157(p), B274, 'it stays');
});
await test('274: a check of the sizes that is still on its way when the start is pressed', 'speed=4&nozzles', async (p) => {
  await p.see('Ready'); await ear(p); await SIZES274(p, `const c=sim.tail.bind(sim);window.go=null;sim.tail=(f)=>new Promise((y,n)=>{window.go=(ok)=>ok?c(f).then(y,n):n(new Error('Timeout'))})`);
  await openFile(p, B274, 'Checking the nozzle size for T2'); await p.look('sizes-asked'); await p.tap('Start print'); await sleep(500); eq(await ran(p, '/SDCARD_PRINT_FILE/'), [], 'it waits for them'); await p.js('go(false);0'); await p.see('The print settings changed'); await p.see('Check the nozzle size of T2'); await sleep(500); eq(await ran(p, '/SDCARD_PRINT_FILE/'), [], 'and nothing starts');
  await p.tap('Print anyway'); await p.see('Preparing', 10000); eq((await ran(p, '/SDCARD_PRINT_FILE/')).length, 1, 'after another look');
});
await test('274: ... the same for a print that starts later', 'speed=4&nozzles', async (p) => {
  await p.see('Ready'); await ear(p); await SIZES274(p, `const c=sim.tail.bind(sim);window.go=null;sim.tail=(f)=>new Promise((y,n)=>{window.go=(ok)=>ok?c(f).then(y,n):n(new Error('Timeout'))})`);
  await openFile(p, B274, 'Checking the nozzle size for T2'); await p.tap('Start later'); await p.tap('1 h'); await sleep(500); await p.js('go(false);0'); await p.see('The print settings changed'); await sleep(500); eq([await ran(p, '/PRINT_AFTER/'), await armed157(p)], [[], ''], 'nothing is set');
});
await test('274: sizes that match, and one that doesn’t', 'speed=4&nozzles', async (p) => {
  await p.see('Ready'); await ear(p); await SIZES274(p, `F('${B274}').nozzles=[.4,.4,.6,.4,.4,.4,.4,.4];const c=sim.tail.bind(sim);window.go=null;sim.tail=(f)=>new Promise((y,n)=>{window.go=()=>c(f).then(y,n)})`);
  await openFile(p, B274, 'Checking the nozzle size for T2'); await p.tap('Start print'); await sleep(400); await p.js('go();0'); await p.see('Preparing', 10000); eq((await ran(p, '/SDCARD_PRINT_FILE/')).length, 1, 'they match: it starts');
  await p.js(`sim.finish('complete');sim.publish()`); await p.see('Finished'); await p.js(`sim.o.indx_nozzles.nozzles[2]={diameter:.8,high_flow:false,hardened:false};sim.publish();dockside.set({view:'files',file:'${B274}'})`); await p.see('Tool mismatches'); eq((await p.text()).includes('couldn’t read which nozzle'), false, 'a real mismatch says so');
});
const MINE275 = (p, n, x) => p.js(`dockside.setSpool(${n},${JSON.stringify(x)});0`), CLIP = 'cable_clip_4x.gcode';
await test('275: a file that is scheduled as it was sliced keeps to the filament that was in its tools', 'speed=4', async (p) => {
  await p.see('Ready'); await sched157(p); const { has, plan } = await p.js('dockside.s.plate.due'); eq([Object.keys(has).length > 1, plan ?? null], [true, null], 'each of its tools, and no other assignments'); const n = +Object.keys(has)[0], was = await p.js(`dockside.s.spools[${n}]||null`);
  await p.tap('Home'); await MINE275(p, n, { type: has[n].type, name: 'Azure Blue', vendor: 'Prusament', color: '#2060d0' }); await p.see(`scheduled, but T${n} has different filament now`); await p.look('sliced-other');
  // put right again: it stays
  await MINE275(p, n, was || { type: has[n].type, name: 'x', vendor: '', color: '#fff' }); if (was) { await p.gone('has different filament now'); await dueIn(p, 60000); await sleep(6500); eq(await armed157(p), CLIP, 'the same filament again'); }
  await MINE275(p, n, { type: has[n].type, name: 'Azure Blue', vendor: 'Prusament', color: '#2060d0' }); if (!was) await dueIn(p, 60000); await p.see(`no longer matches the tools (T${n} has different filament now)`, 20000); eq(await armed157(p), '', 'canceled shortly before');
});
await test('275: ... also after another print and a clear plate', 'speed=4', async (p) => {
  await p.see('Ready'); await sched157(p); const has = await p.js('dockside.s.plate.due.has'), n = +Object.keys(has)[0];
  await p.js(`(async()=>{await sim.SDCARD_PRINT_FILE({FILENAME:'m600_test.gcode'});sim.publish();await new Promise(r=>setTimeout(r,600));sim.finish('complete');sim.publish()})()`); await p.see('needs a clear plate', 15000); await sleep(500); eq(await p.js('dockside.s.plate.wait.has'), has, 'it waits with them');
  await p.tap('Home').catch(() => {}); await MINE275(p, n, { type: has[n].type, name: 'Azure Blue', vendor: 'Prusament', color: '#2060d0' }); await sleep(300); await p.tap('Plate is clear'); await p.see(`T${n} has different filament now`, 15000); await sleep(500); eq(await armed157(p), '', 'not set again');
});
await test('275: another roll of the same filament, and a name that was only corrected', 'speed=4&fdb=on', async (p) => {
  await p.see('Ready'); const roll = (n, name = 'Prusament PLA Galaxy Black') => ({ type: 'PLA', name, vendor: 'Prusament', color: '#2f3137', left: 900, label: `Roll ${n}`, db: { filament: 'fdb-pla-1', spool: `sp-${n}` } });
  await MINE275(p, 1, roll(1)); await sleep(500); await sched157(p); eq((await p.js('dockside.s.plate.due.has'))[1]?.roll, 'sp-1', 'which roll it was'); await p.tap('Home');
  await MINE275(p, 1, roll(1, 'Prusament PLA Galaxy Black (dried)')); await sleep(500); eq((await p.text()).includes('scheduled, but'), false, 'another name for it'); await MINE275(p, 1, roll(2)); await p.see('scheduled, but T1 has a different spool now'); await p.look('sliced-roll'); await MINE275(p, 1, roll(1)); await p.gone('has a different spool now');
});
await test('276: a printer with an older safety check says so', 'speed=4&port=old', async (p) => {
  await p.see('Ready'); await p.js(`dockside.acts.sheet('about')`); await p.see('Safety check'); await p.see('Older'); await p.see('a print sent from a computer or a dock being calibrated by hand'); await p.see('Tool assignments that a print leaves behind stay set'); await p.look('about-older'); await p.tap('Close');
  await p.js(`dockside.s.cmds.delete('_SCREEN_CHECK');dockside.acts.sheet('about')`); await p.see('This printer doesn’t check by itself'); await p.tap('Close'); await p.js(`dockside.s.cmds.add('_SCREEN_CHECK');dockside.s.guard=null;dockside.acts.sheet('about')`); await p.see('couldn’t read what this printer checks'); await p.look('about-unread');
});
await test('276: ... and one with the full check has nothing to add', 'speed=4', async (p) => { await p.see('Ready'); await p.js(`dockside.acts.sheet('about')`); await p.see('Complete'); eq(await p.js(`document.querySelectorAll('.dlg p.w').length`), 0, 'no warning'); await p.look('about-complete'); });
// (a computer begins to print in the moment in which the command arrives, behind the last question of this screen)
const HOST276 = (p) => p.js(`(()=>{const c=sim.script.bind(sim);let on=true;sim.script=(t)=>{if(on&&/^_SCREEN_CHECK/.test(t)){on=false;sim.hostJob(true);sim.o.extruder.target=220;sim.o.heater_bed.target=70;sim.publish()}return c(t)}})()`), heat276 = (p) => p.js('[sim.o.extruder.target,sim.o.heater_bed.target,!!sim.host]');
await test('276: a print from a computer that begins as the heat goes off: the full check stops it', 'speed=4', async (p) => {
  await p.see('Ready'); await p.js(`sim.o.extruder.target=200;sim.o.heater_bed.target=60;sim.publish()`); await sleep(300); await HOST276(p); await p.js('dockside.acts.cooldown();0'); await p.see('Print in progress'); eq(await heat276(p), [220, 70, true], 'it keeps its heat');
});
await test('276: ... and with the older one Dockside says what happened', 'speed=4&port=old', async (p) => {
  await p.see('Ready'); await p.js(`sim.o.extruder.target=200;sim.o.heater_bed.target=60;sim.publish()`); await sleep(300); await HOST276(p); await p.js('dockside.acts.cooldown();0'); await p.see('too old to prevent that'); await p.look('older-late'); eq(await heat276(p), [0, 0, true], 'nothing could stop it');
  // one that has begun before the command goes out is found, and one at rest is as always
  await p.js(`dockside.s.errors=[];sim.hostJob(false);sim.o.extruder.target=200;sim.publish()`); await sleep(400); await p.js('dockside.acts.cooldown();0'); await sleep(600); eq([await heat276(p), await p.js('dockside.s.errors.length')], [[0, 0, false], 0], 'at rest');
});
await test('276: with the older check nothing goes out that nobody has asked for', 'speed=4&port=old', async (p) => {
  await ear(p); await p.sim('print'); await p.see('Printing'); await p.js(`Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[1,0,2,3,4,5,6,7],joins:[]});sim.publish()`); await sleep(400); await p.js(`ran.length=0;sim.finish('complete');sim.publish()`); await p.see('Finished'); await sleep(3000); eq(await p.js('ran'), [], 'the assignments stay');
  // the next print from here has its own
  await p.js(`dockside.set({view:'files',file:'m600_test.gcode'})`); await p.tap('Plate is clear'); await sleep(300); await p.js(`dockside.acts.start('m600_test.gcode');0`); await p.see('Preparing', 10000); eq(await p.js('sim.o.indx_tool_mapping.enabled'), false, 'as it was sliced');
});
await test('276: a dock that another screen has begun to calibrate, with the older check', 'speed=4&port=old', async (p) => {
  await ear(p); await p.see('Ready'); await p.tap('Control'); await sleep(300); await p.js(`(()=>{const q=sim.answer.bind(sim);let on=true;sim.answer=async(m,a)=>{if(on&&m==='printer.objects.query'&&'exclude_object' in a.objects){on=false;sim.o.indx_toolchanger.calibrating=3}return q(m,a)}})();ran.length=0;dockside.acts.park();0`); await sleep(800); eq(await ran(p, '/SCREEN_PARK/'), [], 'nothing moves'); await p.see('Push the printhead into dock 3'); eq(await p.js(`dockside.s.errors.map(x=>/No command was sent/.test(x.text))`), [true], 'and it is said');
});
const sched277 = async (p) => { await p.js(`dockside.acts.later('m600_test.gcode');0`); await p.tap('1 h'); await p.see('is scheduled'); await sleep(300); };
const pace277 = (p) => p.js('[sim.o.gcode_move.speed_factor,sim.o.gcode_move.extrude_factor]'), SET277 = 'sim.o.gcode_move.speed_factor=1.3;sim.o.gcode_move.extrude_factor=.95;sim.publish()';
await test('277: the newest printer puts speed and flow back by itself, also for a print that was scheduled before', 'speed=4&port=next', async (p) => {
  await ear(p); await p.see('Ready'); await sched277(p); await p.js(`ran.length=0;${SET277}`); await sleep(300); await itsTime(p); await p.see('Preparing'); await sleep(400); eq([await pace277(p), await ran(p, '/^M22[01]/')], [[1, 1], []], 'back, and not from this screen');
  await p.see('Printing', 20000); await p.tap('Adjust'); await p.see('100%'); eq(await p.js(`[...document.querySelectorAll('.dlg [data-slide=speed],.dlg [data-slide=flow]')].map(x=>x.getAttribute('aria-valuetext'))`), ['100%', '100%'], 'and Adjust says so'); await p.tap('Done');
  // what somebody sets in the print is for this one: until its end, and until it is canceled
  await p.js(SET277); await p.see('Speed 130%, Flow 95%'); await p.js(`sim.finish('complete');sim.publish()`); await p.see('Finished'); eq(await pace277(p), [1, 1], 'a normal end'); await p.js(`sim.scenarios.print();sim.publish()`); await p.see('Printing'); await p.js(SET277); await sleep(200); await p.js(`void sim.script('CANCEL_PRINT')`); await p.see('Canceled'); eq(await pace277(p), [1, 1], 'canceled');
});
await test('277: ... and for one of a computer, but not in the middle of another', 'speed=4&port=next', async (p) => {
  await p.see('Ready'); await p.js(`${SET277};sim.hostJob(true)`); eq(await pace277(p), [1, 1], 'its host says that it begins'); await p.js(`${SET277};sim.begin((await import('./sim/data.js')).FILES[5],0)`.replace(/^(.*)$/, '(async()=>{$1})()')); eq(await pace277(p), [1.3, .95], 'its file is loaded: it has begun already'); await p.js(`sim.finish('complete');sim.hostJob(false)`); eq(await pace277(p), [1, 1], 'over');
  await p.js(`${SET277};sim.hostJob(true,false)`); eq(await pace277(p), [1.3, .95], 'one that is only seen by its moves has sent what it wants'); await p.js('sim.hostJob(false)'); eq(await pace277(p), [1, 1], 'over, too');
});
await test('277: an older printer keeps them, for a print that was scheduled before too', 'speed=4&port=before', async (p) => {
  await p.see('Ready'); await sched277(p); await p.js(SET277); await itsTime(p); await p.see('Preparing'); eq(await pace277(p), [1.3, .95], 'as they were set'); await p.see('Speed 130%, Flow 95%', 20000);
});
await test('278: the review of a load says which roll it is', `${NFC}&port=next&page&narrow`, async (p) => {
  await p.see('Ready'); await chooses(p); const says = () => p.js(`(()=>{const b=document.querySelectorAll('.rev .blob'),x=b[b.length-1];return [x.innerText.replace(/\\s+/g,' ').trim(),x.getAttribute('role')]})()`);
  await held423(p, { id: 'sp-1' }); eq(await says(), ['PLA Prusament PLA Galaxy Black Roll 1, 853 g, Drybox A', 'status'], 'one'); await p.look('review-roll'); await held423(p, { id: 'sp-2' }); eq(await says(), ['PLA Prusament PLA Galaxy Black Roll 2, 1000 g, Shelf', 'status'], 'the other, and it is read out');
  await p.size(390, 844, true); await sleep(600); await fine(p, 'review-roll-phone'); await p.size(1280, 720, false); await sleep(300); await p.tap('Load tool 6'); await p.see('Insert', 20000); await sleep(400); eq(await p.js(`[...dockside.ui.flow?[dockside.ui.flow.to.db.spool]:[]]`), ['sp-2'], 'what the review said goes in');
});
await test('278: rolls that nothing tells apart have the end of their number', 'speed=4&fdb=on', async (p) => {
  await p.see('Ready'); await p.js(`(()=>{const f=dockside.s.fdb.items.find(x=>x.id==='fdb-pla-1');f.spools=[{...f.spools[0],id:'65f0aa00000000000000c1a1',label:'',left_g:900,location:null},{...f.spools[1],id:'65f0aa00000000000000c1b2',label:'',left_g:900,location:null}];dockside.set({})})()`); await chooses(p); await p.js(`dockside.set({picker:{...dockside.ui.picker,type:'PLA'}})`); await sleep(200);
  const pick = async (i) => { await p.js(`dockside.acts.respool?.();0`); await sleep(100); await p.js(`dockside.acts.spool([...document.querySelectorAll('.spools .sp')].filter(b=>b.innerText.includes('Galaxy Black'))[${i}].dataset.arg)`); await p.see('Hold to start'); return p.js(`document.querySelector('.rev .blob .roll').innerText`); };
  eq([await pick(0), await pick(1)], ['Spool ID …00c1a1, 900 g', 'Spool ID …00c1b2, 900 g'], 'each its own'); await p.look('review-roll-id');
});
const fan273 = 'sim.more.fan();0';
await test('273: the fan of the printhead in a print from a computer', 'speed=4&port=next&page&narrow', async (p) => {
  await p.see('Ready'); await p.js(`sim.hostJob(true);sim.publish()`); await p.see('A computer is sending this print'); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await p.see('The heat break fan stopped turning'); await p.see('A computer is sending this print'); await p.look('host-fan'); await p.tap('The heat break fan stopped turning'); await p.see('The print is still running'); await p.look('host-fan-more'); await p.tap('Close');
  await p.js(`sim.o.pause_resume.is_paused=true;sim.changerJob();sim.publish()`); await p.see('paused'); await p.see('The heat break fan stopped turning'); await p.look('host-fan-paused'); await p.size(390, 844, true); await sleep(600); await fine(p, 'host-fan-phone'); await p.size(1280, 720, false); await sleep(300);
  // the dimmed screen has it too, and it goes when the fan turns again
  await p.js(`dockside.s.prefs={...dockside.s.prefs};dockside.ui.asleep=true;dockside.set({})`); await sleep(300); await p.js(`sim.o.indx_heatbreak_fan.stalled=false;sim.publish()`); await p.gone('The heat break fan stopped turning');
});
await test('273: whoever resumes a print with the fan standing still has to say that it was seen to', 'speed=4&scene=print&port=next', async (p) => {
  await ear(p); await p.see('Printing'); await p.js(fan273); await p.see('The heat break fan isn'); await sleep(600); await p.tap('Close'); await p.see('The heat break fan stopped turning'); await p.js('ran.length=0'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await p.look('fan-resume'); await p.tap('Not yet'); await sleep(300); eq(await ran(p, '/RESUME/'), [], 'nothing was sent'); await p.see('Paused');
  await p.tap('Resume'); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await p.tap('It’s fixed, resume'); await p.gone('Paused'); eq((await ran(p, '/RESUME/')).length, 1, 'sent');
  // STOP and Cancel stay where they are
  await p.js(`sim.script('PAUSE').then(()=>0)`); await p.see('Paused'); await p.ready('Cancel print'); await p.ready('STOP'); await p.see('The heat break fan stopped turning');
});
await test('283: the printer’s answer to “It’s in the middle” comes late, and a tap in a bad moment gets one too', 'speed=4&port=before', async (p) => {
  await ear(p); await p.see('Ready'); await p.js(`sim.up=false;sim.emit('close')`); await sleep(300); await p.js(GIVEN_UP); await p.js('sim.start()'); await p.see(AWAY, 20000); await p.ready('It’s in the middle', 15000);
  // the printer has begun to work in this moment, and the button is still there
  await p.js(`sim.o.idle_timeout.state='Printing';dockside.acts.dockaside();0`); await p.see('Nothing was sent. Try again.', 4000); eq(await p.js('sim.db.plate.dock'), 2, 'not taken, and it says so'); await p.js(`sim.o.idle_timeout.state='Ready';sim.publish()`); await p.gone('Nothing was sent. Try again.', 8000);
  await holdBack(p, '/post_item.*"plate.dock"/'); await p.ready('It’s in the middle', 9000); await p.tap('It’s in the middle'); await till(p, 'held===1', 9000); await sleep(1200); eq(await moves(p), [], 'nothing moves meanwhile'); await p.js('letGo();0'); await out283(p); await sched157(p); eq(await armed157(p), 'cable_clip_4x.gcode', 'and then a print can be scheduled');
});
// (what an independent look at these changes has found)
await test('273: a cancel that waits says so beside the fan, and STOP ends it', 'speed=4&scene=print&port=next&page&narrow', async (p) => {
  await p.see('Printing'); await p.js(fan273); await p.see('The heat break fan isn'); await sleep(600); await p.tap('Close'); await p.ready('Resume'); await p.tap('Resume'); await p.tap('It’s fixed, resume'); await p.gone('Paused'); await p.see('Printing'); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish();${HEATS}`);
  await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js('dockside.acts.yes();0'); await p.see('STOP ends it now.', 5000); await p.see('The heat break fan stopped turning'); await p.look('fan-cancel-waits');
  // the same on a phone, held upright and sideways: both can be read, STOP is under the thumb, and what waits comes about
  for (const [w, h] of [[390, 844], [844, 390]]) { await p.size(w, h); await p.js('scrollTo(0,0)'); await fine(p, `fan-cancel-waits-${w}`); await reads(p, 'STOP ends it now.', 'The heat break fan stopped turning'); eq((await shape(p))[1], true, 'STOP is in the window'); await p.ready('STOP'); }
  eq(await p.js('sim.o.print_stats.state'), 'printing', 'it still waits'); await p.js('sim.heating=false;0'); await p.see('Canceled', 9000); eq(await p.js('sim.o.print_stats.state'), 'cancelled', 'and then the print is over'); await p.size(1280, 720, false);
});
await test('273: the fan hides nothing else that is wrong with a print', 'speed=4&scene=print&port=next', async (p) => {
  await paused434(p); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.hold(3);sim.publish()`); await p.see('Paused with T1, but T3 is in the printhead'); await p.see('The heat break fan stopped turning'); await p.look('fan-wrong-tool');
  await p.js(`sim.hold(1);sim.o.chamber_protection={state:'critical',temperature:71};sim.publish()`); await p.see('heaters off, fans at full speed'); await p.see('The heat break fan stopped turning');
});
await test('273: a filament change does not go on past the fan', 'speed=4&scene=print&port=next', async (p) => {
  await ear(p); await paused434(p); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await p.see('The heat break fan stopped turning'); await p.tap('Change filament on T1'); await p.see('Check it first'); await p.look('fan-change'); await p.tap('Change filament'); await p.see('55 mm back', 20000); await p.see('Filament detected', 20000); await sleep(550); await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(600);
  // the last answer lets the print go on, with a hot nozzle: a fan that turned would have been seen
  await p.tap('Resume print'); await p.see('Resume without the heat break fan?'); await p.look('fan-change-resume'); await p.tap('Not yet'); await sleep(300); eq(await ran(p, '/_PRINT_CHANGE_RESUME/'), [], 'not sent'); await p.see('Purge more'); await p.tap('Resume print'); await p.tap('Resume anyway'); await till(p, `sim.o.print_stats.state==='printing'`, 20000); eq((await ran(p, '/_PRINT_CHANGE_RESUME/')).length, 1, 'once');
});
await test('273: ... and one that has stopped goes on after the same question. With a fan that turns nobody is asked', 'speed=4&scene=print&port=next', async (p) => {
  await changing(p); await p.js('sim.o.indx_nozzle_cleaner.in_cleaner=false;sim.o.indx_heatbreak_fan.stalled=true;sim.publish()'); await p.ready('Continue change'); await p.js('ran.length=0'); await p.tap('Continue change'); await p.see('Is the heat break fan fixed?'); await p.tap('Not yet'); await sleep(300); eq(await ran(p, '/M600/'), [], 'not sent');
  await p.tap('Continue change'); await p.tap('It’s fixed, continue'); await till(p, `ran.some(l=>/^M600/.test(l))`, 9000); await p.js('sim.o.indx_heatbreak_fan.stalled=false;sim.publish()'); await till(p, `document.querySelectorAll('[data-act=prompt]').length>0`, 10000); await sleep(600); await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(600); await p.tap('Resume print'); await till(p, `sim.o.print_stats.state==='printing'`, 20000);
});
await test('280: nobody is asked to reach for the head while a print runs', 'speed=4&port=before', async (p) => {
  await ear(p); await refuse(p, '/database.*plate/'); await p.js(`sim.up=false;sim.emit('close');sim.start()`); await till(p, 'dockside.s.synced'); await sleep(900); await p.js(`sim.o.toolhead.homed_axes='';dockside.s.errors=[];sim.publish();dockside.acts.home()`); await p.see('Is the printhead clear of the docks?'); await p.see('pull it straight out by hand', 5000); await p.ready('It’s clear');
  await p.js(`sim.hostJob(true);sim.publish()`); await p.see('Print in progress'); await p.see('Keep your hands out'); eq((await p.text()).includes('pull it straight out'), false, 'runs'); await dead(p, 'It’s clear'); await p.look('head-in-print');
  await p.js(`sim.o.pause_resume.is_paused=true;sim.publish()`); await sleep(900); eq((await p.text()).includes('pull it straight out'), false, 'paused'); await dead(p, 'It’s clear');
});
for (const [what, keep, stays] of [['the version before has scheduled stays', '', true], ['has a tool with a nozzle that nobody could check, unseen, does not start', 'has,', false]]) await test(`274: a print that ${what}`, 'speed=4&nozzles', async (p) => {
  await p.see('Ready'); await ear(p); await SIZES274(p, `F('${B274}').nozzles=false`); await openFile(p, B274, 'Check the nozzle size of T2'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400);
  // (what is noted with it had neither the filament nor the sizes, and nobody was told of them)
  await p.js(`(()=>{for(const o of [sim.db.plate,dockside.s.plate]){const {has,sizes,seen,...d}=o.due;o.due={...d${keep && ',has'}}}})()`); await dueIn(p, 60000); await sleep(6500); eq(await armed157(p), stays ? B274 : '', stays ? 'it stays' : 'canceled');
});
await test('276: a printer without the check is asked right before as well', 'speed=4', async (p) => {
  await p.see('Ready'); await ear(p); await p.js(`dockside.s.cmds.delete('_SCREEN_CHECK');dockside.set({})`); await p.tap('Preheat'); await p.ready('Heat bed and T3'); await p.js(`(()=>{const c=sim.answer.bind(sim);let n=0;sim.answer=async(m,q)=>{if(m==='printer.objects.query'&&q.objects.print_stats!==undefined&&!n++)sim.hostJob(true);return c(m,q)}})()`); await p.tap('Heat bed and T3'); await p.see('A print has started meanwhile', 9000); await sleep(400); eq(await ran(p, '/M140|SET_INDX_TOOL_TEMP/'), [], 'nothing heats in a print that has just begun');
});
await test('276: what the page says of tools that a print leaves behind is true for this printer', 'speed=4&port=next', async (p) => {
  const LEFT = 'Tool assignments that a print leaves behind'; await p.see('Ready'); await p.js(`dockside.s.cmds.delete('_SCREEN_CHECK');dockside.acts.sheet('about')`); await p.see('This printer doesn’t check by itself'); eq((await p.text()).includes(LEFT), false, 'the newest printer puts them back itself');
});
// --- a spool whose tag was read before the page was there, and that is known only later (hyiger/coreone-indx-klipper#451) ---
const read451 = async (p) => { const n = await p.js('sim.tagRead()'); await till(p, `dockside.s.p.filament_stock.scan.last===${n}`); return n; }, late451 = async (p, number, x = PLA423) => { await sleep(500); await held423(p, { ...x, number }); };
await test('451: a spool that is looked up is not for another tool', NFC, async (p) => {
  await ear(p); await chooses(p); const n = await read451(p); await sleep(400); eq((await picked(p))[1], null, 'nobody knows it yet'); await p.js('dockside.set({picker:null})'); await chooses(p, 0, 'change'); const was = await picked(p); await late451(p, n); eq(await picked(p), was, 'the choice for tool 0'); eq(await p.js('sim.o.filament_stock.scan.number'), n, 'it did come');
  await held423(p, PETG423); eq((await picked(p))[1], 'Examplevendor PETG Sea Blue', 'the next one is for it'); eq(await sent423(p), [], 'nothing was sent');
  // two of them, one after the other: the first is of before, the second is for this page
  await p.js('dockside.set({picker:null})'); const a = await read451(p); await sleep(400); await chooses(p); const b = await read451(p); await late451(p, a, PETG423); eq((await picked(p))[1], null, 'the first'); await late451(p, b); eq((await picked(p))[1], 'Prusament PLA Jungle Green', 'the second');
});
await test('451: a spool that is looked up while the same page stays is taken', NFC, async (p) => {
  await ear(p); await chooses(p); const n = await read451(p); await sleep(400); await p.tap('PETG'); await late451(p, n); await p.see('Load tool 6'); eq(await picked(p), ['PLA', 'Prusament PLA Jungle Green', false, null], 'chosen');
  // one that is still looked up does not end a hold: it is for the spool that the page shows
  await read451(p); await sleep(400); await p.tap('Load tool 6'); await p.see('Load PLA into tool 6', 20000); eq((await sent423(p))[0], 'LOAD_FILAMENT TOOL=6 FILAMENT=PLA SPOOL=sp-3', 'sent');   // (with the spool since hyiger/dockside#308, see 'nfc: several tools, and a load that began here')
});
await test('451: what was held to the reader for the printer’s question, or in the editor, is not for the page behind it', NFC, async (p) => {
  await ear(p); await p.js(`dockside.setSpool(1,null);sim.o.filaments.loaded[1]='---';sim.slots();sim.o.indx_filament_sensors.filament_detected[1]=false`); await sleep(600); await chooses(p); await p.tap('Prusament PLA Galaxy Black'); await p.see('Load tool 6'); const was = await picked(p);
  await p.js(`sim.o.indx_filament_sensors.filament_detected[1]=true;sim.offers(1)`); await p.see('Filament in tool 1'); const n = await read451(p); await sleep(600); await p.tap('Not now'); await p.see('Load tool 6'); await late451(p, n, PETG423); eq(await picked(p), was, 'the choice for tool 6'); await p.see('Galaxy Black');
  await p.tap('Back'); await p.tap('Add filament').catch(() => p.js(`dockside.acts.spoolnew()`)); await sleep(300); const m = await read451(p); await p.js('dockside.set({fil:null,keys:null})'); await sleep(300); await late451(p, m, PETG423); eq((await picked(p))[1], null, 'after the editor'); await held423(p, PLA423); eq((await picked(p))[1], 'Prusament PLA Jungle Green', 'and the next one is taken'); eq(await p.js('ran.filter(l=>/LOAD|SPOOL/.test(l)&&!/DISMISS/.test(l))'), [], 'nothing is loaded');
});
await test('451: a spool for the printer’s question is for its page here too', NFC, async (p) => {
  await ear(p); const old = await read451(p); await p.sim('push'); await p.see('choose the material'); await sleep(600); await late451(p, old, PETG423); await p.see('choose the material'); const n = await read451(p); await sleep(600); await p.tap('PETG'); await p.see('Or hold the spool to the reader'); eq((await picked(p))[1], null, 'the one before the question is not for it'); await late451(p, n); await p.see('Load tool 6'); eq(await picked(p), ['PLA', 'Prusament PLA Jungle Green', false, 6], 'the one since is');
});
await test('451: the new spool of a change in a print is one that was held there since it was asked', NFC, async (p) => {
  await p.sim('print'); await p.see('Printing'); const n = await p.js('sim.o.indx_toolchanger.tool'); await p.js(`sim.o.filaments.loaded[${n}]='PLA';sim.slots()`); await sleep(600); await p.tap('Change filament on T'); await p.tap('Change filament'); await p.see('55 mm back', 20000); const a = await read451(p); await sleep(400); await p.tap('Which spool are you loading?'); await p.see('Or hold the spool to the reader'); await late451(p, a); await p.see('Or hold the spool to the reader'); eq(await p.js('dockside.ui.flow.to??null'), null, 'from before');
  const b = await read451(p); await late451(p, b); await p.see('New spool'); await p.see('Jungle Green'); eq(await p.js('dockside.ui.flow.to?.name'), 'Prusament PLA Jungle Green', 'since');
});
await test('451: Klipper counts from 0 again when it starts, and a printer from before counts a spool when it comes', NFC, async (p) => {
  const none = (more) => p.js(`sim.o.filament_stock.scan={number:0,match:null,problem:null,spool:null,loadable:false${more}};sim.publish()`);
  await held423(p, PLA423); await held423(p, PETG423); await chooses(p); await none(',last:0'); await sleep(500); eq((await picked(p))[1], null, 'none yet'); const n = await read451(p); await late451(p, n); eq([n, (await picked(p))[1]], [1, 'Prusament PLA Jungle Green'], 'its first one');
  await p.js('dockside.set({picker:null})'); await none(''); await held423(p, PETG423); await chooses(p); eq((await picked(p))[1], null, 'from before'); await held423(p, PLA423); eq([await p.js('sim.o.filament_stock.scan.last??null'), (await picked(p))[1]], [null, 'Prusament PLA Jungle Green'], 'the port before #451');
});
// The extruder on Control, and longer lengths for pulling filament back
const openFeed = async (p) => { await ear(p); await p.tap('Control'); await p.tap('Extruder'); };
// (by itself: the label of its tab, Extruder, begins the same)
const noPush = async (p) => eq(await p.js(`document.querySelector('[data-act="feedgo"][data-arg^="1,"]').disabled`), true, 'Extrude is locked');
const mms = (p) => p.js(`[...document.querySelectorAll('[data-act="feedmm"]')].map(b=>+b.dataset.arg)`);
const FED60 = 'speed=6&port=next';
await test('extruder: on Control, from cold to the filament moving', 'speed=6', async (p) => {
  await openFeed(p); await p.see('too cold to feed filament'); await p.see('PETG preset of 230 °C'); await noPush(p); await dead(p, 'Retract'); await p.look('ext-cold');
  await p.tap('Heat to 230 °C'); await p.see('heating to 230°'); await p.see('The printhead stays in place', 20000); await p.ready('Retract'); await p.tap('10 mm'); await p.tap('Extrude'); await p.see('10 mm extruded so far'); await p.tap('2 mm'); await p.ready('Retract'); await p.tap('Retract'); await p.see('8 mm extruded so far'); await p.look('ext-hot');
  eq(alone(await ran(p, '/SCREEN_FEED|TARGET/')), ['SET_INDX_TOOL_TEMPERATURE TOOL=3 TARGET=230', 'SCREEN_FEED TOOL=3 LENGTH=10', 'SCREEN_FEED TOOL=3 LENGTH=-2'], 'sent');
  await p.ready('Turn off heater'); await p.tap('Turn off heater'); await p.see('heater off'); await p.tap('Set temperature'); await p.see('Nozzle T3'); await p.tap('Back'); await p.see('Fans and light');
});
await test('extruder: a printer that does not say how far takes 10 mm both ways', 'speed=6&port=415', async (p) => {
  await openFeed(p); await p.see('Retract'); eq(await mms(p), [2, 5, 10], 'lengths'); await p.js(`dockside.acts.go('home')`); await p.tap('3 Active'); await p.see('Extrude or retract up to 10 mm'); await p.tap('Manual feed'); await p.see('too cold'); eq(await mms(p), [2, 5, 10], 'in the dialog');
  await p.js(`sim.o.extruder.temperature=sim.o.extruder.target=230;ran.length=0;dockside.acts.feedmm(60)`); await p.ready('Retract'); await p.tap('Retract'); await p.see('mm retracted'); eq(alone(await ran(p, '/SCREEN_FEED/')), ['SCREEN_FEED TOOL=3 LENGTH=-5'], 'a length it does not have is not sent');
});
await test('extruder: 60 mm back, held, and the tool is empty then', FED60, async (p) => {
  await openFeed(p); await p.see('Retract'); eq(await mms(p), [2, 5, 10, 30, 60], 'lengths'); await p.js(`sim.o.extruder.temperature=sim.o.extruder.target=230`); await p.ready('Retract'); await p.tap('60 mm'); await p.see('then records the tool as empty'); await noPush(p); await p.see('Up to 10 mm'); await p.look('ext-60');
  await p.js(`dockside.acts.feedgo('1,3')`); await sleep(300); eq(await ran(p, '/SCREEN_FEED/'), [], 'no 60 mm forward');
  await p.brush('Retract'); await sleep(300); eq(await ran(p, '/SCREEN_FEED/'), [], 'a short tap is not enough');
  await p.tap('Retract'); await p.see('60 mm retracted so far', 20000); await p.see('has T3 recorded as empty'); eq(await p.js('sim.o.filaments.loaded[3]'), '---', 'empty by the printer'); await p.look('ext-emptied');
  await p.ready('Retract'); await p.tap('30 mm'); await p.tap('Retract'); await p.see('90 mm retracted so far', 20000); eq(await ran(p, '/SCREEN_FEED/'), ['SCREEN_FEED TOOL=3 LENGTH=-60', 'SCREEN_FEED TOOL=3 LENGTH=-30'], 'and it goes on');
  await p.ready('Turn off heater'); await p.tap('Turn off heater'); await p.js(`sim.o.extruder.temperature=60`); await p.see('T3 is recorded as empty. Heat it for PETG'); await p.find('Heat to 230 °C');
});
await test('extruder: the dialog outlives the tool that turns empty, too', FED60, async (p) => {
  await ear(p); await p.tap('3 Active'); await p.see('Extrude up to 10 mm, retract up to 60 mm'); await p.tap('Manual feed'); await p.js(`sim.o.extruder.temperature=sim.o.extruder.target=230`); await p.ready('Retract'); await p.tap('30 mm'); await p.tap('Retract'); await p.see('30 mm retracted so far', 20000); await p.ready('Retract'); await p.see('T3, PETG'); await p.tap('Retract'); await p.see('60 mm retracted so far', 20000); await p.see('T3, empty'); await p.see('go on retracting'); await p.look('ext-dialog-emptied'); await p.ready('Retract'); await p.tap('Retract'); await p.see('90 mm retracted', 20000); await p.tap('Done'); await p.gone('Manual feed');
});
await test('extruder: an empty tool with a piece in it', FED60, async (p) => {
  await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await p.js(`location.reload()`).catch(() => {}); await sleep(1500); await p.see('Ready'); await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await sleep(400);
  await openFeed(p); await p.see('T3 is recorded as empty'); await p.tap('PETG'); await p.see('Heat it for PETG'); await p.look('ext-empty'); await p.tap('Heat to 230 °C'); await p.see('The printhead stays in place', 20000); await p.tap('60 mm'); await p.ready('Retract'); await p.tap('Retract'); await p.see('60 mm retracted so far', 20000);
  eq(await ran(p, '/SCREEN_FEED|TARGET/'), ['SET_INDX_TOOL_TEMPERATURE TOOL=3 TARGET=230', 'SCREEN_FEED TOOL=3 LENGTH=-60'], 'sent');
});
await test('extruder: no tool in the printhead, and one is picked up from there', 'speed=6', async (p) => {
  await openFeed(p); await p.see('Retract'); await p.js(`void sim.script('SCREEN_PARK')`); await p.see('No tool in the printhead', 20000); await p.look('ext-none'); await p.js('ran.length=0'); await p.ready('T1'); await p.tap('T1'); await p.see('Galaxy Black', 20000).catch(() => p.see('Retract')); await till(p, 'sim.o.indx_toolchanger.tool===1', 20000); await p.see('Retract'); eq(await ran(p, '/SCREEN_PICK/'), ['SCREEN_PICK TOOL=1'], 'sent');
});
await test('extruder: a print, one of a host and a missing command lock it', 'speed=6', async (p) => {
  await openFeed(p); await p.js(`sim.o.extruder.temperature=sim.o.extruder.target=230`); await p.ready('Retract'); await hostOn(p); await p.see('unavailable during a print'); await noPush(p); await dead(p, 'Turn off heater'); await dead(p, 'Set temperature'); await p.js(`ran.length=0;dockside.acts.feedgo('1,3');dockside.acts.feedheat('0,3')`); await sleep(300); eq(await ran(p, '/SCREEN_FEED|TARGET/'), [], 'of a host'); await p.look('ext-print'); await hostOn(p, false); await p.ready('Retract');
  // the tool that was shown is not the one in the head any more
  await p.js(`ran.length=0;dockside.acts.feedgo('1,5');dockside.acts.feedheat('0,5')`); await sleep(300); eq(await ran(p, '/SCREEN_FEED|TARGET/'), [], 'for another tool');
  await p.js(`dockside.acts.go('home')`); await without(p, { commands: ['SCREEN_FEED'] }); await p.tap('Control'); await p.see('doesn’t include SCREEN_FEED'); await noPush(p);
});
await test('extruder: a temperature set from the dialog leads back to it', 'speed=6', async (p) => {
  await ear(p); await p.tap('3 Active'); await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await p.see('Manual feed'); await p.tap('Manual feed'); await p.see('T3, empty'); await p.js(`dockside.acts.heat('nozzle')`); await p.see('Nozzle T3'); await p.tap('Back'); await p.see('Manual feed'); await p.js(`dockside.acts.heat('nozzle')`); await p.see('Nozzle T3'); await p.tap('PETG'); await p.tap('Heat to 230 °C'); await p.see('Manual feed'); await p.see('The printhead stays in place', 20000); await p.tap('Done'); await p.gone('Manual feed'); await p.js(`dockside.acts.heat('nozzle')`); await p.see('Nozzle T3'); await p.tap('Back'); await p.gone('Enter temperature'); eq(await p.js('dockside.ui.sheet'), null, 'closed');
});
const mats = (p) => p.js(`[...document.querySelectorAll('[data-act="feedas"]')].map(b=>b.dataset.arg+(b.classList.contains('on')?'*':'')).join(' ')`);
// (held there: the simulated nozzle cools and heats by itself)
const hot = (p, at, target = at) => p.js(`clearInterval(window.stays);sim.o.extruder.target=${target};window.stays=setInterval(()=>{sim.o.extruder.temperature=${at}},20);0`);
await test('extruder: what was said and fed is of one filament', FED60, async (p) => {
  // The material that was chosen for an empty tool is over with the next filament in it
  await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await openFeed(p); await p.see('recorded as empty'); await p.tap('PLA'); await p.see('Heat it for PLA'); await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=ASA')`); await p.see('ASA preset of 260 °C'); await hot(p, 260); await p.ready('Retract'); await p.tap('60 mm'); await p.tap('Retract'); await p.see('as after an unload', 20000);
  await p.ready('Turn off heater'); await p.tap('Turn off heater'); await p.see('heater off'); await hot(p, 60, 0); await p.see('Heat it for ASA'); await p.find('Heat to 260 °C'); eq((await mats(p)).includes('ASA*'), true, 'the one that was in it');
  // ... also one that came and went while another page was open
  await p.js(`dockside.acts.go('home')`); await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=TPU')`); await sleep(500); await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await sleep(500); await p.tap('Control'); await p.see('Heat it for TPU');
  // How much was fed is of this filament, and of this visit
  await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=PETG')`); await hot(p, 230); await p.ready('Retract'); await p.tap('Retract'); await p.see('5 mm retracted so far'); await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=PLA')`); await p.gone('so far'); await hot(p, 215); await p.ready('Retract'); await p.tap('Retract'); await p.see('5 mm retracted so far'); await p.js(`dockside.acts.go('home')`); await p.tap('Control'); await p.see('Watch the nozzle'); await p.gone('so far');
  // ... marked as empty by somebody is not pulled out by hand
  await p.ready('Retract'); await p.tap('Retract'); await p.see('so far'); await sleep(3200); await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await p.see('Empty'); await p.gone('as after an unload');
});
await test('extruder: a length is of the tool it was chosen for', 'speed=1.5&port=next', async (p) => {
  await openFeed(p); await p.see('Retract'); await p.tap('60 mm'); const mm = () => p.js(`+document.querySelector('[data-act="feedmm"].on')?.dataset.arg`); eq(await mm(), 60, 'chosen'); await p.js(`void sim.script('SCREEN_PICK TOOL=1')`); await p.see('No tool in the printhead', 20000); if (await p.js(`[...document.querySelectorAll('.picks button')].some(b=>!b.disabled)`)) throw new Error('A second tool can be asked for in a change'); await till(p, `sim.o.indx_toolchanger.tool===1&&!!document.querySelector('[data-act="feedmm"]')`, 20000); eq(await mm(), 5, 'the next tool');
});
await test('extruder: too cold for the material that was named, and choices while it stays cold', FED60, async (p) => {
  await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await openFeed(p); await p.see('recorded as empty'); await p.tap('PETG'); await p.see('Heat it for PETG'); await hot(p, 182, 0); await p.see('182°'); await dead(p, 'Retract'); await hot(p, 205, 0); await p.ready('Retract');
  await hot(p, 150); await p.see('target 150°'); await p.see('select another material'); await p.tap('ASA'); await p.see('Heat it for ASA'); await p.ready('Heat to 260 °C'); await p.look('ext-150');
  // the temperatures are read again when they are gone (a new connection forgets them)
  await p.js(`dockside.s.profiles=null;dockside.s.profilesNote=''`); await till(p, `!!dockside.s.profiles`, 9000); await p.ready('Heat to 260 °C');
});
await test('extruder: short pulls that add up are held before they unload', FED60, async (p) => {
  await openFeed(p); await hot(p, 230); await p.ready('Retract'); await p.tap('10 mm'); for (const n of [10, 20, 30, 40, 50]) { await p.ready('Retract'); eq(await p.js(`!!document.querySelector('[data-act="feedgo"][data-arg="-1,3"]').dataset.hold`), false, 'a tap up to 50'); await p.tap('Retract'); await p.see(`${n} mm retracted so far`, 9000); }
  await p.see('can unload the filament'); await p.ready('Retract'); await p.brush('Retract'); await sleep(400); eq((await ran(p, '/SCREEN_FEED/')).length, 5, 'a tap is not enough'); await p.tap('Retract'); await p.see('as after an unload', 9000); await p.see('60 mm retracted');
});
await test('extruder: what is held counts how far it is back, not what was fed in all', FED60, async (p) => {
  const held = () => p.js(`!!document.querySelector('[data-act="feedgo"][data-arg="-1,3"]').dataset.hold`), go = async (label, says) => { await p.ready('Retract'); await p.js(`document.querySelector('[data-act="feedgo"][data-arg="${label === 'Extrude' ? 1 : -1},3"]').click()`); await p.see(says, 9000); };
  // through the nozzle first: that does not bring it nearer to the nozzle afterward
  await openFeed(p); await hot(p, 230); await p.ready('Retract'); await p.tap('10 mm'); await go('Extrude', '10 mm extruded'); await go('Extrude', '20 mm extruded'); for (const says of ['10 mm extruded', 'Watch the nozzle', '10 mm retracted', '20 mm retracted']) await go('Retract', says); await p.ready('Retract'); eq(await held(), false, '40 mm back'); await go('Retract', '30 mm retracted'); await p.ready('Retract'); eq(await held(), true, '50 mm back');
  // leaving the page doesn't bring it back, a push does
  await p.js(`dockside.acts.go('home')`); await p.tap('Control'); await p.see('can unload the filament'); await p.gone('so far'); await p.tap('10 mm'); eq(await held(), true, 'after the page was left'); await go('Extrude', '10 mm extruded'); await p.ready('Retract'); eq(await held(), false, 'pushed again');
  // another name for what is in the tool doesn't bring it back either: the printer unloads it at 55 mm all the same
  await go('Retract', 'can unload the filament'); await p.ready('Retract'); eq(await held(), true, 'back again'); await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=ASA')`); await p.see('ASA'); await p.tap('10 mm'); eq(await held(), true, 'another name');
});
await test('extruder: how far it is back is known to a display that was just started', FED60, async (p) => {
  const mode = () => p.js(`!!document.querySelector('[data-act="feedgo"][data-arg="-1,3"]').dataset.hold`), says = (mm) => p.js(`sim.o.indx_auto_retract.back_at_least${mm === null ? '=null' : `[3]=${mm}`};sim.publish()`);
  // (this page has counted nothing yet: the pulls were made before it was there, or on another screen)
  await says(45); await openFeed(p); await hot(p, 230); await p.ready('Retract'); eq(await mode(), false, '5 mm from 45'); await p.tap('10 mm'); await p.see('can unload the filament'); eq(await mode(), true, '10 mm from 45'); await p.brush('Retract'); await sleep(400); eq(await ran(p, '/SCREEN_FEED/'), [], 'a tap is not enough');
  // what the printer says later counts, too
  await says(8); await till(p, `!document.querySelector('[data-act="feedgo"][data-arg="-1,3"]').dataset.hold`); await p.gone('can unload the filament');
  // ... and one that doesn't say it is asked with a hold every time
  await says(null); await p.see('can unload the filament'); await p.tap('2 mm'); eq(await mode(), true, 'not known');
});
await test('extruder: only how far it is back is asked for, and it is there after the connection was lost', FED60, async (p) => {
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{if(m==='printer.objects.subscribe')window.asked=q.objects;return a(m,q)}})();sim.o.indx_auto_retract.back_at_least[3]=48;0`); await cutOff(p); await again(p); eq(await p.js('asked.indx_auto_retract'), ['back_at_least'], 'asked');
  await openFeed(p); await hot(p, 230); await p.ready('Retract'); await p.see('can unload the filament');
});
await test('extruder: the simulated printer counts as #453 does', FED60, async (p) => {
  const back = () => p.js('sim.o.indx_auto_retract.back_at_least[3]'), run = (g) => p.js(`sim.script(${JSON.stringify(g)}).then(()=>'')`); await hot(p, 230); await p.see('230°');
  for (const [g, mm] of [['SCREEN_FEED TOOL=3 LENGTH=-30', 30], ['SCREEN_FEED TOOL=3 LENGTH=10', 20], ['CLEAR_FILAMENT TOOL=3', 20], ['SET_FILAMENT TOOL=3 TYPE=PETG', 20], ['SCREEN_FEED TOOL=3 LENGTH=-30', 50]]) { await run(g); eq(await back(), mm, g); }
  // a push from further back unloads nothing, a pull does; an empty tool begins anew at 55 mm as well
  await p.js('sim.o.indx_auto_retract.back_at_least[3]=58;sim.publish()'); await run('SCREEN_FEED TOOL=3 LENGTH=2'); eq([await back(), await p.js('sim.o.filaments.loaded[3]')], [56, 'PETG'], 'a push'); await run('SCREEN_FEED TOOL=3 LENGTH=-2'); eq([await back(), await p.js('sim.o.filaments.loaded[3]')], [0, '---'], 'a pull'); await run('SCREEN_FEED TOOL=3 LENGTH=-60'); eq(await back(), 0, 'empty');
  await run('SET_FILAMENT TOOL=3 TYPE=PETG'); await run('SCREEN_FEED TOOL=3 LENGTH=-30'); await run('UNLOAD_FILAMENT TOOL=3'); eq(await back(), 0, 'unloaded');
});
await test('extruder: five materials fit, on the page and in the dialog', FED60, async (p) => {
  await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=PC')`); await sleep(500); await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await openFeed(p); await p.see('Heat it for PC'); eq(await mats(p), 'PLA PETG ASA TPU PC*', 'materials'); await p.look('ext-five'); const low = await p.js(`Math.max(...[...document.querySelectorAll('.feedp button')].map(b=>b.getBoundingClientRect().bottom))`); if (low > 712) throw new Error(`a button ends at ${low}`);
  await p.js(`dockside.acts.go('home')`); await p.tap('3 Active'); await p.tap('Manual feed'); await p.see('Heat it for PC'); await p.look('ext-five-dialog');
});
await test('extruder: a print of its own locks it, and what was open for the one before is over', 'speed=6', async (p) => {
  await openFeed(p); await hot(p, 230); await p.ready('Retract'); await p.sim('print'); await p.see('unavailable during a print'); await noPush(p); await dead(p, 'Retract'); await dead(p, 'Set temperature'); await p.js(`ran.length=0;dockside.acts.feedgo('-1,'+sim.o.indx_toolchanger.tool);dockside.acts.feedheat('0,'+sim.o.indx_toolchanger.tool)`); await sleep(300); eq(await ran(p, '/SCREEN_FEED|TARGET=0/'), [], 'sent');
});
await test('extruder: the way back from Set temperature: its button, the number keys and the cross', 'speed=6', async (p) => {
  await p.js(`sim.script('SET_FILAMENT TOOL=3 TYPE=PEI-1010')`); await ear(p); await p.tap('3 Active'); await p.see('PEI-1010'); await p.tap('Manual feed'); await p.see('No preset for PEI-1010'); await p.tap('Set temperature'); await p.see('Enter temperature'); await p.js('dockside.acts.hkeys()'); await p.see('Heat nozzle T3 to'); for (const k of ['2', '5', '0', 'Done']) await p.tap(k); await p.tap('Heat to 250 °C'); await p.see('Manual feed'); await p.see('heating to 250°');
  await p.ready('Turn off heater'); await p.tap('Turn off heater'); await p.ready('Set temperature'); await p.tap('Set temperature'); await p.see('Enter temperature'); await p.tap('Close'); await p.gone('Enter temperature'); eq(await p.js('dockside.ui.sheet'), null, 'the cross closes both');
  // another tool came meanwhile: the dialog it leads back to is over
  await p.tap('3 Active'); await p.tap('Manual feed'); await p.tap('Set temperature'); await p.js(`void sim.script('SCREEN_PICK TOOL=1')`); await till(p, 'sim.o.indx_toolchanger.tool===1', 20000); await p.js(`ran.length=0;dockside.acts.hback()`); await sleep(400); await p.js(`dockside.acts.feedgo('1,3');dockside.acts.feedheat('200,3')`); await sleep(300); eq(await ran(p, '/SCREEN_FEED|TARGET/'), [], 'nothing for the tool that is gone');
});
await test('extruder: a flick goes from tab to tab', '', async (p) => {
  await p.tap('Control'); const at = () => p.js('dockside.ui.control'); for (const want of ['feed', 'air', 'air']) { await p.js('dockside.acts.flick(1)'); eq(await at(), want, 'on'); } for (const want of ['feed', 'move', 'move']) { await p.js('dockside.acts.flick(-1)'); eq(await at(), want, 'back'); }
});
await test('extruder: on a phone, upright and on its side', FED60 + '&page&narrow', async (p) => {
  await p.size(390, 844, true); await p.see('Ready'); await openFeed(p); await p.see('Retract'); await fine(p, 'ext-phone'); await p.js(`sim.script('CLEAR_FILAMENT TOOL=3')`); await p.see('is recorded as empty'); await fine(p, 'ext-phone-empty'); await p.js('dockside.acts.feed(3)'); await p.see('Manual feed'); await fine(p, 'ext-phone-dialog'); await p.size(844, 390, true); await sleep(400); await fine(p, 'ext-low-dialog'); await p.js('dockside.set({sheet:null})'); await fine(p, 'ext-low'); await p.js(`void sim.script('SCREEN_PARK')`); await p.see('No tool in the printhead', 20000); await fine(p, 'ext-low-none');
});
// --- which filament a loaded tool has, said from its page ----------------------------------------------------
// (hasNm: what the printer and this screen say that tool n has.  sentNm: what was sent, without what the printer only looks at)
const hasNm = (p, n) => p.js(`[sim.o.filaments.loaded[${n}],sim.o.filaments.slots?.[${n}]?.name??null,dockside.spoolNow(${n})?.name??null]`), sentNm = (p) => p.js(`ran.filter(l=>!/^(M118|RESPOND)/.test(l))`), rowNm = (p) => p.js(`document.querySelector('.dlg [data-act=tname]')?.innerText.replace(/\\s+/g,' ').trim()??null`);
await test('name: which filament a loaded tool has is said from its page, and nothing moves or heats', 'speed=4', async (p) => {
  await ear(p); await p.tap('1 PLA'); await p.see('Manual feed'); await p.look('tool-name'); const had = await rowNm(p); if (!/^Filament PLA, /.test(had)) throw new Error(had);
  await p.tap('Filament PLA'); await p.see('Which filament is in tool 1?'); await p.see('Other PLA'); await p.look('name-choose'); await p.tap('Galaxy Black'); await p.see('Filament in tool 1'); await p.see('Nothing moves or heats'); if ((await p.text()).includes('From now on')) throw new Error('the material stays'); await fits(p, 'fits-name-review'); await p.look('name-review');
  eq(await sentNm(p), [], 'nothing is sent before Save'); await sleep(550); await p.tap('Save'); await p.see('Saved for tool 1'); await till(p, `/Galaxy Black/.test(sim.o.filaments.slots[1].name)`); eq([(await sentNm(p)).map((l) => l.split(' ')[0]), await p.js('sim.o.extruder.target')], [['SET_FILAMENT_SPOOL'], 0], 'only the spool');
  if (!/Galaxy Black/.test(await rowNm(p))) throw new Error('its page says: ' + await rowNm(p)); await p.look('name-done'); const at = await hasNm(p, 1); eq([at[0], at[1] === at[2]], ['PLA', true], 'the printer and the screen');
  // none that is known: what was noted is over
  await p.tap('Filament PLA'); await p.tap('Other PLA'); await sleep(550); await p.tap('Save'); await till(p, `dockside.spoolNow(1)?.name==='No color set'`); await sleep(500); if (!/No color set/.test(await rowNm(p))) throw new Error('its page says: ' + await rowNm(p));
});
await test('name: another material than the one on record is set first, by a printer at rest', 'speed=4', async (p) => {
  await ear(p); await p.tap('1 PLA'); await p.tap('Filament PLA'); await p.tap('PETG'); await p.tap('Other PETG'); await p.see('From now on the printer heats this tool for PETG'); await p.see('still has PLA in it'); await fits(p, 'fits-name-other'); await p.look('name-other'); await sleep(550); await p.tap('Save'); await p.see('Saved for tool 1'); await sleep(500);
  eq([(await sentNm(p)).map((l) => l.split(' ').slice(0, 3).join(' ')).slice(0, 2), (await sentNm(p))[2]?.split(' ')[0], (await hasNm(p, 1))[0]], [['_SCREEN_CHECK', 'SET_FILAMENT TOOL=1 TYPE=PETG'], 'SET_FILAMENT_SPOOL', 'PETG'], 'in this order');
  // one that the printer has no temperatures for is not noted: that tool could not be unloaded
  await p.js(`dockside.acts.tname('1');dockside.ui.picker={...dockside.ui.picker,type:'UNOBTAINIUM',to:{type:'UNOBTAINIUM',name:'Example',vendor:'',color:'#123456'}};ran.length=0;dockside.set({})`); await p.see('has no temperatures for UNOBTAINIUM'); await dead(p, 'Save'); await p.js('dockside.acts.record()'); await sleep(300); eq([await sentNm(p), (await hasNm(p, 1))[0]], [[], 'PETG'], 'not sent');
  // a printer that refuses: it is said, and the record stays
  await p.tap('Back'); await p.tap('Back'); await p.js(`window.kept=sim._SCREEN_CHECK;sim._SCREEN_CHECK=()=>{throw new Error('Not now')}`); await p.tap('1 PETG'); await p.tap('Filament PETG'); await p.tap('PLA'); await p.tap('Other PLA'); await sleep(550); await p.js('dockside.set({toast:null})'); await p.tap('Save'); await p.see('Not now'); await sleep(400); eq((await hasNm(p, 1))[0], 'PETG', 'refused'); if ((await p.text()).includes('Saved for')) throw new Error('said to be saved');
});
await test('name: a tool that has changed meanwhile, a print, and an empty tool', 'speed=4', async (p) => {
  await ear(p); const review = async () => { await p.js(`dockside.acts.tool('1')`); await p.tap('Filament PLA'); await p.tap('Galaxy Black'); await p.see('Filament in tool 1'); await sleep(550); };
  // somebody names another one at the printer
  await review(); await p.js(`void sim.script('SET_FILAMENT_SPOOL TOOL=1 NAME="Third" COLOR=0000aa')`); await sleep(800); await p.js('ran.length=0'); await p.tap('Save'); await p.see('This tool changed meanwhile'); eq([await sentNm(p), (await hasNm(p, 1))[1]], [[], 'Third'], 'the newer one stays');
  // a load of it begins elsewhere, and a print
  await p.tap('Close'); await review(); await p.js(`void sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await sleep(600); await p.js(`ran.length=0;dockside.acts.record()`); await sleep(400); eq((await sentNm(p)).filter((l) => /^SET_FILAMENT/.test(l)), [], 'a load of it');
  await p.js(`sim.script('_LOAD_FILAMENT_ABORT')`); await sleep(1500); await p.js(`dockside.set({flow:null,sheet:null,picker:null})`); await review(); await p.sim('print'); await p.see('The filament choice was closed'); await p.js('ran.length=0;dockside.acts.record()'); await sleep(300); eq((await sentNm(p)).filter((l) => /^SET_FILAMENT/.test(l)), [], 'a print');
  // in a print its page only says what it has, and so does that of an empty tool
  await p.js(`dockside.acts.tool(1)`); await p.see('Print in progress'); eq(await rowNm(p), null, 'in a print');
});
await test('name: on a phone, upright', 'speed=4&page&narrow', async (p) => {
  await p.size(390, 844, true); await p.see('Ready'); await p.js(`dockside.acts.tool('1')`); await p.see('Manual feed'); await fine(p, 'name-phone-tool'); await p.tap('Filament PLA'); await p.see('Which filament is in tool 1?'); await p.tap('PETG'); await p.tap('Other PETG'); await p.see('From now on'); await fine(p, 'name-phone');
});
await test('name: an empty tool, and a screen that only looks', 'speed=4', async (p) => {
  await p.tap('6 Empty'); await p.see('Load'); eq(await rowNm(p), null, 'an empty one'); await p.tap('Close');
  await ear(p); await p.tap('1 PLA'); await p.tap('Filament PLA'); await p.tap('Galaxy Black'); await p.see('Filament in tool 1'); await p.js('sim.control=false;dockside.set({})'); await p.see('View only'); await sleep(550); await p.tap('Save'); await p.see('View-only mode'); await sleep(300); eq(await sentNm(p), [], 'nothing is sent');
});
await test('name: a spool of Filament DB, and one that another tool has', 'speed=4&fdb=on&port=next&reader=1', async (p) => {
  await ear(p); await p.js(`dockside.setSpool(2,{type:'PLA',name:'Prusament PLA Jungle Green',vendor:'Prusament',color:'#2e7d4f',db:{filament:'fdb-pla-2',spool:'sp-3'}})`); await till(p, `sim.o.filaments.slots[2]?.spool_id==='sp-3'`); await sleep(800); await p.js('ran.length=0');
  await p.tap('1 PLA'); await p.tap('Filament PLA'); await p.see('Or hold the spool to the reader'); eq(await p.js(`[...document.querySelectorAll('.sp')].filter(b=>/In T2/.test(b.innerText)).map(b=>b.disabled)`), [true], 'the one in tool 2'); await p.look('name-fdb');
  // one is held to the reader: it is chosen, and saved by a tap.  With its number, so that a print counts what it takes
  await p.js(`sim.holdSpool({spool:{type:'PLA',vendor:'Examplevendor',name:'Examplevendor PLA Sea Blue',color:'#1c72c4'}})`); await p.see('Filament in tool 1'); await p.see('Sea Blue'); eq(await sentNm(p), [], 'a scan sends nothing'); await p.tap('Back');
  const roll = await p.js(`(()=>{const x=dockside.s.fdb.items.flatMap(f=>f.spools.map(sp=>({f,sp}))).find(x=>/PLA/.test(x.f.type)&&x.sp.id!=='sp-3');return [x.sp.id,x.f.name]})()`); await p.js(`dockside.acts.spool('d${roll[0]}')`); await p.see('Filament in tool 1'); await sleep(550); await p.tap('Save'); await till(p, `sim.o.filaments.slots[1]?.spool_id==='${roll[0]}'`); await sleep(500); eq(await p.js('dockside.spoolNow(1)?.db?.spool'), roll[0], 'here too');
  // ... and it got into another tool while it was looked at
  await p.tap('Filament PLA'); await p.js(`dockside.acts.spool('d${roll[0]}')`); await p.see('Filament in tool 1'); await p.js(`dockside.setSpool(1,null)`); await sleep(300); await p.js(`dockside.ui.picker.was=null;dockside.set({})`); await sleep(300); await p.js('ran.length=0'); await p.tap('Save'); await p.see('changed meanwhile'); eq((await sentNm(p)).filter((l) => /SPOOL_ID/.test(l)), [], 'nothing sent');
});
await test('name: what somebody says of the tool meanwhile, elsewhere or here, is newer and stays', 'speed=8&port=next&fdb=on', async (p) => {
  // (the question for the record of all screens is held on its way there: the answer has what another screen has written)
  const holdRead = () => p.js(`(()=>{const c=sim.call;window.held=0;window.letGo=()=>{};let on=true;sim.call=async(m,q)=>{if(on&&m==='server.database.get_item'&&/tool_spools/.test(JSON.stringify(q))){on=false;window.held++;await new Promise(f=>window.letGo=f)}return c.call(sim,m,q)}})()`);
  const page = async () => { await p.js(`dockside.set({sheet:null});dockside.acts.tool('1')`); await p.see('Manual feed'); await p.js(`dockside.acts.tname(1)`); await p.see('Which filament is in tool 1?'); }, now = () => p.js(`[sim.spoolsKept[1]?.name,dockside.spoolNow(1)?.name,dockside.spoolNow(1)?.db?.spool??null]`);
  await p.see('Ready'); await sleep(600); await page(); await p.js(`dockside.acts.spool('dsp-3')`); await p.see('Save'); await sleep(550); await holdRead(); await p.tap('Save'); await holds(p);
  await p.js(`sim.keepSpool(1,{type:'PLA',vendor:'Examplevendor',name:'Named elsewhere',color:'#3355aa'})`); await p.js('letGo()'); await p.see('was changed somewhere else meanwhile'); await sleep(700); eq(await now(), ['Named elsewhere', 'Named elsewhere', null], 'the other screen’s');
  // two of this screen, and the first one is slow: the second one counts
  await page(); await p.js(`dockside.acts.spool('dsp-3')`); await p.see('Save'); await sleep(550); await holdRead(); await p.tap('Save'); await holds(p); await page(); await p.tap('Other PLA'); await p.see('Save'); await sleep(550); await p.tap('Save'); await p.see('Saved for tool 1'); await p.js('letGo()'); await sleep(900); eq((await now()).slice(1), ['No color set', null], 'the second one');
  // and with nobody else it is kept, also when it takes a moment
  await page(); await p.js(`dockside.acts.spool('dsp-3')`); await p.see('Save'); await sleep(550); await holdRead(); await p.tap('Save'); await holds(p); await sleep(400); await p.js('letGo()'); await p.see('Saved for tool 1'); await sleep(700); eq((await now())[2], 'sp-3', 'that roll');
});
// --- the height of the nozzle in a print (SCREEN_LIVE_Z) -------------------------------------------------------
const LIVEZ = 'speed=2&scene=print&port=next', zs = (p) => ran(p, '/SCREEN_LIVE_Z|SET_GCODE_OFFSET/'), zAt = (p) => p.js(`sim.o.gcode_move.homing_origin[2]`), zJob = (p) => p.js('sim.o.indx_toolchanger.job');
await test('height: the nozzle goes a little lower or higher in a print, step by step', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.tap('Adjust'); await p.see('Nozzle height'); await p.see('0.00 mm'); await dead(p, '0 mm'); await fits(p, 'fits-height-zero'); await p.look('height-zero'); const n = await zJob(p);
  await p.tap('−0.01'); await p.see('−0.01 mm'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.01'); await p.tap('−0.05'); await p.see('−0.06 mm'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.06'); await p.tap('+0.01'); await p.see('−0.05 mm'); await p.look('height-low');
  await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.05'); eq(await zs(p), [`SCREEN_LIVE_Z Z=-0.01 JOB=${n}`, `SCREEN_LIVE_Z Z=-0.06 JOB=${n}`, `SCREEN_LIVE_Z Z=-0.05 JOB=${n}`], 'the whole height, for this print');
  await p.tap('Done'); await p.see('Z −0.05 mm'); await p.look('height-page'); await p.tap('Adjust'); await p.tap('0 mm'); await p.see('0.00 mm'); await till(p, 'sim.o.gcode_move.homing_origin[2]===0'); await p.tap('Done'); await till(p, `!document.body.innerText.includes('Z −')`);
});
await test('height: far down it takes a hold, and the limits are the printer’s', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.js(`void sim.script('SCREEN_LIVE_Z Z=-0.14')`); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.14'); await p.tap('Adjust'); await p.see('−0.14 mm'); await sleep(550); await p.js('ran.length=0');
  await p.brush('−0.05'); await sleep(600); eq([await zs(p), await zAt(p)], [[], -.14], 'a short tap'); await p.look('height-hold'); await p.tap('−0.05'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.19'); await p.tap('+0.01'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.18');
  const row = (is) => till(p, `document.querySelector('.zrow [role=status]')?.textContent==='${is}'`);   // (the dialog's own: the page behind it says the height as well)
  await p.js(`void sim.script('SCREEN_LIVE_Z Z=0.97')`); await row('+0.97 mm'); await dead(p, '+0.05'); await p.tap('+0.01'); await row('+0.98 mm'); await p.js(`sim.o['gcode_macro SCREEN_LIVE_Z'].max_up=.2;sim.publish();ran.length=0`); await sleep(400); await dead(p, '+0.01'); await p.js('dockside.acts.zstep(0.01)'); await sleep(300); eq(await zs(p), [], 'over the limit');
  // (from out there there is a way back)
  await p.tap('0 mm'); await till(p, 'sim.o.gcode_move.homing_origin[2]===0');
});
await test('height: while the printer heats only the last one goes out', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.tap('Adjust'); await p.see('Nozzle height'); await p.js(`window.setsZ=sim.SCREEN_LIVE_Z;window.gate=new Promise(r=>window.go=r);sim.SCREEN_LIVE_Z=async(a)=>{await gate;return setsZ(a)}`);
  await p.tap('−0.01'); await p.see('−0.01 mm'); await p.tap('−0.01'); await p.see('−0.02 mm'); await p.tap('−0.05'); await p.see('−0.07 mm'); await sleep(400); eq([(await zs(p)).length, await zAt(p)], [1, 0], 'one waits'); await p.look('height-waits');
  await p.js('go()'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.07'); eq((await zs(p)).map((l) => /Z=(\S+)/.exec(l)[1]), ['-0.01', '-0.07'], 'the last one'); await sleep(2300); await p.see('−0.07 mm');
  // what the printer refuses is said, and the height is what it was
  await p.js(`sim.SCREEN_LIVE_Z=()=>{throw new Error('Not here')}`); await p.tap('+0.01'); await p.see('Not here'); await sleep(300); await p.js(`dockside.acts.adjust()`); await p.see('−0.07 mm');
});
await test('height: a pause keeps it, and the next print begins at 0', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.tap('Adjust'); await p.tap('−0.05'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.05'); await p.tap('Done'); await p.tap('Pause'); await p.see('Paused'); await p.tap('Adjust'); await p.see('speed, flow, and nozzle height'); if ((await p.text()).includes('0 mm')) throw new Error('offered in a pause'); await p.look('height-pause'); await p.js('ran.length=0;dockside.acts.zstep(-0.01)'); await sleep(300); eq(await zs(p), [], 'in a pause'); await p.tap('Done');
  await p.tap('Resume'); await p.see('Printing', 20000); await p.tap('Adjust'); await p.see('−0.05 mm'); await p.js(`window.step=()=>dockside.acts.zstep(-0.01);sim.script('CANCEL_PRINT')`); await p.see('That print has ended'); await till(p, 'sim.o.gcode_move.homing_origin[2]===0'); await p.js('ran.length=0;step()'); await sleep(300); eq(await zs(p), [], 'of the print that is over');
  await p.js(`dockside.set({sheet:null})`); await p.sim('print'); await p.see('Printing'); await p.js('dockside.acts.adjust()'); await p.see('0.00 mm');
});
await test('height: not for a printer without the command, and on a screen that only looks', 'speed=2&scene=print&port=415', async (p) => {
  await p.see('Printing'); await p.tap('Adjust'); await p.see('Cooling'); if ((await p.text()).includes('Nozzle height')) throw new Error('offered');
});
await test('height: a screen that only looks', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.js('sim.control=false;dockside.set({})'); await p.see('View only'); await p.js('dockside.acts.adjust()'); await p.see('Nozzle height'); await p.tap('−0.01'); await p.see('View-only mode'); await sleep(300); eq(await zs(p), [], 'nothing is sent');
});
await test('height: on a phone, upright', LIVEZ + '&page&narrow', async (p) => {
  await p.size(390, 844, true); await p.see('Printing'); await p.js('dockside.acts.adjust()'); await p.see('Nozzle height'); await fine(p, 'height-phone'); await p.size(1280, 720, false);
});
const gateZ = (p) => p.js(`window.setsZ??=sim.SCREEN_LIVE_Z;window.gate=new Promise(r=>window.go=r);sim.SCREEN_LIVE_Z=async(a)=>{await gate;return setsZ(a)}`);
await test('height: what still waits when the print pauses is not sent behind that, and the page says what the printer has', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.tap('Adjust'); await p.see('Nozzle height'); await gateZ(p); await p.tap('−0.05'); await p.tap('−0.05'); await p.see('−0.10 mm'); await p.tap('Done'); await sleep(400); if (/Z −0/.test(await p.text())) throw new Error('said as if it were so');
  await p.js('dockside.acts.pause();0'); await p.see('your last change of the nozzle height wasn’t made'); await p.js('go()'); await p.see('Paused'); await sleep(900); eq([(await zs(p)).map((l) => /Z=(\S+)/.exec(l)[1]), await p.js('dockside.s.errors.length'), await zAt(p)], [['-0.05'], 0, -.05], 'one, and no error');
  // the same when another screen pauses it
  await p.tap('Resume'); await p.see('Printing', 20000); await p.js('ran.length=0'); await gateZ(p); await p.tap('Adjust'); await p.see('−0.05 mm'); await p.tap('−0.05'); await p.tap('+0.01'); await p.js(`void sim.script('PAUSE');0`); await sleep(300); await p.js('go()'); await p.see('your last change of the nozzle height wasn’t made'); await p.see('after you resume'); await sleep(900); eq([await p.js('dockside.s.errors.length'), await zAt(p)], [0, -.1], 'no error for the pause of another screen');
});
await test('height: not in a pause of the file alone', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.js(`sim.script('M25')`); await p.see('Paused'); await p.js('dockside.acts.adjust()'); await p.see('Nozzle height'); await dead(p, '−0.01'); await dead(p, '+0.05'); await p.js('dockside.acts.zstep(-0.01)'); await sleep(400); eq(await zs(p), [], 'nothing is sent'); await p.look('height-file-pause');
});
await test('height: a refusal for the print before leaves what was asked for in this one', LIVEZ, async (p) => {
  await p.see('Printing'); await ear(p); await p.tap('Adjust'); await p.see('Nozzle height'); await p.js(`(()=>{const c=sim.call;window.held=0;let on=true;sim.call=async(m,q)=>{if(on&&/SCREEN_LIVE_Z/.test(q?.script||'')){on=false;window.held++;await new Promise(f=>window.letGo=f)}return c.call(sim,m,q)}})()`); await p.tap('−0.05'); await holds(p);
  await p.js(`(async()=>{await sim.script('CANCEL_PRINT');await sim.script('SDCARD_RESET_FILE');await sim.script('SDCARD_PRINT_FILE FILENAME="benchy4_224.gcode"')})()`); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await sleep(600); await p.js(`dockside.set({sheet:null});dockside.acts.adjust()`); await p.see('Nozzle height'); const n = await zJob(p); await p.js('dockside.acts.zstep(-0.01);0'); await sleep(200); await p.js('letGo()');
  await p.see('That print is over'); await till(p, 'sim.o.gcode_move.homing_origin[2]===-0.01', 6000); eq((await zs(p)).at(-1), `SCREEN_LIVE_Z Z=-0.01 JOB=${n}`, 'the one for this print');
});
// --- several tools, each with a filament of its own (LOAD_ALL FILAMENTS=) ------------------------------------
const EACH = 'speed=8&port=next', emptyE = async (p, ...ns) => { await p.js(`for(const n of ${JSON.stringify(ns)}){sim.o.filaments.loaded[n]='---';sim.slots();sim.o.indx_filament_sensors.filament_detected[n]=false}sim.publish()`); await sleep(500); };
const picksE = async (p, kind, ...ns) => { await p.js(`dockside.set({selecting:true,sel:new Set(${JSON.stringify(ns)})});dockside.acts.pick('${kind}')`); await p.see(`All ${ns.length} tools`); }, rowE = (p) => ran(p, '/^(LOAD|CHANGE)_ALL/'), cardsE = (p) => p.js(`[...document.querySelectorAll('.eachs button')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())`);
const tapE = async (p, name) => { await sleep(550); await p.tap(name); };
const stepE = async (p, n) => { await p.see(`into tool ${n}`, 20000); await sleep(700); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(600); await p.tap('Yes'); };
await test('each: several tools are loaded in one go, each with its own filament', EACH, async (p) => {
  await emptyE(p, 0, 1, 6); await ear(p); await picksE(p, 'load', 0, 1, 6); await p.see('Which filament should go in tools 0, 1, 6?'); await fits(p, 'fits-each-choose'); await p.look('each-choose');
  await p.tap('T0'); await p.see('Which filament should go in tool 0?'); await p.tap('Azure Blue'); await p.see('Which filament should go in tool 1?'); await p.tap('PETG'); await p.look('each-next'); await tapE(p, 'Jet Black'); await p.see('Which filament should go in tool 6?'); await p.tap('PLA'); await tapE(p, 'Lipstick Red');
  await p.see('Load 3 tools'); eq(await cardsE(p), ['0 PLA Azure Blue 1000 g', '1 PETG Jet Black 310 g', '6 PLA Lipstick Red 640 g'], 'the overview'); await fits(p, 'fits-each-review'); await p.look('each-review'); eq(await rowE(p), [], 'nothing before the hold');
  // one of them after all another one, and Back from there changes nothing
  await tapE(p, '6 PLA'); await p.see('Which filament should go in tool 6?'); await p.tap('Back'); await p.see('Load 3 tools'); await tapE(p, '6 PLA'); await tapE(p, 'Vanilla White'); await p.see('Load 3 tools'); eq((await cardsE(p))[2], '6 PLA Vanilla White 310 g', 'changed');
  await sleep(550); await p.brush('Load 3 tools'); await sleep(500); eq(await rowE(p), [], 'a short tap'); await p.tap('Load 3 tools'); await p.see('into tool 0', 20000); eq(await rowE(p), ['LOAD_ALL TOOLS=0,1,6 FILAMENTS=PLA,PETG,PLA'], 'one command');
  await p.see('PLA, Azure Blue'); await p.look('each-first'); await stepE(p, 0); await p.see('into tool 1', 20000); await p.see('PETG, Jet Black'); await p.look('each-second'); await stepE(p, 1); await stepE(p, 6);
  await p.see('Tools 0, 1, 6 are loaded', 20000); await p.see('T1: PETG, Jet Black'); await sleep(600); await p.look('each-done'); await fits(p, 'fits-each-done');
  eq(await p.js(`[0,1,6].map(n=>[sim.o.filaments.loaded[n],sim.o.filaments.slots[n].name,dockside.spoolNow(n)?.name])`), [['PLA', 'Azure Blue', 'Azure Blue'], ['PETG', 'Jet Black', 'Jet Black'], ['PLA', 'Vanilla White', 'Vanilla White']], 'each has its own');
});
await test('each: one choice for all, and one tool that gets another', EACH, async (p) => {
  await ear(p); await picksE(p, 'change', 0, 1, 2); await p.tap('Galaxy Black'); await p.see('Change 3 tools'); eq((await cardsE(p)).map((x) => x.slice(0, 18)), ['0 PLA Galaxy Black', '1 PLA Galaxy Black', '2 PLA Galaxy Black'], 'all the same'); await tapE(p, '1 PLA'); await p.tap('PETG'); await tapE(p, 'Any PETG'); await p.see('Change 3 tools'); await p.look('each-change'); await sleep(550); await p.tap('Change 3 tools');
  await p.see('Pull the old filament out', 30000); eq(await rowE(p), ['CHANGE_ALL TOOLS=0,1,2 FILAMENTS=PLA,PETG,PLA'], 'the row'); await sleep(550); await p.tap('Continue'); await stepE(p, 0); await stepE(p, 1);
  // aborted at the last one: the others keep theirs
  await p.see('into tool 2', 20000); await sleep(700); await p.tap('Abort'); await sleep(1500); eq(await p.js(`[0,1].map(n=>[sim.o.filaments.loaded[n],dockside.spoolNow(n)?.name])`), [['PLA', 'Galaxy Black'], ['PETG', 'No color set']], 'the two before');
});
await test('each: the same material in all of them goes out as before', EACH, async (p) => {
  await emptyE(p, 5, 6); await ear(p); await picksE(p, 'load', 5, 6); await p.tap('T5'); await p.tap('Azure Blue'); await tapE(p, 'Lavender'); await p.see('Load 2 tools'); await sleep(550); await p.tap('Load 2 tools'); await stepE(p, 5); await stepE(p, 6); await p.see('Tools 5, 6 are loaded', 20000); await sleep(500);
  eq([await rowE(p), await p.js(`[5,6].map(n=>dockside.spoolNow(n)?.name)`)], [['LOAD_ALL TOOLS=5,6 FILAMENT=PLA'], ['Azure Blue', 'Lavender']], 'two colors');
});
await test('each: a printer that can’t is asked for one filament, as before', 'speed=8&port=415', async (p) => {
  await emptyE(p, 5, 6); await ear(p); await p.js(`dockside.set({selecting:true,sel:new Set([5,6])});dockside.acts.pick('load')`); await p.see('Which filament should go in tools 5, 6?'); if ((await p.text()).includes('All 2 tools')) throw new Error('offered'); await p.tap('Azure Blue'); await p.see('Load 2 tools'); await sleep(550); await p.tap('Load 2 tools'); await p.see('into tool 5', 20000); eq(await rowE(p), ['LOAD_ALL TOOLS=5,6 FILAMENT=PLA'], 'one for all');
});
await test('each: rolls of Filament DB, and one that is held to the reader', EACH + '&fdb=on&reader=1', async (p) => {
  await emptyE(p, 0, 1, 6); await p.js(`for(const n of [0,1,6])dockside.setSpool(n,null)`); await sleep(1500); await ear(p); await picksE(p, 'load', 0, 1, 6);
  // for all of them it is a filament.  For one tool it is a roll, and that roll is for no other
  await p.see('2 spools'); await p.tap('T0'); await p.see('238 g'); await sleep(550); await p.js(`dockside.acts.spool('dsp-3')`); await p.see('Which filament should go in tool 1?'); await p.see('For T0'); await p.look('each-rolls'); await sleep(550); await p.js(`dockside.acts.spool('dsp-3')`); await p.see('already chosen for T0');
  await p.js(`sim.holdSpool({id:'sp-3'})`); await p.see('That spool is already chosen for T0'); await p.js(`sim.holdSpool({spool:{type:'PETG',vendor:'Examplevendor',name:'Examplevendor PETG Sea Blue',color:'#1c72c4'}})`); await p.see('Which filament should go in tool 6?'); eq(await rowE(p), [], 'a scan sends nothing'); await sleep(550); await p.js(`dockside.acts.spool('dsp-1')`); await p.see('Load 3 tools'); eq((await cardsE(p))[1], '1 Examplevendor PETG Sea Blue', 'the scanned one');
  await p.js(`sim.holdSpool({spool:{type:'PLA',vendor:'Examplevendor',name:'Examplevendor PLA Red',color:'#c41c1c'}})`); await p.see('tap that tool first'); eq((await cardsE(p))[1], '1 Examplevendor PETG Sea Blue', 'it says for which tool first');
  // one of the rolls gets into another tool meanwhile: that tool is asked for again
  await p.js(`dockside.setSpool(2,{type:'PLA',name:'Prusament PLA Jungle Green',vendor:'Prusament',color:'#2e7d4f',db:{filament:'fdb-pla-2',spool:'sp-3'}})`); await sleep(1500); await sleep(550); await p.tap('Load 3 tools'); await p.see('This spool is in T2'); await p.see('Which filament should go in tool 0?'); eq(await rowE(p), [], 'nothing sent'); await sleep(550); await p.js(`dockside.acts.spool('dsp-2')`); await p.see('Load 3 tools'); await sleep(550); await p.tap('Load 3 tools'); await stepE(p, 0); await stepE(p, 1); await stepE(p, 6); await p.see('are loaded', 20000); await sleep(1500);
  eq(await p.js(`[0,1,6].map(n=>[sim.o.filaments.loaded[n],sim.o.filaments.slots[n].spool_id])`), [['PLA', 'sp-2'], ['PETG', null], ['PLA', 'sp-1']], 'each roll in its tool');
});
await test('each: a tool that is filled meanwhile, and a print', EACH, async (p) => {
  await emptyE(p, 5, 6); await ear(p); const ready = async () => { await picksE(p, 'load', 5, 6); await p.tap('T5'); await p.tap('Azure Blue'); await p.tap('PETG'); await tapE(p, 'Any PETG'); await p.see('Load 2 tools'); await sleep(550); };
  await ready(); await p.js(`void sim.script('SET_FILAMENT TOOL=6 TYPE=TPU')`); await p.see('Tool 6 has TPU now'); await p.js(`dockside.acts.runeach?.()`).catch(() => {}); await sleep(300); eq(await rowE(p), [], 'filled'); await p.js(`dockside.set({sheet:null})`); await emptyE(p, 6);
  await ready(); await p.sim('print'); await p.see('The filament choice was closed'); await sleep(300); eq(await rowE(p), [], 'a print');
});
await test('each: on a phone, upright', EACH + '&page&narrow', async (p) => {
  await p.size(390, 844, true); await p.see('Ready'); await emptyE(p, 0, 1, 2, 4, 5, 6); await picksE(p, 'load', 0, 1, 2, 4, 5, 6); await fine(p, 'each-phone'); await p.tap('Azure Blue'); await p.see('Load 6 tools'); await fine(p, 'each-phone-review'); await p.size(1280, 720, false);
});
await test('each: eight tools on the overview', EACH, async (p) => {
  await emptyE(p, 0, 1, 2, 3, 4, 5, 6, 7); await picksE(p, 'load', 0, 1, 2, 3, 4, 5, 6, 7); await fits(p, 'fits-each-eight'); await p.tap('Pineapple Yellow'); await p.see('Load 8 tools'); await fits(p, 'fits-each-eight-review'); await p.look('each-eight-review');
});
// (the page goes on by itself after a choice, and takes no tap in that moment)
await test('each: a second tap of the same finger chooses nothing for the next tool', EACH, async (p) => {
  await emptyE(p, 0, 1, 6); await picksE(p, 'load', 0, 1, 6); await p.tap('T0'); await p.see('go in tool 0?'); await p.js(`dockside.acts.spool('');[...document.querySelectorAll('.spools .sp')].find(b=>/Azure Blue/.test(b.innerText)).dataset.arg`).then((k) => p.js(`dockside.set({picker:{...dockside.ui.picker,at:0,each:{},moved:0}});dockside.acts.spool(${JSON.stringify(k)});dockside.acts.spool(${JSON.stringify(k)})`));
  await p.see('go in tool 1?'); await sleep(300); eq(await p.js(`Object.keys(dockside.ui.picker.each).join()`), '0', 'one tap, one tool'); await tapE(p, 'Azure Blue'); await p.see('go in tool 6?'); await tapE(p, 'Azure Blue'); await p.see('Load 3 tools'); await p.js(`dockside.acts.eachat('0')`); await sleep(200); await p.see('Load 3 tools');
});
await test('each: on a phone the next tool begins at the top', EACH + '&page&narrow', async (p) => {
  await p.size(390, 844, true); await p.see('Ready'); await emptyE(p, 0, 1); await picksE(p, 'load', 0, 1); await p.tap('T0'); await p.see('go in tool 0?'); await p.js('scrollTo(0,340)'); await sleep(200); if (!(await p.js('scrollY')) > 0) throw new Error('nothing to scroll'); await p.js(`dockside.acts.spool('-1')`); await p.see('go in tool 1?'); await sleep(200); eq(await p.js('scrollY'), 0, 'at the top'); await p.size(1280, 720, false);
});
await test('each: Back goes to the tool before, and the overview is there again', EACH, async (p) => {
  await emptyE(p, 0, 1, 6); await picksE(p, 'load', 0, 1, 6); await p.tap('T0'); await p.tap('Azure Blue'); await tapE(p, 'Jet Black').catch(() => {}); await p.js(`dockside.ui.picker.at===1&&dockside.acts.spool('-1')`); await p.see('go in tool 6?'); await p.tap('Back'); await p.see('go in tool 1?'); await p.tap('Back'); await p.see('go in tool 0?'); if (await p.js(`[...document.querySelectorAll('button')].some(b=>b.innerText==='Overview')`)) throw new Error('one has none yet');
  await sleep(550); await tapE(p, 'Azure Blue'); await p.see('go in tool 6?'); await tapE(p, 'Azure Blue'); await p.see('Load 3 tools'); const all = await cardsE(p); await p.tap('Back'); await p.see('go in tool 6?'); await p.see('Overview'); await fits(p, 'fits-each-back'); await p.look('each-back'); await p.tap('Back'); await p.see('go in tool 1?'); await p.tap('Overview'); await p.see('Load 3 tools'); eq(await cardsE(p), all, 'nothing is lost');
  for (const at of ['tool 1', 'tool 0', 'tools 0, 1, 6']) { await p.tap('Back'); await p.see(`go in ${at}?`); } await p.tap('Back'); await sleep(300); eq(await p.js('dockside.ui.picker'), null, 'and out');
});
await test('each: what was held to the reader for one tool is not for the next', EACH + '&fdb=on&reader=1', async (p) => {
  await emptyE(p, 0, 1, 6); await p.js(`for(const n of [0,1,6])dockside.setSpool(n,null)`); await sleep(1200); await picksE(p, 'load', 0, 1, 6); await p.tap('T0'); await p.see('go in tool 0?');
  // the tag is read, and whose it is comes later: meanwhile somebody taps
  await p.js(`sim.o.filament_stock.scan={...sim.o.filament_stock.scan,last:sim.o.filament_stock.scan.last+1};sim.publish()`); await sleep(500); await p.js(`dockside.acts.spool('dsp-1')`); await p.see('go in tool 1?'); await p.js(`(()=>{const s=sim.o.filament_stock.scan;sim.o.filament_stock.scan={...s,number:s.last,problem:null,loadable:true,match:'tag',spool:{type:'PETG',vendor:'Examplevendor',name:'Examplevendor PETG Sea Blue',color:'#1c72c4'}};sim.publish()})()`); await sleep(700); await p.see('go in tool 1?'); eq(await p.js(`Object.keys(dockside.ui.picker.each).join()`), '0', 'not for this one');
  // the next two are: one after the other, without a tap
  const blue = `sim.holdSpool({spool:{type:'PETG',vendor:'Examplevendor',name:'Examplevendor PETG Sea Blue',color:'#1c72c4'}})`; await p.js(blue); await p.see('go in tool 6?');
  // and the same tag once more says so, instead of filling the next tool
  await p.js(blue); await p.see('This is the same filament as for T1'); await p.see('go in tool 6?'); await p.look('each-twice'); await sleep(550); await p.js(`dockside.acts.spool('tag')`); await p.see('Load 3 tools'); eq((await cardsE(p)).slice(1), ['1 Examplevendor PETG Sea Blue', '6 Examplevendor PETG Sea Blue'], 'by hand it can');
});
await test('each: eight tools with long names: all of them and what is said of them can be read', EACH + '&fdb=on', async (p) => {
  await emptyE(p, 0, 1, 2, 3, 4, 5, 6, 7); await picksE(p, 'load', 0, 1, 2, 3, 4, 5, 6, 7); await p.tap('PETG'); await p.tap('Examplevendor PETG Signal Orange'); await p.see('Load 8 tools'); await p.look('each-long'); await fits(p, 'fits-each-long');
  const cut = () => p.js(`(()=>{const a=document.querySelector('.acts').getBoundingClientRect().top;return[...document.querySelectorAll('.re>.scroll')].map(l=>[l.getBoundingClientRect().bottom<=a+1,l.hasAttribute('data-more')===(l.scrollHeight-l.clientHeight-l.scrollTop>2)])})()`);
  eq(await cut(), [[true, true], [true, true]], 'nothing behind the buttons'); await p.js(`for(const n of [0,1,2,3,4,5,6,7])dockside.ui.picker.each[n]={type:'PCTG',name:'Examplevendor Extra Long Name PCTG Signal Orange Matte',vendor:'Examplevendor',color:'#f26a2e',label:'Roll 12 in the dry box',left:1000,db:{filament:'x'}};dockside.set({})`); await sleep(300);
  eq(await cut(), [[true, true], [true, true]], 'also with longer ones'); if (!(await p.js(`document.querySelector('.eachs').hasAttribute('data-more')`))) throw new Error('not said that there are more'); await p.see('doesn’t know PCTG'); await p.look('each-longer'); await p.js(`document.querySelector('.eachs').scrollTop=9999`); await sleep(300); if (await p.js(`document.querySelector('.eachs').hasAttribute('data-more')`)) throw new Error('at the end');
});
await test('each: the last page offers to measure when any of the tools needs it', EACH, async (p) => {
  await emptyE(p, 5, 6); await p.js(`sim.o.indx_nozzles.stale_offsets=sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===5);sim.publish()`); await picksE(p, 'load', 5, 6); await p.tap('Azure Blue'); await p.see('Load 2 tools'); await sleep(550); await p.tap('Load 2 tools'); await stepE(p, 5); await stepE(p, 6); await p.see('Tools 5, 6 are loaded', 20000); await p.see('Measure the offsets of T5'); await p.see('Measure offsets'); await p.look('each-stale');
});
await test('each: a scan that is late is for no other tool, whichever way somebody has gone on', EACH + '&fdb=on&reader=1', async (p) => {
  await emptyE(p, 0, 1, 6); await p.js(`for(const n of [0,1,6])dockside.setSpool(n,null)`); await sleep(1200); await picksE(p, 'load', 0, 1, 6);
  const read = async () => { await p.js(`sim.o.filament_stock.scan={...sim.o.filament_stock.scan,last:sim.o.filament_stock.scan.last+1};sim.publish()`); await sleep(400); };
  const comes = async (name) => { await p.js(`(()=>{const s=sim.o.filament_stock.scan;sim.o.filament_stock.scan={...s,number:s.last,problem:null,loadable:true,match:'tag',spool:{type:'PETG',vendor:'Examplevendor',name:'Examplevendor PETG ${name}',color:'#1c72c4'}};sim.publish()})()`); await sleep(600); };
  const has = () => p.js(`JSON.stringify([dockside.ui.picker.at,dockside.ui.picker.done,dockside.ui.picker.each,dockside.ui.picker.note])`), at = () => p.js('dockside.ui.picker.at');
  const late = async (how, name) => { await read(); await how(); await sleep(300); const was = await has(); await comes(name); eq(await has(), was, name); };
  await p.tap('T0'); await p.js(`dockside.acts.spool('dsp-1')`); await p.see('go in tool 1?');
  await late(() => p.tap('Back'), 'Back to the tool before'); eq(await at(), 0, 'T0'); await late(() => p.tap('Back'), 'Back to all of them'); eq(await at(), null, 'all'); await late(() => p.tap('T1'), 'a tool at the top');
  await p.js(`dockside.acts.spool('dsp-2')`); await p.see('go in tool 6?'); await sleep(550); await late(() => p.js(`dockside.acts.spool('dsp-3')`), 'a tap for the last one'); await p.see('Load 3 tools');
  await late(() => p.tap('Back'), 'Back from the overview'); await p.see('go in tool 6?'); await late(() => p.tap('Overview'), 'to the overview'); await sleep(550); await p.js(`dockside.acts.eachat('1')`); await p.see('go in tool 1?'); await late(() => p.tap('Back'), 'back to the overview'); await p.see('Load 3 tools');
  // one that was read here, and comes here, is for this one
  await p.js(`dockside.acts.eachat('1')`); await p.see('go in tool 1?'); await read(); await comes('Here'); await p.see('Load 3 tools'); eq((await cardsE(p))[1], '1 Examplevendor PETG Here', 'for T1');
});
// --- a command that comes late, after all that the page asked: the printer looks itself (_SCREEN_CHECK.covers) ---
const LATE = 'speed=8&port=next&scene=print', another = `(async()=>{await sim.script('CANCEL_PRINT');await sim.script('SDCARD_RESET_FILE');await sim.script('SDCARD_PRINT_FILE FILENAME="benchy4_224.gcode"')})()`;
const onWay = (p, re) => p.js(`(()=>{const c=sim.call;window.held=0;window.letGo=()=>{};let on=true;sim.call=async(m,q)=>{if(on&&m==='printer.gcode.script'&&${re}.test(q.script)){on=false;window.held++;await new Promise(f=>window.letGo=f)}return c.call(sim,m,q)}})()`);
const runsL = async (p) => { await till(p, `sim.o.print_stats.state==='printing'&&sim.o.toolhead.homed_axes==='xyz'`, 20000); await p.see('Cancel print'); await sleep(400); await ear(p); }, jobL = (p) => p.js('sim.o.indx_toolchanger.job'), stateL = (p) => p.js(`[sim.o.print_stats.filename,sim.o.print_stats.state]`);
await test('late: a cancel and a pause that arrive after another print has begun', LATE, async (p) => {
  await runsL(p); let n = await jobL(p);
  await onWay(p, '/^CANCEL_PRINT/'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Cancel print'); await holds(p); await p.js(another); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js('letGo()'); await sleep(700);
  eq([await ran(p, '/^CANCEL_PRINT JOB/'), await stateL(p)], [[`CANCEL_PRINT JOB=${n}`], ['benchy4_224.gcode', 'printing']], 'the next print goes on'); await p.see('Another print has started since'); await p.look('late-cancel'); await p.js('dockside.s.errors.length=0;dockside.set({})');
  n = await jobL(p); await onWay(p, '/^PAUSE/'); await p.js('dockside.acts.pause();0'); await holds(p); await p.js(another); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js('letGo()'); await sleep(700);
  eq([await ran(p, '/^PAUSE JOB/'), await stateL(p), await p.js('sim.o.pause_resume.is_paused')], [[`PAUSE JOB=${n}`], ['benchy4_224.gcode', 'printing'], false], 'not paused');
  // ... and a pause after the end leaves no printer that is paused without a print
  await p.js('dockside.s.errors.length=0;dockside.set({})'); await onWay(p, '/^PAUSE/'); await p.js('dockside.acts.pause();0'); await holds(p); await p.js(`sim.script('CANCEL_PRINT')`); await sleep(700); await p.js('letGo()'); await sleep(500); eq(await p.js('sim.o.pause_resume.is_paused'), false, 'no pause without a print');
});
await test('late: resume, for a pause of the print before', LATE, async (p) => {
  await runsL(p); const n = await jobL(p); await p.js(`sim.script('PAUSE')`); await p.ready('Resume'); await onWay(p, '/^RESUME/'); await p.tap('Resume'); await holds(p); await p.js(another); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js(`sim.script('PAUSE')`); await sleep(900); await p.js('letGo()'); await sleep(1500);
  eq([await ran(p, '/^RESUME JOB/'), await stateL(p)], [[`RESUME JOB=${n}`], ['benchy4_224.gcode', 'paused']], 'the pause of the next print stays');
});
await test('late: the same print is paused, resumed and canceled', LATE, async (p) => {
  await runsL(p); const n = await jobL(p); await p.js('dockside.acts.pause();0'); await p.ready('Resume'); await p.tap('Resume'); await p.see('Printing'); await sleep(700); await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Cancel print'); await p.see('Canceled');
  eq([await ran(p, '/ JOB=/'), await p.js('dockside.s.errors.length')], [[`PAUSE JOB=${n}`, `RESUME JOB=${n}`, `CANCEL_PRINT JOB=${n}`], 0], 'each once');
});
await test('late: a filament change for the print before', LATE, async (p) => {
  await runsL(p); const n = await jobL(p), t = await p.js('sim.o.indx_toolchanger.tool'); await onWay(p, '/^M600/'); await p.tap('Change filament'); await p.see('Change filament in tool'); await sleep(550); await p.js(`dockside.acts.m600go(${t});0`);
  await holds(p); await p.js(another); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js('letGo()'); await sleep(900);
  eq([await ran(p, '/^M600/'), await stateL(p), await p.js(`sim.o['gcode_macro M600'].step`)], [[`M600 TOOL=${t} JOB=${n}`], ['benchy4_224.gcode', 'printing'], ''], 'no filament comes out'); await p.look('late-m600');
});
await test('late: Continue change, after another screen has resumed the print', LATE, async (p) => {
  await runsL(p); await p.js(`void sim.script('M600').catch(()=>{});0`); await p.see('55 mm back', 20000); const m = await p.js(`({...sim.o['gcode_macro M600']})`); await p.js(`sim.o.indx_filament_sensors.filament_detected[${m.tool}]=true;sim.fails='out';void sim.script('_PRINT_CHANGE_LOAD').then(()=>sim.script('_PRINT_CHANGE_RESUME')).catch(()=>{});0`); await till(p, `sim.o['gcode_macro M600'].step==='resuming'&&!sim.o.indx_nozzle_cleaner.in_cleaner`, 20000); await sleep(1200);
  await p.js(`dockside.ui.flow=null;dockside.s.errors.length=0;dockside.acts.go('home')`); await p.ready('Continue change'); const pauses = await p.js('sim.o.pause_resume.pause_count'), n = await jobL(p); await onWay(p, '/M600/'); await p.tap('Continue change'); await holds(p);
  await p.js(`sim.script('RESUME')`); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js('letGo()'); await sleep(1200);
  eq([await ran(p, '/M600 TOOL/'), await p.js(`[sim.o.print_stats.state,sim.o.pause_resume.pause_count]`)], [[`M600 TOOL=${m.tool} CHANGE=${m.change} JOB=${n}`], ['printing', pauses]], 'the print goes on, and no filament comes out'); await p.look('late-change');
});
await test('late: the same change goes on, also with the nozzle out of the waste bin', LATE, async (p) => {
  await runsL(p); await p.js(`void sim.script('M600').catch(()=>{});0`); await p.see('55 mm back', 20000); await p.js(`sim.end();sim.o.indx_nozzle_cleaner.in_cleaner=false;sim.publish();dockside.ui.flow=null;dockside.acts.go('home')`); await p.ready('Continue change'); await p.tap('Continue change'); await p.see('55 mm back', 20000);
  const m = await p.js(`({...sim.o['gcode_macro M600']})`); eq([await ran(p, '/M600 TOOL/'), m.step], [[`M600 TOOL=${m.tool} CHANGE=${m.change} JOB=${m.job}`], 'unloaded'], 'that one');
});
await test('late: two screens each skip another one of the last two objects', LATE, async (p) => {
  await runsL(p); const n = await jobL(p), [a, b] = await p.js(`(()=>{const e=sim.o.exclude_object,l=e.objects.map(x=>x.name);e.excluded_objects=l.slice(2);sim.publish();return l})()`); await sleep(400); await onWay(p, '/^EXCLUDE_OBJECT/'); await p.js(`dockside.acts.viewbed(sim.o.print_stats.filename);dockside.acts.object(${JSON.stringify(a)});dockside.acts.skip(${JSON.stringify(a)});0`); await holds(p); await p.js(`sim.script('EXCLUDE_OBJECT NAME=${b}')`); await p.js('letGo()'); await sleep(700);
  eq([await ran(p, '/^EXCLUDE_OBJECT.*JOB/'), await p.js(`sim.o.exclude_object.excluded_objects.includes(${JSON.stringify(a)})`)], [[`EXCLUDE_OBJECT NAME="${a}" JOB=${n}`], false], 'one is left'); await p.see('is the last object of this print'); await p.look('late-skip');
});
await test('late: a printer that doesn’t say what it looks for gets what it always got', 'speed=8&port=415&scene=print', async (p) => {
  await runsL(p); await p.js(`window.asked=[];(()=>{const c=sim.call;sim.call=(m,q)=>{if(/^printer\\.print\\./.test(m))asked.push(m);return c.call(sim,m,q)}})()`); await p.js('dockside.acts.pause();0'); await p.ready('Resume'); await p.tap('Resume'); await p.see('Printing'); await sleep(700); await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Cancel print'); await p.see('Canceled'); eq([await p.js('asked'), await ran(p, '/JOB=/')], [['printer.print.pause', 'printer.print.resume', 'printer.print.cancel'], []], 'as before');
});
await test('late: Load again of the printer’s question, for the print before', LATE, async (p) => {
  await runsL(p); const n = await jobL(p), t = await p.js('sim.o.indx_toolchanger.tool'); await p.sim('nofeed'); await p.see('feeding'); await sleep(700); await onWay(p, '/^M600/'); await p.js(`dockside.acts.prompt('M600 TOOL=${t}');0`); await holds(p); await p.js(another); await till(p, `sim.o.print_stats.state==='printing'`, 20000); await p.js('letGo()'); await sleep(900);
  eq([await ran(p, '/^M600/'), await stateL(p), await p.js(`sim.o['gcode_macro M600'].step`)], [[`M600 TOOL=${t} JOB=${n}`], ['benchy4_224.gcode', 'printing'], ''], 'the next print goes on');
  // ... and for this one it does what it says
  await p.js('dockside.s.errors.length=0;dockside.set({})'); await p.js(`sim.o.indx_toolchanger.tool`); await sleep(500); await p.sim('nofeed'); await p.see('feeding'); await sleep(700); await p.js('ran.length=0'); await p.tap('Load again'); await p.see('55 mm back', 20000); eq((await ran(p, '/^M600/'))[0], `M600 TOOL=${await p.js(`sim.o['gcode_macro M600'].tool`)} JOB=${await jobL(p)}`, 'its own');
});
// (a step that takes a while, for what has to wait for its turn: free() ends it)
const step$ = (p) => p.js(`sim.STEP=()=>new Promise((f)=>window.free=f);void sim.script('STEP');0`);
await test('late: what another screen has sent and waits for its turn', LATE, async (p) => {
  await runsL(p); await step$(p); await p.js(`void sim.script('PAUSE');0`); await p.see('Pause sent. The printer finishes the current step first', 5000); await dead(p, 'Pause'); await p.look('late-pause-waits');
  await p.js(`void sim.script('CANCEL_PRINT');0`); await p.see('Cancel sent. The printer finishes the current step first', 5000); await dead(p, 'Cancel print'); eq(await p.js(`[sim.o.pause_resume.pause_job,sim.o.pause_resume.cancel_job]`), [await jobL(p), await jobL(p)], 'both wait');
  await p.js('free()'); await p.see('Canceled'); eq(await p.js(`[sim.o.pause_resume.is_paused,sim.o.pause_resume.cancel_job,dockside.s.errors.length]`), [false, null, 0], 'the pause has come too late, and nobody is told of a fault');
});
await test('late: a cancel ends the wait for a temperature, and nothing has failed', LATE, async (p) => {
  await runsL(p); await p.js(`sim.o.extruder.temperature=40;sim.speed=1`); await p.tap('Change filament'); await p.see('Change filament in tool'); await sleep(550); await p.js(`dockside.acts.m600go(sim.o.indx_toolchanger.tool);0`); await p.see('Nozzle heating to'); await p.js(`sim.script('CANCEL_PRINT')`); await p.see('Canceled', 5000); await sleep(700);
  eq(await p.js(`[dockside.ui.flow,dockside.s.errors.length,sim.o.print_stats.state,sim.o['gcode_macro M600'].step]`), [null, 0, 'cancelled', ''], 'the page of the change is gone'); await p.look('late-heat-canceled');
});
// --- a tool change of the print that failed (hyiger/coreone-indx-klipper#473) ---
const due$ = (p) => p.js(`sim.o.indx_toolchanger.change_due`), state$ = (p) => p.js(`[sim.o.print_stats.state,sim.o.pause_resume.is_paused]`), dlg$ = (p) => p.js(`document.querySelector('.over .dlg h2')?.innerText.split('\\n')[0].trim()||''`);
await test('change: a tool that wasn’t parked', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.see('Keep your hands out of the printer'); await dead(p, 'Try again'); await p.look('change-comes'); await p.ready('Try again', 9000); const d = await due$(p);
  await p.see(`Check that dock ${d.dock} is empty and clean`); await p.see('The nozzle heater is on'); await p.look('change-park'); eq((await p.text()).includes('Keep your hands clear, then choose'), false, 'the printer’s own question is not there twice');
  await p.js('sim.speed=1'); await p.tap('Try again'); await p.see('Repeating the tool change'); await dead(p, 'Finish tool change'); await p.look('change-repeats'); await p.js('sim.speed=8'); await p.see('Printing'); await sleep(500); eq([await ran(p, '/INDX_RETRY/'), await due$(p), await state$(p), await dlg$(p), await p.js('dockside.s.errors.length')], [[`INDX_RETRY_CHANGE CHANGE=${d.number}`], null, ['printing', false], '', 0], 'the print goes on');
});
await test('change: a tool that wasn’t picked up, and later', LATE, async (p) => {
  await runsL(p); await p.sim('nopick'); await p.ready('Try again', 9000); const d = await due$(p); await p.see('sits straight in dock'); await p.look('change-pick'); eq(await dlg$(p), `Tool ${d.dock} wasn’t picked up`, 'which one');
  await p.tap('Later'); await sleep(600); const text = await p.text(); eq([/Resume|Pick up|Which nozzle/.test(text), await dlg$(p), text.includes(`Tool ${d.dock} wasn’t picked up`)], [false, '', true], 'nothing that the printer refuses'); await dead(p, 'Change filament'); await p.look('change-later');
  await p.js('dockside.acts.resume();0'); await sleep(300); eq([await dlg$(p), await ran(p, '/RESUME|M24/')], [`Tool ${d.dock} wasn’t picked up`, []], 'a resume leads to the page'); await p.tap('Later'); await sleep(600); await p.tap('Finish tool change'); await p.ready('Try again'); await sleep(550); await p.tap('Try again'); await p.see('Printing'); eq(await due$(p), null, 'done');
});
await test('change: the printhead is stuck in a dock', LATE, async (p) => {
  await runsL(p); await p.sim('stuck'); await p.see('The printer doesn’t know where the printhead is', 9000); await p.see('Don’t touch the nozzle or the printhead'); await p.look('change-stuck-hot'); eq((await p.text()).includes('pull it straight out'), false, 'no hand before the heater is off');
  await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out'); await p.see('pull it straight out'); await p.look('change-stuck'); eq(await ran(p, '/M104/'), ['M104 S0'], 'off'); const a = await due$(p);
  // (#303: with motors that are on already it can't be tapped any more.  So they come on once it is sent: the printer finds them itself, and asks once more.  What is said then is never beside "keep your hands out")
  await p.js(`(()=>{const c=sim.call;let once=true;sim.call=(m,q,k)=>{if(once&&m==='printer.gcode.script'&&/INDX_RETRY/.test(q.script)){once=false;sim.xy(true);sim.publish()}return c.call(sim,m,q,k)};window.both=0;setInterval(()=>{const x=document.getElementById('screen').innerText;if(/Keep your hands out/.test(x)&&/pull it straight out|middle of the bed/.test(x))both++},20)})()`);
  await p.tap('Printhead is out'); await p.see('couldn’t be moved by hand', 9000); await p.ready('Printhead is out', 9000); await p.look('change-stuck-motors'); const b = await due$(p); eq([b.number > a.number, b.motors_off, await p.js('both'), await p.js('dockside.s.errors.length')], [true, true, 0, 0], 'asked once more');
  await sleep(550); await p.tap('Printhead is out'); await p.see('Printing'); eq([await due$(p), await p.js('dockside.s.errors.length'), await p.js('sim.o.extruder.target>0')], [null, 0, true], 'the print goes on, and heats again');
});
await test('change: it fails once more, and an answer to the question before', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.ready('Try again', 9000); const a = await due$(p); await p.js(`sim.failsAgain='out'`); await p.tap('Try again'); await till(p, `sim.o.indx_toolchanger.change_due?.number>${a.number}`, 9000); await p.ready('Try again', 9000); const b = await due$(p);
  await p.js('ran.length=0'); await p.js(`dockside.acts.tryagain(${a.number});0`); await sleep(500); eq(await ran(p, '/INDX_RETRY/'), [], 'nothing for the one before'); await sleep(300); await p.tap('Try again'); await p.see('Printing'); eq(await ran(p, '/INDX_RETRY/'), [`INDX_RETRY_CHANGE CHANGE=${b.number}`], 'that one');
});
await test('change: the print is canceled from there', LATE, async (p) => {
  await runsL(p); const n = await jobL(p); await p.sim('nopick'); await p.ready('Try again', 9000); await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Keep printing'); await sleep(600); eq([await dlg$(p), !!(await due$(p))], ['', true], 'kept'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Cancel print'); await p.see('Canceled'); await sleep(500);
  eq([await ran(p, '/CANCEL_PRINT/'), await due$(p), await dlg$(p), await p.js('dockside.s.prompt'), await p.js('dockside.s.errors.length')], [[`CANCEL_PRINT JOB=${n}`], null, '', null, 0], 'nothing is left of it');
});
await test('change: a nozzle that the printer doesn’t know, and another screen that goes on', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.ready('Try again', 9000); await p.js(`sim.o.indx_toolchanger.state='unknown_nozzle';sim.publish()`); await sleep(600); const d = await due$(p); eq([await dlg$(p), await p.js(`dockside.ui.guess`)], [`Tool ${d.dock} wasn’t parked`, null], 'not asked for'); await p.js(`sim.speed=1;sim.o.indx_toolchanger.state='ready';void sim.script('INDX_RETRY_CHANGE CHANGE=${d.number}');0`); await p.see('Keep your hands out of the printer'); await dead(p, 'Try again'); await p.js('sim.speed=8'); await p.see('Printing', 20000); await sleep(400); eq(await dlg$(p), '', 'gone with it');
});
await test('change: with the heat break fan standing still', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.ready('Try again', 9000); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await sleep(400); await p.tap('Try again'); await p.see('Is the heat break fan fixed?'); await sleep(300); eq(await ran(p, '/INDX_RETRY/'), [], 'asked first'); await p.look('change-fan'); await sleep(300); await p.tap('It’s fixed, continue'); await p.see('Printing'); eq((await ran(p, '/INDX_RETRY/')).length, 1, 'then');
});
await test('change: the heater is read again after the question about the fan', LATE, async (p) => {
  await runsL(p); await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await sleep(550); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out'); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await sleep(550);
  await p.tap('Printhead is out'); await p.see('Is the heat break fan fixed?'); await sleep(700); await p.js(`sim.o.extruder.target=200;sim.publish()`); await sleep(300); await p.tap('It’s fixed, continue'); await p.see('Couldn’t confirm that the nozzle heater is off'); await p.see('Don’t touch the nozzle or the printhead'); eq(await ran(p, '/INDX_RETRY/'), [], 'not with the heater on');
  await p.ready('Turn off nozzle heater'); await sleep(550); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out'); await sleep(550); await p.tap('Printhead is out'); await p.see('Is the heat break fan fixed?'); await sleep(1500); await p.tap('It’s fixed, continue'); await p.see('Printing'); eq((await ran(p, '/INDX_RETRY/')).length, 1, 'once it is off');
});
await test('change: a nozzle that fell off in a filament change, with the heat break fan standing still', 'port=next&speed=4&scene=print', async (p) => {
  await changing(p); await p.js('sim.scenarios.lost();sim.publish()'); await p.see('The filament change continues after that', 10000); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await p.ready('Pick up T1'); await sleep(550);
  const asks = async () => { await p.ready('Pick up T1'); await sleep(550); await p.tap('Pick up T1'); await p.see('Is the heat break fan fixed?'); }; await asks(); await p.look('change-lost-fan'); eq(await ran(p, '/M600 TOOL|PICK/'), [], 'asked first'); await sleep(550); await p.tap('Not yet'); await p.see('The filament change continues after that');
  await asks(); await p.js(`sim.o.extruder.target=200;sim.publish()`); await sleep(550); await p.tap('It’s fixed, continue'); await p.see('The nozzle heater is on, set to 200'); eq(await ran(p, '/M600 TOOL|PICK/'), [], 'not with the heater on'); await p.tap('Turn off nozzle heater');
  await asks(); await p.js(`(()=>{const t=sim.o.indx_toolchanger;window.was=t.notice;t.notice=null;sim.hold(1);sim.publish()})()`); await p.gone('Is the heat break fan fixed?'); await p.js(`sim.hold(-1);sim.o.indx_toolchanger.notice=was;sim.publish()`);
  await asks(); await sleep(550); await p.tap('It’s fixed, continue'); await p.see('55 mm back', 10000); eq(await ran(p, '/M600 TOOL|PICK/'), ['M600 TOOL=1 CHANGE=1 JOB=1'], 'then');
});
await test('change: a print from a computer', LATE.replace('&scene=print', ''), async (p) => {
  await p.js(`(()=>{sim.hostJob(true);sim.o.pause_resume.is_paused=true;sim.changerJob();sim.o.indx_toolchanger.change_due={tool:2,dock:1,kind:'park',number:7,motors_off:false};sim.publish()})()`); await p.see('Tool 1 wasn’t parked'); await p.ready('Try again'); await p.tap('Later'); await sleep(500); await p.find('Finish tool change'); await p.look('change-host');
  // ... and one that is over, with its pause left: that is ended first
  await p.js(`sim.hostJob(false);sim.publish()`); await p.ready('End pause'); eq([await p.js(`dockside.s.p.indx_toolchanger.pause_without_print`), (await p.text()).includes('Finish tool change'), await dlg$(p)], [true, false, ''], 'nothing to repeat');
});
await test('change: on a phone', `${LATE}&page&narrow`, async (p) => {
  await p.size(390, 844, true); await runsL(p); await p.sim('stuck'); await p.see('The printer doesn’t know where the printhead is', 9000); await fine(p, 'change-phone-hot'); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out'); await fine(p, 'change-phone'); await p.size(1280, 720, false);
});
await test('change: canceled with the printhead in a dock, and the nozzle still hot', LATE, async (p) => {
  await runsL(p); await p.sim('stuck'); await p.see('The printer doesn’t know where the printhead is', 9000); const d = await due$(p); eq(await p.js('sim.o.indx_toolchanger.head_in_dock'), d.dock, 'the printer notes the dock'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Cancel print'); await p.see(new RegExp(`Move the printhead away from dock\\s${d.dock}`), 9000);
  await p.js(`sim.speed=.01;sim.o.extruder.temperature=172;sim.publish()`); await p.see('The nozzle is still at 172'); await p.see('pull it straight out'); await p.look('change-aside'); await p.js(`sim.o.extruder.target=200;sim.publish()`); await p.see('Turn the heater off before you move the printhead'); await sleep(300); eq([(await p.text()).includes('pull it straight out'), (await p.text()).includes('It’s in the middle')], [false, false], 'no hand at a heated nozzle'); await p.look('change-aside-hot');
  await p.js('sim.speed=8'); await p.tap('Turn off nozzle heater'); await p.ready('It’s in the middle'); await sleep(550); await p.tap('It’s in the middle'); await till(p, 'sim.o.indx_toolchanger.head_in_dock===null');
});
await test('change: a question from before is gone when that change asks', LATE, async (p) => {
  await runsL(p); await p.js('sim.speed=.1;void sim.more.nopark();0'); await p.see('Keep your hands out of the printer'); await p.tap('Cancel print'); await p.see('Cancel this print?'); eq((await due$(p)).number, 0, 'not asked yet'); await p.js('sim.speed=8'); await p.ready('Try again', 30000); eq(await p.js('dockside.ui.sheet'), null, 'closed'); await sleep(550); await p.js('sim.speed=1'); await p.tap('Try again'); await p.see('Repeating the tool change'); eq((await p.text()).includes('Cancel this print?'), false, 'not under the finger'); await p.js('sim.speed=8'); await p.see('Printing', 20000);
});
await test('change: the heater can’t be read, and nobody is asked to push the printhead', LATE, async (p) => {
  await runsL(p); await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out'); await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='printer.objects.query'&&r?.status?.extruder)delete r.status.extruder.target;return r}})()`); await p.see('Couldn’t read whether the nozzle heater is on', 9000); eq((await p.text()).includes('pull it straight out'), false, 'no hand'); await p.look('change-heater-unread');
});
// --- a print that pauses for the full waste bin, and the other fans (hyiger/coreone-indx-klipper#469, #467, #474) ---
const bin$ = (p) => p.js(`[sim.o.save_variables.variables.wastebin_fill,sim.o.indx_waste_bin.asking,sim.o.print_stats.state]`);
await test('bin: a print pauses for it, and Emptied goes on', LATE, async (p) => {
  await runsL(p); await p.js('sim.binLate=2500'); await p.sim('binfull'); await p.see('Empty the bin and put it back', 9000); await sleep(550); eq(await p.js(`[sim.o.indx_waste_bin.asking,!!document.querySelector('[data-act=prompt][data-arg^=_WASTEBIN_EMPTIED]').dataset.hold]`), [false, true], 'held from the first moment'); await dead(p, 'Later'); await p.ready('Later'); await p.look('bin-asks'); eq(await bin$(p), [3000, true, 'paused'], 'paused');
  await p.js(`document.querySelector('[data-act=prompt][data-arg^=_WASTEBIN_EMPTIED]').click()`); await sleep(300); eq(await ran(p, '/_WASTEBIN/'), [], 'a tap is not enough'); await p.tap('Emptied'); await p.see('Printing'); await sleep(300); eq([await bin$(p), (await ran(p, '/_WASTEBIN/')).length, await p.js('dockside.s.errors.length')], [[0, false, 'printing'], 1, 0], 'it goes on');
});
await test('bin: later, the count from Care, and Resume brings the question back', LATE, async (p) => {
  await runsL(p); await p.sim('binfull'); await p.ready('Later', 9000); await sleep(550); await p.tap('Later'); await sleep(400); eq([await p.js('dockside.s.prompt'), (await p.text()).includes('The waste bin is full')], [null, true], 'said on the page'); await p.look('bin-later');
  await p.tap('Resume'); await p.see('Empty the bin and put it back'); await sleep(550); eq(await ran(p, '/^RESUME/'), [], 'asked once more'); await p.tap('Later'); await sleep(300); await p.js(`dockside.acts.sheet('bin')`); await p.see('The print is paused because the bin is full'); await p.look('bin-sheet'); await p.tap('Bin emptied'); await p.see('Resume the print when you’re ready'); eq(await bin$(p), [0, true, 'paused'], 'it stays paused');
  await sleep(300); await p.tap('Resume'); await p.see('Printing'); eq((await ran(p, '/^RESUME/')).length, 1, 'then');
});
await test('bin: go on without emptying it, and with the heat break fan standing still', LATE, async (p) => {
  await runsL(p); await p.sim('binfull'); await p.ready('Go on anyway', 9000); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await sleep(600); await p.tap('Go on anyway'); await sleep(400); eq(await ran(p, '/_WASTEBIN/'), [], 'the fan first'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('It’s fixed, continue'); await p.see('Printing'); eq(await bin$(p), [3000, false, 'printing'], 'not emptied');
});
await test('bin: answered before the status says that the printer asks, with the heat break fan standing still', LATE, async (p) => {
  await runsL(p); await p.js(`sim.binLate=3500;sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await p.sim('binfull'); await p.ready('Emptied', 9000); await sleep(550); await p.tap('Emptied'); await p.see('Is the heat break fan fixed?'); eq(await p.js('sim.o.indx_waste_bin.asking'), false, 'before it says so');
  await till(p, 'sim.o.indx_waste_bin.asking'); await sleep(400); await p.tap('Not yet'); await p.see('The waste bin is full'); await p.tap('The waste bin is full'); await p.ready('Emptied'); await sleep(550); await p.tap('Emptied'); await p.see('Is the heat break fan fixed?'); await sleep(550); eq(await ran(p, '/_WASTEBIN/'), [], 'nothing yet'); await p.tap('It’s fixed, continue'); await p.see('Printing'); eq((await ran(p, '/_WASTEBIN/')).length, 1, 'then');
  // (and answered to the end before the status has said a word)
  await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.binLate=9000;sim.bin(3000);sim.publish()`); await p.sim('binfull'); await p.ready('Go on anyway', 9000); await sleep(550); await p.tap('Go on anyway'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('It’s fixed, continue'); await p.see('Printing'); eq((await ran(p, '/_WASTEBIN/')).length, 2, 'that one too');
});
await test('bin: a print from a computer, and its question put away', LATE.replace('&scene=print', ''), async (p) => {
  await p.see('Ready'); await ear(p); await p.js(`(()=>{sim.hostJob(true);sim.o.pause_resume.is_paused=true;sim.changerJob();sim.o.indx_waste_bin={asking:true};sim.bin(3000);sim.publish();sim.prompt('The waste bin is full',['The print is paused.'],['Emptied|_WASTEBIN_EMPTIED WARNING=7|primary','Go on anyway|_WASTEBIN_GO_ON WARNING=7|secondary'])})()`);
  await p.ready('Later'); await sleep(550); await p.tap('Later'); await p.ready('Continue print'); await p.look('bin-host'); await p.tap('Continue print'); await p.ready('Emptied'); await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.publish()`); await sleep(600); await p.tap('Emptied'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('Not yet'); await p.ready('Continue print'); await p.look('bin-host-fan'); await sleep(400); await p.tap('The waste bin is full'); await p.ready('Go on anyway'); eq(await ran(p, '/_WASTEBIN/'), [], 'nothing was sent');
});
await test('bin: put away here and answered elsewhere, and the next pause has its own question', LATE, async (p) => {
  await runsL(p); await p.sim('binfull'); await p.ready('Later', 9000); await sleep(550); const g = () => p.js(`dockside.s.prompt?.footer[0].gcode||''`), a = await g(); await p.tap('Later'); await p.js(`sim.script('${a}')`); await p.see('Printing'); await sleep(400);
  await p.js(`dockside.acts.go('files')`); await p.sim('binfull'); await p.ready('Later', 9000); const b = await g(); eq([b !== a, /WARNING=\d+$/.test(b)], [true, true], 'another number'); await p.js(`sim.respond('// action:prompt_end')`); await sleep(400); await p.js(`dockside.acts.go('home')`); await p.ready('Resume'); await sleep(550); await p.tap('Resume'); await sleep(600); eq(await g(), '', 'not the one before'); await p.see('Printing');
});
await test('bin: the pause is switched off, and a printer without it has no switch', LATE.replace('&scene=print', ''), async (p) => {
  await p.see('Ready'); await p.js(`dockside.acts.sheet('bin')`); await p.see('Pause a print when the bin is full'); await p.tap('Pause a print when the bin is full'); await till(p, `sim.o.save_variables.variables.wastebin_pause===0`); await sleep(400); eq(await p.js(`document.querySelector('[data-act=binpause]').getAttribute('aria-checked')`), 'false', 'off'); await p.tap('Back');
  await p.js(`sim.scenarios.print()`); await runsL(p); await p.sim('binfull'); await p.see('Later'); eq((await bin$(p))[2], 'printing', 'no pause'); await sleep(550); await p.js(`document.querySelector('[data-act=prompt][data-arg^=_WASTEBIN_EMPTIED]').click()`); await till(p, 'sim.o.save_variables.variables.wastebin_fill===0');
  await p.js(`delete sim.o.indx_waste_bin;sim.publish()`); await p.js(`delete dockside.s.p.indx_waste_bin;dockside.acts.sheet('bin')`); await p.see('Bin emptied'); eq((await p.text()).includes('Pause a print'), false, 'no switch');
});
await test('fans: the other ones of a print', LATE, async (p) => {
  await runsL(p); await p.sim('fans'); await p.see('The print fan isn’t turning'); await p.look('fans-one'); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); await p.see('Pause it before you check the fan'); await p.look('fans-sheet'); await p.tap('Close');
  // (#312: a warning that goes within the first seconds of a print is no word that the fan turns, so it stays for longer than that here)
  await p.sim('fans'); await p.sim('fans'); await p.sim('fans'); await p.see('4 fans aren’t turning'); await p.look('fans-four'); await p.tap('4 fans aren’t turning'); await p.see('At least one of the two chamber fans'); await sleep(400); await p.look('fans-four-sheet'); await sleep(3200); await p.sim('fans'); await p.see('The fans are turning again'); await p.tap('Close'); await sleep(300); eq((await p.text()).includes('turning'), false, 'gone');
  await p.js(`sim.o.indx_heatbreak_fan.stalled=true;sim.o.indx_fan_watch.stopped=['dock'];sim.publish()`); await p.see('The heat break fan stopped turning'); eq((await p.text()).includes('dock fan'), false, 'the one that clogs the nozzle comes first');
});
await test('later: not while the dock screws are tight', LATE.replace('&scene=print', ''), async (p) => {
  await p.see('Ready'); await p.js(`sim.script('PRINT_AFTER FILE="cable_clip_4x.gcode" MINUTES=60')`); await sleep(500); await p.js(`sim.keep('calibrate_screws',1);sim.publish()`); await sleep(400); await p.js(`dockside.s.errors.length=0;void sim.late('cable_clip_4x.gcode');0`); await p.see('the dock screws are still tight'); eq([await p.js('sim.o.print_stats.state'), await p.js(`sim.script('PRINT_AFTER FILE="cable_clip_4x.gcode" MINUTES=60').then(()=>'',(e)=>e.message)`)], ['standby', "PRINT_AFTER isn't available yet. The dock screws are still tight from the calibration. Run CALIBRATE_PRINTER to see what to do."], 'neither begun nor taken');
});
await test('bin and fans: on a phone', `${LATE}&page&narrow`, async (p) => {
  await p.size(390, 844, true); await runsL(p); for (let i = 0; i < 4; i++) await p.sim('fans'); await p.see('4 fans aren’t turning'); await fine(p, 'fans-phone'); await p.sim('binfull'); await p.see('Empty the bin and put it back', 9000); await sleep(550); await fine(p, 'bin-phone'); await p.size(1280, 720, false);
});
// --- 284: the time of a print, and where it comes from ----------------------------------------------------
// (the screen is told what it has to show.  est: the slicer's seconds, run: those of printing, prog: how far the file is)
const TIMES = 'speed=1&scene=print', timed = async (p, est, run, prog, { state = 'printing', speed = 1, skip = 0 } = {}) => { await told(p, `const f=s.files.find(f=>f.path===s.p.print_stats.filename),x=s.p.exclude_object;if(f.meta)f.meta.estimated_time=${est};Object.assign(s.p.print_stats,{print_duration:${run},total_duration:${run}+420,state:'${state}'});s.p.virtual_sdcard.progress=${prog};s.p.gcode_move.speed_factor=${speed};x.excluded_objects=x.objects.slice(0,${skip}).map(o=>o.name)`); };
const cells = (p) => p.js(`Object.fromEntries([...document.querySelectorAll('.spent div')].map(d=>[d.children[0].innerText,d.children[1].innerText]))`), homeSays = (p) => p.js(`[...document.querySelectorAll('.prog dl dd')].slice(0,2).map(d=>d.innerText.trim())`);
const sameTimes = async (p, what) => { const c = await cells(p), h = await homeSays(p); eq([c['Time left'].replace('Unknown', '--'), /\d/.test(c['Estimated finish']) ? c['Estimated finish'] : '--'], h, `${what}: as on Home`); return c; };
await test('time: what is behind the time left', TIMES, async (p) => {
  await p.see('Printing'); await still(p); await timed(p, 7200, 2400, .3); await p.look('time-home'); await p.tap('Print time details'); await p.see('How the time left is estimated'); await sleep(400);
  let c = await sameTimes(p, 'the slicer'); eq([c.Elapsed, c['Active printing'], c['Time left'], /^\d/.test(c['Estimated finish'])], ['47 min', '40 min', '1 h 20 min', true], 'the slicer'); await p.see('The slicer estimated 2 h 0 min for this file. The time left is that, minus the time spent printing.'); await p.look('time-slicer');
  await timed(p, 7200, 2400, .3, { speed: 1.5 }); c = await sameTimes(p, 'faster'); eq([c['Time left'], /^about \d/.test(c['Estimated finish'])], ['about 56 min', true], 'faster'); await p.see('70% of the file is left'); await p.see('Print speed 150%. The printer can’t go faster everywhere'); eq((await p.text()).includes('objects skipped'), false, 'nothing is skipped');
  await timed(p, 7200, 2400, .3, { speed: .5 }); c = await sameTimes(p, 'slower'); eq(c['Time left'], 'about 2 h 48 min', 'slower'); await p.see('Print speed 50%'); eq((await p.text()).includes('go faster'), false, 'only for a higher speed');
  await timed(p, 7200, 2400, .3, { speed: 1.5, skip: 1 }); c = await sameTimes(p, 'both'); eq(c['Time left'], 'about 42 min', 'both'); await p.see('1 of 4 objects skipped. Each counts the same, so this is less accurate if their sizes differ.'); await p.look('time-adjusted');
  eq(await p.js(`(()=>{const b=document.querySelector('.dlg .body');return b.scrollHeight<=b.clientHeight+1})()`), true, 'all of it without scrolling');
  await timed(p, 7200, 2400, .3, { skip: 4 }); c = await sameTimes(p, 'all skipped'); eq([c['Time left'], c['Estimated finish']], ['Unknown', 'Unknown'], 'all skipped'); await p.see('All objects are skipped. The printer runs through the rest of the file'); await p.tap('Close'); await p.gone('How the time left'); eq(await homeSays(p), ['--', '--'], 'and Home doesn’t say "about Less than 1 min"');
});
await test('time: overrun, no time from the slicer, too early, and almost done', TIMES, async (p) => {
  await p.see('Printing'); await still(p); await timed(p, 3600, 7200, .4); await p.tap('Print time details'); await p.see('Print time'); await sleep(400); let c = await sameTimes(p, 'overrun'); eq(c['Time left'], 'about 3 h 0 min', 'overrun');
  await p.see('The slicer estimated 1 h 0 min for this file. The print has used that up, or nearly so'); await p.see('the first 40% took 2 h 0 min of printing'); await p.look('time-overrun');
  await timed(p, 0, 600, .5); c = await sameTimes(p, 'no slicer'); eq(c['Time left'], 'about 10 min', 'no slicer'); await p.see('This file has no time estimate from the slicer. So the time left goes by the file'); eq((await p.text()).includes('used that up'), false, 'there was none');
  await timed(p, 0, 30, .01); c = await sameTimes(p, 'too early'); eq([c['Time left'], c['Estimated finish']], ['Unknown', 'Unknown'], 'too early'); await p.see('once more than 2% of the file is printed'); eq((await p.text()).includes('almost done'), false, 'that is not the end');
  await timed(p, 0, 0, 0); c = await cells(p); eq([c['Active printing'], c['Time left']], ['Not yet', 'Unknown'], 'it still heats'); await p.look('time-early');
  await timed(p, 3600, 3700, .99); c = await sameTimes(p, 'the end'); eq([c['Time left'], c['Estimated finish']], ['Less than 1 min', 'Any moment'], 'the end'); await p.see('The print is almost done. The file is at 99%, and the slicer’s estimate is used up.'); eq((await p.text()).includes('once more than 2%'), false, 'that is not the beginning');
  await timed(p, 3600, 600, .2); await told(p, `s.files.find(f=>f.path===s.p.print_stats.filename).meta=null`); await p.see('Dockside couldn’t read the slicer’s estimate for this file. So the time left goes by the file'); await sameTimes(p, 'not read');
});
await test('time: a pause has no finish time, and the speed from before it', TIMES, async (p) => {
  await p.see('Printing'); await still(p); await timed(p, 7200, 2400, .3, { speed: 1.5 }); await p.tap('Print time details'); await p.see('Print speed 150%'); await timed(p, 7200, 2400, .3, { speed: 1, state: 'paused' }); await sleep(300);
  let c = await sameTimes(p, 'paused'); eq([c['Time left'], c['Estimated finish']], ['about 56 min', 'Paused'], 'paused'); await p.see('The finish time depends on when you resume the print.'); await p.see('Print speed 150%'); eq((await p.text()).includes('opened during the pause'), false, 'it was there before'); await p.look('time-paused');
  await timed(p, 7200, 2400, .3); c = await sameTimes(p, 'resumed'); eq([c['Time left'], /^\d/.test(c['Estimated finish'])], ['1 h 20 min', true], 'resumed');
});
await test('time: a screen that is opened in a pause says that it doesn’t know the speed', TIMES, async (p) => {
  await p.see('Printing'); await still(p); await timed(p, 7200, 2400, .3, { state: 'paused' }); await told(p, `s.p.print_stats.job_count=77`); await p.tap('Print time details'); await p.see('This screen was opened during the pause, so it doesn’t know the print speed. The estimate assumes 100%.'); eq((await cells(p))['Time left'], '1 h 20 min', 'by the slicer');
});
await test('time: after hours at another speed it goes by the part of the file that is left', TIMES, async (p) => {
  await p.see('Printing'); await still(p); await timed(p, 36000, 28800, .4, { speed: .5 }); await p.tap('Print time details'); let c = await sameTimes(p, 'half the speed'); eq(c['Time left'], 'about 12 h 0 min', 'at half the speed');
  await timed(p, 36000, 28800, .4); c = await sameTimes(p, 'back at 100%'); eq(c['Time left'], 'about 6 h 0 min', 'not 2 h: that is what the slicer’s time has left'); await p.see('60% of the file is left, so the time left is that share of it.'); await p.see('The first 40% took 8 h 0 min of printing, longer than the slicer expected.'); await p.look('time-slow-before');
  await timed(p, 36000, 7200, .6); c = await sameTimes(p, 'faster'); eq(c['Time left'], 'about 4 h 0 min', 'faster before'); await p.see('less than the slicer expected'); await timed(p, 36000, 7200, .6, { speed: 2 }); c = await sameTimes(p, 'and still'); eq(c['Time left'], 'about 2 h 0 min', 'both'); await p.see('Print speed 200%');
  // what differs in every print is no reason for that
  await timed(p, 36000, 14400, .3); c = await sameTimes(p, 'an ordinary one'); eq(c['Time left'], '6 h 0 min', 'by the slicer'); await timed(p, 1800, 900, .1); c = await sameTimes(p, 'a short one'); eq(c['Time left'], '15 min', 'some minutes are nothing');
});
await test('time: the speed before a pause is known, whatever page was shown then', TIMES, async (p) => {
  await p.see('Printing'); await still(p); await p.js(`dockside.set({view:'files'});0`); await told(p, `s.p.print_stats.job_count=77`); await timed(p, 7200, 2400, .3, { speed: 1.5 }); await timed(p, 7200, 2400, .3, { speed: 1, state: 'paused' });
  await p.js(`dockside.set({view:'home'});0`); await p.tap('Print time details'); await p.see('Print speed 150%'); eq((await cells(p))['Time left'], 'about 56 min', 'with it'); eq((await p.text()).includes('opened during the pause'), false, 'it was on all the time');
});
await test('time: the details end with their print, and the next one has its own', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await runsL(p); await p.js(`sim.script('M220 S150');0`); await sleep(500); await p.tap('Print time details'); await p.see('Print speed 150%'); await sleep(300); const n = await p.js('ran.length');
  await p.js(`sim.finish('complete');0`); await p.see('Finished'); eq([await p.js('!!dockside.ui.sheet'), (await p.text()).includes('How the time left')], [false, false], 'closed with the print'); eq((await p.text()).includes('Total time'), true, 'Home has the total'); eq(await p.js(`!!document.querySelector('.opener')`), false, 'nothing is left to estimate');
  await p.js(`sim.script('M220 S100');0`); await p.sim('print'); await p.see('Printing'); await sleep(500); eq(await p.js('!!dockside.ui.sheet'), false, 'it doesn’t come up by itself'); await p.tap('Print time details'); await p.see('How the time left is estimated'); eq([(await p.text()).includes('150%'), await p.js('sim.o.gcode_move.speed_factor')], [false, 1], 'the speed of the print before is not for this one');
  eq((await p.js('ran.slice(' + n + ')')).filter((l) => !/^M220|^SDCARD|^PRINT|^M86|^SET_|^_/.test(l)), [], 'looking at the time sends nothing');
});
await test('time: by keyboard, for a screen reader, and STOP stays in reach', TIMES, async (p) => {
  await p.see('Printing'); const mine = (await p.ax()).filter((n) => n.name === 'Print time details'); eq([mine.length, mine[0]?.role], [1, 'button'], 'a button with a name'); await p.focus('.opener'); await p.key('Enter'); await p.see('How the time left is estimated'); await sleep(300);
  eq((await p.ax()).some((n) => n.role === 'dialog' && n.name === 'Print time'), true, 'a dialog with a name'); await p.key('Escape'); await p.gone('How the time left'); await sleep(200); eq(await p.at(), 'Print time details', 'the focus is back');
  // a tap anywhere beside the percentage, as well as on the arrow
  for (const at of ['.pct', '.prog dl', '.opener .ico']) { const b = await p.js(`(()=>{const r=document.querySelector('${at}').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); await p.touch(...b); await p.see('How the time left is estimated'); await sleep(300); await p.tap('Close'); await p.gone('How the time left'); await sleep(200); }
  await p.tap('Print time details'); await p.see('How the time left is estimated'); await sleep(400); await p.tap('STOP'); await p.see('AGAIN'); eq(await p.js('sim.o.webhooks.state'), 'ready', 'one tap is not enough'); await p.tap('AGAIN'); await till(p, `sim.o.webhooks.state==='shutdown'`);
});
await test('time: a print of a computer has no estimate, so no details', 'speed=4&scene=hostprint', async (p) => {
  await p.js(`sim.o.indx_toolchanger.host_print=true;sim.o.indx_toolchanger.print_active=true;sim.publish();0`); await sleep(500); eq([await p.js(`!!document.querySelector('.opener')`), (await p.text()).includes('Time left')], [false, false], 'none');
});
await test('time: on a phone', `${TIMES}&page&narrow`, async (p) => {
  await p.see('Printing'); await p.size(390, 844, true); await still(p); await timed(p, 72000, 24000, .3, { speed: 1.5, skip: 1 }); await fine(p, 'time-home'); await p.tap('Print time details'); await p.see('How the time left is estimated'); await sleep(400); await sameTimes(p, 'phone'); await fine(p, 'time-phone'); await p.ready('STOP');
  await p.size(844, 390, true); await sleep(400); await p.ready('Close'); await p.ready('STOP'); await p.tap('Close'); await p.gone('How the time left'); await p.size(1280, 720, false);
});
// (a clock that runs: after every step of the simulated printer it is noted what that says of the time, so that nothing in between is missed)
const CLOCK = `(()=>{window.clock=[];window.ahead=0;const tick=sim.tick.bind(sim);sim.tick=(dt)=>{tick(dt);const s=sim.o.print_stats;ahead=Math.max(ahead,s.print_duration-s.total_duration);clock.push([s.total_duration,s.print_duration,sim.o.virtual_sdcard.progress*12250])};0})()`;
const passes = async (p, ms) => { await p.js('clock.length=0'); await sleep(ms); return p.js(`(()=>{const a=clock[0],b=clock.at(-1);return b.map((x,i)=>Math.round((x-a[i])*100)/100)})()`); };   // [elapsed, active, seconds of the file]
for (const port of ['', '&port=next']) await test(`time: elapsed and active go by one clock${port && ', also on the newest printer'}`, `speed=8${port}`, async (p) => {
  const check = async (what, on, factor) => { const [a, b, c] = await passes(p, 1200); if (!(a > 10)) throw new Error(`${what}: elapsed stands still, ${a} s`); if (Math.abs(b - on * a) > .05 || Math.abs(c - factor * a) > .05) throw new Error(`${what}: ${a} s elapsed, ${b} s active, ${c} s of the file`); };
  await p.see('Ready'); await p.js(CLOCK); await p.js(`void sim.script('SDCARD_PRINT_FILE FILENAME="fan_duct_asa_tpu.gcode"')`); await p.see('Preparing to print'); await p.tap('Print time details'); await p.see('How the time left is estimated'); eq((await cells(p))['Active printing'], 'Not yet', 'nothing is printed yet'); await check('heating', 0, 0);
  await till(p, 'sim.o.print_stats.print_duration>0', 20000); await check('printing', 1, 1); await p.js(`void sim.script('M220 S200')`); await sleep(300); await check('twice the speed', 1, 2);
  await p.js(`void sim.script('PAUSE')`); await till(p, `sim.o.print_stats.state==='paused'&&sim.o.pause_resume.is_paused`); await check('a pause', 0, 0); eq((await cells(p))['Estimated finish'], 'Paused', 'the page says so');
  await p.js(`void sim.script('RESUME')`); await till(p, `sim.o.print_stats.state==='printing'&&sim.o.gcode_move.speed_factor===2`); await check('after the pause', 1, 2);
  const min = (t) => { const m = /(?:(\d+) h )?(\d+) min/.exec(t); return (+m[1] || 0) * 60 + +m[2]; }, c = await cells(p); if (min(c.Elapsed) < min(c['Active printing'])) throw new Error(`the page: ${c.Elapsed} elapsed, ${c['Active printing']} active`);
  // to its end, and what is written down of it
  for (let i = 0; i < 4; i++) { await p.sim('skip'); await sleep(250); } await p.see('Finished'); const is = await p.js(`(()=>{const s=sim.o.print_stats,j=sim.jobs[0];return[s.total_duration,s.print_duration,j.total_duration,j.print_duration,Math.round(j.end_time-j.start_time),j.status]})()`), [all, on] = is;
  eq(is, [all, on, all, on, Math.round(all), 'completed'], 'the record has the same times'); eq([await p.js('ahead<=0'), all > on, on > 0], [true, true, true], 'active was never ahead of elapsed');
  await sleep(800); eq(await p.js('[sim.o.print_stats.total_duration,sim.o.print_stats.print_duration]'), [all, on], 'the clock stops with the print');
  const home = await p.js(`document.querySelector('.prog dl dd').innerText`); await p.tap('Files'); await p.tap('History'); await p.see('Finished'); eq(await p.js(`document.querySelector('.job .end').nextElementSibling.innerText`), home, 'History and Home have the same time');
});
await test('plate: the card on a phone, words above the button', 'speed=2&scene=print&page&narrow', async (p) => {
  await p.see('Printing'); await p.js(`sim.finish('complete');sim.publish()`); await p.see('Finished'); await p.ready('Plate is clear');
  for (const [w, h] of [[390, 844], [844, 390]]) { await p.size(w, h); await p.js(`document.querySelector('.plate').scrollIntoView({block:'center',behavior:'instant'})`); await fine(p, `plate-${w}`); await reads(p, 'Remove the print from the plate', 'Most prints release more easily once the plate cools.', 'Plate is clear'); }
  await p.tap('Plate is clear'); await till(p, `!document.querySelector('.plate .btn')`);
});
await test('print: a canceled print says how far it got', 'speed=2&scene=print', async (p) => {
  const says = () => p.js(`[document.querySelector('.pct').innerText.replace(/\\s/g,''),document.querySelector('.bar i').style.width]`);
  await p.see('Printing'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js('dockside.acts.yes();0'); await p.see('Canceled', 9000); eq(await p.js('sim.o.virtual_sdcard.progress'), 0, 'the printer has forgotten it'); const [pct, bar] = await says(); eq([/^4\d%$/.test(pct), parseFloat(bar) > 40], [true, true], `how far: ${pct} ${bar}`); await p.look('canceled');
  // a screen that did not see that print says nothing of it, and not that it was at 0%
  await p.js(`sim.o.print_stats.job_count=(sim.o.print_stats.job_count||0)+1;sim.publish()`); await sleep(500); eq(await says(), ['', '0%'], 'not known'); await p.see('Layer');
});

// --- an order of backup spools (281)
// (at the printer, too: the screen reads the spools again when a file is opened)
const lefts = (p, o, more = {}) => p.js(`(()=>{for(const [n,g] of Object.entries(${JSON.stringify(o)})){const x={...dockside.s.spools[n],left:g,...${JSON.stringify(more)}};sim.keepSpool(+n,x);dockside.s.spools[n]=x}dockside.set({})})()`), joinL = (p) => p.js('dockside.ui.map?.join');
const picker = async (p, g = 0) => { await p.js(`dockside.acts.maptool('${g}')`); await p.see(/If T\d runs out/); await sleep(250); }, after = async (p, n, t) => { await till(p, `!!document.querySelector('[data-act="mapjoin"][data-arg="${n},${t}"]')`); await p.js(`document.querySelector('[data-act="mapjoin"][data-arg="${n},${t}"]').scrollIntoView({block:'center'})`); await sleep(100); const b = await p.js(`(()=>{const r=document.querySelector('[data-act="mapjoin"][data-arg="${n},${t}"]').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); await p.touch(...b); await sleep(250); };
const offered = (p, n) => p.js(`[...document.querySelectorAll('[data-act="mapjoin"]')].map(b=>b.dataset.arg.split(',').map(Number)).filter(([a,b])=>a===${n}&&b>=0).map(([,b])=>b)`);
const ORDER = async (p, left = { 0: 6, 2: 2, 1: 5 }) => { await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await lefts(p, left); await picker(p); await after(p, 0, 2); await after(p, 2, 1); };
await test('order: a print that fits only with two backups, and two runouts one after the other', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await lefts(p, { 0: 6, 2: 2, 1: 5 }); await picker(p); eq(await offered(p, 2), [], 'no second row before there is a first backup');
  await after(p, 0, 2); await p.see('Needs 9.2 g, but T0 and T2 have 8 g together. That’s 1.2 g too little.'); await p.see('Then, if T2 runs out'); eq([await offered(p, 2), await joinL(p)], [[1], { 0: 2 }], 'the one that is left'); await p.look('order-short'); await p.tap('Done'); await p.see('T0 has too little filament'); await p.find('Print anyway'); await p.tap('Start later'); await p.see('T0 and its backup have 8 g left and need 9.2 g'); await p.tap('Back');
  await picker(p); await after(p, 2, 1); await p.see('T0, T2 and T1 have 13 g together. The print should finish on T1.'); eq(await joinL(p), { 0: 2, 2: 1 }, 'in this order'); await p.look('order-two'); await p.tap('Done'); await p.see('then T2, T1, 7 g'); await p.gone('too little'); await p.see('Ready to print'); await p.look('order-file');
  await p.tap('Start print'); await p.see('Printing', 60000); eq([await ran(p, '/M864 J/'), await p.js('sim.o.indx_tool_mapping.joins')], [['M864 J A0 B2', 'M864 J A2 B1'], [[0, 2], [2, 1]]], 'sent'); eq(await p.js('dockside.s.errors.length'), 0, 'nothing to say');
  await p.js(`dockside.acts.tool(0)`); await p.see('Switch to T2, then T1'); await p.look('order-tool'); await p.tap('Close'); await p.see('Backup T0'); await p.see('Backup T2');
  await p.sim('runout'); await p.see('T2 goes on for T0'); await till(p, `sim.job.used[0]===2&&!sim.o.pause_resume.is_paused`); await p.gone('Backup T0'); await p.see('Backup T2'); await p.js(`dockside.acts.tool(2)`); await p.see('Switch to T1'); eq((await p.text()).includes('then T'), false, 'one is left'); await p.tap('Close');
  await p.sim('runout'); await p.see('T1 goes on for T2'); await till(p, `sim.job.used[0]===1&&!sim.o.pause_resume.is_paused`); await p.gone('Backup T'); eq(await p.js('[sim.o.indx_tool_mapping.join_count,sim.o.print_stats.state]'), [2, 'printing'], 'both took over'); await p.js(`dockside.acts.tool(1)`); await p.see('Prompt for filament'); await p.tap('Close');
  // nobody is left: the filament change
  await p.sim('runout'); await till(p, 'sim.o.pause_resume.is_paused'); eq(await p.js('sim.o.indx_tool_mapping.join_count'), 2, 'no third one');
});
await test('order: the second one can’t take over, before the start and in the print', 'speed=4', async (p) => {
  await ear(p); await ORDER(p); await p.tap('Done'); await p.see('then T2, T1, 7 g');
  // another filament in it, and then it is empty: the order ends before it, and nobody is put in its place
  for (const [js, back, why] of [[`sim.o.filaments.loaded[1]='PETG'`, `sim.o.filaments.loaded[1]='PLA'`, 'PETG loaded'], [`sim.o.indx_filament_sensors.filament_detected[1]=false`, `sim.o.indx_filament_sensors.filament_detected[1]=true`, 'no filament at its inlet'], [`sim.o.indx_filament_sensors.enabled=Array.from({length:8},(_,i)=>i!==2)`, `sim.o.indx_filament_sensors.enabled=Array(8).fill(true)`, 'T2 has no working filament sensor']]) {
    await p.js(`${js};sim.publish()`); await p.see(why.startsWith('T2') ? why : `T1: ${why}`); await p.see('then T2, 2 g'); await p.see('T0 has too little filament'); eq(await joinL(p), { 0: 2 }, why); if (why === 'PETG loaded') await p.look('order-broken'); await picker(p); eq([(await p.text()).includes('Choose another'), await offered(p, 2)], [false, []], 'no other one is left, so none is asked for'); await p.js(`${back};sim.publish()`); await sleep(400); eq(await joinL(p), { 0: 2 }, 'it doesn’t come back by itself'); await after(p, 2, 1); await p.gone('Choose another'); await p.tap('Done'); await p.see('then T2, T1, 7 g');
  }
  // in the moment of the start, before the screen has heard of it
  await p.js(`window.pub=sim.publish;sim.publish=()=>{};sim.o.filaments.loaded[1]='PETG';ran.length=0`); await p.tap('Start print'); await p.see('The print settings changed'); await p.see('T1: PETG loaded'); eq([await ran(p, '/M864 J|SDCARD/'), await p.js('sim.o.print_stats.state')], [[], 'standby'], 'nothing is sent');
  await p.js(`sim.publish=pub;sim.publish();sim.o.filaments.loaded[1]='PLA';sim.publish()`); await sleep(400); await picker(p); await after(p, 2, 1); await p.tap('Done'); await p.see('then T2, T1, 7 g'); await p.tap('Start print'); await p.see('Printing', 60000);
  // in the print: said at the tool, for as long as it is so, and the printer goes to the filament change then
  await p.sim('runout'); await till(p, `sim.job.used[0]===2&&!sim.o.pause_resume.is_paused`); await p.js(`sim.o.indx_nozzles={...sim.o.indx_nozzles,nozzles:sim.o.indx_nozzles.nozzles.map((x,i)=>i===1?{...x,diameter:.6}:x)};sim.publish()`); await p.js(`dockside.acts.tool(2)`); await p.see('T1 can’t take over: 0.6 mm nozzle'); await p.look('order-second-fails'); await p.tap('Close');
  await p.sim('runout'); await till(p, 'sim.o.pause_resume.is_paused'); await sleep(500); eq(await p.js('[sim.o.indx_tool_mapping.join_count,sim.job.used[0]]'), [1, 2], 'T1 did not go on'); await p.look('order-declined');
});
await test('order: a tool in the middle that gets work of its own', 'speed=4', async (p) => {
  await ear(p); await openFile(p, 'cable_clip_petg.gcode', 'Tool mismatches'); await p.js(`sim.o.filaments.loaded[3]='PLA';sim.o.filaments.loaded[5]='PLA';for(const n of [3,5])sim.o.indx_nozzles.nozzles[n]={...sim.o.indx_nozzles.nozzles[0]};sim.publish()`); await sleep(400);
  const uses = await p.js(`dockside.s.files.find(f=>f.path==='cable_clip_petg.gcode').meta.uses.map(u=>[u.tool,u.type])`), pla = uses.find((u) => u[1] === 'PLA')[0], other = uses.find((u) => u[1] !== 'PLA')[0];
  await p.js(`dockside.acts.maptool('${pla}')`); await sleep(200); const root = await p.js(`dockside.ui.map?.to[${pla}]??${pla}`), chain = [0, 1, 2, 3, 5].filter((n) => n !== root && n !== other).slice(0, 3);
  await after(p, root, chain[0]); await after(p, chain[0], chain[1]); await after(p, chain[1], chain[2]); eq(await joinL(p), { [root]: chain[0], [chain[0]]: chain[1], [chain[1]]: chain[2] }, 'three of them'); await p.tap('Done');
  // the file prints with the one in the middle: the order ends before it, and it is said why
  await p.js(`dockside.acts.maptool('${other}');dockside.acts.mapto('${other},${chain[1]}')`); await sleep(300); await p.tap('Done'); eq(await joinL(p), { [root]: chain[0] }, 'cut there'); await p.see(`T${chain[1]}: already assigned`); await p.see(`then T${chain[0]}`); await p.look('order-reassigned');
  // (and it stays said when the other tool gets another one again)
  await p.js(`dockside.acts.maptool('${other}');dockside.acts.mapto('${other},4')`); await sleep(200); await p.tap('Done'); await p.see(`T${chain[1]}: already assigned`);
  // with it back, no order comes back by itself, and it can be chosen again
  await p.js(`dockside.acts.maptool('${other}');dockside.acts.mapto('${other},${other}')`); await sleep(300); await p.tap('Done'); eq(await joinL(p), { [root]: chain[0] }, 'still'); await picker(p, pla); await after(p, chain[0], chain[1]); eq(await joinL(p), { [root]: chain[0], [chain[0]]: chain[1] }, 'chosen again');
});
await test('order: it can be changed, has no loops, and no tool is in it twice', 'speed=4', async (p) => {
  await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await p.js(`sim.o.filaments.loaded[3]='PLA';sim.o.indx_nozzles.nozzles[3]={...sim.o.indx_nozzles.nozzles[0]};sim.publish()`); await sleep(400); await picker(p);
  await after(p, 0, 1); await after(p, 1, 2); await after(p, 2, 3); eq(await joinL(p), { 0: 1, 1: 2, 2: 3 }, 'three'); eq([await offered(p, 0), await offered(p, 1), await offered(p, 2), await offered(p, 3)], [[1, 2, 3], [2, 3], [3], []], 'each row has what is not before it'); await p.look('order-three');
  await after(p, 0, 3); eq(await joinL(p), { 0: 3, 3: 2, 2: 1 }, 'the last one first: the two change places'); await after(p, 3, -1); eq(await joinL(p), { 0: 3 }, 'nobody after it'); await after(p, 3, 1); await after(p, 0, -1); eq(await joinL(p), {}, 'Prompt me ends all of it'); await p.gone('Then, if');
  // a press that comes late, for a place that is not there any more
  await p.js(`dockside.acts.mapjoin('1,2')`); eq(await joinL(p), {}, 'nothing'); await p.js(`dockside.acts.mapjoin('0,2');dockside.acts.mapjoin('2,0')`); eq(await joinL(p), { 0: 2 }, 'not back to the first one');
});
await test('order: each roll counts once, and an amount that nobody knows is said', 'speed=4', async (p) => {
  await ORDER(p, { 0: 6, 2: null, 1: 5 }); await p.see('Needs 9.2 g. How much is left on T2 isn’t known.'); await p.tap('Done'); await p.see('then T2, T1'); eq(/then T2, T1, /.test(await p.text()), false, 'no sum'); await p.gone('too little');
  await lefts(p, { 2: 3 }); await sleep(150); await picker(p); await p.see('The print should finish on T1'); await lefts(p, { 2: 4 }); await p.see('The print should finish on T2'); await lefts(p, { 0: 40 }); await p.see('T0 has enough by itself');
  // one roll that is noted in two tools is there once
  await lefts(p, { 0: 6, 1: 6 }, { db: { filament: 'fdb-pla-1', spool: 'sp-1' } }); await p.see('T1: same spool as T0'); eq([await joinL(p), await offered(p, 0), await offered(p, 2)], [{ 0: 2 }, [2], []], 'not a backup for itself'); await p.look('order-same-roll'); await p.tap('Done'); await p.see('T1: same spool as T0');
});
// (spools of Filament DB: what it says of them, and in which tool they are)
const DBROLL = { type: 'PLA', vendor: 'Prusament', name: 'Prusament PLA Galaxy Black', color: '#2f3137', db: { filament: 'fdb-pla-1', spool: 'sp-1' } }, dbIn = (p, ns, g) => p.js(`(()=>{for(const f of sim.fdb.items)for(const r of f.spools)if(r.id==='sp-1')r.left_g=${g};for(const n of ${JSON.stringify(ns)}){const x={...${JSON.stringify(DBROLL)},left:${g}};sim.keepSpool(n,x);dockside.s.spools[n]=x}sim.notify('notify_agent_event',{agent:'filament_db',event:'inventory',data:{filaments:1}});dockside.set({})})()`);
const plas = (p, l) => p.js(`(()=>{const nz=sim.o.indx_nozzles.nozzles.slice(),lo=sim.o.filaments.loaded.slice();for(const n of ${JSON.stringify(l)}){lo[n]='PLA';nz[n]={...nz[1]};sim.o.indx_filament_sensors.filament_detected[n]=true}sim.o.filaments.loaded=lo;sim.o.indx_nozzles={...sim.o.indx_nozzles,nozzles:nz};sim.publish()})()`);
await test('order: one roll in the orders of two tools, and in two tools of the file', 'speed=4&fdb=on', async (p) => {
  await plas(p, [3, 5]); await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await sleep(600); await lefts(p, { 1: 5, 2: 1 }); await dbIn(p, [3, 5], 15); await sleep(900); await p.see('too little filament');
  await picker(p, 1); await after(p, 1, 3); await p.see('T1 and T3 have 20 g together. The print should finish on T3.'); await p.tap('Done'); await picker(p, 2); eq((await offered(p, 2)).includes(5), false, 'the roll is taken by T1'); await p.js(`dockside.acts.mapjoin('2,5')`); await p.see('T5: same spool as T3'); eq(await joinL(p), { 1: 3 }, 'one order has it'); await p.tap('Done'); await p.see('T2 has too little filament'); await p.find('Print anyway'); await p.look('order-roll-twice');
  // ... and in the two tools of the file themselves: what is on it has to do for both
  await p.tap('Reset to sliced settings'); await dbIn(p, [1, 2], 20); await p.see('T1, T2 have too little filament', 9000); await p.tap('Start later'); await p.see('T1 and T2 need 24.6 g from the same spool, and it has 20 g left'); eq((await p.text()).split('from the same spool').length, 2, 'said once'); await p.look('order-roll-shared'); await p.tap('Back'); await dbIn(p, [1, 2], 25); await p.gone('too little', 9000);
});
await test('order: an amount that Filament DB doesn’t have, or has from before', 'speed=4&fdb=on', async (p) => {
  await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await sleep(600); await dbIn(p, [2], 40); await sleep(900); await picker(p); await after(p, 0, 2); await p.see('T0 and T2 have 46 g together. The print should finish on T2.'); const tag = () => p.js(`document.querySelector('[data-act="start"]').dataset.tag`), was = await tag();
  // the roll is taken out of it: nobody knows then, and that is no number
  await p.js(`(()=>{for(const f of sim.fdb.items)f.spools=f.spools.filter(r=>r.id!=='sp-1');sim.notify('notify_agent_event',{agent:'filament_db',event:'inventory',data:{filaments:1}})})()`); await p.see('Needs 9.2 g. How much is left on T2 isn’t known.', 9000); eq((await p.text()).includes('g too little'), false, 'no number'); await p.look('order-gone'); await p.tap('Done'); await p.see('T0 has too little filament'); eq(await tag() !== was, true, 'a hold of before doesn’t count'); await p.tap('Start later'); await p.see('T0 has 6 g left and needs 9.2 g, and how much is left on T2 isn’t known'); await p.tap('Back');
});
await test('order: amounts from before are said to be that, and none is short by nothing', 'speed=4&fdb=on', async (p) => {
  await openFile(p, 'runout_test.gcode', 'T0 has too little filament'); await sleep(600); await dbIn(p, [2], 40); await sleep(900); await picker(p); await after(p, 0, 2); await p.see('The print should finish on T2'); await still(p); await told(p, `s.fdb={...s.fdb,stale:true}`); await p.see('Filament DB isn’t answering, so these amounts can be out of date.'); await p.look('order-old-dialog'); await p.tap('Done'); await p.see('then T2, 40 g when last read'); await p.look('order-old'); await p.tap('Start later'); await p.see('T2: filament amount not up to date'); await p.tap('Back');
  const less = (need, left) => p.js(`import('./screens/files.js').then(({enough})=>enough({t:{n:0},chain:[2],need:${need},shared:null,stock:{have:${left},ends:null,unknown:null,gone:null}}))`); eq((await less(13.03, 13)).includes('That’s 0.1 g too little.'), true, 'rounded up'); eq((await less(13.1, 13)).includes('That’s 0.1 g too little.'), true, 'and not further');
});
await test('order: what the page of the print says of a tool in the middle', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.js(`sim.script('M864 J A1 B2\\nM864 J A2 B0');0`); await p.see('Backup T2'); const sheet = async (n) => { await p.js(`dockside.acts.tool(${n})`); await sleep(250); const x = await p.js(`document.querySelector('.dlg').innerText.replace(/\\s+/g,' ')`); await p.tap('Close'); return x; }, has = async (n, t, what) => { const x = await sheet(n); if (!x.includes(t)) throw new Error(`${what}: ${t} is not in: ${x}`); }, nz = (n, o) => p.js(`sim.o.indx_nozzles={...sim.o.indx_nozzles,nozzles:sim.o.indx_nozzles.nozzles.map((x,i)=>i===${n}?{...x,...${JSON.stringify(o)}}:x)};sim.publish()`);
  await has(1, 'Switch to T2, then T0', 'as it was set'); await has(0, 'Backup for T2 Ready', 'the last one');
  // another material, or none: the printer doesn't look at that, and switches.  And it is no fault of the one behind it
  await p.js(`sim.o.filaments.loaded[2]='PETG';sim.publish()`); await sleep(300); await has(1, 'Switch to T2, then T0. Check T2: PETG loaded', 'another material'); await has(2, 'Backup for T1 Check it: PETG loaded', 'its own'); await has(0, 'Backup for T2 Ready', 'T0 has the right one'); { const x = await sheet(2); eq([x.includes('Switch to T0'), x.includes('Check T0')], [true, false], 'T0 is held against what the print needs, and not against T2'); } await p.js(`dockside.acts.tool(1)`); await p.look('order-check'); await p.tap('Close');
  await p.js(`sim.o.filaments.loaded[2]='PLA';sim.o.indx_filament_sensors.filament_detected[2]=false;sim.publish()`); await sleep(300); await has(1, 'Switch to T2, then T0. Check T2: no filament at its inlet', 'empty'); await p.js(`sim.o.indx_filament_sensors.filament_detected[2]=true;sim.publish()`);
  // another nozzle: the printer stops there, and the one behind it has no turn
  const d = await p.js('sim.o.indx_nozzles.nozzles[2].diameter'); await nz(2, { diameter: .8 }); await sleep(300); await has(1, 'T2 can’t take over: 0.8 mm nozzle', 'refused'); await has(0, 'Backup for T2 Not reached: T2 can’t take over', 'behind it'); await p.look('order-not-reached'); await nz(2, { diameter: d }); await nz(0, { diameter: .8 }); await sleep(300); await has(1, 'Switch to T2. T0 can’t take over after that: 0.8 mm nozzle', 'the second one'); await nz(0, { diameter: d });
  // and the printer does as it says: with nothing in T2 it goes on to T0
  await p.js(`sim.o.indx_filament_sensors.filament_detected[2]=false;sim.publish()`); await p.sim('runout'); await till(p, 'sim.o.indx_tool_mapping.join_count===2&&!sim.o.pause_resume.is_paused', 20000); eq(await p.js('sim.o.indx_toolchanger.tool'), 0, 'T0 prints');
});
await test('order: a long one is not cut off', 'speed=4', async (p) => {
  await plas(p, [0, 1, 2, 3, 4, 5, 6, 7]); await openFile(p, 'runout_test.gcode', 'runout_test'); await sleep(500); await picker(p); await p.js(`for(let i=0;i<7;i++)dockside.acts.mapjoin(i+','+(i+1))`); await p.tap('Done'); await p.see('then T1, T2, T3, T4, T5, T6, T7'); await p.js(`sim.o.indx_nozzles={...sim.o.indx_nozzles,stale_offsets:sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===7)};sim.publish()`); await p.see('T7, check offsets');
  eq(await p.js(`[...document.querySelectorAll('.mrow em small')].filter(e=>{const r=e.getBoundingClientRect(),b=e.closest('.mrow').getBoundingClientRect();return r.right>b.right||e.scrollWidth>e.clientWidth+1}).length`), 0, 'all of it is inside'); await p.look('order-seven'); await p.tap('Start print'); await p.see(/Preparing|Printing/, 60000); await till(p, 'sim.o.indx_tool_mapping.joins.length===7');
});
await test('order: a print that starts later keeps all of it', 'speed=4', async (p) => {
  await ear(p); await ORDER(p); await p.tap('Done'); await p.see('then T2, T1, 7 g'); await p.tap('Start later'); await p.see('Clear the plate'); eq(await p.js(`document.querySelector('.dlg .brief .nums').getAttribute('aria-label')`), 'Tool 0 in the file, T0 in the printer, backup T2, then T1', 'in short'); await p.look('order-later'); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(400);
  eq([await p.js('sim.kept.joins'), await p.js('Object.keys(dockside.s.plate.due.has||{}).map(Number)')], [[[0, 2], [2, 1]], [0, 1, 2]], 'kept, and what was seen in each of them'); await p.js('dockside.acts.sheet("pending")'); await p.see('Backup T2, PLA Vanilla White'); await p.see('Then T1, PLA Lipstick Red'); await p.look('order-pending'); await p.tap('Back');
  // another filament in the last one: said at once, and shortly before it is canceled
  await p.js(`sim.o.filaments.loaded[1]='PETG';sim.publish()`); await p.see('scheduled, but T1 '); await p.js(`sim.o.filaments.loaded[1]='PLA';sim.publish()`); await p.gone('scheduled, but');
  await itsTime(p); await p.see('Preparing'); await sleep(3000); eq([await p.js('sim.o.indx_tool_mapping.joins'), await p.js('dockside.s.errors.length')], [[[0, 2], [2, 1]], 0], 'it prints with them');
});
await test('order: a printer that keeps no assignments, and one that doesn’t switch by itself', 'speed=4&keep=0', async (p) => {
  await ear(p); await ORDER(p); await p.tap('Done'); await p.see('then T2, T1, 7 g'); await p.see('Original tool assignments only'); await p.look('order-older'); await p.tap('Start print'); await p.see('Printing', 60000); eq(await p.js('sim.o.indx_tool_mapping.joins'), [[0, 2], [2, 1]], 'at once it can');
  await p.js(`sim.runoutGcode='M600';dockside.s.runout='M600';dockside.set({})`); await p.gone('Backup T'); await p.js(`dockside.acts.tool(0)`); await p.see('Prompt for filament');
});
await test('order: offsets and nozzles of every tool in it are said', 'speed=4', async (p) => {
  await ORDER(p); await p.js(`sim.o.indx_nozzles={...sim.o.indx_nozzles,nozzles:sim.o.indx_nozzles.nozzles.map((x,i)=>i===1?{...x,high_flow:false}:i===0?{...x,high_flow:true}:x)};sim.publish()`); await p.see('The nozzle in T1 isn’t high-flow'); await p.tap('Done'); await p.see('then T2, T1, check nozzle');
  await p.js(`sim.o.indx_nozzles={...sim.o.indx_nozzles,stale_offsets:sim.o.indx_nozzles.stale_offsets.map((x,i)=>i===1)};sim.publish()`); await p.see('then T2, T1, check offsets'); await picker(p); await p.see('The offsets for T1 aren’t measured'); await p.look('order-offsets'); await p.tap('Done');
});
await test('order: the simulated printer joins as the real one', 'speed=4', async (p) => {
  const join = (l) => p.js(`(async()=>{await sim.M864({R:''});const out=[];for(const [A,B] of ${JSON.stringify(l)})try{await sim.M864({A:String(A),B:String(B)})}catch(e){out.push(e.message)}return [sim.o.indx_tool_mapping.joins,out.length]})()`);
  eq(await join([[0, 2], [2, 1]]), [[[0, 2], [2, 1]], 0], 'one after the other'); eq(await join([[2, 1], [0, 2]]), [[[2, 1], [0, 2]], 0], 'the second one first'); eq(await join([[0, 2], [0, 1]]), [[[0, 2], [2, 1]], 0], 'to the end of the order'); eq(await join([[0, 2], [2, 0]]), [[[0, 2]], 1], 'no loop'); eq(await join([[0, 2], [1, 2]]), [[[0, 2]], 1], 'for one only'); eq(await join([[0, 0], [0, 9]]), [[], 2], 'no such tool'); eq((await join([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]))[0].length, 7, 'all of them');
});
await test('order: on a phone', 'speed=4&page&narrow', async (p) => {
  await p.size(390, 844, true); await ORDER(p); await p.see('The print should finish on T1'); await fine(p, 'order-phone'); await p.tap('Done'); await p.see('then T2, T1, 7 g'); await fine(p, 'order-phone-file'); await p.size(1280, 720, false);
});
// --- 303, 306, 312: a hand, heat and fans go by what the printer says at that moment, on every page and in every kept message ---
const HAND303 = /pull it straight out|middle of the bed|hold Printhead is out/, stuck303 = async (p) => { await runsL(p); await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out', 9000); await p.see('pull it straight out'); await p.js('ran.length=0'); }, on303 = (p, on = true) => p.js(`sim.xy(${on});sim.publish()`);
await test('303: the motors come on while a hand is asked for: no word of a hand stays, and they can be turned off from there', LATE, async (p) => {
  await stuck303(p); const a = await due$(p); await on303(p); await p.see('The X and Y motors are on. Don’t push the printhead'); eq(HAND303.test(await p.text()), false, 'gone before anything is tapped'); await dead(p, 'Printhead is out'); await p.find('Cancel print'); await p.find('Later'); await p.find('STOP'); await p.look('change-motors-on');
  await p.js(`dockside.acts.tryagain(${a.number});0`); await sleep(500); eq(await ran(p, '/INDX/'), [], 'and nothing is sent');
  await p.tap('Turn motors off'); await p.ready('Printhead is out', 5000); await p.see('couldn’t be moved by hand. They’re off now'); eq([await ran(p, '/INDX|M84|STEPPER/'), (await due$(p)).number, await p.js('sim.o.indx_toolchanger.head_in_dock'), await p.js('dockside.s.errors.length'), await p.js('sim.o.toolhead.homed_axes')], [[`INDX_DOCK_ASIDE DOCK=${a.dock}`], a.number, a.dock, 0, 'z'], 'the same question, the dock still noted, nothing moved');
  await sleep(550); await p.tap('Printhead is out'); await p.see('Printing'); eq(await ran(p, '/INDX_RETRY/'), [`INDX_RETRY_CHANGE CHANGE=${a.number}`], 'then');
});
for (const port of ['next', 'needs']) await test(`303: the motors go off by themselves just before they are turned off: nothing homes, and nothing heats (${port})`, LATE.replace('next', port), async (p) => {
  const asks = port === 'needs'; await stuck303(p); const a = await due$(p); await on303(p); await p.ready('Turn motors off'); await p.js(`(()=>{const c=sim.call;sim.call=(m,q,k)=>{if(m==='printer.gcode.script'&&/ASIDE|ASK=1/.test(q.script)){sim.xy(false);sim.publish()}return c.call(sim,m,q,k)}})()`);
  await p.tap('Turn motors off'); await till(p, asks ? `sim.o.indx_toolchanger.change_due.number>${a.number}` : 'sim.o.indx_toolchanger.head_in_dock===null'); await sleep(1500);
  eq([await ran(p, '/INDX|G28|M109|M104/'), await state$(p), await p.js('[sim.o.toolhead.homed_axes,sim.o.extruder.target,sim.o.indx_toolchanger.busy]'), await p.js(asks ? 'sim.o.indx_toolchanger.head_in_dock' : 'sim.db.plate?.dock')], [[asks ? `INDX_RETRY_CHANGE CHANGE=${a.number} ASK=1` : `INDX_DOCK_ASIDE DOCK=${a.dock}`], ['paused', true], ['z', 0, false], a.dock], 'nothing moved, and the dock is still in the record'); await p.ready('Printhead is out');
  await p.tap('Cancel print'); await p.see('Cancel this print?'); await sleep(550); await p.tap('Cancel print'); await p.see(new RegExp(`Move the printhead away from dock\\s${a.dock}`), 9000);
});
await test('303: readings that contradict each other, are missing or old take the hand back', LATE, async (p) => {
  await stuck303(p); await p.js(`(()=>{const a=sim.answer.bind(sim);window.fix=null;window.mute=false;sim.answer=async(m,q)=>{if(mute&&m==='printer.objects.query')return new Promise(()=>{});const r=await a(m,q);if(!fix||m!=='printer.objects.query'||!q?.objects?.motion_report||!r?.status)return r;const x=JSON.parse(JSON.stringify(r));fix(x.status);return x}})()`);
  for (const [fix, says] of [[`x.stepper_enable={steppers:{stepper_x:true,stepper_y:true}}`, 'The X and Y motors are on'], [`x.stepper_enable={}`, 'Couldn’t read whether the X and Y motors are off'], [`x.indx_toolchanger.change_due={...x.indx_toolchanger.change_due,number:999}`, 'Keep your hands out'], [`x.idle_timeout={state:'Printing'}`, 'Keep your hands out'], [`delete x.idle_timeout`, 'Keep your hands out'], [`x.idle_timeout={}`, 'Keep your hands out'], [`delete x.indx_toolchanger.busy`, 'Keep your hands out'], [`delete x.motion_report`, 'Keep your hands out'], [`x.extruder={target:200}`, 'The nozzle heater is on, set to 200']]) {
    await p.js(`window.fix=(x)=>{${fix}}`); await p.see(says, 4000); eq(HAND303.test(await p.text()), false, says); await dead(p, 'Printhead is out'); await p.js('window.fix=null'); await p.ready('Printhead is out');
  }
  await p.js('window.mute=true'); await sleep(2200); eq(HAND303.test(await p.text()), false, 'silent'); await dead(p, 'Printhead is out'); await p.js('window.mute=false'); await p.ready('Printhead is out', 9000);
});
const PUSH303 = `sim.respond("!! Cannot home: the head may still be in dock 1. Push it straight out of the dock and to the middle of the bed, then run INDX_DOCK_ASIDE")`, WAY303 = /straight out|middle of the bed|INDX_DOCK/;
await test('303: messages that were kept send no hand in either, and a new connection begins with none', LATE, async (p) => {
  await stuck303(p); await p.js(PUSH303); await sleep(500); await p.see('Cannot home: the head may still be in dock 1.'); eq((await p.text()).includes('INDX_DOCK'), false, 'the page says itself what a hand has to do'); await on303(p); await p.see('Don’t push the printhead'); eq(WAY303.test(await p.text()), false, 'on the page'); await p.tap('Later'); await p.see('Printer rejected the command'); await p.see('Cannot home: the head may still be in dock 1.'); eq(WAY303.test(await p.text()), false, 'nor in a dialog of its own'); await p.look('change-kept-message'); await p.tap('OK');
  await p.js(`window.hand=0;setInterval(()=>{if(/straight out|middle of the bed/.test(document.getElementById('screen').innerText))hand++},20);sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),300)`); await till(p, 'dockside.s.synced'); await p.see('Don’t push the printhead'); await sleep(1500); eq(await p.js('hand'), 0, 'since then'); await on303(p, false); await p.ready('Printhead is out');
});
await test('303: without a print such a message is whole while a hand may go there, and what asks for no hand always is', 'speed=8&port=next', async (p) => {
  await ear(p); await p.see('Ready'); await p.js(`sim.respond('!! Dock 3 is being calibrated by hand. Run INDX_DOCK_ACCEPT or INDX_DOCK_ABORT first.')`); await p.see('Dock 3 is being calibrated by hand. Run INDX_DOCK_ACCEPT or INDX_DOCK_ABORT first.'); await p.tap('OK');
  await p.js(PUSH303); await p.see('Cannot home: the head may still be in dock 1.'); await sleep(900); eq(WAY303.test(await p.text()), false, 'no dock is noted'); await p.js(`sim.o.indx_toolchanger.head_in_dock=1;sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish()`); await p.see('Push it straight out of the dock and to the middle of the bed'); await p.look('message-hand');
  for (const [on, off, what] of [['sim.xy(true)', 'sim.xy(false)', 'motors'], ['sim.o.extruder.target=200', 'sim.o.extruder.target=0', 'heater'], [`sim.o.idle_timeout.state='Printing';sim.more303=setInterval(()=>{sim.o.idle_timeout.state='Printing'},10)`, `clearInterval(sim.more303);sim.o.idle_timeout.state='Ready'`, 'a command'], [`sim.o.indx_toolchanger.head_in_dock=null`, `sim.o.indx_toolchanger.head_in_dock=1`, 'the dock is free']]) {
    await p.js(`${on};sim.publish()`); await p.gone('Push it straight out'); await p.see('Cannot home: the head may still be in dock 1.'); eq(WAY303.test(await p.text()), false, what); await p.js(`${off};sim.publish()`); await p.see('Push it straight out of the dock', 5000);
  }
  await p.js(`window.A=sim.answer;sim.answer=(m,q)=>m==='printer.objects.query'?new Promise(()=>{}):A.call(sim,m,q)`); await p.gone('Push it straight out', 5000); await p.js('sim.answer=A'); await p.see('Push it straight out', 9000);
});
await test('303: a nozzle that came off: a kept message sends no hand to the head, and a command that still runs is said', 'port=next&scene=print&speed=4', async (p) => {
  await runsL(p); await p.sim('lost'); await p.see('fell off', 9000); await p.js(`sim.o.extruder.target=200;sim.publish()`); await p.ready('Turn off nozzle heater', 9000); await p.js(PUSH303); await p.see('Cannot home: the head may still be in dock 1.'); eq(WAY303.test(await p.text()), false, 'with the heater on'); await p.find('Turn off nozzle heater'); await p.look('lost-kept-message');
  await p.js(`window.busy303=setInterval(()=>{sim.o.idle_timeout.state='Printing';sim.publish()},50)`); await p.see('Recovery will continue when the printer has finished its current command.', 6000); await p.see('The printer is busy'); await dead(p, 'Pick up tool'); eq([WAY303.test(await p.text()), /motion/.test(await p.text())], [false, false], 'nothing moves, and no hand'); await p.look('lost-busy');
  await p.js(`clearInterval(busy303);sim.o.idle_timeout.state='Idle';sim.o.extruder.target=0;sim.publish()`); await p.ready('Pick up T', 6000); await p.see('Cannot home: the head may still be in dock 1.'); eq(WAY303.test(await p.text()), false, 'with the heater off');
});
await test('303: a motor status that is older than the answers is read anew when somebody taps', LATE, async (p) => {
  await stuck303(p); await p.js(`dockside.s.p.stepper_enable={steppers:{...dockside.s.p.stepper_enable.steppers,stepper_x:true}};dockside.set({})`); await p.see('The X and Y motors are on'); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.see('Nothing was sent'); await p.ready('Printhead is out', 5000); await p.see('pull it straight out'); eq([await ran(p, '/INDX/'), await p.js('sim.o.toolhead.homed_axes')], [[], 'z'], 'it was off all along');
});
// (one that lists change_ask turns them off with the change's own command, which asks once more and does nothing else)
await test('303: a printer that can ask once more, also where it has noted no dock', LATE.replace('next', 'needs'), async (p) => {
  await stuck303(p); const a = await due$(p); await on303(p); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.ready('Printhead is out', 5000); await p.see('couldn’t be moved by hand. They’re off now'); const b = await due$(p);
  eq([await ran(p, '/INDX|G28/'), b.number > a.number, b.motors_off, await p.js('[sim.o.toolhead.homed_axes,sim.o.extruder.target,sim.o.stepper_enable.steppers.stepper_x]'), await state$(p), await p.js('dockside.s.errors.length')], [[`INDX_RETRY_CHANGE CHANGE=${a.number} ASK=1`], true, true, ['z', 0, false], ['paused', true], 0], 'the next question, and nothing moved');
  await p.js(`sim.o.indx_toolchanger.head_in_dock=null`); await on303(p); await p.ready('Turn motors off'); await p.js('ran.length=0'); await p.tap('Turn motors off'); await p.ready('Printhead is out', 5000); eq(await ran(p, '/INDX/'), [`INDX_RETRY_CHANGE CHANGE=${b.number} ASK=1`], 'no dock is noted');
  await sleep(550); await p.tap('Printhead is out'); await p.see('Printing'); eq(await p.js('dockside.s.errors.length'), 0, 'and on');
});
await test('303: ... and one that can’t, with no dock noted: nothing is sent, and it says so', LATE, async (p) => {
  await stuck303(p); await p.js(`sim.o.indx_toolchanger.head_in_dock=null`); await on303(p); await p.see('They can’t be turned off from here'); await dead(p, 'Motors are on'); eq(HAND303.test(await p.text()), false, 'no hand'); await p.find('Cancel print'); await p.look('change-motors-stay'); await p.js(`dockside.acts.changefree(${(await due$(p)).number});0`); await sleep(400); eq(await ran(p, '/INDX/'), [], 'nothing');
  await on303(p, false); await p.ready('Printhead is out');
});
await test('303: on a phone', `${LATE}&page&narrow`, async (p) => {
  await p.size(390, 844, true); await stuck303(p); await on303(p); await p.see('Don’t push the printhead'); await fine(p, 'change-phone-motors'); await p.ready('Turn motors off'); await p.tap('Turn motors off'); await p.ready('Printhead is out', 5000); await p.see('They’re off now'); await fine(p, 'change-phone-stayed'); await p.size(1280, 720, false);
});
await test('303: a repeat that had to wait is looked at again before it goes out', LATE, async (p) => {
  await stuck303(p); await p.js(`(()=>{const c=sim.call;let once=true;sim.call=async(m,q,k)=>{if(once&&m==='printer.gcode.script'&&/INDX_RETRY/.test(q.script)){once=false;sim.xy(true);const no=await k?.();if(no)throw new Error(no)}return c.call(sim,m,q,k)}})()`); await p.tap('Printhead is out'); await p.see('Don’t push the printhead'); eq(await ran(p, '/INDX/'), [], 'not sent');
});
const STALL306 = `sim.o.indx_heatbreak_fan={...sim.o.indx_heatbreak_fan,stalled:true};sim.o.extruder.target=0;sim.publish()`, ASK306 = '/objects.query.*job_count.*is_paused/', still306 = async (p, what) => { await sleep(900); eq([await ran(p, '/^(RESUME|M24)/'), (await state$(p))[0], await p.js('sim.o.extruder.target')], [[], 'paused', 0], what); };
for (const how of ['PAUSE', 'M25']) await test(`306: the fan stops while Resume waits for an answer (${how})`, LATE, async (p) => {
  await runsL(p); await p.js(`void sim.script('${how}')`); await till(p, `dockside.s.p.print_stats.state==='paused'`); await sleep(900); await holdBack(p, ASK306); await p.ready('Resume'); await p.tap('Resume'); await holds(p); await p.js(STALL306); await p.see('The heat break fan stopped turning'); await p.js('letGo()'); await p.see('Is the heat break fan fixed?'); await still306(p, 'it stays paused'); await p.find('STOP');
  // (and once more after somebody has said so, for the next stall)
  await holdBack(p, ASK306); await p.tap('It’s fixed, resume'); await holds(p); await p.js(`sim.o.indx_heatbreak_fan={...sim.o.indx_heatbreak_fan,stalled:false};sim.publish()`); await sleep(400); await p.js(STALL306); await sleep(400); await p.js('letGo()'); await p.see('Is the heat break fan fixed?'); await still306(p, 'that was about the one before');
  await p.tap('It’s fixed, resume'); await p.see('Printing'); eq((await ran(p, '/^(RESUME|M24)/')).length, 1, 'then');
});
await test('306: a Resume that had to wait looks at the fan before it goes out', LATE, async (p) => {
  await runsL(p); await p.js(`void sim.script('PAUSE')`); await till(p, `dockside.s.p.print_stats.state==='paused'`); await sleep(900); await p.js(`(()=>{const c=sim.call;let once=true;sim.call=async(m,q,k)=>{if(once&&m==='printer.gcode.script'&&/^RESUME/.test(q.script)){once=false;${STALL306};const no=await k?.();if(no)throw new Error(no)}return c.call(sim,m,q,k)}})()`);
  await p.ready('Resume'); await p.tap('Resume'); await p.see('The heat break fan stopped turning. No command was sent.'); await sleep(550); await p.tap('OK'); await p.see('Is the heat break fan fixed?'); await still306(p, 'not sent'); await sleep(550); await p.tap('Not yet'); await p.find('Cancel print');
});
await test('306: a tool that is picked up in a paused print asks for the fan first', LATE, async (p) => {
  await runsL(p); await p.js(`void sim.script('PAUSE')`); await till(p, `dockside.s.p.print_stats.state==='paused'`); await sleep(900); await p.js(`${STALL306.replace('sim.o.extruder.target=0;', '')};sim.hold(-1);sim.o.extruder.target=0;sim.publish()`); await sleep(400); await p.js(`dockside.acts.sheet('pick')`); await p.see('Pick up T1?'); await p.tap('Pick up T1'); await p.see('Is the heat break fan fixed?'); eq(await ran(p, '/PICK/'), [], 'asked first'); await sleep(550); await p.tap('It’s fixed, pick up'); await till(p, 'sim.o.indx_toolchanger.tool===1'); eq((await ran(p, '/SCREEN_PICK/')).length, 1, 'then');
});
const pause306 = async (p) => { await p.js(`void sim.script('PAUSE')`); await till(p, `dockside.s.p.print_stats.state==='paused'`); await sleep(900); }, FAN306 = STALL306.replace('sim.o.extruder.target=0;', ''), waits306 = (p, re) => p.js(`(()=>{const c=sim.call;let once=true;sim.call=async(m,q,k)=>{if(once&&m==='printer.gcode.script'&&${re}.test(q.script)){once=false;${FAN306};await new Promise((r)=>setTimeout(r,300));const no=await k?.();if(no)throw new Error(no)}return c.call(sim,m,q,k)}})()`);
await test('306: a print that is canceled while it heats up for Resume asks nothing about the fan', LATE, async (p) => {
  await runsL(p); await pause306(p); await p.js(STALL306); await p.see('The heat break fan stopped turning'); await p.js(`(()=>{const c=sim.call;sim.call=async function(m,q,k){if(m==='printer.gcode.script'&&/^RESUME/.test(q.script)){ran.push(q.script);await new Promise(f=>window.end=f);throw new Error('Print canceled during heat wait')}return c.call(sim,m,q,k)}})()`);
  await p.ready('Resume'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('It’s fixed, resume'); await till(p, '!!window.end'); await p.js(`void sim.script('CANCEL_PRINT')`); await p.see('Canceled'); await p.js('end()'); await sleep(900); eq([await dlg$(p), await p.js('dockside.ui.sheet'), await p.js('dockside.s.errors.length'), await p.js('sim.o.print_stats.state')], ['', null, 0, 'cancelled'], 'no question for a print that is over');
});
await test('306: the question about the fan goes with its print', LATE, async (p) => {
  await runsL(p); await pause306(p); await p.js(STALL306); await p.see('The heat break fan stopped turning'); await p.ready('Resume'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await p.js(another); await till(p, `dockside.s.p.print_stats.job_count===2`); await sleep(600); eq([await p.js('dockside.ui.sheet'), await dlg$(p), await ran(p, '/^(RESUME|M24)/')], [null, '', []], 'canceled at another screen, and the next one prints');
});
await test('306: Load again, where nothing came out, asks for the fan first', LATE, async (p) => {
  await runsL(p); await p.sim('nofeed'); await p.see("Tool 1 isn't feeding", 9000); await sleep(600); await p.js(STALL306); await sleep(400); await p.ready('Load again'); const again = '/^M600/', asked = async () => { await sleep(300); eq([await ran(p, again), await p.js('sim.o.extruder.target')], [[], 0], 'nothing yet'); };
  await p.tap('Load again'); await p.see('Is the heat break fan fixed?'); await p.see('Continuing heats the nozzle again'); await asked(); await p.look('fan-load-again'); await sleep(300); await p.tap('Not yet'); await p.see("Tool 1 isn't feeding"); await asked();
  await sleep(300); await p.tap('Load again'); await p.see('Is the heat break fan fixed?'); await p.js(`sim.end();sim.publish()`); await p.gone('Is the heat break fan fixed?'); await p.js(`sim.prompt("Tool 1 isn't feeding",['The print is paused.'],['Load again|M600 TOOL=1|primary'])`); await sleep(700); await asked();
  await p.tap('Load again'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('It’s fixed, continue'); await till(p, `ran.some((l)=>/^M600/.test(l))`); eq((await ran(p, again)).length, 1, 'then'); await p.see('55 mm back', 20000);
});
await test('306: ... and with a fan that turns it goes out at once', LATE, async (p) => {
  await runsL(p); await p.sim('nofeed'); await p.see("Tool 1 isn't feeding", 9000); await p.ready('Load again'); await sleep(600); await p.tap('Load again'); await till(p, `ran.some((l)=>/^M600/.test(l))`, 5000); eq((await p.text()).includes('heat break fan fixed'), false, 'no question');
});
await test('306: turning the heater off waits for no fan', LATE, async (p) => {
  await runsL(p); await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await sleep(400); await waits306(p, '/^(_PRINT_CHECK[^\\n]*\\n)?M104 S0/'); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out', 9000); eq([await p.js('sim.o.indx_heatbreak_fan.stalled'), await p.js('sim.o.extruder.target'), await p.js('dockside.s.errors.length')], [true, 0, 0], 'it is off, and the fan stands still');
});
await test('306: the last answer of a filament change, while the fan stops', LATE, async (p) => {
  await changing(p); await p.tap('Continue'); await p.ready('Resume print', 20000); await sleep(600); await waits306(p, '/^_PRINT_CHANGE_RESUME/'); await p.tap('Resume print'); await p.see('The printer’s status changed meanwhile'); eq([await ran(p, '/_PRINT_CHANGE_RESUME/'), (await state$(p))[0]], [[], 'paused'], 'not sent'); await p.ready('Resume print'); await sleep(550); await p.tap('Resume print'); await p.see('Resume without the heat break fan?'); await sleep(550); await p.tap('Resume anyway'); await p.see('Printing', 20000); eq((await ran(p, '/^_PRINT_CHANGE_RESUME/')).length, 1, 'then');
});
await test('306: the answer to the full bin, while the fan stops', LATE, async (p) => {
  await runsL(p); await p.sim('binfull'); await p.ready('Emptied', 9000); await sleep(600); await waits306(p, '/^_WASTEBIN_EMPTIED/'); await p.tap('Emptied'); await p.see('The printer’s status changed meanwhile'); eq([await ran(p, '/^_WASTEBIN/'), (await state$(p))[0], await p.js('sim.o.extruder.target')], [[], 'paused', 0], 'not sent'); await p.ready('Emptied'); await sleep(550); await p.tap('Emptied'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('It’s fixed, continue'); await p.see('Printing'); eq((await ran(p, '/^_WASTEBIN/')).length, 1, 'then');
});
await test('306: Continue change, while the fan stops, and a print that has ended meanwhile', LATE, async (p) => {
  await changing(p); await p.js(`dockside.s.prompt=null;dockside.set({flow:null});ran.length=0`); await p.ready('Continue change'); const M6 = '/objects.query.*gcode_macro M600/'; await sleep(550); await holdBack(p, M6); await p.tap('Continue change'); await holds(p); await p.js(FAN306); await sleep(400); await p.js('letGo()'); await p.see('Is the heat break fan fixed?'); await p.see('Continuing heats the nozzle again'); eq(await ran(p, '/^M600/'), [], 'not sent'); await sleep(550);
  await holdBack(p, M6); await p.tap('It’s fixed, continue'); await holds(p); await p.js(`void sim.script('CANCEL_PRINT')`); await p.see('Canceled'); await p.js('letGo()'); await p.see('The print has ended meanwhile'); await sleep(400); eq([await ran(p, '/^M600/'), (await p.text()).includes('heat break fan fixed')], [[], false], 'that is what is said');
});
await test('306: the tool of the pause is fetched only after the question about the fan', LATE, async (p) => {
  await runsL(p); await pause306(p); await p.js(`sim.hold(2);${STALL306}`); await p.ready('Pick up T1'); await p.see('The heat break fan stopped turning'); await sleep(400); await p.tap('Pick up T1'); await p.see('Is the heat break fan fixed?'); eq(await ran(p, '/PICK/'), [], 'asked first'); await sleep(550); await waits306(p, '/^INDX_PICK_TOOL/'); await p.tap('It’s fixed, pick up'); await till(p, 'sim.o.indx_toolchanger.tool===1'); eq([await ran(p, '/PICK/'), await p.js('dockside.s.errors.length')], [['INDX_PICK_TOOL TOOL=1'], 0], 'then');
  // (it turns again, and stops while the command waits)
  await p.js(`sim.o.indx_heatbreak_fan.stalled=false;sim.publish()`); await p.ready('Resume'); await p.js(`sim.hold(2);sim.publish()`); await p.ready('Pick up T1'); await sleep(550); await waits306(p, '/^INDX_PICK_TOOL/'); await p.js('ran.length=0'); await p.tap('Pick up T1'); await p.see('The heat break fan stopped turning. No command was sent.'); await sleep(550); await p.tap('OK'); await p.see('Is the heat break fan fixed?'); eq([await ran(p, '/PICK/'), await p.js('sim.o.indx_toolchanger.tool')], [[], 2], 'not sent');
});
await test('312: no warning is not a fan that turns', LATE, async (p) => {
  await runsL(p); const open = async () => { await p.sim('fans'); await p.see('The print fan isn’t turning'); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); }, never = async (what) => eq(/turning again|Nothing more to do/.test(await p.text()), false, what);
  await open(); await p.js(`void sim.script('PAUSE')`); await p.see('Paused'); await p.see('The nozzle heater is on, set to 215 °C. Don’t touch the nozzle.', 5000); await p.look('fans-paused-hot'); eq(await p.js('sim.o.indx_fan_watch.stopped'), ['print'], 'kept in a pause'); await p.js(`void sim.script('RESUME')`); await p.see('No fan warning right now'); eq(await p.js('sim.o.indx_fan_watch.stopped'), [], 'the printer begins anew'); await never('after a resume'); await p.look('fans-none'); await p.tap('Close');
  await open(); await p.js(`sim.o.indx_fan_watch={fans:['print'],stopped:null};sim.publish()`); await p.see('Fan status unavailable'); await never('not reported'); await p.tap('Close'); await p.js(`sim.o.indx_fan_watch={fans:['print','dock','chamber','filter'],stopped:[]};sim.publish()`); await sleep(400);
  await open(); await p.js(`sim.finish('complete');sim.publish()`); await p.see('Finished'); await sleep(500); eq(await p.js('dockside.ui.sheet'), null, 'the page of that print is over'); await never('at its end');
});
await test('312: ... canceled, and the next print', LATE, async (p) => {
  await runsL(p); await p.sim('fans'); await p.see('The print fan isn’t turning'); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); await p.js(another); await till(p, `dockside.s.p.print_stats.job_count===2&&dockside.s.p.print_stats.state==='printing'`); await sleep(500); eq([await p.js('dockside.ui.sheet'), /turning/.test(await p.text())], [null, false], 'closed');
});
await test('312: what the page about the fans says with the nozzle off, and unread', LATE, async (p) => {
  await runsL(p); await p.sim('fans'); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); await p.js(`void sim.script('PAUSE')`); await p.see('The nozzle heater is on', 9000); await p.js(`sim.o.extruder.target=0;sim.publish()`); await p.see('The nozzle may still be hot. Check for debris first', 5000); eq((await p.text()).includes('The nozzle heater is on'), false, 'off');
  await p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);if(m!=='printer.objects.query'||!r?.status?.extruder)return r;const x=JSON.parse(JSON.stringify(r));delete x.status.extruder.target;return x}})()`); await p.see('Couldn’t read whether the nozzle heater is on. Don’t touch the nozzle.', 5000);
});
await test('312: a print fan that runs too slowly to be looked at is promised no warning', LATE, async (p) => {
  await runsL(p); await p.sim('fans'); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); await p.js(`void sim.script('PAUSE')`); await p.see('Paused'); await p.js(`sim.o.fan.speed=.6;void sim.script('RESUME')`); await p.see('No fan warning right now'); await sleep(4000); eq([await p.js('sim.o.fan.speed'), /comes back|turning again|Nothing more to do/.test(await p.text())], [.6, false], 'also after a while'); await p.see('the print fan only at full speed'); await p.see('So no warning doesn’t mean that the fans turn'); await p.look('fans-none-slow');
});
await test('312: on a phone', `${LATE}&page&narrow`, async (p) => {
  await p.size(390, 844, true); await runsL(p); await p.sim('fans'); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); await p.js(`void sim.script('PAUSE')`); await p.see('Don’t touch the nozzle', 9000); await fine(p, 'fans-phone-hot'); await p.js(`void sim.script('RESUME')`); await p.see('No fan warning right now'); await fine(p, 'fans-phone-none'); await p.size(1280, 720, false);
});
// (the page asks the printer again and again.  Each answer takes a while on a slow connection, and the button has to be held)
const slow303 = (p, ms) => p.js(`(()=>{const a=sim.answer.bind(sim);sim.answer=async(m,q)=>{const r=await a(m,q);if(m==='printer.objects.query')await new Promise(f=>setTimeout(f,${ms}));return r}})()`), steady303 = async (p, ms = 3000) => { const l = []; for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) l.push(HAND303.test(await p.text())); return [...new Set(l)]; };
for (const port of ['next', 'needs']) await test(`303: with a slow connection two taps turn the motors off once (${port})`, LATE.replace('next', port), async (p) => {
  await stuck303(p); const a = await due$(p); await slow303(p, 300); await on303(p); await p.ready('Turn motors off'); await p.see('Don’t push the printhead'); const b = await p.find('Turn motors off'); await p.touch(b.x, b.y, 40); await sleep(120); await dead(p, 'Turn motors off'); await p.touch(b.x, b.y, 40); await p.js(`dockside.acts.changefree(${a.number});0`); await p.ready('Printhead is out', 9000); await sleep(900);
  eq([await ran(p, '/INDX/'), await p.js('sim.o.indx_toolchanger.head_in_dock'), await p.js('dockside.s.errors.length'), await p.js('sim.o.toolhead.homed_axes'), await state$(p)], [[port === 'needs' ? `INDX_RETRY_CHANGE CHANGE=${a.number} ASK=1` : `INDX_DOCK_ASIDE DOCK=${a.dock}`], a.dock, 0, 'z', ['paused', true]], 'the printer still has the head in its dock');
  await on303(p); await p.ready('Turn motors off', 5000); await p.tap('Turn motors off'); await p.ready('Printhead is out', 9000); eq((await ran(p, '/INDX/')).length, 2, 'and it can be done again');
});
await test('303: with a slow connection the page stays as it is, and its button can be held', LATE, async (p) => {
  await stuck303(p); await slow303(p, 800); await sleep(2500); await p.see('pull it straight out'); eq(await steady303(p), [true], 'it says the same all the time'); const a = await due$(p); await p.tap('Printhead is out'); await p.see('Printing', 12000); eq(await ran(p, '/INDX_RETRY/'), [`INDX_RETRY_CHANGE CHANGE=${a.number}`], 'held');
});
await test('303: ... and an answer that comes after a later one says nothing any more', LATE, async (p) => {
  await stuck303(p); await p.js(`(()=>{const a=sim.answer.bind(sim);let n=0;window.old303=0;sim.answer=async(m,q)=>{const r=await a(m,q);if(m!=='printer.objects.query'||!q?.objects?.motion_report||n++%2)return r;const x=JSON.parse(JSON.stringify(r));x.status.stepper_enable={steppers:{stepper_x:true,stepper_y:true}};await new Promise(f=>setTimeout(f,800));old303++;return x}})()`);
  await sleep(2000); eq([await steady303(p), await p.js('old303>3')], [[true], true], 'the later one counts'); await p.ready('Printhead is out');
  await on303(p); await p.see('The X and Y motors are on'); eq(HAND303.test(await p.text()), false, 'and what is so now does');
});
await test('303: an answer without the state of the commands is none that nothing runs', 'speed=8&port=next', async (p) => {
  await ear(p); await p.see('Ready'); await p.js(`sim.o.indx_toolchanger.head_in_dock=1;sim.o.toolhead.homed_axes='';sim.xy(false);sim.publish()`); await p.js(PUSH303); await p.see('Push it straight out of the dock');
  await p.js(`window.A=sim.answer;sim.answer=async(m,q)=>{const r=await A.call(sim,m,q);if(m!=='printer.objects.query'||!r?.status?.idle_timeout)return r;const x=JSON.parse(JSON.stringify(r));x.status.idle_timeout={};return x}`); await p.gone('Push it straight out', 4000); await p.see('Cannot home: the head may still be in dock 1.'); eq(WAY303.test(await p.text()), false, 'not said'); await p.js('sim.answer=A'); await p.see('Push it straight out of the dock', 5000);
});
await test('303: what a calibration and a load keep of such a message sends no hand in either', 'speed=8&port=next', async (p) => {
  const NO303 = 'Cannot home: the head may still be in dock 1. Push it straight out of the dock and to the middle of the bed, then run INDX_DOCK_ASIDE', way = async () => WAY303.test(await p.text());
  // a calibration.  (where the printer has noted a dock, the page about that dock takes its place)
  await p.js(`window.H303=sim.SCREEN_HOME;sim.SCREEN_HOME=async()=>{throw new Error(${JSON.stringify(NO303)})}`); await cal(p, '2 Homing'); await p.tap('Start'); await p.see('No result', 9000); await p.see('Cannot home: the head may still be in dock 1.'); eq(await way(), false, 'no dock is noted'); await p.look('cal-kept-message');
  await p.js('sim.hostJob(true);sim.publish()'); await p.see('Print in progress'); await p.see('Cannot home: the head may still be in dock 1.'); eq(await way(), false, 'a print began'); await p.js(`sim.hostJob(false);sim.SCREEN_HOME=H303;sim.publish()`); await p.gone('Print in progress'); await p.tap('Back to calibration');
  // the answer to a question of a load.  Its own question stays, and is what is to be done
  await p.js(`sim.o.toolhead.homed_axes='xyz';sim.publish();void sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA')`); await p.see('Push the filament', 20000); await sleep(1500); await till(p, 'sim.o.indx_filament_sensors.filament_detected[1]', 20000); await p.js(`sim._LOAD_FILAMENT_RUN=async()=>{throw new Error(${JSON.stringify(NO303)})}`); await p.tap('Continue'); await p.see('Cannot home: the head may still be in dock 1.', 9000); await p.see('Push the filament'); eq(await way(), false, 'on the page of a load');
  // it fails after its question, and its page is left when a print begins: what Dockside adds to the words of the printer stays
  await p.js(`sim._LOAD_FILAMENT_RUN=async()=>{sim.end();throw new Error(${JSON.stringify(NO303)})}`); await sleep(600); await p.tap('Continue'); await p.see('Operation failed', 9000); eq(await way(), false, 'on the page of what failed'); await p.js('sim.hostJob(true);sim.publish()'); await p.see('Cannot home: the head may still be in dock 1. A print has started since. Keep your hands out of the printer.'); eq(await way(), false, 'nor in the message that is left of it'); await p.tap('OK');
});
// (the new filament is in the tool by then: the simulated hand takes half a second for it)
const LOAD306 = '/_PRINT_CHANGE_LOAD/', at306 = async (p) => { await runsL(p); await p.js(`void sim.script('M600')`); await p.see('55 mm back', 20000); await sleep(1500); await till(p, 'sim.o.indx_filament_sensors.filament_detected[1]', 20000); await p.js('ran.length=0'); };
await test('306: Continue in a filament change whose nozzle the printer has turned off asks for the fan first', LATE, async (p) => {
  await at306(p); await p.js(STALL306); await till(p, 'dockside.s.p.indx_heatbreak_fan.stalled&&dockside.s.p.extruder.target===0'); await p.see('55 mm back'); await p.tap('Continue'); await p.see('Is the heat break fan fixed?'); await p.see('Continuing heats the nozzle again'); await p.find('STOP'); await sleep(500); eq([await ran(p, LOAD306), await p.js('sim.o.extruder.target')], [[], 0], 'nothing heats'); await p.look('fan-change-continue');
  await p.tap('Not yet'); await p.gone('Is the heat break fan fixed?'); await p.see('55 mm back'); await p.tap('Continue'); await p.tap('It’s fixed, continue'); await p.see('Is only the new color coming out', 20000); eq([(await ran(p, LOAD306)).length, await p.js('sim.o.extruder.target>0')], [1, true], 'then');
});
await test('306: ... and one that is still hot goes on: nothing heats it again', LATE, async (p) => {
  await at306(p); await p.js(`sim.o.indx_heatbreak_fan={...sim.o.indx_heatbreak_fan,stalled:true};sim.publish()`); await till(p, 'dockside.s.p.indx_heatbreak_fan.stalled&&dockside.s.p.extruder.target>0'); await p.tap('Continue'); await till(p, `ran.some((l)=>${LOAD306}.test(l))`); eq(await p.js('dockside.ui.sheet'), null, 'no question'); await p.see('Is only the new color coming out', 20000);
});
// --- 307, 308, 313: what is known of the filament that goes in, and what is not (the rest of it is in socket.mjs, with a page
// that is loaded anew and with two of them) ---
// A roll that was known when the print was scheduled, and that nobody knows any more: it is said, and it does not start by itself
const ROLL307 = (n, name = 'Prusament PLA Galaxy Black') => ({ type: 'PLA', name, vendor: 'Prusament', color: '#2f3137', left: 900, label: `Roll ${n}`, db: { filament: 'fdb-pla-1', spool: `sp-${n}` } });
const FORGET307 = (p, n) => p.js(`sim.script('SET_FILAMENT_SPOOL TOOL=${n}').then(()=>0)`), LOST307 = 'spool is now unknown';
const maps307 = async (p, to) => { await p.js(`dockside.set({view:'files',file:'m600_test.gcode'})`); await p.see('Ready to print'); if (to) { await p.js(`dockside.acts.maptool('0')`); await sleep(200); await p.js(`dockside.acts.mapto('0,${to}')`); await p.tap('Done'); } await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); await p.tap('Home'); };
await test('307: a roll that nobody knows any more is said, and the print is canceled shortly before', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await till(p, `sim.o.filaments.slots[2].spool_id==='sp-1'`); await maps307(p, 2); eq((await p.js('dockside.s.plate.due.has'))[2].roll, 'sp-1', 'which roll it was');
  await FORGET307(p, 2); await p.see(`scheduled, but T2’s ${LOST307}`); await p.look('sliced-lost'); await p.tap('m600_test'); await p.see(`It’s scheduled, but T2’s ${LOST307}.`); await p.tap('Close').catch(() => p.js('dockside.set({sheet:null})'));
  await MINE275(p, 2, ROLL307(1, 'Prusament PLA Galaxy Black (dried)')); await p.gone(LOST307); await dueIn(p, 60000); await sleep(6500); eq(await armed157(p), 'm600_test.gcode', 'the same roll again, with another name');
  await FORGET307(p, 2); await p.see(`no longer matches the tools (T2’s ${LOST307}), so the scheduled print was canceled. Check the tools, then schedule it again.`, 20000); eq(await armed157(p), '', 'canceled');
});
await test('307: ... in a tool as it was sliced, and only which roll', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 0, ROLL307(1)); await till(p, `sim.o.filaments.slots[0].spool_id==='sp-1'`); await maps307(p); eq((await p.js('dockside.s.plate.due.has'))[0].roll, 'sp-1', 'which roll it was');
  await MINE275(p, 0, { ...ROLL307(1), db: { filament: 'fdb-pla-1' } }); await p.see(`scheduled, but T0’s ${LOST307}`); await MINE275(p, 0, ROLL307(2)); await p.see('scheduled, but T0 has a different spool now');
});
await test('307: ... of a filament without a roll, and one that nobody had named', 'speed=4&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 0, { type: 'PLA', name: 'Azure Blue', vendor: 'Prusament', color: '#2060d0' }); await till(p, `sim.o.filaments.slots[0].name==='Azure Blue'`); await maps307(p); await FORGET307(p, 0); await p.see('scheduled, but T0’s filament is now unknown');
  await p.js(`dockside.acts.sheet('pending')`); await p.tap('Cancel print').catch(() => {}); await p.js(`sim.script('PRINT_AFTER CANCEL=1').then(()=>0)`); await sleep(500); await maps307(p); await MINE275(p, 0, { type: 'PLA', name: 'Azure Blue', vendor: 'Prusament', color: '#2060d0' }); await sleep(1200); eq((await p.text()).includes('scheduled, but'), false, 'named later: that is no change');
});
await test('307: ... also after another print and a clear plate', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await till(p, `sim.o.filaments.slots[2].spool_id==='sp-1'`); await maps307(p, 2);
  await p.js(`(async()=>{await sim.SDCARD_PRINT_FILE({FILENAME:'cable_clip_4x.gcode'});sim.publish();await new Promise(r=>setTimeout(r,600));sim.finish('complete');sim.publish()})()`); await p.see('needs a clear plate', 15000); await FORGET307(p, 2); await p.tap('Home').catch(() => {}); await sleep(500); await p.tap('Plate is clear'); await p.see(`T2’s ${LOST307}`, 15000); await p.look('lost-notset'); await sleep(500); eq(await armed157(p), '', 'not set again');
});
await test('307: ... in the backup of a tool', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await till(p, `sim.o.filaments.slots[2].spool_id==='sp-1'`); await p.js(`dockside.set({view:'files',file:'m600_test.gcode'})`); await p.see('Ready to print'); await p.js(`dockside.acts.maptool('0')`); await p.see(/If T0 runs out/); await p.js(`dockside.acts.mapjoin('0,2')`); await p.tap('Done');
  await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled'); await p.tap('Home'); eq(await p.js('[Object.keys(dockside.s.plate.due.has).join(),dockside.s.plate.due.has[2].roll]'), ['0,2', 'sp-1'], 'both tools are noted'); eq((await p.text()).includes('scheduled, but'), false, 'before');
  await FORGET307(p, 2); await p.see(`scheduled, but T2’s ${LOST307}`); await MINE275(p, 2, ROLL307(1)); await p.gone(LOST307);
});
await test('307: ... while the tool is being loaded: that is said when it is over', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await till(p, `sim.o.filaments.slots[2].spool_id==='sp-1'`); await maps307(p, 2); await p.js(`sim.script('LOAD_FILAMENT TOOL=2 FILAMENT=PLA').catch(()=>{});0`); await p.see('into tool 2', 20000); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await till(p, `!sim.o.filaments.slots[2].spool_id`);
  await dueIn(p, 60000); await sleep(8000); eq(await armed157(p), 'm600_test.gcode', 'somebody can still name it'); await p.tap('Yes'); await p.see(`(T2’s ${LOST307}), so the scheduled print was canceled.`, 25000); eq(await armed157(p), '', 'canceled');
});
// (the printer says "active" of that load until the next one, and starts a print all the same: so it is a load no more)
await test('307: ... and a load of the tool has ended with an error', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await till(p, `sim.o.filaments.slots[2].spool_id==='sp-1'`); await maps307(p, 2); await p.js(`sim.script('LOAD_FILAMENT TOOL=2 FILAMENT=PLA').catch(()=>{});0`); await p.see('into tool 2', 20000); await p.js(`window.feed307=sim.feed;sim.feed=async()=>{throw new Error('Extruder not hot enough')};0`); await p.ready('Continue', 9000); await p.tap('Continue'); await p.see('Extruder not hot enough', 20000); await p.js('sim.feed=feed307;0');
  eq(await p.js(`(({active,waiting,check,fed})=>[active,waiting,check,fed])(sim.o['gcode_macro LOAD_FILAMENT'])`), [true, false, false, true], 'as the printer leaves it'); await p.tap('Close'); await p.see(`scheduled, but T2’s ${LOST307}`, 12000); await dueIn(p, 60000); await p.see(`(T2’s ${LOST307}), so the scheduled print was canceled.`, 15000); eq(await armed157(p), '', 'canceled');
});
// (heating and parking take longer than the time for which a doubt has to last.  Without the last step, the naming, it is canceled: see above)
for (const port of ['now', 'next']) await test(`307: ... the same roll is loaded again shortly before the print, ${port}`, `speed=4&fdb=on${port === 'next' ? '&port=next' : ''}`, async (p) => {
  await p.see('Ready'); await MINE275(p, 1, ROLL307(1)); await sleep(1200); await maps307(p, 1); eq((await p.js('dockside.s.plate.due.has'))[1].roll, 'sp-1', 'which roll it was'); await p.js(`(()=>{for(const k of ['heat','dock']){const was=sim[k];sim[k]=async function(...a){if(window.slow307)await new Promise(r=>setTimeout(r,7500));return was.apply(this,a)}}})();0`);
  await p.js(`dockside.set({selecting:true,sel:new Set([1])});dockside.acts.pick('change')`); await sleep(400); await p.js(`dockside.acts.spool('dsp-1')`); await sleep(500); await p.tap('Change tool 1'); await p.see('Pull the old filament', 25000); await sleep(600); await p.tap('Continue'); await p.see('into tool 1', 25000); await p.js('window.slow307=1'); await dueIn(p, 85000); await sleep(900);
  await p.ready('Continue', 9000); await p.tap('Continue'); await p.see('Did filament', 30000); eq([await armed157(p), await p.js('dockside.s.errors.length')], ['m600_test.gcode', 0], 'while it heats'); await sleep(600); await p.tap('Yes'); await p.see('Tool 1 is loaded', 30000); await sleep(6500);
  eq([await armed157(p), await p.js('dockside.s.errors.length'), await p.js('dockside.spoolNow(1)?.db?.spool')], ['m600_test.gcode', 0, 'sp-1'], 'and at the end'); await p.tap('Done'); await sleep(400); eq((await p.text()).includes('scheduled, but'), false, 'nothing to say of it');
});
await test('307: ... a tool that was loaded as any filament of its material is named later', 'speed=4&fdb=on&port=next', async (p) => {
  const ANY = { type: 'PLA', name: 'No color set', vendor: '', color: '#8fa6ad' };
  await p.see('Ready'); await MINE275(p, 0, ANY); await till(p, `sim.o.filaments.slots[0].name==='No color set'`); await maps307(p); await MINE275(p, 0, ROLL307(1)); await till(p, `dockside.spoolNow(0)?.db?.spool==='sp-1'`); await sleep(900); eq((await p.text()).includes('scheduled, but'), false, 'that is no change'); await dueIn(p, 60000); await sleep(6500); eq(await armed157(p), 'm600_test.gcode', 'and it stays');
  // (the other way round it is one: it was known)
  await p.js(`sim.script('PRINT_AFTER CANCEL=1').then(()=>0)`); await sleep(600); await maps307(p); await MINE275(p, 0, ANY); await p.see(`scheduled, but T0’s ${LOST307}`);
});
await test('307: a printer that doesn’t say when a spool is forgotten keeps to the record', 'speed=4&fdb=on&port=414', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await sleep(500); await maps307(p, 2); await FORGET307(p, 2); await sleep(1500); eq((await p.text()).includes('scheduled, but'), false, 'as before');
});
// The simulated printer as the port is (origin/main, filaments.py): a material that is set is a spool that nobody has named yet
await test('307: a scheduled print whose tool gets its material set anew', 'speed=4&fdb=on&port=next', async (p) => {
  await p.see('Ready'); await MINE275(p, 2, ROLL307(1)); await till(p, `sim.o.filaments.slots[2].spool_id==='sp-1'`); await maps307(p, 2); await p.js(`sim.script('SET_FILAMENT TOOL=2 TYPE=PLA').then(()=>0)`); await p.see(`scheduled, but T2’s ${LOST307}`); eq(await p.js('sim.o.filaments.slots[2].spool_id'), null, 'forgotten there too');
});
await test('308: on a phone, a load that nobody here has chosen the filament for', 'page&narrow&speed=6&tools=8', async (p) => {
  await p.size(390, 844, true); await sleep(600); await p.js(`sim.hand=()=>{};sim.o.filaments.loaded[5]='---',sim.o.indx_filament_sensors.filament_detected[5]=false;sim.script('LOAD_FILAMENT TOOL=5 FILAMENT=PETG').catch(()=>{});0`); await p.see('Load PETG into tool 5', 15000); await p.see('This screen doesn’t know which spool it is.'); await fine(p, 'load-unknown');
  eq(await p.js(`(()=>{const h=document.querySelector('.flow .say h2').getBoundingClientRect(),b=document.querySelector('main>.acts .primary').getBoundingClientRect(),n=document.querySelector('nav').getBoundingClientRect();return [h.top>=0,b.bottom<=n.top+1,scrollY]})()`), [true, true, 0], 'the instruction and the button above the pages');
  await p.tap('Which spool are you loading?'); await p.see('The printer is loading PETG.'); await fine(p, 'load-which'); eq((await p.text()).includes('Same filament, new spool'), false, 'nothing is the same here'); await p.tap('Back');
  // chosen there, it is named at the end, and the last page says so from the start
  await p.tap('Which spool are you loading?'); await p.see('The printer is loading PETG.'); await p.tap('Ocean Blue'); await p.see('New spool Ocean Blue'); eq((await p.text()).includes('This screen doesn’t know'), false, 'known now'); await fine(p, 'load-chosen'); await p.js(`sim.o.indx_filament_sensors.filament_detected[5]=true;sim.publish()`); await p.see('Filament detected at the inlet'); await p.ready('Continue'); await p.tap('Continue');
  await p.see('Did filament', 20000); await sleep(600); await p.tap('Yes'); await p.see('Tool 5 is loaded', 20000); eq((await p.text()).includes('No color set'), false, 'at once'); await p.see('Ocean Blue'); await fine(p, 'load-done'); await till(p, `dockside.s.spools[5]?.name==='Ocean Blue'`); eq(await p.js('sim.o.filaments.slots?.[5]?.name??null'), 'Ocean Blue', 'at the printer too');
});
await test('313: on a phone, a filament change whose inlet was not seen empty', 'page&narrow&speed=6&tools=8&scene=print', async (p) => {
  await p.size(390, 844, true); await p.see('Printing'); await p.js(`sim.hand=()=>{};sim.script('M600').catch(()=>{});0`); await p.see('55 mm back', 20000); await p.see('There’s filament at the inlet. Make sure it’s the new one.'); await fine(p, 'change-late'); eq(await p.js(`document.querySelectorAll('.sense.good').length`), 0, 'not green');
});
// --- what a warning says to who sees it and to who hears it, and what a button is called (#314, #315, #317) ---
// (.ear: the lines beside the screen that are read out, one waiting its turn and one not, see tell in app.js.  news314: all
// that came since)
const POOR314 = 'speed=1&port=next', said314 = (p, loud) => p.js(`[...document.querySelectorAll('.ear${loud === undefined ? '' : loud ? '.loud' : ':not(.loud)'} p')].map(x=>x.textContent)`), sub314 = (p) => p.js(`(document.querySelector('header .sub')?.innerText||'').replace(/\\s*\\n\\s*/g,' | ')`), fil314 = (p, o) => p.js(`${Object.entries(o).map(([n, t]) => `sim.o.filaments.loaded[${n}]='${t}';`).join('')}sim.publish()`);
const listen314 = (p) => p.js(`window.news314=[];for(const e of document.querySelectorAll('.ear'))new MutationObserver((l)=>l.forEach((m)=>m.addedNodes.forEach((n)=>news314.push((e.matches('.loud')?'! ':'')+n.textContent)))).observe(e,{childList:true});0`), news314 = (p) => p.js('news314.splice(0)');
const joined314 = async (p, more = [], file = 'runout_test.gcode') => { await fil314(p, { 0: 'PLA', 1: 'PLA', 2: 'PLA' }); await p.js(`(async()=>{for(const l of ${JSON.stringify(['M864 R', ...(more.length ? more : ['M864 J A0 B2', 'M864 J A2 B1']), `SDCARD_PRINT_FILE FILENAME="${file}"`])})await sim.script(l)})();0`); await p.see('Backup T', 20000); await p.see('Printing', 60000); await listen314(p); };
const inlet314 = (p, n, on) => p.js(`sim.o.indx_filament_sensors.filament_detected[${n}]=${on};sim.o.indx_filament_sensors.sensors[${n}]='${on ? 'has' : 'no'}_filament';sim.publish()`), noz314 = (p, n, d) => p.js(`sim.o.indx_nozzles={...sim.o.indx_nozzles,nozzles:sim.o.indx_nozzles.nozzles.map((x,i)=>i===${n}?{...x,diameter:${d}}:x)};sim.publish()`);
const MAY314 = 'If T0 runs out, the printer may still switch to it.', PETG314 = 'Check backup T2: PETG loaded, not PLA', sheet314 = async (p, n) => { await p.js(`dockside.acts.tool(${n})`); await sleep(300); const t = await p.js(`document.querySelector('.dlg').innerText.replace(/\\s+/g,' ')`); await p.tap('Close'); return t; };
for (const [Q, on] of [[POOR314, ''], [`${POOR314}&page&narrow`, ', on a phone']]) await test(`backup: the page of the print says what doesn’t fit${on}`, Q, async (p) => {
  const pic = (name) => (on ? fine(p, `${name}-phone`) : fits(p, name)); if (on) await p.size(390, 844, true);
  await joined314(p); eq(await said314(p), [], 'all of them fit'); const place = () => p.js(`document.querySelector('.print .acts').getBoundingClientRect().top`), top = await place();
  await fil314(p, { 2: 'PETG' }); await p.see(PETG314); eq([await sub314(p), await news314(p)], [`${PETG314} | ${MAY314}`, [`${PETG314}. ${MAY314}`]], 'seen and heard'); await reads(p, PETG314, MAY314); await heard(p, 'button', '2 PETG Backup T0. Check it: PETG loaded'); await pic('backup-petg'); if (await place() - top > 8) throw new Error('Pause went down'); await p.find('STOP');
  // once, and not with every status of the printer.  Nor again when something more urgent has come and gone
  await p.js(`for(let i=0;i<12;i++)setTimeout(()=>{sim.o.extruder.temperature+=.5;sim.publish()},i*200)`); await sleep(2800); eq(await news314(p), [], 'said once');
  await p.js(`sim.o.indx_fan_watch={...sim.o.indx_fan_watch,stopped:['print']};sim.publish()`); await p.see('The print fan isn’t turning'); eq([await sub314(p), await news314(p)], ['The print fan isn’t turning', ['The print fan isn’t turning']], 'the fan comes first'); await p.js(`sim.o.indx_fan_watch={...sim.o.indx_fan_watch,stopped:[]};sim.publish()`); await p.see(PETG314); eq(await news314(p), [], 'not said again');
  // a tap leads to what happens then, and to what helps
  await p.tap(PETG314); await p.see('Switch to T2, then T1. Check T2: PETG loaded'); await p.see('T2 can’t be changed now, so change the filament of T0 before it runs out. To change filament in the active tool, open the Print page.'); await pic('backup-sheet'); await p.tap('Close');
  // the second one, an empty inlet, and a nozzle at which the printer stops
  await fil314(p, { 2: 'PLA', 1: 'PETG' }); await p.see('Check backup T1'); eq(await sub314(p), 'Check backup T1: PETG loaded, not PLA | If T2 runs out, the printer may still switch to it.', 'behind another one'); await p.tap('Check backup T1'); await p.see('Backup for T0'); await p.see('T1 can’t be changed now, so change the filament of T2 before it runs out.'); await p.tap('Close');
  await inlet314(p, 2, false); await p.see('at its inlet'); eq(await sub314(p), `Check backup T2: no filament at its inlet. Also check T1. | ${MAY314}`, 'and both'); eq((await sheet314(p, 0)).includes('Push the filament of T2 back into its inlet, or change the filament of T0 before it runs out.'), true, 'what helps'); await inlet314(p, 2, true); await noz314(p, 2, .8);
  await p.see('0.8 mm nozzle'); eq(await sub314(p), 'Backup T2 can’t take over: 0.8 mm nozzle | If T0 runs out, the print pauses.', 'the printer stops there, and what is behind it is not reached'); await heard(p, 'button', '2 PLA Backup T0. Can’t take over: 0.8 mm nozzle'); await heard(p, 'button', '1 PETG Backup T2. Not reached: T2 can’t take over'); await pic('backup-stops');
  // the dimmed screen, a screen that only looks, a pause, and the end
  await p.js('dockside.acts.dark()'); await p.see('Backup T2 can’t take over: 0.8 mm nozzle'); await heard(p, 'button', /^Wake the screen\. \d+%\. .*Backup T2 can’t take over: 0\.8 mm nozzle$/); await pic('backup-dimmed'); await p.js('dockside.acts.wake()'); await sleep(600);
  await p.js('sim.control=false;dockside.set({})'); await p.see('View only'); await p.tap('Backup T2 can’t'); await p.see('T2 can’t take over: 0.8 mm nozzle'); await p.tap('Close'); await p.js('sim.control=true;dockside.set({})');
  await p.js(`sim.script('PAUSE');0`); await p.see('Paused'); await p.see('Backup T2 can’t take over'); await p.js(`sim.script('CANCEL_PRINT');0`); await p.see('Canceled'); await p.gone('Backup T2 can’t'); eq(await said314(p), ['Canceled'], 'over'); if (on) await p.size(1280, 720, false);
});
await test('backup: put right again, and after a switch the tools are held against what the file asks for', POOR314, async (p) => {
  await joined314(p); await fil314(p, { 2: 'PETG' }); await p.see(PETG314); await fil314(p, { 2: 'PLA' }); await p.gone('Check backup'); eq([await sub314(p), await said314(p)], ['runout_test', []], 'nothing is left of it');
  // T2 goes on with the wrong material, as this printer does.  T1 has what the file asks for: it is not to be held against T2
  await fil314(p, { 2: 'PETG' }); await p.see(PETG314); await p.sim('runout'); await till(p, `sim.o.indx_toolchanger.tool===2&&sim.o.print_stats.state==='printing'&&!sim.o.pause_resume.is_paused`, 25000); await p.gone('Check backup'); await sleep(600);
  eq([await sub314(p), await said314(p), await p.js('sim.o.indx_tool_mapping.gcode_to_tool.slice(0,3)')], ['runout_test', [], [2, 1, -1]], 'a join that is used up is no backup'); eq((await sheet314(p, 1)).includes('Backup for T2 Ready'), true, 'the sheet says the same');
  await fil314(p, { 1: 'TPU' }); await p.see('Check backup T1: TPU loaded, not PLA');   // (and what the file asks for is what it says)
});
await test('backup: a sensor that is off is a fault of its own tool', POOR314, async (p) => {
  await joined314(p); await p.js(`sim.o.indx_filament_sensors.enabled=[true,true,false,true,true,true,true,true];sim.publish()`); await p.see('T2 has no working filament sensor'); eq(await sub314(p), 'T2 has no working filament sensor | If it runs out, the printer won’t switch to T1.', 'which one'); eq((await sheet314(p, 2)).includes('The printer won’t notice when T2 is empty, so change its filament before that.'), true, 'what helps');
  // (T2 is what to look at, for both)
  await fil314(p, { 2: 'PETG' }); await p.see(PETG314); eq(await sub314(p), `${PETG314} | ${MAY314}`, 'T1 has nothing to do with it');
});
await test('backup: the orders of two tools', POOR314, async (p) => {
  await plas(p, [3]); await joined314(p, ['M864 J A1 B3', 'M864 J A2 B0'], 'cable_clip_4x.gcode'); await p.gone('Check backup'); await fil314(p, { 3: 'PETG' }); await p.see('Check backup T3: PETG loaded, not PLA');
  await p.js(`sim.o.indx_filament_sensors.enabled=[true,true,false,true,true,true,true,true];sim.publish()`); await p.see('Also check'); eq(await sub314(p), 'Check backup T3: PETG loaded, not PLA. Also check T2. | If T1 runs out, the printer may still switch to it.', 'the tool whose sensor is off, and not the one behind it');
});
await test('backup: a tool that the file does not use', POOR314, async (p) => { await fil314(p, { 3: 'PLA', 4: 'PETG' }); await joined314(p, ['M864 J A3 B4']); await p.see('Backup T3'); await sleep(400); eq([await said314(p), await sub314(p)], [[], 'runout_test'], 'T3 prints nothing'); await p.js('sim.o.indx_tool_mapping.joins=[[0,4]];sim.publish()'); await p.see('Check backup T4: PETG loaded, not PLA'); });
await test('backup: a printer that looks at the filament itself stops there', 'speed=1&port=needs', async (p) => {
  await joined314(p); await inlet314(p, 2, false); await p.see('Backup T2 can’t take over: no filament at its inlet'); eq(await sub314(p), 'Backup T2 can’t take over: no filament at its inlet | If T0 runs out, the print pauses.', 'an empty inlet'); await inlet314(p, 2, true); await fil314(p, { 2: 'PETG' }); await p.see('Backup T2 can’t take over: PETG loaded, not PLA'); await heard(p, 'button', '1 PLA Backup T2. Not reached: T2 can’t take over'); await fits(p, 'backup-refused');
  // T2 has taken over, and says it has another material then: the next one is held against T2, whatever the file asks for
  await fil314(p, { 2: 'PLA' }); await p.gone('can’t take over'); await p.sim('runout'); await till(p, `sim.o.indx_toolchanger.tool===2&&!sim.o.pause_resume.is_paused`, 25000); await fil314(p, { 2: 'PETG' }); await p.see('Backup T1 can’t take over: PLA loaded, not PETG'); eq(await sub314(p), 'Backup T1 can’t take over: PLA loaded, not PETG | If T2 runs out, the print pauses.', 'held against the tool before it');
  await p.sim('runout'); await p.see('Filament change', 20000); eq(await p.js('[sim.o.indx_toolchanger.tool,sim.o.print_stats.state]'), [2, 'paused'], 'and so it is');
});
await test('backup: on a phone held sideways the page stays where it is', `${POOR314}&page&narrow`, async (p) => {
  await p.size(844, 390, true); await joined314(p); const top = () => p.js(`Math.round(document.querySelector('.print').getBoundingClientRect().top)`), was = await top(); await fil314(p, { 2: 'PETG' }); await p.see(PETG314); eq(await top() - was <= 4, true, 'nothing goes down'); await reads(p, PETG314, MAY314); await fine(p, 'backup-sideways');
  await p.js(`sim.o.indx_fan_watch={...sim.o.indx_fan_watch,stopped:['print']};sim.publish()`); await p.see('The print fan isn’t turning'); eq(await top() - was <= 4, true, 'nor for a fan'); await p.size(1280, 720, false);
});
await test('heard: a short message, STOP that waits for its second tap, and no connection', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); await listen314(p); await p.js(`import('./ui.js').then(m=>m.toast('Saved for later'));0`); await p.see('Saved for later'); eq(await news314(p), ['Saved for later'], 'a short message'); await p.tap('STOP'); await p.see('AGAIN'); eq(await news314(p), ['! Tap again within 4 seconds to shut off the heaters and motors. You won’t be able to resume the print.'], 'at once: it is over in a moment'); await heard(p, 'button', 'Again: STOP the printer');
  await till(p, '!dockside.ui.armed', 6000); await sleep(3000); eq([await said314(p), await p.js('sim.o.webhooks.state')], [[], 'ready'], 'over'); await p.js(`sim.up=false;sim.emit('close')`); await p.see('Printer connection lost'); eq(await said314(p), ['Printer connection lost'], 'no contact'); await p.js('sim.start()');
});
await test('heard: STOP that doesn’t get there, with the keyboard still on it', 'speed=2&scene=print', async (p) => {
  await p.see('Printing'); await spy(p); await listen314(p); await p.js(`fail.push(['emergency_stop','Printer did not answer'])`); await p.focus('.stop'); await p.key('Enter'); await p.see('AGAIN'); await sleep(200); await p.key('Enter'); await p.see('Couldn’t send STOP'); eq([await p.js(`document.activeElement.matches('.stop')`), (await news314(p)).at(-1)], [true, '! Couldn’t send STOP'], 'said, as the focus stays where it is');
});
await test('heard: what is at the top of the print, once, and how the print goes', 'speed=2&scene=print&port=next', async (p) => {
  await p.see('Printing'); await listen314(p); const hot = (o) => p.js(`sim.o.chamber_protection={...${JSON.stringify(o)},get temperature(){return ${o.t}},set temperature(v){}};sim.publish();0`);
  // a number that changes by itself is no other line
  for (const t of [61, 62, 63]) { await hot({ state: 'warning', t }); await p.see(`Chamber at ${t} °C: fans at full speed`); } eq(await news314(p), ['The chamber is too warm: fans at full speed'], 'once'); await hot({ state: 'ok', t: 40 }); await p.gone('Chamber at'); eq(await said314(p), [], 'over');
  await paused434(p); eq((await news314(p)).includes('Paused'), true, 'the pause'); await p.js('sim.hold(3);sim.publish()'); await p.see('Paused with T1, but T3 is in the printhead'); eq(await news314(p), ['Paused with T1, but T3 is in the printhead'], 'the wrong tool');
  await p.js(`sim.hold(1);sim.publish()`); await p.ready('Resume'); await p.tap('Resume'); await p.see('Printing', 20000); await news314(p); await p.js(`sim.o.print_stats.message='Move out of range: 0.000 251.000 0.200';sim.finish('error');sim.publish()`); await p.see('Print stopped due to an error'); await sleep(300); eq([await sub314(p), await news314(p)], ['Move out of range: 0.000 251.000 0.200', ['Print stopped due to an error', 'Move out of range: 0.000 251.000 0.200']], 'an error');
});
await test('heard: a fault that turns around while its dialog is open', 'speed=4&scene=print&port=next', async (p) => {
  await p.see('Printing'); await listen314(p); await p.sim('lost'); await p.see('Return it by hand'); await p.ready('Pick up T1'); const came = await news314(p); eq(came.filter((x) => x.startsWith('! ')).every((x) => x.includes('Keep your hands out of the printer.')), true, 'while it moves'); eq(await said314(p, true), [], 'and that is over');
  await p.js('sim.o.extruder.target=215;sim.publish()'); await p.see('The nozzle heater is on, set to 215 °C'); await sleep(600); eq(await news314(p), ['! The nozzle heater is on, set to 215 °C. Don’t touch the nozzle or the printhead.'], 'at once'); await sleep(1500); eq(await news314(p), [], 'once'); await fits(p, 'heard-lost');
  await p.js('sim.o.extruder.target=0;sim.publish()'); await p.see('Return it by hand'); await sleep(400); eq([await said314(p, true), await news314(p)], [[], []], 'over'); await p.js('sim.o.extruder.target=230;sim.publish()'); await p.see('set to 230 °C'); await sleep(300); eq((await news314(p)).length, 1, 'and again');
});
await test('heard: a tool change that is repeated', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.ready('Try again', 9000); await sleep(600); await listen314(p); await p.js('sim.speed=1'); await p.tap('Try again'); await p.see('Repeating the tool change'); eq((await news314(p)).filter((x) => /Repeating/.test(x)), ['! Repeating the tool change. Keep your hands out of the printer.'], 'at once, and once'); await p.js('sim.speed=8'); await p.see('Printing'); await sleep(400); eq(await said314(p, true), [], 'over');
});
await test('heard: a dock that is measured by hand', 'speed=4&port=next', async (p) => {
  await listen314(p); await p.js(`void sim.script('INDX_DOCK_CALIBRATE DOCK=2').catch(()=>{});0`); await p.see('Push the printhead into dock 2', 20000); await p.ready('Measure dock'); await p.js('news314.length=0;sim.o.stepper_enable.steppers.stepper_x=true;sim.publish()'); await p.see('Don’t push the printhead'); await sleep(400);
  const l = await news314(p); eq([l.includes('! The X and Y motors are on, so the printhead can’t be moved by hand.'), l.some((x) => x.startsWith('Don’t push the printhead')), l.length], [true, true, 2], 'the hand is told to stop');
});
await test('heard: Home, a print that waits for a clear plate', 'speed=4', async (p) => {
  await listen314(p); await p.js(`sim.script('PRINT_AFTER FILE="cable_clip_4x.gcode" HOURS=1');0`); await p.see('is scheduled'); await heard(p, 'button', 'Cancel the scheduled print'); await sleep(300); eq(await news314(p), [], 'that is no warning'); await p.js(`sim.script('PRINT_AFTER CANCEL=1').catch(()=>{});sim.script('PRINT_AFTER FILE="m600_test.gcode" HOURS=1');0`); await sleep(300); await p.sim('print'); await p.see('Printing'); await cancel(p); await p.tap('Close'); await p.see(/m600_test\s+needs a clear plate/); await sleep(400); eq((await news314(p)).filter((x) => x === 'm600_test needs a clear plate'), ['m600_test needs a clear plate'], 'that is, once'); await heard(p, 'button', 'Cancel the scheduled print'); await p.tap('Cancel'); await p.gone('needs a clear plate'); eq(await said314(p), [], 'over');
});
// (found when all of this was gone through once more)
await test('backup: a tool of the file in the middle of an order, and an order that has no part in the print', POOR314, async (p) => {
  // (the clip uses T1 and T2.  T0 prints nothing, so T2 is nobody's backup here, and what counts is who goes on for T2)
  await plas(p, [3, 5]); await joined314(p, ['M864 J A0 B2', 'M864 J A2 B3', 'M864 J A5 B4'], 'cable_clip_4x.gcode'); await fil314(p, { 4: 'PLA' }); await noz314(p, 4, .4); await p.gone('Backup T4'); eq(await said314(p), [], 'all of them fit'); await fil314(p, { 3: 'PETG', 4: 'PETG' }); await p.see('Check backup T3');
  eq(await sub314(p), 'Check backup T3: PETG loaded, not PLA | If T2 runs out, the printer may still switch to it.', 'T4 is no part of it'); await p.tap('Check backup T3'); await p.see('Backup for T0'); await p.see('T3 can’t be changed now, so change the filament of T2 before it runs out.'); await p.tap('Close');
  const five = await sheet314(p, 5); eq([five.includes('Check T4'), five.includes('before it runs out')], [true, false], 'T5 never runs out, so nothing is to be done in time');
});
await test('backup: an empty inlet of an empty tool: nothing is there to be pushed back', POOR314, async (p) => {
  await joined314(p); await inlet314(p, 2, false); await p.see('at its inlet'); eq((await sheet314(p, 0)).includes('Push the filament of T2 back'), true, 'one that holds filament'); await fil314(p, { 2: '---' }); await p.see('Empty'); await sleep(300); const t = await sheet314(p, 0); eq([t.includes('Push the filament'), t.includes('T2 can’t be changed now, so change the filament of T0 before it runs out.')], [false, true], 'one that is empty');
});
await test('backup: beside a long title the warning takes another line and is not cut off', 'speed=.5&port=next', async (p) => {
  await plas(p, [5, 6, 7]); await p.js(`(async()=>{for(const l of ['M864 R','M864 J A1 B5','M864 J A2 B6','M864 J A6 B7','SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"'])await sim.script(l)})();0`); await p.see('Backup T6', 20000); await fil314(p, { 5: 'PETG', 6: 'PC Blend', 7: 'PETG' });
  await p.see('Check backup T5: PETG loaded, not PLA. Also check T6 and T7.'); await p.see('Preparing to print'); await fits(p, 'backup-preparing'); await reads(p, 'If T1 runs out, the printer may still switch to it.'); eq(await p.js(`(()=>{const l=document.querySelector('.late'),r=l.getBoundingClientRect();return[[...l.children].every((x)=>x.scrollWidth<=x.clientWidth),r.top>=0&&r.bottom<=document.querySelector('.print').getBoundingClientRect().top]})()`), [true, true], 'whole, and between the edge and the picture');
});
await test('heard: a question of the setup about a dock, when the motors come on', 'speed=8&scene=fresh', async (p) => {
  await p.see('Setup starts with a self-test', 20000); await p.tap('Calibration only'); await p.see('Calibrate the printer'); await p.tap('One step'); await p.see('Which step?'); await p.tap('Close'); await p.js(`sim.script('CALIBRATE_PRINTER STEP=docks');0`); await p.see('2 of 9: Docks'); await p.tap('Start'); await p.see('Push the head into dock 0', 30000); await p.ready('Measure'); await listen314(p); eq(await said314(p, true), [], 'a hand may go in');
  await p.js('sim.o.stepper_enable.steppers.stepper_x=true;sim.publish()'); await p.see('Keep your hands out of the printer. The X and Y motors are on.'); await sleep(300); eq(await news314(p), ['! Keep your hands out of the printer. The X and Y motors are on.'], 'it is told to stop'); await sleep(1500); eq(await news314(p), [], 'once');
});
await test('heard: a head that is moved away from its dock, when the printer works again', 'speed=5&port=next', async (p) => {
  await p.js(`sim.script('INDX_DOCK_CALIBRATE DOCK=5').catch(()=>{});0`); await p.see('Push the printhead into dock 5', 20000); await p.js(`sim.script('INDX_DOCK_ABORT').catch(()=>{});0`); await p.see(/Move the printhead away from dock\s5/); await p.ready('It’s in the middle'); await listen314(p);
  await p.js('sim.o.indx_toolchanger.busy=true;sim.publish()'); await p.see('The printer is still working. Keep your hands out of it.'); await sleep(300); eq(await news314(p), ['! The printer is still working. Keep your hands out of it.'], 'at work');
  await p.js('sim.o.indx_toolchanger.busy=false;sim.o.stepper_enable.steppers.stepper_x=true;sim.publish()'); await p.see('The X and Y motors are on.'); await sleep(300); eq((await news314(p)).at(-1), '! The X and Y motors are on. Turn them off before you touch the printhead.', 'the motors');
});
await test('heard: a recovery that the printer refuses', 'speed=4&scene=print&port=next', async (p) => {
  await p.see('Printing'); await spy(p); await p.sim('lost'); await p.see('Return it by hand'); await p.js(`fail.push(['SCREEN_PICK','Dock 1 looks empty'])`); await p.ready('Pick up T1'); await listen314(p); await p.tap('Pick up T1'); await p.see('Dock 1 looks empty'); await sleep(300); eq([await news314(p), await calls(p, '/SCREEN_PICK/')], [['! Dock 1 looks empty'], ['SCREEN_PICK TOOL=1']], 'why nothing happens');
});
await test('heard: STOP in a print is that, and no error of the print', POOR314, async (p) => {
  await joined314(p); await fil314(p, { 2: 'PETG' }); await p.see(PETG314); await news314(p); await p.tap('STOP'); await p.see('AGAIN'); await sleep(200); await p.tap('Again: STOP the printer'); await p.see('Emergency stop activated'); await till(p, `dockside.s.p.print_stats.state==='error'`); await sleep(600);
  eq((await news314(p)).filter((x) => !/^! Tap again|^STOP sent/.test(x)), ['Emergency stop'], 'one thing'); eq(await said314(p), ['Emergency stop'], 'and nothing of a print that is over');
});
await test('heard: a filament change that the printer begins, and one that has stopped', 'speed=4&scene=print&port=next', async (p) => {
  const LINE = 'The filament change isn’t finished'; await p.see('Printing'); await listen314(p); await changing(p); await sleep(300); const l = await news314(p); eq([l.includes(LINE), l.includes('Paused'), l.some((x) => x.startsWith('Filament change'))], [false, true, true], 'it has only begun');
  await p.tap('Continue'); await p.see('Purge more', 20000); await sleep(600); await p.js('sim.fails=true'); await p.tap('Resume print'); await p.see('Operation failed', 10000); await news314(p); await p.tap('Close'); await p.see(LINE); await sleep(300); eq((await news314(p)).filter((x) => x === LINE), [LINE], 'and now it has stopped');
});
await test('heard: any dialog that comes up while the keyboard is on STOP', 'speed=4&scene=print&port=next', async (p) => {
  await p.see('Printing'); await spy(p); await p.focus('.stop'); await listen314(p); await p.js(`fail.push(['SET_LED','No such light']);dockside.acts.light(1);0`); await p.see('No such light'); await sleep(300); eq([await p.js(`document.activeElement.matches('.stop')`), await news314(p)], [true, ['Printer rejected the command']], 'a refusal'); await p.tap('OK');
  await p.focus('.stop'); await p.sim('lost'); await p.see('fell off'); await sleep(300); const l = await news314(p); eq([await p.js(`document.activeElement.matches('.stop')`), l.some((x) => /^! .*fell off/.test(x))], [true, true], 'a nozzle that is lost');
});
await test('heard: a dialog of a print that has ended meanwhile takes the focus to what it says now', 'speed=4&scene=print', async (p) => {
  await p.see('Printing'); await p.focus('[data-act=adjust]'); await p.key('Enter'); await p.see('Adjust this print'); await p.focus('.dlg .acts .btn'); eq(await p.at(), 'Done', 'on a button of it'); await p.js(`sim.script('CANCEL_PRINT');0`); await p.see('That print has ended'); await sleep(300); eq(await p.at(), 'That print has ended', 'the title');
});
for (const [Q, on] of [['speed=4', ''], ['speed=4&page&narrow', ', on a phone']]) await test(`Home: a printhead that stopped on a heat fault${on}`, Q, async (p) => {
  if (on) await p.size(390, 844, true); const latch = (l) => p.js(`sim.o.indx_head=${l === undefined ? '(({latched_faults,...x})=>x)(sim.o.indx_head)' : `{...sim.o.indx_head,latched_faults:${JSON.stringify(l)}}`};dockside.s.p.indx_head=sim.o.indx_head;sim.publish();dockside.set({})`), LINE = 'The printhead stopped on a heat fault'; await p.see('T3 in printhead'); await listen314(p);
  await latch(['nozzle_max_temp']); await p.see(LINE); await reads(p, LINE, 'The nozzle can’t heat until it’s cleared.'); eq(await news314(p), [`${LINE}. The nozzle can’t heat until it’s cleared.`], 'heard'); await (on ? fine : fits)(p, 'home-heat-fault'); await p.tap(LINE); await p.see('nozzle_max_temp'); await p.see('Then run INDX_HEAD_CLEAR_FAULTS in Mainsail.'); eq(await p.js(`[...document.querySelectorAll('.dlg dd.w')].map(x=>x.innerText)`), ['nozzle_max_temp'], 'which one'); await (on ? fine : fits)(p, 'changer-heat-fault');
  await latch(['nozzle_max_temp', 'tpis_ambient_max_temp']); await p.see('until these faults are cleared'); await (on ? fine : fits)(p, 'changer-heat-faults'); eq(await p.js(`(()=>{const d=document.querySelector('.dlg dd.w'),r=document.createRange();r.selectNodeContents(d);return r.getBoundingClientRect().right<=d.closest('dl').getBoundingClientRect().right-10})()`), true, 'both are there to read');
  await latch([]); await p.see('None'); eq((await p.text()).includes('INDX_HEAD_CLEAR_FAULTS'), false, 'cleared'); await p.tap('Close'); await p.see('T3 in printhead'); eq(await said314(p), [], 'nothing left'); await latch(undefined); await sleep(400); eq((await p.text()).includes(LINE), false, 'a printer that doesn’t say'); if (on) await p.size(1280, 720, false);
});
for (const [Q, on] of [[LIVEZ, ''], [`${LIVEZ}&page&narrow`, ', on a phone']]) await test(`315: every button of Adjust has a name of its own, and says what it does${on}`, Q, async (p) => {
  if (on) await p.size(390, 844, true); const set315 = () => p.js(`(async()=>{for(const l of ['M220 S120','M221 S92','SCREEN_LIVE_Z Z=-0.12'])await sim.script(l)})();0`), is = () => p.js('[sim.o.gcode_move.speed_factor,sim.o.gcode_move.extrude_factor,sim.o.gcode_move.homing_origin[2]]');
  await p.see('Printing'); await set315(); await p.tap('Adjust'); await p.see('−0.12 mm');
  for (const n of ['Reset speed to 100%', 'Reset flow to 100%', 'Reset nozzle height to 0 mm', '−0.05 Hold to lower', '−0.01 Lower', '+0.01 Higher', '+0.05 Higher']) await heard(p, 'button', n);
  eq(await p.js(`[...document.querySelectorAll('.dlg button[aria-label]:not(.x)')].filter(b=>!b.getAttribute('aria-label').includes(b.innerText.trim())).map(b=>b.innerText)`), [], 'what is on the button is in its name');
  const offs = async () => (await p.ax()).filter((x) => x.role === 'button' && x.name.startsWith('Reset ')).map((x) => [x.name.split(' ')[1], x.disabled === 'true']); eq(await offs(), [['speed', false], ['flow', false], ['nozzle', false]], 'all three can be pressed');
  await p.tap('Reset flow to 100%'); await sleep(400); eq([await is(), await offs()], [[1.2, 1, -.12], [['speed', false], ['flow', true], ['nozzle', false]]], 'the flow alone'); await set315(); await sleep(400);
  // (and with the keyboard)
  await p.focus('.dlg [data-act="slide-speed"]:not([data-slide])'); eq(await p.at(), 'Reset speed to 100%', 'the focus'); await p.key('Enter'); await sleep(400); eq([await is(), await offs()], [[1, .92, -.12], [['speed', true], ['flow', false], ['nozzle', false]]], 'the speed alone'); await p.tap('Reset nozzle height to 0 mm'); await till(p, 'sim.o.gcode_move.homing_origin[2]===0'); eq(await is(), [1, .92, 0], 'the height alone'); if (on) await p.size(1280, 720, false);
});
for (const [Q, on] of [[LIVEZ, ''], [`${LIVEZ}&page&narrow`, ', on a phone']]) await test(`317: a step that needs a hold says which way it goes and why${on}`, Q, async (p) => {
  const pic = (name) => (on ? fine(p, `${name}-phone`) : fits(p, name)); if (on) await p.size(390, 844, true);
  await p.see('Printing'); await p.js(`dockside.acts.adjust()`); await p.see('This is for this print only. The next print starts at 0 mm.');
  const to = async (z) => { await p.js(`sim.script('SCREEN_LIVE_Z Z=${z}');0`); await till(p, `sim.o.gcode_move.homing_origin[2]===${z}`); await sleep(500); return p.js(`[[...document.querySelectorAll('.zrow .btn')].slice(0,2).map(b=>[b.innerText.replace(/\\s+/g,' '),!!b.dataset.hold]),document.querySelector('.zsay').innerText.startsWith('Hold to go below −0.15 mm. The nozzle could scrape the plate. The next print starts at 0 mm.')]`); }, place = () => p.js(`[...document.querySelectorAll('.zrow .btn,.dlg .acts .btn')].map(b=>Math.round(b.getBoundingClientRect().top))`), was = await place();
  const L5 = ['−0.05 Lower', false], L1 = ['−0.01 Lower', false], H5 = ['−0.05 Hold to lower', true], H1 = ['−0.01 Hold to lower', true];
  eq([await to(-.1), await to(-.11), await to(-.14), await to(-.15), await to(-.16)], [[[L5, L1], false], [[H5, L1], true], [[H5, L1], true], [[H5, H1], true], [[H5, H1], true]], 'by where the step ends'); eq(await place(), was, 'nothing moves under the finger'); await p.find('STOP'); await pic('height-why');
  if (await p.js(`document.querySelector('.dlg .body').scrollHeight>document.querySelector('.dlg .body').clientHeight+1`)) throw new Error('has to be scrolled');
  // a pause of the file alone: nothing can be pressed, so nothing is said of a hold
  await p.js(`sim.script('M25');0`); await p.see('You can change it after you resume the print.'); await sleep(300); eq([await place(), (await p.text()).includes('Hold to go below')], [was, false], 'in a pause'); await dead(p, '−0.01'); await dead(p, '+0.01'); await pic('height-why-paused'); await p.js(`sim.script('M24');0`); await p.see('Hold to go below −0.15 mm');
  // (limits that end above it: no step there, so nothing about a hold)
  await p.js(`sim.o['gcode_macro SCREEN_LIVE_Z'].max_down=.15;sim.publish()`); eq(await to(-.12), [[H5, L1], false], 'out of reach'); await dead(p, '−0.05'); eq(await to(0), [[L5, L1], false], 'at 0 again'); if (on) await p.size(1280, 720, false);
});
await test('names: what a button does and what a mark means is in its name', 'speed=4&port=next', async (p) => {
  await openFile(p, 'cable_clip_4x.gcode', 'cable_clip_4x'); await p.tap('Start later'); await p.see('Clear the plate'); for (const n of ['Start in 5 min', 'Start in 1 h', 'Start in 12 h']) await heard(p, 'button', n); eq(await p.js(`[...document.querySelectorAll('.g5 .btn[aria-label]')].filter(b=>!b.getAttribute('aria-label').includes(b.innerText.trim())).length`), 0, 'with what is on it'); await p.tap('Back');
  await p.js(`dockside.acts.go('control')`); await p.see('Bed'); await heard(p, 'button', 'Bed up'); await heard(p, 'button', 'Bed down'); await heard(p, 'button', 'X plus'); await p.js(`dockside.acts.go('home');sim.o.toolhead.homed_axes='xyz';sim.publish()`); await p.js(`dockside.acts.go('control')`); await sleep(300); const z = await p.js('sim.o.gcode_move.gcode_position[2]'); await p.tap('Bed down'); await sleep(900); eq(await p.js('sim.o.gcode_move.gcode_position[2]') > z, true, 'down is away from the nozzle');
  await p.js(`dockside.acts.go('care');dockside.acts.cal('docks')`); await p.see('Dock'); eq((await p.ax()).filter((x) => x.role === 'button' && /^Dock \d, (-?[\d.]+, -?[\d.]+|not measured)$/.test(x.name)).length, 8, 'docks'); await p.js(`dockside.acts.uncal();dockside.acts.caretab('cal');sim.o.configfile={...sim.o.configfile,save_config_pending:true,save_config_pending_items:{bed_mesh:{points:'1'}}};sim.publish()`); await sleep(400); await heard(p, 'tab', 'Calibration not saved');
  await p.js(`dockside.acts.go('home')`); await p.sim('print'); await p.see('Printing'); eq(await p.js(`[...document.querySelectorAll('.strip [aria-current]')].map(x=>x.dataset.arg)`), [String(await p.js('sim.o.indx_toolchanger.tool'))], 'the tool in the printhead'); await p.tap('4 objects'); await till(p, `!!document.querySelector('.obj.cur')`); eq((await p.ax()).filter((x) => /^Object \d, printing now$/.test(x.name)).length, 1, 'the object that is printed');
});
// --- a message that comes up behind a question ---
// It has a heading of its own and nothing to do with that question, and nobody has read it when that is answered.  So it comes after it
const fanGone = (p) => p.js(`sim.o.indx_heatbreak_fan={...sim.o.indx_heatbreak_fan,stalled:true};sim.publish();0`), unread = (p) => p.js('dockside.s.errors.map(e=>e.title||e.text)');
const NOFAN = 'Heat break fan stopped';
await test('unread: the fan stops while a load asks, and that is said when the load is over', 'speed=4&tools=8&port=next', async (p) => {
  await p.js(`sim.o.filaments.loaded[5]='---',sim.o.indx_filament_sensors.filament_detected[5]=false`); await sleep(400);
  await p.tap('Select'); await p.tap('All empty tools'); await p.tap('Load 2 empty'); await p.tap('Azure Blue'); await p.tap('Load 2 tools');
  await p.see('into tool 5'); await p.see('Filament detected'); await fanGone(p); await sleep(400); eq(await unread(p), [NOFAN], 'it waits behind the question'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes');
  await p.see('into tool 6', 20000); eq(await unread(p), [NOFAN], 'still there'); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes');
  await p.see('Tools 5, 6 are loaded'); await p.see(NOFAN); await p.look('unread-loaded'); await p.tap('OK'); await p.gone(NOFAN); eq(await unread(p), [], 'read'); await p.tap('Done');
});
await test('unread: ... and when a load is aborted', 'speed=4&tools=8&port=next', async (p) => {
  await p.tap('6'); await p.tap('Load'); await p.tap('Azure Blue'); await p.tap('Load tool 6'); await p.see('into tool 6'); await fanGone(p); await sleep(400); await p.tap('Abort'); await p.see(NOFAN, 9000); await p.tap('OK'); await p.gone(NOFAN);
});
// (such a question shows the last message as a line of its own.  So that one is read, if there was time for it, and one before it isn't)
await test('unread: ... and behind a question of the printer that isn’t about a load, once each', 'speed=4&tools=8&port=next', async (p) => {
  const ask = () => p.js(`sim.prompt('Something else',['The printer asks this.'],['Close|RESPOND TYPE=command MSG=action:prompt_end']);0`), hot = () => p.js(`sim.o.chamber_protection={state:'critical',recovery_temp:60,get temperature(){return 71},set temperature(v){}};sim.publish();0`), HOT = 'Chamber too hot';
  await p.see('Ready'); await ask(); await p.see('The printer asks this.'); await fanGone(p); await p.see('small fan on the printhead'); await sleep(200); await hot(); await p.see('The chamber reached 71'); eq((await p.text()).includes('small fan on the printhead'), false, 'only the last one'); await sleep(1300); await p.look('unread-question');
  await p.tap('Close'); await p.see(NOFAN, 5000); eq((await p.text()).includes('The chamber reached 71'), false, 'that one has been read'); await p.tap('OK'); await p.gone(NOFAN); eq(await unread(p), [], 'both');
  // (answered in the moment in which it comes)
  await p.js(`sim.o.chamber_protection={state:'ok',recovery_temp:60,temperature:40};sim.publish();0`); await sleep(400); await ask(); await p.see('The printer asks this.'); await p.ready('Close'); await sleep(600); await hot(); await p.see('The chamber reached 71'); await p.tap('Close'); await p.see(HOT, 5000); await p.tap('OK'); await p.gone(HOT);
});
await test('unread: what the printer refuses itself is said once, by the question that it belongs to', 'speed=4&tools=8&port=next', async (p) => {
  await p.tap('6'); await p.tap('Load'); await p.tap('Azure Blue'); await p.tap('Load tool 6'); await p.see('into tool 6'); await p.see('Filament detected'); await fanGone(p); await sleep(300);
  await p.js(`(()=>{const was=sim.script;sim.script=async(g)=>{if(/_LOAD_FILAMENT/.test(g)){sim.script=was;throw new Error('Not now, says the printer')}return was.call(sim,g)}})()`); await p.tap('Continue'); await p.see('Not now, says the printer'); eq(await unread(p), [NOFAN], 'the other one waits');
  await p.tap('Abort'); await p.see(NOFAN, 9000); eq((await p.text()).includes('Not now'), false, 'and that one is over');
});
// --- 318: what an independent reading of all this found: why something didn't happen stands where it was tried, and only until it is tried again -----
// (refuse: what the printer refuses from now on, null for nothing.  noLook: it doesn't answer what is asked right before a command)
const refusing = (p) => p.js(`(()=>{const w=sim.script,c=sim.call.bind(sim);window.refuse=null;window.noLook=false;sim.script=function(g){if(refuse?.test(g)){const e='Not now, says the printer';sim.respond('!! '+e);return Promise.reject(new Error(e))}return w.call(this,g)};sim.call=(m,a,x)=>noLook&&m==='printer.objects.query'?Promise.reject(new Error('timeout')):c(m,a,x)})()`), NOTNOW = 'Not now, says the printer';
const times = async (p, text) => (await p.text()).split(text).length - 1, dlgName = (p) => p.js(`document.querySelector('.over .dlg #dlg-title')?.textContent||''`);
for (const port of ['next', 'needs']) await test(`said: the heater or the motors stay on after a failed tool change, and the page says why (${port})`, LATE.replace('next', port), async (p) => {
  await runsL(p); await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await refusing(p); await listen314(p);
  await p.js('refuse=/M104 S0/;0'); await p.tap('Turn off nozzle heater'); await p.see(NOTNOW); await p.ready('Turn off nozzle heater'); await sleep(1300); eq([await times(p, NOTNOW), (await news314(p)).filter((x) => x.includes(NOTNOW)).length], [1, 1], 'seen and heard once'); await p.look(`said-heater-${port}`);
  await p.js('refuse=null;0'); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out', 9000); eq([await times(p, NOTNOW), await unread(p)], [0, []], 'over with the next try');
  await p.js('sim.xy(true);sim.publish()'); await p.ready('Turn motors off', 9000); await p.js('refuse=/INDX_DOCK_ASIDE|ASK=1/;0'); await p.tap('Turn motors off'); await p.see(`Motors weren’t turned off. ${NOTNOW}`); await p.ready('Turn motors off'); eq(await times(p, NOTNOW), 1, 'the motors'); await p.look(`said-motors-${port}`);
  await p.js('refuse=null;0'); await p.tap('Turn motors off'); await p.ready('Printhead is out', 12000); eq([await times(p, NOTNOW), await unread(p)], [0, []], 'and that too');
});
await test('said: the look before the heater is turned off gets no answer', LATE, async (p) => {
  await runsL(p); await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await refusing(p); await p.js('noLook=true;0'); await p.tap('Turn off nozzle heater'); await p.see('No command was sent', 9000); eq((await p.text()).includes('Command not sent.'), false, 'said once'); await p.js('noLook=false;0');
  await p.ready('Turn off nozzle heater', 9000); await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out', 9000); eq([await times(p, 'No command was sent'), await unread(p)], [0, []], 'over');
});
for (const [what, q] of [['at rest', 'port=next&speed=8'], ['in a paused print', LATE]]) await test(`said: an unknown nozzle isn’t parked, ${what}`, q, async (p) => {
  if (q === LATE) { await runsL(p); await p.js(`void sim.script('PAUSE')`); await p.see('Paused', 9000); await sleep(800); } else await p.see('Ready');
  await p.js(`window.parks=sim.INDX_PARK_NOZZLE;sim.INDX_PARK_NOZZLE=async()=>{throw new Error('Dock 3 isn’t free')};0`); await p.sim('unknown'); await p.see('Which nozzle is in the printhead'); await sleep(1200);
  const three = async () => { await till(p, `!document.querySelector('.dlg [data-act=guess][data-arg="3"]').disabled`, 9000); await p.js(`document.querySelector('.dlg [data-act=guess][data-arg="3"]').click();0`); await p.ready('Park in dock 3', 9000); await p.tap('Park in dock 3'); };
  await three(); await p.see('Dock 3 isn’t free'); await sleep(2200); eq([await times(p, 'Dock 3 isn’t free'), await dlgName(p)], [1, 'Which nozzle is in the printhead?'], 'why, on its page'); await p.look(`said-unknown-${what}`);
  await p.js('sim.INDX_PARK_NOZZLE=parks;0'); await three(); await p.gone('Which nozzle is in the printhead', 12000); await sleep(800); eq([await dlgName(p), await unread(p)], ['', []], 'parked, and nothing to say');
});
await test('said: a message from before doesn’t come between a tool change and its question about the fan, or its cancel', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.ready('Try again', 9000); await p.js(`sim.respond('!! ${NOTNOW}');0`); await p.see(NOTNOW); await p.js(`window.names=[];new MutationObserver(()=>{const x=document.querySelector('.over .dlg h2')?.textContent||'';if(names.at(-1)!==x)names.push(x)}).observe(document.getElementById('screen'),{childList:true,subtree:true});0`);
  await p.tap('Cancel print'); await p.see('Cancel this print?'); eq([(await p.js('names')).includes('Printer rejected the command'), await unread(p)], [false, []], 'cancel'); await p.tap('Keep printing'); await p.js(`dockside.set({hushed:null});sim.respond('!! ${NOTNOW} again');0`); await p.see(`${NOTNOW} again`);
  await p.js('sim.o.indx_heatbreak_fan={...sim.o.indx_heatbreak_fan,stalled:true};sim.publish();names.length=0;0'); await sleep(400); await p.ready('Try again'); await p.tap('Try again'); await p.see('Is the heat break fan fixed?'); await sleep(500); eq((await p.js('names')).includes('Printer rejected the command'), false, 'try again');
});
// The printer counts itself as at work for half a second after its last move, and it asks before that is over
for (const port of ['next', 'needs']) await test(`said: only what repeats a tool change is called that (${port})`, LATE.replace('next', port), async (p) => {
  await runsL(p); await p.js(`(()=>{const n=sim._TOOL_CHANGE_ASK;sim._TOOL_CHANGE_ASK=async(...a)=>{const e=Date.now()+800;(function f(){sim.o.idle_timeout.state=Date.now()<e?'Printing':'Ready';sim.publish();if(Date.now()<e)setTimeout(f,30)})();return n.apply(sim,a)};window.rep=0;new MutationObserver(()=>{if(/Repeating the tool change/.test(document.getElementById('screen').textContent))rep++}).observe(document.getElementById('screen'),{childList:true,subtree:true,characterData:true})})()`); await listen314(p);
  const none = async (what) => eq([(await news314(p)).filter((x) => /Repeating/.test(x)), await p.js('rep')], [[], 0], what);
  await p.sim('stuck'); await p.ready('Turn off nozzle heater', 9000); await sleep(1000); await none('the change that fails'); await p.js(`(()=>{const c=sim.call.bind(sim);sim.call=async(m,q,k)=>{if(m==='printer.gcode.script')await new Promise(r=>setTimeout(r,900));return c(m,q,k)}})()`);
  await p.tap('Turn off nozzle heater'); await p.ready('Printhead is out', 9000); await sleep(1000); await none('the heater'); await p.js('sim.xy(true);sim.publish()'); await p.ready('Turn motors off', 9000); await p.tap('Turn motors off'); await p.ready('Printhead is out', 12000); await sleep(1300); await none('the motors');
  await p.tap('Later'); await p.js('dockside.acts.light(1);0'); await sleep(1500); await none('the light'); await p.js(`sim.o.idle_timeout.state='Printing';sim.publish()`); await sleep(500); await none('somebody else moves the head'); await p.js(`sim.o.idle_timeout.state='Ready';sim.publish()`); await sleep(400);
  await p.js(`sim.speed=1;void sim.script('INDX_RETRY_CHANGE CHANGE='+sim.o.indx_toolchanger.change_due.number);0`); await p.see('Repeating the tool change'); await p.see('Printing', 30000); await sleep(600); eq((await news314(p)).filter((x) => /Repeating/.test(x)).length, 1, 'another screen repeats it: said once');
});
await test('said: a repeated tool change that fails again is no repeat any more', LATE, async (p) => {
  await runsL(p); await p.sim('nopark'); await p.ready('Try again', 9000); await sleep(500); await listen314(p); await p.js(`sim.speed=1;sim.failsAgain='in';0`); await p.tap('Try again'); await p.see('Repeating the tool change'); await p.ready('Turn off nozzle heater', 20000); await sleep(700);
  eq([(await news314(p)).filter((x) => /Repeating/.test(x)).length, (await said314(p, true)).some((x) => /Repeating/.test(x))], [1, false], 'said once, and over');
});
// The page of a filament change whose nozzle left the bin: Cancel print and Continue change are its own buttons
const leftBin = async (p) => { await p.see('Printing', 30000); await sleep(1200); await changing(p); await p.js('sim.o.indx_nozzle_cleaner.in_cleaner=false;sim.publish()'); await p.ready('Continue change'); await refusing(p); }, cancelNow = async (p) => { await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.tap('Cancel print'); };
const M600S = 'port=next&speed=4&scene=print', INLET = 'Filament detected at the inlet', LOOKED = 'Couldn’t check';
await test('said: a cancel from a filament change that doesn’t go out, and one that the printer refuses', M600S, async (p) => {
  await leftBin(p); await p.js('noLook=true;0'); await cancelNow(p); await p.see('Print not canceled.', 9000); eq([await times(p, INLET), await dlgName(p)], [1, ''], 'on the page, beside what it says of the inlet'); await p.look('said-m600');
  await p.js('noLook=false;refuse=/^CANCEL_PRINT/;0'); await cancelNow(p); await p.see(NOTNOW); eq([await times(p, NOTNOW), await times(p, 'Print not canceled')], [1, 0], 'the next answer'); await p.js('refuse=null;0'); await cancelNow(p); await till(p, `sim.o.print_stats.state==='cancelled'`, 20000); await sleep(1500); eq([await unread(p), await dlgName(p)], [[], ''], 'canceled, and nothing says anything else');
});
await test('said: Continue change that doesn’t go out, and a message about something else that waits', M600S, async (p) => {
  await leftBin(p); await p.js(`(()=>{const c=sim.call.bind(sim);window.locked=true;sim.call=(m,a,x)=>locked&&m==='server.database.post_item'&&/^tool_spools/.test(a.key)?Promise.reject(new Error('database is locked')):c(m,a,x)})();dockside.setSpool(4,{type:'PETG',name:'Signal Yellow',vendor:'',color:'#ffcc00'});0`); await till(p, `dockside.s.errors.some(e=>e.title==='Filament not saved')`);
  eq((await p.text()).includes('Filament not saved'), false, 'that isn’t shown here'); await p.ready('Continue change'); await p.js('noLook=true;0'); await p.tap('Continue change'); await p.see('Filament change not continued.', 9000); eq(await times(p, INLET), 1, 'beside the inlet'); await sleep(300); await p.js('noLook=false;0'); await p.ready('Continue change'); await p.tap('Continue change'); await till(p, `ran.some(l=>/^M600/.test(l))`, 9000); await sleep(400); eq(await unread(p), ['Filament not saved'], 'only what nobody has read is left');
  await p.js('locked=false;0'); await till(p, '!dockside.s.errors.length', 9000);
});
await test('said: a refusal on the page of a question goes with the question, when another screen answers it', M600S, async (p) => {
  await leftBin(p); await p.js('noLook=true;0'); await p.tap('Continue change'); await p.see('Filament change not continued.', 9000); await sleep(1300); await p.js(`noLook=false;0`); await p.js(`void sim.script('CANCEL_PRINT').catch(()=>{});0`); await till(p, `dockside.s.p.print_stats.state==='cancelled'&&!dockside.s.prompt&&!dockside.ui.flow`, 20000); await sleep(1200); eq([await unread(p), await dlgName(p)], [[], ''], 'it is about a change that is over');
});
await test('said: a filament that is saved at last needs no message', 'port=next&speed=4&scene=print', async (p) => {
  await runsL(p); await p.js(`(()=>{const c=sim.call.bind(sim);window.locked=true;sim.call=(m,a,x)=>locked&&m==='server.database.post_item'&&/^tool_spools/.test(a.key)?Promise.reject(new Error('database is locked')):c(m,a,x)})();dockside.setSpool(4,{type:'PETG',name:'Signal Yellow',vendor:'',color:'#ffcc00'});0`);
  await p.see('Filament not saved'); await p.js('locked=false;0'); await p.gone('Filament not saved', 9000); eq([await unread(p), await p.js('sim.spoolsKept[4]?.name')], [[], 'Signal Yellow'], 'saved');
});
// (a load that is put away elsewhere without a word, with a message about something else that waits)
await test('said: a load that ends takes no message about something else as its reason', 'port=next&speed=6', async (p) => {
  const over = () => p.js(`(()=>{const l=sim.o['gcode_macro LOAD_FILAMENT'];l.waiting=false;l.check=false;l.active=false;sim.end();sim.publish()})()`), begin = async () => { await p.js(`void sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA').catch(()=>{});0`); await till(p, `dockside.ui.flow?.state==='ask'`, 30000); }, other = () => p.js(`import('./store.js').then(m=>m.addError('The database is locked.','Filament not saved'));0`);
  await p.see('Ready'); await begin(); await other(); await sleep(400); await over(); await p.see('The printer stopped before this was done', 9000); eq(await times(p, 'The database is locked'), 1, 'the other one comes up itself'); await p.see('Filament not saved'); await p.tap('OK'); await p.tap('Close'); await sleep(400);
  await begin(); await p.js(`sim.respond('!! ${NOTNOW}');0`); await sleep(100); await other(); await over(); await p.see(NOTNOW, 9000); eq(await times(p, 'The printer stopped before this was done'), 0, 'what the printer has refused is the reason'); await p.see('Filament not saved'); await p.tap('OK'); await p.gone('Filament not saved');
});
await test('said: a message behind a question has its heading there', 'speed=4&tools=8&port=next', async (p) => {
  await p.see('Ready'); await p.js(`sim.prompt('Something else',['The printer asks this.'],['Close|RESPOND TYPE=command MSG=action:prompt_end']);0`); await p.see('The printer asks this.'); await fanGone(p); await p.see(`${NOFAN}. The small fan on the printhead`);
});
// The pages about a fan: a hand goes to it only while nothing moves, and when that ends it is said aloud
await test('said: the page of the heat break fan sends nobody to the head of a running print', 'port=next&speed=4&scene=print', async (p) => {
  await runsL(p); await fanGone(p); await sleep(400); await p.js(`dockside.set({sheet:{k:'fan'}})`); await p.see('Pause it before you check the fan.'); eq([(await p.text()).includes('Check the fan for debris'), (await p.text()).includes('Keep your hands out of the printer while it prints.')], [false, true], 'while it prints'); await p.look('said-fan');
  await p.js(`dockside.set({sheet:{k:'m600',tool:1}})`); await p.see('Pause the print and check it first.'); await p.js(`dockside.set({sheet:null});void sim.script('PAUSE')`); await p.see('Paused'); await p.js(`dockside.set({sheet:{k:'fan'}})`); await p.see('Check the fan for debris', 9000);
});
for (const [what, open, sign] of [['heat break fan', `sim.o.indx_heatbreak_fan={...sim.o.indx_heatbreak_fan,stalled:true}`, 'The heat break fan stopped turning'], ['chamber fan', `sim.o.indx_fan_watch={...sim.o.indx_fan_watch,stopped:['chamber']}`, 'The chamber fan']]) await test(`heard: the page of the ${what}, when the printer moves and when the print goes on`, 'port=next&speed=4&scene=print', async (p) => {
  await runsL(p); await p.js(`void sim.script('PAUSE')`); await p.see('Paused'); await sleep(1000); await p.js(`sim.o.extruder.target=0;${open};sim.publish()`); await sleep(500); await listen314(p); await p.tap(sign); await p.see('for debris'); await sleep(800); eq((await news314(p)).filter((x) => x.startsWith('! ')), [], 'at rest it is a page like any other');
  await p.js('sim.creeps=20;0'); await p.see('Keep your hands out'); await sleep(600); eq((await news314(p)).filter((x) => x.startsWith('! ')).length, 1, 'it moves'); await p.js('sim.creeps=0;0'); await p.see('for debris', 9000); await sleep(300); await news314(p);
  // (the printer takes a warning about the others away when the print goes on, and looks again)
  await p.js(`void sim.script('RESUME')`); if (what === 'chamber fan') { await p.see('No fan warning right now', 12000); await p.js(`${open};sim.publish()`); } await p.see('The print is still running', 12000); await sleep(600); eq((await news314(p)).filter((x) => x.startsWith('! The print is still running')).length, 1, 'the print goes on');
});
for (const dark of [false, true]) await test(`heard: the heat break fan stops in a pause${dark ? ', with the screen dimmed' : ''}`, 'port=next&speed=4&scene=print', async (p) => {
  await runsL(p); await p.js(`void sim.script('PAUSE')`); await p.see('Paused'); await sleep(1200); if (dark) { await p.js(`dockside.set({sleep:true})`); await sleep(400); } await listen314(p); await fanGone(p); await sleep(1700); eq((await news314(p)).filter((x) => /heat break fan/i.test(x)), ['The heat break fan stopped turning'], 'once');
});
await test('heard: a warning about a scheduled print isn’t said again when the connection is back', 'speed=4&fdb=on&port=next', async (p) => {
  const roll = JSON.stringify({ type: 'PLA', name: 'Prusament PLA Galaxy Black', vendor: 'Prusament', color: '#2f3137', left: 900, label: 'Roll 1', db: { filament: 'fdb-pla-1', spool: 'sp-1' } }), SAYS = /is now unknown/;
  await p.see('Ready'); await p.js(`dockside.setSpool(2,${roll});0`); await sleep(1200); await p.js(`dockside.set({view:'files',file:'m600_test.gcode'})`); await p.see('Ready to print'); await p.js(`dockside.acts.maptool('0')`); await sleep(300); await p.js(`dockside.acts.mapto('0,2')`); await sleep(200); await p.tap('Done');
  await p.tap('Start later'); await p.see('Clear the plate'); await p.tap('1 h'); await p.see('is scheduled'); await sleep(800); await p.js(`dockside.acts.go('home');0`); await listen314(p); await p.js(`sim.script('SET_FILAMENT_SPOOL TOOL=2').then(()=>0)`); await p.see(SAYS); await sleep(800); eq((await news314(p)).filter((x) => SAYS.test(x)).length, 1, 'said');
  await p.js(`sim.up=false;sim.emit('close')`); await p.see('Printer connection lost'); await sleep(2000); await p.js('sim.start()'); await p.see(SAYS, 20000); await sleep(1500); eq((await news314(p)).filter((x) => SAYS.test(x)), [], 'and not a second time');
});
// On a phone
for (const [w, h] of [[844, 390], [667, 375], [932, 430]]) await test(`said: STOP takes its second tap at its edge too, on a phone of ${w} by ${h} held sideways`, 'speed=2&scene=print&port=next&page&narrow', async (p) => {
  await p.size(w, h); await p.see('Printing'); await spy(p); await sleep(500); const at = await p.js(`(()=>{const b=document.querySelector('.stop').getBoundingClientRect();return [b.right-5,b.top+b.height*.55]})()`), edge = await p.js(`document.querySelector('nav').getBoundingClientRect().right`), left = (what) => p.js(`document.querySelector('${what}').getBoundingClientRect().left`);
  await p.touch(at[0], at[1], 60); await p.see('AGAIN'); await sleep(300); eq(await left('.arm') >= edge, true, 'beside the bar'); await p.touch(at[0], at[1], 60); await till(p, `calls.some(c=>/emergency_stop/.test(c))`, 3000);
});
await test('said: a dialog and a short message stand beside the bar of a phone held sideways', 'speed=2&port=next&page&narrow', async (p) => {
  await p.size(844, 390); await p.see('Ready'); const edge = await p.js(`document.querySelector('nav').getBoundingClientRect().right`), left = (what) => p.js(`document.querySelector('${what}').getBoundingClientRect().left`);
  await p.js(`import('./ui.js').then(m=>m.toast('Saved for later'));0`); await p.see('Saved for later'); eq(await left('.toast') >= edge, true, 'the message'); await p.js(`import('./store.js').then(m=>m.addError('It is just a test'));0`); await p.see('It is just a test'); eq(await left('.dlg') >= edge, true, 'the dialog'); await fine(p, 'said-sideways');
});
for (const [w, h] of [[390, 844], [360, 740]]) await test(`said: the weight of a spool stays in its row, on a phone ${w} wide`, 'speed=4&fdb=on&port=next&page&narrow', async (p) => {
  await p.size(w, h); await p.see('Ready'); for (const n of [1, 2]) await p.js(`dockside.setSpool(${n},${JSON.stringify({ type: 'PLA', name: 'Prusament PLA Galaxy Black', vendor: 'Prusament', color: '#2f3137', left: 900, label: 'Roll 1', db: { filament: 'fdb-pla-1', spool: 'sp-1' } })});0`); await sleep(1200);
  await p.js(`dockside.set({view:'files',file:'m600_test.gcode'})`); await p.see('Ready to print'); await p.js(`dockside.acts.maptool('0')`); await sleep(300); await p.js(`dockside.acts.mapto('0,2')`); await sleep(200); await p.tap('Done'); await p.see('at last weighing'); await sleep(300); eq(await p.js(`[...document.querySelectorAll('.mrow small')].filter(e=>e.getBoundingClientRect().right>e.closest('.mrow').getBoundingClientRect().right-3).map(e=>e.innerText)`), [], 'inside');
});
// The printer's own setup stopped with the head in a dock: its third question asks for the hand too
for (const q of ['port=next', 'port=414', '']) await test(`said: the setup stopped, and its question sends no hand to a head whose motors are on (${q || 'as before'})`, `speed=6&${q}`, async (p) => {
  const HAND = /push the head/i; await p.see('Ready'); await p.js(`void sim.script('CALIBRATE_PRINTER STEP=docks').catch(()=>{});0`); await p.see('2 of 9: Docks', 20000); await sleep(600); await p.tap('Start'); await p.see('Push the head into dock 0', 30000); await sleep(600); await p.tap('Stop'); await p.see('Calibration stopped'); await p.see(HAND, 9000);
  await p.js('sim.xy(true);sim.publish()'); await p.see('Keep your hands out of the printer.'); eq(HAND.test(await p.text()), false, 'no hand'); await p.look(`said-setup-${q.slice(5) || 'old'}`); await p.js('sim.xy(false);sim.publish()'); await p.see(HAND, 9000); await p.ready('Close'); await p.tap('Close'); await p.gone('Calibration stopped');
});
// The filament that was chosen is known before the record of it can be read again
const slowBase = (p) => p.js(`(()=>{window.bare=0;new MutationObserver(()=>{const t=document.querySelector('.inflow .say')?.innerText||'';if(/(is|are) loaded/.test(t)&&/No color set/.test(t))bare++}).observe(document.getElementById('screen'),{childList:true,subtree:true,characterData:true});const c=sim.call.bind(sim);sim.call=(m,a,x)=>/database/.test(m)?new Promise((r,j)=>setTimeout(()=>c(m,a,x).then(r,j),1200)):c(m,a,x)})()`), feedYes = async (p) => { await p.see('Filament detected', 30000); await sleep(600); await p.tap('Continue'); await p.see('Did filament', 30000); await sleep(600); await p.tap('Yes'); };
await test('said: the filament of a tool that was just loaded has its name at once', 'port=next&speed=6', async (p) => {
  await p.see('Ready'); await p.tap('6 Empty'); await p.tap('Load'); await p.see('Which filament'); await p.tap('PLA'); await p.tap('Azure Blue'); await p.see('Hold to start'); await slowBase(p); await p.tap('Load tool 6'); await feedYes(p); await p.see('is loaded', 30000); await p.see('Azure Blue'); await sleep(3000); eq(await p.js('bare'), 0, 'never without its color');
});
await test('said: ... and each of several', 'port=next&speed=6', async (p) => {
  await p.see('Ready'); await p.js(`sim.o.filaments.loaded[5]='---',sim.o.indx_filament_sensors.filament_detected[5]=false;sim.publish();0`); await sleep(500); await p.tap('Select'); await p.tap('All empty tools'); await p.tap('Load 2 empty'); await p.tap('Azure Blue'); await sleep(300); await slowBase(p); await p.tap('Load 2 tools');
  for (const n of [5, 6]) { await p.see(`into tool ${n}`, 30000); await feedYes(p); } await p.see('are loaded', 30000); await sleep(3000); eq(await p.js('bare'), 0, 'none without its color');
});
// NEEDS.md 47: it goes by back_at_least, also where the exact length is unknown
await test('said: a pull of a tap goes by what the filament is back at least, also where the rest is unknown', 'speed=6&port=needs', async (p) => {
  await p.see('Ready'); await openFeed(p); await hot(p, 230); await p.ready('Retract'); await p.js(`sim.o.indx_auto_retract={...sim.o.indx_auto_retract,retracted:Array(8).fill(null)};sim.publish();0`); await sleep(500); const n = (await ran(p, '/SCREEN_FEED/')).length; await p.tap('Retract'); await till(p, `ran.filter(l=>/SCREEN_FEED/.test(l)).length>${n}`); await sleep(1500); eq([/MAX_BACK=50/.test((await ran(p, '/SCREEN_FEED/')).at(-1)), await unread(p)], [true, []], 'it moves');
});
console.log(Object.keys(audits).length ? '\nLook at:' : '\nNothing too small, cut or off the screen');
for (const [k, v] of Object.entries(audits)) console.log(' ', k, v.join(' | '));
process.exit(bad || Object.keys(audits).length ? 1 : 0);
