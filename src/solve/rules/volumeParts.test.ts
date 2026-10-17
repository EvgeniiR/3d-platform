import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { withPolyhedron } from '../../model/polyhedra';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, PointDefinition, RuleBinding, RuleSpec, Tetra, Triple } from '../claim/types';
import { definitionBox } from './definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { constructionMidpoint } from './pilotSquarePyramid';
import { sourceAdmit } from './pilotSources';
import { volumeTrirectangular } from './tetraVolume';
import {
  VOLUME_PART_RULES,
  volumePartScale,
  volumePartitionRatio,
  volumePartVertices,
  volumeRatioIdentity,
  volumeSelectedTetrahedron,
  volumeTetrahedronCut,
} from './volumeParts';

const tetra: Tetra = ['A', 'B', 'D', 'A1'],
  cut: Triple = ['P', 'Q', 'R'];
function fixture(shares = ['1/2', '1/3', '1/4'], reverse = false) {
  let scene = templateScene('box', { a: '6', b: '8', c: '10' });
  cut.forEach((id, i) =>
    scene.points.push({
      id,
      name: id,
      role: 'aux',
      def: {
        kind: 'on-line',
        a: reverse ? tetra[i + 1] : 'A',
        b: reverse ? 'A' : tetra[i + 1],
        t: reverse ? `1-(${shares[i]})` : shares[i],
      },
    }),
  );
  Object.values(volumePartVertices(tetra, cut)).forEach((vertices) => {
    scene = withPolyhedron(scene, vertices);
  });
  const snapshot = createFigureSnapshot(scene, [...tetra, ...cut], {}, {})!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const divisions = cut.map((point) => snapshot.sources[`definition.${point}`].claim);
  return { scene, snapshot, divisions };
}
function check(rule: RuleSpec, f: ReturnType<typeof fixture>, binding: RuleBinding, premises: readonly Claim[]) {
  expect(premises.every((claim) => holds(f.snapshot, claim))).toBe(true);
  const checked = rule.check(f.snapshot, binding, premises);
  expect(checked).not.toBeNull();
  expect(checked!.introduces).toEqual([]);
  expect(checked!.outputs.every((claim) => holds(f.snapshot, claim))).toBe(true);
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        f.snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
    ).toBeNull();
  const proposed = [
    ...rule.propose({
      snapshot: f.snapshot,
      facts: premises.map((claim) => ({ claim, key: factKey(claim) })),
      requestedBindings: [binding],
      spend: () => true,
    }),
  ];
  expect(proposed).toEqual([{ binding, premises: premises.map(factKey) }]);
  return checked!.outputs;
}

