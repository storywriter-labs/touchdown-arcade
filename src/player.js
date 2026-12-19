// A jointed football player built from simple shapes, plus all his moves.
// Model units are yards. He faces -Z (downfield) when heading is 0.
import * as THREE from 'three';

const geo = {
  thigh: new THREE.CapsuleGeometry(0.115, 0.3, 4, 10),
  shin: new THREE.CapsuleGeometry(0.08, 0.32, 4, 10),
  shoe: new THREE.BoxGeometry(0.15, 0.11, 0.34),
  upper: new THREE.CapsuleGeometry(0.085, 0.2, 4, 10),
  fore: new THREE.CapsuleGeometry(0.065, 0.2, 4, 10),
  hand: new THREE.SphereGeometry(0.085, 10, 8),
  sleeve: new THREE.CapsuleGeometry(0.12, 0.1, 4, 10),
  chest: new THREE.CapsuleGeometry(0.24, 0.3, 6, 16),
  pads: new THREE.SphereGeometry(0.2, 16, 12),
  hips: new THREE.SphereGeometry(0.22, 14, 10),
  helmet: new THREE.SphereGeometry(0.205, 20, 16),
  face: new THREE.SphereGeometry(0.15, 14, 10),
  stripe: new THREE.TorusGeometry(0.2, 0.016, 6, 24, Math.PI),
  bar: new THREE.TorusGeometry(0.17, 0.014, 6, 14, Math.PI),
  neck: new THREE.CylinderGeometry(0.09, 0.1, 0.16, 10),
  number: new THREE.PlaneGeometry(0.44, 0.44),
};

const mats = new Map();
function mat(color, rough = 0.75, metal = 0) {
  const k = `${color}/${rough}/${metal}`;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return mats.get(k);
}

function numberTexture(number, name, color, outline) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.textAlign = 'center';
  x.fillStyle = color;
  if (name) {
    x.font = '900 50px Arial, sans-serif';
    x.fillText(name, 128, 52, 240);
  }
  x.font = '900 190px "Arial Black", Arial, sans-serif';
  x.lineWidth = 14;
  x.lineJoin = 'round';
  x.strokeStyle = outline;
  x.strokeText(number, 128, 226, 240);
  x.fillText(number, 128, 226, 240);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const KITS = {
  green: { jersey: 0x005a63, pants: 0xe9edee, helmet: 0x00424a, stripe: 0xa5acaf, text: '#ffffff', outline: '#101820', sock: 0x101820, shoe: 0x16191c },
  away: { jersey: 0xf2f2f2, pants: 0xb3202c, helmet: 0xb3202c, stripe: 0xffffff, text: '#b3202c', outline: '#3a0a0e', sock: 0xb3202c, shoe: 0xf5f5f5 },
};

