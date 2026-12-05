import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import { sectionScaleCompose } from './sectionRatios';
import { definitionBox } from './definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sectionParallelogram } from './sectionShapes';
import { parseExact as n } from '../../math/parse';
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Application, EvidenceRef, ProofSnapshot, RuleSpec, Cycle, SectionShapeProperty } from '../claim/types';
import { sourceAdmit } from './pilotSources';
import { sectionNativeFace } from './sectionIncidence';
import { sectionDiagonalMidpoints, sectionEqualLength, sectionShape, sectionKindGoal } from './sectionShapes';

const binding: RuleBinding = { kind: 'section.parallelogram', cycle: ['A', 'B', 'C1', 'D1'] };
const equality: Claim = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D1', 'C1'] };

/** Native givens and a registered definition rule; no injected section source authority. */
function nativeParallelogramProof(unitScale = false) {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
  const definition = application(
    snapshot,
    { kind: 'definition.box', source: 'figure' },
    [],
    definitionBox.check(snapshot, { kind: 'definition.box', source: 'figure' }, [])!.outputs,
  );
  const slot = definition.outputs.findIndex((claim) => factKey(claim) === factKey(equality));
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
  const claim = apps.find((app) => app.id === parent.app)!.outputs[parent.output];
  const outputs = sectionParallelogram.check(snapshot, binding, [claim])!.outputs;
  const root = application(snapshot, binding, [parent], outputs);
  const submitted = candidate([...apps, root]);
  const replayed = replay(snapshot, submitted.candidate, submitted.store, rules, {}, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
  });
  if (!replayed.ok) throw new Error(replayed.error);
  return { snapshot, submitted, rules, proof: replayed.proof, root: replayed.proof.applications.find((app) => app.id === root.id)! };
}

