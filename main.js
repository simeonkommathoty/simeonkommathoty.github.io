import * as THREE from "three";

/* =========================================================
   Flight Log — a scroll-driven drone flight through a
   low-poly world generated entirely in code.
   ========================================================= */

const canvas = document.getElementById("scene");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobile = () => innerWidth < 820;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe8f5, 60, 260);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 900);

/* ---------- helpers ---------- */
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...extra });

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
function fbm(x, y) { let a = 0.5, f = 1, s = 0; for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }

/* ---------- world layout ---------- */
const RIVER_X = 90, VISTA_X = 180, WET_X = 270, PAD_END = 340;
const riverCenter = (z) => RIVER_X + Math.sin(z * 0.05) * 6;

function H(x, z) {
  let h = fbm(x * 0.025 + 3, z * 0.025) * 7 - 2;
  const side = Math.max(0, Math.abs(z) - 48);
  h += side * side * 0.01 * (0.5 + fbm(x * 0.02 + 9, z * 0.02));
  // river
  const rx = Math.abs(x - riverCenter(z));
  h = lerp(h, -2.4, smooth(15, 7, rx));
  // wetland: flat & patchy
  const wet = smooth(48, 30, Math.abs(x - WET_X)) * smooth(55, 35, Math.abs(z));
  h = lerp(h, fbm(x * 0.09, z * 0.09) * 1.6 - 0.75, wet);
  const pd = Math.hypot(x - (WET_X + 4), z + 2);
  h -= 1.3 * Math.exp(-(pd * pd) / 50) * wet;
  // helipads
  for (const px of [0, PAD_END]) { const d = Math.hypot(x - px, z); h = lerp(h, 0.6, smooth(14, 6, d)); }
  return h;
}

