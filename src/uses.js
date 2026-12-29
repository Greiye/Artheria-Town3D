// Gives some houses a trade, so a town has taverns, shops and a smithy and not only homes.
// Adds `use` to the building; `kind` stays 'house', so older readers of the TownModel are unaffected.

import { centroid, len, sub, area } from './geom.js';
import { makeRng } from './rng.js';

export function assignUses(m) {
  const rng = makeRng(`uses:${m.seed}:${m.name}`);
  const free = m.buildings.filter(b => b.kind === 'house' && !b.use && Math.abs(area(b.poly)) > 35).map(b => ({ b, c: centroid(b.poly) }));
  const n = m.buildings.length, market = m.pois.find(p => p.kind === 'market')?.pos || [0, 0];
  const nearest = list => c => Math.min(...list.map(p => len(sub(p, c))));
  const gates = m.pois.filter(p => p.kind === 'gate').map(p => p.pos);
  const port = m.pois.filter(p => p.kind === 'port').map(p => p.pos);
  const river = m.rivers.flatMap(r => r.points);
  // Take `count` of the houses closest to `score`'s idea of a good spot, with some luck in it.
  const take = (use, count, score) => {
    free.sort((a, b) => score(a.c) - score(b.c));
    for (let k = 0; k < count && free.length; k++) free.splice(rng.int(0, Math.min(free.length, count * 3) - 1), 1)[0].b.use = use;
  };
  const bySquare = nearest([market]), byGate = gates.length ? nearest(gates) : c => -len(c);
  const some = per => Math.max(1, Math.round(n / per));
  take('tavern', some(120), bySquare);
  take('shop', some(40), bySquare);
  take('inn', some(250), byGate);
  take('smithy', some(250), byGate);
  take('stables', some(300), byGate);
  if (n > 150) { take('hall', 1, bySquare); take('manor', some(80), bySquare); }
  if (port.length) take('warehouse', some(80), nearest(port));
  if (river.length) take('mill', 1, nearest(river));
  return m;
}
