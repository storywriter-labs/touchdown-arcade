// Game rules. No graphics in here, so it can be tested on its own.
// Units are yards and seconds. x runs across the field (0..53.3),
// y runs downfield (0 = own goal line, 100 = the goal line we attack).

export const FIELD = { W: 53.3, GOAL: 100, BACK: 110 };
export const PLAYS_PER_GAME = 10;
export const POINTS = { catch: 10, contested: 10, perYard: 1, touchdown: 50 };

// Running back plays. There is no catch, so yards count double.
export const RUN_POINTS = { perYard: 2, broken: 10, longRun: 10, touchdown: 50 };
export const LONG_RUN = 10;

// Cornerback plays. You score by keeping the ball away from the receiver.
// A catch still pays a little if you stop him quickly: stop minus the yards he gained.
export const COVER_POINTS = { incomplete: 20, breakup: 30, interception: 60, perYard: 1, touchdown: 50, stop: 12 };

// The routes the computer's receiver can run. Each leg lasts until the given second.
// x is toward the middle of the field (minus is toward the sideline), y is downfield.
const ROUTES = [
  { name: 'go', legs: [{ until: 1.3, x: 0, y: 1 }, { until: 99, x: 0.08, y: 1 }] },
  { name: 'slant', legs: [{ until: 0.6, x: 0, y: 1 }, { until: 99, x: 0.8, y: 0.6 }] },
  { name: 'in', legs: [{ until: 1.3, x: 0, y: 1 }, { until: 99, x: 1, y: 0.05 }] },
  { name: 'out', legs: [{ until: 1.2, x: 0, y: 1 }, { until: 99, x: -1, y: 0.1 }] },
  { name: 'post', legs: [{ until: 1.4, x: 0, y: 1 }, { until: 99, x: 0.55, y: 0.83 }] },
  { name: 'comeback', legs: [{ until: 1.5, x: 0, y: 1 }, { until: 2.3, x: -0.3, y: -0.8 }, { until: 99, x: 0, y: 0 }] },
  { name: 'out and up', legs: [{ until: 1, x: 0, y: 1 }, { until: 1.5, x: -1, y: 0.1 }, { until: 99, x: 0.1, y: 1 }] },
];

const COVER_SPEED = 8.9;
const DIVE_TIME = 0.3;
const DIVE_SPEED = 10.5;
const DIVE_REACH = 1.7;
const WR_SPEED = 8.6;
const WR_ACCEL = 30;
const BALL_SPEED = 23;
const AUTO_THROW = 4.5;
const LEAP_TIME = 0.5;
const LEAP_COOLDOWN = 0.5;
const REACH = 1.4;
const LEAP_REACH = 2.5;
const CB_REACH = 1.2;
// How hard it is to get away as a running back. 'holds' is the chance a tackler stays with
// you through a juke, and 'learns' adds to it by the last play. 'faster' is extra speed for
// every defender, in yards a second.
export const RUSH = { holds: 0.1, learns: 0.2, faster: 0.2 };
// Seconds the offense waits before the snap when you're the cornerback. It's never the same twice.
export const SNAP_WAIT = { min: 1.2, max: 3.8 };
const ROOM = 1.2; // how close a blocker may get to his own runner

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// mode: 'wr' (wide receiver), 'rb' (running back) or 'cb' (cornerback).
// You control g.cb as a cornerback, and g.wr otherwise.
export function createGame(rng = Math.random, mode = 'wr') {
  const g = {
    rng,
    mode,
    phase: 'title', // title, presnap, route, air, handoff, run, return, dead, gameover
    events: [],
  };
  resetGame(g);
  g.phase = 'title';
  return g;
}

export function resetGame(g) {
  g.play = 0;
  g.score = 0;
  g.catches = 0;
  g.touchdowns = 0;
  g.broken = 0;
  g.stops = 0;
  g.picks = 0;
  g.streak = 0;
  g.yards = 0;
  g.log = [];
  nextPlay(g);
}

