import * as THREE from 'three';
import { version } from '../package.json';
import { createGame, resetGame, step, separation, FIELD, PLAYS_PER_GAME, LONG_RUN } from './sim.js';
import { createWorld } from './world.js';
import { createPlayer, animatePlayer } from './player.js';
import { createAudio } from './audio.js';
import { createSharpness } from './sharpness.js';
import { TEAMS, findTeam, pickOpponent } from './teams.js';

const $ = (id) => document.getElementById(id);
$('version').textContent = `Version ${version}`;
const W = FIELD.W;
const TEST = location.hash === '#test';
// iPads and phones. The Windows app always keeps its mouse controls and Quit button.
const TOUCH = matchMedia('(pointer: coarse)').matches && !navigator.userAgent.includes('Electron');
document.body.classList.toggle('touch', TOUCH);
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
  cb: {
    name: 'Cornerback', stat: 'Stops', yards: 'Allowed', bestKey: 'touchdown-arcade-best-cb',
    help: 'Leap, dive, juke',
    goal: 'Stay close to the receiver, then knock the pass down or take it away.',
  },
};
const savedMode = localStorage.getItem('touchdown-arcade-position');
const g = createGame(Math.random, Object.hasOwn(POSITIONS, savedMode) ? savedMode : 'wr');
const rushing = () => g.mode === 'rb';
const covering = () => g.mode === 'cb';
// Your player, in the live game or in a recorded moment
const you = (S) => (covering() ? S.cb : S.wr);
const carrier = (S) => (S.held === 'cb' ? S.cb : S.wr);

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
const fullSharpness = Math.min(devicePixelRatio, TOUCH ? 1.5 : 2);
renderer.setPixelRatio(fullSharpness);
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
let wrM, cbM, fsM, qbM; // you control cbM as a cornerback, and wrM otherwise
let line = [];
let extras = []; // only on running plays: two linebackers and a blocking receiver
const everyone = () => [wrM, cbM, fsM, qbM, ...extras, ...line.map((l) => l.m)];
function suitUp(us, them) {
  for (const p of everyone()) if (p) p.dispose();
  // As a cornerback, your team is on defense.
  const [off, def] = covering() ? [them, us] : [us, them];
  const offKit = covering() ? off.away : off.home;
  const defKit = covering() ? def.home : def.away;
  wrM = createPlayer({ kit: offKit, number: off.numbers[rushing() ? 'rb' : 'wr'], skin: 0x6b4128, bulk: 0.95 });
  qbM = createPlayer({ kit: offKit, number: off.numbers.qb, skin: 0x7a4a2e, bulk: 1.05 });
  cbM = createPlayer({ kit: defKit, number: def.numbers.cb, skin: 0x7d5034 });
  fsM = createPlayer({ kit: defKit, number: def.numbers.fs, skin: 0xc58c66, bulk: 1.05 });
  cbM.heading = fsM.heading = Math.PI;
  extras = !rushing() ? [] : [
    createPlayer({ kit: them.away, number: them.numbers.lb0, skin: 0x6b4128, bulk: 1.2 }),
    createPlayer({ kit: them.away, number: them.numbers.lb1, skin: 0xd9a27c, bulk: 1.2 }),
    createPlayer({ kit: us.home, number: us.numbers.wr, skin: 0x7d5034 }),
  ];
  line = [];
  for (let i = 0; i < 5; i++) {
    line.push({ m: createPlayer({ kit: offKit, number: String(62 + i * 3), skin: i % 2 ? 0xd9a27c : 0x6b4128, bulk: 1.4 }), dx: (i - 2) * 1.6, off: true, i });
  }
  for (let i = 0; i < 4; i++) {
    const m = createPlayer({ kit: defKit, number: String(91 + i * 2), skin: i % 2 ? 0x6b4128 : 0xc58c66, bulk: 1.35 });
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
  for (const e of document.querySelectorAll('.clickhelp')) e.textContent = P.help;
  $('lookhelp').classList.toggle('hide', covering());
  $('statname').textContent = P.stat;
  $('yardname').textContent = P.yards || 'Yards';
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
let steerYaw = 0;
let steerDir = null; // which way you were steering when steerYaw was set
let paused = false;

const inGame = () => g.phase !== 'title' && g.phase !== 'gameover';
function lock() {
  if (TEST || TOUCH || !$('view').requestPointerLock) return;
  const p = $('view').requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}
function unlock() {
  if (document.pointerLockElement) document.exitPointerLock();
}
function toggleSound() {
  $('soundbtn').textContent = audio.toggle() ? 'Sound off' : 'Sound on';
}
function setPaused(v) {
  paused = v && inGame();
  $('pause').classList.toggle('hide', !paused);
  keys.clear();
  dropStick();
  if (paused) {
    unlock();
    audio.sleep();
  } else if (inGame() && !document.hidden) audio.wake();
}
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') return setPaused(!paused);
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (paused) return;
  if (e.code === 'Space' && !e.repeat && inGame()) pressed = true;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { if (!TEST) setPaused(true); });
// Leaving for another app or tab pauses the play and always stops the sound, even on the menus.
function leave() {
  if (!TEST) setPaused(true);
  audio.sleep();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leave();
  else if (inGame() && !paused) audio.wake();
});
addEventListener('pagehide', leave);
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && inGame() && !paused) setPaused(true);
});
$('view').addEventListener('mousedown', (e) => {
  if (TOUCH || e.button !== 0 || paused || !inGame()) return;
  if (!document.pointerLockElement) lock();
  pressed = true;
});
addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement) return;
  // As a cornerback the camera turns by itself.
  if (!covering()) yaw = clamp(yaw - e.movementX * 0.0022, -1.9, 1.9);
  pitch = clamp(pitch + e.movementY * 0.0016, -0.25, 0.45);
});

