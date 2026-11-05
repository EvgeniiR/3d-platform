import { describe, expect, it } from 'vitest';
import { LIBRARY, findLibraryTask } from '../../tasks/library';
import { radAdd, radEq, radMulRat } from '../../math/rad';
import { q } from './references.fixtures';
import { TASK_SPECS } from '../types';
import { TEMPLATES } from '../../model/templates';
import { rat } from '../../math/rational';
import { TEACHER_REFERENCES } from './references';
import { validateReference } from './references.validation';
import { referenceCoverage, referenceCoverageGaps } from './references.coverage';
import { PART_REFERENCES } from './references.parts';
import { PERPENDICULAR_REFERENCES } from './references.perpendicular';
import { DISTANCE_COMPLETION_REFERENCES } from './references.distances';

const sourceOf = (task: string) => {
  const source = findLibraryTask(task);
  if (!source) throw new Error(`Missing reference source ${task}`);
  return source;
};

/**
 * Reference rows for pairs the book does not advertise: the measurement of a refused or unadvertised pair is a target for the benchmark
 * (`baseline.regression.test.ts` counts a reference only where the pair answers), not an offered identity.
 * The first two stay outside the advertised methods (`advertisedMethods.test.ts`); the others are references for proofs the geometric and volume methods no longer find.
 */
const UNADVERTISED_REFERENCES = new Set([
  'supplement1-tetrahedron-proof-face-centre-cevians/synthetic',
  'supplement1-prism-face-centres-triangle/synthetic',
  'school-box-distance-diagonal-plane/synthetic',
  'school-prism3-oblique-plane-distance/volume',
  'school-pyramid4-far-vertex-face-distance/synthetic',
  'school-pyramid3-vertex-face-distance/volume',
  'school-pyramid4-trapezoid-section/synthetic',
  'school-pyramid6-parallel-section/synthetic',
  'school-trapezoid-prism-volume/synthetic',
  'supplement1-tetrahedron-face-centres-volume/synthetic',
]);