/* ---------- sky ---------- */
const skyU = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
scene.add(new THREE.Mesh(
  new THREE.SphereGeometry(600, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top, bottom; varying vec3 vP;
      void main(){ float t = smoothstep(-0.05, 0.55, vP.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }`,
  })
));

/* ---------- lights ---------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x4a5a3a, 0.8);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

/* ---------- terrain ---------- */
{
  const W = 560, D = 260, geo = new THREE.PlaneGeometry(W, D, 280, 130).rotateX(-Math.PI / 2).toNonIndexed();
  geo.translate(170, 0, 0);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i), p.getZ(i)));
  const c = new THREE.Color();
  const sand = new THREE.Color("#d8c690"), grass = new THREE.Color("#79ad5f"), grass2 = new THREE.Color("#5e9a4f"),
    marsh = new THREE.Color("#8b9a52"), rock = new THREE.Color("#8f8b80"), snow = new THREE.Color("#f1f3f5"), mud = new THREE.Color("#6d5d43");
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const h = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const wet = smooth(48, 30, Math.abs(x - WET_X)) * smooth(55, 35, Math.abs(z));
    if (h < -0.4) c.copy(mud);
    else if (h < 0.5) c.copy(sand).lerp(marsh, wet);
    else if (h < 9) c.copy(grass).lerp(grass2, hash(x, z)).lerp(marsh, wet * 0.8);
    else if (h < 17) c.copy(rock);
    else c.copy(snow);
    c.offsetHSL(0, 0, (hash(z, x) - 0.5) * 0.05);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
  terrain.receiveShadow = true;
  scene.add(terrain);
}

/* ---------- water ---------- */
const waterGeo = new THREE.PlaneGeometry(560, 260, 140, 65).rotateX(-Math.PI / 2).translate(170, -0.15, 0);
const waterBase = waterGeo.attributes.position.array.slice();
const water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({
  color: 0x3d86b8, flatShading: true, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.88,
}));
water.receiveShadow = true;
scene.add(water);

/* ---------- trees ---------- */
{
  const N = mobile() ? 450 : 900;
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.6, 6).translate(0, 2.4, 0), flat(0xffffff), N);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 1.2, 5).translate(0, 0.6, 0), flat(0x6b4b32), N);
  crown.castShadow = trunk.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  let n = 0, tries = 0;
  while (n < N && tries++ < 40000) {
    const x = rand(-80, 420), z = rand(-120, 120), h = H(x, z);
    if (h < 0.7 || h > 11) continue;
    if (Math.abs(x - RIVER_X) < 30 && Math.abs(z) < 7) continue;
    if (Math.abs(x - WET_X) < 40 && Math.abs(z) < 45) continue;
    if (Math.hypot(x, z) < 14 || Math.hypot(x - PAD_END, z) < 14) continue;
    if (Math.abs(z) < 10) continue; // keep the flight corridor open
    if (z > -10 && z < 34 && [0, RIVER_X, VISTA_X, WET_X, PAD_END].some((sx) => Math.abs(x - sx) < 34)) continue; // camera sight lines
    const k = rand(0.7, 1.5);
    q.setFromAxisAngle(v.set(0, 1, 0), rand(0, 6.28));
    m.compose(v.set(x, h - 0.1, z), q, s.set(k, k * rand(0.8, 1.3), k));
    crown.setMatrixAt(n, m); trunk.setMatrixAt(n, m);
    crown.setColorAt(n, c.setHSL(rand(0.24, 0.33), rand(0.35, 0.55), rand(0.25, 0.38)));
    n++;
  }
  crown.count = trunk.count = n;
  scene.add(crown, trunk);
}

/* ---------- reeds + lily pads (H2Ohio wetland) ---------- */
{
  const N = mobile() ? 1400 : 3000;
  const reeds = new THREE.InstancedMesh(new THREE.ConeGeometry(0.06, 1.6, 4).translate(0, 0.8, 0), flat(0xffffff), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
  let n = 0, tries = 0;
  while (n < N && tries++ < 60000) {
    const x = rand(WET_X - 50, WET_X + 50), z = rand(-55, 55), h = H(x, z);
    if (h < -0.5 || h > 0.6) continue;
    q.setFromEuler(e.set(rand(-0.15, 0.15), rand(0, 6.28), rand(-0.15, 0.15)));
    const k = rand(0.6, 1.4);
    m.compose(v.set(x, h - 0.2, z), q, s.set(k, k, k));
    reeds.setMatrixAt(n, m);
    reeds.setColorAt(n, c.setHSL(rand(0.13, 0.22), rand(0.35, 0.5), rand(0.32, 0.48)));
    n++;
  }
  reeds.count = n;
  scene.add(reeds);

  const pads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 7), flat(0x4f8f3a), 220);
  n = 0; tries = 0;
  while (n < 220 && tries++ < 20000) {
    const x = rand(WET_X - 45, WET_X + 45), z = rand(-50, 50);
    if (H(x, z) > -0.5) continue;
    m.compose(v.set(x, -0.12, z), q.identity(), s.setScalar(rand(0.6, 1.3)));
    pads.setMatrixAt(n++, m);
  }
  pads.count = n;
  scene.add(pads);
}

/* ---------- helipads ---------- */
function helipad(x) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.2, 0.4, 24), flat(0x2b313b));
  base.receiveShadow = true;
  g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.08, 6, 40).rotateX(Math.PI / 2), flat(0xffc43d, { emissive: 0x553300 }));
  ring.position.y = 0.21; g.add(ring);
  const white = flat(0xffffff);
  for (const dx of [-0.9, 0.9]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 2.6), white); b.position.set(dx, 0.22, 0); g.add(b); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.35), white); bar.position.y = 0.22; g.add(bar);
  g.position.set(x, 0.6, 0);
  scene.add(g);
}
helipad(0); helipad(PAD_END);

/* ---------- WP1: 3-span truss bridge (Project RAMP) ---------- */
const steel = flat(0xd0663f, { roughness: 0.6 });
const concrete = flat(0xbab3a5);
function beam(a, b, t = 0.22, mat = steel) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(t, t, len), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.lookAt(b);
  m.castShadow = true;
  return m;
}
const bridge = new THREE.Group();
{
  const x0 = 66, x1 = 114, deckY = 5, span = 16, Z = 3.2, th = 4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 4, 0.6, 7), concrete);
  deck.position.set((x0 + x1) / 2, deckY, 0); deck.castShadow = deck.receiveShadow = true; bridge.add(deck);
  const road = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 4, 0.05, 5.4), flat(0x3a3f47));
  road.position.set((x0 + x1) / 2, deckY + 0.32, 0); bridge.add(road);
  for (let x = x0; x < x1; x += 3) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.12), flat(0xffd35a));
    dash.position.set(x + 1, deckY + 0.34, 0); bridge.add(dash);
  }
  for (const px of [x0 - 1, x0 + span, x0 + 2 * span, x1 + 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, 9, 6), concrete);
    pier.position.set(px, deckY - 4.8, 0); pier.castShadow = pier.receiveShadow = true; bridge.add(pier);
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (let s = 0; s < 3; s++) {
    const a = x0 + s * span, panels = 4, pw = span / panels;
    for (const z of [-Z, Z]) {
      bridge.add(beam(V(a, deckY + 0.3, z), V(a + span, deckY + 0.3, z), 0.3));
      bridge.add(beam(V(a + pw, deckY + th, z), V(a + span - pw, deckY + th, z), 0.3));
      bridge.add(beam(V(a, deckY + 0.3, z), V(a + pw, deckY + th, z), 0.28));
      bridge.add(beam(V(a + span, deckY + 0.3, z), V(a + span - pw, deckY + th, z), 0.28));
      for (let k = 1; k < panels; k++) {
        const x = a + k * pw;
        bridge.add(beam(V(x, deckY + 0.3, z), V(x, deckY + th, z), 0.18));
        if (k < panels - 1) bridge.add(beam(V(x, deckY + 0.3, z), V(x + pw, deckY + th, z), 0.14));
        if (k > 1) bridge.add(beam(V(x, deckY + 0.3, z), V(x - pw, deckY + th, z), 0.14));
      }
    }
    for (let k = 1; k < panels; k++) bridge.add(beam(V(a + k * pw, deckY + th, -Z), V(a + k * pw, deckY + th, Z), 0.14));
  }
  scene.add(bridge);
}
// inspection: defect marker + scan sweep + sensor cone
const defect = new THREE.Group();
{
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 32), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  defect.add(dot, ring);
  defect.position.set(88, 7.2, 3.35);
  scene.add(defect);
}
const sweep = new THREE.Mesh(
  new THREE.BoxGeometry(0.12, 5.2, 7.6),
  new THREE.MeshBasicMaterial({ color: 0x5dffb0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
);
sweep.position.set(90, 7.4, 0);
scene.add(sweep);
const scanCone = new THREE.Mesh(
  new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x5dffb0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
);
scene.add(scanCone);

/* ---------- clouds ---------- */
const clouds = [];
function cloud(x, y, z, scale, color) {
  const g = new THREE.Group(), mat = flat(color, { roughness: 1 });
  const n = 4 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(1.6, 2.8), 0), mat);
    b.position.set(rand(-3.5, 3.5), rand(-0.6, 1), rand(-2, 2));
    b.scale.y = 0.7;
    g.add(b);
  }
  g.position.set(x, y, z); g.scale.setScalar(scale);
  g.userData.speed = rand(0.3, 0.8);
  scene.add(g); clouds.push(g);
  return g;
}
for (let i = 0; i < 34; i++) cloud(rand(-60, 420), rand(30, 48), rand(-110, 110) * (Math.random() < 0.5 ? 1 : 0.6), rand(1, 2.2), 0xffffff);
const storm = [];
for (let i = 0; i < 10; i++) {
  const side = i % 2 ? 1 : -1;
  storm.push(cloud(VISTA_X + rand(-35, 35), rand(27, 34), side * rand(14, 40), rand(1.3, 2.2), 0x6f7884));
}

/* ---------- flight path ---------- */
const path = new THREE.CatmullRomCurve3([
  [0, 1.45, 0], [6, 5, -2], [28, 10, 4], [58, 9, 12], [90, 6.2, 11], [118, 10, 9],
  [148, 17, 0], [180, 20, 0], [210, 17, 2], [240, 9, 7], [268, 3.4, 7], [296, 6, 3], [322, 5, 0], [340, 1.45, 0],
].map((a) => new THREE.Vector3(...a)), false, "centripetal", 0.5);
const PATH_LEN = path.getLength();
function nearestU(target) {
  let best = 0, bd = Infinity; const p = new THREE.Vector3();
  for (let i = 0; i <= 2000; i++) { path.getPointAt(i / 2000, p); const d = p.distanceToSquared(target); if (d < bd) { bd = d; best = i / 2000; } }
  return best;
}
const STOPS = [0, nearestU(new THREE.Vector3(90, 6.2, 11)), nearestU(new THREE.Vector3(180, 20, 0)), nearestU(new THREE.Vector3(268, 3.4, 7)), 1];

// dotted flight path line
{
  const pts = path.getSpacedPoints(500);
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.8, gapSize: 0.9, transparent: true, opacity: 0.55 }));
  line.computeLineDistances();
  scene.add(line);
}

/* ---------- WP2: VR training course (Project VISTA) ---------- */
const rings = [];
{
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let k = -3; k <= 3; k++) {
    if (k === 0) continue;
    const u = STOPS[2] + k * 0.022;
    path.getPointAt(u, p); path.getTangentAt(u, t);
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(2.4, 0.13, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x6fe3ff, emissive: 0x6fe3ff, emissiveIntensity: 1.2, flatShading: true })
    );
    r.position.copy(p); r.lookAt(p.clone().add(t));
    r.userData.u = u;
    scene.add(r); rings.push(r);
  }
  // controlled airspace cylinder
  const air = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 34, 36, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false })
  );
  air.position.set(VISTA_X, 18, 0);
  scene.add(air);
  for (const y of [0.2, 36]) {
    const pts = [];
    for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * 34, y, Math.sin(a) * 34)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x6fe3ff, dashSize: 2, gapSize: 1.4, transparent: true, opacity: 0.6 }));
    l.computeLineDistances(); l.position.set(VISTA_X, 0, 0); scene.add(l);
  }
}

/* ---------- WP3: sampling buoy (H2Ohio) ---------- */
const buoyLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
const ripples = [];
const buoy = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.1, 10), flat(0xff5a36));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.25, 10), flat(0xffffff));
  band.position.y = 0.15;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5), flat(0x333333));
  mast.position.y = 1.2;
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.4), flat(0x1d3a6b, { roughness: 0.3, metalness: 0.4 }));
  panel.position.y = 0.6; panel.rotation.x = 0.4;
  buoyLight.position.y = 1.95;
  body.castShadow = true;
  buoy.add(body, band, mast, panel, buoyLight);
  buoy.position.set(WET_X + 4, 0.2, -2);
  scene.add(buoy);
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
    r.position.set(WET_X + 4, -0.08, -2); r.userData.o = i / 3;
    scene.add(r); ripples.push(r);
  }
}

/* ---------- drone ---------- */
const drone = new THREE.Group();
const props = [];
{
  const dark = flat(0x1c2027, { roughness: 0.5 }), accent = flat(0xff7a2f, { roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.75), dark);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.5), accent); shell.position.y = 0.22;
  const cam = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), flat(0x0d0f13, { roughness: 0.2 })); cam.position.set(0.62, -0.12, 0);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), new THREE.MeshBasicMaterial({ color: 0x5dd8ff })); lens.position.set(0.765, -0.12, 0); lens.rotation.y = Math.PI / 2;
  drone.add(body, shell, cam, lens);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.1), dark);
    arm.position.set(sx * 0.38, 0.05, sz * 0.38); arm.rotation.y = -sx * sz * Math.PI / 4; drone.add(arm);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 10), accent);
    motor.position.set(sx * 0.72, 0.12, sz * 0.72); drone.add(motor);
    const prop = new THREE.Group();
    prop.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 0.08), dark));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }));
    prop.add(disc);
    prop.position.set(sx * 0.72, 0.22, sz * 0.72);
    prop.userData = { dir: sx * sz, disc };
    drone.add(prop); props.push(prop);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.MeshBasicMaterial({ color: sx > 0 ? 0x5dff9d : 0xff3355 }));
    led.position.set(sx * 0.72, 0.02, sz * 0.72); drone.add(led);
  }
  for (const sz of [-0.32, 0.32]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.05), dark); skid.position.set(0, -0.36, sz);
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.04), dark); leg1.position.set(0.25, -0.24, sz);
    const leg2 = leg1.clone(); leg2.position.x = -0.25;
    drone.add(skid, leg1, leg2);
  }
  drone.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  drone.scale.setScalar(1.6);
  drone.rotation.order = "YXZ";
  scene.add(drone);
}

/* ---------- per-waypoint look & feel ---------- */
const C = (h) => new THREE.Color(h);
const ATMOS = [
  { top: C("#3a4f8a"), bottom: C("#ffc49b"), sun: C("#ffd6a8"), si: 2.2, hi: 0.75, fog: C("#f2c3a3") }, // dawn
  { top: C("#3f8fdc"), bottom: C("#d4ecf8"), sun: C("#ffffff"), si: 2.6, hi: 0.9, fog: C("#cfe6f3") }, // clear day
  { top: C("#46505e"), bottom: C("#9aa4ae"), sun: C("#d0d8e2"), si: 1.1, hi: 0.7, fog: C("#98a2ac") }, // storm cell
  { top: C("#5b7fb4"), bottom: C("#ffd296"), sun: C("#ffb066"), si: 2.4, hi: 0.75, fog: C("#f3cf9e") }, // golden hour
  { top: C("#141c38"), bottom: C("#e8836a"), sun: C("#ff9a6a"), si: 1.2, hi: 0.5, fog: C("#b5746a") }, // dusk
];
// camera offset relative to the drone, per waypoint
const CAM = [
  new THREE.Vector3(-7, 2.6, 13),
  new THREE.Vector3(-3, 5, 15),
  new THREE.Vector3(-11, -3.5, 12),
  new THREE.Vector3(-5, 6.5, 13),
  new THREE.Vector3(-8, 4.5, 10),
];
const SHIFT = [-0.2, 0.2, -0.2, 0.2, 0];
const SHIFTY = [0, 0, 0, 0, -0.24]; // landing: keep the pad below the card // horizontal view offset (text sits on the other side)
const WPT = ["TAKEOFF · BGSU", "WP1 · RAMP BRIDGE", "WP2 · VISTA AIRSPACE", "WP3 · H2OHIO WETLAND", "LANDING"];

/* ---------- scroll ---------- */
const sections = [...document.querySelectorAll("main section")];
let target = 0, cur = 0;
function readScroll() {
  const y = scrollY + innerHeight * 0.5;
  const mids = sections.map((s) => s.offsetTop + s.offsetHeight / 2);
  if (y <= mids[0]) target = 0;
  else if (y >= mids[mids.length - 1]) target = mids.length - 1;
  else { let i = 0; while (y > mids[i + 1]) i++; target = i + (y - mids[i]) / (mids[i + 1] - mids[i]); }
}
addEventListener("scroll", readScroll, { passive: true });

const mouse = new THREE.Vector2();
addEventListener("pointermove", (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));

/* ---------- animate ---------- */
const clock = new THREE.Clock();
const P = new THREE.Vector3(), T = new THREE.Vector3(), prevP = new THREE.Vector3(), camTarget = new THREE.Vector3(), look = new THREE.Vector3(), off = new THREE.Vector3();
const tmp = new THREE.Color();
let camInit = false, speedS = 0, flash = 0, nextFlash = 3, shift = SHIFT[0], shiftY = 0, frameN = 0;
const hud = { alt: document.getElementById("hAlt"), spd: document.getElementById("hSpd"), hdg: document.getElementById("hHdg"), bat: document.getElementById("hBat"), wpt: document.getElementById("hWpt") };
const routeFill = document.getElementById("routeFill"), routeDots = [...document.querySelectorAll(".route-dots span")];

function uFromS(s) {
  const i = Math.min(Math.floor(s), STOPS.length - 2), f = s - i;
  const g = smooth(0.12, 0.88, f); // hover at each waypoint, then fly
  return lerp(STOPS[i], STOPS[i + 1], g);
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  cur += (target - cur) * (reduced ? 1 : 1 - Math.exp(-dt * 3));
  const s = cur, i = Math.min(Math.floor(s), 3), f = s - i, e = smooth(0, 1, f);

  // drone along path
  const u = uFromS(s);
  path.getPointAt(u, P); path.getTangentAt(u, T);
  const spin = clamp(s * 8 + 0.15, 0.15, 1);
  const hoverAmt = 1 - clamp(Math.abs(u - STOPS[0]) * 80, 0, 1) * 0 ; // always allowed to bob except on pad
  const onPad = u < 0.004 || u > 0.996;
  const bob = onPad ? 0 : Math.sin(t * 2.1) * 0.12 * hoverAmt;
  const vel = P.distanceTo(prevP) / Math.max(dt, 1e-3);
  speedS = lerp(speedS, vel, 0.1);
  prevP.copy(P);
  drone.position.set(P.x, P.y + bob, P.z);
  const yaw = Math.atan2(-T.z, T.x);
  drone.rotation.y = yaw;
  drone.rotation.z = -clamp(speedS * 0.012, 0, 0.35) + Math.sin(t * 1.3) * 0.02 * (onPad ? 0 : 1);
  drone.rotation.x = Math.sin(t * 0.9) * 0.03 * (onPad ? 0 : 1);
  for (const p of props) {
    p.rotation.y += p.userData.dir * dt * 60 * spin;
    p.userData.disc.material.opacity = 0.05 + spin * 0.12;
  }

  // atmosphere
  const A = ATMOS[i], B = ATMOS[i + 1];
  skyU.top.value.copy(A.top).lerp(B.top, e);
  skyU.bottom.value.copy(A.bottom).lerp(B.bottom, e);
  scene.fog.color.copy(A.fog).lerp(B.fog, e);
  sun.color.copy(A.sun).lerp(B.sun, e);
  sun.intensity = lerp(A.si, B.si, e);
  hemi.intensity = lerp(A.hi, B.hi, e);
  sun.position.set(P.x - 40, 70, P.z + 30);
  sun.target.position.copy(P);

  // lightning near the VISTA storm cell
  const stormAmt = 1 - clamp(Math.abs(s - 2) * 1.6, 0, 1);
  if (!reduced && stormAmt > 0.3 && t > nextFlash) { flash = 1; nextFlash = t + rand(2.5, 6); }
  flash = Math.max(0, flash - dt * 5);
  const fl = flash * flash * stormAmt;
  if (fl > 0) { sun.intensity += fl * 4; hemi.intensity += fl * 2; skyU.bottom.value.lerp(tmp.set(0xe6ecff), fl * 0.7); }

  // RAMP inspection effects
  const rampAmt = 1 - clamp(Math.abs(s - 1) * 2.2, 0, 1);
  scanCone.material.opacity = 0.16 * rampAmt;
  scanCone.visible = sweep.visible = rampAmt > 0.01;
  if (scanCone.visible) {
    const tgt = look.set(lerp(78, 102, (Math.sin(t * 0.8) + 1) / 2), 7, 0);
    scanCone.position.copy(drone.position).add(off.set(0, -0.2, 0));
    scanCone.lookAt(tgt);
    const d = scanCone.position.distanceTo(tgt);
    scanCone.scale.set(d * 0.22, d * 0.22, d);
    sweep.position.x = tgt.x;
    sweep.material.opacity = 0.35 * rampAmt;
  }
  const pulse = (t * 1.2) % 1;
  defect.children[1].scale.setScalar(1 + pulse * 1.6);
  defect.children[1].material.opacity = (1 - pulse) * (0.3 + rampAmt * 0.7);
  defect.children[1].lookAt(camera.position);

  // VISTA rings light up as the drone passes
  for (const r of rings) {
    const d = Math.abs(u - r.userData.u);
    r.material.emissiveIntensity = 0.6 + smooth(0.03, 0, d) * 2.5 + Math.sin(t * 3 + r.userData.u * 200) * 0.15;
  }

  // H2Ohio buoy + ripples
  buoy.position.y = 0.2 + Math.sin(t * 1.6) * 0.06;
  buoy.rotation.z = Math.sin(t * 1.1) * 0.06;
  buoyLight.material.color.setHex(Math.sin(t * 4) > 0.6 ? 0xffe066 : 0x553a00);
  for (const r of ripples) {
    const k = (t * 0.35 + r.userData.o) % 1;
    r.scale.setScalar(1 + k * 6);
    r.material.opacity = (1 - k) * 0.45;
  }

  // water waves (every other frame)
  if (!reduced && (frameN & 1) === 0) {
    const a = waterGeo.attributes.position.array;
    for (let j = 0; j < a.length; j += 3) a[j + 1] = waterBase[j + 1] + Math.sin(waterBase[j] * 0.35 + t * 1.3) * 0.08 + Math.cos(waterBase[j + 2] * 0.4 + t) * 0.08;
    waterGeo.attributes.position.needsUpdate = true;
    waterGeo.computeVertexNormals();
  }

  for (const c of clouds) { c.position.x += c.userData.speed * dt; if (c.position.x > 440) c.position.x = -80; }

  // camera
  off.copy(CAM[i]).lerp(CAM[i + 1], e);
  if (mobile()) off.multiplyScalar(1.25);
  camTarget.copy(drone.position).add(off);
  camTarget.x += mouse.x * 1.2; camTarget.y -= mouse.y * 0.8;
  if (!camInit) { camera.position.copy(camTarget); camInit = true; }
  camera.position.lerp(camTarget, reduced ? 1 : 1 - Math.exp(-dt * 4));
  const minY = H(camera.position.x, camera.position.z) + 1.2;
  if (camera.position.y < minY) camera.position.y = minY;
  camera.lookAt(drone.position);
  const wantShift = mobile() ? 0 : lerp(SHIFT[i], SHIFT[i + 1], e);
  shift = lerp(shift, wantShift, 0.15);
  shiftY = lerp(shiftY, mobile() ? 0.16 : lerp(SHIFTY[i], SHIFTY[i + 1], e), 0.15);
  camera.setViewOffset(innerWidth, innerHeight, shift * innerWidth, shiftY * innerHeight, innerWidth, innerHeight);

  // HUD
  if (frameN % 4 === 0) {
    hud.alt.textContent = Math.max(0, Math.round((drone.position.y - 1.45) * 3.28));
    hud.spd.textContent = Math.round(speedS * 2.237);
    hud.hdg.textContent = String(Math.round(((90 - (yaw * 180) / Math.PI) % 360 + 360) % 360)).padStart(3, "0");
    hud.bat.textContent = Math.round(100 - u * 58);
    const w = Math.round(s);
    hud.wpt.textContent = WPT[w];
    routeFill.style.width = (u * 100).toFixed(1) + "%";
    routeDots.forEach((d, k) => d.classList.toggle("on", k <= w));
  }

  renderer.render(scene, camera);
  frameN++;
  requestAnimationFrame(frame);
}

readScroll();
cur = target;
path.getPointAt(uFromS(cur), prevP);
frame();
requestAnimationFrame(() => setTimeout(() => document.getElementById("loader").classList.add("done"), 900));

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  readScroll();
});

/* ---------- reveal cards ---------- */
const io = new IntersectionObserver((es) => es.forEach((en) => en.isIntersecting && en.target.classList.add("in")), { threshold: 0.3 });
sections.forEach((s) => io.observe(s));
document.getElementById("yr").textContent = new Date().getFullYear();
