import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { withCompetitionScope } from '../claim/competitionScope';
import type { CompetitionPool } from '../claim/competition';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { replay } from '../claim/replay';
import { candidate, fixed, ref } from '../claim/core.testSupport';
import { checkedConstructorProgram, constructorSnapshot } from '../claim/constructorComposition.testSupport';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT as context } from '../claim/policy';
import type { Claim } from '../claim/types';
import { definitionBox } from '../rules/definitionBoxPrism';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { sourceAdmit } from '../rules/pilotSources';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { metricParallelHeights } from '../rules/parallelHeights';
import { fragmentFixture } from '../templates/dihedralRealization.testSupport';
import { createParallelHeightsTemplate, parallelHeightsProfile } from '../templates/parallelHeights';
import { areaProjectionGroups } from './areaProjectionPresentation';

afterEach(() => setAppLocale('ru'));
const physicalRows = (lines: readonly string[]) =>
  lines.reduce((sum, line) => sum + (line.includes('\\begin{aligned}') ? line.split('\\\\').length : 1), 0);

it('prices the actual one-row equal-height reading separately from the full right-triangle height calculation', () => {
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(3, 0, 0), C: fixed(0, 1, 0), E: fixed(0, 0, 4), F: fixed(3, 0, 4) },
    planes: { base: { triple: ['A', 'B', 'C'] } },
    sources: {},
    reservedNames: [],
  });
  const inputs: Claim[] = [
    { kind: 'equal-directed-segments', first: ['A', 'E'], second: ['B', 'F'] },
    { kind: 'line-perp-plane', line: ['A', 'E'], plane: 'base' },
    { kind: 'line-perp-plane', line: ['B', 'F'], plane: 'base' },
    { kind: 'in-plane', point: 'A', plane: 'base' },
    { kind: 'in-plane', point: 'B', plane: 'base' },
    { kind: 'length-sq', segment: ['A', 'B'], value: q('9') },
    { kind: 'length-sq', segment: ['A', 'E'], value: q('16') },
  ];
  for (const second of ['F', 'B']) {
    const f = fragmentFixture(
      snapshot,
      inputs,
      {
        kind: 'metric.parallel-heights',
        first: 'E',
        second,
        firstFoot: 'A',
        secondFoot: 'B',
        firstTop: 'E',
        secondTop: 'F',
        helper: 'F',
        plane: 'base',
      },
      metricParallelHeights,
    );
    const render = createParallelHeightsTemplate(f.snapshot, f.proof, f.math);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = render(f.root, f.context)!;
      expect(physicalRows(fragment.lines)).toBe(second === 'F' ? 1 : 6);
      expect(parallelHeightsProfile(f.root, new Map())).toBe(second === 'F' ? 1 : 7);
      expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(parallelHeightsProfile(f.root, new Map())!);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      fragment.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      expect(fragment.lines.join(' ')).toContain(second === 'F' ? 'EF=AB=3' : 'EB');
    }
  }
});

