import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, ProofSnapshot, RuleBinding, Tetra } from '../claim/types';
import { volumeBoxCorners } from './boxCornersVolume';
import { definitionBox } from './definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { line, orthogonal, sameLine } from './pilotIncidence';
import { sourceAdmit } from './pilotSources';

const rules = [sourceAdmit, definitionBox, volumeBoxCorners];
const binding = (tetra: Tetra): RuleBinding => ({ kind: 'volume.box-corners', tetra });
function fixture(a = '2', b = '3', c = '4', renamed = false) {
  const scene = templateScene('box', { a, b, c });
  if (renamed) {
    scene.points = scene.points.map((point, at) => ({ ...point, id: `native-${at}`, name: `Q${at}` })).reverse();
  }
  const snapshot = createFigureSnapshot(scene, [], {}, {})!;
  expect(snapshot).not.toBeNull();
  if (snapshot.figure?.kind !== 'box') throw new Error('Expected native box');
  const { bottom: lo, top: hi } = snapshot.figure;
  const axes = [line(lo[0], lo[1]), line(lo[0], lo[3]), line(lo[0], hi[0])];
  const lengths = axes.map(
    (segment) =>
      Object.values(snapshot.sources).find((source) => source.claim.kind === 'length-sq' && sameLine(source.claim.segment, segment))!.claim,
  );
  const premises: Claim[] = [orthogonal(axes[0], axes[1]), orthogonal(axes[0], axes[2]), orthogonal(axes[1], axes[2]), ...lengths];
  const tetra: Tetra = [lo[0], lo[2], hi[1], hi[3]],
    other: Tetra = [lo[1], lo[3], hi[0], hi[2]];
  const expected = radDiv(radSquare(radMul(radMul(q(a), q(b)), q(c))), radFromInt(9))!;
  return { snapshot, axes, premises, tetra, other, expected };
}
function proposals(snapshot: ProofSnapshot, facts: readonly Claim[], budget = 100) {
  return [
    ...volumeBoxCorners.propose({ snapshot, facts: facts.map((claim) => ({ key: factKey(claim), claim })), spend: () => budget-- > 0 }),
  ];
}
function* permutations(points: readonly string[]): Iterable<Tetra> {
  if (points.length === 0) {
    yield [] as unknown as Tetra;
    return;
  }
  for (const point of points)
    for (const tail of permutations(points.filter((other) => other !== point))) yield [point, ...tail] as unknown as Tetra;
}
function graph(f: ReturnType<typeof fixture>, tetra = f.tetra) {
  const snapshot = f.snapshot;
  const definition = definitionBox.check(snapshot, { kind: 'definition.box', source: 'figure' }, [])!;
  const declaration = application(snapshot, { kind: 'definition.box', source: 'figure' }, [], definition.outputs);
  const metricApps = f.premises.slice(3).map((claim) => {
    const source = Object.entries(snapshot.sources).find(([, entry]) => factKey(entry.claim) === factKey(claim))![0];
    const checked = sourceAdmit.check(snapshot, { kind: 'source.admit', source }, [])!;
    return application(snapshot, { kind: 'source.admit', source }, [], checked.outputs);
  });
  const refs = [
    ...f.premises.slice(0, 3).map((claim) =>
      ref(
        declaration,
        declaration.outputs.findIndex((output) => factKey(output) === factKey(claim)),
      ),
    ),
    ...metricApps.map((app) => ref(app)),
  ];
  const checked = volumeBoxCorners.check(snapshot, binding(tetra), f.premises)!;
  const root = application(snapshot, binding(tetra), refs, checked.outputs);
  return { ...candidate([declaration, ...metricApps, root]), root, declaration, metricApps };
}

