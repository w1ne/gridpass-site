import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const PLANT_URL = new URL('../investors/german-plant-flex/data/plants/DE16-11.json', import.meta.url).href;
const SPLIT = [
  { name: 'Production lines', share: 0.52, color: '#60a5fa' },
  { name: 'Cooling and HVAC', share: 0.19, color: '#fbbf24' },
  { name: 'Compressed air', share: 0.12, color: '#f59e0b' },
  { name: 'Lighting', share: 0.09, color: '#fcd34d' },
  { name: 'Offices', share: 0.08, color: '#93c5fd' },
];
const COL = { grid: 0x60a5fa, batt: 0x34d399, aux: 0xfbbf24 };
const LINES = [{ z: -9 }, { z: -3 }, { z: 3 }, { z: 9 }];
const HVACS = [{ z: -4 }, { z: 2 }, { z: 8 }];

const canvas = document.getElementById('tw-canvas');
const el = (id) => document.getElementById(id);
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060f1d);
scene.fog = new THREE.Fog(0x060f1d, 190, 400);

const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
camera.position.set(56, 34, 62);

const controls = new OrbitControls(camera, canvas);
controls.target.set(9, 8, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 38;
controls.maxDistance = 200;
controls.maxPolarAngle = 1.47;
controls.autoRotate = !reduce;
controls.autoRotateSpeed = 0.35;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

scene.add(new THREE.HemisphereLight(0x9dc0ff, 0x0a1830, 0.9));
const sun = new THREE.DirectionalLight(0xfff4e2, 2.9);
sun.position.set(64, 92, 46);
sun.castShadow = true;
sun.shadow.mapSize.set(window.innerWidth < 900 ? 1024 : 2048, window.innerWidth < 900 ? 1024 : 2048);
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 260;
sun.shadow.camera.left = -90;
sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90;
sun.shadow.camera.bottom = -90;
sun.shadow.bias = -0.0009;
scene.add(sun);
const hallLight = new THREE.PointLight(0x8ed4ff, 240, 70);
hallLight.position.set(0, 10.5, 2);
scene.add(hallLight);

const mat = {
  floor: new THREE.MeshStandardMaterial({ color: 0x0a1626, roughness: 0.92, metalness: 0.1 }),
  pad: new THREE.MeshStandardMaterial({ color: 0x16273f, roughness: 0.8, metalness: 0.2 }),
  shell: new THREE.MeshStandardMaterial({ color: 0x27405f, roughness: 0.58, metalness: 0.4 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x36527a, roughness: 0.46, metalness: 0.5 }),
  machine: new THREE.MeshStandardMaterial({ color: 0x3a5784, roughness: 0.4, metalness: 0.6 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x51627e, roughness: 0.38, metalness: 0.8 }),
  panel: new THREE.MeshStandardMaterial({ color: 0x0d1f3a, roughness: 0.22, metalness: 0.7, emissive: 0x0b2b52, emissiveIntensity: 0.4 }),
  led: new THREE.MeshStandardMaterial({ color: 0x9ae6ff, emissive: 0x38bdf8, emissiveIntensity: 1.2, roughness: 0.3 }),
  batt: new THREE.MeshStandardMaterial({ color: 0x183a33, roughness: 0.4, metalness: 0.6, emissive: 0x0d4a3a, emissiveIntensity: 0.6 }),
};

function box(w, h, d, m, x, y, z, ry = 0, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ground
const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), mat.floor);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(320, 80, 0x14263f, 0x0d1b2e);
grid.position.y = 0;
scene.add(grid);

// hall: 44 x 28, walls 13 high, open on the +z side
box(44, 0.5, 28, mat.pad, 0, 0.25, 0, 0, false);
box(44, 13, 0.7, mat.shell, 0, 6.5, -13.6);
box(0.7, 13, 28, mat.shell, -21.6, 6.5, 0);
box(0.7, 13, 28, mat.shell, 21.6, 6.5, 0);
box(44, 0.8, 0.7, mat.shell, 0, 12.6, 13.6);
box(46, 0.7, 30, mat.roof, 0, 13.2, 0);