describe('checked section parallelogram theorem', () => {
  it('decodes a negative unit scale when one directed carrier is reversed', () => {
    const { snapshot } = nativeParallelogramProof();
    const claim: Claim = { kind: 'directed-scale', first: ['A', 'B'], second: ['C1', 'D1'], scale: n('-1') };
    expect(holds(snapshot, claim)).toBe(true);
    const checked = sectionParallelogram.check(snapshot, binding, [claim]);
    expect(checked).not.toBeNull();
    checked!.outputs.forEach((output) => expect(holds(snapshot, output)).toBe(true));
    expect(sectionParallelogram.check(snapshot, binding, [])).toBeNull();
    expect(sectionParallelogram.check(snapshot, binding, [{ ...claim, scale: n('1') }])).toBeNull();
  });
  it('retains a composed positive unit scale without inventing an equality premise', () => {
    const { snapshot, proof, root, submitted, rules } = nativeParallelogramProof(true);
    const parent = proof.applications.find((app) => app.id === root.premises[0].app)!;
    expect(parent.rule).toBe('section.scale-compose');
    expect(parent.outputs[root.premises[0].output]).toEqual({
      kind: 'directed-scale',
      first: ['A', 'B'],
      second: ['D1', 'C1'],
      scale: n('1'),
    });
    expect(root.outputs.map(factKey)).not.toContain(factKey(equality));
    expect(root.outputs.map(factKey)).not.toContain(root.premises[0].fact);
    expect(proof.cost).toBe(2);
    const store = { ...submitted.store };
    delete store[parent.id];
    expect(
      replay(snapshot, submitted.candidate, store, rules, {}, FIGURE_AUTHORITY, {
        context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
      }).ok,
    ).toBe(false);
    expect(sectionParallelogram.check(snapshot, binding, [])).toBeNull();
  });
  it('accepts only positive unit scales with the correct directed carriers and nondegeneracy', () => {
    const { snapshot } = nativeParallelogramProof();
    for (const [first, second] of [
      [
        ['A', 'B'],
        ['D1', 'C1'],
      ],
      [
        ['D1', 'C1'],
        ['A', 'B'],
      ],
      [
        ['B', 'A'],
        ['C1', 'D1'],
      ],
      [
        ['C1', 'D1'],
        ['B', 'A'],
      ],
    ] as const) {
      const claim: Claim = { kind: 'directed-scale', first, second, scale: n('1') };
      expect(sectionParallelogram.check(snapshot, binding, [claim])).not.toBeNull();
      let spent = 0;
      const proposals = [
        ...sectionParallelogram.propose({ snapshot, facts: [{ claim, key: factKey(claim) }], spend: () => ++spent <= 100 }),
      ];
      expect(proposals).toHaveLength(4);
      expect(proposals.some((p) => JSON.stringify(p.binding) === JSON.stringify(binding))).toBe(true);
      expect(proposals.every((p) => p.premises[0] === factKey(claim))).toBe(true);
    }
    for (const scale of ['0', '-1', '1/2', '2']) {
      const claim: Claim = { kind: 'directed-scale', first: ['A', 'B'], second: ['D1', 'C1'], scale: n(scale) };
      expect(sectionParallelogram.check(snapshot, binding, [claim])).toBeNull();
      expect([...sectionParallelogram.propose({ snapshot, facts: [{ claim, key: factKey(claim) }], spend: () => true })]).toEqual([]);
    }
    expect(
      sectionParallelogram.check(snapshot, binding, [{ kind: 'directed-scale', first: ['A', 'B'], second: ['C1', 'D1'], scale: n('1') }]),
    ).toBeNull();
    const flat = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(3, 0, 0), D: fixed(2, 0, 0) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    expect(
      sectionParallelogram.check(flat, { kind: 'section.parallelogram', cycle: ['A', 'B', 'C', 'D'] }, [
        { kind: 'directed-scale', first: ['A', 'B'], second: ['D', 'C'], scale: n('1') },
      ]),
    ).toBeNull();
  });

  it('replays the native cube diagonal carrier without duplicating an ancestor fact', () => {
    const { snapshot, proof, root } = nativeParallelogramProof();
    expect(root.outputs.map(factKey)).not.toContain(factKey(equality));
    expect(root.outputs).toContainEqual({ kind: 'equal-directed-segments', first: ['A', 'D1'], second: ['B', 'C1'] });
    root.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
    expect(proof.cost).toBe(1);
    expect(root.introduces).toEqual([]);
  });
  it('requires directed equality and rejects collinear or reordered configurations', () => {
    const { snapshot } = nativeParallelogramProof();
    expect(sectionParallelogram.check(snapshot, binding, [])).toBeNull();
    expect(sectionParallelogram.check(snapshot, binding, [{ kind: 'equal-length', first: ['A', 'B'], second: ['D1', 'C1'] }])).toBeNull();
    expect(sectionParallelogram.check(snapshot, binding, [{ ...equality, second: ['C1', 'D1'] }])).toBeNull();
    expect(sectionParallelogram.check(snapshot, { kind: 'section.parallelogram', cycle: ['A', 'B', 'D1', 'C1'] }, [equality])).toBeNull();
    const flat = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(3, 0, 0), D: fixed(2, 0, 0) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    expect(
      sectionParallelogram.check(flat, { kind: 'section.parallelogram', cycle: ['A', 'B', 'C', 'D'] }, [
        { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] },
      ]),
    ).toBeNull();
  });
  it('consumes explicit convexity and both parallel pairs in their original order', () => {
    const { snapshot } = nativeParallelogramProof();
    const premises: Claim[] = [
      { kind: 'convex-polygon', cycle: ['A', 'B', 'C1', 'D1'] },
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['C1', 'D1'] },
      { kind: 'parallel-directions', first: ['B', 'C1'], second: ['D1', 'A'] },
    ];
    const checked = sectionParallelogram.check(snapshot, binding, premises)!;
    expect(
      sectionShape.check(snapshot, { kind: 'section.shape', cycle: ['A', 'B', 'C1', 'D1'], property: 'parallelogram' }, premises),
    ).not.toBeNull();
    expect(checked).not.toBeNull();
    expect(checked.outputs.some((claim) => claim.kind === 'convex-polygon' || claim.kind === 'parallel-directions')).toBe(false);
    for (let i = 0; i < premises.length; i++)
      expect(
        sectionParallelogram.check(
          snapshot,
          binding,
          premises.filter((_, j) => i !== j),
        ),
      ).toBeNull();
    expect(sectionParallelogram.check(snapshot, binding, [...premises].reverse())).toBeNull();
  });
  it('indexes existing directed pairs and stops immediately when enumeration is charged out', () => {
    const { snapshot } = nativeParallelogramProof();
    const facts = [{ claim: equality, key: factKey(equality) }];
    const proposals = [...sectionParallelogram.propose({ snapshot, facts, spend: () => true })];
    expect(proposals).toHaveLength(4);
    proposals.forEach((proposal) => expect(sectionParallelogram.check(snapshot, proposal.binding, [equality])).not.toBeNull());
    let used = 0;
    expect([...sectionParallelogram.propose({ snapshot, facts, spend: () => ++used <= 1 })]).toEqual([]);
    expect(used).toBe(2);
  });
});

