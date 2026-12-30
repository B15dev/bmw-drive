import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ---------- procedural textures ---------- */
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function asphaltTex() {
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#2b2d31'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 30 + Math.random() * 46;
      x.fillStyle = `rgba(${v},${v + 2},${v + 4},${0.25 + Math.random() * 0.4})`;
      x.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
  }, [6, 6]);
}

function groundTex() {
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#4b4b40'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const g = 40 + Math.random() * 55;
      x.fillStyle = `rgba(${g + 6},${g + 4},${g - 8},${0.25 + Math.random() * 0.35})`;
      const r = 3 + Math.random() * 10;
      x.beginPath(); x.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2); x.fill();
    }
  }, [60, 60]);
}

function concreteTex() {
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#8d8a83'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) {
      const v = 118 + Math.random() * 52;
      x.fillStyle = `rgba(${v},${v - 2},${v - 6},${0.12 + Math.random() * 0.22})`;
      x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
  }, [8, 8]);
}

function facadeTex(tint) {
  return canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = tint; x.fillRect(0, 0, w, h);
    const cols = 4, rows = 4;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const wx = 8 + i * (w / cols), wy = 8 + j * (h / rows);
        const lit = Math.random();
        x.fillStyle = lit > 0.72 ? '#c9d6e2' : '#2b333c';
        x.fillRect(wx, wy, w / cols - 16, h / rows - 16);
        x.fillStyle = 'rgba(255,255,255,0.06)';
        x.fillRect(wx, wy, w / cols - 16, 3);
      }
    }
  });
}

/* ---------- map ---------- */
export const MAP = {
  half: 460,
  roadW: 16,
  xs: [-330, -165, 0, 165, 330],
  zs: [-330, -165, 0, 165, 330],
  coastZ: 430,
};

