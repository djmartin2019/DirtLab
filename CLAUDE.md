# Dirt lab

A browser sandbox where the ground can be dug, moved and flooded. The goal is a relaxed construction toy, with water works first. `ROADMAP.md` has the direction and the order of work. It is still an experiment, so favour small steps that can be played.

## The rule that matters most

Soil is conserved. Nothing creates or deletes it.

    ground + bucket + scoop + air + blade + bed + machines = starting total, within 1e-6 m3, on every tick

Anything new that holds soil (a hopper, a wheelbarrow) becomes a term in that sum, in `soil()`, in the same change that adds it. Water follows the same rule. Only `water.pour()` adds water (springs and hoses call it) and only `water.drain()` removes it, and both update the expected total. One exception: `water.flow()` clamps cells that rounding leaves below zero (about 1e-18) and books the difference.

Never fix a failing reconciliation by loosening the tolerance or by adjusting the starting total. Find where the volume went.

## Architecture

- `sim.js`: `Sim`, the world. It runs the tick, keeps the books and saves. It extends `Ground` and owns the parts below. The rules for all of these: no DOM, no rendering, no wall-clock time, no `Math.random` (use `sim.rand()`). Anything a later tick depends on must be in the part's own `save()`.
  - `ground.js`: `Ground`, the soil layers. Sliding, packing, and `take()` and `place()`, the usual ways to remove and add soil. It does not know what is moving the soil.
  - `water.js`: `Water` (`sim.water`). `depth`, flow, springs, drains, `pour()` and `drain()`. A hose the player places is a spring with no `rate` of its own: it uses the `hoseRate` setting. `sim.tap(spring)` turns any spring on or off.
  - `blade.js`: `Blade` (`sim.blade`). Cutting, carrying and spilling.
  - `scoop.js`: `Scoop` (`sim.scoop`), the soil in the excavator's bucket.
  - `bed.js`: `Bed` (`sim.bed`), the soil in the dump truck's bed: where the bed is, what falls into it, how far it is tipped, what slides out, and how high a bucket must be to pass over the truck.
  - `plant.js`: `Conveyor` and `Silo`, the working parts of belt and silo pieces (`sim.machines`, `sim.silos`).
