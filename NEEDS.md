# What the printer side has to provide

The screen does not change the printer's macros or [the port](https://github.com/hyiger/coreone-indx-klipper).
This is what it wants from them, in the order of how much it matters.

**What has run on a real printer** is in [README.md](README.md#tell-me-what-you-think), with the dates. Here an item
says only what is still to be tried, and *to be tried* or *not tried* means that nobody has noted it since.

**On 2026-12-18.** Items 1, 7, 25, 26 and 27 are installed on the printer since
2026-12-16 (`coreone/macros/screen.cfg`, `print_delay.cfg` and `filament.cfg`). Of them, `SCREEN_HOME`,
`SCREEN_MOVE` and `SCREEN_PICK` ran there first, sent by this screen in a browser on
2026-12-17: a home, two moves and six tool changes, without an error.

**On 2026-12-27.** Items 39 to 43 are in the port, and installed on the printer together with the Dockside of that day.
The printer has reported their fields to the screen. None of their commands had been tried on it then.

**On 2026-12-31.** Read in the port as it is on that day (hyiger/coreone-indx-klipper `03464385`), and not run: items 44 to
54 are in it as well. An item or a part of one that the port has says so, with the pull request of the port that brought it.
What the port doesn't have yet is marked **Open**, or says so in its own words. A number alone, such as #414, is a pull
request of the port. An issue of Dockside has `hyiger/dockside` in front of it.

## What acting on the printer rests on

Whether the screen may act is the choice of whoever installs it: `pi/install.sh --control` on the
display, `&control=1` in a browser, and the SD card image and the installer of the port, which switch it on.
None of that waits for this list. So what is not tried here should be tried for the first time with
somebody at the printer.

1. **Safe moves as macros.** *Installed. Home, move and tool change have run on the printer;
   `SCREEN_PARK` and a start from inside the bin not yet.* The screen can not know whether the head is
   inside the waste bin (a load that was aborted leaves it there), so it must not send `G28`,
   `INDX_PICK_TOOL` or `P0` by itself. (One exception: the tool of a paused print, when another one is in the
   head. `SCREEN_PICK` is for an empty head then, and `INDX_PICK_TOOL` leaves the bin by itself.) It sends these:
   - `SCREEN_HOME [AXES=XY]`: out of the bin if the head is in it, home, then to X 125 Y 105 with Z
     at 50 or more. With `AXES=XY` without Z, which needs a tool (a new printer has no dock yet to get
     one from); if Z is not homed the head stays at the back left
   - `SCREEN_PICK TOOL=<n>`: the same way out, then the tool change
   - `SCREEN_PARK`: the same way out, then the tool into its dock
   - `SCREEN_MOVE X= Y= Z=`: a move by so many mm, also X and Y together (a long press on the map of
     the bed). Refused in a dock, in the bin, and while an axis is not homed. The limits are those of
     the screen: X 5 to 240, Y 10 to 200, Z 2 to 265, and from outside of them only toward them. They
     are a guess and have to be checked at the printer.

   All are refused in a print, in a pause (except `SCREEN_PICK` with no tool in the head), and while a
   load or a cold pull waits for an answer. A printer without them answers "Unknown command" and
   nothing moves.
2. **The lost nozzle.** The screen says: put it back into its dock by hand, let the head pick it up,
   resume. Whether a paused print really goes on well after that has to be tried.
3. **Skipping an object.** The bed view sends `EXCLUDE_OBJECT NAME=<name>` in a print. The files of
   the slicer name their objects already (`gcode_label_objects = firmware`). To try: that tool
   changes, purges and the wipe tower stay right when an object is left out.
4. **The calibrations** are the port's own commands. All that move begin with one of the macros
   above (`SCREEN_HOME`, `SCREEN_PICK`), which the printer has now. To try with somebody at the
   printer: each of the nine once from this screen, the docks and the bin first. The tool offsets have been measured from it.
5. **The heater test** needs `[indx_heater_selftest]`. *In the port's configuration since 2026-12-17
   (hyiger/coreone-indx-klipper#149).* For a printer without it the screen says "Unavailable on this printer".
   Since 2026-12-31 (hyiger/coreone-indx-klipper#586) the printer also keeps a test that it refuses as it begins, as
   `skipped` and with the reason, which the card and its page show (#441). One from before keeps nothing of it.
6. **Cleaning the nozzle** (Care, Maintenance) sends `SCREEN_PICK TOOL=<n>`,
   `INDX_CLEAN_NOZZLE FOR_PROBING=1`, `M104 S0`, `SCREEN_PARK`: the purge and the wipes of a print's
   start and of the bed mesh, out of the bin, and the tool into its dock. (Until 2026-12-22 it was
   `PURGE_FILAMENT`, which brushes twice with the nozzle hot and left plastic on it.) If it fails on
   the way the screen turns the nozzle heater off and says that the head may be in the bin. It does
   not move the head then. To try with somebody there: the park right after the cleaning.

7. **`M600 TOOL=<n>`.** *Installed, to be tried.* The screen says which tool the filament change is
   meant for, and the macro refuses when that tool is not in the head: in a print it can be the next
   one, if the tool change was already on its way. While the change waits with the nozzle in the bin,
   `PAUSE` and `RESUME` are refused, and say so.
8. **Going on after an unknown nozzle.** In a paused print with no tool in the head the screen asks
   which tool goes on and sends `SCREEN_PICK TOOL=<n>`, then Resume. To try with somebody there.

## To make it complete

9. **Color, name and vendor per tool.** Kept by the screen in Moonraker's database (`dockside`,
   `spools`), so that no macro has to change. The list to choose from is one's own, made on the
   screen and kept in the same database: each one as a field of its own, `filaments.<id>` =
   `{ type, name, vendor, color, at }`, so that two screens never write over each other's filaments, and
   `examples_hidden`. For an edit of the same one the screen reads it first, keeps what another one has changed
   since, and asks where both have changed the same or it was deleted there.
   **From Filament DB**, when the printer has the bridge to it (`coreone/host/filament_db_bridge.py`
   of the Klipper port, a Moonraker agent; `filament-db.sh` installs it): with it switched on, the
   list is the spools of Filament DB (`server.extensions.request`, agent `filament_db`: `inventory`,
   and the events `state` and `inventory`), and the screen switches it and takes the connection
   string of its database (`switch`, `connect`, `forget`). A screen that only looks reads it and
   switches nothing. The screen adds nothing to Filament DB. When the bridge's `status` says
   `moonraker_logs_requests` (Moonraker runs with `-v` and writes every request into its log, before
   the bridge sees it), the screen sends no connection string and says to give it over SSH.
   **The printer keeps it too**, where it has `SET_FILAMENT_SPOOL` (`[filaments]` of the Klipper port,
   `printer.filaments.slots`): the screen tells it the vendor, name and color of the spool that went
   into a tool, and which filament and spool of Filament DB it is, for what else reads the printer
   (a slicer). Later the screen can read it from there instead of its own key. A spool of Filament DB has
   been chosen at the printer (2026-12-25). What the printer kept of it then, nobody has noted. Once
   `fil_spool<n>` in `printer.save_variables.variables` is the spool that it was told, the screen notes that in its own record: if the printer has none later, also after a restart, somebody has
   said so there, and the record doesn't count any more. A spool that the printer could not save is not
   noted, as a restart loses it.
10. *Done with hyiger/coreone-indx-klipper#462, see 41.* **Several tools, several materials.** `LOAD_ALL` and
   `CHANGE_ALL` take a list (`FILAMENTS=PLA,PETG,...`), so the screen lets somebody choose for each tool. In a port
   from before 2026-12-27 they take one `FILAMENT` for all of them.
11. **Pictures of the prints.** The files on the printer have none. `checker8_clean.gcode` and
   `benchy4_224.gcode` name thumbnails in their settings, but no picture is in the file. They
   need a PNG that the slicer writes, as it does when it slices in its window.
12. **The layer.** Comes from `SET_PRINT_STATS_INFO` in the slicer's layer change g-code. Without it
   the screen shows "--" for the current layer, and works out the total from height and layer height.
13. **Aborting.** `_LOAD_FILAMENT_ABORT` leaves the tool in the bin and [filaments] with what the load
   was to be. Better: tool into its dock, filament cleared. *Both done: the dock in the port on the printer, the
   filament with hyiger/coreone-indx-klipper#417, which notes it only when the load feeds. The screen goes
   by `LOAD_FILAMENT.fed`, and clears the tool itself where that isn't there.* The change in a print (`M600`) has
   no way out of its own that keeps the print: its prompts have only the way on. *The printer takes `CANCEL_PRINT` at both of
   them and closes the prompt with it, so the screen has **Cancel print** there.*
14. **M600 with another filament.** It keeps the material of the tool, and the screen can not tell it
   another one. Which spool went in (color, name, vendor) is asked on the screen during the change and
   kept by the screen; if nobody says, the spool of that tool is not known afterwards. With more than one
   screen at the printer: each one that sees the old filament come out (step `unloaded`) takes the old
   spool off the list, and at the end only the screen where the new one was named writes it. A page that
   is opened when the filament is out already has not seen it come out and changes nothing. The printer
   says nothing about the spool, so a change that nobody names one for at a screen ends as "not known".
15. **Pressure advance that stays.** `INDX_PA_CALIBRATE` keeps its result until the next print, and
   nothing stores it. The screen tells the user to put it into the slicer. A value for each tool or
   filament that the printer keeps would be better.
16. **How far a calibration is.** Most commands say little on the way. A message (`M117`) with the
   step, as the filament macros have it, would tell more than "Getting ready".
17. **Tool mapping.** The choice of tools on the page of a file needs `[indx_tool_mapping]`. *In the port's
   configuration since 2026-12-27 (hyiger/coreone-indx-klipper#465).* Without it the screen shows the tools and
   lets nobody swap them.
   *Done with #414: the mapping and the joins end with their print,* also with no screen connected. The screen sends its
   own before each start (`M863 R`, `M864 R`, then what was chosen), and nothing after the print.
   In a port from before 2026-12-24 they stay until somebody resets them. The screen does that when a print ends, but
   **a print that is started from Mainsail after a screen that was switched off uses the old ones**.
18. **`PRINT_AFTER` with a mapping.** *In the port since 2026-12-18 (`58bc46ca`), and on the
   printer.* A delayed print starts as sliced, so the screen offers "Start later" only then. The screen puts
   the mapping back when it sends the delayed print, again right before its time, and when "Plate
   is clear" is pressed on it. With the screen off, a mapping that somebody set in between was used for the
   delayed print, and it printed with the wrong tools. Now `PRINT_AFTER` notes the mapping and the
   joins when it is sent (`INDX_TOOL_MAPPING KEEP=1`) and `_PRINT_AFTER_START` puts them back right
   before `SDCARD_PRINT_FILE` (`RESTORE=1`); `printer.indx_tool_mapping.kept` says that something is
   noted. For such a printer the screen sends `INDX_TOOL_MAPPING KEEP=1` once more after its own
   `M863 R` and `M864 R`: `PRINT_AFTER` has noted what was there before them, which can be the mapping
   of somebody else. Right before the start it leaves the tools alone then. *Since then the
   screen uses this for the tools that somebody chose for a delayed print, too.* What makes it safer:
   - *Done with #414: the printer says what it keeps,* the mapping and the joins (`kept_tools`, `kept_joins`) and the
     `ID` of the delayed print that they belong to (`kept_id`). The screen compares the tools and the joins with what was
     chosen. In a port from before, `kept` says only that something is noted. The screen believes its own record then,
     takes the print back when `kept` is false, and looks at the mapping when the print has begun.
   - *Done with #491.* The screen sends its `KEEP=1` without an `ID`, as it can't know the new number inside the same
     script. That emptied `kept_id` before. Now it leaves the number that `PRINT_AFTER` has just given, and the print starts
     with the tools of its own number or not at all.
   - *Done with #435 and #451: a delayed start that is refused.* A print that ended with an error and that nobody has
     closed (`print_stats.state` is `error`) is closed right before the delayed one starts (#435). And
     `INDX_TOOL_MAPPING RESTORE=1 FILENAME=<name>` starts the file itself, and takes the tools back if it can't be
     started (#451), so they don't stay set for whatever prints next. In a port from before 2026-12-26 they do. Because of
     that one the screen sends `SDCARD_RESET_FILE` behind `PRINT_AFTER` after a print with an error, and puts the tools back
     when the delayed one did not begin. With the screen off nobody does that there.
   - **Open:** `PRINT_AFTER` with the tools in the same command (`MAP=1,0,2 JOIN=1:3`): now they are lines of their
     own, and when the connection breaks between them nobody knows which of them were done.
30. **A tool that goes on when another is empty.** *In the port's configuration since 2026-12-27
   (hyiger/coreone-indx-klipper#465).* `[indx_tool_mapping]` is not enough for it. If
   `[indx_filament_sensors]` has a `runout_gcode`, that runs and not the join. The port's configuration has
   both there now (`coreone/config/machine-common.cfg`). Before #465 it had only `M600`, and so has a printer whose own
   `printer.cfg` says that. The screen reads this setting. Where it does not
   name `INDX_SPOOL_JOIN`, the screen offers no other tool to go on, says that the print will ask for
   new filament, and keeps the warning about too little of it. To have both, as the port does it:

       runout_gcode:
           {% if tool in printer.indx_tool_mapping.joins|map("first")|list %}
           INDX_SPOOL_JOIN
           {% else %}
           M600
           {% endif %}
31. **A bed level that fails leaves its heat on.** The script of the screen ends at the error, and the
   lines that turn the heaters off come after it. The screen turns them off then, if no print has
   begun since. With the screen off or its connection lost in that moment, the heat stays until the
   idle timeout. A command of the printer that cleans up after itself would be better.
19. **Autoload that stays off.** `AUTOLOAD ENABLE=0` is forgotten when Klipper starts. The screen
   sends it again once after every start, also after one that no screen has seen (`extruded_id` of
   `indx_toolchanger` tells). What is said at the printer after that stays until the next start.
   Without `extruded_id` a saved choice that differs from the printer's default is sent with every connection.

## For preheat, history, readings, feeding, the plate and the stock

Nothing new is needed for **preheat and cool down** (`M140`, `SET_INDX_TOOL_TEMPERATURE`,
`SCREEN_PICK`, `TURN_OFF_HEATERS`, and `LIST_FILAMENTS` for the temperatures, see below), for **past prints** (Moonraker's `[history]`, which the printer
has) and for **the readings**, except the door.

**The temperatures of the materials** are the printer's. Its status has them for the tool in the head
only (`filaments.nozzle`, `.bed`), so for preheat the screen sends `LIST_FILAMENTS` when a heat sheet is
opened and reads the lines "PETG   nozzle 230  bed  85  probe 150  (custom)" from the console. That is
a text made for people: if its wording changes, preheat says that the temperatures could not be read,
and heats nothing. *Better from the printer:* all of them in the status, for example
`filaments.materials = {"PETG": {"nozzle": 230, "bed": 85, "custom": false}}`, with the other names
of a material (`TPU` for `FLEX`) and the rule for a variant (`PETG-CF` is a `PETG`, but `PCTG` is no `PC`),
which the screen has to know by itself now. Not tried on the printer.

**A hardened nozzle** is told with `SET_NOZZLE TOOL=<n> HARDENED=<0|1>`, which is there
(`indx_nozzles.nozzles[n].hardened`). The screen names only what was changed; the printer keeps the
rest, and takes the offsets as not measured, as for any other nozzle. Not tried on the printer.

25. **Feeding by hand: `SCREEN_FEED TOOL=<n> LENGTH=<mm>`.** *Installed, to be tried.* Pushes at most
   10 mm (or pulls, below 0, at most 60 mm). *The longer pulls are in the port since 2026-12-26, with
   hyiger/coreone-indx-klipper#453.* How far it goes is
   read from `gcode_macro SCREEN_FEED` (`max_push`, `max_pull`, in mm); a printer that doesn't have both
   is taken for 10 mm each way. Filament that is 55 mm back is recorded as unloaded by the printer, so a
   tool can turn empty while its dialog is open, and it can still be pulled further. How far it is back
   already is read from `indx_auto_retract` (`back_at_least`, per tool, in mm): the screen keeps no count
   of its own, so a restart of the display or a pull from another screen loses nothing. Refused for a tool
   that is not in the head, and below the nozzle temperature of its filament less 30 degrees, 170 at
   least. The screen grays its buttons out by the same rule; for a tool without a temperature of its own
   it goes by the target, or by the material that was chosen, less the same 30. A printer without the macro has gray buttons and is told why.
26. **Releasing a stuck nozzle: `INDX_RELEASE_NOZZLE`.** *Installed, to be tried.* It asks and then puts
   the nozzle into its dock slowly (`INDX_PARK_NOZZLE`, Prusa's `M1984`). If the printer does not know
   the nozzle it offers each calibrated dock. The screen shows these questions; the answer that moves
   the head is held.
27. **`PRINT_AFTER` and a full plate.** *Installed, to be tried.* If another print ran since it was set,
   it does not start but asks "Is the plate clear?", also with the screen off. With the screen on, the
   screen takes the delayed print back as soon as the other one ends (`CANCEL=1`, which ends the
   question too) and sets it again after "Plate is clear".
   What else the printer could look at itself. Most of it is in the port since 2026-12-24:
   - *Done with hyiger/coreone-indx-klipper#414: a delayed print takes no other one's place.* `PRINT_AFTER FILE=... AFTER=<id>`
     says which number was seen last, and is refused when one waits, or when `id` is another one by now. In a port from before
     a new `PRINT_AFTER` takes the place of one that waits without a word. The screen looks right before it sends one, but two
     screens can still send in the same moment there, and the later one wins. The numbers of the printer's
     questions are not in a row for one kind of them, as the delayed prints, the autoload offers and the
     setup share one counter: so the screen takes the number that `gcode_macro PRINT_AFTER` has after it
     was sent, and none that it worked out.
   - *Done with #415: `INDX_DOCK_ACCEPT DOCK=<n>`,* refused when another dock waits for the hand. For a port from before,
     which doesn't read the number, the screen asks which dock waits right before it sends it.
   - *Done with #414: `M84`, `SDCARD_RESET_FILE` and `M863`* are refused in a print, and in its pause, from everybody but the
     print itself, whichever client sends them. `M863` alone still lists the mapping, and `M84 E` turns off the motor of the
     extruder only.
   - **Open:** `TURN_OFF_HEATERS`, `M140` and `M864` are taken in a print from whoever sends them. The screen puts
     `_SCREEN_CHECK` in front of them, or asks first, so its own do no harm; another client's still do. The port takes them on
     purpose (`coreone/docs/INDX.md`, "Which command may run now"): it never refuses a heater, so that heat can be turned off
     in any state, and a spool can be joined in a print.
   - *Done with #415: the head that was put into a dock by hand,* with the motors off, is in the status
     (`indx_toolchanger.head_in_dock`), also over a restart, until that dock is measured or somebody says that the head is out
     (`INDX_DOCK_ASIDE`). Until then homing, tool changes and starts are refused. In a port from
     before only the screens note it, if one was open then, and a home from inside of a dock is refused by nobody.
   - **Open:** `SCREEN_MOVE` with a place to go to (`TO_X= TO_Y=`) for the map: the screen sends how far it is
     from where the head was last seen, and only while nothing moves.
28. **The door.** Nothing reports it. The screen reads `[gcode_button door]`: pressed is closed. That
   is a section in `printer.cfg` with the pin of the switch, no macro.
29. **What is left on a spool.** The screen compares it with what a file needs. It reads `left`, in
   grams without the spool, next to color and name (item 9). For a spool of Filament DB it is what
   the bridge's inventory has now (`left_g`), so it goes down with each print that the printer
   records: the bridge's `record` (on, off), in `status` as `record` with the last print and what
   became of it, and the event `recorded` (the Klipper port's `filament_db_bridge.py`, which counts
   what each tool fed with `printer.indx_toolchanger.extruded`). With the record off the screen says
   the grams are as weighed. Not tried on the printer.
32. **Where the setup stands.** The screen works it out from `gcode_macro CALIBRATE_PRINTER` (`step`,
   `running`, `only`, `order`, `names`), the saved variables `calibrate_next`, `calibrate_resume`
   and `calibrate_screws`, and `indx_toolchanger.head_in_dock` (in a port from before #415 `calibrate_aside`, one more
   saved variable), and takes a printer without a single dock for a new one.
   That follows the macros as they are written now. One status field of the port that says it (new,
   asks, works, stopped before which step, done) would not break when a macro is reworded. The self-test
   has that: `indx_selftest` says what each check found (`results`, `messages`, `failed`). The screen doesn't read
   it yet, and shows the printer's question only.
33. **A camera.** Nothing in the port: Moonraker lists cameras by itself (`server.webcams.list`, set up
   in Mainsail or in `moonraker.conf`). The screen takes `snapshot_url` for a picture every two
   seconds and `stream_url` for the moving one, of the kinds that are a row of pictures (MJPEG). An
   address that begins with `/` is asked of the printer's web server on port 80, as Mainsail does.
   A camera behind go2rtc (Mainsail's `webrtc-go2rtc`) is played over go2rtc's websocket
   (`/api/ws?src=<name>`, MSE), which go2rtc must let through (`allow_paths` with `/api/ws`, as on
   the printer now) and answer for this page's origin (`origin: "*"`, as now). For a browser that can't play
   that, as an iPhone before iOS 17.1, it takes single pictures of go2rtc (`/api/frame.jpeg` in `allow_paths`, the
   module `mjpeg`, and `ffmpeg` on the Pi, as now); without them the page says that the browser can't play it. Every other browser takes them too, when somebody taps
   *Try snapshots* after the video has failed twice, unless the camera has a `snapshot_url` of its own. An `http` address that
   Moonraker lists with a name or an address of the printer itself (`klipper.local`, `localhost`) is asked by
   the name that the page has reached Moonraker by, at the same port, so that port must be open there too. One
   of another computer must be reachable from the browser as it is.
   To be looked at on the Pi: what the moving picture costs beside the kiosk.
34. **A dock that was given up, and a hand at the printer.** *In the port since 2026-12-24: the prints and
   their tools with hyiger/coreone-indx-klipper#414, the docks with #415. Since 2026-12-26 also the tight screws for a
   scheduled print, with #474. Dockside uses each where it is there:
   see "What the port closes by itself" in `docs/SAFETY.md`. What is still open says so.* What the screen can only check
   before it sends, and the printer could check as it acts:
   - *Done with #415 (`head_in_dock`, `INDX_DOCK_ASIDE`).* After `INDX_DOCK_ABORT`, or a dock that was not
     found, the head can still stand in the dock with the motors off, and before #415 nothing says so any
     more. The screens keep that among themselves then, and take a print that waits for its time back. With
     no screen connected nobody does.
   - *Done with #474, for a scheduled print:* with the screws that the guided setup has left tight (`calibrate_screws`)
     `PRINT_AFTER` is refused, and `_PRINT_AFTER_START` doesn't start one that was set before, as a tool would be fetched
     from a dock that can't give way.
   - **Open:** `_SCREEN_CHECK` and the start of a file don't look at the tight screws and let that through.
     Docks that are calibrated from Care or a console leave the screws tight, too, and the printer notes nothing then:
     only the screens do (`noteTight`). `INDX_DOCK_CALIBRATE` could set `calibrate_screws` itself, and a scheduled print
     would be refused for them as well.
   - *Done with #415.* `INDX_DOCK_ACCEPT DOCK=<n>`, refused when another dock waits, and when a motor of X or
     Y is on. Without a number it measures whichever dock waits by then.
   - **Open:** whose hand it is. The screens settle that among themselves (`whoseHand`), but a command that was sent before another
     screen took the dock over, and arrives after it, is measured. With a word of the screen that has the dock, such as
     `INDX_DOCK_ACCEPT DOCK=<n> BY=<name>`, the printer could refuse it.
   - **Open:** a move that waits behind another command. `_SCREEN_CHECK` looks when its turn comes, and by then the printer is at
     rest again. The screens send nothing while something works (`waitsBehind`), but two that send in the same moment both
     move the head, one after the other. A word such as `SCREEN_HOME IDLE=1`, looked at when the command comes in, could refuse
     the second one.
   - **Open:** turning the heaters off, refused in a print and in nothing else. `_SCREEN_CHECK` refuses it while a
     load waits, too, so the screen asks a second time and sends `TURN_OFF_HEATERS` without a check.
   - *Done with #414: they end with the print.* Putting the tools of a file back (`M863 R`, `M864 R`) only if
     they are still those of the print that has ended.

35. *Done.* **The spool that was chosen on the printer's own screen** (hyiger/coreone-indx-klipper#418), or named at
   the console. The printer keeps it (`filaments.slots`), and Dockside shows it if it came after the one that was
   chosen here, and shows none if the printer was told to forget it since (`spoolBy` in `app/rules.js`). For that,
   each choice here notes what the printer had at that moment, and how often that had changed (`changes`).

## A sound when somebody is needed

36. **The beeper on the printer's own board.** Neither the Raspberry Pi 5 nor the display has a speaker. The xBuddy
    has a buzzer, and hyiger/coreone-indx-klipper#422 lets the printer beep when it needs somebody:
    `[indx_beeper]`, `BEEPER ENABLE=<0|1>` and `TEST=1`. The printer decides when, so it also beeps with the screen
    off, and it keeps the switch itself. Dockside only shows `indx_beeper.enabled` as a switch in Settings, if the
    printer has that object. The beeps were heard on the printer on 2026-12-25 ("Beeper" in the port's `coreone/docs/INDX.md`). The
    switch is tried in the simulator only (`?beeper=1`).

## The tag of a spool

37. **The printer's NFC reader** (hyiger/coreone-indx-klipper#423 and #424). A spool that is held to it is
    in `filament_stock.scan`, with a number. Dockside takes it for the filament that is being chosen (load, change,
    and the new spool of a filament change in a print), and shows the printer's own question for it. A scan never
    moves or heats anything: each load is still held. The reader is not named here: Dockside goes by
    `filament_stock.reader`. A tag gets its number when it is read, and its scan can come seconds later
    (`scan.last`, #451). So a page takes only a scan that is numbered after the last tag that was read when it opened,
    and the page for the printer's own question goes by the number that `AUTOLOAD` has noted for that question. A
    printer from before #451 counts a scan when it comes. By the port's README a spool was scanned at the printer for a load from
    Dockside on 2026-12-25. Everything else is tried in the simulator only (`?port=next&fdb=on&reader=1`).

## What the printer notes in a pause

38. *Done.* **The tool of a pause, and the fan of the heat break** (hyiger/coreone-indx-klipper#434). A paused print
   goes on only with the tool it was paused with (`pause_resume.paused_tool`), so Dockside offers that one. And it
   shows `indx_heatbreak_fan.stalled`. A filament change that has stopped goes on with `M600` (#435), by the
   printer's own rule for "this change" (`changeLeft` in `app/ui.js`), also when its nozzle came off. **Left as it is:** a tool change that is cut short in the last dock during a
   print that is paused. The printer says that the head is in the dock and refuses to go on; the way out is to
   cancel the print, then to move the head out.

## What only the printer can check

39. *Done.* **A command for this print, and for no other** (hyiger/dockside#251, #272). Dockside asks the printer right
   before it sends *Cancel print*, *Resume*, *Skip object* or *Continue change*, and sends nothing if it is another print
   by then. Between that and the printer's turn for the command there is still a moment, which only the printer can
   close. It does since 2026-12-27 (hyiger/coreone-indx-klipper#468, #470 and #472):
   - `CANCEL_PRINT JOB=<n>`, `PAUSE JOB=<n>` and `RESUME JOB=<n>`, each as a script of its own: for the print with that
     number (`indx_toolchanger.job`), and for no other one. The printer notes them when they come. A cancel ends a wait
     for a temperature, a pause only where that is a line of the file by itself. `pause_resume.cancel_job` and
     `pause_job` say what still waits, for all screens.
   - `M600 JOB=<n>` and `EXCLUDE_OBJECT NAME=<x> JOB=<n>`: refused in another print.
   - With `JOB` the last object that is left isn't skipped either: the printer says to cancel the print instead. Two
     screens that each skip one of the last two objects would leave a print with nothing to print. Without `JOB`, as
     from a console, the last one is still skipped.
   - `M600 TOOL=<n> CHANGE=<n>` goes on with that change (`gcode_macro M600`: `change`), also after its nozzle came off
     or left the bin, and never begins a new one. On an older printer `_PRINT_CHANGE_CHECK` does it while the nozzle is
     in the bin.
   - `printer["gcode_macro _SCREEN_CHECK"].covers`, a list of what the printer looks for: `job`, `change`, `last_object`.
     Dockside sends the numbers only to one that says so. A printer that doesn't know them would ignore them, and a print
     that is canceled by mistake can't be brought back. (The words that came after these three are in 44 to 54.) For the rest Dockside still looks for `print_active` and
     `calibrating` in the text of the macro (`docs/SAFETY.md`, "Versions of the port").
   - A scheduled print is refused while the dock screws are tight, when it is set and again when it is due:
     hyiger/coreone-indx-klipper#474.

## A print's nozzle height

40. *Done.* **`SCREEN_LIVE_Z Z=<mm> JOB=<n>`** for the first layer (hyiger/coreone-indx-klipper#463). The whole height,
   not a step, as several commands wait behind the heating. Refused for another print than `indx_toolchanger.job`, in a
   pause (*Resume* brings back what was before it), without a print, and for more than `max_down` and `max_up` of the
   macro. And the height back at 0 for each print, as speed and flow are: `SET_GCODE_OFFSET` alone goes on in the next
   one. Without the command Dockside doesn't show a height (`app/screens/height.js`).

41. *Done.* **`LOAD_ALL` and `CHANGE_ALL` with a filament for each tool** (hyiger/coreone-indx-klipper#462):
   `FILAMENTS=<material,material,...>`, as many as `TOOLS` and in that order, all of them checked before anything moves.
   And `gcode_macro _FILAMENT_QUEUE.per_tool`, which says that the printer takes it: one that doesn't would load the
   same into every tool. Without it Dockside asks for one filament for all of them. When all of them get the same
   material, `FILAMENT=` goes out, as before.
   `SPOOLS=<spool_id,...>` goes along where spools of the printer's list were chosen, with an empty entry for a tool
   without one. So the printer notes each spool itself, also when the screen that began it is gone by then.

## A tool change that fails in a print

42. *Done.* **`indx_toolchanger.change_due`** and **`INDX_RETRY_CHANGE CHANGE=<n>`**: hyiger/coreone-indx-klipper#473,
   in the port since 2026-12-27. What Dockside uses of it: `dock`, `kind` (`park` or `pick`), `number` (which question
   it is, 0 while the printer still moves out of the way) and `motors_off` (a hand has to push the printhead). As long
   as it is there, Dockside shows its own page in place of the printer's question, and offers no resume, no other tool
   and no filament change. **A Dockside that has this page has to be on the Pi before that version of the port**: an older
   one asks for the nozzle by hand and offers *Resume*, and the printer refuses both. A printer without the key
   gets the page of before.

## The full waste bin and the fans, in a print

43. *Done.* **`indx_waste_bin.asking`** and **`WASTEBIN PAUSE=0|1`** (hyiger/coreone-indx-klipper#469), and
   **`indx_fan_watch.stopped`** (#467, `print`, `dock`, `chamber` and `filter`), in the port since 2026-12-27, the fans
   since 2026-12-26. Without them Dockside shows the printer's question as it comes, no switch, and no word of those
   fans. An empty `stopped` isn't shown as "turning": the printer looks only while it prints, at the print fan only near full speed, and it
   empties the list whenever a print starts, resumes or ends. Dockside says that the fans turn again only when the
   warning went while the same print ran on.
   And why it has paused a print whose filament doesn't come, since 2026-12-25: **`indx_stuck_filament.stuck_tool`**,
   **`stuck_job`** and **`cause`** (`stuck` or `empty`), until that print isn't paused any more. It looks for that only when
   somebody has switched it on (`enable: True` in `[indx_stuck_filament]`), and then the page of the print
   says it for that long, also when the printer's message is closed. Without them that message is all there is.

## A backup that doesn't fit any more, in a print

44. *Done.* **`INDX_SPOOL_JOIN` looked at the nozzle and the offsets of the next tool, and not at what is in it.** In a port
   from before 2026-12-28 that is still so. With another material in it, or with nothing at its inlet, the printer switches
   to it all the same: it prints on with the wrong material, or picks the tool, purges nothing, and then finds the next
   runout. A port that lists `join_material` in `_SCREEN_CHECK.covers` looks: such a tool is declined as one with another nozzle is (`do_join`, right after `check_join`),
   before anything moves or heats, and the runout goes to `no_join_gcode` or to a pause. Declined, with the reason:
   - `Tool 2 can't take over for tool 0: its sensor sees no filament`: `indx_filament_sensors.filament_detected` of the
     next tool is false. A sensor that is off or reads nothing declines no tool
   - `Tool 2 can't take over for tool 0: it has PETG, and tool 0 had PLA`: both materials are known (`filaments.loaded`,
     neither is `---`), and they differ. **The comparison is with the tool that ran out** (`old_tool` in `do_join`), not
     with the number that the file names: after an earlier join these are two tools. Another name for the same material,
     with the same nozzle and bed temperature, is no difference. A material that isn't known declines nothing

   This changes one thing on purpose: a print whose backup has another material because somebody wants it so pauses at the
   runout, too. `INDX_SPOOL_JOIN` should then name the material as the reason, and not the nozzle.

   Without the word, Dockside refuses such a backup before the start of a print. In one that runs, the top of its
   page says **Check backup T2**, and that the printer may still switch to it. With the word it says that the print will pause.
   With two names of one material (TPU and FLEX) it reads the printer's temperatures first (`LIST_FILAMENTS`), and says
   **Check backup T2** until it has them.

   In the port since 2026-12-28, with hyiger/coreone-indx-klipper#495.

## What only the printer can check, the second part

*Done. Asked for on 2026-12-27, and in the port since 2026-12-28, with hyiger/coreone-indx-klipper#493 (48) and #494 (45
to 47). The simulator has 44 to 48 at `?port=needs`, by the rules of those two and of #495.*

Dockside asks the printer right before it sends one of these, and sends nothing if the print, the height or the filament
isn't what it was when somebody pressed the button. The command can still wait then, for its turn or in a connection that
has gone silent, and be carried out for something else. Only the printer can look in the moment in which it runs it.

Each of them has its own word in `printer["gcode_macro _SCREEN_CHECK"].covers`, so each can be built alone, in any order.
**The word has to be there only when the check is.** Dockside sends the new line and the new parameters to a printer that
lists the word, and to no other one: Klipper answers a line that it doesn't know, or ignores a parameter, and goes on.
Whatever is refused has to end in an error (`action_raise_error`), so that the rest of the script doesn't run. Klipper puts
`Error evaluating 'gcode_macro <name>:gcode': gcode.CommandError: ` in front of such a text. Dockside takes that off, in one
place (`unwrap` in `app/api/moonraker.js`), and shows the rest as it is. Every screen hears a refusal on the console. The
answers to one press, such as those below and those to an old button, are shown only at the screen that has asked. `TO_ONE`
in `app/store.js` has them one by one, and `, so nothing was done` for all that end so: a new text of that kind has to end
so, or to be added there. A line of the printing file can be told `The print is already paused` as well. The print ends by it
then, and every screen says why. Dockside knows that by `print_stats.state` (`error`), or by `failed` of `_AFTER_CANCEL`, as `on_error_gcode` in the
port's `cancel.cfg` cancels such a print and leaves no message. Sent without them, from a console or a file, every command does what
it does now.

45. **`_PRINT_CHECK JOB=<n>|none [STATE=<state>[,<state>...]] [FAN=0]`** (`print_check`). The first line of a script, with
   the command itself in the second:

   ```
   _PRINT_CHECK JOB=12 STATE=PRINTING,M25
   M220 S120
   ```

   It moves, heats and sets nothing. It either passes or is refused, and is looked at in this order:

   | Parameter | Passes | Refused with |
   | --- | --- | --- |
   | `JOB=<n>` | `indx_toolchanger.job` is that number, a print of a file or of a host is there (`job_state` isn't `none`), and no cancel of it waits (`pause_resume.cancel_job`) | `That print is already over, so nothing was done` without a print. `Another print has started since, so nothing was done` in one with another number. `The print is being canceled, so nothing was done` |
   | `JOB=none` | there is no print, neither running nor paused, of a file or of a host | `A print has started since, so nothing was done` |
   | `STATE=` | the print stands as one of those named. `PRINTING`: neither `PAUSE` nor `M25` has stopped it, also when the computer that sends it has paused it itself. `PAUSE`: `pause_resume.is_paused`. `M25`: its file stands still (`print_stats.state` is `paused`) without that. Not given: any of them | `The print is paused with PAUSE now, so nothing was done`, `The print is paused with M25 now, so nothing was done`, `The print isn't paused anymore, so nothing was done`, `The print is paused by the computer that sends it, so nothing was done`, `No print is running or paused, so nothing was done` |
   | `FAN=0` | `indx_heatbreak_fan.stalled` isn't true. Not given: it isn't looked at | `The heat break fan isn't turning, so nothing was done. Check the fan first`. Any other value than 0: `_PRINT_CHECK: FAN has to be 0. Nothing was done.` |

   `JOB=none` is for what somebody has decided while there was no print. It is not the same as no `JOB`. A computer can hand
   its print to the printer as a file, and say only later that it is done: from the end of that file on `job_state` is `none`,
   and Dockside sends `JOB=none` without a `STATE`, though it still says that a computer is sending a print. Dockside puts
   the line in front of these:

   | Command | Line |
   | --- | --- |
   | `M220`, `M221` | `JOB=<n> STATE=PRINTING,M25`: *Resume* after a `PAUSE` brings back what was before it |
   | `M106`, and `M140` and `SET_INDX_TOOL_TEMPERATURE` in a print | `JOB=<n>` |
   | `M106`, `CLEAR_FILAMENT` and `SET_NOZZLE` without a print | `JOB=none` |
   | `M24` | `JOB=<n> STATE=M25`, and `FAN=0` unless somebody has just said that the fan is fixed |
   | `M104 S0`, when the nozzle came off the head | `JOB=<n> STATE=PAUSE,M25` |
   | `INDX_PICK_TOOL`, `SCREEN_PICK` and `INDX_PARK_NOZZLE` in a pause | `JOB=<n>`, `STATE=PAUSE` or `STATE=PAUSE,M25`, and `FAN=0` for a pick as for `M24` |

   It is a line of its own, and not a `JOB` for each of them, because files and hosts use most of these commands too.

   **Never in front of `CANCEL_PRINT`, `PAUSE` and `RESUME`.** The printer notes those when they come, before they have
   their turn, and only where they are the whole script (`run_sent` in `pause_resume.py`). That is what lets a cancel end a
   wait for a temperature, and what tells every screen that one waits (`cancel_job`, `pause_job`). Behind another line they
   would be ordinary lines that wait. They have their own `JOB=<n>` (39), and Dockside sends them alone, as before.

   Without the word the command goes out alone. One that was on its way when another print began is taken by that print: it
   gets the speed, the flow, the fan or the heat, and an `M24` starts one that was stopped with `M25`. Dockside looks
   afterwards, and says which value to check.

46. **`SCREEN_LIVE_Z Z=<mm> JOB=<n> FROM=<mm>`** (`live_z_from`). `FROM` is the height that the step was made from, as in
   `gcode_move.homing_origin.z`. A tap is a step from the height that is shown, and goes out as a whole height. Refused
   when the printer's height is more than 0.001 mm from `FROM`, or when `FROM` is no number:
   `The nozzle height has changed since. It's 0.400 mm now, so nothing was changed`. It is looked at after `JOB`, the pause
   and the limits, and before `SET_GCODE_OFFSET`. A step that is refused leaves the height as it was.

   Without the word there is no `FROM`. Dockside compares the height itself, right before it sends. A step that is on its
   way when another screen sets a height overwrites that one. Dockside says that it was changed somewhere else, if it has
   seen it.

47. **`SCREEN_FEED TOOL=<n> LENGTH=-<mm> MAX_BACK=<mm>`** (`feed_max_back`). Refused, before anything moves, when the pull
   would bring the filament of that tool further back than `MAX_BACK` (`indx_auto_retract.back_at_least` of the tool, and
   the length of this pull):
   `SCREEN_FEED: this would pull the filament 60.0 mm back from the nozzle, and more than 50 mm can unload the tool. Nothing was moved.`
   It goes by `back_at_least` alone, also where `retracted` is null: it then says how far the filament was pulled back
   since the distance became unknown. Refused as well when `back_at_least` of the tool is no number (`an unknown length
   back`), and when `MAX_BACK` is no length from 0 to 9999 mm (`SCREEN_FEED: MAX_BACK needs a length in mm. Nothing was moved.`). For a tool that is recorded as empty (`---`), and with a length to push, it isn't looked at.

   Dockside sends `MAX_BACK=50` with every pull that was a tap, also for a tool that is shown as empty: somebody can have
   said what is in it by the time that the printer pulls. It sends none with a pull that was held, as that is allowed to
   unload the tool, and none to push. The printer records a tool as empty from 55 mm on.

   Without the word there is no `MAX_BACK`. Dockside looks at `back_at_least` right before it sends. A tap that is on its
   way while another screen pulls can unload the tool, and `CLEAR_FILAMENT` follows by itself.

48. **`INDX_RETRY_CHANGE CHANGE=<n> ASK=1`** (`change_ask`), for a tool change that failed and waits for a hand
   (`change_due.motors_off`), when an X or Y motor is on again: nobody can move the head then. X and Y go off, their home is
   forgotten, and the question comes once more with the next `number`. **It never homes, moves or heats, and never goes on
   with the print**, also when the motors are off by the time it has its turn. `head_in_dock` stays as it is, and doesn't
   have to be known. `busy` stays false, as nothing is repeated: at that Dockside calls hands out of the printer. Refused as without `ASK`: `No tool change is waiting to be repeated`, and for another number
   `Nothing was done. That button belongs to an earlier question. Use the current prompt`.

   Without the word Dockside sends `INDX_DOCK_ASIDE DOCK=<n>`, **never `INDX_RETRY_CHANGE` alone**: if the motors have gone
   off by then, that one takes the press for "the head is out" and homes, with a hand in the printer. `INDX_DOCK_ASIDE`
   turns the motors off and refuses, which is what is wanted here. If they are off by then, it clears `head_in_dock`, and
   still moves nothing. It needs a dock that the printer knows (`head_in_dock`). Where that isn't known, Dockside only says
   that the motors are on.

## What only the printer can check, the third part

*Asked for on 2026-12-28 (hyiger/dockside#323, #327, #328 and #330), and in the port since
hyiger/coreone-indx-klipper#509 (51), #510 (50) and #511 (49 and 52). The simulator has them at `?port=asks`.*

The second part tells one print from the next. These four tell what has changed within one print, or while nothing prints:
another pause, another plate, another file under the same name, another filament in the tool. The rules are those of the
second part: a word of its own for each in `covers`, there only when the check is, every refusal an error, and a text that
ends with `, so nothing was done` wherever `_PRINT_CHECK` says it. Without the new parameter every command does what it did
before, except `RESUME`: one without `PAUSE` is for the pause that there is when it comes, and is refused for a later one (50).

49. **`_PRINT_CHECK JOB=none JOBS=<n>`** (`jobs`). `JOBS` is how many prints there have been since Klipper was started:
    `print_stats.job_count` and `indx_toolchanger.host_prints` together, as `PRINT_AFTER` counts them already
    (`print_delay.cfg`, `_PRINT_AFTER_CLEAR JOBS=<n>`). Any other number is refused:
    `Another print has run since, so nothing was done`. It is looked at after `JOB`.

    A start is for the plate that somebody has looked at. `_SCREEN_CHECK` sees a print that runs, and not one that has
    begun and was canceled while the command waited, which can have left something on the plate. Dockside puts the line
    behind `_SCREEN_CHECK` of a start, before the tools are assigned, and in front of `PRINT_AFTER FILE=…`. The number is the
    one of the moment in which *Start print* was pressed, or the plate was said to be clear.

    Without the word Dockside looks at both numbers after the start. If there was another print in between, it says so and
    asks to check the plate right away. A scheduled print goes back to waiting for a clear plate, as before.

50. **`indx_toolchanger.pause`, `RESUME JOB=<n> PAUSE=<m>` and `_PRINT_CHECK JOB=<n> PAUSE=<m>`** (`pause`). A number that
    goes up by one each time a print pauses, whatever pauses it: `PAUSE`, `M25`, `M600`, a sensor, or the computer that sends
    it. A print that is paused already isn't paused again. `pause_resume.pause_count` counts `PAUSE` only. Any other number is
    refused: `The print went on and was paused again since, so it wasn't resumed. Try again if you mean this pause` for
    `RESUME`, and `The print went on and was paused again since, so nothing was done` for the line. In a print that isn't
    paused by then the line says how it stands instead: `The print isn't paused anymore, so nothing was done`. A `RESUME`
    with a number does nothing in a print that runs, and that is no error: the printer only says `Print is not paused, resume
    aborted`, as it always did. One without `PAUSE` is for the pause that there is when it comes. A file that is canceled while it runs takes a number as well.

    `JOB` and `STATE` are the same for the first pause of a print and for the second one. If somebody at another screen lets
    the print go on and pauses it again while a *Resume* waits, that *Resume* ends their pause. `RESUME` stays a script of its
    own (39), and the printer reads both numbers from it (`split_job` in `pause_resume.py`). `M24` gets it in the line in front, as do
    `INDX_PICK_TOOL`, `SCREEN_PICK` and `INDX_PARK_NOZZLE` in a pause. What only takes heat away gets none.

    Without the word Dockside compares `pause_count`, and for `M25` how far the file has been read
    (`virtual_sdcard.file_position`), each time the printer answers. What is on its way ends the newer pause.

51. **`SDCARD_PRINT_FILE FILENAME="…" SIZE=<bytes> MODIFIED=<time> SEEN=<time>`**, and the same three for
    **`PRINT_AFTER FILE="…"`** (`file`). `SIZE` and `MODIFIED` are those of Moonraker's list (`st_size`, `st_mtime`). `SEEN` is
    the printer's clock right before Dockside read the file, from `moonraker_stats.time`, which Moonraker sends every second.
    Refused when the size is another one, when the time differs by more than 1 ms, or when the file was written after `SEEN`
    (`st_ctime`): that finds a file that was replaced by one of the same size and with the same time. **It has to be asked of
    the file that was opened** (`fstat`), and not of the name before that, or it can be replaced in between.
    `The file <name> has changed since it was checked, so it wasn't printed. Check it again.`, and for a schedule
    `PRINT_AFTER: the file <name> has changed since it was checked, so nothing was changed. Check it again.`

    `PRINT_AFTER` keeps the three and looks once more when its time has come:
    `The delayed print of <name> wasn't started: the file has changed since it was scheduled. Check it, then start or
    schedule it again.` It does that before it asks whether the plate is clear, and again right before the start. A `SEEN` that is
    missing isn't looked at, nor is a time of the file that is still to come, by a clock that was set back. Dockside asks
    for the time before it reads the file (`machine.proc_stats`), and sends no start and no schedule without it: a file that is
    replaced by one of the same size and time would not be found (hyiger/dockside#339). That time is kept with a scheduled print. When
    it is set again, as the plate is clear, it goes with the time of the first look, and not with the one of that tap (hyiger/dockside#369).

    The tools of a refused start are taken back by Dockside, as for any other start that is refused, and the page of the file
    is there again with what is in it now.

    Without the word Dockside looks at the version of the file again after the start. If it was replaced, it says that the
    printer may be printing a version that nobody has reviewed.

52. **`_PRINT_CHECK JOB=none TOOL=<n> [TYPE="<material>"] [CHANGES=<n>] [SENSOR=0|1]`** (`tool_record`), in front of
    `CLEAR_FILAMENT TOOL=<n>`, and behind `_SCREEN_CHECK` in front of `SET_FILAMENT TOOL=<n> TYPE=<material>`: when somebody says
    what is in a tool, and before `UNLOAD_FILAMENT` of one that is recorded as empty (`TYPE="---"`). Since hyiger/dockside#340 also, one
    line for each tool, in front of `SDCARD_PRINT_FILE` and `PRINT_AFTER` with `SENSOR`, and without it in front of a load, an unload, a
    filament change at rest, `_AUTOLOAD_LOAD`, `COLD_PULL`, cleaning, preheating and `SET_FILAMENT_SPOOL`. `TYPE` is `filaments.loaded` of the tool, `CHANGES` is `filaments.slots[<n>].changes`, and
    `SENSOR` is what its filament sensor sees (`indx_filament_sensors.filament_detected`). `changes` counts
    whatever is recorded for a tool, also the same material once more, and that the tool is forgotten because its filament has left the
    sensor. In a print and in a load nothing is forgotten: filament that leaves there counts when it is back at the sensor, and if it
    stays out, once, when the printer forgets it after that (since #590 of 2026-12-31. A port from before that counts it as it
    leaves, and once more when it forgets it). While it is out, only `SENSOR` tells. (A printer from before #511 doesn't count a
    material that is set where no spool was named. It doesn't list the word, and gets neither.) Refused with:

    | What is another one | Text |
    | --- | --- |
    | `TYPE` or `CHANGES` | `What is recorded for tool 1 has changed since (it's PETG now), so nothing was done` |
    | `SENSOR` | `The sensor of tool 1 sees filament, so nothing was done`, or `The sensor of tool 1 doesn't see filament any more, so nothing was done` |
    | a load of that tool waits, or its result is looked at | `Tool 1 is being loaded, so nothing was done` |
    | `M600` is changing its filament: from right before it pulls the old one back (before #590: once it has) until it feeds the new one | `The filament of tool 1 is being changed, so nothing was done` |

    `SENSOR=1` passes while the sensor still sees filament: somebody has read that on the page, and says that it is empty all
    the same. Dockside leaves `SENSOR` out where the sensor says nothing: it is off, or doesn't answer. `_SCREEN_CHECK` isn't used
    for `CLEAR_FILAMENT`, as it refuses during a dock calibration and a cold pull too, where the tool may be cleared.

    Without the word Dockside compares all of this right before it sends. What is on its way writes over whatever the tool has by
    then. The card shows what is recorded after that, and for `SET_FILAMENT` Dockside says that a newer record was overwritten.

## What only the printer can check, the fourth part

*Done. Asked for on 2026-12-28 (hyiger/dockside#340 and #344), and in the port since 2026-12-29, with
hyiger/coreone-indx-klipper#523 (both). The simulator has them at `?port=fan`.*

53. **`RESUME JOB=<n> PAUSE=<m> FAN=0`** (`resume_fan`). Refused while `indx_heatbreak_fan` says that the fan is stalled at the moment in
    which it runs, as `_PRINT_CHECK … FAN=0` (45) is in front of `M24`. `RESUME` stays a script of its own (39), so it can't have that line
    in front of it. A fan that stops while a *Resume* waits behind another command is known to the printer only.

    Dockside sends it only where `resume_fan` is listed: an older printer ignores `FAN` without a word. It leaves it out when
    somebody has just said that the fan is fixed, as it turns again only when the nozzle is hot. In front of what heats the nozzle in a
    print (`M600`, `_PRINT_CHANGE_LOAD`, `_PRINT_CHANGE_PURGE`, `_PRINT_CHANGE_RESUME`, `INDX_RETRY_CHANGE`) it sends the line of 45.
    Not in front of `INDX_RETRY_CHANGE ASK=1`, which heats nothing, nor of `_WASTEBIN_EMPTIED` and `_WASTEBIN_EXTENDED` where they answer
    the warning that no print is paused for: that one can still stand when the print is over.
54. **`_PRINT_CHECK … TOOL=<n> NOZZLE=<diameter>`** (`tool_nozzle`). Refused when `indx_nozzles.nozzles[<n>].diameter` is another one by
    then: `Tool 1 has another nozzle now (0.6 mm), so nothing was done`. `SET_NOZZLE` doesn't raise the `changes` of a tool, so 52
    lets a start pass whose file is for the nozzle that was there before. Dockside sends it wherever it sends `TOOL` and `TYPE`.

## What only the printer can check, the fifth part

*Done. Asked for on 2026-12-31 (hyiger/dockside#348), and in the port since later that day, with hyiger/coreone-indx-klipper#611. The
simulator doesn't have it.*

55. **No print starts while a nozzle is off the head or unknown.** The start of a print asks `get_start_problem()` of
    `indx_toolchanger.py` what it has to wait for: what waits for a hand, as before, and now a nozzle that came off (`notice`) and one that
    nobody knows (`state: unknown_nozzle`) too. `SDCARD_PRINT_FILE`, `M24` of a file that waits for its start, `PRINT_AFTER` when it is set
    and when its time has come, and the print of a host are refused, with what to do about it: `Cannot start an SD print: the head lost the
    nozzle of T3. Put it back in its dock. Then pick it up with INDX_PICK_TOOL TOOL=<n>, or run INDX_SET_TOOL TOOL=-1 if the head should
    stay empty.` A paused print goes on as before. `INDX_PICK_TOOL`, `INDX_PARK_NOZZLE` and `INDX_SET_TOOL` stay possible, and a pick that
    fails doesn't end it.

    A printer from before that starts a scheduled print at its time, homes and fetches a tool while a screen asks somebody to put the
    nozzle back into its dock. With an unknown nozzle it fails at the first tool change.

    Dockside starts and schedules nothing in that state, on any printer, and cancels what is scheduled as soon as it sees it. With no
    screen connected, or for a print that is started in Mainsail, only the printer can.

## For the Pi's display

*In use on the display of the real printer (`pi/`). What is still to be looked at says so.*

20. **Chromium as a kiosk**, in landscape, with the touch turned too and its own pinch zoom off.
    `pi/install.sh`; `--turn 270` if the picture is upside down, as on the first printer. A tap lands where the
    finger is there. To look at: that two fingers zoom.
21. **The page served from the Pi**, on `http://127.0.0.1:8127`. It only looks until
    `pi/install.sh --control`.
22. **Moonraker** accepts the page from `127.0.0.1` as it is set up now (asked on the printer on
    2026-12-16). It refuses `localhost`. Nothing has to be changed.
23. **The light of the display** is set by `pi/kiosk.py`, which the page tells the brightness. To look at:
    that 0 is really off, and that the lowest step can be read.
24. **Switching off** goes through Moonraker (`machine.shutdown`, `machine.reboot`), which must be
    allowed to: it was set up with `systemd_dbus` on 2026-12-15, not tried.