export function buildWorld(renderer, scene) {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const tmp = [];

  /* sky */
  const skyGeo = new THREE.SphereGeometry(1600, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f5c8c) },
      mid: { value: new THREE.Color(0xc2d5e4) },
      bot: { value: new THREE.Color(0xb7bcb4) },
      sunDir: { value: new THREE.Vector3(0.55, 0.62, 0.56).normalize() },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP; uniform vec3 top, mid, bot; uniform vec3 sunDir;
      void main(){
        float h = vP.y;
        vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.80)) : mix(mid, bot, pow(-h, 0.45));
        float d = max(dot(normalize(vP), sunDir), 0.0);
        c += vec3(1.0, 0.93, 0.80) * pow(d, 220.0) * 1.6;
        c += vec3(1.0, 0.90, 0.74) * pow(d, 8.0) * 0.16;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  /* environment map for paint reflections */
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), skyMat.clone());
  envScene.add(envSky);
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff2dd }));
  sunBall.position.set(24, 26, 24);
  envScene.add(sunBall);
  const envGround = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x55524a }));
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -2;
  envScene.add(envGround);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.72;
  scene.fog = new THREE.Fog(0xb4c9da, 70, 520);

  /* lights */
  const hemi = new THREE.HemisphereLight(0xbdd4ec, 0x3b3a33, 0.40);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xffeccb, 3.0);
  sun.position.set(120, 150, 90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  group.add(sun);
  group.add(sun.target);

  /* ground: one plane, but with large-scale colour variation so it is not a single flat carpet */
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex(), roughness: 0.96, metalness: 0.0, vertexColors: true });
  const groundGeo = new THREE.PlaneGeometry(3000, 3000, 96, 96);
  const patchNoise = (x, z) =>
    0.5 + 0.30 * Math.sin(x * 0.0026) * Math.cos(z * 0.0023)
      + 0.20 * Math.sin(x * 0.0068 + 1.7) * Math.sin(z * 0.0059 + 0.4)
      + 0.07 * Math.sin(x * 0.031 + 0.9) * Math.cos(z * 0.027);
  const gPos = groundGeo.attributes.position;
  const gCol = new Float32Array(gPos.count * 3);
  const dryGrass = new THREE.Color(0.62, 0.61, 0.45);
  const sandCol = new THREE.Color(0.73, 0.69, 0.56);
  const dirtCol = new THREE.Color(0.40, 0.40, 0.37);
  const paveCol = new THREE.Color(0.76, 0.75, 0.72);
  const tmpCol = new THREE.Color();
  for (let i = 0; i < gPos.count; i++) {
    const gx = gPos.getX(i), gz = -gPos.getY(i);
    const n = Math.max(0, Math.min(1, patchNoise(gx, gz)));
    if (n < 0.45) tmpCol.copy(dirtCol).lerp(dryGrass, n / 0.45);
    else tmpCol.copy(dryGrass).lerp(sandCol, (n - 0.45) / 0.55);
    // grass and dirt for open ground; the streets get real pavement geometry below
    let rd = Infinity;
    for (const xr of MAP.xs) rd = Math.min(rd, Math.abs(gx - xr));
    for (const zr of MAP.zs) rd = Math.min(rd, Math.abs(gz - zr));
    if (rd < 70) tmpCol.lerp(paveCol, Math.max(0, (70 - rd) / 70) * 0.45);
    gCol[i * 3] = tmpCol.r; gCol[i * 3 + 1] = tmpCol.g; gCol[i * 3 + 2] = tmpCol.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  /* sea */
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 1200),
    new THREE.MeshStandardMaterial({ color: 0x1d4a63, roughness: 0.12, metalness: 0.45 })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.35, MAP.coastZ + 620);
  group.add(sea);
  const beach = new THREE.Mesh(new THREE.PlaneGeometry(3000, 60), new THREE.MeshStandardMaterial({ color: 0xa89a7c, roughness: 1 }));
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(0, -0.1, MAP.coastZ + 22);
  group.add(beach);

  /* roads */
  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTex(), roughness: 0.82, metalness: 0.02 });
  const roadRects = [];
  const addRoad = (axis, at, len) => {
    const w = MAP.roadW;
    const g = new THREE.PlaneGeometry(axis === 'x' ? len : w, axis === 'x' ? w : len);
    const m = new THREE.Mesh(g, roadMat);
    m.rotation.x = -Math.PI / 2;
    if (axis === 'x') m.position.set(0, 0.01, at); else m.position.set(at, 0.01, 0);
    m.receiveShadow = true;
    group.add(m);
    roadRects.push(axis === 'x'
      ? { axis, at, min: -len / 2, max: len / 2, hw: w / 2 }
      : { axis, at, min: -len / 2, max: len / 2, hw: w / 2 });
  };
  for (const z of MAP.zs) addRoad('x', z, MAP.half * 2);
  for (const x of MAP.xs) addRoad('z', x, MAP.half * 2);

  /* pavement beside every road: a real surface, so the strip is not a field in the street */
  const PAVE_W = 22;
  const paveMat = new THREE.MeshStandardMaterial({ map: concreteTex(), color: 0xd6d2c8, roughness: 0.95 });
  const paveGeos = [];
  for (const z of MAP.zs) {
    const g1 = new THREE.PlaneGeometry(MAP.half * 2, PAVE_W);
    g1.rotateX(-Math.PI / 2);
    g1.translate(0, 0.03, z + MAP.roadW / 2 + PAVE_W / 2);
    const g2 = g1.clone();
    g2.translate(0, 0, -(MAP.roadW + PAVE_W));
    paveGeos.push(g1, g2);
  }
  for (const x of MAP.xs) {
    const g1 = new THREE.PlaneGeometry(PAVE_W, MAP.half * 2);
    g1.rotateX(-Math.PI / 2);
    g1.translate(x + MAP.roadW / 2 + PAVE_W / 2, 0.03, 0);
    const g2 = g1.clone();
    g2.translate(-(MAP.roadW + PAVE_W), 0, 0);
    paveGeos.push(g1, g2);
  }
  const pave = new THREE.Mesh(mergeGeometries(paveGeos), paveMat);
  pave.receiveShadow = true;
  group.add(pave);

  /* markings */
  const markMat = new THREE.MeshStandardMaterial({ color: 0xd8d8cf, roughness: 0.75, emissive: 0x1a1a18, emissiveIntensity: 0.2 });
  const dashGeo = new THREE.PlaneGeometry(3.2, 0.16);
  const dashes = [];
  for (const z of MAP.zs) {
    for (let x = -MAP.half + 4; x < MAP.half; x += 9) dashes.push({ x, z, rot: 0 });
  }
  for (const x of MAP.xs) {
    for (let z = -MAP.half + 4; z < MAP.half; z += 9) dashes.push({ x, z, rot: Math.PI / 2 });
  }
  const dashMesh = new THREE.InstancedMesh(dashGeo, markMat, dashes.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  dashes.forEach((d, i) => {
    q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, d.rot));
    m4.compose(new THREE.Vector3(d.x, 0.022, d.z), q, new THREE.Vector3(1, 1, 1));
    dashMesh.setMatrixAt(i, m4);
  });
  dashMesh.instanceMatrix.needsUpdate = true;
  group.add(dashMesh);

  /* curbs */
  const curbGeo = new THREE.BoxGeometry(4, 0.26, 0.6);
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xb6b3aa, roughness: 0.88 });
  const curbs = [];
  for (const z of MAP.zs) for (let x = -MAP.half + 2; x < MAP.half; x += 4) { curbs.push([x, z + MAP.roadW / 2 + 0.25, 0]); curbs.push([x, z - MAP.roadW / 2 - 0.25, 0]); }
  for (const x of MAP.xs) for (let z = -MAP.half + 2; z < MAP.half; z += 4) { curbs.push([x + MAP.roadW / 2 + 0.25, z, Math.PI / 2]); curbs.push([x - MAP.roadW / 2 - 0.25, z, Math.PI / 2]); }
  const curbMesh = new THREE.InstancedMesh(curbGeo, curbMat, curbs.length);
  curbs.forEach((c, i) => {
    q.setFromEuler(new THREE.Euler(0, c[2], 0));
    m4.compose(new THREE.Vector3(c[0], 0.13, c[1]), q, new THREE.Vector3(1, 1, 1));
    curbMesh.setMatrixAt(i, m4);
  });
  curbMesh.instanceMatrix.needsUpdate = true;
  group.add(curbMesh);

  /* buildings */
  const facades = [facadeTex('#5d5a54'), facadeTex('#6a6157'), facadeTex('#4f565c'), facadeTex('#736a60')];
  const blockXs = [-495, -247, -82, 82, 247, 495];
  const blocks = [];
  for (let i = 0; i < MAP.xs.length - 1; i++) {
    for (let j = 0; j < MAP.zs.length - 1; j++) {
      const x0 = MAP.xs[i] + MAP.roadW / 2 + 12, x1 = MAP.xs[i + 1] - MAP.roadW / 2 - 12;
      const z0 = MAP.zs[j] + MAP.roadW / 2 + 12, z1 = MAP.zs[j + 1] - MAP.roadW / 2 - 12;
      blocks.push([x0, x1, z0, z1]);
    }
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  // sidewalk slabs: cheap, and they give the blocks an edge instead of floating boxes
  const walkMat = new THREE.MeshStandardMaterial({ map: concreteTex(), color: 0xbdb8ae, roughness: 0.97 });
  for (const [x0, x1, z0, z1] of blocks) {
    const w = (x1 - x0) + 5, d = (z1 - z0) + 5;
    const walk = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), walkMat);
    walk.position.set((x0 + x1) / 2, 0.06, (z0 + z1) / 2);
    walk.receiveShadow = true;
    group.add(walk);
  }
  const LANDMARK_SPOTS = [[124, 250], [248, 250]];   // kept clear so the landmarks stand alone
  for (const [x0, x1, z0, z1] of blocks) {
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const w = rnd(18, Math.min(46, x1 - x0 - 6));
      const d = rnd(18, Math.min(46, z1 - z0 - 6));
      const cx = rnd(x0 + w / 2, x1 - w / 2);
      const cz = rnd(z0 + d / 2, z1 - d / 2);
      if (LANDMARK_SPOTS.some(([lx, lz]) => Math.hypot(cx - lx, cz - lz) < 34)) continue;
      const h = rnd(10, 46);
      const baseTex = facades[Math.floor(Math.random() * facades.length)];
      const tex = baseTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(Math.max(1, Math.round(w / 7)), Math.max(1, Math.round(h / 7)));
      const tint = new THREE.Color().setHSL(0.06 + Math.random() * 0.09, 0.05 + Math.random() * 0.12, 0.50 + Math.random() * 0.24);
      const mat = new THREE.MeshStandardMaterial({ map: tex, color: tint, roughness: 0.82, metalness: 0.0 });
      const body = new THREE.BoxGeometry(w, h, d);
      const cap = new THREE.BoxGeometry(w + 1.2, 1.0, d + 1.2);
      cap.translate(0, h / 2 + 0.5, 0);
      const merged = mergeGeometries([body, cap]);
      const b = new THREE.Mesh(merged, mat);
      b.position.set(cx, h / 2, cz);
      b.castShadow = true; b.receiveShadow = true;
      group.add(b);
      colliders.push({ x: cx, z: cz, hw: w / 2 + 0.4, hd: d / 2 + 0.4 });
    }
  }

  /* landmarks: two buildings with a different footprint, so the skyline is not all boxes */
  const bandTex = (base, glow) => canvasTex(64, 64, (x, w2, h2) => {
    x.fillStyle = base; x.fillRect(0, 0, w2, h2);
    x.fillStyle = glow;
    for (let i = 0; i < 4; i++) x.fillRect(0, i * 16 + 10, w2, 5);
  });
  const towerTex = bandTex('#3f5464', '#8fa9bb');
  towerTex.repeat.set(6, 22);
  const towerMat = new THREE.MeshStandardMaterial({ map: towerTex, color: 0xdfe8ee, roughness: 0.24, metalness: 0.55 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xd8dee3, roughness: 0.35, metalness: 0.8, emissive: 0x243038, emissiveIntensity: 0.6 });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x8b939a, roughness: 0.4, metalness: 0.9 });

  function roundTower(cx, cz, radius, height) {
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(radius * 2.1, radius * 2.1, 0.22, 32), walkMat);
    plaza.position.set(cx, 0.12, cz);
    plaza.receiveShadow = true;
    group.add(plaza);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius, height, 28, 1), towerMat);
    body.position.set(cx, height / 2, cz);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.88, 10, 28), crownMat);
    crown.position.set(cx, height + 5, cz);
    crown.castShadow = true;
    group.add(crown);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 26, 8), mastMat);
    mast.position.set(cx, height + 23, cz);
    group.add(mast);
    colliders.push({ x: cx, z: cz, hw: radius + 0.6, hd: radius + 0.6 });
  }

  function steppedTower(cx, cz, r, h) {
    const seg = 6;
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5a534a, roughness: 0.92, metalness: 0.08 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x6d655a, roughness: 0.8, metalness: 0.2 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b4, roughness: 0.5, metalness: 0.3, emissive: 0x2a2620, emissiveIntensity: 0.5 });
    // real setbacks: each tier steps in and stops, so the silhouette reads from the street
    const tiers = [[1.00, 0.30], [0.74, 0.24], [0.52, 0.22], [0.34, 0.14], [0.20, 0.10]];
    let y = 0;
    const ribGeos = [];
    tiers.forEach(([k, frac], i) => {
      const hh = h * frac;
      const rr = r * k;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr * 1.02, hh, seg), stoneMat);
      m.position.set(cx, y + hh / 2, cz);
      m.rotation.y = Math.PI / 6;
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
      // a light band at each setback, so the tiers separate at distance
      if (i > 0) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(rr * 1.06, rr * 1.06, 0.9, seg), bandMat);
        band.position.set(cx, y + 0.45, cz);
        band.rotation.y = Math.PI / 6;
        group.add(band);
      }
      // vertical ribs catch the sun and give the face some structure
      const ribs = 6;
      for (let k2 = 0; k2 < ribs; k2++) {
        const a = (k2 / ribs) * Math.PI * 2 + Math.PI / 6;
        const rg = new THREE.BoxGeometry(0.7, hh * 0.94, 0.5);
        rg.translate(cx + Math.cos(a) * rr * 0.98, y + hh / 2, cz + Math.sin(a) * rr * 0.98);
        rg.rotateY(0);
        ribGeos.push(rg);
      }
      y += hh;
    });
    const ribs = new THREE.Mesh(mergeGeometries(ribGeos), ribMat);
    ribs.castShadow = true;
    group.add(ribs);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.10, r * 0.20, 9, seg), bandMat);
    cap.position.set(cx, y + 4.5, cz);
    cap.castShadow = true;
    group.add(cap);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 16, 6), mastMat);
    mast.position.set(cx, y + 17, cz);
    group.add(mast);
    colliders.push({ x: cx, z: cz, hw: r + 0.6, hd: r + 0.6 });
  }

  roundTower(124, 250, 15, 118);
  steppedTower(248, 250, 22, 96);

  /* palms: curved drooping fronds on a tapered, slightly leaning trunk */
  function frondGeometry(len, wid, droop) {
    const segs = 8;
    const g = new THREE.PlaneGeometry(len, wid, segs, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const u = (x + len / 2) / len;
      pos.setX(i, x + len / 2);                                   // base at 0, tip at len
      pos.setY(i, pos.getY(i) * (1 - 0.88 * u));                  // taper to a point
      pos.setZ(i, -droop * len * u * u);                          // droop
    }
    g.computeVertexNormals();
    return g;
  }
  const frondGeos = [];
  const FRONDS = 9;
  for (let i = 0; i < FRONDS; i++) {
    const f = frondGeometry(3.4 + (i % 3) * 0.7, 0.95, 0.42 + (i % 2) * 0.12);
    f.rotateX(-0.62 + (i % 3) * 0.16);                            // lift the base, then droop
    f.rotateY((i / FRONDS) * Math.PI * 2);
    f.translate(0, 6.6, 0);
    frondGeos.push(f);
  }
  const trunkProfile = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const r = 0.30 - 0.16 * t + 0.05 * Math.sin(t * Math.PI * 3);  // ringed taper
    trunkProfile.push(new THREE.Vector2(r, t * 7.0));
  }
  const trunkGeo = new THREE.LatheGeometry(trunkProfile, 8);
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6a5b46, roughness: 0.95 });
  const palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x2f4f2b, roughness: 0.88, side: THREE.DoubleSide });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, palmTrunkMat, 64);
  const leafMesh = new THREE.InstancedMesh(mergeGeometries(frondGeos), palmLeafMat, 64);
  let pi = 0;
  for (let x = -MAP.half + 10; x < MAP.half && pi < 64; x += 26) {
    for (const z of [MAP.coastZ - 26, MAP.coastZ - 46]) {
      if (pi >= 64) break;
      const s = 0.85 + Math.random() * 0.35;
      q.setFromEuler(new THREE.Euler(0.04 + Math.random() * 0.07, Math.random() * Math.PI, 0.03 + Math.random() * 0.06));
      m4.compose(new THREE.Vector3(x + Math.random() * 6, 0, z + Math.random() * 6), q, new THREE.Vector3(s, s, s));
      trunkMesh.setMatrixAt(pi, m4);
      leafMesh.setMatrixAt(pi, m4);
      pi++;
    }
  }
  trunkMesh.count = pi; leafMesh.count = pi;
  trunkMesh.instanceMatrix.needsUpdate = true;
  leafMesh.instanceMatrix.needsUpdate = true;
  trunkMesh.castShadow = true; leafMesh.castShadow = true;
  group.add(trunkMesh); group.add(leafMesh);

  /* streetlights */
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.10, 0.14, 8, 6).translate(0, 4, 0),
    new THREE.BoxGeometry(1.6, 0.14, 0.14).translate(0.8, 8, 0),
    new THREE.BoxGeometry(0.5, 0.12, 0.24).translate(1.5, 7.95, 0),
  ]);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4c4f52, roughness: 0.6, metalness: 0.7 });
  const lightCount = 90;
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lightCount);
  let li = 0;
  for (const z of MAP.zs) {
    for (let x = -MAP.half + 20; x < MAP.half && li < lightCount; x += 44) {
      q.setFromEuler(new THREE.Euler(0, 0, 0));
      m4.compose(new THREE.Vector3(x, 0, z + MAP.roadW / 2 + 2), q, new THREE.Vector3(1, 1, 1));
      poles.setMatrixAt(li++, m4);
    }
  }
  poles.count = li;
  poles.instanceMatrix.needsUpdate = true;
  poles.castShadow = true;
  group.add(poles);

  /* guardrail along the coast road */
  const railGeo = mergeGeometries([
    new THREE.BoxGeometry(4, 0.30, 0.10).translate(0, 0.75, 0),
    new THREE.BoxGeometry(0.10, 0.75, 0.10).translate(-1.6, 0.38, 0),
    new THREE.BoxGeometry(0.10, 0.75, 0.10).translate(1.6, 0.38, 0),
  ]);
  const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.85 });
  const railCount = 240;
  const rails = new THREE.InstancedMesh(railGeo, railMat, railCount);
  let ri = 0;
  for (let x = -MAP.half; x < MAP.half && ri < railCount; x += 4) {
    q.setFromEuler(new THREE.Euler(0, 0, 0));
    m4.compose(new THREE.Vector3(x, 0, MAP.coastZ - 10), q, new THREE.Vector3(1, 1, 1));
    rails.setMatrixAt(ri++, m4);
  }
  rails.count = ri;
  rails.instanceMatrix.needsUpdate = true;
  group.add(rails);

  /* ---- queries ---- */
  function onRoad(x, z) {
    for (const r of roadRects) {
      if (r.axis === 'x') {
        if (Math.abs(z - r.at) < r.hw && x > r.min && x < r.max) return true;
      } else {
        if (Math.abs(x - r.at) < r.hw && z > r.min && z < r.max) return true;
      }
    }
    return false;
  }

  function update(dt, focus) {
    sky.position.copy(focus);
    sun.target.position.copy(focus);
    sun.position.set(focus.x + 120, 150, focus.z + 90);
  }

  return { group, colliders, onRoad, update, sun, map: MAP };
}
