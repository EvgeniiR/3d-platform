import { planeTriple } from '../claim/planes';
/** Regular-figure fragments consume checked theorem evidence, never reconstructed scene metrics. */
import { tr } from '../../i18n/messages';
import { angleAnswer, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radFromInt, radMul, radSqrt, type Rad } from '../../math/rad';
import type { Application, Claim, LineRef } from '../claim/types';
import { quotientSubstitutionTex, substitutedTerm } from '../helpers';
import { createMathNames } from './math';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';

type Length = Extract<Claim, { kind: 'length-sq' }>;
type Angle = Extract<Claim, { kind: 'angle' }>;
const length = (claim: Claim): claim is Length => claim.kind === 'length-sq';
const extendedRadius = (app: Application) => app.binding.kind === 'regular.radius' && [8, 12].includes(app.binding.cycle.length);
function radiusUse(app: Application, outputs: readonly Claim[]) {
  if (app.binding.kind !== 'regular.radius') throw new Error('Expected regular radius application');
  const { vertex, sideMidpoint } = app.binding;
  return {
    radius: outputs.some((claim) => length(claim) && claim.segment.includes(vertex)),
    inradius: !!sideMidpoint && outputs.some((claim) => length(claim) && claim.segment.includes(sideMidpoint)),
    perpendicular: outputs.some((claim) => claim.kind === 'orthogonal-directions'),
  };
}

/** Fixed physical-row envelopes; unknown cases must reach another owner rather than cost zero. */
export const regularExtensionProfile: AngleFragmentProfile = (app, consumed) => {
  if (extendedRadius(app)) {
    const used = radiusUse(
      app,
      app.outputs.filter((_claim, at) => consumed.get(app.id)?.has(at)),
    );
    return (used.radius || used.inradius ? 4 : 0) + (used.radius ? 1 : 0) + (used.inradius ? 4 : used.perpendicular ? 1 : 0);
  }
  switch (app.binding.kind) {
    case 'definition.octahedron':
      return 0;
    case 'regular.central-angle':
      return 3;
    case 'regular.chord':
      return 5;
    case 'regular.inscribed-right-angle':
      return 2;
    default:
      return null;
  }
};

function cosine(angle: Angle): Rad {
  const magnitude = radSqrt(angle.value.cosSquared);
  if (!magnitude) throw new Error('Regular central cosine is outside the exact field');
  return radMul(radFromInt(angle.value.cosSign), magnitude);
}

