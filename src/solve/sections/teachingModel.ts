import { nativeSectionTeachingModel } from './nativeSectionTeaching';
import type { NamedWitnesses } from '../templates/witnesses';
import { pyramidProjectedHeightTeachingModel } from './pyramidProjectedHeightTeaching';
import { prismAreaTeachingModel } from './prismAreaTeaching';
import { hexagonalPrismTeachingModel } from './hexagonalPrismTeaching';
import { nativePyramidAreaTeachingModel } from './nativePyramidAreaTeaching';
import { retainedSymmetricSectionTeachingModel } from './retainedSymmetricSectionTeaching';
/** Finite teaching stages over an already checked section proof; no theorem or numerical oracle. */
import { nativeBoxCornerTeachingModel } from './nativeBoxCornerTeaching';
import { kindTeachingModel } from './kindTeachingModel';
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radAdd, radDiv, radEq, radSquare, radSqrt, radSub, type Rad } from '../../math/rad';
import { quotientSubstitutionTex } from '../helpers';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { SECTION_RULES } from './registry';
import type { Application, Claim, LineRef, ProofSnapshot, RenderBlock, ReplayedProof, RuleBinding } from '../claim/types';
import { sectionCapability } from '../rules/sectionSources';
import { cubeCornerInventory, pyramidCornerInventory } from './traceCertificate';
import { retainedTetrahedronAreaTeachingModel } from './retainedTetrahedronAreaTeaching';
import { generalParallelFaceAreaTeachingModel } from './generalParallelFaceAreaTeaching';
import { retainedTraceAreaTeachingModel } from './retainedTraceAreaTeaching';
import { diagonalPrismAreaTeachingModel } from './diagonalPrismAreaTeaching';
import type { createMathNames } from '../templates/math';

type Names = ReturnType<typeof createMathNames>;
const quotient = (numerator: string, denominator: string) => quotientSubstitutionTex([{ tex: numerator }], [denominator]);
export interface TeachingRow {
  /** Exact consumed conclusions explained by this row; multi-output stages declare them explicitly. */
  readonly conclusions?: readonly Claim[];
  readonly app: string;
  readonly emit: (names: Names) => string;
  /** A result the stage's note states in words (the name of a figure): it prints no line and takes no row of the stage. */
  readonly silent?: boolean;
}
export interface TeachingStage {
  readonly titlePoints?: readonly string[];
  readonly witnesses?: NamedWitnesses;
  readonly id: string;
  readonly title: string;
  readonly note: string;
  /** Fixed maximum of the reviewed RU/EN prose, with no interpolated labels. */
  readonly noteBound: number;
  readonly applications: readonly string[];
  readonly rows: readonly TeachingRow[];
}
export interface SectionTeachingModel {
  readonly stages: readonly TeachingStage[];
  readonly stageOf: ReadonlyMap<string, number>;
}
const sameLine = (a: LineRef, b: LineRef) =>
  factKey({ kind: 'length-sq', segment: a, value: RAD_ONE }) === factKey({ kind: 'length-sq', segment: b, value: RAD_ONE });
type Of<K extends Claim['kind']> = Extract<Claim, { kind: K }>;
type AppOf<K extends RuleBinding['kind']> = Application & { binding: Extract<RuleBinding, { kind: K }> };

/** A closed vocabulary of inline explanations. An unknown theorem never disappears into a group. */
const SUPPORTED = new Set([
  'source.admit',
  'definition.regular-base',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'position.native-outside',
  'incidence.noncollinear-plane',
  'construction.midpoint',
  'construction.parallel-intersection',
  'construction.line-intersection',
  'section.direction-contained',
  'section.nonparallel',
  'section.thales',
  'section.diagonal-midpoints',
  'section.midline-median',
  'section.division-scale',
  'section.division-solve',
  'section.noncollinear-transfer',
  'section.thales-nonparallel',
  'section.collinear-directions',
  'section.thales-converse',
  'section.scale-compose',
  'section.triangle-scale',
  'section.scale-as-division',
  'section.plane-definition',
  'section.parallel-membership',
  'section.boundary',
  'parallel.on-line',
  'parallel.perpendicular-transfer',
  'regular.centre',
  'pyramid.stated-height',
  'pyramid.height-direction',
  'metric.division-length',
  'metric.pythagoras',
  'metric.isosceles-altitude',
  'perpendicular.plane-direction',
  'perpendicular.two-directions',
  'section.scale-length',
  'section.area-perpendicular-diagonals',
  'area.base-altitude',
  'section.area-fan',
  'section.area-goal',
]);

