import { sectionKindLabel } from '../claim/schoolProofNames';
import { describe, expect, it } from 'vitest';
import type { NamingContext } from '../claim/types';
import { parseExact as n } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { planeReference } from '../claim/planes';
import { sectionScaleCompose } from '../rules/sectionRatios';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sectionParallelogram } from '../rules/sectionShapes';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { checkSemanticExplanation, proposeSemanticExplanation } from '../claim/semanticExplanation';
import { renderSemanticExplanationNode } from '../claim/semanticExplanationRender';
import { mathematicalNoteParts } from '../claim/semanticPublication';
import { physicalRows } from '../claim/stepRows';
import { afterEach } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { approximateWidth } from '../helpers';
import type { Application, Claim, EvidenceRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { sourceAdmit } from '../rules/pilotSources';
import { areaEquilateral } from '../rules/triangleArea';
import { metricPythagoras } from '../rules/pilotMetric';
import { sectionBoundary, sectionNoncollinearArea, sectionPlaneDefinition } from '../rules/sectionIncidence';
import { sectionDiagonalMidpoints, sectionEqualLength, sectionShape, sectionKindGoal } from '../rules/sectionShapes';

function nativeParallelogramProof(unitScale = false) {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
  const binding = { kind: 'definition.box' as const, source: 'figure' as const };
  const definition = application(snapshot, binding, [], definitionBox.check(snapshot, binding, [])!.outputs);
  const slot = definition.outputs.findIndex(
    (claim) => factKey(claim) === factKey({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D1', 'C1'] }),
  );
  const apps = [definition],
    rules = [definitionBox, sectionParallelogram];
  let parent = ref(definition, slot);
  if (unitScale) {
    const first = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] } as const;
    const second = { kind: 'equal-directed-segments', first: ['D', 'C'], second: ['D1', 'C1'] } as const;
    const refs = [first, second].map((claim) =>
      ref(
        definition,
        definition.outputs.findIndex((output) => factKey(output) === factKey(claim)),
      ),
    );
    const compose = { kind: 'section.scale-compose', first: ['A', 'B'], via: ['D', 'C'], second: ['D1', 'C1'] } as const;
    const app = application(
      snapshot,
      compose,
      refs,
      sectionScaleCompose.check(
        snapshot,
        compose,
        refs.map((r) => definition.outputs[r.output]),
      )!.outputs,
    );
    apps.push(app);
    rules.push(sectionScaleCompose);
    parent = ref(app);
  }
  const shape = { kind: 'section.parallelogram' as const, cycle: ['A', 'B', 'C1', 'D1'] as const };
  const claim = apps.find((app) => app.id === parent.app)!.outputs[parent.output];
  const root = application(snapshot, shape, [parent], sectionParallelogram.check(snapshot, shape, [claim])!.outputs);
  const submitted = candidate([...apps, root]);
  submitted.candidate = {
    ...submitted.candidate,
    root: ref(
      root,
      root.outputs.findIndex((claim) => claim.kind === 'shape'),
    ),
  };
  const replayed = replay(snapshot, submitted.candidate, submitted.store, rules, {}, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
  });
  if (!replayed.ok) throw new Error(replayed.error);
  return { snapshot, proof: replayed.proof, root: replayed.proof.applications.find((app) => app.id === root.id)! };
}

