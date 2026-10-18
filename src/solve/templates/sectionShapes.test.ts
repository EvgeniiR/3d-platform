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
import { createMathTemplate } from './math';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createSectionShapesTemplate, sectionKindLabel, sectionShapesProfile } from './sectionShapes';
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
  const replayed = replay(snapshot, submitted.candidate, submitted.store, rules, {}, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
  });
  if (!replayed.ok) throw new Error(replayed.error);
  return { snapshot, proof: replayed.proof, root: replayed.proof.applications.find((app) => app.id === root.id)! };
}

describe('checked section-shape fragments', () => {
  it.each([false, true])('renders the native diagonal-carrier lemma with retained unit-scale alternative %s', (unitScale) => {
    const { snapshot, proof, root } = nativeParallelogramProof(unitScale);
    if (unitScale)
      expect(proof.applications.find((app) => app.id === root.premises[0].app)!.outputs[root.premises[0].output].kind).toBe(
        'directed-scale',
      );
    const naming: NamingContext = {
      names: {},
      point: (id) => ({ id, name: id, position: proof.points[id] }),
      plane: () => {
        throw new Error('No planes in this fragment');
      },
      planeRef: () => {
        throw new Error('No planes in this fragment');
      },
      forApplication: () => {
        throw new Error('Singleton fixture');
      },
    };
    const block = { id: 'shape', applications: [root], dependsOn: [] };
    const render = createSectionShapesTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
    const fragment = render(root, { block, naming })!;
    expect(fragment.lines).toEqual(['AB\\parallel D_{1}C_{1},\\quad AB=D_{1}C_{1}', 'AD_{1}\\parallel BC_{1},\\quad AD_{1}=BC_{1}']);
    expect(fragment.lines.length).toBe(sectionShapesProfile(root, new Map()));
    expect(new Set(fragment.uses)).toEqual(new Set(['A', 'B', 'C1', 'D1']));
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
    expect(fragment.segments).toHaveLength(4);
    setAppLocale('en');
    const english = render(root, { block, naming })!;
    expect(english.title).not.toBe(fragment.title);
    expect(english.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    expect(english.notes.join(' ').length).toBeLessThanOrEqual(340);
    expect(english.lines).toEqual(fragment.lines);
    expect(() => render({ ...root }, { block, naming })).toThrow('outside its checked proof');
    const unowned = proof.applications[0];
    expect(sectionShapesProfile(unowned, new Map())).toBeNull();
    expect(render(unowned, { block, naming })).toBeNull();
  });
});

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
afterEach(() => setAppLocale('ru'));
describe('native section classification fragments', () => {
  it('renders equality, shape and exact kind applications from a publicly replayed native section', () => {
    const { snapshot, proof } = nativeEquilateralProof(),
      math = createMathTemplate(snapshot, proof),
      render = createSectionShapesTemplate(snapshot, proof, math),
      naming = names(snapshot, proof);
    const owned = proof.applications.filter((app) => sectionShapesProfile(app, new Map()) !== null);
    expect(owned.map((app) => app.rule)).toEqual(['section.equal-length', 'section.equal-length', 'section.shape', 'section.kind-goal']);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const app of owned) {
        const block = { id: app.id, applications: [app], dependsOn: [] };
        const fragment = render(app, { block, naming })!;
        expect(fragment.lines.length).toBeLessThanOrEqual(sectionShapesProfile(app, new Map())!);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(fragment.title + ' ' + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        expect(new Set(fragment.uses)).toEqual(new Set(['A', 'B1', 'D1']));
        expect(fragment.segments.length).toBeGreaterThan(0);
        fragment.lines.forEach((line) => {
          expect(approximateWidth(line)).toBeLessThanOrEqual(40);
          expect(line).not.toMatch(/\\dfrac\{[^}]*\\dfrac/);
        });
      }
    }
    const root = proof.applications.at(-1)!;
    expect(root.outputs[0]).toMatchObject({ kind: 'section-kind', value: 'equilateral-triangle' });
  });
  it('renders diagonal bisection without reintroducing the authored given midpoint', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
    const snapshot = createFigureSnapshot(scene, ['O'], {}, {})!;
    const definitionBinding = { kind: 'definition.box', source: 'figure' } as const;
    const definition = application(snapshot, definitionBinding, [], definitionBox.check(snapshot, definitionBinding, [])!.outputs);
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
    const submitted = candidate([definition, para, given, root]),
      replayed = replay(
        snapshot,
        submitted.candidate,
        submitted.store,
        [definitionBox, sectionParallelogram, sourceAdmit, sectionDiagonalMidpoints],
        {},
        FIGURE_AUTHORITY,
        { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } },
      );
    if (!replayed.ok) throw new Error(replayed.error);
    const proof = replayed.proof,
      owned = proof.applications.find((app) => app.id === root.id)!;
    const fragment = createSectionShapesTemplate(
      snapshot,
      proof,
      createMathTemplate(snapshot, proof),
    )(owned, { block: { id: owned.id, applications: [owned], dependsOn: [] }, naming: names(snapshot, proof) })!;
    expect(fragment.lines).toEqual(['AO=OC_{1}', 'BO=OD_{1}']);
    expect(new Set(fragment.uses)).toEqual(new Set(['A', 'B', 'C1', 'D1', 'O']));
    expect(owned.introduces).toEqual([]);
    setAppLocale('en');
    const english = createSectionShapesTemplate(
      snapshot,
      proof,
      createMathTemplate(snapshot, proof),
    )(owned, { block: { id: owned.id, applications: [owned], dependsOn: [] }, naming: names(snapshot, proof) })!;
    expect(english.title).not.toBe(fragment.title);
    expect(english.title + ' ' + english.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    expect(english.notes.join(' ').length).toBeLessThanOrEqual(340);
    expect(english.lines).toEqual(fragment.lines);
  });
});

