import { expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { templateScene } from '../../test/scenes';
import { freezeSnapshot, planeId } from '../claim/identity';
import { incrementalParts } from '../rules/incrementalParts';
import type { ConstructionRequest } from '../planning/constructionRequests';
import { radEq } from '../../math/rad';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { partGoalPolicy } from './solve';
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
  const reason = published.solution.steps.map((step) => step.note).join(' ');
  expect(reason).toMatch(/противоположная грань остаётся общей|opposite face stays fixed/);
  expect(reason).not.toMatch(/гомотетия|dilation/i);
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

it.each([
  ['1/2', '1/2', '1/8', '7/8', '1/7'],
  ['1/3', '2/3', '1/27', '26/27', '1/26'],
])('reads a common oriented cut share %s from the apex as a dilation', (t, reverse, small, rest, ratio) => {
  let scene = templateScene('box', { a: '3', b: '4', c: '5' });
  const base = ['B', 'D', 'A1'],
    cut = ['U', 'K', 'L'];
  cut.forEach((id, at) =>
    scene.points.push({
      id,
      name: id,
      role: 'aux',
      def: at === 1 ? { kind: 'on-line', a: base[at], b: 'A', t: reverse } : { kind: 'on-line', a: 'A', b: base[at], t },
    }),
  );
  const numerator = ['A', ...cut],
    denominator = [...base, ...cut];
  scene = withPolyhedron(withPolyhedron(scene, numerator), denominator);
  const previous = appLocale();
  try {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = partsOutcome('volume-ratio', {
        scene,
        method: 'synthetic',
        slots: {},
        targetSlots: { numerator: polyhedronId(numerator), denominator: polyhedronId(denominator) },
      });
      if (!result?.ok) throw Error('Expected a checked selected-part ratio');
      const text = result.solution.steps.map((step) => step.note).join(' ');
      expect(text).toContain(locale === 'ru' ? 'Гомотетия с центром A' : 'dilation centred at A');
      const rows = result.solution.steps.flatMap((step) => step.lines).join('\n');
      const fraction = (raw: string) => {
        const [a, b] = raw.split('/');
        return `\\dfrac{${a}}{${b}}`;
      };
      expect(rows).toContain('\\dfrac{AU}{AB}=\\dfrac{AK}{AD}=\\dfrac{AL}{AA_{1}}');
      expect(rows).toContain(`^{3}=${fraction(small)}`);
      expect(rows).toContain(`1-${fraction(small)}=${fraction(rest)}`);
      expect(result.solution.answerTex).toContain(fraction(ratio));
    }
  } finally {
    setAppLocale(previous);
  }
});

it('keeps selected-body height acquisition on its actual target while retaining a cut pyramid height', () => {
  let scene = templateScene('pyramid', { n: '4', a: '6', h: '9' });
  const base = ['A', 'B', 'C', 'D'],
    cut = ['E', 'F', 'G', 'H'];
  for (let at = 0; at < cut.length; at++)
    scene.points.push({ id: cut[at], name: cut[at], role: 'aux', def: { kind: 'on-line', a: 'S', b: base[at], t: '1/3' } });
  scene = withPolyhedron(scene, ['S', ...base]);
  scene = withPolyhedron(scene, ['S', ...cut]);
  const prepared = preparePartSource('solid-volume', {
    scene,
    slots: {},
    method: 'synthetic',
    targetSlots: { body: polyhedronId(['S', ...cut]) },
  });
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const { id: _, ...data } = prepared.snapshot;
  const planes = { ...prepared.snapshot.planes };
  for (const cycle of [base, cut])
    for (let at = 0; at < cycle.length; at++) {
      const triple = [cycle[at], cycle[(at + 1) % cycle.length], cycle[(at + 2) % cycle.length]] as const;
      planes[planeId(triple)] = { triple };
    }
  const snapshot = freezeSnapshot({ ...data, planes });
  const requested: ConstructionRequest[][] = [];
  for (const vertices of [
    ['S', ...base],
    ['S', ...cut],
  ]) {
    const requests: ConstructionRequest[] = [];
    const cursor = incrementalParts({
      snapshot: () => snapshot,
      points: () => Object.keys(snapshot.points),
      goal: { kind: 'polyhedron-volume-sq', vertices },
      context: prepared.context,
      spend: () => true,
    });
    for (let next = cursor.next(); !next.done; next = cursor.next(null))
      if (next.value.kind === 'acquire') requests.push(next.value.request);
    requested.push(requests);
  }
  const isCutHeight = (request: ConstructionRequest) => {
    if (request.kind !== 'plane-projection' || request.point !== 'S') return false;
    const record = snapshot.planes[request.plane];
    return record && 'triple' in record && record.triple.every((point) => cut.includes(point));
  };
  expect(requested[0].some(isCutHeight)).toBe(false);
  expect(requested[1].some(isCutHeight)).toBe(true);
  expect(requested[0].some((request) => request.kind === 'plane-projection' && request.point === 'S')).toBe(true);
});

