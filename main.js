import * as THREE from "three";

/* =========================================================
   Flight Log — a scroll-driven drone flight through a
   low-poly world generated entirely in code.
   ========================================================= */

const canvas = document.getElementById("scene");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const snap = new URLSearchParams(location.search).has("snap"); // testing: jump straight to each waypoint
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
const RIVER_X = 90, VISTA_X = 180, WET_X = 270, ACM = { x: 342, z: -12 }, STADIUM = { x: 455, z: -16 }, HOUSE = { x: 534, z: -3 }, CITY = { x: 652, z: -12 }, PAD_END = 724;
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
  // stadium bowl + house lot
  const sd = Math.hypot((x - STADIUM.x) / 36, (z - STADIUM.z) / 27);
  h = lerp(h, 0.6, smooth(1.25, 0.95, sd));
  h = lerp(h, 0.6, smooth(16, 9, Math.hypot(x - HOUSE.x, z - HOUSE.z)));
  h = lerp(h, 0.6, smooth(26, 17, Math.hypot(x - ACM.x, z - ACM.z))); // campus plaza
  h = lerp(h, 0.6, smooth(34, 27, Math.hypot(x - CITY.x, z - CITY.z))); // city model
  // helipads
  for (const px of [0, PAD_END]) { const d = Math.hypot(x - px, z); h = lerp(h, 0.6, smooth(14, 6, d)); }
  return h;
}

/* ---------- sky ---------- */
const skyU = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(600, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top, bottom; varying vec3 vP;
      void main(){ float t = smoothstep(-0.05, 0.55, vP.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }`,
  })
);
scene.add(sky); // re-centred on the camera every frame, so the flight never leaves the sky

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
  const W = 1000, D = 260, geo = new THREE.PlaneGeometry(W, D, 465, 124).rotateX(-Math.PI / 2).toNonIndexed();
  geo.translate(350, 0, 0);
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
const waterGeo = new THREE.PlaneGeometry(1000, 260, 250, 65).rotateX(-Math.PI / 2).translate(350, -0.15, 0);
const waterBase = waterGeo.attributes.position.array.slice();
const water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({
  color: 0x3d86b8, flatShading: true, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.88,
}));
water.receiveShadow = true;
scene.add(water);

/* ---------- trees ---------- */
{
  const N = mobile() ? 600 : 1200;
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.6, 6).translate(0, 2.4, 0), flat(0xffffff), N);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 1.2, 5).translate(0, 0.6, 0), flat(0x6b4b32), N);
  crown.castShadow = trunk.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  let n = 0, tries = 0;
  while (n < N && tries++ < 40000) {
    const x = rand(-80, 840), z = rand(-120, 120), h = H(x, z);
    if (h < 0.7 || h > 11) continue;
    if (Math.abs(x - RIVER_X) < 30 && Math.abs(z) < 7) continue;
    if (Math.abs(x - WET_X) < 40 && Math.abs(z) < 45) continue;
    if (Math.hypot(x, z) < 14 || Math.hypot(x - PAD_END, z) < 14 || Math.hypot(x - CITY.x, z - CITY.z) < 31) continue;
    if (Math.abs(z) < 10) continue; // keep the flight corridor open
    if (z > -10 && z < 36 && [0, RIVER_X, VISTA_X, WET_X, ACM.x, STADIUM.x, HOUSE.x, CITY.x, PAD_END].some((sx) => Math.abs(x - sx) < 36)) continue; // camera sight lines
    if (Math.hypot((x - STADIUM.x) / 40, (z - STADIUM.z) / 31) < 1) continue;
    if (Math.hypot(x - ACM.x, z - ACM.z) < 30) continue;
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
for (let i = 0; i < 34; i++) cloud(rand(-60, 820), rand(30, 48), rand(-110, 110) * (Math.random() < 0.5 ? 1 : 0.6), rand(1, 2.2), 0xffffff);
const storm = [];
for (let i = 0; i < 10; i++) {
  const side = i % 2 ? 1 : -1;
  storm.push(cloud(VISTA_X + rand(-35, 35), rand(27, 34), side * rand(14, 40), rand(1.3, 2.2), 0x6f7884));
}

/* ---------- flight path ---------- */
const path = new THREE.CatmullRomCurve3([
  [0, 1.45, 0], [6, 5, -2], [28, 10, 4], [58, 9, 12], [90, 6.2, 11], [118, 10, 9],
  [148, 17, 0], [180, 20, 0], [210, 17, 2], [240, 9, 7], [268, 3.4, 7], [296, 6, 3], [318, 8.5, 7], [340, 9, 10], [372, 11, 10], [416, 14, 8],
  [452, 15, 14], [488, 11, 15], [530, 6.5, 13], [566, 9, 14], [604, 13, 15], [634, 15, 16], [668, 11, 9], [700, 6, 4], [PAD_END, 1.45, 0],
].map((a) => new THREE.Vector3(...a)), false, "centripetal", 0.5);
const PATH_LEN = path.getLength();
function nearestU(target) {
  let best = 0, bd = Infinity; const p = new THREE.Vector3();
  for (let i = 0; i <= 2000; i++) { path.getPointAt(i / 2000, p); const d = p.distanceToSquared(target); if (d < bd) { bd = d; best = i / 2000; } }
  return best;
}
const STOPS = [0, ...[[90, 6.2, 11], [180, 20, 0], [268, 3.4, 7], [340, 9, 10], [452, 15, 14], [530, 6.5, 13], [634, 15, 16]].map((a) => nearestU(new THREE.Vector3(...a))), 1];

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

/* =========================================================
   LEG 2 · PROJECTS (night)
   ========================================================= */
const FONT = '"JetBrains Mono", ui-monospace, monospace';
const holos = []; // { mesh, ctx, tex, w, h, draw, near, case }
const clickables = []; // meshes that open a case study

function holo({ w, h, px = 512, draw, near, caseId, glow = 0x6fe3ff }) {
  const cv = document.createElement("canvas");
  cv.width = px; cv.height = Math.round((px * h) / w);
  const ctx = cv.getContext("2d");
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false })
  );
  // projector beam under the panel
  const beamM = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.6, 1, 10, 1, true).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  mesh.userData.beam = beamM;
  const H_ = { mesh, ctx, tex, W: cv.width, Hh: cv.height, draw, near, caseId };
  holos.push(H_);
  if (caseId) { mesh.userData.caseId = caseId; clickables.push(mesh); }
  scene.add(mesh, beamM);
  return H_;
}
function placeHolo(H_, x, y, z, ry = 0, groundY = 0.6) {
  H_.mesh.position.set(x, y, z);
  H_.mesh.rotation.y = ry;
  const b = H_.mesh.userData.beam, bottom = y - H_.mesh.geometry.parameters.height / 2;
  b.position.set(x, groundY, z);
  b.scale.set(1, Math.max(0.1, bottom - groundY), 1);
  b.rotation.y = ry;
}

// shared canvas drawing helpers
function panelBg(c, W, H, col = "111,227,255") {
  c.clearRect(0, 0, W, H);
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(${col},0.20)`); g.addColorStop(1, `rgba(${col},0.07)`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = `rgba(${col},0.05)`;
  for (let y = 0; y < H; y += 4) c.fillRect(0, y, W, 1); // scanlines
  c.strokeStyle = `rgba(${col},0.9)`; c.lineWidth = 3;
  const k = 26;
  for (const [x, y, dx, dy] of [[3, 3, 1, 1], [W - 3, 3, -1, 1], [3, H - 3, 1, -1], [W - 3, H - 3, -1, -1]]) {
    c.beginPath(); c.moveTo(x + dx * k, y); c.lineTo(x, y); c.lineTo(x, y + dy * k); c.stroke();
  }
  c.strokeStyle = `rgba(${col},0.25)`; c.lineWidth = 1; c.strokeRect(1.5, 1.5, W - 3, H - 3);
}
function txt(c, s, x, y, size, color = "#e9fbff", weight = 500, align = "left") {
  c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y);
}
function line(c, pts, color, w = 3, dash = []) {
  c.save(); c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = w; c.lineJoin = "round";
  c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.restore();
}

