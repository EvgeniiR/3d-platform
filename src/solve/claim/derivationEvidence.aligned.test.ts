import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { renderMeasureSolution } from '../measures/templates';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { printedClauses } from './derivationEvidence';
import { PILOT_PROOF_CONTEXT } from './policy';
import { auditPublishedSolution, finalizePresentation, retainedEvidence } from './presentationFinalize';
import { PRIMITIVE_SCHOOL_RULES, primitiveSchoolProofFixture } from './primitiveSchoolProof.testSupport';
import { replay } from './replay';

function printed(locale: 'ru' | 'en' = 'en') {
  setAppLocale(locale);
  const { request } = primitiveSchoolProofFixture({ mode: 'scalar', a: 3 / 2, b: 2, c: 6 });
  const replayed = replay(request.snapshot, request.candidate, request.store, PRIMITIVE_SCHOOL_RULES, undefined, FIGURE_AUTHORITY, {
    context: PILOT_PROOF_CONTEXT,
  });
  if (!replayed.ok) throw Error(replayed.error);
  const snapshot = request.snapshot,
    proof = replayed.proof;
  const formatted = finalizePresentation(
      renderMeasureSolution(snapshot, proof, PRIMITIVE_SCHOOL_RULES, { kind: 'segment-length', segment: ['B', 'D'] }),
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
  it.each(['ru', 'en'] as const)('reads the actual original-rule chains and finds no gap in %s', (locale) => {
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

describe('the statements of a printed line', () => {
  const wrap = (rows: string) => String.raw`\begin{aligned}${rows}\end{aligned}`;
  const BR = String.raw`\\`;

  it.each([
    ['a further equality', wrap(String.raw`S&=36${BR}&=26`), ['S=36=26']],
    [
      'a difference continued after its operator',
      wrap(String.raw`S&=36${BR}&\quad-\left(8+2\right)=26`),
      [String.raw`S=36-\left(8+2\right)=26`],
    ],
    ['a sum whose first row follows `={}`', wrap(String.raw`N={}&a^2+b^2${BR}&{}+c^2`), ['N=a^2+b^2+c^2']],
    ['a sum whose rows start with a sign', wrap(String.raw`N={}&a+b${BR}&-c${BR}&+d`), ['N=a+b-c+d']],
    ['a product continued after its operator', wrap(String.raw`S&=a${BR}&\quad\cdot b=6`), [String.raw`S=a\cdot b=6`]],
  ])('reads %s as one statement', (_name, line, clauses) => {
    expect(printedClauses(line)).toEqual(clauses);
  });

  it('splits an ordinary line at its separators', () => {
    expect(printedClauses(String.raw`AV=VC=2,\quad KP=4`)).toEqual(['AV=VC=2', 'KP=4']);
  });

  it.each([
    ['a row that starts with an operand', wrap(String.raw`S&=36${BR}&\quad8+2`)],
    ['a second column', wrap(String.raw`S&=36&\text{and}${BR}&=26`)],
    ['a row that does not continue the equality', wrap(String.raw`S&=36${BR}T&=26`)],
    ['a nested environment', wrap(String.raw`S&=\begin{cases}1\end{cases}`)],
  ])('keeps %s opaque instead of inventing a relation', (_name, line) => {
    expect(printedClauses(line)).toEqual(line.split(/,?\\q?quad\s*/));
  });
});
