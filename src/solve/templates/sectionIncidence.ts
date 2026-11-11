/** Mathematical incidence fragments from checked applications, without coordinate hypotheses. */
import { tr } from '../../i18n/messages';
import { displayName, plainName, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radEq, radSign, type Rad } from '../../math/rad';
import type { Application, Claim, LineRef, PointId, ProofSnapshot, ReplayedProof } from '../claim/types';
import { substitutionLines } from '../helpers';
import { createMathNames, type MathApplicationContext } from './math';
import { factKey } from '../claim/identity';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { directedEqualityTex, parallelRelationTex } from './parallelRelation';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

const NOTES = {
  'section.plane-definition': 'Плоскость проходит через определяющие её точки и имеет заданные направления.',
  'section.native-face': 'Вершины грани принадлежат её плоскости; грань является выпуклым многоугольником.',
  'section.noncollinear': 'Три различные вершины выпуклого многоугольника не лежат на одной прямой.',
  'section.noncollinear-area': 'Положительная площадь треугольника исключает коллинеарность его вершин.',
  'section.noncollinear-transfer': 'Два направления, параллельные непараллельным сторонам треугольника, также непараллельны.',
  'section.nonparallel': 'Две стороны невырожденного треугольника имеют непараллельные направления.',
  'section.direction-contained': 'Вектор вдоль прямой в плоскости параллелен этой плоскости.',
  'section.direction-transfer': 'Вектор, параллельный вектору, который параллелен плоскости, сам параллелен этой плоскости.',
  'section.plane-direction-transfer': 'Направления плоскостей совпадают, поэтому вектор, параллельный одной из них, параллелен другой.',
  'section.nonparallel-transfer': 'Параллельный перенос направлений сохраняет их непараллельность.',
  'construction.line-intersection': 'Построим {{0}} — точку пересечения указанных непараллельных прямых.',
  'construction.parallel-intersection': 'Через {{0}} проводим прямую, параллельную {{1}}, до пересечения с прямой {{3}} в точке {{2}}.',
  'section.parallel-membership': 'Эта параллель через точку плоскости лежит в ней.',
  'section.collinear-directions': 'Ненулевые отрезки на одной прямой имеют параллельные направления.',
  'section.boundary':
    'На каждой пересечённой грани лежит полный отрезок сечения. Вместе они образуют замкнутый контур, ограничивающий всё сечение Σ.',
} as const;
/** Fixed prose envelopes, before the explicitly counted labels; independent of active locale. */
const NOTE_BASES: Readonly<Record<keyof typeof NOTES, number>> = {
  'section.plane-definition': 78,
  'section.native-face': 80,
  'section.noncollinear': 72,
  'section.noncollinear-area': 71,
  'section.noncollinear-transfer': 88,
  'section.nonparallel': 73,
  'section.direction-contained': 59,
  'section.direction-transfer': 92,
  'section.plane-direction-transfer': 95,
  'section.nonparallel-transfer': 63,
  'construction.line-intersection': 66,
  'construction.parallel-intersection': 73,
  'section.parallel-membership': 54,
  'section.collinear-directions': 65,
  'section.boundary': 128,
};
/** Bounds canonical auxiliary suffixes even when authored names reserve preferred labels. */
export function sectionPointLabelBound(snapshot: ProofSnapshot, point: PointId): number {
  const record = snapshot.points[point];
  if (!record) throw new Error('Missing section label record');
  if (record.origin === 'given') return displayName(record.name ?? point).length;
  const base = plainName(record.preferredName?.trim() || 'P');
  const suffix = String(snapshot.reservedNames.length + Object.keys(snapshot.points).length + 1).length;
  return displayName(base).length + suffix;
}
export function sectionIncidenceNoteProfile(app: Application, snapshot: ProofSnapshot): number | null {
  const b = app.binding;
  if (!(b.kind in NOTE_BASES)) return null;
  let bound = NOTE_BASES[b.kind as keyof typeof NOTES];
  if (
    b.kind === 'section.boundary' &&
    snapshot.figure &&
    sectionNativeFaces(snapshot.figure).some(
      (face) => factKey({ kind: 'convex-polygon', cycle: face }) === factKey({ kind: 'convex-polygon', cycle: b.cycle }),
    )
  )
    bound = 180;
  if (b.kind === 'construction.line-intersection') bound += sectionPointLabelBound(snapshot, b.point);
  if (b.kind === 'construction.parallel-intersection')
    bound += [b.through, ...b.direction, b.point, ...b.carrier].reduce((sum, point) => sum + sectionPointLabelBound(snapshot, point), 0);
  return bound;
}
export function sectionIncidenceProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  switch (app.binding.kind) {
    case 'section.plane-definition':
      return 4;
    case 'section.native-face':
    case 'section.noncollinear':
    case 'section.nonparallel':
    case 'construction.line-intersection':
      return 1;
    case 'section.parallel-membership':
      return 4;
    case 'section.noncollinear-area':
    case 'section.direction-contained':
    case 'section.direction-transfer':
    case 'section.plane-direction-transfer':
    case 'construction.parallel-intersection':
    case 'section.collinear-directions':
      return 2;
    case 'section.noncollinear-transfer':
      return 9;
    case 'section.nonparallel-transfer':
      return 4;
    case 'section.boundary':
      return app.binding.cycle.length + 1;
    default:
      return null;
  }
}