export function createPlayer({ kit, number, name = '', skin = 0x7a4a2e, bulk = 1, gloves = 0xf2f2f2 }) {
  const K = KITS[kit];
  const add = (parent, g, m, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const grp = (parent, x, y, z) => {
    const o = new THREE.Group();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const jersey = mat(K.jersey);
  const pants = mat(K.pants);
  const skinM = mat(skin, 0.6);

  const root = new THREE.Group();
  const body = grp(root, 0, 0, 0);
  body.scale.set(bulk, 1, bulk);
  add(body, geo.hips, pants, 0, 1.0, 0).scale.set(1, 0.8, 0.85);

  const torso = grp(body, 0, 1.02, 0);
  add(torso, geo.chest, jersey, 0, 0.36, 0).scale.set(1.05, 1, 0.78);
  add(torso, geo.pads, jersey, -0.25, 0.6, 0).scale.set(1.05, 0.72, 1);
  add(torso, geo.pads, jersey, 0.25, 0.6, 0).scale.set(1.05, 0.72, 1);
  const back = new THREE.MeshStandardMaterial({ map: numberTexture(number, name, K.text, K.outline), transparent: true, roughness: 0.8 });
  const front = new THREE.MeshStandardMaterial({ map: numberTexture(number, '', K.text, K.outline), transparent: true, roughness: 0.8 });
  const nb = new THREE.Mesh(geo.number, back);
  nb.position.set(0, 0.42, 0.205);
  torso.add(nb);
  const nf = new THREE.Mesh(geo.number, front);
  nf.position.set(0, 0.38, -0.205);
  nf.rotation.y = Math.PI;
  nf.scale.setScalar(0.85);
  torso.add(nf);

  add(torso, geo.neck, skinM, 0, 0.75, 0);
  const head = grp(torso, 0, 0.94, 0);
  add(head, geo.helmet, mat(K.helmet, 0.25, 0.3)).scale.set(0.95, 1, 1.08);
  add(head, geo.face, skinM, 0, -0.03, -0.1);
  const stripe = add(head, geo.stripe, mat(K.stripe, 0.4));
  stripe.rotation.y = Math.PI / 2;
  stripe.scale.set(1.1, 1.02, 1);
  for (const y of [-0.04, -0.1, -0.16]) {
    const bar = add(head, geo.bar, mat(0xdadada, 0.4, 0.4), 0, y, -0.08);
    bar.rotation.x = -Math.PI / 2;
  }

  const limb = (side) => {
    const shoulder = grp(torso, side * 0.36, 0.6, 0);
    add(shoulder, geo.sleeve, jersey, 0, -0.07, 0);
    add(shoulder, geo.upper, skinM, 0, -0.18, 0);
    const elbow = grp(shoulder, 0, -0.34, 0);
    add(elbow, geo.fore, skinM, 0, -0.14, 0);
    add(elbow, geo.hand, mat(gloves), 0, -0.32, 0);
    const hip = grp(body, side * 0.13, 0.98, 0);
    add(hip, geo.thigh, pants, 0, -0.22, 0);
    const knee = grp(hip, 0, -0.47, 0);
    add(knee, geo.shin, mat(K.sock), 0, -0.2, 0);
    add(knee, geo.shoe, mat(K.shoe, 0.5), 0, -0.45, -0.06);
    return { shoulder, elbow, hip, knee };
  };
  const L = limb(-1);
  const R = limb(1);
  root.scale.setScalar(1.08);

  const joints = { body, torso, head, L, R };
  // Smoothed pose values so every change of move blends like real motion.
  const cur = {};
  return { root, joints, cur, heading: 0, stride: 0 };
}

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// pose: { x, y, vx, vy, move, u, face, look }  (x, y in field yards)
// move: run | stance | drop | throw | leap | reach | carry | juke | fall | dive | celebrate | block | sad
export function animatePlayer(P, pose, dt, W) {
  const sp = Math.hypot(pose.vx, pose.vy);
  const k = Math.min(1, sp / 7.5);
  let want = P.heading;
  if (pose.face != null) want = pose.face;
  else if (sp > 0.8) want = Math.atan2(-pose.vx, pose.vy);
  P.heading += angDiff(want, P.heading) * (1 - Math.exp(-13 * dt));
  // Feet go backward when he backpedals.
  const fwd = -Math.sin(P.heading) * pose.vx + Math.cos(P.heading) * pose.vy;
  P.stride += (fwd < -0.5 ? -1 : 1) * sp * 1.75 * dt;
  const s = Math.sin(P.stride);
  const c = Math.cos(P.stride);

  const t = {
    y: Math.abs(c) * 0.07 * k,
    lean: -0.28 * k,
    roll: 0,
    twist: s * 0.18 * k,
    hipL: s * 0.95 * k + 0.12 * k, hipR: -s * 0.95 * k + 0.12 * k,
    kneeL: -(0.1 + 1.35 * Math.max(0, c) * k), kneeR: -(0.1 + 1.35 * Math.max(0, -c) * k),
    shL: -s * 0.95 * k, shR: s * 0.95 * k,
    elL: 0.25 + 1.25 * k, elR: 0.25 + 1.25 * k,
    outL: -0.12, outR: 0.12,
  };
  const now = performance.now() / 1000;
  const breathe = Math.sin(now * 2.4 + P.root.id) * 0.03;
  let rate = 22;
  switch (pose.move) {
    case 'stance':
      Object.assign(t, { lean: -0.5 + breathe, hipL: 0.95, hipR: 0.1, kneeL: -0.75, kneeR: -0.55, shL: 0.35, shR: 0.2, elL: 0.7, elR: 0.7, y: -0.14 });
      break;
    case 'block': {
      const j = Math.sin(now * 9 + P.root.id) * 0.2;
      Object.assign(t, { lean: -0.35, hipL: 0.5 + j, hipR: 0.2 - j, kneeL: -0.6, kneeR: -0.5, shL: 1.35 + j * 0.5, shR: 1.35 - j * 0.5, elL: 0.35, elR: 0.35, y: -0.08 });
      break;
    }
    case 'drop':
      Object.assign(t, { lean: 0.03, shL: 0.75, shR: 0.75, elL: 1.75, elR: 1.75, outL: 0.25, outR: -0.25 });
      break;
    case 'throw': {
      const u = Math.min(1, pose.u / 0.3);
      Object.assign(t, { lean: 0.15 - 0.45 * u, twist: -0.6 + 1.1 * u, shR: 3.1 - 2.4 * u, elR: 1.3 * (1 - u) + 0.1, shL: 1.1 - 1.2 * u, elL: 0.6, hipL: 0.45, hipR: -0.3, kneeL: -0.3, kneeR: -0.35 });
      rate = 40;
      break;
    }
    case 'reach':
      Object.assign(t, { shL: 2.0, shR: 2.0, elL: 0.35, elR: 0.35, outL: 0.12, outR: -0.12 });
      break;
    case 'leap':
      Object.assign(t, { y: Math.sin(Math.PI * Math.min(1, pose.u)) * 0.95, lean: 0.05, shL: 2.95, shR: 2.95, elL: 0.12, elR: 0.12, outL: 0.12, outR: -0.12, hipL: 0.5, hipR: -0.35, kneeL: -1.0, kneeR: -0.7 });
      rate = 30;
      break;
    case 'carry':
      Object.assign(t, { shR: 0.35, elR: 1.95, outR: -0.1 });
      break;
    case 'juke':
      Object.assign(t, { roll: pose.vx > 0 ? -0.42 : 0.42, lean: -0.15, shR: 0.35, elR: 1.95, shL: 1.3, outL: -0.8, y: -0.12 });
      break;
    case 'fall':
      Object.assign(t, { lean: -1.5, y: 0.16, shL: 2.3, shR: pose.hold ? 0.4 : 2.3, elL: 0.3, elR: pose.hold ? 1.9 : 0.3, hipL: 0.15, hipR: -0.1, kneeL: -0.5, kneeR: -0.2 });
      rate = 9;
      break;
    case 'dive':
      Object.assign(t, { lean: -1.4, y: 0.2, shL: 2.6, shR: 2.6, elL: 0.4, elR: 0.4, hipL: -0.1, hipR: 0.1, kneeL: -0.6, kneeR: -0.3 });
      rate = 11;
      break;
    case 'celebrate': {
      const j = Math.abs(Math.sin(now * 6));
      Object.assign(t, { y: j * 0.45, lean: 0.08, shL: 2.7 + Math.sin(now * 12) * 0.25, shR: 2.7 - Math.sin(now * 12) * 0.25, elL: 0.3, elR: 0.3, outL: -0.35, outR: 0.35, hipL: 0.3 * j, hipR: 0.1, kneeL: -0.8 * j, kneeR: -0.5 * j });
      break;
    }
    case 'sad':
      Object.assign(t, { lean: -0.35 + breathe, shL: 0.25, shR: 0.25, elL: 0.5, elR: 0.5 });
      break;
    default:
      if (k < 0.15) t.lean += breathe;
  }
  const q = P.cur;
  for (const key in t) q[key] = q[key] === undefined ? t[key] : damp(q[key], t[key], rate, dt);

  const { body, torso, head, L, R } = P.joints;
  P.root.position.set(pose.x - W / 2, 0, -pose.y);
  P.root.rotation.y = P.heading;
  body.position.y = q.y;
  // Falling tips the whole body; running only leans the torso.
  const tip = pose.move === 'fall' || pose.move === 'dive';
  q.tip = damp(q.tip || 0, tip ? 1 : 0, rate, dt);
  body.rotation.x = q.lean * q.tip;
  torso.rotation.x = q.lean * (1 - q.tip);
  body.rotation.z = q.roll;
  torso.rotation.y = q.twist;
  L.hip.rotation.x = q.hipL;
  R.hip.rotation.x = q.hipR;
  L.knee.rotation.x = q.kneeL;
  R.knee.rotation.x = q.kneeR;
  L.shoulder.rotation.set(q.shL, 0, q.outL);
  R.shoulder.rotation.set(q.shR, 0, q.outR);
  L.elbow.rotation.x = q.elL;
  R.elbow.rotation.x = q.elR;

  let turn = 0;
  if (pose.look) {
    const a = Math.atan2(-(pose.look.x - pose.x), pose.look.y - pose.y);
    turn = Math.max(-1.35, Math.min(1.35, angDiff(a, P.heading)));
  }
  q.turn = damp(q.turn || 0, turn, 10, dt);
  head.rotation.y = q.turn;
  head.rotation.x = -q.lean * 0.6 * (1 - q.tip);
}
