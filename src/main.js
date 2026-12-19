import * as THREE from 'three';
import { createGame, resetGame, step, separation, FIELD, PLAYS_PER_GAME, LONG_RUN } from './sim.js';
import { createWorld } from './world.js';
import { createPlayer, animatePlayer } from './player.js';
import { createAudio } from './audio.js';
import { TEAMS, findTeam, pickOpponent } from './teams.js';

const $ = (id) => document.getElementById(id);
const W = FIELD.W;
const TEST = location.hash === '#test';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));

let team = findTeam(localStorage.getItem('touchdown-arcade-team'));
const POSITIONS = {
  wr: {
    name: 'Wide receiver', stat: 'Catches', bestKey: 'touchdown-arcade-best',
    help: 'Hike, call for the ball, leap, juke',
    goal: 'Shake the cornerback, call for the ball and make the catch.',
  },
  rb: {
    name: 'Running back', stat: 'Broken tackles', bestKey: 'touchdown-arcade-best-rb',
    help: 'Hike, juke',
    goal: 'Take the handoff, find the gap and juke past anyone in your way.',
  },
};
const g = createGame(Math.random, localStorage.getItem('touchdown-arcade-position') === 'rb' ? 'rb' : 'wr');
const rushing = () => g.mode === 'rb';

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
const world = createWorld(scene, team);
const cam = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
const pipCam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 400);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  const w = Math.round(clamp(innerWidth * 0.24, 220, 420));
  $('pip').style.width = `${w}px`;
  $('pip').style.height = `${Math.round((w * 9) / 16)}px`;
}
addEventListener('resize', resize);
resize();

// ---------- players ----------
let wrM, cbM, fsM, qbM; // wrM is always the player you control
let line = [];
let extras = []; // only on running plays: two linebackers and a blocking receiver
const everyone = () => [wrM, cbM, fsM, qbM, ...extras, ...line.map((l) => l.m)];
function suitUp(us, them) {
  for (const p of everyone()) if (p) p.dispose();
  wrM = createPlayer({ kit: us.home, number: us.numbers[g.mode], skin: 0x6b4128, bulk: 0.95 });
  qbM = createPlayer({ kit: us.home, number: us.numbers.qb, skin: 0x7a4a2e, bulk: 1.05 });
  cbM = createPlayer({ kit: them.away, number: them.numbers.cb, skin: 0x7d5034 });
  fsM = createPlayer({ kit: them.away, number: them.numbers.fs, skin: 0xc58c66, bulk: 1.05 });
  cbM.heading = fsM.heading = Math.PI;
  extras = !rushing() ? [] : [
    createPlayer({ kit: them.away, number: them.numbers.lb0, skin: 0x6b4128, bulk: 1.2 }),
    createPlayer({ kit: them.away, number: them.numbers.lb1, skin: 0xd9a27c, bulk: 1.2 }),
    createPlayer({ kit: us.home, number: us.numbers.wr, skin: 0x7d5034 }),
  ];
  line = [];
  for (let i = 0; i < 5; i++) {
    line.push({ m: createPlayer({ kit: us.home, number: String(62 + i * 3), skin: i % 2 ? 0xd9a27c : 0x6b4128, bulk: 1.4 }), dx: (i - 2) * 1.6, off: true, i });
  }
  for (let i = 0; i < 4; i++) {
    const m = createPlayer({ kit: them.away, number: String(91 + i * 2), skin: i % 2 ? 0x6b4128 : 0xc58c66, bulk: 1.35 });
    m.heading = Math.PI;
    line.push({ m, dx: (i - 1.5) * 1.9, off: false, i });
  }
  for (const p of everyone()) scene.add(p.root);
}

// ---------- ball, markers, confetti ----------
const ball = new THREE.Group();
{
  const g = new THREE.SphereGeometry(0.17, 18, 12);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * 1.75);
  g.computeVertexNormals();
  const skin = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a4a22, roughness: 0.6, emissive: 0x2a1004 }));
  skin.castShadow = true;
  ball.add(skin);
  const lace = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  lace.position.y = 0.165;
  ball.add(lace);
}
scene.add(ball);

