import { afterEach, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { setAppLocale } from '../../i18n/locale';
import { stableKey } from '../claim/identity';
import { auditPublishedSolution, retainedEvidence } from '../claim/presentationFinalize';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { ordinaryAngleFixtures } from './ordinaryAngleFixtures.testSupport';
import { angleMethodPolicy } from './methodPolicy';
import { ANGLE_RULES } from './registry';
import { solvePreparedAngle } from './solve';

afterEach(() => setAppLocale('ru'));

it.each(ordinaryAngleFixtures())('checks the ordinary source and original angle for $id', ({ id, task, cosSquared }) => {
  const before = stableKey(task);
  const result = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(stableKey(task)).toBe(before);
  if (cosSquared === null) {
    expect(result.status).not.toBe('proved');
    return;
  }
  expect(result.status, id).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.value.cosSquared, parseExact(cosSquared))).toBe(true);
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: angleMethodPolicy(result.snapshot, task.question, 'geometry'),
    }).ok,
  ).toBe(true);
  expect(auditPublishedSolution(result.solution, retainedEvidence(result.proof, result.rendered, result.snapshot)).gaps).toEqual([]);
});
