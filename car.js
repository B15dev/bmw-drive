// Procedural BMW-style coupe. No external assets: everything is built from geometry.
import * as THREE from 'three';

/* ---------------- helpers ---------------- */

function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function lerpStation(st, i, t) {
  const n = st.length;
  const get = (j, k) => st[Math.max(0, Math.min(n - 1, j))][k];
  const out = [];
  for (let k = 0; k < st[0].length; k++) out.push(cr(get(i - 1, k), get(i, k), get(i + 1, k), get(i + 2, k), t));
  return out;
}

function fixWinding(geo) {
  const pos = geo.attributes.position, idx = geo.index;
  let vol = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i));
    b.fromBufferAttribute(pos, idx.getX(i + 1));
    c.fromBufferAttribute(pos, idx.getX(i + 2));
    vol += a.dot(b.clone().cross(c));
  }
  if (vol < 0) {
    const arr = idx.array;
    for (let i = 0; i < arr.length; i += 3) { const t = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = t; }
    idx.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/* ---------------- materials ---------------- */

export function makeMaterials(color) {
  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color), metalness: 0.42, roughness: 0.22,
    clearcoat: 1.0, clearcoatRoughness: 0.035, envMapIntensity: 1.35,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0a0e13, metalness: 0.55, roughness: 0.06, transparent: true, opacity: 0.72,
    envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: 0.02,
  });
  const black = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, metalness: 0.25, roughness: 0.72 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, metalness: 0.85, roughness: 0.32 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd2d6db, metalness: 1.0, roughness: 0.14 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.0, roughness: 0.94 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x9ba0a7, metalness: 0.95, roughness: 0.24 });
  const disc = new THREE.MeshStandardMaterial({ color: 0x757a80, metalness: 0.9, roughness: 0.45 });
  const caliper = new THREE.MeshStandardMaterial({ color: 0x1c4fa8, metalness: 0.55, roughness: 0.38 });
  const head = new THREE.MeshStandardMaterial({ color: 0xf2f7ff, emissive: 0xbcd8ff, emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff2020, emissiveIntensity: 1.2, roughness: 0.3 });
  const interior = new THREE.MeshStandardMaterial({ color: 0x0f1114, metalness: 0.1, roughness: 0.88 });
  return { paint, glass, black, trim, chrome, rubber, rim, disc, caliper, head, tail, interior };
}

/* ---------------- body ---------------- */

// x, shoulderY, maxHalfWidth, topY, topHalfWidth, crown
const BODY = [
  [-2.42, 0.760, 0.830, 0.945, 0.560, 0.000],
  [-2.32, 0.790, 0.880, 0.972, 0.630, 0.000],
  [-2.10, 0.820, 0.910, 0.985, 0.700, 0.000],
  [-1.80, 0.850, 0.932, 0.988, 0.740, 0.000],
  [-1.43, 0.862, 0.940, 0.980, 0.755, 0.000],
  [-1.00, 0.880, 0.928, 0.955, 0.762, 0.002],
  [-0.50, 0.892, 0.908, 0.938, 0.772, 0.004],
  [0.00, 0.898, 0.902, 0.930, 0.776, 0.006],
  [0.50, 0.892, 0.906, 0.918, 0.770, 0.008],
  [1.00, 0.878, 0.918, 0.900, 0.748, 0.010],
  [1.43, 0.858, 0.926, 0.882, 0.720, 0.010],
  [1.80, 0.828, 0.902, 0.848, 0.668, 0.008],
  [2.10, 0.790, 0.862, 0.812, 0.596, 0.004],
  [2.32, 0.742, 0.808, 0.775, 0.512, 0.000],
  [2.42, 0.700, 0.760, 0.742, 0.430, 0.000],
];

const WHEEL_R = 0.350;
const AXLE_F = 1.435, AXLE_R = -1.435;
const ARCH_R = 0.385;