/** Isolated theorem hypotheses are exact truth witnesses, never admitted as source facts. */
function polygon(points: readonly (readonly [number, number])[]) {
  const cycle = points.map((_, i) => String.fromCharCode(65 + i));
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(points.map(([x, y], i) => [cycle[i], fixed(x, y, 0)])),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  return { snapshot, cycle };
}
const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: n(value) });
const shape = (cycle: Cycle, property: SectionShapeProperty): Claim => ({ kind: 'shape', cycle, property });
function checkedTheorem(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  result!.outputs.forEach((claim) => expect(holds(snapshot, claim), factKey(claim)).toBe(true));
  expect(rule.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
  for (let i = 0; i < premises.length; i++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, at) => at !== i),
      ),
      `omitted ${i}`,
    ).toBeNull();
  if (premises.length > 1) expect(rule.check(snapshot, binding, [...premises].reverse())).toBeNull();
  return result!;
}

describe('section shape theorem hypotheses', () => {
  it('proves unsigned equality from positive squares or directed equality, rejecting a bare true verdict', () => {
    const { snapshot } = polygon([
      [0, 0],
      [2, 0],
      [2, 3],
      [0, 3],
    ]);
    const b: RuleBinding = { kind: 'section.equal-length', first: ['A', 'B'], second: ['C', 'D'] };
    checkedTheorem(sectionEqualLength, snapshot, b, [length('A', 'B', '4'), length('C', 'D', '4')]);
    checkedTheorem(sectionEqualLength, snapshot, b, [{ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] }]);
    expect(sectionEqualLength.check(snapshot, b, [{ kind: 'equal-length', first: ['A', 'B'], second: ['C', 'D'] }])).toBeNull();
    expect(sectionEqualLength.check(snapshot, b, [length('A', 'B', '0'), length('C', 'D', '0')])).toBeNull();
  });
  it('replays native midpoint bisection with an authored given and no repeated source output', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
    const snapshot = createFigureSnapshot(scene, ['O'], {}, {})!;
    const apps: Application[] = [];
    function apply(rule: RuleSpec, b: RuleBinding, refs: readonly EvidenceRef[] = []) {
      const premises = refs.map((r) => apps.find((app) => app.id === r.app)!.outputs[r.output]);
      const checked = rule.check(snapshot, b, premises)!;
      expect(checked).not.toBeNull();
      const app = application(snapshot, b, refs, checked.outputs, checked.introduces);
      apps.push(app);
      return app;
    }
    const definition = apply(definitionBox, { kind: 'definition.box', source: 'figure' });
    const equality = definition.outputs.findIndex(
      (claim) => factKey(claim) === factKey({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D1', 'C1'] }),
    );
    const para = apply(sectionParallelogram, binding, [ref(definition, equality)]);
    const source = Object.entries(snapshot.sources).find(([, entry]) => entry.claim.kind === 'division' && entry.claim.point === 'O')!;
    const midpoint = apply(sourceAdmit, { kind: 'source.admit', source: source[0] });
    const root = apply(sectionDiagonalMidpoints, { kind: 'section.diagonal-midpoints', cycle: ['A', 'B', 'C1', 'D1'], point: 'O' }, [
      ref(para, 1),
      ref(midpoint),
    ]);
    expect(root.outputs).toEqual([{ kind: 'division', point: 'O', a: 'B', b: 'D1', t: radFromRat(rat(1, 2)) }]);
    const submitted = candidate(apps, root);
    const replayed = replay(
      snapshot,
      submitted.candidate,
      submitted.store,
      [definitionBox, sectionParallelogram, sourceAdmit, sectionDiagonalMidpoints],
      {},
      FIGURE_AUTHORITY,
      { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } },
    );
    expect(replayed.ok).toBe(true);
    if (replayed.ok) expect(replayed.proof.cost).toBe(2);
  });
  it('bisects both diagonals from their proved common point and rejects missing incidence', () => {
    const s = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(4, 0, 0), C: fixed(4, 2, 0), D: fixed(0, 2, 0), O: fixed(2, 1, 0) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const cycle = ['A', 'B', 'C', 'D'] as const;
    const output = checkedTheorem(sectionDiagonalMidpoints, s, { kind: 'section.diagonal-midpoints', cycle, point: 'O' }, [
      shape(cycle, 'parallelogram'),
      { kind: 'on-line', point: 'O', line: ['A', 'C'] },
      { kind: 'on-line', point: 'O', line: ['B', 'D'] },
    ]);
    expect(output.outputs).toHaveLength(2);
  });
  it('requires convexity and side equality for triangles rather than a classification verdict', () => {
    const { snapshot, cycle } = polygon([
      [0, 0],
      [6, 0],
      [3, 4],
    ]);
    const b: RuleBinding = { kind: 'section.shape', cycle, property: 'isosceles-triangle' };
    checkedTheorem(sectionShape, snapshot, b, [{ kind: 'convex-polygon', cycle }, length('B', 'C', '25'), length('C', 'A', '25')]);
    expect(sectionShape.check(snapshot, b, [shape(cycle, 'isosceles-triangle')])).toBeNull();
    expect(
      sectionShape.check(snapshot, { ...b, property: 'equilateral-triangle' }, [
        { kind: 'convex-polygon', cycle },
        length('B', 'C', '25'),
        length('C', 'A', '25'),
      ]),
    ).toBeNull();
  });
  it('derives rectangle and rhombus properties from explicit parallelogram hypotheses', () => {
    const rectangle = polygon([
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 2],
    ]);
    checkedTheorem(sectionShape, rectangle.snapshot, { kind: 'section.shape', cycle: rectangle.cycle, property: 'rectangle' }, [
      { kind: 'convex-polygon', cycle: rectangle.cycle },
      shape(rectangle.cycle, 'parallelogram'),
      { kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] },
    ]);
    const rhombus = polygon([
      [0, 0],
      [5, 0],
      [8, 4],
      [3, 4],
    ]);
    checkedTheorem(sectionShape, rhombus.snapshot, { kind: 'section.shape', cycle: rhombus.cycle, property: 'rhombus' }, [
      { kind: 'convex-polygon', cycle: rhombus.cycle },
      shape(rhombus.cycle, 'parallelogram'),
      length('A', 'B', '25'),
      length('B', 'C', '25'),
    ]);
    expect(
      sectionShape.check(rectangle.snapshot, { kind: 'section.shape', cycle: rectangle.cycle, property: 'rectangle' }, [
        { kind: 'convex-polygon', cycle: rectangle.cycle },
        shape(rectangle.cycle, 'rectangle'),
      ]),
    ).toBeNull();
  });
  it('proves strict trapezoids from nonparallel legs or unequal parallel bases', () => {
    const { snapshot, cycle } = polygon([
      [0, 0],
      [6, 0],
      [4, 4],
      [1, 4],
    ]);
    const cv: Claim = { kind: 'convex-polygon', cycle },
      bases: Claim = { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] };
    checkedTheorem(sectionShape, snapshot, { kind: 'section.shape', cycle, property: 'trapezoid' }, [
      cv,
      bases,
      length('A', 'B', '36'),
      length('C', 'D', '9'),
    ]);
    checkedTheorem(sectionShape, snapshot, { kind: 'section.shape', cycle, property: 'trapezoid' }, [
      cv,
      bases,
      { kind: 'not-parallel-directions', first: ['B', 'C'], second: ['D', 'A'] },
    ]);
    expect(sectionShape.check(snapshot, { kind: 'section.shape', cycle, property: 'trapezoid' }, [cv, bases])).toBeNull();
    const rectangle = polygon([
      [0, 0],
      [6, 0],
      [6, 4],
      [0, 4],
    ]);
    expect(
      sectionShape.check(rectangle.snapshot, { kind: 'section.shape', cycle: rectangle.cycle, property: 'trapezoid' }, [
        { kind: 'convex-polygon', cycle: rectangle.cycle },
        bases,
        length('A', 'B', '36'),
        length('C', 'D', '36'),
      ]),
    ).toBeNull();
  });
  it('proves isosceles and right trapezoids only after a strict trapezoid premise', () => {
    const iso = polygon([
        [0, 0],
        [6, 0],
        [4, 4],
        [2, 4],
      ]),
      right = polygon([
        [0, 0],
        [6, 0],
        [2, 4],
        [0, 4],
      ]);
    const bases: Claim = { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] };
    checkedTheorem(sectionShape, iso.snapshot, { kind: 'section.shape', cycle: iso.cycle, property: 'isosceles-trapezoid' }, [
      { kind: 'convex-polygon', cycle: iso.cycle },
      shape(iso.cycle, 'trapezoid'),
      bases,
      length('B', 'C', '20'),
      length('D', 'A', '20'),
    ]);
    checkedTheorem(sectionShape, right.snapshot, { kind: 'section.shape', cycle: right.cycle, property: 'right-trapezoid' }, [
      { kind: 'convex-polygon', cycle: right.cycle },
      shape(right.cycle, 'trapezoid'),
      bases,
      { kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] },
    ]);
  });
  it('proves a rectangle from its shape property without excluding the square', () => {
    const snapshot = createFigureSnapshot(templateScene('box', { a: '4', b: '3', c: '5' }), [], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const cycle = ['A', 'B', 'C', 'D'];
    const b: RuleBinding = { kind: 'section.kind-goal', plane: 'base', cycle, value: 'rectangle' };
    const premises: Claim[] = [
      { kind: 'section-boundary', plane: 'base', cycle },
      { kind: 'convex-polygon', cycle },
      shape(cycle, 'rectangle'),
    ];
    checkedTheorem(sectionKindGoal, snapshot, b, premises);
    expect(sectionKindGoal.check(snapshot, b, premises.slice(0, 2))).toBeNull();
    expect(sectionKindGoal.check(snapshot, b, [...premises, length('A', 'B', '16')])).toBeNull();
    expect(sectionKindGoal.check(snapshot, { ...b, plane: 'foreign' }, premises)).toBeNull();
    expect(sectionKindGoal.check(snapshot, { ...b, cycle: ['A', 'B', 'D', 'C'] }, premises)).toBeNull();
    expect(sectionKindGoal.check(snapshot, { ...b, value: 'square' }, premises)).toBeNull();
  });
  it('proves an isosceles label from its shape property and rejects the right-triangle label on it', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } });
    const snapshot = createFigureSnapshot(scene, ['M'], { cut: { triple: ['B', 'D', 'M'] } }, {})!;
    const cycle = ['B', 'D', 'M'],
      b: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'isosceles-triangle' };
    const facts: Claim[] = [
      { kind: 'section-boundary', plane: 'cut', cycle },
      { kind: 'convex-polygon', cycle },
      shape(cycle, 'isosceles-triangle'),
    ];
    checkedTheorem(sectionKindGoal, snapshot, b, facts);
    expect(sectionKindGoal.check(snapshot, b, facts.slice(0, 2))).toBeNull();
    expect(sectionKindGoal.check(snapshot, { ...b, value: 'isosceles-right-triangle' }, facts)).toBeNull();
  });
  it('charges all shape and final-kind candidates and independently checks each proposal', () => {
    const snapshot = createFigureSnapshot(templateScene('box', { a: '4', b: '3', c: '5' }), [], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const cycle = ['A', 'B', 'C', 'D'];
    const facts: Claim[] = [
      { kind: 'section-boundary', plane: 'base', cycle },
      { kind: 'convex-polygon', cycle },
      shape(cycle, 'parallelogram'),
      shape(cycle, 'rectangle'),
      length('A', 'B', '16'),
      length('B', 'C', '9'),
      length('A', 'C', '25'),
      { kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] },
    ];
    for (const rule of [sectionShape, sectionKindGoal, sectionEqualLength, sectionDiagonalMidpoints]) {
      const indexed = facts.map((claim) => ({ claim, key: factKey(claim) }));
      let spent = 0;
      const proposals = [
        ...rule.propose({
          snapshot,
          facts: indexed,
          spend: () => {
            spent++;
            return true;
          },
        }),
      ];
      expect(spent).toBeGreaterThanOrEqual(facts.length);
      for (const proposal of proposals) {
        const checked = rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!),
        );
        // A shape proves its own label only: the rectangle is not a true exact "parallelogram" label.
        const falseLabel = proposal.binding.kind === 'section.kind-goal' && proposal.binding.value === 'parallelogram';
        if (falseLabel) expect(checked).toBeNull();
        else expect(checked).not.toBeNull();
      }
      let refused = 0;
      expect([...rule.propose({ snapshot, facts: indexed, spend: () => ++refused <= 1 })]).toEqual([]);
      expect(refused).toBe(2);
    }
  });
});