- `vehicle.js`: `Vehicle`, a Rapier rigid body on two tracks, or on wheels if a machine overrides `contacts()`, `yaw()` and `pivot`. All driving is here: `step()`, walls, bumping into `others`, flipping, and being carried by hand (`dangle()`, while `aloft`). Same rules as `sim.js`, with its own `save()` and `load()`. Each machine extends it, puts its tool in `work()`, and overrides only the driving that differs. None has its own `step()`.
- `truck.js`: `Truck`, the dump truck, on four wheels. It tells `sim.bed` where it is each tick. Holding `tip` raises the bed and letting go lowers it.
- `vector.js`: vectors and rotations as Rapier gives them.
- `dozer.js`: `Dozer`, which drives the blade. `excavator.js`: `Excavator`, which moves an arm and bucket. The soil they hold stays in the sim, in `sim.blade.load` and `sim.scoop.load`. `sim.bucket` is the Dig tool's, not the excavator's.
- `scenarios.js`: the maps. Each entry has a name, a hint, a start for the dozer, one for the excavator (`digger`) and one for the `truck`, and a `build()` that returns a Sim. Same rules as `sim.js`. Maps are places to play. One may leave something to do lying about, but the game never asks for it, tracks it or says it is finished.
- `structures.js`: decks, posts, conveyor belts, silos, hoses and drains as plain data, and the geometry to stand on them. A map lists its own. Each one is a separate piece, so that players can place them later.
- `kit.js`: the pieces players can place, and the rules for where they fit and what they snap to. `plan()` returns the parts, `sim.build()` adds them under one group number and `sim.demolish()` takes that group away. `about()` tells what a placed piece is from its parts, and `sim.move()` puts it somewhere else with what is in it. Pieces that came with the map have no group and stay, except the Sandbox hose, which has one so that it can be taken away.
- `camera.js`: where the camera may look from: over pit walls and silos, and never from underground. Also the path of a glide. No DOM.
- `lens.js`: where the camera stands for each zoom and lens, and how blurred each depth is. No DOM. The blur shader repeats `blurAt()`.
- `mix.js`: what there is to hear and how loud it is at each zoom. `Ears` only reads the sim and the machines. No DOM, no sound.
- `lot.js`: how the lawn lies around a dirt lot. It meets the land at the edge of the map as it was built, and levels out. No DOM.
- `hose.js`: where the garden hose that feeds a spring lies. Every spring has one. One that has been dragged stays plugged in where it was (`from`). No DOM.
- `feel.js`: every feel value and slider range. Plain data.
- `src/`: the page. It reads simulation state and changes it only through methods (`dig`, `dump`, `water.pour`, `build`, `setTune`, `save`, `load`). It never writes to the arrays.
  - `main.js`: starts everything and runs the loop.
  - `input.js`: `Input`, the player's current tool, machine and map. Sends keys and buttons to them.
  - `tools.js`, `build.js` and `move.js`: a class for each tool in the bar.
  - `drivers.js`: a class for being in each machine: its keys, buttons, hints and sliders. Nothing else on the page should ask which machine it is.
  - `pointer.js` (mouse and touch), `rig.js` (camera behaviour), `history.js` (undo), `keeper.js` (when to save, and what counts as a good save) with `store.js` (IndexedDB), `hud.js` (the ledger and messages), `panel.js` (tuning sliders), `prompt.js` (the button over a silo or the end of a hose).
  - `sound.js`: every sound, made from oscillators and noise. No recordings. `createDesk()` also takes an offline context, so levels can be measured without speakers.
  - Drawing: `view.js`, `shaders.js`, `photo.js` (light, shadows, blur and colour of the photo look), `grounds.js` (the lawn and everything else around the land), `sandbox.js` (the timber frame), `park.js` (the trees and playground), `dozer.js`, `excavator.js` and `truck.js` for the machine models, `parts.js` for what they share (toy materials, rounded parts, rams, tracks, and `createStand()`, the only code that puts a model where its machine is), `heap.js` for the soil they carry, `dust.js` for dust, exhaust, loose crumbs and water drops, `playthings.js` for the spade, bucket, watering can, hose and left-behind toys, `structures.js`, `gems.js`.
  - To add a machine: a class that extends `Vehicle`, a driver, a model in `MODELS` in `view.js` that stands on `createStand()` (and a line in `models.test.js`), a starting place in each map, a readout in `index.html`, and an entry in `machines` in `main.js`, a voice in `sound.js` and a `stack()` on its model for the exhaust. If it holds soil, that goes in `soil()`.
- `index.html`: markup and CSS only.
- `sim.test.js`, `dozer.test.js`, `scenarios.test.js`, `blades.test.js`, `structures.test.js`, `conveyor.test.js`, `kit.test.js`, `bigdig.test.js`, `excavator.test.js`, `history.test.js`, `keeper.test.js`, `lens.test.js`, `gate.test.js`, `mix.test.js`, `hose.test.js`, `lot.test.js`, `truck.test.js`, `bed.test.js`, `tip.test.js`, `heavy.test.js`, `pointer.test.js`, `models.test.js`, `tap.test.js`, `move.test.js`: headless tests. Run with `node --test`.
- `reference/`: the original page and physics, frozen. A test checks that default settings still match it exactly. When physics changes on purpose, retire that test in the same change.

Run the page with `npm run dev`.

If a feature can't be tested without a browser, its logic is probably in the wrong file.

## Art

Toy bodies, real work. The game is a summer afternoon at the park in the late 1990s, and the machines are toys doing real work. They never turn into real ones.

- If it could not be found at a park or built from toys, it does not go in. Simple shapes, believable materials and light. Strong colour belongs to toys, and the land stays muted.
- Every map is somewhere in the same park. Sandbox is the first: `box` in its entry in `scenarios.js` gives the heights of the lawn and the boards, and makes the ground sand. The others are dirt lots: `lot` gives the height of the lawn and how far the park is turned round it. Lots keep their grass and dirt. All of this is scenery only, never in the sim or in saves.
- The park is 1:25, so 1 m in the sim is 4 cm there.
- The machines are pressed steel and plastic: thick rounded panels, screws, chipped edges, soil in the tracks, and rams that really slide. `Moulding` in `parts.js` merges each rigid piece into one mesh per material. Their finish is `FEEL.toys`. The models are only drawn: `HULL` and the sizes in `feel.js` decide what they bump into, so keep the two close.
- No children and no workers for now. No real brand names, logos or copied models.
- V switches between the photo look and the plain one. The photo look is a long lens, blur by depth, and one low sun whose shadow map covers land, machines and structures. The plain look keeps its old lens and shadows.
- The zoom is one continuous move. Past `camera.dist`, `stance()` in `lens.js` widens the lens and lowers the camera to somebody's head height at the bench. The page opens there and moves in. Nothing may cut or pop along the way.
- `cam.dist` is the zoom in the plain lens's terms. `view.look()` moves the camera back to suit the lens, so changing lens never changes how big things look.
- Nothing within `FEEL.photo.sharp` of the focus is blurred. Keep that longer than the excavator's reach.
- The land's shaders pick colours as they look on screen, and `develop()` turns them into linear light for the photo look.