function builder(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const output = (ref: ReplayedProof['root']) => {
    const value = archive.get(ref.app)?.outputs[ref.output];
    if (!value || factKey(value) !== ref.fact) throw Error('Missing retained teaching evidence');
    return value;
  };
  const inputs = (app: Application) => app.premises.map(output);
  const one = <K extends RuleBinding['kind']>(kind: K, predicate: (app: AppOf<K>) => boolean = () => true): AppOf<K> => {
    const found = proof.applications.filter((app): app is AppOf<K> => app.binding.kind === kind && predicate(app as AppOf<K>));
    if (found.length !== 1) throw Error('Teaching schema requires one retained application');
    return found[0];
  };
  const claim = <K extends Claim['kind']>(app: Application, kind: K, predicate: (claim: Of<K>) => boolean = () => true): Of<K> => {
    const found = app.outputs.filter((claim): claim is Of<K> => claim.kind === kind && predicate(claim as Of<K>));
    if (found.length !== 1) throw Error('Teaching schema requires one retained output');
    return found[0];
  };
  const length = (app: Application, line: LineRef) => claim(app, 'length-sq', (c) => sameLine(c.segment, line)).value;
  const inputLength = (app: Application, line: LineRef): Rad => {
    const found = inputs(app).filter((c): c is Of<'length-sq'> => c.kind === 'length-sq' && sameLine(c.segment, line));
    if (found.length !== 1) throw Error('Teaching metric lacks its actual length premise');
    return found[0].value;
  };
  const simple = (value: Rad) => {
    if (value.terms.length > 1) throw Error('Teaching scalar needs the general multi-row template');
    return radToTex(value);
  };
  const root = (value: Rad) => {
    simple(value);
    return rootValue(value).tex;
  };
  const stages: TeachingStage[] = [];
  const assigned = new Set<string>();
  function stage(id: string, title: string, note: string, noteBound: number, roots: readonly Application[], rows: readonly TeachingRow[]) {
    const ids = new Set<string>();
    function visit(app: Application) {
      if (assigned.has(app.id) || ids.has(app.id)) return;
      ids.add(app.id);
      for (const ref of app.premises) {
        output(ref);
        visit(archive.get(ref.app)!);
      }
    }
    roots.forEach(visit);
    if (!rows.length || rows.length > 9 || noteBound > 340 || rows.some((r) => !ids.has(r.app)))
      throw Error(
        `Teaching stage ${id} does not cover its rows: ${rows
          .filter((r) => !ids.has(r.app))
          .map((r) => archive.get(r.app)?.rule)
          .join(',')}`,
      );
    ids.forEach((id) => assigned.add(id));
    stages.push({ id, title, note, noteBound, applications: [...ids], rows });
  }
  function finish(): SectionTeachingModel {
    if (assigned.size !== archive.size) throw Error('Teaching schema omits applications');
    // Multi-term substitutions belong to the ordinary templates, which can split
    // their arithmetic. The compact schemas admit only single-term exact values.
    for (const app of proof.applications)
      for (const value of app.outputs) {
        if (value.kind === 'length-sq' || value.kind === 'triangle-area-sq' || value.kind === 'polygon-area-sq') root(value.value);
        if (value.kind === 'division') simple(value.t);
        if (value.kind === 'directed-scale') simple(value.scale);
        if (value.kind === 'angle') simple(value.value.cosSquared);
      }
    const displayed = new Set(stages.flatMap((s) => s.rows.map((r) => r.app)));
    if (
      proof.applications.some(
        (a) => (a.rule.startsWith('metric.') || a.rule.startsWith('area.') || a.rule === 'section.scale-length') && !displayed.has(a.id),
      )
    )
      throw Error('Teaching schema would hide a metric theorem');
    return { stages, stageOf: new Map(stages.flatMap((s, i) => s.applications.map((id) => [id, i] as const))) };
  }
  const row = (app: Application, emit: TeachingRow['emit']): TeachingRow => ({ app: app.id, emit });
  const share = (names: Names, c: Of<'division'>) =>
    `\\dfrac{\\overline{${names.line([c.a, c.point])}}}{\\overline{${names.line([c.a, c.b])}}}=${simple(c.t)}`;
  const intro = (app: Application): TeachingRow =>
    row(app, (n) => {
      const b = app.binding;
      if (b.kind === 'construction.midpoint')
        return `${n.line([b.a, b.point])}=${n.line([b.point, b.b])},\\quad ${n.tex(b.point)}\\in ${n.line([b.a, b.b])}`;
      if (b.kind === 'construction.parallel-intersection')
        return `${n.tex(b.point)}\\in ${n.line(b.carrier)},\\quad ${n.line([b.through, b.point])}\\parallel ${n.line(b.direction)}`;
      if (b.kind === 'construction.line-intersection') return `(${n.line(b.first)})\\cap (${n.line(b.second)})=\\{${n.tex(b.point)}\\}`;
      throw Error('Unknown teaching introduction');
    });
  return { output, inputs, one, claim, length, inputLength, simple, root, stage, finish, row, share, intro };
}

