/** Elementary angle and directed-translation fragments from the checked proof only. */
import { tr } from '../../i18n/messages';
import { preferredAngle, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radAdd, radDiv, radEq, radFromInt, radNeg, radSqrt, radSub, type Rad } from '../../math/rad';
import type { AngleValue, Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import {
  angleFromValue,
  equalityChainTex,
  quotientSubstitutionTex,
  ratioSubstitutionTex,
  substitutedTerm,
  substitutionLines,
  conversionLines,
  conversionNote,
} from '../helpers';
import type { AngleFragmentRenderer, AngleMathFragment, MathRuntime } from './angleTypes';
import { createMathNames } from './math';
import { vCross, vIsZero, vSub } from '../../math/vec3';

const OWNED = new Set([
  'angle.cosine',
  'angle.equilateral',
  'angle.scaled-rays',
  'angle.right-ratio',
  'angle.right-tangent',
  'angle.lines',
  'angle.lines-directions',
  'angle.rays-directions',
  'construction.translation',
  'incidence.translation',
  'incidence.translation-direction',
  'metric.translation-length',
  'parallel.on-line',
]);

export function angleMetricProfile(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  if (!OWNED.has(app.rule)) return null;
  switch (app.rule) {
    case 'angle.cosine':
      return 9;
    case 'angle.equilateral':
      return 2;
    case 'angle.scaled-rays':
      return 4;
    case 'angle.right-ratio':
      return 5;
    case 'angle.right-tangent':
      return 3;
    case 'angle.lines':
      return 4;
    case 'angle.lines-directions':
      return app.outputs.some((claim) => claim.kind === 'angle' && claim.value.cosSign === 0) ? 2 : 1;
    case 'angle.rays-directions':
      return 1;
    case 'construction.translation':
      return Math.max(1, app.outputs.filter((claim, i) => consumed.get(app.id)?.has(i) && claim.kind === 'equal-directed-segments').length);
    case 'incidence.translation':
    case 'incidence.translation-direction':
    case 'parallel.on-line':
      return 0;
    case 'metric.translation-length':
      return 7;
    default:
      throw new Error('Unprofiled elementary angle fragment');
  }
}

/**
 * The `angle.right-tangent` application whose angle this application concludes unchanged (the value passes through rays, a
 * carrier change or a linear angle without change), or null.
 */
export function legTangentProducer(applications: readonly Application[], app: Application): Application | null {
  const archive = new Map(applications.map((member) => [member.id, member]));
  const angle = (member: Application) => member.outputs.find((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle');
  const value = angle(app)?.value;
  if (!value || value.cosSign < 0) return null;
  const seen = new Set<string>();
  const reach = (member: Application): Application | null => {
    if (seen.has(member.id)) return null;
    seen.add(member.id);
    if (member.rule === 'angle.right-tangent') return member;
    for (const ref of member.premises) {
      const producer = archive.get(ref.app);
      const produced = producer?.outputs[ref.output];
      if (producer && produced?.kind === 'angle' && produced.value.cosSign >= 0 && radEq(produced.value.cosSquared, value.cosSquared)) {
        const found = reach(producer);
        if (found) return found;
      }
    }
    return null;
  };
  return reach(app);
}
/**
 * `tg φ = opposite : adjacent = t`: the angle of the legs is the answer's angle, closed by its tangent. Empty where the
 * answer is not written with `arctg`. `stated` is set where the same step already holds the tangent of the legs.
 */
export function legTangentLine(
  producer: Application,
  cosine: { readonly exact: Rad | null },
  line: (edge: LineRef) => string,
  stated = false,
): string[] {
  const binding = producer.binding;
  const tangent = cosine.exact && preferredAngle('arccos', cosine.exact);
  if (binding.kind !== 'angle.right-tangent' || !tangent || tangent.fn !== 'arctg') return [];
  // The step that computed `tg θ` already holds the legs: the angle's own tangent is that value.
  if (stated) return [`\\operatorname{tg}\\varphi=\\operatorname{tg}\\theta=${radToTex(tangent.value)}`];
  const far = [binding.a, binding.b].find((point) => point !== binding.right)!;
  return [
    `\\operatorname{tg}\\varphi=\\dfrac{${line([binding.right, far])}}{${line([binding.at, binding.right])}}=${radToTex(tangent.value)}`,
  ];
}

function cosine(value: AngleValue) {
  const magnitude = rootValue(value.cosSquared);
  return value.cosSign < 0
    ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
    : magnitude;
}

export function createAngleMetricTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, { block, naming, title: initialTitle = '', onUse }): AngleMathFragment | null => {
    if (!OWNED.has(app.rule)) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Angle fragment application is outside its checked proof');
    const names = createMathNames(naming, onUse),
      { plain, tex, line, plainLine, plane, plainPlane } = names;
    const lines: string[] = [],
      notes: string[] = [],
      segments: LineRef[] = [],
      planes: string[] = [];
    const angles: { at: string; first: string; second: string }[] = [];
    let title = initialTitle;
    const inputs = math.premises(app),
      binding = app.binding;
    const angle = () => {
      const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle');
      if (!output) throw new Error('Angle fragment needs its checked angle output');
      return output;
    };
    const measured = (a: string, b: string): Rad | undefined =>
      inputs.find(
        (claim): claim is Extract<Claim, { kind: 'length-sq' }> =>
          claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b),
      )?.value;
    const rayLabel = (at: string, a: string, b: string) => {
      lines.push(`\\theta=\\angle ${tex(a)}${tex(at)}${tex(b)}`);
      segments.push([at, a], [at, b]);
      angles.push({ at, first: a, second: b });
    };
    /**
     * The sentence that ties a ray of the measured angle to the given line it replaces: the ray is parallel to the line
     * or lies on it. Empty where the rays are the given lines themselves, or where both are replaced.
     */
    const replacedLineTie = (): string => {
      if (binding.kind !== 'angle.lines') return '';
      const ray = inputs.find((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle')?.target;
      if (ray?.kind !== 'rays') return '';
      const position = (id: string) => naming.point(id).position;
      const same = (x: LineRef, y: LineRef) => x.every((point) => y.includes(point));
      const collinear = (x: LineRef, y: LineRef) =>
        !vIsZero(vSub(position(x[0]), position(x[1]))) &&
        vIsZero(vCross(vSub(position(x[1]), position(x[0])), vSub(position(y[1]), position(y[0])))) &&
        vIsZero(vCross(vSub(position(x[1]), position(x[0])), vSub(position(y[0]), position(x[0]))));
      const rays: LineRef[] = [
        [ray.at, ray.first],
        [ray.at, ray.second],
      ];
      for (const [kept, replaced] of [
        [binding.first, binding.second],
        [binding.second, binding.first],
      ] as const) {
        const keptRay = rays.find((candidate) => same(candidate, kept)),
          other = rays.find((candidate) => candidate !== keptRay);
        if (!keptRay || !other || same(other, replaced)) continue;
        return collinear(other, replaced)
          ? tr('{{0}} лежит на прямой {{1}}, поэтому угол между прямыми {{2}} и {{1}} — это угол между {{2}} и {{0}}. ', [
              plainLine(...other),
              plainLine(...replaced),
              plainLine(...kept),
            ])
          : tr('{{0}} ∥ {{1}}, поэтому угол между прямыми {{2}} и {{1}} равен углу между {{2}} и {{0}}. ', [
              plainLine(...other),
              plainLine(...replaced),
              plainLine(...kept),
            ]);
      }
      return '';
    };
    switch (binding.kind) {
      case 'angle.equilateral': {
        const { at, a, b } = binding;
        title ||= tr('Угол равностороннего треугольника');
        lines.push(`${line([at, a])}=${line([at, b])}=${line([a, b])}`, `\\theta=\\angle ${tex(a)}${tex(at)}${tex(b)}=60^\\circ`);
        segments.push([at, a], [at, b], [a, b]);
        angles.push({ at, first: a, second: b });
        notes.push(
          inputs[0]?.kind === 'square'
            ? tr('Стороны треугольника {{0}} — диагонали равных квадратов. Поэтому {{0}} равносторонний и каждый его угол равен 60°.', [
                [a, at, b].map(plain).join(''),
              ])
            : tr('Длины трёх сторон равны и положительны. Треугольник равносторонний, поэтому каждый его угол равен 60°.'),
        );
        break;
      }
      case 'angle.scaled-rays': {
        const {
          at,
          a,
          b,
          reference: [o, u, v],
        } = binding;
        const reference = inputs.find((c) => c.kind === 'angle');
        if (reference?.kind !== 'angle') throw Error('Ray transfer needs its checked reference angle');
        const relations = inputs.filter((c) => c.kind === 'directed-scale' || c.kind === 'equal-directed-segments');
        for (const relation of relations) {
          const scale = relation.kind === 'directed-scale' ? radToTex(relation.scale) : '1';
          if (!relation.first.every((id, i) => id === relation.second[i]))
            lines.push(`\\overrightarrow{${line(relation.first)}}=${scale}\\,\\overrightarrow{${line(relation.second)}}`);
          segments.push(relation.first, relation.second);
        }
        lines.push(`\\angle ${tex(u)}${tex(o)}${tex(v)}=${angleFromValue('arccos', cosine(reference.value)).tex}`);
        lines.push(`\\angle ${tex(a)}${tex(at)}${tex(b)}=${angleFromValue('arccos', cosine(angle().value)).tex}`);
        segments.push([at, a], [at, b], [o, u], [o, v]);
        angles.push({ at, first: a, second: b }, { at: o, first: u, second: v });
        title ||= tr('Угол между параллельными лучами');
        notes.push(
          tr(
            'Равенства направленных отрезков задают ориентацию лучей. Одинаковые знаки коэффициентов сохраняют угол, разные заменяют его смежным. Используем найденный угол между соответствующими лучами.',
          ),
        );
        break;
      }
      case 'angle.cosine': {
        const { at, a, b } = binding,
          first = measured(at, a),
          second = measured(at, b),
          opposite = measured(a, b);
        if (!first || !second || !opposite) throw new Error('Cosine fragment needs three checked sides');
        title ||= tr('Косинус угла {{0}}', [plain(a) + plain(at) + plain(b)]);
        rayLabel(at, a, b);
        const x = line([at, a]),
          y = line([at, b]),
          z = line([a, b]);
        const lhs = `2${x}\\cdot ${y}\\cos\\theta`,
          numerator = radSub(radAdd(first, second), opposite);
        lines.push(`\\begin{aligned}${lhs}&=${x}^{2}+${y}^{2}\\\\&\\quad-${z}^{2}\\end{aligned}`);
        lines.push(
          ...substitutionLines(
            lhs,
            [substitutedTerm(first), substitutedTerm(second), substitutedTerm(opposite, radFromInt(-1))],
            radToTex(numerator),
          ),
        );
        lines.push(
          equalityChainTex([
            '\\cos\\theta',
            quotientSubstitutionTex(
              [substitutedTerm(numerator)],
              ['2', valueInContextTex(rootValue(first), 'factor'), valueInContextTex(rootValue(second), 'factor')],
            ),
            cosine(angle().value).tex,
          ]),
        );
        segments.push([a, b]);
        notes.push(tr('Стороны треугольника известны; находим косинус по теореме косинусов, сохраняя его знак.'));
        break;
      }
      case 'angle.right-ratio': {
        const { at, a, b, right } = binding;
        title ||= tr('Угол в прямоугольном треугольнике {{0}}', [[a, at, b].map(plain).join('')]);
        rayLabel(at, a, b);
        if (at === right) lines.push('\\theta=90^\\circ');
        else {
          const far = [at, a, b].find((point) => point !== at && point !== right)!;
          let adjacent = measured(at, right),
            opposite = measured(right, far),
            hypotenuse = measured(at, far);
          const knownAdjacent = adjacent,
            knownHypotenuse = hypotenuse;
          hypotenuse ??= adjacent && opposite ? radAdd(adjacent, opposite) : undefined;
          adjacent ??= hypotenuse && opposite ? radSub(hypotenuse, opposite) : undefined;
          if (!adjacent || !hypotenuse) throw new Error('Ratio fragment needs two sufficient checked sides');
          const adjacentName = line([at, right]),
            hypotenuseName = line([at, far]);
          lines.push(
            !knownHypotenuse
              ? `\\cos\\theta=\\dfrac{${adjacentName}}{\\sqrt{${adjacentName}^{2}+${line([right, far])}^{2}}}`
              : !knownAdjacent
                ? `\\cos\\theta=\\dfrac{\\sqrt{${hypotenuseName}^{2}-${line([right, far])}^{2}}}{${hypotenuseName}}`
                : `\\cos\\theta=\\dfrac{${adjacentName}}{${hypotenuseName}}`,
          );
          const substituted = ratioSubstitutionTex([rootValue(adjacent)], rootValue(hypotenuse)),
            value = cosine(angle().value).tex;
          // Where the numbers already stand as the value, the Pythagorean sum that gave the missing side is the substitution.
          const sum = !opposite
            ? null
            : !knownHypotenuse
              ? `\\dfrac{${valueInContextTex(rootValue(adjacent), 'factor')}}{\\sqrt{${radToTex(adjacent)}+${radToTex(opposite)}}}`
              : !knownAdjacent
                ? `\\dfrac{\\sqrt{${radToTex(hypotenuse)}-${radToTex(opposite)}}}{${rootValue(hypotenuse).tex}}`
                : null;
          lines.push(
            equalityChainTex(
              ['\\cos\\theta', ...(substituted === value && sum ? [sum] : []), substituted, value].filter(
                (part, at, all) => at === 0 || part !== all[at - 1],
              ),
            ),
          );
          // An algebraic cosine need not itself be a finite radical sum. State its checked square as well,
          // so later angle readings use an explicit exact scalar rather than an unevaluated root.
          if (!cosine(angle().value).exact) lines.push(`\\cos^{2}\\theta=${radToTex(angle().value.cosSquared)}`);
        }
        segments.push([right, a === right ? b : a]);
        notes.push(
          at === right
            ? tr('Стороны перпендикулярны, поэтому угол при их общей вершине прямой.')
            : tr(
                'Угол прямой, поэтому недостающую сторону находим по теореме Пифагора; косинус острого угла равен отношению прилежащего катета к гипотенузе.',
              ),
        );
        break;
      }
      case 'angle.right-tangent': {
        const { at, a, b, right } = binding;
        title ||= tr('Угол в прямоугольном треугольнике {{0}}', [[a, at, b].map(plain).join('')]);
        rayLabel(at, a, b);
        const far = [a, b].find((point) => point !== right)!,
          adjacent = measured(at, right),
          opposite = measured(right, far),
          tangent = adjacent && opposite && radSqrt(radDiv(opposite, adjacent) ?? radFromInt(0));
        if (!adjacent || !opposite || !tangent) throw new Error('Tangent fragment needs two checked legs and a rational ratio');
        lines.push(`\\operatorname{tg}\\theta=\\dfrac{${line([right, far])}}{${line([at, right])}}`);
        lines.push(
          equalityChainTex(
            ['\\operatorname{tg}\\theta', ratioSubstitutionTex([rootValue(opposite)], rootValue(adjacent)), radToTex(tangent)].filter(
              (part, at, all) => at === 0 || part !== all[at - 1],
            ),
          ),
        );
        segments.push([right, far]);
        notes.push(tr('В прямоугольном треугольнике тангенс острого угла равен отношению противолежащего катета к прилежащему.'));
        break;
      }
      case 'angle.lines': {
        const premise = inputs.find((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle');
        if (!premise) throw new Error('Line angle fragment needs its checked ray angle');
        title = tr('Угол между прямыми {{0}} и {{1}}', [plainLine(...binding.first), plainLine(...binding.second)]);
        const c = cosine(angle().value);
        // An angle read from the legs of a right triangle is closed by its tangent, not by a cosine nobody computed.
        const legs = legTangentProducer(proof.applications, app),
          byLegs = legs ? legTangentLine(legs, c, line) : [];
        lines.push(
          ...(byLegs.length ? byLegs : [`\\cos\\varphi=|\\cos\\theta|=${c.tex}`, ...conversionLines('arccos', c)]),
          `\\varphi=${angleFromValue('arccos', c).tex}`,
        );
        segments.push(binding.first, binding.second);
        // This step replaces the preceding cue set: retain the checked rays that
        // justify the carrier transfer, including a signed obtuse witness.
        if (premise.target.kind === 'rays') {
          const { at, first, second } = premise.target;
          segments.push([at, first], [at, second]);
          angles.push({ at, first, second });
        }
        // A named carrier replacement already explains an acute transfer. An obtuse
        // ray angle still needs the separate non-obtuse line-angle reading.
        const tie = replacedLineTie();
        const reason =
          premise.value.cosSign < 0
            ? tie +
              tr(
                'Принадлежность и параллельность задают направления прямых. Угол между прямыми не больше 90°, поэтому берём модуль косинуса найденного угла между лучами.',
              )
            : tie || tr('Принадлежность и параллельность задают направления прямых; найденный угол между лучами даёт угол между прямыми.');
        notes.push(reason + (byLegs.length ? '' : conversionNote('arccos', c, reason)));
        break;
      }
      case 'angle.lines-directions': {
        title = tr('Угол между прямыми {{0}} и {{1}}', [plainLine(...binding.first), plainLine(...binding.second)]);
        segments.push(binding.first, binding.second);
        if (angle().value.cosSign === 0) lines.push(`${line(binding.first)}\\perp ${line(binding.second)}`);
        lines.push(`\\varphi=${angle().value.cosSign === 0 ? '90' : '0'}^\\circ`);
        notes.push(
          angle().value.cosSign === 0
            ? tr('Направления прямых перпендикулярны; угол между ними равен 90°.')
            : tr('Направления прямых параллельны; угол между ними равен нулю.'),
        );
        break;
      }
      case 'angle.rays-directions': {
        const value = angle().value;
        title ||= tr('Угол между лучами {{0}} и {{1}}', [plainLine(binding.at, binding.a), plainLine(binding.at, binding.b)]);
        segments.push([binding.at, binding.a], [binding.at, binding.b]);
        lines.push(`\\theta=${value.cosSign === 0 ? '90' : value.cosSign < 0 ? '180' : '0'}^\\circ`);
        if (value.cosSign === 0) angles.push({ at: binding.at, first: binding.a, second: binding.b });
        notes.push(
          value.cosSign === 0
            ? tr('Направления лучей перпендикулярны.')
            : tr('Направленные доли или равные направленные отрезки определяют совпадающие либо противоположные направления лучей.'),
        );
        break;
      }
      case 'construction.translation': {
        title = tr('Параллельный перенос в точку {{0}}', [plain(binding.origin)]);
        const used = math.neededOutputs(app).filter((claim) => claim.kind === 'equal-directed-segments');
        const equalities = used.length ? used : app.outputs.filter((claim) => claim.kind === 'equal-directed-segments').slice(0, 1);
        for (const claim of equalities)
          if (claim.kind === 'equal-directed-segments') {
            lines.push(`\\overrightarrow{${line(claim.first)}}=\\overrightarrow{${line(claim.second)}}`);
            segments.push(claim.first, claim.second);
          }
        notes.push(
          tr('Построим {{0}} параллельным переносом: направленный отрезок {{1}} равен направленному отрезку {{2}}.', [
            plain(binding.point),
            plainLine(binding.origin, binding.point),
            plainLine(binding.from, binding.to),
          ]),
        );
        break;
      }
      case 'incidence.translation-direction':
        planes.push(binding.plane);
        for (const point of [binding.point, binding.origin, ...binding.along]) plain(point);
        segments.push(binding.along);
        notes.push(
          tr(
            'Перенос на направленный отрезок {{0}} параллелен прямой {{1}} плоскости ({{2}}), а {{3}} лежит в ней, поэтому построенная точка лежит в этой плоскости.',
            [plainLine(binding.from, binding.to), plainLine(...binding.along), plainPlane(binding.plane), plain(binding.origin)],
          ),
        );
        break;
      case 'incidence.translation':
        planes.push(binding.plane);
        for (const point of [binding.point, binding.origin, binding.from, binding.to]) plain(point);
        notes.push(
          tr('Все три точки переноса лежат в плоскости ({{0}}), поэтому построенная точка также лежит в ней.', [plainPlane(binding.plane)]),
        );
        break;
      case 'parallel.on-line':
        segments.push(binding.first, binding.second);
        notes.push(tr('Две различные точки на прямой определяют её направление.'));
        break;
      case 'metric.translation-length': {
        const { point, origin, from, to, vertex, midpoint } = binding;
        const vm = measured(vertex, midpoint),
          bm = measured(from, midpoint),
          vb = measured(vertex, from);
        if (!vm || !bm || !vb) throw new Error('Translation metric fragment needs three checked lengths');
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
        if (!output) throw new Error('Translation metric fragment needs its checked result');
        title ||= tr('Длина отрезка {{0}}', [plainLine(vertex, point)]);
        const vx = line([vertex, point]),
          vM = line([vertex, midpoint]),
          bM = line([from, midpoint]),
          vB = line([vertex, from]);
        lines.push(`${line([from, midpoint])}=${line([midpoint, point])}`);
        lines.push(`\\begin{aligned}${vx}^{2}&=2${vM}^{2}+2${bM}^{2}\\\\&\\quad-${vB}^{2}\\end{aligned}`);
        lines.push(
          ...substitutionLines(
            `${vx}^{2}`,
            [substitutedTerm(vm, radFromInt(2)), substitutedTerm(bm, radFromInt(2)), substitutedTerm(vb, radFromInt(-1))],
            radToTex(output.value),
          ),
        );
        lines.push(`${vx}=${rootValue(output.value).tex}`);
        segments.push([origin, to], [from, point], [vertex, midpoint], [vertex, from], [vertex, point]);
        notes.push(
          tr(
            'Диагонали построенного параллелограмма делятся пополам в точке {{0}}. Применяем формулу медианы к невырожденному треугольнику {{1}} и выражаем искомую сторону.',
            [plain(midpoint), [vertex, from, point].map(plain).join('')],
          ),
        );
        break;
      }
      default:
        throw new Error('Owned elementary angle rule has no fragment');
    }
    for (const segment of segments) for (const point of segment) plain(point);
    for (const carrier of planes) plane(carrier);
    for (const cue of angles) for (const point of [cue.at, cue.first, cue.second]) plain(point);
    // Preserve semantic cues from consumed shared claims without asking them for angle interpretation.
    const shared = math.semanticCues(app, block);
    for (const segment of shared.segments) for (const point of segment) plain(point);
    for (const carrier of shared.planes) plane(carrier);
    return {
      title,
      lines,
      notes,
      segments: [...segments, ...shared.segments],
      planes: [...planes, ...shared.planes],
      uses: names.uses(),
      angles,
    };
  };
}
