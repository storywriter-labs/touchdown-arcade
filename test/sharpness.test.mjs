import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharpness } from '../src/sharpness.js';

// Runs for a while on a pretend device and returns the sharpness it ends up with.
function settle(frameTime, frames = 1000) {
  const s = createSharpness(1.5);
  let ratio = 1.5;
  for (let i = 0; i < frames; i++) ratio = s.frame(frameTime(ratio)) ?? ratio;
  return ratio;
}

test('a fast device stays sharp', () => assert.equal(settle(() => 1 / 60), 1.5));
test('a device that draws too slowly gets fewer pixels', () => assert.equal(settle((r) => 0.02 * r * r), 1));
test('a very slow device gets fewer pixels too', () => assert.equal(settle((r) => 0.06 * r * r), 1));
test('a device held to 30 frames a second stays sharp', () => assert.equal(settle(() => 1 / 30), 1.5));
test('coming back from a break is not a slow frame', () => {
  let i = 0;
  assert.equal(settle(() => (++i % 50 ? 1 / 60 : 5)), 1.5);
});