it('keeps an equal-height helper introduced by an original constructor in its explicit construction event', () => {
  const first = { kind: 'midpoint', a: 'A', b: 'A1' } as const,
    second = { kind: 'midpoint', a: 'B', b: 'B1' } as const;
  const snapshot = constructorSnapshot([first, second]),
    rules = [definitionBox, sourceAdmit, constructionMidpoint, incidenceDefinition, metricParallelHeights];
  const program = checkedConstructorProgram(snapshot, rules),
    box = program.add({ kind: 'definition.box', source: 'figure' });
  const n = auxiliaryId(first),
    m = auxiliaryId(second);
  const firstApp = program.add({ ...first, kind: 'construction.midpoint', point: n }),
    helper = program.add({ ...second, kind: 'construction.midpoint', point: m });
  const member = (point: string) => ref(program.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'base' } }));
  const length = (a: string, b: string) => {
    const source = Object.entries(snapshot.sources).find(
      ([, { claim }]) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b),
    );
    if (!source) throw Error('Missing native length source');
    return ref(program.add({ kind: 'source.admit', source: source[0] }));
  };
  const metric = program.add(
    {
      kind: 'metric.parallel-heights',
      first: n,
      second: m,
      firstFoot: 'A',
      secondFoot: 'B',
      firstTop: 'A1',
      secondTop: 'B1',
      helper: m,
      plane: 'base',
    },
    [
      ref(firstApp),
      ref(helper),
      program.port(box, { kind: 'equal-directed-segments', first: ['A', 'A1'], second: ['B', 'B1'] }),
      program.port(box, { kind: 'line-perp-plane', line: ['A', 'A1'], plane: 'base' }),
      program.port(box, { kind: 'line-perp-plane', line: ['B', 'B1'], plane: 'base' }),
      member('A'),
      member('B'),
      length('A', 'B'),
      length('A', 'A1'),
    ],
  );
  const submitted = candidate(program.applications, metric);
  expect(replay(snapshot, submitted.candidate, submitted.store, rules, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
  const groups = areaProjectionGroups(program.applications, () => 0);
  expect(groups.find((group) => group.includes(metric.id))).toEqual([metric.id]);
  // A midpoint keeps its earlier construction step; the existing division-helper
  // phase may hold its construction beside the metric instead. Neither is inlined.
  expect(groups.findIndex((group) => group.includes(helper.id))).toBeLessThan(groups.findIndex((group) => group.includes(metric.id)));
  expect(groups.every((group) => group.flatMap((id) => program.applications.find((app) => app.id === id)!.introduces).length <= 1)).toBe(
    true,
  );
  expect(new Set(groups.flat())).toEqual(new Set(program.applications.map((app) => app.id)));
  expect(groups.flat()).toHaveLength(program.applications.length);
});

it.each([false, true])('keeps the ordinary near-bound box proof complete with renamed authored points = %s', (renamed) => {
  const scene = templateScene('box', { a: '4', b: '3', c: '12' });
  if (renamed)
    scene.points.forEach((point, index) => {
      point.name = `${point.name[0]}${1000 + index}`;
    });
  const input = {
    ...assembleSolveInput({
      scene,
      taskKind: 'angle-planes',
      slots: { plane1: ['A', 'B', 'C'], plane2: ['A', 'B1', 'D1'] },
    }),
    method: 'synthetic' as const,
  };
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const pools: CompetitionPool[] = [];
    const result = withCompetitionScope({ id: 'equal-height-side-support', collect: (pool) => pools.push(pool) }, () =>
      solve('angle-planes', input),
    );
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Missing checked proof' : result.error);
    const diagnostics = result.diagnostics,
      proof = diagnostics.proof,
      pool = pools.find((pool) => pool.candidates.some((entry) => entry.proof.root.app === proof.root.app))!;
    const entry = pool.candidates.find((entry) => entry.proof.root.app === proof.root.app)!;
    expect(
      replay(entry.plan.snapshot, entry.candidate, entry.store, pool.registry, entry.limits, pool.authority, {
        context: pool.context,
        goalPolicy: entry.plan.goalPolicy,
      }).ok,
    ).toBe(true);
    expect(auditPublishedSolution(result.solution, diagnostics).gaps).toEqual([]);
    expect(result.solution.steps).toHaveLength(5);
    const metric = proof.applications.find((app) =>
      app.outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes('B1') && claim.segment.includes('D1')),
    )!;
    expect(
      metric.outputs.find((claim) => claim.kind === 'length-sq' && claim.segment.includes('B1') && claim.segment.includes('D1')),
    ).toEqual({ kind: 'length-sq', segment: ['B1', 'D1'], value: q('25') });
    const step = result.solution.steps.find((step) => diagnostics.blocks[step.id]?.includes(metric.id))!;
    if (metric.binding.kind === 'metric.parallel-heights') {
      expect(step.lines.some((line) => line.endsWith('=5'))).toBe(true);
      if (!renamed) expect(step.lines.some((line) => line.includes('B_{1}D_{1}=BD=5'))).toBe(true);
    } else {
      expect(metric.binding.kind).toBe('metric.pythagoras');
      expect(step.lines.some((line) => line.endsWith('=25'))).toBe(true);
    }
    expect(diagnostics.blocks[step.id].some((id) => proof.applications.find((app) => app.id === id)?.rule === 'metric.pythagoras')).toBe(
      true,
    );
    for (const step of result.solution.steps) {
      expect(physicalRows(step.lines)).toBeLessThanOrEqual(9);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
    }
    const coordinate = solve('angle-planes', { ...input, method: 'coordinate' });
    expect(coordinate.ok && coordinate.solution.answerTex).toBe(result.solution.answerTex);
  }
});