describe('independent native box-corners volume', () => {
  it('uses three independently measured axes over unequal, fractional and radical box grids', () => {
    for (const a of ['1/3', '2', 'sqrt(2)'])
      for (const b of ['1/2', '3'])
        for (const c of ['2/5', '4']) {
          const f = fixture(a, b, c);
          for (const tetra of [f.tetra, f.other]) {
            const checked = volumeBoxCorners.check(f.snapshot, binding(tetra), f.premises)!;
            expect(checked).not.toBeNull();
            const claim = checked.outputs[0];
            expect(claim.kind).toBe('tetra-volume-sq');
            if (claim.kind !== 'tetra-volume-sq') throw new Error('Expected volume');
            expect(claim.tetra).toEqual(tetra);
            expect(radEq(claim.value, f.expected)).toBe(true);
            expect(holds(f.snapshot, claim)).toBe(true);
            expect(checked.introduces).toEqual([]);
          }
        }
    expect(volumeBoxCorners).toMatchObject({ cost: 3, family: 'formula', chapter: 'volumes', print: 'step' });
  });
  it('preserves every tetrahedron order, native semantic identities and the frozen six-premise schema', () => {
    const f = fixture('2', '3', '4', true);
    for (const tetra of permutations(f.tetra)) {
      const checked = volumeBoxCorners.check(f.snapshot, binding(tetra), f.premises)!;
      expect(checked.outputs[0]).toEqual({ kind: 'tetra-volume-sq', tetra, value: f.expected });
    }
    const offered = proposals(f.snapshot, [...f.premises].reverse());
    expect(offered).toHaveLength(2);
    expect(offered.map((proposal) => proposal.binding)).toEqual([binding(f.tetra), binding(f.other)]);
    expect(offered.every((proposal) => JSON.stringify(proposal.premises) === JSON.stringify(f.premises.map(factKey)))).toBe(true);
    expect(proposals(f.snapshot, f.premises, 0)).toEqual([]);
    expect(proposals(f.snapshot, f.premises, 2)).toHaveLength(1);
  });
  it('admits only the two native independent four-corner sets among every subset', () => {
    const f = fixture();
    const native = Object.keys(f.snapshot.points);
    let accepted = 0;
    for (let i = 0; i < 8; i++)
      for (let j = i + 1; j < 8; j++)
        for (let k = j + 1; k < 8; k++)
          for (let l = k + 1; l < 8; l++) {
            if (volumeBoxCorners.check(f.snapshot, binding([native[i], native[j], native[k], native[l]]), f.premises)) accepted++;
          }
    expect(accepted).toBe(2);
    expect(volumeBoxCorners.check(f.snapshot, binding([f.tetra[0], f.tetra[0], f.tetra[2], f.tetra[3]]), f.premises)).toBeNull();
  });
  it('requires every actual angle and metric, rejecting substitutions even when numerically true', () => {
    const f = fixture();
    f.premises.forEach((_claim, omitted) => {
      const incomplete = f.premises.filter((_entry, at) => at !== omitted);
      expect(volumeBoxCorners.check(f.snapshot, binding(f.tetra), incomplete)).toBeNull();
      expect(proposals(f.snapshot, incomplete)).toEqual([]);
    });
    expect(volumeBoxCorners.check(f.snapshot, binding(f.tetra), [...f.premises].reverse())).toBeNull();
    const opposite = Object.values(f.snapshot.sources).find(
      (source) => source.claim.kind === 'length-sq' && source.claim.segment.includes('C') && source.claim.segment.includes('D'),
    )!.claim;
    expect(holds(f.snapshot, opposite)).toBe(true);
    expect(volumeBoxCorners.check(f.snapshot, binding(f.tetra), [...f.premises.slice(0, 3), opposite, ...f.premises.slice(4)])).toBeNull();
    expect(volumeBoxCorners.check(f.snapshot, binding(f.tetra), [...f.premises, f.premises[0]])).toBeNull();
  });
  it('rejects a coincident authored corner and a corrupted or unauthenticated source', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    scene.points.push({ ...structuredClone(scene.points.find((point) => point.id === 'A')!), id: 'Copy', name: 'Copy', role: 'aux' });
    const copy = createFigureSnapshot(scene, ['Copy'], {}, {})!;
    const f = fixture();
    expect(volumeBoxCorners.check(copy, binding(['Copy', 'C', 'B1', 'D1']), f.premises)).toBeNull();
    const { id: _id, ...data } = f.snapshot;
    const admission = structuredClone(f.snapshot.admission!);
    admission.scene.template!.params.c = '7';
    const forged = freezeSnapshot({ ...data, admission });
    expect(volumeBoxCorners.check(forged, binding(f.tetra), f.premises)).toBeNull();
    expect(proposals(forged, f.premises)).toEqual([]);
    expect(volumeBoxCorners.check(freezeSnapshot({ ...data, admission: undefined }), binding(f.tetra), f.premises)).toBeNull();
    const injected = freezeSnapshot({
      ...data,
      sources: {
        ...data.sources,
        volume: {
          claim: { kind: 'tetra-volume-sq', tetra: f.tetra, value: f.expected },
          origin: { kind: 'template', clause: 'computed-volume' },
        },
      },
    });
    expect(sourceAdmit.check(injected, { kind: 'source.admit', source: 'volume' }, [])).toBeNull();
    expect(volumeBoxCorners.check(injected, binding(f.tetra), f.premises)).toBeNull();
  });
  it('independently replays a real source-definition-metric DAG and fails without an actual metric producer', () => {
    const f = fixture('1/3', '3/2', '5/4');
    for (const tetra of [f.tetra, f.other]) {
      const g = graph(f, tetra);
      // This theorem-root DAG is synthetic; the public distance volume audit is Kepler's contract.
      const result = replay(f.snapshot, g.candidate, g.store, rules, undefined, FIGURE_AUTHORITY, {
        context: { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.error);
      expect(result.proof.applications.map((app) => app.rule).sort()).toEqual([
        'definition.box',
        'source.admit',
        'source.admit',
        'source.admit',
        'volume.box-corners',
      ]);
      expect(result.proof.applications.find((app) => app.id === g.root.id)!.premises).toEqual(g.root.premises);
      const store = { ...g.store };
      delete store[g.metricApps[1].id];
      expect(
        replay(f.snapshot, g.candidate, store, rules, undefined, FIGURE_AUTHORITY, {
          context: { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false },
        }).ok,
      ).toBe(false);
      expect(
        replay(
          f.snapshot,
          g.candidate,
          g.store,
          rules,
          undefined,
          { validate: () => false },
          { context: { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } },
        ).ok,
      ).toBe(false);
    }
  });
});