// roof solar array
for (let r = 0; r < 5; r++) {
  for (let c = 0; c < 7; c++) {
    const p = box(5.2, 0.16, 3, mat.panel, -15.6 + c * 5.2, 13.9, -10 + r * 5, 0, false);
    p.rotation.x = -0.32;
  }
}

// production lines
const leds = [];
LINES.forEach((line, li) => {
  for (let k = 0; k < 4; k++) {
    const x = -14 + k * 9;
    box(7, 3.6, 4.4, mat.machine, x, 2.05, line.z);
    const strip = box(5.6, 0.24, 0.5, mat.led.clone(), x, 3.95, line.z + 1.6, 0, false);
    leds.push(strip);
    if (k < 3) box(2.2, 0.5, 1.1, mat.metal, x + 4.6, 3.1, line.z, 0, false);
  }
  box(36, 0.12, 0.4, mat.metal, 0, 0.06, line.z + 3.2, 0, false);
});

// internal bus ducts
box(30, 0.55, 0.55, mat.metal, -3, 9.2, 0);
LINES.forEach((line) => box(0.4, 6.4, 0.4, mat.metal, -15.5, 5.9, line.z * 0.28, 0, false));

// transformer yard
box(8, 4.6, 5.4, mat.metal, -34, 2.3, 0);
box(2.4, 0.9, 2.4, mat.metal, -35.6, 5.05, 0, 0, false);
box(2.4, 0.9, 2.4, mat.metal, -32.6, 5.05, 0, 0, false);
box(0.5, 6.2, 0.5, mat.metal, -38.5, 3.1, 0, 0, false);
box(0.5, 6.2, 0.5, mat.metal, -29.5, 3.1, 0, 0, false);

// pylon
const pylon = new THREE.Group();
[[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]].forEach(([px, pz]) => {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 21, 6), mat.metal);
  leg.position.set(px * 0.62, 10.5, pz * 0.62);
  leg.rotation.z = -Math.sign(px) * 0.075;
  leg.rotation.x = Math.sign(pz) * 0.075;
  leg.castShadow = true;
  pylon.add(leg);
});
[13.5, 16.6, 19.6].forEach((y, i) => {
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2 * (4.6 - i * 1.1), 0.34, 0.34), mat.metal);
  arm.position.set(0, y, 0);
  arm.castShadow = true;
  pylon.add(arm);
});
pylon.position.set(-52, 0, 0);
scene.add(pylon);

// cooling units and battery
HVACS.forEach((h) => {
  box(6, 3.4, 4, mat.metal, 30, 1.7, h.z);
  box(5.4, 0.3, 3.4, mat.panel, 30, 3.5, h.z, 0, false);
});
box(3.6, 6.2, 0.8, mat.metal, 22.6, 3.1, -12, 0, false);
const batt = box(9, 3.2, 3.6, mat.batt, 32, 1.6, -12);
box(8.4, 0.2, 0.5, mat.led, 32, 2.4, -10.1, 0, false);



// additional consumers inside the hall
box(11, 3, 5.5, mat.machine, 7, 1.75, 10.6);
box(10.4, 0.22, 0.4, mat.led, 7, 3.3, 13.2, 0, false);
box(9, 3, 4.5, mat.metal, -15.5, 1.75, 10.8);
for (let l = 0; l < 3; l++) box(30, 0.34, 0.5, mat.led, -2, 11.9, -8 + l * 5, 0, false);