const flat = (g, color, opacity) => {
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  scene.add(m);
  return m;
};
const spot = flat(new THREE.RingGeometry(1.15, 1.4, 48), 0xffd23e, 0.95);
const timer = flat(new THREE.RingGeometry(0.93, 1, 48), 0xffffff, 0.9);
const openRing = flat(new THREE.RingGeometry(0.62, 0.78, 40), 0x44e07a, 0.85);
spot.position.y = timer.position.y = 0.05;
openRing.position.y = 0.04;

// Arrow on the grass that points through the gap on running plays
const arrow = flat(new THREE.ShapeGeometry(new THREE.Shape([[-0.35, 0], [0.35, 0], [0.35, 2.6], [0.95, 2.6], [0, 4], [-0.95, 2.6], [-0.35, 2.6]].map(([x, y]) => new THREE.Vector2(x, y)))), 0xffd23e, 0.9);
arrow.position.y = 0.05;

const trail = [];
for (let i = 0; i < 14; i++) {
  const t = new THREE.Mesh(new THREE.SphereGeometry(0.12 * (1 - i / 16), 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 * (1 - i / 14), depthWrite: false }));
  scene.add(t);
  trail.push(t);
}
let trailPts = [];

const CONF = 400;
const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.26), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONF);
const bits = [];
{
  for (let i = 0; i < CONF; i++) bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: Math.random() * 6 });
}
function colorConfetti(colors) {
  const c = new THREE.Color();
  for (let i = 0; i < CONF; i++) confetti.setColorAt(i, c.setHex(colors[i % colors.length]));
  confetti.instanceColor.needsUpdate = true;
}
confetti.frustumCulled = false;
confetti.visible = false;
scene.add(confetti);
let confettiT = 0;
function popConfetti(x, z) {
  confettiT = 5;
  for (const b of bits) {
    b.p.set(x + (Math.random() - 0.5) * 14, 5 + Math.random() * 7, z + (Math.random() - 0.5) * 12);
    b.v.set((Math.random() - 0.5) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 3);
  }
}
const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);
function updateConfetti(dt) {
  confettiT = Math.max(0, confettiT - dt);
  confetti.visible = confettiT > 0;
  if (!confetti.visible) return;
  bits.forEach((b, i) => {
    b.v.y = Math.max(-2.2, b.v.y - 5 * dt);
    b.p.addScaledVector(b.v, dt);
    b.p.y = Math.max(0.05, b.p.y);
    b.r += dt * 5;
    confetti.setMatrixAt(i, M4.compose(b.p, Q.setFromEuler(E.set(b.r, b.r * 0.7, i)), ONE));
  });
  confetti.instanceMatrix.needsUpdate = true;
}

// ---------- team and position ----------
let them = pickOpponent(team);
let best = 0;
function dressUp() {
  suitUp(team, them);
  colorConfetti(team.confetti);
  const css = document.documentElement.style;
  css.setProperty('--main', team.main);
  css.setProperty('--trim', team.trim);
  css.setProperty('--accent', team.accent);
  $('who').textContent = `${team.city} ${team.numbers[g.mode]}`;
  const P = POSITIONS[g.mode];
  $('matchup').textContent = `You're ${team.city}'s ${P.name.toLowerCase()}, number ${team.numbers[g.mode]}, playing ${them.city}. ${P.goal} You get ${PLAYS_PER_GAME} plays.`;
  $('clickhelp').textContent = P.help;
  $('statname').textContent = P.stat;
  best = Number(localStorage.getItem(P.bestKey)) || 0;
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.id === g.mode);
  for (const b of $('teams').children) b.setAttribute('aria-pressed', b.dataset.id === team.id);
}
function setTeam(id) {
  if (id === team.id) return;
  team = findTeam(id);
  localStorage.setItem('touchdown-arcade-team', team.id);
  them = pickOpponent(team);
  world.setTeam(team);
  dressUp();
}
function setMode(mode) {
  if (mode === g.mode) return;
  g.mode = mode;
  localStorage.setItem('touchdown-arcade-position', mode);
  resetGame(g);
  g.phase = 'title';
  camReady = false;
  dressUp();
}
for (const [id, P] of Object.entries(POSITIONS)) {
  const b = document.createElement('button');
  b.dataset.id = id;
  b.textContent = P.name;
  b.onclick = () => setMode(id);
  $('modes').append(b);
}
for (const t of TEAMS) {
  const b = document.createElement('button');
  b.dataset.id = t.id;
  b.style.setProperty('--a', t.main);
  b.style.setProperty('--b', t.trim);
  b.append(document.createElement('i'), t.city);
  b.onclick = () => setTeam(t.id);
  $('teams').append(b);
}
dressUp();

