import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, separation, FIELD, PLAYS_PER_GAME } from '../src/sim.js';

const DT = 1 / 60;

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toward = (g, x, y) => {
  const dx = x - g.wr.x;
  const dy = y - g.wr.y;
  const d = Math.hypot(dx, dy);
  return d < 0.3 ? { x: 0, y: 0 } : { x: dx / d, y: dy / d };
};

// Skilled: run straight, cut inside, call for it when open, chase the mark, time the leap, juke.
function skilled(g) {
  if (g.phase === 'route') {
    const inside = g.wr.x < FIELD.W / 2 ? 1 : -1;
    const cut = g.t > 1.2;
    return { x: cut ? inside : 0, y: cut ? 0.15 : 1, action: cut && g.t > 1.5 && separation(g) > 2 };
  }
  if (g.phase === 'air') {
    return { ...toward(g, g.pass.tx, g.pass.ty), action: g.pass.T - g.pass.t < 0.25 };
  }
  if (g.phase === 'run') return { x: 0, y: 1, action: Math.min(separation(g), Math.hypot(g.wr.x - g.fs.x, g.wr.y - g.fs.y)) < 1.7 };
  return { x: 0, y: 0, action: true };
}
// Stands still and does nothing after the snap.
function idle(g) {
  return { x: 0, y: 0, action: !['route', 'air', 'run'].includes(g.phase) };
}
// Runs straight and mashes the button.
function masher(g) {
  return { x: 0, y: 1, action: Math.floor(g.t * 60) % 8 === 0 };
}

function playGames(bot, n) {
  const tally = {};
  let score = 0;
  for (let i = 0; i < n; i++) {
    const g = createGame(seeded(i + 1));
    step(g, { x: 0, y: 0, action: true }, DT);
    let guard = 0;
    while (g.phase !== 'gameover') {
      step(g, bot(g), DT);
      for (const p of [g.wr, g.cb, g.fs, g.ball]) {
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'positions stay finite');
      }
      assert.ok(++guard < 60 * 60 * 10, 'game always ends');
    }
    assert.equal(g.log.length, PLAYS_PER_GAME);
    for (const k of g.log) tally[k] = (tally[k] || 0) + 1;
    score += g.score;
  }
  const total = n * PLAYS_PER_GAME;
  const caught = ((tally.touchdown || 0) + (tally.tackle || 0) + (tally['catch-out'] || 0)) / total;
  return { tally, caught, avg: score / n };
}

test('good play is rewarded over bad play', () => {
  const s = playGames(skilled, 200);
  const i = playGames(idle, 200);
  const m = playGames(masher, 200);
  console.log('skilled', s, '\nidle', i, '\nmasher', m);
  assert.ok(s.caught > 0.55 && s.caught < 0.95, `skilled catch rate ${s.caught}`);
  assert.ok(m.caught < s.caught - 0.15, `masher ${m.caught}`);
  assert.ok(i.caught < 0.5, `idle ${i.caught}`);
  assert.ok(s.avg > 1.5 * m.avg, `skilled ${s.avg} vs masher ${m.avg}`);
});

test('quarterback throws on his own if never asked', () => {
  const g = createGame(seeded(3));
  step(g, { x: 0, y: 0, action: true }, DT);
  step(g, { x: 0, y: 0, action: true }, DT);
  assert.equal(g.phase, 'route');
  for (let t = 0; t < 5; t += DT) if (g.phase === 'route') step(g, { x: 0, y: 1, action: false }, DT);
  assert.notEqual(g.phase, 'route');
});

test('a touchdown scores catch, yards and bonus', () => {
  const g = createGame(seeded(1));
  step(g, { x: 0, y: 0, action: true }, DT);
  step(g, { x: 0, y: 0, action: true }, DT);
  g.phase = 'run';
  g.caughtAt = 1;
  g.contested = false;
  g.runT = 1;
  g.ball.held = 'wr';
  g.cb.y = 20;
  g.fs.y = 20;
  g.wr.y = 99.95;
  g.wr.vy = 8;
  step(g, { x: 0, y: 1, action: false }, DT);
  assert.equal(g.result.kind, 'touchdown');
  assert.equal(g.score, 10 + (100 - g.los) + 50);
});
