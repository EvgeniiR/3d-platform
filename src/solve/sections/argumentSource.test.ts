import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { auxiliaryId } from '../claim/identity';
import { SECTION_AUTHORITY, compatibleSectionSourceExtension } from '../rules/sectionSources';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { prepareSectionSource } from './prepare';
import { authenticateSectionArgumentSnapshot } from './argumentSource';

function source(includeHelper = false) {
  const scene = templateScene('tetrahedron', { a: '6' });
  for (const [id, a, b] of [
    ['M', 'A', 'B'],
    ['N', 'A', 'C'],
    ['K', 'C', 'D'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
  if (includeHelper) scene.points.push({ id: 'T', name: 'Teacher helper', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } });
  const prepared = prepareSectionSource(
    { ...assembleSolveInput({ scene, slots: { plane: ['M', 'N', 'K'] } }), method: 'synthetic' },
    'section',
  );
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return prepared;
}

it('authenticates stored section construction choices directly from original source and boundary slots', () => {
  const prepared = source(),
    definition = { kind: 'midpoint' as const, a: 'B', b: 'D' },
    point = auxiliaryId(definition);
  const choices = {
    auxiliaries: { [point]: { origin: 'auxiliary' as const, definition } },
    planes: {},
    goalCorners: [{ point, edge: ['B', 'D'] as const }],
  };
  const snapshot = authenticateSectionArgumentSnapshot(prepared, choices);
  expect(snapshot).not.toBeNull();
  expect(SECTION_AUTHORITY.validate(snapshot!)).toBe(true);
  expect(compatibleSectionSourceExtension(prepared.base, snapshot!)).toBe(true);
  expect(boundaryInventoryCycle(sectionBoundaryInventory(snapshot!)!, snapshot!.section!.goalCorners, ['M', 'N', 'K', point])).toEqual(
    expect.arrayContaining(['M', 'N', 'K', point]),
  );
  const wrong = { kind: 'division' as const, a: 'B', b: 'D', t: parseExact('1/3') },
    wrongPoint = auxiliaryId(wrong);
  expect(
    authenticateSectionArgumentSnapshot(prepared, {
      auxiliaries: { [wrongPoint]: { origin: 'auxiliary', definition: wrong } },
      planes: {},
      goalCorners: [{ point: wrongPoint, edge: ['B', 'D'] }],
    }),
  ).toBeNull();
});

it('authenticates a demanded authored helper and dependent definition outside the original question ancestry', () => {
  const prepared = source(true),
    definition = { kind: 'midpoint' as const, a: 'M', b: 'T' },
    point = auxiliaryId(definition);
  expect(prepared.base.points.T).toBeUndefined();
  const snapshot = authenticateSectionArgumentSnapshot(prepared, {
    sourcePoints: ['T'],
    planes: {},
    goalCorners: [],
    auxiliaries: { [point]: { origin: 'auxiliary', definition } },
  });
  expect(snapshot).not.toBeNull();
  expect(snapshot!.points.T.name).toBe('Teacher helper');
  expect(snapshot!.points[point].definition).toEqual(definition);
  expect(compatibleSectionSourceExtension(prepared.base, snapshot!)).toBe(true);
});

it('preserves mathematical source compatibility across names and spelling order of the same question plane', () => {
  const prepared = source(),
    scene = structuredClone(prepared.scene);
  scene.points.forEach((point, at) => {
    point.name = `Teacher ${at + 1}`;
  });
  const renamed = prepareSectionSource(
    { ...assembleSolveInput({ scene, slots: { plane: ['K', 'N', 'M'] } }), method: 'synthetic' },
    'section',
  );
  if (renamed.status !== 'ready') throw Error(renamed.status);
  expect(renamed.question.plane).toBe(prepared.question.plane);
  expect(compatibleSectionSourceExtension(prepared.base, renamed.base)).toBe(true);
});

it('retains alternative exact corner definitions in one active source while each argument selects its own contour', () => {
  const prepared = source(),
    midpoint = { kind: 'midpoint' as const, a: 'B', b: 'D' },
    division = {
      kind: 'division' as const,
      a: 'B',
      b: 'D',
      t: parseExact('1/2'),
    };
  const first = auxiliaryId(midpoint),
    second = auxiliaryId(division);
  const initial = authenticateSectionArgumentSnapshot(prepared, {
    auxiliaries: { [first]: { origin: 'auxiliary', definition: midpoint } },
    planes: {},
    goalCorners: [{ point: first, edge: ['B', 'D'] }],
  })!;
  const union = authenticateSectionArgumentSnapshot(prepared, {
    auxiliaries: {
      [first]: { origin: 'auxiliary', definition: midpoint },
      [second]: { origin: 'auxiliary', definition: division },
    },
    planes: {},
    goalCorners: [
      { point: first, edge: ['B', 'D'] },
      { point: second, edge: ['B', 'D'] },
    ],
  })!;
  expect(union).not.toBeNull();
  expect(compatibleSectionSourceExtension(initial, union)).toBe(true);
  const inventory = sectionBoundaryInventory(union)!;
  for (const point of [first, second])
    expect(
      boundaryInventoryCycle(
        inventory,
        union.section!.goalCorners.filter((role) => role.point === point),
        ['M', 'N', 'K', point],
      ),
    ).not.toBeNull();
  expect(boundaryInventoryCycle(inventory, union.section!.goalCorners, ['M', 'N', 'K', first, second])).toBeNull();
});