// ---------- input ----------
const audio = createAudio();
const keys = new Set();
let pressed = false;
let yaw = 0;
let pitch = 0;
let paused = false;

const inGame = () => g.phase !== 'title' && g.phase !== 'gameover';
function lock() {
  if (TEST) return;
  const p = $('view').requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}
function setPaused(v) {
  paused = v && inGame();
  $('pause').classList.toggle('hide', !paused);
  keys.clear();
  if (paused) document.exitPointerLock();
}
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') return setPaused(!paused);
  if (e.code === 'KeyM' && !e.repeat) audio.toggle();
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (paused) return;
  if (e.code === 'Space' && !e.repeat && inGame()) pressed = true;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { if (!TEST) setPaused(true); });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && inGame() && !paused) setPaused(true);
});
$('view').addEventListener('mousedown', (e) => {
  if (e.button !== 0 || paused || !inGame()) return;
  if (!document.pointerLockElement) lock();
  pressed = true;
});
addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement) return;
  yaw = clamp(yaw - e.movementX * 0.0022, -1.9, 1.9);
  pitch = clamp(pitch + e.movementY * 0.0016, -0.25, 0.45);
});
function startGame() {
  audio.start();
  lock();
  $('title').classList.add('hide');
  $('over').classList.add('hide');
  $('hud').classList.remove('hide');
  step(g, { x: 0, y: 0, action: true }, 0);
  newPlayView();
}
$('go').onclick = $('again').onclick = startGame;
$('change').onclick = () => {
  g.phase = 'title';
  camReady = false;
  $('over').classList.add('hide');
  $('title').classList.remove('hide');
};
$('resume').onclick = () => { setPaused(false); lock(); };
document.querySelectorAll('.quit').forEach((b) => { b.onclick = () => window.close(); });

function readInput() {
  const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0);
  const rx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  const fy = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  // Movement follows where the camera is looking.
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const out = { x: rx * c - fy * s, y: fy * c + rx * s, action: pressed };
  pressed = false;
  return out;
}

// ---------- recording for replays ----------
let rec = [];
let clock = 0;
let keyMoment = 0;
let replay = null;
const copy = (p) => ({ x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, leap: p.leap || 0, juke: p.juke || 0, stun: p.stun || 0, throwT: p.throwT, id: p.id, eng: p.eng, on: p.on, target: p.target });
function snapshot() {
  return {
    at: clock, phase: g.phase, t: g.t, deadT: g.deadT || 0, los: g.los, tackler: g.tackler,
    kind: g.result && g.result.kind, held: g.ball.held,
    wr: copy(g.wr), cb: copy(g.cb), fs: copy(g.fs), qb: copy(g.qb),
    defs: g.defs.map(copy), blockers: g.blockers.map(copy), hole: g.hole,
    ball: { x: g.ball.x, y: g.ball.y, z: g.ball.z },
    pass: g.phase === 'air' ? { tx: g.pass.tx, ty: g.pass.ty, left: g.pass.T - g.pass.t } : null,
  };
}
function newPlayView() {
  rec = [];
  replay = null;
  trailPts = [];
  keyMoment = 0;
  yaw = 0;
  pitch = 0;
  for (const m of everyone()) m.cur.tip = 0;
  wrM.heading = qbM.heading = 0;
  cbM.heading = fsM.heading = Math.PI;
  camReady = false;
  $('result').classList.add('hide');
  $('replay').classList.add('hide');
}

