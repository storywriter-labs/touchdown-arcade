// Decides how sharp to draw on touch devices. If frames come slowly, it tries drawing fewer
// pixels, and goes back if that didn't help. For example, Low Power Mode holds an iPad to
// 30 frames a second however little there is to draw.
const WINDOW = 60; // frames to measure at a time
const SLOW = 0.024; // seconds a frame
const LOW = 1;

export function createSharpness(full) {
  let ratio = full;
  let sum = 0;
  let n = 0;
  let before = 0; // the slow frame time we're trying to improve on
  let settled = full <= LOW;
  return {
    // Give it each frame's time. It returns the new sharpness when that should change.
    frame(dt) {
      if (settled) return null;
      if (dt > 0.25) { // back from a break, not a slow frame
        sum = n = 0;
        return null;
      }
      sum += dt;
      n += 1;
      if (n < WINDOW) return null;
      const avg = sum / n;
      sum = n = 0;
      if (ratio === full) {
        if (avg <= SLOW) return null;
        before = avg;
        ratio = LOW;
        return ratio;
      }
      settled = true;
      if (avg < before * 0.85) return null;
      ratio = full;
      return ratio;
    },
  };
}
