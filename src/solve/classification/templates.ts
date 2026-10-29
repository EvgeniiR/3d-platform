/** Complete independently navigable teaching steps over a checked proof partition. */
import { tr } from '../../i18n/messages';
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { squareBipyramidEdges } from '../../geometry/squareBipyramid';
import { displayName, escapeName } from '../../math/format';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { relationChain } from '../helpers';
import type { Cue, Solution } from '../types';
import type { CentreBody } from './rules';
import type { ClassificationTarget } from './solve';

export function classificationRenderPolicy(): RenderPolicy {
  return {
    id: 'cube-centres-classification-v1',
    partition(p) {
      const stages = [
        'classification.cube-equator',
        'classification.cube-poles',
        'classification.bipyramid-boundary',
        'classification.cube-centre-edges',
        'classification.regular-octahedron',
      ];
      return stages.map((stage, i) =>
        p.applications
          .filter(
            (a) =>
              a.rule === stage ||
              (i === 0 && (a.rule === 'source.admit' || a.rule === 'construction.midpoint' || a.rule === 'structure.box-centre-frame')),
          )
          .map((a) => a.id),
      );
    },
    split: (block) => [block.applications.map((a) => a.id)],
  };
}

export function renderClassification(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  b: CentreBody,
  target: ClassificationTarget,
  originalPlan?: RenderPlan,
) {
  const policy = classificationRenderPolicy();
  const template: BlockTemplate = (block, naming) => {
    for (const app of block.applications) {
      const fragment = naming.forApplication(app.id);
      for (const id of app.introduces) fragment.point(id);
    }
    const used = new Set<string>(),
      p = (id: string) => {
        used.add(id);
        return naming.point(id);
      };
    for (const app of block.applications) for (const id of app.introduces) p(id);
    const segment = ([a, c]: LineRef, color: 'a' | 'b' | 'aux'): Cue => ({
      kind: 'segment',
      from: p(a).position,
      to: p(c).position,
      color,
    });
    const polygon = (ids: readonly string[], color: 'a' | 'b' | 'aux'): Cue => ({
      kind: 'polygon',
      points: ids.map((id) => p(id).position),
      color,
    });
    const eq = b.equator,
      poles = b.poles,
      stage = block.applications.at(-1)!.rule;
    const frame = (): Cue[] => [
      polygon(eq, 'a'),
      segment(poles, 'b'),
      { kind: 'point', at: p(b.centre).position, label: displayName(p(b.centre).name), color: 'aux' },
    ];
    let title: string, cues: Cue[];
    if (stage === 'classification.cube-equator') {
      title = tr('Квадрат центров боковых граней');
      cues = [polygon(eq, 'a'), segment([eq[0], eq[2]], 'aux'), segment([eq[1], eq[3]], 'aux'), segment(poles, 'b')];
    } else if (stage === 'classification.cube-poles') {
      title = tr('Две вершины по разные стороны квадрата');
      cues = frame();
    } else if (stage === 'classification.bipyramid-boundary') {
      title = tr('Полная граница двух пирамид');
      cues = [
        polygon([poles[0], eq[0], eq[1]], 'a'),
        polygon([poles[1], eq[0], eq[1]], 'b'),
        ...squareBipyramidEdges(eq, poles).map((e) => segment(e, 'aux')),
      ];
    } else if (stage === 'classification.cube-centre-edges') {
      title = tr('Рёбра — средние линии треугольников');
      const f = snapshot.figure;
      if (f?.kind !== 'box') throw Error('Missing cube');
      const [A, B, C] = f.top,
        vertex = f.bottom[1];
      cues = [
        polygon([A, B, C], 'aux'),
        polygon([vertex, A, C], 'a'),
        segment([eq[0], eq[1]], 'b'),
        segment([vertex, A], 'a'),
        segment([vertex, C], 'a'),
        { kind: 'angle', at: p(B).position, toward1: p(A).position, toward2: p(C).position, color: 'aux' },
      ];
    } else {
      title = tr('Признак правильного октаэдра');
      cues = [
        polygon([poles[0], eq[0], eq[1]], 'a'),
        polygon([poles[1], eq[0], eq[1]], 'b'),
        ...squareBipyramidEdges(eq, poles).map((e) => segment(e, 'aux')),
      ];
    }
    cues.push(
      ...[...used].map((id) => ({ kind: 'point' as const, at: p(id).position, label: displayName(p(id).name), color: 'aux' as const })),
    );
    return {
      title,
      note: tr('Используем данные условия и определения построений.'),
      lines: [`\\{${[...used].map((id) => escapeName(p(id).name)).join(',')}\\}`],
      cues,
      uses: [...used],
    };
  };
  const initial = originalPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, initial, template, {}, true);
  const label = polyhedronKindLabel({ code: 'regular-octahedron', vertices: 6, faces: 8, base: [], top: [], n: 0, apex: null });
  const solution: Solution = {
    method: 'synthetic',
    question: tr('Вид многогранника'),
    steps: [...rendered.steps],
    answerTex: relationChain(
      squareBipyramidEdges(b.equator, b.poles).map(([a, c]) =>
        [a, c].map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)).join(''),
      ),
      '=',
    ),
    answerText: tr('Многогранник {{0}} — {{1}}', [
      target.vertices.map((id) => displayName(snapshot.points[id].name ?? id)).join(''),
      label,
    ]),
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, rendered, plan };
}

/** The publication frame comes from checked applications, independently of source preparation or discovery. */
export function renderClassificationFromProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  target: ClassificationTarget,
  plan: RenderPlan,
) {
  const binding = proof.applications.find((app) => app.binding.kind === 'classification.regular-octahedron')?.binding;
  if (!binding || binding.kind !== 'classification.regular-octahedron') throw Error('Missing checked classification frame');
  return renderClassification(snapshot, proof, rules, binding, target, plan);
}
