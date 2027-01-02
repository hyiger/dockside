# On the display of the Raspberry Pi

For the Raspberry Pi Touch Display 2 (7 inch) on a Raspberry Pi with Raspberry Pi OS 13 ("trixie",
also as MainsailOS) that runs Klipper and Moonraker. No desktop is needed.

**In use on this display.**

## Install

1. With the Raspberry Pi **switched off and without power**, connect the display: the flat cable to a
   `DISP` socket, the two power wires to 5V and GND as its leaflet shows. The system finds it by itself.
2. **With the Klipper for a Core One with INDX, stop here:** its card image shows Dockside on the display by
   itself. For a display that was connected later, type `~/klipper/coreone/install.sh --check`: it shows the
   command that sets it up.

   On any other Raspberry Pi, get the files and install, when nothing is printing:

       git clone https://github.com/hyiger/dockside.git ~/dockside
       sudo ~/dockside/pi/install.sh

The screen then **only looks**: no button moves or heats anything, and **its STOP does nothing either**.
Brightness, sleep and the clock can be set all the same: they stay on this screen, in the profile of its
browser and for this printer's address, also after a restart. What needs the printer, as the filaments
and the autoload question, can not be changed: a screen that only looks may not write to Moonraker.
When picture and touch are right:

    sudo ~/dockside/pi/install.sh --control

| | |
|---|---|
| `--control`, `--look-only` | may the screen act on the printer |
| `--turn 270` | the picture is upside down (0, 90, 180 or 270; 90 without it). Turns the touch with it. 0 and 180 are for a display that is mounted upright: Dockside then has its layout for a phone, one column that is scrolled |
| `--unchecked` | installs also when Moonraker does not say whether a print runs. Without it the installer stops then. A print that a host sends counts as a print, also paused. So does a pause without a print, with or without this: `CANCEL_PRINT` or `CLEAR_PAUSE` in the console ends that |
| `--remove` | takes it off again. The installed programs stay, and the user stays in the groups `video` and `render` |
| `--user <name>` | for another user than the one that calls it. Once is enough: the next runs keep that user, whoever calls them. The installer stops when the user can't read Dockside's files |
| `--image` | in the build of an SD card image: installs and switches the service on, starts nothing and asks no printer |

What is not named stays as it was. After an update of the files: `sudo systemctl restart dockside`. When
`pi/install.sh` is among them, run it again: the service is as the last run has written it.

**With the Klipper port on the printer** this copy is the version that the port names. The port's installer
(`coreone/install.sh`) puts `~/dockside` back to that version at every update, also when you have pulled a newer one. It
then restarts the display, and runs `pi/install.sh` again where `pi/` differs. When a display is connected and this
isn't installed yet, it installs it with `--control`. With `--no-dockside` it leaves all of that alone: `~/dockside`, the
lines of the web server, and the display. **About and messages** in Settings says which version the display has.

**Moonraker at another address** than `127.0.0.1:7125`: write it into `/etc/dockside.conf`, then
`sudo systemctl restart dockside`. The installer keeps it. Before the first install, make the file yourself:

    [dockside]
    printer: 127.0.0.1:7126

Without the line it is `127.0.0.1:7125`. With nothing behind `printer:` Dockside does not start, and the
journal says why (see "When something is wrong").

## What it does

- Installs `cage`, `chromium` and `wlr-randr` from the Raspberry Pi's own package sources.
- Adds the service `dockside`, a rule in `/etc/udev/rules.d/99-dockside.rules` (turns the touch, lets the
  group `video` set the light), `/etc/dockside.conf`, and `/etc/systemd/system/user.slice.d/dockside.conf`
  (see "Klipper goes first"). Puts the user in the groups `video` and `render`. It changes nothing of
  Klipper, Moonraker or Mainsail.
- The service names the user by number, and Dockside's files from the home of that user. So it goes on
  when the account gets another name, as MainsailOS gives it the owner's at the first start.
- `kiosk.py` serves the page on `http://127.0.0.1:8127`, for this Raspberry Pi only. Moonraker trusts
  that address already. It does not trust the name `localhost`.
- The display shows no mouse arrow, also when something at the Raspberry Pi counts as a mouse (the HDMI
  port's input for a remote control does). A mouse that is moved has one, until the next touch.
- **The light of the display** follows the brightness in Settings, and is off when the screen is dark. In
  a print the dark screen shows the progress at a fifth of the light. A warning is shown like that too, also with **Screen off**.
- **If the browser ends, or the page is silent for 90 seconds,** the light goes on and everything starts
  again. After 8 starts within half an hour it gives up; then `sudo systemctl reset-failed dockside` and
  `sudo systemctl start dockside`, or a restart of the Raspberry Pi. Without a display the service does not
  start and leaves no error. When Dockside's files are damaged, gone or not readable, it tries as
  often, and then `systemctl --failed` shows it.
- **Klipper goes first:** the browser may use only two of the four cores. The login that the display
  needs puts it beside your own logins (`user.slice`), not beside the services, so `user.slice` as a whole
  gets a fifth of the weight that Klipper's side has. That counts only when the processor is busy, and
  for your own programs in an SSH session too.

## When something is wrong

    systemctl status dockside
    journalctl -t dockside -b

## Tests

    python3 pi/test_kiosk.py
