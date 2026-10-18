import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { figureVertices } from '../claim/sectionTruth';
import { MetricSpine } from './metricDemands';
for (const id of ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-tetrahedron'])
  for (const angle of ['60', '90'])
    for (const scale of ['1', '5/7', 'sqrt(3)'])
      it(`${id},${angle},${scale}: all native lengths have finite theorem demands`, () => {
        const base = createFigureSnapshot(
          templateScene(id, {
            a: `6*(${scale})`,
            b: `4*(${scale})`,
            h: `9*(${scale})`,
            angle,
            foot: id === 'parallelogram-pyramid' ? 'center' : 'A',
          }),
          [],
          {},
          {},
        )!;
        expect(base).toBeTruthy();
        const vertices = figureVertices(base.figure!);
        for (let i = 0; i < vertices.length; i++)
          for (let j = i + 1; j < vertices.length; j++) {
            const plan = new MetricSpine(base);
            expect(plan.ensureLength(vertices[i], vertices[j]), `${vertices[i]}${vertices[j]}`).toBe(true);
            expect(Object.keys(plan.auxiliaries).length).toBeLessThanOrEqual(3);
          }
      });
