/** Historical strict V1 inspection and narration; never a production admission or fallback. */
import { plainName, rootValue } from '../../math/format';
import { radEq } from '../../math/rad';
import { applicationId, compare, factKey, stableKey } from '../claim/identity';
import type { Application, Claim, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { checkedTraceTeaching, sameLine, type AppOf } from '../sections/retainedTraceTeachingCore';
import type { SectionTeachingModel } from '../sections/teachingModel';

export const NATIVE_BOX_SECTION_PROFILE = 'native-box-diagonal-section-v1' as const;
export type SectionExplanationProfile = typeof NATIVE_BOX_SECTION_PROFILE;
const isSectionExplanationProfile = (value: unknown): value is SectionExplanationProfile => value === NATIVE_BOX_SECTION_PROFILE;
const NATIVE_BOX_SECTION_SNAPSHOT = 'snapshot:e5ee231aadf6bc96';
const COUNTS: Readonly<Record<string, number>> = {
  'source.admit': 3,
  'definition.box': 1,
  'metric.pythagoras': 1,
  'section.parallelogram': 1,
  'incidence.line-in-plane': 2,
  'perpendicular.plane-direction': 1,
  'section.shape': 1,
  'section.area-rectangle': 1,
  'section.direction-contained': 1,
  'section.parallel-membership': 1,
  'position.native-outside': 1,
  'incidence.noncollinear-plane': 1,
  'section.boundary': 1,
  'section.area-goal': 1,
};
const requireEpisode: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(`Section explanation: ${message}`);
};
const ref = (app: Application, output: number): EvidenceRef => ({ app: app.id, output, fact: factKey(app.outputs[output]) });
const refKey = (reference: EvidenceRef) => stableKey(reference);
type SourceDimension = {
  readonly app: AppOf<'source.admit'>;
  readonly length: Extract<Claim, { kind: 'length-sq' }>;
  readonly axis: LineRef;
  readonly source: string;
  readonly equality?: EvidenceRef;
};

