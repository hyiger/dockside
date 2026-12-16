# What the printer side has to provide

The screen does not change the printer's macros or [the port](https://github.com/hyiger/coreone-indx-klipper).
This is what it wants from them, in the order of how much it matters.

## Before the screen may act on the printer

1. **Safe moves as macros.** The screen can not know whether the head is inside the waste bin (a
   load that was aborted leaves it there), so it must not send `G28`, `INDX_PICK_TOOL` or `P0`
   by itself. It sends these. They are written since 2026-12-15 (`screen.cfg`), and have not been
   tried on the printer:
   - `SCREEN_HOME [AXES=XY]`: out of the bin if the head is in it, home, then to the middle of the
     bed. With `AXES=XY` without Z, which needs a tool: a new printer has no dock yet to get one from
   - `SCREEN_PICK TOOL=<n>`: the same way out, then the tool change
   - `SCREEN_PARK`: the same way out, then the tool into its dock
   - `SCREEN_MOVE X= Y= Z=`: a move by so many mm, also X and Y together (a long press on the map of
     the bed), refused near the docks and the bin, and while an axis is not homed. The screen already greys out the buttons outside of X 5 to 240, Y 10
     to 200, Z 2 to 265. Those numbers are a guess and have to be checked.
   A printer without them answers "Unknown command" and nothing moves.
2. **The lost nozzle.** The screen says: put it back into its dock by hand, let the head pick it up,
   resume. Whether a paused print really goes on well after that has to be tried.
3. **Skipping an object.** The bed view sends `EXCLUDE_OBJECT NAME=<name>` in a print. The files of
   the slicer name their objects already (`gcode_label_objects = firmware`). To try: that tool
   changes, purges and the wipe tower stay right when an object is left out.
4. **The calibrations** are the port's own commands. All that move begin with one of the macros
   above (`SCREEN_HOME`, `SCREEN_PICK`), so the printer refuses them until those exist. To try with
   somebody at the printer: each of the nine once from this screen, the docks and the bin first.
5. **The heater test** needs `[indx_heater_selftest]`, which the printer did not have on 2026-12-15.
   Until then the screen says "Not set up on this printer".
6. **Cleaning from anywhere.** `INDX_CLEAN_NOZZLE SEQUENCE=purge_clean` (Care, Upkeep) is sent as it
   is. Does it work from inside the bin, and with nothing homed?

7. **`M600 TOOL=<n>`.** The screen says which tool the filament change is meant for. The macro ignores
   that today and changes the tool that is in the head when it runs. In a print that can be the next
   one, if the tool change was already on its way. It should refuse when tool `n` is not in the head.
   (The temperature has this already: `SET_INDX_TOOL_TEMPERATURE TOOL= TARGET=`.)
8. **Going on after an unknown nozzle.** In a paused print with no tool in the head the screen asks
   which tool goes on and sends `SCREEN_PICK TOOL=<n>`, then Resume. To try with somebody there.

## To make it complete

9. **Colour, name and vendor per tool.** Kept for now in Moonraker's database (`dockside`,
   `spools`), so that no macro has to change. Later from Filament DB: which spool is in which tool,
   and the list of spools to choose from.
10. **Several tools, several materials.** `LOAD_ALL` and `CHANGE_ALL` take one `FILAMENT` for all of
   them. A list (`FILAMENTS=PLA,PETG,...`) would let the screen choose for each tool.
11. **Pictures of the prints.** The files on the printer have none. `checker8_clean.gcode` and
   `benchy4_224.gcode` name thumbnails in their settings, but no picture is in the file. They
   need a PNG that the slicer writes, as it does when it slices in its window.
12. **The layer.** Comes from `SET_PRINT_STATS_INFO` in the slicer's layer change g-code. Without it
   the screen shows "--" for the current layer, and works out the total from height and layer height.
13. **Aborting.** `_LOAD_FILAMENT_ABORT` leaves the tool in the bin and [filaments] with what the load
   was to be. Better: tool into its dock, filament cleared. The change in a print (`M600`) has no
   way out at all except STOP.
