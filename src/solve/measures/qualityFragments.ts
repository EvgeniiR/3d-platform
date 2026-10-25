/** Compact formulas read checked premises while preserving the shared fragments' complete cue sets. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radSub } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Application, Claim, LineRef, ReplayedProof } from '../claim/types';
import { closedOn, createMathNames, type MathApplicationContext, type MathFragment } from '../templates/math';
import type { CompactMeasureStage } from './qualityAssemblies';
import { directedScaleValue } from '../rules/sectionRatios';

type Length = Extract<Claim, { kind: 'length-sq' }>;
export function createCompactMeasureStage(stage: CompactMeasureStage | null, proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const midlines: { label: string; output: Length; side: Length; coefficient: string }[] = [];
  let centre = '';
  return {
    render(app: Application, context: MathApplicationContext, fragment: MathFragment): MathFragment {
      if (!stage) return fragment;
      const names = createMathNames(context.naming, context.onUse),
        b = app.binding,
        premises = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
        output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq');
      const metric = (segment: LineRef) => {
        const claim = premises.find(
          (claim): claim is Length =>
            claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(segment)),
        );
        if (!claim) throw Error('Compact measure calculation lacks its retained side');
        return claim;
      };
      let lines = [...fragment.lines];
      let notes: string[] = [];
      if (stage === 'centre-height') {
        if (b.kind === 'regular.centre') {
          centre = names.plain(b.centre);
          lines = [];
        }
        if (b.kind === 'regular.radius') {
          if (!output) throw Error('Compact radius omits its checked length');
          lines = [fragment.lines[0], closedOn(fragment.lines[1], radToTex(output.value))];
        }
      } else if (stage === 'three-midlines') {
        if (b.kind === 'section.thales-converse') {
          const shares = b.second.map((point, index) => {
            const d = premises.find(
              (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === point,
            )!;
            const t = d.a === b.apex ? d.t : radSub(RAD_ONE, d.t);
            return {
              fraction: `\\dfrac{\\overline{${names.line([b.apex, point])}}}{\\overline{${names.line([b.apex, b.first[index]])}}}`,
              t,
            };
          });
          lines = [`${shares.map((share) => share.fraction).join('=')}=${radToTex(shares[0].t)}`];
        }
        if (b.kind === 'section.scale-length') {
          const scale = premises.find((claim): claim is Extract<Claim, { kind: 'directed-scale' }> => claim.kind === 'directed-scale')!;
          if (!output) throw Error('Compact midline omits its checked length');
          const label = names.line(b.first),
            coefficient = radToTex(directedScaleValue(scale, b.first, b.second)!);
          lines = [`\\overrightarrow{${label}}=${coefficient}\\,\\overrightarrow{${names.line(b.second)}}`];
          midlines.push({ label, output, side: metric(b.second), coefficient });
        }
      } else {
        if (b.kind === 'metric.pythagoras') {
          if (!output) throw Error('Compact Pythagoras omits its checked length');
          const a = metric([b.at, b.a]),
            c = metric([b.at, b.b]),
            hypotenuse = names.line([b.a, b.b]);
          lines = [
            `${hypotenuse}^{2}=${names.line(a.segment)}^{2}+${names.line(c.segment)}^{2}=${radToTex(a.value)}+${radToTex(c.value)}=${radToTex(output.value)}`,
          ];
          if (app.id === proof.root.app) lines.push(`${hypotenuse}=${rootValue(output.value).tex}`);
        } else if (b.kind === 'parallel.midpoint-transfer') lines = [fragment.lines[1]];
        else if (b.kind === 'parallel.perpendicular-transfer') lines = [fragment.lines.join(',\\quad ')];
        else if (b.kind === 'metric.equal-segment') {
          if (!output) throw Error('Compact equality omits its checked length');
          lines = [`${names.line(b.second)}^{2}=${names.line(b.first)}^{2}=${radToTex(output.value)}`];
        }
        if (app.rule === 'source.admit' || app.rule.startsWith('definition.') || app.introduces.length) notes = [...fragment.notes];
      }
      return { ...fragment, lines, notes, uses: [...new Set([...fragment.uses, ...names.uses()])] };
    },
    finish(): { lines: readonly string[]; notes: readonly string[]; title?: string } {
      if (stage === 'centre-height')
        return {
          lines: [],
          title: tr('Центр основания и высота'),
          notes: [
            tr(
              'Точка {{0}} — центр равностороннего основания: она делит медиану в отношении 2:1 от вершины. Высота правильного тетраэдра проходит через этот центр. Радиус основания и высоту находим по теореме Пифагора.',
              [centre],
            ),
          ],
        };
      if (stage === 'three-midlines') {
        if (midlines.length !== 3) throw Error('Compact midline group omits a checked transfer');
        const first = midlines[0];
        return {
          title: tr('Три средние линии'),
          lines: [
            `${midlines.map((row) => `${row.label}^{2}`).join('=')}=\\left(${first.coefficient}\\right)^{2}\\cdot ${radToTex(first.side.value)}=${radToTex(first.output.value)}`,
            `${midlines.map((row) => row.label).join('=')}=${rootValue(first.output.value).tex}`,
          ],
          notes: [tr('В каждой из трёх граней отрезок соединяет середины двух сторон; его длина равна половине третьей стороны.')],
        };
      }
      if (stage === 'right-projection')
        return {
          lines: [],
          notes: [
            tr(
              'Перенос середин равных направленных рёбер даёт равные и параллельные отрезки. Дважды переносим перпендикулярность и применяем теорему Пифагора.',
            ),
          ],
        };
      return { lines: [], notes: [] };
    },
  };
}