function bottomY(x) {
  let base = 0.130;
  const ax = Math.abs(x);
  if (ax > 1.98) base = 0.130 + (ax - 1.98) * 0.50;
  let arch = 0;
  for (const wx of [AXLE_F, AXLE_R]) {
    const d = Math.abs(x - wx);
    if (d < ARCH_R) arch = WHEEL_R + Math.sqrt(ARCH_R * ARCH_R - d * d) * 0.99;
  }
  return Math.max(base, arch);
}

function buildBodyShell(mat) {
  const SUB = 5;
  const slices = [];
  for (let i = 0; i < BODY.length - 1; i++) {
    for (let k = 0; k < SUB; k++) slices.push(lerpStation(BODY, i, k / SUB));
  }
  slices.push(BODY[BODY.length - 1].slice());

  const ROWS = 11;
  const rings = [];
  const pos = [];
  for (const s of slices) {
    const [x, ym, wm, yt, wt, crown] = s;
    const yb = bottomY(x);
    const wb = wm * 0.87;
    const pts = [
      [0, yb],
      [wb * 0.58, yb],
      [wb, yb + 0.020],
      [wm * 0.955, yb + (ym - yb) * 0.50],
      [wm * 0.995, ym - 0.055],
      [wm, ym],                       // shoulder crease (lower)
      [wm, ym],                       // shoulder crease (upper)
      [wm * 0.945, ym + (yt - ym) * 0.50],
      [wt, yt],
      [wt * 0.45, yt + crown * 0.7],
      [0, yt + crown],
    ];
    const full = [];
    for (let j = 0; j < ROWS; j++) full.push(pts[j]);
    for (let j = ROWS - 2; j >= 1; j--) full.push([-pts[j][0], pts[j][1]]);
    rings.push(full);
    for (const p of full) pos.push(x, p[1], p[0]);
  }
  const N = rings[0].length;
  const idx = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const j2 = (j + 1) % N;
      const a = i * N + j, b = (i + 1) * N + j, c = (i + 1) * N + j2, d = i * N + j2;
      idx.push(a, b, c, a, c, d);
    }
  }
  const cap = (sliceIdx, dir) => {
    const ci = pos.length / 3;
    const x = slices[sliceIdx][0];
    let cy = 0, cz = 0;
    for (let j = 0; j < N; j++) { cy += pos[(sliceIdx * N + j) * 3 + 1]; cz += pos[(sliceIdx * N + j) * 3 + 2]; }
    pos.push(x, cy / N, cz / N);
    for (let j = 0; j < N; j++) {
      const j2 = (j + 1) % N;
      const a = sliceIdx * N + j, b = sliceIdx * N + j2;
      if (dir > 0) idx.push(ci, b, a); else idx.push(ci, a, b);
    }
  };
  cap(rings.length - 1, 1);
  cap(0, -1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(fixWinding(geo), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/* ---------------- greenhouse ---------------- */

const CABIN = [
  // x, beltY, beltHalfW, topY, roofHalfW, crown
  [1.00, 0.920, 0.790, 0.930, 0.785, 0.000],
  [0.74, 0.920, 0.790, 1.055, 0.735, 0.006],
  [0.46, 0.920, 0.792, 1.198, 0.665, 0.012],
  [0.20, 0.920, 0.794, 1.320, 0.618, 0.014],
  [-0.02, 0.920, 0.796, 1.368, 0.604, 0.014],
  [-0.48, 0.922, 0.796, 1.372, 0.602, 0.012],
  [-0.82, 0.924, 0.794, 1.348, 0.610, 0.010],
  [-1.12, 0.928, 0.790, 1.278, 0.634, 0.008],
  [-1.42, 0.938, 0.782, 1.150, 0.678, 0.004],
  [-1.70, 0.952, 0.768, 0.985, 0.735, 0.000],
];

function buildCabin(mats) {
  const SUB = 4;
  const slices = [];
  for (let i = 0; i < CABIN.length - 1; i++) {
    for (let k = 0; k < SUB; k++) slices.push(lerpStation(CABIN, i, k / SUB));
  }
  slices.push(CABIN[CABIN.length - 1].slice());

  const pos = [];
  const rings = [];
  for (const s of slices) {
    const [x, yb, wb, yt, wt, crown] = s;
    const half = [
      [0, yt + crown],
      [wt * 0.88, yt + crown * 0.6],
      [wt, yt - 0.014],
      [wb * 0.985, yb + (yt - yb) * 0.44],
    ];
    const full = [];
    for (let j = 0; j < half.length; j++) full.push(half[j]);
    for (let j = half.length - 1; j >= 1; j--) full.push([-half[j][0], half[j][1]]);
    rings.push({ x, full });
    for (const p of full) pos.push(x, p[1], p[0]);
  }
  const N = rings[0].full.length; // 7
  const idxGlass = [], idxPaint = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const xm = (rings[i].x + rings[i + 1].x) / 2;
    const roofZone = xm < 0.16 && xm > -0.92;
    for (let j = 0; j < N; j++) {
      const j2 = (j + 1) % N;
      const a = i * N + j, b = (i + 1) * N + j, c = (i + 1) * N + j2, d = i * N + j2;
      const tri = [a, b, c, a, c, d];
      // roof panel: quads touching the roof centre on both sides
      const roofQuad = (j === 0 || j === N - 1);
      if (roofZone && roofQuad) idxPaint.push(...tri);
      else idxGlass.push(...tri);
    }
  }
  const mk = (indices, mat, shadow) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(), 3));
    geo.setIndex(indices);
    const m = new THREE.Mesh(fixWinding(geo), mat);
    m.castShadow = shadow; m.receiveShadow = true;
    return m;
  };
  const g = new THREE.Group();
  g.add(mk(idxGlass, mats.glass, false));
  g.add(mk(idxPaint, mats.paint, true));
  return g;
}

