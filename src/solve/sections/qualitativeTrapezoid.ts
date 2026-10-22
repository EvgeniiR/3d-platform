/** Corresponding divisions of two isosceles triangles supply a complete qualitative trapezoid argument. */
import type { ClaimDemand } from '../planning/demandTypes';
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { figureVertices } from '../claim/sectionTruth';
import type { Claim, LineRef, Triple } from '../claim/types';
import { MetricSpine, lengthDemand as length, orthogonalDemand } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { sectionConstructionSpine } from './goalGeneration';
import type { SectionPlanRecipe } from './types';
import { member, nc, parallel, contained } from './traceBoundaryBuilder';

export function qualitativeTrapezoid(base: import('../claim/types').ProofSnapshot, boundary: SectionPlanRecipe): MetricSpine | null {
  if (boundary.cycle.length !== 4) return null;
  const seed = sectionConstructionSpine(base, boundary),
    native = figureVertices(base.figure!);
  const source = base.figure!,
    preferQualitative =
      source.kind === 'regular-pyramid' &&
      source.base.length === 3 &&
      source.mode === 'side-height' &&
      radSign(radSub(source.height, source.side)) >= 0;
  for (let edge = 0; edge < 2; edge++)
    for (const reverse of [false, true]) {
      const first: LineRef = [boundary.cycle[edge], boundary.cycle[(edge + 1) % 4]],
        raw: LineRef = [boundary.cycle[(edge + 2) % 4], boundary.cycle[(edge + 3) % 4]],
        second: LineRef = reverse ? [raw[1], raw[0]] : raw;
      const ds = [...first, ...second].map((p) => seed.division(p));
      if (ds.some((d) => !d)) continue;
      const apex = (x: number, y: number) => [ds[x]!.a, ds[x]!.b].find((p) => [ds[y]!.a, ds[y]!.b].includes(p));
      const o = apex(0, 1),
        v = apex(2, 3);
      if (!o || !v || o === v) continue;
      const end = (i: number, p: string) => (ds[i]!.a === p ? ds[i]!.b : ds[i]!.a);
      const a = end(0, o),
        b = end(1, o);
      if (new Set([o, v, a, b]).size !== 4 || ![o, v, a, b].every((p) => native.includes(p)) || end(2, v) !== a || end(3, v) !== b)
        continue;
      const share = (i: number, p: string) => (ds[i]!.a === p ? ds[i]!.t : radSub(RAD_ONE, ds[i]!.t));
      if (!radEq(share(0, o), share(2, v)) || !radEq(share(1, o), share(3, v)) || radEq(share(0, o), share(1, o))) continue;
      const s = seed.fork(),
        firstTriangle: Triple = [o, a, b],
        secondTriangle: Triple = [v, a, b];
      const nativeFace = (triangle: Triple) => {
        const face = sectionNativeFaces(base.figure!).find((f) => triangle.every((p) => f.includes(p)));
        if (!face) return null;
        const plane = s.carrier(face.slice(0, 3) as unknown as Triple);
        s.add({ kind: 'section.native-face', cycle: face, plane });
        s.add({ kind: 'section.noncollinear', triangle, cycle: face }, [{ kind: 'convex-polygon', cycle: face }]);
        return plane;
      };
      const p = nativeFace(firstTriangle),
        q = nativeFace(secondTriangle);
      if (!p || !q) continue;
      const axis: LineRef = [o, v],
        reference: LineRef = [a, b],
        f = base.figure!;
      const qualitative = f.kind === 'regular-pyramid' && f.base.length === 3 && [o, v].includes(f.apex) && f.mode === 'side-height';
      if (preferQualitative && !qualitative) continue;
      const equality = (x: LineRef, y: LineRef): Claim => ({ kind: 'equal-length', first: x, second: y });
      const unequal = (x: LineRef, y: LineRef): Claim => ({ kind: 'unequal-length', first: x, second: y });
      if (qualitative) {
        const centre = s.centre(f.base),
          apex = f.apex,
          other = apex === o ? v : o;
        if (!s.pyramidHeight(centre)) return null;
        for (const point of f.base) if (!s.membership(point, { kind: 'plane', plane: f.basePlane })) return null;
        s.add({ kind: 'position.native-outside', point: apex, plane: f.basePlane, face: f.base });
        s.add({ kind: 'section.pyramid-lateral-congruence', cycle: f.base, apex, centre }, [
          ...f.base.map((point) => member(point, f.basePlane)),
          { kind: 'not-in-plane', point: apex, plane: f.basePlane },
          { kind: 'regular-polygon', cycle: f.base },
          { kind: 'polygon-centre', point: centre, cycle: f.base },
          { kind: 'line-perp-plane', line: [apex, centre], plane: f.basePlane },
        ]);
        const triangle: Triple = [centre, apex, a];
        if (
          !s.membership(centre, { kind: 'plane', plane: f.basePlane }) ||
          !s.orthogonal([centre, apex], [centre, a]) ||
          !s.ensureLength(centre, apex) ||
          !s.ensureLength(other, a)
        )
          return null;
        s.add({ kind: 'incidence.noncollinear-plane', triangle: [centre, a, apex], plane: f.basePlane }, [
          member(centre, f.basePlane),
          member(a, f.basePlane),
          { kind: 'not-in-plane', point: apex, plane: f.basePlane },
        ]);
        s.add({ kind: 'relation.hypotenuse-comparison', at: centre, first: apex, second: a, reference: [other, a] }, [
          nc(triangle),
          orthogonalDemand([centre, apex], [centre, a]),
          length(centre, apex),
          length(other, a),
        ]);
        s.add(
          { kind: 'relation.divided-chords-unequal', first: firstTriangle, second: secondTriangle, firstChord: first, secondChord: second },
          [
            ...ds.map((d) => d!),
            equality([o, a], [o, b]),
            equality([v, a], [v, b]),
            unequal([o, a], [v, a]),
            nc(firstTriangle),
            nc(secondTriangle),
          ],
        );
        s.add({ kind: 'relation.equidistant-axis', axis, ends: reference }, [equality([o, a], [o, b]), equality([v, a], [v, b])]);
      } else {
        const lengths: LineRef[] = [
          [o, a],
          [o, b],
          [v, a],
          [v, b],
          [a, b],
          [o, v],
        ];
        if (!lengths.every((l) => s.ensureLength(...l))) continue;
        s.add(
          { kind: 'relation.divided-chords-unequal', first: firstTriangle, second: secondTriangle, firstChord: first, secondChord: second },
          [...ds.map((d) => d!), ...lengths.slice(0, 5).map((l) => length(...l)), nc(firstTriangle), nc(secondTriangle)],
        );
        s.add(
          { kind: 'relation.equidistant-axis', axis, ends: reference },
          [
            [o, a],
            [o, b],
            [v, a],
            [v, b],
          ].map((l) => length(l[0], l[1])),
        );
      }
      const excluded: Claim[] = [];
      for (const [triangle, chord, plane, divisions] of [
        [firstTriangle, first, p, ds.slice(0, 2)],
        [secondTriangle, second, q, ds.slice(2, 4)],
      ] as const) {
        s.add({ kind: 'section.thales-nonparallel', apex: triangle[0], first: reference, second: chord }, [
          nc(triangle),
          ...divisions.map((d) => d!),
        ]);
        const at = triangle[0],
          witness: LineRef = [at, a];
        if (qualitative) {
          const apex = f.apex,
            other = apex === o ? v : o,
            triangle: Triple = [apex, a, other];
          if (!nativeFace(triangle)) return null;
          s.add({ kind: 'relation.isosceles-nonorthogonal', triangle, vertex: at }, [
            nc(triangle),
            equality([apex, a], [apex, other]),
            ...(at === apex ? [{ kind: 'length-less' as const, first: [other, a] as LineRef, second: [apex, a] as LineRef }] : []),
          ]);
        } else
          s.add({ kind: 'relation.pythagoras-exclusion', at, a: at === o ? v : o, b: a }, [
            length(o, v),
            length(at, a),
            length(at === o ? v : o, a),
          ]);
        if (![reference, chord, witness].every((l) => s.contained(l, plane))) return null;
        s.add({ kind: 'relation.plane-nonorthogonal', normal: axis, reference, target: chord, witness, plane }, [
          orthogonalDemand(axis, reference),
          { kind: 'not-orthogonal-directions', first: axis, second: witness },
          { kind: 'not-parallel-directions', first: reference, second: chord },
          ...[reference, chord, witness].map((l) => contained(l, plane)),
        ]);
        // Either endpoint's connector is a section base parallel to the common axis.
        for (let i = 0; i < 2; i++) {
          const baseLine: LineRef = [first[i], second[i]];
          s.add({ kind: 'relation.nonorthogonal-transfer', first: baseLine, second: chord, reference: axis }, [
            { kind: 'not-orthogonal-directions', first: axis, second: chord },
            parallel(baseLine, axis),
          ]);
          excluded.push({ kind: 'not-orthogonal-directions', first: baseLine, second: chord });
        }
      }
      const bases: LineRef[] = [
        [first[0], second[0]],
        [first[1], second[1]],
      ];
      // Different directed shares make the other pair nonparallel by the converse of Thales;
      // the complete boundary and the pair of parallel connectors certify a strict trapezoid.
      s.add({ kind: 'section.thales-nonparallel', apex: o, first: reference, second: first }, [
        nc(firstTriangle),
        ...ds.slice(0, 2).map((d) => d!),
      ]);
      const scaleFacts: Claim[] = [];
      for (let i = 0; i < 2; i++) {
        const apex = i === 0 ? a : b,
          triangle: Triple = [apex, o, v];
        if (!nativeFace(triangle)) return null;
        const chord: LineRef = [first[i], second[i]];
        s.add({ kind: 'section.thales-converse', apex, first: axis, second: chord }, [nc(triangle), ds[i]!, ds[i + 2]!]);
        scaleFacts.push({ kind: 'directed-scale', first: chord, second: axis, scale: radSub(RAD_ONE, share(i, o)) });
      }
      s.add({ kind: 'parallel.transitive', first: bases[0], via: axis, second: bases[1] }, scaleFacts);
      s.add({ kind: 'relation.scaled-lengths-unequal', first: bases[0], second: bases[1], reference: axis }, scaleFacts);
      const facts: ClaimDemand[] = [
        parallel(bases[0], bases[1]),
        { kind: 'unequal-length', first: bases[0], second: bases[1] },
        { kind: 'unequal-length', first, second },
        ...excluded,
      ];
      s.add({ kind: 'section.shape', cycle: boundary.cycle, property: 'trapezoid' }, [
        { kind: 'convex-polygon', cycle: boundary.cycle },
        ...facts,
      ]);
      return s;
    }
  return null;
}