export function nextPlay(g) {
  if (g.play >= PLAYS_PER_GAME) {
    g.phase = 'gameover';
    g.events.push('gameover');
    return;
  }
  g.play += 1;
  // The corner gets a little better every play.
  g.level = (g.play - 1) / (PLAYS_PER_GAME - 1);
  // Spot varies so the field and the goal line feel different each time.
  g.los = [50, 65, 40, 80, 60, 72, 45, 85, 55, 70][g.play - 1];
  const side = g.rng() < 0.5 ? -1 : 1;
  const x = FIELD.W / 2 + side * 15;
  g.wr = { x, y: g.los - 0.8, vx: 0, vy: 0, leap: 0, leapCd: 0, juke: 0, jukeCd: 0, stun: 0 };
  g.cb = { x: x - side * 0.5, y: g.los + 6, vx: 0, vy: 0, stun: 0, leap: 0, leapCd: 0, juke: 0, jukeCd: 0, dive: 0 };
  // The safety waits deep. He only comes up to tackle.
  g.fs = { x: FIELD.W / 2 + side * 4, y: Math.min(g.los + 17, FIELD.BACK - 3), vx: 0, vy: 0, stun: 0, leap: 0 };
  g.qb = { x: FIELD.W / 2, y: g.los - 5, throwT: -1 };
  g.ball = { x: g.qb.x, y: g.qb.y, z: 1.2, held: 'qb' };
  g.hist = [];
  g.t = 0;
  g.result = null;
  g.tackler = null;
  g.contested = false;
  g.brokenNow = 0;
  g.defs = [g.cb, g.fs];
  g.blockers = [];
  g.chasers = []; // the quarterback and linemen, once you intercept a pass
  if (g.mode === 'cb') {
    g.route = ROUTES[Math.floor(g.rng() * ROUTES.length)];
    g.inside = -side;
    g.wrJuked = false;
    g.snapIn = SNAP_WAIT.min + g.rng() * (SNAP_WAIT.max - SNAP_WAIT.min);
  }
  if (g.mode === 'rb') setUpRun(g, side);
  g.phase = 'presnap';
}

// Five linemen and a receiver block for the runner. Each one picks a defender,
// holds him for a while and shoves him away from the hole.
function setUpRun(g, side) {
  const mid = FIELD.W / 2;
  const { los, level, rng } = g;
  const man = (id, x, y, speed, read) => ({ id, x, y, vx: 0, vy: 0, stun: 0, leap: 0, speed: speed + RUSH.faster, read, eng: false });
  g.wr.x = mid;
  g.wr.y = los - 7.5;
  g.qb.y = los - 4.2;
  g.ball.y = g.qb.y;
  g.hole = mid + [-4.4, -1.9, 0, 1.9, 4.4][Math.floor(rng() * 5)];
  const line = [-2.85, -0.95, 0.95, 2.85].map((dx, i) => man(`dl${i}`, mid + dx, los + 0.8, 6.2 + level * 0.4, 0));
  const backers = [-3.4, 3.4].map((dx, i) => man(`lb${i}`, mid + dx, los + 4.8, 7.4 + level * 0.4, 0.5 - level * 0.2));
  g.cb = man('cb', mid + side * 14.5, los + 5, 8.5 + level * 0.3, 0.7);
  g.fs = man('fs', mid - side * 3, Math.min(los + 15, FIELD.BACK - 3), 7.9 + level * 0.4, 0.6 - level * 0.2);
  g.defs = [...line, ...backers, g.cb, g.fs];
  // The center climbs to the linebacker nearest the hole.
  const climb = Math.abs(g.hole - backers[0].x) < Math.abs(g.hole - backers[1].x) ? 4 : 5;
  const block = (x, y, target, min, extra) => ({ x, y, vx: 0, vy: 0, target, on: false, done: false, hold: min + rng() * extra - level * 0.5 });
  g.blockers = [
    block(mid - 3.2, los - 0.8, 0, 1.6, 1.8),
    block(mid - 1.6, los - 0.8, 1, 1.6, 1.8),
    block(mid, los - 0.8, climb, 0.9, 1.4),
    block(mid + 1.6, los - 0.8, 2, 1.6, 1.8),
    block(mid + 3.2, los - 0.8, 3, 1.6, 1.8),
    block(mid + side * 14.5, los - 0.8, 6, 1.0, 1.8),
  ];
}

// How open the receiver is, in yards.
export function separation(g) {
  return dist(g.wr, g.cb);
}