// ---------- draw one moment ----------
const lastBall = new THREE.Vector3();
const dir = new THREE.Vector3();
const handL = new THREE.Vector3();
const handR = new THREE.Vector3();
function pose(S, dt) {
  const dead = S.phase === 'dead';
  const rush = S.blockers.length > 0;
  // Only your player stands on the title screen.
  for (const m of everyone()) m.root.visible = m === wrM || S.phase !== 'title';
  const downed = dead && S.kind === 'tackle';
  const near = (p, r) => S.pass && S.pass.left < 0.4 && Math.hypot(p.x - S.pass.tx, p.y - S.pass.ty) < r;

  // Receiver
  let move = 'run';
  let face = null;
  let look = null;
  if (S.phase === 'presnap' || S.phase === 'title') { move = 'stance'; face = 0; }
  else if (S.wr.leap > 0) { move = 'leap'; look = S.ball; }
  else if (S.phase === 'air') { move = near(S.wr, 4) ? 'reach' : 'run'; look = S.ball; }
  else if (S.phase === 'handoff') move = Math.hypot(S.wr.x - S.qb.x, S.wr.y - S.qb.y) < 2.5 ? 'carry' : 'run';
  else if (S.phase === 'run') move = S.wr.juke > 0 ? 'juke' : 'carry';
  else if (downed) move = 'fall';
  else if (dead && S.kind === 'touchdown') { move = 'celebrate'; face = S.deadT * 2.5; }
  else if (dead) move = S.held === 'wr' ? 'carry' : 'sad';
  else if (S.phase === 'gameover') { move = g.touchdowns ? 'celebrate' : 'carry'; face = 0; }
  animatePlayer(wrM, { ...S.wr, move, face, look, u: 1 - S.wr.leap / 0.5, hold: S.held === 'wr' }, dt, W);

  if (rush) poseRush(S, dt, downed);
  else posePass(S, dt, dead, downed);
  poseBall(S);
}

const headingTo = (a, b) => Math.atan2(-(b.x - a.x), b.y - a.y);

// Running plays: everyone's spot comes from the game rules.
function poseRush(S, dt, downed) {
  const set = S.phase === 'presnap';
  const models = [...line.slice(5).map((l) => l.m), extras[0], extras[1], cbM, fsM];
  S.defs.forEach((d, i) => {
    let move = 'run';
    let face = null;
    if (set) { move = d.id === 'fs' ? 'run' : 'stance'; face = Math.PI; }
    else if (downed && S.tackler === d.id) move = 'dive';
    else if (d.stun > 0) move = 'fall';
    else if (d.eng) {
      move = 'block';
      const b = S.blockers.find((x) => x.on && x.target === i);
      if (b) face = headingTo(d, b);
    }
    animatePlayer(models[i], { ...d, move, face, look: S.wr }, dt, W);
  });
  const mates = [...line.slice(0, 5).map((l) => l.m), extras[2]];
  S.blockers.forEach((b, i) => {
    const move = set ? 'stance' : b.on ? 'block' : 'run';
    animatePlayer(mates[i], { ...b, move, face: set ? 0 : b.on ? headingTo(b, S.defs[b.target]) : null }, dt, W);
  });
  const giving = S.phase === 'handoff' || (S.phase === 'run' && S.t < 1.6 && S.wr.y < S.los);
  animatePlayer(qbM, {
    ...S.qb, move: giving ? 'give' : set ? 'drop' : 'run', face: set ? 0 : headingTo(S.qb, S.wr), look: S.wr,
  }, dt, W);
}

