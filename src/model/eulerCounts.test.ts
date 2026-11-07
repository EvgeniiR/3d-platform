import { describe, expect, it } from 'vitest';
import { facesOf, templateScene } from '../test/scenes';
import { eulerCounts } from './eulerCounts';
import { defaultParams } from './templateParams';
import { TEMPLATES, isRoundTemplate } from './templates';

describe('Euler counts of the hull', () => {
  it('counts the cube', () => {
    expect(eulerCounts(facesOf(templateScene('cube', { a: '2' })).map((face) => face.positions))).toEqual({
      vertices: 8,
      edges: 12,
      faces: 6,
      characteristic: 2,
    });
  });

  it('has nothing to count without faces', () => {
    expect(eulerCounts([])).toBeNull();
  });

  it('gives V − E + F = 2 for every polyhedron template, over its choices', () => {
    let counted = 0;
    for (const template of TEMPLATES) {
      if (template.figureless || isRoundTemplate(template.id)) continue;
      const choices = template.params.filter((param) => param.kind === 'choice');
      // The default, and each option of each choice with the others at default.
      const variants: Record<string, string>[] = [{}];
      for (const param of choices)
        if (param.kind === 'choice') for (const option of param.options) variants.push({ [param.key]: option.value });
      for (const values of variants) {
        const built = (() => {
          try {
            return templateScene(template.id, defaultParams(template, values));
          } catch {
            return null;
          }
        })();
        if (!built) continue;
        const counts = eulerCounts(facesOf(built).map((face) => face.positions));
        if (!counts) continue;
        counted += 1;
        expect(counts.characteristic, `${template.id} ${JSON.stringify(values)}`).toBe(2);
      }
    }
    expect(counted).toBeGreaterThan(20);
  });
});
