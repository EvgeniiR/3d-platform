import { describe, expect, it } from 'vitest';
import { application, ref, world, q, R, X } from './core.testSupport';
import { checkedArithmeticWork, checkedTeachingArithmeticWork } from './arithmeticWork';
import { freezeSnapshot } from './identity';
import { teachingProofSignature } from './teachingSignature';
import { checkedProofQuality } from './proofQuality';
import {
  checkedTeachingQuality,
  scoreTeachingQuality,
  SECTION_TEACHING_WEIGHTS,
  teachingRuleCoverage,
  TEACHING_WEIGHTS,
} from './teachingQuality';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { metricPythagoras } from '../rules/pilotMetric';
import { areaRightTriangle } from '../rules/triangleArea';
import { sectionAreaFan } from '../rules/sectionAreas';
import type { Application, ReplayedProof, RuleRegistry } from './types';
function fixture() {
  const snapshot = freezeSnapshot({
    ...world(),
    sources: {
      a: { claim: R, origin: { kind: 'template', clause: 'stated-edge' } },
      b: { claim: X, origin: { kind: 'template', clause: 'stated-edge' } },
    },
  });
  const given = application(
    snapshot,
    { kind: 'source.admit', source: 'a' },
    [],
    [R, X, { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] }],
  );
  const computed = application(
    snapshot,
    { kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'A' },
    [ref(given, 2), ref(given, 0), ref(given, 1)],
    [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') }],
  );
  const seed = { ...metricPythagoras, id: 'source.admit' as const, family: 'definition' as const, cost: 0 };
  const registry: RuleRegistry = [seed, metricPythagoras, areaRightTriangle, sectionAreaFan];
  const apps = [given, computed];
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(computed),
    applications: apps,
    context,
    cost: 1,
    points: {},
    quality: checkedProofQuality(snapshot, { applications: apps, root: ref(computed), context }, registry),
  };
  return { snapshot, proof, registry, given, computed };
}
describe('experimental semantic teaching work', () => {
  it('uses theorem events and exact operand burden without reading a card or a localized label', () => {
    const f = fixture(),
      quality = checkedTeachingQuality(f.snapshot, f.proof, f.registry);
    expect(quality.status).toBe('measured');
    expect(quality.features.ideas).toBe(1);
    expect(quality.events[0].witnesses.map((c) => c.kind)).toContain('orthogonal-directions');
    expect(scoreTeachingQuality(quality, TEACHING_WEIGHTS)?.score).toBeGreaterThan(0);
    expect(checkedTeachingQuality(f.snapshot, { ...f.proof, applications: [...f.proof.applications] }, f.registry)).toEqual(quality);
  });
  it('counts dependency/comparison components across every legal ordering of a branched DAG', () => {
    const f = fixture();
    const other = application(
      f.snapshot,
      { kind: 'area.right-triangle', triangle: ['A', 'B', 'D'], rightVertex: 'A' },
      [ref(f.given, 2), ref(f.given, 0), ref(f.given, 1)],
      [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'D'], value: q('1/4') }],
    );
    const pyth = application(
      f.snapshot,
      { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
      [ref(f.given, 2), ref(f.given, 0), ref(f.given, 1)],
      [{ kind: 'length-sq', segment: ['B', 'C'], value: q('2') }],
    );
    const fan = application(
      f.snapshot,
      {
        kind: 'section.area-fan',
        cycle: ['A', 'B', 'C', 'D'],
        triangles: [
          ['A', 'B', 'C'],
          ['A', 'B', 'D'],
        ],
      },
      [ref(f.computed), ref(other), ref(pyth)],
      [{ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C', 'D'], value: q('1') }],
    );
    const apps = [f.given, f.computed, other, pyth, fan];
    const proof = { ...f.proof, applications: apps, root: ref(fan) };
    const expected = checkedTeachingQuality(f.snapshot, proof, f.registry);
    expect(
      expected.motifs
        .filter((m) => m.idea === 'area')
        .map((m) => m.events.length)
        .sort(),
    ).toEqual([1, 2]);
    let orders = 0;
    const visit = (prefix: Application[], remaining: Application[]) => {
      if (!remaining.length) {
        orders++;
        const quality = checkedTeachingQuality(f.snapshot, { ...proof, applications: prefix }, f.registry);
        expect(quality.features).toEqual(expected.features);
        return;
      }
      for (const next of remaining)
        if (next.premises.every((r) => prefix.some((a) => a.id === r.app)))
          visit(
            [...prefix, next],
            remaining.filter((a) => a !== next),
          );
    };
    visit([], apps);
    expect(orders).toBe(6);
    // Without a common mathematical comparison, two occurrences remain two ideas.
    const separate = checkedTeachingQuality(
      f.snapshot,
      { ...f.proof, applications: [f.given, f.computed, other], root: ref(other) },
      f.registry,
    );
    expect(separate.features.ideas).toBe(2);
  });
  it('maps every position, parallel-angle and volume rule the control domains use to a teaching idea', () => {
    for (const id of ['position.outside-spanned', 'angle.line-plane-parallel', 'volume.box-corners', 'solid.tetrahedron-volume'] as const)
      expect(teachingRuleCoverage({ id, family: 'stereometry' }), id).not.toBe('unmapped');
  });
  it('marks a general-purpose tool once however often it is used, and prices it only by weight', () => {
    const f = fixture();
    const converse = (b: 'B' | 'C') =>
      application(
        f.snapshot,
        { kind: 'metric.pythagoras-converse', at: 'A', a: b, b: b === 'B' ? 'C' : 'B' },
        [ref(f.given, 2), ref(f.given, 0), ref(f.given, 1)],
        [{ kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] }],
      );
    const registry: RuleRegistry = [...f.registry, { ...metricPythagoras, id: 'metric.pythagoras-converse' }];
    const plain = checkedTeachingQuality(f.snapshot, f.proof, registry);
    expect(plain.features).toMatchObject({ general: 0, exterior: 0 });
    const once = [f.given, f.computed, converse('B')],
      twice = [...once, converse('C')];
    const one = checkedTeachingQuality(f.snapshot, { ...f.proof, applications: once }, registry),
      two = checkedTeachingQuality(f.snapshot, { ...f.proof, applications: twice }, registry);
    expect([one.features.general, two.features.general]).toEqual([1, 1]);
    expect(scoreTeachingQuality(one, TEACHING_WEIGHTS)!.score - scoreTeachingQuality(one, { ...TEACHING_WEIGHTS, general: 0 })!.score).toBe(
      TEACHING_WEIGHTS.general,
    );
    expect(SECTION_TEACHING_WEIGHTS).toMatchObject({ general: 0, exterior: 0, ideas: TEACHING_WEIGHTS.ideas });
  });
  it('never rewards an identity wrapper or hides the summation work of a polygon fan', () => {
    const f = fixture(),
      triangle = ['A', 'B', 'C'] as const;
    const identity = application(
      f.snapshot,
      { kind: 'section.area-fan', cycle: triangle, triangles: [triangle] },
      [ref(f.computed)],
      [{ kind: 'polygon-area-sq', cycle: triangle, value: q('1/4') }],
    );
    const proof = { ...f.proof, root: ref(identity), applications: [...f.proof.applications, identity] };
    expect(checkedTeachingQuality(f.snapshot, proof, f.registry).features).toEqual(
      checkedTeachingQuality(f.snapshot, f.proof, f.registry).features,
    );
    for (const count of [2, 3, 5, 8]) {
      // Isolated arithmetic fixture: the geometric triangulation is checked separately by the theorem rules.
      const total = application(
        f.snapshot,
        { kind: 'section.area-fan', cycle: triangle, triangles: Array.from({ length: count }, () => triangle) },
        Array.from({ length: count }, () => ref(f.computed)),
        [{ kind: 'polygon-area-sq', cycle: triangle, value: q(String(count * count) + '/4') }],
      );
      const work = checkedTeachingArithmeticWork(f.snapshot, [...f.proof.applications, total], ref(total));
      expect(work.unknown).toEqual([]);
      expect(work.operations).toBeGreaterThanOrEqual(count);
    }
  });
  it('leaves the frozen arithmetic control unchanged and audits rectangle products in the new ledger', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} }),
      given = application(
        snapshot,
        { kind: 'source.admit', source: 'a' },
        [],
        [
          { kind: 'length-sq', segment: ['A', 'B'], value: q('9') },
          { kind: 'length-sq', segment: ['B', 'C'], value: q('16') },
        ],
      );
    const area = application(
      snapshot,
      { kind: 'section.area-rectangle', cycle: ['A', 'B', 'C', 'D'] },
      [ref(given, 0), ref(given, 1)],
      [{ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C', 'D'], value: q('144') }],
    );
    expect(checkedArithmeticWork(snapshot, [given, area], ref(area)).unknown).toContain('section.area-rectangle');
    expect(checkedTeachingArithmeticWork(snapshot, [given, area], ref(area))).toMatchObject({
      manifest: 'school-operation-dag-v3',
      unknown: [],
    });
  });
  it('keeps unknown arithmetic and unsupported techniques ineligible instead of treating them as free', () => {
    const f = fixture(),
      app = {
        ...f.computed,
        rule: 'length.cosine' as const,
        binding: { kind: 'length.cosine' as const, at: 'A', first: 'B', second: 'C' },
      };
    const registry = [...f.registry, { ...metricPythagoras, id: 'length.cosine' as const }];
    const quality = checkedTeachingQuality(f.snapshot, { ...f.proof, applications: [f.given, app], root: ref(app) }, registry);
    expect(quality.status).toBe('incomplete');
    expect(quality.unknown).toContain('arithmetic:length.cosine');
    expect(scoreTeachingQuality(quality, TEACHING_WEIGHTS)).toBeNull();
  });
  it('audits signed Menelaus shares in both orientations across interior and exterior cases', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    for (const [m, n, value] of [
      ['1/4', '1/4', '9/8'],
      ['1/3', '1/3', '4/3'],
      ['2/3', '2/3', '-1/3'],
    ])
      for (const reversed of [false, true]) {
        const given = application(
          snapshot,
          { kind: 'source.admit', source: 'ratios' },
          [],
          [
            {
              kind: 'division',
              point: 'P',
              a: reversed ? 'B' : 'A',
              b: reversed ? 'A' : 'B',
              t: reversed ? q(m === '1/4' ? '3/4' : m === '1/3' ? '2/3' : '1/3') : q(m),
            },
            { kind: 'division', point: 'Q', a: 'B', b: 'C', t: q(n) },
          ],
        );
        const computed = application(
          snapshot,
          { kind: 'section.menelaus', triangle: ['A', 'B', 'C'], first: 'P', second: 'Q', target: 'T' },
          [ref(given, 0), ref(given, 1)],
          [{ kind: 'division', point: 'T', a: 'C', b: 'A', t: q(value) }],
        );
        const work = checkedTeachingArithmeticWork(snapshot, [given, computed], ref(computed));
        expect(work.unknown).toEqual([]);
        expect(work.operations).toBeGreaterThan(0);
        expect(checkedArithmeticWork(snapshot, [given, computed], ref(computed)).unknown).toContain('section.menelaus');
      }
  });
  it('accounts for nested source divisions and inversely isolates a retained endpoint', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    for (const [first, second, value] of [
      ['1/2', '1/2', '3/4'],
      ['1/4', '1/3', '1/2'],
      ['2/3', '3/5', '13/15'],
    ]) {
      const given = application(
        snapshot,
        { kind: 'source.admit', source: 'ratios' },
        [],
        [
          { kind: 'division', point: 'O', a: 'A', b: 'C', t: q(first) },
          { kind: 'division', point: 'P', a: 'O', b: 'C', t: q(second) },
        ],
      );
      const binding = {
        kind: 'section.division-solve' as const,
        equations: [
          { point: 'O', a: 'A', b: 'C' },
          { point: 'P', a: 'O', b: 'C' },
        ] as const,
        target: { point: 'P', a: 'A', b: 'C' },
      };
      const computed = application(
        snapshot,
        binding,
        [ref(given, 0), ref(given, 1)],
        [{ kind: 'division', ...binding.target, t: q(value) }],
      );
      const work = checkedTeachingArithmeticWork(snapshot, [given, computed], ref(computed));
      expect(work.unknown).toEqual([]);
      expect(work.operations).toBeGreaterThan(0);
      expect(checkedArithmeticWork(snapshot, [given, computed], ref(computed)).unknown).toContain('section.division-solve');
      const inverse = application(
        snapshot,
        { ...binding, target: { point: 'A', a: 'O', b: 'C' } },
        [ref(given, 0), ref(given, 1)],
        [{ kind: 'division', point: 'A', a: 'O', b: 'C', t: q(first === '1/2' ? '-1' : first === '1/4' ? '-1/3' : '-2') }],
      );
      expect(checkedTeachingArithmeticWork(snapshot, [given, inverse], ref(inverse)).unknown).toEqual([]);
    }
  });
  it('retains reciprocal and sign work for composed directed scales', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    for (const reverse of [false, true]) {
      const given = application(
        snapshot,
        { kind: 'source.admit', source: 'ratios' },
        [],
        [
          { kind: 'directed-scale', first: ['A', 'B'], second: ['C', 'D'], scale: q('2') },
          { kind: 'directed-scale', first: ['E', 'F'], second: ['C', 'D'], scale: q('3') },
        ],
      );
      const computed = application(
        snapshot,
        { kind: 'section.scale-compose', first: reverse ? ['B', 'A'] : ['A', 'B'], via: ['C', 'D'], second: ['E', 'F'] },
        [ref(given, 0), ref(given, 1)],
        [{ kind: 'directed-scale', first: reverse ? ['B', 'A'] : ['A', 'B'], second: ['E', 'F'], scale: q(reverse ? '-2/3' : '2/3') }],
      );
      const work = checkedTeachingArithmeticWork(snapshot, [given, computed], ref(computed));
      expect(work.unknown).toEqual([]);
      expect(work.operations).toBe(reverse ? 3 : 2);
    }
  });
  it('accounts for every regular-hexagon side altitude independently of carrier orientation', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} }),
      cycle = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
    const given = application(
      snapshot,
      { kind: 'source.admit', source: 'edge' },
      [],
      [{ kind: 'length-sq', segment: ['A', 'B'], value: q('9') }],
    );
    for (let side = 0; side < 6; side++)
      for (let offset = 2; offset < 6; offset++)
        for (const reverse of [false, true]) {
          const ends = [cycle[side], cycle[(side + 1) % 6]] as [string, string];
          const vertex = cycle[(side + offset) % 6];
          const computed = application(
            snapshot,
            { kind: 'regular.side-altitude', cycle, vertex, side: reverse ? [ends[1], ends[0]] : ends, foot: 'H' },
            [ref(given)],
            [{ kind: 'length-sq', segment: [vertex, 'H'], value: q(offset === 2 || offset === 5 ? '27/4' : '27') }],
          );
          expect(checkedTeachingArithmeticWork(snapshot, [given, computed], ref(computed)).unknown).toEqual([]);
        }
  });
  it('ignores source point names and provenance ids while retaining distinct point identities and sharing', () => {
    const f = fixture(),
      mapping = { A: 'First point', B: 'Second point', C: 'Third point', D: 'Fourth point', base: 'carrier' } as Record<string, string>;
    const rename = (value: unknown): any =>
      typeof value === 'string'
        ? (mapping[value] ?? value)
        : Array.isArray(value)
          ? value.map(rename)
          : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value).map(([k, v]) => [mapping[k] ?? k, rename(v)]))
            : value;
    const snapshot = freezeSnapshot(rename({ ...f.snapshot, id: undefined }));
    const apps = f.proof.applications.map((app, at) => ({
      ...rename(app),
      snapshot: snapshot.id,
      id: 'opaque-' + at,
      premises: app.premises.map((r) => ({ ...r, app: 'opaque-' + f.proof.applications.findIndex((a) => a.id === r.app) })),
    })) as Application[];
    const proof = { ...f.proof, snapshot: snapshot.id, applications: apps, root: { ...ref(apps[1]), app: apps[1].id } };
    expect(teachingProofSignature(snapshot, proof)).toBe(teachingProofSignature(f.snapshot, f.proof));
    expect(() => teachingProofSignature(f.snapshot, proof)).toThrow('snapshot');
  });
});
