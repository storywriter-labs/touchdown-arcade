import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, separation, FIELD, PLAYS_PER_GAME, COVER_POINTS, SNAP_WAIT } from '../src/sim.js';
import { seeded } from './seeded.mjs';

const DT = 1 / 60;
const NEXT = { x: 0, y: 0, action: true };
const STILL = { x: 0, y: 0, action: false };
const LIVE = ['route', 'air', 'run', 'return'];

const toward = (g, x, y) => {
  const dx = x - g.cb.x;
  const dy = y - g.cb.y;
  const d = Math.hypot(dx, dy);
  return d < 0.3 ? { x: 0, y: 0 } : { x: dx / Math.max(d, 1), y: dy / Math.max(d, 1) };
};

// Skilled: sees the receiver a quarter second late, like a person would, and stays on top of him.
function skilled() {
  const seen = [];
  return (g) => {
    if (!LIVE.includes(g.phase)) { seen.length = 0; return NEXT; }
    seen.push({ ...g.wr });
    if (seen.length > 15) seen.shift();
    const wr = seen[0];
    if (g.phase === 'route') {
      return { ...toward(g, wr.x + wr.vx * 0.25, wr.y + wr.vy * 0.25 + 1), action: false };
    }
    if (g.phase === 'air') {
      if (g.pass.t < 0.25) return { ...toward(g, wr.x + wr.vx * 0.3, wr.y + wr.vy * 0.3), action: false };
      return { ...toward(g, g.pass.tx, g.pass.ty), action: g.pass.T - g.pass.t < 0.25 };
    }
    if (g.phase === 'run') return { ...toward(g, wr.x + wr.vx * 0.4, wr.y + wr.vy * 0.4), action: separation(g) < 1.9 };
    const near = [g.wr, ...g.chasers].filter((p) => p.stun <= 0 && p.y < g.cb.y + 1)
      .map((p) => ({ p, m: Math.hypot(p.x - g.cb.x, p.y - g.cb.y) })).sort((a, b) => a.m - b.m)[0];
    let x = near && near.m < 8 ? (near.p.x > g.cb.x ? -0.7 : 0.7) : 0;
    if (g.cb.x < 4) x = 0.4;
    if (g.cb.x > FIELD.W - 4) x = -0.4;
    return { x, y: -1, action: !!near && near.m < 1.7 };
  };
}
const idle = () => (g) => (LIVE.includes(g.phase) ? STILL : NEXT);
// Runs straight at the receiver and mashes the button.
const masher = () => (g) => ({ ...toward(g, g.wr.x, g.wr.y), action: Math.floor(g.t * 60) % 8 === 0 });

function play(makeBot, n) {
  const tally = {};
  let score = 0;
  let stops = 0;
  let picks = 0;
  let yards = 0;
  for (let i = 0; i < n; i++) {
    const g = createGame(seeded(i + 1), 'cb');
    const bot = makeBot();
    step(g, NEXT, DT);
    let guard = 0;
    while (g.phase !== 'gameover') {
      step(g, bot(g), DT);
      for (const p of [g.wr, g.ball, g.qb, ...g.defs, ...g.chasers]) {
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'positions stay finite');
      }
      assert.ok(++guard < 60 * 60 * 10, 'game always ends');
    }
    assert.equal(g.log.length, PLAYS_PER_GAME);
    for (const k of g.log) tally[k] = (tally[k] || 0) + 1;
    score += g.score;
    stops += g.stops;
    picks += g.picks;
    yards += g.yards;
  }
  const total = n * PLAYS_PER_GAME;
  return { tally, stops: stops / total, picks: picks / total, allowed: yards / total, avg: score / n };
}

test('tight coverage beats mashing, and mashing beats standing still', () => {
  const s = play(skilled, 200);
  const m = play(masher, 200);
  const i = play(idle, 200);
  console.log('skilled', s, '\nmasher', m, '\nidle', i);
  assert.ok(s.stops > 0.5 && s.stops < 0.85, `skilled stops ${s.stops}`);
  assert.ok(s.picks > 0.08 && s.picks < 0.35, `skilled interceptions ${s.picks}`);
  assert.ok(s.tally.touchdown > 0, 'an interception can go all the way');
  assert.ok(s.avg > 1.5 * m.avg, `skilled ${s.avg} vs masher ${m.avg}`);
  assert.ok(m.avg > i.avg, `masher ${m.avg} vs idle ${i.avg}`);
  assert.ok(i.stops < 0.2, `idle stops ${i.stops}`);
  assert.ok(s.allowed < i.allowed / 2, `yards allowed ${s.allowed} vs ${i.allowed}`);
});