describe('complete typed reference answers', () => {
  it('appends the remaining distance preferences without moving the foundation', () => {
    const pairs = (references: readonly { task: string; method: string }[]) => references.map(({ task, method }) => `${task}/${method}`);
    expect(pairs(DISTANCE_COMPLETION_REFERENCES)).toEqual([
      'school-box-vertex-base-line/synthetic',
      'school-tetrahedron-half-edge-height/synthetic',
      'school-pyramid3-vertex-face-distance/synthetic',
    ]);
    const start = TEACHER_REFERENCES.findIndex((reference) => reference.task === DISTANCE_COMPLETION_REFERENCES[0].task);
    expect(pairs(TEACHER_REFERENCES.slice(start, start + DISTANCE_COMPLETION_REFERENCES.length))).toEqual(
      pairs(DISTANCE_COMPLETION_REFERENCES),
    );
  });
  it('has unique pairs whose cached solved identities are still offered by the current source', () => {
    expect(new Set(TEACHER_REFERENCES.map(({ task, method }) => `${task}/${method}`)).size).toBe(TEACHER_REFERENCES.length);
    const inventory = referenceCoverage(TEACHER_REFERENCES);
    // The exception list names only pairs that exist and are really not offered.
    for (const pair of UNADVERTISED_REFERENCES) {
      const [task, method] = pair.split('/');
      const group = inventory.find((row) => row.method === method && row.references.includes(task));
      expect(group, pair).toBeDefined();
      expect(group!.eligibleTasks, pair).not.toContain(task);
    }
    for (const group of inventory) {
      expect(group.cachedTasksMissingFromSource).toEqual([]);
      expect(group.sourceKindMismatches).toEqual([]);
      // A cached group may have nothing offered only when its references are exactly the unadvertised pairs.
      if (group.eligibleTasks.length === 0)
        expect(group.references.every((task) => UNADVERTISED_REFERENCES.has(`${task}/${group.method}`))).toBe(true);
      for (const task of group.references)
        if (!UNADVERTISED_REFERENCES.has(`${task}/${group.method}`)) expect(group.eligibleTasks).toContain(task);
    }
  });
  for (const reference of TEACHER_REFERENCES.slice(64)) {
    it(`${reference.task}/${reference.method}: validates exact answer and selected intermediates without reading an oracle or prose`, () => {
      const checks = validateReference(reference);
      expect(checks.filter(({ role }) => role === 'answer')).toHaveLength(1);
      expect(checks.some(({ role }) => role === 'intermediate')).toBe(true);
      expect(checks.filter(({ holds }) => !holds)).toEqual([]);
      const source = {
        ...sourceOf(reference.task),
        get expected(): string {
          throw new Error('Book answer read');
        },
        get expectedText(): string {
          throw new Error('Book answer read');
        },
      };
      expect(
        validateReference(
          { ...reference, teacherSteps: ['Unverified prose.'], keyRules: [], expected: { ...reference.expected, tex: 'Unparsed text' } },
          source,
        ),
      ).toEqual(checks);
      expect(reference.provenance.status).toBe('agent-drafted/unreviewed');
      expect(reference.validation).toMatchObject({
        proofReplay: 'not-implemented',
        pedagogy: 'unreviewed',
        scope: 'answer-and-selected-intermediates',
      });
    });
  }
  it('keeps a true verdict distinct from a numeric magnitude and detects its negation', () => {
    for (const reference of TEACHER_REFERENCES) {
      if (reference.expected.quantity !== 'verdict') continue;
      expect('squared' in reference.expected).toBe(false);
      expect(
        validateReference({ ...reference, expected: { ...reference.expected, holds: !reference.expected.holds } }).filter(
          ({ role, holds }) => role === 'answer' && !holds,
        ),
      ).toHaveLength(1);
    }
  });
  it('detects coincident objects substituted into strict parallelism', () => {
    for (const reference of TEACHER_REFERENCES) {
      const source = sourceOf(reference.task);
      if (reference.expected.quantity !== 'verdict') continue;
      const slots =
        reference.expected.predicate === 'prove-lines-parallel'
          ? { ...source.slots, l2: source.slots.l1 }
          : reference.expected.predicate === 'prove-planes-parallel'
            ? { ...source.slots, plane2: source.slots.plane1 }
            : reference.expected.predicate === 'prove-line-plane-parallel'
              ? { ...source.slots, line: ['D', 'D1'] }
              : null;
      if (slots)
        expect(validateReference(reference, { ...source, slots }).some(({ role, holds }) => role === 'answer' && !holds)).toBe(true);
    }
  });
  it('checks each concurrency share against its corresponding directed segment', () => {
    for (const reference of TEACHER_REFERENCES) {
      if (reference.expected.quantity !== 'concurrency') continue;
      for (let i = 0; i < 3; i++) {
        const shares = [...reference.expected.shares] as [
          (typeof reference.expected.shares)[0],
          (typeof reference.expected.shares)[0],
          (typeof reference.expected.shares)[0],
        ];
        shares[i] = radMulRat(shares[i], rat(1, 2));
        expect(
          validateReference({ ...reference, expected: { ...reference.expected, shares } }).some(
            ({ role, holds }) => role === 'answer' && !holds,
          ),
        ).toBe(true);
      }
    }
  });
  it('accepts nonzero rescaling of a plane equation and rejects wrong constants or frames', () => {
    for (const reference of TEACHER_REFERENCES) {
      if (reference.expected.quantity !== 'plane') continue;
      const expected = reference.expected;
      for (const scale of [rat(-3), rat(1, 7), rat(2)]) {
        const coefficients = expected.coefficients.map((value) => radMulRat(value, scale)) as unknown as typeof expected.coefficients;
        expect(validateReference({ ...reference, expected: { ...expected, coefficients } }).every(({ holds }) => holds)).toBe(true);
      }
      const coefficients = [...expected.coefficients] as [
        (typeof expected.coefficients)[0],
        (typeof expected.coefficients)[0],
        (typeof expected.coefficients)[0],
        (typeof expected.coefficients)[0],
      ];
      coefficients[3] = radMulRat(coefficients[3], rat(2));
      expect(
        validateReference({ ...reference, expected: { ...expected, coefficients } }).some(({ role, holds }) => role === 'answer' && !holds),
      ).toBe(true);
      expect(
        validateReference({ ...reference, expected: { ...expected, frame: { ...expected.frame, origin: 'B' } } }).some(
          ({ role, holds }) => role === 'answer' && !holds,
        ),
      ).toBe(true);
    }
  });
});

