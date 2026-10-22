import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radMul, radSquare, radSub } from '../../math/rad';
import { v3, vScale } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { definitionBox } from './definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { incidenceConvexTriangle, incidenceNoncollinearPlane } from './incidenceSeparation';
import { incidenceAffine, incidenceDefinition } from './pilotIncidence';
import { sourceAdmit } from './pilotSources';
import { positionDivisionOutside, positionNativeOutside } from './positions';
import { sectionNativeFace } from './sectionIncidence';
import { areaTrianglePolygon } from './solidMeasures';
import { areaEquilateral } from './triangleArea';
import { sectionAreaHomothety, sectionAreaParallelBases } from './sectionAreaRelations';

/** Closed typed-hypothesis realizations do not admit metrics as public sources. */
function homothetyFixture(share = '1/3', reverse = false) {
  const t = q(share),
    points = { O: fixed(0, 0, 3), A: fixed(0, 0, 0), B: fixed(6, 0, 0), C: fixed(0, 6, 0) };
  const first = ['P', 'Q', 'R'],
    second = ['A', 'B', 'C'];
  const images = Object.fromEntries(
    second.map((id, i) => {
      const p = points[id as 'A' | 'B' | 'C'];
      if (p.definition.kind !== 'fixed') throw Error('Fixed fixture required');
      return [
        first[i],
        {
          origin: 'given' as const,
          definition: {
            kind: 'fixed' as const,
            position: v3(radMul(t, p.definition.position.x), radMul(t, p.definition.position.y), radMul(q('3'), radSub(RAD_ONE, t))),
          },
        },
      ];
    }),
  );
  const snapshot = freezeSnapshot({ points: { ...points, ...images }, planes: {}, sources: {}, reservedNames: [] });
  const binding = { kind: 'section.area-homothety', apex: 'O', first, second } as const;
  const inputs: Claim[] = [
    { kind: 'convex-polygon', cycle: ['R', 'P', 'Q'] },
    { kind: 'convex-polygon', cycle: ['B', 'A', 'C'] },
    { kind: 'polygon-area-sq', cycle: second, value: q('324') },
    ...first.map((point, i): Claim => ({
      kind: 'division',
      point,
      a: reverse && i % 2 === 0 ? second[i] : 'O',
      b: reverse && i % 2 === 0 ? 'O' : second[i],
      t: reverse && i % 2 === 0 ? radSub(RAD_ONE, t) : t,
    })),
  ];
  return { snapshot, binding, inputs, value: radMul(radSquare(radSquare(t)), q('324')) };
}
function parallelFixture(shift = 1, top = 2, rotated = false) {
  const source = { A: fixed(0, 0, 0), B: fixed(4, 0, 0), C: fixed(shift + top, 3, 0), D: fixed(shift, 3, 0), H: fixed(shift, 0, 0) };
  const points = Object.fromEntries(
    Object.entries(source).map(([id, record]) => {
      if (!rotated || record.definition.kind !== 'fixed') return [id, record];
      const v = record.definition.position;
      return [id, { ...record, definition: { kind: 'fixed' as const, position: vScale(v3(v.z, v.x, v.y), q('sqrt(2)')) } }];
    }),
  );
  const snapshot = freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
  const binding = {
    kind: 'section.area-parallel-bases',
    cycle: ['A', 'B', 'C', 'D'],
    bases: [
      ['B', 'A'],
      ['D', 'C'],
    ],
    vertex: 'D',
    foot: 'H',
  } as const;
  const k = rotated ? 2 : 1;
  const inputs: Claim[] = [
    { kind: 'convex-polygon', cycle: ['D', 'C', 'B', 'A'] },
    { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
    { kind: 'on-line', point: 'H', line: ['A', 'B'] },
    { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['H', 'D'] },
    { kind: 'length-sq', segment: ['A', 'B'], value: q(String(16 * k)) },
    { kind: 'length-sq', segment: ['C', 'D'], value: q(String(top * top * k)) },
    { kind: 'length-sq', segment: ['H', 'D'], value: q(String(9 * k)) },
  ];
  return { snapshot, binding, inputs, value: q(String((9 * (4 + top) ** 2 * k * k) / 4)) };
}
function check(f: ReturnType<typeof homothetyFixture> | ReturnType<typeof parallelFixture>, rule: RuleSpec) {
  f.inputs.forEach((claim) => expect(holds(f.snapshot, claim), factKey(claim)).toBe(true));
  const result = rule.check(f.snapshot, f.binding, f.inputs);
  expect(result).toEqual({
    outputs: [
      { kind: 'polygon-area-sq', cycle: f.binding.kind === 'section.area-homothety' ? f.binding.first : f.binding.cycle, value: f.value },
    ],
    introduces: [],
  });
  expect(applicationCost(rule, result!, { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false })).toBe(1);
  for (let i = 0; i < f.inputs.length; i++)
    expect(
      rule.check(
        f.snapshot,
        f.binding,
        f.inputs.filter((_, j) => j !== i),
      ),
    ).toBeNull();
  expect(rule.check(f.snapshot, f.binding, [f.inputs[1], f.inputs[0], ...f.inputs.slice(2)])).toBeNull();
  expect(rule.check(f.snapshot, f.binding, [...f.inputs, f.inputs[0]])).toBeNull();
}

/** Every producer here is an actual registered rule over the native source authority. */
function nativeGraph(snapshot: ProofSnapshot) {
  const apps: Application[] = [],
    rules = new Set<RuleSpec>(),
    references = new Map<string, EvidenceRef>();
  const add = (rule: RuleSpec, binding: RuleBinding, inputs: readonly Claim[] = []) => {
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw Error(`Native theorem failed: ${binding.kind}`);
    const app = application(
      snapshot,
      binding,
      inputs.map((claim) => {
        const evidence = references.get(factKey(claim));
        if (!evidence) throw Error(`Missing native producer: ${claim.kind}`);
        return evidence;
      }),
      checked.outputs,
      checked.introduces,
    );
    apps.push(app);
    rules.add(rule);
    app.outputs.forEach((claim, i) => {
      if (!references.has(factKey(claim))) references.set(factKey(claim), ref(app, i));
    });
    return app;
  };
  const source = (predicate: (claim: Claim) => boolean) => {
    const entry = Object.entries(snapshot.sources).find(([, source]) => predicate(source.claim));
    if (!entry) throw Error('Missing native source');
    return add(sourceAdmit, { kind: 'source.admit', source: entry[0] }).outputs[0];
  };
  return {
    add,
    source,
    finish(root: Application) {
      const graph = candidate(apps, root);
      const answer = replay(snapshot, graph.candidate, graph.store, [...rules], {}, FIGURE_AUTHORITY, {
        context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false },
      });
      if (!answer.ok) throw Error(answer.error);
      return answer.proof;
    },
  };
}
describe('area relations with complete retained hypotheses', () => {
  it.each(['1/3', '3/2', '-2/3'])('preserves signed homothety %s and reversed source orientation', (share) => {
    const f = homothetyFixture(share, true);
    check(f, sectionAreaHomothety);
    const binding = { ...f.binding, first: [...f.binding.first].reverse(), second: [...f.binding.second].reverse() };
    expect(sectionAreaHomothety.check(f.snapshot, binding, [...f.inputs.slice(0, 3), ...f.inputs.slice(3).reverse()])).not.toBeNull();
    expect(sectionAreaHomothety.check(f.snapshot, { ...binding, second: f.binding.second }, f.inputs)).toBeNull();
  });
  it('rejects zero, identity, unequal shares, malformed cycles and a repeated area output', () => {
    for (const share of ['0', '1']) {
      const f = homothetyFixture(share);
      expect(sectionAreaHomothety.check(f.snapshot, f.binding, f.inputs)).toBeNull();
    }
    const f = homothetyFixture();
    for (const binding of [
      { ...f.binding, apex: 'A' },
      { ...f.binding, first: ['P', 'P', 'R'] },
      { ...f.binding, second: ['A', 'B'] },
      { ...f.binding, second: ['A', 'C', 'B'] },
    ])
      expect(sectionAreaHomothety.check(f.snapshot, binding, f.inputs)).toBeNull();
    const inputs = [...f.inputs];
    inputs[3] = { kind: 'division', point: 'P', a: 'O', b: 'A', t: q('1/2') };
    expect(sectionAreaHomothety.check(f.snapshot, f.binding, inputs)).toBeNull();
    inputs[3] = f.inputs[3];
    inputs[2] = { kind: 'polygon-area-sq', cycle: f.binding.second, value: q('-1') };
    expect(sectionAreaHomothety.check(f.snapshot, f.binding, inputs)).toBeNull();
    const cycle = ['A', 'B', 'C', 'D'],
      opposite = ['C', 'D', 'A', 'B'];
    const snapshot = freezeSnapshot({
      points: { O: fixed(0, 0, 0), A: fixed(-1, -1, 0), B: fixed(1, -1, 0), C: fixed(1, 1, 0), D: fixed(-1, 1, 0) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const repeated: Claim[] = [
      { kind: 'convex-polygon', cycle },
      { kind: 'polygon-area-sq', cycle, value: q('16') },
      ...cycle.map((point, i): Claim => ({ kind: 'division', point, a: 'O', b: opposite[i], t: q('-1') })),
    ];
    expect(
      sectionAreaHomothety.check(snapshot, { kind: 'section.area-homothety', apex: 'O', first: cycle, second: opposite }, repeated),
    ).toBeNull();
  });
  it.each([
    [1, 2, false],
    [6, 2, true],
    [-2, 4, false],
  ] as const)('accepts actual height foot at offset %s and top length %s', (shift, top, rotated) =>
    check(parallelFixture(shift, top, rotated), sectionAreaParallelBases),
  );
  it('rejects nonopposite bases, false or collapsed feet, and nonpositive metrics', () => {
    const f = parallelFixture();
    const bindings: RuleBinding[] = [
      {
        ...f.binding,
        bases: [
          ['A', 'B'],
          ['B', 'C'],
        ],
      },
      {
        ...f.binding,
        bases: [
          ['A', 'C'],
          ['B', 'D'],
        ],
      },
      { ...f.binding, vertex: 'A' },
      { ...f.binding, foot: 'D' },
      { ...f.binding, foot: 'B' },
      { ...f.binding, cycle: ['A', 'C', 'B', 'D'] },
    ];
    bindings.forEach((b) => expect(sectionAreaParallelBases.check(f.snapshot, b, f.inputs)).toBeNull());
    for (const value of ['0', '-1'])
      expect(
        sectionAreaParallelBases.check(f.snapshot, f.binding, [
          ...f.inputs.slice(0, 6),
          { kind: 'length-sq', segment: ['D', 'H'], value: q(value) },
        ]),
      ).toBeNull();
    expect(
      sectionAreaParallelBases.check(f.snapshot, f.binding, [
        f.inputs[0],
        f.inputs[1],
        { kind: 'foot-line', point: 'D', foot: 'H', line: ['A', 'B'] },
        ...f.inputs.slice(3),
      ]),
    ).toBeNull();
  });
  it('charges finite requested bindings and never turns a hint into a premise', () => {
    for (const [f, rule] of [
      [homothetyFixture(), sectionAreaHomothety],
      [parallelFixture(), sectionAreaParallelBases],
    ] as const) {
      const facts = f.inputs.map((claim) => ({ claim, key: factKey(claim) }));
      const inferred = [
        ...rule.propose({
          snapshot: f.snapshot,
          facts,
          spend: () => true,
        }),
      ];
      for (const proposal of inferred)
        expect(
          rule.check(
            f.snapshot,
            proposal.binding,
            proposal.premises.map((key) => facts.find((entry) => entry.key === key)!.claim),
          ),
        ).not.toBeNull();
      let paid = 0;
      const proposed = [
        ...rule.propose({
          snapshot: f.snapshot,
          facts,
          requestedBindings: [f.binding],
          spend: () => {
            paid++;
            return true;
          },
        }),
      ];
      expect(proposed).toContainEqual({ binding: f.binding, premises: f.inputs.map(factKey) });
      for (const proposal of proposed)
        expect(
          rule.check(
            f.snapshot,
            proposal.binding,
            proposal.premises.map((key) => facts.find((entry) => entry.key === key)!.claim),
          ),
        ).not.toBeNull();
      expect(paid).toBeGreaterThan(facts.length);
      expect([...rule.propose({ snapshot: f.snapshot, facts: facts.slice(1), requestedBindings: [f.binding], spend: () => true })]).toEqual(
        [],
      );
      expect([...rule.propose({ snapshot: f.snapshot, facts, requestedBindings: [f.binding], spend: () => false })]).toEqual([]);
    }
  });
  it.each(['1/3', '-1/2', '3/2'])('replays the native triangular pyramid homothety at signed share %s', (share) => {
    const scene = templateScene('pyramid', { n: '3', a: '6', h: '6' });
    const first = ['M', 'N', 'P'],
      second = ['A', 'B', 'C'];
    first.forEach((id, i) =>
      scene.points.push({
        id,
        name: id,
        role: 'aux',
        def: { kind: 'on-line', a: i === 1 ? second[i] : 'S', b: i === 1 ? 'S' : second[i], t: i === 1 ? `1-(${share})` : share },
      }),
    );
    const snapshot = createFigureSnapshot(scene, first, { base: { triple: ['A', 'B', 'C'] }, side: { triple: ['S', 'A', 'B'] } }, {})!;
    const graph = nativeGraph(snapshot);
    const divisions = first.map((point) => graph.source((c) => c.kind === 'division' && c.point === point));
    const native = graph.add(sectionNativeFace, { kind: 'section.native-face', cycle: second, plane: 'base' });
    const members = ['S', 'A', 'B'].map(
      (point) =>
        graph.add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'side' } }).outputs[0],
    );
    const images = first
      .slice(0, 2)
      .map(
        (point, i) =>
          graph.add(incidenceAffine, { kind: 'incidence.affine', point, carrier: { kind: 'plane', plane: 'side' } }, [
            divisions[i],
            ...(i === 1 ? [members[2], members[0]] : [members[0], members[1]]),
          ]).outputs[0],
      );
    const outside = graph.add(positionNativeOutside, { kind: 'position.native-outside', point: 'C', plane: 'side', face: ['S', 'A', 'B'] })
      .outputs[0];
    const imageOutside = graph.add(
      positionDivisionOutside,
      { kind: 'position.division-outside', point: 'P', a: 'S', b: 'C', plane: 'side' },
      [divisions[2], members[0], outside],
    ).outputs[0];
    const nc = graph.add(incidenceNoncollinearPlane, { kind: 'incidence.noncollinear-plane', triangle: ['M', 'N', 'P'], plane: 'side' }, [
      ...images,
      imageOutside,
    ]).outputs[0];
    const convex = graph.add(incidenceConvexTriangle, { kind: 'incidence.convex-triangle', triangle: ['M', 'N', 'P'] }, [nc]).outputs[0];
    const lengths = [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'A'],
    ].map((edge) => graph.source((c) => c.kind === 'length-sq' && edge.every((p) => c.segment.includes(p))));
    const triangle = graph.add(areaEquilateral, { kind: 'area.equilateral', triangle: ['A', 'B', 'C'] }, lengths).outputs[0];
    const area = graph.add(areaTrianglePolygon, { kind: 'area.triangle-polygon', cycle: ['A', 'B', 'C'] }, [triangle]).outputs[0];
    const root = graph.add(sectionAreaHomothety, { kind: 'section.area-homothety', apex: 'S', first, second }, [
      convex,
      native.outputs[0],
      area,
      ...divisions,
    ]);
    expect(graph.finish(root).applications.at(-1)?.id).toBe(root.id);
    expect(root.outputs).toEqual([{ kind: 'polygon-area-sq', cycle: first, value: radMul(q('243'), radSquare(radSquare(q(share)))) }]);
  });
  it('replays equal parallel bases of a native cube without a strict trapezoid claim', () => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], { base: { triple: ['A', 'B', 'C'] } }, {})!,
      graph = nativeGraph(snapshot);
    const box = graph.add(definitionBox, { kind: 'definition.box', source: 'figure' });
    const face = graph.add(sectionNativeFace, { kind: 'section.native-face', cycle: ['A', 'B', 'C', 'D'], plane: 'base' });
    const foot = graph.add(incidenceDefinition, { kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['A', 'B'] } })
      .outputs[0];
    const wanted: Claim[] = [
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
      { kind: 'orthogonal-directions', first: ['C', 'B'], second: ['A', 'B'] },
    ];
    const geometry = wanted.map((claim) => box.outputs.find((c) => factKey(c) === factKey(claim))!);
    const lengths = [
      ['A', 'B'],
      ['C', 'D'],
      ['C', 'B'],
    ].map((edge) => graph.source((c) => c.kind === 'length-sq' && edge.every((p) => c.segment.includes(p))));
    const root = graph.add(
      sectionAreaParallelBases,
      {
        kind: 'section.area-parallel-bases',
        cycle: ['A', 'B', 'C', 'D'],
        bases: [
          ['A', 'B'],
          ['C', 'D'],
        ],
        vertex: 'C',
        foot: 'B',
      },
      [face.outputs[0], geometry[0], foot, geometry[1], ...lengths],
    );
    expect(graph.finish(root).applications.some((app) => app.id === root.id)).toBe(true);
    expect(root.outputs).toEqual([{ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C', 'D'], value: q('16') }]);
  });
});
