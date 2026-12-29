import test from 'node:test';
import assert from 'node:assert/strict';
import { addBuilding, newMesh, streetFinder, KINDS } from '../src/simpleBuildings.js';
import { assignUses } from '../src/uses.js';
import { generateTown, burgParams } from '../src/generate.js';

const lot = [[0, 0], [10, 0], [10, 7], [0, 7]];
const build = (o) => { const m = newMesh(); const n = addBuilding(m, { poly: lot, height: 6, seed: 'a', ...o }); return { ...m, n }; };

test('every kind builds clean triangles that stay on the lot', () => {
  for (const kind of Object.keys(KINDS)) for (const detail of [0, 1]) for (const poly of [lot, lot.slice().reverse(), lot.slice(0, 3), [[0, 0], [8, -2], [11, 4], [6, 9], [-1, 6]]]) {
    const m = build({ kind, detail, poly, front: [5, -8] });
    assert.equal(m.pos.length, m.n * 9, kind);
    assert.equal(m.col.length, m.pos.length, kind);
    assert.equal(m.lit.length % 9, 0, kind);
    assert.ok([...m.pos, ...m.col, ...m.lit].every(Number.isFinite), kind);
    assert.ok(m.n < 420, `${kind} has ${m.n} triangles`);
    for (let i = 0; i < m.pos.length; i += 3) assert.ok(m.pos[i] > -3 && m.pos[i] < 14 && m.pos[i + 2] > -5 && m.pos[i + 2] < 12, `${kind} leaves its lot`);
  }
});

test('walls and roof face outwards for either winding', () => {
  for (const poly of [lot, lot.slice().reverse()]) {
    const { pos } = build({ poly, detail: 0 });
    let volume = 0; // positive when a closed mesh is wound outwards; the open floor sits at y = 0 and adds nothing
    for (let i = 0; i < pos.length; i += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(i, i + 9);
      volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    }
    assert.ok(volume > 10 * 7 * 6 && volume < 10 * 7 * 9, `volume ${volume}`);
  }
});

test('same seed, same building; the awning hangs on the street side', () => {
  assert.deepEqual(build({ kind: 'inn' }), build({ kind: 'inn' }));
  const zs = (front) => build({ kind: 'shop', front }).pos.filter((_, i) => i % 3 === 2);
  assert.ok(Math.min(...zs([5, -9])) < -1.2 && Math.max(...zs([5, -9])) < 8);
  assert.ok(Math.max(...zs([5, 16])) > 8.2 && Math.min(...zs([5, 16])) > -1);
});

test('the nearest street is found, and none when there is none near', () => {
  const find = streetFinder([[[-100, 0], [100, 0]], [[0, 30], [0, 90]]]);
  const near = (p, q) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6, `${p} is not ${q}`);
  near(find(12, 9), [12, 0]);
  near(find(4, 50), [0, 50]);
  assert.equal(find(900, 900), null);
});

test('towns get trades, the same ones each time, without moving a wall', () => {
  const p = burgParams({ name: 'Mangubat', seed: 'x', size: '45', river: '1', coast: '1', walls: '1', plaza: '1' });
  const plain = generateTown(p), a = assignUses(generateTown(p)), b = assignUses(generateTown(p));
  assert.deepEqual(a, b);
  for (const use of ['tavern', 'shop', 'inn', 'smithy', 'stables', 'hall', 'manor', 'warehouse', 'mill']) {
    assert.ok(KINDS[use]); assert.ok(a.buildings.some((q) => q.use === use), use);
  }
  assert.deepEqual(a.buildings.map(({ use, ...q }) => q), plain.buildings);
});
