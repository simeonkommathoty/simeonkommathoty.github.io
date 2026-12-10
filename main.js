import * as THREE from "three";

const canvas = document.getElementById("scene");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobile = innerWidth < 820;
const COUNT = mobile ? 7000 : 16000;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x05060a, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05060a, 0.045);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 0, 14);

/* ---------- shapes: each returns COUNT xyz points ---------- */
const rand = (a, b) => a + Math.random() * (b - a);

function sphereShape() {
  // "hello" — a planet with an orbiting ring
  const out = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    let x, y, z;
    if (i % 5 === 0) {
      const a = Math.random() * Math.PI * 2, r = rand(4.2, 5.4);
      x = Math.cos(a) * r; y = rand(-0.06, 0.06); z = Math.sin(a) * r;
      const tilt = 0.45, yy = y * Math.cos(tilt) - z * Math.sin(tilt);
      z = y * Math.sin(tilt) + z * Math.cos(tilt); y = yy;
    } else {
      const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 3 + rand(-0.04, 0.04);
      const s = Math.sqrt(1 - u * u);
      x = s * Math.cos(t) * r; y = u * r; z = s * Math.sin(t) * r;
    }
    out.set([x, y, z], i * 3);
  }
  return out;
}

function knotShape() {
  // BGSU — torus knot: support never runs in a straight line
  const out = new Float32Array(COUNT * 3);
  const p = 2, q = 3, R = 2.6, r = 1.0, tube = 0.55;
  const P = (t) => {
    const cu = Math.cos(t), su = Math.sin(t), quOverP = (q / p) * t, cs = Math.cos(quOverP);
    return new THREE.Vector3(R * (2 + cs) * 0.5 * cu, R * (2 + cs) * 0.5 * su, R * Math.sin(quOverP) * 0.5 * r * 2);
  };
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < COUNT; i++) {
    const t = Math.random() * Math.PI * 2 * p;
    const a = P(t), b = P(t + 0.01);
    T.subVectors(b, a).normalize();
    N.addVectors(a, b).normalize();
    B.crossVectors(T, N).normalize();
    N.crossVectors(B, T).normalize();
    const ang = Math.random() * Math.PI * 2, rr = tube * Math.sqrt(Math.random()) * 0.25 + tube * 0.75;
    const v = a.clone().addScaledVector(N, Math.cos(ang) * rr).addScaledVector(B, Math.sin(ang) * rr);
    out.set([v.x, v.y, v.z], i * 3);
  }
  return out;
}

function rackShape() {
  // TCS — three server racks with blinking unit rows
  const out = new Float32Array(COUNT * 3);
  const racks = [-2.6, 0, 2.6], w = 2.0, h = 6.2, d = 2.2, units = 16;
  for (let i = 0; i < COUNT; i++) {
    const cx = racks[i % 3];
    let x, y, z;
    const k = Math.random();
    if (k < 0.55) {
      // front face: unit rows
      const u = Math.floor(Math.random() * units);
      x = cx + rand(-w / 2 + 0.15, w / 2 - 0.15);
      y = -h / 2 + (u + 0.5) * (h / units) + rand(-0.06, 0.06);
      z = d / 2;
    } else {
      // frame edges
      const e = Math.floor(Math.random() * 12), s = Math.random();
      const sx = [-1, 1][e % 2] * w / 2, sy = [-1, 1][(e >> 1) % 2] * h / 2, sz = [-1, 1][(e >> 2) % 2] * d / 2;
      if (e < 4) { x = cx + sx; y = sy; z = (s - 0.5) * d; }
      else if (e < 8) { x = cx + sx; y = (s - 0.5) * h; z = sz; }
      else { x = cx + (s - 0.5) * w; y = sy; z = sz; }
      x += rand(-0.03, 0.03); y += rand(-0.03, 0.03); z += rand(-0.03, 0.03);
    }
    out.set([x, y, z], i * 3);
  }
  return out;
}

