/** Four checked bimedian stages. Every retained application belongs to exactly one stage. */
import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import { RAD_ONE, radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import type { Application, Claim, ReplayedProof } from '../claim/types';
import type { MathApplicationContext } from '../templates/math';
import { createSectionGeometry } from '../templates/sectionIncidence';

const HALF = radFromRat(rat(1, 2));
type Stage = 0 | 1 | 2 | 3;
const ALLOWED = new Set([
  'source.admit',
  'section.native-face',
  'section.noncollinear',
  'section.thales-converse',
  'section.scale-compose',
  'section.parallelogram',
  'construction.midpoint',
  'section.diagonal-midpoints',
  'incidence.definition',
  'incidence.affine',
  'section.collinear-directions',
  'section.noncollinear-transfer',
  'section.nonparallel',
  'section.nonparallel-transfer',
  'position.concurrent',
]);
export interface ConcurrencyPresentation {
  readonly groups: readonly (readonly string[])[];
  readonly stages: ReadonlyMap<string, Stage>;
  readonly premises: (app: Application) => readonly Claim[];
}
/** Recognize actual parent applications, never rule names disconnected from the root. */
export function concurrencyPresentation(proof: ReplayedProof): ConcurrencyPresentation | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'position.concurrent' || root.premises.length !== 4) return null;
  const premises = (app: Application) =>
    app.premises.map((ref) => {
      const claim = archive.get(ref.app)?.outputs[ref.output];
      if (!claim || factKey(claim) !== ref.fact) throw new Error('Bimedian stage lacks its retained premise');
      return claim;
    });
  const point = root.binding.point,
    inputs = premises(root);
  if (!inputs.slice(0, 3).every((c) => c.kind === 'division' && radEq(c.t, HALF)) || inputs[3].kind !== 'not-parallel-directions')
    return null;
  const diagonals = root.premises.slice(1, 3).map((ref) => archive.get(ref.app)!);
  if (!diagonals.every((app) => app.binding.kind === 'section.diagonal-midpoints' && app.binding.point === point)) return null;
  const shapes = diagonals.map((app) =>
    app.premises.map((ref) => archive.get(ref.app)!).find((parent) => parent.rule === 'section.parallelogram'),
  );
  if (!shapes[0] || !shapes[1] || shapes[0].id === shapes[1].id) return null;
  for (const shape of shapes) {
    if (!shape || shape.premises.length !== 1) return null;
    const compose = archive.get(shape.premises[0].app)!;
    const scale = premises(shape)[0];
    if (
      compose.rule !== 'section.scale-compose' ||
      scale.kind !== 'directed-scale' ||
      !radEq(scale.scale, RAD_ONE) ||
      compose.premises.length !== 2
    )
      return null;
    if (!compose.premises.every((ref) => archive.get(ref.app)?.rule === 'section.thales-converse')) return null;
  }
  if (proof.applications.some((app) => !ALLOWED.has(app.rule))) return null;
  const complete = new Set<string>(),
    active = new Set<string>();
  const visit = (id: string, selected: Set<string>) => {
    if (active.has(id)) throw new Error('Cyclic bimedian presentation premises');
    if (selected.has(id)) return;
    const app = archive.get(id);
    if (!app) throw new Error('Missing bimedian presentation ancestor');
    active.add(id);
    premises(app);
    app.premises.forEach((ref) => visit(ref.app, selected));
    active.delete(id);
    selected.add(id);
  };
  visit(root.id, complete);
  if (complete.size !== proof.applications.length) return null;
  const stages = new Map<string, Stage>();
  const assign = (roots: readonly Application[], stage: Stage) => {
    const selected = new Set<string>();
    roots.forEach((app) => visit(app.id, selected));
    for (const id of selected) if (!stages.has(id)) stages.set(id, stage);
  };
  assign([shapes[0]], 0);
  assign([shapes[1]], 1);
  assign(diagonals, 2);
  assign([root], 3);
  const groups = ([0, 1, 2, 3] as const).map((stage) =>
    proof.applications.filter((app) => stages.get(app.id) === stage).map((app) => app.id),
  );
  if (groups.some((group) => !group.length)) return null;
  // A fixed physical envelope is valid only for these exact visible theorem multiplicities.
  const expected = [
    { 'section.thales-converse': 2, 'section.scale-compose': 1, 'section.parallelogram': 1 },
    { 'section.thales-converse': 2, 'section.scale-compose': 1, 'section.parallelogram': 1 },
    { 'section.diagonal-midpoints': 2 },
    {
      'section.noncollinear': 1,
      'section.noncollinear-transfer': 1,
      'section.nonparallel': 1,
      'section.nonparallel-transfer': 1,
      'position.concurrent': 1,
    },
  ];
  for (let stage = 0; stage < expected.length; stage++)
    for (const [rule, count] of Object.entries(expected[stage]))
      if (groups[stage].filter((id) => archive.get(id)!.rule === rule).length !== count) return null;
  if (
    proof.applications.filter((app) => app.rule === 'section.thales-converse').length !== 4 ||
    proof.applications.filter((app) => app.rule === 'section.scale-compose').length !== 2 ||
    proof.applications.filter((app) => app.rule === 'section.parallelogram').length !== 2 ||
    proof.applications.filter((app) => app.rule === 'section.diagonal-midpoints').length !== 2
  )
    return null;
  return { groups, stages, premises };
}

