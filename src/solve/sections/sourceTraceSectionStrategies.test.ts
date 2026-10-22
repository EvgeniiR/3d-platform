/** Generated source configurations; no catalogue identity or coordinate ratio enters a proof. */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { crossSection, polygonArea } from '../../geometry/section';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { planeOfSlot } from '../givenPlane';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS } from './registry';
import { solvePreparedSection } from './solve';
import { sectionTraceCertificate } from './traceCertificate';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';

it.each([
  ['1/3', '1/4', '2/3'],
  ['1/4', '2/5', '3/4'],
])('closes triangular faces from signed shares %s, %s, %s', (m, n, k) => {
  let scene = templateScene('tetrahedron', { a: '6' });
  for (const [name, a, b, t] of [
    ['M', 'A', 'B', m],
    ['N', 'B', 'C', n],
    ['K', 'C', 'D', k],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(prepared.capability.family).toBe('source-boundary');
  expect(prepared.generation?.some((stage) => stage.id === 'boundary')).toBe(true);
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved') throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const exact = crossSection(input.faces!, given.plane);
  if (!exact.ok || exact.section.kind !== 'polygon' || outcome.kind !== 'section') throw Error('Expected complete section area');
  expect(radEq(outcome.squaredArea, polygonArea(exact.section.polygon).underRoot)).toBe(true);
  expect(outcome.proof.applications.filter((app) => app.rule === 'section.menelaus').length).toBeGreaterThan(0);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.boundary')).toBe(true);
  const selected = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!;
  expect(sectionTraceCertificate(outcome.snapshot, selected.recipe, outcome.proof)).not.toBeNull();
});

it.each([
  ['2', '3', '5', '1/3', '2/3', '1/4'],
  ['sqrt(2)', '5', '7', '1/4', '2/5', '2/3'],
])('closes uncatalogued parallelogram faces on a box %s by %s by %s', (a, b, c, m, n, k) => {
  let scene = templateScene('box', { a, b, c });
  for (const [name, first, second, t] of [
    ['M', 'A', 'B', m],
    ['N', 'B', 'C', n],
    ['K', 'D', 'D1', k],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: first, b: second, t } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const prepared = prepareSection(input, 'section', []);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(prepared.capability.family).toBe('source-boundary');
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved') throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const exact = crossSection(input.faces!, given.plane);
  if (!exact.ok || exact.section.kind !== 'polygon' || outcome.kind !== 'section') throw Error('Expected complete section area');
  expect(radEq(outcome.squaredArea, polygonArea(exact.section.polygon).underRoot)).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.parallelogram-trace-division')).toBe(true);
  const selected = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!;
  expect(sectionTraceCertificate(outcome.snapshot, selected.recipe, outcome.proof)).not.toBeNull();
});

it('uses the same face closure on a regular prism without a new boundary scenario', () => {
  let scene = templateScene('prism', { n: '4', a: '3', h: '5' });
  for (const [name, a, b, t] of [
    ['M', 'A', 'A1', '1/3'],
    ['N', 'B', 'B1', '2/5'],
    ['K', 'C', 'C1', '3/4'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const prepared = prepareSection(input, 'section', []);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(prepared.capability.family).toBe('source-boundary');
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved') throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const exact = crossSection(input.faces!, given.plane);
  if (!exact.ok || exact.section.kind !== 'polygon' || outcome.kind !== 'section') throw Error('Expected complete section area');
  expect(radEq(outcome.squaredArea, polygonArea(exact.section.polygon).underRoot)).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'definition.prism')).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.parallelogram-trace-division')).toBe(true);
  const selected = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!;
  expect(sectionTraceCertificate(outcome.snapshot, selected.recipe, outcome.proof)).not.toBeNull();
});

it.each([
  ['1/5', '4/5', '20736/625'],
  ['1/4', '3/4', '729/16'],
  ['1/3', '2/3', '64'],
  ['2/5', '3/5', '46656/625'],
  ['3/5', '2/5', '46656/625'],
  ['2/3', '1/3', '64'],
  ['3/4', '1/4', '729/16'],
  ['4/5', '1/5', '20736/625'],
])('transfers equal triangular-face shares %s without a new boundary scenario', (t, complement, squared) => {
  let scene = templateScene('tetrahedron', { a: '6' });
  for (const [name, a, b, share] of [
    ['M', 'A', 'B', t],
    ['N', 'A', 'C', t],
    ['K', 'C', 'D', complement],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t: share } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const prepared = prepareSection(input, 'section', []);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(prepared.capability.family).toBe('source-boundary');
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved' || outcome.kind !== 'section')
    throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  // Independent school area: the two section directions follow opposite tetrahedron
  // edges, which are perpendicular; side lengths are 6t and 6(1−t).
  expect(radEq(outcome.squaredArea, parseExact(squared))).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.thales-converse')).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.thales')).toBe(true);
  const selected = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!;
  expect(sectionTraceCertificate(outcome.snapshot, selected.recipe, outcome.proof)).not.toBeNull();
});

it.each(['1/3', '4', 'sqrt(2)'])('reuses the direct Thales scale of a parallel construction at cube scale %s', (a) => {
  const original = findLibraryTask('supplement1-cube-nm-parallel-ab1')!;
  for (const method of ['synthetic', 'traces'] as const) {
    const loaded = loadLibraryTask({ ...original, template: { ...original.template, params: { ...original.template.params, a } } });
    if (!loaded.ok) throw Error(loaded.error);
    loaded.loaded.scene.points.forEach((point, at) => {
      point.name = `X${at + 1}`;
    });
    loaded.loaded.scene.points.reverse();
    const input = { ...assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots, taskKind: 'section' }), method };
    const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedSection(prepared);
    if (outcome.status !== 'proved' || outcome.kind !== 'section') throw Error(outcome.status);
    const plane = planeOfSlot(input, 'plane');
    if (typeof plane === 'string') throw Error(plane);
    const exact = crossSection(input.faces!, plane.plane);
    if (!exact.ok || exact.section.kind !== 'polygon') throw Error('Missing exact contour');
    expect(radEq(outcome.squaredArea, polygonArea(exact.section.polygon).underRoot)).toBe(true);
    expect(outcome.proof.applications.some((app) => app.rule === 'section.thales')).toBe(true);
    expect(outcome.proof.applications.some((app) => app.rule === 'section.thales-converse')).toBe(false);
  }
});
