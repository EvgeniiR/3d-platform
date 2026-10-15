import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { v3int, vEq } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { coordinateSteps } from './constructedPoints';
import { coordinateListSteps } from './coordinateLists';

describe('readable coordinate tables', () => {
  it('retains every point and its drawing cue throughout the supported vertex range', () => {
    for (let count = 1; count <= 40; count++) {
      const points = Array.from({ length: count }, (_, index) => ({
        id: `p-${index}`,
        name: `K${index + 1}`,
        position: v3int(index, -index, 7),
      }));
      const steps = coordinateListSteps([...points.slice(-3), ...points, ...points.slice(0, 3)], SYMBOL_SCALE);
      expect(steps.flatMap((step) => step.lines)).toHaveLength(count);
      expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
      expect(new Set(steps.map((step) => step.title)).size).toBe(steps.length);
      expect(steps.every((step) => step.lines.length <= 6)).toBe(true);
      // The tables are of equal length to within one point: never a table of six and one of a single point.
      expect(Math.max(...steps.map((step) => step.lines.length)) - Math.min(...steps.map((step) => step.lines.length))).toBeLessThanOrEqual(
        1,
      );
      const cues = steps.flatMap((step) => step.cues).filter((cue) => cue.kind === 'point');
      expect(cues).toHaveLength(count);
      for (const point of points) expect(cues.some((cue) => vEq(cue.at, point.position))).toBe(true);
      if (count > 6) for (const step of steps) expect(step.note).toContain('Z = 7');
    }
  });

  it('keeps all upper prism vertices after the common translation rule', () => {
    for (const n of ['8', '12'])
      for (const origin of ['vertex', 'center'])
        for (const a of ['2', '1+√2']) {
          const built = sceneFromTemplate('prism', { n, origin, a, h: '3' });
          if (!built.ok) throw Error(built.error);
          const points = toSolvePoints(computeFigure(built.scene, resolveScene(built.scene)));
          const upper = points.slice(Number(n));
          const steps = coordinateSteps({ scene: built.scene, slots: {}, allPoints: points }, upper);
          const lists = steps.filter((step) => /^coords(?:-|$)/.test(step.id));
          expect(lists.length).toBeGreaterThan(1);
          expect(lists.flatMap((step) => step.lines)).toHaveLength(Number(n));
          expect(steps.indexOf(lists[0])).toBeGreaterThan(steps.findIndex((step) => step.id === 'coordinate-height'));
          const shown = lists.flatMap((step) => step.cues).filter((cue) => cue.kind === 'point');
          for (const point of upper) expect(shown.some((cue) => vEq(cue.at, point.position))).toBe(true);
        }
  });
});
