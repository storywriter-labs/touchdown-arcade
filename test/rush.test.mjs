import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, FIELD, PLAYS_PER_GAME, RUN_POINTS } from '../src/sim.js';
import { seeded } from './seeded.mjs';

const DT = 1 / 60;
const HIKE = { x: 0, y: 0, action: true };

const nearest = (g) => g.defs
  .filter((d) => !d.eng && d.stun <= 0 && d.y > g.wr.y - 1)
  .map((d) => ({ d, m: Math.hypot(d.x - g.wr.x, d.y - g.wr.y) }))
  .sort((a, b) => a.m - b.m)[0];

// Skilled: hits the hole, then bends away from the closest man and jukes him late.
function skilled(g) {
  if (g.phase === 'handoff') return { x: Math.sign(g.hole - g.wr.x) * 0.2, y: 1, action: false };
  if (g.phase !== 'run') return HIKE;
  const near = nearest(g);
  const action = !!near && near.m < 1.7;
  if (g.wr.y < g.los + 1.5) {
    const dx = g.hole - g.wr.x;
    const dy = g.los + 2.5 - g.wr.y;
    const m = Math.hypot(dx, dy) || 1;
    return { x: dx / m, y: dy / m, action };
  }
  let x = 0;
  if (near && near.m < 7) x = near.d.x > g.wr.x ? -0.7 : 0.7;
  if (g.wr.x < 4) x = 0.4;
  if (g.wr.x > FIELD.W - 4) x = -0.4;
  return { x, y: 1, action };
}
const idle = (g) => ({ x: 0, y: 0, action: !['handoff', 'run'].includes(g.phase) });
const masher = (g) => ({ x: 0, y: 1, action: Math.floor(g.t * 60) % 8 === 0 });

function play(bot, n) {
  const tally = {};
  let score = 0;
  let yards = 0;
  for (let i = 0; i < n; i++) {
    const g = createGame(seeded(i + 1), 'rb');
    step(g, HIKE, DT);
    let guard = 0;
    while (g.phase !== 'gameover') {
      step(g, bot(g), DT);
      for (const p of [g.wr, g.ball, ...g.defs, ...g.blockers]) {
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'positions stay finite');
      }
      if (g.phase === 'run') {
        for (const b of g.blockers) assert.ok(Math.hypot(b.x - g.wr.x, b.y - g.wr.y) > 1, 'blockers keep off the runner');
      }
      assert.ok(++guard < 60 * 60 * 10, 'game always ends');
    }
    assert.equal(g.log.length, PLAYS_PER_GAME);
    for (const k of g.log) tally[k] = (tally[k] || 0) + 1;
    score += g.score;
    yards += g.yards;
  }
  const total = n * PLAYS_PER_GAME;
  return { tally, tds: (tally.touchdown || 0) / total, ypc: yards / total, avg: score / n };
}

test('reading the blocks beats mashing, and mashing beats standing still', () => {
  const s = play(skilled, 200);
  const m = play(masher, 200);
  const i = play(idle, 200);
  console.log('skilled', s, '\nmasher', m, '\nidle', i);
  assert.ok(s.ypc > 7 && s.ypc < 16, `skilled yards ${s.ypc}`);
  assert.ok(s.tds > 0.08 && s.tds < 0.35, `skilled touchdowns ${s.tds}`);
  assert.ok(s.avg > 1.5 * m.avg, `skilled ${s.avg} vs masher ${m.avg}`);
  assert.ok(m.avg > i.avg, `masher ${m.avg} vs idle ${i.avg}`);
  assert.ok(i.ypc <= 0, `idle yards ${i.ypc}`);
});

test('blocking matters: without it the runner goes nowhere', () => {
  const noBlocks = (g) => {
    for (const b of g.blockers) b.hold = 0;
    return skilled(g);
  };
  const open = play(skilled, 60);
  const shut = play(noBlocks, 60);
  assert.ok(open.ypc > shut.ypc + 3, `${open.ypc} vs ${shut.ypc}`);
});

test('a juke usually beats a tackler, but not always, and less often late in the game', () => {
  const beaten = (level) => {
    let n = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const g = createGame(seeded(seed), 'rb');
      step(g, HIKE, DT);
      step(g, HIKE, DT);
      Object.assign(g, { phase: 'run', runT: 1, level });
      g.ball.held = 'wr';
      for (const d of g.defs) d.y = 5;
      Object.assign(g.fs, { x: g.wr.x + 1.4, y: g.wr.y });
      step(g, { x: 0, y: 1, action: true }, DT);
      n += g.broken;
    }
    return n / 400;
  };
  const early = beaten(0);
  const late = beaten(1);
  assert.ok(early > 0.8 && early < 1, `early ${early}`);
  assert.ok(late > 0.55 && late < early - 0.1, `late ${late}`);
});

test('the quarterback hands it over, or tosses it if you wait', () => {
  const g = createGame(seeded(2), 'rb');
  step(g, HIKE, DT);
  step(g, HIKE, DT);
  assert.equal(g.phase, 'handoff');
  assert.equal(g.ball.held, 'qb');
  for (let t = 0; t < 1.4 && g.phase === 'handoff'; t += DT) step(g, { x: 0, y: 0, action: false }, DT);
  assert.equal(g.ball.held, 'wr');
});

test('a touchdown run scores yards, the long run bonus and the touchdown', () => {
  const g = createGame(seeded(1), 'rb');
  step(g, HIKE, DT);
  step(g, HIKE, DT);
  g.phase = 'run';
  g.runT = 1;
  g.ball.held = 'wr';
  for (const d of g.defs) d.y = 20;
  g.wr.y = 99.95;
  g.wr.vy = 8;
  step(g, { x: 0, y: 1, action: false }, DT);
  assert.equal(g.result.kind, 'touchdown');
  const { perYard, longRun, touchdown } = RUN_POINTS;
  assert.equal(g.score, (100 - g.los) * perYard + longRun + touchdown);
});