function helixShape() {
  // contact — a double helix handshake
  const out = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const t = rand(-1, 1), a = t * Math.PI * 4, strand = i % 3;
    let x, y = t * 6, z;
    if (strand < 2) {
      const off = strand * Math.PI, r = 2.2 + rand(-0.08, 0.08);
      x = Math.cos(a + off) * r; z = Math.sin(a + off) * r;
    } else {
      const rung = Math.round(t * 20) / 20, ar = rung * Math.PI * 4, s = rand(-1, 1) * 2.2;
      y = rung * 6; x = Math.cos(ar) * s; z = Math.sin(ar) * s;
    }
    out.set([x, y, z], i * 3);
  }
  return out;
}

const shapes = [sphereShape(), knotShape(), rackShape(), helixShape()];
const colors = [new THREE.Color("#ffd2a8"), new THREE.Color("#ff8a3d"), new THREE.Color("#4fb3ff"), new THREE.Color("#c9a6ff")];
// where the cloud sits per section (text is on the opposite side)
const layouts = mobile
  ? [[0, 1.5, 0.75], [0, 1.5, 0.7], [0, 1.5, 0.7], [0, 0, 0.8]]
  : [[3.6, 0, 1], [-3.8, 0, 0.95], [3.8, 0, 0.95], [0, 0, 1.15]];

/* ---------- particles ---------- */
const geo = new THREE.BufferGeometry();
const pos = new Float32Array(COUNT * 3);
pos.set(shapes[0]);
const seed = new Float32Array(COUNT);
for (let i = 0; i < COUNT; i++) seed[i] = Math.random();
geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));

const uniforms = {
  uTime: { value: 0 },
  uColor: { value: colors[0].clone() },
  uMouse: { value: new THREE.Vector3(999, 999, 0) },
  uPixel: { value: renderer.getPixelRatio() },
  uMorph: { value: 0 },
};

