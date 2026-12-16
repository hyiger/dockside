# On the display of the Raspberry Pi

For the Raspberry Pi Touch Display 2 (7 inch) on a Raspberry Pi with Raspberry Pi OS 13 ("trixie",
also as MainsailOS) that runs Klipper and Moonraker. No desktop is needed.

**Tried in a container with a pretend touch panel, not on the display yet.**

## Install

1. With the Raspberry Pi **switched off and without power**, connect the display: the flat cable to a
   `DISP` socket, the two power wires to 5V and GND as its leaflet shows. The system finds it by itself.
2. Get the files and install, when nothing is printing:

       git clone https://github.com/hyiger/dockside.git ~/dockside
       sudo ~/dockside/pi/install.sh

The screen then **only looks**: no button moves or heats anything, and **its STOP does nothing either**.
When picture and touch are right:

    sudo ~/dockside/pi/install.sh --control

| | |
|---|---|
| `--control`, `--look-only` | may the screen act on the printer |
| `--turn 270` | the picture is upside down (0, 90, 180 or 270; 90 without it). Turns the touch with it |
| `--remove` | takes it off again; Chromium stays installed |

What is not named stays as it was. After an update of the files: `sudo systemctl restart dockside`.

## What it does

- Installs `cage`, `chromium` and `wlr-randr` from the Raspberry Pi's own package sources.
- Adds the service `dockside`, a rule in `/etc/udev/rules.d/99-dockside.rules` (turns the touch, lets the
  group `video` set the light) and `/etc/dockside.conf`. It changes nothing of Klipper, Moonraker or
  Mainsail.
- `kiosk.py` serves the page on `http://127.0.0.1:8127`, for this Raspberry Pi only. Moonraker trusts
  that address already. It does not trust the name `localhost`.
- **The light of the display** follows the brightness in Settings, and is off when the screen is dark. In
  a print the dark screen shows the progress at a fifth of the light.
- **If the browser ends, or the page is silent for 90 seconds,** the light goes on and everything starts
  again. Without a display the service ends and leaves no error.
- **Klipper goes first:** the browser may use only two of the four cores and has a low priority there.
  Set on the programs themselves, because the login that the display needs takes them out of the
  service's group, where limits like `AllowedCPUs` would not reach them.

## When something is wrong

    systemctl status dockside
    journalctl -t dockside -b

## Tests

    python3 pi/test_kiosk.py
