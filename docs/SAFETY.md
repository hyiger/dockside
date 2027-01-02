# What keeps hands, tools and prints safe

Rules that hold on every page of Dockside, and how each of them is tested. A rule is a function in
[`app/rules.js`](../app/rules.js): it takes facts, asks nobody, and says what is allowed or why not. No page
decides any of this for itself. What is not known never counts as good.

They hold only for a Dockside that has them: this page is about the version it comes with. The copy on a printer is the one
that its Klipper port names, and can be older ([README.md](../README.md)). It then lacks what came later, and only
the printer's own checks are left. **About** in Settings says which version a page is.

A number alone is an issue of this repository up to #410, and from #414 on a pull request of the Klipper port. In the tables
of [the benchmark](#the-benchmark), where they have no `#`, all are issues of this repository.

All of this is tested against the simulated printer. On a real one, only the printer's own part of the first
rule has been tried (#415 below: once, at one dock, on 2026-12-25, without Dockside). Dockside's pages for a
hand at a dock have not. What it has done on a real printer is in [README.md](../README.md#tell-me-what-you-think).

## Hands in the printer

**May somebody push the printhead into dock *n*, and may that be measured?** (`handStep`) The page asks for
as long as it is open, and once more after its last question to the printer. Any other answer than *yes* takes
the instruction, the arrow in the picture and the button away. While it is open the printer is asked twice a second,
as a connection that has gone silent looks the same as a printer that stands still. The same goes for a head that has
to be pulled out of a dock, for the printer's own setup, and for a nozzle that came off. The setup's **It's in the middle**
can be tapped also while Klipper doesn't say whether a motor is on: where the head is, somebody can see.

| What is so | What the page says | Measure dock |
| --- | --- | --- |
| The printer waits for dock *n*, nothing moves, X and Y motors are off | Push the printhead into dock *n* | can be held |
| An X or a Y motor is on | Don't push the printhead | off |
| Klipper doesn't say whether a motor is on | Don't push the printhead yet | off |
| The tool changer or any command is at work | The printer is moving. Keep your hands out | off |
| A print runs | Print in progress. Keep your hands out | off |
| Nobody knows whether a print runs | Checking dock *n*. Keep your hands out | off |
| The printer waits for another dock, or for none | that dock's page, or the way out | off |
| The printer hasn't answered for 1.5 seconds | Waiting for the printer to say that it's standing still. Keep your hands out | off |
| The head is measured to move (`motion_report.live_velocity`), whatever the printer says of its commands, or that can't be read | The printer is moving. Keep your hands out | off |
| No contact with the printer | the connection page | off |

**Whose hand is it?** (`whoseHand`) The printer can't tell its screens apart, and every screen that controls it shows a dock
that waits. So the screen that begins a dock notes that in the record of all screens (`hand`: the dock, and a name that the
page has until it is closed). When that can't be kept, nothing is begun. Only that screen asks for the push and can
measure. The table above holds as well, and STOP and **Cancel calibration** stay on every screen: nothing moves after them.

| What is so | What the page says | Measure dock |
| --- | --- | --- |
| This screen began the dock, or took it over at least 5 seconds ago | as in the table above | as in the table above |
| Another screen or a console began it, or this page was loaded anew since | Dock *n* is being calibrated at another screen. Keep your hands out | off. **Take over**, held, moves nothing |
| Another screen has taken it over | Another screen has taken over dock *n*. Keep your hands out | off, **Take over** |
| It was taken over here less than 5 seconds ago | Taking over dock *n*. Keep your hands out | off |
| The record wasn't read within the last 1.5 seconds | Checking whether another screen is calibrating this dock. Keep your hands out | off |

The record is read twice a second while such a page is open. An answer counts for 1.5 seconds, so whoever had the dock stops
asking for the hand within that time, also when its connection is silent. The new screen waits longer than that before it
asks for a hand or moves the head (`HANDOVER`), and a clock that is set in that time makes this neither shorter nor longer. When the printer doesn't keep a take-over, nothing changes. A screen that waited at a dock which another
one measured says so, and asks for nothing at the docks, as the first screen can go on with the next one at any moment. The
printer tells in a line that it has measured a dock, and apart from that in its status that it waits for that dock no more. If the
line comes last, such a screen says to keep the hands out until then, for at most 5 seconds (`LINE`). A page
that lost only its connection goes on, also when that happened while the head was on its way to the dock. What the printer
hadn't confirmed by then has to be read first (**OK**, see "When a command arrives late").

The dock questions of the printer's own setup follow the same rule, for all docks of that step: **Measure** and **It's in the
middle** move the head and are for the screen that started the docks, **Skip dock** and **Stop** are for all. The rule isn't used for *It's in the middle* on
Dockside's own page and after a setup that was stopped, as nothing moves then. Nor for *Try again* and *Printhead is out*
after a tool change that failed: the printer asks that by itself, so no screen has begun it, and whoever is at the
printer can use any of them. What can't be ruled out from here: a command of the first screen that is on its way
for more than 5 seconds, and a screen with an older Dockside. Only the printer could refuse those.

**May a hand go in for a tool change of a print that failed?** (`changeStep`)
The print is paused for it (#473), so that is no reason here. It goes by the status and by the last answer, and both
have to say it. What the printer noted when it asked (`change_due.motors_off`) says how the motors were then, and not
how they are. The printer is asked about twice a second, and the next question doesn't wait for the answer, so with a slow
connection the page doesn't come and go. All of it is asked once more right before **Printhead is out** or **Try again**
goes out. **Turn motors off** goes out once, however often it is tapped: the printer takes a second `INDX_DOCK_ASIDE`,
which finds the motors off, as the word that the head is out.

| What is so | What the page says | Its button |
| --- | --- | --- |
| It is about that question, nothing works, the head stands still, the nozzle heater is off, and where the head has to be pushed the X and Y motors are too | what to do by hand | **Printhead is out** or **Try again**, held |
| The answer is older than 1.5 seconds, or doesn't say whether the head moves | Keep your hands out | off |
| Another question by now, a command that runs, no word on whether one does, or a head that is measured to move | Keep your hands out | off |
| The nozzle heater is on, or can't be read | Don't touch the nozzle or the printhead. No word of pushing the head | **Turn off nozzle heater**. *Try again*, where nobody has to push the head, stays and warns |
| The head has to be pushed, and a motor is on | Don't push the printhead | **Turn motors off**. It moves and heats nothing, and the page asks anew after it |
| The head has to be pushed, and the motors can't be read | Don't push the printhead | off |
| No contact with the printer | the connection page | off |

What the printer refuses can end with what to do at the head by hand, such as *Push it straight out of the dock*, and
stays on the page until somebody reads it. That sentence is shown only while the printer waits for a hand at a dock,
nothing prints, the head stands still, and the motors and the heater are off. Otherwise only what went wrong is shown
(`messageOf`).

**What has to be done by hand before the head moves, or a print starts or is scheduled?** (`byHandFirst`)
Home, tool changes, calibrations, loads, *Start print*, *Start later*, *Plate is clear* and every answer to a
question of the printer after which it moves all ask this. Only the ways out (*Stop*, *Abort*) and the answers
within a print don't.

| What is so | What is shown | Way out |
| --- | --- | --- |
| The printer waits for a hand at a dock | Dock *n* is being calibrated | finish or cancel it |
| A nozzle came off the head and isn't back, or the head holds one that nobody knows (a print only, now or at its time) | The head lost the nozzle of T*n*, or Unknown nozzle in the printhead | *Recover nozzle*. *Start print* and *Start later* lead there too, and send nothing |
| A dock was given up or not measured, and X and Y aren't homed | Printhead may be in dock *n* | move it away, then *It's in the middle* |
| The printer's guided setup left it that way | Printhead may be in a dock | *Resume setup* |
| The printer's guided setup left the dock screws tight (tool changes and prints) | Dock screws are tight | *Resume setup* |
| A dock was calibrated from Care or a console since the screws were last said to be loose (tool changes and prints) | Dock screws are tight | loosen them, then *All loosened* |
| The record of all this can't be read, and X and Y aren't homed | Is the printhead clear of the docks? | look at it, then *It's clear* |
| Whether the dock screws are tight can't be read (tool changes and prints) | Are the dock screws loosened? | look at them, then *All loosened* |

A dock is measured with an **empty printhead** (`headEmpty`): the printer would first put the tool away that is in it,
into a dock whose screw has just been tightened. With a tool or an unknown nozzle in the head, or when that can't be
read, *Measure dock*, *Continue to dock* and *Retry dock* send nothing, and the page says which of these it is. A tool that
the printer knows can be parked right there. For a nozzle that it can't identify the page has no button: *Recover nozzle* is
the way out, which comes up by itself, and after *Later* is on Home and in Control. *Start* at the docks of the printer's own
setup waits for the same; there the way out is *Stop*, as the printer parks nothing while its setup waits for an answer. With an empty head the docks can be measured while the screws are tight,
which is what they are tight for. A tool that comes into the head between two docks, such as in a print, can't be parked
with these tight screws, and with it no dock can be measured: so *Continue to dock* and *Retry dock* ask to loosen them.
After that the page offers to park the tool, and goes on with the docks that are left, with the screws tightened again.

The printer notes **tight dock screws** only for its own setup. For every other dock calibration Dockside notes them in the
record of all screens: before the first dock is approached, and when it can't be kept, nothing is begun. Every screen
that sees a dock wait notes the same. The note outlasts a reload and a restart of Klipper, and only a person takes it
away: *All loosened* on the page of the last dock, in the question that comes up in front of a tool change, or in the
printer's own setup. With docks left to measure it stays, and more docks can be measured meanwhile. The docks that are picked
and not measured yet are kept with it, so that the other screens ask to keep the screws tight between two of them, unless a tool is in the head. Whoever says in the
question that they are loose all the same takes the note away, and the screen that measures then asks to tighten them again
before the next dock. An *All loosened* that was kept back by a lost connection doesn't take a note away that is there when
the printer is back: it is asked again. The printer doesn't
know this note: a scheduled print is canceled for it only while a screen is connected, and not when the note can't be read, and a
tool change that is typed at a console isn't refused.

Tool changes and Home aren't held for a nozzle that came off: picking one up or parking it is the way out, and ends
the hold.

*Homed* counts when it lasts: Klipper reports it as soon as homing begins and takes it back if that fails.
While Z isn't homed, *Home* and the first step of a cold pull also ask whether the plate is clear, as the bed rises
to the nozzle then. A plate that nobody has said anything of yet, as on a printer that Dockside is new to, isn't known to be
clear: that is asked once, for these and for every start of a print. Dockside never homes to find out where the head is. *It's clear* and *It's in the middle* can't be tapped while
an X or Y motor is on: nobody can have moved the head then, so *Turn motors off* is offered instead. It has a place
of its own, so a second press on it doesn't say that the head is out. The nozzle heater comes before the motors, also when
nobody can read whether it's on.

A print that is **already scheduled** is canceled when a dock is given up, whichever screen or console scheduled
it, and at once when a nozzle comes off or an unknown one is found, as that page asks for a hand at the docks. It is
canceled also when the guided setup left the head in a dock, or any dock calibration the screws tight, and it is nearly time. If the
printer refuses to cancel it, the page says that the print may still start by itself, and tries again for as long
as that reason holds. As long as it can start, also on a screen that only looks, nobody is told to put a nozzle back or to look for an
empty dock: *Keep your hands out of the printer*, with *Cancel scheduled print*. That sentence stays in sight, whatever
the printer says meanwhile. A dock that is being calibrated is no reason, as the printer refuses the start itself. A
record that can't be read isn't one either: *Is the printhead clear of the docks?* or *Are the dock screws loosened?* is asked in
time instead, and an answer that all is well keeps the print.

The same goes for **every page that would send a hand into the printer** (`startsSoon` in `plate.js`): the questions about the head,
the dock screws and the plate, a head that was left in a dock, what a calibration needs before it and leaves to do after it, and what
is left to do after an unload, a cleaning or a fan that stopped, or to look at after an operation that failed. While a scheduled print
can start by itself in the next ten minutes, or at a time that this screen can't know, these pages don't name what to do by hand. They
say *Keep your hands out of the printer*, with *Cancel scheduled print*, and go on after the cancel. A calibration can still be started
then, as that print can be hours away at a time that nobody knows. So its page lists what has to be so already, and asks nobody to see
to it. More than ten minutes before, there is time for the hand, and nobody is asked to cancel anything. The message *Heat break fan
stopped* stays until somebody reads it, and that can be right before that print or while it runs. So it asks for no hand at any time,
and names the page that does. The plug of the chamber sensor is only named while no print runs or can start by itself and nothing
moves for longer than a second, and always with the switching off before it (`plugNow` in `store.js`, one place for all pages). Only the message *Chamber
temperature lost* has it in any case, as it stays until somebody reads it: *Switch the printer off, then check*. The printer knows of
nothing that only the screens note, so with a print scheduled no page says that none starts.

**Nor does a page send a hand in while the head moves for something else** (`atWork` in `ui.js`). A question of the printer, the plate
question, what a calibration needs, or the last page of an unload, of a cleaning, of the sensors or of something that failed, is still
there when somebody begins a load, a homing or a heater test at another screen or in Mainsail, as a load asks only once it has fetched
its tool. Such a page says *The printer is still moving* in place of what is to be done by hand, and names that again when the printer
stands still. That goes for a print that is paused, too: its head moves for a filament change that somebody begins at another screen,
and the question about the full bin is still open at this one. While a print runs, a question about the full bin says to pause it first,
and so does one that came up in that print. One whose answers wait for the end of the print (the heater test, the start of the guided
setup, a stuck nozzle, the plate of a scheduled print), or that was open before the print began, says only that a print is in progress.
The first kind says so in the pause as well, and on a page that is opened by then. A page knows
of all that with the next status of the printer, so for a part of a second the old words are still there. The words change at once, and
a screen reader says *The printer is still moving* only when it takes longer than a second. An answer that was just given on this very
page doesn't count, if nothing moves after it.

The printer keeps **why a heater test skipped a heater** until the next test, and that can end with what to do at a dock. While a print runs
or is paused, or a scheduled one can start by itself as above, the page of that test shows what it knows to be a mere fact
(`FACT` in `calibrate.js`), such as *Couldn't pick up tool 0*, and nothing of words that it doesn't know. The same goes for the error
of a test that was started there: when nothing of its reason is left, the page says that there is one and when it is shown, and not
why an earlier test skipped a heater, as that would pass for the reason. All of it is there again once no print can start.

Most **questions of the printer** keep a scheduled print from starting for as long as they wait: those of a load, a filament change, a
cold pull and a calibration. Some that ask for a hand don't (`BYHAND` in `flow.js`): the last one of a cold pull (inspect the tip,
reattach the tube), a full waste bin while nothing prints, the heater test (clear the bed), a stuck nozzle (its dock must be empty),
the start of the printer's guided setup, and a calibration that was stopped with the head at a dock. They get the same warning and the
same cancel in place of the printer's sentence about the hand, which comes back after the cancel. The rest of its text stays, and so do
its answers, for what is done already. When the print has begun while such a question was open, that sentence stays away too. (The
question whether the other print is off the plate, and the one about a heat break fan that stopped in a print, are in that list only
for a head that moves: the scheduled print waits for the first, and none starts in the print of the second.) Where Dockside doesn't
find it, as in other words of the printer, none of its text is shown for that long.

The printer can ask something else over *Cold pull complete*, such as whether to load what was pushed into an empty tool. Somebody can
answer that at another screen or in Mainsail, and the head moves at once. The screens hear a moment later that a load has begun. So
that page goes when the other question comes, and not with its answer (`putOff` in `flow.js`). It is back when nothing is asked any
more, no load has begun since, and the printer, asked anew, stands still. When the other question was only closed with the X in
Mainsail, it is still open at the printer, which then doesn't tell the screens of *Finish*: in this one case each screen has its own.

STOP and every *Cancel* stay available in all of these states.

A double tap on *Cancel scheduled print* does nothing more than one. The place of that button stays empty after the cancel
(`dueSlot`), and what says that somebody has looked is never above, below or in that place: *It's clear*, *It's in the middle*,
*All loosened*, *Plate is clear*, *All tools empty*, and the answers at the foot of a question of the printer. The text above gets
shorter by the cancel and moves the row.

## Commands, and who can still refuse them

A page can only check before it sends. Something else can begin in between, so whatever must not reach a print
begins with `_SCREEN_CHECK`: the printer looks once more in the same script, and refuses the rest.

| Command | Checked here | Refused by the printer | Without that |
| --- | --- | --- | --- |
| Cool down, bed off, heaters off before a shutdown | asked anew whether a print runs | `_SCREEN_CHECK` in a print. If it refuses for another reason, such as a load that waits, Dockside asks again and sends it alone: heat that stays on is worse than a print that ends because it began in that moment | asked anew only. Unknown: nothing is sent, and the page says that the heat stays on |
| X and Y motors off, at a dock or on Control | asked anew whether a print runs | `_SCREEN_CHECK`: a print, and whatever waits for an answer. The page shows the printer's reason. While the printer itself knows a dock with the head in it (#415), that check refuses everything until the head is out, and the motors have to go off for that. They are sent without it then: `M84` and `SET_STEPPER_ENABLE` refuse a print themselves since #414 | same, for the motors |
| Tool assignments put back after a print | the end of that print was seen, its assignments are unchanged, nothing works. Tried again when the printer is at rest | `_SCREEN_CHECK` in a print | not sent. Every start sets its own |
| Tool assignments put back right before a scheduled print | same, 45 seconds before | `_SCREEN_CHECK` in a print | the scheduled print is canceled, with the reason |
| *Cancel print*, *Skip object*, *Continue change* | asked anew right before whether it is still that print, with those objects, or that change. If not, nothing is sent and the page says so. The last object that is left can't be skipped: a print without any goes on with nothing to print | since #468 and #472, where the printer says so (`_SCREEN_CHECK.covers`): with `JOB=<n>` a cancel or a skip of another print, the last object, and with `CHANGE=<n>` a change that is over | asked anew only. *Continue change* also with `_PRINT_CHANGE_CHECK` for that pause and that change, where the printer has it and the nozzle is in the bin |
| *Start print* and *Start later* | file, tools, spools, sensors, offsets, plate, hands: read right before, and still what was shown when it was pressed | *Start print*: a print, a pause, a dock that waits. *Start later*: a print. Both, where it lists `jobs` and `file` (`NEEDS.md`, 49 and 51): any print since, also one that is over, and another version of the file. Both, for each tool that the file uses and each backup of one, where it lists `tool_record` and `tool_nozzle` (52 and 54): another filament or spool in it, another reading of its sensor, or another size of its nozzle. No tool is assigned then, except where *Start print* is refused for another version of the file: its tools are set by then, and Dockside takes them back. The page is there for another look | the page looks after the start whether another print ran in between, or the file was replaced, and says so. A schedule waits for a clear plate again |
| *Pause*, *Resume*, *Change filament* in a print | *Resume* and *Change filament*: whether it is still that print. *Resume* also: still that pause of it, and no nozzle that is lost or not known (that comes first, and a question about the fan that was open goes). *Pause* goes out at once, and only one that had to wait is checked. On the page of the print and at the camera it belongs to the print that was shown when it was pressed: if another one has begun by then, also of the same file, nothing is sent and the page says so | the same, with `JOB=<n>` (#468, #470, #472): in another print, or in none. *Resume* also for another pause of the same print, where it lists `pause` (`NEEDS.md`, 50) | goes to the print that is on then. A pause does it no harm. A *Resume* on its way ends a pause that somebody else has made since |
| *Try again* and *Printhead is out*, after a tool change that failed (`INDX_RETRY_CHANGE`, #473) | it is still that question (`CHANGE=<n>`), nothing works, held, and all of it is read right before. *Printhead is out* only with the nozzle heater and the X and Y motors known to be off, and *Try again* warns while the heater is on. Motors that are on are turned off with `INDX_DOCK_ASIDE`, or with `ASK=1` where the printer lists `change_ask` (`NEEDS.md`, 48). Neither moves or heats anything, also when the motors have gone off by themselves by then. When the print is canceled with the head still in that dock, the page that asks to push it out waits for the heater too. With the heat break fan standing still it is asked for first, since the nozzle heats up again | another question than the one that is sent along, motors that are on while a hand has to push the head, no change that waits. `RESUME`, `M600`, a home and every other tool are refused until it is over | not offered. A nozzle that isn't where it should be is asked for by hand, as before |
| *Resume* of a print that was paused by its file (`M24`), and *Pick up T*n and *Park in dock* n in a pause | asked anew right before whether it is still that print, that pause and that nozzle | where it lists `print_check` (`NEEDS.md`, 45): another print, another kind of pause, and a heat break fan that stands still, unless somebody has just said that it is fixed. Where it lists `pause` (50), another pause of the same print. Within one pause nothing looks whether the nozzle in the head is still unknown when *Park in dock* arrives | the print that is on when it arrives takes it. The page looks afterwards, and says so |
| *Emptied*, *Go on anyway* and *Extended bin*, while a print is paused for the full waste bin (#469) | held, as they heat the nozzle and go on with the print. With the heat break fan standing still it is asked for first. *Bin emptied* in Care only sets the count | an answer to an earlier question (`WARNING=<n>`), and one while a filament change waits in that pause | a tap: they only set the count then |
| *Save* for the filament of a loaded tool (`SET_FILAMENT`, `SET_FILAMENT_SPOOL`) | no print, nothing at work, the tool has what it had when it was opened. Not a material that the printer has no temperatures for | `_SCREEN_CHECK` for another material, and where it lists `tool_record` (`NEEDS.md`, 52), another filament or spool in that tool by then, another reading of its sensor, or a load of it. Where it lists `tool_nozzle` (54), also another size of its nozzle. The spool alone changes no heat, and is taken in a print too | asked anew right before. What somebody else has recorded while this one is on its way, a material or that the tool is empty, is overwritten by a printer that doesn't look for it: the page sees that, and says to check the tool |
| `INDX_DOCK_ACCEPT` | dock, motors, movement, print: read right before | no dock waits. Since #415 also another dock than the one that is sent along (`DOCK=<n>`), and motors that are on. Before, the number isn't read | as before |
| A scheduled print that is due | hands, a nozzle that is off or unknown, tools and dock screws, for as long as a screen is connected | a print runs, a pause, a dock that waits, since #415 a dock that was given up, and since #474 dock screws that are still tight | same |
| Speed, flow, part cooling and heat in a print (`M220`, `M221`, `M106`, `M140`, `SET_INDX_TOOL_TEMPERATURE`) | asked anew each time: still that print. Speed and flow also: not in a pause, as *Resume* brings back what was before it. (After an `M25` they are kept.) Heat for the nozzle in a pause: *Resume* goes back to the target from before the pause if the printer turned the nozzle off in it (idle timeout, heat break fan, waste bin), and after an `M25` to the higher of the two (`heatAfter`, #383). A filament change that isn't finished goes on at the temperature that it noted as it began, and so does the print (`changeHeat`). The sheet says which, before the button is held. Heat for the nozzle also: with the heat break fan standing still somebody says first that it is fixed, as for *Resume*. Heater off and the bed need no such word | where it lists `print_check` (`NEEDS.md`, 45): another print, for speed and flow a pause, and for the nozzle a heat break fan that has stopped since | the print that is on when it arrives takes it. The page looks afterwards, and says which value to check |
| Part cooling, *Mark as empty* and the nozzle of a tool, without a print (`M106`, `CLEAR_FILAMENT`, `SET_NOZZLE`) | asked anew each time: no print has begun. *Mark as empty* also: the tool has the filament that was shown, and its sensor sees the same | where it lists `print_check`, with `JOB=none`: a print that has begun. *Mark as empty* also, where it lists `tool_record` (`NEEDS.md`, 52): another filament or spool in that tool, another reading of its sensor, or a load of it, and where it lists `tool_nozzle` (54), another size of its nozzle | same. *Mark as empty* on its way clears whatever the tool has by then |
| *Extrude* and *Retract* (`SCREEN_FEED`, #453) | asked anew each time: the same tool in the head, with the same material. A tap also: it doesn't bring the filament past 50 mm back. A pull that is held may | a print, a pause, another tool in the head, a nozzle that is too cold, more than its limits. Where it lists `feed_max_back` (`NEEDS.md`, 47): a tap that would bring it past 50 mm, also in a tool that was shown as empty | a tap on its way while another screen pulls can unload the tool |
| *Unload* for a tool that is recorded as empty (`SET_FILAMENT`, then `UNLOAD_FILAMENT`) | no print, nothing at work | `_SCREEN_CHECK` before the first of the two: the material isn't written into a print. Where it lists `tool_record` (`NEEDS.md`, 52), also another filament in that tool by then, so that it isn't heated for the wrong one, and where it lists `tool_nozzle` (54), another size of its nozzle | asked anew right before |
| A place on the map of the bed (`SCREEN_MOVE`) | asked anew each time: the printhead is still where it was when somebody pointed. What goes out is a distance, and from another place it leads elsewhere | a print, a pause, a dock or a load that waits. Not that the head has moved | the command doesn't exist, and nothing moves |
| Nozzle height in a print (`SCREEN_LIVE_Z`, #463) | the print is still the one it was opened for, no pause (also none of the file alone), within the printer's limits. Asked anew before each step: the height is still the one that the step was made from. If somebody else has set one, nothing is sent, and the page shows that one and says so. What still waits when the print pauses isn't sent. Below −0.15 mm it has to be held | another print than the one it is sent for (`JOB=<n>`), a pause, no print, more than its limits. The next print begins at 0. Where it lists `live_z_from` (`NEEDS.md`, 46): another height than `FROM` | not offered. Without `FROM`, a step on its way overwrites what another screen sets in that moment |
| Home, tool change, park, move, feed by hand, load, unload, purge, clean, cold pull, a calibration that moves, *Start print* | hands, and that no other command is at work, whoever sent it (`waitsBehind` in `app/rules.js`). Only an arrow and a feed by hand may follow one that this screen sent within a second, once nothing moves: the printer counts as at work for half a second longer. Where a page reads or saves something first, it looks once more right before it sends. The answers that send a stuck nozzle into its dock, start a print that is due or begin a load that the printer offers wait for the same. The other answers to its questions don't: while a load, a filament change, a cold pull or a step of the setup waits for one, the printer refuses what a screen would begin beside it | a print runs, a pause, a dock or a load that waits. Not a command that is still running: Klipper takes them one after the other, and looks at each only when its turn comes. The head would move as soon as the one before has ended | the command doesn't exist, and nothing moves. If two screens send in the same moment, one command waits behind the other |

STOP and the way out of a lost nozzle don't go through any of these checks.

**When a command arrives late.** A connection can go silent without closing. Whatever is sent into it then arrives
when it comes back, perhaps minutes later. So after 3 seconds without a word from the printer, a command goes out only
when the printer has answered a question. If it doesn't within 3 seconds, nothing is sent, and the page says so. After 16
seconds of silence the connection counts as lost. STOP is sent at once, always. How old an answer is never goes by the
clock of the screen's device alone, which can be set back in that time. And what has to last for a while before it
counts, such as a second without a movement before a page asks for a hand, never goes by that clock, which can be put
forward in that time.

In the first 3 seconds nobody can tell that a connection has gone silent. What is pressed then goes out at once, and can
still arrive when the connection comes back, for up to some 25 seconds as Moonraker closes it by itself. The printer can't
tell that such a command is late. So when the connection is lost before the printer has confirmed a home, a move, a tool
change, a calibration, *Measure dock* or heat, the page of the lost connection names it, says that the printer may still do
it, and to keep your hands out. The same message stays after that until somebody has read it. It comes before the page of
a dock, a fault or a question of the printer, and until then none of them asks for a hand in the printer. For what has a
page of its own that comes back, such as loading a filament or *Resume*, it is said only if the printer may not have got
the command yet. For a load, a filament change and a cold pull the message goes by itself once the printer asks its next
question.

The answer has to be the same, too. A command that had to wait goes out only if what somebody has decided by is still
so: the same print in the same state, tool in the head, filaments, skipped objects, question of the printer. What moves the
head also looks once more whether another command is at work by then, and at what has to be done by hand first (`onlyAlone` in
`ui.js`): somebody can have begun something at another screen in that time, and it would wait behind that. For
*Cancel print* and *Pause* only the print itself has to be the same: a tool change in between is no reason to print on.
Otherwise nothing is sent, and the page says what has changed. And nothing that waited goes out after STOP.

Some commands name no print, no height and no place: speed, flow, a fan and heat in a print, *Mark as empty*, *Extrude* and
*Retract*, the nozzle height and a place on the map. For these the printer is asked every time, not only after a silence.
For heat, a fan, *Mark as empty* and the settings of a nozzle, another tool in the head is no reason to hold them back:
the command says itself what it is for.
An answer that leaves out what the command goes by, such as how far the filament is back, counts as none: nothing is sent.

*Cancel print* needs the printer's answer, for 5 seconds at most. Without one it isn't sent, and the page says *Couldn't
check…* and to try again. STOP still works then.

**What waits in the printer.** While Klipper waits for a temperature, every other command waits behind it. Since #468 a
cancel ends that wait. Since #470 a pause does, too, where the wait is a line of the file by itself, as for the bed or the
chamber. Otherwise it has its turn after that step. On an older printer *Pause* and *Cancel print* both wait. They stay
available and say so. Only STOP never waits.

**Versions of the port.** `_SCREEN_CHECK` looks for prints of a file and of a computer, a pause, a dock that waits,
a load, a change, a cold pull and a setup step. It is the same up to #414 (`faa912e9`, `17f52015`, `a6243b2e`). Since
#415 (`19ee83b9`) it also refuses while the head may be in a dock that was given up.

That a printer has the macro doesn't say what it looks for. **The least that Dockside relies on** is a look for the print
of a computer (`print_active`) and for a dock that is calibrated by hand (`calibrating`): macros from 2026-12-20 on. It
reads that from the text of the macro in the printer's configuration, after every connection. **About** in Settings
says what it has found:

| Safety check | What it means | What Dockside does |
| --- | --- | --- |
| Complete | the macro looks for both | as in the table above |
| Older | it doesn't look for one of them (`?port=old`: the macros from before 2026-12-20) | asks the printer itself, right before each command that goes through the macro. Something can still begin in that moment. After turning off heat or motors it looks once more, and says so if a print has just begun |
| Unknown | the configuration couldn't be read | the same |
| None | no such macro | asks before it sends, as in the last column above, and once more right before a command that is for a printer at rest |

Unless it looks for the print of a computer, Dockside sends nothing that nobody has asked for: tool assignments that a print leaves behind
stay set, and a scheduled print that would get them is canceled. Heat that a failed step of a calibration has left on
is still turned off. Nobody may be there to do it, and that is worse. STOP and *Cancel print* go through none of this.
To close the gap, update the printer's macros.

A newer macro says itself what it looks for (`_SCREEN_CHECK.covers`): `job`, `change` and `last_object`. The printer looks in
the moment in which it runs the command, so nothing can come in between. The number of the print is the one that was shown
when somebody decided, not the one of the moment in which the command goes out. A printer that doesn't say so gets the
commands as before, without a number: it would ignore it, and nobody would know. *Cancel print*, *Pause* and *Resume* go out
as scripts of their own, since the printer notes those when they come and before they have their turn: a cancel then ends a
wait for a temperature. While one waits (`pause_resume.cancel_job`, `pause_job`), every screen says so.

**In the port since 2026-12-28**: `print_check`, `live_z_from`, `feed_max_back`, `join_material` and `change_ask`
(hyiger/coreone-indx-klipper#493 to #495; `NEEDS.md`, 44 to 48). Dockside uses each of them where the printer lists it. In
a port from before that a gap stays between the printer's answer and its turn for the command. What is on its way in that moment
can reach the next print (speed, flow, a fan, heat, `M24`), overwrite a nozzle height that another screen sets, or unload a
tool with a tap. A backup with another filament takes over. And where an X or Y motor comes on while a hand should
push the printhead, Dockside sends `INDX_DOCK_ASIDE` to turn it off, never `INDX_RETRY_CHANGE`, which could home. *Cancel
print*, *Pause* and *Resume* need none of this: they have had their own number since #468 and #470.

**What changes within one print, or while nothing prints**, the printer looks for as well since hyiger/coreone-indx-klipper#509,
#510 and #511: `jobs`, `pause`, `file` and `tool_record` (`NEEDS.md`, 49 to 52; the simulator has them at `?port=asks`). With a
printer from before that a gap stays: a *Resume* can end a newer pause, a start can follow a print that was canceled in that
moment or open a file that was replaced in it, and *Mark as empty*, *Save* and *Unload* of a tool that is recorded as empty can
write over a filament that was recorded in it. Dockside checks all four right before it sends. It can say afterwards that a start
was one of those.

Since hyiger/coreone-indx-klipper#523, of 2026-12-29, the printer looks for two things more: `resume_fan`, a heat break fan that
stands still when a *Resume* has its turn, and `tool_nozzle`, another size of nozzle in a tool than the one that somebody saw
(`NEEDS.md`, 53 and 54; the simulator has them at `?port=fan`). Dockside sends the size (`NOZZLE=`) wherever it sends what is
recorded for a tool. With a printer from before that a gap stays: a *Resume* can go on while the fan stands still, until the printer
finds that itself, and a start can print with a nozzle that somebody has changed in that moment. Dockside looks at both right before it
sends.

**What is pressed is for what the page stood on** when the finger came down (hyiger/dockside#338), also when all it says stays the
same. A hold ends when there is another print, another pause, another filament change or another dock in it by then. A tap that
sends something, and a bar that is dragged, go by the print, and "It's clear" and "It's in the middle" by the dock too. A finger
that stops a page while it glides presses and holds nothing: what is under it has only slid there (hyiger/dockside#359). A display
that is busy hears of the whole glide as of one jump, or of nothing before the finger. So after a page was thrown a finger counts only
once the frames show that the page had been at rest for a tenth of a second when that finger came down. Until then that goes for each
finger, also for the second of two quick taps, and a tap that comes before such a frame waits for it. A finger that has rested
before it lifted has thrown nothing, and the next one counts at once. Nor does a page that is busy hear that the browser has begun to
scroll with a finger. So it looks at how far that finger has been, in which direction, and whether the browser may scroll there
(`strays` and `pans` in `app/gestures.js`): one that has scrolled presses nothing when it lifts, and may have thrown the page. That goes for
each finger on the glass, also for one that lifts while another rests there. It is a guess only for a finger that went that far in the
last tenth of a second before it lifted, or that the page heard of late: had it gone there earlier, the browser would have said so. Such
a finger doesn't press by itself when it lifts, however long it had rested before. When the browser makes a tap of it after all, the guess
is taken back, and that tap presses, also when a busy page hears of several quick taps at once. Where the browser makes none, nothing is
pressed: that is so for a long press that slips at its end (in the last tenth of a second, and on a slow display a frame more), and for a
firm press whose finger rolls by 18 px or so, first aside and then up. In a list
on the display, which moves nothing, a finger that slips by less than 15 px still presses. A page that came over http, as from most
printers, is told only the last of the places where a finger has been since the last frame. So a finger that has moved while such a page
was busy for 80 ms or longer can have been anywhere, and counts as one that isn't clear, also when it lifts beside where it came down.
Chrome says whether it has gone further than for a tap: one that has only trembled is clear. So over http, on a page that is so busy, a
firm press whose finger rolls by more than about 8 px can do nothing, and has to be made again. A touch on a bar that isn't clear changes it
once the browser makes a tap of it, and a finger that is far aside on a bar has dragged it. What is left of that, over http and on a page
that is so busy: a finger that scrolls up and down again from a bar and lifts 9 to 30 px beside where it began can change that bar by a
step or two, and after a short drag of a bar the next finger can be ignored for about a quarter of a second. Both are seen on the bar.
Where somebody has enlarged the page, a finger moves the page and never drags a bar. When a page that is busy hears of two fingers at once,
also on the display or over https, the tap of the first one comes first, as it can choose how far the second one moves the head. The
second one goes out right after it. If the browser makes no tap of the first one, the second has to be made again, and Dockside says so. What is to be
held for 0.6 seconds, in a page that can scroll and was busy until then, waits for the next frame, which tells where the finger has gone
meanwhile. And a tap under which the page slides away before it lifts presses nothing, though a browser can make a tap of it. A question
that is open closes when a print began or ended since it was asked, also one that this page never showed, as after a phone was put
aside. So the plate is never said to be clear of a print that nobody has looked at. A start waits for the printer's clock, so that the printer can tell a file that was replaced
by one of the same size and time (#339). Without it nothing is started, and Dockside says so. For a scheduled print it is noted when
the file was looked at, and that time goes with it when it is set again, not the time of that tap: so a file that was replaced while
the print waited for a clear plate opens its page, and nothing is scheduled (#369). And what a tool holds is looked at once
more by the printer in front of a start, a load, an unload, a filament change at rest, cleaning, a cold pull and preheating (#340).

**What has only just come under a finger isn't pressed** (hyiger/dockside#356, #358, #361, #410, #414). The second of two quick taps
lands on what the first one has brought up or uncovered: the answer to a question, a move arrow below *Retry STOP*, *Pause* on a
display that was dark. A finger presses only what was there, in that place, for the half second before it came down, and after the
dark for 0.8 seconds. Taps that go on in one place, less than half a second apart, press what has come up there once it has been
there for 1.5 seconds: whoever hammers on *Pause* pauses the print. That goes by what was drawn, so it holds for everything that can
come up, and also for what a longer text has pushed under the finger. It is one rule, `early` in `app/gestures.js`. *STOP* and *Retry
STOP* come before it and are never held up. After a STOP nothing else on the page can be pressed until the printer has confirmed it,
or somebody has closed the message that it hasn't. The rule is about fingers and a mouse. With the
keyboard a dialog that opens has the focus on its title, where Enter does nothing. But after the dark what had the focus has it again,
and nobody has seen yet what that is. So for the same 0.8 seconds, whoever has lit the screen, no key does anything (`blind`, in the same
file), and one that is held from then on does nothing until it lifts. Only *STOP* and *Retry STOP* can be pressed with Enter and the
space bar where they have the focus: from the dark, STOP takes three presses, as it takes three taps.
In a dialog all of its buttons wait, *Close* too,
and a question that is asked once more is a new one, also with the same words.
Elsewhere what only leads to another page waits only where the last tap was, and so does what is held or dragged. A hold there begins
to fill when the half second is over, and a bar counts if it has been there for that long when the finger lifts. The keys for a name or
a number wait only after the dark: they send nothing, and what they do is seen at once.

**The fan of the heat break** is looked at by the printer too, in front of everything in a print that heats the nozzle or goes on:
`_PRINT_CHECK JOB=<n> FAN=0`, and `RESUME … FAN=0` where the printer lists `resume_fan` (#344, `NEEDS.md`, 53). When somebody has just
said that it is fixed, that isn't sent, as the fan only turns when the nozzle is hot. A printer without `resume_fan`, from before 2026-12-29, runs a *Resume* that
was on its way when the fan stopped: the print goes on, and some seconds later the printer pauses it for the fan and turns the nozzle off.

**Deleting a file** is for the version that was shown (#342). Moonraker has no condition for that, so a file that is replaced in the
moment between the last look and the deletion is deleted. A file that can't be read is deleted only after a question that says so. When it
can be read again by the time of the answer, it is compared with what was read before. Without that, somebody has to look at it first.

The numbers that go with a command (`JOB=`, `CHANGE=`) came with hyiger/coreone-indx-klipper#468, #470 and #472. They are in the port since 2026-12-27, as are #463, #469 and
#473 of the table above. #474 is in it since 2026-12-26. The simulator has them at `?port=next`, those of 2026-12-28 at `?port=needs` and `?port=asks`, those of 2026-12-29 at `?port=fan`, and those of 2026-12-31 at `?port=back`. On those days none of them had been tried on a
real printer.

**What the port closes by itself**, where a page can't: the prints and their tools
(hyiger/coreone-indx-klipper#414), and the docks (#415), both merged on 2026-12-24, and what came after them. Dockside goes by the fields that
are there, not by a version, so one page does for all of them. (It asks for them all: Klipper answers a query that
names a field it doesn't have with `null`, and that would look like "no dock".)

| | The printer says | What it refuses then by itself | What Dockside does with it |
| --- | --- | --- | --- |
| #415 | `indx_toolchanger.head_in_dock`: the dock that the head was put into by hand, over a restart too | homing, tools, parking, a start, and a scheduled print whose time comes | asks for the head as before, and passes the answer on (`INDX_DOCK_ASIDE DOCK=<n>`). The question stays until the printer takes it. No note of its own, and a scheduled print is kept until 90 seconds before its time, as the head can be moved until then |
| #415 | the same, in its own setup | every step before the answer | leaves the question to the setup, which asks for the head itself |
| #415 | motors that are on when `INDX_DOCK_ACCEPT` or `INDX_DOCK_ASIDE` comes, or another dock | the command. The motors go off, and the question stays | shows what the printer says, and asks once more |
| #414 | `indx_tool_mapping.job`: whose the tool assignments are | another one's assignments, motors off and closing the file, in a print | sends nothing after a print: they end with it |
| #414 | `kept_tools`, `kept_joins`: what a scheduled print will have | | compares them with what was chosen. Others: canceled, with the reason. The same after a lost connection: the print stays |
| #417 | `gcode_macro LOAD_FILAMENT.fed`: whether a load has fed anything | nothing. It notes the material and the spool when it feeds, not when it asks for the filament | forgets the tool's old spool at that moment, too. Aborted before it, the tool keeps what it had, and Dockside sends no `CLEAR_FILAMENT`. A page that wasn't there takes it when it comes back, by the number of the load (`load`), once |
| #418, #462 | `filament_stock.spools`: the spools it has in its list. `gcode_macro LOAD_FILAMENT.spool`: the one of the load that runs. `_FILAMENT_QUEUE.per_tool` | a load with a spool that isn't in its list, or is of another material | says with a load which spool it is (`SPOOL=`, `SPOOLS=` for several tools), so every screen knows it, also one that was loaded anew. The printer's list is read right before, and a spool that isn't in it goes without. A printer without this gets the load as before: the screen that began it keeps the choice, and any other one asks **Which spool are you loading?** |
| #453 | `gcode_macro SCREEN_FEED.max_push`, `max_pull`: how far filament is fed by hand at a time. `indx_auto_retract.back_at_least`: how far the filament of each tool is back already | a longer way. Filament that is 55 mm back from the nozzle is recorded as unloaded | offers lengths up to that, each way for itself. Over 10 mm it has to be held, and so has a short one that would bring it past 50 mm by the printer's count, or any where the printer doesn't say its count. Without the first two fields: 10 mm each way, a tap |
| #434 | `pause_resume.paused_tool`: the tool that was in the head when the print paused | *Resume* with another tool, or with none if there was one | offers **Pick up T**n, held, in place of *Resume*, and sends only that tool. With an empty head it names the tool, and doesn't ask for it. A printer that doesn't know it is asked as before |
| #429 | an aborted load leaves a tool that was empty recorded as empty, also when filament was fed | - | offers **Unload** for an empty tool whose sensor sees filament. It asks for the material and tells the printer (`SET_FILAMENT`), which heats the nozzle for it |
| #435 | the pause and the print that a filament change belongs to (`gcode_macro M600`: `pause`, `job`, `step`) | *Resume* before the change is done, and any other pick when its nozzle came off | offers **Continue change**, held, which is `M600`. Only for that pause, and not while the printer is at work: in another one `M600` would begin a new change and take the filament out |
| #434 | `indx_heatbreak_fan.stalled`: the fan above the nozzle stands still | goes on with nothing hot: a print pauses, and the nozzle heater goes off. But it pauses a print once for a stall, until the fan has turned again | shows it for as long as it lasts, also in a print from a computer and on the dark screen, and says it once when no print runs. *Resume* and the other steps that heat the nozzle again in a pause ask first whether the fan was fixed: a filament change that goes on, or that waited until the printer turned the nozzle off, *Load again*, a tool that is picked up, a tool change that is repeated, the answers to the full bin. That answer is for this print and this stall. A fan that stops while the command waits brings the question again. A nozzle temperature that somebody sets by hand in a print asks the same first. Without a print it is sent as it is, and the printer keeps the nozzle off by itself. *Heater off* and the bed never wait for it |
| #420, #421 | `indx_stuck_filament.stuck_tool`, `stuck_job`, `cause`: the filament of that tool is stuck, or the tool pulls none | goes on printing: it pauses the print, and says it until that pause is over. Only with the check switched on, and it is off after the installation (`[indx_stuck_filament]`, `enable: True`) | names the tool and the reason for that long, also at the camera, on the dimmed screen and on a screen that connects later. For a tool that isn't feeding, *Change filament* comes before *Resume* |
| #435 | speed and flow | goes back to 100 % for each print: when its file is loaded, when its host says that it begins, and when it is over | sends that only to a printer that still has them set |
| #414 | `PRINT_AFTER ... AFTER=<id>` | a scheduled print that somebody has set since | sends the number it has seen last, and says so when it is refused |

The simulator has the printer with the macros from before 2026-12-20 at `?port=old`, with #414 at `?port=414`, with both at `?port=415`, and with all of them at
`?port=next` (`app/sim/next.js`). At `?port=needs` it also has the five checks of 2026-12-28, at `?port=asks` the four that came after them, at `?port=fan` the two of 2026-12-29: a *Resume* while the heat break fan stands still, and another nozzle in a tool (`NEEDS.md`, 53 and 54). `?port=back` is the newest, the port since hyiger/coreone-indx-klipper#585 to #590 of 2026-12-31: what it does differently is at the top of `app/sim/next.js`. A test that is about one version names it in its own
address (`port=` or `keep=`) and always runs with that one, and those of `test/socket.mjs` make their printer themselves. All others run with
the version before both, or with the one that is named (`PRINTER=414`, `415`, `next`, `needs`, `asks`, `fan` or `back`; any other one is refused, `old` too: only the tests that name it are about that one):

```bash
PRINTER=back node --experimental-websocket test/run.mjs
```

A check that is added to the printer can also close a way out that Dockside had. So when the port changes, all of them
run with the new version before it goes on a printer.

**What stays open**, with no screen connected:

- Before #474, a scheduled print whose time comes doesn't look at dock screws that the printer's setup has left tight, and
  before #415 not at a dock that was given up from a console. A printer with both refuses that print by itself, and says why.
- Dock screws that are tight from docks calibrated in Care or at a console: the printer doesn't know of them, and starts a
  scheduled print (`NEEDS.md`, 34).
- Before #611 (2026-12-31), a nozzle that came off, or that nobody knows, is no reason for the printer not to start a scheduled
  print: it homes and fetches a tool while somebody may be putting the nozzle back (`NEEDS.md`, 55).
- Which filament is in the tools of a scheduled print is looked at by the screens only. With none connected it starts with
  what is in them then.

## Whose is it?

| What | How it is told apart | What ends it |
| --- | --- | --- |
| A load, a change, a cold pull | the printer's own number for it (`LOAD`, `CHANGE`, `PULL`) | its end, or an abort on any screen. What was chosen for it survives a lost connection, and is dropped when the printer asks about another one. A row that went on meanwhile keeps what was chosen for the tools that are still to come, and a tool that nobody could name is said at the end. What somebody chooses on any screen while the load asks counts more than what it was begun with. If that screen is away when the load ends, the tool keeps what the load was begun with, and that screen says afterwards that it couldn't confirm the spool |
| The question of a filament change | the print that it belongs to, and which change of it: the printer's number for it (`CHANGE`), or where it gives none, the pause. A spool that was chosen for it is for that change alone | the end of that print, also when it was canceled on another screen. What was chosen is written at the end of its own change, also by a screen that was away for that. One that comes back when the same tool is at a later change asks anew, and if nobody says it, the spool isn't known |
| A print | file, its number since the start of Klipper, the number of prints from a computer, the start of Klipper (`job()`) | its end, another print, STOP, a lost connection |
| The tool assignments of a print | as last seen while it ran, in this connection | any change of them |
| A scheduled print | the printer's own number for it (`ID`). What Dockside knows of it is noted before it is sent (#370), so the other screens have its time, its file and its tools also when the page that sent it is closed before the answer. Until it has a number it is known by the look at the file that is sent with it (`SEEN`), or by how long it waits | another one, also of the same file. The printer refused it, or never got it: the note goes. A screen that has been there all the time finds it too, as it reads the notes again after a refusal. A print that comes more than 15 minutes later isn't taken for the noted one by how long it waits |
| The time of a scheduled print | noted with it by the printer's own clocks (`by` in `plate.js`): the one that Klipper counts by, which nobody sets and which goes on over a restart of Klipper, and the time of day there, for when the printer's computer was started anew. Whether it was is told by how long it had been on (`ranOn` in `rules.js`), so that a time of day that is put right isn't taken for it. So the start that a screen shows, its last look, the message after a restart and the wait that *Plate is clear* sends are for the same moment, whatever the clock of that screen says | nothing: a clock that is put right changes only how the time is shown. One case is left: the printer's time of day is put forward by more than that computer had been on, and Klipper restarts, and the screen wasn't connected all the while. That looks like a computer that was started anew, and the time of day counts. Noted by an older version of Dockside: the clock of the screen counts, unless it was connected when the print was scheduled. The same where that part of the note can't be read, except that a screen that wasn't connected then takes the last look at once. Without any time that can be read, the message after a restart and *Plate is clear* say so |
| The filament of a scheduled print | what was in each of its tools when it was scheduled, also when it prints as it was sliced: the material, the filament and, with Filament DB, the roll. It goes with it to the other screens, and while it waits for the plate | another filament or another roll in one of them, or one that was known then and that nobody knows any more: said at once, and canceled shortly before its time. Another name for the same one changes nothing, and neither does a name for one that nobody knew. A tool that is being loaded is not looked at until that load is over |
| The tool assignments of a scheduled print | chosen here, noted with that print's `ID`, and kept by the printer (`KEEP=1`). A printer before #414 says only that it keeps something, so they are compared once more when the print has begun | the printer keeps nothing any more, or the connection broke while they were sent: canceled, with the reason. The printer didn't start the print: they go back, and the next print is as it is sliced |
| A tool that took over | the printer's count of takeovers has gone up since this start, and the assignments are the ones that so many takeovers can lead to (`tookOver`) | the last runout is no sign: it can be from any earlier print |
| A spool at the printer's reader | only while a filament is being chosen, and only one held there since, even if the printer knows only later which spool it is. It fills in the choice and sends nothing: the load is held for the spool that is shown, and another scan ends the hold | in another tool, not readable, or an unknown material: said, and the choice stays |
| A spool of Filament DB | in one tool only: read right before it is written, and once more after. Not read counts as unknown, not as free | another tool has it: this one keeps name and color, without the weight |

**A question that is nowhere any more.** Somebody can put a question of the printer away in another interface (the X in
Mainsail). The printer goes on waiting for its answer, and refuses every home, load and print until then. A page that knew the
question asks it again after 3 seconds. One that was loaded since, or had no connection, doesn't know it. The printer still says
what it waits for, so *Home* names it. *Show prompt* asks the question of a load or a filament change again, with the same buttons
and the printer's own number in them, and *End cold pull* ends a cold pull. The setup, a dock that waits, a failed tool change
and the filament change of a print have their own line there.

**A question that can't be answered here.** A prompt of a macro of your own can have no button, or only one that the printer
refuses. The whole page waited behind it, and a print that runs could only be stopped. Such a dialog has *Later* (and Escape). That
is no answer and nothing is sent: *Pause*, *Resume*, *Cancel print* and the pages are there again, the page says "Still open" with
the name of the prompt (the setup of the printer names its step), and *Show prompt* brings it back until the printer says that it is
over. Loading the page again, or a lost connection, asks it anew. A dialog that can be answered has no such way out, and a tap beside it does nothing.

**A scheduled print that isn't ready yet.** What a tool doesn't have yet, and somebody has seen and accepted while scheduling,
doesn't stop the print. *Home* keeps saying it in a quiet line until the tool is right. What nobody has seen is an alarm, and
the print is canceled shortly before its time. The same goes for what can't be read any more in Dockside's note of that print, as
after a script or a damaged backup has written it: which filament was in a tool, or which tools were chosen. If it no longer
says which version of the file was looked at, the print is canceled at once, as for a file that was replaced. And where
the note can't be read at all, the print is canceled shortly before its time too, if the printer says that Dockside has set it
(`SEEN` in `PRINT_AFTER`). A printer that doesn't say so can have it from somewhere else, so the print stays: *Home* says that
its note can't be read, and which tool doesn't fit the file, but nobody checks it before it starts.

**The large pictures of a print.** The camera, the preview and the bed that were opened from a print go along with the print
that runs, and say so when a new one has begun. A preview that was opened from *Files* stays with its file. What is wrong with
the print stands there too, and *Pause* and *STOP* keep their place.

## How fresh is it?

| Reading | Not known yet, or not any more | What depends on it |
| --- | --- | --- |
| Amounts in Filament DB | asked anew before a start, for 6 seconds at most. A change on its way counts as a change, and what was last read is shown as that | *Start print* shows the page again. A print that waits for the plate goes on waiting |
| What the printer does with offsets that aren't measured | *Checking* or *Couldn't read the printer's offset setting* | a start with such a tool, or such a backup |
| Filament sensors | the board doesn't answer: *Last: filament*. Read only when Klipper started: *At start: filament* | that tool can't hand over to a backup |
| Which tool has a spool | the page says so. The spool is noted as *maybe* here, and whichever screen can read the record next settles it | the weight isn't tracked until it is known |
| Whether the plate is clear | nobody has said anything of it yet, or the record of all screens can't be read: that isn't "clear" | a start, now or later, *Home* and a cold pull ask for it. A screen that only looks reads the record again every 10 seconds while it takes the plate for full, and nothing that it has seen counts for another page |
| Trend of a temperature | *Collecting readings* after a change of tool or target | nothing |
| Nozzle sizes in a file with several tools | *Checking the nozzle size* while they are being read. If that fails: *Check the nozzle size of T*n, and *Print anyway* | a start that was pressed in the meantime waits for them, and shows the page again if they can't be read. Noted with a scheduled print as something that was seen. One that an older version of Dockside has scheduled isn't canceled for it: nobody could have seen it then |

## What others have said stays text

A page is made of text, and what is markup in it can do all that the page can, also on a screen that only looks. So nothing that
comes from outside may become markup.

| What | What is done with it |
| --- | --- |
| The page that the address names (`view`) | one of the five pages, or it is ignored |
| Names and messages: files, filaments, objects, questions, errors | written as text, with `esc()` |
| Any other field of the printer's status (`statusIn`) | `<`, `>` and `"` become characters that only look like them, before a page has it. A new field with a name or a message in it belongs on the list there |
| The outline and the center of an object | drawn if they are numbers. Otherwise the object is in the list *Position unknown* |
| What the screens keep at the printer and write as it is: the settings, the dock that the head was put into, the tools of a scheduled print. And the input shaper in the printer's configuration | the same, where it is read (`harmless`). What isn't a number there is still shown, as text, and a dock with such a name still counts as one |
| Grams, colors, and how many filaments a brand of the catalog has | a number or a color. Otherwise no grams, the usual color, and 0 |

## The benchmark

One or more tests per bug in `test/run.mjs`, each with a control that has to work. Those in another
file come last, behind its name. *Before* is Dockside `01f58f9`.

| Bug | Tests | Before |
| --- | --- | --- |
| 232 a start or schedule while the head may be in a dock | `232:` | fails |
| 233 old cleanup reaches the next print | `233:` | fails |
| 234 *Cool down* reaches a print | `234:` | fails |
| 235 a change in Filament DB on its way | `235:` | fails, control passes |
| 236 an old runout explains other tools | `236:` | fails |
| 237 the offset setting isn't known | `237:` | fails |
| 238 what a backup nozzle lacks | `238:` | fails |
| 239 a backup without a working sensor | `239:` | fails |
| 240 old sensor readings shown as live | `240:` | fails |
| 241 one spool in two tools | `241:` | fails, control passes |
| 242 pushing against a motor | `242:` | fails |
| 243 a hold on an object skips another one | `243:` | fails |
| 244 a trend of another tool | `244:` | fails |

The next ones, from the review of `199cb0b` (#287). *Before* is that version. `test/socket.mjs`
has the tests of the connection, with a Moonraker that can fall silent.

| Bug | Tests | Before |
| --- | --- | --- |
| 270 a command that had to wait goes out after STOP | in `test/socket.mjs`: `270:` | fails |
| 271 *Cancel print* reaches the next print | in `test/socket.mjs`: `271:` | fails |
| 272 *Continue change* after another screen has done it | in `test/socket.mjs`: `272:` | fails |
| 273 a fan that stands still, unseen | `273:` | fails |
| 274 nozzle sizes that couldn't be read | `274:` | fails, a match passes |
| 275 another filament for a print that is scheduled as sliced | `275:` | fails |
| 276 an older safety check | `276:` | fails, the complete one passes |
| 277 speed and flow of the newest printer, in the simulator | `277:` | fails, the older one passes |
| 278 two rolls of the same filament look the same | `278:` | fails |
| 279 *Cancel print* looks usable at a screen that only looks | in `test/socket.mjs`: `279:` | fails, with control it passes |
| 280 a hand at a dock while the connection is silent | `280:` | fails |
| 282 two screens each skip one of the last two objects | in `test/socket.mjs`: `282:` | fails |
| 283 a test that didn't wait for its own first half | `283:`, `232: a dock that is read late` | - |
| 285 the printer's own words for a dock that wasn't measured | `again: a dock that could not be measured` | fails |
| 286 the message of a page that didn't load, on a phone or without the style sheet | `test/cache.mjs` | fails |
| Two screens say at once that the plate is clear, and the print that waited for it is canceled without a word | in `test/socket.mjs`: `158: both say`, `158: an answer from before` | fails |

The ones after that, from the review of `a36c782` (#318). *Before* is that version. Controls are tests that pass there, too.

| Bug | Tests | Before |
| --- | --- | --- |
| 303 a hand is sent to the head while the motors hold it | `303:` in both files | fails |
| 304 a step of the nozzle height undoes the one of another screen | in `test/socket.mjs`: `304:` | fails, controls pass |
| 305 a short *Retract* that had to wait unloads a tool | in `test/socket.mjs`: `305:` | fails, controls pass |
| 306 the heat break fan stops while *Resume* waits | `306:` | fails, controls pass |
| 307 a roll that nobody knows any more passes for the one that was checked | `307:` in both files | fails |
| 308 a reload in the middle of a load forgets which spools go in | `308:` in both files | fails |
| 309 more minutes of printing than minutes, in the simulator | `time: elapsed` | fails |
| 310 speed and flow on their way reach the next print | in `test/socket.mjs`: `310:` | fails, controls pass |
| 311 *Resume* after `M25` starts the next print | in `test/socket.mjs`: `311:` | fails, controls pass |
| 312 no warning is taken for a fan that turns | `312:` | fails |
| 313 *The old filament is still in the tool*, at a screen that didn't see it leave | `313:` | fails |
| 314 a print says nothing of a backup that doesn't fit | `backup:`, `heard:`; in `test/socket.mjs`: `314:` | fails |
| 315 two buttons with the same name | `315:`, `names:` | fails |
| 316 a picture of a phone that is one of a cropped page | `273: a cancel that waits`; all of `test/driver.mjs` | fails |
| 317 why the height needs a hold, and when it goes back to 0 | `317:` | fails |
| An answer to a question deletes a message that came up behind it, and that nobody has read | `unread:` | fails |
| How far a canceled print got | `print: a canceled print`; in `test/socket.mjs`: `canceled:` | fails |
| Why something didn't happen isn't on the page where it was tried (heater, motors, an unknown nozzle, *Cancel print* and *Continue change* in a filament change), and comes up when it is long over | `said:` | fails |
| *Repeating the tool change* is called out while nothing is repeated | `said: only what repeats` | fails |
| *STOP* doesn't take its second tap at its right edge, on a phone held sideways | `said: STOP takes` | fails |
| A tap on the bar for speed or flow undoes what another screen has set | in `test/socket.mjs`: `318:` | fails |
| The page of the heat break fan sends a hand to a running print, and says nothing when the printer moves again | `said: the page of`, `heard: the page of` | fails |
| A message is read twice, or never: a refusal comes up again after its page (*Later*, solved at another screen, Klipper restarted), and one that nobody has read goes with somebody else's answer, such as a scheduled print that didn't start | `once:` | fails |
| *Cancel calibration* of a dock is refused, and the page says nothing | `once: a calibration of a dock` | fails |
| The setup leaves out what the docks need while the X and Y motors are on (only between the fixes of this review) | `once: the setup says` | passes |
| *STOP* and the bar lie under the camera of a phone held sideways | `once: nothing to tap` | fails |

From the review of `b99f2b5` (hyiger/dockside#348 to hyiger/dockside#433). *Before* is that version. A name in `test/rules.mjs` or `pi/test_kiosk.py` is a
part of the name of a case there. hyiger/dockside#394 (the tests that GitHub runs) and hyiger/dockside#421 (what `NEEDS.md` says
of the port) have none.

| Bug | Tests | Before |
| --- | --- | --- |
| 348 a print starts, or is scheduled, with a nozzle off the head or an unknown one in it, and a scheduled one starts while its page asks for a hand at the dock | `348:` in both files; in `test/rules.mjs`: `first:` | fails |
| 349 a printer without a record of the plate counts as one with a clear plate: a print starts onto a part, and Home raises the bed without the question | in `test/socket.mjs`: `349:` | fails |
| 350 a scheduled print starts hours off, or with the wrong filament, when the clock of a screen is wrong or is put right while it waits | in `test/socket.mjs`: `350:` | fails, with equal clocks it passes |
| 351 a browser that has shown a print in view-only mode cancels a scheduled print when it has control later | in `test/socket.mjs`: `351:` | fails |
| 352 Home says "Ready" while another screen's calibration moves the head, also on the page that began it, after a reload or a lost connection | `352:` in both files | fails |
| 353 after the clock of the device is set back, a silent printer counts as live, *Home* goes out late, and the buttons of a question do nothing | `353:` in both files; in `test/rules.mjs`: `353:` | fails |
| 354 Measure dock parks the tool that is in the head into a dock whose screw was just tightened, and the docks of the printer's setup do too | `354:`; in `test/rules.mjs`: `empty head` | fails |
| 355 a second screen, also one in another room, can measure a dock while somebody else has a hand on the printhead | `355:` in both files; in `test/rules.mjs`: `whose:` | fails |
| 356 a second tap on *Retry STOP* presses the move arrow or *Extrude* below it, while the STOP is not confirmed | `356:` | fails |
| 356 to 410 a finger presses the button that a longer text has just pushed under it | `356 to 410:` | fails |
| 357 *STOP* does nothing while another finger scrolls the page | `357:` | fails |
| 358 a second quick tap on *Delete* or *Start later* answers the question that the first one has brought up | `358:` | fails |
| 358 a second quick tap, or a second Enter, says once more that the heat break fan is fixed when that question comes up again at once | `358: the question about` | fails |
| 359 a finger that stops a gliding page and rests there starts what has slid under it | `359:` | fails |
| 360 a plain button that is pressed for longer than the browser's long press does nothing, and nothing is said | `360:` | fails |
| 360 a finger that comes down just beside *STOP* and is moved onto it by the browser does nothing | `360: a finger that comes` | fails |
| 361 a second quick tap on the dark display presses *Pause* or a move arrow of the page that comes up | `361:` | fails |
| 362 the dark screen, which has no *STOP*, wakes only for a clean tap, and not for the heel of the hand, a finger that slips or a long press | `362:` | fails |
| 363 on a phone a finger that scrolls from a bar changes the speed, the flow or the fan | `363:` | fails |
| 364 a link brings an element of its own into the page, in `view` | `364:` in both files | fails |
| 365 what a file says of the outline or the center of an object is markup on the bed | `365:`, `names from the printer` | fails |
| 366 text in the place of a number of the status, of a spool, or of what is kept at the printer is markup | `366:` in both files, `names from the printer`; in `test/rules.mjs`: `status:`, `number:`, `color:` | fails |
| 367 two builds of Dockside have the same version in *About* | `367:`; all of `test/cache.mjs` | fails |
| 368 Home, arrows, tool changes, an unload and more are sent behind another screen's command, and the head moves when that one ends | `368:`; in `test/socket.mjs`: `352:`; in `test/rules.mjs`: `behind:` | fails |
| 369 *Plate is clear* schedules a file that was replaced while the print waited, without another look | in `test/socket.mjs`: `369:` | fails |
| 370 a print that is scheduled from a page that closes before the answer has no start time and no filament check | in `test/socket.mjs`: `370:` | fails |
| 371 a screen that was away doesn't say that a scheduled print didn't start | in `test/socket.mjs`: `371:` | fails |
| 372 one tap on the bar for the speed takes a print from 30% to 50% | `372:` | fails |
| 373 a refused *Resume* takes the word about a lost nozzle off the page | `373:` | fails |
| 374 Home, a tool change and *Measure dock* that went out just before the connection was lost, and a page that asks for a hand after it | in `test/socket.mjs`: `374:`; in `test/rules.mjs`: `374:` | fails |
| 375 an attempt to connect that is accepted and never answered | in `test/socket.mjs`: `375:` | fails |
| 376 a spool that was chosen for one filament change is written at the end of the next one of that tool | in `test/socket.mjs`: `376:` | fails, controls pass |
| 377 the printer's setup says "Push the head into dock n" and "The motors are off" in a print, and Measure can be tapped while the motors can't be read | `377:` | fails |
| 378 after a dock calibration from Care nothing remembers that the dock screws are tight: tools are picked up, prints start | `378:` in both files; in `test/rules.mjs`: `first:` | fails |
| 379 the page after STOP or a shutdown sends a hand to the printer without a word about what is hot | `379:` | fails |
| 380 a prompt without a usable button locks the page, and a running print can only be stopped | `380:` in both files | fails |
| 381 a filament change of a print can only be left with STOP when there is no filament to push in | `381:` | fails |
| 382 a temperature typed over the old one is put behind it, or dropped | `382:` | fails |
| 383 a nozzle temperature that is set in a long pause is gone after Resume, and nothing says so | `383:`; in `test/rules.mjs`: `heat in a pause:` | fails |
| 384 a print fan that stops, or a chamber that is too warm, leaves the screen dark. With *Screen off* nothing on it says so | `384:` | fails |
| 385 a button that has to be held says nothing to a screen reader, a voice or the space bar | `385:` | fails |
| 386 a calibration that asks for a temperature, waits between two docks, fails or is done says nothing to a screen reader, and neither does a print that begins then | `heard: 386:` | fails |
| 387 Enter on Back of the typing page saves, or sends, what was typed | `387:` | fails |
| 388 Enter twice on *Select tools* switches the light, and two presses on *Turn motors off* say that the head is out of the dock | `388:` | fails |
| 389 running the Pi's installer again without `--user` moves the display to another account | in `pi/test_kiosk.py`: `389` | fails |
| 390 the watchdog, the restart and the light at the end could be taken out of the display's program, and its tests passed | in `pi/test_kiosk.py`: `390` | - (the program was right) |
| 391 an empty `printer:` puts the simulated printer on the real display | in `pi/test_kiosk.py`: `391`, `no_use` | fails |
| 392 the demo that the tutorial links to doesn't have what the tutorial describes | `392:` | fails |
| 393 the tutorial doesn't say what to do at a full bin in a print, or at a tool change that failed | `393:` | fails |
| 395 two tests of the tools after a print end it before the page has seen it | `233: what tidies up`, `233: ... and is not sent at all` | - |
| 396 the random-order test takes away the printer's look at which print a command is for | `396:` | - |
| 397 the random-order test accepts a start and a home onto a finished print, and looks away in a silence | `397:`; four sequences of `test/order.mjs` | - |
| 398 *Files* with 3010 files: each status builds every tile, and STOP answers after most of a second | `398:` | fails |
| 399 autoload that was switched at the printer is undone by the next screen that connects | `399:` in both files | fails |
| 400 the last of six to eight tools in the row of a filament choice are beside the window of a phone, and the page is wider than it | `400:` | fails, the row on the display passes |
| 401 on a phone two fingers don't enlarge the page | `401:` | fails |
| 402 a screen that only looks takes a spool in a filament change, and shows it as loaded | in `test/socket.mjs`: `402:` | fails |
| 403 two taps on *STOP* on a busy page are one | `403:` | fails |
| 404 a pause, another command of a print or an answer that a silent connection holds back is said to be sent | in `test/socket.mjs`: `404:` | fails |
| 405 *Cool down* and five other places say after a lost connection that *STOP* was pressed | in `test/socket.mjs`: `405:` | fails |
| 406 with an address that the browser refuses the page is empty, and then says *Connecting* for good | `406:`; in `test/rules.mjs`: `406:` | fails |
| 407 the simulated printer takes commands and old buttons that a real one refuses, and keeps what a cold pull has emptied | `407:` in both files | fails, control passes |
| 408 a lost connection or a reload ends pressure advance of several tools without a word, and leaves a tool in the head | `408:` in both files | fails |
| 409 a pause for a filament that is stuck says only *Paused* once its message is closed | `409:` in both files | fails |
| 410 a second quick tap on *Later* answers the printer's question that was below it | `410:` | fails |
| 411 an edit of one of your own filaments that another screen has changed or deleted since | `411:` in both files | fails |
| 412 the page of an unknown nozzle says to pause the print there, and has no button for it | `412:` | fails |
| 413 a swipe on the dark screen leaves it dark and changes the page behind it. On the lit screen a flick over the editor of a filament closes the choice behind it | `413:` | fails |
| 414 no key but Tab and then Enter wakes the dark screen, and the focus is lost | `414:` | fails |
| 415 the keyboard focus can't be seen on the tool in the printhead and on what is selected or chosen, or looks as the mark of these | `415:` | fails |
| 416 why a button is off is written in it with a contrast of 2:1 | `416:` | fails, a button that can be pressed passes |
| 417 the server for development ends after an address that it can't read | in `test/driver.mjs`: `417:` | fails, controls pass |
| 418 a display program that is damaged, gone or not readable counts as "no display" | in `pi/test_kiosk.py`: `418` | fails, a whole one passes |
| 419 a pause without a print is called the print of a host | in `pi/test_kiosk.py`: `419`, `host_print`, `refusal` | fails |
| 420 the display goes dark in front of somebody when the clock of the computer is put forward | `420:` | fails |
| 422 the documents say that a display has the wide page however it is mounted | in `test/socket.mjs`: `422:` | - (the page was right) |
| 423 two cases of the test plan share their number with another one | `423:` | fails |
| 424 the tests stop at the first suite that fails, and don't say what never ran | in `test/driver.mjs`: `424:` | fails |
| 425 a test, a printer or a seed that isn't there ends in a green run | in `test/driver.mjs`: `425:` | fails, control passes |
| 426 a finish or a start on another day is shown without its day | `426:` | fails |
| 427 a record of a spool in the database without a name, or with a number as its color | `427:` in both files; in `test/rules.mjs`: `427:` | fails |
| 428 on a phone the tool number in the heading, the lengths of the extruder and the filament names with up to four tools are cut off or beside the window | `428:` | fails, five tools and the display pass |
| 429 *Resume* and *Pause fully* while the printer is asked how the print is paused | in `test/socket.mjs`: `429:` | fails |
| 430 *Shut down Pi*, a restart and *Save* wait unseen behind the command of another screen, and come when that ends | `430:` | fails |
| 431 what STOP says after its first tap covers *Pause*, *Resume* and *Cancel print* | `431:` | fails |
| 432 the display goes dark while pressure advance asks for a temperature, or while a tool change that failed waits and its question is lost | `432:` | fails |
| 433 on a phone a finger that begins on the drawing of the bed doesn't scroll the page | `433:` | fails |
| 439 a chamber sensor that says 0 is shown as 0 °C, and heaters and prints are offered while the printer keeps the heaters off and cancels each print | `439:` in both files; in `test/rules.mjs`: `439:` | fails, *Cool down* and a chamber that is only warm pass |
| 440 the bars of the fans that the printer holds at full speed can be moved, and nothing happens | `440:` | fails |
| 442 Home has two temperatures of the chamber, and the one on its tile isn't the one that the printer goes by | `442:` | fails, a printer without `[chamber_protection]` passes |
| 443 the simulated printer counts filament as it leaves its sensor in a print, and has the tool of a filament change as out only at its question. The printer counts it when it's back, and notes the change before it pulls the filament | `443:`, `asks: the printer counts whatever` | fails, the printers from before pass |
| 438 *Preheat* heats PCTG as PC, PETGCF as PETG, PPS as PP and PAHT as PA, and *Extruder* an empty tool that had one of them last | `438:` | fails |
| 441 after a heater test that the printer refused, its card says *No full test since startup*, also where it said *Failed* before, and its page doesn't say why | `441:` in both files | fails, control passes |
| 441 the page of the heater test asks somebody to look into a dock while a print runs, or while a scheduled one can start by itself | `441: while a print`, `348: no page asks` | fails |
| 441 a test that was started there fails for words that the page keeps back: it shows no error, and why an earlier test skipped a heater looks like the reason | `441: a start that never` | fails |
| 441 *Both heaters passed the test* stays on its page after somebody else's test has failed | `441: the page of a test that passed` | fails |
| 437 an offer to load that comes over *Cold pull complete*, or over the question of a filament change whose print was canceled, loads after one tap on a material, and *Another material* does nothing | `437:` | fails |
| 437 such an offer is answered at another screen or in Mainsail, and the other screens ask for a hand at the PTFE tube while the head fetches the tool | in `test/socket.mjs`: `437:` | fails |
| 437 *Finish* is pressed at another screen, and one that was away or had another page open asks for a hand at the PTFE tube again, for a cold pull that is long over | in `test/socket.mjs`: `437: after Finish`, `437: ... nor at one` | fails |
| 437 the head moves for something that was begun elsewhere, and *Cold pull complete*, a full waste bin, the last page of an unload, a cleaning or the sensors, or a heater test that failed still sends a hand to it | `437: no page sends`, `437: “Cold pull complete” sends` | fails |
| 439 a page that says to keep the hands out, or that stays while a print runs, asks somebody to look at the plug of the chamber sensor | `439: nobody is sent`, `439: ... nor in a print` | fails |
| 437 the head moves, and a hand is still sent in: to the full bin of a paused print while another screen changes the filament, to the plate, to a stuck nozzle's dock, to the heat break fan, to what a calibration needs, to a setup that has stopped or to look after an operation that failed | `437: no page sends`, `437: what a calibration needs`, `437: nor does a question`, `437: a setup that`; in `test/socket.mjs`: `437: nobody is sent` | fails |
| 348 a load, an unload or a cleaning that failed, and a stuck nozzle, ask for a hand while a scheduled print can start by itself | `348: no page asks`, `348: ... nor does a question`, `348: a load that failed` | fails |
| 439 *Preheat*, the cold pull and an unload name the plug of the chamber sensor while a scheduled print can start, and every page while the head moves | `439: nobody is sent` | fails |
| 437 an answer of this page, or a fan that is switched elsewhere, is read aloud as *The printer is still moving* | `437: that the printer still moves` | fails |
| 437 the head moves for something else, and *Start later* asks for a clear plate, or the message of a stuck filament to look at the spool; the full bin of a print that runs asks for a pause and doesn't say how to get there | `437: no page sends`, `437: nor does a question` | fails |
| 437 a full bin that asked before the print began doesn't say how to get there, or not what to do once that print is paused; for a print that a computer sends it asks for a *Pause* that Dockside doesn't have | `437: a full bin that asked` | fails |
| 437 the head begins to move for something else, and *Manual feed* still says to pull the filament out by hand | `extruder: the dialog outlives` | fails |
| 437 *Retract* and *Done* of *Manual feed* move with each pull on a narrow phone, as those words come and go, and a tap on their edge is lost | `extruder: no button of the dialog` | fails |
| 437 a phone that is opened during a print reads the question about the heater test, and is asked to pause the print and then to clear the bed of it | `437: a question that waits` | fails |
| 437 a computer pauses its print by itself (`HOST_PRINT STATE=pause`), and the page of the full bin goes on asking for that pause | none: it is known, and on the safe side. *Later*, *Care*, *Waste bin* and *Bin emptied* work meanwhile | open |

Beside them, `test/rules.mjs` goes through the cases of each rule without a browser, and `test/order.mjs`
lets this screen, another screen, a computer, a hand and the connection act in an order that a number decides.
It looks at every command in the moment in which the printer runs it, and at the end of each sequence it asks for
a way on: the buttons that are there have to lead to a printer that homes. They are pressed with a finger, on the page
that is there and then on *Home*, with some seconds without a command in between: the page says that a question is lost
only when nothing has run for 3 seconds. The runner reads what the printer waits for, and never changes it. It knows
that a print that is over is still on the plate until somebody has looked, and in a silence it looks whether a hand is still sent to
a dock. Three sequences have a page that is made wrong, and have to fail: one without its way on, one that takes the plate for clear, and one for which an
answer of the printer never grows old. A page that is loaded anew and a second page are left to `test/socket.mjs`. What it has found is kept in `test/order.mjs` as the fewest events that show it: 232
(three ways), 233, 234 and 242 in `01f58f9`, in `df8e348` motors at a dock that couldn't be turned off with #415, and in
`c8ed5e6` a load and a filament change that waited without their question (#332). `--next`, `--needs`, `--asks`, `--fan`, `--back`, `--415` and
`--414` choose the printer, as `PRINTER=` does.

```bash
node --experimental-websocket test/run.mjs 233:
```

```bash
node --experimental-websocket test/order.mjs 100..160
```

A sequence that fails is printed with the command that repeats it. `--short` looks for the fewest events that
still fail. They are then kept in `test/order.mjs`, or become a test of their own in `test/run.mjs`.