// Touch: a thumbstick appears wherever the left thumb lands, and the whole right side is the button.
const STICK = 56; // how far the knob moves, in pixels
const stick = { id: null, x: 0, y: 0, cx: 0, cy: 0 };
function drawStick() {
  const held = stick.id !== null;
  $('stick').style.left = held ? `${stick.cx}px` : '';
  $('stick').style.top = held ? `${stick.cy}px` : '';
  $('stick').classList.toggle('held', held);
  $('knob').style.transform = `translate(${stick.x * STICK}px, ${-stick.y * STICK}px)`;
}
function dropStick() {
  Object.assign(stick, { id: null, x: 0, y: 0 });
  drawStick();
}
function moveStick(e) {
  let dx = e.clientX - stick.cx;
  let dy = e.clientY - stick.cy;
  const d = Math.hypot(dx, dy);
  if (d > STICK) {
    // Drag the stick along, so turning back works right away.
    stick.cx += dx * (1 - STICK / d);
    stick.cy += dy * (1 - STICK / d);
    dx *= STICK / d;
    dy *= STICK / d;
  }
  stick.x = dx / STICK;
  stick.y = -dy / STICK;
  drawStick();
}
if (TOUCH) {
  const pad = $('touch');
  pad.addEventListener('pointerdown', (e) => {
    if (paused || !inGame()) return;
    if (e.clientX < innerWidth / 2) {
      if (stick.id !== null) return;
      Object.assign(stick, { id: e.pointerId, cx: e.clientX, cy: e.clientY });
      moveStick(e);
    } else {
      pressed = true;
      $('act').classList.add('down');
      setTimeout(() => $('act').classList.remove('down'), 120);
    }
  });
  addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) moveStick(e); });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => { if (e.pointerId === stick.id) dropStick(); });
  // Keep Safari from zooming or scrolling the page.
  for (const type of ['gesturestart', 'touchmove']) document.addEventListener(type, (e) => { if (type === 'gesturestart' || inGame()) e.preventDefault(); }, { passive: false });
  $('pausebtn').onclick = () => setPaused(true);
}
$('soundbtn').onclick = toggleSound;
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
// Back to the title screen, from the final score or in the middle of a game.
// A game you leave early doesn't count toward your best score.
function mainMenu() {
  resetGame(g);
  g.phase = 'title';
  setPaused(false);
  newPlayView();
  for (const id of ['over', 'hud']) $(id).classList.add('hide');
  $('title').classList.remove('hide');
}
$('change').onclick = $('leave').onclick = mainMenu;
$('resume').onclick = () => { setPaused(false); lock(); };
document.querySelectorAll('.quit').forEach((b) => { b.onclick = () => window.close(); });

