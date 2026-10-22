/** Reusable theorem fragments print new conclusions once, retaining their checked arithmetic. */
import { factKey } from '../claim/identity';
import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radEq, radFromRat, radMul } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

const HALF = radFromRat(rat(1n, 2n));
const MIDLINE_NOTE = 'Отрезок, соединяющий середины двух сторон треугольника, параллелен третьей стороне и равен её половине.';
const HALF_NOTE = 'Середина делит отрезок на две равные части; каждая часть составляет половину всего отрезка.';
export function sectionIsMidline(app: Application): boolean {
  return app.binding.kind === 'section.thales-converse' && app.outputs.some((c) => c.kind === 'directed-scale' && radEq(c.scale, HALF));
}
/**
 * The checked relation concerns directions. When both carriers hold the same named point, the second segment lies on the
 * first line (uniqueness of the parallel through that point): the card shows that point on the line, as the scalar renderer does.
 * `undefined` means there is no such point to show; `null` means the carriers share no point.
 */
function transferCollinear(app: Application): string | null | undefined {
  const b = app.binding;
  if (b.kind !== 'parallel.perpendicular-transfer' || !b.first.some((point) => b.second.includes(point))) return null;
  return b.second.find((point) => !b.first.includes(point));
}
function semanticNote(app: Application): string | undefined {
  if (sectionIsMidline(app)) return MIDLINE_NOTE;
  const collinear = transferCollinear(app);
  if (collinear !== null && app.binding.kind === 'parallel.perpendicular-transfer')
    return collinear
      ? 'Указанные точки лежат на одной прямой, поэтому прямой угол с её направлением сохраняется.'
      : 'Отрезки совпадают, поэтому прямой угол с их направлением сохраняется.';
  if (app.binding.kind === 'section.division-scale' && app.outputs.some((c) => c.kind === 'directed-scale' && radEq(c.scale, HALF)))
    return HALF_NOTE;
  return NOTES[app.rule];
}
const NOTES: Readonly<Record<string, string>> = {
  'section.thales': 'Параллельный отрезок отсекает на двух сторонах треугольника одинаковые направленные доли.',
  'section.noncollinear': 'Три различные вершины выпуклого многоугольника не лежат на одной прямой.',
  'section.nonparallel': 'Две стороны невырожденного треугольника имеют непараллельные направления.',
  'parallel.perpendicular-transfer':
    'Направления отрезков параллельны, поэтому перпендикулярность к одному направлению переносится на другое.',
  'perpendicular.three':
    'Прямая в плоскости перпендикулярна проекции наклонной, поэтому по теореме о трёх перпендикулярах она перпендикулярна и самой наклонной.',
  'incidence.noncollinear-plane':
    'Прямая через две точки плоскости лежит в этой плоскости. Третья точка вне плоскости не может лежать на этой прямой.',
  'position.division-outside':
    'Прямая через точку плоскости и внешнюю точку пересекает плоскость только в первой точке. Ненулевая доля исключает эту точку.',
  'section.division-scale': 'Направленная доля задаёт вектор до точки; оставшаяся доля равна единице минус эта доля.',
  'section.scale-compose':
    'Сравниваем оба отрезка с одним и тем же отрезком: установленные отношения длин и направления дают указанное равенство или отношение.',
  'section.thales-converse': 'Равные направленные доли на двух сторонах треугольника задают параллельный отрезок с тем же коэффициентом.',
  'section.parallelogram':
    'Равные сонаправленные противоположные стороны невырожденного четырёхугольника определяют параллелограмм; обе пары его противоположных сторон равны и параллельны.',
  'section.direction-contained': 'Вектор вдоль прямой в плоскости параллелен этой плоскости.',
  'section.direction-transfer': 'Параллельные векторы имеют одно направление относительно плоскости.',
  'section.parallel-membership': 'Эта параллель через точку плоскости лежит в ней.',
  'parallel.transitive': 'Если два ненулевых направления параллельны одному и тому же направлению, то они параллельны между собой.',
  'parallel.on-line': 'Две доказанные различные точки на прямой определяют её направление.',
  'perpendicular.parallel-normal': 'Прямая, параллельная перпендикуляру к плоскости, также перпендикулярна этой плоскости.',
  'projection.foot-plane':
    'Точка лежит в плоскости, а соединяющая её с исходной точкой прямая перпендикулярна плоскости. Значит, это основание перпендикуляра.',
};
export function sectionSemanticBlockNotes(apps: readonly Application[]) {
  const rules = new Set<string>(apps.map((app) => app.rule));
  const overrides: { rules: ReadonlySet<string>; note: string; bound: number }[] = [];
  if (
    ['position.native-outside', 'position.division-outside', 'incidence.noncollinear-plane', 'section.thales-converse'].every((rule) =>
      rules.has(rule),
    )
  )
    overrides.push({
      rules: new Set(['position.native-outside', 'position.division-outside', 'incidence.noncollinear-plane', 'section.thales-converse']),
      note: 'Вершина вне грани не лежит в её плоскости; ненулевая доля от точки плоскости к внешней точке также вне плоскости. Поэтому две точки плоскости и эта точка задают треугольник. Равные доли на его сторонах дают параллельный отрезок.',
      bound: 290,
    });
  if (rules.has('projection.foot-plane'))
    overrides.push({
      rules: new Set(['parallel.on-line', 'perpendicular.parallel-normal', 'projection.foot-plane']),
      note: 'Указанные отрезки лежат на прямых, перпендикулярных плоскости. Их концы в этой плоскости являются ортогональными проекциями исходных точек.',
      bound: 160,
    });
  if (
    ['section.thales-converse', 'section.division-scale', 'section.scale-compose', 'section.parallelogram'].every((rule) => rules.has(rule))
  )
    overrides.push({
      rules: new Set(['section.thales-converse', 'section.division-scale', 'section.scale-compose', 'section.parallelogram']),
      note: 'Равные доли на сторонах треугольника дают подобные треугольники и параллельный отрезок. Направленные коэффициенты перемножаем с учётом знака. Равные сонаправленные противоположные стороны определяют параллелограмм и его вторую пару сторон.',
      bound: 280,
    });
  if (
    !rules.has('section.thales-converse') &&
    ['position.native-outside', 'position.division-outside', 'incidence.noncollinear-plane'].every((rule) => rules.has(rule))
  )
    overrides.push({
      rules: new Set(['position.native-outside', 'position.division-outside', 'incidence.noncollinear-plane']),
      note: 'Вершина выпуклого многогранника вне грани лежит вне её плоскости. Точка с ненулевой долей на прямой от точки плоскости к внешней точке также лежит вне плоскости; вместе с двумя её точками она задаёт невырожденный треугольник.',
      bound: 260,
    });
  if (['perpendicular.three', 'angle.linear-dihedral', 'angle.planes'].every((rule) => rules.has(rule)))
    overrides.push({
      rules: new Set(['perpendicular.three', 'angle.linear-dihedral', 'angle.planes']),
      note: 'По теореме о трёх перпендикулярах обе стороны построенного угла перпендикулярны линии пересечения плоскостей. Этот угол — линейный угол двугранного угла; угол между плоскостями является меньшим из двух смежных линейных углов.',
      bound: 280,
    });
  if (['construction.parallel-intersection', 'section.thales', 'section.parallel-membership'].every((rule) => rules.has(rule)))
    overrides.push({
      rules: new Set(['construction.parallel-intersection', 'section.thales', 'section.parallel-membership']),
      note: 'Через каждую найденную точку проводим указанную параллель до следующей грани. Теорема Фалеса определяет доли на рёбрах; параллели через точки секущей плоскости лежат в ней.',
      bound: 190,
    });
  return overrides;
}
/** Exact locale-independent bounds for semantic explanations that replace the scalar renderer. */
export function sectionSemanticNoteEnvelope(app: Application, proof: ReplayedProof): number | null {
  if (sectionSemanticProfile(app, proof) === null) return null;
  if (sectionIsMidline(app)) return 110;
  if (semanticNote(app) === HALF_NOTE) return 90;
  if (app.rule === 'section.scale-compose') return 130;
  return null;
}
export function sectionSemanticNoteKey(app: Application): string | null {
  if (app.rule === 'source.admit' && app.outputs.every((claim) => claim.kind === 'length-sq')) return 'literal-given-lengths';
  if (app.rule === 'section.native-face') return 'native-convex-faces';
  if (app.rule === 'regular.hexagon-directions' || app.rule === 'regular.hexagon-centre-directions') return 'regular-hexagon-directions';
  if (app.binding.kind === 'regular.radius') return `radius:${factKey({ kind: 'regular-polygon', cycle: app.binding.cycle })}`;
  return semanticNote(app) ?? null;
}
function needed(app: Application, proof: ReplayedProof): readonly Claim[] {
  const indices = new Set(
    proof.applications.flatMap((consumer) => consumer.premises.filter((ref) => ref.app === app.id).map((ref) => ref.output)),
  );
  if (proof.root.app === app.id) indices.add(proof.root.output);
  return app.outputs.filter((_, at) => indices.has(at));
}
function compositionNumbers(app: Application, proof: ReplayedProof) {
  const b = app.binding;
  if (b.kind !== 'section.scale-compose') return null;
  const inputs = app.premises.map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output]);
  const coefficient = (first: LineRef, second: LineRef) => {
    for (const c of inputs)
      if (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') {
        const value = directedScaleValue(c, first, second);
        if (value) return value;
      }
    throw Error('Semantic scale composition needs both retained coefficients');
  };
  const first = radAbs(coefficient(b.first, b.via)),
    second = radAbs(coefficient(b.via, b.second));
  const product = radMul(first, second);
  // Unit transfer and reciprocal cancellation are the same geometric comparison, not a new calculation row.
  return radEq(first, RAD_ONE) || radEq(second, RAD_ONE) || radEq(product, RAD_ONE) ? null : { first, second, product };
}
export function sectionSemanticProfile(app: Application, proof: ReplayedProof): number | null {
  if (!(app.rule in NOTES)) return null;
  // Multiterm coefficients keep the full scalar-fragment renderer and its own envelope.
  if (
    [...app.outputs, ...app.premises.map((ref) => proof.applications.find((a) => a.id === ref.app)!.outputs[ref.output])].some(
      (c) =>
        (c.kind === 'directed-scale' && (c.scale.terms.length > 1 || radToTex(c.scale).length > 32)) ||
        (c.kind === 'division' && (c.t.terms.length > 1 || radToTex(c.t).length > 32)),
    )
  )
    return null;
  switch (app.rule) {
    case 'section.noncollinear':
    case 'section.nonparallel':
      return proof.root.app === app.id ? 1 : 0;
    case 'section.scale-compose':
      return needed(app, proof).length + (compositionNumbers(app, proof) ? 1 : 0);
    case 'section.thales-converse':
      return 2;
    case 'parallel.on-line':
    case 'section.direction-contained':
      return 0;
    case 'parallel.perpendicular-transfer':
      return transferCollinear(app) ? 2 : 1;
    case 'perpendicular.three':
    case 'incidence.noncollinear-plane':
    case 'position.division-outside':
    case 'section.parallel-membership':
    case 'section.parallelogram':
    case 'perpendicular.parallel-normal':
    case 'projection.foot-plane':
      return 1;
    default:
      return needed(app, proof).length;
  }
}