// Passing plays: the linemen are only for show.
function posePass(S, dt, dead, downed) {
  // Cornerback
  let move = 'run';
  let face = null;
  let look = S.wr;
  if (S.phase === 'presnap' || S.phase === 'title') { move = 'stance'; face = Math.PI; }
  else if (S.phase === 'route' && S.t < 0.9) face = Math.PI;
  else if (S.cb.leap > 0) { move = 'leap'; look = S.ball; }
  else if (S.phase === 'air') look = S.ball;
  else if (downed && S.tackler === 'cb') move = 'dive';
  else if (S.cb.stun > 0) move = 'fall';
  else if (dead && S.kind === 'interception') move = 'carry';
  else if (dead && S.kind === 'touchdown') move = 'sad';
  animatePlayer(cbM, { ...S.cb, move, face, look, u: 1 - S.cb.leap / 0.5 }, dt, W);

  // Safety
  move = 'run';
  face = S.phase === 'presnap' || S.phase === 'route' ? Math.PI : null;
  if (downed && S.tackler === 'fs') move = 'dive';
  else if (S.fs.stun > 0) move = 'fall';
  animatePlayer(fsM, { ...S.fs, move, face, look: S.ball }, dt, W);

  // Quarterback
  const thr = S.qb.throwT;
  const qf = Math.atan2(-(S.wr.x - S.qb.x), S.wr.y - S.qb.y);
  animatePlayer(qbM, {
    ...S.qb, vx: 0, vy: S.phase === 'route' && S.t < 1.2 ? -2.4 : 0,
    move: thr >= 0 && thr < 0.5 ? 'throw' : thr >= 0 ? 'run' : 'drop', u: thr, face: S.phase === 'presnap' ? 0 : qf, look: S.wr,
  }, dt, W);

  // Linemen push in the middle
  const live = S.phase !== 'presnap' && S.phase !== 'title';
  const push = live ? Math.min(2.2, S.t * 0.6) : 0;
  for (const l of line) {
    const y = l.off ? S.los - 1 - push : S.los + 0.7 - Math.max(0, push - 0.5) * 0.95;
    const sway = live ? Math.sin(S.t * 3 + l.i * 2) * 0.25 : 0;
    animatePlayer(l.m, { x: W / 2 + l.dx + sway, y, vx: 0, vy: 0, move: live && !dead ? 'block' : dead ? 'run' : 'stance', face: l.off ? 0 : Math.PI }, dt, W);
  }
}

function poseBall(S) {
  if (S.held) {
    const M = { wr: wrM, cb: cbM, qb: qbM }[S.held];
    const hand = M.joints.R.elbow;
    ball.position.set(S.held === 'qb' ? -0.1 : -0.06, -0.26, -0.12);
    M.root.updateWorldMatrix(true, true);
    hand.localToWorld(ball.position);
    ball.rotation.set(0.5, M.heading, 0);
    trailPts = [];
  } else {
    ball.position.set(S.ball.x - W / 2, S.ball.z, -S.ball.y);
    // When he is there for it, the ball finishes in his hands, not at his belt.
    if (S.pass && S.pass.left < 0.3 && Math.hypot(S.wr.x - S.pass.tx, S.wr.y - S.pass.ty) < (S.wr.leap > 0 ? 2.5 : 1.4)) {
      wrM.root.updateWorldMatrix(true, true);
      wrM.joints.L.elbow.localToWorld(handL.set(0, -0.36, 0));
      wrM.joints.R.elbow.localToWorld(handR.set(0, -0.36, 0));
      ball.position.lerp(handL.add(handR).multiplyScalar(0.5), 1 - Math.max(0, S.pass.left) / 0.3);
    }
    dir.subVectors(ball.position, lastBall);
    if (dir.lengthSq() > 1e-5 && S.phase === 'air') {
      ball.lookAt(dir.add(ball.position));
      ball.rotateZ(S.t * 25);
      trailPts.unshift(ball.position.clone());
      trailPts.length = Math.min(trailPts.length, 28);
    } else if (S.phase === 'dead') trailPts = [];
  }
  lastBall.copy(ball.position);
  trail.forEach((m, i) => {
    const p = trailPts[i * 2];
    m.visible = !!p;
    if (p) m.position.copy(p);
  });

  // Markers
  spot.visible = timer.visible = !!S.pass;
  if (S.pass) {
    spot.position.x = timer.position.x = S.pass.tx - W / 2;
    spot.position.z = timer.position.z = -S.pass.ty;
    timer.scale.setScalar(1.15 + Math.max(0, S.pass.left) * 4);
    spot.material.color.setHex(S.pass.left < 0.45 ? 0x44e07a : 0xffd23e);
  }
  arrow.visible = S.blockers.length > 0 && (S.phase === 'presnap' || S.phase === 'handoff' || (S.phase === 'run' && S.wr.y < S.los));
  arrow.position.x = (S.hole || 0) - W / 2;
  arrow.position.z = -(S.los - 0.6);
  // On runs a ring marks your player, and it shows through anyone in the way.
  const carrying = S.blockers.length > 0 && (S.phase === 'presnap' || S.phase === 'handoff' || S.phase === 'run');
  openRing.visible = S.phase === 'route' || carrying;
  openRing.material.depthTest = !carrying;
  if (carrying) {
    openRing.position.x = S.wr.x - W / 2;
    openRing.position.z = -S.wr.y;
    openRing.material.color.setHex(0xffffff);
  } else if (openRing.visible) {
    openRing.position.x = S.wr.x - W / 2;
    openRing.position.z = -S.wr.y;
    const d = Math.hypot(S.wr.x - S.cb.x, S.wr.y - S.cb.y);
    openRing.material.color.setHex(d > 2.6 ? 0x44e07a : d > 1.6 ? 0xffd23e : 0xff4b4b);
  }
  world.losLine.position.z = -S.los;
}

