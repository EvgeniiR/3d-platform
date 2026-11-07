/** Text and cues for the checked projection/perpendicular-plane lemmas only. */
import { tr } from '../../i18n/messages';
import { angleAnswer, preferredAngle, radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import type { Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { NOTE_BUDGET } from '../types';
import {
  angleFromValue,
  dividedSubstitutionTex,
  equalityChainTex,
  ratioSubstitutionTex,
  conversionLines,
  conversionNote,
} from '../helpers';
import { legTangentLine, legTangentProducer } from './angleMetric';
import { createMathNames } from './math';
import type { AngleFragmentProfile, AngleFragmentRenderer, AngleMathFragment, MathRuntime } from './angleTypes';

export const angleProjectionProfile: AngleFragmentProfile = (app) => {
  switch (app.binding.kind) {
    case 'perpendicular.planes':
      return 2;
    case 'perpendicular.plane-section':
      return 4;
    case 'perpendicular.three':
      return 3;
    case 'angle.line-plane-projection':
      return app.binding.at === app.binding.foot ? 2 : 6;
    case 'angle.line-plane-section':
      return 6;
    case 'angle.line-plane-normal':
      return 7;
    case 'angle.line-plane-parallel':
      return 3;
    case 'angle.line-plane-parallel-plane':
      return 2;
    case 'angle.line-plane-distance':
      return app.outputs.some(
        (claim) => claim.kind === 'angle' && (radIsZero(claim.value.cosSquared) || radEq(claim.value.cosSquared, RAD_ONE)),
      )
        ? 3
        : 7;
    default:
      return null;
  }
};

export function createAngleProjectionTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context): AngleMathFragment | null => {
    if (angleProjectionProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Projection fragment application is outside its checked proof');
    const names = createMathNames(context.naming, context.onUse),
      { tex, line, plane } = names;
    const binding = app.binding,
      premises = math.premises(app),
      lines: string[] = [],
      notes: string[] = [],
      segments: LineRef[] = [],
      planes: string[] = [];
    const angles: { at: string; first: string; second: string; value?: import('../claim/types').AngleValue }[] = [];
    let title = context.title ?? '';
    const measured = (): Extract<Claim, { kind: 'angle' }> => {
      const claim = app.outputs.find((output): output is Extract<Claim, { kind: 'angle' }> => output.kind === 'angle');
      if (!claim) throw new Error('Projection fragment needs a checked angle output');
      return claim;
    };
    // The acute-angle reason of a conversion joins the note unless the note, written in full, has no room for it.
    let conversion = null as { at: number; sentence: string } | null;
    const close = (fn: 'arcsin' | 'arccos', value: ReturnType<typeof rootValue>) => {
      if (radIsZero(value.underRoot) || radEq(value.underRoot, RAD_ONE)) {
        lines.push(`\\varphi=${angleFromValue(fn, value).tex}`);
        return;
      }
      lines.push(...conversionLines(fn, value), `\\varphi=${angleFromValue(fn, value).tex}`);
      conversion = { at: notes.length, sentence: conversionNote(fn, value).trim() };
    };
    // A line-plane angle is answered by its sine (`angles/templates.ts`) or, when `preferredAngle` says so, by another function,
    // so the proof ends in the same function: the sine from the proved cosine, then the angle.
    const closeBySine = (cosine: ReturnType<typeof rootValue>) => {
      // A table angle and an answer written with the cosine or the tangent are closed from the cosine.
      if (
        (cosine.exact && angleAnswer('arccos', cosine.exact).exactDegrees) ||
        (cosine.exact && preferredAngle('arccos', cosine.exact).fn !== 'arcsin')
      )
        return close('arccos', cosine);
      const sine = rootValue(radSub(RAD_ONE, measured().value.cosSquared));
      lines.push(`\\sin\\varphi=\\sqrt{1-\\cos^2\\varphi}=${sine.tex}`, `\\varphi=${angleFromValue('arcsin', sine).tex}`);
    };
    switch (binding.kind) {
      case 'perpendicular.planes':
        title ||= tr('Признак перпендикулярности плоскостей');
        lines.push(
          `${line(binding.line)}\\subset(${plane(binding.first)}),\\quad ${line(binding.line)}\\perp(${plane(binding.second)})`,
          `(${plane(binding.first)})\\perp(${plane(binding.second)})`,
        );
        notes.push(tr('Если плоскость содержит прямую, перпендикулярную другой плоскости, то эти плоскости перпендикулярны.'));
        segments.push(binding.line);
        planes.push(binding.first, binding.second);
        break;
      case 'perpendicular.plane-section':
        title ||= tr('Перпендикуляр в перпендикулярных плоскостях');
        lines.push(
          `(${plane(binding.first)})\\perp(${plane(binding.second)})`,
          `${line(binding.edge)}\\subset(${plane(binding.first)})\\cap(${plane(binding.second)})`,
          `${tex(binding.at)}\\in ${line(binding.edge)},\\quad ${line(binding.line)}\\perp ${line(binding.edge)}`,
          `${line(binding.line)}\\perp(${plane(binding.second)})`,
        );
        notes.push(
          tr(
            'В одной из двух перпендикулярных плоскостей прямая, проведённая через точку их пересечения перпендикулярно общей прямой, перпендикулярна другой плоскости.',
          ),
        );
        segments.push(binding.edge, binding.line);
        planes.push(binding.first, binding.second);
        break;
      case 'perpendicular.three':
        title ||= tr('Теорема о трёх перпендикулярах');
        lines.push(
          `${line([binding.point, binding.projection])}\\perp (${plane(binding.plane)})`,
          binding.projection === binding.foot
            ? `${tex(binding.foot)}\\in ${line(binding.line)}`
            : `${line([binding.projection, binding.foot])}\\perp ${line(binding.line)}`,
          `${line([binding.point, binding.foot])}\\perp ${line(binding.line)}`,
        );
        notes.push(
          binding.projection === binding.foot
            ? tr('Основание перпендикуляра к плоскости лежит на её прямой. Поэтому этот перпендикуляр перпендикулярен и данной прямой.')
            : tr(
                'Прямая в плоскости перпендикулярна проекции наклонной, поэтому по теореме о трёх перпендикулярах она перпендикулярна и самой наклонной.',
              ),
        );
        segments.push([binding.point, binding.projection], [binding.point, binding.foot], binding.line);
        if (binding.projection !== binding.foot) segments.push([binding.projection, binding.foot]);
        planes.push(binding.plane);
        break;
      case 'angle.line-plane-projection': {
        title ||= tr('Угол прямой с её проекцией');
        lines.push(`${line([binding.far, binding.foot])}\\perp (${plane(binding.plane)})`);
        if (binding.at === binding.foot) {
          lines.push('\\varphi=90^\\circ');
          notes.push(tr('Проекция прямой выродилась в точку: прямая перпендикулярна плоскости, угол равен 90°.'));
        } else {
          const value = rootValue(measured().value.cosSquared);
          lines.push(`\\varphi=\\angle ${tex(binding.far)}${tex(binding.at)}${tex(binding.foot)}`);
          // The angle of a right triangle's legs is closed by its tangent, as the triangle's own step has read it.
          const legs = legTangentProducer(proof.applications, app),
            byLegs = legs ? legTangentLine(legs, value, line) : [];
          if (byLegs.length) lines.push(...byLegs, `\\varphi=${angleFromValue('arccos', value).tex}`);
          else {
            lines.push(`\\cos\\varphi=${value.tex}`);
            closeBySine(value);
          }
          notes.push(
            tr('Основание перпендикуляра определяет проекцию прямой. Угол между прямой и плоскостью равен углу прямой с этой проекцией.'),
          );
          angles.push({ at: binding.at, first: binding.far, second: binding.foot });
          segments.push([binding.at, binding.foot]);
        }
        segments.push(binding.line, [binding.far, binding.foot]);
        planes.push(binding.plane);
        break;
      }
      case 'angle.line-plane-section': {
        title ||= tr('Угол через перпендикулярное сечение');
        lines.push(
          `(${plane(binding.section)})\\perp(${plane(binding.plane)})`,
          `${line([binding.at, binding.along])}=(${plane(binding.section)})\\cap(${plane(binding.plane)})`,
          `${line(binding.line)}${binding.line.every((p) => [binding.at, binding.far].includes(p)) ? '=' : '\\parallel '}${line([binding.at, binding.far])}`,
          `\\varphi=\\angle ${tex(binding.far)}${tex(binding.at)}${tex(binding.along)}`,
        );
        closeBySine(rootValue(measured().value.cosSquared));
        notes.push(
          tr(
            'При ортогональном проектировании на вторую из перпендикулярных плоскостей прямая первой плоскости проектируется на их общую прямую. Поэтому искомый угол равен указанному углу в перпендикулярном сечении.',
          ),
        );
        segments.push(binding.line, [binding.at, binding.far], [binding.at, binding.along], [binding.far, binding.along]);
        planes.push(binding.section, binding.plane);
        angles.push({ at: binding.at, first: binding.far, second: binding.along });
        break;
      }
      case 'angle.line-plane-normal': {
        title ||= tr('Угол прямой с нормалью');
        const value = rootValue(measured().value.cosSquared);
        const known = premises[1];
        if (known.kind !== 'angle') throw new Error('Normal fragment needs its checked line angle');
        lines.push(
          `${line(binding.normal)}\\perp(${plane(binding.plane)})`,
          `\\beta=\\angle(${line(binding.line)},${line(binding.normal)})=${angleFromValue('arccos', rootValue(known.value.cosSquared)).tex}`,
          '\\varphi=90^\\circ-\\beta',
          `\\cos\\varphi=\\sin\\beta=${value.tex}`,
        );
        closeBySine(value);
        notes.push(
          tr('Обозначим β угол между прямой и перпендикуляром к плоскости, не превосходящий 90°. Искомый угол дополняет β до 90°.'),
        );
        segments.push(binding.line, binding.normal);
        planes.push(binding.plane);
        break;
      }
      case 'angle.line-plane-distance': {
        title ||= tr('Угол через расстояние до плоскости');
        const height = premises[premises.length - 2],
          metric = premises[premises.length - 1];
        if (height.kind !== 'distance-sq' || metric.kind !== 'length-sq')
          throw new Error('Projection fragment needs its exact distance and length premises');
        const d = `d(${tex(binding.far)},(${plane(binding.plane)}))`,
          hypotenuse = line([binding.at, binding.far]);
        const value = rootValue(radSub(RAD_ONE, measured().value.cosSquared));
        const zero = radIsZero(height.value),
          right = radEq(height.value, metric.value);
        if (zero || right) {
          lines.push(
            `${tex(binding.at)}\\in(${plane(binding.plane)})`,
            zero ? `${d}=0` : `${d}=${hypotenuse}`,
            zero ? '\\varphi=0^\\circ' : '\\varphi=90^\\circ',
          );
          notes.push(
            zero
              ? tr('Точки {{0}} и {{1}} лежат в плоскости. Их прямая задаёт направление исходной прямой, поэтому угол равен 0°.', [
                  names.plain(binding.at),
                  names.plain(binding.far),
                ])
              : tr(
                  'Расстояние равно длине отрезка от точки в плоскости: его проекция выродилась в точку. Заданная прямая перпендикулярна плоскости, угол равен 90°.',
                ),
          );
          segments.push(binding.line, [binding.at, binding.far]);
          planes.push(binding.plane);
          break;
        }
        const distanceRef = app.premises[app.premises.length - 2],
          producer = archive.get(distanceRef.app)!;
        // The angle is named before its sine is read: through the foot of the perpendicular where the argument has one,
        // otherwise as the angle between the line and the plane.
        const foot =
          binding.foot ??
          ((producer.binding.kind === 'distance.perpendicular' || producer.binding.kind === 'distance.from-foot') &&
          producer.binding.point === binding.far &&
          producer.binding.plane === binding.plane
            ? producer.binding.foot
            : null);
        if (foot)
          lines.push(`${tex(foot)}\\in(${plane(binding.plane)}),\\quad ${line([binding.far, foot])}\\perp(${plane(binding.plane)})`);
        lines.push(
          `${tex(binding.at)}\\in(${plane(binding.plane)})`,
          foot !== null && foot !== binding.at
            ? `\\varphi=\\angle ${tex(binding.far)}${tex(binding.at)}${tex(foot)}`
            : `\\varphi=\\angle(${line(binding.line)},(${plane(binding.plane)}))`,
        );
        // An answer written with `arctg` is the tangent of the right triangle: the distance over the other leg, found from the hypotenuse.
        const preferred = value.exact && preferredAngle('arcsin', value.exact);
        const tangent = foot !== null && foot !== binding.at && preferred && preferred.fn === 'arctg' ? preferred : null;
        if (foot !== null && tangent) {
          const leg = rootValue(radSub(metric.value, height.value)),
            far = line([binding.far, foot]);
          lines.push(
            `\\operatorname{tg}\\varphi=\\dfrac{${far}}{\\sqrt{${hypotenuse}^{2}-${far}^{2}}}`,
            equalityChainTex([
              '\\operatorname{tg}\\varphi',
              dividedSubstitutionTex(rootValue(height.value).tex, `\\sqrt{${radToTex(metric.value)}-${radToTex(height.value)}}`),
              dividedSubstitutionTex(rootValue(height.value).tex, leg.tex),
              radToTex(tangent.value),
            ]),
            `\\varphi=${angleFromValue('arcsin', value).tex}`,
          );
        } else {
          lines.push(
            `\\sin\\varphi=\\dfrac{${foot ? line([binding.far, foot]) : d}}{${hypotenuse}}`,
            equalityChainTex(['\\sin\\varphi', ratioSubstitutionTex([rootValue(height.value)], rootValue(metric.value)), value.tex]),
          );
          close('arcsin', value);
        }
        const dropped = foot
          ? [
              names.plainLine(binding.far, foot),
              names.plainPlane(binding.plane),
              names.plain(binding.at),
              names.plainLine(binding.at, foot),
              names.plainLine(binding.at, binding.far),
              `${names.plain(binding.far)}${names.plain(foot)}${names.plain(binding.at)}`,
            ]
          : [];
        notes.push(
          foot
            ? tangent
              ? tr(
                  'Опустим {{0}} ⟂ ({{1}}). Так как {{2}} лежит в плоскости, {{3}} — проекция {{4}}. В прямоугольном треугольнике {{5}} катет {{0}} равен расстоянию до плоскости; второй катет находим по теореме Пифагора. Применяем определение тангенса.',
                  dropped,
                )
              : tr(
                  'Опустим {{0}} ⟂ ({{1}}). Так как {{2}} лежит в плоскости, {{3}} — проекция {{4}}. В прямоугольном треугольнике {{5}} катет {{0}} равен расстоянию до плоскости. Применяем определение синуса.',
                  dropped,
                )
            : tr(
                'Если одна точка прямой лежит в плоскости, то расстояние от другой точки — противолежащий катет, а отрезок между ними — гипотенуза. Используем найденные расстояние и длину.',
              ),
        );
        if (foot !== null) {
          segments.push([binding.far, foot]);
          if (foot !== binding.at) {
            segments.push([binding.at, foot]);
            // The checked foot realizes the acute line-plane angle as these exact rays.
            angles.push({ at: binding.at, first: binding.far, second: foot, value: measured().value });
          }
        }
        segments.push(binding.line, [binding.at, binding.far]);
        planes.push(binding.plane);
        break;
      }
      case 'angle.line-plane-parallel': {
        title ||= tr('Прямая, параллельная плоскости');
        const same = binding.parallel[0] === binding.line[0] && binding.parallel[1] === binding.line[1];
        lines.push(
          same
            ? `${line(binding.line)}\\subset(${plane(binding.plane)})`
            : `${line(binding.line)}\\parallel ${line(binding.parallel)},\\quad ${line(binding.parallel)}\\subset(${plane(binding.plane)})`,
          '\\varphi=0^\\circ',
        );
        notes.push(
          same
            ? tr('Прямая лежит в плоскости, поэтому угол между прямой и плоскостью равен 0°.')
            : tr('Прямая параллельна прямой, лежащей в плоскости, поэтому её направление принадлежит плоскости и угол равен 0°.'),
        );
        segments.push(binding.line, binding.parallel);
        planes.push(binding.plane);
        break;
      }
      case 'angle.line-plane-parallel-plane':
        title ||= tr('Угол прямой с параллельной плоскостью');
        lines.push(
          `(${plane(binding.plane)})\\parallel(${plane(binding.reference)})`,
          `\\angle(${line(binding.line)},(${plane(binding.plane)}))=\\angle(${line(binding.line)},(${plane(binding.reference)}))`,
        );
        notes.push(tr('Параллельные плоскости составляют с прямой равные углы.'));
        segments.push(binding.line);
        planes.push(binding.plane, binding.reference);
        break;
      default:
        throw new Error('Missing owned projection fragment');
    }
    for (const segment of segments) for (const point of segment) tex(point);
    for (const angle of angles) {
      tex(angle.at);
      tex(angle.first);
      tex(angle.second);
    }
    if (conversion?.sentence && [...new Set([...notes, conversion.sentence])].join(' ').length <= NOTE_BUDGET)
      notes.splice(conversion.at, 0, conversion.sentence);
    return { title, lines, notes, segments, planes: [...new Set(planes)], angles, uses: names.uses() };
  };
}
