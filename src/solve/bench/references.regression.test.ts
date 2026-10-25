import { describe, expect, it } from 'vitest';
import { radAdd, radFromInt, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { findLibraryTask, type LibraryTask } from '../../tasks/library';
import { referenceSteps, TEACHER_REFERENCES, type TeacherReference } from './references';
import { validateReference } from './references.validation';

const FOUNDATION_REFERENCES = TEACHER_REFERENCES.slice(0, 64).map((reference) => {
  if (!('squared' in reference.expected)) throw new Error('The original numeric foundation must retain its API');
  return { ...reference, expected: reference.expected };
});

function sourceOf(reference: TeacherReference): LibraryTask {
  const source = findLibraryTask(reference.task);
  if (!source) throw new Error(`Missing source task: ${reference.task}`);
  return source;
}

describe('independent teacher reference corpus', () => {
  it('has unique task/method pairs, at least the sixty-four of the foundation, including both pilot problems and angle/section coverage', () => {
    expect(FOUNDATION_REFERENCES.length).toBeGreaterThanOrEqual(64);
    expect(new Set(FOUNDATION_REFERENCES.map(({ task, method }) => `${task}/${method}`)).size).toBe(FOUNDATION_REFERENCES.length);
    for (const task of ['school-pyramid4-far-vertex-face-distance', 'school-prism3-oblique-plane-distance']) {
      expect(
        FOUNDATION_REFERENCES.filter((reference) => reference.task === task)
          .map(({ method }) => method)
          .sort(),
      ).toEqual(['synthetic', 'volume']);
    }
    expect(FOUNDATION_REFERENCES.some(({ task }) => task === 'cube-line-plane')).toBe(true);
    expect(FOUNDATION_REFERENCES.some(({ task }) => task === 'cube-section-triangle')).toBe(true);
  });

  it('weights distances, angles and sections while covering fourteen kinds and twelve polyhedral templates', () => {
    const kinds = FOUNDATION_REFERENCES.map((reference) => sourceOf(reference).kind);
    expect(kinds.filter((kind) => kind.startsWith('distance-'))).toHaveLength(22);
    expect(kinds.filter((kind) => kind.startsWith('angle-') || kind === 'dihedral-edge')).toHaveLength(13);
    expect(kinds.filter((kind) => kind === 'section')).toHaveLength(15);
    expect(new Set(kinds).size).toBe(14);
    expect(new Set(FOUNDATION_REFERENCES.map(({ task }) => task)).size).toBe(49);
    expect([...new Set(FOUNDATION_REFERENCES.map((reference) => sourceOf(reference).template.id))].sort()).toEqual([
      'box',
      'cube',
      'general-prism',
      'general-tetrahedron',
      'general-triangular-pyramid',
      'octahedron',
      'parallelepiped',
      'parallelogram-pyramid',
      'prism',
      'pyramid',
      'tetrahedron',
      'trapezoid-prism',
    ]);
    expect(
      Object.fromEntries(
        ['synthetic', 'coordinate', 'volume', 'traces'].map((method) => [
          method,
          FOUNDATION_REFERENCES.filter((reference) => reference.method === method).length,
        ]),
      ),
    ).toEqual({ synthetic: 42, coordinate: 12, volume: 7, traces: 3 });
    for (const n of ['3', '6', '8', '12'])
      expect(
        FOUNDATION_REFERENCES.some((reference) => {
          const { template } = sourceOf(reference);
          return template.id === 'prism' && template.params.n === n;
        }),
      ).toBe(true);
  });

  it('checks draft mathematics independently of the currently advertised methods', () => {
    const reference = TEACHER_REFERENCES.find((item) => item.task === 'supplement1-prism-face-centres-triangle')!;
    const source = sourceOf(reference);
    expect(source.methods).not.toContain(reference.method);
    const checks = validateReference(reference);
    expect(checks.filter((check) => !check.holds)).toEqual([]);
    const assertion = reference.evidence!.assertions.find((item) => 'value' in item)!;
    if (!('value' in assertion)) throw Error('Missing independent metric witness');
    const corrupted = {
      ...reference,
      evidence: {
        ...reference.evidence!,
        assertions: reference.evidence!.assertions.map((item) =>
          item === assertion ? { ...assertion, value: radAdd(assertion.value, radFromInt(1)) } : item,
        ),
      },
    };
    expect(validateReference(corrupted).some((check) => !check.holds)).toBe(true);
  });

  it('preserves the original twelve fixture identities and order', () => {
    expect(FOUNDATION_REFERENCES.slice(0, 12).map(({ task, method }) => `${task}/${method}`)).toEqual([
      'school-pyramid4-far-vertex-face-distance/synthetic',
      'school-pyramid4-far-vertex-face-distance/volume',
      'school-prism3-oblique-plane-distance/synthetic',
      'school-prism3-oblique-plane-distance/volume',
      'cube-distance-point-plane/synthetic',
      'cube-distance-point-plane/volume',
      'school-box-distance-diagonal-plane/synthetic',
      'school-box-distance-intercepts/volume',
      'school-pyramid4-centre-face-distance/synthetic',
      'school-prism3-distance-side-face/synthetic',
      'cube-line-plane/synthetic',
      'cube-section-triangle/synthetic',
    ]);
  });

  for (const reference of FOUNDATION_REFERENCES) {
    describe(`${reference.task}/${reference.method}`, () => {
      it('has explicit unreviewed provenance and derives its count from the teaching paragraphs', () => {
        expect(reference.provenance).toMatchObject({ status: 'agent-drafted/unreviewed', basis: 'task-definitions' });
        expect(reference.validation).toEqual({
          truth: 'exact-independent-checks',
          scope: 'answer-and-selected-intermediates',
          proofReplay: 'not-implemented',
          pedagogy: 'unreviewed',
        });
        expect(reference.teacherSteps.every((step) => step.trim().length > 0)).toBe(true);
        expect(referenceSteps(reference)).toBe(reference.teacherSteps.length);
        expect(referenceSteps({ teacherSteps: [...reference.teacherSteps, 'An additional teaching paragraph.'] })).toBe(
          referenceSteps(reference) + 1,
        );
        expect(reference.keyRules.length).toBeGreaterThan(0);
        expect(reference.expected.tex.length).toBeGreaterThan(0);
        expect('steps' in reference).toBe(false);
      });

      it('checks the answer and selected intermediate geometry exactly without calling solve', () => {
        const checks = validateReference(reference);
        expect(checks.filter(({ role }) => role === 'answer')).toHaveLength(1);
        expect(checks.some(({ role }) => role === 'intermediate')).toBe(true);
        expect(checks.filter(({ holds }) => !holds)).toEqual([]);
      });

      it('does not use task-book expected values, presentation text, or diagnostic rule names as truth', () => {
        const original = sourceOf(reference);
        const source = {
          ...original,
          get expected(): string {
            throw new Error('Book answer accessed');
          },
          get expectedText(): string {
            throw new Error('Book answer text accessed');
          },
        };
        const unparsed = {
          ...reference,
          teacherSteps: ['Deliberately false prose.'],
          expected: { ...reference.expected, tex: 'not a formula' },
          keyRules: [],
        };
        expect(validateReference(unparsed, source)).toEqual(validateReference(reference));
        expect(original.expected).not.toBe('deliberately false');
      });

      it('rejects a corrupted exact reference answer', () => {
        const corrupt = { ...reference, expected: { ...reference.expected, squared: radAdd(reference.expected.squared, radFromInt(1)) } };
        expect(validateReference(corrupt).filter(({ role, holds }) => role === 'answer' && !holds)).toHaveLength(1);
      });

      if (reference.evidence)
        it('rejects each corrupted numeric intermediate without changing the answer', () => {
          const evidence = reference.evidence!;
          for (const [index, assertion] of evidence.assertions.entries()) {
            if (!('value' in assertion)) continue;
            for (const delta of [rat(-1, 7), rat(1, 1000), rat(3, 2)]) {
              const assertions = evidence.assertions.map((item, i) =>
                i === index ? { ...assertion, value: radAdd(assertion.value, radFromRat(delta)) } : item,
              );
              const checks = validateReference({ ...reference, evidence: { ...evidence, assertions } });
              expect(
                checks.filter(({ role, holds }) => role === 'intermediate' && !holds),
                assertion.claim,
              ).toHaveLength(1);
              expect(checks.filter(({ role, holds }) => role === 'answer' && !holds)).toEqual([]);
            }
          }
        });

      it('detects changed source dimensions instead of certifying the old draft', () => {
        const original = sourceOf(reference);
        const dimensions = ['a', 'h'].filter((key) => key in original.template.params);
        expect(
          dimensions.some((dimension) => {
            const resized = { ...original, template: { ...original.template, params: { ...original.template.params, [dimension]: '7' } } };
            return validateReference(reference, resized).some(({ holds }) => !holds);
          }),
        ).toBe(true);
      });
    });
  }

  it('retains dihedral orientation even when the squared cosine is unchanged', () => {
    for (const reference of FOUNDATION_REFERENCES.filter((item) => sourceOf(item).kind === 'dihedral-edge')) {
      for (const cosineSign of [-1, 0, 1, undefined] as const) {
        if (cosineSign === reference.expected.cosineSign) continue;
        const checks = validateReference({ ...reference, expected: { ...reference.expected, cosineSign } });
        expect(checks.filter(({ role, holds }) => role === 'answer' && !holds)).toHaveLength(1);
        expect(checks.some(({ holds, claim }) => !holds && claim.includes('cosine sign'))).toBe(true);
      }
    }
  });

  it('checks section completeness and cyclic order, allowing either orientation and every starting corner', () => {
    for (const reference of FOUNDATION_REFERENCES.filter((item) => item.evidence?.section)) {
      const evidence = reference.evidence!;
      const corners = evidence.section!;
      for (let start = 0; start < corners.length; start++) {
        const rotated = [...corners.slice(start), ...corners.slice(0, start)];
        for (const section of [rotated, [...rotated].reverse()]) {
          expect(validateReference({ ...reference, evidence: { ...evidence, section } }).filter(({ holds }) => !holds)).toEqual([]);
        }
      }
      for (let index = 0; index < corners.length; index++) {
        const corruptions = [[...corners, corners[index]]];
        if (corners.length > 3) corruptions.push(corners.filter((_, i) => i !== index));
        for (const section of corruptions) {
          expect(
            validateReference({ ...reference, evidence: { ...evidence, section } }).some(
              ({ role, holds }) => role === 'construction' && !holds,
            ),
          ).toBe(true);
        }
      }
      if (corners.length > 3) {
        const section = [corners[0], corners[2], corners[1], ...corners.slice(3)];
        expect(
          validateReference({ ...reference, evidence: { ...evidence, section } }).some(
            ({ claim, holds }) => claim.includes('strictly convex') && !holds,
          ),
        ).toBe(true);
      }
    }
  });

  it('rejects an incorrect common-perpendicular construction over a range of edge shares', () => {
    const reference = FOUNDATION_REFERENCES.find(({ task, method }) => task === 'cube-distance-skew' && method === 'synthetic')!;
    const evidence = reference.evidence!;
    for (let numerator = -3; numerator <= 6; numerator++) {
      if (numerator === 2) continue;
      const constructions = evidence.constructions!.map((construction) =>
        construction.name === 'P' ? { ...construction, at: { along: ['A', 'B1', radFromRat(rat(numerator, 3))] as const } } : construction,
      );
      const checks = validateReference({ ...reference, evidence: { ...evidence, constructions } });
      expect(checks.some(({ role, holds }) => role === 'intermediate' && !holds)).toBe(true);
      expect(checks.filter(({ role, holds }) => role === 'answer' && !holds)).toEqual([]);
    }
  });

  it('rejects empty evidence, wrong kinds, unknown points, degenerate lines and unsupported section targets', () => {
    const reference = FOUNDATION_REFERENCES.find(({ task }) => task === 'cube-distance-point-line')!;
    const evidence = reference.evidence!;
    const source = sourceOf(reference);
    expect(() => validateReference({ ...reference, evidence: { ...evidence, assertions: [] } })).toThrow('empty evidence');
    expect(() => validateReference({ ...reference, evidence: { ...evidence, assumptions: [] } })).toThrow('empty evidence');
    expect(() => validateReference(reference, { ...source, kind: 'segment-length' })).toThrow('kind mismatch');
    expect(() => validateReference(reference, { ...source, slots: { ...source.slots, point: ['Missing'] } })).toThrow(
      'Reference validation:',
    );
    expect(() => validateReference(reference, { ...source, slots: { ...source.slots, line: ['B', 'B'] } })).toThrow('degenerate line');
    expect(() => validateReference({ ...reference, expected: { ...reference.expected, quantity: 'ratio' } })).toThrow(
      'quantity kind mismatch',
    );
    const section = FOUNDATION_REFERENCES.find((item) => item.evidence?.section)!;
    const sectionSource = sourceOf(section);
    expect(() => validateReference(section, { ...sectionSource, slots: { ...sectionSource.slots, target: ['body-1'] } })).toThrow(
      'Reference validation:',
    );
  });

  it('checks a changed requested point independently of the construction recipe', () => {
    const reference = FOUNDATION_REFERENCES.find(({ task }) => task === 'school-pyramid4-far-vertex-face-distance')!;
    const source = sourceOf(reference);
    const wrongPoint = { ...source, slots: { ...source.slots, point: ['A'] } };
    const checks = validateReference(reference, wrongPoint);
    expect(checks.filter(({ role, holds }) => role === 'answer' && !holds)).toHaveLength(1);
    expect(checks.filter(({ role, holds }) => role !== 'answer' && !holds)).toEqual([]);
  });

  it('rejects a changed cutting plane even when its triangle has the same area', () => {
    const reference = FOUNDATION_REFERENCES.find(({ task }) => task === 'cube-section-triangle')!;
    const source = sourceOf(reference);
    const wrongSection = { ...source, slots: { ...source.slots, plane: ['B', 'D', 'C1'] } };
    const checks = validateReference(reference, wrongSection);
    expect(checks.filter(({ role, holds }) => role === 'answer' && !holds)).toEqual([]);
    expect(checks.filter(({ role, holds }) => role === 'construction' && !holds).length).toBeGreaterThan(0);
  });

  it('does not silently validate missing tasks, mismatched identities, unsupported planes or quantities', () => {
    const reference = FOUNDATION_REFERENCES[0];
    const source = sourceOf(reference);
    expect(() => validateReference({ ...reference, task: 'missing-reference-task' })).toThrow('unknown task');
    expect(() => validateReference(reference, { ...source, id: 'wrong-task' })).toThrow('identity mismatch');
    expect(() => validateReference(reference, { ...source, slots: { ...source.slots, plane: ['S', 'A', 'A'] } })).toThrow(
      'degenerate plane',
    );
    expect(() => validateReference({ ...reference, expected: { ...reference.expected, quantity: 'area' } })).toThrow('area kind mismatch');
  });
});