const started = (seed = 1) => {
  const g = createGame(seeded(seed), 'cb');
  step(g, NEXT, DT);
  for (let t = 0; t < SNAP_WAIT.max + 0.1 && g.phase === 'presnap'; t += DT) step(g, STILL, DT);
  assert.equal(g.phase, 'route');
  return g;
};

test('the other team decides when to snap, and pressing the button changes nothing', () => {
  const wait = (seed, input) => {
    const g = createGame(seeded(seed), 'cb');
    step(g, NEXT, DT);
    let t = 0;
    for (; g.phase === 'presnap' && t < 10; t += DT) step(g, input, DT);
    assert.equal(g.phase, 'route');
    return t;
  };
  const waits = [];
  for (let seed = 1; seed <= 50; seed++) {
    waits.push(wait(seed, STILL));
    assert.equal(wait(seed, NEXT), waits.at(-1));
  }
  assert.ok(Math.min(...waits) >= SNAP_WAIT.min - DT && Math.max(...waits) <= SNAP_WAIT.max + DT);
  assert.ok(Math.max(...waits) - Math.min(...waits) > 1.5, 'the wait varies');
});

test('you control the cornerback and the computer runs the receiver', () => {
  const g = started();
  const from = { cb: g.cb.y, wr: g.wr.y };
  for (let i = 0; i < 20; i++) step(g, STILL, DT);
  assert.equal(g.cb.y, from.cb);
  assert.ok(g.wr.y > from.wr + 1);
  for (let i = 0; i < 20; i++) step(g, { x: 0, y: 1, action: false }, DT);
  assert.ok(g.cb.y > from.cb + 1);
});

test('the quarterback always throws in the end, even with tight coverage', () => {
  for (let seed = 1; seed < 40; seed++) {
    const g = started(seed);
    for (let t = 0; t < 5 && g.phase === 'route'; t += DT) {
      g.cb.x = g.wr.x + 0.9;
      g.cb.y = g.wr.y;
      step(g, STILL, DT);
    }
    assert.notEqual(g.phase, 'route');
  }
});

test('running an interception back scores the pick, the yards and the touchdown', () => {
  const g = started();
  g.phase = 'return';
  g.runT = 1;
  g.ball.held = 'cb';
  g.pickY = 60;
  g.wr.y = 100;
  g.cb.y = 0.05;
  g.cb.vy = -8;
  step(g, { x: 0, y: -1, action: false }, DT);
  assert.equal(g.result.kind, 'touchdown');
  const { interception, perYard, touchdown } = COVER_POINTS;
  assert.equal(g.score, interception + 60 * perYard + touchdown);
});

test('a dive that misses leaves you on the ground', () => {
  const g = started();
  g.phase = 'run';
  g.runT = 1;
  g.ball.held = 'wr';
  g.cb.x = g.wr.x;
  g.cb.y = g.wr.y - 6;
  step(g, { x: 0, y: 1, action: true }, DT);
  assert.ok(g.cb.dive > 0);
  for (let t = 0; t < 0.4; t += DT) step(g, STILL, DT);
  assert.ok(g.cb.stun > 0);
});

// Starts an interception return with one defender ahead on the given side, then jukes.
function jukeReturn(steer, side) {
  const g = started();
  g.phase = 'return';
  g.runT = 0.1;
  g.ball.held = 'cb';
  g.pickY = 60;
  Object.assign(g.cb, { x: 26, y: 60, vx: 0, vy: -8 });
  Object.assign(g.wr, { x: 26 + side, y: 58, speed: 8 });
  step(g, { ...steer, action: true }, DT);
  return Math.sign(g.cb.vx);
}

test('running straight ahead, a juke goes away from the nearest defender', () => {
  // Keys and thumbsticks can both be a hair off straight.
  for (const x of [0, 1e-9, -1e-9, 0.1, -0.1]) {
    for (const side of [-2, 2]) assert.equal(jukeReturn({ x, y: -1 }, side), -Math.sign(side), `x ${x}, defender at ${side}`);
  }
});

test('steering sideways still picks the way a juke goes', () => {
  assert.equal(jukeReturn({ x: 0.7, y: -0.7 }, 2), 1);
});