## Model

- 256 x 256 columns, 0.25 m each (a 64 m square). Units are metres, m3 and seconds.
- Each column holds rock (fixed), packed soil, loose soil and water, in that order from the bottom.
- `ground` is a cache of rock + packed + loose. Update it with any layer you change.
- Clay is part of packed soil: `clay` says how much of `packed`, from the bottom, is clay nobody has dug. Take packed soil with `take()`, which keeps that true. It digs slower with the dig tool. Once dug it is ordinary loose soil. `seam` is the clay's original top, used only to draw bands on cut walls.
- On a map with `standing` set (Big Dig), firm soil holds at any steepness, so cut walls and ramps do not collapse. Loose soil still slides.
- Marbles (`gems`, drawn by `gems.js`) are fixed in the rock. Soil only covers or uncovers them.
- Ground more than 1.6 m above a point on the dozer (`FEEL.blade.bank`) is a wall: it pushes back sideways and gives no grip. On `standing` maps the blade stops at a firm bank that tall instead of cutting it.
- Loose soil slides above 34 degrees by default. Packed soil crumbles into loose above about 65 degrees.
- Water uses virtual pipes: flux between neighbours follows the difference in surface height, limited to what the cell holds.
- The blade is a level edge with a position and heading. Moving forward, it takes all soil above the edge. Past capacity it spills off both ends, and lifting it or backing up leaves the load in front. Where the ground ahead is lower than the edge, the load falls out until it is level.
- Blades are entries in `FEEL.blades`: size, how deep they reach, how hard they pull. The angled blade sends all its spill to its trailing end. Changing blade leaves the load on the ground. The physics treats every blade as a flat edge: the U-blade's wings are only drawn.
- The dozer rides on points along its tracks that read the ground height and push back like springs. The soil is not a Rapier collider. Load on the blade drags in proportion to its volume.
- The excavator is point and dig: the bucket goes to the nearest place it can reach to the pointer, and `solveArm()` works out the joints. Hold to dig. Letting go always keeps the load. Only `empty()` (Space, or the Empty bucket button) drops it, so a stray swipe cannot. It takes soil from the top of a column down, so it cannot undercut a wall.
- All the machines are always on the map and all run every tick. The player is in one of them.
- Falling soil that comes down in the truck's bed stays there, whatever dropped it. Past `capacity` it runs off both sides, and a truck on its side loses it all. The sizes in `FEEL.truck.bed` and the model in `src/truck.js` must agree.
- The load makes the truck heavier through `heft`, which weakens its engine and its braking. The Rapier body keeps its empty weight, so springs and saves do not depend on the load, and the sag on its axles is only drawn. A full truck must still climb out of Big Dig and up any ramp a player can place.
- Tipped, the bed keeps less the steeper its floor is, counting the slope the truck stands on, and the rest slides out over the tail. It waits while the ground behind is as high as the tail, so the truck has to pull forward. A tipped bed cannot be loaded.
- The bucket rises over the truck before it swings across, and never digs there. Pointing at the truck lines it up with the bed, and only `empty()` drops the load.
- The truck steers with its front wheels and turns about its back axle. Its turn rate comes from its speed, so it cannot turn on the spot, and backing up steers like a car.
- Tracks turn loose soil into packed soil by distance rolled, and squeeze some out sideways as ruts. Track marks (`tread`) let loose soil hold 45 degrees until it is disturbed. Packing keeps volume: packed soil is firmer, not denser. Blade cuts and digging loosen it again.
- While the blade is down it holds its height above sea level, not above the tracks. Otherwise every dip drives it deeper.
- Fixed tick of 1/60 s. Same inputs, same world.

