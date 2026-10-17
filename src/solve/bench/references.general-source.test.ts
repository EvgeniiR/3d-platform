import { describe, expect, it } from 'vitest';
import { radAdd, radEq, radSub } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { GENERAL_SOURCE_REFERENCES, GENERAL_SOURCE_REFERENCE_STATUS, type GeneralSourceReference } from './references.general-source';
import { GENERAL_BOOK_FIXTURES } from './references.general-source-fixtures';
import { validateGeneralSourceReference } from './references.general-source-validation';
import { dot, length, q } from './references.fixtures';

const all = GENERAL_SOURCE_REFERENCES;
const checked = (r: GeneralSourceReference, source = r.fixture) => {
  const checks = validateGeneralSourceReference(r, source);
  expect(
    checks.filter((c) => !c.holds),
    r.id,
  ).toEqual([]);
  expect(
    checks.filter((c) => c.role === 'answer'),
    r.id,
  ).toHaveLength(1);
  return checks;
};
const positions = (source: LibraryTask) => {
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw new Error(loaded.error);
  return resolveScene(loaded.loaded.scene).valid.map((p) => p.position);
};

describe('independent general-source references before G0/G1 activation', () => {
  it('freezes the original structured book givens and advertised methods, without reading answers', () => {
    for (const fixture of GENERAL_BOOK_FIXTURES) {
      const original = findLibraryTask(fixture.id)!;
      expect(fixture.template).toEqual(original.template);
      expect(fixture.extras).toEqual(original.extras);
      expect(fixture.slots).toEqual(original.slots);
      expect(fixture.kind).toBe(original.kind);
      expect(fixture.methods).toEqual(original.methods);
    }
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    expect(GENERAL_SOURCE_REFERENCE_STATUS).toMatchObject({
      integration: 'pending-product-integration',
      pedagogy: 'unreviewed',
      proofReplay: 'not-implemented',
    });
    for (const r of all) {
      expect(r.provenance.status).toBe('agent-drafted/unreviewed');
      expect(r.validation.scope).toBe('answer-and-selected-intermediates');
      expect(r.costCeiling).toBeNull();
      expect(r.pending.length).toBeGreaterThan(0);
      expect(r.teacherManifest.every((stage) => stage.step > 0 && stage.step <= r.teacherSteps.length)).toBe(true);
    }
  });

  for (const reference of all)
    it(`${reference.id}: checks the exact answer and selected geometry independently`, () => {
      const baseline = checked(reference);
      const guarded = {
        ...reference.fixture,
        get expected(): string {
          throw new Error('A book answer is not an independent oracle');
        },
        get expectedText(): string {
          throw new Error('A book answer is not an independent oracle');
        },
      };
      expect(validateGeneralSourceReference(reference, guarded)).toEqual(baseline);
      if (!('squared' in reference.expected)) throw new Error('This slice requires numeric quantities');
      const corrupt = { ...reference, expected: { ...reference.expected, squared: radAdd(reference.expected.squared, q(1)) } };
      expect(validateGeneralSourceReference(corrupt).some((c) => c.role === 'answer' && !c.holds)).toBe(true);
    });

  it('preserves distinct method contexts and never advertises the synthetic section probe as a book method', () => {
    for (const fixture of GENERAL_BOOK_FIXTURES.slice(0, 4)) {
      const refs = all.filter((r) => r.task === fixture.id);
      expect(refs.filter((r) => r.context === 'advertised-book-method').map((r) => r.method)).toEqual(['traces', 'coordinate']);
      expect(refs.filter((r) => r.context === 'synthetic-migration-probe').map((r) => r.method)).toEqual(['synthetic']);
      const synthetic = refs.find((r) => r.method === 'synthetic')!;
      expect(validateGeneralSourceReference({ ...synthetic, context: 'advertised-book-method' }).some((c) => !c.holds)).toBe(true);
    }
  });

  it('checks every directed section share under edge reversal, including midpoints and reached endpoints', () => {
    for (const r of all.filter((r) => r.section && r.method === 'synthetic')) {
      const s = r.section!;
      checked({
        ...r,
        section: { ...s, corners: s.corners.map((c) => ({ ...c, edge: [c.edge[1], c.edge[0]], share: radSub(q(1), c.share) })) },
      });
      for (let i = 0; i < s.corners.length; i++) {
        const corners = s.corners.map((c, j) => (j === i ? { ...c, share: radAdd(c.share, q(1, 7)) } : c));
        expect(validateGeneralSourceReference({ ...r, section: { ...s, corners } }).some((c) => !c.holds)).toBe(true);
      }
      const midpoint = s.corners.find((c) => radEq(c.share, q(1, 2)));
      if (midpoint)
        checked({ ...r, section: { ...s, corners: s.corners.map((c) => (c === midpoint ? { ...c, edge: [c.edge[1], c.edge[0]] } : c)) } });
      // The same hit set in a crossed order is not a section boundary.
      const boundary = [...s.boundary];
      [boundary[1], boundary[2]] = [boundary[2], boundary[1]];
      expect(validateGeneralSourceReference({ ...r, section: { ...s, boundary } }).some((c) => !c.holds)).toBe(true);
    }
  });

  it('retains authored labels through equivalent ratio definitions and extra-point renaming', () => {
    for (const r of all.filter((r) => r.section && r.method === 'synthetic')) {
      const source: LibraryTask = {
        ...r.fixture,
        extras: r.fixture.extras?.map((e) => ({
          ...e,
          def:
            e.def.kind === 'midpoint'
              ? { kind: 'ratio', a: e.def.b, b: e.def.a, m: '1', n: '1' }
              : e.def.kind === 'ratio'
                ? { ...e.def, a: e.def.b, b: e.def.a, m: e.def.n, n: e.def.m }
                : e.def,
        })),
      };
      checked(r, source);
      const names = new Map((source.extras ?? []).map((e, i) => [e.name, `Teacher${i + 7}`]));
      const rename = (value: unknown): unknown =>
        typeof value === 'string'
          ? (names.get(value) ?? value)
          : Array.isArray(value)
            ? value.map(rename)
            : value && typeof value === 'object'
              ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v)]))
              : value;
      const renamed = rename({ ...r, fixture: source }) as GeneralSourceReference;
      checked(renamed);
    }
  });

  it('keeps equivalent SAS and SSS geometry but different original premise obligations', () => {
    for (const sss of all.filter((r) => r.fixture.template.params.baseMode === 'sss' && r.fixture.template.params.c === '5')) {
      const sas = all.find((r) => r.task === sss.task.replace('probe-sss-', 'probe-sas-'))!;
      expect(positions(sss.fixture).every((v, i) => vEq(v, positions(sas.fixture)[i]))).toBe(true);
      expect(sss.premises).toHaveProperty('c', '5');
      expect(sss.premises).not.toHaveProperty('angle');
      expect(sas.premises).toHaveProperty('angle', '90');
      expect(sas.premises).not.toHaveProperty('c');
      const substituted = { ...sas.fixture, id: sss.task };
      expect(validateGeneralSourceReference(sss, substituted).some((c) => !c.holds)).toBe(true);
      checked(sss, { ...sss.fixture, template: { ...sss.fixture.template, params: { ...sss.fixture.template.params, angle: '60' } } });
      checked(sas, { ...sas.fixture, template: { ...sas.fixture.template, params: { ...sas.fixture.template.params, c: '999' } } });
    }
  });

  it('rejects degenerate and impossible SSS bases rather than treating them as an exact answer', () => {
    const r = all.find((r) => r.fixture.template.params.baseMode === 'sss')!;
    for (const c of ['7', '8', '0'])
      expect(() =>
        validateGeneralSourceReference(r, {
          ...r.fixture,
          template: { ...r.fixture.template, params: { ...r.fixture.template.params, c } },
        }),
      ).toThrow();
  });

  it('detects one reversed ray while permitting both endpoint reversals in signed products', () => {
    for (const r of all.filter((r) => r.task.includes('sas-') && r.task.includes('-60-'))) {
      const evidence = r.evidence!;
      const product = evidence.assertions.find((a) => a.kind === 'dot')!;
      if (product.kind !== 'dot') throw new Error('Missing signed ray witness');
      const reverse = (both: boolean) => ({
        ...r,
        evidence: {
          ...evidence,
          assertions: evidence.assertions.map((a) =>
            a === product
              ? {
                  ...product,
                  lines: [
                    [product.lines[0][1], product.lines[0][0]],
                    both ? [product.lines[1][1], product.lines[1][0]] : product.lines[1],
                  ] as typeof product.lines,
                }
              : a,
          ),
        },
      });
      expect(validateGeneralSourceReference(reverse(false)).some((c) => !c.holds)).toBe(true);
      checked(reverse(true));
    }
  });

  it('checks unequal SAS measures over a bounded parameter family without source rules or solver search', () => {
    const seed = all.find((r) => r.task.includes('sas-triangle-60-BC'))!;
    for (const [a, b] of [
      [2, 3],
      [3, 7],
      [5, 10],
    ])
      for (const angle of [60, 90])
        for (const h of [2, 7]) {
          const square = a * a + b * b - (angle === 60 ? a * b : 0);
          const fixture = {
            ...seed.fixture,
            template: { ...seed.fixture.template, params: { a: String(a), b: String(b), angle: String(angle), h: String(h), foot: 'A' } },
          };
          checked({
            ...seed,
            fixture,
            premises: { ...seed.premises, ...fixture.template.params },
            expected: { quantity: 'length', squared: q(square), tex: 'independent parameter probe' },
            evidence: { ...seed.evidence!, assertions: [length('B', 'C', square), dot('A', 'B', 'A', 'C', angle === 60 ? a * b : 0, 2)] },
          });
        }
  });

  it('checks all four signed centroid correspondences and refuses positional impostors', () => {
    const r = all.find((r) => r.centroidHomothety)!;
    expect(r.pending.join(' ')).toContain('Missing typed centroid');
    expect(r.teacherManifest.some((s) => s.rule.includes('homothety') && s.cost === null)).toBe(true);
    const source = {
      ...r.fixture,
      extras: r.fixture.extras!.map((e) => (e.name === 'K' ? { ...e, def: { kind: 'coords' as const, x: '2', y: '4/3', z: '3' } } : e)),
    };
    expect(validateGeneralSourceReference(r, source).some((c) => c.claim.includes('definition') && !c.holds)).toBe(true);
    expect(
      validateGeneralSourceReference(r, source)
        .filter((c) => c.role === 'answer')
        .every((c) => c.holds),
    ).toBe(true);
  });
});
