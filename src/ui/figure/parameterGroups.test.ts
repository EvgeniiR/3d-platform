import { expect, it } from 'vitest';
import { activeParams, defaultParams, TEMPLATES } from '../../model/templates';
import { parameterGroups } from './parameterGroups';
it('assigns every active dimension and alternative-given selector exactly once from schema dependencies', () => {
  for (const template of TEMPLATES) {
    const parameters = activeParams(template, defaultParams(template));
    const grouped = parameterGroups(parameters);
    const fields = [...grouped.independent, ...grouped.groups.flatMap((group) => group.dimensions)];
    expect(fields.map((field) => field.key).sort()).toEqual(
      parameters
        .filter((param) => param.kind !== 'choice' || !param.role)
        .map((field) => field.key)
        .sort(),
    );
    for (const group of grouped.groups) for (const field of group.dimensions) expect(field.when?.[group.given.key]).toBeDefined();
    expect(grouped.groups.map((group) => group.given.key)).toEqual(
      parameters.filter((param) => param.kind === 'choice' && param.role === 'givens').map((param) => param.key),
    );
  }
});