/** Labels and exact values occur in the formula rows, keeping prose bounds independent of names. */
export function concurrencyStageNote(stage: Stage): string {
  if (stage < 2)
    return tr(
      'Вершины каждой треугольной грани неколлинеарны. По условию точки делят её стороны пополам. По обратной теореме Фалеса соединяющий их отрезок равен половине третьей стороны и сонаправлен с ней. Поэтому показанные противоположные стороны равны и сонаправлены: четырёхугольник — параллелограмм.',
    );
  if (stage === 2)
    return tr(
      'Обозначим середину общей диагонали. Диагонали каждого из двух доказанных параллелограммов делятся точкой пересечения пополам. Поэтому эта же точка является серединой двух остальных отрезков.',
    );
  return tr(
    'Середина диагонали отлична от её концов. Поэтому перенос направления из треугольника параллелограмма сохраняет неколлинеарность, а направления первых двух отрезков непараллельны. Доказанные доли строго между нулём и единицей помещают общую точку внутри всех трёх отрезков; непараллельность гарантирует её единственность.',
  );
}

export function concurrencyStageFragment(app: Application, presentation: ConcurrencyPresentation, context: MathApplicationContext) {
  const g = createSectionGeometry(context),
    b = app.binding,
    inputs = presentation.premises(app),
    stage = presentation.stages.get(app.id)!;
  const claim = (c: Claim) => {
    if (c.kind === 'parallel-directions' || c.kind === 'not-parallel-directions')
      g.add(
        `\\overrightarrow{${g.segment(c.first)}}${c.kind === 'parallel-directions' ? '\\parallel' : '\\nparallel'}\\overrightarrow{${g.segment(c.second)}}`,
      );
    else g.claim(c);
  };
  let title = '';
  if (b.kind === 'section.native-face') {
    g.contour(b.cycle);
    g.plane(b.plane);
  } else if (b.kind === 'source.admit') {
    // The consuming Thales rows show these same source halves; retain their named cues.
    inputs.forEach(claim);
    app.outputs.forEach(claim);
    g.lines.length = 0;
  } else if (b.kind === 'section.thales-converse') {
    const nc = inputs.find((c) => c.kind === 'noncollinear');
    if (!nc) throw new Error('Missing bimedian native triangle premise');
    g.claim(nc);
    const divisions = inputs.filter((c): c is Extract<Claim, { kind: 'division' }> => c.kind === 'division');
    if (divisions.length !== 2 || !divisions.every((c) => radEq(c.t, HALF)))
      throw new Error('Bimedian stage requires actual source halves');
    g.add(
      `${divisions.map((c) => `\\dfrac{\\overline{${g.segment([c.a, c.point])}}}{\\overline{${g.segment([c.a, c.b])}}}`).join('=')}=${radToTex(HALF)}`,
    );
    const scale = app.outputs.find((c) => c.kind === 'directed-scale');
    if (!scale) throw new Error('Missing retained midline scale');
    g.claim(scale);
  } else if (b.kind === 'section.scale-compose') {
    const scale = app.outputs.find((c) => c.kind === 'directed-scale');
    if (!scale || scale.kind !== 'directed-scale' || !radEq(scale.scale, RAD_ONE)) throw new Error('Missing unit opposite-side scale');
    g.add(`\\overrightarrow{${g.segment(scale.first)}}=\\overrightarrow{${g.segment(scale.second)}}`);
  } else if (b.kind === 'section.parallelogram') {
    g.contour(b.cycle);
    // Formulas carry no words (the verdict is the title and the note): the pair of opposite sides the criterion names.
    const [first, second, third, fourth] = b.cycle;
    g.add(
      `${g.segment([first, second])}\\parallel ${g.segment([fourth, third])},\\quad ${g.segment([first, second])}=${g.segment([fourth, third])}`,
    );
    title = `${tr('Признак параллелограмма')}: ${b.cycle.map(g.names.plain).join('')}`;
  } else if (b.kind === 'construction.midpoint' || b.kind === 'section.diagonal-midpoints') {
    [...inputs, ...app.outputs].filter((c) => c.kind === 'division').forEach(claim);
    if (b.kind === 'section.diagonal-midpoints') g.contour(b.cycle);
    title = tr('Диагонали параллелограмма');
  } else if (stage === 3 && b.kind === 'section.noncollinear') app.outputs.forEach(claim);
  else if (b.kind === 'section.noncollinear-transfer') {
    inputs
      .filter((c) => c.kind === 'parallel-directions' && stableKey(canonicalLine(c.first)) !== stableKey(canonicalLine(c.second)))
      .forEach(claim);
    app.outputs.forEach(claim);
  } else if (b.kind === 'section.nonparallel') app.outputs.forEach(claim);
  else if (b.kind === 'section.nonparallel-transfer') {
    inputs.forEach(claim);
    app.outputs.forEach(claim);
  } else if (b.kind === 'position.concurrent') {
    // The preceding diagonal stage prints all three retained half-divisions separately.
    if (!inputs.slice(0, 3).every((c) => c.kind === 'division' && radEq(c.t, HALF))) throw new Error('Missing strict bimedian shares');
    g.add(`0<${radToTex(HALF)}<1`);
    g.add(`${b.segments.map((segment) => `[${g.segment(segment)}]`).join('\\cap')}=\\{${g.names.tex(b.point)}\\}`);
    title = tr('Общая точка трёх отрезков');
  }
  return g.finish(title);
}