/* ---------- P1: BGSU Athletics stadium ---------- */
const floodCones = [], floodHeads = [];
const fieldLight = new THREE.PointLight(0xfff1d6, 0, 70, 1.4);
{
  const S = STADIUM, g = new THREE.Group();
  g.position.set(S.x, 0.6, S.z);
  const field = new THREE.Mesh(new THREE.BoxGeometry(46, 0.3, 28), flat(0x2f6b3a));
  field.receiveShadow = true; g.add(field);
  // ice rink (left half)
  const rink = new THREE.Shape(); const rw = 9.5, rh = 4.6, rr = 2.2;
  rink.moveTo(-rw + rr, -rh); rink.lineTo(rw - rr, -rh); rink.quadraticCurveTo(rw, -rh, rw, -rh + rr); rink.lineTo(rw, rh - rr);
  rink.quadraticCurveTo(rw, rh, rw - rr, rh); rink.lineTo(-rw + rr, rh); rink.quadraticCurveTo(-rw, rh, -rw, rh - rr);
  rink.lineTo(-rw, -rh + rr); rink.quadraticCurveTo(-rw, -rh, -rw + rr, -rh);
  const ice = new THREE.Mesh(new THREE.ShapeGeometry(rink, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, roughness: 0.15, metalness: 0.1 }));
  ice.position.set(-11, 0.17, 0); ice.receiveShadow = true; g.add(ice);
  const boards = new THREE.Line(new THREE.BufferGeometry().setFromPoints(rink.getPoints(12).map((p) => new THREE.Vector3(p.x, 0, -p.y))), new THREE.LineBasicMaterial({ color: 0xffffff }));
  boards.position.set(-11, 0.45, 0); g.add(boards);
  const mark = (w, d, col, x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), new THREE.MeshBasicMaterial({ color: col })); m.position.set(x, 0.19, 0); g.add(m); };
  mark(0.25, 9.2, 0xd62e2e, -11); mark(0.25, 9.2, 0x2e5fd6, -14.5); mark(0.25, 9.2, 0x2e5fd6, -7.5);
  const circ = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.35, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2e5fd6 }));
  circ.position.set(-11, 0.19, 0); g.add(circ);
  // volleyball court (right half)
  const court = new THREE.Mesh(new THREE.BoxGeometry(16, 0.06, 8.5), flat(0xd98a4a));
  court.position.set(11, 0.18, 0); g.add(court);
  const lineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const [w, d, x, z] of [[16, 0.12, 11, 4.25], [16, 0.12, 11, -4.25], [0.12, 8.5, 3, 0], [0.12, 8.5, 19, 0], [0.12, 8.5, 8.3, 0], [0.12, 8.5, 13.7, 0]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), lineM); m.position.set(x, 0.22, z); g.add(m);
  }
  const net = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, 9.4), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.6 }));
  net.position.set(11, 2.2, 0); g.add(net);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 9.4), lineM); band.position.set(11, 2.72, 0); g.add(band);
  for (const z of [-4.9, 4.9]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6), flat(0xcccccc)); post.position.set(11, 1.5, z); g.add(post); }
  // stands: three sides of a stepped bowl in BGSU orange + brown (open toward the camera)
  const seatA = flat(0xfe5000), seatB = flat(0x4f2c1d), conc = flat(0x6e6a66);
  for (let tier = 0; tier < 5; tier++) {
    const ra = 25.5 + tier * 1.9, rb = 16.5 + tier * 1.9, hgt = 0.9 + tier * 1.05;
    const segs = 56;
    for (let k = 0; k < segs; k++) {
      const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2, am = (a0 + a1) / 2;
      if (Math.sin(am) > 0.45) continue; // open front
      const p0 = new THREE.Vector3(Math.cos(a0) * ra, 0, Math.sin(a0) * rb), p1 = new THREE.Vector3(Math.cos(a1) * ra, 0, Math.sin(a1) * rb);
      const len = p0.distanceTo(p1) + 0.05;
      const blk = new THREE.Mesh(new THREE.BoxGeometry(len, hgt, 1.9), tier === 4 ? conc : (k + tier) % 7 === 0 ? seatB : tier % 2 ? seatB : seatA);
      blk.position.copy(p0).add(p1).multiplyScalar(0.5); blk.position.y = hgt / 2;
      blk.rotation.y = -Math.atan2(p1.z - p0.z, p1.x - p0.x);
      blk.castShadow = blk.receiveShadow = true;
      g.add(blk);
    }
  }
  // floodlight towers
  for (const [x, z] of [[-27, -19], [27, -19], [-29, 6], [29, 6]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 17, 6), flat(0x55585e));
    pole.position.set(x, 8.5, z); g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.4), new THREE.MeshBasicMaterial({ color: 0x333333 }));
    head.position.set(x, 17.3, z);
    head.rotation.set(0, Math.atan2(-x, -z), 0); head.rotateX(-0.6);
    g.add(head); floodHeads.push(head);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(9, 18, 20, 1, true).translate(0, -9, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    cone.position.set(x, 17.3, z);
    const aim = new THREE.Vector3(x * 0.3, 0, z * 0.3).sub(cone.position).normalize(); // toward the field
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aim);
    g.add(cone); floodCones.push(cone);
  }
  fieldLight.position.set(0, 16, -2); g.add(fieldLight);
  scene.add(g);
}

// hologram: hockey dashboard
const synth = (k, t, a = 1) => 0.5 + 0.32 * Math.sin(k * 1.7 + t * 0.9 * a) + 0.12 * Math.sin(k * 4.3 + t * 1.9 * a);
function dashboard(title, color, labels) {
  return (c, W, H, t) => {
    panelBg(c, W, H);
    txt(c, title, 28, 52, 30, "#ffffff", 700);
    txt(c, "DEMO MODE · SYNTHETIC DATA", W - 28, 52, 16, "rgba(233,251,255,.6)", 500, "right");
    labels.forEach((L, k) => {
      const x = 28 + k * ((W - 56) / 3);
      c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(x, 78, (W - 56) / 3 - 14, 78);
      txt(c, L, x + 14, 104, 15, "rgba(233,251,255,.65)");
      txt(c, (synth(k + 2, t * 0.3) * (k === 1 ? 100 : 40)).toFixed(k === 1 ? 1 : 0) + (k === 1 ? "%" : ""), x + 14, 144, 32, color, 700);
    });
    // bars
    const bx = 28, by = H - 34, bw = W * 0.5, bh = H - 230;
    for (let k = 0; k < 12; k++) {
      const v = synth(k, t);
      c.fillStyle = k % 3 === 0 ? color : "rgba(233,251,255,.55)";
      c.fillRect(bx + k * (bw / 12), by - v * bh, bw / 12 - 7, v * bh);
    }
    txt(c, "GAME-BY-GAME", bx, by + 24, 13, "rgba(233,251,255,.5)");
    // line
    const lx = W * 0.58, lw = W * 0.42 - 28;
    const pts = []; for (let k = 0; k <= 20; k++) pts.push([lx + (k / 20) * lw, by - synth(k * 0.6, t, 0.6) * bh]);
    line(c, pts, color, 4);
    line(c, pts.map(([x, y]) => [x, y + 26]), "rgba(233,251,255,.4)", 2, [6, 6]);
    txt(c, "TREND · ROLLING AVG", lx, by + 24, 13, "rgba(233,251,255,.5)");
  };
}
const p1Near = () => 1 - clamp(Math.abs(cur - 5) * 1.4, 0, 1);
const p2Near = () => 1 - clamp(Math.abs(cur - 6) * 1.4, 0, 1);
const lNear = () => 1 - clamp(Math.abs(cur - 4) * 1.4, 0, 1);
const hockey = holo({ w: 11, h: 6.2, px: 720, near: p1Near, caseId: "case-athletics", draw: dashboard("HOCKEY", "#6fe3ff", ["SHOTS", "FACEOFF %", "+/-"]) });
const volley = holo({ w: 11, h: 6.2, px: 720, near: p1Near, caseId: "case-athletics", draw: dashboard("VOLLEYBALL", "#ffb347", ["KILLS", "HITTING %", "DIGS"]) });
placeHolo(hockey, STADIUM.x - 9, 12.5, STADIUM.z + 2, 0.18);
placeHolo(volley, STADIUM.x + 9, 12.5, STADIUM.z + 2, -0.18);