function pyramid(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'pyramid-midpoint-diagonal' || snapshot.figure?.kind !== 'regular-pyramid') return null;
  if (proof.applications.some((a) => !SUPPORTED.has(a.rule))) return null;
  const { A, B, C, D, S, M, N, O, T, E, P } = pyramidCornerInventory(cap.roles, snapshot.figure).points;
  const b = builder(proof),
    { one, claim, row, intro, simple, root, length, inputLength } = b;
  const midpoint = (point: string) => one('construction.midpoint', (a) => a.binding.point === point);
  const o = midpoint(O),
    t = midpoint(T),
    e = midpoint(E),
    n = one('construction.parallel-intersection', (a) => a.binding.point === N);
  const p = one('construction.line-intersection', (a) => a.binding.point === P);
  const midline = one('section.midline-median'),
    thales = one('section.thales');
  const bd = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [B, D]));
  const mn = one('section.scale-length', (a) => sameLine(a.binding.first, [M, N]));
  const height = one('pyramid.stated-height');
  const otOrthogonal = one(
    'parallel.perpendicular-transfer',
    (a) => sameLine(a.binding.second, [O, T]) && sameLine(a.binding.normal, [C, O]),
  );
  const dN = claim(thales, 'division', (c) => c.point === N),
    dT = claim(midline, 'division', (c) => c.point === T);
  b.stage(
    'midpoints',
    'Середины и параллельное сечение треугольника',
    'Диагонали квадрата делятся пополам. Параллель через середину стороны отсекает подобный треугольник; его медиана делится в той же доле. Высота перпендикулярна основанию, поэтому перпендикулярна и его прямым. Диагональ основания находим по теореме Пифагора.',
    320,
    [o, n, t, midline, mn, height, otOrthogonal],
    [
      intro(o),
      intro(n),
      intro(t),
      row(thales, (n) => b.share(n, dN)),
      row(midline, (n) => b.share(n, dT)),
      row(height, (n) => `${n.line([S, O])}=${root(length(height, [S, O]))}`),
      row(bd, (n) => `${n.line([B, D])}^{2}=${n.line([bd.binding.at, B])}^{2}+${n.line([bd.binding.at, D])}^{2}`),
      row(
        bd,
        (n) =>
          `${n.line([B, D])}^{2}=${simple(inputLength(bd, [bd.binding.at, B]))}+${simple(inputLength(bd, [bd.binding.at, D]))}=${simple(length(bd, [B, D]))}`,
      ),
      row(mn, (n) => `${n.line([M, N])}=\\dfrac{${n.line([B, D])}}{2}=${root(length(mn, [M, N]))}`),
    ],
  );
  const nonparallel = one('section.thales-nonparallel'),
    scale = one('section.scale-compose'),
    triangles = one('section.triangle-scale');
  const solve = one('section.division-solve', (a) => a.binding.target.point === P);
  const pt = one('section.scale-as-division', (a) => a.binding.point === T);
  const complement = one('section.division-scale', (a) => a.binding.division.point === T && a.binding.division.a === P);
  const sp = claim(solve, 'division');
  const et = claim(scale, 'directed-scale');
  const ptClaim = claim(pt, 'division');
  if (!sameLine(mn.binding.second, [B, D]) || !sameLine(scale.binding.first, [E, T]) || !sameLine(scale.binding.second, [A, C]))
    throw Error('Unexpected teaching scale roles');
  if (!radEq(et.scale, ptClaim.t)) throw Error('Teaching similarity correspondence mismatch');
  b.stage(
    'intersection',
    'Пересечение в диагональной плоскости',
    'Неравные направленные доли исключают параллельность пересекаемых прямых. Отрезок между серединами параллелен третьей стороне. Подобие треугольников даёт отношение отрезков у точки пересечения; затем используем положение середины бокового ребра.',
    310,
    [e, p, solve, pt, complement],
    [
      intro(e),
      row(nonparallel, (n) => {
        const divisions = b.inputs(nonparallel).filter((c): c is Of<'division'> => c.kind === 'division');
        if (divisions.length !== 2) throw Error('Missing nonparallel shares');
        const expected = nonparallel.binding;
        const normalized = expected.second.map((point, i) => {
          const d = divisions.find((d) => d.point === point)!;
          if (!d || !sameLine([d.a, d.b], [expected.apex, expected.first[i]])) throw Error('Nonparallel correspondence mismatch');
          return { ...d, a: expected.apex, b: expected.first[i], t: d.a === expected.apex ? d.t : radSub(RAD_ONE, d.t) };
        });
        return `${b.share(n, normalized[0])},\\quad ${b.share(n, normalized[1])}`;
      }),
      intro(p),
      row(scale, (n) => `${n.line([E, T])}=\\dfrac{${n.line([A, O])}}{2}=${simple(et.scale)}\\cdot ${n.line([A, C])}`),
      row(
        triangles,
        (n) => `\\dfrac{${n.line([P, E])}}{${n.line([P, A])}}=\\dfrac{${n.line([P, T])}}{${n.line([P, C])}}=${simple(et.scale)}`,
      ),
      row(solve, (n) => `${n.line([A, E])}=${n.line([P, A])}-${n.line([P, E])}`),
      row(solve, (n) => `${simple(radSub(RAD_ONE, et.scale))}\\cdot ${n.line([P, A])}=\\dfrac{${n.line([S, A])}}{2}`),
      row(solve, (n) => b.share(n, sp)),
    ],
  );
  const boundary = one('section.boundary');
  const separation = one('incidence.noncollinear-plane', (a) => a.binding.triangle.includes(P));
  b.stage(
    'boundary',
    'Полный контур сечения',
    'Две точки лежат в плоскости боковой грани, а третья вершина — вне неё, поэтому они неколлинеарны. Все вершины контура лежат в секущей плоскости. На каждой пересечённой грани указан полный отрезок сечения; замкнутый контур охватывает всё сечение.',
    320,
    [boundary],
    [
      row(separation, (n) => {
        const inputs = b.inputs(separation),
          first = inputs[0],
          second = inputs[1],
          outside = inputs[2];
        if (first.kind !== 'in-plane' || second.kind !== 'in-plane' || outside.kind !== 'not-in-plane') throw Error('Missing separation');
        return `${n.tex(first.point)},${n.tex(second.point)}\\in (${n.plane(first.plane)}),\\quad ${n.tex(outside.point)}\\notin (${n.plane(outside.plane)})`;
      }),
      row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
    ],
  );
  const ac = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [A, C]));
  const median = one('metric.isosceles-altitude'),
    perpendicular = one('perpendicular.two-directions');
  const diagonalPerp = one(
    'parallel.perpendicular-transfer',
    (a) => sameLine(a.binding.second, [M, N]) && sameLine(a.binding.normal, [C, P]),
  );
  b.stage(
    'perpendicular',
    'Перпендикулярные диагонали сечения',
    'В равнобедренном треугольнике медиана к основанию является высотой. Диагональ основания перпендикулярна также высоте пирамиды, значит, перпендикулярна диагональной плоскости и лежащей в ней диагонали сечения. Параллельный перенос сохраняет перпендикулярность.',
    330,
    [diagonalPerp],
    [
      row(ac, (n) => `${n.line([A, C])}^{2}=${n.line([ac.binding.at, A])}^{2}+${n.line([ac.binding.at, C])}^{2}`),
      row(
        ac,
        (n) =>
          `${n.line([A, C])}^{2}=${simple(inputLength(ac, [ac.binding.at, A]))}+${simple(inputLength(ac, [ac.binding.at, C]))}=${simple(length(ac, [A, C]))}`,
      ),
      row(median, (n) => `${n.line([B, O])}\\perp ${n.line([A, C])}`),
      row(
        perpendicular,
        (n) => `${n.line([B, D])}\\perp ${n.line([S, O])},\\quad ${n.line([B, D])}\\perp (${n.plane(perpendicular.binding.plane)})`,
      ),
      row(diagonalPerp, (n) => `${n.line([M, N])}\\parallel ${n.line([B, D])},\\quad ${n.line([M, N])}\\perp ${n.line([C, P])}`),
    ],
  );
  const ot = one('metric.division-length', (a) => a.binding.point === T && sameLine([a.binding.a, a.binding.b], [S, O])),
    oc = one('metric.division-length', (a) => a.binding.point === O);
  const ct = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [C, T]));
  const pc = one('section.scale-length', (a) => sameLine(a.binding.first, [P, C]));
  if (!sameLine(pc.binding.second, [T, C])) throw Error('Unexpected diagonal scale carrier');
  const coefficient = radDiv(RAD_ONE, radSub(RAD_ONE, ptClaim.t));
  if (!coefficient) throw Error('Zero similarity denominator');
  const fan = proof.applications.some((a) => a.rule === 'section.area-fan');
  const halfDiagonal = fan
    ? one('metric.division-length', (a) => a.binding.point === T && sameLine([a.binding.a, a.binding.b], [M, N]))
    : null;
  b.stage(
    'lengths',
    'Длины диагоналей сечения',
    'Используем доказанные доли и длины. В прямоугольном треугольнике квадрат гипотенузы равен сумме квадратов катетов. Отношение отрезков, найденное из подобия, затем даёт длину всей диагонали сечения.',
    260,
    [pc, ...(halfDiagonal ? [halfDiagonal] : [])],
    [
      row(ot, (n) => `${n.line([O, T])}=\\dfrac{${n.line([S, O])}}{2}=${root(length(ot, [O, T]))}`),
      row(oc, (n) => `${n.line([O, C])}=\\dfrac{${n.line([A, C])}}{2}=${root(length(oc, [O, C]))}`),
      row(ct, (n) => `${n.line([C, T])}^{2}=${n.line([O, C])}^{2}+${n.line([O, T])}^{2}`),
      row(
        ct,
        (n) => `${n.line([C, T])}^{2}=${simple(inputLength(ct, [O, C]))}+${simple(inputLength(ct, [O, T]))}=${simple(length(ct, [C, T]))}`,
      ),
      row(pc, (n) => `${n.line([P, C])}=${simple(coefficient)}\\cdot ${n.line([C, T])}=${root(length(pc, [P, C]))}`),
      ...(halfDiagonal
        ? [
            row(
              halfDiagonal,
              (n) => `${n.line([M, T])}=${n.line([N, T])}=\\dfrac{${n.line([M, N])}}{2}=${root(length(halfDiagonal, [M, T]))}`,
            ),
          ]
        : []),
    ],
  );
  const goal = one('section.area-goal');
  if (fan) {
    const area = one('section.area-fan');
    const triangles = proof.applications.filter((a): a is AppOf<'area.base-altitude'> => a.binding.kind === 'area.base-altitude');
    if (
      triangles.length !== 2 ||
      triangles.some((a) => a.binding.foot !== T || !a.binding.triangle.includes(P) || !a.binding.triangle.includes(C))
    )
      throw Error('Unexpected area fan');
    const values = triangles.map((a) => claim(a, 'triangle-area-sq').value);
    b.stage(
      'area',
      'Площадь как сумма двух треугольников',
      'Доказанная диагональ разбивает выпуклый контур на два треугольника без перекрытий и пропусков. У них общее основание и доказанные перпендикулярные высоты. Находим каждую площадь как половину произведения основания на высоту и складываем площади.',
      320,
      [goal],
      [
        ...triangles.map((app) =>
          row(
            app,
            (n) => `S_{${app.binding.triangle.map(n.tex).join('')}}=\\dfrac{${n.line([P, C])}\\cdot ${n.line([app.binding.vertex, T])}}{2}`,
          ),
        ),
        ...triangles.map((app) =>
          row(
            app,
            (n) =>
              `S_{${app.binding.triangle.map(n.tex).join('')}}=${quotient(`${root(inputLength(app, [P, C]))}\\cdot ${root(inputLength(app, [app.binding.vertex, T]))}`, '2')}=${root(claim(app, 'triangle-area-sq').value)}`,
          ),
        ),
        row(area, () => `S=${root(values[0])}+${root(values[1])}`),
        row(goal, () => `S=${root(claim(area, 'polygon-area-sq').value)}`),
      ],
    );
  } else {
    const area = one('section.area-perpendicular-diagonals');
    const value = claim(area, 'polygon-area-sq').value;
    b.stage(
      'area',
      'Площадь по перпендикулярным диагоналям',
      'Доказанный контур выпуклый, а его диагонали перпендикулярны. Четыре прямоугольных треугольника имеют суммарную площадь, равную половине произведения диагоналей. Это площадь всего сечения.',
      240,
      [goal],
      [
        row(area, (n) => `S=\\dfrac{${n.line([M, N])}\\cdot ${n.line([P, C])}}{2}`),
        row(area, () => `S=${quotient(`${root(length(mn, [M, N]))}\\cdot ${root(length(pc, [P, C]))}`, '2')}`),
        row(goal, () => `S=${root(value)}`),
      ],
    );
  }
  return b.finish();
}