// ---------- cameras ----------
const camPos = new THREE.Vector3();
const camAim = new THREE.Vector3();
const wantPos = new THREE.Vector3();
const wantAim = new THREE.Vector3();
let camReady = false;
let shake = 0;
function chaseCam(S, dt) {
  const x = S.wr.x - W / 2;
  const z = -S.wr.y;
  const air = S.phase === 'air';
  // Sit higher behind the running back to see over the linemen.
  const high = S.blockers.length > 0 && S.wr.y < S.los + 9;
  const back = high ? 8 : air ? 8.5 : 7;
  const up = (high ? 6.8 : air ? 4.8 : 3.5) + pitch * 8;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  wantPos.set(x - fx * back, Math.max(0.8, up), z - fz * back);
  wantAim.set(x + fx * 6, 1.3, z + fz * 6);
  if (air) wantAim.lerp(new THREE.Vector3(S.pass.tx - W / 2, 1.2, -S.pass.ty), 0.3);
  moveCam(dt, high ? 10 : S.blockers.length ? 6 : 10);
}
function moveCam(dt, rate) {
  if (!camReady) {
    camPos.copy(wantPos);
    camAim.copy(wantAim);
    camReady = true;
  } else {
    const k = 1 - Math.exp(-rate * dt);
    camPos.lerp(wantPos, k);
    camAim.lerp(wantAim, k);
  }
  shake = Math.max(0, shake - dt * 2.5);
  cam.position.copy(camPos);
  cam.position.x += (Math.random() - 0.5) * shake * 0.25;
  cam.position.y += (Math.random() - 0.5) * shake * 0.25;
  cam.lookAt(camAim);
}
function replayCam(S, dt) {
  // Sideline TV camera
  const side = replay.side;
  const bx = replay.focus.x - W / 2;
  const bz = -replay.focus.y;
  wantPos.set(bx + side * 9, 1.9, bz - 4 + (replay.t - replay.from) * 1.2);
  // On runs, look back from downfield and above so the linemen don't hide the runner.
  if (S.blockers.length) wantPos.set(bx + side * 7, 4.2, bz - 9);
  wantAim.set(S.wr.x - W / 2, 1.5, -S.wr.y);
  moveCam(dt, 8);
}
function titleCam(t, dt) {
  const x = g.wr.x - W / 2;
  const z = -g.wr.y;
  const a = Math.sin(t * 0.25) * 0.5 + 0.5;
  wantPos.set(x + Math.sin(a) * 4.2, 1.5, z - Math.cos(a) * 4.2);
  // Aim to one side so he stands clear of the words.
  wantAim.set(x + Math.cos(a) * 1.5, 1.25, z + Math.sin(a) * 1.5);
  moveCam(dt, 4);
}
function pipView(S) {
  const rush = S.blockers.length > 0;
  const name = rush ? 'Sky cam' : S.phase === 'air' ? 'Ball cam' : 'QB cam';
  if (rush) {
    pipCam.position.set(S.wr.x - W / 2, 21, -S.wr.y + 3);
    pipCam.lookAt(S.wr.x - W / 2, 0, -S.wr.y - 6);
  } else if (S.phase === 'air') {
    const dx = S.pass.tx - S.qb.x;
    const dy = S.pass.ty - S.qb.y;
    const d = Math.hypot(dx, dy) || 1;
    pipCam.position.set(S.ball.x - (dx / d) * 5 - W / 2, S.ball.z + 1.4, -(S.ball.y - (dy / d) * 5));
    pipCam.lookAt(S.pass.tx - W / 2, 1, -S.pass.ty);
  } else {
    pipCam.position.set(S.qb.x - W / 2, 3.1, -S.qb.y + 2.5);
    pipCam.lookAt(S.wr.x - W / 2, 1, -S.wr.y);
  }
  if ($('pipname').textContent !== name) $('pipname').textContent = name;
}

