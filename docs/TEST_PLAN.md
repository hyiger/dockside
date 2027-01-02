# Test plan

What to try before a version of Dockside counts as tested: every feature once, on the simulated printer, and
what only a real printer can show, on a real one. It goes from what can break nothing to what can break
something.

- [SAFETY.md](SAFETY.md) says which rules keep hands, tools and prints safe. This plan doesn't repeat them.
- [NEEDS.md](../NEEDS.md) says what each feature needs from the printer.
- [#249](https://github.com/hyiger/dockside/issues/249) says when Dockside counts as stable. This plan supplies
  its hardware part and its record.

**Where it stands (2026-12-31).** [README.md](../README.md#tell-me-what-you-think) says what has run on a real
printer, when, and with which version: Dockside is in use on one, on the display and in a browser. None of that was
noted by the cases of this plan, and no session is recorded in the form of part 9 yet. So every case at a printer
is still to be done, also one that has worked in everyday use.

## Contents

1. [Where a test runs](#1-where-a-test-runs)
2. [Order, and when to stop](#2-order-and-when-to-stop)
3. [Before a session at the printer](#3-before-a-session-at-the-printer)
4. [Automated tests](#4-automated-tests)
5. [Test cases](#5-test-cases)
6. [The first session at the printer](#6-the-first-session-at-the-printer)
7. [When a version passes](#7-when-a-version-passes)
8. [What this plan can't show](#8-what-this-plan-cant-show)
9. [Record of a run](#9-record-of-a-run)

## 1. Where a test runs

| Code | Where | Address | What it can show |
| --- | --- | --- | --- |
| **A** | automated | `npm test` | that the rules hold, also in odd orders. No printer, no finger |
| **S** | simulator, by hand | `/app/?speed=4` | that a person finds the way, and that the words are right |
| **L** | printer, looking only | `/app/?printer=<host>:7125` | that Dockside reads this printer correctly. Sends nothing that changes something |
| **R** | printer, from a browser | the same with `&control=1`, or `http://<printer>.local/dockside/` | that the commands do what the page says |
| **D** | printer, on the display | the Raspberry Pi's screen | touch, light, sleep, load on the processor |
| **P** | phone | the [public demo with `?narrow`](https://hyiger.github.io/dockside/app/?narrow), then `http://<printer>.local/dockside/` | one column, a real finger, a real phone browser |

In the tables of part 5, *Where* lists every place where the case has to pass. **R** can be done at the display
(**D**) instead, but not the other way round.

**Printers to simulate.** Do the cases marked ◆ with each of these. All others: the first one is enough. (A number alone, such as
#415, is a pull request of the Klipper port, here and in the cases.)

| Address | Printer |
| --- | --- |
| `/app/` | 8 tools, the port before #414 |
| `/app/?tools=4` | 4 tools |
| `/app/?port=old` | has a safety check that knows only prints of a file (the macros from before 2026-12-20) |
| `/app/?port=414` | knows whose tool assignments it has |
| `/app/?port=415` | also knows in which dock the head was left (#415) |
| `/app/?port=next` | notes what a tool gets when its load feeds, and asks for the spool itself (#417, #418) |
| `/app/?port=needs` | also looks itself, when a command runs, whether it is still for this print, this height and this filament (#493 to #495, `NEEDS.md`, 44 to 48) |
| `/app/?port=asks` | also looks whether it is still for that plate, that pause, that version of the file and that filament: the port since hyiger/coreone-indx-klipper#509, #510 and #511 (`NEEDS.md`, 49 to 52) |
| `/app/?port=fan` | also refuses a *Resume* itself while the heat break fan is known to stand still, and what is for a tool that has another nozzle by then: the port since hyiger/coreone-indx-klipper#523 (`NEEDS.md`, 53 and 54) |
| `/app/?port=back` | also brings back an offer to load that was covered, takes PCTG for no PC, keeps a heater test that was refused, takes a chamber sensor that says 0 for one without a reading, and counts filament that left in a print when it comes back: the port since hyiger/coreone-indx-klipper#585 to #590. The newest |
| `/app/?port=next&fdb=on&reader=1` | `next` with Filament DB switched on and an NFC reader for spools (hyiger/coreone-indx-klipper#423) |
| `/app/?keep=0` | doesn't keep the tools of a scheduled print. Dockside has to say so in LATE-1 |

Other addresses that a case may name: `?runout=m600`, `?fdb=on`, `?fdb=none`, `?scene=print` (a print runs), and
`?narrow`, which gives the simulated printer the layout of a phone in a small window. Without it a phone shows the whole
display, shrunk. The buttons under *Simulate an event*, below the simulated screen, cause the faults. With `?narrow` they aren't there.

## 2. Order, and when to stop

Each stage needs the one before it.

| Stage | What | Passes when |
| --- | --- | --- |
| 1 | Automated tests (part 4) | all pass, or each failure has an issue that says why it may stay |
| 2 | All **S** and **P** cases in the simulator | no way is blocked, no text is wrong |
| 3 | All **L** cases | what is shown agrees with Mainsail and with the printer in front of you |
| 4 | **R**, cold: STOP, home, moves, tools | the first session (part 6) passes from its first step to its last |
| 5 | **R**, hot: heat, filament, cleaning | nothing unexpected moved or stayed hot |
| 6 | **R**: calibration, one step at a time | the results agree with those from the printer's own screen |
| 7 | **R**: prints, short and with one tool first | the prints are good |
| 8 | **D**: the display, and a long print beside it | no restart of the page, no Klipper error |

**Stop the session** and write an issue before going on when:

- something moves or heats that the page didn't say, or that nobody held a button for;
- STOP doesn't stop, or the page says that it did and it didn't;
- the page asks for hands in the printer while something moves or a motor is on;
- Klipper shuts down for a reason that you don't know.

**Only in the simulator, never at the printer:** a nozzle that falls off, a dock measurement that fails, two
screens that send at the same moment, a connection that is cut while something moves, a scheduled print whose
time comes while hands are in the printer, and STOP during a tool change.

## 3. Before a session at the printer

- [ ] Stage 1 and 2 passed **for the version that is on the printer**. The port's image and its
      installer put a fixed commit of Dockside there (`coreone/host/dockside-web.sh`), which can be older than `main`.
- [ ] Versions noted: Dockside (**Settings**, **About and messages**: the number and the stamp behind it), Klipper port, Moonraker, both boards.
- [ ] Somebody stands at the printer for the whole session, the reset button within reach.
- [ ] Mainsail is open on a second device, to compare and to stop.
- [ ] Every nozzle is in its dock, the printhead is empty, the bed is clear.
- [ ] `printer.cfg` and Klipper's saved values are backed up. A calibration from Dockside overwrites them.
- [ ] A copy of the Moonraker database entry `dockside` is kept, if your own filaments are in it.
- [ ] No print is scheduled, and nobody else sends one.
- [ ] For stage 5 and later: filament that you can waste, an empty waste bin.

## 4. Automated tests

    node serve.mjs            # in another window
    npm test

Every part is started, whatever the one before it did. At the end each has a line: *passed*, *failed*, *look at* (no test
failed, but something on a picture is cut or too small) or *not run*, and why. It ends with 0 only when all have run and
passed. `PARTS=4 npm test` does the long ones in four parts side by side, and `node test/all.mjs rules cache` only those two.

GitHub runs all of it for each pull request and for `main` ([.github/workflows/tests.yml](../.github/workflows/tests.yml)), on
Linux. *Stamp, rules and display program* is the check that a merge can be made to wait for, in the repository's settings.
The browser tests can be added there once they pass reliably on GitHub's computers.

| Part | What it holds |
| --- | --- |
| `node stamp.mjs --check` | every file of the app has the stamp of this version |
| `test/rules.mjs` | each rule of `app/rules.js`, without a browser |
| `test/driver.mjs` | the test driver itself, `test/all.mjs`, which runs the parts, and that the server for development goes on after an address that it can't read |
| `test/run.mjs` | every page and flow, in the browser. `node --experimental-websocket test/run.mjs 232: "cold pull"` runs only the tests with these words. Words that no test has are an error |
| `test/order.mjs` | what stays true in any order of the events that it draws, and that the page then has a way on: it is pressed on the page that is there, or on Home, until the printer homes. Drawn are this screen, another one, a computer, a hand, STOP with a new start of Klipper, a print that is paused, a scheduled one whose time comes, and a connection that is lost or silent. Not drawn, and left to `test/socket.mjs`: a page that is loaded anew, and a second page. Not judged: spools, sensors, offsets, fans and what a page says of them, and in a silence anything but a hand at a dock. A failure prints its number, to run it again, and what the printer refused, what it waits for and which buttons there were. Three sequences have a page that is made wrong, and have to fail |
| `test/socket.mjs` | connection, a second screen, view only, against a false Moonraker |
| `test/cache.mjs` | a new version reaches a browser that has the old one |
| `pi/test_kiosk.py` | the program that runs the display, and a copy of its installer with stand-ins for the system |

For a version to be released, also:

- [ ] `npm run test:newest`: `test/run.mjs` once more, with the newest printer (`PRINTER=back`). A test that names no printer runs with
      the one from before #414 otherwise ([SAFETY.md](SAFETY.md), "What the port closes by itself"). `PARTS=4` does it in four parts.
- [ ] `test/order.mjs 1000..1100`: numbers that aren't among the fixed ones, and the same with `--414`, `--415`, `--next`, `--needs`, `--asks`, `--fan` and `--back`.
- [ ] A look at every picture in `shots/`: nothing cut off, nothing on top of something else.

Tests that fail only when several run beside each other, and pass alone, are noted but don't hold a version up.

**On Linux** the browser goes on with what a finger has thrown, for up to two seconds and also where nothing on the page moves. A
finger that comes down in that time stops it, and the browser makes no tap of that (Chrome 158 and 159). So the page presses by
itself when that finger lifts (`soft` in `app/gestures.js`, the tests that begin with `359:`). On a page or a list that glides, or
has just come to its end, the first tap still only stops it. NAV-3 shows whether a person notices any of it. The test driver waits for
a second there after each drag. A list also glides further there than on a Mac, so a test has to look what is in sight once it
rests. On a Mac `--enable-features=ExperimentalFlingAnimation` makes Chrome glide as on Linux.

## 5. Test cases

*Automated* names words for `test/run.mjs`. Those for another file come last, behind its name: in `test/socket.mjs`: `304:`. A dash means that nobody tests it but you.
**Bold** words are on the screen. *Hold* is a press of 0.6 seconds.

### Getting around

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| NAV-1 | Open each of **Home**, **Files**, **Control**, **Care**, **Settings** | The page opens at once, the bar shows where you are, nothing is cut off | S L D P | `home, 8 and 4 tools` |
| NAV-2 | Open a window, close it with the ×, by pulling it down, and with a tap beside it | It closes each time, and nothing was sent | S D P | `abort, and back by a flick` |
| NAV-3 | Pull a window down with a quick flick, and tap another page in the bar **right after it**. The same after a drag on the **Brightness** bar | The tap counts. The display runs Chromium on Linux, which makes no tap of it, so the page presses by itself (see part 4) | D | `359: the tap right after a flick` |
| NAV-4 | Tap a *Hold* button briefly, hold it and slide off, hold it to the end | Only the last one does something, and once | S D P | `every button that is held is tied to what it showed` |
| NAV-9 | Press **Pause** and a move arrow for a second and let go, also with the finger half beside the button. The same, and slide off before you let go | The first counts, once. The second does nothing | S D P | `360:` |
| NAV-10 | Tap twice in one place, as quickly as you can: **Delete** and **Start later** of a file, **Later** on a question with another one below it, **Retry STOP** (switch the network off, then STOP), and the dark display where **Pause** and a move arrow are. Go on tapping there. Then type a temperature and a name, and tap a step and an arrow quickly | The second tap does nothing, and what came up is still there. Half a second later it can be pressed. Somebody who goes on tapping presses it after one and a half seconds. Every key, step and arrow counts | S D P | `356:` `358:` `361:` `410:` `356 to 410:` |
| NAV-5 | Use the whole demo with the keyboard only: Tab, arrows, Enter, Escape. **Sleep now** too, and then wake the screen with any key, once held down, and once with **Enter** pressed twice, quickly, while a move arrow has the focus. Then three times on **STOP** | Every button can be reached, a dashed line shows which button, bar or object on the bed has the focus, also on the tool in the printhead and on what is selected or chosen (a title that has it shows none), a held Enter is a hold. A short one, and the space bar, say that. After a page opens or the pressed button is gone, a second Enter presses nothing. The key that wakes the screen does nothing else, nor does a second quick one, and the focus is where it was. **STOP** stops the printer with the third press | S | `with the keyboard`, `415:` `385:` `388:` `414:` |
| NAV-6 | Go through **Home**, a load, a calibration and a print with a screen reader | Names, states and choices are read out. A question is announced, and so is what comes up by itself, once. A *Hold* button says that it has to be held, and again when it is only tapped | S | `72:` `heard:` `385:` |
| NAV-7 | Open the look-only address. Try each page and STOP | It says **View only**. Whatever would act is off, STOP too | L | `test/socket.mjs` |
| NAV-8 | Load the page while the printer is switched off, then switch it on | It says that there is no connection, and goes on by itself when there is one | L D | `test/socket.mjs` |

### Home

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| HOM-1 ◆ | Compare the cards with the printer: number, material, color, nozzle, empty, **Active** | All as it is. The active tool is the one in the head | S L | `home with 4 tools` |
| HOM-2 | Compare the temperatures of nozzle, bed and chamber with Mainsail, cold and hot | The same to a degree. Only the chamber can be about 3° warmer here while the bed is hot: the printer corrects what its sensor reads, and goes by that | L R | `temperatures, nozzle and bed each on its own` `442:` |
| HOM-3 | Look for **Check offsets** on a tool that was measured and on one that wasn't | Only on the one that wasn't | S L | `215:` |
| HOM-4 | Switch the light with the bulb at the top. Switch it in Mainsail | The light and the bulb follow, from both sides | R D | `the light and the switches do what they said` |
| HOM-5 | Tap the camera, leave it open for a minute, close it. At a computer or phone, also with the printer's other names in the address | A moving picture of now. Fetched only while it is open | S L D | `the live camera`; in `test/socket.mjs`: `camera: listed by the home name` |
| HOM-6 | Hold a card, tap others, **All loaded tools**, **All empty tools**, × | The right ones are ticked. Only what fits all of them is offered | S D P | `long press and sweep select several` |
| HOM-7 | The camera (HOM-5) on an iPhone, in Safari, also with Low Power Mode on | The moving picture, "Live". In Low Power Mode maybe "Tap Play to start the video", and it plays after the tap. A second tap in a print pauses nothing. Before iOS 17.1: "Snapshots only", a new picture every few seconds | S D | `the camera on an iPhone`, `the camera in an older iPhone`, `the camera on a phone that saves its battery` |
| HOM-8 | Stop go2rtc while its camera is open. After the second failure tap **Try snapshots**, start go2rtc, wait, tap **Live video**. Then close the page | It says that the camera isn't responding and how old the last picture is, and goes on trying. Snapshots or video, never both. Without go2rtc: "The camera isn't sending video or snapshots". Opened again, it begins with the video | S D | `325:` |

### Tools

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| TOOL-1 | *Hold* **Pick up tool**, for each tool in turn | The head fetches exactly that tool and puts the last one away. The card says **Active** when it is done | S R | `tool sheet` |
| TOOL-2 | *Hold* **Park tool** | The tool is in its own dock, the head is empty | S R | `tool sheet` |
| TOOL-3 | Set another nozzle under **Nozzle**, and hardened. Look in Mainsail. Set it back | The printer has size, kind and hardness. **Check offsets** appears where it should | S R | `79:` |
| TOOL-4 | **Mark as empty** on a tool that has a name but no filament | The card is striped. Nothing moved or heated | S R | `a tool with no filament in it is marked as empty` |
| TOOL-10 | Select three empty tools, **Load**. Choose another filament for each at the top. Change one of them again on the overview. *Hold* **Load 3 tools** | One command. The printer asks for the right material at each tool, and each card has its own filament afterwards | S R | `each:` |
| TOOL-11 | Tap **Filament** on a loaded tool, choose another color, **Save**. Then another material, and back | The card has the new color, and Mainsail the new material. Nothing moved or heated | S R | `name:` |
| TOOL-5 | **Manual feed** cold, then hot: **Extrude** and **Retract** at 2, 5 and 10 mm | Cold: refused, with the reason. Hot: this length, this way (mark the filament) | S R | `feed by hand` |
| TOOL-6 | **Offsets** of a measured tool | The numbers of the printer's saved values | S L | `calibration: list, offsets, save` |
| TOOL-7 | **Control**, **Extruder**: *hold* **Retract** at 60 mm with the nozzle hot | The filament comes back 60 mm. The tool is recorded as empty, and **Retract** still works. **Extrude** is gray above 10 mm | S R | `extruder: 60 mm back` |
| TOOL-8 | A tool that is recorded as empty, with a piece in it: **Extruder**, choose the material, *hold* **Heat to**, then **Retract** | It heats to that material's temperature, and the piece comes back | S R | `extruder: an empty tool`; in `test/socket.mjs`: `305:` |
| TOOL-9 | **Extruder** with no tool in the head, then *hold* a tool there | It says so, and picks up exactly that tool | S R | `extruder: no tool` |

### Filament

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| FIL-1 ◆ | Load an empty tool: material, color, *hold* **Load tool** | The steps come in order, each says what the hands have to do, the color comes out. The card has the filament | S R D P | `load of all empty tools` |
| FIL-2 ◆ | Change the filament of a loaded tool, with another nozzle chosen in the same step | Old out, new in, no old color left. The printer knows the nozzle | S R D | `filament change` |
| FIL-3 | In the push step: put filament in, pull it out, put it in | **Filament detected at the inlet** follows within a second or two | R D | – |
| FIL-4 | At the look at the nozzle: **Feed again** twice, then **Yes** | Some more each time, then the tool is parked | S R | `filament change` |
| FIL-5 | **Abort** a load at each step: before the push, while it heats, at the look | It ends, the heater goes off, the tool counts as empty, the head is out of the bin | S R | `a load that is aborted leaves the tool empty` |
| FIL-6 | **Unload** one tool, then two together | The filament comes out by hand without force. Both cards are striped | S R | `unload and purge` |
| FIL-7 | **Purge** one tool | Into the bin, brushed, parked, heater off | S R | `unload and purge` |
| FIL-8 | Change two tools together, each with another filament | One after the other. Each step names its tool | S R | `change of several tools, 4 tools` |
| FIL-9 | Push filament into an empty tool while nothing runs. Load from the question. Again, and **Not now** | It asks for the material. Nothing moves before the hold. **Not now** leaves it | S R D | `autoload` |
| FIL-10 | The same while a print runs | The question waits, or doesn't disturb the print | S R | `autoload: after a print` |
| FIL-11 | A material whose temperature is lower than the one before it | It cools down first, or heats as the printer says. No burnt filament | R | – |
| FIL-12 | A hardened-only filament for a nozzle that isn't hardened | It is said before the start | S | `79:` |
| FIL-13 | Load a tool from the printer's own screen and choose the spool there. Then look at Home here, and once more after a restart of Klipper | The card has that spool's name and color. After another choice here, that one | S R | `35:` |
| FIL-14 ◆ | With a reader: push filament into an empty tool, hold its spool to the reader, then *hold* **Load** | The question names the spool. Nothing moves before the hold. Afterwards the card has its name and color | S R D | `nfc: the printer’s question` |
| FIL-15 | With a reader: **Load** on an empty tool, hold a spool to the reader, then another one | Material, vendor and color are filled in, then those of the other one. Nothing moves | S R D | `nfc: a scan chooses` |
| FIL-16 | With a reader: a spool that is in another tool, a tag of something else, a spool taken away too early | Each is said in words. What was chosen stays | S R | `nfc: a spool that is in another tool` |
| FIL-17 | With a reader: hold the new spool to it in a filament change of a print, with the same material and with another | The same one is taken. The other one is refused in words | S R | `nfc: the new spool` |
| FIL-18 | Start a load, close the printer's question in Mainsail with the X, and wait. Then abort a load, a change and a row of loads on another screen | The question comes back after some seconds. An abort ends it on every screen | S R | `steps:` |
| FIL-19 | Choose a spool on a phone and start the load. Lock the phone while you push the filament in, unlock it, and go on | The tool gets the spool that was chosen | S P | `steps: the spool that was chosen` |
| FIL-20 | Load an empty tool, and **Abort** when it asks what came out of the nozzle (hyiger/coreone-indx-klipper#429). Tap its card, **Unload**, select the material | The card says **Empty** and *Filament in*. The nozzle is heated for that material, and the filament comes out | S R | `429:` |
| FIL-21 | With a reader, and Filament DB slow to answer: hold a spool to the reader while the page for one tool is open, and go to the page for another tool before it is filled in (hyiger/coreone-indx-klipper#451) | The other tool doesn't get it. Held there again, it's filled in | S R | `451:` |
| FIL-22 | Load two empty tools, each with its own spool. Load the page anew while it asks for the first one, and again for the second one | Both times it says which spool goes in. Afterwards each card has its own. On a printer that doesn't take the spool with the load, it says that this screen doesn't know it, and asks | S R | `308:` |
| FIL-23 | Load one tool on the screen, and choose another spool on the phone while it asks for the filament | Both have the one from the phone at the end. With the phone put away right after the choice, the tool has the one from the screen, and the phone says so when it's back: **Couldn’t confirm which spool is in** that tool | S R P | in `test/socket.mjs`: `308: what somebody names`, `308: ... and when the screen where it was named` |
| FIL-24 | Load two tools on a phone. Put it away at the first question, and go on at the screen up to the second one. Then take the phone again | It goes on with the second tool. Where the printer didn't keep the first spool, it says at the end which tool to check | S R P | in `test/socket.mjs`: `308: a row that goes on` |
| FIL-25 | In a filament change of a print, load the page anew before you pull the old filament out | It says that there is filament at the inlet, and to make sure that it's the new one. After the inlet was empty once it says **Filament detected at the inlet** | S R | `313:` `130:` |
| FIL-26 | Begin a load, close its question in Mainsail with the X, and load the page anew. Then the same with a filament change of one tool and of several, with the question whether filament came out, and once with a finished print that is still on Home | After 3 seconds **Home** says that the load of T*n* isn’t finished. **Show prompt** brings the question back, and both its answers work | S R D | `332:`; in `test/socket.mjs`: `332:`; all of `test/order.mjs` |
| FIL-27 | Push filament into an empty tool while **Cold pull complete** is still open. On the printer also: leave the question about the filament unanswered, start the cold pull of another tool in Mainsail, and do it here to its end. Then with a second screen: push filament in again, and take the load there or in Mainsail | The question comes in place of **Cold pull complete**, and since hyiger/coreone-indx-klipper#585 the unanswered one comes back there by itself. A material and **Another material** open the choice of the filament, and nothing moves before the hold. Only a load that begins ends that page. After **Not now** it is back within a second or two, also when **Another spool**, **Another material** and **Back**, or a load that the printer refused came before. Until then, and while the tool is fetched, no screen asks for a hand at the PTFE tube. After **Finish** at one screen it is back at none, and not at a phone either that was locked meanwhile | S R D | `437:`; in `test/socket.mjs`: `437:` |

### Heat

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| HEAT-1 | **Preheat**, **Bed only**. Then the bed and a tool | The temperatures shown are those of the printer for this material, and are what Mainsail then shows. **Bed only** fetches no tool | S R | `preheat` |
| HEAT-2 | Set the nozzle and the bed with the slider, ±1 and the keypad. Then type another number over a target that is set | The target is the number shown, and on the keypad the one that you typed. Nothing heats before the hold | S R D | `77:` `382:` |
| HEAT-3 | Type more than the printer allows | Not possible, and the limit is the one in the printer's configuration | S R | `142:` |
| HEAT-4 | **Cool down** | All targets are 0, in Mainsail too | S R | `234:` |
| HEAT-5 | Heat, then touch nothing for 10 minutes | The printer switches the heaters off, and the page shows it | R | – |
| HEAT-6 | **Pause** a print, tap the nozzle and set 10 °C more. **Resume**. Then **Pause** again, wait more than 10 minutes, set 10 °C more and **Resume** | The first time the print goes on with the new temperature. The second time the page says before you heat that **Resume** goes back to the one from before the pause, and it does. With a filament change that has stopped in the middle, it says that the change and the print go on at the old one | S R | `383:` |
| HEAT-7 | `SET_FILAMENT TOOL=3 TYPE=PCTG` in the console, for the tool in the head. Open **Preheat**, then `CLEAR_FILAMENT TOOL=3` and **Control**, **Extruder**. The same with PETGCF, PPS and PAHT, then with PETG-CF, PLA+ and PA6-CF | The first four have no temperatures: **Preheat** says "No preset for PCTG", and **Extruder** asks for the material or a temperature. The last three get those of PETG, PLA and PA. A material that was added at the printer under its full name has its own | S R | `438:` |

### Files

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| FILE-1 | Send a file from PrusaSlicer while **Files** is open | It appears by itself, with picture, time and material | L D | `48:` |
| FILE-2 | **Newest**, **A–Z**, folders, **History** | The right order. The history says how each print ended, and which files are gone | S L D P | `files: folders, by name` `history` |
| FILE-3 | Search, filter by material and by number of tools, both together | Only what fits, also among 300 files (**Add 300 files**). The list stays where it was after a look at a file, a lost connection, and the dark screen, whoever wakes it. With some thousand files on the printer it scrolls without an empty place, and the first tap on **STOP** shows **AGAIN** as fast as on **Home** | S D | `76:` `388:` `398:` `414:` |
| FILE-4 | **Tile size**, by button and with two fingers | Readable at every size | S D P | `files: names and tools at every size` |
| FILE-5 | Press a file long: **Open**, **Start later**, **Delete** | As named. Deleting asks first, and it isn't there in Mainsail either | S R D | `136:` |
| FILE-6 ◆ | Open a file that fits, one with the wrong material, and one with more tools than there are | **Ready to print**, or exactly what is wrong. *Hold* **Print anyway** only where that is possible | S L | `tools of a file` |
| FILE-7 ◆ | **Match tools**, change a row by hand, swap two rows, **Reset to sliced settings** | Each file tool has the printer tool that is shown. The reset is what the slicer said | S L | `tools of a file: match, swap` |
| FILE-8 | Choose a backup tool. Then one with another nozzle, and one that is empty | The first is taken. The others are refused, or said before the start | S L | `238:` `239:` `answer: on the page of a file` |
| FILE-9 | Load and change a tool from the page of a file | Back on the file, with what was chosen | S R | `73:` |
| FILE-10 | Send the file again with other settings while its page is open | The page shows the new one, or says that it was replaced. It never starts the old look at it | S L | `35:` `137:` |
| FILE-11 | Choose two backups, one after the other, for a tool with too little filament. Then load another material into the second one. Then give the first one to another part of the file | The row names both in their order, and the dialog says on which spool the print should finish. Each time the order ends before the tool that doesn't fit, and the row says why. It doesn't come back by itself | S L | `order:` |

### Start later

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| LATE-1 ◆ | **Start later** in 5 minutes, with tools that were matched and a backup | Home says when. It starts then, with these tools. Mainsail shows the same assignments | S R | `246:` |
| LATE-2 | **Set time**, one of today and one that has passed | The dialog names the day, and the clock is right | S D | `start later: at a time, today or tomorrow` |
| LATE-3 | Schedule, close every screen, wait | It starts all the same | R | – |
| LATE-4 | Schedule, once with matched tools and once as it was sliced. Then change the filament of one of its tools, and with Filament DB only the roll. Then take the spool off the tool. Then, a few minutes before the start, load that tool with the same roll again | Home says so. Put right: it starts. Not put right: canceled before its time, with the reason. The same roll loaded again: nothing is said and nothing canceled | S R | `again: a scheduled print whose tools have changed` `275:` `307:` |
| LATE-5 | Schedule while the plate isn't clear | It asks for **Plate is clear** before it starts, and doesn't start without | S R | `the plate: a delayed print waits for it` |
| LATE-6 | Cancel it from Home. Schedule another one from a second screen | It is gone on both. The first screen doesn't take back the second one | S R | `205:` `183:` |
| LATE-7 | Schedule, then **Restart Klipper** | It says before the restart that this cancels the scheduled print, and after it that it did | S R | `schedule: a restart of Klipper` |
| LATE-8 | Hold a file that needs PETG in the list while its tool has PLA, tap **Start later** and schedule it. Then look at Home, at its details and at a second screen. Then load PETG, and PLA again. Once more with another tool chosen for it, and with a nozzle of another size | It says what the tool needs and what it has (“T0 needs PETG · PLA loaded”), and with another tool which file tool that is for. Home keeps that in a quiet line on every screen, without an alarm, until the tool is right, and says it again when it isn't | S R | `331:` |
| LATE-9 | Set the clock of a phone two hours ahead and schedule a print from it in 1 h. Look at the display, and load the display's page anew. Then put another material into one of its tools and wait | Each screen names a start that is 1 h ahead of its own clock. Home says what doesn't fit, and a minute and a half before the start the print is canceled | S R | in `test/socket.mjs`: `350:` |
| LATE-10 | Let the head move for a while (**Home** in Mainsail, say), schedule a print meanwhile and close the page at once. Look at the display. Then put another material into one of its tools | The display names the start, and says what doesn't fit. A print that is scheduled in a console says *Scheduled outside Dockside* in its details | S R | in `test/socket.mjs`: `370:` |
| LATE-11 | Schedule a print on a phone, look at it on the display too, and turn the phone's screen off. Start another print, and let the time of the first one come. Then open the phone. Once more with no screen on at all, and once with **Restart Klipper** before the phone is opened | The display says *Scheduled print didn't start* with the reason of the printer. The phone says it once when it is back, also when its page was loaded anew. It says nothing of a print that began, waits for the plate or was canceled by hand | S R | in `test/socket.mjs`: `371:` |
| LATE-12 ◆ | Schedule a print in 15 min. Then measure one dock and leave the dock screws tight. Tap **Check dock screws** on Home, and once more six minutes later | First it says how to loosen the screws, and doesn't say that no print starts. Less than ten minutes before the start it says to keep your hands out, with **Cancel scheduled print**, and says how to loosen them only after that. A double tap on **Cancel scheduled print** cancels and does nothing else, on the display and on a phone | S R | `378:` `348:` `232:` `388:` |
| LATE-13 | Schedule a print in 15 min, and wait until it is less than ten minutes away. Open each calibration in **Care**, then cancel the print. Then only in the simulator: schedule one in 1 h, **Heat break fan stops** at once, and leave its message open until the print runs | Each calibration says to keep your hands out, with **Cancel scheduled print**, and lists what has to be so already to start it. It asks for nothing by hand. The message of the fan never says to check it: its line on Home opens the page that does, and only when no print can start in the next minutes | S R | `348:` |
| LATE-14 ◆ | Do a cold pull up to its last question, and schedule a print in 5 min from a second screen. Then tap **Cancel scheduled print** twice. Then only in the simulator: schedule one in 5 min, and **Waste bin full** at once | The question says to keep your hands out, with **Cancel scheduled print**. It doesn't ask to inspect the tip, to reattach the tube or to empty the bin. **Finish**, **Later** and **Emptied** can be pressed all the same. After the cancel it is still open, and asks for all that again | S R | `348:` `388:` |

### Printing

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| PRN-1 ◆ | *Hold* **Start print** with one tool (`first_layer` or the like) | It starts once. Tool, heat and mesh as in the file | S R D | `files, start, finish` |
| PRN-2 ◆ | A print with two tools that were matched to other ones | The right colors in the right places | S R | `tools of a file: match, swap, take over, print` |
| PRN-3 | Compare percent, time left, finish and layer with Mainsail at the start, in the middle and at the end | The same, within a minute and a layer. A finish on another day names the day, as *05:00 tomorrow* | L R | `71:` `426:` |
| PRN-18 | Tap the time left. Then set the speed to 150 %, skip an object, and **Pause** and **Resume** with it open. Then let the print end | The same time left as on Home, and in words where it comes from: the slicer, the speed, the skipped objects. No finish time in the pause. It closes when the print ends, and **STOP** is there all the time | S R D | `time:` |
| PRN-4 | **Pause**, wait 10 minutes, **Resume** | The head moves away, the heat stays or comes back, no blob, no shift | S R D | `print, pause, adjust, change, cancel` |
| PRN-5 | **Adjust** speed, flow and part cooling. Then **Pause**, and open **Adjust** again. Then start the next print from Dockside | The printer has the numbers shown, and the print page shows a speed that isn't 100 %. In the pause only the fan can be set. The next print starts at 100 % | S R D | `print, pause, adjust, change, cancel` `print: speed and flow` `372:`; in `test/socket.mjs`: `310:` |
| PRN-16 | **Adjust**, **Nozzle height** in the first layer: 0.05 lower, then higher, then **0 mm**. Set it once while the bed still heats. Then **Pause** and **Resume**. Then start the next print | The lines get flatter and rounder. The change comes when the heating is over. It is the same after the pause, and 0 in the next print. Below −0.15 mm the button asks for a hold and says why | S R | `height:` `317:` |
| PRN-19 | Two screens, one print, **Adjust** open on both. Set the **Nozzle height** on one. Then, on the other, tap **+0.01** | Both show the same height before the tap, and the step goes on from it. If both are tapped in the same moment, both end up with the height that the printer has. A screen whose step came to nothing says that the height was changed somewhere else, if it has seen the other one | R | in `test/socket.mjs`: `304:` |
| PRN-20 | A print with a backup. While it runs, set another material for the backup tool, or pull its filament out of the inlet | The top of the page says which backup to check and what happens if the tool runs out. A tap opens that tool. It goes when the filament is right again | S | `backup:` |
| PRN-6 | **Change filament on T**n in the middle of a print | The steps of a change, then the print goes on without a gap | S R | `69:` |
| PRN-7 | A plate with several objects: *hold* **Skip this object** on one | That one is skipped and no other. The place on the screen is the place on the bed | S R | `243:` `221:` |
| PRN-8 | **Cancel print**, **Keep printing**. Then **Cancel print** for good | First nothing. Then it ends, the heat goes off and the head is clear of the plate | S R | `107:` |
| PRN-9 | The end: **Plate is clear** while it still moves, and after | Off while it moves. Until it is tapped, no print can start | S R D | `the plate: after a print, before the next` |
| PRN-10 | **Print again** | The same file, with a new look at tools and filament | S R | `history: how it went, and again` |
| PRN-11 | The next print, of a file with its own tools, after one with matched tools | It uses its own tools. Nothing of the last print is left | S R | `233:` |
| PRN-12 | Enlarge the preview, two fingers, **Bed**, the camera | They follow the fingers. The print doesn't stutter | S D P | `pinch on the picture and the bed` |
| PRN-21 | With the camera of a print open: cancel the print in Mainsail and start another file there, then the same file once more. **Pause** at the camera | Name, preview, percent and **Pause** are those of the print that runs. "New print" with its time, also for the same file. Pause pauses that one | S D R | `324:` |
| PRN-22 | With the camera of a print open, stop the print fan (the simulator has a button). Tap the line, then let the fan turn again | One line says it, **Pause** and STOP stay where they are. The tap explains it. The line goes when the fan turns | S R | `329:` |
| PRN-13 | Print from a computer that sends the lines itself (OctoPrint or the like) | It says that a print runs. Whatever moves or heats is locked. STOP works | S R | `103, 104:` `247:` |
| PRN-14 | **Cancel print** and **Pause** while the bed heats up | The page says that the printer finishes the current step first. Both can still be pressed, and the print then ends or pauses. A printer since 2026-12-27 ends that wait within about a second | S R | `print: Pause and Cancel` `print: a pause that waits` |
| PRN-15 | A file with nozzles of two sizes, and another size in one of its tools | **Files** names that tool and the size it needs | S R | `nozzles:` |
| PRN-17 | Two screens, one print, a printer that looks for the print itself (*About*). Press **Cancel print** on one, start another print on the other in the same moment | The new print goes on. The first screen says that nothing was done | S | `late:` |

### Filament runs out

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| RUN-1 | Cut the filament of the printing tool, no backup | It pauses while some is still in the tool. The steps lead to new filament, and it goes on | S R | `runout while on another page` |
| RUN-6 | The same, and push nothing in. **Continue**, then **Cancel print**, **Keep printing**, and **Cancel print** for good. Once more at the question about the color | **Continue** says that the sensor sees no filament. The print ends, and the question with it | S R | `381:` |
| RUN-2 ◆ | The same with a backup | The second tool goes on by itself, in the same place. Home and the print page name both | S R | `227:` `a tool that has taken over is no backup any more` |
| RUN-3 | The same with `?runout=m600` | It asks, and says that it doesn't go on by itself | S | `50:` |
| RUN-4 | The waste bin gets full in a print. Empty it, **Emptied** | It asks to empty the bin. A printer from before 2026-12-27 prints on meanwhile, so there the question says to keep your hands out, and the way: **Later**, pause the print, and then **Bin emptied** under **Care**, **Waste bin**. A newer one pauses for it (FLT-23). The count starts at zero | S R | `prompts: autoload and waste bin` |
| RUN-5 | Two backups. Cut the filament of the printing tool, then that of the first backup. Then the same with a nozzle of another size in the second one | Both go on, one after the other, and Home names who waits for whom. With the other nozzle the second one is refused, and the print pauses for a filament change. While it prints, the card of each tool says what is wrong with the one that follows | S R | `order: a print that fits` `order: the second one` |

### Control

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| CTL-1 | *Hold* **Home** | X, Y, then Z. The page says **Homed** for each axis | S R | `control: home, map, arrows, fans` |
| CTL-2 | Every arrow with 1 mm and 10 mm, measured or seen in Mainsail | The right direction and length. The bed moves the way the button says | S R | `control: home, map, arrows, fans` |
| CTL-3 | Go to every edge with 50 mm | It stops at the limit, with a word, and touches nothing. **Not near the docks for the first time without a hand at STOP** | S R | `control: home, map, arrows, fans` |
| CTL-4 | *Hold* a place on the drawing of the bed, in each corner | The head goes there, and not mirrored | S R D | `the map sends no distance` |
| CTL-5 | **Motors off**. Move the head by hand. Try an arrow | It moves freely. The arrow asks for **Home** first | S R | `control: home, map, arrows, fans` |
| CTL-6 | **Fans and light**: each fan, the filter, the light. Then only in the simulator: **Chamber too hot** | The one that is named, at that strength. 0 is off. In a chamber that is too hot the chamber fans and the filter are at 100% and gray, and the page says until when. After that they have the strength from before | S R | `control: home, map, arrows, fans` `440:` |
| CTL-7 | Tap **Home** after a print whose plate isn't cleared yet, and the first time that Dockside controls this printer | It asks whether the plate is clear before Z is homed. A file asks for it too, until it was said once | S R | `plate: Home and a cold pull`; in `test/socket.mjs`: `349:` |
| CTL-8 | Tap an arrow several times in a row, with 1 mm | Each tap moves, without a wait in between | S R | `368: an arrow is tapped` |

### Maintenance

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| MNT-1 | **Clean the nozzle** | Heats first, purges, cools, wipes at the brush, parks, heater off | S R | `39:` `171:` |
| MNT-2 | **Cold pull** to the end | Each of the steps can be done as it is written. The plug comes out. The heater is off after it | S R | `cold pull` |
| MNT-3 | Start a cold pull, close its question in Mainsail | Home has **End cold pull**, and the printer is free after it | S R | `a cold pull whose question is gone can be ended` |
| MNT-4 | **Stuck nozzle**, first with a nozzle that isn't stuck | The question names the right dock. The nozzle ends in it | S R | `stuck nozzle` |
| MNT-5 | **Waste bin**, **Bin emptied** | The count is zero, also in the printer | S R | `prompts: autoload and waste bin` |
| MNT-6 | **Tool changer**, before and after five tool changes | Five more | S R | `care: tool changer` |
| MNT-7 | **Readings**: **Sensors** and **Temperatures**, compared with Mainsail | The same numbers. The curve follows a heater. When the connection goes, they aren't called live | S L | `readings` `228:` `240:` |

### Calibration

Each step once from Dockside, after the printer's own screen has done it once. Compare the results.

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| CAL-1 | **Self-test** | Nothing moves. The findings are true: unplug nothing, but compare with **Readings** | S R | `74: a question that is not on this screen` |
| CAL-2 | **Filament sensors** | Filament in, filament out, for the tool that is named | S R | `calibration: sensors, homing, bin` |
| CAL-3 | **Homing** | A result that is close to the last one | S R | `calibration: sensors, homing, bin` |
| CAL-4 ◆ | **Docks**, one dock. First with a tool in the head. Once with two docks, and a short print from another interface between them that leaves its tool in the head | It asks to park that tool before the screws are tightened, and measures nothing until then. Between two docks it asks to loosen the screws for that, and to tighten them again. It asks for the push only when the motors are off and nothing moves. The result is close to the last one. Until **All loosened**, no tool is picked up and no print starts, also after a reload | S R | `calibration: docks` `203:` `354:` `378:` |
| CAL-5 ◆ | **Docks**: give up at the push, then **It's in the middle** | Until then nothing homes, moves or prints. After it, home works | S R | `again: after a dock is given up` `251:` |
| CAL-6 | **Heater test**. Then only in the simulator: **Heat break fan stops**, and the test once more. Look at the card, and open it again | Each heater that is named, and off at the end. While the fan stands still only the bed is tested. The card says **Nozzle not tested** then, and its page why. A test that the printer refuses as it begins is there as **Heaters not tested**, in the place of the result before it. When the tool can't be picked up after **Start**, the test isn't sent and the printer keeps nothing: that page says why, and the card stays as it was. While a print runs, or one is scheduled for the next ten minutes, the page says what went wrong and not what to do in the printer. Where it can't tell the two apart, it says that there is a reason, and when it is shown | S R | `calibration: heaters` `441:` |
| CAL-7 | **Bin position** | The head finds the bin. A purge after it lands inside | S R | `calibration: sensors, homing, bin` |
| CAL-8 | **Tool offsets**, one tool, then all | Close to the last ones. A two-color print fits together | S R | `calibration: list, offsets, save` |
| CAL-9 | **Bed mesh** | The picture has the hills where a ruler or Mainsail shows them | S R | `calibration: bed` `115:` |
| CAL-10 | **Vibrations** | A result for X and Y. No loose part rattles | S R | `calibration: vibrations` |
| CAL-11 | **Pressure advance**, one tool. Then one whose material has no temperature on the printer, and leave its question alone for longer than **Sleep after** | A number is kept for this tool and no other. The screen stays on until the question is answered | S R | `calibration: pressure advance` `189:` `432:` |
| CAL-12 | **Save** after a result. Again, and leave without it | Klipper restarts, and the value is there. Without it: the page says that it is lost | S R | `calibration: a result that is not saved is lost` |
| CAL-13 | Stop a calibration in the middle, with **Stop** and once with STOP | It ends. No heat stays on | S R | `calibration: stop in the middle` `126:` |
| CAL-14 ◆ | **Repeat setup** from the start to the end | Self-test, then nine steps. **Skip**, **Stop** and **Resume setup** do what they say, also after a restart in between | S R | `74:` |
| CAL-15 | **New, uncalibrated printer** in the simulator, or a printer without saved values | It offers the setup by itself, and starts no print before it | S | `214:` |
| CAL-16 ◆ | **Docks**, one dock, up to the push. Look at a second screen that may control the printer. Then **Take over** there, and look at the first one. Once more with two docks, without a take-over | The second one says that the dock is being calibrated at another screen, and can't measure. After the take-over the first one says so and asks for no push any more, and some seconds later the second one can measure. The first one says that the dock was measured there. With two docks, the other screen asks for nothing at the docks between them, and says to keep your hands out while the head moves to the second one | S R | `355:` `378:` |
| CAL-17 | **Pressure advance**, three tools. Load the page anew in the browser while the second one is measured. Once more, and cut the network for some seconds instead. Once more, and restart Klipper at another screen. Once more, and duplicate the tab | The page says that the calibration was interrupted, by what, which tools are left and which one is in the head. After the network was cut, it first names what the printer hadn't confirmed, until **OK**. Nothing moves or heats once that tool is measured. **Park** and **Measure** for the rest are there then. The duplicated tab says nothing of it while the first one goes on | S R | `408:` |

### When something goes wrong

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| FLT-1 | **STOP**, then **AGAIN**, idle and cold | Klipper is shut down. The page says so only when the printer has confirmed it, and that the nozzle and the bed may still be hot | S R D | `faults: shutdown, stop, connection` |
| FLT-2 | STOP once, and wait 5 seconds. STOP, and tap somewhere else. In a print: STOP once, then **Pause** | Nothing stops. The print pauses at the first tap | S D P | `STOP with a key: held is one, twice is two` `431:` |
| FLT-3 | STOP while something heats | All targets off, and the temperature falls | R | `111:` |
| FLT-4 | STOP from the dark display: with three taps, with the palm three times, with a finger that slips three times, and with one that stays for a second. And with a palm that stays on the glass beside the finger | The first touch wakes it, the next two stop, each time | D | `dark screen: sleeps, wakes` `362:` |
| FLT-5 | STOP on every page, in every window and with the keyboard open | It can be seen and pressed everywhere | S D P | `stop works inside a flow` |
| FLT-6 | *Hold* **Restart firmware** after a STOP | Ready in some seconds. Nothing moves or heats. The print of before is over | S R | `faults: shutdown, stop, connection` |
| FLT-7 ◆ | **Nozzle falls off**, idle, idle with a print scheduled, and in a print | It pauses, the heater goes off, and it says which tool and what to do. **Later** and **Recover nozzle** work. The scheduled print is canceled, and that is said. No file starts and none is scheduled until the nozzle is recovered | S | `faults: lost and unknown nozzle` `44:` `348:` |
| FLT-8 | **Unidentified nozzle in printhead** | It asks which, and offers a dock that is free. In a print it has **Pause the print**, and parks nothing before that. Until it is parked no print starts, and none is scheduled | S | `home: an unknown nozzle stays in sight` `348:` `412:` |
| FLT-9 | **Connection lost**, on each page | It says so and shows no old number as live. It comes back by itself | S | `56:` `162:` |
| FLT-10 | Idle: restart Moonraker. Then take the network off for a minute | The same, and nothing is sent twice after it | R D | `test/socket.mjs` |
| FLT-11 | A command that Klipper refuses, such as a tool change in a pause | The printer's own reason, in words. The page isn't stuck | S R | `autoload: an answer that the printer refuses` `answer: what another screen`; in `test/socket.mjs`: `answer: what a macro refuses` |
| FLT-12 ◆ | **Simulate a dock measurement error** | Hands are asked for only when it is safe. No home and no print until the head is clear | S | `232:` `242:` |
| FLT-13 | `sudo reboot` on the Raspberry Pi during a print that you can lose (last of all) | After the start, Dockside doesn't say that the print still runs | R | – |
| FLT-14 | On a printer, switch the check on first: it is off after the installation (`[indx_stuck_filament]` with `enable: True` in `printer.cfg`, then restart Klipper). Hold a spool in a print until the printer pauses by itself (hyiger/coreone-indx-klipper#420). Free it, **Close**, **Resume** | **Tool** n**'s filament is stuck** names it. After **Close** the print is still paused, and its page says why. It goes on where it was | S R | `420:` |
| FLT-15 | With the check of FLT-14 switched on, which is the one for this too: a print with a tool whose filament doesn't reach the gears (#421). **Load again** | **Tool** n **isn't feeding** names it. Then the filament change of that tool, step by step | S R | `421:` |
| FLT-16 | STOP twice with the palm on the glass beside it, with a finger that slips a little, and with another finger that scrolls a long list and then rests on it. From the dark: FLT-4 | It counts, each time | D P | `STOP` `357:` |
| FLT-17 | Pull the network cable or switch off the router while Dockside is open, so that nothing closes the connection. Press a button after 5 seconds. Once more, and hold **Home** in the first 2 seconds. Keep your hands out | Nothing is sent, and the page says so. After some 16 seconds the connection counts as lost. The second time that page says that **Home** wasn't confirmed, and to keep your hands out, and so it does until **OK** when the printer is there again | R D | in `test/socket.mjs`: `silence:` `374:` |
| FLT-18 | On the Raspberry Pi: `sudo systemctl stop klipper`, with nothing printing | After a minute the page says **Klipper hasn’t started**, with **Restart Klipper** and **Restart Pi**. Both have to be held | S D | `klippy:` |
| FLT-19 | Pause a print. Pick up another tool from the console (`INDX_PICK_TOOL TOOL=<n>`), then look at Dockside (hyiger/coreone-indx-klipper#434) | **Paused with T**a**, but T**b **is in the printhead**, and no **Resume**. Hold **Pick up T**a, then **Resume** goes on | S R | `434:` |
| FLT-20 | Only in the simulator: **Heat break fan stops**, in a print and without one | It pauses, the nozzle heater goes off, and the line stays until the fan turns. **Resume** asks first whether it's fixed, and so do **Load again**, **Pick up T**n and **Continue** in a filament change whose nozzle was turned off meanwhile. A fan that stops while **Resume** waits brings the question too. Cancel the print: the question goes | S | `434: the fan` `273:` `306:` |
| FLT-21 | Only in the simulator: in a filament change of a print, **Nozzle falls off** (hyiger/coreone-indx-klipper#435). Not on the printer: the nozzle is hot, and in the waste bin | Dockside says which tool it was. **Pick up T**n **from its dock**, held, brings the question of the change back | S | `435:` |
| FLT-22 ◆ | Only in the simulator at first: **Tool isn’t parked**, **Tool isn’t picked up** and **Printhead stuck in a dock**, in a print (hyiger/coreone-indx-klipper#473). **Later**, then **Finish tool change** | It names the dock and what to look at. Nothing asks for a hand while the head may move, or to push the head while the nozzle is heated. *Resume* and *Change filament* can't be pressed. With the X and Y motors on, the words about pushing the head go, and **Turn motors off** is there: nothing moves. After **Try again** the print goes on | S | `change:` `303:` |
| FLT-23 | Only in the simulator at first: **Waste bin full** in a print (hyiger/coreone-indx-klipper#469). **Later**, **Resume**, then hold **Emptied**. Then *Care*, *Waste bin*: switch the pause off, and again | The print pauses, and goes on after the answer. With the switch off it only says so, and that the print has to be paused before you empty the bin | S | `bin:` `437: nor does a question` |
| FLT-24 | Only in the simulator at first: **Another fan stops** in a print, four times (#467) | The top line names the fans, and a tap says what each is for. The print goes on. Pause and resume it with that page open: it says that there is no warning, and not that the fans turn. When the print ends, the page closes | S | `fans:` `312:` |
| FLT-25 | Only in the simulator: `test/socket.mjs`, a paused print that another one takes the place of while **Resume**, **Pick up T**n or **Park in dock** n is on its way | A printer that lists `print_check` refuses it. Another one takes it, and the page says so | S | in `test/socket.mjs`: `311:` |
| FLT-26 | Only in the simulator: load two tools. While **Load** asks for the filament of the first, **Heat break fan stops**. Answer, and finish both | **Heat break fan stopped** comes up when the load is over, and not before. It stays until **OK**. The same after **Abort** | S | `unread:` |
| FLT-27 | Only in the simulator (`said:` in `test/run.mjs`): the printer refuses **Turn off nozzle heater** or **Turn motors off** after a failed tool change, **Park nozzle** for an unknown nozzle, or **Cancel print** in a filament change | The reason stands on that page, once, under what it says to do. It's gone with the next try, with **Later**, and when another screen has settled it, and doesn't come up again | S | `said:`, `once:` |
| FLT-28 | Only in the simulator (`once:` in `test/run.mjs`): while **Filament change** asks on this screen, the printer says that a scheduled print wasn't started. Cancel the print at another screen | **Scheduled print didn't start** comes up, and stays until **OK** | S | `once:` |
| FLT-29 | Only in the simulator: **Chamber too hot** in a print, and once more. Then, with no print, **Chamber sensor unplugged** for six minutes with `?port=back`, and plug it in again | The first time only the line at the top says it, and the print goes on. The second time the print is canceled, and **Preheat**, **Start print**, **Start later**, loads and calibrations that heat are gray, with the reason, until the chamber is below 55 °C. **Cool down** and STOP work. Without its sensor the chamber is "--", and after five minutes the window says to check its plug | S | `439:` `440:` |

### Settings

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| SET-1 | **Brightness**, lowest and highest | The light of the display follows. The lowest can still be read | D | `settings` `146:` |
| SET-2 | **Sleep after** 2 minutes. **Sleep now**. **Never**. Wake it with a tap, and with a swipe while a file is open. Put the clock of the computer forward by hours, while Home says **Ready** | Dark, and the light is off. The clock doesn't make it dark, only the time without a touch. The touch that wakes it presses nothing, and the page is as it was left | S D | `dark screen: sleeps, wakes` `413:` `420:` |
| SET-3 | **During a print**: each of the three. With **Screen off** and with **Show progress**, stop the print fan while the screen is dark | As named. A question of the printer wakes it, and so does an error. The fan does it once. When the screen is dark again the warning stands on it, at low light, until the fan turns | S D | `dark screen: sleeps, wakes, shows the print` `175:` `384:` |
| SET-4 | **Clock** | 24 hours or AM and PM, everywhere: Home, finish, **Start later** | S D | `settings` |
| SET-5 | **Offer to load new filament** off, then push filament in. On again, `AUTOLOAD ENABLE=0` in Mainsail, and open Dockside on another screen. Then **Restart Klipper** | No question. The switch stays off on both screens, and is on again after the restart | S R | `prompts: autoload and waste bin` `399:` |
| SET-6 | **About and messages** | The version that is installed, with the stamp that its `app/index.html` has behind `?v=`, and the last messages of the printer | S L | `settings` `367:`; in `test/socket.mjs`: `52:` |
| SET-7 | The address at the right, typed into a computer | Mainsail opens | L | `a network address that was not read is not` |
| SET-8 | **Restart Klipper**, **Restart Pi**, **Shut down Pi**, idle. Open each question once more during a bed mesh that Mainsail has started | Each asks first and does that. The display comes back by itself. During the bed mesh each question says that the printer is busy and can't be confirmed, and nothing happens when the mesh is over | S R D | `160:` `127:` `430:` |
| SET-9 | The same while a print runs | Not possible | S R | `160:` |
| SET-10 | Change settings, restart the Raspberry Pi | They are kept | D | `185:` |
| SET-11 | **Beep when the printer needs you** off, on, and Klipper restarted (`?beeper=1`, or a printer that has it) | Off is silent. On beeps three times, in a print too, and the print goes on. It stays as chosen after the restart. Without a beeper there is no switch | S R | `beeper:` |

### Your own filaments and Filament DB

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| OWN-1 | **Filaments**: add one with the screen's keyboard, a color by swatch, slider and code | It is in the list to load from, with this color | S D P | `editor: a filament of your own` |
| OWN-2 | Change it, copy an example, delete it, hide the examples | As named. A tool that has it loaded keeps what it has | S | `editor: the examples` |
| OWN-3 | Add one from OpenPrintTag | Vendor, material and color are taken over | S R | `catalogue: a filament of your own` |
| OWN-4 | Load it on the printer, look at a second screen | The same name and color there | R | `editor: in a filament change of a print` |
| FDB-1 | Filament DB on, with a connection string, against your real one. Off again. Forget it | The spools are there, with their weights. The string is never shown or logged | S R | `Filament DB: off and on, a connection string, forgotten` |
| FDB-2 | Load a spool, print something, compare the weight | It is less by about what the slicer said, once | S R | `Filament DB: the printer takes a print off its spool` |
| FDB-7 | Cut the filament of the printing tool, no backup, with a spool from Filament DB in it. At the question, **Cancel print**. Then once more in a new print: push new filament in, go on, and let it end | The first time that spool has less by what was printed. The second time that tool is left out, as its filament was changed. A printer from before 2026-12-31 leaves it out both times | S R | `443: a spool that ran out` |
| FDB-3 | Give a spool that is in one tool to another | Not possible, or it says where it is | S | `168:` `241:` |
| FDB-4 | Start a print with a spool that has too little | It says how much is missing before the start | S R | `stock: too little` |
| FDB-5 | Switch Filament DB's computer off, then print | It says that the amounts are unknown. The print starts after some seconds | S R | `235:` |
| FDB-6 | `?fdb=none`, or a printer without it | Nothing of it is in the way | S | `235: a spool that nothing changed` |

### Two screens

Display and browser, or two browsers, on the same printer. In the simulator, `test/socket.mjs` does this.

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| SCR-1 | A load: start it on one, answer on the other, on the printer's own screen and in Mainsail | The question is on all of them and goes away on all | R D | `test/socket.mjs` |
| SCR-2 | **Plate is clear**, a scheduled print and your own filaments, set on one | The same on the other within seconds | R D | `test/socket.mjs` |
| SCR-3 | Open a file on one. Start another print on the other. *Hold* **Start print** on the first | Refused, with the reason. The print that runs isn't touched | R D | `test/order.mjs` |
| SCR-4 | Dockside of an older version on one, the new one on the other | Neither undoes what the other has noted | R | `251: a page from before` |
| SCR-5 | **Bed mesh** on one. Look at Home, **Control** and the page of a tool on the other. Then load the first one anew in the browser | Both say *Working* and to keep your hands out until the printer is at rest. **Home**, the arrows and everything that fetches a tool are off until then, and nothing moves afterwards by itself | S R | `352:` `368:` |
| SCR-6 | Open the same one of your own filaments on both. Change its name on one and its color on the other, **Save** on both. Then change the name on both, and then delete it on one while the other has it open | Both changes are kept. The second name asks before it replaces the first. The deleted one doesn't come back unless you say so | R D | `411:`; in `test/socket.mjs`: `411:` |
| SCR-7 | In a print that the full waste bin has paused (only in the simulator at first: **Waste bin full**): **Later** on one, then **Change filament**. Look at the other, and keep your hands out | The other says to keep your hands out as long as the head moves, and doesn't ask to empty the bin meanwhile. Then the question of the filament change is on both | S R | in `test/socket.mjs`: `437: nobody is sent` |

### On a phone

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| PHO-1 | Each page, upright and sideways, on an iPhone and an Android phone | One column, or the bar at the left. Nothing cut off by the notch or the browser's bars. STOP always in sight | P | `66:` `sizes:` `400:` `428:` |
| PHO-2 | A load, a print and a calibration step from the phone | What the hands have to do comes first. Every button can be reached | P | `66: on a phone the steps of a load` |
| PHO-3 | Scroll with a finger on a *Hold* button, on a bar and on the drawing of the bed. Then flick the page, and stop it with a finger on each of them that rests there for a second | It scrolls, nothing starts, and the bar keeps its value | P | `66: on a phone a finger scrolls the page` `359:` `363:` `433:` |
| PHO-4 | Lock the phone for 10 minutes during a print, unlock it | The numbers are those of now, or it says that it is connecting | P | – |
| PHO-5 | Enlarge **Home**, **Control** and a dialog with two fingers, move about with one, also from a bar, and turn the phone. Tap **STOP** once meanwhile. Scroll down in **Files**, up again a bit, and let the screen sleep. There again, switch the network off and on, and look at a file. The same in **Settings** with the network. Then make it small again, once with the fingers on the large picture | The text gets larger. **STOP** and the bar stay where they are, and what STOP says is in sight. No bar changes its value. After the dark, the network and the file the same part of the page is in the window. *Printer connection lost* has its title there | P | `401:` |

### On the Raspberry Pi's display

| ID | Do | Expect | Where | Automated |
| --- | --- | --- | --- | --- |
| PI-1 | Install as [pi/README.md](../pi/README.md) says, without `--control` | The page comes up and only looks | D | `pi/test_kiosk.py` |
| PI-2 | `--turn` as the display is mounted. Tap all four corners | The picture is upright, and the taps land where the finger is. On a display that is mounted upright the page has the phone layout | D | – |
| PI-3 | `--control`, then `--look-only`, then `--control` | It changes with the next start of the page | D | – |
| PI-4 | Install during a print, a paused print, a print from a computer, and after `PAUSE` with nothing printing | It refuses, and says which of them it is. For the last one it says what ends the pause | D | `pi/test_kiosk.py` |
| PI-5 | Start the Raspberry Pi with and without the display. With it, rename `~/dockside` and `sudo systemctl restart dockside`. A minute later give it its name back, then `sudo systemctl reset-failed dockside` and `sudo systemctl start dockside` | With: the page comes by itself. Without: no failed service. Renamed: after that minute `systemctl --failed` names `dockside`. At the end the page is back | D | – |
| PI-6 | End Chromium (`pkill chromium`), idle | The light goes on, the page is back by itself | D | `pi/test_kiosk.py` |
| PI-7 | A print of some hours, once with the display on and once with it dark. Read `klippy.log` | No *Timer too close*, no lost bytes to a board, no pause in the print. Chromium stays on two cores | D | – |
| PI-8 | The same with the camera open for 10 minutes | The same | D | – |
| PI-9 | Leave it on for three days | No restart in `journalctl -t dockside`. Memory doesn't grow without end | D | – |
| PI-10 | Update the files, `sudo systemctl restart dockside` | **About and messages** has another stamp behind the number | D | `test/cache.mjs` |
| PI-11 | `--remove` | The display is free again. Klipper, Moonraker and Mainsail are as before | D | – |
| PI-12 | Wet, dirty and gloved fingers. Read it from a meter away, in daylight and in the dark | It can be used, and STOP can be pressed | D | – |

## 6. The first session at the printer

One after the other, cold, before anything else from stage 4. Each needs the one before it.

1. NAV-7, HOM-1 and HOM-2 looking only. Everything shown is true.
2. FLT-1 and FLT-6: STOP while nothing moves, then the restart. **Nothing else before STOP is proven.**
3. CTL-1: home. A finger on the reset button.
4. CTL-2 with 10 mm in the middle of the bed, each direction once.
5. CTL-4 in the middle, then in each corner.
6. TOOL-1 and TOOL-2 with one tool, then with all.
7. HEAT-1 with the bed only, then HEAT-4, then FLT-3.
8. TOOL-6, MNT-7: compare with Mainsail once more.

Then stage 5 with one tool, and with filament that is easy to print.

## 7. When a version passes

- [ ] Stage 1 to 8 are done **with the same commit**. A change to the app starts at stage 1 again, and repeats the
      cases at the printer that the change can reach.
- [ ] No open issue of P1, and none of P2 where prints, tools or data can be wrong ([#249](https://github.com/hyiger/dockside/issues/249)).
- [ ] Every case passed, or has an issue and a sentence that says why it may wait.
- [ ] At the printer: at least one whole print each with one tool, with several matched tools, with a filament
      change in the middle, with a backup that took over, and one that was scheduled.
- [ ] README.md, NEEDS.md, SAFETY.md and the port's install guide say what has been tried, and with which version.

A version that has done stages 1 to 3 only can be used to look, and may be called *tested in the simulator*.
Nothing more.

## 8. What this plan can't show

- The simulator does what we believe the printer does. A case that passed there says nothing of the printer.
- The cases that are only in the simulator (part 2) stay untried on a printer. When one happens by accident,
  write down what the page said and what the printer did. It is worth more than a test.
- One printer is one combination. 4 tools, 5 tools, other nozzles and an older port each need their own record.
- Nobody has measured how well strangers find their way. Let somebody who has never seen Dockside do FIL-1, PRN-1
  and FLT-7 in the demo, without help, and write down where they stop.

## 9. Record of a run

Copy this into an issue, one for each session. A case that isn't in it wasn't tried.

    Date, who:
    Dockside (commit, and the stamp in About), where it ran:
    Port (commit), Moonraker, boards:
    Printer: number of tools, nozzles, plate
    Browser or display, phone:

    | ID | Where | Result | What happened |
    | --- | --- | --- | --- |
    | NAV-7 | L | pass | |
    | FLT-1 | R | fail | issue #..., the page said ..., the printer did ... |

    Not tried, and why:
    Stopped early, and why:

*Result* is `pass`, `fail`, `blocked` (couldn't be tried, because of another failure) or `skipped`. With a
failure, keep `klippy.log`, `moonraker.log`, a picture of the screen, and what was tapped last.