// industrial detail: stacks, roof plant, ducting, wall glazing
const stack = new THREE.MeshStandardMaterial({ color: 0x4a5f80, roughness: 0.7, metalness: 0.35 });
[[-14, -17], [-9, -18.5]].forEach(([x, z]) => {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 24, 12), stack);
  c.position.set(x, 12, z);
  c.castShadow = true;
  scene.add(c);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.6, 12), mat.metal);
  cap.position.set(x, 24.2, z);
  scene.add(cap);
});
[[-10, 5], [2, 6], [12, 5]].forEach(([x, z]) => box(6, 2.2, 4, mat.metal, x, 14.6, z, 0, false));
const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 34, 10), mat.metal);
duct.rotation.z = Math.PI / 2;
duct.position.set(-2, 15.4, -11);
scene.add(duct);
for (let g = 0; g < 4; g++) {
  box(0.9, 8.4, 0.35, mat.panel, -21.9, 6.6, -9 + g * 6, 0, false);
  box(0.35, 8.4, 0.9, mat.panel, 21.9, 6.6, -9 + g * 6, 0, false);
}
[[-9, -3], [12, 0.4]].forEach(([x, z]) => box(5, 0.1, 0.35, mat.led, x, 0.09, z + 4.6, 0, false));

// on-model labels
const labels = [];
function label(text, x, y, z) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = '600 40px Inter, system-ui, sans-serif';
  c.width = Math.ceil(g.measureText(text).width) + 24;
  c.height = 64;
  const g2 = c.getContext('2d');
  g2.fillStyle = 'rgba(6,15,29,0.74)';
  g2.beginPath();
  g2.roundRect(0, 4, c.width, 56, 14);
  g2.fill();
  g2.font = '600 40px Inter, system-ui, sans-serif';
  g2.fillStyle = 'rgba(226,239,255,0.98)';
  g2.textBaseline = 'middle';
  g2.fillText(text, 12, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0.9 }));
  const h = 3.1;
  sp.scale.set((h * c.width) / c.height, h, 1);
  sp.position.set(x, y, z);
  sp.renderOrder = 5;
  scene.add(sp);
  labels.push(sp);
}
const marker = new THREE.MeshBasicMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.8 });
[[-46, 21.2, 1], [-34, 6.2, 0], [30, 4.6, 0], [33.5, 3.4, -12]].forEach(([x, y, z]) => {
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), marker);
  d.position.set(x, y, z);
  scene.add(d);
});
label('Grid connection', -11, 30.2, 2);
label('Transformer', -32, 9.2, 0);
label('Production hall', -1, 19.2, 0);
label('Cooling plant', 27, 9.6, 4);
label('Battery', 34, 6.2, -13);
resizeLabels();

/* ---------- energy flow ---------- */
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const flows = [
  { pts: [v(-52, 20.4, 0), v(-46, 14, 0), v(-38, 8, 0), v(-34, 5.2, 0), v(-29, 7.4, 0), v(-22, 9.2, 0), v(-18, 9.2, 0)], w: 0.16, c: COL.grid },
  ...[[-9, 0.09], [-3, 0.09], [3, 0.09], [9, 0.09]].map(([z, w]) => ({
    pts: [v(-18, 9.2, 0), v(-16.5, 7.4, z * 0.3), v(-15.5, 4.4, z * 0.62), v(-14, 4.2, z), v(12, 4.2, z)], w, c: COL.grid,
  })),
  ...HVACS.map((h) => ({ pts: [v(-4, 9.6, 0), v(6, 14.6, h.z * 0.3), v(18, 14.6, h.z * 0.7), v(26, 9, h.z), v(30, 4.1, h.z)], w: 0.05, c: COL.aux })),
  { pts: [v(-18, 9.2, 0), v(-17, 7.4, 6), v(-16.5, 4.4, 10.8), v(-15.5, 4.2, 10.8)], w: 0.08, c: COL.aux },
  { pts: [v(-8, 9.2, 0), v(0, 8.6, 5), v(6, 4.6, 9.8), v(7, 3.6, 10.6)], w: 0.05, c: COL.grid },
  { pts: [v(-18, 9.6, 0), v(-12, 11.9, -2), v(-6, 11.9, -8)], w: 0.06, c: COL.aux },
  { pts: [v(2, 9.6, 0), v(14, 11.5, -4), v(24, 7.4, -9), v(30, 3.4, -11.4), v(32, 3.4, -11.4)], w: 0.05, c: COL.batt },
];

