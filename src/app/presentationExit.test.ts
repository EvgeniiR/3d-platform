import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { vApprox, vDot, vLenSq, vSub } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { resolveSections } from '../model/sections';
import { loadPresentation } from '../present/catalog';
import { readShare } from './share';

async function openFigure(id: string) {
  const topic = (await loadPresentation(id))?.topic;
  const incoming = topic?.workspace && readShare(topic.workspace);
  if (!incoming || incoming.kind !== 'embedded') throw new Error(`No readable workspace figure for ${id}`);
  const { scene, slots } = incoming.document;
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  const point = (id: string) => {
    const at = resolved.byId.get(id)?.position;
    if (!at) throw new Error(`Missing figure point: ${id}`);
    return at;
  };
  return { scene, slots, point, resolved, document: incoming.document };
}

describe('the teaching figures reconstructed by the ordinary share reader', () => {
  it('opens the triangular pyramid from the projection lesson', async () => {
    const { scene } = await openFigure('projection');
    expect(scene.template).toMatchObject({ id: 'pyramid', params: { n: '3' } });
    expect(scene.points.map((point) => point.name).sort()).toEqual(['A', 'B', 'C', 'S']);
  });

  it('opens a hexagon through the three alternate edge midpoints', async () => {
    const { scene, resolved, slots, point } = await openFigure('sections');
    expect(slots.plane).toEqual(['P', 'Q', 'R']);
    expect(['P', 'Q', 'R'].map((id) => vApprox(point(id)))).toEqual([
      [4, 2, 0],
      [0, 4, 2],
      [2, 0, 4],
    ]);
    const [cut] = resolveSections(scene, resolved, computeFigure(scene, resolved).faces);
    expect(cut.geometry?.kind === 'polygon' && cut.geometry.polygon).toHaveLength(6);
  });

  it('constructs both perpendiculars to the edge AB used to measure the face angle', async () => {
    const { point, slots } = await openFigure('angles');
    const edge = vSub(point('B'), point('A'));
    const toCenter = vSub(point('O'), point('M'));
    const toApex = vSub(point('S'), point('M'));
    expect(slots.edge).toEqual(['A', 'B']);
    expect(radToNumber(vDot(edge, toCenter))).toBe(0);
    expect(radToNumber(vDot(edge, toApex))).toBe(0);
    expect(radToNumber(vLenSq(toApex))).toBe(2 * radToNumber(vLenSq(toCenter)));
  });

  it('shows the common perpendicular of AB and DA₁', async () => {
    const { slots, point } = await openFigure('distances');
    const am = vSub(point('M'), point('A'));
    expect(slots).toMatchObject({ l1: ['A', 'B'], l2: ['D', 'A1'] });
    for (const direction of [vSub(point('B'), point('A')), vSub(point('A1'), point('D'))]) {
      expect(radToNumber(vDot(am, direction))).toBe(0);
    }
    expect(radToNumber(vLenSq(am))).toBe(4.5);
  });

  it('offers the half-height upper pyramid as a separate volume-ratio exercise', async () => {
    const { scene, slots, point } = await openFigure('volume');
    expect(slots.numerator).toEqual([scene.polyhedra[0].id]);
    expect(slots.denominator).toEqual(['figure']);
    for (const id of ['M', 'N', 'K', 'L']) expect(radToNumber(point(id).z)).toBe(radToNumber(point('S').z) / 2);
  });

  it('reconstructs all five segments of the 40-unit surface path', async () => {
    const { scene, point } = await openFigure('paths');
    expect(vApprox(point('P'))).toEqual([0, 6, 11]);
    expect(vApprox(point('Q'))).toEqual([30, 6, 1]);
    expect(scene.segments).toHaveLength(5);
    const route = ['P', 'M', 'N', 'K', 'L', 'Q'];
    const length = route.slice(1).reduce((total, next, index) => {
      const previous = route[index];
      expect(scene.segments.some(({ a, b }) => [a, b].includes(previous) && [a, b].includes(next))).toBe(true);
      return total + Math.sqrt(radToNumber(vLenSq(vSub(point(next), point(previous)))));
    }, 0);
    expect(length).toBe(40);
  });

  it('keeps the origin M and the tilted plane in the Cartesian frame of the lesson', async () => {
    const { document, slots, point } = await openFigure('coordinates');
    expect(document.presentation.flags.axes).toBe(true);
    expect(slots).toMatchObject({ point: ['C'], plane: ['A', 'B', 'C1'] });
    expect(vApprox(point('M'))).toEqual([0, 0, 0]);
    expect(vApprox(point('A'))).toEqual([-2, 0, 0]);
    expect(vApprox(point('B'))).toEqual([2, 0, 0]);
    const [x, y, z] = vApprox(point('C1'));
    expect(x).toBe(0);
    expect(y).toBeCloseTo(2 * Math.sqrt(3), 12);
    expect(z).toBe(2);
  });
});