// hologram: CI/CD jumbotron
const ci = holo({
  w: 16, h: 6.4, px: 900, near: p1Near, caseId: "case-athletics", glow: 0x5dff9d,
  draw: (c, W, H, t) => {
    panelBg(c, W, H, "93,255,157");
    txt(c, "GITHUB ACTIONS  ›  DEPLOY TO GITHUB PAGES", 30, 52, 26, "#ffffff", 700);
    const cyc = (t * 3.2) % 34, k = Math.min(23, Math.floor(cyc));
    txt(c, "✓ unit tests", 30, 98, 20, "#5dff9d");
    txt(c, `browser tests  ${String(k).padStart(2, "0")}/23 features`, 270, 98, 20, k === 23 ? "#5dff9d" : "#e9fbff");
    const cols = 12, cw = (W - 60) / cols;
    for (let n = 0; n < 23; n++) {
      const x = 30 + (n % cols) * cw, y = 128 + Math.floor(n / cols) * 78;
      const on = n < k;
      c.fillStyle = on ? "rgba(93,255,157,.9)" : "rgba(255,255,255,.08)";
      c.fillRect(x, y, cw - 10, 64);
      txt(c, on ? "✓" : String(n + 1), x + (cw - 10) / 2, y + 42, 22, on ? "#06210f" : "rgba(233,251,255,.5)", 700, "center");
    }
    if (k === 23) {
      const blink = Math.sin(t * 10) > -0.2;
      txt(c, blink ? "ALL GREEN  ·  DEPLOYED" : "", W - 30, H - 30, 26, "#5dff9d", 700, "right");
    } else txt(c, "running…", W - 30, H - 30, 22, "rgba(233,251,255,.6)", 500, "right");
  },
});
placeHolo(ci, STADIUM.x, 17, STADIUM.z - 21, 0);

// holograms: the two LLM assistants (typewriter)
function botDraw(name, lines, col) {
  return (c, W, H, t) => {
    panelBg(c, W, H, col);
    c.fillStyle = `rgb(${col})`; c.beginPath(); c.arc(40, 44, 11, 0, 7); c.fill();
    txt(c, name, 62, 54, 28, "#ffffff", 700);
    txt(c, "FERPA-compliant", W - 26, 54, 15, "rgba(233,251,255,.6)", 500, "right");
    const total = lines.join("").length, speed = 22, pos = Math.floor((t * speed) % (total + speed * 2.5));
    let used = 0;
    lines.forEach((L, k) => {
      const shown = L.slice(0, clamp(pos - used, 0, L.length));
      used += L.length;
      const caret = shown.length < L.length && shown.length > 0 && Math.sin(t * 12) > 0 ? "▌" : "";
      txt(c, shown + caret, 30, 106 + k * 40, 20, k === lines.length - 1 && shown.length === L.length ? `rgb(${col})` : "#e9fbff");
    });
  };
}
const derek = holo({
  w: 8.4, h: 4.2, px: 640, near: p1Near, caseId: "case-athletics",
  draw: botDraw("DEREK BOT", ["> scrape letter archive 2023–26", "> pull live news · fact-check", "> draft in the AD's voice", "✓ donor letter ready for review"], "255,179,71"),
});
const nichols = holo({
  w: 8.4, h: 4.2, px: 640, near: p1Near, caseId: "case-athletics",
  draw: botDraw("NICHOLSBOT", ["> transcribe coach–player meeting", "> structure the notes", "> extract commitments", "✓ commitments tracked"], "111,227,255"),
});
placeHolo(derek, STADIUM.x - 24, 9, STADIUM.z + 12, 0.55);
placeHolo(nichols, STADIUM.x + 24, 9, STADIUM.z + 12, -0.55);