/** Only the authoritative native/given closure and registered theorem implementations enter replay. */
function nativeEquilateralProof(edge = '4') {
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
  const nc = apply(sectionNoncollinearArea, { kind: 'section.noncollinear-area', triangle: cycle }, area);
  const memberships = apply(sectionPlaneDefinition, { kind: 'section.plane-definition', plane: 'alpha' });
  const boundary = apply(
    sectionBoundary,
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
  const equal1 = apply(sectionEqualLength, { kind: 'section.equal-length', first: ['A', 'B1'], second: ['B1', 'D1'] }, metrics.slice(0, 2));
  const equal2 = apply(sectionEqualLength, { kind: 'section.equal-length', first: ['B1', 'D1'], second: ['D1', 'A'] }, metrics.slice(1));
  const property = apply(sectionShape, { kind: 'section.shape', cycle, property: 'equilateral-triangle' }, [
    boundary[1],
    ...equal1,
    ...equal2,
  ]);
  apply(sectionKindGoal, { kind: 'section.kind-goal', plane: 'alpha', cycle, value: 'equilateral-triangle' }, [...boundary, ...property]);
  const submitted = candidate(apps),
    replayed = replay(snapshot, submitted.candidate, submitted.store, [...rules.values()], {}, FIGURE_AUTHORITY, {
      context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false },
    });
  if (!replayed.ok) throw new Error(replayed.error);
  return { snapshot, proof: replayed.proof };
}
function names(snapshot: ProofSnapshot, proof: ReturnType<typeof nativeEquilateralProof>['proof']): NamingContext {
  return {
    names: {},
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    plane: (id) => {
      const record = snapshot.planes[id];
      if (!('triple' in record)) throw new Error('Expected native test plane');
      return record.triple.map((id) => ({ id, name: id, position: proof.points[id] }));
    },
    planeRef: (id) => {
      const record = snapshot.planes[id];
      if (!('triple' in record)) throw new Error('Expected native test plane');
      return planeReference(record);
    },
    forApplication: () => {
      throw new Error('Singleton native fixture');
    },
  };
}

function semantic(snapshot: ProofSnapshot, proof: ReturnType<typeof nativeEquilateralProof>['proof']) {
  return checkSemanticExplanation(
    snapshot,
    proof,
    proposeSemanticExplanation(
      snapshot,
      proof,
      proof.applications.map((app) => ({ id: app.id, applications: [app], dependsOn: [...new Set(app.premises.map((port) => port.app))] })),
    ),
  );
}
function fragment(snapshot: ProofSnapshot, proof: ReturnType<typeof nativeEquilateralProof>['proof'], app: Application) {
  return renderSemanticExplanationNode(semantic(snapshot, proof), app.id, names(snapshot, proof), false, proof.root);
}
function words(value: ReturnType<typeof fragment>) {
  return [...value.lines, ...value.notes, ...value.justifications.map((item) => item.explanation ?? item.text)].join(' ');
}
afterEach(() => setAppLocale('ru'));

