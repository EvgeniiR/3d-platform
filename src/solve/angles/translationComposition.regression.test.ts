import { appLocale, setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { expect, it } from 'vitest';
import { captureArgument, createArgumentOperation, reconstructArgument } from '../argumentSelection';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { proofSemanticSignature } from '../claim/proofQuality';
import { solve } from '../solvers';

it.each([
  { side: '4', height: '3', first: ['A', 'B1'], second: ['C', 'D1'], cosSquared: '1/625', locale: 'ru' as const },
  { side: '3', height: '5', first: ['E1', 'D'], second: ['C1', 'B'], cosSquared: '1681/4624', locale: 'en' as const },
])(
  'transports a skew lateral diagonal in a regular prism ($side, $height, $locale)',
  ({ side, height, first, second, cosSquared, locale }) => {
    const saved = appLocale();
    try {
      setAppLocale(locale);
      const kind = 'angle-lines';
      const scene = templateScene('prism', { n: '6', a: side, h: height, origin: 'vertex' });
      const input = {
        ...assembleSolveInput({ scene, taskKind: kind, slots: { l1: first, l2: second } }),
        method: 'synthetic' as const,
      };
      const result = solve(kind, input);
      if (!result.ok) throw Error(result.error);
      const diagnostics = result.diagnostics;
      if (diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked angle proof');
      const { proof } = diagnostics;
      const answer = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      if (answer?.kind !== 'angle') throw Error('Missing angle conclusion');
      // The translated rays have length sqrt(side² + height²), with base projections at 120 degrees.
      expect(radEq(answer.value.cosSquared, parseExact(cosSquared))).toBe(true);
      expect(proof.applications.map((app) => app.rule)).toContain('regular.opposite-sides');
      expect(proof.applications.map((app) => app.rule)).toContain('parallel.translation-composition');
      expect(auditPublishedSolution(result.solution, diagnostics).gaps).toEqual([]);
      const retained = captureArgument(kind, input, result, createArgumentOperation());
      if (retained.status !== 'ready') throw Error(retained.reason);
      const reopened = reconstructArgument(
        kind,
        structuredClone(input),
        JSON.parse(JSON.stringify(retained.intent)),
        createArgumentOperation(),
      );
      if (reopened.status !== 'published') throw Error(reopened.reason);
      expect(proofSemanticSignature(reopened.diagnostics.proof)).toBe(proofSemanticSignature(proof));
    } finally {
      setAppLocale(saved);
    }
  },
);

it('establishes the same transport as a standalone parallel-lines proof', () => {
  const kind = 'prove-lines-parallel';
  const scene = templateScene('prism', { n: '6', a: '4', h: '3', origin: 'vertex' });
  const input = {
    ...assembleSolveInput({ scene, taskKind: kind, slots: { l1: ['A', 'F1'], l2: ['C', 'D1'] } }),
    method: 'synthetic' as const,
  };
  const result = solve(kind, input);
  if (!result.ok) throw Error(result.error);
  const diagnostics = result.diagnostics;
  if (diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked parallelism proof');
  expect(diagnostics.proof.applications.map((app) => app.rule)).toContain('parallel.translation-composition');
  expect(auditPublishedSolution(result.solution, diagnostics).gaps).toEqual([]);
  const retained = captureArgument(kind, input, result, createArgumentOperation());
  if (retained.status !== 'ready') throw Error(retained.reason);
  const reopened = reconstructArgument(
    kind,
    structuredClone(input),
    JSON.parse(JSON.stringify(retained.intent)),
    createArgumentOperation(),
  );
  if (reopened.status !== 'published') throw Error(reopened.reason);
  expect(proofSemanticSignature(reopened.diagnostics.proof)).toBe(proofSemanticSignature(diagnostics.proof));
});
