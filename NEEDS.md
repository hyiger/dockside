# What the printer side has to provide

Nothing of this was changed: the macros and the port belong to another session. In the order of
how much it matters.

## Before the screen may act on the printer

1. **Safe moves as macros.** The screen can not know whether the head is inside the waste bin (a
   load that was aborted leaves it there), so it must not send `G28`, `INDX_PICK_TOOL` or `P0`
   by itself. It sends these, and they do not exist yet:
   - `SCREEN_HOME`: out of the bin if the head is in it, home, then to the middle of the bed
   - `SCREEN_PICK TOOL=<n>`: the same way out, then the tool change
   - `SCREEN_PARK`: the same way out, then the tool into its dock
   - `SCREEN_MOVE X= Y= Z=`: a move by so many mm, refused near the docks and the bin, and while
     an axis is not homed. The screen already greys out the buttons outside of X 5 to 245, Y 10
     to 200, Z 2 to 265. Those numbers are my guess and have to be checked.
   Until then the printer answers "Unknown command" and nothing moves.
2. **The lost nozzle.** The screen says: put it back into its dock by hand, let the head pick it up,
   resume. Whether a paused print really goes on well after that has to be tried.
3. **Cleaning and measuring from anywhere.** `INDX_CLEAN_NOZZLE SEQUENCE=purge_clean` and
   `INDX_TOOL_OFFSET_CALIBRATE [STALE=1]` are sent as they are. Do both work from inside the bin,
   and with nothing homed? `INDX.md` says the measurement needs Z homed, and the screen does not
   home first.

## To make it complete

4. **Colour, name and vendor per tool.** Kept for now in Moonraker's database (`dockside`,
   `spools`), so that no macro has to change. Later from Filament DB: which spool is in which tool,
   and the list of spools to choose from.
5. **Several tools, several materials.** `LOAD_ALL` and `CHANGE_ALL` take one `FILAMENT` for all of
   them. A list (`FILAMENTS=PLA,PETG,...`) would let the screen choose for each tool.
6. **Pictures of the prints.** The files on the printer have none. `checker8_clean.gcode` and
   `benchy4_224.gcode` name thumbnails in their settings, but no picture is in the file. They
   need a PNG that the slicer writes, as it does when it slices in its window.
7. **The layer.** Comes from `SET_PRINT_STATS_INFO` in the slicer's layer change g-code. Without it
   the screen shows "--" for the current layer, and works out the total from height and layer height.
8. **Aborting.** `_LOAD_FILAMENT_ABORT` leaves the tool in the bin and [filaments] with what the load
   was to be. Better: tool into its dock, filament cleared. The change in a print (`M600`) has no
   way out at all except STOP.
9. **M600 with another filament.** It keeps the material of the tool. The screen can not tell it a new
   colour or material.

## For the Pi, when the display is there

10. Chromium in a kiosk on the display, turned to landscape, with the touch turned too.
11. The page served from the Pi, next to Mainsail, with `?printer=localhost:7125&control=1`.
12. Moonraker must trust the address the page comes from (`trusted_clients`, `cors_domains`).
13. The screen switched dark when nothing happens. Not designed yet.
