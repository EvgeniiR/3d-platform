/** Independent clause/law extensions for the constructed native section source profile. */
import { displayName } from '../../math/format';
import { RAD_ONE, RAD_ZERO, radAbs, radDiv, radEq, radFromInt, radMul, radNeg, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import { readTexQuantity, type NamedQuantity } from '../claim/texArithmetic';
import type { Application, Claim, LineRef, ProofSnapshot } from '../claim/types';

export interface NativeConstructedRuleReadbackContext {
  readonly snapshot: ProofSnapshot;
  readonly app: Application;
  readonly inputs: readonly Claim[];
  readonly allowedClaims: readonly Claim[];
  readonly activeClaims: readonly Claim[];
  readonly names: Readonly<Record<string, string>>;
  readonly locale: 'ru' | 'en';
  readonly rows: readonly { readonly text: string; readonly role: string; readonly note: string; readonly fragmentId: string }[];
  points(text: string): string[];
  segment(text: string): LineRef;
  plane(text: string): string;
  texPoint(id: string): string;
  texLine(line: LineRef): string;
  normalize(text: string): string;
  readNumber(text: string): { readonly value: Rad } | null;
  record(claim: Claim): void;
  require(condition: unknown, message: string): void;
}
export interface NativeConstructedRuleReadback {
  readonly reasons: readonly string[];
  readonly aliases: ReadonlyMap<string, NamedQuantity>;
  readClause(clause: string, role: string, expectedClaim?: Claim): boolean;
  validate(): void;
}

type Division = Extract<Claim, { kind: 'division' }>;
const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const lineKey = (line: LineRef) => stableKey([...line].sort());
const sameLine = (first: LineRef, second: LineRef) => lineKey(first) === lineKey(second);
const NEW_RULES = new Set([
  'construction.midpoint',
  'incidence.affine',
  'section.noncollinear',
  'section.direction-transfer',
  'section.thales-converse',
  'parallel.midpoint-transfer',
  'position.division-outside',
  'section.diagonal-midpoints',
  'section.parallelogram-bimedian',
  'section.division-solve',
  'area.triangle-homothety',
  'section.area-interior-fan',
  'metric.division-length',
  'metric.affine-length',
  'parallel.on-line',
  'parallel.perpendicular-transfer',
  'section.scale-length',
]);
/* This closed prose grammar does not call templates or runtime translation lookup. */
const REASONS: Readonly<Record<string, readonly [string, string][]>> = {
  'incidence.affine': [
    [
      'Принадлежность точек и прямых следует из определений плоскостей и построенных точек.',
      'The point and line memberships follow from the definitions of the planes and constructed points.',
    ],
  ],
  'incidence.definition': [
    [
      'Принадлежность точек и прямых следует из определений плоскостей и построенных точек.',
      'The point and line memberships follow from the definitions of the planes and constructed points.',
    ],
  ],
  'section.noncollinear': [
    [
      'Три различные вершины выпуклого многоугольника не лежат на одной прямой.',
      'Three distinct vertices of a convex polygon are not collinear.',
    ],
  ],
  'section.direction-transfer': [
    [
      'Параллельные векторы имеют одно направление относительно плоскости.',
      'Parallel vectors have the same direction relative to a plane.',
    ],
  ],
  'section.thales-converse': [
    [
      'Равные направленные доли на двух сторонах треугольника задают параллельный отрезок с тем же коэффициентом.',
      'Equal directed ratios on two sides of a triangle determine a parallel segment with the same scale factor.',
    ],
    [
      'Отрезок, соединяющий середины двух сторон треугольника, параллелен третьей стороне и равен её половине.',
      'The segment joining the midpoints of two sides of a triangle is parallel to the third side and half its length.',
    ],
  ],
  'parallel.midpoint-transfer': [
    [
      'Равные направленные половины параллельных отрезков задают параллелограмм; его противоположные стороны равны и параллельны.',
      'Equal directed halves of parallel segments form a parallelogram; its opposite sides are equal and parallel.',
    ],
  ],
  'position.division-outside': [
    [
      'Прямая через точку плоскости и внешнюю точку пересекает плоскость только в первой точке. Ненулевая доля исключает эту точку.',
      'A line through a point of a plane and an outside point meets the plane only at the first point. A nonzero division share excludes that point.',
    ],
  ],
  'section.diagonal-midpoints': [
    [
      'Диагонали параллелограмма делятся точкой пересечения пополам. Середина одной диагонали поэтому является серединой другой.',
      'The diagonals of a parallelogram bisect each other. The midpoint of one diagonal is therefore the midpoint of the other.',
    ],
  ],
  'section.parallelogram-bimedian': [
    [
      'Центральная симметрия параллелограмма переводит противоположные стороны и их середины друг в друга. Поэтому центр диагоналей является серединой отрезка между этими серединами.',
      'Central symmetry of the parallelogram maps opposite sides and their midpoints to each other. Therefore the intersection of the diagonals is the midpoint of the segment joining these midpoints.',
    ],
  ],
  'section.division-solve': [
    [
      'x и y обозначают направленные доли относительно одного отрезка. Из доказанных равенств выражаем искомую долю.',
      'x and y are directed shares relative to one segment. Solve for the required share using the proved equalities.',
    ],
  ],
  'section.scale-length': [
    [
      'Длины изменяются в отношении абсолютных значений коэффициента, а квадраты длин — в отношении его квадрата.',
      'Lengths scale by the absolute coefficient, and squared lengths scale by its square.',
    ],
  ],
  'parallel.on-line': [
    [
      'Две доказанные различные точки на прямой определяют её направление.',
      'Two established distinct points on a line determine its direction.',
    ],
  ],
  'parallel.perpendicular-transfer': [
    [
      'Направления отрезков параллельны, поэтому перпендикулярность к одному направлению переносится на другое.',
      'The segment directions are parallel, so perpendicularity to one direction transfers to the other.',
    ],
    [
      'Указанные точки лежат на одной прямой, поэтому прямой угол с её направлением сохраняется.',
      'The displayed points lie on one line, so the right angle with its direction is unchanged.',
    ],
    [
      'Отрезки совпадают, поэтому прямой угол с их направлением сохраняется.',
      'The segments coincide, so the right angle with their direction is unchanged.',
    ],
  ],
  'area.triangle-homothety': [
    [
      'Три доказанные направленные доли от общего центра одинаковы. Соответствующие треугольники подобны с коэффициентом |t|; их площади относятся как t², в том числе при отрицательном t.',
      'The three proved directed shares from the common centre are equal. The corresponding triangles are similar with scale |t|; their areas have ratio t², including when t is negative.',
    ],
  ],
  'section.area-interior-fan': [
    [
      'Точка лежит строго между несоседними вершинами строго выпуклого многоугольника, поэтому находится внутри него. Отрезки к вершинам разбивают многоугольник на все указанные треугольники без перекрытий; складываем их доказанные площади.',
      'The point lies strictly between nonadjacent vertices of a strictly convex polygon, so it lies inside it. Segments to the vertices partition the polygon into all the indicated triangles without overlap; we add their proved areas.',
    ],
  ],
};

function signedScale(claim: Claim, first: LineRef, second: LineRef): Rad | null {
  if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') return null;
  const raw = claim.kind === 'directed-scale' ? claim.scale : RAD_ONE;
  if (radSign(raw) === 0) return null;
  if (sameLine(claim.first, first) && sameLine(claim.second, second))
    return (claim.first[0] === first[0]) === (claim.second[0] === second[0]) ? raw : radNeg(raw);
  if (sameLine(claim.first, second) && sameLine(claim.second, first)) {
    const reciprocal = radDiv(RAD_ONE, raw);
    return reciprocal && ((claim.first[0] === second[0]) === (claim.second[0] === first[0]) ? reciprocal : radNeg(reciprocal));
  }
  return null;
}
function divisionAt(claim: Division, point: string, a: string, b: string): Rad | null {
  if (claim.point !== point || !sameLine([claim.a, claim.b], [a, b])) return null;
  return claim.a === a ? claim.t : radSub(RAD_ONE, claim.t);
}

/** The common reader supplies its lexer, arithmetic resolver, port recorder and final clause order. */
export function createNativeConstructedRuleReadback(ctx: NativeConstructedRuleReadbackContext): NativeConstructedRuleReadback | null {
  if (!NEW_RULES.has(ctx.app.rule) && !ctx.allowedClaims.some((claim) => ['division', 'directed-scale', 'on-line'].includes(claim.kind)))
    return null;
  const ensure: (condition: unknown, message: string) => asserts condition = (condition, message) => ctx.require(condition, message);
  const { app, inputs, locale } = ctx,
    b = app.binding,
    divisions = ctx.allowedClaims.filter((claim): claim is Division => claim.kind === 'division'),
    aliases = new Map<string, NamedQuantity>(),
    reasons = (REASONS[app.rule] ?? []).map((pair) => pair[locale === 'ru' ? 0 : 1]);
  if (b.kind === 'section.thales-converse') {
    const scale = app.outputs.find((claim) => claim.kind === 'directed-scale');
    if (scale?.kind !== 'directed-scale' || !radEq(scale.scale, HALF)) reasons.splice(1);
  }
  if (b.kind === 'parallel.perpendicular-transfer') {
    const shared = b.first.some((point) => b.second.includes(point));
    const branch = !shared ? 0 : b.second.some((point) => !b.first.includes(point)) ? 1 : 2;
    reasons.splice(0, reasons.length, REASONS[app.rule][branch][locale === 'ru' ? 0 : 1]);
  }
  const plain = (point: string) => displayName(ctx.names[point]),
    plainLine = (line: LineRef) => line.map(plain).join(''),
    polygon = (cycle: readonly string[]) => cycle.map(ctx.texPoint).join('');
  const alias = (name: string, value: Rad) => aliases.set(name, { length: value, squared: radSquare(value) });
  const knownDivision = (point: string, a: string, end: string) => {
    for (const claim of divisions) {
      const value = divisionAt(claim, point, a, end);
      if (value) return { claim, value };
    }
    return null;
  };
  if (b.kind === 'construction.midpoint')
    reasons.push(
      locale === 'ru'
        ? 'Обозначим ' + plain(b.point) + ' середину отрезка ' + plainLine([b.a, b.b]) + '.'
        : 'Let ' + plain(b.point) + ' be the midpoint of segment ' + plainLine([b.a, b.b]) + '.',
    );
  if (b.kind === 'source.admit' && app.outputs[0]?.kind === 'division') {
    const d = app.outputs[0];
    ensure(radEq(d.t, HALF), 'source division is outside the midpoint schema');
    reasons.push(
      locale === 'ru'
        ? plain(d.point) + ' — середина ' + plainLine([d.a, d.b]) + ' по условию.'
        : plain(d.point) + ' is the midpoint of ' + plainLine([d.a, d.b]) + ' by the givens.',
    );
  }
  if (b.kind === 'metric.division-length') {
    const pieces = app.outputs.filter((claim) => ctx.activeClaims.some((active) => factKey(active) === factKey(claim)));
    const conclusions = pieces.map((claim) => {
      ensure(claim.kind === 'length-sq', 'a divided piece is not a positive length');
      const end = sameLine(claim.segment, [b.a, b.point]) ? b.a : b.b;
      return plainLine([end, b.point]) + ' = ½·' + plainLine([b.a, b.b]);
    });
    reasons.push(
      locale === 'ru'
        ? plain(b.point) + ' — середина ' + plainLine([b.a, b.b]) + ', поэтому ' + conclusions.join(', ') + '.'
        : plain(b.point) + ' is the midpoint of ' + plainLine([b.a, b.b]) + ', so ' + conclusions.join(', ') + '.',
    );
  }
  if (b.kind === 'metric.affine-length')
    reasons.push(
      locale === 'ru'
        ? plain(b.point) +
            ' — середина ' +
            plainLine([b.a, b.b]) +
            ', поэтому ' +
            plainLine([b.vertex, b.point]) +
            ' — медиана. Формула медианы следует из теоремы косинусов: косинусы смежных углов при середине противоположны.'
        : plain(b.point) +
            ' is the midpoint of ' +
            plainLine([b.a, b.b]) +
            ', so ' +
            plainLine([b.vertex, b.point]) +
            ' is a median. The median formula follows from the law of cosines: supplementary angles at the midpoint have opposite cosines.',
    );

  let convertedEquation = false,
    isolatedEquation = false,
    targetAlias = false,
    similarity = false,
    absoluteScale = false,
    interiorRange = false,
    interiorRatio = false;
  const homothetyShares = new Set<number>(),
    thalesShares = new Set<number>();
  let homothetyScale: Rad | undefined;
  if (b.kind === 'area.triangle-homothety') {
    const values = b.first.map((point, at) => knownDivision(point, b.apex, b.second[at]));
    ensure(
      values.every((value) => value !== null),
      'homothety lacks a matched retained share',
    );
    homothetyScale = values[0]!.value;
    ensure(
      values.every((value) => radEq(value!.value, homothetyScale!)),
      'homothety changes a signed correspondence',
    );
    alias('t', homothetyScale);
    alias('k', radAbs(homothetyScale));
  }
  if (b.kind === 'section.area-interior-fan') {
    const value = knownDivision(b.centre, b.diagonal[0], b.diagonal[1]);
    ensure(value && radSign(value.value) > 0 && radSign(radSub(RAD_ONE, value.value)) > 0, 'fan lacks a strict retained diagonal share');
    const first = b.cycle.indexOf(b.diagonal[0]),
      second = b.cycle.indexOf(b.diagonal[1]),
      distance = Math.abs(first - second);
    ensure(first >= 0 && second >= 0 && distance > 1 && distance < b.cycle.length - 1, 'fan uses adjacent or foreign diagonal endpoints');
    alias('t', value.value);
  }
  let linear: readonly [Rad, Rad] | undefined;
  if (b.kind === 'section.division-solve') {
    ensure(inputs.length === 1 && inputs[0].kind === 'division' && b.equations.length === 1, 'outside the single-equation ratio reader');
    const d = inputs[0],
      target = b.target,
      actual = app.outputs[0];
    ensure(actual.kind === 'division', 'missing target division');
    const x = (point: string) => (point === target.point ? RAD_ONE : RAD_ZERO),
      constant = (point: string) => (point === target.b ? RAD_ONE : RAD_ZERO);
    linear = [
      radSub(radSub(x(d.point), radMul(radSub(RAD_ONE, d.t), x(d.a))), radMul(d.t, x(d.b))),
      radNeg(radSub(radSub(constant(d.point), radMul(radSub(RAD_ONE, d.t), constant(d.a))), radMul(d.t, constant(d.b)))),
    ];
    ensure(radSign(linear[0]) !== 0, 'target share is not isolated by the retained equation');
    alias('x', actual.t);
  }
  if (b.kind === 'section.scale-length') {
    const value = signedScale(inputs[0], b.first, b.second);
    ensure(value, 'measured scale has no actual directed relation');
    alias('k', value);
  }

  const ratio = (text: string) => {
    const match = /^\\dfrac\{\\overline\{(.+?)\}\}\{\\overline\{(.+?)\}\}$/.exec(text.trim());
    if (!match) return null;
    const first = ctx.segment(match[1]),
      second = ctx.segment(match[2]);
    ensure(first[0] === second[0], 'a directed share changes its common origin');
    const found = knownDivision(first[1], second[0], second[1]);
    ensure(found, 'a directed share has no actual retained division');
    return { ...found, point: first[1], a: second[0], b: second[1] };
  };
  const readClause = (clause: string, _role: string, expectedClaim?: Claim): boolean => {
    const terms = clause.split('=').map((term) => term.trim());
    if (terms[0] === 'x' && terms.length === 2 && b.kind === 'section.division-solve') {
      const value = ratio(terms[1]);
      if (value) {
        ensure(value.point === b.target.point && value.a === b.target.a && value.b === b.target.b, 'x names a different directed target');
        targetAlias = true;
        return true;
      }
    }
    const share = ratio(terms[0]);
    if (share) {
      ensure(
        terms.length >= 2 &&
          terms.slice(1).every((term) => {
            const number = ctx.readNumber(term);
            return number && radEq(number.value, share.value);
          }),
        'false or unread directed-share substitution',
      );
      ctx.record(share.claim);
      if (b.kind === 'area.triangle-homothety' && terms.includes('t'))
        b.first.forEach((point, at) => {
          if (share.point === point && share.a === b.apex && share.b === b.second[at]) homothetyShares.add(at);
        });
      if (b.kind === 'section.thales-converse')
        b.second.forEach((point, at) => {
          if (share.point === point && share.a === b.apex && share.b === b.first[at]) thalesShares.add(at);
        });
      if (
        b.kind === 'section.area-interior-fan' &&
        terms.includes('t') &&
        share.point === b.centre &&
        sameLine([share.a, share.b], b.diagonal)
      )
        interiorRatio = true;
      return true;
    }
    const onLine = /^(.+?)\\in\s*\((.+)\)$/.exec(clause);
    if (onLine) {
      const right = ctx.points(onLine[2]);
      if (right.length === 2) {
        const left = ctx.points(onLine[1]);
        ensure(left.length === 1, 'on-line membership needs one actual point');
        const claim = ctx.allowedClaims.find(
          (claim) => claim.kind === 'on-line' && claim.point === left[0] && sameLine(claim.line, right as unknown as LineRef),
        );
        ensure(claim, 'an on-line clause has no real allowed port');
        ctx.record(claim);
        return true;
      }
    }
    const vectorScale = /^\\overrightarrow\{(.+?)\}=(.*?)\\overrightarrow\{(.+?)\}$/.exec(clause);
    if (vectorScale) {
      const first = ctx.segment(vectorScale[1]),
        second = ctx.segment(vectorScale[3]),
        coefficient = vectorScale[2].replace(/\\cdot\s*$/, '').trim(),
        value = coefficient ? ctx.readNumber(coefficient)?.value : RAD_ONE;
      ensure(value, 'unread directed vector coefficient');
      const candidates = ctx.allowedClaims.filter(
        (claim) =>
          claim.kind === 'directed-scale' &&
          (() => {
            const actual = signedScale(claim, first, second);
            return actual && radEq(actual, value);
          })(),
      );
      const claim = candidates.find((claim) => expectedClaim && factKey(claim) === factKey(expectedClaim)) ?? candidates[0];
      if (claim) {
        ctx.record(claim);
        return true;
      }
      if (coefficient) ensure(false, 'a directed-scale clause changes its actual relation');
    }
    const similar = /^\\triangle\s*(.+?)\\sim\\triangle\s*(.+?)$/.exec(clause);
    if (similar) {
      ensure(b.kind === 'area.triangle-homothety', 'triangle similarity has no admitted homothety owner');
      ensure(
        stableKey(ctx.points(similar[1].trim())) === stableKey(b.first) && stableKey(ctx.points(similar[2].trim())) === stableKey(b.second),
        'triangle similarity changes its matched vertex order',
      );
      similarity = true;
      return true;
    }
    if (ctx.normalize(clause) === 'k=|t|') {
      ensure(b.kind === 'area.triangle-homothety' && homothetyScale, 'an absolute similarity coefficient has no homothety owner');
      absoluteScale = true;
      return true;
    }
    if (ctx.normalize(clause) === '0<t<1') {
      ensure(b.kind === 'section.area-interior-fan', 'an interior range has no admitted fan owner');
      interiorRange = true;
      return true;
    }
    if (b.kind === 'section.division-solve' && terms.length === 2 && /x$/.test(terms[0])) {
      const prefix = terms[0]
          .slice(0, -1)
          .replace(/\\cdot\s*$/, '')
          .trim(),
        coefficient = prefix === '' || prefix === '+' ? RAD_ONE : prefix === '-' ? radNeg(RAD_ONE) : readTexQuantity(prefix)?.value,
        right = readTexQuantity(terms[1])?.value;
      if (coefficient && right) {
        const [c, constant] = linear!;
        if ((radEq(coefficient, c) && radEq(right, constant)) || (radEq(coefficient, radNeg(c)) && radEq(right, radNeg(constant))))
          convertedEquation = true;
        else
          ensure(
            radEq(coefficient, RAD_ONE) && radEq(right, aliases.get('x')!.length!),
            'the linear row is not the retained equation or its isolation',
          );
        if (radEq(coefficient, RAD_ONE) && radEq(right, aliases.get('x')!.length!)) isolatedEquation = true;
        return true;
      }
    }
    return false;
  };
  const hasLaw = (law: string) => ctx.rows.some((row) => ctx.normalize(row.text) === ctx.normalize(law));
  return {
    reasons,
    aliases,
    readClause,
    validate() {
      if (b.kind === 'section.division-solve')
        ensure(targetAlias && convertedEquation && isolatedEquation, 'missing target alias, faithful linear equation or signed isolation');
      if (b.kind === 'section.thales-converse')
        ensure(thalesShares.size === 2, 'the two actual Thales shares are not normalized about its apex');
      if (b.kind === 'area.triangle-homothety')
        ensure(
          homothetyShares.size === 3 &&
            similarity &&
            absoluteScale &&
            hasLaw('S_{' + polygon(b.first) + '}=t^{2}\\cdot S_{' + polygon(b.second) + '}'),
          'missing matched signed shares, similarity or ordinary-area square law',
        );
      if (b.kind === 'section.area-interior-fan') {
        const sectors = b.cycle.map((point, at) => 'S_{' + polygon([b.centre, point, b.cycle[(at + 1) % b.cycle.length]]) + '}');
        ensure(
          interiorRatio && interiorRange && hasLaw('S_{' + polygon(b.cycle) + '}=' + sectors.join('+')),
          'missing strict diagonal membership or a complete ordered sector sum',
        );
      }
      if (b.kind === 'metric.affine-length')
        ensure(
          hasLaw(
            ctx.texLine([b.vertex, b.point]) +
              '^2=\\dfrac{' +
              ctx.texLine([b.vertex, b.a]) +
              '^2+' +
              ctx.texLine([b.vertex, b.b]) +
              '^2}2-\\dfrac{' +
              ctx.texLine([b.a, b.b]) +
              '^2}4',
          ),
          'missing the actual median-side law',
        );
      if (b.kind === 'metric.division-length')
        for (const claim of ctx.activeClaims) {
          ensure(claim.kind === 'length-sq', 'a midpoint piece is not a length');
          const end = sameLine(claim.segment, [b.a, b.point]) ? b.a : b.b;
          const lhs = ctx.texLine([end, b.point]) + '=';
          ensure(
            ctx.rows.some((row) => {
              const text = ctx.normalize(row.text);
              return (
                text === ctx.normalize(lhs + '\\dfrac{1}{2}\\,' + ctx.texLine([b.a, b.b])) ||
                text === ctx.normalize(lhs + '\\frac{1}{2}\\,' + ctx.texLine([b.a, b.b]))
              );
            }),
            'missing the half-length law for an actual active piece',
          );
        }
      if (b.kind === 'section.scale-length')
        ensure(
          hasLaw(ctx.texLine(b.first) + '^2=k^2\\cdot ' + ctx.texLine(b.second) + '^2') &&
            ctx.rows.some((row) => /^k=/.test(ctx.normalize(row.text))),
          'missing the actual signed scale or squared-length law',
        );
    },
  };
}