function accelerate(p, tx, ty, accel, dt) {
  const dx = tx - p.vx;
  const dy = ty - p.vy;
  const d = Math.hypot(dx, dy);
  const m = Math.min(d, accel * dt);
  if (d > 1e-6) {
    p.vx += (dx / d) * m;
    p.vy += (dy / d) * m;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

function steer(p, tx, ty, speed, accel, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const s = Math.min(speed, d * 7);
  accelerate(p, d > 1e-6 ? (dx / d) * s : 0, d > 1e-6 ? (dy / d) * s : 0, accel, dt);
}

function throwBall(g) {
  const { wr, qb } = g;
  // Lead the receiver: aim at where he will be if he keeps running.
  let T = dist(qb, wr) / BALL_SPEED;
  let tx = wr.x;
  let ty = wr.y;
  for (let i = 0; i < 6; i++) {
    tx = clamp(wr.x + wr.vx * T, 1.5, FIELD.W - 1.5);
    ty = clamp(wr.y + wr.vy * T, 1, FIELD.BACK - 1.5);
    T = Math.max(0.7, Math.hypot(tx - qb.x, ty - qb.y) / BALL_SPEED);
  }
  const err = 0.4 + T * 0.45;
  tx = clamp(tx + (g.rng() * 2 - 1) * err, 1, FIELD.W - 1);
  ty = clamp(ty + (g.rng() * 2 - 1) * err, 1, FIELD.BACK - 1);
  g.pass = { sx: qb.x, sy: qb.y, tx, ty, T, t: 0, arc: 1.2 + T * T * 1.3 };
  g.ball.held = null;
  qb.throwT = 0;
  g.phase = 'air';
  g.events.push('throw');
}

function finishRun(g, kind, text) {
  const gained = Math.round(Math.min(g.wr.y, FIELD.GOAL) - g.los);
  let points = Math.max(0, gained) * RUN_POINTS.perYard + g.brokenNow * RUN_POINTS.broken;
  if (gained >= LONG_RUN) points += RUN_POINTS.longRun;
  if (kind === 'touchdown') {
    points += RUN_POINTS.touchdown;
    g.touchdowns += 1;
  }
  g.yards += gained;
  g.score += points;
  g.result = { kind, text, points, gained, broken: g.brokenNow };
  g.log.push(kind);
  g.deadT = 0;
  g.phase = 'dead';
  g.events.push(kind);
}

function finishCover(g, kind, text) {
  const P = COVER_POINTS;
  const picked = g.ball.held === 'cb';
  const caught = g.ball.held === 'wr';
  const gained = caught ? Math.round(Math.min(g.wr.y, FIELD.GOAL) - g.los) : 0;
  const returned = picked ? Math.max(0, Math.round(g.pickY - Math.max(0, g.cb.y))) : 0;
  let points = 0;
  if (picked) {
    points = P.interception + returned * P.perYard + (kind === 'touchdown' ? P.touchdown : 0);
    g.picks += 1;
    if (kind === 'touchdown') g.touchdowns += 1;
  } else if (!caught) points = P[kind];
  // Only your own tackle earns stop points, not the safety's.
  else if (kind === 'tackle' && g.tackler === 'cb') points = clamp(P.stop - gained, 0, P.stop);
  if (!caught) g.stops += 1;
  g.yards += gained;
  g.score += points;
  g.result = { kind, text, points, gained, returned, picked };
  g.log.push(kind);
  g.deadT = 0;
  g.phase = 'dead';
  g.events.push(kind);
}

function finish(g, kind, text) {
  if (g.mode === 'cb') return finishCover(g, kind, text);
  if (g.mode === 'rb') return finishRun(g, kind, text);
  const caught = g.caughtAt != null;
  let points = 0;
  let gained = 0;
  if (caught) {
    gained = Math.max(0, Math.round(Math.min(g.wr.y, FIELD.GOAL) - g.los));
    points = POINTS.catch + gained * POINTS.perYard;
    if (g.contested) points += POINTS.contested;
    if (kind === 'touchdown') points += POINTS.touchdown;
    g.catches += 1;
    g.yards += gained;
    g.streak += 1;
    if (kind === 'touchdown') g.touchdowns += 1;
  } else {
    g.streak = 0;
  }
  g.score += points;
  g.result = { kind, text, points, gained, contested: caught && g.contested };
  g.log.push(kind);
  g.caughtAt = null;
  g.deadT = 0;
  g.phase = 'dead';
  g.events.push(kind);
}

function resolveCatch(g) {
  const { wr, cb, ball } = g;
  const dW = dist(wr, ball);
  const dC = dist(cb, ball);
  const leaping = wr.leap > 0;
  const wrIn = dW <= (leaping ? LEAP_REACH : REACH);
  const cbIn = dC <= CB_REACH + g.level * 0.3 && cb.stun <= 0;
  if (cbIn) cb.leap = LEAP_TIME;

  let got = wrIn;
  if (wrIn && cbIn) {
    const chance = 0.35 + (dC - dW) * 0.15 + (leaping ? 0.35 : 0) - g.level * 0.1;
    got = g.rng() < clamp(chance, 0.1, 0.9);
  }
  if (got) {
    g.contested = cbIn;
    g.caughtAt = g.t;
    ball.held = 'wr';
    g.events.push('catch');
    if (wr.y >= FIELD.GOAL) return finish(g, 'touchdown', 'TOUCHDOWN!');
    g.phase = 'run';
    g.runT = 0;
    return;
  }
  if (cbIn) {
    if (g.rng() < (wrIn ? 0.25 : 0.4)) {
      ball.held = 'cb';
      return finish(g, 'interception', 'INTERCEPTED!');
    }
    return finish(g, 'breakup', 'BROKEN UP!');
  }
  finish(g, 'incomplete', 'INCOMPLETE');
}

// input: { x: -1..1 (left/right), y: -1..1 (downfield is +), action: pressed this step }
export function step(g, input, dt) {
  const { wr, cb, fs, qb, ball } = g;

  if (g.phase === 'title' || g.phase === 'gameover') {
    if (input.action) {
      resetGame(g);
      g.events.push('start');
    }
    return;
  }
  if (g.phase === 'presnap') {
    // The other team snaps the ball when you play cornerback, so your button does nothing yet.
    if (g.mode === 'cb') g.snapIn -= dt;
    if (g.mode === 'cb' ? g.snapIn <= 0 : input.action) {
      g.phase = g.mode === 'rb' ? 'handoff' : 'route';
      g.events.push('snap');
    }
    return;
  }

  g.t += dt;
  for (const k of ['leap', 'leapCd', 'juke', 'jukeCd']) wr[k] = Math.max(0, wr[k] - dt);
  for (const p of g.defs) {
    p.stun = Math.max(0, p.stun - dt);
    p.leap = Math.max(0, p.leap - dt);
  }
  for (const p of g.chasers) p.stun = Math.max(0, p.stun - dt);
  if (g.mode === 'cb') {
    wr.stun = Math.max(0, wr.stun - dt);
    for (const k of ['leapCd', 'juke', 'jukeCd']) cb[k] = Math.max(0, cb[k] - dt);
  }
  if (qb.throwT >= 0) qb.throwT += dt;

  if (g.phase === 'dead') {
    g.deadT += dt;
    for (const p of [wr, ...g.defs, ...g.blockers, ...g.chasers]) accelerate(p, 0, 0, 14, dt);
    if (ball.held === null) {
      ball.z = Math.max(0.15, ball.z - 6 * dt);
    } else {
      carryBall(g);
    }
    if (input.action && g.deadT > 0.7) nextPlay(g);
    return;
  }

  // --- your player ---
  let ix = input.x;
  let iy = input.y;
  const im = Math.hypot(ix, iy);
  if (im > 1) {
    ix /= im;
    iy /= im;
  }
  if (g.mode === 'cb') return stepCover(g, ix, iy, input.action, dt);
  const top = g.phase === 'run' ? WR_SPEED * 0.92 : WR_SPEED;
  accelerate(wr, ix * top, iy * top, WR_ACCEL, dt);
  if (g.phase !== 'run') {
    wr.x = clamp(wr.x, 0.6, FIELD.W - 0.6);
    wr.y = clamp(wr.y, 0.5, FIELD.BACK - 0.6);
  }

  if (g.mode === 'rb') return stepRush(g, ix, input.action, dt);

  // The corner sees the receiver slightly late. Sharp cuts beat him.
  g.hist.push({ t: g.t, x: wr.x, y: wr.y, vx: wr.vx, vy: wr.vy });
  const react = 0.26 - g.level * 0.1;
  while (g.hist.length > 1 && g.hist[1].t <= g.t - react) g.hist.shift();
  const seen = g.hist[0];
  const cbTop = cb.stun > 0 ? 1.5 : 8.9 + g.level * 0.4;
  // He guesses you keep going the same way, so a straight line never fools him.
  const guess = react;

  if (g.phase === 'route') {
    // Off coverage: hold a cushion over the top, then run with him.
    const cushion = clamp(4 - g.t * 1.4, 0.8, 4);
    steer(cb, seen.x + seen.vx * guess, Math.max(seen.y + seen.vy * guess + cushion, g.los + 1), cbTop, 30, dt);
    cb.y = Math.min(cb.y, FIELD.BACK - 0.6);
    qb.y = Math.max(g.los - 8, qb.y - 2.4 * dt);
    ball.x = qb.x + 0.3;
    ball.y = qb.y;
    if ((input.action && g.t > 0.5) || g.t >= AUTO_THROW) throwBall(g);
    return;
  }

  if (g.phase === 'air') {
    const p = g.pass;
    const k = flyBall(g, dt);
    if (input.action) leap(g, wr);
    if (p.t > 0.5) steer(fs, p.tx, p.ty + 4, 7, 16, dt);
    if (p.t < react + 0.15) {
      steer(cb, seen.x + seen.vx * guess, seen.y + seen.vy * guess + 0.8, cbTop, 30, dt);
    } else {
      steer(cb, p.tx, p.ty, cbTop, 30, dt);
    }
    if (k >= 1) resolveCatch(g);
    return;
  }

  if (g.phase === 'run') {
    g.runT += dt;
    carryBall(g);
    if (input.action) juke(g, wr, g.defs, ix);
    for (const p of [cb, fs]) {
      const lead = clamp(dist(wr, p) / 10, 0, 1.2);
      const top = p.stun > 0 ? 1.5 : p === cb ? cbTop + 0.2 : 8.2 + g.level * 0.3;
      steer(p, wr.x + wr.vx * lead, wr.y + wr.vy * lead, top, 20, dt);
    }
    checkTackles(g, () => 1.0);
  }
}

// Moves the ball along the pass and returns how far through it is, 0 to 1.
function flyBall(g, dt) {
  const { pass: p, ball } = g;
  p.t += dt;
  const k = Math.min(1, p.t / p.T);
  ball.x = p.sx + (p.tx - p.sx) * k;
  ball.y = p.sy + (p.ty - p.sy) * k;
  ball.z = 2.1 + (1.7 - 2.1) * k + 4 * p.arc * k * (1 - k);
  return k;
}

function leap(g, who) {
  if (who.leap > 0 || who.leapCd > 0) return;
  who.leap = LEAP_TIME;
  who.leapCd = LEAP_TIME + LEAP_COOLDOWN;
  g.events.push('leap');
}

function juke(g, who, foes, ix) {
  if (who.jukeCd > 0) return;
  who.juke = 0.35;
  who.jukeCd = 1.4;
  let near = foes[0];
  for (const d of foes) {
    d.wise = false; // everyone can fall for a new juke
    if (dist(who, d) < dist(who, near)) near = d;
  }
  // Running mostly straight ahead, you cut away from him. A thumbstick is never perfectly straight.
  const dir = Math.abs(ix) > 0.35 ? Math.sign(ix) : who.x < near.x ? -1 : 1;
  who.vx += dir * 5;
  g.events.push('juke');
}

// ---------- cornerback ----------
function stepCover(g, ix, iy, action, dt) {
  const { wr, cb, fs, qb, ball } = g;
  const speed = 8.1 + g.level * 0.5; // the receiver's

  // You. A dive can't be steered, and missing leaves you on the ground.
  if (cb.dive > 0) {
    cb.x += cb.vx * dt;
    cb.y += cb.vy * dt;
    cb.dive = Math.max(0, cb.dive - dt);
    if (cb.dive === 0) cb.stun = 0.8;
  } else if (cb.stun > 0) accelerate(cb, 0, 0, 20, dt);
  else {
    const top = g.phase === 'return' ? COVER_SPEED * 0.92 : COVER_SPEED;
    accelerate(cb, ix * top, iy * top, WR_ACCEL, dt);
  }
  if (g.phase !== 'return') {
    cb.x = clamp(cb.x, 0.6, FIELD.W - 0.6);
    cb.y = clamp(cb.y, g.phase === 'route' ? g.los + 0.6 : 0.6, FIELD.BACK - 0.6);
  }

  if (g.phase === 'route') {
    const { legs } = g.route;
    const leg = legs.find((l) => g.t < l.until);
    let mx = leg.x * g.inside;
    let my = leg.y;
    // Turn up the sideline, or along the back of the end zone, before running out of room.
    if ((wr.x < 3 && mx < 0) || (wr.x > FIELD.W - 3 && mx > 0)) { mx = 0; my = 1; }
    if (wr.y > FIELD.BACK - 4 && my > 0) { mx = g.inside; my = 0; }
    accelerate(wr, mx * speed, my * speed, 26, dt);
    qb.y = Math.max(g.los - 8, qb.y - 2.4 * dt);
    ball.x = qb.x + 0.3;
    ball.y = qb.y;
    // The quarterback waits for the last cut, then settles for less and less room.
    const ready = Math.max(1.2, legs[legs.length - 2].until + 0.3);
    const room = 3 - (g.t - ready) * 1.2;
    if (g.t >= ready && (separation(g) > room || g.t >= AUTO_THROW)) throwBall(g);
  } else if (g.phase === 'air') {
    const p = g.pass;
    const k = flyBall(g, dt);
    if (action) leap(g, cb);
    steer(wr, p.tx, p.ty, speed, 26, dt);
    if (p.T - p.t < 0.25 && separation(g) < 3) leap(g, wr);
    if (p.t > 0.5) steer(fs, p.tx, p.ty + 4, 7, 16, dt);
    if (k >= 1) resolveCover(g);
  } else if (g.phase === 'run') runAfterCatch(g, ix, iy, action, speed, dt);
  else if (g.phase === 'return') runBack(g, ix, action, dt);

  // Nobody runs through anybody while the ball is in play.
  if (g.phase === 'route' || g.phase === 'air') {
    const d = separation(g);
    if (d < 0.8 && d > 1e-6) {
      cb.x = wr.x + ((cb.x - wr.x) / d) * 0.8;
      cb.y = wr.y + ((cb.y - wr.y) / d) * 0.8;
    }
  }
}

function resolveCover(g) {
  const { wr, cb, ball } = g;
  const dW = dist(wr, ball);
  const dC = dist(cb, ball);
  const up = cb.leap > 0;
  const wrIn = dW <= (wr.leap > 0 ? 2 : REACH);
  const cbIn = dC <= (up ? 2.2 : CB_REACH);
  const edge = dW - dC; // above zero when you are the closer one
  if (cbIn) {
    const stop = !wrIn ? 1 : clamp((up ? 0.8 : 0.3) + edge * 0.2 - g.level * 0.1, 0.1, 0.95);
    if (g.rng() < stop) {
      if (g.rng() < (up ? clamp(0.38 + edge * 0.3, 0.1, 0.8) : 0.05)) return intercept(g);
      return finish(g, 'breakup', 'KNOCKED DOWN!');
    }
  }
  if (!wrIn) return finish(g, 'incomplete', 'INCOMPLETE');
  ball.held = 'wr';
  g.events.push('catch');
  if (wr.y >= FIELD.GOAL) return finish(g, 'allowed', 'TOUCHDOWN');
  g.phase = 'run';
  g.runT = 0;
}

function runAfterCatch(g, ix, iy, action, speed, dt) {
  const { wr, cb, fs } = g;
  g.runT += dt;
  carryBall(g);
  const near = separation(g) < dist(wr, fs) ? cb : fs;
  let mx = 0;
  if (near.y > wr.y - 1 && dist(wr, near) < 8) mx = near.x > wr.x ? -0.6 : 0.6;
  if (wr.x < 3) mx = 0.4;
  if (wr.x > FIELD.W - 3) mx = -0.4;
  const m = Math.hypot(mx, 1);
  accelerate(wr, (mx / m) * speed * 0.92, (1 / m) * speed * 0.92, 26, dt);
  // Once a play, he may try to shake you. A dive still brings him down.
  if (!g.wrJuked && g.runT > 0.3 && separation(g) < 1.8) {
    g.wrJuked = true;
    if (g.rng() < 0.2 + g.level * 0.3) juke(g, wr, [cb], 0);
  }
  if (action && cb.dive <= 0 && cb.stun <= 0) {
    const d = Math.hypot(ix, iy);
    const ux = d > 0.1 ? ix / d : (wr.x - cb.x) / (separation(g) || 1);
    const uy = d > 0.1 ? iy / d : (wr.y - cb.y) / (separation(g) || 1);
    cb.dive = DIVE_TIME;
    cb.vx = ux * DIVE_SPEED;
    cb.vy = uy * DIVE_SPEED;
    g.events.push('dive');
  }
  if (fs.stun <= 0) {
    const lead = clamp(dist(wr, fs) / 10, 0, 1.2);
    steer(fs, wr.x + wr.vx * lead, wr.y + wr.vy * lead, 7.9, 18, dt);
  }

  if (wr.y >= FIELD.GOAL && wr.x > 0 && wr.x < FIELD.W) return finish(g, 'allowed', 'TOUCHDOWN');
  if (wr.x <= 0 || wr.x >= FIELD.W) return finish(g, 'catch-out', 'OUT OF BOUNDS');
  if (g.runT < 0.3) return;
  const d = separation(g);
  if (cb.dive > 0 ? d < DIVE_REACH : cb.stun <= 0 && d < 1 && wr.juke <= 0) g.tackler = 'cb';
  else if (cb.dive <= 0 && cb.stun <= 0 && d < 1.4 && wr.juke > 0) {
    cb.stun = 0.8;
    g.events.push('beaten');
  }
  if (!g.tackler && fs.stun <= 0 && dist(wr, fs) < 1) g.tackler = 'fs';
  if (g.tackler) finish(g, 'tackle', 'TACKLED');
}

// You have the ball: the offense turns around and chases you.
function intercept(g) {
  const { qb, los, t } = g;
  g.ball.held = 'cb';
  g.pickY = g.cb.y;
  g.phase = 'return';
  g.runT = 0;
  Object.assign(qb, { id: 'qb', vx: 0, vy: 0, stun: 0, speed: 7 });
  const back = Math.min(2.2, t * 0.6);
  g.chasers = [qb];
  for (let i = 0; i < 5; i++) {
    g.chasers.push({ id: `ol${i}`, x: FIELD.W / 2 + (i - 2) * 1.6, y: los - 1 - back, vx: 0, vy: 0, stun: 0, speed: 6.3 + (i % 3) * 0.3 });
  }
  Object.assign(g.wr, { id: 'wr', speed: 8.1 + g.level * 0.4 });
  g.events.push('steal');
}

function runBack(g, ix, action, dt) {
  const { cb, wr, fs } = g;
  g.runT += dt;
  carryBall(g);
  const foes = [wr, ...g.chasers];
  if (action) juke(g, cb, foes, ix);
  steer(fs, cb.x + (cb.x < FIELD.W / 2 ? 3 : -3), cb.y - 3, 7.5, 16, dt);
  for (const p of foes) {
    if (p.stun > 0 || g.runT < 0.45) {
      accelerate(p, 0, 0, 14, dt);
      continue;
    }
    const lead = clamp(dist(cb, p) / 10, 0, 1.2);
    steer(p, cb.x + cb.vx * lead, cb.y + cb.vy * lead, p.speed, 16, dt);
  }
  if (cb.y <= 0) return finish(g, 'touchdown', 'TOUCHDOWN!');
  if (cb.x <= 0 || cb.x >= FIELD.W) return finish(g, 'return', 'INTERCEPTED!');
  if (g.runT < 0.6) return;
  for (const p of foes) {
    if (p.stun > 0) continue;
    const d = dist(cb, p);
    if (d < 1.8 && cb.juke > 0) {
      p.stun = 1.1;
      g.events.push('broke');
    } else if (d < 1) {
      g.tackler = p.id;
      return finish(g, 'return', 'INTERCEPTED!');
    }
  }
}

// Running backs only: each tackler gets one chance per juke to see it coming.
function staysWithYou(g, p) {
  if (g.mode === 'rb') p.wise = g.rng() < RUSH.holds + g.level * RUSH.learns;
  return p.wise;
}

// Ends the play on a touchdown, a step out of bounds or a tackle.
function checkTackles(g, reach) {
  const { wr } = g;
  if (wr.y >= FIELD.GOAL && wr.x > 0 && wr.x < FIELD.W) return finish(g, 'touchdown', 'TOUCHDOWN!');
  if (wr.x <= 0 || wr.x >= FIELD.W) return finish(g, 'catch-out', 'OUT OF BOUNDS');
  for (const p of g.defs) {
    if (p.stun > 0) continue;
    const d = dist(wr, p);
    if (d < 1.8 && wr.juke > 0 && !p.eng && !p.wise && !staysWithYou(g, p)) {
      p.stun = 1.1;
      g.broken += 1;
      g.brokenNow += 1;
      g.events.push('broke');
    } else if (d < reach(p) && g.runT > 0.3) {
      g.tackler = p.id || (p === g.cb ? 'cb' : 'fs');
      return finish(g, 'tackle', 'TACKLED');
    }
  }
}

function stepRush(g, ix, action, dt) {
  const { wr, qb, ball } = g;
  if (g.phase === 'handoff') {
    ball.x = qb.x + 0.3;
    ball.y = qb.y;
    // Run past the quarterback to take it. If you wait, he tosses it to you.
    if (dist(wr, qb) < 1.5 || g.t > 1.3) {
      ball.held = 'wr';
      g.phase = 'run';
      g.runT = 0;
      g.events.push('handoff');
    }
  } else {
    g.runT += dt;
    carryBall(g);
    if (action) juke(g, wr, g.defs, ix);
  }

  for (const b of g.blockers) {
    const d = g.defs[b.target];
    if (!b.done && !b.on && dist(b, d) < 1.7) b.on = d.eng = true;
    if (b.on) {
      b.hold -= dt;
      if (b.hold <= 0) {
        b.on = d.eng = false;
        b.done = true;
      }
    }
    if (b.on) {
      // Stay between him and the runner.
      const m = dist(wr, d) || 1;
      steer(b, d.x + ((wr.x - d.x) / m) * 1.15, d.y + ((wr.y - d.y) / m) * 1.15, 6, 22, dt);
    } else if (!b.done) steer(b, d.x, d.y - 0.5, 8, 26, dt);
    else steer(b, wr.x, wr.y + 2, 4.5, 12, dt);
    // Blockers step out of their own runner's way.
    const m = dist(wr, b);
    if (m < ROOM) {
      const ux = m > 1e-6 ? (b.x - wr.x) / m : 1;
      const uy = m > 1e-6 ? (b.y - wr.y) / m : 0;
      b.x = wr.x + ux * ROOM;
      b.y = wr.y + uy * ROOM;
    }
  }

  for (const d of g.defs) {
    if (d.stun > 0) accelerate(d, 0, 0, 14, dt);
    else if (d.eng) {
      const away = d.x < g.hole ? -1 : 1;
      const shove = g.t < 1.6 ? 1.5 : 0.2;
      accelerate(d, away * shove, 0.5, 14, dt);
    } else if (g.t < d.read) steer(d, d.x, d.y, 1, 14, dt);
    else {
      const lead = clamp(dist(wr, d) / 10, 0, 1.2);
      steer(d, wr.x + wr.vx * lead, wr.y + wr.vy * lead, d.speed, 18, dt);
    }
  }
  if (g.phase === 'run') checkTackles(g, (d) => (d.eng ? 0.7 : 1.0));
}

function carryBall(g) {
  const who = g.ball.held === 'cb' ? g.cb : g.wr;
  g.ball.x = who.x + 0.3;
  g.ball.y = who.y + 0.1;
  g.ball.z = 1.2;
}