/** Shared lower-fragment geometry; every name is accessed through its ordered application context. */
export function createSectionGeometry(context: MathApplicationContext) {
  const names = createMathNames(context.naming, context.onUse),
    { tex, line } = names;
  const lines: string[] = [],
    notes: string[] = [],
    segments: LineRef[] = [],
    planes: string[] = [];
  const coefficients = new Map<string, string>();
  const add = (row: string) => {
    if (!lines.includes(row)) lines.push(row);
  };
  const segment = (edge: LineRef) => {
    edge.forEach(tex);
    if (edge[0] !== edge[1]) segments.push(edge);
    return line(edge);
  };
  const plane = (id: string) => {
    planes.push(id);
    return names.plane(id);
  };
  const polygon = (cycle: readonly string[]) => {
    cycle.forEach(tex);
    return cycle.length <= 6 ? cycle.map(tex).join('') : `${tex(cycle[0])}${tex(cycle[1])}\\ldots ${tex(cycle.at(-1)!)}`;
  };
  const contour = (cycle: readonly string[]) => cycle.forEach((point, i) => segment([point, cycle[(i + 1) % cycle.length]]));
  const value = (symbol: string, number: Rad) => {
    if (number.terms.length <= 2) {
      add(`${symbol}=${radToTex(number)}`);
      return;
    }
    // The shared generator writes the exact sum over physical rows, without repeating a wide total.
    const ordered =
      radSign(number) > 0
        ? [...number.terms.filter((term) => term.c.n > 0n), ...number.terms.filter((term) => term.c.n < 0n)]
        : number.terms;
    const terms = ordered.map((term) => ({ tex: radToTex(radAbs({ terms: [term] })), negative: term.c.n < 0n }));
    add(substitutionLines(symbol, terms, radToTex(number))[0]);
  };
  const coefficient = (number: Rad) => {
    if (number.terms.length <= 1) return valueInContextTex(number, 'factor');
    const key = radToTex(number),
      retained = coefficients.get(key);
    if (retained) return retained;
    const symbol = `k_{${coefficients.size + 1}}`;
    coefficients.set(key, symbol);
    value(symbol, number);
    return symbol;
  };
  const relation = { line: segment, tex };
  const row = (value: string | null) => {
    if (value) add(value);
  };
  const claim = (c: Claim) => {
    switch (c.kind) {
      case 'in-plane':
        add(`${tex(c.point)}\\in (${plane(c.plane)})`);
        break;
      case 'on-line':
        add(`${tex(c.point)}\\in ${segment(c.line)}`);
        break;
      case 'line-in-plane':
        add(`${segment(c.line)}\\subset (${plane(c.plane)})`);
        break;
      case 'direction-in-plane':
        add(`\\overrightarrow{${segment(c.line)}}\\parallel (${plane(c.plane)})`);
        break;
      case 'noncollinear':
        contour(c.triangle);
        add(`${tex(c.triangle[2])}\\notin ${line([c.triangle[0], c.triangle[1]])}`);
        break;
      case 'parallel-directions':
        row(parallelRelationTex(c.first, c.second, relation));
        break;
      case 'not-parallel-directions':
        add(`${segment(c.first)}\\nparallel ${segment(c.second)}`);
        break;
      case 'equal-directed-segments':
        row(directedEqualityTex(c.first, c.second, relation, null));
        break;
      case 'directed-scale':
        row(
          directedEqualityTex(
            c.first,
            c.second,
            relation,
            radEq(radAbs(c.scale), RAD_ONE) ? null : coefficient(radAbs(c.scale)),
            radSign(c.scale) < 0,
          ),
        );
        break;
      case 'division':
        value(`\\dfrac{\\overline{${segment([c.a, c.point])}}}{\\overline{${segment([c.a, c.b])}}}`, c.t);
        break;
      case 'parallel-triangles':
        contour(c.first);
        contour(c.second);
        add(`\\triangle ${polygon(c.first)}\\sim\\triangle ${polygon(c.second)}`);
        break;
      case 'length-sq':
        value(`${segment(c.segment)}^2`, c.value);
        break;
    }
  };
  const finish = (title: string) => {
    for (const id of planes) names.plainPlane(id);
    return {
      title,
      lines,
      notes,
      segments: [...new Map(segments.map((edge) => [JSON.stringify([...edge].sort()), edge])).values()],
      planes: [...new Set(planes)],
      uses: names.uses(),
    };
  };
  return { names, lines, notes, segments, planes, add, segment, plane, polygon, contour, value, coefficient, claim, finish };
}

