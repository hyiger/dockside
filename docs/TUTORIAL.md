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
- **To practice without a printer:** [the Dockside demo](https://hyiger.github.io/dockside/app/).
  The printer behind it is simulated, so nothing can break. Everything on this page can be tried
  there.

The pictures on this page are of that simulated printer. Your printer has other filaments, and maybe
fewer tools. Dockside is still a prototype; the [README](../README.md) says what has been tried on
a real printer.

## Contents

- [How to touch it](#how-to-touch-it)
- [Home](#home)
- [Change the filament of a tool](#change-the-filament-of-a-tool)
- [Several tools at once](#several-tools-at-once)
- [Heat up before you print](#heat-up-before-you-print)
- [Print a file](#print-a-file)
- [While it prints](#while-it-prints)
- [When the print is done](#when-the-print-is-done)
- [When the printer asks you something](#when-the-printer-asks-you-something)
- [When something goes wrong](#when-something-goes-wrong)
- [STOP](#stop)
- [Moving the head, fans and light](#moving-the-head-fans-and-light)
- [Care: cleaning and calibration](#care-cleaning-and-calibration)
- [Setting up a new printer](#setting-up-a-new-printer)
- [Settings](#settings)

## How to touch it

- **Tap** a button to open something or to choose.
- **Hold** a button that says *Hold* or *Hold to start*. Keep your finger on it for a moment, until
  it starts. These buttons make the printer move or heat, so a brush of the finger does nothing.
  With a mouse, hold the button down.
- **Close** a window with the **×** at its top right, or by pulling it down. The **<** at the top
  left goes back one page.
- **STOP** is always at the bottom left. See [STOP](#stop).

The bar on the left goes to the five pages: **Home**, **Files**, **Control**, **Care** and
**Settings**. While the printer prints, Home is called **Print**.

## Home

![Home: temperatures on the left, a card for each tool on the right](tutorial/home.png)

- **At the top:** what the printer is doing (*Ready*) and which tool is in the printhead. On the
  right: the light bulb switches the chamber light on and off, then the clock. A printer with a
  camera also has a camera button there.
- **On the left:** the temperatures of the nozzle, the bed and the chamber. **Preheat** and
  **Cool down** are below them, and **Print a file**.
- **On the right:** one card for each tool. Each card shows the tool's number, the material, the
  color and the nozzle.
  - **Active** marks the tool that is in the printhead now.
  - A **striped** card is an empty tool: tap it to load filament.
  - **Check offsets** in orange: the position of that nozzle has not been measured yet. Measure it
    before a print with several tools (see [Care](#care-cleaning-and-calibration)).

Tap a tool's card to see that tool:

![The window of tool 4](tutorial/tool.png)

- **Change:** take the filament out and put another one in.
- **Unload:** take the filament out and leave the tool empty.
- **Purge:** push some filament through the nozzle into the waste bin.
- **Pick up tool** (hold): the printhead takes this tool from its dock.
- **Mark as empty:** for a tool that has a filament assigned but none in it. This only clears the
  assignment: nothing moves or heats. To take loaded filament out, use **Unload**. A load that you
  abort clears the tool by itself.
- Tap **Nozzle** to tell the printer that another nozzle is in this tool. Tap **Offsets** to see or
  measure the position of the nozzle.

## Change the filament of a tool

Tap the tool's card, then **Change**. An empty tool goes straight to the same steps: tap its card.

**1. Choose the material and the color.** The row at the top is the material. Below it are the
colors you have. **Any PLA** is for a filament whose color does not matter. **Add filament** adds a
filament of your own.

![Which filament should go in tool 4? The materials, and the colors of PETG](tutorial/change-material.png)

![The colors of PLA](tutorial/change-colour.png)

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

**Abort** stops the change at any step.

## Several tools at once

**Hold** a tool's card until it is ticked, then tap the other tools you want. You can also tap
**Select tools** at the top. **All loaded tools** and **All empty tools** choose for you.

![Tools 1 and 5 are chosen; on the left, what can be done with both](tutorial/select.png)

Then tap **Change filament**, **Load**, **Unload** or **Purge**. The printer does one tool after the
other, and asks you at each one, as above. Tap **×** to choose nothing again.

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

**Start later** starts the print after 5 minutes to 12 hours, or at a time you choose with
**Set time**, within the next 24 hours. A time that has passed today is tomorrow's, and the dialog says
which day it is. The print uses the tools you chose for it, and the dialog lists them if they aren't the
file's own. Home then says when the print starts, and has a button to cancel it. Tap the name of the print
there to see its tools. If you change the filament in one of them after that, Home says so. Put it right,
or Dockside cancels the print shortly before its time.

After a print, both buttons are off until you tap **Plate is clear**. Wait until the printer has
stopped moving: the button only works then.

When a tool does not have what the file asks for, Dockside says so:

![Tool mismatches: the file wants PETG for tool 0, which has PLA](tutorial/file-mismatch.png)

- **Match tools** looks for tools that have the right material, and uses them in place of the
  file's own:

  ![Filament matches: the file's tool 0 is printed by tool 4, which has PETG](tutorial/file-matched.png)

- Or tap a row to choose the tool yourself. From there you can also change or load the filament of a
  tool, without leaving the file.
- **Reset to sliced settings** goes back to the file's own tools.
- **Print anyway** prints with the tools as they are. Only use it when you know the material
  is right.

## While it prints

![Printing: 42 %, the time left, the temperatures, and the tools](tutorial/print.png)

- The big number is how far it is. Next to it are the time left, when it will be done, and the layer.
- **Pause** stops the print for a while; **Resume** goes on.
- **Change filament on T1** changes the filament of the tool that prints now, in the middle of the
  print. The steps are those of a [filament change](#change-the-filament-of-a-tool).
- **Adjust** changes the speed, the flow and the part cooling of this print:

  ![Adjust this print: speed, flow and cooling](tutorial/print-adjust.png)

  Drag anywhere on a bar. The small button on the right sets it back to 100 %.
- **4 objects** shows the objects on the bed. If one of them has come loose, tap it, and **hold**
  **Skip this object**. The other objects go on printing:

  ![The objects on the bed; object 2 is chosen](tutorial/print-object.png)

- **Cancel print** asks first. You cannot go on with a print after you cancel it:

  ![Cancel this print? Keep printing or Cancel print](tutorial/print-cancel.png)

When a tool runs out of filament, the print pauses, and Dockside leads you through putting new
filament in. On the page of a file you can also name a second tool for a row (tap the row): when the
first one runs out, the second goes on by itself. While it waits, its card says **Backup** and the tool
that it is for. Tap the card to see whether it can take over.

## When the print is done

![Finished, 100 %. Remove the print from the plate](tutorial/plate.png)

Take the print off the plate. Most prints come off more easily once the plate has cooled. Then tap
**Plate is clear**. Dockside asks again before the next print if you did not.

**Print again** prints the same file once more.

## When the printer asks you something

Sometimes the printer needs you, during a print too. The question comes up on the display, in a
browser, on the printer's own screen and in Mainsail at the same time. Answer it on whichever you
like.

The waste bin is full:

![The waste bin is full. Later or Emptied](tutorial/ask-bin.png)

Empty the waste bin, then tap **Emptied**. A print that is running goes on.

You pushed filament into an empty tool:

![Filament in tool 6: load it as PLA, PETG, ASA, PC or TPU](tutorial/ask-load.png)

Tap its material, then pick its vendor and color as you would for **Load**. Nothing moves until you
hold **Load tool**. **Another material** shows all materials. **Not now** leaves it as it is. If you were
already choosing a load for that tool on the screen, this question does not come up: your load answers
it. If you do not want this question, switch off **Offer to load new filament** in [Settings](#settings).

If your printer has an NFC reader and your spool has an OpenPrintTag, hold the spool to the reader instead of
tapping. Dockside fills in the material, vendor and color, here and wherever you choose a filament. Check them,
then hold **Load**.

## When something goes wrong

Dockside says what happened, what the printer did, and what you can do:

![Tool 1 fell off the head. The print is paused](tutorial/problem.png)

Here a tool fell off the printhead in a print. The print is paused and the heater is off. Do what
the window says, then tap the button on the right. **Later** closes the window: the button at the
bottom left of Home (here *Recover nozzle*) brings it back. **Readings** shows the printer's
temperatures and sensors.

## STOP

**STOP** stops the printer at once: all heaters and all motors go off. Use it when something is
about to break, or someone could get hurt.

So that it does not happen by accident, tap **STOP** and then, within 4 seconds, **AGAIN**:

![Tap again within 4 seconds to shut off the heaters and motors](tutorial/stop.png)

![Emergency stop. Heaters and motors are off](tutorial/stop-done.png)

A print that was running has ended, and cannot be continued. Look at the printer and take away
whatever was in the way. Then **hold** **Restart firmware**. The printer is ready again a few seconds
later.

## Moving the head, fans and light

Tap **Control** in the bar on the left.

![Control: the bed, the arrows, and Home](tutorial/control.png)

After the printer was switched on, it does not know where its head is. **Hold** **Home** first: the
head and the bed go to their start position. Then:

- The arrows move the head; the buttons in the middle move the bed up and down. **1**, **10** and
  **50** are how many millimeters each tap moves.
- **Hold** a place on the drawing of the bed to send the head there.
- **Motors off** lets you move the head by hand. After that, the printer must home again.

**Fans and light** at the top has the fans, the air filter and the chamber light:

![Fans and light: part cooling, chamber fans, air filter, chamber light](tutorial/control-air.png)

## Care: cleaning and calibration

Tap **Care** in the bar on the left. **Maintenance** has the things to keep the printer going:

![Care, Maintenance: cold pull, clean the nozzle, stuck nozzle, waste bin, tool changer, readings](tutorial/care.png)

- **Cold pull:** cleans a clogged nozzle. Dockside leads you through it. If its question was closed in another interface, end the cold pull here: until then the printer refuses to print or to load filament.
- **Clean the nozzle:** pushes some filament through, lets the nozzle cool until the filament is
  soft, and wipes it along the brush. **Purge** on a tool's page only brushes it briefly.
- **Stuck nozzle:** when a nozzle does not let go of the printhead.
- **Waste bin:** how full it is. Tap it after you have emptied the bin, so that it counts from zero
  again.
- **Tool changer:** how many tool changes there were, and how often a nozzle fell off.
- **Readings:** all sensors, fans and temperatures, live. **Temperatures** at the top shows how the
  nozzle, the bed and the chamber went over the last ten minutes.

**Calibration** has the measurements of the printer, in nine steps:

![Care, Calibration: nine steps, each with what was measured](tutorial/calibration.png)

Each card says what was measured, or what is missing. Tap one to measure it again. After a
measurement Dockside asks you to save it. Saving restarts the printer's software, which takes a few
seconds.
**Self-test** checks the printer without moving anything. **Repeat setup** runs everything again,
as on a new printer.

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
  dark. Tap it to wake it. A question or a problem of the printer wakes it too. **Sleep now** makes
  it dark at once.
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
  switch the printer off at the switch.

---

### Making these pictures again

The pictures are made from the simulated printer by `docs/tutorial/shots.mjs`, which presses the
screen as the tests do. After a change to a page, start the server (`node serve.mjs`), then:

    node --experimental-websocket docs/tutorial/shots.mjs

With a name, only that part is made again, for example `... shots.mjs print`. When a page no longer
looks as the script expects, it says which words it did not find.
