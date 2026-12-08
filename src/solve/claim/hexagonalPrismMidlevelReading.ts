/** Read the half-height construction together, before measuring the projected section. */
import { tr } from '../../i18n/messages';
import { radIsZero } from '../../math/rad';
import { vDot, vSub, type V3 } from '../../math/vec3';
import { displayName } from '../../math/format';
import { faceView } from '../stepViews';
import type { SolutionStep } from '../types';
import { hexagonalPrismMidlevelFrame } from '../rules/hexagonalPrismMidlevel';
import { sameLine } from '../rules/pilotIncidence';
import type { PresentationView } from '../planning/techniques/presentationView';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { RuleBinding } from './types';

export function hexagonalPrismMidlevelView(
  step: SolutionStep,
  binding: Extract<RuleBinding, { kind: 'section.hexagonal-prism-midlevel' }>,
  points: Readonly<Record<string, V3>>,
  names: Readonly<Record<string, string>>,
): SolutionStep {
  const {
    laterals: [[base, top]],
  } = hexagonalPrismMidlevelFrame(binding);
  const normal = vSub(points[top], points[base]);
  const name = binding.base.map((point) => displayName(names[point])).join('');
  return {
    ...step,
    view: faceView(normal, name, points[base]),
    // Keep spatial strokes as context without promising that an oblique
    // polygon on this card is shown in true shape from the base view.
    cues: step.cues.filter(
      (cue) => cue.kind !== 'polygon' || cue.points.every((point) => radIsZero(vDot(vSub(point, cue.points[0]), normal))),
    ),
  };
}

export function hexagonalPrismMidlevelGroups(view: PresentationView) {
  const strip = hexagonalPrismStripReading(view);
  if (strip) return view.stages([strip.trace], [strip.boundary], [strip.perpendicular], [strip.middle], [strip.height], [view.root]);
  if (view.root.binding.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [measure] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || measure?.binding.kind !== 'section.area-projection') return;
  const trace = view.parentsOf(boundary, 'in-plane').find(({ binding }) => binding.kind === 'section.hexagonal-prism-midlevel');
  if (trace?.binding.kind !== 'section.hexagonal-prism-midlevel') return;
  const { diagonal } = hexagonalPrismMidlevelFrame(trace.binding);
  const lead = view
    .parentsOf(boundary, 'in-plane')
    .find(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === diagonal[1]);
  const [planes] = view.parentsOf(measure, 'angle');
  const [linear] = planes ? view.parentsOf(planes, 'angle') : [];
  const [angle] = linear ? view.parentsOf(linear, 'angle') : [];
  const [base] = view.parentsOf(measure, 'polygon-area-sq');
  if (!lead || !base || linear?.binding.kind !== 'angle.linear-dihedral' || angle?.binding.kind !== 'angle.right-ratio') return;
  const geometry = view.parents(linear).filter(({ id }) => id !== angle.id);
  return view.stages([lead], [trace], [boundary], [base], geometry, [angle], [view.root]);
}

export function hexagonalPrismStripReading(view: PresentationView) {
  if (view.root.binding.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [measure] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || measure?.binding.kind !== 'section.area-trapezoid-strip') return;
  const trace = view.parentsOf(boundary, 'in-plane').find(({ binding }) => binding.kind === 'section.hexagonal-prism-midlevel');
  if (trace?.binding.kind !== 'section.hexagonal-prism-midlevel') return;
  const { level } = hexagonalPrismMidlevelFrame(trace.binding);
  if (!sameLine(level, measure.binding.bases[1])) return;
  const { transversal } = measure.binding;
  const perpendicular = view
    .parentsOf(measure, 'orthogonal-directions')
    .find(({ binding }) => binding.kind === 'perpendicular.three' && sameLine([binding.point, binding.foot], transversal));
  const lengths = view.parentsOf(measure, 'length-sq');
  const middle = lengths.find(({ binding }) => binding.kind === 'metric.equal-segment' && sameLine(binding.second, level));
  const height = lengths.find(({ binding }) => binding.kind === 'metric.pythagoras' && sameLine([binding.a, binding.b], transversal));
  if (perpendicular && middle && height) return { trace, boundary, perpendicular, middle, height };
}

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
};

export function hexagonalPrismMidlevelReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  names: Names,
) {
  const trace = node.inferences.find(({ binding }) => binding.kind === 'section.hexagonal-prism-midlevel');
  if (trace?.binding.kind !== 'section.hexagonal-prism-midlevel') return;
  const { midpoint, diagonal, mirrored, axis, level, laterals } = hexagonalPrismMidlevelFrame(trace.binding);
  const transfer = trace.premises
    .map(({ evidence }) => inferences.get(evidence.app)?.binding)
    .find((binding) => binding?.kind === 'section.direction-transfer');
  const { plain, polygon } = names;
  const side = [trace.binding.base[0], trace.binding.base[1]] as const;
  const along = transfer?.kind === 'section.direction-transfer' ? transfer.reference : axis;
  return {
    title: tr('След на полувысоте'),
    note: tr(
      'Середина {{0}} отрезка {{1}} лежит в секущей плоскости на полувысоте. Ось {{2}} меняет местами {{3}} и {{4}}, поэтому проекция {{0}} лежит на {{2}}. Диаметр {{2}} параллелен стороне {{5}} правильного шестиугольника. След через {{0}} параллельно {{10}} проходит над {{2}} и встречает рёбра {{6}} и {{7}} в серединах {{8}} и {{9}}.',
      [
        plain([midpoint]),
        plain(diagonal),
        plain(axis),
        plain([mirrored[0]]),
        plain([mirrored[1]]),
        plain(side),
        plain(laterals[1]),
        plain(laterals[2]),
        plain([level[0]]),
        plain([level[1]]),
        plain(along),
      ],
    ),
    lines: [
      polygon([diagonal[0], midpoint]) + '=' + polygon([midpoint, diagonal[1]]),
      [polygon(level), polygon(axis), polygon(side), ...(along === axis ? [] : [polygon(along)])].join('\\parallel '),
      laterals
        .slice(1)
        .map(([a, b], i) => polygon([a, level[i]]) + '=' + polygon([level[i], b]))
        .join(',\\quad '),
    ],
  };
}