14. **M600 with another filament.** It keeps the material of the tool. The screen can not tell it a new
   colour or material.
15. **Pressure advance that stays.** `INDX_PA_CALIBRATE` keeps its result until the next print, and
   nothing stores it. The screen tells the user to put it into the slicer. A value for each tool or
   filament that the printer keeps would be better.
16. **How far a calibration is.** Most commands say little on the way. A message (`M117`) with the
   step, as the filament macros have it, would tell more than "Getting ready".
17. **Tool mapping.** The choice of tools on the page of a file needs `[indx_tool_mapping]`, which the
   printer did not have on 2026-12-15; without it the screen shows the tools and lets nobody swap
   them. The mapping stays after a print until somebody resets it. The screen does that (`M863 R`,
   `M864 R`) before each start and when a print ends, but **a print that is started from Mainsail
   after a screen that was switched off would use the old one**. The end g-code and `CANCEL_PRINT`
   should reset it.
18. **`PRINT_AFTER` with a mapping.** A delayed print starts as sliced. The screen offers "Start later"
   only then. The macro would have to keep the mapping with the file.
19. **Autoload that stays off.** `AUTOLOAD ENABLE=0` is forgotten when Klipper starts. The screen
   sends it again at every start.

## For preheat, history, readings, feeding, the plate and the stock

Nothing new is needed for **preheat and cool down** (`M140`, `SET_INDX_TOOL_TEMPERATURE`,
`SCREEN_PICK`, `TURN_OFF_HEATERS`), for **past prints** (Moonraker's `[history]`, which the printer
has) and for **the readings**, except the door.

25. **Feeding by hand: a new macro, `SCREEN_FEED TOOL=<n> LENGTH=<mm>`.** Pushes (or pulls, below 0)
   at most 10 mm at a speed that suits a test. To refuse: in a print, while a load or a cold pull
   waits, when tool `n` is not in the head, and when it is too cold. Plain `M83` and `G1 E` would
   leave the printer in relative mode and go past those checks. Until it exists the buttons are grey.
26. **Releasing a stuck nozzle: a new command, `INDX_RELEASE_NOZZLE`.** Prusa's menu has "Release
   stuck nozzle", the port has nothing for it. The screen sends this one command and shows the
   prompts with which it leads. What it has to do is not known here: it has to be worked out at the
   printer. Until it exists the page says "Not available".
27. **`PRINT_AFTER` and a full plate: a change to a macro.** It starts the delayed print whether the
   plate is clear or not. The screen takes such a print back when another one ends, and sets it
   again after "Plate is clear". **With the screen off nobody does that**, and it would print onto
   the last part. The macro should remember that a print has run since and refuse until it is told
   that the plate is clear.
28. **The door.** Nothing reports it. The screen reads `[gcode_button door]`: pressed is closed. That
   is a section in `printer.cfg` with the pin of the switch, no macro.
29. **What is left on a spool.** The screen compares it with what a file needs. It reads `left`, in
   grams without the spool, next to colour and name (item 9). In the prototype the numbers are made
   up; the real ones have to come from Filament DB, and go down with every print.

## For the Pi, when the display is there

20. Chromium in a kiosk on the display, turned to landscape, with the touch turned too, and with
    its own pinch zoom off (`--disable-pinch`), so that two fingers reach the page.
21. The page served from the Pi, next to Mainsail, with `?printer=localhost:7125&control=1`.
22. Moonraker must trust the address the page comes from (`trusted_clients`, `cors_domains`).
23. **The light of the display.** A page can not switch it. Brightness and the dark screen are a black
   layer in the prototype, and the lamp behind stays on. On the Pi a small local service has to
   write to `/sys/class/backlight`, and the page has to tell it.
24. **Switching off** goes through Moonraker (`machine.shutdown`, `machine.reboot`), which must be
   allowed to: it was set up with `systemd_dbus` on 2026-12-15, not tried.
