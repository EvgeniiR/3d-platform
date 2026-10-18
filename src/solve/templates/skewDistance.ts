/** Mathematical readings of checked line-pair distance applications. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radFromInt, radSign, radSub } from '../../math/rad';
import { vEq } from '../../math/vec3';
import type { Claim, LineRef } from '../claim/types';
import { productSubstitutionTex, quotientSubstitutionTex } from '../helpers';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';
import { createMathNames } from './math';

export const skewDistanceFormulaProfile: AngleFragmentProfile = (app) => {
  switch (app.binding.kind) {
    case 'distance.lines-common-perpendicular':
      return 5;
    case 'distance.lines-parallel':
      return 3;
    case 'distance.lines-coplanar':
      return 4;
    case 'distance.lines-plane':
      return 6;
    case 'distance.lines-volume':
      return 9;
    default:
      return null;
  }
};

export const createSkewDistanceTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  if (proof.snapshot !== snapshot.id) throw new Error('Skew distance template needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Skew distance application is outside its checked proof');
    if (skewDistanceFormulaProfile(app, new Map()) === null) return null;
    const binding = app.binding;
    const names = createMathNames(context.naming, context.onUse),
      { tex, plain, line, plainLine, plane, plainPlane } = names;
    const output = app.outputs.find(
      (claim): claim is Extract<Claim, { kind: 'distance-between-lines-sq' }> => claim.kind === 'distance-between-lines-sq',
    );
    if (!output) throw new Error('Skew distance template needs its checked distance output');
    const inputs = math.premises(app),
      segments = new Map<string, LineRef>(),
      planes: string[] = [],
      lines: string[] = [],
      notes: string[] = [];
    const retain = (carrier: LineRef) => {
      if (!vEq(proof.points[carrier[0]], proof.points[carrier[1]])) segments.set([...carrier].sort().join('\0'), carrier);
    };
    const first = line(output.first),
      second = line(output.second),
      distance = `d(${first},${second})`;
    retain(output.first);
    retain(output.second);
    let title = context.title ?? '';
    title ||= tr('Расстояние между прямыми {{0}} и {{1}}', [plainLine(...output.first), plainLine(...output.second)]);
    const angle = () => {
      const claim = inputs.find((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle');
      if (!claim) throw new Error('Skew distance template needs its checked line angle');
      return claim.value.cosSquared;
    };
    const angleLine = () => `\\cos^{2}\\angle(${first},${second})=${radToTex(angle())}<1`;
    switch (binding.kind) {
      case 'distance.lines-common-perpendicular': {
        const pq = line([binding.p, binding.q]);
        lines.push(
          `${tex(binding.p)}\\in ${first}`,
          `${tex(binding.q)}\\in ${second}`,
          `${pq}\\perp ${first}`,
          `${pq}\\perp ${second}`,
          `${distance}=${pq}=${rootValue(output.value).tex}`,
        );
        notes.push(
          tr(
            '{{0}} соединяет точки на заданных прямых и перпендикулярен обеим. Поэтому это общий перпендикуляр, а его длина равна расстоянию между прямыми.',
            [plainLine(binding.p, binding.q)],
          ),
        );
        retain([binding.p, binding.q]);
        break;
      }
      case 'distance.lines-parallel':
        retain([binding.point, binding.second[0]]);
        retain([binding.point, binding.second[1]]);
        if (radSign(output.value) === 0) {
          lines.push(`${tex(binding.point)}\\in ${first}\\cap ${second}`, `${first}=${second}`, `${distance}=0`);
          notes.push(
            tr(
              'Направления прямых параллельны. Нулевое расстояние от {{0}} до первой прямой означает принадлежность ей. Эта точка лежит и на второй прямой, поэтому прямые совпадают и расстояние между ними равно нулю.',
              [plain(binding.point)],
            ),
          );
          break;
        }
        lines.push(
          `${first}\\parallel ${second}`,
          `${tex(binding.point)}\\in ${second}`,
          `${distance}=d(${tex(binding.point)},${first})=${rootValue(output.value).tex}`,
        );
        notes.push(
          inputs[0].kind === 'equal-directed-segments'
            ? tr(
                'Доказанное равенство направленных отрезков даёт параллельность прямых. Расстояние между ними равно расстоянию от любой точки второй прямой до первой.',
              )
            : tr('Для параллельных прямых расстояние между ними равно расстоянию от любой точки второй прямой до первой.'),
        );
        break;
      case 'distance.lines-coplanar':
        lines.push(
          `${first}\\subset (${plane(binding.plane)})`,
          `${second}\\subset (${plane(binding.plane)})`,
          angleLine(),
          `${distance}=0`,
        );
        notes.push(
          tr(
            'Обе прямые лежат в плоскости {{0}} и не параллельны, поэтому пересекаются. Расстояние между пересекающимися прямыми равно нулю.',
            [plainPlane(binding.plane)],
          ),
        );
        planes.push(binding.plane);
        break;
      case 'distance.lines-plane':
        retain([binding.point, binding.second[0]]);
        retain([binding.point, binding.second[1]]);
        lines.push(
          `${first}\\subset (${plane(binding.plane)})`,
          `${line(binding.carrier)}\\subset (${plane(binding.plane)})`,
          `\\overrightarrow{${second}}\\parallel\\overrightarrow{${line(binding.carrier)}}`,
          `${tex(binding.point)}\\in ${second}`,
          inputs.some((claim) => claim.kind === 'angle') ? angleLine() : `${first}\\nparallel ${line(binding.carrier)}`,
          `${distance}=d(${tex(binding.point)},(${plane(binding.plane)}))=${rootValue(output.value).tex}`,
        );
        notes.push(
          tr(
            'Плоскость {{0}} содержит первую прямую и направление второй. Проекция второй прямой на эту плоскость пересекает первую, поскольку их направления не параллельны. Поэтому расстояние между прямыми равно расстоянию от {{1}} до плоскости.',
            [plainPlane(binding.plane), plain(binding.point)],
          ),
        );
        retain(binding.carrier);
        planes.push(binding.plane);
        break;
      case 'distance.lines-volume': {
        const [volume, a, b] = inputs;
        if (volume.kind !== 'tetra-volume-sq' || a.kind !== 'length-sq' || b.kind !== 'length-sq')
          throw new Error('Skew volume template needs its measured endpoint tetrahedron and both edges');
        const cosine = angle(),
          sine = radSub(RAD_ONE, cosine),
          volumeName = `V_{${[...binding.first, ...binding.second].map(tex).join('')}}`;
        title = context.title || tr('Расстояние через объём тетраэдра {{0}}', [[...binding.first, ...binding.second].map(plain).join('')]);
        lines.push(
          `a=${first}=${rootValue(a.value).tex}`,
          `b=${second}=${rootValue(b.value).tex}`,
          `V=${volumeName}=${rootValue(volume.value).tex}`,
          `\\varphi=\\angle(${first},${second})`,
          `s=\\sin^{2}\\varphi=1-${valueInContextTex(cosine, 'factor')}=${radToTex(sine)}`,
          '6V=a\\cdot b\\cdot d\\cdot\\sin\\varphi',
          'd^{2}=\\dfrac{36V^{2}}{a^{2}b^{2}s}',
          `d^{2}=${quotientSubstitutionTex(
            [{ tex: productSubstitutionTex([radFromInt(36), volume.value]) }],
            [a.value, b.value, sine].map((value) => valueInContextTex(value, 'factor')),
          )}`,
          `${distance}=d=${rootValue(output.value).tex}`,
        );
        notes.push(
          tr(
            'По теореме об объёме тетраэдра через противоположные рёбра {{0}} и {{1}}, 6V=ab·d·sin φ. Здесь d — расстояние между прямыми рёбер, φ — угол между ними. Выражаем d и подставляем доказанные объём, длины и угол.',
            [plainLine(...binding.first), plainLine(...binding.second)],
          ),
        );
        const vertices = [...binding.first, ...binding.second];
        for (let i = 0; i < vertices.length; i++) for (let j = i + 1; j < vertices.length; j++) retain([vertices[i], vertices[j]]);
        break;
      }
      default:
        return null;
    }
    return { title, lines, notes, segments: [...segments.values()], planes, uses: names.uses() };
  };
};
