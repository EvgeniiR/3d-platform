import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { MetricSpine } from './metricDemands';

it.each(['1/2', 'sqrt(2)', '7/3'])('finds native right-triangle metrics across a hexagonal prism of side %s', (a) => {
  for (const h of ['3/2', 'sqrt(3)']) {
    const snapshot = createFigureSnapshot(templateScene('prism', { n: '6', a, h }), [], {}, {})!;
    const s = new MetricSpine(snapshot),
      f = snapshot.figure!;
    if (f.kind !== 'regular-prism') throw Error('Expected regular prism');
    const vertices = [...f.bottom, ...f.top];
    for (let i = 0; i < vertices.length; i++)
      for (let j = i + 1; j < vertices.length; j++)
        expect(s.ensureLength(vertices[i], vertices[j]), `${vertices[i]}${vertices[j]}`).toBe(true);
    const midpoint = s.addAux({ kind: 'midpoint', a: f.bottom[2], b: f.top[2] });
    for (const vertex of vertices) expect(s.ensureLength(midpoint, vertex), vertex).toBe(true);
    // No centre or a nested median is needed for native chords and vertical edge divisions.
    expect(Object.keys(s.auxiliaries)).toEqual([midpoint]);
  }
});