describe('native section kind theorem witnesses, pending boundary integration', () => {
  it('names a nonregular polygon only with a certified boundary and unequal proved sides', () => {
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
    edges.forEach(([a, b], at) => scene.points.push({ id: cycle[at], name: cycle[at], role: 'aux', def: { kind: 'midpoint', a, b } }));
    const snapshot = createFigureSnapshot(scene, cycle, { cut: { triple: ['K', 'L', 'M'] } }, {})!;
    const binding: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'polygon' };
    const facts: Claim[] = [
      { kind: 'section-boundary', plane: 'cut', cycle },
      { kind: 'convex-polygon', cycle },
      length('K', 'L', '25'),
      length('L', 'M', '41'),
    ];
    checkedTheorem(sectionKindGoal, snapshot, binding, facts);
    expect(sectionKindGoal.check(snapshot, binding, facts.slice(0, 2))).toBeNull();
    expect(sectionKindGoal.check(snapshot, { ...binding, value: 'regular-polygon' }, facts)).toBeNull();
    const proposals = [
      ...sectionKindGoal.propose({ snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true }),
    ];
    expect(proposals.some((proposal) => proposal.binding.kind === 'section.kind-goal' && proposal.binding.value === 'polygon')).toBe(true);
  });

  it('uses parallel boundary sides to rule out a regular odd-sided section', () => {
    const scene = templateScene('cube', { a: '6' });
    const cycle = ['C1', 'P', 'K', 'L', 'Q'];
    scene.points.push(
      { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'L', name: 'L', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } },
      { id: 'P', name: 'P', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'B1', m: '1', n: '2' } },
      { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'ratio', a: 'D', b: 'D1', m: '1', n: '2' } },
    );
    const snapshot = createFigureSnapshot(scene, cycle, { cut: { triple: ['K', 'L', 'C1'] } }, {})!;
    const binding: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'polygon' };
    const boundary: Claim[] = [
      { kind: 'section-boundary', plane: 'cut', cycle },
      { kind: 'convex-polygon', cycle },
    ];
    checkedTheorem(sectionKindGoal, snapshot, binding, [
      ...boundary,
      { kind: 'parallel-directions', first: ['P', 'C1'], second: ['L', 'Q'] },
    ]);
    expect(sectionKindGoal.check(snapshot, binding, boundary)).toBeNull();
    expect(
      sectionKindGoal.check(snapshot, binding, [...boundary, { kind: 'parallel-directions', first: ['P', 'Q'], second: ['K', 'L'] }]),
    ).toBeNull();
  });

  it('classifies the native midpoint hexagon only with every side and every short diagonal', () => {
    const scene = templateScene('cube', { a: '6' });
    const edges = [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'C1'],
      ['C1', 'D1'],
      ['D1', 'A1'],
      ['A1', 'A'],
    ] as const;
    const cycle = ['K', 'L', 'M', 'P', 'Q', 'R'];
    edges.forEach(([a, b], at) => scene.points.push({ id: cycle[at], name: cycle[at], role: 'aux', def: { kind: 'midpoint', a, b } }));
    const snapshot = createFigureSnapshot(scene, cycle, { cut: { triple: ['K', 'L', 'M'] } }, {})!;
    const binding: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'regular-polygon' };
    const facts: Claim[] = [
      { kind: 'section-boundary', plane: 'cut', cycle },
      { kind: 'convex-polygon', cycle },
      ...cycle.map((point, at) => length(point, cycle[(at + 1) % 6], '18')),
      ...cycle.map((point, at) => length(point, cycle[(at + 2) % 6], '54')),
    ];
    checkedTheorem(sectionKindGoal, snapshot, binding, facts);
    expect(sectionKindGoal.check(snapshot, binding, facts.slice(0, 8))).toBeNull();
    expect(sectionKindGoal.check(snapshot, binding, [...facts.slice(0, -1), length('R', 'L', '53')])).toBeNull();
    expect(
      sectionKindGoal.check(snapshot, { ...binding, value: 'polygon' }, [
        ...facts.slice(0, 2),
        { kind: 'parallel-directions', first: ['K', 'L'], second: ['P', 'Q'] },
      ]),
    ).toBeNull();
  });
  it('proves a native oblique parallelogram from its shape property alone', () => {
    const scene = templateScene('cube', { a: '8' }),
      cycle = ['K', 'L', 'M', 'N'];
    const vertices = ['A', 'B', 'C', 'D'],
      shares = [
        ['1', '7'],
        ['3', '5'],
        ['6', '2'],
        ['4', '4'],
      ];
    cycle.forEach((id, at) =>
      scene.points.push({
        id,
        name: id,
        role: 'aux',
        def: { kind: 'ratio', a: vertices[at], b: `${vertices[at]}1`, m: shares[at][0], n: shares[at][1] },
      }),
    );
    const snapshot = createFigureSnapshot(scene, cycle, { cut: { triple: ['K', 'L', 'M'] } }, {})!;
    const binding: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'parallelogram' };
    const facts: Claim[] = [
      { kind: 'section-boundary', plane: 'cut', cycle },
      { kind: 'convex-polygon', cycle },
      shape(cycle, 'parallelogram'),
    ];
    checkedTheorem(sectionKindGoal, snapshot, binding, facts);
    expect(sectionKindGoal.check(snapshot, binding, facts.slice(0, 2))).toBeNull();
  });
  it('proves the native reached-vertex rhombus from its shape property alone', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push(
      { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'D1', b: 'C1' } },
    );
    const cycle = ['A1', 'P', 'C', 'M'],
      snapshot = createFigureSnapshot(scene, ['P', 'M'], { cut: { triple: ['A1', 'P', 'C'] } }, {})!;
    const binding: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'rhombus' };
    const facts: Claim[] = [{ kind: 'section-boundary', plane: 'cut', cycle }, { kind: 'convex-polygon', cycle }, shape(cycle, 'rhombus')];
    checkedTheorem(sectionKindGoal, snapshot, binding, facts);
    expect(sectionKindGoal.check(snapshot, binding, facts.slice(0, 2))).toBeNull();
  });
  it('proves the general trapezoid on the native KLM cut from its shape property', () => {
    const scene = templateScene('cube', { a: '6' });
    for (const [id, a, b, m, n] of [
      ['K', 'A1', 'D1', '2', '1'],
      ['L', 'D1', 'C1', '2', '1'],
      ['M', 'C', 'D', '1', '1'],
      ['P', 'A', 'D', '3', '1'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a, b, m, n } });
    const cycle = ['K', 'L', 'M', 'P'],
      snapshot = createFigureSnapshot(scene, cycle, { cut: { triple: ['K', 'L', 'M'] } }, {})!;
    const binding: RuleBinding = { kind: 'section.kind-goal', plane: 'cut', cycle, value: 'trapezoid' };
    const facts: Claim[] = [
      { kind: 'section-boundary', plane: 'cut', cycle },
      { kind: 'convex-polygon', cycle },
      shape(cycle, 'trapezoid'),
    ];
    checkedTheorem(sectionKindGoal, snapshot, binding, facts);
    expect(sectionKindGoal.check(snapshot, binding, facts.slice(0, 2))).toBeNull();
  });
  it('distinguishes square and equilateral cases using affirmative properties', () => {
    const snapshot = createFigureSnapshot(
      templateScene('cube', { a: '4' }),
      [],
      { base: { triple: ['A', 'B', 'C'] }, cut: { triple: ['A', 'B1', 'D1'] } },
      {},
    )!;
    const square = ['A', 'B', 'C', 'D'];
    checkedTheorem(sectionKindGoal, snapshot, { kind: 'section.kind-goal', plane: 'base', cycle: square, value: 'square' }, [
      { kind: 'section-boundary', plane: 'base', cycle: square },
      { kind: 'convex-polygon', cycle: square },
      { kind: 'square', cycle: ['A', 'B', 'C', 'D'] },
    ]);
    const triangle = ['A', 'B1', 'D1'];
    checkedTheorem(sectionKindGoal, snapshot, { kind: 'section.kind-goal', plane: 'cut', cycle: triangle, value: 'equilateral-triangle' }, [
      { kind: 'section-boundary', plane: 'cut', cycle: triangle },
      { kind: 'convex-polygon', cycle: triangle },
      shape(triangle, 'equilateral-triangle'),
    ]);
  });
});

