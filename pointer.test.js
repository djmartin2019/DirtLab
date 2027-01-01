import test from 'node:test';
import assert from 'node:assert';
import { Pointer } from './src/pointer.js';

// A canvas that only passes events on, and a camera that counts how often it is turned.
function setup(holds) {
  const on = {}, canvas = { addEventListener: (type, fn) => { on[type] = fn; }, setPointerCapture() {} }, seen = { turns: 0, ended: 0 };
  const pointer = new Pointer(canvas, { turn() { seen.turns++; }, zoom() {} }, { holds: () => holds, released: () => { seen.ended++; } });
  const send = (type, x, buttons, more = {}) => on[type]({ pointerId: 1, pointerType: 'mouse', button: 0, buttons, clientX: x, clientY: 0, ...more });
  return { pointer, seen, send };
}
test('pointer: dragging turns the camera until the button comes up', () => {
  const { pointer, seen, send } = setup(false); send('pointerdown', 0, 1); send('pointermove', 20, 1); assert.ok(pointer.steering); assert.strictEqual(seen.turns, 1); send('pointerup', 20, 0); assert.ok(!pointer.steering);
});
test('pointer: if the release never arrives, the next move lets go of the camera and does not turn it', () => {
  const { pointer, seen, send } = setup(false); send('pointerdown', 0, 1); send('pointermove', 20, 1); send('pointermove', 90, 0); assert.ok(!pointer.steering, 'still has hold of it'); assert.strictEqual(seen.turns, 1);
});
test('pointer: a tool stops too when its release never arrives', () => {
  const { pointer, seen, send } = setup(true); send('pointerdown', 0, 1); assert.ok(pointer.held); send('pointermove', 30, 0); assert.strictEqual(pointer.held, null); assert.strictEqual(seen.ended, 1);
});
test('pointer: losing the capture, or the window, lets go', () => {
  for (const how of ['lostpointercapture', 'window']) { const { pointer, send } = setup(false); send('pointerdown', 0, 1); if (how === 'window') pointer.drop(); else send(how, 0, 1); assert.ok(!pointer.steering, how); }
});
test('pointer: fingers on the glass are left alone', () => {
  const { pointer, seen, send } = setup(false), finger = { pointerType: 'touch' }; send('pointerdown', 0, 1, finger); send('pointermove', 20, 1, finger); assert.ok(pointer.steering); assert.strictEqual(seen.turns, 1);
});