/* ---------- P2: smart house (Appliances Energy Prediction) ---------- */
const roomGlow = [];
const houseLight = new THREE.PointLight(0xffc98a, 0, 40, 1.5);
const house = new THREE.Group();
{
  const W = 13, D = 7, FH = 2.9;
  house.position.set(HOUSE.x, 0.6, HOUSE.z);
  const wall = flat(0x8c95a6), trim = flat(0x2a2f38);
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 0.5, D + 1), trim); base.position.y = 0.25; house.add(base);
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, FH * 2, 0.25), wall); back.position.set(0, 0.5 + FH, -D / 2); house.add(back);
  for (const x of [-W / 2, W / 2]) { const sw = new THREE.Mesh(new THREE.BoxGeometry(0.25, FH * 2, D), wall); sw.position.set(x, 0.5 + FH, 0); house.add(sw); }
  for (const x of [-W / 4, 0, W / 4]) { const iw = new THREE.Mesh(new THREE.BoxGeometry(0.15, FH * 2, D), flat(0xb8bfcc)); iw.position.set(x, 0.5 + FH, 0); house.add(iw); }
  const mid = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), trim); mid.position.set(0, 0.5 + FH, 0); house.add(mid);
  // roof (triangular prism)
  const tri = new THREE.Shape(); tri.moveTo(-W / 2 - 0.6, 0); tri.lineTo(W / 2 + 0.6, 0); tri.lineTo(0, 3.2); tri.closePath();
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: D + 0.8, bevelEnabled: false }), flat(0x3b2f3a));
  roof.position.set(0, 0.5 + FH * 2, -D / 2 - 0.4); house.add(roof);
  // 8 rooms: glowing back panels + floors
  for (let fl = 0; fl < 2; fl++) for (let r = 0; r < 4; r++) {
    const cx = -W / 2 + W / 8 + r * (W / 4), cy = 0.5 + fl * FH;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W / 4 - 0.35, FH - 0.4), new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }));
    glow.position.set(cx, cy + FH / 2, -D / 2 + 0.14); house.add(glow);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W / 4 - 0.2, D - 0.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x332211, transparent: true, opacity: 0.85, toneMapped: false }));
    floor.position.set(cx, cy + 0.12, 0); house.add(floor);
    // a little appliance per room
    const app = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.6), flat(0xdfe4ec)); app.position.set(cx - 0.6, cy + 0.55, -D / 2 + 0.8); house.add(app);
    roomGlow.push({ glow, floor, phase: r * 1.3 + fl * 2.1, k: fl * 4 + r });
  }
  house.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.caseId = "case-energy"; clickables.push(o); } });
  houseLight.position.set(0, 4, 6); house.add(houseLight);
  scene.add(house);
}
// sensor data stream flowing into the house
const STREAM_N = 420;
const streamCurve = new THREE.CatmullRomCurve3([[HOUSE.x - 60, 14, 30], [HOUSE.x - 34, 10, 24], [HOUSE.x - 14, 6, 12], [HOUSE.x - 2, 3.5, 2]].map((a) => new THREE.Vector3(...a)));
const streamGeo = new THREE.BufferGeometry();
streamGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(STREAM_N * 3), 3));
const streamSeed = Array.from({ length: STREAM_N }, () => [Math.random(), rand(-0.5, 0.5), rand(-0.5, 0.5)]);
const stream = new THREE.Points(streamGeo, new THREE.PointsMaterial({ color: 0x6fe3ff, size: 0.18, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(stream);

// hologram: energy model board
const hour = (t) => (t * 1.6) % 24;
const usage = (k, h) => clamp(0.18 + 0.45 * Math.exp(-((h - 7.5 - (k % 3) * 0.4) ** 2) / 3) + 0.6 * Math.exp(-((h - 19 - (k % 4) * 0.5) ** 2) / 5) + 0.06 * Math.sin(k * 3 + h * 2), 0, 1);
const energy = holo({
  w: 13, h: 6.4, px: 900, near: p2Near, caseId: "case-energy",
  draw: (c, W, H, t) => {
    panelBg(c, W, H);
    txt(c, "APPLIANCES ENERGY", 28, 50, 28, "#ffffff", 700);
    txt(c, "~20,000 READINGS · 10-MIN", W - 28, 50, 16, "rgba(233,251,255,.6)", 500, "right");
    const h = hour(t);
    txt(c, `virtual clock ${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`, 28, 84, 16, "#ffb347");
    // illustrative series + lag overlays
    const x0 = 28, x1 = W * 0.6, y0 = H - 40, y1 = 110, N = 72;
    const val = (hh) => usage(2, ((hh % 24) + 24) % 24);
    const series = (lag, amp = 1) => Array.from({ length: N + 1 }, (_, k) => {
      const hh = (k / N) * 24; return [x0 + (k / N) * (x1 - x0), y0 - (val(hh - lag) * amp) * (y0 - y1)];
    });
    line(c, series(0), "#ffb347", 4);
    line(c, series(1, 0.92), "rgba(111,227,255,.9)", 2, [10, 6]);
    line(c, series(0.5, 0.95), "rgba(111,227,255,.5)", 2, [4, 6]);
    const cx = x0 + (h / 24) * (x1 - x0);
    c.fillStyle = "rgba(255,179,71,.35)"; c.fillRect(cx - 1, y1, 2, y0 - y1);
    txt(c, "— usage   - - 60-min lag   ··· 30-min lag   (illustrative)", x0, y0 + 26, 13, "rgba(233,251,255,.55)");
    // stats
    const sx = W * 0.65;
    txt(c, "7/8", sx, 175, 64, "#6fe3ff", 700);
    txt(c, "rooms: 60-min lag significant", sx, 205, 15, "rgba(233,251,255,.75)");
    txt(c, "6/8", sx, 300, 64, "#ffb347", 700);
    txt(c, "rooms: simpler baseline won", sx, 330, 15, "rgba(233,251,255,.75)");
    txt(c, "selected by adjusted R² + diagnostics", sx, 380, 13, "rgba(233,251,255,.5)");
  },
});
placeHolo(energy, HOUSE.x + 1, 11.9, HOUSE.z - 5, 0);

/* =========================================================
   L1 · LEADERSHIP — ACM Student Chapter event at sunset
   ========================================================= */
const BASE_CROWD = 54, MAX_CROWD = 70; // 54 → 70 is the +30% participation growth
const crowdBody = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 0.62, 3, 8).translate(0, 0.6, 0), flat(0xffffff), MAX_CROWD + 7);
const crowdHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.21, 8, 6).translate(0, 1.38, 0), flat(0xffffff), MAX_CROWD + 7);
const crowdSpots = []; // [x, z, rotY, isTeam]
const bulbs = [], shirtColors = [], skinColors = [];
{
  const A = ACM, Y = 0.6, g = new THREE.Group();
  g.position.set(A.x, Y, A.z);
  // plaza
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.5, 0.24, 48), flat(0xcfc7b8));
  plaza.position.y = 0.1; plaza.receiveShadow = true; g.add(plaza);
  const inlay = new THREE.Mesh(new THREE.RingGeometry(5.5, 6.2, 48).rotateX(-Math.PI / 2), flat(0xfe5000));
  inlay.position.set(0, 0.24, 2); g.add(inlay);
  // academic hall (brick, columns, pediment, lit windows)
  const brick = flat(0x8c3b2a), stone = flat(0xece6da);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(28, 9, 8), brick);
  hall.position.set(0, 4.5, -17); hall.castShadow = hall.receiveShadow = true; g.add(hall);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(29, 0.6, 9), stone); cornice.position.set(0, 9.2, -17); g.add(cornice);
  const tri = new THREE.Shape(); tri.moveTo(-7, 0); tri.lineTo(7, 0); tri.lineTo(0, 3.2); tri.closePath();
  const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 1.2, bevelEnabled: false }), stone);
  ped.position.set(0, 9.5, -12.9); g.add(ped);
  for (let k = 0; k < 6; k++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 8.6, 10), stone);
    col.position.set(-6.25 + k * 2.5, 4.6, -12.2); col.castShadow = true; g.add(col);
  }
  const win = new THREE.MeshBasicMaterial({ color: 0xffcf7a, toneMapped: false });
  for (const wx of [-12, -10, -8, 8, 10, 12]) for (const wy of [2.6, 6.2]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.8), win); w.position.set(wx, wy, -12.98); g.add(w);
  }
  // BGSU banners on the hall
  for (const [bx, c] of [[-9, 0xfe5000], [9, 0x4f2c1d]]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 4.2), flat(c, { side: THREE.DoubleSide })); b.position.set(bx, 6.4, -12.9); g.add(b);
  }
  // stage + podium
  const stage = new THREE.Mesh(new THREE.BoxGeometry(12, 0.9, 5), flat(0x2b2f38));
  stage.position.set(0, 0.55, -8.5); stage.castShadow = stage.receiveShadow = true; g.add(stage);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xfe5000, toneMapped: false }));
  lip.position.set(0, 1.0, -6); g.add(lip);
  const podium = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.7), flat(0x4f2c1d)); podium.position.set(3.2, 1.65, -7.2); g.add(podium);
  // lamp posts with string lights
  const posts = [[-13, -4], [-9, 9], [9, 9], [13, -4]];
  for (const [px, pz] of posts) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 6), flat(0x2a2d33)); p.position.set(px, 2.6, pz); g.add(p);
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd58a, toneMapped: false });
  for (let k = 0; k < posts.length - 1; k++) {
    const [ax, az] = posts[k], [bx, bz] = posts[k + 1];
    for (let n = 1; n < 12; n++) {
      const q = n / 12, sag = Math.sin(q * Math.PI) * 1.3;
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), bulbMat);
      bl.position.set(lerp(ax, bx, q), 5.1 - sag, lerp(az, bz, q)); g.add(bl); bulbs.push(bl);
    }
  }
  // crowd spots (in arcs facing the stage), then the 7-person exec team on stage
  const sx = 0, sz = -8.5;
  const spots = [];
  for (let row = 0; row < 6; row++) {
    const r = 5 + row * 1.5, n = 9 + row * 2;
    for (let k = 0; k < n; k++) {
      const a = lerp(-1.05, 1.05, (k + 0.5) / n) + rand(-0.04, 0.04);
      spots.push([sx + Math.sin(a) * r, sz + Math.cos(a) * r + 0.6, Math.PI + a]);
    }
  }
  spots.sort(() => Math.random() - 0.5);
  for (let k = 0; k < MAX_CROWD; k++) crowdSpots.push([...spots[k], false]);
  for (let k = 0; k < 7; k++) crowdSpots.push([-4.6 + k * 1.15, -9.6, 0, true]);
  const shirts = [0x4fb3ff, 0x5dff9d, 0xffffff, 0xc9a6ff, 0x3a3f47, 0x6fe3ff, 0xffd166, 0x8a90a0];
  crowdSpots.forEach(([, , , team], k) => {
    shirtColors.push(new THREE.Color(team ? 0xfe5000 : shirts[k % shirts.length]));
    skinColors.push(new THREE.Color().setHSL(0.07, rand(0.3, 0.55), rand(0.25, 0.6)));
  });
  crowdBody.castShadow = true;
  g.add(crowdBody, crowdHead);
  scene.add(g);
}
const crowdM = new THREE.Matrix4(), crowdQ = new THREE.Quaternion(), crowdV = new THREE.Vector3(), crowdS = new THREE.Vector3(1, 1, 1), upY = new THREE.Vector3(0, 1, 0);
let crowdNow = BASE_CROWD;
function placeCrowd(t, count) {
  let n = 0;
  crowdSpots.forEach(([x, z, ry, team], k) => {
    if (!team && k >= count) return;
    const hop = team ? 0.9 : 0; // the team stands on the stage
    const cheer = Math.max(0, Math.sin(t * 3 + k * 1.7)) * 0.12;
    crowdQ.setFromAxisAngle(upY, ry);
    crowdM.compose(crowdV.set(x, 0.24 + hop + cheer, z), crowdQ, crowdS);
    crowdBody.setMatrixAt(n, crowdM); crowdHead.setMatrixAt(n, crowdM);
    crowdBody.setColorAt(n, shirtColors[k]); crowdHead.setColorAt(n, skinColors[k]);
    n++;
  });
  crowdBody.count = crowdHead.count = n;
  crowdBody.instanceMatrix.needsUpdate = crowdHead.instanceMatrix.needsUpdate = true;
  crowdBody.instanceColor.needsUpdate = crowdHead.instanceColor.needsUpdate = true;
}
placeCrowd(0, BASE_CROWD);

