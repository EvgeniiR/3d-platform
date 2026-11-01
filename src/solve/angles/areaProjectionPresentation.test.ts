import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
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
