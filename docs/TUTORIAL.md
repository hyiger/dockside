# Dockside: a tour with pictures

Dockside is the touchscreen page of a Prusa Core One with the INDX tool changer on
[Klipper](https://github.com/hyiger/coreone-indx-klipper). This page shows what is on it and how to
do the everyday things: load filament, print a file, and answer the printer when it asks
something.

**Where you find Dockside:**

- **On the display** of the Raspberry Pi, if one is connected. It comes up by itself a little after
  the Raspberry Pi has started.
- **In a browser**, on a computer, a tablet or a phone in the same network, at
  `http://printer.local/dockside/`. Use the name you gave the printer when you made its SD card,
  in place of `printer`. A phone shows the main pages as one column.

  Both are the printer's own copy. It is the version that the printer's Klipper software names, so it can be older
  than this page. An update of that software puts Dockside (`~/dockside` on the Raspberry Pi) back to the version it
  names, also when you have put a newer one there. With `--no-dockside` the update leaves Dockside as it is. **Settings**,
  **About and messages** says which version you have.
- **To practice without a printer:**
  [the Dockside demo](https://hyiger.github.io/dockside/app/?port=back&beeper=1&reader=1).
  The printer behind it is simulated, so nothing can break. It has the newest printer software, a beeper and
  an NFC reader. The buttons under **Simulate an event**, below the screen, cause what you would have to wait for:
  a full waste bin, a tangled spool, or a nozzle that falls off. Nearly everything on this page can be tried
  there. What can't: a second screen beside it, Mainsail, and a few errors that have no button.

The pictures on this page are of that simulated printer. Your printer has other filaments, and maybe
fewer tools, no NFC reader, or older software. Dockside is still a prototype; the
[README](../README.md) says what has been tried on a real printer.

## Contents

- [How to touch it](#how-to-touch-it)
- [Home](#home)
- [Say which filament is in a tool](#say-which-filament-is-in-a-tool)
- [Take filament out of a tool](#take-filament-out-of-a-tool)
- [Load an empty tool](#load-an-empty-tool)
- [Change the filament of a tool](#change-the-filament-of-a-tool)
- [Several tools at once](#several-tools-at-once)
- [Heat up before you print](#heat-up-before-you-print)
- [Print a file](#print-a-file)
- [Start a print later](#start-a-print-later)
- [While it prints](#while-it-prints)
- [When filament stops coming](#when-filament-stops-coming)
- [When the print is done](#when-the-print-is-done)
- [When the printer asks you something](#when-the-printer-asks-you-something)
- [When something goes wrong](#when-something-goes-wrong)
- [STOP](#stop)
- [Moving the head, the extruder, fans and light](#moving-the-head-the-extruder-fans-and-light)
- [Care: cleaning and calibration](#care-cleaning-and-calibration)
- [Cold pull: clean a clogged nozzle](#cold-pull-clean-a-clogged-nozzle)
- [Setting up a new printer](#setting-up-a-new-printer)
- [Settings](#settings)

## How to touch it

- **Tap** a button to open something or to choose.
- **Hold** a button that says *Hold* or *Hold to start*. Keep your finger on it for a moment, until
  it starts. These buttons make the printer move or heat, so a brush of the finger does nothing.
  With a mouse, hold the button down. On a keyboard, hold Enter. **Resume**, after a pause, has to be held
  too, although it doesn't say so.
- **Close** a window with the **×** at its top right, or by pulling it down. The **<** at the top
  left goes back one page.
- **STOP** is always at the bottom left. See [STOP](#stop).

The bar on the left goes to the five pages: **Home**, **Files**, **Control**, **Care** and
**Settings**. While the printer prints, Home is called **Print**.

## Home

![Home: temperatures on the left, a card for each tool on the right](tutorial/home.png)

- **At the top:** what the printer is doing (*Ready*) and which tool is in the printhead. While it says
  *Working*, also because of another screen, keep your hands out of the printer. On the
  right: the light bulb switches the chamber light on and off, then the clock. A printer with a
  camera also has a camera button there.
- **On the left:** the temperatures of the nozzle, the bed and the chamber. **Preheat** and
  **Cool down** are below them, and **Print a file**.
- **On the right:** one card for each tool. Each card shows the tool's number, the material, the
  color and the nozzle.
  - **Active** marks the tool that is in the printhead now.
  - A **striped** card is an empty tool. See [Load an empty tool](#load-an-empty-tool).
  - **Check offsets** in orange: the position of that nozzle has not been measured yet. Measure it
    before a print with several tools (see [Care](#care-cleaning-and-calibration)).

Tap a tool's card to see that tool:

![The window of tool 4](tutorial/tool.png)

- **Change:** [take the filament out and put another one in](#change-the-filament-of-a-tool).
- **Unload:** [take the filament out](#take-filament-out-of-a-tool) and leave the tool empty.
- **Purge:** push some filament through the nozzle into the waste bin.
- **Pick up tool** (hold): the printhead takes this tool from its dock.
- **Filament:** what is in the tool. Tap it when that is wrong, or when it says *No color set*, and
  [say which filament it is](#say-which-filament-is-in-a-tool).
- **Nothing in this tool? Mark as empty:** for a tool that shows a filament although none is in it.
  See [below](#take-filament-out-of-a-tool).
- Tap **Nozzle** to tell the printer that another nozzle is in this tool. Tap **Offsets** to see or
  measure the position of the nozzle.

## Say which filament is in a tool

On **Home**, tap the tool's card, then **Filament**. Choose the material and the spool as for
[loading](#load-an-empty-tool), or hold the spool to the reader if the printer has one. Then tap **Save**.

This only corrects what the printer has on record: nothing moves or heats. When you choose another
material, the printer heats the tool for that one from now on, so do that only if it is really in there.
To put another filament in, use **Change**.

## Take filament out of a tool

On **Home**, tap the tool's card, then **Unload**. Then **hold** **Unload tool 1**:

![Unload tool 1: what the printer does, and the button to hold](tutorial/unload-start.png)

The printer heats the nozzle, pulls the filament back out of it, and puts the tool back in its dock.
Now pull the filament out of the tool by hand. *Filament still detected* turns into *No filament
detected* when it is out. Tap **Done**.

![Tool 1 is unloaded. Filament still detected](tutorial/unload-pull.png)

**The card shows a filament, but there is none in the tool?** Tap the card, then **Mark as empty**.
This only corrects what the printer believes: nothing moves or heats. When the sensor still sees
filament in the tool, Dockside says so, and **Unload** is the right way.

![Mark tool 4 as empty? The sensor still sees filament in this tool](tutorial/tool-empty.png)

A load that you abort before any filament was fed leaves the tool as it was, so there is nothing to clear. One
that you abort after that leaves a tool that was empty marked as empty, but the filament is still in it: its card
says *Filament in*. To take it out, tap the card, then **Unload**, and select the material.

## Load an empty tool

On **Home**, tap the striped card, then **Load**.

![The window of the empty tool 6, with Load](tutorial/tool-none.png)

**1. Choose the filament.** The row at the top is the material. Below it are the filaments you have.
**Any PLA** is for a filament whose color does not matter.

![Which filament should go in tool 6? The materials, and the spools of PLA](tutorial/load-choose.png)

If you keep your spools in [Filament DB](https://github.com/hyiger/filament-db), these are your
spools from there, each with what is left on it. In the demo, switch it on first: **Settings**, **Filaments**,
**Filament DB**, then **Filament DB spools**.

**Or hold the spool to the reader.** This works if your printer has an NFC reader and the spool has an
OpenPrintTag. Hold it there for about two seconds. Dockside fills in the material, the vendor and the
color, and goes to the next page. When a tag can't be read, or that spool is in another tool, it says
so. A scan alone never moves or heats anything. Sometimes the printer needs a few seconds to look the spool
up. Stay on this page until it's filled in. If you've gone to another tool meanwhile, hold the spool
to the reader again there.

**2. Check, and start.** Is it the right filament? Then **hold** **Load tool 6**.

![Load tool 6 with PLA, Prusament PLA Jungle Green](tutorial/load-scanned.png)

From here on it goes like a filament change, [from step 4](#change-the-filament-of-a-tool): push the
filament in, look at the nozzle, done. A screen that was opened later may not know which spool goes in. It
says so and asks: **Which spool are you loading?** What is chosen there counts.

You can also simply push filament into an empty tool: then
[the printer asks](#when-the-printer-asks-you-something) what it is.

## Change the filament of a tool

On **Home**, tap the tool's card, then **Change**.

**1. Choose the material and the color**, as for an [empty tool](#load-an-empty-tool). **Add filament**
adds a filament of your own.

![Which filament should go in tool 4? The materials, and the colors of PETG](tutorial/change-material.png)

![The colors of PLA](tutorial/change-color.png)

**2. Check, and start.** Dockside shows the old filament and the new one, and what will happen.
If you also put another nozzle in this tool, choose it in the **Nozzle** row. Then **hold**
**Change tool 4**.

![Change tool 4: from PETG Signal Yellow to PLA Teal, with the four steps](tutorial/change-start.png)

**3. Pull the old filament out.** The printer heats the nozzle and pulls the filament back a little.
Then pull it out of the tool by hand, and tap **Continue**. Do not put the new filament in yet.

![Pull the old filament out of tool 4](tutorial/change-pull.png)

**4. Push the new filament in.** Wait until the printer has taken the tool to the waste bin. Then push
the new filament into the tool, until it reaches the gears and stops. Do not force it.
*Filament detected at the inlet* turns green when the printer feels it. Tap **Continue**.

![Push the filament into the tool. Filament detected at the inlet](tutorial/change-push.png)

**5. Look at the nozzle.** The printer heats up and pushes the new filament through. Did filament
come out of the nozzle, in the new color? Tap **Yes**. If not, push the filament in a little further,
and tap **Feed again**.

![Did filament come out of the nozzle?](tutorial/change-check.png)

**6. Done.** The printer puts the tool back in its dock. Tap **Done**. When the position of this
nozzle has not been measured yet, Dockside says so: **Measure offsets** does it, now or later.

![Tool 4 is loaded](tutorial/change-done.png)

**Abort** ends the change, while the printer waits for the filament and when it asks what came out of the nozzle.
(In a print there is no **Abort**: a filament change that has begun is finished, or the print is canceled with
**Cancel print**.)

## Several tools at once

**Hold** a tool's card until it is ticked, then tap the other tools you want. You can also tap
**Select tools** at the top. **All loaded tools** and **All empty tools** choose for you.

![Tools 1 and 5 are chosen; on the left, what can be done with both](tutorial/select.png)

Then tap **Change filament**, **Load**, **Unload** or **Purge**. The printer does one tool after the
other, and asks you at each one, as above. Tap **×** to choose nothing again.

**A different filament for each tool:** with newer printer software the tools are at the top of the page
where you choose the filament. What you tap under **All 3 tools** is for all of them. Tap a tool there,
**T0** for example, to choose for that one; Dockside goes on to the next tool by itself. The overview shows
what goes where. Tap a tool there to give it another filament, then **hold** **Load 3 tools**. In the demo only
tool 6 is empty at first: unload two more tools to try this.

## Heat up before you print

Tap **Preheat** on Home. Choose the material at the top, then the tool, or **Bed only**. The
temperatures are the printer's own for that material. **Hold** the button at the bottom right to
start.

![Preheat: PETG, tool 3, bed 85°, nozzle 230°](tutorial/preheat.png)

**Cool down** on Home switches all heaters off. When nothing happens for 10 minutes, the printer
switches the heaters off by itself.

## Print a file

Tap **Files** in the bar on the left, or **Print a file** on Home. You get the files on the printer
(PrusaSlicer sends them there).

![Files: a card for each file, with its picture, its time and the number of tools](tutorial/files.png)

At the top: **Newest**, **A–Z**, and **History** for the prints of the past. The magnifier finds a
file by a part of its name or of its folder. Under **Newest**, a file in a folder shows which one. The button next to it shows only some files, for example those for one
material. **Tile size** makes the cards bigger or smaller (two fingers apart or together work too).

Tap a file:

![The file cable_clip_4x: ready to print](tutorial/file.png)

On the right, each row is a tool of the file. On the left of the row is what the file asks for, on
the right the tool of the printer that will print it, and how much filament is left on it. *Ready to
print* means that everything fits. **Hold** **Start print**.

**Start later** is [below](#start-a-print-later).

After a print, and the first time you use Dockside with a printer, both buttons are off until you tap **Plate is
clear**. Look at the plate first. Wait until the printer has stopped moving: the button only works then.

When a tool does not have what the file asks for, Dockside says so:

![Tool mismatches: the file wants PETG for tool 0, which has PLA](tutorial/file-mismatch.png)

- **Match tools** looks for tools that have the right material, and uses them in place of the
  file's own:

  ![Filament matches: the file's tool 0 is printed by tool 4, which has PETG](tutorial/file-matched.png)

- Or tap a row to choose the tool yourself (see below).
- **Reset to sliced settings** goes back to the file's own tools.
- **Print anyway** prints with the tools as they are. Only use it when you know the material
  is right.

**Choose the tools yourself, and a backup.** Tap a row to say which tool prints that part:

![Tool 0 in the file: the eight tools, and what happens if T0 runs out](tutorial/file-row.png)

- Tap one of the tools at the top. Tools with another material are dimmed.
- **If T0 runs out** says what happens when that spool ends in the middle of the print. With
  **Prompt me** the print pauses and asks you for a new one. With **Switch to T2** tool 2 goes on by
  itself. Only tools with the same material are offered.
- **Then, if T2 runs out** appears once there is a backup. Choose the next tool there, and so on: they go on
  one after the other, in this order. The line below adds up what is on these spools, and says on which of
  them the print should finish.
- **Change** and **Unload** at the bottom are for the filament that is in the tool now. You come back to
  the file afterwards.

Tap **Done**. The row then names the backups in their order, and what all of these spools have left counts
together:

![Ready to print: tool 0 has 6 g left, then T2 with 365 g](tutorial/file-backup.png)

If a backup gets another filament, or is empty, before the print starts, the row says so. The order then ends
before that tool until you choose another one.

These choices are for this one print.

## Start a print later

Open the file, choose its tools as above, then tap **Start later** and how long to wait:

![Start later: 5 minutes to 12 hours, or Set time](tutorial/later.png)

**Set time** is for a time of day, within the next 24 hours. A time that has passed today is
tomorrow's; the dialog says which day it is.

![Start at a set time: 11:25, today, in 1 h 1 min](tutorial/later-time.png)

- Clear the plate **before** you schedule a print: nobody asks when its time comes. If another print ran
  in the meantime, the printer waits until you say that the plate is clear.
- The print uses the tools you chose for it, and the dialog lists them if they aren't the file's own.
- Home says when the print starts, and has a button to cancel it. Tap the name of the print there to
  see its tools.
- If you change the filament in one of its tools after that, Home says so. Put it right, or Dockside
  cancels the print shortly before its time.
- Restarting Klipper or the Raspberry Pi cancels it. Dockside says so before you restart.

## While it prints

![Printing: 42 %, the time left, the temperatures, and the tools](tutorial/print.png)

- The big number is how far it is. Next to it are the time left, when it will be done (with the day, if that
  isn't today), and the layer. Tap them to see how long the print has run and how the time left is estimated.
- **Pause** stops the print for a while; **hold** **Resume** to go on. If another tool is in the head by then, **hold**
  **Pick up T1** first: a print goes on only with the tool that it was paused with. You can tap the nozzle and set
  another temperature in the pause. The page that opens says whether **Resume** keeps it. After about ten minutes the
  printer turns the nozzle off, and **Resume** then goes back to the temperature from before the pause: set the new one
  after you resume.
- **Change filament on T1** changes the filament of the tool that prints now, in the middle of the
  print. The steps are those of a [filament change](#change-the-filament-of-a-tool).
- **Adjust** changes the speed, the flow and the part cooling of this print:

  ![Adjust this print: speed, flow, cooling and nozzle height](tutorial/print-adjust.png)

  With newer printer software there is **Nozzle height**, too, for a first layer that sticks badly or is
  pressed too flat. **Lower** brings the nozzle closer to the plate, **Higher** farther away, in steps of
  0.01 or 0.05 mm. Change it a little, look at the next lines, then change it again. Below −0.15 mm the button
  says **Hold to lower**, as the nozzle could scrape the plate. It is for this print only: the next one starts at 0.

  Drag anywhere on a bar. The small button on the right sets it back to 100 %. The next print you start here is
  at 100 % again. While a print is paused, only the cooling can be changed.
- **4 objects** shows the objects on the bed. If one of them has come loose, tap it, and **hold**
  **Skip this object**. The other objects go on printing:

  ![The objects on the bed; object 2 is chosen](tutorial/print-object.png)

- **Cancel print** asks first. You cannot go on with a print after you cancel it:

  ![Cancel this print? Keep printing or Cancel print](tutorial/print-cancel.png)

**While the printer heats up**, **Cancel print** ends that within about a second. A **Pause** may have to wait until
it is hot, and a movement is always finished first. With printer software from before December 27, 2026, both wait
for the heating, too. As long as one waits, Dockside says so at the top. Only [STOP](#stop) works at once.

## When filament stops coming

**The spool is empty.** If you chose a [backup](#print-a-file) for that tool, the backup goes on by
itself. While it waits, its card says **Backup** and the tool that it is for. Tap the card to see whether
it can take over. The card of the tool that is printing lists all that go on after it. **Check T2** there means
that the printer would switch to that tool, but it holds another material or nothing. **T2 can't take over** means that
the print would pause instead. Put that right before the filament runs out.
The top of the page says it, too: **Check backup T2** if the printer may still switch to it, or **Backup T2
can't take over** if the print would pause instead. Tap it to see the whole order.

If the filament of that tool is out of its inlet, push it back in. If it holds another material, it can't be
changed while the print runs. Change the filament of the tool that is printing before it runs out, with
**Change filament on T0**.

Without a backup the print pauses, and Dockside leads you through putting new filament in:

![Filament change, tool 1: pull the old filament out, then push the new one in](tutorial/pause-change.png)

Tap **Which spool are you loading?** if it is another spool than before, or hold it to the reader.
A screen that was opened after the old filament came out can't tell the new one from the old one. It says
**There’s filament at the inlet. Make sure it’s the new one.**

No spool to go on with? **Cancel print** ends the print. It asks first, as on the page of the print.

**The spool is tangled.** The check for this one and the check for the next one are off until
[you switch them on](#switch-on-the-checks-for-the-filament). With them on, the printer feels that the extruder pulls and
nothing follows. It pauses before the filament breaks:

![Tool 1's filament is stuck. The print is paused](tutorial/pause-stuck.png)

Free the filament, and check that the spool turns easily. Then tap **Close**, and **hold** **Resume**. Until then the page of
the print says why it waits, on every screen.

**A tool feeds nothing.** Its extruder turned, but there was no filament to pull: it broke, was worn away
at the gears, or was never pushed in far enough.

![Tool 1 isn't feeding. Close or Load again](tutorial/pause-empty.png)

**Hold** **Load again**: the printer takes the filament out and asks for it again, as above. Cut off a worn
end first. **Close** leaves the print paused, for example to look at the tool. **Change filament** on the page of the
print is the same as **Load again**.

**A change stops in the middle.** If the printer reports an error during a filament change, check what it says
and look at the printer. Then **hold** **Continue change**, there or on the page of the print: it goes on where it
stopped. If the nozzle came off the head, put it back into its dock first, then hold **Pick up T1 from its dock**.

Your printer needs a version of its software from December 25, 2026, or later for the last three.

### Switch on the checks for the filament

After the installation of the printer's software, the checks for a tangled spool and for a tool that feeds nothing are
**both off**, as they have only been used with a few filaments. Until you switch them on, the printer doesn't pause for
either: it goes on printing in the air. The demo has both on.

Open `printer.cfg` in Mainsail (**Machine**), and add this below the lines that begin with `[include`:

    [indx_stuck_filament]
    enable: True

Then save it and restart Klipper, while nothing prints. The
[page on filaments](https://github.com/hyiger/coreone-indx-klipper/blob/main/coreone/docs/FILAMENTS.md#switch-these-two-checks-on)
of the printer's software says more.

## When the fan on the printhead stops

![The heat break fan isn't turning. Close](tutorial/pause-fan.png)

This fan keeps the filament above the nozzle hard. Without it the filament goes soft there and clogs the
nozzle, so the printer pauses the print and switches the nozzle heater off. Look for something caught in the fan,
then check its cable. The nozzle can still be hot. When it's fixed, tap **Close**, then **hold** **Resume**. Dockside asks
whether the fan is fixed: tap **It's fixed, resume**, and the nozzle heats up first. Until the fan has
turned again, the print isn't paused for it a second time, so be sure that it turns. Dockside asks the same before **Load again** and before it picks up a tool
in the pause. A filament change heats the nozzle as well, so fix the fan before that too.

While nothing prints, the nozzle heater goes off as well, and Dockside says why. The line **The heat break fan
stopped turning** stays until the fan turns again. This also needs the version from December 25, 2026, or later.

## When the print is done

![Finished, 100 %. Remove the print from the plate](tutorial/plate.png)

Take the print off the plate. Most prints come off more easily once the plate has cooled. Then tap
**Plate is clear**. Dockside asks again before the next print if you did not.

**Print again** prints the same file once more.

## When the printer asks you something

Sometimes the printer needs you, during a print too. The question comes up on the display, in a
browser, on the printer's own screen and in Mainsail at the same time. Answer it on whichever you
like. If somebody closes it in Mainsail without an answer, Dockside asks again after a few seconds.

The waste bin is full:

![The waste bin is full. The print is paused: Later, Go on anyway, Extended bin or Emptied](tutorial/ask-bin.png)

A print pauses for it, and the nozzle heater goes off. Empty the bin and put it back. The nozzle and the bed can
still be hot. Take your hands out, then **hold** **Emptied**: the nozzle heats up, the printhead moves, and the print
goes on.

- **Go on anyway**, held too, goes on without emptying it. This print won't pause for the full bin again.
- **Extended bin**, held too, is for a printer with the larger bin. The printer remembers it, and goes on. The button
  is only there until the printer knows which bin it has.
- **Later** closes the question. The print stays paused, and **Resume** brings the question back.

Your printer needs a version of its software from December 27, 2026, or later for this pause. You can switch it off
in [Care](#care-cleaning-and-calibration). With it off, or with an older version, the print goes on while the bin is
full, and the printhead with it: pause the print before you reach in. A tap on **Emptied** is enough
there, and also when nothing prints.

You pushed filament into an empty tool:

![Filament in tool 6: load it as PLA, PETG, ASA, PC or TPU](tutorial/ask-load.png)

Tap its material, then pick its vendor and color as you would for **Load**. Nothing moves until you
hold **Load tool**. **Another material** shows all materials. **Not now** leaves it as it is. If you were
already choosing a load for that tool on the screen, this question does not come up: your load answers
it. If you do not want this question, switch off **Offer to load new filament** in [Settings](#settings).

If your printer has an NFC reader, hold the spool to it instead of tapping. The question then says which
spool it is:

![PLA in tool 6: Prusament PLA Jungle Green, 238 g left. Load is held](tutorial/ask-scanned.png)

**Hold** **Load** if that is right.

## When something goes wrong

Dockside says what happened, what the printer did, and what you can do:

![Tool 1 fell off the head. The print is paused](tutorial/problem.png)

Here a tool fell off the printhead in a print. The print is paused and the heater is off. Do what
the window says, then tap the button on the right. **Later** closes the window: the button at the
bottom left of Home (here *Recover nozzle*) brings it back. **Readings** shows the printer's
temperatures and sensors.

**A tool change failed.** The printer could not put a nozzle in its dock or pick one up, and trying again by itself
didn't help. The print is paused:

![Tool 1 wasn't parked, and its heater is on: Cancel print, Later, Turn off nozzle heater or Try again](tutorial/change-failed.png)

1. Keep your hands out of the printer until the window says what to do. The printhead may still move before that.
2. Don't touch the nozzle or the printhead while the nozzle heater is on. Tap **Turn off nozzle heater**. The nozzle
   is still hot for a while after that.
3. Look at the dock that the window names. **Tool 1 wasn't parked**: dock 1 has to be empty and clean. If the nozzle
   is loose or fell off, put it in dock 1. **Tool 1 wasn't picked up**: the nozzle has to sit straight in dock 1, all
   the way down, with nothing in its way.
4. Take your hands out, then **hold** **Try again**. The printer homes X and Y, repeats the tool change and goes on
   with the print. It heats the nozzle again for that. If the change fails again, the window comes back.

If the printer doesn't know where the printhead is, it switches the X and Y motors off. The window then asks you to
pull the printhead straight out of the dock and to push it to the middle of the bed. Do that only when the window
says so, with the nozzle heater off. The button is called **Printhead is out** then. **Hold** it, with your hands out.

**Later** closes the window. The print stays paused, and **Finish tool change**, in place of **Resume**, brings the
window back.

Your printer needs a version of its software from December 27, 2026, or later for this. An older one cancels the
print when a tool change fails.

**Chamber too hot**, or **Chamber temperature lost.** The printer has turned the heaters off and canceled the print. Until the
chamber has cooled down, or its temperature can be read again, it turns every heater off at once. So **Preheat**, **Start print**
and everything else that heats is gray, and says why. Let the chamber cool down. If the message says to check that the chamber
sensor is plugged in, the chamber shows "--": look at its plug with the printer switched off.

**No connection to the printer?** Dockside says so, and goes on by itself when it is back. A load that you were in the
middle of goes on where it was, with the spool you chose. When Klipper has not started after a minute, there are
buttons to restart it or the Raspberry Pi. **Hold** one of them.

## STOP

**STOP** stops the printer at once: all heaters and all motors go off. Use it when something is
about to break, or someone could get hurt.

So that it does not happen by accident, tap **STOP** and then, within 4 seconds, **AGAIN**:

![Tap again within 4 seconds to shut off the heaters and motors](tutorial/stop.png)

![Emergency stop. Heaters and motors are off](tutorial/stop-done.png)

A print that was running has ended, and cannot be continued. **The nozzle and the bed may still be
hot**: only the heating is off. Look at the printer and take away whatever was in the way. Then **hold**
**Restart firmware**. The printer is ready again a few seconds later.

If the page says **Klipper couldn't start** instead, nothing was in the way: it says what is missing or
wrong, such as a board that is not connected. Put that right first, then **hold** **Restart firmware**.

## Moving the head, the extruder, fans and light

Tap **Control** in the bar on the left.

![Control: the bed, the arrows, and Home](tutorial/control.png)

After the printer was switched on, it does not know where its head is. **Hold** **Home** first: the
head and the bed go to their start position. The bed rises to the nozzle for that, so Dockside asks first
whether the plate is clear, unless you have said so since the last print. After a start of the printer, and
the first time you use Dockside with it, it always asks. Then:

- The arrows move the head; the buttons in the middle move the bed up and down. **1**, **10** and
  **50** are how many millimeters each tap moves.
- **Hold** a place on the drawing of the bed to send the head there.
- **Motors off** lets you move the head by hand. After that, the printer must home again.

**Extruder** at the top feeds filament by hand, with the tool that is in the head:

![Extruder: the nozzle's temperature, the lengths, Retract and Extrude](tutorial/control-feed.png)

1. **Hold** **Heat to**. Until the nozzle is hot enough, the page says why it can't feed yet.
2. Choose a length, then tap **Retract** or **Extrude**. With newer printer software there are lengths over 10 mm,
   too. They only pull back, and you hold **Retract** for them.

To get a leftover piece out of a tool that is recorded as empty, choose the material that is in it first, then
heat, and retract 60 mm. If the head has no tool, the page offers to pick one up.

**Fans and light** at the top has the fans, the air filter and the chamber light:

![Fans and light: part cooling, chamber fans, air filter, chamber light](tutorial/control-air.png)

When the chamber is too hot, the printer holds the chamber fans and the air filter at full speed. Their bars are gray then, and
the page says until when. Afterwards they have the speed from before.

## Care: cleaning and calibration

Tap **Care** in the bar on the left. **Maintenance** has the things to keep the printer going:

![Care, Maintenance: cold pull, clean the nozzle, stuck nozzle, waste bin, tool changer, readings](tutorial/care.png)

- **Cold pull:** cleans a clogged nozzle. See [below](#cold-pull-clean-a-clogged-nozzle).
- **Clean the nozzle:** pushes some filament through, lets the nozzle cool until the filament is
  soft, and wipes it along the brush. **Purge** on a tool's page only brushes it briefly.
- **Stuck nozzle:** when a nozzle does not let go of the printhead.
- **Waste bin:** how full it is. Tap it after you have emptied the bin, then **Bin emptied**, so that it counts from
  zero again. The switch **Pause a print when the bin is full** is there, too. With it off, the printer only says that
  the bin is full, and goes on printing. The switch needs printer software from December 27, 2026, or later.
- **Tool changer:** how many tool changes there were, and how often a nozzle fell off. If Home says **The
  printhead stopped on a heat fault**, a tap on it opens this, too: it names the fault and says what to do.
- **Readings:** all sensors, fans and temperatures, live. **Temperatures** at the top shows how the
  nozzle, the bed and the chamber went over the last ten minutes.

**Calibration** has the measurements of the printer, in nine steps:

![Care, Calibration: nine steps, each with what was measured](tutorial/calibration.png)

Each card says what was measured, or what is missing. Tap one to measure it again. After a
measurement Dockside asks you to save it. Saving restarts the printer's software, which takes a few
seconds.

**Docks** are measured with the silver screw on each dock tight. When the last one is measured and nothing moves, loosen
each of these screws exactly one turn, then tap **All loosened**. A tight dock can't give way when a tool comes or goes, so
until then Dockside picks up no tool, parks none and starts no print. For that long Home says **The dock screws are still
tight**, and **Check dock screws** there leads to **All loosened**, too. The printer itself doesn't know of screws that were
tightened for this, so don't start a print in Mainsail either.

**Self-test** checks the printer without moving anything. **Repeat setup** runs everything again,
as on a new printer.

## Cold pull: clean a clogged nozzle

A cold pull takes the dirt out of a nozzle: light-colored PLA is pushed in hot, cools down, and is
pulled out in one piece with the dirt in it. It takes about 15 minutes, and you stay at the printer.
Have some light-colored PLA ready.

**1. Take the filament out of the tool first:** on **Home**, tap the tool's card, then
[**Unload**](#take-filament-out-of-a-tool).

**2.** Tap **Care**, then **Cold pull**, then the tool:

![Select a tool for the cold pull](tutorial/cold-pick.png)

**3.** Follow the steps on the left. Dockside says what to do at each one, and waits until you tap
**Continue**. First take the PTFE tube off the tool, because you push the PLA in from above by hand:

![Cold pull, step 2 of 9: remove the PTFE tube](tutorial/cold-tube.png)

**4.** The printer pushes the PLA through, then lets the nozzle cool. That is the long part. At
*Ready to pull* keep your hands away: the motor pulls the plug out fast.

![Cold pull, step 7 of 9: ready to pull](tutorial/cold-pull.png)

**5.** Take the PLA out and look at its tip. Dark bits in it are what clogged the nozzle. Do it again until
the tip comes out clean. Then put the PTFE tube back on.

![Cold pull, step 9 of 9: inspect the tip](tutorial/cold-done.png)

Until a cold pull has ended, the printer refuses to print or to load filament. If its question was
closed somewhere else, for example in Mainsail, open **Care**, **Cold pull** again and end it there.

## Setting up a new printer

A printer that has never been calibrated offers its setup by itself:

![Set up this printer: a self-test first, then the calibration](tutorial/setup-offer.png)

Before you tap **Start**: every nozzle must be in its dock, the printhead empty and the bed clear.
Stay at the printer the whole time, with the reset button within reach.

First the self-test, in which nothing moves:

![Self-test: no problems found](tutorial/setup-selftest.png)

Tap **Continue**. Then the calibration goes through its nine steps. Each step says what it will do
and what you must check first. **Start** does it, **Skip** leaves it for later, **Stop** ends the
setup (it can go on later from Care):

![1 of 9: Homing](tutorial/setup-step.png)

The whole setup takes about an hour and a half with 8 tools. The
[install guide](https://github.com/hyiger/coreone-indx-klipper/blob/main/coreone/docs/INSTALL.md#5-set-it-up)
says what each step does and how long it takes.

## Settings

![Settings: brightness, sleep, clock, and the printer's name and address](tutorial/settings.png)

- **Brightness**, and **Sleep after**: when nobody has touched the display for that long, it goes
  dark. Any touch or key wakes it, and does nothing else. A question or a problem of the printer wakes it too. **Sleep now** makes
  it dark at once.
- **A problem that lets the print go on,** such as a print fan that stopped or a chamber that is too warm, wakes the
  display once. When it is dark again, the warning stands on it for as long as the problem lasts, also with **Screen off**.
- **During a print:** the display shows how far the print is, goes dark, or stays as it is. For a print
  that a computer sends it shows only that there is one, as the printer doesn't know how far it is.
- **Clock:** 24 hours, or AM and PM.
- **Offer to load new filament:** the question when filament is pushed into an empty tool.
- **Beep when the printer needs you:** only there if the printer can do it. When you switch it on, it beeps,
  so you know what to listen for.
- **Filaments:** filaments of your own, with their names and colors.
- **About and messages:** about Dockside, and what the printer said lately.
- On the right is the printer's name and its address in the network, for Mainsail on a computer.
- **Restart Klipper**, **Restart Pi** and **Shut down Pi**. Shut the Raspberry Pi down before you
  switch the printer off at the switch. While the printer works, the question says so: wait until it's done.

---

### Making these pictures again

The pictures are made from the simulated printer by `docs/tutorial/shots.mjs`, which presses the
screen as the tests do. It is the printer of the demo above: the script reads its address from this
page. After a change to a page, start the server (`node serve.mjs`), then:

    node --experimental-websocket docs/tutorial/shots.mjs

With a name, only that part is made again, for example `... shots.mjs print`. When a page no longer
looks as the script expects, it says which words it did not find.