describe('checked section-shape semantic publication', () => {
  it.each([false, true])('retains every native parallelogram relation and unit-scale alternative %s', (unitScale) => {
    const { snapshot, proof, root } = nativeParallelogramProof(unitScale);
    if (unitScale)
      expect(proof.applications.find((app) => app.id === root.premises[0].app)!.outputs[root.premises[0].output].kind).toBe(
        'directed-scale',
      );
    const russian = fragment(snapshot, proof, root);
    expect(words(russian)).toMatch(/параллель/);
    expect(words(russian)).toMatch(/равн/);
    expect(new Set(russian.uses)).toEqual(new Set(['A', 'B', 'C1', 'D1']));
    expect(root.outputs.some((claim) => claim.kind === 'shape' && claim.property === 'parallelogram')).toBe(true);
    expect(root.outputs).toContainEqual({ kind: 'equal-directed-segments', first: ['A', 'D1'], second: ['B', 'C1'] });
    expect(root.outputs).toContainEqual({ kind: 'parallel-directions', first: ['A', 'D1'], second: ['B', 'C1'] });
    const premise = proof.applications.find((app) => app.id === root.premises[0].app)!.outputs[root.premises[0].output];
    expect(premise).toMatchObject({ first: ['A', 'B'], second: ['D1', 'C1'] });
    expect(russian.obligations).toEqual([]);
    expect(mathematicalNoteParts(russian)?.join(' ').length).toBeLessThanOrEqual(340);
    setAppLocale('en');
    const english = fragment(snapshot, proof, root);
    expect(words(english)).not.toMatch(/[А-Яа-яЁё]/);
    expect(russian.lines).toContain('ABC_{1}D_{1}\\text{ — параллелограмм}');
    expect(english.lines).toContain('ABC_{1}D_{1}\\text{ — parallelogram}');
    expect(english.lines).toEqual(
      russian.lines.map((line) => (line === 'ABC_{1}D_{1}\\text{ — параллелограмм}' ? 'ABC_{1}D_{1}\\text{ — parallelogram}' : line)),
    );
    const checked = semantic(snapshot, proof);
    expect(() => renderSemanticExplanationNode({ ...checked }, root.id, names(snapshot, proof))).toThrow(/not been independently checked/);
    expect(() =>
      proposeSemanticExplanation(snapshot, proof, [{ id: root.id, applications: [{ ...root, id: 'foreign' }], dependsOn: [] }]),
    ).toThrow(/foreign block application/);
  });

  it('renders equality, shape and exact kind from a publicly replayed native section in both languages', () => {
    const { snapshot, proof } = nativeEquilateralProof();
    const owned = proof.applications.filter((app) => ['section.equal-length', 'section.shape', 'section.kind-goal'].includes(app.rule));
    expect(owned.map((app) => app.rule)).toEqual(['section.equal-length', 'section.equal-length', 'section.shape', 'section.kind-goal']);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const app of owned) {
        const text = fragment(snapshot, proof, app);
        expect(text.obligations).toEqual([]);
        expect(mathematicalNoteParts(text)?.join(' ').length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(words(text)).not.toMatch(/[А-Яа-яЁё]/);
        expect(new Set(text.uses)).toEqual(new Set(['A', 'B1', 'D1']));
        text.lines.forEach((line) => {
          expect(approximateWidth(line)).toBeLessThanOrEqual(40);
          expect(line).not.toMatch(/\\dfrac\{[^}]*\\dfrac/);
        });
      }
    }
    expect(proof.applications.at(-1)!.outputs[0]).toMatchObject({ kind: 'section-kind', value: 'equilateral-triangle' });
  });

  it('renders diagonal bisection without reintroducing the authored given midpoint', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
    const snapshot = createFigureSnapshot(scene, ['O'], {}, {})!;
    const binding = { kind: 'definition.box', source: 'figure' } as const;
    const definition = application(snapshot, binding, [], definitionBox.check(snapshot, binding, [])!.outputs);
    const slot = definition.outputs.findIndex(
      (claim) => factKey(claim) === factKey({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D1', 'C1'] }),
    );
    const paraBinding = { kind: 'section.parallelogram', cycle: ['A', 'B', 'C1', 'D1'] } as const;
    const para = application(
      snapshot,
      paraBinding,
      [ref(definition, slot)],
      sectionParallelogram.check(snapshot, paraBinding, [definition.outputs[slot]])!.outputs,
    );
    const entry = Object.entries(snapshot.sources).find(([, source]) => source.claim.kind === 'division' && source.claim.point === 'O')!;
    const given = application(snapshot, { kind: 'source.admit', source: entry[0] }, [], [entry[1].claim]);
    const b = { kind: 'section.diagonal-midpoints', cycle: paraBinding.cycle, point: 'O' } as const;
    const root = application(
      snapshot,
      b,
      [ref(para, 1), ref(given)],
      sectionDiagonalMidpoints.check(snapshot, b, [para.outputs[1], given.outputs[0]])!.outputs,
    );
    const submitted = candidate([definition, para, given, root]);
    const replayed = replay(
      snapshot,
      submitted.candidate,
      submitted.store,
      [definitionBox, sectionParallelogram, sourceAdmit, sectionDiagonalMidpoints],
      {},
      FIGURE_AUTHORITY,
      { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } },
    );
    if (!replayed.ok) throw Error(replayed.error);
    const russian = fragment(snapshot, replayed.proof, root);
    expect(given.outputs[0]).toMatchObject({ kind: 'division', point: 'O', a: 'A', b: 'C1', t: n('1/2') });
    expect(root.outputs.some((claim) => claim.kind === 'division' && claim.point === 'O' && claim.a === 'B' && claim.b === 'D1')).toBe(
      true,
    );
    expect(russian.lines.join(' ')).toContain('\\dfrac{1}{2}');
    expect(words(russian)).toMatch(/пополам/);
    expect(new Set(russian.uses)).toEqual(new Set(['A', 'B', 'C1', 'D1', 'O']));
    expect(root.introduces).toEqual([]);
    expect(russian.introductions).toEqual([]);
    setAppLocale('en');
    const english = fragment(snapshot, replayed.proof, root);
    expect(words(english)).not.toMatch(/[А-Яа-яЁё]/);
    expect(english.lines).toEqual(russian.lines);
    expect(mathematicalNoteParts(english)?.join(' ').length).toBeLessThanOrEqual(340);
  });

  it('keeps every radical term of a proved length equality within physical-row bounds', () => {
    const { snapshot, proof } = nativeEquilateralProof('1+sqrt(2)+sqrt(3)');
    const app = proof.applications.find((app) => app.rule === 'section.equal-length')!;
    const texts = proof.applications
      .filter((entry) => entry.rule === 'metric.pythagoras' || entry.id === app.id)
      .map((entry) => fragment(snapshot, proof, entry));
    const text = fragment(snapshot, proof, app),
      formulas = texts.flatMap((entry) => entry.lines).join('');
    for (const radical of ['2', '3', '6']) expect(formulas).toContain(`\\sqrt{${radical}}`);
    texts.forEach((entry) => expect(physicalRows(entry.lines)).toBeLessThanOrEqual(9));
    expect(formulas).not.toMatch(/\\dfrac\{[^}]*\\dfrac/);
    expect(text.obligations).toEqual([]);
  });

  it('names the proved nonregular corner count and retains unequal sides in both languages', () => {
    const scene = templateScene('box', { a: '6', b: '8', c: '10' });
    const cycle = ['K', 'L', 'M', 'P', 'Q', 'R'];
    const edges = [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'C1'],
      ['C1', 'D1'],
      ['D1', 'A1'],
      ['A1', 'A'],
    ];
    edges.forEach(([a, b], i) => scene.points.push({ id: cycle[i], name: cycle[i], role: 'aux', def: { kind: 'midpoint', a, b } }));
    const snapshot = createFigureSnapshot(scene, cycle, { cut: { triple: ['K', 'L', 'M'] } }, {})!;
    const f = fragmentFixture(
      snapshot,
      [
        { kind: 'section-boundary', plane: 'cut', cycle },
        { kind: 'convex-polygon', cycle },
        { kind: 'length-sq', segment: ['K', 'L'], value: n('25') },
        { kind: 'length-sq', segment: ['L', 'M'], value: n('41') },
      ],
      { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'polygon' },
      sectionKindGoal,
    );
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const text = fragment(f.snapshot, f.proof, f.root);
      expect(words(text)).toContain(sectionKindLabel('polygon', 6));
      expect(words(text)).toContain('≠');
      expect(mathematicalNoteParts(text)?.join(' ').length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(words(text)).not.toMatch(/[А-Яа-яЁё]/);
    }
  });

  it.each([6, 8, 12])('states the regular %i-gon definition from its retained original premise', (count) => {
    const snapshot = createFigureSnapshot(
      templateScene('prism', { n: String(count), a: '2', h: '3' }),
      [],
      { cut: { triple: ['A', 'B', 'C'] } },
      {},
    )!;
    if (snapshot.figure?.kind !== 'regular-prism') throw Error('Expected regular prism fixture');
    const cycle = snapshot.figure.bottom;
    const f = fragmentFixture(
      snapshot,
      [
        { kind: 'section-boundary', plane: 'cut', cycle },
        { kind: 'convex-polygon', cycle },
        { kind: 'regular-polygon', cycle },
      ],
      { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'regular-polygon' },
      sectionKindGoal,
    );
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const text = fragment(f.snapshot, f.proof, f.root);
      expect(words(text)).toContain(sectionKindLabel('regular-polygon', count));
      expect(words(text)).toMatch(locale === 'ru' ? /равн/ : /equal/);
      expect(new Set(text.uses)).toEqual(new Set(cycle));
      expect(text.obligations).toEqual([]);
      expect(mathematicalNoteParts(text)?.join(' ').length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(words(text)).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});
