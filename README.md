# Dockside

A touchscreen for a Prusa Core One with the INDX tool changer on
[Klipper](https://github.com/hyiger/coreone-indx-klipper). Made for the Raspberry Pi Touch
Display 2 (7 inch) in landscape, 1280 x 720. It talks to Moonraker.

**[Try it in the browser](https://hyiger.github.io/dockside/app/?port=back)**, best on a tablet. The printer
behind it is simulated, so nothing can break. It has the newest printer software.

**New to it? [A tour with pictures](docs/TUTORIAL.md)** shows how to load filament, print a file and
answer the printer.

![Home with 8 tools](docs/tutorial/home.png)

| A filament change, step by step | A print |
|---|---|
| ![Filament change](docs/tutorial/change-push.png) | ![Print](docs/tutorial/print.png) |

## Tell me what you think

This is a **prototype**, and advice is what it is here for:
**[give feedback](https://github.com/hyiger/dockside/issues/new?template=feedback.yml)**. What did you
look for and not find? What is in the way? Is it right for a printer with 4 tools, or 5?

**What has run on a real printer.** It is in use on one, on the display and in a browser, with 8 tools and
PLA. From it, that printer has homed, moved the head, changed tools, loaded filament, cleaned a nozzle,
measured its tool offsets and printed: with tools mapped to other docks, with a spool that took over from
another, and with a print that started later (2026-12-17 to 23). By the record of the Klipper port, a spool
of Filament DB and one at the NFC reader have been chosen in it, too (2026-12-25). All of that was Dockside
0.2 as it was on those days: since 2026-12-21 the commit `ccab0dc`, also by the record of the port. Which one
it was before that, and whether it was a newer one by 2026-12-25, wasn't noted. So nothing that came after
`ccab0dc` counts as tried there. Much of the rest has only run against the simulated printer, so be at the
printer when you try something for the first time.

"Dockside" is a working name. This is a private project, not connected with Prusa Research or Bondtech.

## Get it

**On a Core One with INDX you don't have to download anything.** The
[Klipper for that printer](https://github.com/hyiger/coreone-indx-klipper) brings the Dockside that fits it:
in the browser at `http://<name of the printer>.local/dockside/`, and on a display of the Raspberry Pi. It
updates Dockside too.

The [releases](https://github.com/hyiger/dockside/releases) here are for a look at the simulated printer on
your own computer, and for people who set up their Raspberry Pi by hand. So far they are test releases.

## Run it yourself

Unpack the file of a release, or clone this repository. In that folder:

    node serve.mjs

Then open <http://127.0.0.1:8127/app/>. Needs Node 20 or later, nothing to install.

| Address | What |
|---|---|
| `/app/` | 8 tools, and the port from before #414 (2026-12-24). The newest one is `?port=back` |
| `/app/?tools=4` | 4 tools |
| `/app/?speed=3` | everything three times as fast |
| `/app/?kiosk` | the bare 1280 x 720 screen, whatever the window (with `printer=` too) |
| `/app/?runout=m600` | a printer that does not go on with another tool by itself |
| `/app/?port=old` | the macros from before 2026-12-20: their safety check knows only prints of a file |
| `/app/?port=414` | the port since hyiger/coreone-indx-klipper#414: it knows whose tool assignments it has (`docs/SAFETY.md`) |
| `/app/?port=415` | the port since #415: it also knows in which dock the head was left |
| `/app/?port=next` | the port of 2026-12-27, up to #491: a load that is aborted before it feeds leaves the tool as it was, the printer's own screen asks for the spool, a pause notes its tool, the fan of the heat break is watched, and speed and flow go back to 100 % for each print |
| `/app/?port=needs` | the port of 2026-12-28 (#493 to #495, `NEEDS.md`, 44 to 48): as `next`, and it looks once more itself whether a speed, a height or a pull is still for this print and this filament, and what is in the tool that takes over |
| `/app/?port=asks` | the port of later that day (#509 to #511, `NEEDS.md`, 49 to 52): as `needs`, and it looks whether a start is still for that plate and that version of the file, a *Resume* for that pause, and *Mark as empty*, *Save* and *Unload* for that filament |
| `/app/?port=fan` | the port since 2026-12-29 (#523, `NEEDS.md`, 53 and 54): as `asks`, and it refuses a *Resume* while the fan of the heat break is known to stand still, and what is for a tool that has another nozzle by then |
| `/app/?port=back` | the port since 2026-12-31 (#585 to #590), the newest: as `fan`, and an offer to load that was covered comes back, PCTG isn't taken for PC, a heater test that was refused is kept with its reason, a chamber sensor that says 0 has no reading, the chamber counts as warmer under a hot bed, and filament that leaves its sensor in a print counts when it comes back |
| `/app/?port=next&fdb=on&reader=1` | as `next`, with Filament DB switched on and an NFC reader for the tags of spools (`NEEDS.md`, 37), which numbers a tag when it is read (#451). **Hold a spool to the reader** beside the screen does that |
| `/app/?view=files` | begins with that page: `home`, `files`, `control`, `care` or `settings`, with a real printer too. With anything else it is Home |
| `/app/?beeper=1` | a printer whose own beeper calls for you (`NEEDS.md`, 36) |
| `/app/?keep=0` | a printer from before 2026-12-18, which does not note the tools of a delayed print |
| `/app/?slots=0` | a printer from before the port kept a spool for each tool (`SET_FILAMENT_SPOOL`). Made for the tests |
| `/app/?printer=<host>:7125` | a real Moonraker, **looking only**: nothing that changes something is sent, and the buttons that would are shown as not there. In a browser the screen is fitted to the window, and on a phone the main pages are one column (see "On a phone" below) |
| `/app/?printer=<host>:7125&control=1` | a real Moonraker, allowed to act. Not all of that is tried on a printer (see above): be at the printer |
| `/directions/` | the three first drafts of the home screen |

`light=1` is no option for an address of your own. `pi/kiosk.py` adds it for the display of the Raspberry Pi: the page then
sends the brightness to that program, and shows no mouse arrow until a mouse moves. With any other server the brightness
in Settings does nothing then.

A real Moonraker can only be reached from a copy that you run yourself: a browser does not let the
hosted page talk to a printer in your network, and that page says so. An address that can't be one,
such as a port that is too large, is said at once, too. Open your copy as `http://127.0.0.1:8127/...`, with the
number: Moonraker trusts that address, and refuses a page that was opened as `http://localhost:8127/...`
(the page gets no connection then). The server answers the computer it runs on only. For another
device in the network, the printer's own copy is at `http://<name of the printer>.local/dockside/`, from
the card image or the installer of the port. That copy may act on the printer; `/dockside/look` only shows it.

**The printer's own copy is the version that the Klipper port names**, and can be older than what is here. The port's
installer (`coreone/install.sh`, for the first time and for every update) and its SD card image put `~/dockside` on that
version. An update of the port does that also when a newer one is there, and doesn't say that it goes backwards. It stops
when files in `~/dockside` were changed by hand, or when there are commits that are nowhere else. With `--no-dockside` it
leaves Dockside as it is: the files, the lines of the web server and the display. The port's check
(`coreone/install.sh --check`) then reports that Dockside is another version than the port's. **Settings**, **About and
messages** says which one a page is: the number, and in brackets the stamp of its files, which is another one after any
change. `app/index.html` has the same stamp behind each `?v=`.

Tests (they press the screen in a headless Chrome): start the server, then `npm test`. Pictures of
every page go to `shots/`. GitHub runs the same for each pull request. What keeps hands, tools and prints
safe, which test holds each rule, and how a failure of the random order is run again:
[docs/SAFETY.md](docs/SAFETY.md).

What a person has to try before a version counts as tested, in the simulator and at the printer:
[docs/TEST_PLAN.md](docs/TEST_PLAN.md).

The tests start the Chrome that is installed, without a window. While they run, the icon of Chrome
in the Dock brings up that copy and not a window of your own. To keep them apart, unpack Google's
[Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/) (`chrome-mac-arm64.zip`)
into `.browser/` of this folder: the tests take that one when it is there. `CHROME=/path/to/a/browser`
names any other, as on Linux: `CHROME=/usr/bin/google-chrome`.

After a change to the app: `node stamp.mjs`. The web server of the public page lets a browser keep
files for ten minutes; a new version number in `app/index.html` makes it take the new ones at once.
The tests fail if it was forgotten.

On the display of a Raspberry Pi: see [`pi/`](pi/README.md).

## What is real, what is placeholder

Real:
- The pages, and all the steps and prompts. The wording of the prompts is that of the port's
  `coreone/macros/*.cfg`.
- The commands it sends and the status objects it reads, as the port has them on 2026-12-31
  (hyiger/coreone-indx-klipper `03464385`). An older one has fewer of them, and the page goes by those that are there.
- The client for Moonraker (`app/api/moonraker.js`), in use with a real one. The tests have a websocket on
  this computer in its place, with the simulated printer behind it. It connects again by itself.

Placeholder:
- The printer (`app/sim/`). Times and temperatures are shortened. A "hand" pulls filament out and
  pushes it in some seconds after it is asked to.
- Colors, names and vendors of the filaments, and the list to choose from (`app/library.js`).
  With `?fdb=on` the simulated printer has Filament DB switched on, with spools that are made up
  (`app/sim/data.js`); `?fdb=none` a printer without the bridge to it. Switched on in its page, a
  print the simulated printer ends is taken off the spools of its tools, as the file's grams say.
  The catalog is the real one; `?catalogue=/test/opt` gives it the invented files of the tests.
- The files and their pictures.
- The macros that the screen moves the printer with (`SCREEN_HOME` and the others, `SCREEN_FEED`,
  `INDX_RELEASE_NOZZLE`): the printer has them since 2026-12-16. Home, moves and tool changes have run
  there, `SCREEN_FEED` and `INDX_RELEASE_NOZZLE` not yet, see `NEEDS.md`.
- What is left on the spools, and the list of past prints.

## How it behaves

- **The number of tools** is what the printer reports: 2 x 2 large cards up to 4 tools, 3 x 2 up
  to 6, 4 x 2 up to 8.
- **What moves, heats or prints** from a page starts with a button that is held for 0.6 seconds.
  The long press on the map counts as that. The move arrows, short steps of *Extrude* and *Retract*, and the
  answers to a prompt are plain taps. Some answers are held too: those that start a delayed print, send a stuck
  nozzle into a dock, or go on with a print that waits for a full bin, *Load* for a spool that was held to the
  reader or chosen from the printer's list, and *Load again* for a tool that isn't feeding. A plain button acts
  when the finger lifts from it, however long it was down.
- **What has only just come under a finger takes no tap** for its first half second: a dialog or a prompt, what
  was below one that has closed, and what the page has moved there. So a second quick tap does not answer a
  question that nobody has read. After the dark screen it is 0.8 seconds, and somebody who goes on tapping in one
  place presses what has come up there after 1.5 seconds. A button that is held there begins to fill when that half
  second is over. The same button again, the keys, the steps and the arrows wait only after the dark screen, and *STOP* never
  waits for this.
- **STOP** is always at the left. It takes two taps in the same place within 4 seconds: a stray
  touch does nothing, hammering on it works. What it says between the two is at the top, clear of *Pause*,
  *Resume* and *Cancel print*, and a tap puts it away. It is Klipper's emergency stop. If the printer refuses it,
  or does not say within 2.5 seconds that it stopped, the screen says so over everything else. Until then
  nothing on the page can be pressed. A
  screen that only looks has no STOP, and shows that in its place. A second finger or the heel of the hand on
  the glass doesn't keep it from working, also when it scrolls the page, nor does a finger that slips a little or comes
  down just beside it.
  While the page is busy, taps count by when they were made.
- **A screen that only looks** (no `control=1`) shows everything, and sends nothing. What would send
  something to the printer is dimmed before anybody presses it: every button that is held, the bars,
  and the plain buttons such as the light, pause and cancel. The question which spool is loaded doesn't come
  there, in a load or in a filament change: that screen shows the printer's. A press says "View-only mode", and
  that is the screen's own word: "Printer rejected the command" is kept for what the printer refuses. Its own
  settings (brightness, sleep, clock) are kept in the browser, because it can not keep them at the printer.
- **After a lost connection** the screen asks the printer what it does. Until the answer is there it
  shows the old readings as old, and sends nothing but STOP. A connection that is there but says nothing is
  asked after 8 seconds, and is over after 8 more. An attempt to connect that nobody answers is given up after 8
  seconds, too, or when somebody comes back to the page, and the next one follows. A command that is pressed after
  3 seconds of silence goes out only when the printer answers, and until then the page of a print says that it isn't
  sent yet. Otherwise it could be carried out much later, when nobody expects it. What was sent and never confirmed
  is said, such as "Print not canceled". For what moves or heats that is said at once, with "Printer connection
  lost", since the printer may still do it.
- **Pause and Cancel print while something heats** are sent at once. Since hyiger/coreone-indx-klipper#468 and #470
  (2026-12-27) a cancel ends a wait for a temperature within about a second, and a pause ends one for the bed or the
  chamber that is a line of the file by itself. Otherwise, and on an older printer, they have their turn when the step
  that the printer is at has ended. The page says that they wait. Only STOP ends any step at once.
- **A question about the tool in the head** (change its filament, heat it) is for that tool only. If
  the print takes another one meanwhile, the question is void and has to be asked again. A hold
  ends without doing anything if its button became another one, if a question covers it, or if the
  keyboard focus leaves it.
- **A file can be started, now or later, only when the printer has said what is in it.** Until then
  the page says "Reading file…"; without an answer, "Couldn’t read this file" and "Try again".
- **"Later" at a lost or unknown nozzle** puts the question away, not the fault: "Recover nozzle"
  stays on Home, Print and Control, and the next loss asks again. Until it is recovered no print starts from
  here and none is scheduled, and one that is scheduled is canceled: somebody may have a hand in there. To put it back by hand is only asked
  when the print has paused and the head has stood still for a second.
- **A tool change of a print that failed** has a page of its own: what to look at in the dock, whether the
  nozzle is heated, and **Try again**, which is held. The printer then repeats that change and goes on. Until
  then it takes nothing else that would go on, so *Resume* and *Change filament* aren't offered. When the
  printhead has to be pushed by hand, the heater has to be off first.
- **A print that paused because the waste bin is full** asks to empty it, and each answer goes on with the print:
  they are held. *Later* puts the question away and *Resume* brings it back. *Care*, *Waste bin* has a switch for
  that pause. **Other fans** that stand still in a print (print, dock, chamber and filter fan) are named at the top.
- **In a chamber that is too hot, or whose temperature the printer hasn't read for five minutes,** the printer turns every heater off
  again and cancels each print. Until that is over, whatever heats or starts a print is off here, with the reason. Turning off, *Cool
  down*, *Cancel* and STOP stay. The fans that the printer holds at full speed then can't be set. A sensor that says 0 isn't plugged in, or
  is broken: the temperature is "--", and the message says to check the plug.
- **On a phone**, or in any window of a real printer's page that is narrower than 900 px or lower
  than 500 px (`/app/?narrow` shows the simulated printer that way), every page has a layout of
  its own: one column that is scrolled as a page, with the pages at the bottom and STOP always in
  the window. A finger that stops a page while it glides presses and holds nothing. One that goes up or down
  scrolls, also from a bar or from the drawing of the bed. A bar follows only a finger that goes sideways.
  Two fingers enlarge the page, up to what the browser allows, and make it small again. Meanwhile one finger moves it,
  also from a bar or a picture, and what opens is brought into the window. After the dark screen or a
  lost connection the same part of the page is in it, and so is that of the list of files after a look at one. **STOP and the bar of the pages stay where
  they are on the glass, and as large**, and so does what STOP says.
  Nothing to tap is smaller than 44 px on the glass, except the keys of the keyboard,
  which are as narrow as a phone's own (ten in a row) but as tall. During a load or a change, what
  to do now comes first. Held sideways the pages stay at the left and more stands side by side.
  Down to 320 px wide the words stay in their boxes, however long a print takes, and each of eight
  tools can be tapped.
  The page on the Raspberry Pi's display goes by the same rule. It is wide because that display is 1280 x 720. Mounted
  upright, or on a smaller display, it has the phone layout. Only `?kiosk` ignores the window: it stays 1280 x 720, and
  what doesn't fit is outside.
- **With a keyboard** (in a browser, or plugged into the Pi): Enter is a tap, held it is a hold, the
  arrows move a bar, Escape closes a dialog. A key that repeats is one press, also on STOP. A short Enter or the
  space bar on a button that has to be held starts nothing, and the page says how to press it.
  When a page opens, or the button that was pressed is gone, the focus goes to the title: a second
  Enter presses nothing there. A dialog gives it back when it closes. Nothing takes it away from STOP,
  which has it again after a lost connection. Any key wakes the dark screen, does nothing else until it
  lifts, and leaves the focus where it was. For 0.8 seconds after the dark no key does anything, whoever has lit the
  screen, but Enter and the space bar on *STOP*. A dashed line is around the button, the bar or the object on the bed
  that the next key goes to. A title that has the focus has none. The line around a tool in the
  printhead, and around what is selected or chosen, is solid.
- **With a screen reader**: what is chosen is said, not only shown. A set of which one holds (a step,
  a material, the clock) is a group of radio buttons with a name, the pages of a page are tabs, the
  switch in Settings is a switch, and tools taken together are pressed buttons. What comes up by itself,
  such as a warning, a short message, the next step of a load, or a calibration that asks, fails or is
  done, is read out once. Every button that has to be
  held says so in its description, and says it again when a screen reader or a voice taps it. The tests ask the browser's accessibility tree for it. Not tried with a screen reader itself.
- **One place for the tools: Home.** Tap a tool for its filament, nozzle, offsets, pick up and put
  away. Long press (or "Select") to take several and load, change, unload or purge them in a row.
  When the printer offers to load filament that was pushed into an empty tool, a tap on a material
  leads on to its vendor and color, as Load does; while a load of that tool is being chosen, the
  offer stays behind it and the load answers it. A load that is aborted here before anything was fed
  leaves the tool empty again (since #417 the printer sees to that itself: the tool keeps what it had), and "Mark as empty" on a tool's page clears a filament that is
  assigned but not there (both by `CLEAR_FILAMENT`: nothing moves or heats). "Filament" on that page says which
  filament and spool a loaded tool has (`SET_FILAMENT` for another material, `SET_FILAMENT_SPOOL`).
- **Setting up a new printer** is led by the printer itself, where its firmware can (the port's
  `SETUP_PRINTER`, `SELFTEST_PRINTER` and `CALIBRATE_PRINTER`): a self-test in which nothing moves,
  then every calibration in the order of what needs what, each with a question before anything
  moves, saved as it goes and picked up again after the restarts of Klipper. The screen shows those
  questions as the printer words them. What it adds is the way in. A printer with no dock measured
  is not called "Ready": Home says "Not set up" and has "Set up this printer" where "Print a file"
  is otherwise. A setup that was stopped is named on Home with the step that is next and a button
  to go on, and if the head was left at a dock with the motors off, Home says to push it to the
  middle first. The same stands under the nine steps of Care, with the self-test by itself. While
  the printer's setup asks or works, the nine steps of Care are grayed out and the screen's own
  page for a dock stays away, so that nothing is measured behind the setup's back. A printer
  whose firmware has none of this shows the nine steps only, and promises no self-test.
- **Calibration** is the second tab of Care: nine steps in the order that a new printer needs them,
  each with what it is for, what has to be ready, the run, and a picture of the result. What is
  measured and not saved yet is named at the bottom. What a printer has no section for in its
  configuration is grayed out.

  | | Command | Shows |
  |---|---|---|
  | 1 Filament sensors | `INDX_FILAMENT_SENSOR_CALIBRATE` | what each sensor says now |
  | 2 Homing | `COREXY_HOME_CALIBRATE` | |
  | 3 Docks | `INDX_DOCK_CALIBRATE`, `_ACCEPT`, `_ABORT`, and `_ASIDE` where the printer has it | one dock after another, the hand in between |
  | 4 Heater test | `INDX_HEATER_SELFTEST` | both temperatures over time, and why the last test skipped one |
  | 5 Bin position | `INDX_CLEANER_CALIBRATE` | how far the bin is off |
  | 6 Tool offsets | `INDX_TOOL_OFFSET_CALIBRATE` | every nozzle in X and Y, and a table |
  | 7 Bed level | `BED_MESH_CALIBRATE` | the bed as it is being touched |
  | 8 Vibrations | `SHAPER_CALIBRATE` | what each shaper leaves |
  | 9 Pressure advance | `INDX_PA_CALIBRATE` | a value for each tool |
- **The tools of a file.** A file names its tools by number. Its page shows what each of them wants
  and which tool of the printer gets it, with the filament and the nozzle that are there. "Match
  tools" leaves what fits and gives the others the free tool that fits with the nearest color; a tap
  on a row chooses one by hand. A tool prints one color, so choosing one that is taken swaps the two.
  The same sheet says who goes on when a tool runs empty, if the printer can do that (`NEEDS.md`, 30).
  If somebody puts other filament or another nozzle into that tool, it does not count any more, and
  the page says why. What does not fit can be put right from that sheet: "Load", "Change" or
  "Unload" lead through the steps for the tool with the file's material offered first, and "Update
  nozzle settings" says which nozzle it has. After the steps, or if they are left again, the page of
  the file is back with what was chosen on it. If the slicer sent the file again in the meantime,
  that choice was for another file: it is dropped, and the screen says so. Sent before the start:
  `M863`, `M864`.
  A file that names more tools than the printer has can not be started.
- **Is there enough filament?** The same rows show the grams that the file needs and what is left on
  the spool. If that is too little the page says so, and the button is "Print anyway". A tool that
  goes on when the first is empty is shown apart and counts. "Amount unknown" is no shortage.
- **One check before every start.** Start print, Start later and a delayed print that is set again
  after "Plate is clear" ask the printer for the same things right before they send (`askAll` in `files.js`):
  the print that runs, the tools and their docks, the materials, the nozzles and their offsets, the
  inlets, the spools and the plate. What can not be read is not taken as well, and what is new since the
  page was read is shown first. The tools of the file and the start go to the printer as one script, so
  that nothing gets in between. A tool can not be used, by one rule for the page, the picker and the tool
  that goes on for another, when its dock was never measured, its sensor gives no reading, or the
  printer declines offsets that are not measured. A delayed print is looked at until its time: when its
  tools are not any more what somebody saw, Home says so, and in the last minute and a half it is
  canceled. Too little filament does not cancel it, as that ends in a pause. Its time is counted by a
  clock of the printer that nobody sets. So every screen goes by the same moment, also one whose own
  clock is wrong or is put right meanwhile.
- **What is for a printer at rest is refused by the printer in a print.** A print that somebody else
  sends can begin in the moment of a tap. So what heats, moves, starts or closes something without a
  print goes behind `_SCREEN_CHECK` of the port in one script (`atRest` in `ui.js`), and the printer
  runs none of it when a print is there. What turns heat off asks first instead (`coolDown`), and only goes
  behind that check when there is no answer.
- **Hands.** A page only asks for a hand in the printer while nothing prints and nothing moves. While any
  command is at work, also one of another screen or from before a reload, Home says *Working* and to keep
  hands out, and nothing that moves the head is sent behind it (`waitsBehind` in `rules.js`), except the
  answers to a load, a filament change, a cold pull or the setup that waits: beside those the printer lets
  no screen begin anything. "Plate
  is clear" waits until the printer has stopped moving; the last page of an unload or a calibration
  gives way to a print. After a dock is given up or could not be measured, the printhead has to be moved away from it by hand before
  anything can home. Which dock that is, the printer keeps since #415, also over a restart. With an older one the screens
  note it next to the plate, as that one forgets it (`putIn` in `store.js`). A home counts when it stays: Klipper says so as soon as it begins. While the
  dock screws are tight, no tool is fetched here and no print can be started or scheduled, until somebody says *All loosened*:
  after the printer's own setup, which notes that itself, and after docks that were calibrated from Care
  or a console, which the screens note next to the plate (`noteTight`), with the docks that are picked and
  not measured yet: until the last one is, the other screens ask to keep the screws tight, unless a tool has to be parked first. While a dock waits for the push, only the screen that
  began it asks for the hand and can measure. Another one, also the same after it was loaded anew, has to **Take over**
  first (`whoseHand` in `rules.js`). No page asks for a hand while a scheduled print can start by itself in the next ten
  minutes: it offers to cancel that one first (`startsSoon` in `plate.js`).
- **Is the plate clear?** The printer can not see it. After every print, also a canceled one, and once on a
  printer that Dockside is new to, somebody has to press "Plate is clear" before a file can be started here,
  now or later: until then "Start later" and "Start print" are there and off, and say why. If a delayed
  print is due after another one, the screen takes it back from the printer and sets it again once the
  plate is clear. If its time is over by then, or the file was replaced, its page opens and nothing starts
  by itself. This only works while the screen runs (`NEEDS.md`, 27), and a print that is started from
  Mainsail is not held back.
- **Preheat** on Home heats the bed alone, or the bed and one tool, for a material. A tool that is in
  its dock is picked up first; if that fails, nothing heats. "Cool down" turns all heaters off. The
  temperatures are the printer's own for that material, with what its configuration changes, and the
  sheet says which entry they are from: PETG-CF and PLA+ take those of PETG and PLA. A name that goes on with
  a letter is another material (PCTG isn't PC), and has none unless it was added at the printer. If the
  printer does not say them, nothing is taken in their place.
- **Materials** are those that the printer reports, the usual ones first; a material that it knows under
  several names (TPU, its FLEX) has one button. Every one can be loaded without a spool from the list.
- **Your own filaments.** Settings, "Filaments": a list of material, name, vendor and color that you
  add to, change and delete from. A word is typed on the screen (the display has no keyboard; one that
  is there works too), a color is taken from a row of usual ones, set with three bars, or typed as its
  code. The material is one of the printer's or a name of your own, and the screen says which
  temperatures the printer has for it. When a tool is loaded, your own come first, and "Add filament"
  makes a new one on the way. The examples can be hidden. The list is kept at the printer (Moonraker's
  database, `dockside`, each filament as its own field of `filaments`), so every screen of it has the same; a screen that only looks can
  read it. What another program has left there in a form that can't be used counts as not set: a spool without
  a name or a color shows as "No color set", and it stays as it is until you choose another. When another screen has changed or deleted the filament that
  you're editing, Save keeps what was changed there, and asks before it replaces the same detail or puts the filament back. What is left on a spool is not kept, and the keyboard on the screen has no accented letters.
- **The OpenPrintTag catalog.** A new filament of your own can come from the
  [OpenPrintTag database](https://github.com/OpenPrintTag/openprinttag-database): "From
  catalog", a brand, then one of its filaments, and the editor has its material, name, vendor and
  color, to change before it is added. It remembers where it is from, and the temperatures the
  catalog gives are shown as what it says; the printer heats with its own. The screen fetches the
  files that database.openprinttag.org builds for its own pages (`app/catalogue.js`): the list of
  brands, then a brand when it is opened. They are not offered as an API and may change, so only that
  file knows what is in them. What was fetched is kept at the printer (`dockside`, `catalogue`), for
  every screen and for a printer without the internet; a copy older than a week is fetched again when
  the net answers, and "Refresh" does it now. A screen that only looks can browse it. With
  Filament DB on, there is no catalog: Filament DB is then the only list.
- **A nozzle** has a size, can be for a high flow, and can be hardened for abrasive filament. All three
  are shown in the sheet of the tool and set there at once.
- **Files** are shown newest first, or from A to Z by folder. Where files of several folders stand side
  by side each one names its folder, so that two files of the same name can be told apart; their page,
  the dialogs about them and a print that waits name it too. "History" lists the past prints with
  how they ended. A tap opens the file with all its checks, a file that was deleted stays readable.
  The glass at the top right searches: part of a name or of a folder, several words in any order,
  typed on the screen. Beside it files can be kept to a material or to one or several tools. A file
  that the printer has not told of yet is not left out by that and not taken for a match: it comes
  last and says "Details pending". The headline says how many of how many are shown, the arrow shows
  all again, and after a look at a file, a lost connection or the dark screen the list is where it was. Of a long list only the tiles near the window are
  built, so that thousands of files keep neither the page nor **STOP** waiting. The simulated printer has "Add
  300 files" under the screen to try it with. The past prints are not searched.
- **A temperature to the degree.** The sheet of a heater has the printer's own values for the
  usual materials and a bar in steps of 5. Between them the number itself can be tapped to type it
  on a pad of digits, where the first digit takes the place of the old number, and "−" and "+" change it by one. It goes no higher than the printer allows
  (`max_temp` of `[extruder]` and `[heater_bed]`), and heating still needs the button to be held.
  In a pause the sheet of the nozzle says what *Resume* does with the temperature. The printer notes the
  one that it paused with, and *Resume* goes back to it once the printer has turned the nozzle off in
  that pause, after ten minutes or for a stopped fan or a full waste bin. A filament change that stopped
  goes on at the temperature that it began with, and the print after it.
- **The camera.** If Moonraker lists a camera, the page of a print has "Camera": the picture of the
  camera with the name of the print and how far it is, "Pause" beside it and STOP where it always is.
  The page goes along with the printer: when the print ends it says so, and when another one begins, at
  whatever screen, it has that one's name, preview, objects and "Pause", and "New print, started 14:05"
  (or its date, if that was another day), also for the same file once more. "Pause" is for the print
  that was shown when it was pressed. What is wrong with the print stands there too, in one line, as with
  a fan that has stopped; a tap opens what it means, or the page of the print. **Preview** and **Bed** of a print do the same. A preview that was
  opened from Files stays with its file. The picture is
  fetched every two seconds, and only while it is looked at, which is little work for the Pi; the
  moving picture is there when it is asked for. The page says how old the picture is and when the
  camera does not answer, and never shows the picture of the model in its place. A printer without
  a camera has no such button. The simulated printer has "Toggle camera" under the screen.
  A camera behind go2rtc, as Mainsail sets it up (service `webrtc-go2rtc`, its address
  `.../stream.html?src=<name>`), is shown as its moving picture at once,
  as MP4 pieces over go2rtc's websocket (`/api/ws?src=<name>`), and
  says "Live" while it moves. If that fails twice, without running for 20 seconds in between, the page
  offers "Try snapshots", says how old the last picture is, and goes on trying. The snapshots are single
  pictures from go2rtc (`/api/frame.jpeg?src=<name>`, or the camera's own snapshot address if it has one),
  instead of the video and never beside it; "Live video" goes back. The choice is for this camera, until
  its page is closed. If neither comes, the page says that. Home has a camera button whenever the printer lists a camera, so it can
  be looked at without a print. If the camera is listed at the printer's own name (`klipper.local`), and
  the page has reached the printer by another one, from another network, the camera is asked by that one. Tried once with the printer's own Buddy3D camera through its go2rtc
  (1920 x 1080, live after about five seconds); the tests use a relay of their own with a test
  picture. Not measured on the Pi: the Pi 5 has no hardware for H.264, so the moving picture is
  decoded by its processor while the page is open.
  On an iPhone every browser is Safari underneath, and has no Media Source, which plays the picture
  everywhere else. Since iOS 17.1 there is Managed Media Source, and Dockside takes that where the usual
  one can't play, and only there. An older iPhone, or any browser that can play neither, gets the same
  single pictures without being asked, and says "Snapshots only". For each of them go2rtc runs `ffmpeg` once on the Pi, only while the page
  is open. A browser that plays nothing by itself, as a phone that saves its battery may, gets "Play" on
  the picture; the page goes on asking about once a second, so it also starts when the browser lets it again.
  Tried with Safari's engine on a Mac, with its usual Media Source and with that taken away: the printer's
  camera, and a test camera while the engine refused to play before a tap. Not yet on an iPhone.
- **Feed by hand** (**Extruder** in Control, or **Manual feed** of the tool in the head) pushes or pulls
  2 to 10 mm, to see whether the filament moves. A printer that says it can (`max_pull`) also pulls 30 or
  60 mm at a time, to get a piece out; that is held, and the printer may record the tool as empty then. An
  empty tool has no temperature of its own: choose the material that is in it. With no tool in the head,
  the page offers to pick one up. What the printer has no command for is gray, with the reason.
- **Readings** in Care show what the printer sees: filament at each dock, nozzle, door, axes, fans. A
  fault and a lost connection have a button to them, and the arrow leads back. "Not reported by this
  printer", "No current reading" and "not live" are three different things. "Temperatures" there has the
  nozzle, the bed and the chamber over the last ten minutes, with their targets and whether each one
  is heating, cooling or steady. The page notes them itself while it is open, and a lost connection
  is a gap in the line. The chamber's is the temperature that the printer goes by, on Home as well: under a hot bed about 3° more
  than its sensor reads.
- **Switching off, restarting and saving** ask the printer first whether a print runs, and do
  nothing if it does not answer. Switching off also needs the heaters to go off. All of them are for a
  printer at rest: while it works, also for another screen or Mainsail, or waits for an answer, the
  question says so and can't be confirmed. If something begins in just that moment and the heaters
  aren't off within 5 seconds, the Raspberry Pi stays on, and the page says so.
- **A print that a host sends** (streamed to Klipper, so `print_stats` stays at `standby`) counts
  as a print, as does a pause with no print that still holds its place: the changer says both
  (`print_active`, `host_print`). Then, as in any print, nothing moves, homes, calibrates, loads or
  starts another file, the plate counts as used, and a lost nozzle waits for a pause that the
  printer confirms. Home says that a computer is sending a print, and a filament choice that was
  open is closed. STOP stays.
- **STOP ends what waits here too**: a start, a schedule, a resume, a calibration of several steps, a
  restart or shutdown and a save that wait for an answer of the printer send nothing more, also when
  STOP itself did not get through. Somebody has to begin them again. A lost connection and a Klipper that
  stops end them in the same way, and the message says which of them it was: after a lost connection it
  names that, what wasn't done, and to try again. *Cool down* and turning the motors off say the same.
- **What was agreed to is what is done.** Every button that is held says in its `data-tag` what somebody
  agrees to and does not read on the button itself (`seen()` in `ui.js`): the tool in the head, what is
  loaded, the temperatures, the print, the dock. When that changes under the finger the hold ends and the
  screen says so. The print, the pause, the filament change and the dock that the head was left in are
  compared for all of them in one place (`standsOn()` in `store.js`), also for taps, bars and open questions. A test looks for held buttons without one. A tap counts for what the button was when
  the finger came down, and a switch sends the state that it showed as the other one. A hold on Start
  print ends when the file, a
  tool, its spool or a warning changes. Dialogs for heat, a filament change, the adjustments, Delete and
  Start later belong to the print or the version of the file they were opened for. A file that the
  printer says was sent again is read again, also when its time and size stayed the same, and every
  start and schedule reads it anew. An answer of the printer that leaves out a tool counts as none.
- **An answer that comes late does not undo what is newer**: a question on the console, the spools, the
  files, the print history, the cameras and the settings are taken in the order in which they were
  asked for, and what somebody chose here meanwhile stays. Each setting is saved by itself. A question
  without an answer is given up after a time and asked again. When the configuration can not be read,
  the limits of the heaters are not known, and nothing is heated until they are.
- **A question that is open is about the printer of then.** A step of a load, a change or a cold pull that
  moves, heats or feeds is not sent once a print runs, and the way out stays (where the printer gives
  none, the screen has "End load" or "End cold pull", which leave that print alone). A question that was put away
  in Mainsail comes back from Home with "Show prompt", as long as the printer waits for its answer. A stuck nozzle is
  only put into its dock while the head still has that nozzle, and no print has begun since. The spool
  that was chosen for a load goes to the tools of that load, and to nothing that was loaded from
  elsewhere. Pressure advance looks at tool and material once more, and says the tool again with the
  command that measures it. The page leads from tool to tool: one that loses the printer or is loaded
  anew says that it was interrupted, which tools are left and which one is in the head, and sends nothing
  by itself. A roll of Filament DB is in use when either the printer or this screen has
  it in another tool.
- **A delayed print is looked at once more right before it is sent**: the file, the tools, the plate as
  it was when somebody said it is clear, and whether another screen has set one meanwhile. What the
  file asks for is kept with it, and compared again after a lost connection and on a screen that was
  just opened.
- **A scheduled print that is canceled without anybody asking for it is said on every screen that showed it.**
  The screen that cancels it (the file was replaced or deleted, the tools do not match any more, the printhead
  may be in a dock, a nozzle is off the head) notes which one it was and why next to the plate (`dropped` in `plate.js`), and so does
  one that sees that a restart of Klipper has. The other screens say the same, once, also when they were
  away for a while or their page is loaded anew: which one a screen has shown is kept in its browser. The same goes for one that
  the printer doesn't start when its time comes, as another print runs by then: the printer says why only once, on its
  console. A screen that hears it notes it for the others, and when none was there, the first one that is back
  looks for it in the console that Moonraker keeps, also over a restart of Klipper. Nothing is said when it began, when it
  waits for the plate, when somebody
  canceled it by hand, or when another one was scheduled since; and where no reason is to be found none is guessed.
- **Several screens at one printer.** Which spool is in which tool is kept in Moonraker's database, with
  a key for every naming (`tool_spools.<n>_<when>`): two screens can name two tools at once, and
  forgetting an old spool deletes that one and never one that was named since. A load is named
  only by the screen where the filament was chosen; the others read it. A printer that takes the spool
  with the load is told it, and then every screen says which one goes in, also one that was loaded anew.
  A screen that can't know it says so and asks, and what is chosen there is what counts. When a load
  begins, what was known of that tool's spool is over. Several tools loaded with one choice get the
  filament and no spool of Filament DB: which one is where, nobody has said. While Filament DB does not
  answer, what it said last counts, and is marked so. The printer keeps a spool for each tool, too. If
  it got another one since (from its own screen, its reader or the console), or was told to forget it,
  that counts.
- **A spool that is held to the printer's NFC reader** fills in material, vendor and color while a filament is
  being chosen. It sends nothing: the load is held as always. A spool that is in another tool, a tag that can't
  be read and a material that the printer doesn't know are said, and what was chosen stays. What was held to the
  reader before the choice began does not count, also when the printer finds out only later which spool that was.
- **A schedule is whole or not there**: when the printer refuses a part of it, it is canceled again,
  and if that does not work either the screen says that the print may still start. What is known of it is
  noted for every screen before it is sent, as the page that sends it can be closed before the answer.
- **A schedule keeps the tools that were chosen for it**, and the tools that take over (`plan` in
  `files.js`), where the printer notes them with the print (`INDX_TOOL_MAPPING KEEP=1`). A tap on it on
  Home shows which tool prints what. It is canceled when the printer lost what it had noted, when the
  connection broke while it was sent, and shortly before its time when one of its tools has another
  filament by then: another roll, not another name for the same one. That also goes for a print that
  is scheduled as it was sliced (`has` in `plate.js`). What was wrong with a tool when it
  was scheduled can be put right until then, and Home keeps saying what that tool needs until it is
  (`toDo` in `files.js`). If the printer does not start it after all, its tools are
  not left for the next print. An older printer can only start a file as it was sliced, and "Start
  later" says so (`/app/?keep=0`).
- **After a lost nozzle** nobody is told to reach in before the printer has said, asked anew, that
  the head has stood in the same place for a second. No answer is not a stand still.
- **Settings**: brightness, when the screen goes dark, the clock, autoload, the printer's beeper (if it has one that Dockside can
  switch: `NEEDS.md`, 36), the address in the
  network, and restarting or switching off the Raspberry Pi. Klipper forgets autoload when it starts,
  so the choice is sent once more after a start. `AUTOLOAD` in Mainsail holds until then: no screen that
  connects undoes it. In a print the dark screen shows how
  far it is, and of a print that a computer sends that there is one: how far that is nobody here knows. What is wrong with
  a print that goes on, such as a fan that stopped, wakes it once and then stands on it, also with **Screen off**. Any touch
  wakes it when it lifts, also the heel of the hand, a swipe, or a finger that slips or stays, and so does any key. What wakes it does nothing else, nor does a second quick one: **from the dark, STOP takes three taps**, or three presses of a key where it has the focus.
- **Gestures** are the quick way, never the only one:

  | Gesture | Where | Also |
  |---|---|---|
  | Long press, then sweep over others | tools on Home: select several | "Select" |
  | Long press | a file: open, start later, delete | on the file's page |
  | Long press | the map in Control: the head goes there | the arrows |
  | Pinch, drag, double tap | the picture of a print, and its bed: zoom | − and + |
  | Tap an object | the bed of a print: skip it, the rest goes on | |
  | Pinch | files: 2 to 6 in a row | "Tile size" |
  | Pinch | anywhere else on a phone: the page larger | the browser's own zoom |
  | Slide | fans, light, temperatures, speed, flow | a tap is one step. A value from another screen or a console can be outside the bar: then a tap counts only if one step leads onto the bar. Otherwise it sends nothing and says so |
  | Drag down | a sheet: away | the cross |
  | Flick right | back, also out of a folder | the arrow |
  | Flick sideways | Control: the next tab | the tabs |

  Without a touchscreen: a mouse does all but the pinch. For that, pinch on the trackpad, or hold
  ctrl and turn the wheel.
- **A prompt of a known macro** becomes a step of a guided flow, with what is done and what comes.
  Any other prompt becomes a plain dialog, so new macros work without a change here. One that can't be
  answered here, as it has no button or the printer has refused the answer, gets a *Later*. What ties a
  prompt to its step is the command of its button, not its text (`CMD` in `app/screens/flow.js`).
- **A prompt that was open** when the screen started is shown again.
- **Sizes:** 8.3 px are 1 mm on this display. Main buttons are 88 px (10.5 mm) or more, nothing is
  below 64 px, no text below 20 px.

## Technology

A web page without a framework or a build step, in Chromium as a kiosk.

- It is what Moonraker is made for, it can be tried on any computer, and others can change it.
- **KlipperScreen** (GTK, Python) is ready today, but its pages are menus, and a design of one's
  own means replacing most of it.
- **LVGL or Qt** would need the least memory. Every change is then a build for the Pi. If Chromium
  turns out to be too heavy, the design and the list of commands carry over.

To keep load away from Klipper the page has no running animations, subscribes only to the objects
it shows, and draws at most 4 times a second. In a print that is about 1.5 % of one core of an M4
Pro, without the drawing of the browser itself. **Not measured on the Pi.** There, Chromium runs as a
service that starts again by itself, on two of the four cores and with a low priority
([`pi/`](pi/README.md)). Then a long print has to show that Klipper is not disturbed.

## Files

    app/app.js          puts the pages together, taps and holds
    app/store.js        status, prompts, errors, files: what the pages read
    app/rules.js        the safety rules, and what of the printer's status is text that a page has to escape
    app/api/            the client for Moonraker
    app/sim/            the simulated printer, behind the same four functions
    app/screens/        the pages (calibrate.js and charts.js: the calibrations)
    app/catalogue.js    the OpenPrintTag catalog: fetched, and kept at the printer
    app/gestures.js     long press, slide, pinch, flick
    app/style.css       all of the look; the colors are at the top
    pi/                 the display of the Raspberry Pi: service, light, installer
    stamp.mjs           the version number of the files, for the cache of the browser

## License

Dockside is free software under the [GNU General Public License, version 3](LICENSE), as Klipper is.

The fonts have their own licenses: Archivo, the typeface of the screen, is under the SIL Open Font
License (`app/fonts/Archivo-OFL.txt`). Those of the first drafts are in `directions/fonts/`.

The filaments of the catalog are from the OpenPrintTag database, under the MIT license; the screen
fetches them, and none is in this repository.