export const createRegularExtensionTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  if (proof.snapshot !== snapshot.id) throw new Error('Regular fragment has a stale checked proof');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, { block, naming, title: initialTitle = '', onUse }) => {
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Regular fragment application is outside its checked proof');
    const binding = app.binding;
    if (
      !['definition.octahedron', 'regular.central-angle', 'regular.chord', 'regular.inscribed-right-angle'].includes(binding.kind) &&
      !extendedRadius(app)
    )
      return null;
    const names = createMathNames(naming, onUse),
      { tex, plain, line } = names;
    const lines: string[] = [],
      notes: string[] = [];
    const cues = math.semanticCues(app, block),
      segments = [...cues.segments];
    const angles: { at: string; first: string; second: string }[] = [];
    const premises = math.premises(app),
      needed = math.neededOutputs(app);
    let title = initialTitle;
    const addAngle = (angle: Angle) => {
      if (angle.target.kind !== 'rays') throw new Error('Regular metric requires a signed central ray angle');
      const { at, first, second } = angle.target;
      angles.push({ at, first, second });
      segments.push([at, first], [at, second]);
      return `\\angle ${tex(first)}${tex(at)}${tex(second)}`;
    };
    if (binding.kind === 'definition.octahedron') {
      const squares = app.outputs
        .filter((claim) => claim.kind === 'square')
        .filter(({ cycle }) =>
          needed.some((claim) => {
            if (claim.kind === 'square' || claim.kind === 'regular-polygon') return claim.cycle.every((point) => cycle.includes(point));
            if (claim.kind === 'orthogonal-directions') return [...claim.first, ...claim.second].every((point) => cycle.includes(point));
            if (claim.kind === 'in-plane') {
              const triple = planeTriple(snapshot, claim.plane);
              return !!triple && [claim.point, ...triple].every((point) => cycle.includes(point));
            }
            return false;
          }),
        );
      if (!squares.length) throw new Error('Missing consumed central square');
      const labels = squares.map(({ cycle }) => cycle.map(plain).join('')).join(', ');
      title ||= tr('Центральные квадраты правильного октаэдра');
      notes.push(
        tr(
          'В правильном октаэдре две пары противоположных вершин образуют квадрат: его диагонали равны, перпендикулярны и делятся точкой пересечения пополам. Используем {{0}}.',
          [labels],
        ),
      );
      for (const { cycle } of squares) cycle.forEach((point, at) => segments.push([point, cycle[(at + 1) % 4]]));
    } else if (binding.kind === 'regular.inscribed-right-angle') {
      const [a, b] = binding.diameter,
        v = binding.vertex;
      const angle = app.outputs.find((claim): claim is Angle => claim.kind === 'angle');
      if (!angle || !premises.some((claim) => claim.kind === 'regular-polygon'))
        throw new Error('Inscribed angle needs its checked regular polygon');
      const label = addAngle(angle);
      title ||= tr('Прямой вписанный угол {{0}}', [[a, v, b].map(plain).join('')]);
      lines.push(`${label}=90^\\circ`, `${line([v, a])}\\perp ${line([v, b])}`);
      notes.push(
        tr(
          'Отрезок {{0}} соединяет противоположные вершины правильного многоугольника и является диаметром его описанной окружности. Вписанный угол {{1}} опирается на этот диаметр, поэтому он прямой.',
          [[a, b].map(plain).join(''), [a, v, b].map(plain).join('')],
        ),
      );
      segments.push(binding.diameter);
    } else if (binding.kind === 'regular.central-angle') {
      const angle = needed.find((claim): claim is Angle => claim.kind === 'angle');
      if (!angle) throw new Error('Central angle fragment has no consumed angle');
      const label = addAngle(angle),
        n = binding.cycle.length;
      const gap = Math.abs(binding.cycle.indexOf(binding.first) - binding.cycle.indexOf(binding.second)),
        k = Math.min(gap, n - gap);
      const cos = cosine(angle);
      // The angle between lines reads this angle as θ and cannot define it; elsewhere θ may mean another angle of the proof.
      const named = proof.applications.some(
        (other) => other.binding.kind === 'angle.lines' && other.premises.some((ref) => ref.app === app.id),
      );
      title ||= tr('Центральный угол {{0}}', [[binding.first, binding.centre, binding.second].map(plain).join('')]);
      lines.push(
        `${named ? '\\theta=' : ''}${label}=\\dfrac{${k}\\cdot360^\\circ}{${n}}`,
        `${label}=${angleAnswer('arccos', cos).tex}`,
        `\\cos ${label}=${radToTex(cos)}`,
      );
      notes.push(
        tr('Равные центральные углы разбивают полный угол на {{0}} частей. Берём {{1}} таких частей, чтобы угол не превосходил 180°.', [
          String(n),
          String(k),
        ]),
      );
    } else if (binding.kind === 'regular.chord') {
      const angle = premises.find((claim): claim is Angle => claim.kind === 'angle');
      const radius = premises.find(length),
        output = needed.find(length);
      if (!angle || !radius || !output) throw new Error('Chord fragment needs checked angle, radius and chord');
      const cos = cosine(angle),
        chord = line([binding.first, binding.second]),
        r = line(radius.segment);
      title ||= tr('Хорда {{0}}', [[binding.first, binding.second].map(plain).join('')]);
      const label = addAngle(angle);
      segments.push([binding.first, binding.second]);
      if (angle.value.cosSign === -1 && radEq(angle.value.cosSquared, RAD_ONE)) {
        lines.push(
          `${chord}=2${r}`,
          `${chord}^{2}=4\\cdot ${valueInContextTex(radius.value, 'factor')}=${radToTex(output.value)}`,
          `${chord}=${rootValue(output.value).tex}`,
        );
        notes.push(tr('Противоположные вершины лежат на диаметре, поэтому хорда равна двум радиусам.'));
      } else {
        lines.push(
          `${line([binding.centre, binding.first])}=${line([binding.centre, binding.second])}`,
          `${chord}^{2}=2${r}^{2}(1-\\cos ${label})`,
          `${chord}^{2}=2\\cdot ${valueInContextTex(radius.value, 'factor')}\\cdot\\left(1-${valueInContextTex(cos, 'subtrahend')}\\right)`,
          `${chord}^{2}=${radToTex(output.value)}`,
          `${chord}=${rootValue(output.value).tex}`,
        );
        notes.push(
          tr('Радиусы к концам хорды равны; применяем теорему косинусов с уже доказанным центральным углом и найденным радиусом.'),
        );
      }
    } else if (binding.kind === 'regular.radius') {
      const used = radiusUse(app, needed);
      const radius = app.outputs.find((claim) => length(claim) && claim.segment.includes(binding.vertex));
      if (!radius || !length(radius)) throw new Error('Missing checked vertex radius');
      const side = premises.find(length),
        angle = premises.find((claim): claim is Angle => claim.kind === 'angle');
      if (!side || !angle) throw new Error('Radius fragment needs a measured side and proved central angle');
      const r = used.radius || used.inradius ? line([binding.centre, binding.vertex]) : '',
        a = line(side.segment);
      // Two radii of one base are two steps: the title names the vertex it measures.
      title ||= tr('Радиус {{0}} правильного основания', [plain(binding.centre) + plain(binding.vertex)]);
      if (used.radius || used.inradius) {
        const label = addAngle(angle),
          cos = cosine(angle);
        const radii = [...new Set([line([binding.centre, side.segment[0]]), line([binding.centre, side.segment[1]]), r])];
        lines.push(
          radii.join('='),
          `${a}^{2}=2${r}^{2}(1-\\cos ${label})`,
          `${r}^{2}=${quotientSubstitutionTex([substitutedTerm(side.value)], ['2', `\\left(1-${valueInContextTex(cos, 'subtrahend')}\\right)`])}`,
          `${r}^{2}=${radToTex(radius.value)}`,
        );
        if (used.radius) lines.push(`${r}=${rootValue(radius.value).tex}`);
        notes.push(tr('Радиусы к вершинам равны. Теорема косинусов с доказанным центральным углом выражает радиус через сторону.'));
        segments.push(side.segment, [binding.centre, binding.vertex]);
      }
      if (binding.sideMidpoint && (used.inradius || used.perpendicular)) {
        const h = line([binding.centre, binding.sideMidpoint]);
        lines.push(`${h}\\perp ${a}`);
        segments.push(side.segment, [binding.centre, binding.sideMidpoint]);
        if (used.inradius) {
          const inradius = needed.find((claim) => length(claim) && claim.segment.includes(binding.sideMidpoint!));
          if (!inradius || !length(inradius)) throw new Error('Missing checked side radius');
          lines.push(
            `${h}^{2}=${r}^{2}-\\dfrac{${a}^{2}}4`,
            `${h}^{2}=${radToTex(radius.value)}-${quotientSubstitutionTex([substitutedTerm(side.value)], ['4'])}`,
            `${h}=${rootValue(inradius.value).tex}`,
          );
          notes.push(tr('Высота центрального равнобедренного треугольника делит сторону пополам; её длину находим по Пифагору.'));
        } else notes.push(tr('Отрезок от центра правильного многоугольника к середине стороны перпендикулярен этой стороне.'));
      }
    }
    const unique = new Map<string, LineRef>();
    for (const segment of segments) {
      segment.forEach(plain);
      unique.set([...segment].sort().join('\0'), segment);
    }
    for (const plane of cues.planes) names.plane(plane);
    return {
      title,
      lines,
      notes,
      segments: [...unique.values()],
      planes: cues.planes,
      uses: names.uses(),
      ...(angles.length ? { angles } : {}),
    };
  };
};
