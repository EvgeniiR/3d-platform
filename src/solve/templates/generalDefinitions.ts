/** Native definition fragments display directed translation and actual height roles. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { consumedSlots, createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from './math';

export function generalDefinitionsProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  if (app.binding.kind === 'angle.parallelogram-supplement') return 2;
  if (app.binding.kind === 'definition.general-base') return 2;
  if (app.binding.kind === 'definition.general-extrusion') {
    const used = _consumed.get(app.id);
    return app.outputs.filter((_, i) => i % 2 === 0 && (used?.has(i) || used?.has(i + 1))).length;
  }
  if (app.binding.kind === 'definition.general-height') return 3;
  return null;
}
export function generalDefinitionsNoteProfile(app: Application, _snapshot: ProofSnapshot): number | null {
  if (app.binding.kind === 'angle.parallelogram-supplement') return 150;
  if (app.binding.kind === 'definition.general-height') {
    const f = _snapshot.figure;
    return (f?.kind === 'general-prism' || f?.kind === 'general-pyramid') && f.vertical.foot.kind === 'base-vertex' ? 180 : 340;
  }
  if (app.binding.kind === 'definition.general-base') return 140;
  if (app.binding.kind === 'definition.general-extrusion') return 230;
  return null;
}
export function renderGeneralDefinitions(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  if (proof.snapshot !== snapshot.id) throw new Error('General definitions need their checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    consumed = consumedSlots(proof);
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    const binding = app.binding;
    if (generalDefinitionsProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw new Error('General definition is outside its checked proof');
    const names = createMathNames(context.naming, context.onUse),
      { line, plain, plainLine, plane } = names;
    const segments: MathFragment['segments'][number][] = [];
    const lines: string[] = [],
      notes: string[] = [];
    let title: string;
    const planes: string[] = [];
    if (binding.kind === 'angle.parallelogram-supplement') {
      const [a, b, c, d] = binding.cycle;
      title = tr('Соседние углы параллелограмма');
      const first = `\\angle ${names.tex(b)}${names.tex(a)}${names.tex(d)}`,
        second = `\\angle ${names.tex(a)}${names.tex(b)}${names.tex(c)}`;
      lines.push(`${second}=180^\\circ-${first}`, `\\cos ${second}=-\\cos ${first}`);
      notes.push(tr('Соседние углы параллелограмма в сумме равны 180°. Поэтому косинусы этих углов противоположны.'));
      segments.push([a, b], [a, d], [b, c]);
    } else if (binding.kind === 'definition.general-height') {
      const [normal, length] = app.outputs;
      if (normal?.kind !== 'line-perp-plane' || length?.kind !== 'length-sq') throw new Error('Height needs both checked outputs');
      const sf = line([binding.apex, binding.foot]),
        base = plane(binding.base);
      title = tr('Высота {{0}}', [plainLine(binding.apex, binding.foot)]);
      lines.push(`${sf}\\perp ${base}`, `${sf}=${rootValue(length.value).tex}`, `${sf}^{2}=${radToTex(length.value)}`);
      const premises = math.premises(app);
      if (premises.length === 4) {
        if (premises[0].kind !== 'shape' || premises[1].kind !== 'division' || premises[2].kind !== 'division')
          throw new Error('Centre height needs both diagonal midpoint premises');
        notes.push(
          tr(
            'Обе диагонали параллелограмма делятся точкой {{0}} пополам, поэтому она является центром основания. Высота из {{1}} проходит через этот центр и перпендикулярна плоскости основания.',
            [plain(binding.foot), plain(binding.apex)],
          ),
        );
        segments.push([premises[1].a, premises[1].b], [premises[2].a, premises[2].b]);
        for (const point of premises[0].cycle) plain(point);
      } else
        notes.push(
          tr('Высота перпендикулярна плоскости основания; её основание — указанная вершина основания. Используем заданную длину высоты.'),
        );
      segments.push([binding.apex, binding.foot]);
      planes.push(binding.base);
    } else {
      const base = binding.kind === 'definition.general-base';
      const shape = app.outputs[0];
      if (base && shape.kind !== 'shape') throw new Error('General base needs its checked shape');
      title =
        base && shape.kind === 'shape'
          ? tr('Параллелограмм {{0}}', [shape.cycle.map(plain).join('')])
          : tr('Параллельный перенос основания');
      for (let i = base ? 1 : 0; i < app.outputs.length; i += 2) {
        if (!base && !consumed.get(app.id)?.has(i) && !consumed.get(app.id)?.has(i + 1)) continue;
        const equality = app.outputs[i],
          parallel = app.outputs[i + 1];
        if (equality.kind !== 'equal-directed-segments' || parallel?.kind !== 'parallel-directions')
          throw new Error('Translation needs its directed output pairs');
        const first = line(equality.first),
          second = line(equality.second);
        lines.push(`\\overrightarrow{${first}}=\\overrightarrow{${second}},\\quad ${first}\\parallel ${second}`);
        segments.push(equality.first, equality.second);
      }
      notes.push(
        base
          ? tr('Противоположные стороны параллелограмма равны как направленные отрезки и параллельны.')
          : tr(
              'В призме соответствующие вершины оснований связаны одним параллельным переносом. Он сохраняет направленные отрезки, в том числе диагонали.',
            ),
      );
    }
    return { title: context.title ?? title, lines, notes, segments, planes, uses: names.uses() };
  };
}
