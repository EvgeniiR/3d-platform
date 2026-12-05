/** Open ordered theorem ports; original rule checks remain the mathematical authority. */
import { canonicalLine, stableKey } from '../claim/identity';
import { figureFaces, tetrahedronEdges } from '../claim/sectionTruth';
import type { BackwardObligation, Claim, ClaimPattern, ProofSnapshot, RuleBinding, Square, Tetra, Triple } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { definitionExistence } from './definitionExistence';
import { pyramidPartVertices, volumePartVertices } from './partVertices';
import { prismLateralFace } from './bodyShapeFrames';
const sameLine = (a: readonly [string, string], b: readonly [string, string]) =>
  stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
const line = (a: string, b: string) => canonicalLine([a, b]);
const partition = (tetra: Tetra, cut: Triple): Claim => ({ kind: 'tetrahedron-partition', tetra, cut });
const open = (binding: RuleBinding, premises: readonly ClaimPattern[]): BackwardObligation => ({ binding, premises, conditions: [] });

/** Each edge must be a diagonal of a different native face. Square status is a separate theorem premise. */
export function tetrahedronDiagonalFaces(figure: ProofSnapshot['figure'], vertices: Tetra): readonly Square[] | undefined {
  if (figure?.kind !== 'box' || new Set(vertices).size !== 4) return;
  const faces = figureFaces(figure) as readonly Square[];
  const carriers = tetrahedronEdges(vertices).map(([first, last]) =>
    faces.find((face) => {
      const at = face.indexOf(first);
      return at >= 0 && face[(at + 2) % 4] === last;
    }),
  );
  if (carriers.some((face) => !face) || new Set(carriers).size !== faces.length) return;
  return carriers as readonly Square[];
}
export function volumePartOutputs(binding: RuleBinding): readonly ClaimPattern[] {
  switch (binding.kind) {
    case 'volume.selected-tetrahedron':
      return [{ kind: 'polyhedron-volume-sq', vertices: binding.tetra }];
    case 'volume.tetrahedron-cut': {
      const vertices = volumePartVertices(binding.tetra, binding.cut);
      return [partition(binding.tetra, binding.cut), { kind: 'volume-ratio', numerator: vertices.small, denominator: vertices.whole }];
    }
    case 'volume.partition-ratio': {
      const vertices = volumePartVertices(binding.tetra, binding.cut);
      return [{ kind: 'volume-ratio', numerator: vertices[binding.numerator], denominator: vertices[binding.denominator] }];
    }
    case 'volume.part-scale':
      return [{ kind: 'polyhedron-volume-sq', vertices: binding.target }];
    case 'volume.ratio-identity':
      return [{ kind: 'volume-ratio', numerator: binding.vertices, denominator: binding.vertices }];
    default:
      return [];
  }
}

/** The partition's definition ports are shared by inverse discovery and the original ordered checker. */
function volumeCutDefinitionPremises(snapshot: ProofSnapshot, tetra: Tetra, cut: Triple): readonly Claim[] | null {
  if (tetra.length !== 4 || cut.length !== 3) return null;
  const divisions = cut.map((point, at) => {
    const definition = snapshot.points[point]?.definition;
    return (
      definition &&
      definitionWitnesses(point, definition).find(
        (claim) => claim.kind === 'division' && sameLine([claim.a, claim.b], [tetra[0], tetra[at + 1]]),
      )
    );
  });
  return divisions.every((claim): claim is Claim => !!claim) ? divisions : null;
}