describe('additional distance source sensitivity', () => {
  const differentPoint = new Map([
    ['school-box-vertex-base-line', 'A'],
    ['school-tetrahedron-half-edge-height', 'D'],
    ['school-pyramid3-vertex-face-distance', 'B'],
  ]);
  for (const draft of DISTANCE_COMPLETION_REFERENCES) {
    const reference = TEACHER_REFERENCES.find(({ task, method }) => task === draft.task && method === draft.method)!;
    it(`${reference.task}: detects a changed requested point and source dimensions`, () => {
      const source = sourceOf(reference.task);
      const wrongPoint = { ...source, slots: { ...source.slots, point: [differentPoint.get(reference.task)!] } };
      expect(validateReference(reference, wrongPoint).filter(({ role, holds }) => role === 'answer' && !holds)).toHaveLength(1);
      for (const dimension of ['a', 'h'].filter((key) => key in source.template.params)) {
        for (const value of ['5', '7', '9']) {
          const resized = { ...source, template: { ...source.template, params: { ...source.template.params, [dimension]: value } } };
          expect(validateReference(reference, resized).some(({ role, holds }) => role === 'answer' && !holds)).toBe(true);
        }
      }
    });
  }
});

describe('construction, classification and directed-cut corruption', () => {
  const fails = (reference: (typeof TEACHER_REFERENCES)[number]) => {
    let rejected = false;
    try {
      rejected = validateReference(reference).some(({ holds }) => !holds);
    } catch (error) {
      rejected = error instanceof Error && error.message.startsWith('Reference validation:');
    }
    expect(rejected).toBe(true);
  };
  it('checks a whole section boundary, its cyclic order, and the claimed shape', () => {
    for (const reference of TEACHER_REFERENCES) {
      const expected = reference.expected;
      if (expected.quantity === 'polygon-kind') {
        fails({ ...reference, expected: { ...expected, kind: 'right-triangle' } });
        fails({ ...reference, expected: { ...expected, boundary: expected.boundary.slice(1) } });
      }
      if (expected.quantity === 'construction' && expected.object.kind === 'sections') {
        const sections = expected.object.sections;
        fails({
          ...reference,
          expected: {
            ...expected,
            object: { kind: 'sections', sections: sections.map((s, i) => (i ? s : { ...s, boundary: s.boundary.slice(1) })) },
          },
        });
        if (sections[0].boundary.length >= 4) {
          const boundary = [...sections[0].boundary];
          [boundary[1], boundary[2]] = [boundary[2], boundary[1]];
          fails({
            ...reference,
            expected: { ...expected, object: { kind: 'sections', sections: [{ ...sections[0], boundary }, ...sections.slice(1)] } },
          });
        }
        if (sections.length === 2)
          fails({ ...reference, expected: { ...expected, object: { kind: 'sections', sections: [sections[0], sections[0]] } } });
      }
    }
  });
  it('requires the selected body vertices and all tetrahedron faces', () => {
    for (const reference of TEACHER_REFERENCES) {
      const expected = reference.expected;
      if (expected.quantity !== 'polyhedron-kind') continue;
      fails({ ...reference, expected: { ...expected, vertices: ['A', 'B', 'C', 'D'] } });
      fails({ ...reference, expected: { ...expected, faces: expected.faces.slice(1) } });
      fails({ ...reference, expected: { ...expected, faces: [expected.faces[0], expected.faces[0], ...expected.faces.slice(2)] } });
      fails({ ...reference, expected: { ...expected, kind: 'cube' } });
    }
  });
  it('requires both projection incidence and direction, and the full line chord', () => {
    for (const reference of TEACHER_REFERENCES) {
      const expected = reference.expected;
      if (expected.quantity !== 'construction') continue;
      const object = expected.object;
      if (object.kind === 'point') {
        // B belongs to the target plane but is not on the projecting line; O is the converse.
        for (const point of ['B', 'O']) fails({ ...reference, expected: { ...expected, object: { ...object, point } } });
      }
      if (object.kind === 'line') {
        fails({ ...reference, expected: { ...expected, object: { ...object, through: 'A' } } });
        fails({ ...reference, expected: { ...expected, object: { ...object, direction: ['A', 'B'] } } });
        fails({ ...reference, expected: { ...expected, object: { ...object, chord: [object.chord[0], { mean: object.chord }] } } });
        expect(
          validateReference({
            ...reference,
            expected: { ...expected, object: { ...object, chord: [object.chord[1], object.chord[0]] } },
          }).every(({ holds }) => holds),
        ).toBe(true);
      }
    }
  });
  it('preserves directed segment divisions and rejects nonunique or external cuts', () => {
    for (const reference of TEACHER_REFERENCES) {
      const source = sourceOf(reference.task);
      if (source.kind !== 'segment-plane-length' && source.kind !== 'segment-plane-ratio') continue;
      // Reversing the segment inverts a ratio, which changes the answer unless the cut is the midpoint (ratio 1:1).
      const midpoint =
        reference.expected.quantity === 'ratio' && 'squared' in reference.expected && radEq(reference.expected.squared, q(1, 1));
      expect(
        validateReference(reference, { ...source, slots: { ...source.slots, from: source.slots.to, to: source.slots.from } }).some(
          ({ role, holds }) => role === 'answer' && !holds,
        ),
        `${reference.task}/${reference.method}`,
      ).toBe(!midpoint);
      if (source.kind === 'segment-plane-length') {
        expect(() => validateReference(reference, { ...source, slots: { ...source.slots, plane: ['B', 'C', 'C1'] } })).toThrow('nonunique');
        expect(() =>
          validateReference(reference, {
            ...source,
            extras: [...(source.extras ?? []), { name: 'Z', def: { kind: 'midpoint', a: 'B', b: 'B1' } }],
            slots: { ...source.slots, to: ['Z'], plane: ['A1', 'B1', 'C1'] },
          }),
        ).toThrow('outside the target segment');
      }
    }
  });
});

