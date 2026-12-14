// TownModel -> Three.js scene graph. Low-poly, flat-shaded, vertex-coloured, few draw calls.
// Model point [x, y] (y north) maps to three.js (x, height, -y).

import * as THREE from 'three';
import { centroid, area, ccw, sub, norm, len } from './geom.js';
import { makeRng } from './rng.js';
import { buildCardTrees } from './sprites.js';

export const PALETTE = {
  roofs: ['#d9663f', '#2a9d8f', '#5c7cba', '#9c5c8f', '#e9a03b', '#5f9e4f', '#e37a6f', '#6f63c9', '#3f8fb0', '#c0634f'],
  walls: ['#f3e6cc', '#efdcbc', '#f6ecd9', '#e8d6b8'],
  outside: '#b9a27e',
  keep: '#8a8f9c',
  temple: '#f08a24',
};

const THEMES = {
  day: {
    sky: '#bfe3f5', fog: '#d9eef3', hemiSky: '#ffffff', hemiGround: '#6aa86f', hemi: 1.6, sun: '#fff3dc', sunI: 2.4,
    ground: '#6cc287', field: '#c9d98a', green: '#55b06f', square: '#e9e2cf', road: '#efe6cf', water: '#4fb0c6', pier: '#a07850',
    roadGlow: false, lanterns: false, exposure: 1.0,
  },
  night: {
    sky: '#0c1630', fog: '#0f1c33', hemiSky: '#7f95d8', hemiGround: '#1d3a40', hemi: 1.25, sun: '#a9bcff', sunI: 0.7,
    ground: '#1f4a3a', field: '#34503a', green: '#245c40', square: '#4a4f5c', road: '#3a4a52', water: '#123b52', pier: '#4a3a2c',
    roadGlow: true, lanterns: true, exposure: 1.1,
  },
};

const LAYER = { ground: 0, field: 0.12, water: 0.24, green: 0.3, square: 0.36, river: 0.42, road: 0.5, pier: 0.9 };
const v3 = (p, h = 0) => new THREE.Vector3(p[0], h, -p[1]);

