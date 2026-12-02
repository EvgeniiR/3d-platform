/** Directed chord intersections retain their inscribed-angle and sine-law calculation. */
import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radIsZero } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { regularTransversalFactors } from '../rules/regularTransversal';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';
import { colonDivisorTex } from '../helpers';

export function regularTransversalProfile(app: Application): number | null {
  if (app.binding.kind === 'regular.transversal-direction') return 2;
  if (app.binding.kind !== 'regular.transversal-division') return null;
  return app.binding.first.some((point) => app.binding.kind === 'regular.transversal-division' && app.binding.second.includes(point))
    ? 3
    : 9;
}

export function createRegularTransversalTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, _math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const binding = app.binding;
    if (binding.kind !== 'regular.transversal-direction' && binding.kind !== 'regular.transversal-division') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Foreign regular chord application');
    const factors = regularTransversalFactors(binding.cycle, binding.first, binding.second);
    if (!factors) throw Error('Missing supported chord-angle calculation');
    const g = createSectionGeometry(context);
    const first = g.segment(binding.first),
      second = g.segment(binding.second);
    const finish = () =>
      g.finish(
        tr('Пересечение прямых, содержащих хорды {{0}} и {{1}}', [
          g.names.plainLine(...binding.first),
          g.names.plainLine(...binding.second),
        ]),
      );
    const arrow = (segment: string) => `\\overrightarrow{${segment}}`;
    const directedAngle = (a: string, b: string) => `\\angle(${arrow(a)},${arrow(b)})`;
    if (binding.kind === 'regular.transversal-direction') {
      g.add(`|\\sin ${directedAngle(second, first)}|=|\\sin(${factors.degrees[3]}^\\circ)|=|${radToTex(factors.sines[3])}|>0`);
      g.add(`${first}\\not\\parallel ${second}`);
      g.notes.push(
        tr(
          'Вписанные углы правильного многоугольника определяют угол между указанными хордами; его синус ненулевой, поэтому прямые не параллельны.',
        ),
      );
    } else {
      if (radIsZero(factors.t) || radEq(factors.t, RAD_ONE)) {
        const shared = binding.second[radIsZero(factors.t) ? 0 : 1];
        g.add(`${g.names.tex(shared)}\\in ${first}\\cap ${second}`);
        if (binding.point !== shared) g.add(`${g.names.tex(binding.point)}=${g.names.tex(shared)}`);
        g.add(`\\dfrac{\\overline{${g.segment([binding.second[0], binding.point])}}}{\\overline{${second}}}=${radToTex(factors.t)}`);
        g.notes.push(
          tr('Непараллельные прямые {{0}} и {{1}} проходят через {{2}}. Поэтому это их единственная точка пересечения.', [
            g.names.plainLine(...binding.first),
            g.names.plainLine(...binding.second),
            g.names.plain(shared),
          ]),
        );
        return finish();
      }
      const [a, b, c, d] = factors.degrees;
      const [u, v, r, s] = factors.sines;
      const chord = g.segment([binding.second[0], binding.first[0]]);
      const reach = g.segment([binding.second[0], binding.point]);
      const ratio = `\\dfrac{\\overline{${reach}}}{\\overline{${second}}}`;
      // Chord-length ratios and the sine rule in the triangle made by the two
      // supporting lines give the signed product ratio, including exterior meetings.
      g.add(`\\dfrac{${chord}}{${second}}=\\dfrac{|u|}{|r|}`);
      const sineRatio = `\\dfrac{\\sin ${directedAngle(chord, first)}}{\\sin ${directedAngle(second, first)}}`;
      g.add(`${ratio}=\\dfrac{${chord}}{${second}}\\cdot ${sineRatio}`);
      g.add(`${sineRatio}=\\operatorname{sgn}(u/r)\\cdot \\dfrac{v}{s}`);
      g.add(`u=\\sin(${a}^\\circ),\\quad r=\\sin(${c}^\\circ)`);
      g.add(`v=\\sin(${b}^\\circ),\\quad s=\\sin(${d}^\\circ)`);
      g.add(`${ratio}=\\dfrac{u\\cdot v}{r\\cdot s}`);
      g.add(`u=${radToTex(u)},\\quad r=${radToTex(r)}`);
      g.add(`v=${radToTex(v)},\\quad s=${radToTex(s)}`);
      g.add(
        `${ratio}=${valueInContextTex(factors.numerator, 'factor')} : ${colonDivisorTex(radToTex(factors.denominator))}=${radToTex(factors.t)}`,
      );
      g.notes.push(
        tr(
          'Вписанные углы с ориентацией хорд дают отношение синусов со знаком sgn(u/r). Направленная теорема синусов сохраняет этот знак; на прямой {{0}} положительное направление задаёт стрелка {{1}}→{{2}}.',
          [g.names.plainLine(...binding.second), g.names.plain(binding.second[0]), g.names.plain(binding.second[1])],
        ),
      );
    }
    return finish();
  };
}