const SAMPLES = 160;
const tubes = [];
const paths = flows.map((f) => {
  const curve = new THREE.CatmullRomCurve3(f.pts, false, 'catmullrom', 0.25);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 90, 0.16, 6, false),
    new THREE.MeshBasicMaterial({ color: f.c, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  scene.add(tube);
  tubes.push(tube);
  const pts = curve.getSpacedPoints(SAMPLES - 1).map((p) => [p.x, p.y, p.z]);
  return { pts, w: f.w, c: new THREE.Color(f.c) };
});

// arrowheads so the direction of flow reads at a glance
const chevronGeo = new THREE.ConeGeometry(1, 2.9, 8);
const chevrons = new THREE.Group();
paths.forEach((p) => {
  const m = new THREE.MeshBasicMaterial({ color: p.c.getHex(), transparent: true, opacity: 0.95 });
  [0.22, 0.42, 0.62, 0.84].forEach((u) => {
    const i = Math.round(u * (SAMPLES - 1));
    const a = p.pts[i - 1];
    const b = p.pts[i];
    if (!a || !b) return;
    const cone = new THREE.Mesh(chevronGeo, m);
    cone.position.set(b[0], b[1], b[2]);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize());
    chevrons.add(cone);
  });
});
scene.add(chevrons);

const TOTAL = 1100;
const pos = new Float32Array(TOTAL * 3);
const col = new Float32Array(TOTAL * 3);
const size = new Float32Array(TOTAL);
const parts = [];
let acc = 0;
paths.forEach((p, pi) => {
  const n = Math.max(6, Math.round(TOTAL * p.w));
  for (let i = 0; i < n; i++) {
    const idx = parts.length;
    if (idx >= TOTAL) break;
    parts.push({ p: pi, t: (i + ((acc * 7) % n)) % n / n, s: 0.055 + Math.random() * 0.03 });
    col.set([p.c.r, p.c.g, p.c.b], idx * 3);
    size[idx] = 3.2 + Math.random() * 4.4;
  }
  acc += n;
});

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
geo.setDrawRange(0, parts.length);
const flowMat = new THREE.ShaderMaterial({
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `
    attribute float aSize;
    varying vec3 vColor;
    void main() {
      vColor = color;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = max(1.4, aSize * (260.0 / -mv.z));
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - vec2(0.5));
      float a = smoothstep(0.5, 0.02, d);
      gl_FragColor = vec4(vColor, a * 0.72);
    }`,
});
const flowPoints = new THREE.Points(geo, flowMat);
flowPoints.frustumCulled = false;
scene.add(flowPoints);

function stepParticles(dt, load) {
  const speedScale = 0.35 + 1.55 * load;
  for (let i = 0; i < parts.length; i++) {
    const q = parts[i];
    q.t += dt * q.s * speedScale;
    if (q.t >= 1 || q.t < 0) q.t -= Math.floor(q.t);
    const path = paths[q.p];
    const f = q.t * (SAMPLES - 1);
    const i0 = Math.min(SAMPLES - 2, Math.floor(f));
    const k = f - i0;
    const a = path.pts[i0];
    const b = path.pts[i0 + 1];
    pos[i * 3] = a[0] + (b[0] - a[0]) * k;
    pos[i * 3 + 1] = a[1] + (b[1] - a[1]) * k;
    pos[i * 3 + 2] = a[2] + (b[2] - a[2]) * k;
  }
  geo.attributes.position.needsUpdate = true;
}

