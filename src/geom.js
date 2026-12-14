// 2D geometry on plain [x, y] arrays (metres, x east, y north).

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const len = a => Math.hypot(a[0], a[1]);
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const polar = (r, ang) => [r * Math.cos(ang), r * Math.sin(ang)];
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };

export function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function centroid(poly) {
  let x = 0, y = 0, s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = a[0] * b[1] - b[0] * a[1];
    s += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c;
  }
  if (Math.abs(s) < 1e-9) {
    const m = poly.reduce((p, q) => add(p, q), [0, 0]);
    return mul(m, 1 / poly.length);
  }
  return [x / (3 * s), y / (3 * s)];
}

/** Counter-clockwise copy of a polygon (positive area). */
export const ccw = poly => (area(poly) < 0 ? poly.slice().reverse() : poly);

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToSegment(p, a, b) {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
  return len(sub(p, add(a, mul(ab, t))));
}

export function distToPolyline(p, line) {
  let d = Infinity;
  for (let i = 0; i + 1 < line.length; i++) d = Math.min(d, distToSegment(p, line[i], line[i + 1]));
  return d;
}

/** Split a convex polygon by the line through `p` with direction `dir`. Returns [left, right]. */
export function splitConvex(poly, p, dir) {
  const nrm = [-dir[1], dir[0]];
  const side = q => dot(sub(q, p), nrm);
  const left = [], right = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sa = side(a), sb = side(b);
    (sa >= 0 ? left : right).push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const x = lerp(a, b, sa / (sa - sb));
      left.push(x); right.push(x);
    }
  }
  return [left, right];
}

/** Inset a convex CCW polygon by distance d (edges moved inward). Returns null if it collapses. */
export function insetConvex(poly, d) {
  poly = ccw(poly);
  const n = poly.length, lines = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const e = norm(sub(b, a)), inward = [-e[1], e[0]];
    lines.push({ p: add(a, mul(inward, d)), e });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i + n - 1) % n], l2 = lines[i];
    const den = l1.e[0] * l2.e[1] - l1.e[1] * l2.e[0];
    if (Math.abs(den) < 1e-9) { out.push(l2.p); continue; }
    const w = sub(l2.p, l1.p);
    const t = (w[0] * l2.e[1] - w[1] * l2.e[0]) / den;
    out.push(add(l1.p, mul(l1.e, t)));
  }
  return area(out) > 1 && area(ccw(out)) < area(poly) ? out : null;
}

/** Clip a segment to the half-plane dot(q, dir) <= limit. Returns null if wholly outside. */
export function clipSegment(a, b, dir, limit) {
  const da = dot(a, dir) - limit, db = dot(b, dir) - limit;
  if (da > 0 && db > 0) return null;
  if (da <= 0 && db <= 0) return [a, b];
  const x = lerp(a, b, da / (da - db));
  return da <= 0 ? [a, x] : [x, b];
}

export function longestEdge(poly) {
  let best = 0, bi = 0;
  for (let i = 0; i < poly.length; i++) {
    const l = len(sub(poly[(i + 1) % poly.length], poly[i]));
    if (l > best) { best = l; bi = i; }
  }
  return { i: bi, a: poly[bi], b: poly[(bi + 1) % poly.length], length: best };
}

export function bounds(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}
