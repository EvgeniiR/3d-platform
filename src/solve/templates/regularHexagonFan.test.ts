import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq, radIsZero, radSquare } from '../../math/rad';
import { vCross, vDot, vEq, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import { createFigureSnapshot } from '../rules/figureSources';
import { definitionRegularBase } from '../rules/definitionRegular';
import { sourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { regularHexagonArea } from '../rules/regularHexagonArea';
import { fragmentFixture } from './dihedralRealization.testSupport';

it.each(['1/3', 'sqrt(2)', '7/2'])('illustrates the checked six-equilateral theorem exactly at scale %s in both cycle orders', (side) => {
  const snapshot = createFigureSnapshot(templateScene('prism', { n: '6', a: side, h: '3' }), [], {}, {})!;
  if (snapshot.figure?.kind !== 'regular-prism') throw Error('Missing admitted regular source');
  for (const cycle of [snapshot.figure.bottom, [...snapshot.figure.bottom].reverse()]) {
    const f = fragmentFixture(
      snapshot,
      [
        { kind: 'regular-polygon', cycle },
        { kind: 'length-sq', segment: [cycle[0], cycle[1]], value: radSquare(parseExact(side)) },
      ],
      { kind: 'area.regular-hexagon', cycle },
      regularHexagonArea,
    );
    const before = stableKey(f.proof);
    const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
    const root = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(f.root.id))!;
    const triangles = root.cues.filter((cue) => cue.kind === 'polygon' && cue.points.length === 3);
    expect(triangles).toHaveLength(6);
    const first = triangles[0];
    if (first.kind !== 'polygon') throw Error('Missing triangular illustration');
    const common = first.points.filter((point) =>
      triangles.every((triangle) => triangle.kind === 'polygon' && triangle.points.some((other) => vEq(point, other))),
    );
    expect(common).toHaveLength(1);
    const vertices = cycle.map((id) => f.proof.points[id]);
    expect(vertices.some((point) => vEq(point, common[0]))).toBe(false);
    const normal = vCross(vSub(vertices[1], vertices[0]), vSub(vertices[2], vertices[0]));
    for (const triangle of triangles) {
      if (triangle.kind !== 'polygon') throw Error('Missing triangle');
      for (const [at, point] of triangle.points.entries()) {
        expect(radIsZero(vDot(normal, vSub(point, vertices[0])))).toBe(true);
        expect(radEq(vLenSq(vSub(point, triangle.points[(at + 1) % 3])), radSquare(parseExact(side)))).toBe(true);
      }
    }
    expect(stableKey(f.proof)).toBe(before);
    expect(Object.keys(rendered.names).every((id) => !!f.proof.points[id])).toBe(true);
    expect(root.cues.filter((cue) => cue.kind === 'point').every((cue) => !vEq(cue.at, common[0]))).toBe(true);
    expect(() => renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, []))).toThrow();
  }
});

it.each([6, 8, 12])('does not infer an area fan from an unconsumed regular %s-gon source', (n) => {
  const snapshot = createFigureSnapshot(templateScene('prism', { n: String(n), a: '4', h: '3' }), [], {}, {})!;
  if (snapshot.figure?.kind !== 'regular-prism') throw Error('Missing regular source');
  const cycle = snapshot.figure.bottom;
  const binding = { kind: 'definition.regular-base' as const, source: 'figure' as const, cycle, planes: sourceDeclarationPlanes(snapshot) };
  const declared = definitionRegularBase.check(snapshot, binding, [])!;
  const output = declared.outputs.findIndex((claim) => claim.kind === 'regular-polygon');
  const f = fragmentFixture(snapshot, [], binding, definitionRegularBase, output);
  const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
  expect(rendered.steps.flatMap((step) => step.cues).filter((cue) => cue.kind === 'polygon' && cue.points.length === 3)).toEqual([]);
});

it('rejects a nonregular six-point premise before any illustrative fan can be issued', () => {
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({ A: [0, 0], B: [3, 0], C: [5, 1], D: [4, 4], E: [1, 5], F: [-1, 2] }).map(([name, [x, y]]) => [
        name,
        { ...fixed(x, y, 0), name },
      ]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
  expect(() =>
    fragmentFixture(
      snapshot,
      [
        { kind: 'regular-polygon', cycle },
        { kind: 'length-sq', segment: ['A', 'B'], value: parseExact('9') },
      ],
      { kind: 'area.regular-hexagon', cycle },
      regularHexagonArea,
    ),
  ).toThrow();
});