export async function buildTown(model, opts = {}) {
  const rng = makeRng(`render:${model.seed}:${model.name}`);
  const root = new THREE.Group();
  root.name = model.name;
  const R = model.radius;
  const mats = {};

  // Ground.
  mats.ground = new THREE.MeshStandardMaterial({ roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(R * 8, 64).rotateX(-Math.PI / 2), mats.ground);
  ground.receiveShadow = true;
  root.add(ground);

  // Flat areas.
  const flat = (polys, key, h) => {
    if (!polys.length) return;
    mats[key] = new THREE.MeshStandardMaterial({ roughness: 1 });
    const geos = polys.filter(p => p.length >= 3).map(p => new THREE.ShapeGeometry(new THREE.Shape(ccw(p).map(q => new THREE.Vector2(q[0], q[1])))));
    const mesh = new THREE.Mesh(merge(geos).rotateX(-Math.PI / 2), mats[key]);
    mesh.position.y = h; mesh.receiveShadow = true;
    root.add(mesh);
  };
  flat(model.fields, 'field', LAYER.field);
  flat(model.water, 'water', LAYER.water);
  flat(model.greens, 'green', LAYER.green);
  flat(model.squares, 'square', LAYER.square);

  // Rivers and roads as ribbons.
  if (model.rivers.length) {
    mats.water ||= new THREE.MeshStandardMaterial({ roughness: 1 });
    root.add(ribbonMesh(model.rivers, LAYER.river, mats.water));
  }
  mats.road = new THREE.MeshStandardMaterial({ roughness: 1 });
  const roads = ribbonMesh(model.roads, LAYER.road, mats.road);
  roads.receiveShadow = true;
  root.add(roads);

  // Night: glowing centre lines on main roads, like a park map at night.
  const glowPts = [];
  for (const r of model.roads) if (r.kind === 'road') for (let i = 0; i + 1 < r.points.length; i++) glowPts.push(v3(r.points[i], LAYER.road + 0.1), v3(r.points[i + 1], LAYER.road + 0.1));
  const glow = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(glowPts), new THREE.LineBasicMaterial({ color: '#58e6d9', toneMapped: false }));
  root.add(glow);

  // Piers.
  if (model.piers.length) {
    mats.pier = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
    const geos = model.piers.map(p => prismGeometry(p, 0.8, 0));
    const piers = new THREE.Mesh(merge(geos), mats.pier);
    piers.position.y = LAYER.water; piers.castShadow = true;
    root.add(piers);
  }

  // Buildings: one merged, vertex-coloured mesh.
  const roofFor = d => new THREE.Color(d < 0 ? (d === -1 ? PALETTE.keep : PALETTE.outside) : PALETTE.roofs[d % PALETTE.roofs.length]);
  const b = new BufferBuilder();
  const extras = [];
  for (const bld of model.buildings) {
    const poly = ccw(bld.poly);
    if (poly.length < 3) continue;
    const a = Math.abs(area(poly));
    const wall = new THREE.Color(PALETTE.walls[Math.floor(rng() * PALETTE.walls.length)]);
    let roof = roofFor(bld.district).offsetHSL(0, rng.range(-0.05, 0.05), rng.range(-0.06, 0.06));
    let roofH = Math.min(6, Math.sqrt(a) * 0.38);
    if (bld.kind === 'temple' || bld.kind === 'landmark') { wall.set('#f6ecd9'); roof = new THREE.Color(PALETTE.temple); roofH = bld.height * 0.7; }
    if (bld.kind === 'keep') { wall.set(PALETTE.keep); roof = new THREE.Color('#5c6270'); roofH = 1.5; extras.push({ c: centroid(poly), h: bld.height }); }
    b.prism(poly, bld.height, roofH, wall, roof);
  }
  const buildingsMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
  mats.buildings = buildingsMat;
  const buildings = new THREE.Mesh(b.geometry(), buildingsMat);
  buildings.castShadow = true; buildings.receiveShadow = true;
  root.add(buildings);
  for (const k of extras) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.5, k.h * 1.5, 8), new THREE.MeshStandardMaterial({ color: PALETTE.keep, flatShading: true }));
    t.position.copy(v3(k.c, k.h * 0.75)); t.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(5.5, 7, 8), new THREE.MeshStandardMaterial({ color: PALETTE.roofs[2], flatShading: true }));
    cap.position.copy(v3(k.c, k.h * 1.5 + 3.5)); cap.castShadow = true;
    root.add(t, cap);
  }

  // Walls: instanced boxes along segments, cylinders for towers, bigger boxes for gates.
  const wallMat = new THREE.MeshStandardMaterial({ color: '#d8cdb8', flatShading: true, roughness: 0.9 });
  const segs = [];
  for (const w of model.walls) {
    const n = w.points.length, last = w.closed ? n : n - 1;
    for (let i = 0; i < last; i++) segs.push({ a: w.points[i], b: w.points[(i + 1) % n], t: w.thickness });
  }
  if (segs.length) {
    const wallH = 9;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, segs.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    segs.forEach((s, i) => {
      const d = sub(s.b, s.a);
      q.setFromAxisAngle(up, Math.atan2(d[1], d[0]));
      m4.compose(v3([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], wallH / 2), q, new THREE.Vector3(len(d), wallH, s.t));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true; im.receiveShadow = true;
    root.add(im);
    const towers = model.walls.flatMap(w => w.towers.filter(t => !w.gates.some(g => g[0] === t[0] && g[1] === t[1])).map(t => ({ t, r: w.thickness * 0.95 })));
    if (towers.length) {
      const ti = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.1, 1, 8), wallMat, towers.length);
      towers.forEach(({ t, r }, i) => { m4.compose(v3(t, 7), new THREE.Quaternion(), new THREE.Vector3(r, 14, r)); ti.setMatrixAt(i, m4); });
      ti.castShadow = true;
      const caps = new THREE.InstancedMesh(new THREE.ConeGeometry(1.3, 1, 8), new THREE.MeshStandardMaterial({ color: PALETTE.roofs[0], flatShading: true }), towers.length);
      towers.forEach(({ t, r }, i) => { m4.compose(v3(t, 14 + r * 0.6), new THREE.Quaternion(), new THREE.Vector3(r, r * 1.2, r)); caps.setMatrixAt(i, m4); });
      caps.castShadow = true;
      root.add(ti, caps);
    }
    const gates = model.walls.flatMap(w => w.gates.map(g => ({ g, t: w.thickness })));
    if (gates.length) {
      const gi = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, gates.length * 2);
      gates.forEach(({ g, t }, i) => {
        const dir = norm(g), side = [-dir[1], dir[0]];
        for (const s of [-1, 1]) {
          m4.compose(v3([g[0] + side[0] * s * 6, g[1] + side[1] * s * 6], 8), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(side[1], side[0])), new THREE.Vector3(t * 1.4, 16, t * 1.8));
          gi.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), m4);
        }
      });
      gi.castShadow = true;
      root.add(gi);
    }
  }

  // Trees: pixel-art cards that turn about Y to face the camera.
  const trees = await buildCardTrees(model.trees, opts.treeMix || { broadleaf: 1 }, rng);
  root.add(trees.group);

  // Night windows: small warm panes on some walls, merged, shown only at night.
  const panes = [];
  for (const bld of model.buildings) {
    if (bld.kind === 'keep' || rng() < 0.2) continue;
    const poly = ccw(bld.poly);
    const i = Math.floor(rng() * poly.length), a = poly[i], c = poly[(i + 1) % poly.length];
    const d = sub(c, a), L = len(d);
    if (L < 3) continue;
    const dir = norm(d), out = [dir[1] * 0.15, -dir[0] * 0.15];
    const mid = [a[0] + d[0] * rng.range(0.3, 0.7) + out[0], a[1] + d[1] * rng.range(0.3, 0.7) + out[1]];
    const y = Math.min(bld.height - 1.2, rng.range(2, 4));
    const e = [dir[0] * 1.0, dir[1] * 1.0];
    const p1 = v3([mid[0] - e[0], mid[1] - e[1]], y), p2 = v3([mid[0] + e[0], mid[1] + e[1]], y);
    const p3 = v3([mid[0] + e[0], mid[1] + e[1]], y + 2.0), p4 = v3([mid[0] - e[0], mid[1] - e[1]], y + 2.0);
    panes.push(p1, p2, p3, p1, p3, p4);
  }
  const windows = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(panes), new THREE.MeshBasicMaterial({ color: '#ffc861', side: THREE.DoubleSide, toneMapped: false }));
  root.add(windows);

  // Night lanterns: warm dots by main roads and at points of interest.
  const lanternSpots = [];
  for (const r of model.roads) if (r.kind === 'road') for (let i = 0; i + 1 < r.points.length; i++) {
    const a = r.points[i], c = r.points[i + 1], d = len(sub(c, a)), n = Math.floor(d / 22), dir = norm(sub(c, a)), side = [-dir[1], dir[0]];
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1), s = k % 2 ? 1 : -1;
      lanternSpots.push([a[0] + (c[0] - a[0]) * t + side[0] * s * (r.width / 2 + 1), a[1] + (c[1] - a[1]) * t + side[1] * s * (r.width / 2 + 1)]);
    }
  }
  const lanterns = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffd27a', toneMapped: false }), Math.max(1, lanternSpots.length));
  lanternSpots.forEach((p, i) => lanterns.setMatrixAt(i, new THREE.Matrix4().setPosition(v3(p, 4))));
  lanterns.count = lanternSpots.length;
  root.add(lanterns);

  function setTheme(name) {
    const t = THEMES[name] || THEMES.day;
    mats.ground.color.set(t.ground);
    mats.field?.color.set(t.field);
    mats.green?.color.set(t.green);
    mats.square?.color.set(t.square);
    mats.road.color.set(t.road);
    mats.water?.color.set(t.water);
    mats.pier?.color.set(t.pier);
    buildingsMat.color.set(name === 'night' ? '#8f9ccc' : '#ffffff');
    buildingsMat.emissive.set(name === 'night' ? '#1a1430' : '#000000');
    trees.setNight(name === 'night');
    windows.visible = name === 'night';
    glow.visible = t.roadGlow;
    lanterns.visible = t.lanterns;
    return t;
  }

  return { root, setTheme };
}