/* ---------------- wheels ---------------- */

function buildWheel(mats, radius, width) {
  const g = new THREE.Group();
  const w = width / 2;
  const R = radius;
  const prof = [
    new THREE.Vector2(R * 0.68, -w * 0.78),
    new THREE.Vector2(R * 0.85, -w * 1.00),
    new THREE.Vector2(R * 0.965, -w * 0.97),
    new THREE.Vector2(R, -w * 0.82),
    new THREE.Vector2(R, w * 0.82),
    new THREE.Vector2(R * 0.965, w * 0.97),
    new THREE.Vector2(R * 0.85, w * 1.00),
    new THREE.Vector2(R * 0.68, w * 0.78),
  ];
  const tireGeo = new THREE.LatheGeometry(prof, 32);
  tireGeo.rotateX(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.rubber);
  tire.castShadow = true;
  g.add(tire);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.745, R * 0.745, width * 0.88, 24, 1, true), mats.rim);
  barrel.rotateX(Math.PI / 2);
  g.add(barrel);

  const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.745, R * 0.030, 6, 26), mats.rim);
  lip.position.z = w * 0.50;
  g.add(lip);

  // dark inner face so you never see through the wheel
  const face = new THREE.Mesh(new THREE.CircleGeometry(R * 0.745, 24), mats.black);
  face.position.z = -w * 0.20;
  g.add(face);

  for (let i = 0; i < 5; i++) {
    const base = (i / 5) * Math.PI * 2;
    for (const off of [-0.10, 0.10]) {
      const holder = new THREE.Group();
      const sp = new THREE.Mesh(new THREE.BoxGeometry(R * 0.095, R * 0.62, w * 0.22), mats.rim);
      sp.position.set(0, R * 0.42, w * 0.30);
      sp.castShadow = true;
      holder.add(sp);
      holder.rotation.z = base + off;
      g.add(holder);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.155, R * 0.155, w * 0.30, 14), mats.trim);
  hub.rotateX(Math.PI / 2); hub.position.z = w * 0.34;
  g.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.095, R * 0.095, w * 0.05, 14), mats.chrome);
  cap.rotateX(Math.PI / 2); cap.position.z = w * 0.48;
  g.add(cap);

  const d = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.60, R * 0.60, 0.026, 20), mats.disc);
  d.rotateX(Math.PI / 2); d.position.z = -w * 0.08;
  g.add(d);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(R * 0.18, R * 0.32, w * 0.22), mats.caliper);
  cal.position.set(0, R * 0.44, -w * 0.02);
  cal.rotation.z = 0.3;
  g.add(cal);

  return g;
}

