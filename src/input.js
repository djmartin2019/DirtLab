// Mouse, touch and keyboard. Turns them into dig, dump and pour calls and camera moves.
import { SCENARIOS } from '../scenarios.js';
import { FEEL } from '../feel.js';
import { KIT, plan, nearestBuilt } from '../kit.js';

const $ = id => document.getElementById(id);
const KEYS = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF']);

export function createInput(canvas, sim, { dozer, excavator }, view, say, firstMap) {
  const { cam, pick } = view, feel = FEEL.camera;
  const rates = { ...FEEL.brush }; // the tuning panel changes this copy
  let tool = 'dig', using = null, last = null, hover = null, cursor = null, machine = dozer, aim = null;
  const pointers = new Map(), undo = [];

  function setTool(t) {
    tool = t;
    for (const b of document.querySelectorAll('[data-t]')) b.setAttribute('aria-pressed', b.dataset.t === t);
    if (t === 'dump') say(sim.bucket > 0.05 ? `Hold to drop soil. Piles settle at about ${sim.tune.reposeDeg}°.` : 'The bucket is empty. Dig first.');
    if (t === 'water') say('Hold to pour. Water runs to the lowest ground.');
    if (t === 'look') say('Drag to turn. Two fingers turn and zoom with any tool.');
    if (t === 'dig') say('Hold to dig. Steep banks will crumble.');
    if (t === 'arm') say('Point where to dig and hold. Space empties the bucket.');
    $('kit').hidden = t !== 'build'; $('size').parentNode.hidden = t === 'build' || t === 'arm';
    if (t === 'build') choose(piece);
  }
  $('tools').addEventListener('click', e => { if (e.target.dataset.t) setTool(e.target.dataset.t); });
  // ---------- building: choose a piece, turn it, and click where it goes
  let piece = 'ramp', quarter = 3, shown = null, stale = 0; // quarter: turns, see kit.js. 3 points away from the viewer
  for (const id of [...Object.keys(KIT), 'remove']) $('kit').insertBefore(Object.assign(document.createElement('button'), { textContent: KIT[id]?.name ?? 'Remove', id: 'k-' + id, onclick: () => choose(id) }), $('turn'));
  function choose(id) {
    piece = id; shown = null;
    for (const b of $('kit').children) if (b.id !== 'turn') b.setAttribute('aria-pressed', b.id === 'k-' + id);
    say(id === 'remove' ? 'Click a piece you placed to take it away. The map keeps its own.' : KIT[id].hint + (matchMedia('(hover:none)').matches ? ' Drag to aim, let go to place.' : ' E turns it.'));
  }
  const turnPiece = () => { quarter = (quarter + 1) % 4; shown = null; };
  $('turn').onclick = turnPiece;
  // What would be built, or removed, at the pointer: { pieces, ok, error, group }. Null when there is nothing to show.
  function planned() {
    const src = tool === 'build' ? using || hover : null, at = src && pick(src.x, src.y);
    if (!at) return shown = null;
    const x = Math.round(at.x * 2) / 2, z = Math.round(at.z * 2) / 2;
    if (shown && shown.x === x && shown.z === z && shown.on === sim.structures && stale++ < 20) return shown.pieces && shown; // look again now and then: the ground moves
    stale = 0;
    if (piece === 'remove') {
      const group = nearestBuilt(sim.structures, at.x, at.z);
      return (shown = { x, z, on: sim.structures, group, ok: false, pieces: group && sim.structures.filter(p => p.group === group) }).pieces && shown;
    }
    const p = plan(sim, piece, x, z, quarter, [dozer.pose(), excavator.pose()]);
    return shown = { x, z, on: sim.structures, pieces: p.pieces, ok: !p.error, error: p.error };
  }
  function construct() {
    stale = 99; const p = planned();
    if (piece === 'remove') { if (p) { pushUndo(); sim.demolish(p.group); say('Removed. Undo brings it back.'); } else say('Nothing of yours there.'); }
    else if (p?.error) say(p.error);
    else if (p) { pushUndo(); sim.build(p.pieces); say(`${KIT[piece].name} placed.`); }
    shown = null;
  }
  addEventListener('keydown', e => {
    if (e.target.closest?.('.lil-gui')) return; // typing a number in the tuning panel
    if (e.target.tagName === 'SELECT' && e.key.length === 1) { e.preventDefault(); e.target.blur(); } // letters drive; they must not pick from a list
    if (KEYS.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === 'KeyF' && !e.repeat && machine === dozer && !sim.blade.down) pushUndo(); // each push can be undone
      if (/Key[WASD]/.test(e.code) && !following) { following = true; settling = true; }
      held.add(e.code);
    }
    if (e.code === 'Space' && machine === excavator && !e.ctrlKey && !e.metaKey && !e.altKey) { // not a click on whichever button was used last
      e.preventDefault(); if (e.target !== document.body) e.target.blur?.();
      if (!e.repeat) emptyBucket();
    }
    if (e.key === 'x' && !e.repeat && !e.ctrlKey && !e.metaKey) board(machine === dozer ? excavator : dozer);
    if (e.key === 'b' && machine === dozer && !e.repeat && !e.ctrlKey && !e.metaKey) fitBlade(BLADES[(BLADES.indexOf(dozer.bladeId) + 1) % BLADES.length]);
    if (e.key === 'q' && machine === dozer && !e.repeat && !e.ctrlKey && !e.metaKey) { if (dozer.spec.angle) dozer.swing(); else say('Only the angled blade swings. Press B to change blade.'); }
    if (e.key === 't' && !e.repeat && !e.ctrlKey && !e.metaKey) $('flip').click();
    if (e.key === 'g' && !e.repeat && !e.ctrlKey && !e.metaKey && sim.silos.length) $('gate').click();
    if (e.key === 'e' && !e.ctrlKey && !e.metaKey && !e.repeat && tool === 'build') turnPiece();
    if (e.key === 'c' && !e.ctrlKey && !e.metaKey) overview();
    const t = { 1: 'dig', 2: 'dump', 3: 'water', 4: 'look', 5: 'build', 6: 'arm' }[e.key];
    if (t && (t !== 'arm' || machine === excavator)) setTool(t);
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); }
  });

  let map = firstMap;
  const BLADES = Object.keys(FEEL.blades);
  const save = () => ({ sim: sim.save(), dozer: dozer.save(), excavator: excavator.save(), map });
  // ---------- driving
  const held = new Set();
  let following = false, settling = false;
  const overview = () => { following = false; Object.assign(cam, feel.start, map.view); }; // some maps are higher up
  addEventListener('keyup', e => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  const axis = (plus, minus) => held.has(plus) - held.has(minus);
  const keys = () => ({ drive: axis('KeyW', 'KeyS'), turn: axis('KeyA', 'KeyD'), blade: axis('KeyR', 'KeyF') });
  // What a machine should do this tick. The one nobody is in just stands there.
  const controls = m => m !== machine ? {} : { ...keys(), aim, dig: !!aim && !!using };
  // Get into a machine.
  function board(m) {
    machine = m; following = settling = true; aim = null;
    const digger = m === excavator;
    $('machine').value = digger ? 'excavator' : 'dozer'; $('t-arm').hidden = $('empty').hidden = !digger; $('blade-type').hidden = digger;
    for (const e of document.querySelectorAll('[data-m]')) e.hidden = (e.dataset.m === 'excavator') !== digger;
    setTool(digger ? 'arm' : 'dig');
  }
  $('machine').onchange = () => { board($('machine').value === 'dozer' ? dozer : excavator); $('machine').blur(); };
  // The camera follows while the machine moves. Turning or zooming by hand takes over that part.
  function steerCamera(seconds) {
    const { drive, turn } = keys();
    if (following && (drive || turn || settling)) view.follow(machine, seconds, settling, !pointers.size || using);
    if (settling && Math.abs(cam.dist - feel.follow.dist) < 0.5 && Math.abs(cam.pitch - feel.follow.pitch) < 0.02) settling = false;
  }

  const pushUndo = () => { undo.push(save()); if (undo.length > 8) undo.shift(); $('undo').disabled = false; };
  $('undo').onclick = () => { if (undo.length) { const u = undo.pop(); sim.load(u.sim); dozer.load(u.dozer); excavator.load(u.excavator); $('blade-type').value = dozer.bladeId; if (u.map !== map) { showMap(u.map); overview(); } } $('undo').disabled = !undo.length; };
  // ---------- maps. Changing map can be undone like anything else.
  for (const m of SCENARIOS) $('map').add(new Option(m.name, m.id));
  function showMap(m) { map = m; $('map').value = m.id; history.replaceState(null, '', '#' + m.id); say(m.hint); } // the address remembers it
  function openMap(m) { sim.load(m.build().save()); dozer.place(m.start); excavator.place(m.digger); showMap(m); overview(); }
  $('map').onchange = () => { pushUndo(); openMap(SCENARIOS.find(m => m.id === $('map').value)); $('map').blur(); };
  showMap(map); overview();
  // ---------- blades
  for (const id of BLADES) $('blade-type').add(new Option(FEEL.blades[id].name, id));
  function fitBlade(id) { pushUndo(); dozer.fit(id); $('blade-type').value = id; say(FEEL.blades[id].hint); }
  $('blade-type').onchange = () => { fitBlade($('blade-type').value); $('blade-type').blur(); };
  $('flip').onclick = () => { pushUndo(); machine.flip(); };
  function emptyBucket() {
    if (sim.scoop.load <= 0) return say('The bucket is empty. Point where to dig and hold.');
    pushUndo(); excavator.empty();
  }
  $('empty').onclick = emptyBucket;
  $('gate').onclick = () => {
    if (!sim.silos.some(o => o.held > 0)) return say('The silo is empty. Push dirt onto the grate to fill it.');
    pushUndo(); sim.gate(); $('gate').blur();
  };
  $('reset').onclick = () => { pushUndo(); openMap(map); };

  const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
  const turn = (dx, dy) => { settling = false; cam.yaw -= dx * feel.yawPerPixel; cam.pitch = clamp(cam.pitch + dy * feel.pitchPerPixel, feel.pitch); };
  const zoom = f => { settling = false; cam.dist = clamp(cam.dist * f, feel.dist); };

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * feel.zoomPerWheel)); }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) { using = null; return; }
    if (tool !== 'look' && e.button === 0) { using = { x: e.clientX, y: e.clientY, at: performance.now(), saved: false }; last = null; }
  });
  canvas.addEventListener('pointermove', e => {
    hover = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pointers.size === 2) {
      const o = [...pointers].find(([k]) => k !== e.pointerId)[1];
      const before = Math.hypot(p.x - o.x, p.y - o.y), after = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (after > 10) zoom(before / after);
      turn(dx / 2, dy / 2);
    } else if (using) { using.x = e.clientX; using.y = e.clientY; }
    else turn(dx, dy);
    p.x = e.clientX; p.y = e.clientY;
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { if (t === 'pointerup' && using && tool === 'build') construct(); pointers.delete(e.pointerId); using = null; });
  canvas.addEventListener('pointerleave', () => { hover = null; });

  const radius = () => tool === 'arm' ? FEEL.excavator.bucket.width / 2 : +$('size').value;
  // Called once per simulation tick, before the step.
  function act(now) {
    const src = using || hover, r = radius();
    aim = null;
    if (tool === 'arm') { // the ring shows where the bucket will really go
      aim = src ? pick(src.x, src.y) : null; cursor = aim && excavator.nearest(aim);
      if (using && !using.saved) { pushUndo(); using.saved = true; }
      return;
    }
    cursor = src && tool !== 'look' && tool !== 'build' ? pick(src.x, src.y) : null;
    if (!using || !cursor || now - using.at < 70) return; // short wait, so a second finger can join
    if (!using.saved) { pushUndo(); using.saved = true; }
    const a = last || cursor, steps = Math.max(1, Math.ceil(Math.hypot(cursor.x - a.x, cursor.z - a.z) / (r * 0.4)));
    for (let i = 1; i <= steps; i++) {
      const x = a.x + (cursor.x - a.x) * i / steps, z = a.z + (cursor.z - a.z) * i / steps;
      if (tool === 'dig') sim.dig(x, z, r, rates.dig / Math.sqrt(steps));
      if (tool === 'dump') sim.dump(x, z, r, rates.dump * r * r / steps);
      if (tool === 'water') sim.water.pour(x, z, r, rates.pour / steps);
    }
    if (tool === 'dump' && sim.bucket <= 0) say('The bucket is empty. Dig first.');
    last = cursor;
  }

  return { act, planned, controls, get machine() { return machine; }, get map() { return map; }, get following() { return following; }, steerCamera, rates, radius, get cursor() { return cursor; } };
}
