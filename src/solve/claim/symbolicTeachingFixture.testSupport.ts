import type { BoundedCnf } from './boundedCnf';
import type { CompiledSymbolicArena, SymbolicOccurrence } from './symbolicTeachingPrototype.testSupport';
import type { InferenceSupportRef } from './inferenceExtraction';

/** Independent unit propagation, not a search backend: fixed circuit inputs determine all gates. */
export function completeCircuit(cnf: BoundedCnf, fixed: ReadonlyMap<number, boolean>): ReadonlySet<number> | undefined {
  const assignments = new Map(fixed),
    rows = cnf.snapshot().clauses;
  for (;;) {
    let change = false;
    for (const row of rows) {
      if (row.some((literal) => assignments.get(Math.abs(literal)) === literal > 0)) continue;
      const open = row.filter((literal) => !assignments.has(Math.abs(literal)));
      if (!open.length) return undefined;
      if (open.length === 1) {
        assignments.set(Math.abs(open[0]), open[0] > 0);
        change = true;
      }
    }
    if (!change) {
      if (rows.some((row) => !row.some((literal) => assignments.get(Math.abs(literal)) === literal > 0)))
        throw Error('Underdetermined circuit fixture');
      if (assignments.size !== cnf.statistics().variables) throw Error('Incomplete circuit assignment');
      return new Set([...assignments].filter(([, value]) => value).map(([variable]) => variable));
    }
  }
}
export function circuitConsistent(cnf: BoundedCnf, fixed: ReadonlyMap<number, boolean>): boolean {
  return completeCircuit(cnf, fixed) !== undefined;
}

export function liftOracle(program: CompiledSymbolicArena, ref: InferenceSupportRef): ReadonlySet<number> {
  const fixed = new Map(program.choices.map((literal) => [literal, false]));
  const lift = (site: SymbolicOccurrence, value: InferenceSupportRef): void => {
    const choice = site.choices.find((item) => item.production.edge === value.node.edge && item.production.output === value.output);
    if (!choice) throw Error('Old oracle support missing from symbolic language');
    fixed.set(site.active, true);
    fixed.set(choice.literal, true);
    if (choice.children.length !== value.node.premises.length) throw Error('Changed ordered role arity');
    choice.children.forEach((child, i) => lift(child, value.node.premises[i]));
  };
  const root = program.roots.find((site) =>
    site.choices.some((choice) => choice.production.edge === ref.node.edge && choice.production.output === ref.output),
  );
  if (!root) throw Error('Old oracle root missing');
  lift(root, ref);
  const model = completeCircuit(program.cnf, fixed);
  if (!model) throw Error('Old oracle support rejected by Boolean compiler');
  return model;
}
