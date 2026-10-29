/** Source-only admission for distance consumers; theorem discovery never participates in eligibility. */
import { vEq } from '../../math/vec3';
import { immutable } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePoint } from '../claim/truth';
import type { FigureSource, PlaneRecord, ProofContext, ProofSnapshot } from '../claim/types';
import { authoredFigureDefinition, checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { Pt, SolveInput } from '../types';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';

export interface OrdinaryDistanceSource {
  readonly status: 'ready';
  readonly source: ProofSnapshot;
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly figure: FigureSource;
  readonly scene: NonNullable<SolveInput['scene']>;
  readonly selected: readonly string[];
  readonly native: readonly string[];
}
export type OrdinaryDistanceSourceResult =
  | OrdinaryDistanceSource
  | { readonly status: 'invalid-input'; readonly reason: 'definitions' | 'point-mismatch' }
  | { readonly status: 'outside-framework'; readonly reason: 'source-mode' | 'closure' };

export function admitOrdinaryDistanceSource(
  input: SolveInput,
  points: readonly Pt[],
  planes: Readonly<Record<string, PlaneRecord>>,
  generalSources: boolean,
): OrdinaryDistanceSourceResult {
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    figure = checkedFigureSource(scene, planes);
  if (!figure || (!generalSources && (figure.kind === 'general-prism' || figure.kind === 'general-pyramid')))
    return { status: 'outside-framework', reason: 'source-mode' };
  const native = figureVertices(figure),
    selected = [...new Set(points.map((point) => point.id))].sort();
  const closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return { status: 'invalid-input', reason: 'definitions' };
  for (const id of closure)
    if (!native.includes(id) && !authoredFigureDefinition(scene, closure, figure, id))
      return { status: 'outside-framework', reason: 'closure' };
  const snapshot = createFigureSnapshot(scene, selected, planes, {}, 'definition-arena-v1');
  if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
  for (const point of points) {
    const exact = resolvePoint(snapshot, point.id);
    if (!exact || !vEq(exact, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const source = ordinaryConstructorFrame(declareMetricSourcePlanes(snapshot));
  if (!source) return { status: 'invalid-input', reason: 'definitions' };
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method: input.method === 'volume' ? 'volume' : 'synthetic',
    allowBeyondSyllabus: false,
  });
  return immutable({ status: 'ready', source, base: source, context, figure, scene, selected, native });
}