// hologram: chapter board above the stage
const acmBoard = holo({
  w: 12, h: 5.6, px: 900, near: lNear, glow: 0xffd166,
  draw: (c, W, H, t) => {
    panelBg(c, W, H, "255,209,102");
    txt(c, "ACM STUDENT CHAPTER · BGSU", 30, 54, 30, "#ffffff", 700);
    txt(c, "PRESIDENT · SEP 2025 — PRESENT", W - 30, 54, 16, "rgba(255,240,210,.75)", 500, "right");
    const pct = Math.round((crowdNow / BASE_CROWD - 1) * 100);
    const tiles = [["EXEC TEAM", "6–8"], ["EVENTS", "5+"], ["ATTENDEES / EVENT", "50+"], ["PARTICIPATION", `+${pct}%`]];
    const tw = (W - 60 - 3 * 14) / 4;
    tiles.forEach(([k, v], n) => {
      const x = 30 + n * (tw + 14);
      c.fillStyle = n === 3 ? "rgba(255,209,102,.22)" : "rgba(255,255,255,.07)"; c.fillRect(x, 84, tw, 130);
      txt(c, k, x + 16, 116, 15, "rgba(255,240,210,.7)");
      txt(c, v, x + 16, 186, 58, n === 3 ? "#ffd166" : "#ffffff", 700);
    });
    // event timeline: five events lighting up in turn
    const ty = 280, x0 = 50, x1 = W - 50, lit = Math.floor((t * 0.9) % 7);
    line(c, [[x0, ty], [x1, ty]], "rgba(255,209,102,.35)", 3);
    for (let n = 0; n < 5; n++) {
      const x = lerp(x0, x1, n / 4), on = n < lit;
      c.fillStyle = on ? "#ffd166" : "rgba(255,255,255,.15)"; c.beginPath(); c.arc(x, ty, on ? 13 : 9, 0, 7); c.fill();
      txt(c, `EVENT ${n + 1}`, x, ty + 40, 14, on ? "#fff1cf" : "rgba(255,240,210,.45)", 500, "center");
    }
    txt(c, `tonight: ${crowdNow} in the crowd`, 30, H - 26, 16, "rgba(255,240,210,.7)");
    txt(c, "targeted outreach → more people show up", W - 30, H - 26, 16, "rgba(255,240,210,.55)", 500, "right");
  },
});
placeHolo(acmBoard, ACM.x, 7.4, ACM.z - 10.6, 0);

function updateACM(t) {
  const near = lNear();
  for (const b of bulbs) b.visible = near > 0.01 || cur > 3.4;
  if (near < 0.02) return;
  // the crowd grows from 54 to 70 (+30%) and loops
  const ph = (t * 0.22) % 1.5, grow = smooth(0.1, 0.9, Math.min(ph, 1));
  crowdNow = Math.round(lerp(BASE_CROWD, MAX_CROWD, grow));
  if (frameN % 2 === 0) placeCrowd(t, crowdNow);
}

/* ---------- night sky + runway ---------- */
const stars = (() => {
  const n = 1400, p = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, y = rand(0.08, 1), r = Math.sqrt(1 - y * y);
    p.set([Math.cos(a) * r * 520, y * 520, Math.sin(a) * r * 520], k * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(m); return m;
})();
const runway = [];
for (let k = 0; k < 14; k++) for (const z of [-3.2, 3.2]) {
  const x = PAD_END - 40 + k * 2.6;
  if (x > PAD_END - 4) continue;
  const l = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 4), new THREE.MeshBasicMaterial({ color: 0x6fe3ff, toneMapped: false }));
  l.position.set(x, H(x, z) + 0.25, z); l.userData.k = k;
  scene.add(l); runway.push(l);
}

/* =========================================================
   V1 · CITY SYSTEMS (night)
   "Centralised decentralisation": several strong hubs joined by one
   network, modelled loosely on Hyderabad. Trains and buses run on it.
   Schematic, not a map: positions are chosen for readability.
   ========================================================= */