/* ---------- data ---------- */
const state = { series: [], cap: 0, day: 0, idx: 0, playing: false, peak: 0, peakAt: 0, base: Date.UTC(2016, 0, 1, 0, 15) };

function daySlice(day) {
  const s = day * 96;
  return state.series.slice(s, s + 96);
}

function fmtClock(i) {
  const d = new Date(state.base + i * 15 * 60 * 1000);
  const day = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${hh}:${mm}`;
}

/* ---------- control layer ----------
   Deterministic, auditable response over the measured series.
   Levers are declared, not inferred: a 1 MW / 2 MWh battery, and a
   curtailable share of the flexible consumers. Protected loads never shed. */
const BATT_KW = 1000;
const BATT_KWH = 2000;
const SHED = { 'Production lines': 0.25, 'Cooling and HVAC': 0.40, 'Compressed air': 0.50 };
const PROTECTED = new Set(['Lighting', 'Offices']);

function sheddable(kw) {
  let out = [];
  for (const s of SPLIT) {
    const f = SHED[s.name];
    if (!f) continue;
    out.push({ name: s.name, kw: kw * s.share * f });
  }
  return out;
}

function buildPlan(series, cap) {
  const plan = new Array(series.length);
  let soc = BATT_KWH * 0.5;
  let shifted = 0, curtailed = 0, constrained = 0, breach = 0, recharge = 0;
  for (let i = 0; i < series.length; i++) {
    const kw = series[i] || 0;
    let batt = 0, shed = 0, residual = 0, mode = 'normal';
    if (cap && kw > cap) {
      const gap = kw - cap;
      const availKwh = soc > 0 ? soc / 0.25 : 0;
      batt = Math.min(gap, BATT_KW, availKwh);
      soc -= batt * 0.25;
      shifted += batt * 0.25;
      let need = gap - batt;
      if (need > 0.5) {
        const parts = sheddable(kw).sort((a, b) => b.kw - a.kw);
        for (const part of parts) {
          const take = Math.min(need, part.kw);
          shed += take;
          need -= take;
          if (need <= 0.5) break;
        }
        curtailed += shed * 0.25;
      }
      residual = Math.max(0, need);
      constrained += 0.25;
      if (residual > 0.5) breach += 0.25;
      mode = residual > 0.5 ? 'breach' : shed > 0.5 ? 'constrained' : 'battery';
    } else if (cap && kw < cap * 0.85 && soc < BATT_KWH) {
      const charge = Math.max(0, Math.min(BATT_KW, (cap * 0.92 - kw), (BATT_KWH - soc) / 0.25));
      if (charge > 0.5) { soc += charge * 0.25; batt = -charge; mode = 'recharge'; recharge += 0.25; }
    }
    plan[i] = { kw, batt, shed, target: kw - batt - shed, residual, mode, soc };
  }
  return { plan, stats: { shifted, curtailed, constrained, breach, recharge } };
}

const MODE_LABEL = { normal: 'free import', battery: 'battery discharge', constrained: 'constrained', breach: 'ceiling breach', recharge: 'recharging' };

function fmtKw(v) { return `${v >= 0 ? '' : '−'}${Math.abs(Math.round(v))} kW`; }

function renderControl(step) {
  const mode = el('tw-mode');
  const list = el('tw-actions');
  if (!step) { list.innerHTML = ''; return; }
  mode.textContent = MODE_LABEL[step.mode] || step.mode;
  mode.className = `tw-tag m-${step.mode}`;
  const rows = [];
  if (step.batt > 0.5) rows.push(['Battery discharge', `+${fmtKw(step.batt)}`, 'hit']);
  else if (step.batt < -0.5) rows.push(['Battery charging', fmtKw(step.batt).replace('−', '−'), 'chg']);
  else rows.push(['Battery idle', '0 kW', '']);
  if (step.shed > 0.5) {
    const parts = sheddable(step.kw).sort((a, b) => b.kw - a.kw);
    let left = step.shed;
    const named = [];
    for (const p of parts) {
      const take = Math.min(left, p.kw);
      if (take > 0.5) named.push(`${p.name.split(' ')[0].toLowerCase()} ${Math.round(take)}`);
      left -= take;
      if (left <= 0.5) break;
    }
    rows.push(['Curtailed load', `−${Math.round(step.shed)} kW`, 'cut']);
    if (named.length) rows.push(['Shed today', named.join(' · '), 'sub']);
  }
  rows.push(['Protected loads', 'held', 'ok']);
  rows.push(['Commanded import', `${Math.round(step.target)} kW`, step.residual > 0.5 ? 'bad' : '']);
  if (step.residual > 0.5) rows.push(['Unserved', `${Math.round(step.residual)} kW`, 'bad']);
  list.innerHTML = rows.map(([k, v, cls]) => `<li class="${cls}"><span>${k}</span><b>${v}</b></li>`).join('');
}

function drawSpark() {
  const svg = el('tw-spark');
  const day = daySlice(state.day);
  const top = Math.max(state.cap, ...day) * 1.08 || 1;
  const x = (i) => (i / 95) * 300;
  const y = (kw) => 50 - (kw / top) * 46;
  const line = day.map((kw, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(kw).toFixed(1)}`).join(' ');
  const cmd = state.plan
    ? day.map((_, i) => state.plan[state.day * 96 + i]).map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Math.max(0, p?.target ?? 0)).toFixed(1)}`).join(' ')
    : '';
  const area = `${line} L300,52 L0,52 Z`;
  svg.innerHTML = `
    <path d="${area}" fill="rgba(56,189,248,0.16)" />
    <path d="${line}" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linejoin="round" />
    ${cmd ? `<path d="${cmd}" fill="none" stroke="#34d399" stroke-width="1.4" stroke-dasharray="3 2" stroke-linejoin="round" />` : ''}
    ${state.cap ? `<line x1="0" y1="${y(state.cap).toFixed(1)}" x2="300" y2="${y(state.cap).toFixed(1)}" stroke="#f87171" stroke-width="1.2" stroke-dasharray="4 3" />` : ''}
    <circle id="tw-dot" cx="${x(state.idx).toFixed(1)}" cy="${y(day[state.idx] || 0).toFixed(1)}" r="3.2" fill="#eaf0f8" />`;
}

function renderBars(kw) {
  const ul = el('tw-bars');
  ul.innerHTML = SPLIT.map((s) => `
    <li><span>${s.name} <em>${(s.share * 100).toFixed(0)}%</em></span><b>${Math.round(s.share * kw)} kW</b>
    <span class="bar"><i style="width:${(s.share * 100).toFixed(0)}%;background:${s.color}"></i></span></li>`).join('');
}

let loadNow = 0;
const BLUE = new THREE.Color(COL.grid);
const RED = new THREE.Color(0xf87171);
const mainColor = new THREE.Color();

function tintImport(kw) {
  const f = state.cap ? Math.min(1, Math.max(0, (kw - state.cap) / (state.cap * 0.4))) : 0;
  mainColor.copy(BLUE).lerp(RED, f);
  if (tubes[0]) tubes[0].material.color.copy(mainColor);
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].p === 0) {
      col[i * 3] = mainColor.r;
      col[i * 3 + 1] = mainColor.g;
      col[i * 3 + 2] = mainColor.b;
    }
  }
  geo.attributes.color.needsUpdate = true;
}
function render() {
  const day = daySlice(state.day);
  const kw = day[state.idx] ?? 0;
  loadNow = state.peak ? kw / state.peak : 0;
  el('tw-kw').textContent = kw >= 1000 ? (kw / 1000).toFixed(2) : String(Math.round(kw));
  el('tw-kw').nextElementSibling.textContent = kw >= 1000 ? 'MW' : 'kW';
  el('tw-clock').textContent = fmtClock(state.day * 96 + state.idx);
  const breach = state.cap && kw > state.cap;
  const flag = el('tw-breach');
  flag.textContent = breach ? `+${Math.round(kw - state.cap)} kW over ceiling` : 'under ceiling';
  flag.classList.toggle('bad', !!breach);
  renderBars(kw);
  const step = state.plan ? state.plan[state.day * 96 + state.idx] : null;
  renderControl(step);
  if (step) {
    const tot = el('tw-ctl-tot');
    if (tot && state.stats) {
      tot.textContent = `${Math.round(state.stats.shifted / 1000)} MWh shifted · ${Math.round(state.stats.constrained)} h constrained · ${Math.round(state.stats.breach)} h unserved`;
    }
  }
  const dot = el('tw-dot');
  if (dot) {
    const top = Math.max(state.cap, ...day) * 1.08 || 1;
    dot.setAttribute('cx', ((state.idx / 95) * 300).toFixed(1));
    dot.setAttribute('cy', (50 - (kw / top) * 46).toFixed(1));
  }
  tintImport(kw);
  const heat = 0.5 + 1.5 * loadNow;
  leds.forEach((l) => { l.material.emissiveIntensity = heat; });
  const battStep = step ? step.batt : 0;
  batt.material.emissiveIntensity = 0.35 + loadNow * 0.5 + Math.min(1.6, Math.abs(battStep) / BATT_KW) * 1.1;
}

function setIdx(i) {
  state.idx = Math.max(0, Math.min(95, i));
  el('tw-time').value = String(state.idx);
  render();
}

function setDay(d) {
  const maxDay = Math.floor(state.series.length / 96) - 1;
  state.day = Math.max(0, Math.min(maxDay, d));
  state.idx = Math.min(state.idx, 95);
  drawSpark();
  render();
}

el('tw-time').addEventListener('input', (e) => { state.playing = false; el('tw-play').textContent = 'Play day'; el('tw-play').setAttribute('aria-pressed', 'false'); setIdx(Number(e.target.value)); });
el('tw-prev').addEventListener('click', () => setDay(state.day - 1));
el('tw-next').addEventListener('click', () => setDay(state.day + 1));
el('tw-play').addEventListener('click', () => {
  state.playing = !state.playing;
  el('tw-play').textContent = state.playing ? 'Pause' : 'Play day';
  el('tw-play').setAttribute('aria-pressed', String(state.playing));
});

fetch(PLANT_URL)
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  .then((d) => {
    state.series = d.kw_q || [];
    state.cap = Math.round(d.flexible_connection?.['10']?.[0]?.cap_kw || 0);
    state.peak = state.series.reduce((m, x) => (x > m ? x : m), 0);
    state.peakAt = state.series.indexOf(state.peak);
    el('tw-plant').textContent = d.id || 'plant';
    el('tw-cap').textContent = state.cap ? (state.cap / 1000).toFixed(2) + ' MW' : 'n/a';
    const built = buildPlan(state.series, state.cap);
    state.plan = built.plan;
    state.stats = built.stats;
    setDay(Math.floor(state.peakAt / 96));
    setIdx(state.peakAt % 96);
  })
  .catch(() => {
    el('tw-kw').textContent = 'n/a';
    el('tw-clock').textContent = 'measured data unavailable';
  });

/* ---------- loop ---------- */
function resizeLabels() {
  const show = window.innerWidth >= 640;
  for (const sp of labels) sp.visible = show;
}

function resize() {
  resizeLabels();
  const w = canvas.clientWidth || 1;
  const h = canvas.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

let last = performance.now();
let acc2 = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  stepParticles(dt, Math.max(0.05, loadNow));
  if (state.playing) {
    acc2 += dt;
    if (acc2 > 0.125) {
      acc2 = 0;
      if (state.idx >= 95) { setDay(state.day + 1); setIdx(0); } else setIdx(state.idx + 1);
    }
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
