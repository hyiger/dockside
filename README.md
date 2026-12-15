# Dockside

A touchscreen for a Prusa Core One with the INDX tool changer on Klipper. Made for the
Raspberry Pi Touch Display 2 (7 inch) in landscape, 1280 x 720. It talks to Moonraker.

This is a **prototype**. It runs on a computer against a simulated printer. It has never been
connected to the real one, and it has not been on the display. "Dockside" is a working name.

## Run it

    node serve.mjs

Then open <http://localhost:8127/app/>. Needs Node 20, nothing to install. The buttons below the
screen make things happen to the simulated printer: a print, a runout, a lost nozzle, a shutdown.

| Address | What |
|---|---|
| `/app/` | 8 tools |
| `/app/?tools=4` | 4 tools |
| `/app/?speed=3` | everything three times as fast |
| `/app/?kiosk` | the bare 1280 x 720 screen |
| `/app/?printer=<host>:7125` | a real Moonraker, **looking only**: nothing that changes something is sent |
| `/app/?printer=<host>:7125&control=1` | a real Moonraker, allowed to act. Not before `NEEDS.md` is done |
| `/directions/` | the three first drafts of the home screen |

Tests (they press the screen in a headless Chrome): start the server, then `npm test`. Pictures of
every page go to `shots/`.

## What is real, what is placeholder

Real:
- The pages, and all the steps and prompts. The wording of the prompts is that of `macros/*.cfg`.
- The commands it sends and the status objects it reads, as the port had them on 2026-12-15.
- The client for Moonraker (`app/api/moonraker.js`): tried against a websocket on this computer,
  with the simulated printer behind it. It connects again by itself.

Placeholder:
- The printer (`app/sim/`). Times and temperatures are shortened. A "hand" pulls filament out and
  pushes it in some seconds after it is asked to.
- Colours, names and vendors of the filaments, and the list to choose from (`app/library.js`).
- The files and their pictures.
- The macros `SCREEN_HOME`, `SCREEN_PICK`, `SCREEN_PARK` and `SCREEN_MOVE`. The printer does not
  have them yet, see `NEEDS.md`.

## How it behaves

- **The number of tools** is what the printer reports: 2 x 2 large cards up to 4 tools, 3 x 2 up
  to 6, 4 x 2 up to 8.
- **What moves, heats or prints** from a page starts with a button that is held for 0.6 seconds.
  The long press on the map counts as that. The move arrows and the answers to a prompt are
  plain taps. A prompt takes no answer
  in its first half second, so that a tap meant for the page below does not answer it.
- **STOP** is always at the left. It takes two taps in the same place within 4 seconds: a stray
  touch does nothing, hammering on it works. It is Klipper's emergency stop.
- **One place for the tools: Home.** Tap a tool for its filament, nozzle, offsets, pick up and put
  away. Long press (or "Select") to take several and load, change, unload or purge them in a row.
- **Gestures** are the quick way, never the only one:

  | Gesture | Where | Also |
  |---|---|---|
  | Long press, then sweep over others | tools on Home: select several | "Select" |
  | Long press | a file: open, start later, delete | on the file's page |
  | Long press | the map in Control: the head goes there | the arrows |
  | Pinch, drag, double tap | the picture of a print, and its bed: zoom | − and + |
  | Tap an object | the bed of a print: skip it, the rest goes on | |
  | Pinch | files: 2 to 6 in a row | "Size" |
  | Slide | fans, light, temperatures, speed, flow | a tap is one step |
  | Drag down | a sheet: away | the cross |
  | Flick right | back | the arrow |
  | Flick sideways | Control: the other tab | the tabs |

  Without a touchscreen: a mouse does all but the pinch. For that, pinch on the trackpad, or hold
  ctrl and turn the wheel.
- **A prompt of a known macro** becomes a step of a guided flow, with what is done and what comes.
  Any other prompt becomes a plain dialog, so new macros work without a change here. What ties a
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
Pro, without the drawing of the browser itself. **Not measured on the Pi.** There, Chromium should run
as its own systemd service that starts again by itself, with a low CPU weight, a memory limit, and
kept off one or two cores (`AllowedCPUs`). Then a long print has to show that Klipper is not disturbed.

## Files

    app/app.js          puts the pages together, taps and holds
    app/store.js        status, prompts, errors, files: what the pages read
    app/api/            the client for Moonraker
    app/sim/            the simulated printer, behind the same four functions
    app/screens/        the pages
    app/gestures.js     long press, slide, pinch, flick
    app/style.css       all of the look; the colours are at the top

The typeface is Archivo (SIL Open Font License), as TeX Live has it. Its licence text has to go
with the files before this is published.