const vNear = () => 1 - clamp(Math.abs(cur - 7) * 1.4, 0, 1);
const cityMovers = []; // { mesh, curve, speed, offset }
const cityLight = new THREE.PointLight(0xc9b8ff, 0, 70, 1.3);
{
  const g = new THREE.Group();
  g.position.set(CITY.x, 0.6, CITY.z);
  const TOP = 0.52; // top of the base plate
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(27, 27.6, 0.5, 64), flat(0x1b2030, { roughness: 1 }));
  plate.position.y = 0.25; plate.receiveShadow = true; g.add(plate);
  const v = (x, z, y = TOP + 0.3) => new THREE.Vector3(x, y, z);

  // hubs: Secunderabad in the middle, Lingampally west, LB Nagar–Nagole east, plus north and south
  const HUBS = { sec: [0, 0, 1.5], west: [-18, 2, 1], east: [18, 1, 1], north: [1, -17, 1], south: [-2, 16, 1] };
  const AIRPORT = [-16, 21];

  // the Musi river runs west to east, and Durgam Cheruvu sits near the west hub
  {
    const river = new THREE.CatmullRomCurve3([v(-28, 10, 0), v(-17, 8.5, 0), v(-6, 6, 0), v(5, 7.5, 0), v(15, 6, 0), v(28, 8, 0)]);
    const N = 80, half = 0.9, pos = [], idx = [];
    for (let k = 0; k <= N; k++) {
      const p = river.getPointAt(k / N), t = river.getTangentAt(k / N);
      pos.push(p.x + t.z * half, TOP + 0.03, p.z - t.x * half, p.x - t.z * half, TOP + 0.03, p.z + t.x * half);
      if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const waterM = new THREE.MeshStandardMaterial({ color: 0x2f7fb8, emissive: 0x0b2a4a, roughness: 0.2, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(geo, waterM));
    const lake = new THREE.Mesh(new THREE.CircleGeometry(2.8, 24).rotateX(-Math.PI / 2), waterM);
    lake.position.set(-10, TOP + 0.03, -7); g.add(lake);
  }

  // towers around every hub (taller at the centre) and low-rise housing spreading along the corridors
  const towers = [], roofs = [];
  for (const [hx, hz, size] of Object.values(HUBS)) {
    const n = Math.round(16 * size);
    for (let k = 0; k < n; k++) {
      const a = rand(0, Math.PI * 2), r = rand(2.6, 6.5) * size, x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r;
      const h = rand(1.2, 4.2) * size * size * (1.2 - r / (8 * size));
      towers.push([x, z, rand(0.9, 1.6), h, rand(0.9, 1.6)]);
    }
  }
  const corridor = (a, b, n) => {
    for (let k = 0; k < n; k++) {
      const q = rand(0.15, 0.85), side = (Math.random() < 0.5 ? -1 : 1) * rand(1.4, 3.4);
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      towers.push([a[0] + dx * q - (dz / L) * side, a[1] + dz * q + (dx / L) * side, rand(0.7, 1.1), rand(0.35, 0.9), rand(0.7, 1.1)]);
    }
  };
  for (const k of ["west", "east", "north", "south"]) corridor(HUBS.sec, HUBS[k], 22);
  corridor(HUBS.west, HUBS.north, 14); corridor(HUBS.north, HUBS.east, 14); corridor(HUBS.east, HUBS.south, 14); corridor(HUBS.south, HUBS.west, 14);
  {
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), flat(0x343c52, { roughness: 0.8 }), towers.length);
    const lit = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), towers.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    towers.forEach(([x, z, w, h, d], k) => {
      m.compose(new THREE.Vector3(x, TOP, z), q, new THREE.Vector3(w, h, d)); body.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(x, TOP + h + 0.04, z), q, new THREE.Vector3(w * 0.7, 0.08, d * 0.7)); lit.setMatrixAt(k, m);
      lit.setColorAt(k, c.set(Math.random() < 0.75 ? 0xffd08a : 0x9fe8ff).multiplyScalar(rand(0.55, 1)));
    });
    body.castShadow = body.receiveShadow = true;
    g.add(body, lit); roofs.push(lit);
  }

  // hub stations: a platform with a glowing ring; Secunderabad is the big one
  for (const [hx, hz, size] of Object.values(HUBS)) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(3.2 * size, 0.7, 2.2 * size), flat(0xe8ecf4, { roughness: 0.6 }));
    st.position.set(hx, TOP + 0.35, hz); st.castShadow = true; g.add(st);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3 * size, 0.09, 6, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7dffb0, toneMapped: false }));
    ring.position.set(hx, TOP + 0.75, hz); g.add(ring);
  }
  // airport: a runway strip at the edge with its own 24x7 link
  const apron = new THREE.Mesh(new THREE.BoxGeometry(6, 0.12, 1.4), flat(0x4a5060)); apron.position.set(AIRPORT[0], TOP + 0.06, AIRPORT[1]); apron.rotation.y = 0.5; g.add(apron);

  // the network: one system, different services
  const P = (k) => v(HUBS[k][0], HUBS[k][1]);
  const routes = [
    { pts: [P("west"), P("north"), P("east"), P("south")], closed: true, color: 0xffa64d, movers: 6, speed: 0.035, r: 0.13 }, // rail loop (MMTS + intercity)
    { pts: [P("west"), v(-9, 3), P("sec"), v(9, -1), P("east")], color: 0x6fe3ff, movers: 4, speed: 0.06, r: 0.16, express: true }, // metro, express west–centre–east
    { pts: [P("north"), v(2, -8), P("sec"), v(-3, 8), P("south")], color: 0x7dffb0, movers: 3, speed: 0.05, r: 0.13 }, // metro north–south
    { pts: [P("sec"), v(-6, 9), v(-12, 16), v(AIRPORT[0], AIRPORT[1])], color: 0xff7ad9, movers: 2, speed: 0.045, r: 0.1 }, // 24x7 airport link
  ];
  // bus feeder loops around the outer hubs
  for (const k of ["west", "east", "north", "south"]) {
    const [hx, hz] = HUBS[k], pts = [];
    for (let n = 0; n < 6; n++) { const a = (n / 6) * Math.PI * 2; pts.push(v(hx + Math.cos(a) * 4.6, hz + Math.sin(a) * 3.8, TOP + 0.12)); }
    routes.push({ pts, closed: true, color: 0x5dff9d, movers: 2, speed: 0.07, r: 0.06, bus: true });
  }
  for (const R of routes) {
    const curve = new THREE.CatmullRomCurve3(R.pts, !!R.closed, "centripetal");
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 140, R.r, 6, !!R.closed), new THREE.MeshBasicMaterial({ color: R.color, toneMapped: false, transparent: true, opacity: R.bus ? 0.55 : 0.85 }));
    g.add(tube);
    for (let k = 0; k < R.movers; k++) {
      const mesh = new THREE.Mesh(
        R.bus ? new THREE.BoxGeometry(0.55, 0.3, 0.3) : new THREE.BoxGeometry(R.express ? 1.5 : 1.1, 0.34, 0.34),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(R.color).lerp(new THREE.Color(0xffffff), 0.55), toneMapped: false })
      );
      g.add(mesh);
      cityMovers.push({ mesh, curve, speed: R.speed * (R.express ? 1.6 : 1), offset: k / R.movers, back: !R.closed && k % 2 === 1 });
    }
  }
  cityLight.position.set(0, 10, 4); g.add(cityLight);
  scene.add(g);
}

// hologram: the idea, with a live schematic of the network
const cityBoard = holo({
  w: 20, h: 8.8, px: 1000, near: vNear, caseId: "case-city", glow: 0x7dffb0,
  draw: (c, W, H, t) => {
    panelBg(c, W, H, "125,255,176");
    txt(c, "CENTRALISED DECENTRALISATION", 30, 54, 30, "#ffffff", 700);
    txt(c, "HYDERABAD · AS A NETWORK", W - 30, 54, 16, "rgba(220,255,235,.65)", 500, "right");
    // schematic: 5 hubs, rail loop, metro cross, pulses travelling along it
    const cx = W * 0.25, cy = H * 0.56, R = Math.min(W * 0.18, H * 0.32);
    const hub = { sec: [cx, cy], west: [cx - R, cy], east: [cx + R, cy], north: [cx, cy - R * 0.82], south: [cx, cy + R * 0.82] };
    const loop = [hub.west, hub.north, hub.east, hub.south, hub.west];
    line(c, loop, "rgba(255,166,77,.85)", 4);
    line(c, [hub.west, hub.sec, hub.east], "rgba(111,227,255,.95)", 6);
    line(c, [hub.north, hub.sec, hub.south], "rgba(125,255,176,.9)", 4);
    const along = (pts, q) => {
      const segs = pts.length - 1, f = q * segs, i = Math.min(Math.floor(f), segs - 1), u = f - i;
      return [lerp(pts[i][0], pts[i + 1][0], u), lerp(pts[i][1], pts[i + 1][1], u)];
    };
    for (const [pts, col, sp, n] of [[loop, "#ffd7ad", 0.08, 4], [[hub.west, hub.sec, hub.east], "#d8f7ff", 0.16, 2], [[hub.north, hub.sec, hub.south], "#dcffe9", 0.12, 2]]) {
      for (let k = 0; k < n; k++) {
        const q = (t * sp + k / n) % 1, [x, y] = along(pts, k % 2 ? 1 - q : q);
        c.fillStyle = col; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
      }
    }
    const names = { sec: "SECUNDERABAD", west: "LINGAMPALLY", east: "LB NAGAR", north: "NORTH", south: "SOUTH" };
    for (const [k, [x, y]] of Object.entries(hub)) {
      c.fillStyle = k === "sec" ? "#ffffff" : "#7dffb0"; c.beginPath(); c.arc(x, y, k === "sec" ? 13 : 9, 0, 7); c.fill();
      txt(c, names[k], x, y + (k === "north" ? -20 : 32), 14, "rgba(230,255,240,.85)", 500, "center");
    }
    // ideas
    const tx = W * 0.52;
    const rows = [
      ["5 strong hubs", "one integrated network"],
      ["Secunderabad", "bus · metro · MMTS · rail under one roof"],
      ["Live tracking", "every bus and train, with occupancy"],
      ["Express metro", "Raidurg → Ameerpet → Nagole"],
      ["Airport link", "24x7, because it's public transport"],
    ];
    rows.forEach(([a, b], k) => {
      const y = 112 + k * 64;
      txt(c, a, tx, y, 22, "#7dffb0", 700);
      txt(c, b, tx, y + 26, 16, "rgba(230,255,240,.75)");
    });
    txt(c, "“A city is good only if people feel confident living at the boundaries.”", 30, H - 26, 16, "rgba(230,255,240,.7)");
  },
});
placeHolo(cityBoard, CITY.x + 8, 15.5, CITY.z - 26, -0.3);