/** Static role inspection also accepts explicitly detached audit records; it grants no checker identity. */
export function inspectNativeBoxSection(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  profile: SectionExplanationProfile = NATIVE_BOX_SECTION_PROFILE,
) {
  requireEpisode(isSectionExplanationProfile(profile), 'unknown explanation profile');
  requireEpisode(profile === NATIVE_BOX_SECTION_PROFILE, 'structural publication uses the common rule/port inspector');
  requireEpisode(snapshot.id === NATIVE_BOX_SECTION_SNAPSHOT && proof.snapshot === snapshot.id, 'outside the fixed original context');
  requireEpisode(
    snapshot.figure?.kind === 'box' && snapshot.figure.mode === 'edges' && snapshot.section?.kind === 'section',
    'native edge-given box section required',
  );
  requireEpisode(
    proof.context.method === 'synthetic' && proof.context.chapter === 'perpendicularity' && !proof.context.allowBeyondSyllabus,
    'original proof context required',
  );
  const figure = snapshot.figure;
  const native = [...figure.bottom, ...figure.top];
  requireEpisode(native.length === 8 && Object.keys(snapshot.points).length === 8, 'original eight vertices required');
  const names = native.map((id) => plainName(snapshot.points[id]?.name ?? ''));
  requireEpisode(new Set(names).size === 8 && names.every((name) => /^[A-Z][0-9]?$/.test(name)), 'ambiguous or unsupported authored names');
  requireEpisode(
    native.every((id) => snapshot.points[id].origin === 'given' && snapshot.points[id].definition.kind === 'fixed'),
    'constructed points are outside this profile',
  );
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  requireEpisode(archive.size === proof.applications.length, 'duplicate applications');
  const counts = new Map<string, number>();
  for (const app of proof.applications) {
    requireEpisode(
      app.snapshot === snapshot.id && app.introduces.length === 0 && applicationId((({ id: _id, ...body }) => body)(app)) === app.id,
      'changed application identity or introduction',
    );
    counts.set(app.rule, (counts.get(app.rule) ?? 0) + 1);
  }
  const nativePlane = counts.get('section.plane-definition') === 1;
  const expected = { ...COUNTS, 'incidence.definition': nativePlane ? 2 : 5, ...(nativePlane ? { 'section.plane-definition': 1 } : {}) };
  requireEpisode(
    counts.size === Object.keys(expected).length && Object.entries(expected).every(([rule, count]) => counts.get(rule) === count),
    'outside the two retained compositions',
  );
  const output = (reference: EvidenceRef) => {
    const claim = archive.get(reference.app)?.outputs[reference.output];
    requireEpisode(
      Number.isSafeInteger(reference.output) && reference.output >= 0 && claim && factKey(claim) === reference.fact,
      'foreign output slot',
    );
    return claim;
  };
  const required = new Map<string, EvidenceRef>([[refKey(proof.root), proof.root]]);
  const seen = new Set<string>(),
    active = new Set<string>();
  const visit = (id: string) => {
    requireEpisode(!active.has(id), 'cyclic ancestry');
    if (seen.has(id)) return;
    const app = archive.get(id);
    requireEpisode(app, 'missing producer');
    active.add(id);
    for (const premise of app.premises) {
      output(premise);
      required.set(refKey(premise), premise);
      visit(premise.app);
    }
    active.delete(id);
    seen.add(id);
  };
  output(proof.root);
  visit(proof.root.app);
  requireEpisode(
    seen.size === archive.size && required.size === 26 && proof.applications.reduce((n, app) => n + app.premises.length, 0) === 30,
    'incomplete selected support',
  );
  requireEpisode(proof.applications.reduce((n, app) => n + app.outputs.length, 0) === 131, 'full output bundles required');
  const one = <K extends RuleBinding['kind']>(kind: K, predicate: (app: AppOf<K>) => boolean = () => true): AppOf<K> => {
    const found = proof.applications.filter((app): app is AppOf<K> => app.binding.kind === kind && predicate(app as AppOf<K>));
    requireEpisode(found.length === 1, `ambiguous ${kind} role`);
    return found[0];
  };
  const box = one('definition.box'),
    boundary = one('section.boundary'),
    goal = one('section.area-goal');
  const parallelogram = one('section.parallelogram'),
    shape = one('section.shape'),
    area = one('section.area-rectangle');
  const metric = one('metric.pythagoras'),
    membership = one('section.parallel-membership');
  const direction = one('section.direction-contained'),
    noncollinear = one('incidence.noncollinear-plane');
  const outside = one('position.native-outside'),
    perpendicular = one('perpendicular.plane-direction');
  const containment = one('incidence.line-in-plane', (app) => app.binding.plane === perpendicular.binding.plane);
  const root = output(proof.root);
  requireEpisode(
    box.outputs.length === 105 && root.kind === 'section-area-sq' && goal.id === proof.root.app,
    'original full box and section root required',
  );
  const cycleKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
  requireEpisode(
    root.plane === snapshot.section.plane && boundary.binding.plane === root.plane && goal.binding.plane === root.plane,
    'cutting plane mismatch',
  );
  requireEpisode(
    [boundary.binding.cycle, goal.binding.cycle, parallelogram.binding.cycle, shape.binding.cycle, area.binding.cycle].every(
      (cycle) => cycleKey(cycle) === cycleKey(root.cycle),
    ),
    'foreign polygon cycle',
  );
  requireEpisode(root.cycle.length === 4 && shape.binding.property === 'rectangle', 'rectangle episode required');
  requireEpisode(
    noncollinear.binding.triangle.every((point) => root.cycle.includes(point)) && new Set(noncollinear.binding.triangle).size === 3,
    'noncollinear contour witness required',
  );
  requireEpisode(
    perpendicular.binding.plane === containment.binding.plane && sameLine(perpendicular.binding.line, containment.binding.line),
    'perpendicular carrier mismatch',
  );
  requireEpisode(
    shape.premises[0]?.app === (nativePlane ? boundary.id : parallelogram.id) &&
      shape.premises[1]?.app === parallelogram.id &&
      shape.premises[2]?.app === perpendicular.id &&
      area.premises[0]?.app === shape.id &&
      goal.premises[0]?.app === boundary.id &&
      goal.premises[1]?.app === area.id,
    'changed concrete convex, rectangle, or area producer roles',
  );
  const diagonal: LineRef = nativePlane ? [figure.bottom[0], figure.bottom[2]] : [figure.top[0], figure.top[2]];
  requireEpisode(
    sameLine([metric.binding.a, metric.binding.b], diagonal) && metric.binding.at === (nativePlane ? figure.bottom[1] : figure.top[1]),
    'changed face-diagonal composition',
  );
  const vertical: LineRef = nativePlane ? [figure.bottom[2], figure.top[2]] : [figure.bottom[0], figure.top[0]];
  requireEpisode(
    membership.binding.point === figure.top[2] &&
      membership.binding.through === figure.bottom[2] &&
      sameLine(membership.binding.direction, [figure.bottom[0], figure.top[0]]),
    'changed cutting-plane transport roles',
  );
  const premise = (app: Application, index: number) => output(app.premises[index]);
  const lengths = [premise(area, 1), premise(area, 2)];
  requireEpisode(
    lengths.every((claim) => claim.kind === 'length-sq'),
    'two adjacent length premises required',
  );
  const [first, second] = lengths as [Extract<Claim, { kind: 'length-sq' }>, Extract<Claim, { kind: 'length-sq' }>];
  requireEpisode(
    sameLine(first.segment, nativePlane ? diagonal : vertical) && sameLine(second.segment, nativePlane ? vertical : diagonal),
    'changed selected area-side roles',
  );
  requireEpisode(
    sameLine(first.segment, [area.binding.cycle[0], area.binding.cycle[1]]) &&
      sameLine(second.segment, [area.binding.cycle[1], area.binding.cycle[2]]),
    'foreign area operands',
  );
  requireEpisode(
    membership.binding.plane === root.plane &&
      direction.binding.plane === root.plane &&
      sameLine(direction.binding.line, membership.binding.direction),
    'parallel-through-plane contraction mismatch',
  );
  requireEpisode(membership.premises[2].app === direction.id, 'missing contained-direction producer');
  const axes: readonly LineRef[] = [
    [figure.bottom[0], figure.bottom[1]],
    [figure.bottom[0], figure.bottom[3]],
    [figure.bottom[0], figure.top[0]],
  ];
  const dimensions: SourceDimension[] = proof.applications
    .filter((app): app is AppOf<'source.admit'> => app.binding.kind === 'source.admit')
    .map((app) => {
      const length = app.outputs[0];
      requireEpisode(length?.kind === 'length-sq', 'source length required');
      let equality: EvidenceRef | undefined;
      const index = axes.findIndex((axis) => {
        if (sameLine(axis, length.segment)) return true;
        const slot = box.outputs.findIndex(
          (claim) =>
            claim.kind === 'equal-directed-segments' &&
            ((sameLine(claim.first, axis) && sameLine(claim.second, length.segment)) ||
              (sameLine(claim.second, axis) && sameLine(claim.first, length.segment))),
        );
        if (slot < 0) return false;
        equality = ref(box, slot);
        return true;
      });
      requireEpisode(index >= 0, 'source edge lacks a full-bundle equality to a stated dimension');
      const axis = axes[index];
      const source = Object.entries(snapshot.sources).find(
        ([, record]) => record.claim.kind === 'length-sq' && sameLine(record.claim.segment, axis),
      );
      requireEpisode(
        source?.[1].claim.kind === 'length-sq' && radEq(source[1].claim.value, length.value),
        'missing original dimension source',
      );
      return { app, length, axis, source: source[0], ...(equality ? { equality } : {}) };
    });
  const extra = new Map<string, EvidenceRef>();
  for (const dimension of dimensions)
    if (dimension.equality && !required.has(refKey(dimension.equality))) extra.set(refKey(dimension.equality), dimension.equality);
  // This exact retained cooutput states the other opposite-side equality on the board.
  const opposite = parallelogram.outputs.findIndex((claim) => claim.kind === 'equal-directed-segments');
  requireEpisode(opposite >= 0, 'missing opposite-side cooutput');
  const oppositeRef = ref(parallelogram, opposite);
  if (!required.has(refKey(oppositeRef))) extra.set(refKey(oppositeRef), oppositeRef);
  return {
    archive,
    output,
    required: [...required.values()],
    extra: [...extra.values()],
    dimensions,
    nativePlane,
    box,
    boundary,
    goal,
    parallelogram,
    shape,
    area,
    metric,
    membership,
    direction,
    noncollinear,
    outside,
    perpendicular,
    containment,
    root,
    first,
    second,
    oppositeRef,
  };
}

