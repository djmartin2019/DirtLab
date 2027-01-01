# Dirt Lab

**Dig a giant hole. Flood it. Fill it back in.**

Dirt Lab is a construction sandbox that runs in your browser. Take an excavator to the bottom of a 20 metre pit, push a landslide off a buried road, or cut through a bank and watch a pond drain down the hill. There are no timers, no scores and no way to lose. There's just a lot of dirt, and machines to move it with.

![A sandbox in a summer park, with toy machines at work in the sand and swings, a slide and trees behind](docs/screenshots/park.jpg)

## The dirt is the game

In Dirt Lab, soil never appears or disappears. Every scoop comes from somewhere and has to go somewhere, so your hole always comes with a pile. A counter on screen shows how much has been lost, and it should always read zero.

- **Loose soil slides.** Pile it too steep and it slumps. Drive over it and it packs down firm.
- **Water finds a way.** It runs downhill, fills hollows and pours through any gap you leave.
- **The ground has layers.** Dig through grass, dirt and bands of clay to reach solid rock.
- **Nothing is ruined.** Undo is always there, even for a flood.

![A deep round pit with bands of dirt and clay, and an excavator and a dump truck among marbles at the bottom](docs/screenshots/big-dig.jpg)

| | |
|:---:|:---:|
| ![An excavator emptying its bucket into a dump truck beside a round pit](docs/screenshots/excavator.jpg) | ![Water pouring from a hilltop pond through a cut bank into a pit](docs/screenshots/water.jpg) |
| **Load the dump truck.** Point, hold, and the excavator's arm does the rest. Three scoops fill the truck. | **Let the water out.** Then try to stop it. |
| ![A bulldozer pushing into a landslide that covers a road, while an excavator loads a dump truck](docs/screenshots/landslide.jpg) | ![A conveyor climbing to a silo over a gap in a road, and a dump truck driving up a steel bridge](docs/screenshots/dirt-works.jpg) |
| **Clear a landslide.** Dig at the bottom and more comes down. | **Build a dirt works.** Conveyors, silos, ramps and bridges. |

![A dump truck in the sandbox with its bed raised and sand sliding out of the back](docs/screenshots/tipping.jpg)

**Haul it somewhere else.** Hold `Space` to tip the bed, and pull forward as the pile grows. A full truck is heavier, so it pulls away slower and takes longer to stop.

## Play it

You need [Node.js](https://nodejs.org) 20.19 or newer (on Node 22, 22.12 or newer) and a browser with WebGL 2.

```sh
git clone https://github.com/djmartin2019/DirtLab.git
cd DirtLab
npm install
npm run dev
```

Then open the address it prints, usually <http://localhost:5173>.

## Eight places to dig

All in the same park.

| Map | What's there |
|---|---|
| **Sandbox** | A sandbox in the park, with a timber edge, sand to dig, and a hose somebody left by a hole. |
| **Pond and pit** | A pond on a hill, a pit below, and one bank between them. |
| **Hillside** | A long slope with a track up it, and room to cut your own. |
| **Ravine** | A stream in a gully. Ford it, fill it or block it. |
| **Landslide** | There's a road under there somewhere. |
| **Rising lake** | The lake is rising and the old bank has a gap in it. |
| **Dirt works** | A conveyor, a silo and a hole in the road. |
| **Big Dig** | About 20 metres of dirt and clay, with something shiny at the bottom. |

![An excavator and a dump truck full of dirt on the pit floor, surrounded by lost marbles](docs/screenshots/marbles.jpg)

## Controls

Pick a tool from the bar and use the mouse, or climb into a machine and drive.

| Key | Any machine |
|---|---|
| `W` `A` `S` `D` | Drive |
| `X` | Switch between bulldozer, excavator and dump truck |
| `T` | Flip the right way up |
| `C` | Overview camera. Press it again to see the whole park |
| `V` | Switch between the photo look and the plain one |
| `M` | Sound on or off |
| `G` | Open or close the silo you point at, or turn a hose on or off |
| `Ctrl`/`Cmd` + `Z` | Undo |

| Input | Excavator |
|---|---|
| Point | Move the bucket |
| Hold the mouse button | Dig |
| `Space` | Empty the bucket |

| Input | Dump truck |
|---|---|
| `Space` | Hold to tip the bed. Let go to bring it down |

| Key | Bulldozer |
|---|---|
| `F` / `R` | Blade down / up |
| `B` | Change blade: straight, U, angled or trencher |
| `Q` | Swing the angled blade to the other side |

The **Dig**, **Dump** and **Water** tools work straight from the pointer, with no machine needed. **Build** places ramps, bridges, conveyors and silos, and `E` turns them. It also has a **hose** that runs while you dig, and a **drain** to let the water out. **Move** picks up a machine, a hose or anything you built. Drag it where you want it, and press `E` to turn it. These tools and the excavator's bucket also work by touch, but driving needs a keyboard.

![The game screen, with the excavator carrying a full bucket beside the dump truck](docs/screenshots/interface.jpg)

## Under the hood

The ground is a grid of 256 × 256 columns, each holding rock, packed soil, loose soil and water. The simulation runs at a fixed 60 ticks per second, and the same inputs always give the same world.

- **[Three.js](https://threejs.org)** draws it, with custom shaders for the land and water.
- **[Rapier](https://rapier.rs)** handles the machines' rigid-body physics. Their tracks and wheels read the ground directly, so it can change on every tick.
- **The simulation is plain JavaScript** with no rendering or browser code in it, so it can be tested without a browser.

```sh
npm test        # soil and water balance, machines, maps and tick time
npm run build   # a static site in dist/
```

Want to change how it feels? Digging speed, blade sizes, engine power and camera settings are all in [`feel.js`](feel.js), and many have sliders in the game's Tuning panel. The design rules and known simplifications are in [`CLAUDE.md`](CLAUDE.md).

## Where it's going

Dirt Lab is an early experiment, built in small steps that can each be played. Water comes next: things that float, pipes, gates and a water wheel. The order of work is in [`ROADMAP.md`](ROADMAP.md). Your world is saved in your browser as you play, one for each map, so you can close the page and come back to it. Pressing Reset twice starts a map over.
