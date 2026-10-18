/** Ordinary rhombus diagonals and the cosine-area formula from proved side lengths. */
import { radAdd, radDiv, radFromInt, radMul, radSign, radSquare, radSub } from '../../math/rad';
import type { Claim, Square } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';
const shape = (cycle: Square, property: 'parallelogram' | 'rhombus'): Claim => ({ kind: 'shape', cycle, property });
const convex = (cycle: Square): Claim => ({ kind: 'convex-polygon', cycle });
export const sectionRhombusDiagonals = makeRule({
  id: 'section.rhombus-diagonals',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.rhombus-diagonals') yield b;
    }
  },
  bound: {
    domain: (_v, b) => new Set(b.cycle).size === 4,
    *select(v, b) {
      const p = boundPremises(v, [convex(b.cycle), shape(b.cycle, 'rhombus')]);
      if (p) yield p;
    },
  },
  hypotheses: (_s, b) => (new Set(b.cycle).size === 4 ? [convex(b.cycle), shape(b.cycle, 'rhombus')] : null),
  conclude: (_s, b) => result({ kind: 'orthogonal-directions', first: [b.cycle[0], b.cycle[2]], second: [b.cycle[1], b.cycle[3]] }),
});
export const sectionAreaParallelogram = makeRule({
  id: 'section.area-parallelogram',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.area-parallelogram') yield b;
    }
  },
  bound: {
    domain: (_v, b) => new Set(b.cycle).size === 4,
    *select(v, b) {
      const [a, c, d] = b.cycle;
      const p = boundPremises(v, [convex(b.cycle), shape(b.cycle, 'parallelogram')]);
      if (!p) return;
      const side = (x: string, y: string) => v.matching('length-sq', (c) => sameLine(c.segment, [x, y]) && radSign(c.value) > 0);
      for (const u of side(a, c))
        for (const w of side(c, d))
          for (const z of side(a, d)) {
            if (!v.spend()) return;
            yield [...p, u, w, z];
          }
    },
  },
  hypotheses(_s, b, f) {
    if (new Set(b.cycle).size !== 4) return null;
    const [a, c, d] = b.cycle;
    const side = (x: string, y: string) => findClaim(f, 'length-sq', (c) => sameLine(c.segment, [x, y]) && radSign(c.value) > 0);
    const u = side(a, c),
      v = side(c, d),
      w = side(a, d);
    return u && v && w ? [convex(b.cycle), shape(b.cycle, 'parallelogram'), u, v, w] : null;
  },
  conclude(_s, b, p) {
    const [u, v, w] = p.slice(2);
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || w.kind !== 'length-sq') return null;
    const value = radSub(radMul(u.value, v.value), radDiv(radSquare(radSub(radAdd(u.value, v.value), w.value)), radFromInt(4))!);
    return radSign(value) > 0 ? result({ kind: 'polygon-area-sq', cycle: b.cycle, value }) : null;
  },
});
export const SECTION_PARALLELOGRAM_AREA_RULES = [sectionRhombusDiagonals, sectionAreaParallelogram] as const;
