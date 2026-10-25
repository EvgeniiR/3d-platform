/** Goal-independent readings of established feet and their measured distances. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { radSign } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import type { Claim, LineRef } from '../claim/types';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';
import { createMathNames } from './math';

export const distanceReadingsFormulaProfile: AngleFragmentProfile = (app) => {
  switch (app.binding.kind) {
    case 'projection.foot-line':
    case 'projection.common-foot':
      return 2;
    case 'distance.to-line':
      return app.binding.point === app.binding.foot ? 2 : 1;
    default:
      return null;
  }
};

export const createDistanceReadingsTemplate: AngleTemplateFactory = (snapshot, proof, _math) => {
  if (proof.snapshot !== snapshot.id) throw new Error('Distance template needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (archive.get(app.id) !== app) throw new Error('Distance template received an application outside its checked proof');
    const binding = app.binding;
    if (binding.kind === 'projection.common-foot') {
      const names = createMathNames(context.naming, context.onUse),
        { plain, line, plainLine } = names;
      const [a, b] = binding.line;
      return {
        title: context.title ?? tr('Общее основание перпендикуляров на прямой {{0}}', [plainLine(a, b)]),
        lines: [`${line([binding.point, binding.foot])}\\perp ${line(binding.line)}`],
        notes: [
          tr(
            'Точки {{0}} и {{1}} одинаково удалены от {{2}} и {{3}}, поэтому основания их перпендикуляров на прямую {{4}} совпадают: {{5}} — основание перпендикуляра и из {{1}}.',
            [plain(binding.other), plain(binding.point), plain(a), plain(b), plainLine(a, b), plain(binding.foot)],
          ),
        ],
        segments: [binding.line, [binding.point, binding.foot]],
        planes: [],
        uses: names.uses(),
      };
    }
    if (binding.kind !== 'projection.foot-line' && binding.kind !== 'distance.to-line') return null;
    const names = createMathNames(context.naming, context.onUse),
      { tex, plain, line, plainLine } = names;
    const carrier = line(binding.line),
      zero = binding.point === binding.foot;
    const segments = new Map<string, LineRef>();
    const retain = (segment: LineRef) => segments.set([...segment].sort().join('\0'), segment);
    retain(binding.line);
    if (!zero) retain([binding.point, binding.foot]);
    // Exact checked positions select extension wording/cues, never a mathematical premise.
    const [a, b] = binding.line,
      start = proof.points[a],
      end = proof.points[b],
      foot = proof.points[binding.foot];
    const direction = vSub(end, start),
      projection = vDot(vSub(foot, start), direction);
    const outside = radSign(projection) < 0 ? a : radSign(vDot(vSub(foot, end), direction)) > 0 ? b : null;
    if (outside) retain([outside, binding.foot]);
    const lines: string[] = [],
      notes: string[] = [];
    let title = context.title ?? '';
    if (binding.kind === 'projection.foot-line') {
      title ||= tr('Основание перпендикуляра на прямой {{0}}', [plainLine(a, b)]);
      lines.push(`${tex(binding.foot)}\\in ${carrier}`, `${line([binding.point, binding.foot])}\\perp ${carrier}`);
      notes.push(
        tr('{{0}} лежит на прямой {{1}}, а {{2}} перпендикулярен ей. Поэтому {{0}} — основание перпендикуляра из {{3}}.', [
          plain(binding.foot),
          plainLine(a, b),
          plainLine(binding.point, binding.foot),
          plain(binding.point),
        ]),
      );
    } else {
      const output = app.outputs.find(
        (claim): claim is Extract<Claim, { kind: 'distance-to-line-sq' }> => claim.kind === 'distance-to-line-sq',
      );
      if (!output) throw new Error('Distance template needs its checked distance output');
      title ||= tr('Расстояние от {{0}} до прямой {{1}}', [plain(binding.point), plainLine(a, b)]);
      const distance = `d(${tex(binding.point)},${carrier})`;
      if (zero) {
        lines.push(`${tex(binding.point)}\\in ${carrier}`, `${distance}=0`);
        notes.push(tr('Точка принадлежит прямой, поэтому расстояние равно нулю.'));
      } else {
        // The theorem owns the reading; its foot and positive measurement were replayed.
        lines.push(`${distance}=${line([binding.point, binding.foot])}=${rootValue(output.value).tex}`);
        notes.push(tr('Расстояние до прямой равно длине перпендикуляра к ней.'));
      }
    }
    if (outside)
      notes.push(tr('{{0}} лежит на продолжении отрезка {{1}} за точкой {{2}}.', [plain(binding.foot), plainLine(a, b), plain(outside)]));
    return { title, lines, notes, segments: [...segments.values()], planes: [], uses: names.uses() };
  };
};