function updateCity(t) {
  const near = vNear();
  cityLight.intensity = 45 * near;
  if (near < 0.02) return;
  const p = new THREE.Vector3(), tan = new THREE.Vector3();
  for (const m of cityMovers) {
    let q = (t * m.speed + m.offset) % 1;
    if (m.back) q = 1 - q;
    m.curve.getPointAt(q, p); m.curve.getTangentAt(q, tan);
    m.mesh.position.copy(p);
    m.mesh.rotation.y = Math.atan2(-tan.z, tan.x);
  }
}

/* ---------- per-frame update for the projects leg ---------- */
const camDir = new THREE.Vector3();
function updateProjects(s, t, dt, u) {
  updateACM(t);
  updateCity(t);
  const night = smooth(4.4, 5.6, s);
  const n1 = p1Near(), n2 = p2Near();
  stars.material.opacity = night * 0.9;
  for (const c of floodCones) c.material.opacity = 0.035 * smooth(4.2, 5.0, s);
  fieldLight.intensity = 60 * smooth(4.2, 5.0, s);
  houseLight.intensity = 40 * night;

  // holograms: redraw only when close, with a flicker-in
  for (const H_ of holos) {
    const near = H_.near();
    H_.mesh.visible = H_.mesh.userData.beam.visible = near > 0.02;
    if (!H_.mesh.visible) continue;
    const flick = near < 0.6 ? (Math.random() > 0.15 ? 1 : 0.4) : 1;
    H_.mesh.material.opacity = near * flick;
    H_.mesh.userData.beam.material.opacity = 0.12 * near;
    if ((frameN + holos.indexOf(H_)) % 3 === 0) { H_.draw(H_.ctx, H_.W, H_.Hh, t); H_.tex.needsUpdate = true; }
    H_.mesh.position.y += Math.sin(t * 1.4 + H_.W) * 0.004;
    const hovered = hoverMesh === H_.mesh;
    H_.mesh.scale.setScalar(lerp(H_.mesh.scale.x, hovered ? 1.06 : 1, 0.2));
  }

  // rooms glow with (synthetic) usage over a virtual day
  const h = hour(t);
  for (const r of roomGlow) {
    const v = usage(r.k, h);
    r.glow.material.color.setRGB(lerp(0.12, 1.0, v), lerp(0.22, 0.62, v), lerp(0.45, 0.18, v)).multiplyScalar(0.45 + night * 0.4);
    r.floor.material.color.setRGB(lerp(0.05, 0.35, v), lerp(0.08, 0.2, v), lerp(0.18, 0.06, v));
  }

  // data stream
  stream.material.opacity = 0.9 * n2;
  stream.visible = n2 > 0.02;
  if (stream.visible) {
    const a = streamGeo.attributes.position.array, p = new THREE.Vector3();
    for (let k = 0; k < STREAM_N; k++) {
      const [o, dy, dz] = streamSeed[k], q = (o + t * 0.12) % 1;
      streamCurve.getPoint(q, p);
      const spread = 1 - q;
      a.set([p.x, p.y + dy * spread * 2, p.z + dz * spread * 2], k * 3);
    }
    streamGeo.attributes.position.needsUpdate = true;
  }

  // runway chase lights
  const landAmt = smooth(7.3, 8, s);
  for (const l of runway) {
    const ph = ((t * 1.6 - l.userData.k * 0.12) % 1 + 1) % 1;
    l.visible = landAmt > 0.02;
    l.material.color.setRGB(0.25 + 0.75 * (ph < 0.12 ? 1 : 0.15), 0.6 + 0.4 * (ph < 0.12 ? 1 : 0.2), 1);
  }
}

