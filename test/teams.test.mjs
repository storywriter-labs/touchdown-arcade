import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS, findTeam, pickOpponent } from '../src/teams.js';

test('every team is complete and has its own id', () => {
  const [first] = TEAMS;
  for (const t of TEAMS) {
    assert.deepEqual(Object.keys(t).sort(), Object.keys(first).sort(), t.id);
    for (const part of ['home', 'away', 'numbers']) {
      assert.deepEqual(Object.keys(t[part]).sort(), Object.keys(first[part]).sort(), `${t.id} ${part}`);
    }
  }
  assert.equal(new Set(TEAMS.map((t) => t.id)).size, TEAMS.length);
});

test('you never play against your own team', () => {
  for (const t of TEAMS) for (const r of [0, 0.5, 0.999]) assert.notEqual(pickOpponent(t, () => r), t);
});

test('an unknown saved team falls back to the first one', () => {
  assert.equal(findTeam('nope'), TEAMS[0]);
  assert.equal(findTeam(null), TEAMS[0]);
});

test('home jerseys stand out from white away jerseys', () => {
  const light = (c) => (0.2126 * (c >> 16) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
  for (const a of TEAMS) for (const b of TEAMS) {
    if (a !== b) assert.ok(light(b.away.jersey) - light(a.home.jersey) > 0.4, `${a.id} vs ${b.id}`);
  }
});