/** Original theorem packages expose open hypotheses; a role adapter never supplies a completed proof chain. */
export function* volumePartObligations(snapshot: ProofSnapshot, binding: RuleBinding, spend: () => boolean): Iterable<BackwardObligation> {
  if (!spend()) return;
  switch (binding.kind) {
    case 'volume.selected-tetrahedron':
      yield open(binding, [{ kind: 'tetra-volume-sq', tetra: binding.tetra }]);
      return;
    case 'volume.tetrahedron-cut': {
      const premises = volumeCutDefinitionPremises(snapshot, binding.tetra, binding.cut);
      if (premises) yield open(binding, premises);
      return;
    }
    case 'volume.partition-ratio': {
      const vertices = volumePartVertices(binding.tetra, binding.cut);
      yield open(binding, [
        partition(binding.tetra, binding.cut),
        { kind: 'volume-ratio', numerator: vertices.small, denominator: vertices.whole },
      ]);
      return;
    }
    case 'volume.part-scale':
      for (const measured of [
        ...(binding.whole.length === 4 ? [{ kind: 'tetra-volume-sq' as const, tetra: binding.whole as Tetra }] : []),
        { kind: 'solid-volume-sq' as const, vertices: binding.whole },
        { kind: 'polyhedron-volume-sq' as const, vertices: binding.whole },
      ]) {
        if (!spend()) return;
        yield open(binding, [{ kind: 'volume-ratio', numerator: binding.target, denominator: binding.whole }, measured]);
      }
      return;
    case 'volume.ratio-identity':
      for (const premises of definitionExistence(snapshot, binding.vertices, spend)) yield open(binding, premises);
      return;
  }
}

export function pyramidPartOutputs(binding: RuleBinding): readonly ClaimPattern[] {
  if (binding.kind === 'volume.pyramid-whole') return [{ kind: 'polyhedron-volume-sq', vertices: [binding.apex, ...binding.base] }];
  if (binding.kind !== 'volume.pyramid-cut' && binding.kind !== 'volume.pyramid-partition-ratio') return [];
  const vertices = pyramidPartVertices(binding.apex, binding.base, binding.cut);
  return binding.kind === 'volume.pyramid-cut'
    ? [
        { kind: 'pyramid-partition', apex: binding.apex, base: binding.base, cut: binding.cut },
        { kind: 'volume-ratio', numerator: vertices.small, denominator: vertices.whole },
      ]
    : [{ kind: 'volume-ratio', numerator: vertices[binding.numerator], denominator: vertices[binding.denominator] }];
}
/** The native common-share theorem owns both its exact division ports and its inverse requests. */
export function* pyramidPartObligations(snapshot: ProofSnapshot, binding: RuleBinding, spend: () => boolean): Iterable<BackwardObligation> {
  if (!spend()) return;
  if (binding.kind === 'volume.pyramid-whole')
    yield { binding, premises: [{ kind: 'solid-volume-sq', vertices: [binding.apex, ...binding.base] }], conditions: [] };
  else if (binding.kind === 'volume.pyramid-cut') {
    const premises = binding.cut.map((point, at) => {
      const definition = snapshot.points[point]?.definition;
      return (
        definition &&
        definitionWitnesses(point, definition).find(
          (claim) => claim.kind === 'division' && sameLine([claim.a, claim.b], [binding.apex, binding.base[at]]),
        )
      );
    });
    if (premises.every((claim): claim is Claim => !!claim)) yield { binding, premises, conditions: [] };
  } else if (binding.kind === 'volume.pyramid-partition-ratio') {
    const vertices = pyramidPartVertices(binding.apex, binding.base, binding.cut);
    yield {
      binding,
      premises: [
        { kind: 'pyramid-partition', apex: binding.apex, base: binding.base, cut: binding.cut },
        { kind: 'volume-ratio', numerator: vertices.small, denominator: vertices.whole },
      ],
      conditions: [],
    };
  }
}
const inPlane = (points: readonly string[], plane: string): Claim[] =>
  [...new Set(points)].map((point) => ({ kind: 'in-plane' as const, point, plane }));
