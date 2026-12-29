// Simple buildings: a footprint in, a small low-poly building out. Doors, windows, plinths, timber
// frames, chimneys, roofs with eaves, and a few marks per trade (sign, awning, forge, spire).
//
// The light cousin of Greiye/BuildingModule for whole towns seen from above: no dependencies, no
// scene, no saved state. It appends triangles to plain arrays, so a town stays one mesh.
// This exact file is used by two sites. Edit it in Artheria-Town3D (src/simpleBuildings.js), then
// copy it to ArtheriaCompendium (site/world/simple-buildings.js).
//
// Metres. Points are [x, z] on the ground with y up, right-handed (three.js, Godot).

/** What each kind looks like. Unknown kinds are built as a house. */
export const KINDS = {
  house: { chimney: 0.75, timber: 0.45, hip: 0.18 },
  den: { timber: 0.8, shut: 0.6 },
  manor: { chimney: 1, chimneys: 2, hip: 0.6, dormers: true, wide: true },
  tavern: { chimney: 1, timber: 1, sign: '#d9a35b', dormers: true },
  inn: { chimney: 1, chimneys: 2, timber: 1, sign: '#c96f4a', dormers: true },
  shop: { chimney: 0.5, timber: 0.5, awning: true },
  healer: { chimney: 1, sign: '#a9d3e0' },
  alchemist: { chimney: 1, sign: '#7fc7a4', timber: 0.5 },
  smithy: { chimney: 1, stout: true, forge: true, stone: true },
  tannery: { chimney: 1, barn: true },
  stables: { barn: true, timber: 1 },
  warehouse: { barn: true, hatch: true },
  docks: { barn: true, hatch: true },
  harbormaster: { chimney: 1, sign: '#a9c4d8' },
  mill: { wheel: true, timber: 0.5, chimney: 0.5 },
  hall: { wide: true, turret: true, tall: true, hip: 1 },
  shrine: { tall: true, steep: 0.6, finial: true },
  temple: { tall: true, steep: 0.55, spire: true, wide: true, stone: true },
  keep: { flat: true, stone: true, slits: true },
  barracks: { flat: true, stone: true, slits: true },
  gatehouse: { flat: true, stone: true, slits: true, wide: true },
};

const WOOD = '#6b4a32', DARKWOOD = '#4a3324', STONE = '#9a9184', PANE = '#4f6170', FRAME = '#f4ead2', EMBER = '#ff9a3c';
const AWNINGS = ['#b5483a', '#3f7d74', '#c8923a', '#5a6ea8'];

/** Empty target for addBuilding. `col` holds one linear or sRGB triple per vertex, whichever `rgb` makes. */
export const newMesh = () => ({ pos: [], col: [], lit: [] });

const plainRgb = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };

