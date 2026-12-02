import type { Claim, LineRef, Square } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { declarationPlaneEntries, nativeFaceIncidence, sourceDeclarationPlanes } from './definitionBoxPrism';
import { line, makeRule, orthogonal, result } from './pilotIncidence';

/** Any two antipodal pairs form a central square, whose opposite sides are equal and parallel; its diagonal lengths still require metric rules. */
export const definitionOctahedron = makeRule({
  id: 'definition.octahedron',
  theorem: {
    outputKinds: ['regular-polygon', 'square', 'orthogonal-directions', 'parallel-directions', 'equal-directed-segments', 'in-plane'],
    reads: [],
    outputs: (_binding) => {
      return undefined;
    },
    dependencies: (binding) => (binding.planes === undefined ? undefined : { points: [], planes: binding.planes }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    if (view.snapshot.figure?.kind === 'regular-octahedron')
      yield { kind: 'definition.octahedron', source: 'figure', planes: sourceDeclarationPlanes(view.snapshot) };
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    const figure = validateFigureSource(snapshot);
    if (binding.source !== 'figure' || figure?.kind !== 'regular-octahedron') return null;
    if (!declarationPlaneEntries(snapshot, binding.planes)) return null;
    const [a, b, c, d] = figure.equator,
      [north, south] = figure.poles;
    // Regular-octahedron symmetry makes the three antipodal diagonals equal, mutually
    // perpendicular and concurrent at their midpoints. Each pair bounds a square.
    // Keep the original equatorial declarations first, including their incidence slots.
    const cycles: readonly Square[] = [figure.equator, [north, a, south, c], [north, b, south, d]];
    const claims: Claim[] = [];
    for (const cycle of cycles) {
      claims.push({ kind: 'square', cycle }, { kind: 'regular-polygon', cycle }, ...nativeFaceIncidence(snapshot, cycle, binding.planes));
      for (let at = 0; at < 4; at++)
        claims.push(orthogonal(line(cycle[at], cycle[(at + 1) % 4]), line(cycle[(at + 1) % 4], cycle[(at + 2) % 4])));
      const [a, b, c, d] = cycle;
      for (const [first, second] of [
        [
          [a, b],
          [d, c],
        ],
        [
          [a, d],
          [b, c],
        ],
      ] as const satisfies readonly (readonly [LineRef, LineRef])[])
        claims.push({ kind: 'equal-directed-segments', first, second }, { kind: 'parallel-directions', first, second });
    }
    return result(...claims);
  },
});
