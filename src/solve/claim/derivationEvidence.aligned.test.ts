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
    aligned = formatted.solution.steps.flatMap((step) => step.lines).filter((line) => line.startsWith('\\begin{aligned}'));
  expect(aligned).toHaveLength(1);
  const line = aligned[0];
  return {
    line,
    formatted,
    audit: () => auditPublishedSolution(formatted.solution, evidence),
    changed: (replace: (line: string) => string) => {
      const replacement = replace(line);
      expect(replacement).not.toBe(line);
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
    },
  };
}

afterEach(() => setAppLocale('ru'));

describe('independent arithmetic audit of aligned equality chains', () => {
  it.each(['ru', 'en'] as const)('fully reads the actual compiled fraction chain in %s', (locale) => {
    const result = printed(locale);
    expect(result.line).toContain(String.raw`\left(\dfrac{73}{4}+\dfrac{585}{4}\right) : 2-\dfrac{160}{4}\\&=`);
    for (const audit of [result.formatted.derivation, result.audit()]) {
      expect(audit.gaps).toEqual([]);
      expect(audit.coverage.equations).toEqual({ chains: 15, verified: 15, unread: 0 });
    }
  });

  it.each([
    ['coefficient', ' : 2-', ' : 3-'],
    ['operand', String.raw`\dfrac{73}{4}`, 'MD^{2}'],
    ['value', String.raw`\dfrac{169}{4}`, String.raw`\dfrac{170}{4}`],
    ['fraction denominator', String.raw`\dfrac{73}{4}`, String.raw`\dfrac{73}{5}`],
    ['operator', String.raw`+\dfrac{585}{4}`, String.raw`-\dfrac{585}{4}`],
    ['left-hand object', 'MN^{2}', 'CM^{2}'],
  ])('rejects a changed %s from the actual printed text', (_name, from, to) => {
    const audit = printed().changed((line) => line.replace(from, to));
    expect(audit.gaps).toContainEqual(expect.stringContaining('Displayed equation is false'));
    expect(audit.coverage.equations.verified).toBe(14);
  });

  it('checks every equality when a false intermediate or final row is inserted', () => {
    for (const replace of [
      (line: string) => line.replace(String.raw`\\&=`, String.raw`\\&=\dfrac{170}{4}\\&=`),
      (line: string) => line.replace(String.raw`\end{aligned}`, String.raw`\\&=0\end{aligned}`),
    ]) {
      const audit = printed().changed(replace);
      expect(audit.gaps).toContainEqual(expect.stringContaining('Displayed equation is false'));
      expect(audit.coverage.equations.verified).toBe(14);
    }
  });

  it('rejects a canceling foreign operand even when all numbers agree and the expression contains division', () => {
    const audit = printed().changed((line) => line.replace(String.raw`\dfrac{73}{4}`, '(MC^{2}+AC^{2}-AC^{2})'));
    expect(audit.gaps).toContainEqual(expect.stringContaining('Displayed relation uses a quantity its theorems do not consume: AC'));
    expect(audit.coverage.equations.verified).toBe(14);
    expect(audit.gaps.some((gap) => gap.includes('Displayed equation is false'))).toBe(false);
  });

  it('keeps a bare ratio of named segments distinct from a computation using their lengths', () => {
    for (const ratio of [
      'AC:BC=4:5',
      String.raw`\begin{aligned}AC:BC&=4:5\\&=\dfrac{4}{5}\end{aligned}`,
      String.raw`\dfrac{AC}{BC}=\dfrac{4}{5}`,
    ]) {
      const audit = printed().changed(() => ratio);
      expect(audit.gaps).toEqual([]);
      expect(audit.coverage.equations).toEqual({ chains: 15, verified: 15, unread: 0 });
    }
  });

  it('does not verify malformed fractions or unsupported multi-column and continuation layouts', () => {
    for (const replace of [
      (line: string) => line.replace(String.raw`\dfrac{73}{4}`, String.raw`\dfrac{73}{0}`),
      (line: string) => line.replace(String.raw`\dfrac{73}{4}`, String.raw`\dfrac{73}{4`),
      (line: string) => line.replace(String.raw`\\&=`, String.raw`\\MN^{2}&=`),
      (line: string) => line.replace(String.raw`\\&=`, String.raw`\\&+`),
      (line: string) => line.replace(String.raw`\\&=`, String.raw`\\&&=`),
      (line: string) => line.replace(String.raw`\\&=`, String.raw`\\&=\begin{aligned}1&=1\end{aligned}\\&=`),
      (line: string) => line.replace(String.raw`\end{aligned}`, String.raw`\end{gathered}`),
    ]) {
      const audit = printed().changed(replace);
      expect(audit.coverage.equations.verified).toBe(14);
      expect(audit.coverage.equations.unread).toBe(1);
    }
  });
});