it.each([
  {
    mode: 'height',
    params: { n: '4', a: '2', h: '3' } as Record<string, string>,
    share: '1/5',
    wholeSquared: '16',
    smallSquared: '16/15625',
    heightRule: 'solid.pyramid-stated-height-volume',
    ceiling: 4,
  },
  {
    mode: 'apothem',
    params: { n: '4', a: '6', heightMode: 'apothem', apothem: '5' } as Record<string, string>,
    share: '1/2',
    wholeSquared: '2304',
    smallSquared: '36',
    heightRule: 'pyramid.apothem-height',
    ceiling: 7,
  },
])(
  'proves the started $mode cut volumes through the original height producer and fresh replay',
  ({ params, share, wholeSquared, smallSquared, heightRule, ceiling }) => {
    let scene = templateScene('pyramid', params);
    const base = ['A', 'B', 'C', 'D'],
      cut = ['E', 'F', 'G', 'H'];
    for (let at = 0; at < cut.length; at++)
      scene.points.push({ id: cut[at], name: cut[at], role: 'aux', def: { kind: 'on-line', a: 'S', b: base[at], t: share } });
    for (const refs of [
      ['S', ...base],
      ['S', ...cut],
      [...base, ...cut],
    ])
      scene = withPolyhedron(scene, refs);
    for (const [vertices, expected] of [
      [['S', ...base], wholeSquared],
      [['S', ...cut], smallSquared],
    ] as const) {
      const input = { scene, slots: {}, method: 'synthetic' as const, targetSlots: { body: polyhedronId(vertices) } };
      const prepared = preparePartSource('solid-volume', input);
      const outcome = solvePartVolume('solid-volume', input);
      expect(outcome.status).toBe('proved');
      if (prepared.status !== 'ready' || outcome.status !== 'proved') throw Error('Missing original selected-volume argument');
      expect('squared' in outcome.value && radEq(outcome.value.squared, parseExact(expected))).toBe(true);
      expect(outcome.visibleSteps).toBeLessThanOrEqual(ceiling);
      const authority = partSourceAuthority(prepared.question);
      const options = { context: outcome.proof.context, goalPolicy: partGoalPolicy(outcome.snapshot, prepared.question) };
      expect(
        replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, outcome.store, PART_RULES, undefined, authority, options).ok,
      ).toBe(true);
      const height = outcome.proof.applications.find((app) => app.rule === heightRule)!;
      expect(height).toBeDefined();
      if (height.binding.kind === 'solid.pyramid-stated-height-volume') {
        expect(height.binding).toMatchObject({ base, apex: 'S' });
        expect(height.premises).toHaveLength(1);
        const [area] = height.premises;
        expect(outcome.store[area.app].outputs[area.output]).toMatchObject({ kind: 'polygon-area-sq', cycle: base });
      }
      for (const app of [height.id, ...height.premises.map((premise) => premise.app)]) {
        const missing = { ...outcome.store };
        delete missing[app];
        expect(
          replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, missing, PART_RULES, undefined, authority, options).ok,
        ).toBe(false);
      }
    }
  },
);