function seeded(seed) {
  let a = 2166136261;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Append one building to `out`.
 *   poly    footprint [[x, z], ...], either winding
 *   height  to the eaves
 *   kind    a key of KINDS (any case)
 *   wall, roof  colours: '#rrggbb' or an [r, g, b] already in the renderer's space
 *   seed    same seed, same building
 *   front   ground point the door looks at (nearest street); omit for the longest side
 *   detail  1 = everything, 0 = walls and roof only, for slow machines
 *   rgb     '#rrggbb' -> [r, g, b], to match the renderer's colour space
 * Returns the number of triangles added to `out.pos`. `out.lit` gets panes to show glowing at night.
 */
export function addBuilding(out, { poly, height, kind = 'house', wall = '#f3e6cc', roof = '#9c5a44', seed = 0, front = null, detail = 1, rgb = plainRgb }) {
  const n = poly.length, start = out.pos.length;
  if (n < 3) return 0;
  const rnd = seeded(seed), key = String(kind).toLowerCase(), K = KINDS[key] || KINDS.house;
  // Draw every random choice up front, so a building keeps its shape whatever the detail level.
  const roll = { timber: rnd(), hip: rnd(), chimney: rnd(), awning: rnd(), ridge: rnd(), lit: rnd };
  const C = (c, k = 1) => { const v = typeof c === 'string' ? rgb(c) : c; return k === 1 ? v : v.map((x) => x * k); };
  const wallC = C(wall), roofC = C(roof), h = height;

  const tri = (a, b, c, color, want) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) * want[0] + (uz * vx - ux * vz) * want[1] + (ux * vy - uy * vx) * want[2] < 0) [b, c] = [c, b];
    out.pos.push(...a, ...b, ...c);
    out.col.push(...color, ...color, ...color);
  };
  const quad = (a, b, c, d, color, want) => { tri(a, b, c, color, want); tri(a, c, d, color, want); };
  const UP = [0, 1, 0], DOWN = [0, -1, 0];

  // Sides: a start, a direction along, an outward normal and a length.
  let twice = 0, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; twice += a[0] * b[1] - b[0] * a[1]; cx += a[0] / n; cz += a[1] / n; }
  const turn = twice < 0 ? -1 : 1;
  const sides = poly.map((a, i) => {
    const b = poly[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1e-6, u = [dx / L, dz / L];
    return { a, b, L, u, n: [u[1] * turn, -u[0] * turn] };
  });
  const at = (s, t, y, off = 0) => [s.a[0] + s.u[0] * t + s.n[0] * off, y, s.a[1] + s.u[1] * t + s.n[1] * off];
  const panel = (s, t0, t1, y0, y1, off, color) => quad(at(s, t0, y0, off), at(s, t1, y0, off), at(s, t1, y1, off), at(s, t0, y1, off), color, [s.n[0], 0, s.n[1]]);
  // A box against a side, from `in0` to `out1` metres out of the wall. No back face, no bottom.
  const block = (s, t0, t1, y0, y1, in0, out1, color, top = color) => {
    panel(s, t0, t1, y0, y1, out1, color);
    for (const [t, d] of [[t0, -1], [t1, 1]]) quad(at(s, t, y0, in0), at(s, t, y0, out1), at(s, t, y1, out1), at(s, t, y1, in0), color, [s.u[0] * d, 0, s.u[1] * d]);
    quad(at(s, t0, y1, in0), at(s, t1, y1, in0), at(s, t1, y1, out1), at(s, t0, y1, out1), top, UP);
  };
  // An upright square post turned to match a side; pointed when `tip` is given.
  const post = (x, z, s, r, y0, y1, color, tip = null, tipC = color) => {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [x + (s.u[0] * p + s.n[0] * q) * r, z + (s.u[1] * p + s.n[1] * q) * r]);
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4], w = [(p[0] + q[0]) / 2 - x, 0, (p[1] + q[1]) / 2 - z];
      quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], color, w);
      if (tip != null) { const g = 1.2, P = [x + (p[0] - x) * g, y1, z + (p[1] - z) * g], Q = [x + (q[0] - x) * g, y1, z + (q[1] - z) * g]; tri(P, Q, [x, tip, z], tipC, [w[0], r, w[2]]); }
    }
    if (tip == null) quad([c[0][0], y1, c[0][1]], [c[1][0], y1, c[1][1]], [c[2][0], y1, c[2][1]], [c[3][0], y1, c[3][1]], color, UP);
  };

  // --- Walls, with a stone foot.
  const foot = detail && !K.stone ? Math.min(0.6, h * 0.12) : 0, stoneC = C(STONE);
  for (const s of sides) {
    if (foot) panel(s, 0, s.L, 0, foot, 0, stoneC);
    panel(s, 0, s.L, foot, h, 0, wallC);
  }

  // --- Roof.
  let top = h, ridge = null; // ridge: { a, b, y } for chimneys, spires and dormers
  let long = 0, short = Infinity;
  if (K.flat) {
    for (let i = 1; i + 1 < n; i++) tri([poly[0][0], h, poly[0][1]], [poly[i][0], h, poly[i][1]], [poly[i + 1][0], h, poly[i + 1][1]], C(STONE, 0.9), UP);
    if (detail) for (const s of sides) {
      const m = Math.min(12, Math.max(1, Math.round(s.L / 2.6))), w = s.L / m;
      for (let i = 0; i < m; i++) block(s, (i + 0.22) * w, (i + 0.78) * w, h, h + 1.1, -0.6, 0.05, wallC);
    }
  } else if (n === 4 && sides.every((s) => s.L > 0.5)) {
    const k = sides[0].L + sides[2].L >= sides[1].L + sides[3].L ? 0 : 1; // the ridge follows the longer pair
    const S = [0, 1, 2, 3].map((i) => sides[(i + k) % 4]);
    long = (S[0].L + S[2].L) / 2; short = (S[1].L + S[3].L) / 2;
    const rise = Math.min(short * (K.steep || 0.38 + roll.ridge * 0.14), 14), y = h + rise;
    const hip = roll.hip < (K.hip || 0) && long > short * 1.05, inset = hip ? short / 2 : 0, o = detail ? Math.min(0.45, short * 0.07) : 0;
    const mid = (s) => [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], m0 = mid(S[3]), m1 = mid(S[1]);
    const rl = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) || 1, d = [(m1[0] - m0[0]) / rl, (m1[1] - m0[1]) / rl];
    const run = hip ? inset : -o, R0 = [m0[0] + d[0] * run, y, m0[1] + d[1] * run], R1 = [m1[0] - d[0] * run, y, m1[1] - d[1] * run];
    const drop = o * rise / (short / 2);
    const eave = (s, p, e) => [p[0] + s.n[0] * o + d[0] * o * e, h - drop, p[1] + s.n[1] * o + d[1] * o * e];
    const A = eave(S[0], S[0].a, -1), B = eave(S[0], S[0].b, 1), D = eave(S[2], S[2].a, 1), E = eave(S[2], S[2].b, -1);
    quad(A, B, R1, R0, roofC, UP); quad(D, E, R0, R1, C(roofC, 0.88), UP);
    if (hip) { tri(E, A, R0, C(roofC, 0.94), UP); tri(B, D, R1, C(roofC, 0.94), UP); } else {
      for (const [s, m] of [[S[3], m0], [S[1], m1]]) tri([s.a[0], h, s.a[1]], [s.b[0], h, s.b[1]], [m[0], y, m[1]], wallC, [s.n[0], 0, s.n[1]]);
    }
    if (detail) { // the underside of the eaves, a plank's thickness down so the two never flicker
      const low = (p) => [p[0], p[1] - 0.12, p[2]];
      quad(low(A), low(B), low(R1), low(R0), C(WOOD), DOWN); quad(low(D), low(E), low(R0), low(R1), C(WOOD), DOWN);
    }
    top = y; ridge = { a: m0, b: m1, d, len: rl, y, inset, rise, S };
  } else {
    const o = detail ? 0.3 : 0, rise = Math.min(6, Math.sqrt(Math.abs(twice) / 2) * 0.38), apex = [cx, h + rise, cz];
    const rim = poly.map((p, i) => { const s = sides[i], q = sides[(i + n - 1) % n]; return [p[0] + (s.n[0] + q.n[0]) * o * 0.6, h - o * 0.5, p[1] + (s.n[1] + q.n[1]) * o * 0.6]; });
    for (let i = 0; i < n; i++) tri(rim[i], rim[(i + 1) % n], apex, C(roofC, i % 2 ? 0.94 : 1), UP);
    top = h + rise;
  }
  const count = () => (out.pos.length - start) / 9;
  if (!detail) return count();

  // --- The front: the side that best faces the street, long enough for a door.
  const facing = (s) => {
    if (!front) return s.L;
    const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2, dx = front[0] - mx, dz = front[1] - mz, d = Math.hypot(dx, dz) || 1;
    return (dx * s.n[0] + dz * s.n[1]) / d - d * 0.02 - (s.L < 2.4 ? 3 : 0);
  };
  const F = sides.reduce((b, s) => (facing(s) > facing(b) ? s : b));
  const hasDoor = F.L >= 1.6 && h >= 2.4;
  const floors = K.tall || K.barn ? 1 : Math.max(1, Math.min(5, Math.round(h / 3))), storey = h / floors;
  const wood = C(WOOD), dark = C(DARKWOOD), frame = C(K.stone ? STONE : FRAME, K.stone ? 0.8 : 1), pane = C(PANE);

  // --- Timber frame: corner posts and a beam at each floor.
  const timber = roll.timber < (K.timber || 0);
  if (timber) for (const s of sides) {
    if (s.L < 1.5) continue;
    panel(s, 0, 0.28, foot, h, 0.05, wood); panel(s, s.L - 0.28, s.L, foot, h, 0.05, wood);
    for (let f = 1; f <= floors; f++) panel(s, 0.28, s.L - 0.28, f * storey - 0.28, f * storey, 0.05, wood);
  }

  // --- Door.
  const doorW = Math.min(F.L * 0.6, K.barn ? 3.2 : K.wide ? 2.2 : 1.2), doorH = Math.min(h - 0.3, K.barn ? 3.2 : K.wide ? 3 : 2.2), doorT = F.L / 2;
  if (hasDoor) {
    panel(F, doorT - doorW / 2 - 0.18, doorT + doorW / 2 + 0.18, 0, doorH + 0.18, 0.08, K.stone ? frame : dark);
    panel(F, doorT - doorW / 2, doorT + doorW / 2, 0, doorH, 0.14, C(K.forge ? EMBER : WOOD, K.forge ? 0.75 : 1.1));
    if (K.forge) lit(F, doorT - doorW / 2, doorT + doorW / 2, 0, doorH, 0.2);
    if (K.barn) panel(F, doorT - 0.06, doorT + 0.06, 0, doorH, 0.18, dark);
  }

  // --- Windows, evenly spaced on every side and floor, leaving room for the door.
  function lit(s, t0, t1, y0, y1, off) {
    const a = at(s, t0, y0, off), b = at(s, t1, y0, off), c = at(s, t1, y1, off), d = at(s, t0, y1, off);
    out.lit.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const ww = K.slits ? 0.35 : K.tall ? 1 : 0.95, wh = K.slits ? 1.3 : K.tall ? Math.min(h * 0.45, 6) : Math.min(1.25, storey * 0.42);
  if (h >= 2.4) for (const s of sides) {
    const m = Math.min(6, Math.floor((s.L - 1) / (K.tall ? 3.6 : 3))), gap = s.L / (m + 1);
    for (let f = 0; f < floors; f++) for (let i = 1; i <= m; i++) {
      const t = gap * i, y0 = K.tall ? h * 0.32 : f * storey + storey * 0.36, glow = rnd() < 0.45;
      if (K.shut && rnd() < K.shut) continue;
      if (hasDoor && s === F && f === 0 && Math.abs(t - doorT) < (doorW + ww) / 2 + 0.35 && (!K.tall || y0 < doorH + 0.3)) continue;
      if (K.barn && s === F) continue;
      panel(s, t - ww / 2 - 0.13, t + ww / 2 + 0.13, y0 - 0.13, y0 + wh + 0.13, 0.08, frame);
      panel(s, t - ww / 2, t + ww / 2, y0, y0 + wh, 0.14, pane);
      if (glow) lit(s, t - ww / 2, t + ww / 2, y0, y0 + wh, 0.2);
    }
  }

  // --- Marks of the trade, on the front.
  if (K.awning && hasDoor) {
    const c = C(AWNINGS[Math.floor(roll.awning * AWNINGS.length)]), w = Math.min(F.L - 0.4, 6) / 2, y = Math.min(doorH + 0.9, h - 0.1);
    quad(at(F, doorT - w, y, 0.05), at(F, doorT + w, y, 0.05), at(F, doorT + w, y - 0.6, 1.3), at(F, doorT - w, y - 0.6, 1.3), c, UP);
    quad(at(F, doorT - w, y, 0.05), at(F, doorT + w, y, 0.05), at(F, doorT + w, y - 0.6, 1.3), at(F, doorT - w, y - 0.6, 1.3), C(c, 0.6), DOWN);
  }
  if (K.sign && hasDoor) {
    const t = Math.min(F.L - 0.3, doorT + doorW / 2 + 0.7), y = Math.min(doorH + 0.5, h - 1.2);
    block(F, t - 0.05, t + 0.05, y + 0.95, y + 1.05, 0, 1.3, dark);
    block(F, t - 0.08, t + 0.08, y, y + 0.9, 0.3, 1.25, C(K.sign));
  }
  if (K.hatch && hasDoor && h > doorH + 1.6) panel(F, doorT - 0.7, doorT + 0.7, doorH + 0.5, Math.min(h - 0.2, doorH + 1.9), 0.08, dark);
  if (K.wheel) { // an eight-sided water wheel on the side away from the street
    const s = sides.reduce((b, q) => (q !== F && facing(q) < facing(b) ? q : b), sides[0] === F ? sides[1] : sides[0]), r = Math.min(2.4, h * 0.45, s.L * 0.4), y = r * 0.8;
    const rim = (i, off) => at(s, s.L / 2 + Math.cos(i * Math.PI / 4) * r, y + Math.sin(i * Math.PI / 4) * r, off);
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4;
      tri(at(s, s.L / 2, y, 1.1), rim(i, 1.1), rim(i + 1, 1.1), C(WOOD, i % 2 ? 0.8 : 1.1), [s.n[0], 0, s.n[1]]);
      quad(rim(i, 0.3), rim(i + 1, 0.3), rim(i + 1, 1.1), rim(i, 1.1), dark, [s.u[0] * Math.cos(a), Math.sin(a), s.u[1] * Math.cos(a)]);
    }
  }

  // --- On the roof.
  if (ridge) {
    const along = (t) => [ridge.a[0] + ridge.d[0] * ridge.len * t, ridge.a[1] + ridge.d[1] * ridge.len * t], S = ridge.S;
    if (K.chimney && roll.chimney < K.chimney) for (let i = 0; i < (K.chimneys || 1); i++) {
      const near = Math.max(0.16, (ridge.inset + 0.6) / ridge.len), p = along(Math.min(0.84, i ? 1 - near : near)), r = K.stout ? 0.75 : 0.42;
      post(p[0] + S[0].n[0] * r, p[1] + S[0].n[1] * r, S[0], r, ridge.y - Math.min(ridge.rise, 1.6), ridge.y + (K.stout ? 1.8 : 1), C(STONE, 0.85));
    }
    if (K.dormers && long > 7 && ridge.rise > 1.8) for (const s of [S[0], S[2]]) {
      const w = 0.75, y0 = h + ridge.rise * 0.12, y1 = y0 + 1.15, back = -short / 2 * 0.62, t = s.L / 2, f = -short * 0.05;
      const peak = y1 + 0.6;
      panel(s, t - w, t + w, y0, y1, f, wallC); tri(at(s, t - w, y1, f), at(s, t + w, y1, f), at(s, t, peak, f), wallC, [s.n[0], 0, s.n[1]]);
      panel(s, t - 0.4, t + 0.4, y0 + 0.25, y1 - 0.05, f + 0.06, pane);
      for (const e of [-1, 1]) {
        quad(at(s, t + w * e, y0, f), at(s, t + w * e, y1, f), at(s, t + w * e, y1, back), at(s, t + w * e, y0, back), wallC, [s.u[0] * e, 0, s.u[1] * e]);
        quad(at(s, t + (w + 0.15) * e, y1 - 0.12, f + 0.15), at(s, t, peak, f + 0.15), at(s, t, peak, back), at(s, t + (w + 0.15) * e, y1 - 0.12, back), roofC, UP);
      }
    }
    if (K.spire) { const r = Math.min(short * 0.2, 4), p = along(Math.max(0.2, r / ridge.len)); post(p[0], p[1], S[0], r, h * 0.6, ridge.y + r * 1.6, wallC, ridge.y + r * 6, roofC); top = ridge.y + r * 6; }
    if (K.turret) { const p = along(0.5); post(p[0], p[1], S[0], 1.1, ridge.y - 1, ridge.y + 2.2, wallC, ridge.y + 5, roofC); }
    if (K.finial) { const p = along(0.5); post(p[0], p[1], S[0], 0.16, ridge.y - 0.2, ridge.y + 1.6, C('#d8b04a')); }
  } else if (K.spire && !K.flat) post(cx, cz, sides[0], 2, h, top + 4, wallC, top + 14, roofC);
  return count();
}

/**
 * Finds the nearest point on a set of street lines: `lines` is [[[x, z], ...], ...].
 * Returns (x, z) => [x, z] or null when no street is within about two cells.
 */
export function streetFinder(lines, cell = 24) {
  const grid = new Map(), k = (i, j) => `${i},${j}`;
  for (const pts of lines) for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell / 2))), seg = [ax, az, bx, bz];
    let last = '';
    for (let q = 0; q <= steps; q++) {
      const c = k(Math.floor((ax + (bx - ax) * q / steps) / cell), Math.floor((az + (bz - az) * q / steps) / cell));
      if (c === last) continue;
      last = c; if (!grid.has(c)) grid.set(c, []); grid.get(c).push(seg);
    }
  }
  return (x, z) => {
    const i0 = Math.floor(x / cell), j0 = Math.floor(z / cell); let best = null, bd = Infinity;
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const [ax, az, bx, bz] of grid.get(k(i, j)) || []) {
      const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) { bd = d; best = [px, pz]; }
    }
    return best;
  };
}