export function createSectionIncidenceTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionIncidenceProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Section incidence is outside its checked proof');
    const g = createSectionGeometry(context),
      b = app.binding,
      inputs = math.premises(app);
    let title = tr('Принадлежность плоскости');
    const note = NOTES[b.kind as keyof typeof NOTES];
    switch (b.kind) {
      case 'section.plane-definition': {
        title = tr('Заданная плоскость');
        const record = snapshot.planes[b.plane];
        if (!record) throw Error('Missing checked plane definition');
        const anchors = app.outputs.filter((claim): claim is Extract<Claim, { kind: 'in-plane' }> => claim.kind === 'in-plane');
        g.add(`${anchors.map((claim) => g.names.tex(claim.point)).join(',')}\\in (${g.plane(b.plane)})`);
        if ('definition' in record) {
          const d = record.definition;
          if (d.form === 'parallel-line') g.add(`${g.segment(d.line)}\\parallel (${g.plane(b.plane)})`);
          if (d.form === 'parallel-lines') d.lines.forEach((edge) => g.add(`${g.segment(edge)}\\parallel (${g.plane(b.plane)})`));
          if (d.form === 'parallel-plane') g.add(`(${g.plane(b.plane)})\\parallel (${g.polygon(d.reference)})`);
        }
        break;
      }
      case 'section.native-face':
        title = tr('Грань многогранника');
        g.contour(b.cycle);
        g.add(
          `${b.cycle.length <= 6 ? b.cycle.map(g.names.tex).join(',') : `${g.names.tex(b.cycle[0])},\\ldots,${g.names.tex(b.cycle.at(-1)!)}`}\\in (${g.plane(b.plane)})`,
        );
        break;
      case 'section.noncollinear':
        title = tr('Три неколлинеарные точки');
        g.claim(app.outputs[0]);
        break;
      case 'section.noncollinear-area':
        title = tr('Ненулевая площадь треугольника');
        g.add(`S_{${g.polygon(b.triangle)}}^2>0`);
        g.contour(b.triangle);
        g.claim(app.outputs[0]);
        break;
      case 'section.noncollinear-transfer':
        title = tr('Непараллельные направления');
        inputs.forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'section.nonparallel':
        title = tr('Непараллельные прямые');
        app.outputs.forEach(g.claim);
        break;
      case 'section.direction-contained':
        inputs.forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'section.direction-transfer':
        inputs.filter((claim) => claim.kind === 'parallel-directions').forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'section.plane-direction-transfer':
        g.claim({ kind: 'direction-in-plane', line: b.line, plane: b.first });
        app.outputs.forEach(g.claim);
        break;
      case 'section.nonparallel-transfer':
        title = tr('Непараллельные прямые');
        inputs.forEach(g.claim);
        app.outputs.forEach(g.claim);
        break;
      case 'construction.line-intersection':
        title = tr('Пересечение прямых');
        g.add(`${g.names.tex(b.point)}=(${g.segment(b.first)})\\cap(${g.segment(b.second)})`);
        g.planes.push(b.plane);
        g.notes.push(tr(note, [g.names.plain(b.point)]));
        break;
      case 'construction.parallel-intersection':
        title = tr('Параллель через точку');
        g.claim(app.outputs[0]);
        g.claim(app.outputs[1]);
        g.planes.push(b.plane);
        g.notes.push(
          tr(note, [
            g.names.plain(b.through),
            b.direction.map(g.names.plain).join(''),
            g.names.plain(b.point),
            b.carrier.map(g.names.plain).join(''),
          ]),
        );
        break;
      case 'section.parallel-membership':
        inputs.forEach(g.claim);
        g.claim(app.outputs.find((claim) => claim.kind === 'line-in-plane')!);
        break;
      case 'section.collinear-directions':
        title = tr('Отрезки на одной прямой');
        g.add(`${[...new Set([...b.first, ...b.second])].map(g.names.tex).join(',')}\\in ${g.segment(b.carrier)}`);
        // The segments are on one line: their directions are parallel vectors, not two parallel lines.
        for (const claim of app.outputs)
          if (claim.kind === 'parallel-directions')
            g.add(`\\overrightarrow{${g.segment(claim.first)}}\\parallel\\overrightarrow{${g.segment(claim.second)}}`);
          else g.claim(claim);
        break;
      case 'section.boundary':
        title = tr('Контур сечения');
        g.contour(b.cycle);
        b.faces.forEach((face, i) => g.add(`${g.segment([b.cycle[i], b.cycle[(i + 1) % b.cycle.length]])}\\subset (${g.polygon(face)})`));
        g.add(`\\Sigma=${g.polygon(b.cycle)}`);
        g.planes.push(b.plane);
        if (
          snapshot.figure &&
          sectionNativeFaces(snapshot.figure).some(
            (face) => factKey({ kind: 'convex-polygon', cycle: face }) === factKey({ kind: 'convex-polygon', cycle: b.cycle }),
          )
        )
          g.notes.push(
            tr(
              'Секущая плоскость проходит через три неколлинеарные вершины указанной грани и совпадает с её плоскостью. Выпуклость многогранника гарантирует, что сечение является всей этой гранью.',
            ),
          );
        break;
    }
    if (!g.notes.length) g.notes.push(tr(note));
    const suffix = 'cycle' in b ? b.cycle.map(g.names.plain).join('') : 'triangle' in b ? b.triangle.map(g.names.plain).join('') : '';
    return g.finish(suffix ? `${title}: ${suffix}` : title);
  };
}
