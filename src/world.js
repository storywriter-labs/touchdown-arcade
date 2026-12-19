// The stadium: field, stands, crowd, lights, goal posts.
import * as THREE from 'three';
import { FIELD } from './sim.js';

const W = FIELD.W;

function paintField(c, team) {
  const S = 34; // pixels per yard
  c.width = Math.round(W * S);
  c.height = 120 * S;
  const x = c.getContext('2d');
  const Y = (yd) => (110 - yd) * S; // field yard -> canvas row
  for (let yd = -10; yd < 110; yd += 5) {
    x.fillStyle = (yd / 5) % 2 === 0 ? '#2f7d36' : '#2a7030';
    x.fillRect(0, Y(yd + 5), c.width, 5 * S);
  }
  for (const [a, label, flip] of [[100, team.city.toUpperCase(), false], [-10, 'TOUCHDOWN', true]]) {
    x.fillStyle = team.main;
    x.fillRect(0, Y(a + 10), c.width, 10 * S);
    x.save();
    x.translate(c.width / 2, Y(a + 5));
    if (flip) x.rotate(Math.PI);
    x.fillStyle = '#ffffff';
    x.strokeStyle = team.endzoneOutline;
    x.lineWidth = 12;
    x.font = `900 ${6.2 * S}px "Arial Black", Arial, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.strokeText(label, 0, 0, c.width * 0.86);
    x.fillText(label, 0, 0, c.width * 0.86);
    x.restore();
  }
  // Grass speckle
  for (let i = 0; i < 60000; i++) {
    x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.045)';
    x.fillRect(Math.random() * c.width, Math.random() * c.height, 3, 8);
  }
  x.fillStyle = '#f4f6f4';
  for (let yd = 0; yd <= 100; yd += 5) {
    const w = yd === 0 || yd === 100 ? 9 : 4;
    x.fillRect(0, Y(yd) - w / 2, c.width, w);
  }
  for (let yd = 1; yd < 100; yd++) {
    for (const hx of [0.6, 23.6, W - 24.3, W - 1.3]) x.fillRect(hx * S, Y(yd) - 2, 0.7 * S, 4);
  }
  x.font = `900 ${2.6 * S}px "Arial Black", Arial, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (let yd = 10; yd <= 90; yd += 10) {
    const n = String(yd <= 50 ? yd : 100 - yd).split('').join(' ');
    for (const side of [0, 1]) {
      x.save();
      x.translate((side ? W - 10 : 10) * S, Y(yd));
      x.rotate(side ? -Math.PI / 2 : Math.PI / 2);
      x.fillText(n, 0, 0);
      x.restore();
    }
  }
  x.strokeStyle = '#f4f6f4';
  x.lineWidth = 16;
  x.strokeRect(8, 8, c.width - 16, c.height - 16);
}

export function createWorld(scene, team) {
  const canvas = document.createElement('canvas');
  paintField(canvas, team);
  const grass = new THREE.CanvasTexture(canvas);
  grass.colorSpace = THREE.SRGBColorSpace;
  grass.anisotropy = 16;
  scene.background = new THREE.Color(0x0a1424);
  scene.fog = new THREE.Fog(0x0a1424, 120, 260);

  const field = new THREE.Mesh(
    new THREE.PlaneGeometry(W, 120),
    new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }),
  );
  field.rotation.x = -Math.PI / 2;
  field.position.set(0, 0, -50);
  field.receiveShadow = true;
  scene.add(field);

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 24, 146),
    new THREE.MeshStandardMaterial({ color: 0x245c2b, roughness: 1 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.03, -50);
  apron.receiveShadow = true;
  scene.add(apron);

  // Stands and crowd
  const concrete = new THREE.MeshStandardMaterial({ color: 0x39424d, roughness: 1 });
  const wallM = new THREE.MeshStandardMaterial({ color: team.wall, roughness: 0.8 });
  const seats = [];
  const stand = (cx, cz, len, rot) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rot;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 1.6, 0.4), wallM);
    wall.position.y = 0.8;
    g.add(wall);
    for (let r = 0; r < 17; r++) {
      const deck = r > 8 ? 4 : 0;
      const row = new THREE.Mesh(new THREE.BoxGeometry(len, 1.1, 1.5), concrete);
      row.position.set(0, 1.3 + r * 0.95 + deck, -1.2 - r * 1.5);
      g.add(row);
      for (let i = 0; i < len / 1.15; i++) {
        if (Math.random() < 0.1) continue;
        const p = new THREE.Vector3(-len / 2 + 0.6 + i * 1.15 + Math.random() * 0.3, 2.35 + r * 0.95 + deck, -1.2 - r * 1.5);
        seats.push(p.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).add(g.position));
      }
    }
    scene.add(g);
  };
  stand(-(W / 2 + 11), -50, 138, Math.PI / 2);
  stand(W / 2 + 11, -50, 138, -Math.PI / 2);
  stand(0, -122, W + 18, 0);
  stand(0, 22, W + 18, Math.PI);

  const uni = { uTime: { value: 0 }, uHype: { value: 0.1 } };
  const crowdM = new THREE.MeshStandardMaterial({ roughness: 1 });
  crowdM.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = `uniform float uTime; uniform float uHype;\n${sh.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float ph = float(gl_InstanceID) * 1.7;
       transformed.y += abs(sin(uTime * (3.0 + mod(ph, 2.5)) + ph)) * uHype;`,
    );
  };
  const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 0.5, 2, 6), crowdM, seats.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  seats.forEach((p, i) => crowd.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  const dressCrowd = (palette) => {
    seats.forEach((p, i) => crowd.setColorAt(i, col.setHex(palette[Math.floor(Math.random() * palette.length)])));
    crowd.instanceColor.needsUpdate = true;
  };
  dressCrowd(team.crowd);
  crowd.frustumCulled = false;
  scene.add(crowd);

  // Goal posts
  const gold = new THREE.MeshStandardMaterial({ color: 0xf4c81e, roughness: 0.4, emissive: 0x4a3800 });
  for (const [z, dir] of [[-110.5, -1], [10.5, 1]]) {
    const cyl = (r, h, x, y, zz, rx = 0, rz = 0) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), gold);
      b.position.set(x, y, zz);
      b.rotation.set(rx, 0, rz);
      b.castShadow = true;
      scene.add(b);
    };
    cyl(0.16, 3.3, 0, 1.65, z + dir * 2);
    cyl(0.14, 2, 0, 3.3, z + dir, Math.PI / 2);
    cyl(0.1, 6.2, 0, 3.4, z, 0, Math.PI / 2);
    cyl(0.08, 10, -3.1, 8.4, z);
    cyl(0.08, 10, 3.1, 8.4, z);
  }
  // Pylons
  const orange = new THREE.MeshStandardMaterial({ color: 0xff6a13, emissive: 0x662200 });
  for (const px of [-W / 2, W / 2]) {
    for (const pz of [0, -100, 10, -110]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.2), orange);
      p.position.set(px, 0.25, pz);
      scene.add(p);
    }
  }
  // Light towers
  const lamp = new THREE.MeshBasicMaterial({ color: 0xf6fbff, fog: false });
  const pole = new THREE.MeshStandardMaterial({ color: 0x59626c });
  for (const lx of [-66, 66]) {
    for (const lz of [-8, -50, -92]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 42, 8), pole);
      p.position.set(lx, 21, lz);
      scene.add(p);
      const bank = new THREE.Group();
      bank.position.set(lx, 42, lz);
      for (let r = 0; r < 3; r++) {
        for (let i = 0; i < 6; i++) {
          const b = new THREE.Mesh(new THREE.CircleGeometry(0.85, 12), lamp);
          b.position.set((i - 2.5) * 2, (r - 1) * 2, 0);
          bank.add(b);
        }
      }
      bank.lookAt(0, 0, lz);
      scene.add(bank);
    }
  }

  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x3d6644, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 120 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xbfd8ff, 0.8);
  fill.position.set(-40, 40, 60);
  scene.add(fill);
  const front = new THREE.DirectionalLight(0xffffff, 1.0);
  front.position.set(-20, 25, -80);
  scene.add(front);

  // Blue line of scrimmage, drawn on the grass like TV does it
  const losLine = new THREE.Mesh(
    new THREE.PlaneGeometry(W, 0.28),
    new THREE.MeshBasicMaterial({ color: 0x2f7bff, transparent: true, opacity: 0.85 }),
  );
  losLine.rotation.x = -Math.PI / 2;
  losLine.position.y = 0.02;
  scene.add(losLine);

  return {
    losLine,
    setTeam(t) {
      paintField(canvas, t);
      grass.needsUpdate = true;
      wallM.color.setHex(t.wall);
      dressCrowd(t.crowd);
    },
    update(t, hype, focusX, focusZ) {
      uni.uTime.value = t;
      uni.uHype.value = hype;
      sun.target.position.set(focusX, 0, focusZ);
      sun.position.set(focusX + 22, 48, focusZ + 20);
    },
  };
}
