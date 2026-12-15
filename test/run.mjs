import { open, sleep } from './drive.mjs';
const only = process.argv.slice(2);
let bad = 0;
const audits = {};
async function test(name, query, fn) {
  if (only.length && !only.some((o) => name.includes(o))) return;
  const p = await open(query);
  p.look = async (shot) => { await p.shot(shot); const a = await p.audit(); if (a.length) audits[shot] = a; };
  try { await fn(p); if (p.problems.length) throw new Error(p.problems.join('\n')); console.log('ok    ', name); }
  catch (e) { bad++; console.log('FAILED', name, '\n', e.message); await p.shot('failed-' + name.replace(/\W+/g, '-')); }
  await p.close();
}
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };

await test('home, 8 and 4 tools', 'tools=8', async (p) => { await p.see('Galaxy Black'); await p.look('home-8'); });
await test('home with 4 tools', 'tools=4', async (p) => { await p.see('Galaxy Black'); await p.look('home-4'); eq(await p.js(`document.querySelectorAll('.k').length`), 4, 'cards'); });

await test('filament change', 'speed=2', async (p) => {
  await p.tap('4 PETG'); await p.look('tool-sheet'); await p.tap('Change'); await p.see('What goes into tool 4?');
  await p.tap('PLA'); await p.look('filament-spools'); await p.tap('Teal'); await p.see('Hold to start'); await p.tap('0.6 HF'); await p.look('filament-review');
  await p.brush('Change tool 4'); await sleep(300); eq(await p.js('sim.o.extruder.target'), 0, 'a short touch must not start');
  await p.tap('Change tool 4'); await p.see(/heating to 240/); await p.look('change-1-unload');
  await p.see('Pull the old filament out of tool 4'); await p.look('change-2-pull'); await p.tap('Continue');
  await p.see('Push the filament into the tool'); await sleep(550); await p.tap('Continue'); await p.see('sees no filament'); await p.look('change-3-refused');
  await p.see('Filament seen at the inlet'); await p.look('change-3-push'); await p.tap('Continue'); await p.see(/heating to 215/); await p.look('change-4-feed');
  await p.see('Did filament come out'); await p.look('change-5-check'); await p.tap('Feed again'); await p.see(/heating|heater/); await p.see('Did filament come out'); await p.tap('Yes');
  await p.see('Tool 4 is loaded'); await p.look('change-6-done'); await p.tap('Done'); await p.see('Teal');
  eq(await p.js('[sim.o.filaments.loaded[4],sim.o.indx_nozzles.nozzles[4].diameter,sim.db.spools[4].name]'), ['PLA', .6, 'Teal'], 'tool 4');
});
await test('long press and sweep select several', 'speed=4', async (p) => {
  await p.press('1 PLA'); await p.see('Tool 1'); eq(await p.js('[...dockside.ui.sel]'), [1], 'after a long press'); await p.tap('5 TPU'); await p.see('2 tools'); await p.look('home-select'); await p.tap('5 TPU'); await p.see('Tool 1'); await p.tap('Done selecting'); await p.see('Print a file');
  const a = await p.find('0 PLA'), b = await p.find('2 PLA'); await p.fingers([[...Array(14).fill([a.x, a.y]), ...p.line([a.x, a.y], [b.x, b.y])]], 1300); eq(await p.js('[...dockside.ui.sel].sort()'), [0, 1, 2], 'after a sweep');
  await p.fingers([p.line([300, 560], [520, 565])], 200); await p.see('Print a file');
  await p.tap('Select'); await p.tap('All empty'); await p.see('Tool 6');
});
await test('load of all empty tools', 'speed=4&tools=8', async (p) => {
  await p.js(`sim.o.filaments.loaded[5]='---',sim.o.indx_filament_sensors.filament_detected[5]=false`); await sleep(400);
  await p.tap('Select'); await p.tap('All empty'); await p.tap('Load 2 empty'); await p.tap('Azure Blue'); await p.tap('Load 2 tools');
  for (const n of [5, 6]) { await p.see(`into tool ${n}`); await p.see('Filament seen'); if (n === 5) await p.look('load-several'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); }
  await p.see('Tools 5, 6 are loaded'); await p.tap('Done'); eq(await p.js('[sim.o.filaments.loaded[5],sim.o.filaments.loaded[6],sim.db.spools[5].name,sim.db.spools[6].name]'), ['PLA', 'PLA', 'Azure Blue', 'Azure Blue'], 'tools');
});
await test('change of several tools, 4 tools', 'speed=4&tools=4', async (p) => {
  await p.press('1 In head'); await p.tap('2 PLA'); await p.look('home-4-select'); await p.tap('Change 2'); await p.tap('PETG'); await p.tap('Jet Black'); await p.tap('Change 2 tools');
  await p.see('Change the filament of tools 1, 2'); await p.look('change-several'); await p.tap('Continue');
  for (const n of [1, 2]) { await p.see(`into tool ${n}`); await p.see('Filament seen'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); }
  await p.see('Tools 1, 2 are loaded'); eq(await p.js('sim.o.filaments.loaded.slice(0,4)'), ['PLA', 'PETG', 'PETG', 'PETG'], 'loaded');
});
await test('abort, and back by a flick', 'speed=4', async (p) => {
  await p.tap('1 PLA'); await p.tap('Change'); await p.tap('Lipstick Red'); await p.see('Hold to start'); await p.fingers([p.line([400, 400], [640, 405])], 200); await p.see('What goes into'); await p.tap('Lipstick Red');
  await p.tap('Change tool 1'); await p.see('Pull the old'); await p.tap('Abort'); await p.see('Ready');
});
await test('unload and purge', 'speed=4', async (p) => {
  await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await p.see('Still in the tool'); await p.see('It is out'); await p.look('unload-done'); await p.tap('Done');
  await p.tap('2 PLA'); await p.tap('Purge'); await p.tap('Purge tool 2'); await p.see('Purged'); await p.tap('Done');
  await p.press('0 PLA'); await p.tap('5 TPU'); await p.tap('Unload'); await p.tap('Unload 2 tools'); await p.see('Unload tool 0'); await p.see('Unload tool 5'); await p.see('Tools 0, 5 are unloaded'); await p.tap('Done');
});
await test('tool sheet: pick up, nozzle, drag down', 'speed=4', async (p) => {
  await p.tap('2 PLA'); await p.tap('Nozzle 0.4'); await p.look('nozzle'); await p.tap('0.6 HF'); await p.see('Not measured'); await p.fingers([p.line([700, 200], [705, 480])]); await p.gone('In its dock');
  await p.tap('2 PLA'); await p.tap('Pick up'); await p.see('T2 in the head'); await p.tap('2 In head'); await p.tap('Put away'); await p.see('No tool in the head');
});
await test('temperatures, nozzle and bed each on its own', 'speed=4', async (p) => {
  await p.tap('Bed'); await p.look('heat-bed'); await p.tap('PETG'); await p.slide('heat', -0.125); await p.see('Heat to 70°'); await p.tap('Heat to 70°'); await p.see('to 70°'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [0, 70], 'bed alone');
  await p.tap('Nozzle T3'); await p.look('heat-nozzle'); await p.tap('PLA'); await p.tap('Heat to 215°'); await p.see('to 215°'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [215, 70], 'nozzle alone');
  await p.tap('Nozzle T3'); await p.tap('Off'); await p.tap('Turn off'); await p.gone('to 215'); eq(await p.js('[sim.o.extruder.target,sim.o.heater_bed.target]'), [0, 70], 'nozzle off');
});
await test('print, pause, adjust, change, cancel', 'speed=2&scene=print', async (p) => {
  await p.see('cable_clip_4x'); await p.see(/4\d\s*%/); await p.look('print'); await p.tap('Pause'); await p.see('Paused'); await p.look('print-paused'); await p.tap('Resume'); await p.see('Pause');
  await p.tap('Adjust'); await p.slide('speed', .2); await p.see('120%'); await sleep(300); eq(await p.js('sim.o.gcode_move.speed_factor'), 1.2, 'speed'); await p.look('print-adjust'); await p.tap('100%'); await p.tap('Done');
  await p.tap('Change T'); await p.look('print-change'); await p.tap('Change filament'); await p.see('55 mm back'); await p.look('m600-swap'); await p.see('No filament at the inlet'); await p.see('Filament seen'); await p.tap('Continue'); await p.see('come out clean'); await sleep(500); await p.look('m600-check'); await p.tap('Resume print');
  await p.see('Printing'); await p.tap('Cancel print'); await p.look('print-cancel'); await p.tap('Cancel print'); await p.see('Cancelled'); await sleep(400); await p.tap('Close'); await p.see('Ready');
});
await test('pinch on the picture and the bed, skip an object', 'speed=2&scene=print', async (p) => {
  await p.see('4 objects'); await p.tap('Larger picture'); await p.look('view-picture'); await p.pinch(700, 400, 120, 420); const k = await p.js('dockside.ui.zoom.k'); if (k < 3 || k > 4) throw new Error('pinch gave ' + k); await p.look('view-zoomed');
  await p.fingers([p.line([700, 400], [560, 330])]); await p.pinch(700, 400, 500, 80); eq(await p.js('dockside.ui.zoom.k'), 1, 'pinched back');
  await p.tap('Bed'); await p.see('came loose'); await p.look('view-bed'); await p.tap('2'); await p.see('Object 2'); await p.look('view-object'); await p.brush('Skip this object'); eq(await p.js('sim.o.exclude_object.excluded_objects.length'), 0, 'short touch'); await p.tap('Skip this object'); await p.see('is skipped'); await p.look('view-skipped');
  await p.tap('Back'); await p.see('3 objects');
});
await test('runout while on another page', 'speed=3&scene=print', async (p) => { await p.see('Printing'); await p.tap('Control'); await p.see('locked while a print runs'); await p.look('control-printing'); await p.tap('Care'); await p.sim('runout'); await p.see('Filament change, tool'); await p.look('runout'); });
await test('files, start, finish', 'speed=3', async (p) => {
  await p.tap('Files'); await p.see('fan_duct'); await sleep(300); await p.look('files'); await p.pinch(700, 400, 400, 180); await p.look('files-small'); if (await p.js('dockside.ui.cols') < 5) throw new Error('pinch on the files'); await p.pinch(700, 400, 100, 420); eq(await p.js('dockside.ui.cols'), 2, 'columns'); await p.js('dockside.set({cols:4})'); await p.press('runout_test'); await p.see('Start later'); await p.look('file-menu'); await p.tap('Delete'); await p.see('gone from the printer'); await p.tap('Delete'); await p.gone('runout_test'); await p.tap('checker8_clean'); await sleep(250); await p.look('file-mismatch'); await p.tap('Back'); await p.tap('cable_clip_4x'); await sleep(250); await p.look('file-ready');
  await p.tap('Start later'); await p.look('later'); await p.tap('2 h'); await p.see('starts later'); await p.look('home-later'); await p.tap('Cancel it'); await p.gone('starts later');
  await p.tap('Print a file'); await p.tap('cable_clip_4x'); await p.tap('Start print'); await p.see('Getting ready'); await p.look('print-heating'); await p.see('Printing', 40000); for (let i = 0; i < 5; i++) { await p.sim('skip'); await sleep(250); } await p.see('Finished'); await p.look('print-finished'); await p.tap('Print again'); await p.see('Start print');
});
await test('prompts: autoload and waste bin', 'speed=3', async (p) => {
  await p.sim('push'); await p.see('Load it as'); await p.look('prompt-autoload'); await sleep(500); await p.tap('PC'); await p.see('Load PC into tool 6'); await p.see('Filament seen'); await p.tap('Continue'); await p.see('Did filament'); await sleep(500); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await p.tap('Done');
  await p.sim('binfull'); await p.see('The waste bin is full'); await p.look('prompt-bin'); await sleep(500); await p.tap('Later'); await p.see('Ready'); await p.sim('binfull'); await p.see('waste bin is full'); await sleep(500); await p.tap('Emptied'); await p.see('Ready'); eq(await p.js('sim.o.save_variables.variables.wastebin_fill'), 0, 'fill');
});
await test('a prompt from before the screen started', 'speed=2', async (p) => { await p.js(`sim.up=false; sim.scenarios.push(); sim.emit('close'); sim.start()`); await p.see('Load it as'); });
await test('cold pull', 'speed=6', async (p) => {
  await p.tap('Care'); await p.look('care'); await p.tap('Cold pull'); await p.look('cold-pick'); await p.tap('T1'); await p.see('Unload the tool'); await p.look('cold-1'); await sleep(500);
  for (const w of ['Remove the PTFE', 'Filament check', 'Flush next', 'Did melted PLA', 'Ready to pull', 'Remove the filament manually', 'successfully completed']) { await p.tap('Continue'); await p.see(w, 40000); await sleep(520); if (/Ready to pull/.test(w)) await p.look('cold-pull'); }
  await p.tap('Finish'); await p.see('Tool offsets');
});
await test('faults: lost and unknown nozzle', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('lost'); await p.see('fell off the head'); await p.look('fault-lost'); await p.tap('It is in dock'); await p.gone('fell off'); await p.see('Paused'); await p.tap('Resume'); await p.gone('Paused'); await p.look('print-resumed');
  await p.tap('Cancel print'); await p.tap('Cancel print'); await p.see('Cancelled'); await sleep(400); await p.tap('Close'); await p.sim('unknown'); await p.see('Which nozzle'); await p.tap('3'); await p.look('fault-unknown'); await p.tap('Put it into dock 3'); await p.see('No tool in the head');
});
await test('faults: shutdown, stop, connection', 'speed=3&scene=print', async (p) => {
  await p.see('Printing'); await p.sim('shutdown'); await p.see('Timer too close'); await p.look('fault-shutdown'); await p.tap('Restart the printer'); await p.see('is starting'); await p.see('Ready');
  await p.tap('STOP'); await p.see('Tap STOP again'); await p.look('stop-armed'); await p.see('STOP'); await sleep(4200); eq(await p.js('sim.o.webhooks.state'), 'ready', 'one tap must not stop');
  await p.tap('STOP'); await p.tap('AGAIN'); await p.see('STOP was pressed'); await p.look('stop-done'); await p.tap('Restart the printer'); await p.see('Ready');
  await p.sim('offline'); await p.see('No connection'); await p.look('fault-offline'); await p.see('Ready');
});
await test('stop works inside a flow', 'speed=1', async (p) => { await p.tap('1 PLA'); await p.tap('Unload'); await p.tap('Unload tool 1'); await p.see(/Unloading/); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('STOP was pressed'); });
await test('control: home, map, arrows, fans', 'speed=4', async (p) => {
  await p.tap('Control'); await p.look('control-move'); await p.tap('Home Hold'); await p.gone('Not homed'); await p.tap('X plus'); await p.see('135.0'); await p.look('control-homed');
  const at = await p.js(`(()=>{const r=document.querySelector('.bed .area').getBoundingClientRect();return[r.x+r.width*.25,r.y+r.height*.25]})()`);
  await p.touch(...at, 80); await sleep(400); eq(await p.js('Math.round(sim.o.gcode_move.gcode_position[0])'), 135, 'a tap must not move'); await p.touch(...at, 650); await sleep(1200); const [x, y] = await p.js('sim.o.gcode_move.gcode_position'); if (Math.abs(x - 64) > 4 || Math.abs(y - 152) > 4) throw new Error(`the head is at ${x} ${y}`); await p.look('control-sent');
  await p.fingers([p.line([1100, 45], [850, 45])], 200); await p.see('Part cooling'); await p.slide('chamber', .6); await p.see('60%'); await sleep(400); eq(await p.js('sim.o["fan_generic chamber_fans"].speed'), .6, 'fans'); await p.look('control-air');
});
await test('care', 'speed=6', async (p) => {
  await p.tap('Care'); await p.tap('Tool offsets'); await p.look('measure'); await p.tap('Measure T4'); await p.see('The offsets are measured', 30000); await p.look('measured'); await p.tap('Save'); await p.see('All measured'); await p.tap('This printer'); await p.look('about');
});
console.log(Object.keys(audits).length ? '\nLook at:' : '\nNothing too small, cut or off the screen');
for (const [k, v] of Object.entries(audits)) console.log(' ', k, v.join(' | '));
process.exit(bad ? 1 : 0);
