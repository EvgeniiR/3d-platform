import { describe, expect, it } from 'vitest';
import { RAD_ONE, radIsZero, radSub } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { vScale } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding, RuleSpec, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { incidenceDefinition } from './pilotIncidence';
import { sourceAdmit } from './pilotSources';
import { sectionNativeFaces } from './sectionIncidence';
import {
  POSITION_RULES,
  positionNativeOutside,
  positionPrismBasePlanes,
  positionLineInParallelPlane,
  positionDivisionOutside,
  positionOutsideSpanned,
  positionParallelLines,
  positionParallelLinePlane,
  positionPlaneDirections,
  positionParallelPlanes,
  positionParallelApart,
  positionIntersection,
  positionCoincident,
  positionSkew,
} from './positions';

/** Isolated theorem fixtures: these typed premises are hypotheses, not public source admissions. */
function isolated(scale = '1', prefix = '') {
  const id = (s: string) => prefix + s;
  const points = Object.fromEntries(
    Object.entries({
      A: fixed(0, 0, 0),
      B: fixed(2, 0, 0),
      C: fixed(2, 2, 0),
      D: fixed(0, 2, 0),
      A1: fixed(0, 0, 4),
      B1: fixed(2, 0, 4),
      C1: fixed(2, 2, 4),
      D1: fixed(0, 2, 4),
      M: fixed(1, 0, 0),
      O: fixed(1, 1, 0),
      P: fixed(0, 0, 2),
      Z: fixed(0, 0, 0),
    }).map(([key, p]) => [
      id(key),
      {
        ...p,
        definition: {
          kind: 'fixed' as const,
          position: vScale(
            p.definition.kind === 'fixed'
              ? p.definition.position
              : (() => {
                  throw Error('Fixed fixture required');
                })(),
            parseExact(scale),
          ),
        },
      },
    ]),
  );
  return {
    id,
    snapshot: freezeSnapshot({
      points,
      planes: {
        base: { triple: ['A', 'B', 'C'].map(id) as unknown as Triple },
        top: { triple: ['A1', 'B1', 'C1'].map(id) as unknown as Triple },
        same: { triple: ['B', 'C', 'D'].map(id) as unknown as Triple },
      },
      sources: {},
      reservedNames: [],
    }),
  };
}
function cases(): readonly [RuleSpec, RuleBinding, readonly Claim[]][] {
  return [
    [
      positionDivisionOutside,
      { kind: 'position.division-outside', point: 'P', a: 'A', b: 'A1', plane: 'base' },
      [
        { kind: 'division', point: 'P', a: 'A', b: 'A1', t: parseExact('1/2') },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      positionParallelLines,
      { kind: 'position.parallel-lines', first: ['A', 'B'], second: ['C', 'D'], witness: { kind: 'noncollinear', point: 'A' } },
      [
        { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
        { kind: 'noncollinear', triangle: ['A', 'C', 'D'] },
      ],
    ],
    [
      positionParallelLines,
      {
        kind: 'position.parallel-lines',
        first: ['A1', 'B1'],
        second: ['A', 'B'],
        witness: { kind: 'outside-plane', point: 'A1', plane: 'base' },
      },
      [
        { kind: 'parallel-directions', first: ['A1', 'B1'], second: ['A', 'B'] },
        { kind: 'on-line', point: 'A1', line: ['A1', 'B1'] },
        { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      positionLineInParallelPlane,
      { kind: 'position.line-in-parallel-plane', line: ['A1', 'B1'], carrier: 'top', plane: 'base' },
      [
        { kind: 'line-in-plane', line: ['A1', 'B1'], plane: 'top' },
        { kind: 'planes-parallel', first: 'top', second: 'base' },
      ],
    ],
    [
      positionParallelLinePlane,
      { kind: 'position.parallel-line-plane', line: ['A1', 'B1'], plane: 'base', witness: 'A1' },
      [
        { kind: 'direction-in-plane', line: ['A1', 'B1'], plane: 'base' },
        { kind: 'on-line', point: 'A1', line: ['A1', 'B1'] },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      positionPlaneDirections,
      {
        kind: 'position.plane-directions',
        first: 'base',
        second: 'top',
        directions: [
          ['A', 'B'],
          ['A', 'D'],
        ],
      },
      [
        { kind: 'direction-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'direction-in-plane', line: ['A', 'B'], plane: 'top' },
        { kind: 'direction-in-plane', line: ['A', 'D'], plane: 'base' },
        { kind: 'direction-in-plane', line: ['A', 'D'], plane: 'top' },
        { kind: 'not-parallel-directions', first: ['A', 'B'], second: ['A', 'D'] },
      ],
    ],
    [
      positionParallelPlanes,
      { kind: 'position.parallel-planes', first: 'top', second: 'base', witness: 'A1' },
      [
        { kind: 'parallel-plane-directions', first: 'top', second: 'base' },
        { kind: 'in-plane', point: 'A1', plane: 'top' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      positionParallelApart,
      { kind: 'position.parallel-apart', first: ['A1', 'B1'], second: ['A', 'B'], point: 'B1', witness: 'A1', plane: 'base' },
      [
        { kind: 'parallel-directions', first: ['A1', 'B1'], second: ['A', 'B'] },
        { kind: 'on-line', point: 'A1', line: ['A1', 'B1'] },
        { kind: 'on-line', point: 'B1', line: ['A1', 'B1'] },
        { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
    ],
    [
      positionIntersection,
      { kind: 'position.intersection', first: ['A', 'C'], second: ['B', 'D'], point: 'O' },
      [
        { kind: 'on-line', point: 'O', line: ['A', 'C'] },
        { kind: 'on-line', point: 'O', line: ['B', 'D'] },
        { kind: 'not-parallel-directions', first: ['A', 'C'], second: ['B', 'D'] },
      ],
    ],
    [
      positionCoincident,
      { kind: 'position.coincident', first: ['A', 'B'], second: ['A', 'M'] },
      [
        { kind: 'on-line', point: 'A', line: ['A', 'M'] },
        { kind: 'on-line', point: 'B', line: ['A', 'M'] },
      ],
    ],
    [
      positionSkew,
      { kind: 'position.skew', first: ['A', 'A1'], second: ['B', 'C'], plane: 'base', intersection: 'A', outside: 'A1' },
      [
        { kind: 'line-in-plane', line: ['B', 'C'], plane: 'base' },
        { kind: 'on-line', point: 'A', line: ['A', 'A1'] },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'on-line', point: 'A1', line: ['A', 'A1'] },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
        { kind: 'noncollinear', triangle: ['A', 'B', 'C'] },
      ],
    ],
  ];
}

it('uses the defining triangle only for two of its own sides and keeps every direction premise', () => {
  const { snapshot } = isolated();
  const check = (second: string) => {
    const directions = [
      ['A', 'B'],
      ['A', second],
    ] as const;
    const binding = { kind: 'position.plane-directions', first: 'base', second: 'top', directions, definingTriangle: true } as const;
    const premises = directions.flatMap((line) => ['base', 'top'].map((plane) => ({ kind: 'direction-in-plane' as const, line, plane })));
    return { binding, premises };
  };
  const { binding, premises } = check('C');
  expect(positionPlaneDirections.check(snapshot, binding, premises)?.outputs).toEqual([
    { kind: 'parallel-plane-directions', first: 'base', second: 'top' },
  ]);
  expect(positionPlaneDirections.check(snapshot, binding, premises.slice(0, -1))).toBeNull();
  const other = check('D');
  expect(positionPlaneDirections.check(snapshot, other.binding, other.premises)).toBeNull();
  const sameDirection = check('M');
  expect(positionPlaneDirections.check(snapshot, sameDirection.binding, sameDirection.premises)).toBeNull();
});
function rename<T>(value: T, names: ReadonlySet<string>, prefix: string): T {
  if (typeof value === 'string') return (names.has(value) ? prefix + value : value) as T;
  if (Array.isArray(value)) return value.map((v) => rename(v, names, prefix)) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v, names, prefix)])) as T;
  return value;
}

describe('strict position leaf theorems with isolated typed hypotheses', () => {
  it('checks every typed premise, exact scales and semantic renamings without changing the snapshot', () => {
    const names = new Set(Object.keys(isolated().snapshot.points));
    for (const scale of ['1/3', 'sqrt(2)'])
      for (const prefix of ['', 'teacher-']) {
        const { snapshot } = isolated(scale, prefix),
          before = stableKey(snapshot);
        for (const [rule, rawBinding, rawPremises] of cases()) {
          const binding = rename(rawBinding, names, prefix),
            premises = rename(rawPremises, names, prefix);
          const checked = rule.check(snapshot, binding, premises);
          expect(checked, rule.id).not.toBeNull();
          expect(checked!.introduces).toEqual([]);
          expect(checked!.outputs).toHaveLength(1);
          expect(holds(snapshot, checked!.outputs[0])).toBe(true);
          for (let missing = 0; missing < premises.length; missing++)
            expect(
              rule.check(
                snapshot,
                binding,
                premises.filter((_, i) => i !== missing),
              ),
              `${rule.id}: ${missing}`,
            ).toBeNull();
          expect(rule.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
        }
        expect(stableKey(snapshot)).toBe(before);
      }
    expect(POSITION_RULES).toHaveLength(13);
    for (const rule of POSITION_RULES)
      expect(rule.cost).toBe(
        ['position.native-outside', 'position.intersection', 'position.coincident', 'position.prism-base-planes'].includes(rule.id) ? 0 : 1,
      );
  });
  it('enumerates only charged typed witnesses and preserves fact-order independence', () => {
    const { snapshot } = isolated();
    for (const [rule, binding, premises] of cases()) {
      const run = (reverse: boolean, budget: number) => {
        let spent = 0;
        const facts = (reverse ? [...premises].reverse() : premises).map((claim) => ({ claim, key: factKey(claim) }));
        const proposals = [...rule.propose({ snapshot, facts, spend: () => ++spent <= budget })];
        expect(spent).toBeLessThanOrEqual(budget + 1);
        return proposals;
      };
      for (const budget of [0, 1, 4, 500]) expect(run(false, budget)).toEqual(run(true, budget));
      expect(
        run(false, 500).some((proposal) => stableKey(proposal.binding) === stableKey(binding)),
        rule.id,
      ).toBe(true);
    }
  });
  it('preserves output identity under endpoint reversal and exchange without merging semantic witnesses', () => {
    const { snapshot } = isolated();
    for (const [rule, binding, premises] of cases()) {
      if (binding.kind !== 'position.intersection' && binding.kind !== 'position.coincident' && binding.kind !== 'position.parallel-lines')
        continue;
      const b: RuleBinding = { ...binding, first: [binding.first[1], binding.first[0]], second: [binding.second[1], binding.second[0]] };
      expect(
        rule.check(snapshot, b, binding.kind === 'position.coincident' ? [...premises].reverse() : premises)?.outputs.map(factKey),
      ).toEqual(rule.check(snapshot, binding, premises)!.outputs.map(factKey));
      if (binding.kind === 'position.intersection') {
        const swapped = { ...binding, first: binding.second, second: binding.first };
        expect(rule.check(snapshot, swapped, [premises[1], premises[0], premises[2]])?.outputs.map(factKey)).toEqual(
          rule.check(snapshot, binding, premises)!.outputs.map(factKey),
        );
        expect(rule.check(snapshot, { ...binding, point: 'M' }, premises)).toBeNull();
      }
    }
  });
  it('rejects coincidence as intersection, contained lines as strict parallel, and repeated directions', () => {
    const { snapshot } = isolated();
    const intersection: RuleBinding = { kind: 'position.intersection', first: ['A', 'B'], second: ['A', 'M'], point: 'A' };
    expect(
      positionIntersection.check(snapshot, intersection, [
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
        { kind: 'on-line', point: 'A', line: ['A', 'M'] },
        { kind: 'not-parallel-directions', first: ['A', 'B'], second: ['A', 'M'] },
      ]),
    ).toBeNull();
    expect(
      positionCoincident.check(snapshot, { kind: 'position.coincident', first: ['A', 'B'], second: ['C', 'D'] }, [
        { kind: 'on-line', point: 'A', line: ['C', 'D'] },
        { kind: 'on-line', point: 'B', line: ['C', 'D'] },
      ]),
    ).toBeNull();
    expect(
      positionCoincident.check(snapshot, { kind: 'position.coincident', first: ['A', 'Z'], second: ['A', 'B'] }, [
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
        { kind: 'on-line', point: 'Z', line: ['A', 'B'] },
      ]),
    ).toBeNull();
    expect(
      positionParallelLinePlane.check(snapshot, { kind: 'position.parallel-line-plane', line: ['A', 'B'], plane: 'base', witness: 'A' }, [
        { kind: 'direction-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
        { kind: 'not-in-plane', point: 'A', plane: 'base' },
      ]),
    ).toBeNull();
    expect(
      positionParallelPlanes.check(snapshot, { kind: 'position.parallel-planes', first: 'base', second: 'same', witness: 'A' }, [
        { kind: 'parallel-plane-directions', first: 'base', second: 'same' },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'not-in-plane', point: 'A', plane: 'same' },
      ]),
    ).toBeNull();
    expect(
      positionParallelLines.check(
        snapshot,
        { kind: 'position.parallel-lines', first: ['A', 'B'], second: ['A', 'M'], witness: { kind: 'noncollinear', point: 'A' } },
        [
          { kind: 'parallel-directions', first: ['A', 'B'], second: ['A', 'M'] },
          { kind: 'on-line', point: 'A', line: ['A', 'B'] },
          { kind: 'noncollinear', triangle: ['A', 'A', 'M'] },
        ],
      ),
    ).toBeNull();
    const [rule, binding, premises] = cases().find(([rule]) => rule === positionPlaneDirections)!;
    const coincidentPremises = premises.map((claim) =>
      claim.kind === 'direction-in-plane' && claim.plane === 'top' ? { ...claim, plane: 'same' } : claim,
    );
    expect(rule.check(snapshot, { ...binding, second: 'same' } as RuleBinding, coincidentPremises)?.outputs[0].kind).toBe(
      'parallel-plane-directions',
    );

    expect(
      rule.check(
        snapshot,
        {
          ...binding,
          directions: [
            ['A', 'B'],
            ['A', 'B'],
          ],
        } as RuleBinding,
        premises,
      ),
    ).toBeNull();
  });
  it('accepts nonzero extension shares and rejects zero shares, wrong orientation and missing objects', () => {
    for (const share of ['-2', '1/3', '1', '5/2']) {
      const { snapshot: base } = isolated();
      const { id: _, ...data } = base;
      const snapshot = freezeSnapshot({
        ...data,
        points: { ...data.points, P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'A1', t: parseExact(share) } } },
      });
      const [, binding, raw] = cases()[0],
        premises: Claim[] = [{ kind: 'division', point: 'P', a: 'A', b: 'A1', t: parseExact(share) }, ...raw.slice(1)];
      expect(positionDivisionOutside.check(snapshot, binding, premises)).not.toBeNull();
      expect(positionDivisionOutside.check(snapshot, { ...binding, a: 'A1', b: 'A' } as RuleBinding, premises)).toBeNull();
      expect(positionDivisionOutside.check(snapshot, { ...binding, plane: 'missing' } as RuleBinding, premises)).toBeNull();
    }
    const { snapshot: base } = isolated(),
      { id: _, ...data } = base;
    const snapshot = freezeSnapshot({ ...data, points: { ...data.points, P: fixed(0, 0, 0) } });
    const [, binding, raw] = cases()[0];
    expect(
      positionDivisionOutside.check(snapshot, binding, [
        { kind: 'division', point: 'P', a: 'A', b: 'A1', t: parseExact('0') },
        ...raw.slice(1),
      ]),
    ).toBeNull();
  });
  it('normalizes either division spelling while preserving the effective zero and extension guards', () => {
    const [, binding, raw] = cases()[0];
    for (const share of ['-2', '0', '1/3', '1', '5/2', 'sqrt(2)']) {
      const t = parseExact(share),
        { snapshot: base } = isolated(),
        { id: _, ...data } = base;
      const snapshot = freezeSnapshot({
        ...data,
        points: { ...data.points, P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'A1', t } } },
      });
      const direct: Claim = { kind: 'division', point: 'P', a: 'A', b: 'A1', t };
      const reversed: Claim = { kind: 'division', point: 'P', a: 'A1', b: 'A', t: radSub(RAD_ONE, t) };
      expect(factKey(reversed)).toBe(factKey(direct));
      for (const division of [direct, reversed]) {
        const premises = [division, ...raw.slice(1)];
        const checked = positionDivisionOutside.check(snapshot, binding, premises);
        expect(checked !== null).toBe(!radIsZero(t));
        const proposals = (budget: number) => {
          let spent = 0;
          const result = [
            ...positionDivisionOutside.propose({
              snapshot,
              facts: premises.map((claim) => ({ claim, key: factKey(claim) })),
              spend: () => ++spent <= budget,
            }),
          ];
          expect(spent).toBeLessThanOrEqual(budget + 1);
          return result;
        };
        expect(proposals(0)).toEqual([]);
        const matching = proposals(100).filter((p) => stableKey(p.binding) === stableKey(binding));
        expect(matching).toHaveLength(radIsZero(t) ? 0 : 1);
        if (checked) {
          expect(matching[0].premises).toEqual(premises.map(factKey));
          for (let missing = 0; missing < premises.length; missing++)
            expect(
              positionDivisionOutside.check(
                snapshot,
                binding,
                premises.filter((_, i) => i !== missing),
              ),
            ).toBeNull();
        }
      }
    }
  });

  it('replays the reversed top-plane exclusion with the original authored division reference', () => {
    const scene = templateScene('cube', { a: '2' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' } });
    const snapshot = createFigureSnapshot(scene, ['K'], { top: { triple: ['A1', 'B1', 'C1'] } }, {})!;
    const divisionBinding: RuleBinding = { kind: 'source.admit', source: 'definition.K' };
    const division = application(snapshot, divisionBinding, [], sourceAdmit.check(snapshot, divisionBinding, [])!.outputs);
    const memberBinding: RuleBinding = { kind: 'incidence.definition', point: 'A1', carrier: { kind: 'plane', plane: 'top' } };
    const member = application(snapshot, memberBinding, [], incidenceDefinition.check(snapshot, memberBinding, [])!.outputs);
    const outsideBinding: RuleBinding = { kind: 'position.native-outside', point: 'A', plane: 'top', face: ['A1', 'B1', 'C1', 'D1'] };
    const outside = application(snapshot, outsideBinding, [], positionNativeOutside.check(snapshot, outsideBinding, [])!.outputs);
    const binding: RuleBinding = { kind: 'position.division-outside', point: 'K', a: 'A1', b: 'A', plane: 'top' };
    const inputs = [division.outputs[0], member.outputs[0], outside.outputs[0]];
    expect(inputs[0]).toEqual({ kind: 'division', point: 'K', a: 'A', b: 'A1', t: parseExact('1/3') });
    const checked = positionDivisionOutside.check(snapshot, binding, inputs)!;
    expect(checked).not.toBeNull();
    const app = application(snapshot, binding, [ref(division), ref(member), ref(outside)], checked.outputs);
    const graph = candidate([division, member, outside, app]);
    const rules = [sourceAdmit, incidenceDefinition, positionNativeOutside, positionDivisionOutside];
    const replayed = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, {
      context: { ...PILOT_PROOF_CONTEXT, chapter: 'polyhedra' },
    });
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    expect(replayed.proof.applications.find((a) => a.id === app.id)!.premises[0]).toEqual(ref(division));
    expect(replayed.proof.cost).toBe(1);
    expect(replayed.proof.applications.flatMap((a) => a.introduces)).toEqual([]);
    for (const producer of [division, member, outside]) {
      const store = { ...graph.store };
      delete store[producer.id];
      expect(
        replay(snapshot, graph.candidate, store, rules, undefined, FIGURE_AUTHORITY, {
          context: { ...PILOT_PROOF_CONTEXT, chapter: 'polyhedra' },
        }).ok,
      ).toBe(false);
    }
  });
});

it('proves strict parallelism of opposite native prism bases from authenticated source only', () => {
  const snapshot = createFigureSnapshot(
    templateScene('prism', { n: '6', a: '2', h: '3' }),
    [],
    {
      bottom: { triple: ['A', 'B', 'D'] },
      top: { triple: ['B1', 'D1', 'F1'] },
      same: { triple: ['C', 'E', 'F'] },
      cross: { triple: ['A', 'B', 'A1'] },
    },
    {},
  )!;
  const binding = { kind: 'position.prism-base-planes', first: 'top', second: 'bottom' } as const;
  const checked = positionPrismBasePlanes.check(snapshot, binding, []);
  expect(checked?.outputs).toEqual([{ kind: 'planes-parallel', first: 'top', second: 'bottom' }]);
  const graph = candidate([application(snapshot, binding, [], checked!.outputs)]);
  expect(
    replay(snapshot, graph.candidate, graph.store, [positionPrismBasePlanes], undefined, FIGURE_AUTHORITY, {
      context: { ...PILOT_PROOF_CONTEXT, chapter: 'polyhedra' },
    }).ok,
  ).toBe(true);
  for (const first of ['same', 'cross']) expect(positionPrismBasePlanes.check(snapshot, { ...binding, first }, [])).toBeNull();
  const { id: _, ...data } = snapshot;
  expect(positionPrismBasePlanes.check(freezeSnapshot({ ...data, admission: undefined }), binding, [])).toBeNull();
});

describe('native supporting-face exclusion with actual figure authority', () => {
  it('revalidates maximal native faces across templates, cycles, names, scales and origins', () => {
    for (const [kind, params] of [
      ['box', { a: '2', b: '3', c: '4' }],
      ['prism', { n: '6', a: '2', h: '3', origin: 'center' }],
      ['pyramid', { n: '4', a: '2', h: '3' }],
      ['tetrahedron', { a: 'sqrt(2)' }],
      ['octahedron', { a: '1/3' }],
    ] as const) {
      const scene = templateScene(kind, params);
      scene.points = scene.points.map((p) => ({ ...p, id: `given-${p.id}` }));
      const seed = createFigureSnapshot(scene, [], {}, {})!,
        faces = sectionNativeFaces(seed.figure!);
      for (const face of faces) {
        const native = faces.flat().find((p) => !face.includes(p))!;
        const snapshot = createFigureSnapshot(scene, [], { face: { triple: face.slice(0, 3) as unknown as Triple } }, {})!;
        for (const cycle of [face, [...face.slice(1), face[0]].reverse()]) {
          const binding: RuleBinding = { kind: 'position.native-outside', point: native, plane: 'face', face: cycle };
          const checked = positionNativeOutside.check(snapshot, binding, []);
          expect(checked).not.toBeNull();
          const app = application(snapshot, binding, [], checked!.outputs),
            graph = candidate([app]);
          expect(
            replay(snapshot, graph.candidate, graph.store, [positionNativeOutside], undefined, FIGURE_AUTHORITY, {
              context: { ...PILOT_PROOF_CONTEXT, chapter: 'polyhedra' },
            }).ok,
          ).toBe(true);
          expect(positionNativeOutside.check(snapshot, { ...binding, point: face[0] }, [])).toBeNull();
          if (face.length > 3) expect(positionNativeOutside.check(snapshot, { ...binding, face: face.slice(0, 3) }, [])).toBeNull();
          const { id: _, ...data } = snapshot;
          expect(positionNativeOutside.check(freezeSnapshot({ ...data, admission: undefined }), binding, [])).toBeNull();
          expect(
            positionNativeOutside.check(freezeSnapshot({ ...data, points: { ...data.points, [native]: fixed(99, 99, 99) } }), binding, []),
          ).toBeNull();
        }
      }
    }
  });
  it('rejects diagonal planes, arbitrary outside points and forged declarations', () => {
    const scene = templateScene('cube', { a: '2' });
    scene.points.push({ id: 'alien', name: 'Alien', role: 'aux', def: { kind: 'coords', x: '9', y: '9', z: '9' } });
    const snapshot = createFigureSnapshot(
      scene,
      ['alien'],
      { base: { triple: ['A', 'B', 'C'] }, diagonal: { triple: ['A', 'B1', 'D1'] } },
      {},
    )!;
    expect(
      positionNativeOutside.check(
        snapshot,
        { kind: 'position.native-outside', point: 'alien', plane: 'base', face: ['A', 'B', 'C', 'D'] },
        [],
      ),
    ).toBeNull();
    expect(
      positionNativeOutside.check(
        snapshot,
        { kind: 'position.native-outside', point: 'C1', plane: 'diagonal', face: ['A', 'B1', 'D1'] },
        [],
      ),
    ).toBeNull();
  });
});

it('retains directed evidence and every strict parallel separation witness without a direction cooutput', () => {
  const { snapshot } = isolated();
  for (const [rule, binding, original] of cases().filter(([, binding]) => binding.kind === 'position.parallel-lines')) {
    if (binding.kind !== 'position.parallel-lines') throw Error('Expected strict parallel fixture');
    const second = binding.witness.kind === 'noncollinear' ? (['D', 'C'] as const) : (['A', 'B'] as const);
    for (const relation of [
      { kind: 'equal-directed-segments', first: binding.first, second },
      { kind: 'directed-scale', first: [...binding.first].reverse(), second, scale: parseExact('-1') },
    ] as Claim[]) {
      const inputs = [relation, ...original.slice(1)];
      inputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
      const checked = rule.check(snapshot, binding, inputs);
      expect(checked?.outputs).toEqual([{ kind: 'line-position', first: binding.first, second: binding.second, value: 'parallel' }]);
      expect(checked?.introduces).toEqual([]);
      for (let i = 0; i < inputs.length; i++)
        expect(
          rule.check(
            snapshot,
            binding,
            inputs.filter((_, j) => i !== j),
          ),
        ).toBeNull();
      expect(rule.check(snapshot, binding, [inputs[1], inputs[0], ...inputs.slice(2)])).toBeNull();
      const proposed = [...rule.propose({ snapshot, facts: inputs.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true })];
      expect(proposed).toContainEqual({ binding, premises: inputs.map(factKey) });
      expect(
        rule.check(snapshot, binding, [
          { kind: 'directed-scale', first: binding.first, second, scale: parseExact('0') },
          ...inputs.slice(1),
        ]),
      ).toBeNull();
    }
  }
});

describe('a point outside a plane spanned by points of another plane and one outside it', () => {
  const binding = {
    kind: 'position.outside-spanned',
    point: 'A',
    plane: 'tilted',
    support: 'base',
    through: ['B', 'C'],
    apart: 'A1',
  } as const;
  const premises: Claim[] = [
    { kind: 'in-plane', point: 'A', plane: 'base' },
    { kind: 'in-plane', point: 'B', plane: 'base' },
    { kind: 'in-plane', point: 'C', plane: 'base' },
    { kind: 'noncollinear', triangle: ['A', 'B', 'C'] },
    { kind: 'not-in-plane', point: 'A1', plane: 'base' },
    { kind: 'in-plane', point: 'B', plane: 'tilted' },
    { kind: 'in-plane', point: 'C', plane: 'tilted' },
    { kind: 'in-plane', point: 'A1', plane: 'tilted' },
  ];
  const fixture = () => {
    const { snapshot } = isolated();
    return freezeSnapshot({ ...snapshot, planes: { ...snapshot.planes, tilted: { triple: ['B', 'C', 'A1'] } } });
  };
  it('concludes the point is outside, and needs every premise', () => {
    const snapshot = fixture();
    const checked = positionOutsideSpanned.check(snapshot, binding, premises);
    expect(checked?.outputs).toEqual([{ kind: 'not-in-plane', point: 'A', plane: 'tilted' }]);
    expect(holds(snapshot, checked!.outputs[0])).toBe(true);
    for (let missing = 0; missing < premises.length; missing++)
      expect(
        positionOutsideSpanned.check(
          snapshot,
          binding,
          premises.filter((_, i) => i !== missing),
        ),
        `missing ${missing}`,
      ).toBeNull();
    expect(positionOutsideSpanned.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
  });
  it('refuses the support itself, repeated points and a spanning point that is not outside the support', () => {
    const snapshot = fixture();
    expect(positionOutsideSpanned.check(snapshot, { ...binding, plane: 'base' }, premises)).toBeNull();
    expect(positionOutsideSpanned.check(snapshot, { ...binding, through: ['B', 'A'] }, premises)).toBeNull();
    expect(positionOutsideSpanned.check(snapshot, { ...binding, apart: 'B' }, premises)).toBeNull();
    // The spanned plane is the support itself: its point D is no point outside it, and the premise is false.
    const plane = freezeSnapshot({ ...snapshot, planes: { ...snapshot.planes, tilted: { triple: ['B', 'C', 'D'] } } });
    expect(
      positionOutsideSpanned.check(
        plane,
        { ...binding, apart: 'D' },
        premises.map((claim) =>
          claim.kind === 'not-in-plane' || (claim.kind === 'in-plane' && claim.point === 'A1') ? { ...claim, point: 'D' } : claim,
        ),
      ),
    ).toBeNull();
  });
  it('is requested only', () => {
    const snapshot = fixture();
    const facts = premises.map((claim) => ({ claim, key: factKey(claim) }));
    expect([...positionOutsideSpanned.propose({ snapshot, facts, spend: () => true })]).toEqual([]);
    expect([...positionOutsideSpanned.propose({ snapshot, facts, requestedBindings: [binding], spend: () => true })]).toHaveLength(1);
    let used = 0;
    expect([...positionOutsideSpanned.propose({ snapshot, facts, requestedBindings: [binding], spend: () => ++used <= 0 })]).toEqual([]);
    expect(used).toBe(1);
  });
});