export function createSectionSemanticTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, _math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionSemanticProfile(app, proof) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Semantic section fragment is outside its checked proof');
    const g = createSectionGeometry(context),
      binding = app.binding;
    const outputs = needed(app, proof);
    let title = tr('Направленные отношения');
    switch (binding.kind) {
      case 'section.thales':
        title = tr('Теорема Фалеса');
        outputs.forEach(g.claim);
        break;
      case 'section.noncollinear':
      case 'section.nonparallel':
        if (proof.root.app === app.id) outputs.forEach(g.claim);
        else
          for (const c of outputs) {
            if (c.kind === 'noncollinear') c.triangle.forEach(g.names.plain);
            if (c.kind === 'not-parallel-directions') [...c.first, ...c.second].forEach(g.names.plain);
          }
        break;
      case 'parallel.perpendicular-transfer':
        title = tr('Перпендикулярные направления');
        {
          const other = transferCollinear(app);
          if (other) g.add(`${g.names.tex(other)}\\in (${g.segment(binding.first)})`);
        }
        g.add(`${g.segment(binding.normal)}\\perp ${g.segment(binding.second)}`);
        break;
      case 'perpendicular.three':
        title = tr('Теорема о трёх перпендикулярах');
        g.add(`${g.segment([binding.point, binding.foot])}\\perp ${g.segment(binding.line)}`);
        break;
      case 'incidence.noncollinear-plane':
        title = tr('Три точки не лежат на одной прямой');
        outputs.forEach(g.claim);
        break;
      case 'position.division-outside':
        title = tr('Точка деления вне плоскости');
        g.add(`${g.names.tex(binding.point)}\\notin (${g.plane(binding.plane)})`);
        break;
      case 'section.scale-compose': {
        const numbers = compositionNumbers(app, proof);
        if (numbers)
          g.add(
            `\\dfrac{${g.segment(binding.first)}}{${g.segment(binding.second)}}=${valueInContextTex(numbers.first, 'factor')}\\cdot ${valueInContextTex(numbers.second, 'factor')}=${radToTex(numbers.product)}`,
          );
        outputs.forEach(g.claim);
        break;
      }
      case 'section.thales-converse':
        title = tr(sectionIsMidline(app) ? 'Средняя линия треугольника' : 'Обратная теорема Фалеса');
        // A consumer may need only the parallel conclusion, rather than the scale or similarity.
        outputs
          .filter((c) => c.kind !== 'parallel-directions' || !outputs.some((other) => other.kind === 'directed-scale'))
          .forEach(g.claim);
        break;
      case 'section.parallelogram': {
        title = tr('Признак параллелограмма');
        const equality = outputs.find((c) => c.kind === 'equal-directed-segments');
        if (equality) g.claim(equality);
        else {
          const [a, b, c, d] = binding.cycle;
          g.add(`${g.segment([a, b])}\\parallel ${g.segment([c, d])},\\quad ${g.segment([b, c])}\\parallel ${g.segment([d, a])}`);
        }
        break;
      }
      case 'section.parallel-membership':
        title = tr('Принадлежность плоскости');
        g.add(`${g.names.tex(binding.point)}\\in (${g.plane(binding.plane)})`);
        g.segment([binding.through, binding.point]);
        break;
      case 'section.direction-contained':
      case 'parallel.on-line':
        // Their already stated incidence supplies a direction, rather than a second construction.
        break;
      case 'perpendicular.parallel-normal':
        title = tr('Перпендикуляр к плоскости');
        g.add(`${g.segment(binding.line)}\\perp (${g.plane(binding.plane)})`);
        break;
      case 'projection.foot-plane':
        title = tr('Основание перпендикуляра');
        g.add(`\\operatorname{pr}_{(${g.plane(binding.plane)})}${g.names.tex(binding.point)}=${g.names.tex(binding.foot)}`);
        g.segment([binding.point, binding.foot]);
        break;
      default:
        outputs.forEach(g.claim);
        break;
    }
    // A theorem with no new formula still visits its actual point dependencies in order.
    if (!g.lines.length) {
      if (binding.kind === 'parallel.on-line') [...binding.first, ...binding.second].forEach(g.names.plain);
      if (binding.kind === 'section.direction-contained') binding.line.forEach(g.names.plain);
    }
    g.notes.push(tr(semanticNote(app)!));
    return g.finish(context.title || title);
  };
}