describe('native base shape replay', () => {
  it('replays two parallel pairs to parallelogram to rectangle without native cooutput collisions', () => {
    const snapshot = createFigureSnapshot(templateScene('box', { a: '4', b: '3', c: '5' }), [], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const cycle = ['A', 'B', 'C', 'D'] as const,
      apps: Application[] = [],
      refs = new Map<string, EvidenceRef>();
    function add(rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[] = []) {
      const checked = rule.check(snapshot, binding, premises)!;
      expect(checked).not.toBeNull();
      const app = application(
        snapshot,
        binding,
        premises.map((claim) => refs.get(factKey(claim))!),
        checked.outputs,
      );
      apps.push(app);
      checked.outputs.forEach((claim, i) => refs.set(factKey(claim), ref(app, i)));
      return app;
    }
    const box = add(definitionBox, { kind: 'definition.box', source: 'figure' });
    const equality = box.outputs.find(
      (claim) => factKey(claim) === factKey({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] }),
    )!;
    const failed = application(
      snapshot,
      { kind: 'section.parallelogram', cycle },
      [ref(box, box.outputs.indexOf(equality))],
      sectionParallelogram.check(snapshot, { kind: 'section.parallelogram', cycle }, [equality])!.outputs,
    );
    const bad = candidate([box, failed]);
    expect(
      replay(snapshot, bad.candidate, bad.store, [definitionBox, sectionParallelogram], {}, FIGURE_AUTHORITY, {
        context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
      }),
    ).toMatchObject({ ok: true });
    const face = add(sectionNativeFace, { kind: 'section.native-face', plane: 'base', cycle });
    const parallel = (first: readonly [string, string], second: readonly [string, string]) =>
      box.outputs.find((claim) => factKey(claim) === factKey({ kind: 'parallel-directions', first, second }))!;
    const para = add(sectionShape, { kind: 'section.shape', cycle, property: 'parallelogram' }, [
      face.outputs[0],
      parallel(['A', 'B'], ['C', 'D']),
      parallel(['B', 'C'], ['D', 'A']),
    ]);
    expect(para.outputs).toEqual([shape(cycle, 'parallelogram')]);
    const right = box.outputs.find(
      (claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] }),
    )!;
    const rectangle = add(sectionShape, { kind: 'section.shape', cycle, property: 'rectangle' }, [face.outputs[0], para.outputs[0], right]);
    const good = candidate(apps, rectangle);
    const replayed = replay(snapshot, good.candidate, good.store, [definitionBox, sectionNativeFace, sectionShape], {}, FIGURE_AUTHORITY, {
      context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
    });
    expect(replayed.ok).toBe(true);
    if (replayed.ok) expect(replayed.proof.cost).toBe(3);
    expect(rectangle.outputs).toEqual([shape(cycle, 'rectangle')]);
  });
});