// ---------- HUD ----------
const PROMPTS = {
  presnap: 'Hike the ball',
  route: 'Get open, then call for the ball',
  air: 'Run to the ring. Leap when it turns green',
  handoff: 'Take the handoff and follow the arrow',
  run: 'Run for the end zone! Juke when they get close',
  dead: 'Next play',
};
let lastPrompt = '';
function hud() {
  $('score').textContent = g.score;
  $('play').textContent = `${g.play}/${PLAYS_PER_GAME}`;
  $('stat').textContent = rushing() ? g.broken : g.catches;
  $('yards').textContent = g.yards;
  $('best').textContent = Math.max(best, g.score);
  const last = g.phase === 'dead' && g.play === PLAYS_PER_GAME ? 'See your final score' : PROMPTS[g.phase] || '';
  if (last !== lastPrompt) {
    lastPrompt = last;
    $('prompt').innerHTML = `<kbd>${g.phase === 'handoff' ? 'W A S D' : 'Click'}</kbd>`;
    $('prompt').append(last);
  }
  $('pocket').classList.toggle('hide', g.phase !== 'route');
  $('pocketbar').style.transform = `scaleX(${clamp(1 - g.t / 4.5, 0, 1)})`;
}
function showResult() {
  const r = g.result;
  const good = r.points > 0;
  $('result').className = good ? '' : 'bad';
  if (rushing()) {
    const yd = Math.abs(r.gained);
    const yards = `${yd} yard${yd === 1 ? '' : 's'}`;
    $('rtext').textContent = r.kind === 'touchdown' ? r.text : r.gained >= LONG_RUN ? 'BIG RUN!' : r.gained > 0 ? 'NICE RUN!' : 'STUFFED!';
    const parts = [r.gained < 0 ? `Lost ${yards}` : yards];
    if (r.broken) parts.push(`${r.broken} broken tackle${r.broken === 1 ? '' : 's'}`);
    $('rinfo').textContent = `${parts.join(', ')}. ${good ? `+${r.points} points` : 'Follow the arrow through the gap.'}`;
    return;
  }
  $('rtext').textContent = r.text === 'TACKLED' || r.text === 'OUT OF BOUNDS' ? 'CAUGHT IT!' : r.text;
  $('rinfo').textContent = good
    ? `${r.gained} yards${r.contested ? ', caught in traffic' : ''}. +${r.points} points`
    : { interception: 'The cornerback took it. Get more open first.', breakup: 'He got a hand in. Cut hard to shake him.' }[r.kind] || 'Run to the ring where the ball comes down.';
}

// ---------- events ----------
let hype = 0.1;
const HYPE = { handoff: 0.35, throw: 0.35, catch: 0.7, broke: 0.8, touchdown: 1.2, tackle: 0.45, 'catch-out': 0.45, interception: 0.15, breakup: 0.2, incomplete: 0.12, snap: 0.22 };
function handleEvents() {
  for (const e of g.events.splice(0)) {
    audio.play(e);
    if (HYPE[e]) hype = Math.max(hype * 0.6, HYPE[e]);
    if (e === 'catch' || e === 'interception' || e === 'breakup') keyMoment = clock;
    if (rushing() && (e === 'broke' || (g.result && e === g.result.kind && !keyMoment))) keyMoment = clock;
    if (e === 'catch') shake = 0.4;
    if (e === 'tackle') shake = 1;
    if (e === 'touchdown') popConfetti(g.wr.x - W / 2, -g.wr.y);
    if (g.result && e === g.result.kind) showResult();
    if (e === 'gameover') {
      document.exitPointerLock();
      replay = null;
      g.ball.held = 'wr';
      camReady = false;
      const record = g.score > best;
      best = Math.max(best, g.score);
      localStorage.setItem(POSITIONS[g.mode].bestKey, best);
      $('hud').classList.add('hide');
      $('over').classList.remove('hide');
      $('big').textContent = g.score;
      $('sum').textContent = `${rushing() ? `${PLAYS_PER_GAME} runs` : `${g.catches} of ${PLAYS_PER_GAME} caught`}, ${g.yards} yards, ${g.touchdowns} touchdown${g.touchdowns === 1 ? '' : 's'}.${record ? ' New best score!' : ` Best: ${best}.`}`;
    }
  }
}

