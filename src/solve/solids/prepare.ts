/** Original direct dimensions and complete native topology precede bounded search. */
import { vEq } from '../../math/vec3';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { Triple } from '../claim/types';
import { nativeMeasurePoints } from '../measures/recipes';
import { checkedFigureSource, createFigureSnapshot } from '../rules/figureSources';
import { FIGURE_TARGET, type SolveInput } from '../types';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { figureStructure } from '../planning/structure/figureStructure';
import type { SolidKind, SolidPreparation, SolidQuestion, SolidPlanner } from './types';

export function prepareSolidSource(
  kind: SolidKind,
  input: SolveInput,
):
  | Exclude<SolidPreparation, { readonly status: 'ready' }>
  | {
      readonly status: 'ready';
      readonly base: import('../claim/types').ProofSnapshot;
      readonly question: SolidQuestion;
      readonly context: import('../claim/types').ProofContext;
      readonly scene: NonNullable<SolveInput['scene']>;
      readonly selected: readonly string[];
      readonly native: readonly string[];
    } {
  if (kind !== 'solid-volume' && kind !== 'solid-surface-area') return { status: 'outside-framework', reason: 'kind' };
  if (input.method && input.method !== 'synthetic' && !(kind === 'solid-volume' && input.method === 'volume'))
    return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  if ((input.targets?.[kind] ?? FIGURE_TARGET) !== FIGURE_TARGET) return { status: 'outside-framework', reason: 'target' };
  if (Object.keys(input.unresolved ?? {}).length || Object.values(input.slots).some((points) => points.length))
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    source = checkedFigureSource(scene);
  if (!source) return { status: 'outside-framework', reason: 'source-mode' };
  const vertices = nativeMeasurePoints(source),
    cycle =
      source.kind === 'general-prism' || source.kind === 'general-pyramid'
        ? source.base.cycle
        : source.kind === 'box' || source.kind === 'regular-prism'
          ? source.bottom
          : source.kind === 'regular-pyramid'
            ? source.base
            : source.kind === 'regular-octahedron'
              ? source.equator
              : source.vertices.slice(1),
    triple = cycle.slice(0, 3) as unknown as Triple,
    carriers = Object.fromEntries(
      figureStructure(source).rings.map((ring) => {
        const points = ring.cycle.slice(0, 3) as unknown as Triple;
        return [planeId(points), { triple: points }];
      }),
    ),
    admitted = createFigureSnapshot(scene, vertices, { ...carriers, [planeId(triple)]: { triple } }, {}, 'definition-arena-v1'),
    base = admitted && ordinaryConstructorFrame(declareMetricSourcePlanes(admitted));
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  if (
    input.allPoints &&
    (new Set(input.allPoints.map((p) => p.id)).size !== input.allPoints.length ||
      vertices.some((id) => {
        const point = input.allPoints!.find((p) => p.id === id),
          exact = resolvePoint(base, id);
        return !point || !exact || !vEq(point.position, exact);
      }))
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const question: SolidQuestion = immutable({ kind, target: FIGURE_TARGET, vertices }),
    context = proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'perpendicularity',
      method: input.method ?? 'synthetic',
      allowBeyondSyllabus: false,
    });
  return immutable({ status: 'ready', question, context, base, scene, selected: vertices, native: vertices });
}

export function prepareSolid(kind: SolidKind, input: SolveInput, _planners?: readonly SolidPlanner[]): SolidPreparation {
  const admitted = prepareSolidSource(kind, input);
  if (admitted.status !== 'ready') return admitted;
  const source = admitted.base.figure!;
  return immutable({
    status: 'ready',
    question: admitted.question,
    context: admitted.context,
    source: admitted.base,
    plans: [],
    capability: {
      partition: stableKey([kind, source.kind, 'mode' in source ? source.mode : source.base.given.mode]),
      recipeIds: [],
    },
  });
}
