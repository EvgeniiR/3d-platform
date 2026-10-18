/** Complete finite shift/size sweep; execution follows the explicit broader-verification gate. */
import { expect, it } from 'vitest';
import { radAdd, radEq, radSign } from '../math/rad';
import { computeFigure } from '../model/figure';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolvePolyhedra } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { withSection } from '../model/sceneObjects';
import { resolveSections } from '../model/sections';
import { templateScene } from '../test/scenes';
import { planSectionPolyhedra } from './sectionPolyhedra';

for (const a of ['1', '3', '7'])
  for (const b of ['2', '4', '5'])
    for (const c of ['1', '3'])
      it(`conserves volume for every declared plane shift through a box ${a}×${b}×${c}`, () => {
        const original = templateScene('box', { a, b, c });
        for (let stop = -17; stop <= 33; stop += 1) {
          const scene = withSection(original, { refs: ['B', 'D', 'A1'] });
          const section = { ...scene.sections[0], shift: `${stop}/48` };
          const shifted = { ...scene, sections: [section] };
          const resolved = resolveScene(shifted);
          const figure = computeFigure(shifted, resolved);
          const cut = resolveSections(shifted, resolved, figure.faces)[0];
          const plan = planSectionPolyhedra(shifted, resolved, figure.faces, section.id);
          if (!cut.geometry || cut.geometry.kind !== 'polygon' || cut.geometry.coincidesWithFace) {
            expect(plan.ok).toBe(false);
            continue;
          }
          expect(plan.ok, plan.ok ? '' : plan.reason).toBe(true);
          if (!plan.ok) continue;
          const bodies = resolvePolyhedra(plan.scene, resolveScene(plan.scene));
          expect(bodies.every((body) => body.error === null)).toBe(true);
          const volumes = bodies.map((body) => measuresOfPolyhedron(body.faces.map((face) => face.positions))!.volume);
          expect(volumes).toHaveLength(2);
          expect(volumes.every((volume) => radSign(volume) > 0)).toBe(true);
          expect(radEq(radAdd(volumes[0], volumes[1]), measuresOfPolyhedron(figure.faces.map((face) => face.positions))!.volume)).toBe(
            true,
          );
        }
      });
