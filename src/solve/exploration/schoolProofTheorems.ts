/** Which theorems name a guided-exploration choice: display only, never part of a saved intent. */
import type { Application, RuleId } from '../claim/types';
import { schoolRuleWeight } from './schoolProofNames';

/**
 * The theorems that name the choice for `owner`, principal first. The principal one is the heaviest rule
 * (`schoolRuleWeight`) on the way to the owner inside the step, nearest to the owner first, so a definition of the goal or
 * a transfer of a fact never hides the theorem that concludes it. When the step also applies a theorem outside
 * that derivation and concludes with it (`conclusions` are the applications that own the step's results), the last such
 * one is named second: performing the step proves both.
 */
export function choiceTheorems(owner: Application, step: readonly Application[], conclusions: ReadonlySet<string>): RuleId[] {
  const inStep = new Map(step.map((app) => [app.id, app]));
  const cone: Application[] = [];
  for (let queue = [owner]; queue.length;) {
    const app = queue.shift()!;
    if (cone.includes(app)) continue;
    cone.push(app);
    for (const premise of app.premises) {
      const next = inStep.get(premise.app);
      if (next) queue.push(next);
    }
  }
  const heaviest = (weight: 1 | 2) => cone.find((app) => schoolRuleWeight(app.rule) === weight);
  const principal = (heaviest(2) ?? heaviest(1) ?? owner).rule;
  const companion = [...step]
    .reverse()
    .find((app) => !cone.includes(app) && schoolRuleWeight(app.rule) === 2 && conclusions.has(app.id) && app.rule !== principal);
  return companion ? [principal, companion.rule] : [principal];
}
