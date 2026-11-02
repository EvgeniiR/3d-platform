/** Presentation groups derive from the same conditions that select the mathematical givens. */
import type { ParamDef } from '../../model/templates';
export function parameterGroups(parameters: readonly ParamDef[]) {
  const givens = parameters.filter((param) => param.kind === 'choice' && param.role === 'givens');
  const dimensions = parameters.filter((param) => param.kind !== 'choice' || !param.role);
  const owner = (param: ParamDef) => [...givens].reverse().find((given) => param.when?.[given.key] !== undefined);
  const groups = givens.map((given) => ({ given, dimensions: dimensions.filter((param) => owner(param) === given) }));
  return { independent: dimensions.filter((param) => !owner(param)), groups };
}
