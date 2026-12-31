# Prompt 1: move the renderer to Three.js

Read CLAUDE.md, sim.js and sim.test.js first.

Set up a Vite project that renders this simulation with Three.js. Keep the physics in sim.js unchanged apart from converting it to an ES module, and keep every test passing. Port the look of index.html: terrain, cutaway walls, water, falling soil, brush ring, and the same mouse and touch controls.

Then add a debug panel with sliders for dig rate, angle of repose, slump rate and water damping, so I can tune the feel by hand.

Before writing code, give me a short plan and tell me anything in CLAUDE.md you disagree with. When you finish, run the tests, take a screenshot of the page, and report milliseconds per tick.

# Prompt 2: the bulldozer

Read CLAUDE.md. Add a bulldozer using Rapier for the chassis.

Start with the blade alone, in sim.js, with tests and no vehicle:

- The blade is a line segment with a height and a direction.
- As it moves, it takes soil above its bottom edge, carries up to a capacity, and spills the excess off both sides.
- Carried soil is a new term in soil(), so reconciliation still holds on every tick.

Tests to write first: a pass over flat ground at zero depth moves nothing; a pass 10 cm deep over 10 m removes the expected volume; a full blade spills; and the books balance on every tick.

Once those pass, attach the blade to a drivable vehicle. The ground must slow the vehicle in proportion to the load on the blade. Stop there and let me drive it.