## Known simplifications

- The spade, bucket and watering can only show what the Dig, Dump and Water tools are doing. Machines drive through them, the hose and the left-behind toys.
- Dust, exhaust, drops and the crumbs that tumble off a blade or bucket are only drawn. They are not soil and not in the books. Falling soil (`sim.parcels`) is, and each parcel is drawn as a handful of crumbs.
- It is a heightmap, so there are no tunnels or overhangs. That was a deliberate trade.
- Digging does not make soil swell. Real soil gains roughly 10 to 40% in volume when loosened. If this is added, reconcile mass, not volume.
- Soil on the blade is a number, not a shape. The blade does not hold back water.
- The blade cuts whole columns, so its lane can sit up to half a cell (0.125 m) off centre. Spilled soil then slides back into the cut more on one side than the other.
- Decks are grating: soil and water ignore them, and soil on the blade falls through. Tracks stand on the highest deck within 0.5 m above them, and pass under anything higher. Only the hull uses Rapier colliders.
- The cab does not hit low decks, only the lower hull does. Give decks at least 3 m of clearance, or close them in with `solid`.
- Placed pieces turn in quarter turns, because grates and silos line up with the grid. They keep the height they were built at: digging under one does not move it.
- A silo is filled only by a belt that ends over it. Its soil is in `sim.silos`, counted under `machines`. An open gate drops it as parcels and shuts itself when empty. Each silo opens on its own: `sim.gate(silo)`.
- A drain takes water off the map for good. It sinks when the ground under it is dug away, and 0.25 m of soil on it (`FEEL.drain.plug`) stops it. Sand that slides onto it counts.
- A machine in the player's hand passes through silos and conveyors, and nothing pushes it. Let go, it goes down on the nearest place where it fits, on top of a deck if there is one. It keeps its load, except that a dozer leaves its pile.
- Only pieces a player placed can be moved, and any hose.
- Machines drive over hoses and drains as if they were not there.
- A hose left running after the player stops is not saved as it runs: the map opens again as it was last saved.
- A conveyor's hopper sits under level ground: soil on the grate goes into `sim.machines` and comes out of the far end as falling parcels. It runs all the time, and stops only when soil piles up to its end or the silo there is full. A full hopper lets soil back up on the grate. Water ignores it.
- Past 45 degrees of tilt the dozer gets a push back toward level. That is a game assist, not physics.
- The dozer ignores water, and loose soil does not slow it. Only the blade and tracks move soil. The hull rests on the ground at eight corner points, so sharp ground can still poke through between them.
- The blade cuts clay as easily as dirt. The dozer drives through marbles, and nothing can pick them up yet.
- The excavator's bucket clears the truck, but its arm passes through machines and structures, and a truck driven into a low bucket passes through it until the bucket has risen. A raised bed hits nothing and does not make the truck tip over. Digging and carrying put no force on it, so it never tips from a load.
- The lawn outside never changes. Digging at the edge of a lot shows a cut bank under it, and soil or water piled there can stand above it, as if against glass.
- Trees shade the lawn but not the land, so their shade thins out toward a lot.
- In the Sandbox, soil piled against the border can stand higher than the boards, as if against glass.
- Machines are round when they bump into each other. The blade is not included.
- Saves are one per map, in this browser only. If a map is open in two tabs, the last to save wins. Changing what `save()` returns breaks old saves: raise `FORMAT` in `src/keeper.js`, which drops them. A new machine does not need that: a save without it still opens, and the machine is put at its start. A saved map does not pick up later changes to its `build()`.
- Water does not erode soil or weaken it.
- The slump pass covers the whole grid whenever anything is moving. Chunks and sleeping regions come later.

## Working agreement

1. One system per session. Write the failing test first.
2. Run `node --test` before calling anything done.
3. For visual changes, run the page, take a screenshot and look at it.
4. David judges feel. Put feel values (rates, sizes, camera) in `feel.js` so they can be tuned by hand. Don't claim something feels good.
5. Tick budget: 8 ms on a laptop. Report the number when you touch the simulation.

## Not building yet

Multiplayer, an economy, menus beyond the map picker, saves to a server, tunnels, GPU simulation.