export const prismPremises = (b: Extract<RuleBinding, { kind: 'body.prism' }>, nondegenerate: ClaimPattern): readonly ClaimPattern[] => [
  nondegenerate,
  ...b.base.slice(0, -1).map((point, at): ClaimPattern => ({
    kind: 'equal-directed-segments',
    first: [point, b.base[at + 1]],
    second: [b.top[at], b.top[at + 1]],
  })),
  ...inPlane(b.base, b.basePlane),
  { kind: 'line-perp-plane', line: line(b.top[0], b.base[0]), plane: b.basePlane },
];
export const pyramidPremises = (
  b: Extract<RuleBinding, { kind: 'body.pyramid' }>,
  nondegenerate: ClaimPattern,
): readonly ClaimPattern[] => [
  nondegenerate,
  ...inPlane([...b.base, b.foot], b.basePlane),
  { kind: 'line-perp-plane', line: line(b.apex, b.foot), plane: b.basePlane },
];
/** A role adapter opens these theorem-owned schemas; numerical geometry supplies no evidence. */
export function* selectedBodyObligations(binding: RuleBinding): Iterable<BackwardObligation> {
  const emit = (premises: readonly ClaimPattern[]): BackwardObligation => ({ binding, premises, conditions: [] });
  if (binding.kind === 'body.prism' || binding.kind === 'body.pyramid') {
    const base = binding.base;
    const candidates: ClaimPattern[] =
      base.length === 3
        ? [
            { kind: 'noncollinear', triangle: base as unknown as readonly [string, string, string] },
            { kind: 'polygon-area-sq', cycle: base },
          ]
        : [{ kind: 'convex-polygon', cycle: base }];
    for (const nondegenerate of candidates)
      yield emit(binding.kind === 'body.prism' ? prismPremises(binding, nondegenerate) : pyramidPremises(binding, nondegenerate));
  } else if (binding.kind === 'body.regular-tetrahedron') {
    if (binding.squareFaces) {
      yield emit(binding.squareFaces.map((cycle) => ({ kind: 'square', cycle })));
      return;
    }
    yield emit(
      binding.vertices.flatMap((a, at) =>
        binding.vertices.slice(at + 1).map((b): ClaimPattern => ({ kind: 'length-sq', segment: line(a, b) })),
      ),
    );
  } else if (binding.kind === 'area.prism-faces')
    yield emit([
      { kind: 'prism-body', base: binding.base, top: binding.top },
      { kind: 'polygon-area-sq', cycle: binding.base },
      ...binding.base.map((a, at): ClaimPattern => ({ kind: 'length-sq', segment: line(a, binding.base[(at + 1) % binding.base.length]) })),
      { kind: 'length-sq', segment: line(binding.base[0], binding.top[0]) },
    ]);
}
export function selectedBodyOutputs(binding: RuleBinding): readonly ClaimPattern[] {
  if (binding.kind === 'body.prism') return [{ kind: 'prism-body', base: binding.base, top: binding.top }];
  if (binding.kind === 'body.pyramid') return [{ kind: 'pyramid-body', base: binding.base, apex: binding.apex }];
  if (binding.kind === 'body.regular-tetrahedron')
    return [{ kind: 'polyhedron-kind', vertices: binding.vertices, value: 'regular-tetrahedron' }];
  if (binding.kind === 'area.prism-faces')
    return [
      { kind: 'polygon-area-sq', cycle: binding.top },
      ...binding.base.map((_, at): ClaimPattern => ({ kind: 'polygon-area-sq', cycle: prismLateralFace(binding.base, binding.top, at) })),
    ];
  return [];
}

/** Explicit operand footprints of these declarations; unknown bindings stay conservative. */
export function partBindingDependencies(binding: RuleBinding): import('../claim/types').ObjectDependencies | undefined {
  switch (binding.kind) {
    case 'volume.selected-tetrahedron':
      return { points: binding.tetra, planes: [] };
    case 'volume.tetrahedron-cut':
    case 'volume.partition-ratio':
      return { points: [...binding.tetra, ...binding.cut], planes: [] };
    case 'volume.part-scale':
      return { points: [...binding.target, ...binding.whole], planes: [] };
    case 'volume.ratio-identity':
      return { points: binding.vertices, planes: [] };
    case 'body.regular-tetrahedron':
      return { points: [...new Set([...binding.vertices, ...(binding.squareFaces?.flat() ?? [])])], planes: [] };
    case 'volume.pyramid-whole':
      return { points: [binding.apex, ...binding.base], planes: [] };
    case 'volume.pyramid-cut':
    case 'volume.pyramid-partition-ratio':
      return { points: [binding.apex, ...binding.base, ...binding.cut], planes: [] };
    case 'body.prism':
      return { points: [...binding.base, ...binding.top], planes: [binding.basePlane] };
    case 'body.pyramid':
      return { points: [...binding.base, binding.apex, binding.foot], planes: [binding.basePlane] };
    case 'area.prism-faces':
      return { points: [...binding.base, ...binding.top], planes: [] };
    default:
      return undefined;
  }
}