export function setupLights(scene, R) {
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.position.set(R * 0.9, R * 1.6, R * 0.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera;
  s.left = s.bottom = -R * 1.6; s.right = s.top = R * 1.6; s.near = 1; s.far = R * 5;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.6;
  scene.add(hemi, sun);
  return t => {
    hemi.color.set(t.hemiSky); hemi.groundColor.set(t.hemiGround); hemi.intensity = t.hemi;
    sun.color.set(t.sun); sun.intensity = t.sunI;
    scene.background = new THREE.Color(t.sky);
    scene.fog = new THREE.Fog(t.fog, R * 2.5, R * 7);
  };
}

// --- geometry helpers ---

class BufferBuilder {
  constructor() { this.pos = []; this.col = []; }
  tri(a, b, c, color, want) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (want && n.dot(want) < 0) [b, c] = [c, b];
    for (const p of [a, b, c]) { this.pos.push(p.x, p.y, p.z); this.col.push(color.r, color.g, color.b); }
  }
  prism(poly, h, roofH, wallColor, roofColor) {
    const c = centroid(poly), apex = v3(c, h + roofH);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], bb = poly[(i + 1) % poly.length];
      const d = norm(sub(bb, a)), out = new THREE.Vector3(d[1], 0, d[0]); // outward of a CCW ring, in three.js axes
      const a0 = v3(a), b0 = v3(bb), a1 = v3(a, h), b1 = v3(bb, h);
      this.tri(a0, b0, b1, wallColor, out);
      this.tri(a0, b1, a1, wallColor, out);
      this.tri(a1, b1, apex, roofColor, new THREE.Vector3(0, 1, 0));
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

function prismGeometry(poly, h) {
  const b = new BufferBuilder(), c = new THREE.Color('#ffffff');
  b.prism(ccw(poly), h, 0, c, c);
  const g = b.geometry(); g.deleteAttribute('color');
  return g;
}

function ribbonMesh(lines, h, mat) {
  const pos = [];
  const push = (...ps) => ps.forEach(p => pos.push(p.x, p.y, p.z));
  for (const { points, width } of lines) {
    const w = width / 2;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1], d = norm(sub(b, a)), s = [-d[1] * w, d[0] * w];
      const p1 = v3([a[0] + s[0], a[1] + s[1]], h), p2 = v3([a[0] - s[0], a[1] - s[1]], h);
      const p3 = v3([b[0] - s[0], b[1] - s[1]], h), p4 = v3([b[0] + s[0], b[1] + s[1]], h);
      push(p1, p2, p3, p1, p3, p4);
    }
    for (const p of points) { // round joints
      const c = v3(p, h);
      for (let k = 0; k < 8; k++) {
        const a0 = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2;
        push(c, v3([p[0] + Math.cos(a0) * w, p[1] + Math.sin(a0) * w], h), v3([p[0] + Math.cos(a1) * w, p[1] + Math.sin(a1) * w], h));
      }
    }
  }
  // Make every triangle face up.
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], az = pos[i + 2], bx = pos[i + 3], bz = pos[i + 5], cx = pos[i + 6], cz = pos[i + 8];
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function merge(geos) {
  // Minimal merge for non-indexed or indexed geometries with position (+ normal).
  const pos = [];
  for (let g of geos) {
    if (g.index) g = g.toNonIndexed();
    pos.push(...g.attributes.position.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}
