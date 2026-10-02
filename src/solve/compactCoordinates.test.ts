/** Coordinate explanations retain their evidence when split into readable comparisons. */
import { describe, expect, it } from 'vitest';
import { vecToTex } from '../math/format';
import { v3int, vEq, vSub, type V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { sectionKindSteps } from './sectionKind';
import { templateCoordinateSteps } from './templateCoordinates';
import { NOTE_BUDGET } from './types';

function prism(n: number, a = '2', origin = 'vertex') {
  const built = sceneFromTemplate('prism', { n: String(n), a, h: '3', origin });
  if (!built.ok) throw Error(built.error);
  const points = toSolvePoints(computeFigure(built.scene, resolveScene(built.scene)));
  return { points, input: { scene: built.scene, slots: {}, allPoints: points } };
}

describe('side comparisons in a section classification', () => {
  function check(polygon: V3[]) {
    const labels = polygon.map((_, i) => ({ tex: `P_{${i + 1}}`, display: `P${i + 1}` }));
    const result = sectionKindSteps(polygon, labels);
    const comparisons = result.steps.filter(step => step.id.startsWith('section-sides'));
    const emitted = comparisons.flatMap(step => step.lines);
    expect(new Set(result.steps.map(step => step.title)).size).toBe(result.steps.length);
    for (let i = 0; i < polygon.length; i++) {
      const end = (i + 1) % polygon.length;
      const vector = `\\overrightarrow{${labels[i].tex}${labels[end].tex}}=${vecToTex(vSub(polygon[end], polygon[i]))}`;
      expect(emitted.filter(line => line === vector)).toHaveLength(1);
      if (polygon.length > 3) {
        const owner = comparisons.find(step => step.lines.includes(vector))!;
        expect(owner.cues.some(cue => cue.kind === 'segment' && vEq(cue.from, polygon[i]) && vEq(cue.to, polygon[end]))).toBe(true);
      }
    }
    for (const step of comparisons) {
      expect(step.lines.length).toBeLessThanOrEqual(6);
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    }
    return comparisons;
  }

  it('covers every side once with its own cues through both orientations and all cyclic starts', () => {
    for (const n of [3, 4, 6, 8, 12]) {
      const base = prism(n).points.slice(0, n).map(point => point.position);
      for (const reverse of [false, true]) for (let start = 0; start < n; start++) {
        const ring = reverse ? [...base].reverse() : base;
        check([...ring.slice(start), ...ring.slice(0, start)]);
      }
    }
  });

  it('does not call an unpaired side unique when an odd number of sides have the same length', () => {
    const comparisons = check([v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(1, 3, 0), v3int(0, 2, 0)]);
    const singleton = comparisons.find(step => step.lines.length === 2)!;
    expect(singleton).toBeDefined();
    expect(singleton.note).toContain('Сохраняем результат для сравнения');
    expect(singleton.note).not.toContain('не имеет равной');
  });
});

describe('regular-base coordinate derivations', () => {
  it('keeps every derived coordinate through dimension and origin changes without zero tautologies', () => {
    for (const n of [3, 4, 6, 8, 12]) for (const a of ['1/3', '2', '1+√2']) for (const origin of ['vertex', 'center']) {
      const { points, input } = prism(n, a, origin);
      const evidence = templateCoordinateSteps(input, points);
      for (const point of points.slice(0, n)) {
        const step = evidence.steps.find(candidate => candidate.id === `coordinate-base-${point.id}`)!;
        expect(step.lines.at(-1)).toContain(vecToTex(point.position));
        expect(step.lines.join(' ')).not.toContain('=0=0');
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.cues.some(cue => cue.kind === 'point' && vEq(cue.at, point.position))).toBe(true);
      }
      const first = evidence.steps.find(step => step.id === `coordinate-base-${points[0].id}`)!;
      expect(first.lines.length).toBe(origin === 'vertex' ? 1 : 3);
      const third = evidence.steps.find(step => step.id === `coordinate-base-${points[2].id}`)!;
      expect(third.lines.join(' ')).toContain('\\sum');
      if (origin === 'center') expect(third.lines.join(' ')).toContain('-c_x');
    }
  });
});