describe('section formula sum budget', () => {
  it('keeps every radical term while splitting a proved length equality into bounded physical rows', () => {
    const { snapshot, proof } = nativeEquilateralProof('1+sqrt(2)+sqrt(3)');
    const app = proof.applications.find((app) => app.rule === 'section.equal-length')!;
    const fragment = createSectionShapesTemplate(
      snapshot,
      proof,
      createMathTemplate(snapshot, proof),
    )(app, { block: { id: app.id, applications: [app], dependsOn: [] }, naming: names(snapshot, proof) })!;
    const formulas = fragment.lines.join('');
    expect(formulas).toContain('\\begin{aligned}');
    expect(formulas).toContain('\\sqrt{2}');
    expect(formulas).toContain('\\sqrt{3}');
    expect(formulas).toContain('\\sqrt{6}');
    const rows = fragment.lines.flatMap((line) => line.replace(/\\begin\{aligned\}|\\end\{aligned\}/g, '').split('\\\\'));
    expect(rows.length).toBeLessThanOrEqual(9);
    rows.forEach((row) => expect((row.replace(/^[&+]+/, '').match(/[+-]/g) ?? []).length).toBeLessThanOrEqual(1));
    expect(formulas).not.toMatch(/\\dfrac\{[^}]*\\dfrac/);
  });
});

describe('strict nonregular polygon presentation', () => {
  it('names the proved corner count and states unequal sides in both languages', () => {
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
      const render = createSectionShapesTemplate(f.snapshot, f.proof, f.math),
        text = render(f.root, f.context)!;
      expect(text.notes.join(' ')).toContain(sectionKindLabel('polygon', 6));
      expect(text.lines.join(' ')).toContain('\\ne');
      expect(text.notes.join(' ').length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(`${text.title} ${text.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});

describe('native regular section presentation', () => {
  it.each([6, 8, 12])('states the regular %i-gon definition when regularity is a retained premise', (count) => {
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
      const fragment = createSectionShapesTemplate(f.snapshot, f.proof, f.math)(f.root, f.context)!;
      expect(fragment.lines).toEqual([`s_i=s_1,\\quad 2\\le i\\le ${count}`, `\\alpha_i=\\alpha_1,\\quad 2\\le i\\le ${count}`]);
      expect(sectionShapesProfile(f.root, new Map(), f.proof)).toBe(fragment.lines.length);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      expect(new Set(fragment.uses)).toEqual(new Set(cycle));
      if (locale === 'en') expect(fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});
