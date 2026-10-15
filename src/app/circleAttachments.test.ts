import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import type { ScenePoint } from '../model/types';
import { surfaceMarks, unfoldFigure } from '../geometry/unfold';
import { circleFaceAttachments } from './circleAttachments';
import { templateScene } from '../test/scenes';

describe('circle construction face attachments', () => {
  it('carries points on chords, radii, and their descendants through every supporting face', () => {
    const base = templateScene('cube', { a: '4' });
    const figure = computeFigure(base, resolveScene(base));
    const unfolding = unfoldFigure(figure.faces.map((face) => ({ ids: face.ids, corners: face.positions.map(vApprox) })));
    for (const face of figure.faces) {
      for (let step = -7; step <= 7; step += 1) {
        const extra: ScenePoint[] = [
          { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-circle', circleId: 'c', chart: 'positive', u: `${step}/8` } },
          { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-circle', circleId: 'c', chart: 'positive', u: `${step + 1}/8` } },
          { id: 'O', name: 'O', role: 'aux', def: { kind: 'face-circumcenter', refs: face.ids } },
          { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'M', b: 'N' } },
          { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'ratio', a: 'M', b: 'P', m: '1', n: '2' } },
          { id: 'R', name: 'R', role: 'aux', def: { kind: 'on-line', a: 'O', b: 'M', t: '3/2' } },
        ];
        const scene = {
          ...base,
          circles: [{ id: 'c', kind: 'face-circumcircle' as const, refs: face.ids }],
          points: [...base.points, ...extra],
        };
        const resolved = resolveScene(scene);
        const positions = new Map(resolved.valid.map((point) => [point.id, point.position]));
        const attachment = circleFaceAttachments(scene, positions);
        for (const point of extra) {
          expect(attachment(point.id)).toEqual(face.ids);
          const marks = surfaceMarks(unfolding, [{ ...point, at: vApprox(positions.get(point.id)!), faceIds: attachment(point.id) }]);
          expect(marks.some((mark) => unfolding.faces[mark.face].ids.join() === face.ids.join())).toBe(true);
        }
      }
    }
  });

  it('chooses the common segment plane independently of endpoint order across different host faces', () => {
    const base = templateScene('cube', { a: '4' });
    const faces = computeFigure(base, resolveScene(base)).faces;
    for (const first of faces) {
      for (const second of faces.filter((face) => face !== first && face.ids.includes(first.ids[0]))) {
        const scene = {
          ...base,
          circles: [
            { id: 'c1', kind: 'face-circumcircle' as const, refs: first.ids },
            { id: 'c2', kind: 'face-circumcircle' as const, refs: second.ids },
          ],
          points: [
            ...base.points,
            {
              id: 'M',
              name: 'M',
              role: 'aux' as const,
              def: { kind: 'on-circle' as const, circleId: 'c1', chart: 'positive' as const, u: '0' },
            },
            {
              id: 'N',
              name: 'N',
              role: 'aux' as const,
              def: { kind: 'on-circle' as const, circleId: 'c2', chart: 'positive' as const, u: '1/4' },
            },
          ],
        };
        const positions = new Map(resolveScene(scene).valid.map((point) => [point.id, point.position]));
        const attachment = circleFaceAttachments(scene, positions);
        expect(attachment('M')).toEqual(first.ids);
        expect(attachment('N')).toEqual(second.ids);
        expect(attachment('M', 'N')).toEqual(second.ids);
        expect(attachment('N', 'M')).toEqual(second.ids);
      }
    }
  });

  it('does not attach an interior descendant to the circle plane', () => {
    const base = templateScene('cube', { a: '4' });
    const face = computeFigure(base, resolveScene(base)).faces[0];
    const other = base.points.find((point) => !face.ids.includes(point.id))!;
    const scene = {
      ...base,
      circles: [{ id: 'c', kind: 'face-circumcircle' as const, refs: face.ids }],
      points: [
        ...base.points,
        {
          id: 'M',
          name: 'M',
          role: 'aux' as const,
          def: { kind: 'on-circle' as const, circleId: 'c', chart: 'positive' as const, u: '1/4' },
        },
        { id: 'P', name: 'P', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'M', b: other.id } },
      ],
    };
    const positions = new Map(resolveScene(scene).valid.map((point) => [point.id, point.position]));
    expect(circleFaceAttachments(scene, positions)('P')).toBeUndefined();
  });
});