function cube(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'cube-parallel-triangle' || snapshot.figure?.kind !== 'box') return null;
  const supported = new Set([
    ...SUPPORTED,
    'definition.box',
    'section.native-face',
    'section.noncollinear',
    'section.parallelogram',
    'section.direction-transfer',
    'section.shape',
    'position.division-outside',
    'construction.foot-line',
    'perpendicular.planes',
    'perpendicular.plane-section',
    'projection.foot-plane',
    'projection.division',
    'perpendicular.three',
    'metric.foot-line-lengths',
    'angle.right-ratio',
    'angle.linear-dihedral',
    'angle.planes',
    'area.right-triangle',
    'section.area-rectangle',
    'section.area-corner-cuts',
    'section.area-projection',
  ]);
  if (proof.applications.some((a) => !supported.has(a.rule))) return null;
  const { A, B, C, D, A1, C1, D1, K, P, Q, R, U, V } = cubeCornerInventory(cap.roles, snapshot.figure).points;
  const b = builder(proof),
    { one, claim, row, intro, simple, root, length, inputLength } = b;
  const meet = (point: string) => one('construction.parallel-intersection', (a) => a.binding.point === point);
  const thales = (point: string) => one('section.thales', (a) => a.binding.second[1] === point);
  const metric = (point: string) => one('metric.division-length', (a) => a.binding.point === point);
  const tp = thales(P),
    tq = thales(Q),
    tr = thales(R),
    tu = thales(U),
    tv = thales(V);
  const mp = metric(P),
    mq = metric(Q),
    mk = metric(K);
  const rectangle = one('section.area-rectangle');
  const transfers = proof.applications.filter((a) => a.rule === 'section.direction-transfer');
  const carriers = proof.applications.filter((a) => a.rule === 'section.parallelogram');
  if (carriers.length !== 3 || transfers.length !== 3) return null;
  const lateCarrier = carriers.find((app) => app.binding.kind === 'section.parallelogram' && !app.binding.cycle.includes(A))!;
  const earlyCarriers = carriers.filter((app) => app !== lateCarrier);
  const earlyTransfers = transfers.filter(
    (app) => app.binding.kind === 'section.direction-transfer' && !sameLine(app.binding.line, [C, D1]),
  );
  const pDivision = claim(tp, 'division', (c) => c.point === P);
  const literalLength = (app: Application, pair: LineRef) => root(inputLength(app, pair));
  b.stage(
    'first-corner',
    'Первая вершина и направления сечения',
    'Равные сонаправленные рёбра задают параллелограммы и параллельные диагонали. Проводим параллель в грани; теорема Фалеса даёт долю новой вершины. Длины на ребре пропорциональны доказанной доле. Площадь основания равна произведению его сторон.',
    320,
    [meet(P), tp, mp, mk, rectangle, ...earlyCarriers, ...earlyTransfers],
    [
      ...earlyCarriers.map((app) =>
        row(app, (n) => {
          const c = claim(app, 'parallel-directions');
          return `${n.line(c.first)}\\parallel ${n.line(c.second)}`;
        }),
      ),
      intro(meet(P)),
      row(tp, (n) => b.share(n, pDivision)),
      row(
        mp,
        (n) =>
          `${n.line([A, P])}=${simple(pDivision.t)}\\cdot ${literalLength(mp, [A, B])}=${root(length(mp, [A, P]))},\\quad ${n.line([B, P])}=${simple(radSub(RAD_ONE, pDivision.t))}\\cdot ${literalLength(mp, [A, B])}=${root(length(mp, [B, P]))}`,
      ),
      row(mk, (n) => {
        const c = b.inputs(mk).find((c): c is Of<'division'> => c.kind === 'division')!;
        const t = c.a === A ? c.t : radSub(RAD_ONE, c.t);
        return `${n.line([A, K])}=${simple(t)}\\cdot ${literalLength(mk, [A, A1])}=${root(length(mk, [A, K]))}`;
      }),
      row(
        rectangle,
        (n) =>
          `S_{${[A, B, C, D].map(n.tex).join('')}}=${literalLength(rectangle, [A, B])}\\cdot ${literalLength(rectangle, [B, C])}=${root(claim(rectangle, 'polygon-area-sq').value)}`,
      ),
    ],
  );
  const separation = one('incidence.noncollinear-plane');
  const rFoot = one('projection.foot-plane', (a) => a.binding.point === R);
  b.stage(
    'next-corners',
    'Следующие вершины сечения',
    'На соседних гранях последовательно проводим параллели. Теорема Фалеса переносит доли на следующие рёбра. Ненулевая доля вертикального ребра лежит вне основания; две точки основания и эта точка неколлинеарны. Вертикальное ребро задаёт ортогональную проекцию.',
    330,
    [meet(Q), meet(R), tq, tr, mq, separation, rFoot],
    [
      intro(meet(Q)),
      row(tq, (n) =>
        b.share(
          n,
          claim(tq, 'division', (c) => c.point === Q),
        ),
      ),
      intro(meet(R)),
      row(tr, (n) =>
        b.share(
          n,
          claim(tr, 'division', (c) => c.point === R),
        ),
      ),
      row(mq, (n) => {
        const c = claim(tq, 'division', (c) => c.point === Q);
        return `${n.line([B, Q])}=${simple(c.t)}\\cdot ${literalLength(mq, [B, C])}=${root(length(mq, [B, Q]))}`;
      }),
      row(separation, (n) => {
        const first = b.inputs(separation)[0],
          second = b.inputs(separation)[1],
          outside = b.inputs(separation)[2];
        if (first.kind !== 'in-plane' || second.kind !== 'in-plane' || outside.kind !== 'not-in-plane') throw Error('Missing separation');
        return `${n.tex(first.point)},${n.tex(second.point)}\\in (${n.plane(first.plane)}),\\quad ${n.tex(outside.point)}\\notin (${n.plane(outside.plane)})`;
      }),
      row(rFoot, (n) => `${n.line([C, R])}\\perp (${n.plane(rFoot.binding.plane)})`),
    ],
  );
  const boundary = one('section.boundary'),
    closing = one('section.thales-converse');
  b.stage(
    'closing-corners',
    'Замыкание контура сечения',
    'Продолжаем построение параллелями и переносим доли по теореме Фалеса. Равные доли на последней грани дают замыкающую параллель. Все вершины лежат в секущей плоскости; шесть полных отрезков на гранях образуют весь замкнутый контур.',
    300,
    [meet(U), meet(V), tu, tv, boundary],
    [
      row(lateCarrier, (n) => {
        const c = claim(lateCarrier, 'parallel-directions');
        return `${n.line(c.first)}\\parallel ${n.line(c.second)}`;
      }),
      intro(meet(U)),
      row(tu, (n) =>
        b.share(
          n,
          claim(tu, 'division', (c) => c.point === U),
        ),
      ),
      intro(meet(V)),
      row(tv, (n) =>
        b.share(
          n,
          claim(tv, 'division', (c) => c.point === V),
        ),
      ),
      row(closing, (n) => `${n.line([K, V])}\\parallel ${n.line([A, D1])}`),
      row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
    ],
  );
  const uf = one('construction.foot-line', (a) => a.binding.point === U),
    vf = one('construction.foot-line', (a) => a.binding.point === V);
  const U0 = uf.binding.foot,
    V0 = vf.binding.foot;
  const up = one('projection.division', (a) => a.binding.point === U),
    vp = one('projection.division', (a) => a.binding.point === V);
  const expectedFeet: Readonly<Record<string, string>> = { [C1]: C, [D1]: D, [A1]: A };
  for (const app of [up, vp]) {
    const binding = app.binding;
    if (
      binding.firstFoot !== expectedFeet[binding.a] ||
      binding.secondFoot !== expectedFeet[binding.b] ||
      binding.foot !== (binding.point === U ? U0 : V0)
    )
      throw Error('Projection endpoints do not match the retained native feet');
  }
  if (!sameLine([up.binding.a, up.binding.b], [C1, D1]) || !sameLine([vp.binding.a, vp.binding.b], [A1, D1]))
    throw Error('Unexpected projected native carrier');
  const um = metric(U0),
    vm = metric(V0);
  const uPlane = one('perpendicular.plane-section', (a) => a.binding.at === U0),
    vPlane = one('perpendicular.plane-section', (a) => a.binding.at === V0);
  const footRow = (app: typeof uf) =>
    row(
      app,
      (n) =>
        `${n.tex(app.binding.foot)}\\in (${n.line(app.binding.line)}),\\quad ${n.line([app.binding.point, app.binding.foot])}\\perp ${n.line(app.binding.line)}`,
    );
  const projectedRatio = (app: typeof up) =>
    row(app, (n) => {
      const c = claim(app, 'division');
      return `${b.share(n, c)},\\quad \\operatorname{pr}_{(${n.plane(app.binding.plane)})}${n.tex(app.binding.point)}=${n.tex(app.binding.foot)}`;
    });
  b.stage(
    'projection-feet',
    'Проекции вершин и их доли',
    'Строим перпендикуляры к рёбрам основания. Боковые грани перпендикулярны основанию, поэтому эти прямые перпендикулярны и его плоскости. Ортогональная проекция сохраняет направленные доли; используем доказанные проекции концов рёбер и новые основания перпендикуляров.',
    330,
    [uf, vf, up, vp, um, vm],
    [
      footRow(uf),
      row(uPlane, (n) => `${n.line([U, U0])}\\perp (${n.plane(uPlane.binding.second)})`),
      projectedRatio(up),
      row(um, (n) => {
        const c = claim(up, 'division');
        const k = c.a === D ? c.t : radSub(RAD_ONE, c.t);
        return `${n.line([D, U0])}=${simple(k)}\\cdot ${literalLength(um, [C, D])}=${root(length(um, [D, U0]))}`;
      }),
      footRow(vf),
      row(vPlane, (n) => `${n.line([V, V0])}\\perp (${n.plane(vPlane.binding.second)})`),
      projectedRatio(vp),
      row(vm, (n) => {
        const c = claim(vp, 'division');
        const k = c.a === D ? c.t : radSub(RAD_ONE, c.t);
        return `${n.line([D, V0])}=${simple(k)}\\cdot ${literalLength(vm, [A, D])}=${root(length(vm, [D, V0]))}`;
      }),
    ],
  );
  const hf = one('construction.foot-line', (a) => a.binding.point === A),
    H = hf.binding.foot;
  const pq = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [P, Q])),
    aq = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [A, Q]));
  const h = one('metric.foot-line-lengths');
  if (h.binding.point !== A || h.binding.foot !== H || h.binding.a !== P || h.binding.b !== Q)
    throw Error('Unexpected foot metric orientation');
  const x = claim(h, 'division').t,
    delta = radAdd(inputLength(h, [A, P]), inputLength(h, [P, Q])),
    numerator = radSub(delta, inputLength(h, [A, Q]));
  b.stage(
    'normal-length',
    'Перпендикуляр к следу сечения',
    'Строим перпендикуляр к прямой следа. По теореме Пифагора находим две стороны, затем вычитаем равенства Пифагора для треугольников с общей высотой. Направленная доля учитывает основание на продолжении прямой; найденный квадрат высоты положителен.',
    310,
    [hf, h],
    [
      footRow(hf),
      row(pq, (n) => `${n.line([P, Q])}^{2}=${n.line([B, P])}^{2}+${n.line([B, Q])}^{2}`),
      row(
        pq,
        (n) => `${n.line([P, Q])}^{2}=${simple(inputLength(pq, [B, P]))}+${simple(inputLength(pq, [B, Q]))}=${simple(length(pq, [P, Q]))}`,
      ),
      row(aq, (n) => `${n.line([A, Q])}^{2}=${n.line([A, B])}^{2}+${n.line([B, Q])}^{2}`),
      row(
        aq,
        (n) => `${n.line([A, Q])}^{2}=${simple(inputLength(aq, [A, B]))}+${simple(inputLength(aq, [B, Q]))}=${simple(length(aq, [A, Q]))}`,
      ),
      row(
        h,
        (n) =>
          `x=\\dfrac{\\overline{${n.line([P, H])}}}{\\overline{${n.line([P, Q])}}},\\quad \\Delta=${n.line([A, P])}^{2}+${n.line([P, Q])}^{2}=${simple(delta)}`,
      ),
      row(h, (n) => `2\\cdot x\\cdot ${n.line([P, Q])}^{2}=\\Delta-${n.line([A, Q])}^{2}=${simple(numerator)}`),
      row(h, (n) => `x=${simple(x)},\\quad ${n.line([A, H])}^{2}=${n.line([A, P])}^{2}-x^{2}\\cdot ${n.line([P, Q])}^{2}`),
      row(
        h,
        (n) =>
          `${n.line([A, H])}^{2}=${simple(inputLength(h, [A, P]))}-${simple(radSquare(x))}\\cdot ${simple(inputLength(h, [P, Q]))}=${simple(length(h, [A, H]))}`,
      ),
    ],
  );
  const angle = one('angle.planes'),
    linear = one('angle.linear-dihedral'),
    right = one('angle.right-ratio');
  if (
    !sameLine(angle.binding.edge, [P, Q]) ||
    linear.binding.first !== K ||
    linear.binding.second !== A ||
    linear.binding.firstFoot !== H ||
    linear.binding.secondFoot !== H ||
    right.binding.at !== H ||
    right.binding.right !== A
  )
    throw Error('Unexpected normal-section witnesses');
  const cosine = claim(angle, 'angle').value.cosSquared;
  b.stage(
    'inclination',
    'Угол между секущей плоскостью и основанием',
    'Вертикальное ребро перпендикулярно основанию. По теореме о трёх перпендикулярах обе стороны линейного угла перпендикулярны следу сечения. В прямоугольном треугольнике квадрат косинуса равен отношению квадрата прилежащего катета к квадрату гипотенузы.',
    320,
    [angle],
    [
      row(linear, (n) => `${n.line([A, K])}\\perp (${n.plane(angle.binding.second)}),\\quad ${n.line([K, H])}\\perp ${n.line([P, Q])}`),
      row(angle, (n) => `\\cos^{2}\\varphi=\\cos^{2}\\angle ${[K, H, A].map(n.tex).join('')}`),
      row(right, (n) => `\\cos^{2}\\varphi=\\dfrac{${n.line([A, H])}^{2}}{${n.line([A, H])}^{2}+${n.line([A, K])}^{2}}`),
      row(
        angle,
        () =>
          `\\cos^{2}\\varphi=${quotient(simple(length(h, [A, H])), `${simple(length(h, [A, H]))}+${simple(length(mk, [A, K]))}`)}=${simple(cosine)}`,
      ),
    ],
  );
  const cuts = one('section.area-corner-cuts'),
    projection = one('section.area-projection'),
    goal = one('section.area-goal');
  const triangles = proof.applications.filter((a): a is AppOf<'area.right-triangle'> => a.binding.kind === 'area.right-triangle');
  if (triangles.length !== 2 || cuts.binding.cuts.length !== 2) throw Error('Unexpected corner-cut decomposition');
  const triangleValues = triangles.map((a) => claim(a, 'triangle-area-sq').value),
    removed = triangleValues.map((v) => radSqrt(v));
  if (removed.some((v) => !v)) throw Error('Unsupported triangle area root');
  const removedSum = radAdd(removed[0]!, removed[1]!);
  const projected = claim(cuts, 'polygon-area-sq'),
    result = claim(projection, 'polygon-area-sq');
  b.stage(
    'projection-area',
    'Площадь сечения по его проекции',
    'Из прямоугольника вычитаем два непересекающихся угловых треугольника: площадь каждого равна половине произведения катетов. Все вершины имеют доказанные ортогональные проекции. Площадь проекции равна площади сечения, умноженной на положительный косинус угла плоскостей.',
    330,
    [goal],
    [
      ...triangles.map((app) =>
        row(app, (n) => {
          const at = app.binding.rightVertex,
            ends = app.binding.triangle.filter((p) => p !== at);
          return `S_{${app.binding.triangle.map(n.tex).join('')}}=${quotient(`${n.line([at, ends[0]])}\\cdot ${n.line([at, ends[1]])}`, '2')}=${quotient(`${root(inputLength(app, [at, ends[0]]))}\\cdot ${root(inputLength(app, [at, ends[1]]))}`, '2')}=${root(claim(app, 'triangle-area-sq').value)}`;
        }),
      ),
      row(cuts, () => `S_{-}=${root(triangleValues[0])}+${root(triangleValues[1])}=${simple(removedSum)}`),
      row(cuts, () => `S_{\\mathrm{pr}}=${root(claim(rectangle, 'polygon-area-sq').value)}-${simple(removedSum)}=${root(projected.value)}`),
      row(
        projection,
        (n) => `\\operatorname{pr}(${projection.binding.cycle.map(n.tex).join('')})=${projection.binding.projected.map(n.tex).join('')}`,
      ),
      row(projection, () => `S^{2}=\\dfrac{S_{\\mathrm{pr}}^{2}}{\\cos^{2}\\varphi}`),
      row(projection, () => `S^{2}=${simple(projected.value)}:\\left(${simple(cosine)}\\right)=${simple(result.value)}`),
      row(goal, () => `S=${root(result.value)}`),
    ],
  );
  return b.finish();
}