/** Rendering uses existing checked teaching stages and source refs, never a fabricated theorem application. */
export function nativeBoxSectionExplanationModel(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  profile: SectionExplanationProfile = NATIVE_BOX_SECTION_PROFILE,
): SectionTeachingModel {
  const r = inspectNativeBoxSection(snapshot, proof, profile);
  const b = checkedTraceTeaching(snapshot, proof, ['section.area-rectangle']);
  const { row } = b;
  const relation = (claim: Claim, names: Parameters<Parameters<typeof row>[1]>[0]): string => {
    switch (claim.kind) {
      case 'in-plane':
        return `${names.tex(claim.point)}\\in (${names.plane(claim.plane)})`;
      case 'not-in-plane':
        return `${names.tex(claim.point)}\\notin (${names.plane(claim.plane)})`;
      case 'line-in-plane':
        return `${names.line(claim.line)}\\subset (${names.plane(claim.plane)})`;
      case 'line-perp-plane':
        return `${names.line(claim.line)}\\perp (${names.plane(claim.plane)})`;
      case 'orthogonal-directions':
        return `${names.line(claim.first)}\\perp ${names.line(claim.second)}`;
      case 'parallel-directions':
        return `${names.line(claim.first)}\\parallel ${names.line(claim.second)}`;
      case 'equal-directed-segments':
        return `\\overrightarrow{${names.line(claim.first)}}=\\overrightarrow{${names.line(claim.second)}}`;
      default:
        throw Error('Section explanation: no relation row');
    }
  };
  const requiredOf = (app: Application) => r.required.filter((reference) => reference.app === app.id).map(r.output);
  const relationRows = (app: Application) => requiredOf(app).map((claim) => row(app, (names) => relation(claim, names), [claim]));
  b.stage(
    'section-data',
    'Размеры и свойства параллелепипеда',
    'Указанные размеры относятся к рёбрам исходного параллелепипеда. Равные сонаправленные рёбра имеют равные длины; смежные рёбра перпендикулярны, а боковое ребро перпендикулярно основанию.',
    300,
    [r.box, ...r.dimensions.map((dimension) => dimension.app)],
    [
      ...r.dimensions.map((dimension) =>
        row(
          dimension.app,
          (names) =>
            `${names.line(dimension.length.segment)}=${sameLine(dimension.axis, dimension.length.segment) ? '' : names.line(dimension.axis) + '='}${rootValue(dimension.length.value).tex}`,
        ),
      ),
      ...relationRows(r.box),
    ],
  );
  const byPointRole = (apps: Application[], order: readonly string[]) => {
    if (profile === NATIVE_BOX_SECTION_PROFILE) return apps;
    const index = (app: Application) => order.indexOf(app.binding.kind === 'incidence.definition' ? app.binding.point : '');
    return [...apps].sort((first, second) => index(first) - index(second) || compare(first.id, second.id));
  };
  const cutting = snapshot.planes[r.root.plane];
  const pointOrder = 'triple' in cutting ? (cutting.displayOrder ?? cutting.triple) : [];
  const placement = byPointRole(
    r.nativePlane
      ? [b.one('section.plane-definition')]
      : proof.applications.filter(
          (app) =>
            app.binding.kind === 'incidence.definition' &&
            app.binding.carrier.kind === 'plane' &&
            app.binding.carrier.plane === r.root.plane,
        ),
    pointOrder,
  );
  const contained = b.one('incidence.line-in-plane', (app) => app.binding.plane === r.root.plane);
  b.stage(
    'section-plane',
    'Точки секущей плоскости',
    'Определяющие точки лежат в секущей плоскости. Прямая через две её точки лежит в ней. Через точку плоскости проводим параллель к этой прямой; вся параллель, а значит и указанная вершина, лежит в плоскости.',
    300,
    [r.membership],
    [...placement.flatMap(relationRows), ...relationRows(contained), ...relationRows(r.membership)],
  );
  const triangle = r.noncollinear.binding.triangle;
  const baseMemberships = byPointRole(
    proof.applications.filter(
      (app) =>
        app.binding.kind === 'incidence.definition' &&
        app.binding.carrier.kind === 'plane' &&
        app.binding.carrier.plane === r.perpendicular.binding.plane,
    ),
    triangle,
  );
  const opposite = r.output(r.oppositeRef);
  b.stage(
    'section-parallelogram',
    '{{0}}{{1}}{{2}}{{3}} — параллелограмм',
    'Две точки лежат в основании, а третья вне его, поэтому они неколлинеарны. Равные сонаправленные противоположные стороны невырожденного четырёхугольника задают параллелограмм.',
    300,
    [r.noncollinear, r.parallelogram],
    [
      ...baseMemberships.flatMap(relationRows),
      ...relationRows(r.outside),
      row(r.noncollinear, (names) => `${names.tex(triangle[2])}\\notin ${names.line([triangle[0], triangle[1]])}`),
      row(r.parallelogram, (names) => relation(opposite, names), requiredOf(r.parallelogram)),
    ],
  );
  b.stage(
    'section-contour',
    'Полный контур сечения',
    'На каждой пересечённой грани указан полный отрезок пересечения. Неколлинеарные вершины и замкнутая цепь этих отрезков определяют всё сечение выпуклого многогранника.',
    280,
    [r.boundary],
    [
      ...r.boundary.binding.cycle.map((point, index) =>
        row(
          r.boundary,
          (names) =>
            `${names.line([point, r.boundary.binding.cycle[(index + 1) % 4]])}\\subset (${r.boundary.binding.faces[index].map(names.tex).join('')})`,
          [],
        ),
      ),
      row(r.boundary, (names) => `\\Sigma=${r.boundary.binding.cycle.map(names.tex).join('')}`, requiredOf(r.boundary)),
    ],
  );
  b.stage(
    'section-diagonal',
    'Диагональ грани',
    'При доказанном прямом угле применяем теорему Пифагора.',
    160,
    [r.metric],
    [
      b.pythagorasRow(r.metric),
      row(
        r.metric,
        (names) => `${names.line([r.metric.binding.a, r.metric.binding.b])}=${rootValue(b.claim(r.metric, 'length-sq').value).tex}`,
      ),
    ],
  );
  b.stage(
    'section-rectangle',
    '{{0}}{{1}}{{2}}{{3}} — прямоугольник',
    'Прямая, перпендикулярная плоскости, перпендикулярна каждой прямой этой плоскости. Доказанный параллелограмм с прямым углом является прямоугольником.',
    260,
    [r.shape],
    [...relationRows(r.containment), ...relationRows(r.perpendicular), row(r.shape, () => '', requiredOf(r.shape))],
  );
  b.stage(
    'section-area',
    'Площадь сечения',
    'Площадь доказанного прямоугольника равна произведению длин двух смежных сторон. Его контур совпадает с полным сечением, поэтому полученная площадь является площадью сечения.',
    280,
    [r.goal],
    [
      row(
        r.area,
        (names) =>
          `S=S_{${r.area.binding.cycle.map(names.tex).join('')}}=${names.line(r.first.segment)}\\cdot ${names.line(r.second.segment)}`,
      ),
      row(r.area, () => `S=${rootValue(r.first.value).tex}\\cdot ${rootValue(r.second.value).tex}=${rootValue(r.root.value).tex}`),
    ],
  );
  const model = b.finish(7);
  return {
    ...model,
    stages: model.stages.map((stage) => ({
      ...stage,
      ...(stage.id === 'section-parallelogram' || stage.id === 'section-rectangle' ? { titlePoints: r.shape.binding.cycle } : {}),
      ...(stage.id === 'section-plane'
        ? {
            witnesses: {
              points: r.boundary.binding.cycle,
              segments: [
                { line: r.membership.binding.direction, color: 'a' as const },
                { line: [r.membership.binding.through, r.membership.binding.point] as LineRef, color: 'b' as const },
              ],
              planes: [{ plane: r.root.plane, color: 'aux' as const }],
            },
          }
        : {}),
    })),
  };
}
