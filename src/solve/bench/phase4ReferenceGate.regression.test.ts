import { describe, expect, it } from 'vitest';
import { RAD_ONE, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { vScale, v3int } from '../../math/vec3';
import { TEACHER_REFERENCES } from './references';
import { q } from './references.geometry';
import type { FutureReferenceQuestion, PartReference, PerpendicularReference, PerpendicularReferenceQuestion } from './references.future';
import { PERPENDICULAR_REFERENCES } from './references.perpendicular';
import { PART_REFERENCES } from './references.parts';
import {
  PART_FIXTURES,
  PERPENDICULAR_FIXTURES,
  phase4Coordinates,
  type Phase4Fixture,
  type Phase4Source,
} from './references.phase4-fixtures';
import { referenceHull } from './references.phase4-hull';
import {
  perpendicularTruth,
  validateFutureCost,
  validatePartReference,
  validatePerpendicularReference,
} from './references.phase4-validation';

const fixtures = [...PERPENDICULAR_FIXTURES, ...PART_FIXTURES];
const fixtureFor = (id: string) => {
  const result = fixtures.find((f) => f.id === id);
  if (!result) throw new Error(`Missing fixture ${id}`);
  return result;
};
type Checks = readonly { readonly claim: string; readonly holds: boolean }[];
function accepted(checks: Checks) {
  expect(checks.length).toBeGreaterThan(0);
  expect(checks.filter((c) => !c.holds)).toEqual([]);
}
function rejected(check: () => Checks) {
  let failure = false;
  try {
    failure = check().some((c) => !c.holds);
  } catch {
    failure = true;
  }
  expect(failure).toBe(true);
}
const parts = PART_REFERENCES.find((r) => r.task === 'parts-box-small-remainder')!;
const box = fixtureFor(parts.fixture);
const perp = PERPENDICULAR_REFERENCES.find((r) => r.task === 'perpendicular-box-skew-edges')!;
const perpBox = fixtureFor(perp.fixture);

describe('independent Phase 4 fixtures, pending product integration', () => {
  it('freezes twelve cube/box questions without advertising them in the book aggregator', () => {
    expect(PERPENDICULAR_REFERENCES).toHaveLength(12);
    for (const fixture of PERPENDICULAR_FIXTURES)
      for (const kind of ['prove-lines-perpendicular', 'prove-line-plane-perpendicular', 'prove-planes-perpendicular'])
        expect(PERPENDICULAR_REFERENCES.filter((r) => r.fixture === fixture.id && r.question.kind === kind)).toHaveLength(2);
    const future: readonly FutureReferenceQuestion[] = [...PERPENDICULAR_REFERENCES, ...PART_REFERENCES].map((r) => r.question);
    expect(new Set(future.map((q) => q.kind)).size).toBe(5);
    for (const ref of [...PERPENDICULAR_REFERENCES, ...PART_REFERENCES]) {
      expect(TEACHER_REFERENCES.some((old) => old.task === ref.task)).toBe(false);
      expect(ref.integration).toBe('pending-product-integration');
      expect(ref.provenance.source).toBe('src/solve/bench/references.phase4-fixtures.ts');
      expect(ref.provenance.status).toBe('agent-drafted/unreviewed');
      expect(ref.validation).toEqual({
        truth: 'exact-independent-checks',
        scope: 'answer-and-selected-intermediates',
        proofReplay: 'not-implemented',
        pedagogy: 'unreviewed',
      });
      accepted(validateFutureCost(ref.cost, ref.teacherSteps));
    }
  });
  it.each(PERPENDICULAR_REFERENCES)('$task has independent exact answer and intermediate truth', (ref) =>
    accepted(validatePerpendicularReference(ref, fixtureFor(ref.fixture))),
  );
  it.each(PART_REFERENCES)('$task has independent exact hull and partition truth', (ref) =>
    accepted(validatePartReference(ref, fixtureFor(ref.fixture))),
  );

  it('freezes both full tables including ordered, equal and actual public-context cases', () => {
    for (const id of ['parts-box', 'parts-cube']) {
      const table = PART_REFERENCES.filter((r) => r.fixture === id);
      expect(table.map((r) => r.cost.contexts.map((c) => c.ceiling))).toEqual([
        [3, 5],
        [3, 4],
        [6, 9],
        [7, 11],
        [4, 6],
        [4, 6],
        [0, 1],
      ]);
      expect(table.map((r) => r.teacherSteps.length)).toEqual([1, 1, 2, 3, 2, 2, 1]);
      for (const ref of table) expect(ref.cost.contexts.map((c) => c.context.chapter)).toEqual(['volumes', 'perpendicularity']);
      const ratio = table[1];
      expect(ratio.cost.producers.some((p) => p.rule === 'volume.trirectangular' || p.rule === 'volume.part-scale')).toBe(false);
    }
  });
  it('rejects corrupted cost manifests without asking current solvers to meet future budgets', () => {
    rejected(() =>
      validateFutureCost(
        { ...parts.cost, contexts: parts.cost.contexts.map((c) => ({ ...c, ceiling: c.ceiling + 1 })) },
        parts.teacherSteps,
      ),
    );
    rejected(() =>
      validateFutureCost({ ...parts.cost, producers: [...parts.cost.producers, parts.cost.producers[0]] }, parts.teacherSteps),
    );
    rejected(() =>
      validateFutureCost(
        { ...parts.cost, producers: parts.cost.producers.map((p, i) => (i === 0 ? { ...p, introducedPoints: ['X'] } : p)) },
        parts.teacherSteps,
      ),
    );
    rejected(() => validateFutureCost(parts.cost, [...parts.teacherSteps, 'Uncharged paragraph.']));
  });
});

describe('perpendicular exact truth and authored authority', () => {
  const negatives: readonly PerpendicularReferenceQuestion[] = [
    { kind: 'prove-lines-perpendicular', first: ['A', 'C'], second: ['B', 'D'] },
    { kind: 'prove-line-plane-perpendicular', line: ['A', 'B'], plane: ['A', 'B', 'C'] },
    { kind: 'prove-planes-perpendicular', first: ['A', 'B', 'C'], second: ['A1', 'B1', 'C1'] },
  ];
  it.each(negatives)('checks a false $kind without treating it as a proof premise', (question) => {
    expect(perpendicularTruth(question, perpBox.points)).toBe(false);
    const negative: PerpendicularReference = {
      ...perp,
      question,
      witnesses: [],
      expected: { quantity: 'verdict', predicate: question.kind, holds: false, tex: 'false' },
    };
    accepted(validatePerpendicularReference(negative, perpBox));
    rejected(() => validatePerpendicularReference({ ...negative, expected: { ...negative.expected, holds: true } }, perpBox));
  });
  it('distinguishes unequal rectangle diagonals from square diagonals and keeps skew orthogonality', () => {
    expect(perpendicularTruth(negatives[0], fixtureFor('perpendicular-cube').points)).toBe(true);
    accepted(validatePerpendicularReference(perp, perpBox));
    expect(perp.witnesses.some((w) => w.kind === 'skew')).toBe(true);
  });
  it('does not promote coordinate-only lookalikes or stale native data into source premises', () => {
    const lookalike = { ...perpBox, source: { ...perpBox.source, template: null } };
    expect(perpendicularTruth(perp.question, lookalike.points)).toBe(true);
    rejected(() => validatePerpendicularReference(perp, lookalike));
    rejected(() =>
      validatePerpendicularReference(perp, perpBox, { ...perpBox, source: { ...perpBox.source, dimensions: [q(6), q(9), q(10)] } }),
    );
    rejected(() =>
      validatePerpendicularReference(perp, perpBox, {
        ...perpBox,
        points: { ...perpBox.points, A: perpBox.points.B, B: perpBox.points.A },
      }),
    );
  });
  it('rejects degenerate/missing lines and planes, even when a zero dot product is tempting', () => {
    const bad: readonly PerpendicularReferenceQuestion[] = [
      { kind: 'prove-lines-perpendicular', first: ['A', 'A'], second: ['C', 'C1'] },
      { kind: 'prove-line-plane-perpendicular', line: ['A', 'B'], plane: ['A', 'A', 'D'] },
      { kind: 'prove-planes-perpendicular', first: ['A', 'A', 'A'], second: ['A', 'B', 'C'] },
      { kind: 'prove-lines-perpendicular', first: ['missing', 'A'], second: ['C', 'C1'] },
    ];
    for (const question of bad) expect(() => perpendicularTruth(question, perpBox.points)).toThrow();
  });
  it('checks corrupted witness carriers and predicate tags separately from final truth', () => {
    rejected(() =>
      validatePerpendicularReference({ ...perp, witnesses: [{ kind: 'parallel', first: ['A', 'B'], second: ['A', 'D'] }] }, perpBox),
    );
    rejected(() =>
      validatePerpendicularReference({ ...perp, expected: { ...perp.expected, predicate: 'prove-planes-perpendicular' } }, perpBox),
    );
  });
  it('accepts reversed endpoints, plane orders and renamed native vertices', () => {
    for (const ref of PERPENDICULAR_REFERENCES) {
      const question = ref.question;
      const reversed: PerpendicularReferenceQuestion =
        question.kind === 'prove-lines-perpendicular'
          ? { ...question, first: [question.second[1], question.second[0]], second: [question.first[1], question.first[0]] }
          : question.kind === 'prove-line-plane-perpendicular'
            ? { ...question, line: [question.line[1], question.line[0]], plane: [question.plane[2], question.plane[1], question.plane[0]] }
            : {
                ...question,
                first: [question.second[2], question.second[1], question.second[0]],
                second: [question.first[2], question.first[1], question.first[0]],
              };
      accepted(validatePerpendicularReference({ ...ref, question: reversed }, fixtureFor(ref.fixture)));
    }
    const native = {
      A: 'alpha',
      B: 'beta',
      C: 'gamma',
      D: 'delta',
      A1: 'upper-alpha',
      B1: 'upper-beta',
      C1: 'upper-gamma',
      D1: 'upper-delta',
    };
    const source = { ...perpBox.source, native };
    const renamed = { ...perpBox, source, points: phase4Coordinates(source) };
    const ref: PerpendicularReference = {
      ...perp,
      question: { kind: 'prove-lines-perpendicular', first: ['alpha', 'beta'], second: ['upper-gamma', 'gamma'] },
      witnesses: [{ kind: 'skew', first: ['alpha', 'beta'], second: ['gamma', 'upper-gamma'] }],
    };
    accepted(validatePerpendicularReference(ref, renamed));
  });
});

describe('selected parts, directed shares and strict partition domain', () => {
  it('accepts source order changes and simultaneous role permutations', () => {
    const supplied: Phase4Fixture = {
      ...box,
      source: {
        ...box.source,
        divisions: [...box.source.divisions].reverse().map((d) => ({ ...d, a: d.b, b: d.a, share: radSub(RAD_ONE, d.share) })),
        selections: Object.fromEntries(
          Object.entries(box.source.selections)
            .reverse()
            .map(([id, v]) => [id, [...v].reverse()]),
        ),
      },
      bodies: Object.fromEntries(Object.entries(box.bodies).map(([id, v]) => [id, [...v].reverse()])),
    };
    for (const ref of PART_REFERENCES.filter((r) => r.fixture === box.id)) accepted(validatePartReference(ref, box, supplied));
    const w = parts.partition;
    accepted(
      validatePartReference(
        {
          ...parts,
          partition: { ...w, tetra: ['A', 'A1', 'B', 'D'], cut: ['R', 'P', 'Q'], shares: [w.shares[2], w.shares[0], w.shares[1]] },
        },
        box,
      ),
    );
  });
  it('rejects independently corrupted share, corner, pairing, ratio and squared-answer witnesses', () => {
    const w = parts.partition;
    for (const partition of [
      { ...w, shares: [q(1, 2), q(2, 3), q(1, 4)] as const },
      { ...w, cut: ['P', 'Q', 'C'] as const },
      { ...w, cut: ['P', 'R', 'Q'] as const },
      { ...w, smallWholeRatio: q(1, 576) },
      { ...w, wholeSquared: q(480 * 480) },
    ])
      rejected(() => validatePartReference({ ...parts, partition }, box));
    rejected(() => validatePartReference({ ...parts, expected: { ...parts.expected, squared: q(1, 23) } }, box));
    rejected(() => validatePartReference({ ...parts, question: { kind: 'solid-volume-ratio', numerator: 'H', denominator: 'S' } }, box));
  });
  it('rejects stale authored divisions, missing or stale body selections and cached geometry', () => {
    rejected(() =>
      validatePartReference(parts, box, {
        ...box,
        source: { ...box.source, divisions: box.source.divisions.map((d) => (d.point === 'Q' ? { ...d, share: q(2, 3) } : d)) },
      }),
    );
    rejected(() => validatePartReference(parts, box, { ...box, bodies: { W: box.bodies.W, S: box.bodies.S } }));
    rejected(() => validatePartReference(parts, box, { ...box, bodies: { ...box.bodies, H: box.bodies.W } }));
    rejected(() =>
      validatePartReference(parts, box, {
        ...box,
        source: { ...box.source, selections: { ...box.bodies, H: box.bodies.W } },
        bodies: { ...box.bodies, H: box.bodies.W },
      }),
    );
    rejected(() => validatePartReference(parts, box, { ...box, points: { ...box.points, Q: box.points.R, R: box.points.Q } }));
    const noDivision = { ...box, source: { ...box.source, divisions: [] } };
    rejected(() => validatePartReference(parts, noDivision));
  });
  it.each([q(0), q(1), q(-1, 2), q(3, 2)])('rejects non-strict directed cuts', (share) => {
    for (let at = 0; at < 3; at++) {
      const source: Phase4Source = { ...box.source, divisions: box.source.divisions.map((d, i) => (i === at ? { ...d, share } : d)) };
      const changed = { ...box, source, points: phase4Coordinates(source) };
      rejected(() => validatePartReference(parts, changed));
    }
  });
  it('accepts renamed construction points and selected body ids', () => {
    const names: Record<string, string> = { P: 'cut-one', Q: 'cut-two', R: 'cut-three', W: 'parent', S: 'small', H: 'remainder' };
    const rename = (id: string) => names[id] ?? id;
    const source: Phase4Source = {
      ...box.source,
      divisions: box.source.divisions.map((d) => ({ ...d, point: rename(d.point) })),
      selections: Object.fromEntries(Object.entries(box.source.selections).map(([id, v]) => [rename(id), v.map(rename)])),
    };
    const renamed = { ...box, source, points: phase4Coordinates(source), bodies: source.selections };
    const reference: PartReference = {
      ...parts,
      question: { kind: 'solid-volume-ratio', numerator: 'small', denominator: 'remainder' },
      partition: { ...parts.partition, cut: ['cut-one', 'cut-two', 'cut-three'], whole: 'parent', small: 'small', remainder: 'remainder' },
    };
    accepted(validatePartReference(reference, renamed));
  });
  it('validates positive scaling on exact hulls with cubic volumes and invariant ordered ratios', () => {
    const original = referenceHull(box.bodies.H, box.points).volume;
    for (const factor of [q(1, 3), q(1, 2), q(1), q(2), q(3)]) {
      const source: Phase4Source = {
        ...box.source,
        dimensions: [
          radMul(box.source.dimensions[0], factor),
          radMul(box.source.dimensions[1], factor),
          radMul(box.source.dimensions[2], factor),
        ],
      };
      const changed = { ...box, source, points: phase4Coordinates(source) };
      const cube = radMul(radSquare(factor), factor);
      expect(radEq(referenceHull(box.bodies.H, changed.points).volume, radMul(original, cube))).toBe(true);
      accepted(
        validatePartReference(
          { ...parts, partition: { ...parts.partition, wholeSquared: radMul(parts.partition.wholeSquared, radSquare(cube)) } },
          changed,
        ),
      );
      for (const [id, p] of Object.entries(box.points)) expect(changed.points[id]).toEqual(vScale(p, factor));
    }
  });
  it('independently finds triangular and quadrilateral remainder facets and rejects invalid hulls', () => {
    const hull = referenceHull(box.bodies.H, box.points);
    expect(hull.faces.map((f) => f.length).sort()).toEqual([3, 3, 4, 4, 4]);
    expect(radEq(hull.volume, q(230, 3))).toBe(true);
    expect(() => referenceHull(['A', 'B', 'C', 'D'], box.points)).toThrow();
    expect(() => referenceHull(['A', 'B', 'D', 'A'], box.points)).toThrow();
    expect(() => referenceHull(['A', 'B', 'D', 'missing'], box.points)).toThrow();
    expect(() => referenceHull([...box.bodies.W, 'inside'], { ...box.points, inside: v3int(1, 1, 1) })).toThrow();
    expect(() => referenceHull([...box.bodies.W, 'P'], box.points)).toThrow();
  });
});