export function sectionTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (snapshot.section?.kind === 'section-kind') {
    const hexagon = hexagonalPrismTeachingModel(snapshot, proof);
    if (hexagon) return hexagon;
  }
  const nativeCorner = nativeBoxCornerTeachingModel(snapshot, proof);
  if (nativeCorner) return nativeCorner;
  const classification = kindTeachingModel(snapshot, proof);
  if (classification) return classification;
  const root = proof.applications.find((a) => a.id === proof.root.app);
  if (root?.rule !== 'section.area-goal' || snapshot.id !== proof.snapshot) return null;
  try {
    proof = { ...proof, applications: [...proof.applications].sort((a, b) => a.id.localeCompare(b.id)) };
    const model =
      nativeSectionTeachingModel(snapshot, proof) ??
      prismAreaTeachingModel(snapshot, proof) ??
      hexagonalPrismTeachingModel(snapshot, proof) ??
      diagonalPrismAreaTeachingModel(snapshot, proof) ??
      pyramidProjectedHeightTeachingModel(snapshot, proof) ??
      nativePyramidAreaTeachingModel(snapshot, proof) ??
      retainedSymmetricSectionTeachingModel(snapshot, proof) ??
      generalParallelFaceAreaTeachingModel(snapshot, proof) ??
      retainedTetrahedronAreaTeachingModel(snapshot, proof) ??
      retainedTraceAreaTeachingModel(snapshot, proof) ??
      pyramid(snapshot, proof) ??
      cube(snapshot, proof);
    if (!model) return null;
    // Validate the semantic partition before heuristic inlining can attach a shared
    // incidence fact to an unrelated construction. Unsupported DAGs use ordinary rendering.
    buildRenderPlan(snapshot, proof, SECTION_RULES, {
      policy: {
        id: 'section-teaching-compatibility',
        partition: () => model.stages.map((stage) => stage.applications),
        split: (block) => teachingPartitions(block, model),
      },
    });
    return model;
  } catch {
    return null;
  }
}