function readInput() {
  const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0);
  let rx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  let fy = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  const push = Math.hypot(stick.x, stick.y);
  if (push > 0.2) {
    // Full speed well before the edge.
    const s = Math.min(1, push / 0.7) / push;
    rx = stick.x * s;
    fy = stick.y * s;
  }
  // Movement follows where the camera is looking. When it turns by itself, you keep
  // going the way you were until you steer somewhere new, so you never veer off.
  const now = rx || fy ? Math.atan2(rx, fy) : null;
  const same = now !== null && steerDir !== null && Math.cos(now - steerDir) > 0.8;
  if (!covering() || !same) {
    steerYaw = yaw;
    steerDir = now;
  }
  const s = Math.sin(steerYaw);
  const c = Math.cos(steerYaw);
  const out = { x: rx * c - fy * s, y: fy * c + rx * s, action: pressed };
  pressed = false;
  return out;
}

// ---------- recording for replays ----------
let rec = [];
let clock = 0;
let keyMoment = 0;
let replay = null;
const copy = (p) => ({ x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, leap: p.leap || 0, juke: p.juke || 0, stun: p.stun || 0, dive: p.dive || 0, throwT: p.throwT, id: p.id, eng: p.eng, on: p.on, target: p.target });
function snapshot() {
  return {
    at: clock, phase: g.phase, t: g.t, deadT: g.deadT || 0, los: g.los, tackler: g.tackler,
    kind: g.result && g.result.kind, held: g.ball.held,
    wr: copy(g.wr), cb: copy(g.cb), fs: copy(g.fs), qb: copy(g.qb),
    defs: g.defs.map(copy), blockers: g.blockers.map(copy), chasers: g.chasers.map(copy), hole: g.hole,
    ball: { x: g.ball.x, y: g.ball.y, z: g.ball.z },
    pass: g.phase === 'air' ? { tx: g.pass.tx, ty: g.pass.ty, left: g.pass.T - g.pass.t } : null,
  };
}
function newPlayView() {
  rec = [];
  replay = null;
  trailPts = [];
  keyMoment = 0;
  yaw = steerYaw = covering() ? Math.PI : 0;
  steerDir = null;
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
  // Only your player stands on the title screen. The same goes for a cornerback's final
  // screen, where whoever chased him down would block the view.
  const alone = S.phase === 'title' || (covering() && S.phase === 'gameover');
  for (const m of everyone()) m.root.visible = m === (covering() ? cbM : wrM) || !alone;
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
  else if (S.wr.stun > 0) move = 'fall';
  else if (downed) move = 'fall';
  else if (dead && S.kind === 'return') move = S.tackler === 'wr' ? 'dive' : 'run';
  else if (dead && S.kind === (covering() ? 'allowed' : 'touchdown')) { move = 'celebrate'; face = S.deadT * 2.5; }
  else if (dead) move = S.held === 'wr' ? 'carry' : 'sad';
  else if (S.phase === 'gameover' && !covering()) { move = g.touchdowns ? 'celebrate' : 'carry'; face = 0; }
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

// You, as the cornerback, once the ball is snapped
function poseYou(S, dead, downed) {
  const { cb, wr } = S;
  if (S.phase === 'gameover') return { move: g.touchdowns || g.picks ? 'celebrate' : 'carry', face: 0, look: null };
  if (cb.leap > 0 && !dead) return { move: 'leap', face: null, look: S.ball };
  if (cb.dive > 0 || (downed && S.tackler === 'cb')) return { move: 'dive', face: null, look: wr };
  if (cb.stun > 0) return { move: 'fall', face: null, look: wr };
  if (S.phase === 'return') return { move: cb.juke > 0 ? 'juke' : 'carry', face: null, look: null };
  if (dead) {
    if (S.kind === 'touchdown') return { move: 'celebrate', face: S.deadT * 2.5, look: null };
    if (S.kind === 'return') return { move: S.tackler ? 'fall' : 'carry', face: null, look: null };
    if (S.kind === 'breakup') return { move: 'celebrate', face: Math.PI, look: null };
    return { move: S.kind === 'allowed' ? 'sad' : 'run', face: null, look: wr };
  }
  // Backpedal while he is still in front of you.
  const backing = S.phase === 'route' && cb.y > wr.y + 1;
  return { move: 'run', face: backing ? Math.PI : null, look: S.phase === 'air' ? S.ball : wr };
}

// Passing plays: the linemen are only for show, until you intercept one.
function posePass(S, dt, dead, downed) {
  // Cornerback
  let move = 'run';
  let face = null;
  let look = S.wr;
  if (S.phase === 'presnap' || S.phase === 'title') { move = 'stance'; face = S.phase === 'title' && covering() ? 0 : Math.PI; }
  else if (covering()) ({ move, face, look } = poseYou(S, dead, downed));
  else if (S.phase === 'route' && S.t < 0.9) face = Math.PI;
  else if (S.cb.leap > 0) { move = 'leap'; look = S.ball; }
  else if (S.phase === 'air') look = S.ball;
  else if (downed && S.tackler === 'cb') move = 'dive';
  else if (S.cb.stun > 0) move = 'fall';
  else if (dead && S.kind === 'interception') move = 'carry';
  else if (dead && S.kind === 'touchdown') move = 'sad';
  animatePlayer(cbM, { ...S.cb, move, face, look, u: 1 - S.cb.leap / 0.5, hold: S.held === 'cb' }, dt, W);

  // Safety
  move = 'run';
  face = S.phase === 'presnap' || S.phase === 'route' ? Math.PI : null;
  if (downed && S.tackler === 'fs') move = 'dive';
  else if (S.fs.stun > 0) move = 'fall';
  animatePlayer(fsM, { ...S.fs, move, face, look: S.ball }, dt, W);

  // Quarterback
  const thr = S.qb.throwT;
  const qf = Math.atan2(-(S.wr.x - S.qb.x), S.wr.y - S.qb.y);
  if (S.chasers.length) {
    const chase = (p) => (p.stun > 0 ? 'fall' : dead && S.tackler === p.id ? 'dive' : 'run');
    S.chasers.forEach((p, i) => animatePlayer(i ? line[i - 1].m : qbM, { ...p, move: chase(p), face: null, look: S.cb }, dt, W));
  } else animatePlayer(qbM, {
    ...S.qb, vx: 0, vy: S.phase === 'route' && S.t < 1.2 ? -2.4 : 0,
    move: thr >= 0 && thr < 0.5 ? 'throw' : thr >= 0 ? 'run' : 'drop', u: thr, face: S.phase === 'presnap' ? 0 : qf, look: S.wr,
  }, dt, W);

  // Linemen push in the middle
  const live = S.phase !== 'presnap' && S.phase !== 'title';
  const push = live ? Math.min(2.2, S.t * 0.6) : 0;
  for (const l of line) {
    if (l.off && S.chasers.length) continue;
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
    const gap = (p) => (S.pass ? Math.hypot(p.x - S.pass.tx, p.y - S.pass.ty) : 99);
    const mine = covering() && S.cb.leap > 0 && gap(S.cb) < gap(S.wr);
    const [who, M] = mine ? [S.cb, cbM] : [S.wr, wrM];
    if (S.pass && S.pass.left < 0.3 && gap(who) < (who.leap > 0 ? 2.5 : 1.4)) {
      M.root.updateWorldMatrix(true, true);
      M.joints.L.elbow.localToWorld(handL.set(0, -0.36, 0));
      M.joints.R.elbow.localToWorld(handR.set(0, -0.36, 0));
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
  openRing.visible = S.phase === 'route' || carrying || (covering() && (S.phase === 'presnap' || S.phase === 'air' || S.phase === 'run'));
  openRing.material.depthTest = !carrying;
  if (carrying) {
    openRing.position.x = S.wr.x - W / 2;
    openRing.position.z = -S.wr.y;
    openRing.material.color.setHex(0xffffff);
  } else if (openRing.visible) {
    openRing.position.x = S.wr.x - W / 2;
    openRing.position.z = -S.wr.y;
    const d = Math.hypot(S.wr.x - S.cb.x, S.wr.y - S.cb.y);
    const [far, close] = covering() ? [0xff4b4b, 0x44e07a] : [0x44e07a, 0xff4b4b];
    openRing.material.color.setHex(covering() && S.phase === 'presnap' ? 0xffffff : d > 2.6 ? far : d > 1.6 ? 0xffd23e : close);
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
// Turns the camera to keep the play in front of the cornerback.
function coverYaw(S, dt) {
  const { cb, wr } = S;
  let x = wr.x;
  let y = wr.y;
  let want = null;
  if (S.phase === 'return' || S.held === 'cb') want = Math.PI;
  else if (S.phase === 'air') {
    x = S.pass.tx;
    y = S.pass.ty;
  } else if (S.phase === 'route' || S.phase === 'run') {
    // Look ahead of him as he draws level, so you turn and run with him.
    const lead = 0.9 * clamp(1 - (cb.y - wr.y) / 3, 0, 1);
    x += wr.vx * lead;
    y += wr.vy * lead;
  } else return;
  // Too close to aim at without spinning, so hold still.
  if (want === null && Math.hypot(x - cb.x, y - cb.y) < 2) return;
  if (want === null) want = Math.atan2(-(x - cb.x), y - cb.y);
  const turn = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
  yaw += clamp(turn * (1 - Math.exp(-6 * dt)), -4.5 * dt, 4.5 * dt);
}
function chaseCam(S, dt) {
  if (covering()) coverYaw(S, dt);
  const x = you(S).x - W / 2;
  const z = -you(S).y;
  const air = S.phase === 'air';
  // Sit higher behind the running back to see over the linemen.
  const high = S.blockers.length > 0 && S.wr.y < S.los + 9;
  // Stay high behind the cornerback too, so he doesn't hide the receiver.
  const back = high || covering() ? 8 : air ? 8.5 : 7;
  const up = (high ? 6.8 : covering() ? 5.4 : air ? 4.8 : 3.5) + pitch * 8;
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
  wantAim.set(carrier(S).x - W / 2, 1.5, -carrier(S).y);
  moveCam(dt, 8);
}
function titleCam(t, dt) {
  const x = you(g).x - W / 2;
  const z = -you(g).y;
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
const COVER_PROMPTS = {
  presnap: 'Get set. They can snap it any time',
  route: 'Stay close to him. Green means covered',
  air: 'Get to the ring. Leap when it turns green',
  run: 'Tackle him! Dive when you get close',
  return: 'You got it! Run it back',
  dead: 'Next play',
};
// What the touch button does right now
const BUTTON = { presnap: 'HIKE', route: 'THROW', air: 'LEAP', handoff: '', run: 'JUKE', return: 'JUKE', dead: 'NEXT' };
const COVER_BUTTON = { presnap: '', route: '', run: 'DIVE' };
let lastPrompt = '';
function hud() {
  const label = (covering() ? COVER_BUTTON[g.phase] : undefined) ?? BUTTON[g.phase] ?? '';
  if ($('act').textContent !== label) $('act').textContent = label;

  $('score').textContent = g.score;
  $('play').textContent = `${g.play}/${PLAYS_PER_GAME}`;
  $('stat').textContent = rushing() ? g.broken : covering() ? g.stops : g.catches;
  $('yards').textContent = g.yards;
  $('best').textContent = Math.max(best, g.score);
  const last = g.phase === 'dead' && g.play === PLAYS_PER_GAME ? 'See your final score' : (covering() ? COVER_PROMPTS : PROMPTS)[g.phase] || '';
  if (last !== lastPrompt) {
    lastPrompt = last;
    // There's no button to show while you wait for the other team to snap the ball.
    const waiting = covering() && g.phase === 'presnap';
    $('prompt').innerHTML = waiting ? '' : `<kbd>${g.phase === 'handoff' || g.phase === 'return' || (covering() && g.phase === 'route') ? (TOUCH ? 'Left thumb' : 'W A S D') : TOUCH ? 'Tap' : 'Click'}</kbd>`;
    $('prompt').append(last);
  }
  $('pocket').classList.toggle('hide', g.phase !== 'route' || covering());
  $('pocketbar').style.transform = `scaleX(${clamp(1 - g.t / 4.5, 0, 1)})`;
}
function showResult() {
  const r = g.result;
  const good = r.points > 0;
  $('result').className = good ? '' : 'bad';
  if (covering()) {
    const yds = (n) => `${n} yard${n === 1 ? '' : 's'}`;
    $('rtext').textContent = r.kind === 'tackle' && good ? 'QUICK STOP!' : r.kind === 'tackle' || r.kind === 'catch-out' ? 'HE CAUGHT IT' : r.text;
    const info = r.picked ? `Ran it back ${yds(r.returned)}`
      : { incomplete: 'He never got to it', breakup: 'You knocked it away' }[r.kind] || `He gained ${yds(r.gained)}`;
    $('rinfo').textContent = `${info}. ${good ? `+${r.points} points` : 'Stay closer and leap for the ball.'}`;
    return;
  }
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
const HYPE = { handoff: 0.35, throw: 0.35, catch: 0.7, broke: 0.8, touchdown: 1.2, tackle: 0.45, 'catch-out': 0.45, steal: 1, return: 0.7, allowed: 0.12, interception: 0.15, breakup: 0.2, incomplete: 0.12, snap: 0.22 };
function finalStats() {
  if (rushing()) return [['Broken tackles', g.broken], ['Yards', g.yards], ['Touchdowns', g.touchdowns]];
  // For a cornerback, g.touchdowns are the ones he scores himself.
  if (covering()) return [['Stops', `${g.stops}/${PLAYS_PER_GAME}`], ['Interceptions', g.picks], ['Yards allowed', g.yards], ['TDs allowed', g.log.filter((k) => k === 'allowed').length]];
  return [['Catches', `${g.catches}/${PLAYS_PER_GAME}`], ['Yards', g.yards], ['Touchdowns', g.touchdowns]];
}
function showFinal(oldBest) {
  $('big').textContent = g.score;
  $('stats').replaceChildren(...finalStats().map(([name, value]) => {
    const cell = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = name;
    dd.textContent = value;
    cell.append(dt, dd);
    return cell;
  }));
  // A new best is already the big number, so show the one it beat instead.
  const record = g.score > oldBest;
  $('record').classList.toggle('new', record);
  $('record').classList.toggle('hide', !best);
  $('recordname').textContent = record ? (oldBest ? 'New best score! Old best' : 'New best score!') : `Best as ${POSITIONS[g.mode].name.toLowerCase()}`;
  $('recordscore').textContent = record ? oldBest || '' : best;
}
function handleEvents() {
  for (const e of g.events.splice(0)) {
    audio.play(e);
    if (HYPE[e]) hype = Math.max(hype * 0.6, HYPE[e]);
    if (e === 'catch' || e === 'steal' || (covering() && e === 'incomplete') || e === 'interception' || e === 'breakup') keyMoment = clock;
    if (rushing() && (e === 'broke' || (g.result && e === g.result.kind && !keyMoment))) keyMoment = clock;
    if (e === 'catch' || e === 'steal') shake = 0.4;
    if (e === 'tackle' || (e === 'return' && g.tackler)) shake = 1;
    if (e === 'touchdown') popConfetti(you(g).x - W / 2, -you(g).y);
    if (g.result && e === g.result.kind) showResult();
    if (e === 'gameover') {
      unlock();
      audio.sleep();
      replay = null;
      g.ball.held = covering() ? 'cb' : 'wr';
      camReady = false;
      const oldBest = best;
      best = Math.max(best, g.score);
      localStorage.setItem(POSITIONS[g.mode].bestKey, best);
      $('hud').classList.add('hide');
      $('over').classList.remove('hide');
      showFinal(oldBest);
    }
  }
}

// ---------- main loop ----------
function advance(real) {
  // Slow the moment of the catch down a touch, like a highlight.
  let scale = 1;
  if (g.phase === 'air') {
    const left = g.pass.T - g.pass.t;
    if (left < 0.4 && Math.hypot(you(g).x - g.pass.tx, you(g).y - g.pass.ty) < 5) scale = 0.6;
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
    if (['route', 'air', 'handoff', 'run', 'return'].includes(g.phase) || (g.phase === 'dead' && g.deadT < 1.2)) rec.push(S);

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
    world.update(t, hype * 0.8, you(S).x - W / 2, -you(S).y);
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
  const sharpness = createSharpness(fullSharpness);
  renderer.setAnimationLoop((now) => {
    const since = (now - last) / 1000;
    const real = Math.min(0.05, Math.max(0, since));
    last = now;
    frame(real, now / 1000);
    const ratio = TOUCH && !paused ? sharpness.frame(since) : null;
    if (ratio) renderer.setPixelRatio(ratio);
  });
}

// On the web, keep a copy so it also plays without internet.
if (location.protocol === 'https:' && 'serviceWorker' in navigator) {
  // When a new version has been saved, switch to it, but only from the title screen.
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && g.phase === 'title') location.reload(); });
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
}