/* ---------- click a hologram → case study ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let hoverMesh = null;
function pick(e) {
  if (anyDialogOpen()) return null;
  if (e.target.closest && e.target.closest(".card, .topbar, dialog, a, button")) return null;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(clickables.filter((m) => m.visible !== false), false);
  return hits.length ? hits[0].object : null;
}
addEventListener("pointermove", (e) => {
  const m = pick(e);
  hoverMesh = m;
  document.body.classList.toggle("hovering", !!m);
});
addEventListener("click", (e) => { const m = pick(e); if (m) openCase(m.userData.caseId); });
function anyDialogOpen() { return !!document.querySelector("dialog[open]"); }
// The dialogs belong to ui.js; ask it to open the case study for this hologram.
function openCase(id) { dispatchEvent(new CustomEvent("opencase", { detail: id })); }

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
  { top: C("#2a3570"), bottom: C("#ff9a62"), sun: C("#ffa868"), si: 1.7, hi: 0.6, fog: C("#e9a27a") }, // sunset (ACM)
  { top: C("#141a36"), bottom: C("#d9735e"), sun: C("#ff9a6a"), si: 0.9, hi: 0.45, fog: C("#7a4f5a") }, // dusk, floodlights on
  { top: C("#050916"), bottom: C("#1b2447"), sun: C("#9fb4ff"), si: 0.45, hi: 0.32, fog: C("#141b36") }, // night
  { top: C("#060a1c"), bottom: C("#2b2150"), sun: C("#b9a8ff"), si: 0.5, hi: 0.36, fog: C("#1d1a3e") }, // city lights
  { top: C("#060a18"), bottom: C("#2a2552"), sun: C("#a9b8ff"), si: 0.45, hi: 0.32, fog: C("#1b1a3a") }, // night landing
];
// camera offset relative to the drone, per waypoint
const CAM = [
  new THREE.Vector3(-7, 2.6, 13),
  new THREE.Vector3(-3, 5, 15),
  new THREE.Vector3(-11, -3.5, 12),
  new THREE.Vector3(-5, 6.5, 13),
  new THREE.Vector3(-4, 4.5, 17),
  new THREE.Vector3(-5, 8, 21),
  new THREE.Vector3(3, 5.5, 21),
  new THREE.Vector3(-14, 9, 20),
  new THREE.Vector3(-8, 4.5, 10),
];
const SHIFT = [-0.2, 0.2, -0.2, 0.2, -0.2, 0.12, -0.12, 0.16, 0];
const SHIFTY = [0, 0, 0, 0, 0, 0, -0.1, -0.06, -0.24]; // landing: keep the pad below the card
const WPT = ["TAKEOFF · BGSU", "WP1 · RAMP BRIDGE", "WP2 · VISTA AIRSPACE", "WP3 · H2OHIO WETLAND", "L1 · ACM @ BGSU", "P1 · ATHLETICS AI", "P2 · ENERGY HOUSE", "V1 · CITY SYSTEMS", "LANDING"];

/* ---------- scroll ---------- */
const sections = [...document.querySelectorAll("main section")];
let target = 0, cur = 0;
const atParam = new URLSearchParams(location.search).get("at"); // testing: pin the flight to a waypoint
function readScroll() {
  if (atParam !== null) { target = +atParam; return; }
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
let nudgeAt = -99, camInit = false, speedS = 0, flash = 0, nextFlash = 3, shift = SHIFT[0], shiftY = 0, frameN = 0;
const hudEl = document.querySelector(".hud"), clickHint = document.getElementById("clickHint");
const nextCue = document.getElementById("nextCue"), nextLabel = document.getElementById("nextLabel");
const NEXT = ["", "Next · WP2 · VR flight training", "Next · WP3 · Wetland research", "Next · L1 · ACM President", "Next · Projects · AI for BGSU Athletics", "Next · P2 · Energy prediction", "Next · V1 · City systems", "Next · Landing · Contact"];
nextCue.addEventListener("click", (e) => {
  e.preventDefault();
  const n = sections[(+nextCue.dataset.w || 0) + 1];
  if (n) scrollTo({ top: n.offsetTop + n.offsetHeight / 2 - innerHeight / 2, behavior: reduced ? "auto" : "smooth" });
});
const hud = { mode: document.getElementById("hMode"), alt: document.getElementById("hAlt"), spd: document.getElementById("hSpd"), hdg: document.getElementById("hHdg"), bat: document.getElementById("hBat"), wpt: document.getElementById("hWpt") };
const routeFill = document.getElementById("routeFill"), routeDots = [...document.querySelectorAll(".route-dots span")];

function uFromS(s) {
  const i = Math.min(Math.floor(s), STOPS.length - 2), f = s - i;
  const g = smooth(0.12, 0.88, f); // hover at each waypoint, then fly
  return lerp(STOPS[i], STOPS[i + 1], g);
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  cur += (target - cur) * (reduced || snap ? 1 : 1 - Math.exp(-dt * 3));
  const s = cur, i = Math.min(Math.floor(s), STOPS.length - 2), f = s - i, e = smooth(0, 1, f);

  // drone along path
  const u = uFromS(s);
  path.getPointAt(u, P); path.getTangentAt(u, T);
  const spin = clamp(s * 8 + 0.15 + (t - nudgeAt < 1.4 ? 0.85 : 0), 0.15, 1);
  const hoverAmt = 1 - clamp(Math.abs(u - STOPS[0]) * 80, 0, 1) * 0 ; // always allowed to bob except on pad
  const onPad = u < 0.004 || u > 0.996;
  const bob = onPad ? 0 : Math.sin(t * 2.1) * 0.12 * hoverAmt;
  const vel = P.distanceTo(prevP) / Math.max(dt, 1e-3);
  speedS = lerp(speedS, vel, 0.1);
  prevP.copy(P);
  // idle nudge: the drone "revs" and hops on the pad to say "ready, scroll me"
  const hopK = clamp((t - nudgeAt) / 1.1, 0, 1);
  const hop = s < 0.05 && hopK < 1 ? Math.sin(hopK * Math.PI) * 0.55 : 0;
  drone.position.set(P.x, P.y + bob + hop, P.z);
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

  updateProjects(s, t, dt, u);

  for (const c of clouds) { c.position.x += c.userData.speed * dt; if (c.position.x > 840) c.position.x = -80; }

  // camera
  off.copy(CAM[i]).lerp(CAM[i + 1], e);
  if (mobile()) off.multiplyScalar(1.5);
  camTarget.copy(drone.position).add(off);
  camTarget.x += mouse.x * 1.2; camTarget.y -= mouse.y * 0.8;
  if (!camInit) { camera.position.copy(camTarget); camInit = true; }
  camera.position.lerp(camTarget, reduced || snap ? 1 : 1 - Math.exp(-dt * 4));
  const minY = H(camera.position.x, camera.position.z) + 1.2;
  if (camera.position.y < minY) camera.position.y = minY;
  camera.lookAt(drone.position);
  sky.position.copy(camera.position);
  stars.position.copy(camera.position);
  const wantShift = mobile() ? 0 : lerp(SHIFT[i], SHIFT[i + 1], e);
  // phones: on the first screen the hero text sits at the top, so frame the drone low, between the hero and the take-off button
  shift = snap ? wantShift : lerp(shift, wantShift, 0.15);
  shiftY = lerp(shiftY, mobile() ? lerp(i === 0 ? -0.22 : 0.13, 0.13, e) : lerp(SHIFTY[i], SHIFTY[i + 1], e), snap ? 1 : 0.15);
  camera.setViewOffset(innerWidth, innerHeight, shift * innerWidth, shiftY * innerHeight, innerWidth, innerHeight);

  // HUD
  if (frameN % 4 === 0) {
    hud.alt.textContent = Math.max(0, Math.round((drone.position.y - 1.45) * 3.28));
    hud.spd.textContent = Math.round(speedS * 2.237);
    hud.hdg.textContent = String(Math.round(((90 - (yaw * 180) / Math.PI) % 360 + 360) % 360)).padStart(3, "0");
    hud.bat.textContent = Math.round(100 - u * 71);
    const w = Math.round(s);
    hud.wpt.textContent = WPT[w];
    const hasHolo = w >= 5 && w <= 7; // P1, P2 and V1 have clickable holograms
    hud.mode.textContent = ["WORK", "WORK", "WORK", "WORK", "LEADERSHIP", "PROJECTS", "PROJECTS", "CITY", "RTB"][w];
    hudEl.classList.toggle("proj", w >= 5 && w !== 7);
    hudEl.classList.toggle("city", w === 7);
    hudEl.classList.toggle("ldr", w === 4);
    clickHint.classList.toggle("show", hasHolo && Math.abs(s - w) < 0.25 && !anyDialogOpen());
    // smaller "scroll down" cue at every stop after the first screen
    const showCue = w >= 1 && w <= 7 && Math.abs(s - w) < 0.3 && document.body.classList.contains("flying") && !anyDialogOpen();
    nextCue.classList.toggle("show", showCue);
    if (showCue && nextCue.dataset.w !== String(w)) {
      nextCue.dataset.w = w;
      nextLabel.textContent = NEXT[w];
      nextCue.href = "#" + sections[w + 1].id;
    }
    routeFill.style.width = (u * 100).toFixed(1) + "%";
    routeDots.forEach((d, k) => d.classList.toggle("on", k <= w));
  }

  renderer.render(scene, camera);
  frameN++;
  requestAnimationFrame(frame);
}

if (snap) {
  document.getElementById("loader").remove();
  document.documentElement.style.scrollBehavior = "auto";
  const el = location.hash && document.querySelector(location.hash);
  if (el) scrollTo(0, el.offsetTop + el.offsetHeight / 2 - innerHeight / 2);
  sections.forEach((sec) => sec.classList.add("in"));
}
readScroll();
cur = target;
path.getPointAt(uFromS(cur), prevP);
frame();
if (!snap) requestAnimationFrame(() => setTimeout(() => document.getElementById("loader").classList.add("done"), 900));

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  readScroll();
});

/* ---------- scroll affordance on the first screen ---------- */
// Feedback: the throttle bar fills as soon as the visitor starts scrolling.
// Nudge: if they sit at the top without scrolling, the button bounces and the drone hops.
const launch = document.getElementById("launch");
let lastInteract = performance.now();
function onFirstScreen() {
  const p = clamp(scrollY / (innerHeight * 0.45), 0, 1);
  launch.style.setProperty("--p", p.toFixed(3));
  document.body.classList.toggle("flying", scrollY > innerHeight * 0.35 || atParam !== null);
}
addEventListener("scroll", () => { lastInteract = performance.now(); onFirstScreen(); }, { passive: true });
onFirstScreen();
if (!reduced && !snap) {
  setInterval(() => {
    if (document.body.classList.contains("flying")) return;
    if (performance.now() - lastInteract < 3500) return;
    launch.classList.remove("nudge"); void launch.offsetWidth; launch.classList.add("nudge");
    nudgeAt = clock.elapsedTime;
    lastInteract = performance.now() - 1500; // keep nudging every ~4s while they stay idle
  }, 4000);
}
launch.addEventListener("click", (e) => {
  e.preventDefault();
  const r = document.getElementById("ramp");
  scrollTo({ top: r.offsetTop + r.offsetHeight / 2 - innerHeight / 2, behavior: reduced ? "auto" : "smooth" });
});
