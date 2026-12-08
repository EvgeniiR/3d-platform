import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { radAdd, radDiv, radEq, radSquare, radSub, RAD_ONE } from '../math/rad';
import { parseExact } from '../math/parse';
import { type V3, vEq, vMid } from '../math/vec3';
import { resolvePoint } from './claim/truth';
import { solve } from './solvers';
import type { Cue } from './types';

/**
 * In the box ABCD A₁B₁C₁D₁ the plane AB₁C meets BM, where M divides DD₁ at the share s from D. With A the origin, B=(1,0,0),
 * D=(0,1,0) and the height 1 (a ratio is the same in every box) the plane is -x + y + z = 0 and BM meets it at B + (M - B) / (2 + s),
 * so BK:KM = 1 : (1 + s). The school argument reaches that by extending the line B₁X of the diagonal section and comparing two triangles.
 */
const task = findLibraryTask('supplement1-box-plane-ab1c')!;
const shares: readonly { m: string; n: string; s: string }[] = [
  { m: '1', n: '1', s: '1/2' },
  { m: '1', n: '2', s: '1/3' },
  { m: '2', n: '1', s: '2/3' },
  { m: '1', n: '3', s: '1/4' },
  { m: '3', n: '1', s: '3/4' },
];
const boxes = [
  { a: '4', b: '3', c: '6' },
  { a: '2', b: '5', c: '3' },
  { a: '1', b: '1', c: '1' },
];
afterEach(() => setAppLocale('ru'));

it.each(shares.flatMap((c) => boxes.flatMap((box) => [false, true].map((swap) => ({ ...c, box, swap })))))(
  'proves the share of BM cut by AB1C by the school argument: M=$m:$n box=$box swapped=$swap',
  ({ m, n, s, box, swap }) => {
    const variant = {
      ...task,
      template: { ...task.template, params: box },
      extras: [{ name: 'M', def: { kind: 'ratio', a: 'D', b: 'D1', m, n } }],
      slots: { ...task.slots, ...(swap ? { from: ['M'], to: ['B'] } : {}) },
    };
    const result = solve('segment-plane-ratio', { ...libraryInput(variant as typeof task).input, method: 'synthetic' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    // BK / KM with K at B + (M - B) / (2 + s): the part from B is 1 / (2 + s) of the segment.
    const part = radDiv(RAD_ONE, radAdd(parseExact('2'), parseExact(s)))!;
    const expected = swap ? radSquare(radDiv(radSub(RAD_ONE, part), part)!) : radSquare(radDiv(part, radSub(RAD_ONE, part))!);
    expect(result.solution.argument).toBe('school');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('missing semantic proof');
    const proof = result.diagnostics.proof,
      root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
    expect(root.kind).toBe('length-ratio-sq');
    if (root.kind === 'length-ratio-sq') expect(radEq(root.value, expected)).toBe(true);
    expect(result.solution.steps.some((step) => /координат|coordinate/i.test(step.title))).toBe(false);
  },
);

it.each([
  ['synthetic', 'ru', false, '2:3'],
  ['traces', 'en', true, '5:3'],
] as const)('draws the extended diagonal and proves the trapezoid ratio in %s (%s)', (method, locale, rename, answer) => {
  setAppLocale(locale);
  const variant = rename
    ? {
        ...task,
        extras: [{ name: 'M', def: { kind: 'ratio' as const, a: 'D', b: 'D1', m: '2', n: '1' } }],
        slots: { ...task.slots, from: ['M'], to: ['B'] },
      }
    : task;
  const loaded = loadLibraryTask(variant);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const names: Record<string, string> = { A: 'P', B: 'Q', B1: 'Q1', C: 'R', D: 'S', D1: 'S1', M: 'N' };
  const renamed = { ...scene, points: scene.points.map((point) => ({ ...point, name: names[point.name] ?? point.name })) };
  const input = assembleSolveInput({
    scene: rename ? renamed : scene,
    taskKind: task.kind,
    slots,
    statement: { mode: 'scene', nodes: statement, edited: false, generator: { kind: 'library', taskId: variant.id } },
  });
  const result = solve('segment-plane-ratio', { ...input, method });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') {
    const header = Object.fromEntries(
      Object.entries(input.slots).map(([role, points]) => [role, points.map(({ id, name }) => [id, name])]),
    );
    const outcome = result.ok ? { diagnostics: result.diagnostics?.kind, argument: result.solution.argument } : { error: result.error };
    throw Error(JSON.stringify({ ...outcome, chapter: input.chapter, slots: header, unresolved: input.unresolved, search: result.search }));
  }
  const { proof, snapshot, derivation, blocks } = result.diagnostics;
  const root = proof.applications.find(({ id }) => id === proof.root.app)!;
  if (!snapshot || root.binding.kind !== 'measure.trace-meeting') throw Error('Missing the checked meeting and its source');
  const k = root.binding.point;
  const meet = proof.applications.find(({ binding }) => binding.kind === 'construction.line-intersection' && binding.point === k);
  if (meet?.binding.kind !== 'construction.line-intersection') throw Error('Missing the constructed intersection');
  const [top, exterior] = meet.binding.first;
  expect(top).toBe('B1');
  const crossing = proof.applications.find(
    ({ binding }) => binding.kind === 'section.triangle-scale' && binding.first[0] === k && binding.second[0] === k,
  );
  if (crossing?.binding.kind !== 'section.triangle-scale') throw Error('Missing the checked similarity at the intersection');
  expect([crossing.binding.first.slice(1), crossing.binding.second.slice(1)]).toEqual(
    expect.arrayContaining([
      ['B', 'B1'],
      [root.binding.a === 'B' ? root.binding.b : root.binding.a, exterior],
    ]),
  );
  expect(proof.applications.some(({ binding }) => binding.kind === 'section.menelaus')).toBe(false);
  expect(derivation?.gaps).toEqual([]);
  expect(result.solution.method).toBe(method);
  expect(result.solution.argument).toBe('school');
  expect(result.solution.answerTex.endsWith(`= ${answer}`)).toBe(true);
  expect(result.solution.steps.map(({ defines }) => defines)).toEqual(['X', 'Y', 'K']);

  const [, extension, final] = result.solution.steps;
  expect(blocks[final.id]).toEqual(expect.arrayContaining([crossing.id, root.id]));
  const b = rename ? 'Q' : 'B',
    m = rename ? 'N' : 'M';
  expect(final.lines).toContain(`K=${b}_{1}Y\\cap ${b}${m}`);
  expect(final.lines).toContain(`\\triangle K${b}${b}_{1}\\sim\\triangle K${m}Y`);
  expect(final.note).toContain(locale === 'ru' ? 'трапеция' : 'trapezoid');

  const y = resolvePoint(snapshot, exterior)!,
    d = resolvePoint(snapshot, 'D')!,
    topPosition = resolvePoint(snapshot, top)!;
  expect(vEq(vMid(y, resolvePoint(snapshot, 'D1')!), d)).toBe(true);
  const connects = (cue: Cue, first: V3, second: V3): cue is Extract<Cue, { kind: 'segment' }> =>
    cue.kind === 'segment' && ((vEq(cue.from, first) && vEq(cue.to, second)) || (vEq(cue.from, second) && vEq(cue.to, first)));
  expect(extension.cues.some((cue) => connects(cue, d, y))).toBe(true);
  expect(final.cues.some((cue) => connects(cue, topPosition, y))).toBe(true);
  expect(final.cues.some((cue) => cue.kind === 'point' && cue.label === 'K' && vEq(cue.at, resolvePoint(snapshot, k)!))).toBe(true);
});