describe('closed volume-part theorems', () => {
  it('retains all frozen costs and volumes chapter surcharges, including zero-cost readers', () => {
    expect(VOLUME_PART_RULES.map((rule) => [rule.id, rule.cost, rule.family, rule.chapter])).toEqual([
      ['volume.selected-tetrahedron', 0, 'strategy', 'volumes'],
      ['volume.tetrahedron-cut', 3, 'stereometry', 'volumes'],
      ['volume.partition-ratio', 1, 'formula', 'volumes'],
      ['volume.part-scale', 0, 'strategy', 'volumes'],
      ['volume.ratio-identity', 0, 'definition', 'volumes'],
    ]);
    for (const rule of VOLUME_PART_RULES)
      expect(
        applicationCost(rule, { introduces: [] }, { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false }),
      ).toBe(rule.cost + 1);
  });
  it('proves the paired strict partition and unsquared product from actual oriented divisions', () => {
    for (const reverse of [false, true]) {
      const f = fixture(undefined, reverse),
        parts = volumePartVertices(tetra, cut);
      const outputs = check(volumeTetrahedronCut, f, { kind: 'volume.tetrahedron-cut', tetra, cut }, f.divisions);
      expect(outputs).toEqual([
        { kind: 'tetrahedron-partition', tetra, cut },
        { kind: 'volume-ratio', numerator: parts.small, denominator: parts.whole, value: q('1/24') },
      ]);
      const pairedTetra: Tetra = ['A', 'A1', 'B', 'D'],
        pairedCut: Triple = ['R', 'P', 'Q'];
      const permuted = check(volumeTetrahedronCut, f, { kind: 'volume.tetrahedron-cut', tetra: pairedTetra, cut: pairedCut }, [
        f.divisions[2],
        f.divisions[0],
        f.divisions[1],
      ]);
      expect(permuted.map(factKey)).toEqual(outputs.map(factKey));
      expect(volumeTetrahedronCut.check(f.snapshot, { kind: 'volume.tetrahedron-cut', tetra, cut: pairedCut }, f.divisions)).toBeNull();
    }
  });
  it('rejects endpoints, exterior shares, a false division and a coplanar parent independently of numeric ratios', () => {
    for (const share of ['0', '1', '-1/2', '3/2']) {
      const f = fixture([share, '1/3', '1/4']);
      expect(f.divisions.every((claim) => holds(f.snapshot, claim))).toBe(true);
      expect(volumeTetrahedronCut.check(f.snapshot, { kind: 'volume.tetrahedron-cut', tetra, cut }, f.divisions)).toBeNull();
    }
    const f = fixture();
    const falseShare: Claim = { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/4') };
    expect(
      volumeTetrahedronCut.check(f.snapshot, { kind: 'volume.tetrahedron-cut', tetra, cut }, [falseShare, ...f.divisions.slice(1)]),
    ).toBeNull();
    const scene = templateScene('box', { a: '6', b: '8', c: '10' });
    for (const [id, b] of [
      ['P', 'B'],
      ['Q', 'D'],
      ['R', 'C'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b, t: '1/2' } });
    const flat = createFigureSnapshot(scene, cut, {}, {})!;
    expect(
      volumeTetrahedronCut.check(
        flat,
        { kind: 'volume.tetrahedron-cut', tetra: ['A', 'B', 'D', 'C'], cut },
        cut.map((point) => flat.sources[`definition.${point}`].claim),
      ),
    ).toBeNull();
  });
  it('reads ordered quotients only from the matching partition and rejects redundant or equal-role applications', () => {
    const f = fixture(),
      outputs = check(volumeTetrahedronCut, f, { kind: 'volume.tetrahedron-cut', tetra, cut }, f.divisions);
    const parts = volumePartVertices(tetra, cut);
    for (const [numerator, denominator, expected] of [
      ['small', 'remainder', '1/23'],
      ['remainder', 'small', '23'],
      ['remainder', 'whole', '23/24'],
      ['whole', 'small', '24'],
      ['whole', 'remainder', '24/23'],
    ] as const) {
      expect(check(volumePartitionRatio, f, { kind: 'volume.partition-ratio', tetra, cut, numerator, denominator }, outputs)).toEqual([
        { kind: 'volume-ratio', numerator: parts[numerator], denominator: parts[denominator], value: q(expected) },
      ]);
    }
    for (const [numerator, denominator] of [
      ['small', 'whole'],
      ['small', 'small'],
      ['remainder', 'remainder'],
    ] as const)
      expect(
        volumePartitionRatio.check(f.snapshot, { kind: 'volume.partition-ratio', tetra, cut, numerator, denominator }, outputs),
      ).toBeNull();
    expect(
      volumePartitionRatio.check(
        f.snapshot,
        { kind: 'volume.partition-ratio', tetra, cut: ['Q', 'P', 'R'], numerator: 'small', denominator: 'remainder' },
        outputs,
      ),
    ).toBeNull();
    const unrelated: Claim = { kind: 'volume-ratio', numerator: tetra, denominator: tetra, value: q('1') };
    expect(
      volumePartitionRatio.check(f.snapshot, { kind: 'volume.partition-ratio', tetra, cut, numerator: 'small', denominator: 'remainder' }, [
        outputs[0],
        unrelated,
      ]),
    ).toBeNull();
  });
  it('packages and scales existing volumes without a coordinate metric or an ancestor cooutput collision', () => {
    const f = fixture(),
      parts = volumePartVertices(tetra, cut),
      whole: Claim = { kind: 'tetra-volume-sq', tetra, value: q('6400') };
    const packed = check(volumeSelectedTetrahedron, f, { kind: 'volume.selected-tetrahedron', tetra }, [whole]);
    const cutOutputs = check(volumeTetrahedronCut, f, { kind: 'volume.tetrahedron-cut', tetra, cut }, f.divisions);
    for (const measured of [whole, packed[0]])
      expect(
        check(volumePartScale, f, { kind: 'volume.part-scale', target: parts.small, whole: tetra }, [cutOutputs[1], measured]),
      ).toEqual([{ kind: 'polyhedron-volume-sq', vertices: parts.small, value: q('100/9') }]);
    const native = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
    expect(
      check(volumePartScale, f, { kind: 'volume.part-scale', target: tetra, whole: native }, [
        { kind: 'volume-ratio', numerator: tetra, denominator: native, value: q('1/6') },
        { kind: 'solid-volume-sq', vertices: native, value: q('230400') },
      ]),
    ).toEqual(packed);
    expect(
      volumePartScale.check(f.snapshot, { kind: 'volume.part-scale', target: tetra, whole: tetra }, [
        { kind: 'volume-ratio', numerator: tetra, denominator: tetra, value: q('1') },
        packed[0],
      ]),
    ).toBeNull();
    expect(
      volumeSelectedTetrahedron.check(f.snapshot, { kind: 'volume.selected-tetrahedron', tetra }, [
        { kind: 'solid-volume-sq', vertices: tetra, value: q('6400') },
      ]),
    ).toBeNull();
  });
  it('requires auxiliary existence for identity and rejects invalid selected hulls without measuring a premise', () => {
    const f = fixture(),
      parts = volumePartVertices(tetra, cut);
    expect(check(volumeRatioIdentity, f, { kind: 'volume.ratio-identity', vertices: parts.remainder }, [])).toEqual([
      { kind: 'volume-ratio', numerator: parts.remainder, denominator: parts.remainder, value: q('1') },
    ]);
    for (const vertices of [
      ['A', 'B', 'C', 'D'],
      ['A', 'B', 'D', 'A1', 'P'],
      ['A', 'B', 'D', 'A'],
      ['A', 'B', 'D', 'missing'],
    ])
      expect(volumeRatioIdentity.check(f.snapshot, { kind: 'volume.ratio-identity', vertices }, [])).toBeNull();
    const definition: PointDefinition = { kind: 'midpoint', a: 'A', b: 'B' },
      point = auxiliaryId(definition);
    const snapshot = createFigureSnapshot(f.scene, [...tetra, ...cut], {}, { [point]: { origin: 'auxiliary', definition } })!;
    const binding: RuleBinding = { kind: 'volume.ratio-identity', vertices: ['A', point, 'D', 'A1'] };
    expect(volumeRatioIdentity.check(snapshot, binding, [])).toBeNull();
    const midpoint = constructionMidpoint.check(snapshot, { kind: 'construction.midpoint', point, a: 'A', b: 'B' }, [])!;
    expect(
      volumeRatioIdentity.check(
        snapshot,
        binding,
        midpoint.outputs.filter((claim) => claim.kind === 'division'),
      ),
    ).not.toBeNull();
  });
  it('enumerates only requested bindings and stops charged attempts without discovering generic partitions', () => {
    const f = fixture();
    const facts = f.divisions.map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of VOLUME_PART_RULES) expect([...rule.propose({ snapshot: f.snapshot, facts, spend: () => true })]).toEqual([]);
    let spent = 0;
    expect([
      ...volumeTetrahedronCut.propose({
        snapshot: f.snapshot,
        facts,
        requestedBindings: [{ kind: 'volume.tetrahedron-cut', tetra, cut }],
        spend: () => ++spent <= 1,
      }),
    ]).toEqual([]);
    expect(spent).toBe(2);
  });
  it('replays the full source-backed remainder chain at its actual chapter cost and rejects every dependency deletion', () => {
    const f = fixture(),
      apps: Application[] = [],
      registry = [sourceAdmit, definitionBox, volumeTrirectangular, ...VOLUME_PART_RULES];
    const append = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
      const rule = registry.find((rule) => rule.id === binding.kind)!;
      const inputs = premises.map((evidence) => apps.find((app) => app.id === evidence.app)!.outputs[evidence.output]);
      const checked = rule.check(f.snapshot, binding, inputs);
      if (!checked) throw Error(`Rejected actual source chain ${binding.kind}`);
      const app = application(f.snapshot, binding, premises, checked.outputs, checked.introduces);
      apps.push(app);
      return app;
    };
    const box = append({ kind: 'definition.box', source: 'figure' });
    const lengths = tetra.slice(1).map((end) => {
      const [source] = Object.entries(f.snapshot.sources).find(
        ([, value]) => value.claim.kind === 'length-sq' && value.claim.segment.includes('A') && value.claim.segment.includes(end),
      )!;
      return ref(append({ kind: 'source.admit', source }));
    });
    const perpendiculars = [
      ['B', 'D'],
      ['B', 'A1'],
      ['D', 'A1'],
    ].map(([first, second]) =>
      ref(
        box,
        box.outputs.findIndex(
          (claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first: ['A', first], second: ['A', second] }),
        ),
      ),
    );
    const whole = append({ kind: 'volume.trirectangular', vertex: 'A', ends: ['B', 'D', 'A1'] }, [...lengths, ...perpendiculars]);
    const divisions = cut.map((point) => ref(append({ kind: 'source.admit', source: `definition.${point}` })));
    const partition = append({ kind: 'volume.tetrahedron-cut', tetra, cut }, divisions);
    const quotient = append({ kind: 'volume.partition-ratio', tetra, cut, numerator: 'remainder', denominator: 'whole' }, [
      ref(partition, 0),
      ref(partition, 1),
    ]);
    const final = append({ kind: 'volume.part-scale', target: volumePartVertices(tetra, cut).remainder, whole: tetra }, [
      ref(quotient),
      ref(whole),
    ]);
    const graph = candidate(apps);
    for (const [chapter, cost] of [
      ['volumes', 7],
      ['perpendicularity', 11],
    ] as const) {
      const options = { context: { chapter, method: 'synthetic' as const, allowBeyondSyllabus: false as const } };
      const checked = replay(f.snapshot, graph.candidate, graph.store, registry, undefined, FIGURE_AUTHORITY, options);
      if (!checked.ok) throw Error(checked.error);
      expect(checked.proof.cost).toBe(cost);
      expect(final.outputs).toEqual([
        { kind: 'polyhedron-volume-sq', vertices: volumePartVertices(tetra, cut).remainder, value: q('52900/9') },
      ]);
      for (const dependency of apps.slice(0, -1))
        expect(
          replay(
            f.snapshot,
            { ...graph.candidate, applications: graph.candidate.applications.filter((id) => id !== dependency.id) },
            graph.store,
            registry,
            undefined,
            FIGURE_AUTHORITY,
            options,
          ).ok,
        ).toBe(false);
    }
  });
});
