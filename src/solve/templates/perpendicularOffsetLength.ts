/** A complete rectangle-offset/Pythagoras calculation in three physical rows. */
import { tr } from '../../i18n/messages';
import { radEq } from '../../math/rad';
import { radToTex, rootValue } from '../../math/format';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from './math';
export function perpendicularOffsetLengthProfile(app: Application): number | null {
  return app.binding.kind === 'metric.perpendicular-offset-length' ? 3 : null;
}
export function perpendicularOffsetLengthNoteProfile(app: Application): number | null {
  return app.binding.kind === 'metric.perpendicular-offset-length' ? 280 : null;
}
export function createPerpendicularOffsetLengthTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: ReturnType<typeof createMathTemplate>,
) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    const b = app.binding;
    if (b.kind !== 'metric.perpendicular-offset-length') return null;
    if (proof.snapshot !== snapshot.id || app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw Error('Offset calculation needs its checked application');
    const p = math.premises(app),
      across = p[4],
      along = p[5],
      shift = p[6],
      output = app.outputs[0];
    if (across.kind !== 'length-sq' || along.kind !== 'length-sq' || shift.kind !== 'length-sq' || output.kind !== 'length-sq')
      throw Error('Offset calculation needs all three checked lengths');
    const names = createMathNames(context.naming, context.onUse),
      target = names.line([b.point, b.second]),
      horizontal = names.line([b.corner, b.first]),
      vertical = names.line([b.corner, b.second]),
      offset = names.line([b.first, b.point]);
    return {
      title: tr('Длина отрезка {{0}}', [names.plainLine(b.point, b.second)]),
      lines: [
        `${target}^{2}=${horizontal}^{2}+(${vertical}-${offset})^{2}`,
        `${target}^{2}=${radToTex(across.value)}+(${rootValue(along.value).tex}-${rootValue(shift.value).tex})^{2}`,
        `${target}^{2}=${radToTex(output.value)}`,
      ],
      notes: [
        radEq(along.value, shift.value)
          ? tr('Перпендикулярные смещения равны, поэтому {{0}} параллелен {{1}} и равен {{2}}.', [
              names.plainLine(b.point, b.second),
              names.plainLine(b.corner, b.firstEnd),
              names.plainLine(b.corner, b.first),
            ])
          : tr(
              'Через {{0}} проводим прямую, параллельную {{1}}. В полученном прямоугольном треугольнике один катет равен {{2}}, другой — |{{3}} − {{4}}|. По теореме Пифагора складываем квадраты катетов.',
              [
                names.plain(b.point),
                names.plainLine(b.corner, b.firstEnd),
                names.plainLine(b.corner, b.first),
                names.plainLine(b.corner, b.second),
                names.plainLine(b.first, b.point),
              ],
            ),
      ],
      segments: [
        [b.point, b.second],
        [b.corner, b.first],
        [b.corner, b.second],
        [b.first, b.point],
      ],
      planes: [],
      uses: names.uses(),
    };
  };
}