const mat = new THREE.ShaderMaterial({
  uniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    attribute float seed;
    uniform float uTime, uPixel, uMorph;
    uniform vec3 uMouse;
    varying float vGlow;
    varying float vSeed;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      // breathing noise
      float n = sin(uTime * 1.3 + seed * 40.0) * 0.04 + uMorph * sin(seed * 90.0 + uTime * 3.0) * 0.6;
      world.xyz += normalize(world.xyz - (modelMatrix * vec4(0,0,0,1)).xyz + 0.0001) * n;
      // cursor repulsion
      vec3 d = world.xyz - uMouse;
      float dist = length(d.xy);
      float force = smoothstep(2.4, 0.0, dist);
      world.xyz += normalize(d + vec3(0.0, 0.0, 0.001)) * force * 1.6;
      vGlow = force;
      vSeed = seed;
      vec4 mv = viewMatrix * world;
      gl_Position = projectionMatrix * mv;
      float blink = step(0.985, fract(seed * 13.0 + uTime * 0.15)) * 2.0;
      gl_PointSize = (2.2 + seed * 2.6 + force * 5.0 + blink * 3.0) * uPixel * (12.0 / -mv.z);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    varying float vGlow;
    varying float vSeed;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float a = smoothstep(0.5, 0.0, length(c));
      vec3 col = mix(uColor, vec3(1.0), vGlow * 0.7 + step(0.93, vSeed) * 0.35);
      gl_FragColor = vec4(col, a * (0.55 + vGlow * 0.45));
    }`,
});
const cloud = new THREE.Points(geo, mat);
const group = new THREE.Group();
group.add(cloud);
scene.add(group);

/* ---------- starfield ---------- */
{
  const n = 1500, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([rand(-60, 60), rand(-40, 40), rand(-60, -5)], i * 3);
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x6b7385, size: 0.08, sizeAttenuation: true, transparent: true, opacity: 0.7 })));
}

/* ---------- scroll → section progress ---------- */
const sections = [...document.querySelectorAll("main section")];
let target = 0, current = 0;
function readScroll() {
  const y = scrollY + innerHeight * 0.35;
  const tops = sections.map((s) => s.offsetTop);
  let i = 0;
  while (i < tops.length - 1 && y >= tops[i + 1]) i++;
  const span = i < tops.length - 1 ? tops[i + 1] - tops[i] : 1;
  target = Math.min(i + (i < tops.length - 1 ? (y - tops[i]) / span : 0), sections.length - 1);
}
addEventListener("scroll", readScroll, { passive: true });
readScroll();

/* ---------- mouse ---------- */
const mouseNdc = new THREE.Vector2(9, 9), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const hit = new THREE.Vector3(), mouseWorld = new THREE.Vector3(999, 999, 0);
addEventListener("pointermove", (e) => {
  mouseNdc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
});
document.addEventListener("pointerleave", () => mouseNdc.set(9, 9));

/* ---------- animate ---------- */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clock = new THREE.Clock();
let lastP = -1;
const tmpColor = new THREE.Color();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  current += (target - current) * (reduced ? 1 : Math.min(1, dt * 4));
  const idx = Math.min(Math.floor(current), shapes.length - 2);
  const f = current - idx;

  // morph positions with a staggered wave so the cloud "re-assembles"
  if (Math.abs(current - lastP) > 0.0005) {
    const A = shapes[idx], B = shapes[idx + 1];
    for (let i = 0; i < COUNT; i++) {
      const local = ease(Math.min(1, Math.max(0, f * 1.6 - seed[i] * 0.6)));
      const j = i * 3;
      pos[j] = A[j] + (B[j] - A[j]) * local;
      pos[j + 1] = A[j + 1] + (B[j + 1] - A[j + 1]) * local;
      pos[j + 2] = A[j + 2] + (B[j + 2] - A[j + 2]) * local;
    }
    geo.attributes.position.needsUpdate = true;
    lastP = current;
  }
  uniforms.uMorph.value = Math.sin(f * Math.PI) * 0.5;

  const e = ease(f), L0 = layouts[idx], L1 = layouts[idx + 1];
  group.position.x = L0[0] + (L1[0] - L0[0]) * e;
  group.position.y = L0[1] + (L1[1] - L0[1]) * e;
  group.scale.setScalar(L0[2] + (L1[2] - L0[2]) * e);
  tmpColor.copy(colors[idx]).lerp(colors[idx + 1], e);
  uniforms.uColor.value.copy(tmpColor);

  if (!reduced) {
    cloud.rotation.y = t * 0.12 + current * 1.2;
    cloud.rotation.x = Math.sin(t * 0.2) * 0.15;
  }

  // camera parallax toward the cursor
  const mx = Math.abs(mouseNdc.x) > 1 ? 0 : mouseNdc.x, my = Math.abs(mouseNdc.y) > 1 ? 0 : mouseNdc.y;
  camera.position.x += (mx * 0.8 - camera.position.x) * 0.04;
  camera.position.y += (my * 0.5 - camera.position.y) * 0.04;
  camera.lookAt(0, 0, 0);

  if (Math.abs(mouseNdc.x) <= 1) {
    ray.setFromCamera(mouseNdc, camera);
    if (ray.ray.intersectPlane(plane, hit)) mouseWorld.lerp(hit, 0.25);
  } else mouseWorld.set(999, 999, 0);
  uniforms.uMouse.value.copy(mouseWorld);
  uniforms.uTime.value = t;

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  readScroll();
});

/* ---------- UI bits ---------- */
const links = [...document.querySelectorAll(".rail a")];
const io = new IntersectionObserver(
  (entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add("in");
      const i = sections.indexOf(en.target);
      links.forEach((l, k) => l.classList.toggle("on", k === i));
      const c = en.target.querySelector("[data-count]");
      if (c && !c.dataset.done) {
        c.dataset.done = 1;
        const end = +c.dataset.count, t0 = performance.now();
        const step = (now) => {
          const k = Math.min(1, (now - t0) / 1200);
          c.textContent = Math.round(end * ease(k));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
  },
  { threshold: 0.35 }
);
sections.forEach((s) => io.observe(s));

const up = document.getElementById("uptime"), start = performance.now();
setInterval(() => {
  const s = Math.floor((performance.now() - start) / 1000);
  up.textContent = [s / 3600, (s / 60) % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, "0")).join(":");
}, 1000);
document.getElementById("yr").textContent = new Date().getFullYear();