describe('coverage closure and remaining task-level gaps', () => {
  it('covers every cached solved group, every offered group and every task kind', () => {
    const gaps = referenceCoverageGaps(TEACHER_REFERENCES);
    expect(gaps.source).toMatchObject({ commit: '3706529', selection: 'status=ok; task/kind/method metadata only' });
    expect(gaps.scope).toMatchObject({ proofReplay: 'not-implemented', pedagogy: 'unreviewed', taskAndTemplateGroupExhaustiveness: false });
    expect(gaps.missingSolvedGroups).toEqual([]);
    // The perpendicularity proofs and the selected-body volumes have their own reference sets and gates
    // (`references.perpendicular.ts`, `references.parts.ts`); the ratio of two bodies is `volume-ratio` in the task table.
    const partKind = (kind: string) => (kind === 'solid-volume-ratio' ? 'volume-ratio' : kind);
    const ownReference = ({ kind, method }: { kind: string; method: string }) =>
      method === 'synthetic' &&
      (PERPENDICULAR_REFERENCES.some(({ question }) => question.kind === kind) ||
        PART_REFERENCES.some(({ question }) => partKind(question.kind) === kind));
    // The one offered group without a reference: the coordinate argument for the ratio of two bodies, which no set covers yet.
    expect(gaps.offeredGroupsWithoutReference.filter((group) => !ownReference(group))).toEqual([
      { kind: 'volume-ratio', method: 'coordinate' },
    ]);
    const kinds = new Set([
      ...TEACHER_REFERENCES.map(({ task }) => sourceOf(task).kind),
      ...PERPENDICULAR_REFERENCES.map(({ question }) => question.kind),
      ...PART_REFERENCES.map(({ question }) => partKind(question.kind)),
    ]);
    expect(TASK_SPECS.map(({ kind }) => kind).filter((kind) => !kinds.has(kind))).toEqual([]);
    expect(referenceCoverage(TEACHER_REFERENCES)).toHaveLength(64);
    // Task/template cross-product gaps are exposed explicitly, rather than implied covered by the group count.
    expect(gaps.offeredPairsWithoutReference.length).toBeGreaterThan(0);
    expect(gaps.templateGroupGaps.length).toBeGreaterThan(0);
    for (const gap of gaps.offeredPairsWithoutReference) {
      expect(sourceOf(gap.task).methods).toContain(gap.method);
      expect(TEACHER_REFERENCES.some(({ task, method }) => task === gap.task && method === gap.method)).toBe(false);
    }
  });
  it('declares remaining templates with current book cases', () => {
    const gaps = referenceCoverageGaps(TEACHER_REFERENCES);
    expect(gaps.templatesWithoutReference).toEqual(['empty']);
    // An entry with a first step of its own (the coordinate-system lesson) is a scene to teach in, not a figure a task is about.
    expect(
      TEMPLATES.filter(({ id, firstStep }) => !firstStep && !LIBRARY.some((task) => task.template.id === id)).map(({ id }) => id),
    ).toEqual([]);
  });
  it('reports a deleted group by identity instead of silently preserving a total', () => {
    const references = TEACHER_REFERENCES.filter(({ task }) => sourceOf(task).kind !== 'plane-equation');
    expect(referenceCoverageGaps(references).missingSolvedGroups).toEqual([{ kind: 'plane-equation', method: 'coordinate' }]);
  });
});

