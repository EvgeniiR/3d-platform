/** Complete independently navigable teaching steps over a checked proof partition. */
import { tr } from '../../i18n/messages';
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { squareBipyramidEdges } from '../../geometry/squareBipyramid';
import { displayName, escapeName, radToTex, rootValue } from '../../math/format';
import { radDiv, radFromInt, radMul, radSquare } from '../../math/rad';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { relationChain } from '../helpers';
import type { Cue, Solution } from '../types';
import type { CentreBody } from './rules';
import type { ClassificationTarget } from './solve';

export function renderClassification(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  b: CentreBody,
  target: ClassificationTarget,
) {
  const policy: RenderPolicy = {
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
  const template: BlockTemplate = (block, naming) => {
    for (const app of block.applications) {
      const fragment = naming.forApplication(app.id);
      for (const id of app.introduces) fragment.point(id);
    }
    const used = new Set<string>(),
      p = (id: string) => {
        used.add(id);
        return naming.point(id);
      },
      t = (id: string) => escapeName(p(id).name),
      line = (a: string, c: string) => `${t(a)}${t(c)}`;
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
    let title: string, note: string, lines: string[], cues: Cue[];
    if (stage === 'classification.cube-equator') {
      title = tr('Квадрат центров боковых граней');
      note = tr(
        'Пусть {{0}} — середина отрезка между центрами оснований. Переносы между противоположными гранями куба показывают: диагонали четырёх боковых центров равны ребру куба, перпендикулярны и делятся точкой {{0}} пополам. Поэтому это квадрат.',
        [displayName(p(b.centre).name)],
      );
      const f = snapshot.figure;
      if (f?.kind !== 'box') throw Error('Missing cube');
      const a = radToTex(f.edges[0]);
      lines = [
        `${line(eq[0], eq[2])}=${line(eq[1], eq[3])}=${a}`,
        `${line(eq[0], eq[2])}\\perp ${line(eq[1], eq[3])}`,
        `${line(eq[0], b.centre)}=${line(b.centre, eq[2])}`,
        `${line(eq[1], b.centre)}=${line(b.centre, eq[3])}`,
      ];
      cues = [polygon(eq, 'a'), segment([eq[0], eq[2]], 'aux'), segment([eq[1], eq[3]], 'aux'), segment(poles, 'b')];
    } else if (stage === 'classification.cube-poles') {
      title = tr('Две вершины по разные стороны квадрата');
      note = tr(
        'Отрезок центров оснований перпендикулярен параллельным основаниям и центральному квадрату. Его середина — центр квадрата; концы лежат строго по разные стороны его плоскости. Отрезок пересекает внутренность квадрата.',
      );
      lines = [
        `${line(...poles)}\\perp(${eq.map(t).join('')})`,
        `${line(poles[0], b.centre)}=${line(b.centre, poles[1])}`,
        `${t(b.centre)}\\in(${eq.map(t).join('')})`,
      ];
      cues = frame();
    } else if (stage === 'classification.bipyramid-boundary') {
      title = tr('Полная граница двух пирамид');
      note = tr(
        'Две вершины лежат на нормали через внутренний центр квадрата. Каждая боковая грань опорная: вторая вершина лежит за центром с внутренней стороны её плоскости. Отрезки между двумя пирамидами пересекают квадрат, поэтому пирамиды составляют выпуклое тело; их восемь треугольников — вся граница.',
      );
      lines = ['V=6,\\quad F=8', 'E=12,\\quad \\deg(v)=4'];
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
        vertex = f.bottom[1],
        e = line(eq[0], eq[1]),
        diagonal = line(A, C),
        a = radToTex(f.edges[0]),
        value = radDiv(radSquare(f.edges[0]), radFromInt(2))!;
      note = tr(
        'Два соседних центра — середины диагоналей граней из общей вершины куба. Соединяющий их отрезок — средняя линия треугольника и равен половине диагонали другой грани. Все двенадцать рёбер получаются одинаково из равных прямоугольных треугольников.',
      );
      lines = [
        `${diagonal}^2=${line(A, B)}^2+${line(B, C)}^2`,
        `${diagonal}^2=2\\cdot(${a})^2=${radToTex(radMul(radFromInt(2), radSquare(f.edges[0])))}`,
        `${e}=\\dfrac{${diagonal}}{2}`,
        `${e}^2=\\dfrac{(${a})^2}{2}=${radToTex(value)}`,
        `${e}=${rootValue(value).tex}`,
      ];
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
      note = tr(
        'Доказана полная выпуклая граница: восемь равносторонних треугольников, двенадцать равных рёбер и по четыре ребра в каждой вершине. Это правильный октаэдр.',
      );
      lines = ['V=6,\\quad E=12,\\quad F=8', `${line(eq[0], eq[1])}=${line(poles[0], eq[0])}=${line(poles[1], eq[0])}`];
      cues = [
        polygon([poles[0], eq[0], eq[1]], 'a'),
        polygon([poles[1], eq[0], eq[1]], 'b'),
        ...squareBipyramidEdges(eq, poles).map((e) => segment(e, 'aux')),
      ];
    }
    cues.push(
      ...[...used].map((id) => ({ kind: 'point' as const, at: p(id).position, label: displayName(p(id).name), color: 'aux' as const })),
    );
    if (note.length > 340 || lines.length > 9) throw Error('Classification block exceeds envelope');
    return { title, note, lines, cues, uses: [...used] };
  };
  const plan = buildRenderPlan(snapshot, proof, rules, { policy }),
    rendered = renderProof(snapshot, proof, plan, template);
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
