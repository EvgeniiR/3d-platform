/** Coordinate explanations retain their evidence when split into readable comparisons. */
import { describe, expect, it } from 'vitest';
import { vecToTex } from '../math/format';
import { v3int, vEq, vSub, type V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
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
    const comparisons = result.steps.filter((step) => step.id.startsWith('section-sides'));
    const emitted = comparisons.flatMap((step) => step.lines);
    expect(new Set(result.steps.map((step) => step.title)).size).toBe(result.steps.length);
    for (let i = 0; i < polygon.length; i++) {
      const end = (i + 1) % polygon.length;
      const vector = `\\overrightarrow{${labels[i].tex}${labels[end].tex}}=${vecToTex(vSub(polygon[end], polygon[i]))}`;
      expect(emitted.filter((line) => line === vector)).toHaveLength(1);
      if (polygon.length > 3) {
        const owner = comparisons.find((step) => step.lines.includes(vector))!;
        expect(owner.cues.some((cue) => cue.kind === 'segment' && vEq(cue.from, polygon[i]) && vEq(cue.to, polygon[end]))).toBe(true);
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
      const base = prism(n)
        .points.slice(0, n)
        .map((point) => point.position);
      for (const reverse of [false, true])
        for (let start = 0; start < n; start++) {
          const ring = reverse ? [...base].reverse() : base;
          check([...ring.slice(start), ...ring.slice(0, start)]);
        }
    }
  });

  it('does not call an unpaired side unique when an odd number of sides have the same length', () => {
    const comparisons = check([v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(1, 3, 0), v3int(0, 2, 0)]);
    const singleton = comparisons.find((step) => step.lines.length === 2)!;
    expect(singleton).toBeDefined();
    expect(singleton.note).toContain('Равной ей стороны среди остальных нет');
    expect(singleton.note).not.toContain('не имеет равной');
  });
});

describe('regular-base coordinate derivations', () => {
  /*
   * The base is one step. It states the rule once and lists the vertices the solution reads,
   * so the sweep covers every base size, side and origin, and the vertices read are a subset
   * (a hexagon whose task touches A, C and E has no line for B, D, F).
   */
  it('lists every used vertex in one step through dimension and origin changes without zero tautologies', () => {
    for (const n of [3, 4, 6, 8, 12])
      for (const a of ['1/3', '2', '1+√2'])
        for (const origin of ['vertex', 'center']) {
          const { points, input } = prism(n, a, origin);
          const baseOf = (used: typeof points) =>
            templateCoordinateSteps(input, used).steps.filter((candidate) => candidate.id.startsWith('coordinate-base'));
          const evidence = templateCoordinateSteps(input, points);
          expect(evidence.steps.filter((candidate) => candidate.id.startsWith('coordinate-base'))).toHaveLength(1);
          const step = evidence.steps.find((candidate) => candidate.id === 'coordinate-base')!;
          for (const point of points.slice(origin === 'vertex' ? 1 : 0, n)) {
            expect(
              step.lines.some((line) => line.includes(vecToTex(point.position))),
              `${n}/${a}/${origin}/${point.name}`,
            ).toBe(true);
            expect(step.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, point.position))).toBe(true);
          }
          expect(step.lines.join(' ')).not.toContain('=0=0');
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          const lines = step.lines.join(' ');
          if (n === 3) {
            expect(lines).toContain('\\sin 60^\\circ');
            expect(lines.includes('-t/3')).toBe(origin === 'center');
            expect(baseOf([points[2]])[0].lines).toHaveLength(3);
          } else if (n === 4) {
            expect(lines).not.toMatch(/\\(?:theta|cos|sin|operatorname)/);
            expect(lines).toContain(origin === 'center' ? '(\\ell/2;\\ell/2;0)' : '(\\ell;\\ell;0)');
            const singleVertex = baseOf([points[2]])[0];
            expect(singleVertex.lines).toHaveLength(2);
            expect(singleVertex.lines[1]).toMatch(/C&?=/);
            expect(singleVertex.lines[1]).toContain(vecToTex(points[2].position));
          } else {
            expect(lines).toContain('\\theta');
            expect(lines.includes('\\vec c')).toBe(origin === 'center');
            expect(lines).toContain('\\ell\\left(\\cos');
            // Only intermediate vertices along the side walk may precede the last one read.
            expect(baseOf([points[2]])[0].lines).toHaveLength(origin === 'center' ? 5 : 3);
          }
        }
  });
});