/** Join only whole existing blocks. Splitting later restores the model's exact stages. */
export function teachingGroups(blocks: readonly RenderBlock[], model: SectionTeachingModel): readonly (readonly string[])[] {
  const owners = model.stages.map((_, i) => i);
  const find = (i: number): number => (owners[i] === i ? i : (owners[i] = find(owners[i])));
  for (const block of blocks) {
    const stages = block.applications.map((app) => model.stageOf.get(app.id)!);
    for (const i of stages) owners[find(i)] = find(stages[0]);
  }
  const groups = new Map<number, string[]>();
  for (const block of blocks) {
    const key = find(model.stageOf.get(block.applications[0].id)!);
    groups.set(key, [...(groups.get(key) ?? []), ...block.applications.map((app) => app.id)]);
  }
  return [...groups.values()];
}

/** Partition only a complete union of checked teaching stages. */
export function teachingPartitions(block: RenderBlock, model: SectionTeachingModel): readonly (readonly string[])[] {
  const ids = new Set(block.applications.map((app) => app.id));
  const stages = model.stages.filter((stage) => stage.applications.some((id) => ids.has(id)));
  if (!stages.length || !stages.every((stage) => stage.applications.every((id) => ids.has(id))))
    throw Error('Incomplete union of section teaching stages');
  return stages.map((stage) => stage.applications);
}
