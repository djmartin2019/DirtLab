// Every value that decides how the lab feels. Edit here, or try values in the page's
// tuning panel first and then copy the ones you like into this file.
export const FEEL = {
  // Starting settings for the simulation. Each Sim keeps its own copy: see Sim.setTune().
  sim: {
    reposeDeg: 34,     // steepest slope loose soil can hold, degrees
    slumpRate: 0.22,   // share of the excess moved per pair of columns, per pass
    waterDamp: 0.996,  // share of the water flow kept each tick
    hoseRate: 1,       // m3/s out of a hose the player placed
    drainRate: 3,      // m3/s a drain can take
  },
  firmDeg: 45,         // steepest slope loose soil can hold once tracks have pressed it, degrees
  // Metres per tick at the centre of the brush (dump: m3 per tick, per m2 of brush radius squared).
  brush: { dig: 0.05, dump: 0.05, pour: 0.03 },
  clay: { dig: 0.35 },  // how fast the dig tool goes through clay, against dirt
  // The blades you can fit, metres. A full one holds a wedge: width x height^2 x fill, in m3.
  // deep: lowest the edge goes, against the bottom of the tracks. ahead: edge ahead of the dozer's centre.
  // drag: how hard its load pulls, against the straight blade. spillGap: how far past the end spilled soil lands.
  // angle: radians it is slanted, which sends all the spill to the trailing end.
  blades: {
    straight: { name: 'Straight blade', hint: 'Straight blade: the all-rounder. Cuts, carries and levels.',
      width: 3, height: 1, fill: 0.75, deep: -0.4, ahead: 2.2, drag: 1, spillGap: 0.5, angle: 0 },
    u: { name: 'U-blade', hint: 'U-blade: moves big loads of loose dirt. It cannot dig deep.',
      width: 3.6, height: 1.2, fill: 0.8, deep: -0.15, ahead: 2.2, drag: 0.65, spillGap: 0.5, angle: 0 },
    angled: { name: 'Angled blade', hint: 'Angled blade: throws dirt to one side, for roads and hillsides. Q swings it over.',
      width: 3.4, height: 0.8, fill: 0.5, deep: -0.3, ahead: 2.6, drag: 1, spillGap: 0.9, angle: 0.45 },
    trench: { name: 'Trencher', hint: 'Trencher: cuts a narrow ditch between the tracks. Good for leading water.',
      width: 1.2, height: 1, fill: 0.75, deep: -0.7, ahead: 2.2, drag: 1.6, spillGap: 1.2, angle: 0 },
  },
  blade: {
    fallRate: 3,       // m3/s off the front, over a drop
    bank: 1.6,         // tallest step the dozer can climb, or firm bank it can cut into where walls stand, metres
    letGo: 0.05,       // metres of reversing before the load is left behind
    swingRate: 1,      // radians per second, for the angled blade
  },
  // Conveyors. speed: m/s. rate: most soil it lifts, m3/s. hopper: m3 it holds under the grate before soil backs up.
  belt: { speed: 2, rate: 0.4, hopper: 5 },
  // Metres. wide: radius of the patch a hose wets, and of a drain. plug: depth of soil on a drain that stops it.
  hose: { wide: 1 }, drain: { wide: 1.1, plug: 0.25 },
  silo: { rate: 7 },   // m3/s through an open gate
  // Pieces a player can place, metres. steep: most a ramp or bridge may climb per metre. snap: how near ends must be to join.
  kit: { length: 14, rise: 3.5, span: 10, width: 4.6, steep: 0.33, snap: 2.5, beltLength: 16.5, beltRise: 7.6, beltSteep: 0.65, clearance: 4, capacity: 16 },
  // Dozer. Metres, kilograms, newtons, seconds.
  dozer: {
    start: { x: 16, z: 46, heading: 0 },
    speed: 2.5,        // top speed, m/s
    turnRate: 0.8,     // radians per second
    loadDrag: 24000,   // N of resistance per m3 on the blade
    engine: 40000,     // N per m/s below the asked speed. Lower means load and hills slow it more
    brake: 400000,     // the same, with no key held
    sideGrip: 200000,  // N per m/s of sideways slip
    friction: 0.9,
    antiTip: 600000,   // N m of help back toward level, growing past 45 degrees of tilt. 0 turns it off
    packing: 0.15,     // metres of loose soil the tracks firm up per metre rolled. One pass is about 3 m of track
    squeeze: 0.2,      // share of that pushed out sideways, which makes the ruts
    mass: 9000,
    length: 3, gauge: 2, trackWidth: 0.5, ride: 0.7, // ride: centre of mass above the bottom of the tracks
    bladeRate: 0.5,    // m/s, raising and lowering
    bladeUp: 0.8, bladeCarry: 0.25, // edge height against the tracks: raised, and where it drops its load
  },
  // Excavator. Same units. The tip is the bottom of the bucket.
  excavator: {
    speed: 2, turnRate: 0.7, engine: 60000, brake: 600000, sideGrip: 300000, friction: 0.9, antiTip: 900000, packing: 0.15, squeeze: 0.2,
    mass: 14000, length: 3.8, gauge: 2.4, trackWidth: 0.6, ride: 0.7,
    boom: 5.2, stick: 3.6, wrist: 1.1,           // lengths of the arm's parts. wrist: its end, above the tip
    foot: { x: 0.5, y: 0.75 },                   // where the boom is hinged, from the centre of mass
    near: 3,                                     // closest the bucket comes to the centre
    swingRate: 1.5, reachRate: 5, liftRate: 4,   // radians, metres and metres per second
    bucket: { length: 1.5, width: 1.8 },
    capacity: 2.5, digRate: 4, dumpRate: 8,      // m3, and m3 per second
    clear: 1.5,                                  // metres above the ground it carries at
    viewFrom: 0.55,                              // radians the camera sits to one side, so the arm does not hide the bucket
  },
  // Dump truck. Same units.
  truck: {
    speed: 4.5, engine: 20000, brake: 300000, sideGrip: 200000, friction: 0.9, antiTip: 900000, packing: 0.15, squeeze: 0.2,
    mass: 11000, length: 5.8, ride: 1.15,
    heavy: 0.6, stop: 0.8,                       // heavy: weight of a full load, over the truck's own. stop: hardest it brakes when empty, 1 is its own weight
    wheelbase: 3.1, gauge: 2.3, trackWidth: 0.7, // trackWidth: of a tyre
    wheel: 0.85, flat: 0.75,                     // radius of a wheel, and how much of it is flat on the ground
    lock: 0.52, steerRate: 1.6,                  // furthest the front wheels turn, radians, and how fast
    // The bed, in metres from the centre of mass. x runs forward: tail, back of the soil, front wall, end of the lip over the cab, nose.
    // y: floor, sides, and top, the highest point. half, wide: to the sides of the soil and of the truck. area: m2 the soil spreads over.
    bed: { capacity: 7.5, tail: -3.05, back: -2.9, front: 0.72, lip: 2.5, nose: 3.2, floor: 0.77, side: 1.97, top: 2.6, half: 1.35, wide: 1.56, area: 8.6,
      holds: 0.72, pour: 9,                      // holds: how upright it must be to keep its soil, 1 is level. pour: m3/s it loses when it is not
      // Tipping. hinge: what it turns about. rim: height of the tail's edge. tilt: as far as it goes, radians. raise, lower: radians/s.
      // slide, clear: how steep the floor is when soil starts to slide and when all of it has gone. slideRate: m3/s out of the back.
      hinge: { x: -2.3, y: 0.62 }, rim: 1.15, tilt: 0.95, raise: 0.5, lower: 0.7, slide: 0.35, clear: 0.7, slideRate: 3.5 },
  },
  // Picking things up by hand. lift: metres a machine is held above the ground. follow: how fast it catches up, per second.
  // rise, lower: m/s. room: metres round its middle that have to be free of posts.
  hand: { lift: 2.6, follow: 9, rise: 9, lower: 4.5, room: 2 },
  // The machines' finish, 0 to 1. gloss: how polished the enamel is. chips: paint worn off the edges. sand: soil clinging on.
  toys: { gloss: 0.68, chips: 0.4, sand: 0.6 },
  // Loudness, 0 to 1. parkOnJob, workFromBench: what is left of each at the far end of the zoom.
  sound: { volume: 0.7, parkOnJob: 0.16, workFromBench: 0.12,
    birds: 0.5, breeze: 0.4, insects: 0.16, mower: 0.16,
    engine: 0.5, rams: 0.16, tracks: 0.3, soil: 0.5, water: 0.5, belt: 0.05,
    other: 0.45 },     // share of its sound the machine you are not in makes
  // What flies about. Only drawn: none of it is soil, so none of it is in the books. 1 is normal, 0 is none.
  air: { dust: 1, exhaust: 1, crumbs: 1, wind: { x: 0.5, z: 0.25 } }, // wind: m/s
  camera: {
    start: { x: 31, y: 3, z: 31, yaw: 0.35, pitch: 0.78, dist: 62 },
    halfFov: 0.42,     // radians, vertical
    pitch: [0.2, 1.45],
    dist: [14, 110],
    bench: { dist: 205, pitch: 0.2, lens: 46, sharp: 3, lift: 26 }, // zoomed out past dist: the view from a bench. sharp: times wider the sharp part gets. lift: metres above the sand it looks
    opening: 5,        // seconds the first view takes to move in from the bench
    glide: 1.6,        // seconds C takes
    yawPerPixel: 0.006,
    pitchPerPixel: 0.005,
    zoomPerWheel: 0.001,
    clearance: 1.5,    // metres the view passes above the ground when a pit wall is in the way
    follow: { dist: 24, pitch: 0.5, height: 1, move: 5, turn: 1.6 }, // behind the dozer. move, turn: how fast it catches up, per second
  },
  // The photograph: a small world seen through a long lens. V turns it off.
  photo: {
    lens: 22,          // degrees, vertical. Smaller looks more like a miniature. The old look uses camera.halfFov
    blur: 0.75,        // 0 is none
    sharp: 12.5,       // metres in front of and behind the focus with no blur. More than the excavator's reach
    most: 0.016,       // widest blur, as a share of the picture's height
    atWork: 0.45,      // share of the blur kept when zoomed in to a machine
    falloff: 4,        // how soon blur builds up past the sharp part
    refocus: 4,        // how fast the focus catches up, per second
    sun: { x: -0.8, y: 0.55, z: -0.4 }, // toward the sun: lower is later in the day
    pixels: 1.5,       // most pixels drawn per point of the screen. Retina has 2, which costs more than it shows here
    shadowMap: 4096,   // pixels across. Halve it if shadows cost too much
  },
};

// Slider limits: [min, max, step]. Above 0.5 the slump rate overshoots and piles can oscillate.
export const RANGES = {
  dig: [0.01, 0.15, 0.005],
  reposeDeg: [15, 45, 1],
  slumpRate: [0.02, 0.45, 0.01],
  waterDamp: [0.95, 1, 0.001],
  hoseRate: [0.1, 4, 0.1],
  drainRate: [0.5, 10, 0.5],
  speed: [1, 6, 0.1],
  turnRate: [0.2, 2, 0.05],
  lock: [0.2, 0.8, 0.02],
  heavy: [0, 1.5, 0.05],
  loadDrag: [0, 40000, 1000],
  packing: [0, 0.5, 0.01],
  capacity: [0.5, 6, 0.1],
  digRate: [1, 12, 0.5],
  swingRate: [0.5, 4, 0.1],
  lens: [12, 48, 1],
  blur: [0, 2, 0.05],
  volume: [0, 1, 0.05],
  dust: [0, 3, 0.1],
};
