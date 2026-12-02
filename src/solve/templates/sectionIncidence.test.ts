import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { replay } from '../claim/replay';
import type {
  Application,
  Claim,
  EvidenceRef,
  LineRef,
  NamingContext,
  PlaneRecord,
  PointRecord,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  RuleSpec,
} from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { sourceAdmit } from '../rules/pilotSources';
import { metricPythagoras } from '../rules/pilotMetric';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { areaEquilateral } from '../rules/triangleArea';
import { incidenceAffine, incidenceLineInPlane } from '../rules/pilotIncidence';
import * as R from '../rules/sectionIncidence';
import { createSectionIncidenceTemplate, sectionIncidenceProfile, sectionIncidenceNoteProfile } from './sectionIncidence';
import { createMathTemplate } from './math';
import { fragmentFixture } from './dihedralRealization.testSupport';

const member = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
const contained = (line: LineRef, plane = 'base'): Claim => ({ kind: 'line-in-plane', line, plane });
const din = (line: LineRef, plane = 'base'): Claim => ({ kind: 'direction-in-plane', line, plane });
const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const np = (first: LineRef, second: LineRef): Claim => ({ kind: 'not-parallel-directions', first, second });
const nc = (triangle: readonly [string, string, string]): Claim => ({ kind: 'noncollinear', triangle });
const context = { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false } as const;
function cube(extra: Record<string, PointRecord> = {}, planes: Record<string, PlaneRecord> = {}) {
  return createFigureSnapshot(
    templateScene('cube', { a: '6' }),
    [],
    {
      base: { triple: ['A', 'B', 'C'] },
      top: { triple: ['A1', 'B1', 'C1'] },
      front: { triple: ['A', 'B', 'A1'] },
      ...planes,
    },
    extra,
  )!;
}
function naming(snapshot: ProofSnapshot, proof: ReplayedProof): NamingContext {
  const point = (id: string) => ({
    id,
    name: snapshot.points[id].origin === 'auxiliary' ? (snapshot.points[id].preferredName ?? 'P') : (snapshot.points[id].name ?? id),
    position: proof.points[id],
  });
  return {
    names: {},
    point,
    plane: (id) => requirePlaneTriple(snapshot, id).map(point),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw Error('Singleton application context');
    },
  };
}
const covered = new Set<string>();
afterAll(() => expect(covered).toEqual(new Set(R.SECTION_INCIDENCE_RULES.map((rule) => rule.id))));
function paired(snapshot: ProofSnapshot, proof: ReplayedProof, app: Application) {
  covered.add(app.rule);
  const render = createSectionIncidenceTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  const c = { naming: naming(snapshot, proof), block: { id: 'isolated', applications: [app], dependsOn: [] } };
  const fragments = (['ru', 'en'] as const).map((locale) => {
    setAppLocale(locale);
    const f = render(app, c)!;
    const rows = f.lines.flatMap((line) => line.split('\\\\'));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(sectionIncidenceProfile(app, new Map())!);
    expect(rows.length).toBeLessThanOrEqual(9);
    f.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    expect(f.notes.join(' ').length).toBeLessThanOrEqual(sectionIncidenceNoteProfile(app, snapshot)!);
    expect(f.notes.join(' ').length).toBeLessThanOrEqual(340);
    if (locale === 'en') expect([f.title, ...f.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    expect(new Set(f.uses).size).toBe(f.uses.length);
    f.segments.flat().forEach((point) => expect(f.uses).toContain(point));
    return f;
  });
  expect(fragments[0].lines).toEqual(fragments[1].lines);
  expect(() => render({ ...app }, c)).toThrow('outside its checked proof');
  return fragments[0];
}
/** An isolated theorem/render fixture does not claim native source integration. */
function isolated(snapshot: ProofSnapshot, binding: RuleBinding, inputs: Claim[], rule: RuleSpec) {
  const f = fragmentFixture(snapshot, inputs, binding, rule);
  return paired(f.snapshot, f.proof, f.root);
}
function check(s: ProofSnapshot, r: RuleSpec, b: RuleBinding, p: readonly Claim[]) {
  const result = r.check(s, b, p);
  expect(result, b.kind).not.toBeNull();
  return result!;
}
afterEach(() => setAppLocale('ru'));
describe('all registered section incidence rules and fragments', () => {
  it('replays the routine noncollinearity guard with native or original construction-existence evidence', () => {
    const native = cube();
    for (const triangle of [
      ['A', 'B', 'C'],
      ['A', 'B1', 'D1'],
    ] as const) {
      const binding = { kind: 'incidence.noncollinear' as const, triangle };
      const checked = check(native, R.incidenceNoncollinear, binding, []);
      expect(checked.outputs).toEqual([nc(triangle)]);
      expect(checked.introduces).toEqual([]);
      const app = application(native, binding, [], checked.outputs, checked.introduces);
      const graph = candidate([app]);
      const answer = replay(native, graph.candidate, graph.store, [R.incidenceNoncollinear], {}, FIGURE_AUTHORITY, { context });
      expect(answer.ok, answer.ok ? '' : answer.error).toBe(true);
      if (!answer.ok) throw Error(answer.error);
      expect(answer.proof.applications.map((step) => step.rule)).toEqual(['incidence.noncollinear']);
      covered.add(app.rule);
    }
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      point = auxiliaryId(definition);
    const snapshot = cube({ [point]: { origin: 'auxiliary', definition, preferredName: 'M' } });
    const midpointBinding = { kind: 'construction.midpoint' as const, point, a: 'A', b: 'B' };
    const midpointResult = check(snapshot, constructionMidpoint, midpointBinding, []);
    const midpoint = application(snapshot, midpointBinding, [], midpointResult.outputs, midpointResult.introduces);
    const binding = { kind: 'incidence.noncollinear' as const, triangle: [point, 'B', 'C'] as const };
    expect(R.incidenceNoncollinear.check(snapshot, binding, [])).toBeNull();
    const checked = check(snapshot, R.incidenceNoncollinear, binding, midpoint.outputs);
    expect(checked.outputs).toEqual([nc(binding.triangle)]);
    const guard = application(snapshot, binding, [ref(midpoint)], checked.outputs, checked.introduces);
    const graph = candidate([midpoint, guard]);
    const rules = [constructionMidpoint, R.incidenceNoncollinear];
    expect(replay(snapshot, graph.candidate, graph.store, rules, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
    expect(
      replay(snapshot, { ...graph.candidate, applications: [guard.id] }, graph.store, rules, {}, FIGURE_AUTHORITY, { context }).ok,
    ).toBe(false);
    for (const triangle of [
      [point, 'A', 'B'],
      ['A', 'A', 'B'],
    ] as const)
      expect(R.incidenceNoncollinear.check(snapshot, { kind: 'incidence.noncollinear', triangle }, midpoint.outputs)).toBeNull();
  });
  it('renders native face, noncollinearity, contained and transferred directions with their actual evidence', () => {
    const s = cube();
    isolated(s, { kind: 'section.native-face', cycle: ['A', 'B', 'C', 'D'], plane: 'base' }, [], R.sectionNativeFace);
    isolated(
      s,
      { kind: 'section.noncollinear', cycle: ['A', 'B', 'C', 'D'], triangle: ['A', 'B', 'D'] },
      [{ kind: 'convex-polygon', cycle: ['A', 'B', 'C', 'D'] }],
      R.sectionNoncollinear,
    );
    isolated(
      s,
      { kind: 'section.nonparallel', first: ['A', 'B'], second: ['B', 'C'], triangle: ['A', 'B', 'C'] },
      [nc(['A', 'B', 'C'])],
      R.sectionNonparallel,
    );
    isolated(
      s,
      { kind: 'section.direction-contained', line: ['A', 'B'], plane: 'base' },
      [contained(['A', 'B'])],
      R.sectionDirectionContained,
    );
    isolated(
      s,
      { kind: 'section.direction-transfer', line: ['A1', 'B1'], reference: ['A', 'B'], plane: 'base' },
      [par(['A1', 'B1'], ['A', 'B']), din(['A', 'B'])],
      R.sectionDirectionTransfer,
    );
    isolated(
      s,
      { kind: 'section.plane-direction-transfer', line: ['A', 'B'], first: 'base', second: 'top' },
      [{ kind: 'parallel-plane-directions', first: 'base', second: 'top' }, din(['A', 'B'])],
      R.sectionPlaneDirectionTransfer,
    );
    isolated(
      s,
      {
        kind: 'section.nonparallel-transfer',
        first: ['A1', 'B1'],
        second: ['B1', 'C1'],
        referenceFirst: ['A', 'B'],
        referenceSecond: ['B', 'C'],
      },
      [np(['A', 'B'], ['B', 'C']), par(['A1', 'B1'], ['A', 'B']), par(['B1', 'C1'], ['B', 'C'])],
      R.sectionNonparallelTransfer,
    );
    const f = isolated(
      s,
      { kind: 'section.noncollinear-transfer', triangle: ['A1', 'B1', 'C1'], reference: ['A', 'B', 'C'] },
      [
        nc(['A', 'B', 'C']),
        { kind: 'directed-scale', first: ['B', 'A'], second: ['A1', 'B1'], scale: q('-1') },
        { kind: 'equal-directed-segments', first: ['A', 'C'], second: ['A1', 'C1'] },
      ],
      R.sectionNoncollinearTransfer,
    );
    expect(f.lines).toContain('BA\\uparrow\\downarrow A_{1}B_{1},\\quad BA=A_{1}B_{1}');
    expect(f.lines).toContain('AC\\parallel A_{1}C_{1},\\quad AC=A_{1}C_{1}');
    // A bare parallelism of two sides of the triangle would contradict its noncollinearity; only equalities of segments are written.
    expect(f.lines.filter((line) => line.includes('\\parallel')).every((line) => line.includes(',\\quad'))).toBe(true);
    expect(f.lines.join(' ')).not.toContain('overrightarrow');
  });
  it('keeps all relative-plane forms and their direction witnesses separate from anchors', () => {
    const s = cube(
      {},
      {
        along: { definition: { form: 'parallel-line', points: ['A1', 'B1'], line: ['A', 'D'] } },
        relative: {
          definition: {
            form: 'parallel-lines',
            point: 'A1',
            lines: [
              ['A', 'C'],
              ['A', 'B'],
            ],
          },
        },
        parallel: { definition: { form: 'parallel-plane', point: 'A1', reference: ['A', 'B', 'C'] } },
      },
    );
    for (const plane of ['along', 'relative', 'parallel']) {
      const f = isolated(s, { kind: 'section.plane-definition', plane }, [], R.sectionPlaneDefinition);
      expect(f.planes).toContain(plane);
      expect(f.lines[0]).toMatch(/^A_\{1\}(,B_\{1\})?\\in/);
      expect(f.lines[0].split('\\in')[0]).not.toContain('C');
      expect(f.uses).toContain('A1');
    }
  });
  it('renders the paid unique meet and collinear directions without inferred divisions', () => {
    const d = { kind: 'line-intersection', first: ['A', 'C'], second: ['B', 'D'] } as const,
      p = auxiliaryId(d);
    const s = cube({ [p]: { origin: 'auxiliary', definition: d, preferredName: 'O' } });
    const f = isolated(
      s,
      { kind: 'construction.line-intersection', point: p, first: d.first, second: d.second, plane: 'base' },
      [contained(d.first), contained(d.second), np(d.first, d.second)],
      R.constructionLineIntersection,
    );
    expect(f.lines).toEqual(['O=(AC)\\cap(BD)']);
    expect(f.uses).toContain(p);
    const scene = templateScene('cube', { a: '6' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } });
    const t = createFigureSnapshot(scene, ['P'], {}, {})!;
    isolated(
      t,
      { kind: 'section.collinear-directions', first: ['A', 'P'], second: ['P', 'B'], carrier: ['A', 'B'] },
      ['A', 'P', 'B'].map((point) => ({ kind: 'on-line', point, line: ['A', 'B'] })),
      R.sectionCollinearDirections,
    );
  });
  it('renders every incidence application in the publicly replayed native cube corner', () => {
    const { snapshot, proof } = nativeCornerProof();
    for (const app of proof.applications) if (sectionIncidenceProfile(app, new Map()) !== null) paired(snapshot, proof, app);
    expect(proof.applications.filter((a) => a.introduces.length)).toHaveLength(1);
    expect(proof.applications.find((a) => a.binding.kind === 'construction.parallel-intersection')!.introduces).toHaveLength(1);
  });
  it('renders the complete boundary and positive-area noncollinearity from native source closure', () => {
    const { snapshot, proof } = nativeBoundaryProof();
    const rendered = proof.applications.filter((app) => sectionIncidenceProfile(app, new Map()) !== null);
    expect(rendered.map((app) => app.rule)).toEqual(
      expect.arrayContaining(['section.noncollinear-area', 'section.plane-definition', 'section.boundary']),
    );
    rendered.forEach((app) => paired(snapshot, proof, app));
    const app = proof.applications.find((app) => app.rule === 'source.admit')!;
    const render = createSectionIncidenceTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
    expect(render(app, { naming: naming(snapshot, proof), block: { id: 'source', applications: [app], dependsOn: [] } })).toBeNull();
    expect(sectionIncidenceNoteProfile(app, snapshot)).toBeNull();
  });
});

function nativeCornerProof() {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' } });
  const d = { kind: 'parallel-intersection', through: 'K', direction: ['A1', 'B'], carrier: ['A', 'B'] } as const,
    p = auxiliaryId(d);
  const s = createFigureSnapshot(
    scene,
    ['K'],
    {
      front: { triple: ['A', 'B', 'A1'] },
      reference: { triple: ['A1', 'B', 'C1'] },
      alpha: { definition: { form: 'parallel-plane', point: 'K', reference: ['A1', 'B', 'C1'] } },
    },
    { [p]: { origin: 'auxiliary', definition: d } },
  )!;
  const apps: Application[] = [],
    evidence = new Map<string, EvidenceRef>();
  const add = (r: RuleSpec, b: RuleBinding, premises: readonly Claim[] = []) => {
    const answer = check(s, r, b, premises);
    const app = application(
      s,
      b,
      premises.map((c) => {
        const e = evidence.get(factKey(c));
        if (!e) throw new Error('Missing real ancestry');
        return e;
      }),
      answer.outputs,
      answer.introduces,
    );
    apps.push(app);
    app.outputs.forEach((c, i) => evidence.set(factKey(c), ref(app, i)));
    return answer.outputs;
  };
  const [kDivision] = add(sourceAdmit, { kind: 'source.admit', source: 'definition.K' });
  add(R.sectionNativeFace, { kind: 'section.native-face', cycle: ['A', 'B', 'B1', 'A1'], plane: 'front' });
  add(R.sectionNoncollinear, { kind: 'section.noncollinear', triangle: ['A', 'B', 'A1'], cycle: ['A', 'B', 'B1', 'A1'] }, [
    { kind: 'convex-polygon', cycle: ['A', 'B', 'B1', 'A1'] },
  ]);
  add(R.sectionNonparallel, { kind: 'section.nonparallel', first: ['A', 'B'], second: ['A1', 'B'], triangle: ['A', 'B', 'A1'] }, [
    nc(['A', 'B', 'A1']),
  ]);
  add(incidenceAffine, { kind: 'incidence.affine', point: 'K', carrier: { kind: 'plane', plane: 'front' } }, [
    kDivision,
    member('A', 'front'),
    member('A1', 'front'),
  ]);
  for (const line of [
    ['A', 'B'],
    ['A1', 'B'],
  ] as const)
    add(
      incidenceLineInPlane,
      { kind: 'incidence.line-in-plane', line, plane: 'front' },
      line.map((p) => member(p, 'front')),
    );
  add(R.sectionDirectionContained, { kind: 'section.direction-contained', line: ['A1', 'B'], plane: 'front' }, [
    contained(['A1', 'B'], 'front'),
  ]);
  add(
    R.constructionParallelIntersection,
    { kind: 'construction.parallel-intersection', point: p, through: 'K', direction: ['A1', 'B'], carrier: ['A', 'B'], plane: 'front' },
    [member('K', 'front'), din(['A1', 'B'], 'front'), contained(['A', 'B'], 'front'), np(['A', 'B'], ['A1', 'B'])],
  );
  add(R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'alpha' });
  add(
    R.sectionParallelMembership,
    { kind: 'section.parallel-membership', point: p, through: 'K', direction: ['A1', 'B'], plane: 'alpha' },
    [member('K', 'alpha'), par(['K', p], ['A1', 'B']), din(['A1', 'B'], 'alpha')],
  );
  const graph = candidate(apps);
  const answer = replay(
    s,
    graph.candidate,
    graph.store,
    [...R.SECTION_INCIDENCE_RULES, sourceAdmit, incidenceAffine, incidenceLineInPlane],
    undefined,
    FIGURE_AUTHORITY,
    { context },
  );

  if (!answer.ok) throw Error(answer.error);
  return { snapshot: s, proof: answer.proof };
}

function nativeBoundaryProof(edge = '4') {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: edge }), [], { alpha: { triple: ['A', 'B1', 'D1'] } }, {})!;
  const apps: Application[] = [],
    rules = new Map<string, RuleSpec>(),
    refs = new Map<string, EvidenceRef>();
  function apply(rule: RuleSpec, binding: RuleBinding, parents: readonly Claim[] = []) {
    rules.set(rule.id, rule);
    const checked = rule.check(snapshot, binding, parents)!;
    expect(checked, binding.kind).not.toBeNull();
    const app = application(
      snapshot,
      binding,
      parents.map((claim) => {
        const reference = refs.get(factKey(claim));
        if (!reference) throw new Error('Missing native proof parent');
        return reference;
      }),
      checked.outputs,
      checked.introduces,
    );
    apps.push(app);
    checked.outputs.forEach((claim, i) => refs.set(factKey(claim), ref(app, i)));
    return checked.outputs;
  }
  const native = apply(definitionBox, { kind: 'definition.box', source: 'figure' });
  const stated = Object.entries(snapshot.sources)
    .filter(
      ([, source]) =>
        source.claim.kind === 'length-sq' &&
        source.claim.segment.includes('A1') &&
        source.claim.segment.some((p) => ['A', 'B1', 'D1'].includes(p)),
    )
    .flatMap(([source]) => apply(sourceAdmit, { kind: 'source.admit', source }));
  const length = (a: string, b: string) =>
    [...stated, ...apps.flatMap((app) => app.outputs)].find(
      (claim) => claim.kind === 'length-sq' && factKey({ ...claim, segment: [a, b] }) === factKey(claim),
    )!;
  const orthogonal = (first: readonly [string, string], second: readonly [string, string]) =>
    native.find((claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first, second }))!;
  for (const [a, b] of [
    ['A', 'B1'],
    ['B1', 'D1'],
    ['D1', 'A'],
  ])
    apply(metricPythagoras, { kind: 'metric.pythagoras', at: 'A1', a, b }, [
      orthogonal(['A1', a], ['A1', b]),
      length('A1', a),
      length('A1', b),
    ]);
  const cycle = ['A', 'B1', 'D1'] as const;
  const metrics = [length('A', 'B1'), length('B1', 'D1'), length('D1', 'A')];
  const area = apply(areaEquilateral, { kind: 'area.equilateral', triangle: cycle }, metrics);
  const nc = apply(R.sectionNoncollinearArea, { kind: 'section.noncollinear-area', triangle: cycle }, area);
  const memberships = apply(R.sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'alpha' });
  apply(
    R.sectionBoundary,
    {
      kind: 'section.boundary',
      plane: 'alpha',
      cycle,
      placements: [
        { point: 'A', edge: ['A', 'B'] },
        { point: 'B1', edge: ['B', 'B1'] },
        { point: 'D1', edge: ['D', 'D1'] },
      ],
      faces: [
        ['A', 'B', 'B1', 'A1'],
        ['A1', 'B1', 'C1', 'D1'],
        ['D', 'A', 'A1', 'D1'],
      ],
    },
    [...memberships, ...nc],
  );
  const graph = candidate(apps),
    answer = replay(snapshot, graph.candidate, graph.store, [...rules.values()], {}, FIGURE_AUTHORITY, { context });
  if (!answer.ok) throw Error(answer.error);
  return { snapshot, proof: answer.proof };
}