/* ---------------- badge ---------------- */

function roundelTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#0b0d10'; x.beginPath(); x.arc(64, 64, 62, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#d7dbe0'; x.beginPath(); x.arc(64, 64, 55, 0, Math.PI * 2); x.fill();
  x.save();
  x.beginPath(); x.arc(64, 64, 44, 0, Math.PI * 2); x.clip();
  x.fillStyle = '#1c69d4'; x.fillRect(20, 20, 44, 44); x.fillRect(64, 64, 44, 44);
  x.fillStyle = '#f2f4f6'; x.fillRect(64, 20, 44, 44); x.fillRect(20, 64, 44, 44);
  x.restore();
  x.strokeStyle = '#0b0d10'; x.lineWidth = 3; x.beginPath(); x.arc(64, 64, 44, 0, Math.PI * 2); x.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* ---------------- car ---------------- */

export function buildCar(opts = {}) {
  const color = opts.color ?? 0x1b4f8f;
  const mats = makeMaterials(color);
  const car = new THREE.Group();
  const body = new THREE.Group();
  car.add(body);

  body.add(buildBodyShell(mats.paint));
  body.add(buildCabin(mats));

  // underbody
  const under = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.14, 1.54), mats.black);
  under.position.set(0, 0.12, 0);
  body.add(under);

  // wheel wells: block the view through the arches
  for (const wx of [AXLE_F, AXLE_R]) {
    for (const s of [-1, 1]) {
      const well = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.80, 0.36), mats.black);
      well.position.set(wx, WHEEL_R + 0.06, s * 0.60);
      body.add(well);
    }
  }


  // interior
  const cabinIn = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.34, 1.34), mats.interior);
  cabinIn.position.set(-0.42, 0.79, 0);
  body.add(cabinIn);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.18, 1.32), mats.interior);
  dash.position.set(0.40, 0.90, 0);
  body.add(dash);
  for (const s of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.40), mats.interior);
    seat.position.set(-0.50, 0.99, s * 0.34);
    body.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.40), mats.interior);
    back.position.set(-0.72, 1.08, s * 0.34);
    back.rotation.z = 0.14;
    body.add(back);
  }

  /* ---- front ---- */
  const FZ = 2.41;
  // black fascia behind the grille and intakes
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.40, 1.32), mats.black);
  fascia.position.set(FZ - 0.10, 0.50, 0);
  body.add(fascia);

  for (const s of [-1, 1]) {
    const frame = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.28, 0.34, 0.045), { depth: 0.045, bevelEnabled: true, bevelSize: 0.010, bevelThickness: 0.010, bevelSegments: 2, curveSegments: 6 }),
      mats.trim);
    frame.rotation.y = Math.PI / 2;
    frame.rotation.x = 0;
    frame.position.set(FZ - 0.045, 0.560, s * 0.165);
    body.add(frame);
    for (let i = 0; i < 5; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.29, 0.018), mats.black);
      slat.position.set(FZ - 0.012, 0.560, s * 0.165 + (i - 2) * 0.045);
      body.add(slat);
    }
    // headlight: slim dark band with twin rings
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.085, 0.42), mats.black);
    band.position.set(FZ - 0.10, 0.752, s * 0.585);
    band.rotation.y = s * 0.10;
    body.add(band);
    for (const o of [-0.085, 0.085]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.010, 6, 16), mats.head);
      ring.position.set(FZ - 0.045, 0.754, s * 0.585 + o);
      ring.rotation.y = Math.PI / 2;
      body.add(ring);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.030, 14), mats.head);
      inner.position.set(FZ - 0.052, 0.754, s * 0.585 + o);
      inner.rotation.y = Math.PI / 2;
      body.add(inner);
    }
  }
  // splitter
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.030, 1.50), mats.black);
  splitter.position.set(FZ - 0.16, 0.185, 0);
  body.add(splitter);
  // side intakes
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.28), mats.black);
    side.position.set(FZ - 0.12, 0.32, s * 0.60);
    side.rotation.y = s * 0.12;
    body.add(side);
  }

  /* ---- rear ---- */
  for (const s of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.40), mats.tail);
    tl.position.set(-2.415, 0.845, s * 0.565);
    tl.rotation.y = s * -0.06;
    body.add(tl);
    const tls = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.030, 0.34), mats.tail);
    tls.position.set(-2.412, 0.795, s * 0.575);
    body.add(tls);
  }
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 1.42), mats.black);
  diffuser.position.set(-2.33, 0.235, 0);
  body.add(diffuser);
  for (let i = -1; i <= 1; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.028), mats.black);
    fin.position.set(-2.34, 0.23, i * 0.30);
    body.add(fin);
  }
  for (const s of [-1, 1]) {
    for (const o of [0.06, 0.17]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.10, 10), mats.chrome);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-2.40, 0.300, s * (0.30 + o));
      body.add(pipe);
    }
  }
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 1.28), mats.paint);
  lip.position.set(-2.235, 0.985, 0);
  lip.rotation.z = -0.10;
  body.add(lip);

  /* ---- sides ---- */
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.030, 0.09), mats.black);
    stalk.position.set(0.80, 0.945, s * 0.885);
    body.add(stalk);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.075, 0.10), mats.paint);
    housing.position.set(0.78, 0.965, s * 0.950);
    body.add(housing);
    const mg = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.062, 0.082), mats.chrome);
    mg.position.set(0.712, 0.965, s * 0.950);
    body.add(mg);

    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.018), mats.black);
    vent.position.set(1.00, 0.760, s * 0.900);
    vent.rotation.y = s * 0.05;
    body.add(vent);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.10, 0.030, 0.028), mats.black);
    blade.position.set(-0.05, 0.150, s * 0.845);
    body.add(blade);

    for (const dx of [0.42, -0.52]) {
      const shut = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.50, 0.010), mats.black);
      shut.position.set(dx, 0.585, s * 0.900);
      body.add(shut);
    }
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.014), mats.chrome);
    handle.position.set(-0.18, 0.845, s * 0.900);
    body.add(handle);
  }

  // badges
  const tex = roundelTexture();
  const badgeMat = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.4, roughness: 0.35 });
  const b1 = new THREE.Mesh(new THREE.CircleGeometry(0.048, 20), badgeMat);
  b1.position.set(1.95, 0.868, 0);
  b1.rotation.x = -Math.PI / 2;
  b1.rotation.z = Math.PI;
  body.add(b1);
  const b2 = new THREE.Mesh(new THREE.CircleGeometry(0.044, 20), badgeMat);
  b2.position.set(-2.418, 0.880, 0);
  b2.rotation.y = -Math.PI / 2;
  body.add(b2);

  /* ---- wheels ---- */
  const wheels = [];
  const halfTrackF = 0.790, halfTrackR = 0.795;
  const defs = [
    { x: AXLE_F, z: halfTrackF, front: true, side: 1 },
    { x: AXLE_F, z: -halfTrackF, front: true, side: -1 },
    { x: AXLE_R, z: halfTrackR, front: false, side: 1 },
    { x: AXLE_R, z: -halfTrackR, front: false, side: -1 },
  ];
  for (const d of defs) {
    const pivot = new THREE.Group();
    pivot.position.set(d.x, WHEEL_R, d.z);
    const spinner = buildWheel(mats, WHEEL_R, d.front ? 0.265 : 0.290);
    if (d.side < 0) spinner.rotation.y = Math.PI;
    pivot.add(spinner);
    car.add(pivot);
    wheels.push({ pivot, spinner, front: d.front, side: d.side, x: d.x, z: d.z });
  }

  return { group: car, body, wheels, mats };
}
