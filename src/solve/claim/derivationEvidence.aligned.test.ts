import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { compileTetraDivisionLength } from '../algebra/tetraDivisionCompiler';
import { MEASURE_RULES } from '../measures/registry';
import { renderMeasureSolution } from '../measures/templates';
import { createFigureSnapshot } from '../rules/figureSources';
import { PILOT_PROOF_CONTEXT } from './policy';
import { auditPublishedSolution, finalizePresentation, retainedEvidence } from './presentationFinalize';

const target = ['M', 'N'] as const;
function printed(locale: 'ru' | 'en' = 'en') {
  setAppLocale(locale);
  const scene = templateScene('general-tetrahedron', {
    baseMode: 'six-edges',
    a: '3',
    b: '4',
    c: '5',
    d: '12',
    e: 'sqrt(153)',
    f: 'sqrt(160)',
  });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/2' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'D', t: '1/2' } },
  );
  const snapshot = createFigureSnapshot(scene, target, {}, {});
  if (!snapshot) throw Error('Missing tetrahedron snapshot');
  const compiled = compileTetraDivisionLength(snapshot, target, PILOT_PROOF_CONTEXT);
  if (compiled.status !== 'compiled') throw Error(compiled.status);
  const proof = compiled.result.proof,
    formatted = finalizePresentation(
      renderMeasureSolution(snapshot, proof, MEASURE_RULES, { kind: 'segment-length', segment: target }),
      proof,
      snapshot,
    ),
    evidence = retainedEvidence(proof, formatted.rendered, snapshot),
    // The measure printer keeps every row of this family on one line, so the chains read are the lines that state an equality of numbers.
    aligned = formatted.solution.steps.flatMap((step) => step.lines).filter((line) => /=.*\d/.test(line));
  expect(aligned.length).toBeGreaterThan(0);
  return {
    aligned,
    formatted,
    audit: () => auditPublishedSolution(formatted.solution, evidence),
    /**
     * The audit of the published solution with the aligned line at `index` replaced, or `undefined` when the
     * publication check refuses the altered text outright.
     */
    changed: (index: number, replacement: string) => {
      const line = aligned[index];
      expect(replacement).not.toBe(line);
      try {
        return auditPublishedSolution(
          {
            ...formatted.solution,
            steps: formatted.solution.steps.map((step) => ({
              ...step,
              lines: step.lines.map((text) => (text === line ? replacement : text)),
            })),
          },
          evidence,
        );
      } catch (error) {
        if (error instanceof Error && /^Semantic publication contains/.test(error.message)) return undefined;
        throw error;
      }
    },
  };
}

afterEach(() => setAppLocale('ru'));

/** Every single-number alteration of an aligned line: each digit run raised by one. */
function numberAlterations(line: string): string[] {
  return [...line.matchAll(/\d+/g)].map(
    (match) => line.slice(0, match.index) + String(Number(match[0]) + 1) + line.slice(match.index! + match[0].length),
  );
}

describe('independent arithmetic audit of aligned equality chains', () => {
  it.each(['ru', 'en'] as const)('reads the actual compiled chains and finds no gap in %s', (locale) => {
    const result = printed(locale);
    for (const audit of [result.formatted.derivation, result.audit()]) {
      expect(audit.gaps).toEqual([]);
      const { chains, verified, unread } = audit.coverage.equations;
      expect(verified).toBeGreaterThan(0);
      expect(verified + unread).toBe(chains);
    }
  });

  it('rejects a changed number in a chain it reads, and a changed number never adds to what it reads', () => {
    const result = printed();
    const baseline = result.audit().coverage.equations;
    let rejected = 0;
    for (const [index, line] of result.aligned.entries())
      for (const replacement of numberAlterations(line)) {
        const audit = result.changed(index, replacement);
        if (!audit || audit.gaps.length > 0) rejected++;
        if (audit) expect(audit.coverage.equations.verified).toBeLessThanOrEqual(baseline.verified);
      }
    expect(rejected).toBeGreaterThan(0);
  });

  it('does not verify a malformed fraction', () => {
    const result = printed();
    const baseline = result.audit().coverage.equations;
    for (const [index, line] of result.aligned.entries())
      for (const replace of [(text: string) => text.replace(String.raw`\dfrac`, String.raw`\dfrac{1}{0}+\dfrac`)]) {
        const replacement = replace(line);
        if (replacement === line) continue;
        const audit = result.changed(index, replacement);
        if (audit) expect(audit.coverage.equations.verified).toBeLessThanOrEqual(baseline.verified);
      }
  });
});
