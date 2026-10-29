import { expect, it } from 'vitest';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { partSourceAuthority } from './authority';
import { preparePartSource } from './prepare';
import { partGoalPattern } from './discovery';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { PART_RULES } from './registry';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { solvePartVolume } from './solve';
import { partsOutcome } from '../partsPublic';

it('discovers an ordered tetrahedral part ratio from source-only roles and open original theorem packages', () => {
  let scene = templateScene('box', { a: '6', b: '8', c: '10' });
  const tetra = ['A', 'B', 'D', 'A1'],
    cut = ['P', 'Q', 'R'];
  cut.forEach((id, at) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b: tetra[at + 1], t: ['1/2', '1/3', '1/4'][at] } }),
  );
  scene = withPolyhedron(scene, ['A', ...cut]);
  scene = withPolyhedron(scene, [...tetra.slice(1), ...cut]);
  const source = preparePartSource('solid-volume-ratio', {
    scene,
    method: 'synthetic',
    slots: {},
    targetSlots: {
      numerator: polyhedronId([...tetra.slice(1), ...cut]),
      denominator: polyhedronId(['A', ...cut]),
    },
  });
  if (source.status !== 'ready') throw Error(source.reason);
  const authority = partSourceAuthority(source.question);
  const workspace = createExtensibleInferenceWorkspace(
    source.snapshot,
    source.context,
    PART_RULES,
    authority,
    undefined,
    ordinarySourceChecks(PART_RULES),
  );
  const search = createIncrementalSearch({
    workspace,
    authority,
    context: source.context,
    registry: PART_RULES,
    roots: [partGoalPattern(source.question, source.configuration)],
    discover: ordinaryDiscovery,
  });
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(
    search.roots(),
    JSON.stringify(search.diagnostics(), (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).not.toEqual([]);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'volume-ratio', value: parseExact('23') });
  expect(workspace.edges.some((edge) => edge.rule === 'volume.tetrahedron-cut')).toBe(true);
  expect(workspace.edges.some((edge) => edge.rule === 'volume.partition-ratio')).toBe(true);
});

it('opens a selected inverse-apothem pyramid volume through the common source and general quantity goals', () => {
  let scene = templateScene('pyramid', { n: '4', a: '6', heightMode: 'apothem', apothem: '5' });
  const cut = ['E', 'F', 'G', 'H'];
  cut.forEach((id, at) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b: ['A', 'B', 'C', 'D'][at], t: '1/2' } }),
  );
  scene = withPolyhedron(scene, ['S', ...cut]);
  const source = preparePartSource('solid-volume', {
    scene,
    method: 'synthetic',
    slots: {},
    targetSlots: { body: polyhedronId(['S', ...cut]) },
  });
  if (source.status !== 'ready') throw Error(source.reason);
  const authority = partSourceAuthority(source.question);
  const workspace = createExtensibleInferenceWorkspace(source.snapshot, source.context, PART_RULES, authority, undefined, [
    ...ordinarySourceChecks(PART_RULES),
    ...PART_RULES.filter((rule) => rule.id === 'volume.pyramid-whole' || rule.id === 'volume.pyramid-cut').map((rule) => rule.check),
  ]);
  const search = createIncrementalSearch({
    workspace,
    authority,
    context: source.context,
    registry: PART_RULES,
    roots: [partGoalPattern(source.question, source.configuration)],
    discover: ordinaryDiscovery,
  });
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(
    search.roots(),
    JSON.stringify(search.diagnostics(), (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).not.toEqual([]);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'polyhedron-volume-sq', value: parseExact('36') });
  expect(workspace.edges.some((edge) => edge.rule === 'pyramid.apothem-height')).toBe(true);
});

it('publishes the requested ordered ratio through the declared ordinary language and rejects a missing original cut checker', () => {
  let scene = templateScene('box', { a: '6', b: '8', c: '10' });
  const tetra = ['A', 'B', 'D', 'A1'],
    cut = ['P', 'Q', 'R'];
  cut.forEach((id, at) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b: tetra[at + 1], t: ['1/2', '1/3', '1/4'][at] } }),
  );
  scene = withPolyhedron(scene, ['A', ...cut]);
  scene = withPolyhedron(scene, [...tetra.slice(1), ...cut]);
  const input = {
    scene,
    method: 'synthetic' as const,
    slots: {},
    targetSlots: { numerator: polyhedronId([...tetra.slice(1), ...cut]), denominator: polyhedronId(['A', ...cut]) },
  };
  const prepared = preparePartSource('solid-volume-ratio', input);
  expect(prepared).not.toHaveProperty('plans');
  const result = solvePartVolume('solid-volume-ratio', input);
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value).toEqual({ ratio: parseExact('23') });
  expect(result.solution.answerTex).toContain('23');
  const published = partsOutcome('volume-ratio', input);
  expect(published?.ok).toBe(true);
  if (!published?.ok) throw Error('The original ordered target must publish');
  expect(published.solution.cues).toEqual(
    expect.arrayContaining([
      { kind: 'body', id: input.targetSlots.numerator, color: 'a' },
      { kind: 'body', id: input.targetSlots.denominator, color: 'b' },
    ]),
  );
  expect(
    solvePartVolume('solid-volume-ratio', input, { rules: PART_RULES.filter((rule) => rule.id !== 'volume.tetrahedron-cut') }).status,
  ).not.toBe('proved');
});