// ---------- main loop ----------
function advance(real) {
  // Slow the moment of the catch down a touch, like a highlight.
  let scale = 1;
  if (g.phase === 'air') {
    const left = g.pass.T - g.pass.t;
    if (left < 0.4 && Math.hypot(g.wr.x - g.pass.tx, g.wr.y - g.pass.ty) < 5) scale = 0.6;
  }
  const dt = real * scale;
  const n = Math.max(1, Math.ceil(dt / (1 / 60)));
  const input = TEST && window.__game.bot ? window.__game.bot(g) : readInput();
  const before = g.play;
  for (let i = 0; i < n; i++) {
    step(g, { ...input, action: input.action && i === 0 }, dt / n);
    clock += dt / n;
  }
  if (g.play !== before && g.phase === 'presnap') newPlayView();
  return dt;
}

function frame(real, t, draw = true) {
  let dt = real;
  let S;
  if (!paused) {
    dt = inGame() ? advance(real) : real;
    handleEvents();
    S = snapshot();
    if (['route', 'air', 'handoff', 'run'].includes(g.phase) || (g.phase === 'dead' && g.deadT < 1.2)) rec.push(S);

    const kind = g.result && g.result.kind;
    if (g.phase === 'dead' && !replay && g.deadT > 1.9 && kind !== 'incomplete' && rec.length > 10) {
      const from = Math.max(rec[0].at, keyMoment - 1.1);
      const at = rec.find((r) => r.at >= keyMoment) || rec[rec.length - 1];
      replay = { t: from, from, to: Math.min(rec[rec.length - 1].at, keyMoment + 1.3), focus: at.ball, side: (at.ball.x < W / 2) === rushing() ? -1 : 1, i: 0 };
      camReady = false;
      trailPts = [];
      $('replay').classList.remove('hide');
    }
    if (replay && g.phase === 'dead') {
      dt = real * 0.45;
      replay.t += dt;
      if (replay.t > replay.to) {
        replay.t = replay.from;
        replay.i = 0;
        camReady = false;
        trailPts = [];
      }
      while (replay.i < rec.length - 1 && rec[replay.i + 1].at <= replay.t) replay.i++;
      S = rec[replay.i];
    }
    pose(S, dt);
    updateConfetti(real);
    if (g.phase === 'title' || g.phase === 'gameover') titleCam(t, real);
    else if (replay) replayCam(S, real);
    else chaseCam(S, real);
    hype = damp(hype, 0.1, 0.35, real);
    audio.crowd(hype);
    world.update(t, hype * 0.8, S.wr.x - W / 2, -S.wr.y);
    if (inGame()) hud();
  } else audio.crowd(0);

  if (!draw) return;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
  renderer.render(scene, cam);

  const showPip = S && ['presnap', 'route', 'air', 'handoff', rushing() ? 'run' : ''].includes(g.phase);
  if (!paused) $('pip').classList.toggle('hide', !showPip);
  if (showPip) {
    pipView(S);
    const r = $('pip').getBoundingClientRect();
    const y = innerHeight - r.bottom;
    renderer.setScissorTest(true);
    renderer.setViewport(r.left + 3, y + 3, r.width - 6, r.height - 6);
    renderer.setScissor(r.left + 3, y + 3, r.width - 6, r.height - 6);
    renderer.render(scene, pipCam);
  }
}

if (TEST) {
  // The test script drives time by hand so every run is the same.
  let t = 0;
  window.__game = { g, bot: null, separation, startGame, setTeam, setMode, tick(dt = 1 / 30, draw = true) { t += dt; frame(dt, t, draw); } };
} else {
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const real = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    frame(real, now / 1000);
  });
}