describe('new exact magnitudes and selected assertion sensitivity', () => {
  for (const reference of TEACHER_REFERENCES.slice(64)) {
    it(`${reference.task}/${reference.method}: detects changed selected evidence`, () => {
      const evidence = reference.evidence!;
      for (let i = 0; i < evidence.assertions.length; i++) {
        const assertion = evidence.assertions[i];
        const corrupted =
          'value' in assertion
            ? { ...assertion, value: radAdd(assertion.value, q(1)) }
            : { ...assertion, lines: [assertion.lines[0], [assertion.lines[1][0], assertion.lines[1][0]]] as typeof assertion.lines };
        const checks = validateReference({
          ...reference,
          evidence: { ...evidence, assertions: evidence.assertions.map((value, j) => (i === j ? corrupted : value)) },
        });
        expect(checks.some(({ role, holds }) => role === 'intermediate' && !holds)).toBe(true);
      }
      if ('squared' in reference.expected)
        expect(
          validateReference({ ...reference, expected: { ...reference.expected, squared: radAdd(reference.expected.squared, q(1)) } }).some(
            ({ role, holds }) => role === 'answer' && !holds,
          ),
        ).toBe(true);
    });
  }
  it('does not confuse a coefficient with a π multiple', () => {
    for (const reference of TEACHER_REFERENCES) {
      if (!('squared' in reference.expected)) continue;
      const piPower = reference.expected.piPower === 1 ? undefined : 1;
      expect(
        validateReference({ ...reference, expected: { ...reference.expected, piPower } }).some(
          ({ role, holds }) => role === 'answer' && !holds,
        ),
      ).toBe(true);
    }
  });
  it('recomputes round measures from changed source geometry and refuses unsupported cuts', () => {
    const round = TEACHER_REFERENCES.filter(({ task }) => ['cylinder', 'cone', 'sphere'].includes(sourceOf(task).template.id));
    for (const reference of round) {
      const source = sourceOf(reference.task);
      const changed = { ...source, template: { ...source.template, params: { ...source.template.params, r: '7' } } };
      expect(validateReference(reference, changed).some(({ role, holds }) => role === 'answer' && !holds)).toBe(true);
    }
    const axial = round.find(({ task }) => task === 'school-cone-axial-section')!;
    const source = sourceOf(axial.task);
    expect(() =>
      validateReference(axial, {
        ...source,
        extras: [
          ...(source.extras ?? []),
          { name: 'N', def: { kind: 'on-body', bodyId: 'body-1', surface: 'base', chart: 'positive', u: '0', v: '1' } },
        ],
        slots: { ...source.slots, plane: ['S', 'M', 'N'] },
      }),
    ).toThrow('unsupported oblique round section');
  });
});

it('rejects a degenerate source plane rather than accepting an equation through a repeated point', () => {
  const reference = TEACHER_REFERENCES.find(({ expected }) => expected.quantity === 'plane')!;
  const source = sourceOf(reference.task);
  expect(() => validateReference(reference, { ...source, slots: { ...source.slots, plane: ['B', 'B', 'B'] } })).toThrow('degenerate plane');
});
