import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { prepareSectionSource } from './prepare';
import { solveSection } from './solve';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';

afterEach(() => setAppLocale('ru'));

function rightPrismInput(a: string, b: string) {
  const original = templateScene('general-prism', { a, b, angle: '60', h: '5', foot: 'A' });
  const { scene } = addPoint(original, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'A', m: '3', n: '1' } });
  const k = scene.points.find(({ name }) => name === 'K')!.id;
  const names: Readonly<Record<string, string>> = { A: 'U', B: 'V', C: 'W', A1: 'U1', B1: 'V1', C1: 'W1', [k]: 'T' };
  scene.points.reverse().forEach((point) => {
    point.name = names[point.id];
  });
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['C1', 'B1', k] } }), method: 'traces' as const };
}

it('proves the leg is a section height from the given sides and angle of a renamed triangular prism', () => {
  setAppLocale('en');
  const input = rightPrismInput('4', '8');
  const result = solveSection(input, 'section');
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.squaredArea, parseExact('1275/2'))).toBe(true);
  expect(result.solution.argument).toBe('school');
  expect(result.derivation.gaps).toEqual([]);
  const { applications, root } = result.proof;
  const rootApplication = applications.find(({ id }) => id === root.app)!;
  const area = rootApplication.premises
    .map(({ app }) => applications.find(({ id }) => id === app)!)
    .find(({ binding }) => binding.kind === 'section.area-parallel-bases');
  expect(area?.binding).toMatchObject({ kind: 'section.area-parallel-bases', vertex: 'B1', foot: input.slots.plane[2].id });
  expect(applications.some(({ binding }) => binding.kind === 'metric.pythagoras-converse' && binding.at === 'B')).toBe(true);
  const { steps } = result.solution;
  const rows = steps.flatMap(({ lines }) => lines);
  expect(rows.join(' ')).toMatch(/TV_\{1\}|V_\{1\}T/);
  expect(rows).toContain('UW\\cos\\angle VUW=8\\cdot \\dfrac{1}{2}=4=UV');
  expect(rows.some((row) => /^S_\{.*=S_\{/.test(row))).toBe(false);
  expect(steps.flatMap(({ title, note }) => [title, note]).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
});

it('does not call the leg the height when the native angle at its foot is oblique', () => {
  const prepared = prepareSectionSource(rightPrismInput('5', '8'), 'section');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const proposed = sourceTraceSectionBoundaries(prepared, { rightPrismTrapezoid: true });
  expect(proposed.plans.length).toBeGreaterThan(0);
  expect(proposed.plans.every(({ demands }) => demands.every(({ binding }) => binding.kind !== 'section.area-parallel-bases'))).toBe(true);
});

it('opens an isosceles prism cut with its trace and writes the altitude with the checked side names', () => {
  const original = templateScene('prism', { n: '3', a: '6', h: '4', origin: 'vertex' });
  const { scene } = addPoint(original, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } });
  const k = scene.points.find(({ name }) => name === 'K')!.id;
  const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [k, 'B1', 'C1'] } }), method: 'traces' as const };
  const result = solveSection(input, 'section');
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.squaredArea, parseExact('448'))).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  const { steps } = result.solution;
  const contourAt = steps.findIndex(({ lines }) => lines.some((row) => row.includes('\\cap') && row.includes('многогранник')));
  const legAt = steps.findIndex(({ lines }) => lines.some((row) => /(?:B_\{1\}K|KB_\{1\}).*32/.test(row)));
  expect(contourAt).toBeGreaterThanOrEqual(0);
  expect(legAt).toBeGreaterThan(contourAt);
  expect(
    steps
      .slice(0, contourAt)
      .flatMap(({ lines }) => lines)
      .some((row) => /[BC][BC]_\{1\}\\perp/.test(row)),
  ).toBe(false);
  const height = steps.find(({ lines }) =>
    lines.some((row) => /\\dfrac\{(?:B_\{1\}C_\{1\}|C_\{1\}B_\{1\})-(?:KP_\{1\}|P_\{1\}K)\}\{2\}/.test(row)),
  );
  expect(height?.lines.some((row) => /[abc]=/.test(row))).toBe(false);
  expect(height?.lines.some((row) => row.endsWith('=2\\sqrt{7}'))).toBe(true);
  expect(steps.find(({ defines, definedPoints }) => defines === 'H' || definedPoints?.includes('H'))).toBe(height);
  const contour = steps[contourAt].lines
    .find((row) => row.includes('\\cap') && row.includes('многогранник'))!
    .split('=')
    .at(-1)!;
  const area = steps.at(-1)!;
  const areaRows = area.lines.filter((row) => row.startsWith('S_'));
  expect(areaRows.length).toBeGreaterThan(0);
  expect(areaRows.every((row) => row.startsWith(`S_{${contour}}=`))).toBe(true);
  expect(area.title).toContain(contour.replaceAll('_{1}', '₁'));
});
