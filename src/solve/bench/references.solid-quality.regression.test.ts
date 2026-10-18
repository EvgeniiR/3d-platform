import { describe, expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { rat } from '../../math/rational';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { SOLID_RULES } from '../solids/registry';
import { perpendicularThree } from '../rules/angleProjection';
import { q, radicalSum } from './references.fixtures';
import { MEASURE_REFERENCES } from './references.measures';
import { SOLID_QUALITY_REFERENCES, type SolidQualityReference } from './references.solid-quality';
import { SOLID_QUALITY_FIXTURES } from './references.solid-quality-fixtures';
import {
  SOLID_QUALITY_COST_ITEMS,
  SOLID_QUALITY_COST_MANIFEST,
  SOLID_QUALITY_FUTURE_CONTRACTS,
  solidReferenceCost,
} from './references.solid-quality-costs';
import { canonicalReferenceTerms, validateSolidQualityReference } from './references.solid-quality-validation';

const one = (task: SolidQualityReference['task']) => SOLID_QUALITY_REFERENCES.find((reference) => reference.task === task)!;
const valid = (reference: SolidQualityReference) => validateSolidQualityReference(reference).every((check) => check.holds);

describe('independent S1 solid quality references', () => {
  it.each(SOLID_QUALITY_REFERENCES)('checks the actual source and selected exact claims for $task without searching', (reference) => {
    const checks = validateSolidQualityReference(reference);
    expect(checks.filter((check) => !check.holds)).toEqual([]);
    expect(checks.some((check) => check.role === 'answer')).toBe(true);
    expect(reference.validation).toEqual({
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-implemented',
      pedagogy: 'unreviewed',
    });
    expect(reference.provenance.status).toBe('agent-drafted/unreviewed');
  });

  it('retains six distinct fixtures, original contexts and teacher paragraph counts', () => {
    expect(SOLID_QUALITY_REFERENCES.map((reference) => reference.teacherSteps.length)).toEqual([2, 2, 3, 4, 4, 5]);
    expect(new Set(SOLID_QUALITY_REFERENCES.map((reference) => reference.task)).size).toBe(6);
    for (const reference of SOLID_QUALITY_REFERENCES) {
      const fixture = SOLID_QUALITY_FIXTURES[reference.task];
      const actual = fixture.origin === 'library' ? findLibraryTask(reference.task)! : fixture.source;
      expect(actual.template).toEqual(fixture.source.template);
      expect(actual.kind).toBe(fixture.source.kind);
      const loaded = loadLibraryTask(actual);
      if (!loaded.ok) throw Error(loaded.error);
      const { scene, slots, statement } = loaded.loaded;
      const input = taskSolveInput({
        scene,
        slots,
        scale: { kind: 'plain' },
        taskKind: actual.kind,
        statement: {
          mode: 'scene',
          edited: false,
          nodes: statement,
          ...(fixture.origin === 'library' ? { generator: { kind: 'library' as const, taskId: actual.id } } : {}),
        },
      });
      expect(input?.chapter).toBe(fixture.context.chapter);
      expect(fixture.context).toEqual({
        method: 'synthetic',
        chapter: reference.task === 'school-octahedron-volume' ? 'volumes' : 'perpendicularity',
        allowBeyondSyllabus: false,
      });
    }
  });

  it('rejects changed dimensions, even when a display title still calls the source a cube', () => {
    const reference = one('cube-surface');
    const source = SOLID_QUALITY_FIXTURES[reference.task].source;
    const checks = validateSolidQualityReference(reference, { ...source, template: { id: 'box', params: { a: '2', b: '2', c: '3' } } });
    expect(checks.some((check) => !check.holds)).toBe(true);
    expect(checks.find((check) => check.claim.includes('complete native boundary'))?.holds).toBe(true);
    expect(checks.some((check) => check.claim.includes('Congruence') && !check.holds)).toBe(true);
  });

  it('rejects an omitted/repeated opposite face and a numerically wrong representative area', () => {
    const reference = one('box-surface');
    const orbits = reference.evidence.faceOrbits!;
    expect(valid({ ...reference, evidence: { ...reference.evidence, faceOrbits: [orbits[0], orbits[0], orbits[2]] } })).toBe(false);
    expect(
      valid({ ...reference, evidence: { ...reference.evidence, faceOrbits: [{ ...orbits[0], areaSquared: q(100) }, ...orbits.slice(1)] } }),
    ).toBe(false);
  });

  it('rejects a false octahedral common centre and an unsupported copied pole height', () => {
    const reference = one('school-octahedron-volume');
    expect(valid({ ...reference, evidence: { ...reference.evidence, constructions: [{ name: 'O', at: { mean: ['A', 'B'] } }] } })).toBe(
      false,
    );
    expect(
      valid({
        ...reference,
        evidence: {
          ...reference.evidence,
          assertions: [
            { kind: 'length2', claim: 'Wrong second pole height', points: ['O', 'S1'], value: q(9) },
            ...reference.evidence.assertions,
          ],
        },
      }),
    ).toBe(false);
  });

  it('retains the pyramid apothem, slant altitude and base as separate exact assertions', () => {
    const reference = one('pyramid8-surface');
    const lengths = reference.evidence.assertions.filter((assertion) => assertion.kind === 'length2');
    expect(lengths.some((assertion) => assertion.points.join(',') === 'O,M' && radEq(assertion.value, radicalSum(3, 2, 2)))).toBe(true);
    expect(lengths.some((assertion) => assertion.points.join(',') === 'S,M' && radEq(assertion.value, radicalSum(12, 2, 2)))).toBe(true);
    expect(reference.evidence.constructions.map((c) => c.name)).toEqual(['O', 'M']);
    const falseAltitude = {
      kind: 'length2' as const,
      claim: 'Omitted height contribution',
      points: ['S', 'M'] as const,
      value: radicalSum(3, 2, 2),
    };
    expect(
      valid({ ...reference, evidence: { ...reference.evidence, assertions: [...reference.evidence.assertions, falseAltitude] } }),
    ).toBe(false);
  });

  it('compares positive canonical root terms without squaring or approximating the surface answer', () => {
    const reference = one('pyramid8-surface');
    if (reference.expected.quantity !== 'area-root-sum') throw Error('Missing root-sum contract');
    const [base, lateral] = reference.expected.terms;
    expect(
      valid({
        ...reference,
        expected: { ...reference.expected, terms: [{ ...lateral, coefficient: rat(3) }, base, { ...lateral, coefficient: rat(5) }] },
      }),
    ).toBe(true);
    expect(valid({ ...reference, expected: { ...reference.expected, terms: [base, { ...lateral, coefficient: rat(7) }] } })).toBe(false);
    expect(() => canonicalReferenceTerms([{ ...lateral, coefficient: rat(-8) }])).toThrow(/positive/);
    expect(() => canonicalReferenceTerms([{ ...lateral, radicand: q(0) }])).toThrow(/positive/);
  });

  it('keeps the existing two-paragraph prism8 volume reference and affected surface control context', () => {
    const reference = MEASURE_REFERENCES.find((item) => item.task === 'school-prism8-volume')!;
    expect(reference.teacherSteps).toHaveLength(2);
    expect(reference.evidence.constructions?.map((c) => c.name)).toEqual(['O', 'T']);
    const surface = findLibraryTask('school-prism8-surface')!;
    expect(surface.topic).toBe('areas');
    expect(surface.template).toEqual({ id: 'prism', params: { n: '8', a: '2', h: '3' } });
  });
});

describe('retained S1 static cost manifest', () => {
  it('validates existing rule metadata against the retained manifest without generating expected prices', () => {
    const rules = new Map<string, (typeof SOLID_RULES)[number]>([...SOLID_RULES, perpendicularThree].map((rule) => [rule.id, rule]));
    for (const [id, entry] of Object.entries(SOLID_QUALITY_COST_MANIFEST)) {
      if (entry.status === 'contractual') continue;
      expect(rules.get(id), id).toMatchObject({ cost: entry.cost, chapter: entry.chapter, family: entry.family });
    }
    expect(SOLID_QUALITY_COST_MANIFEST['definition.native-rectangle']).toMatchObject({
      cost: 0,
      chapter: 'polyhedra',
      status: 'contractual',
    });
    expect(SOLID_QUALITY_COST_MANIFEST['octahedron.central-axes']).toMatchObject({
      cost: 2,
      chapter: 'perpendicularity',
      status: 'contractual',
    });
    expect(Object.keys(SOLID_QUALITY_FUTURE_CONTRACTS['definition.native-rectangle'].binding)).toEqual(['cycle']);
    expect(Object.keys(SOLID_QUALITY_FUTURE_CONTRACTS['octahedron.central-axes'].binding)).toEqual(['equator', 'poles', 'centre', 'plane']);
  });

  it.each([
    ['box-surface', 7, 0, 7, 14],
    ['cube-surface', 3, 0, 3, 6],
    ['prism6-volume', 8, 2, 1, 11],
    ['prism6-surface-area', 9, 2, 4, 15],
    ['school-octahedron-volume', 8, 2, 0, 10],
    ['pyramid8-surface', 11, 4, 2, 17],
  ] as const)('prices %s independently including introductions and chapter charges', (id, base, auxiliaries, curriculum, total) => {
    expect(solidReferenceCost(SOLID_QUALITY_COST_ITEMS[id], SOLID_QUALITY_FIXTURES[id].context)).toEqual({
      base,
      auxiliaries,
      curriculum,
      total,
    });
  });

  it('detects double-counted shared applications and invalid merged introductions', () => {
    const items = SOLID_QUALITY_COST_ITEMS['pyramid8-surface'],
      context = SOLID_QUALITY_FIXTURES['pyramid8-surface'].context;
    expect(() => solidReferenceCost([...items, items[0]], context)).toThrow(/Repeated/);
    expect(() =>
      solidReferenceCost([{ rule: 'construction.division', binding: 'merged O and M', introduces: ['O', 'M'] }], context),
    ).toThrow(/introduction/);
    expect(solidReferenceCost(SOLID_QUALITY_COST_ITEMS['box-surface'], { ...context, chapter: 'polyhedra' }).total).toBe(7);
    expect(solidReferenceCost(SOLID_QUALITY_COST_ITEMS['box-surface'], context).total).toBe(14);
  });
});
