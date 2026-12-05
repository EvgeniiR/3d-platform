import { vEq } from '../../math/vec3';
/** Independent abc/6 acceptance across authored forms and held-out rational dimensions. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { polyhedronId } from '../../model/polyhedra';
import { replay } from '../claim/replay';
import { PART_RULES } from './registry';
import { solvePartVolume } from './solve';
import { partSourceAuthority } from './authority';
import { preparePartSource } from './prepare';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { sweepSize, localesFor } from '../../test/deep.testSupport';
import { yieldSweep } from '../../test/sweep';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
afterEach(() => setAppLocale('ru'));
it('proves abc/6 for rational boxes, renamed centres, body orders and equivalent diagonal midpoints', async () => {
  // The default tier takes one value of `b`; `DEEP=1` takes both.
  for (const a of ['2/3', '5'])
    for (const b of sweepSize(['3/2'], ['3/2', '7']))
      for (const c of ['4/5', '11/3']) {
        for (const form of ['face', 'midpoint', 'ratio', 'on-line'] as const) {
          const { task, input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres', (task) => {
            task.template = { id: 'box', params: { a, b, c } };
            if (form !== 'face')
              task.extras = task.extras!.map((e) => {
                if (e.def.kind !== 'face-center') return e;
                const [a, , b] = e.def.refs;
                return {
                  ...e,
                  def:
                    form === 'midpoint'
                      ? { kind: 'midpoint', a, b }
                      : form === 'ratio'
                        ? { kind: 'ratio', a: b, b: a, m: '1', n: '1' }
                        : { kind: 'on-line', a, b, t: '1/2' },
                };
              });
          });
          const scene = structuredClone(input.scene!);
          scene.points.forEach((p, i) => (p.name = `Q${i + 1}`));
          scene.points.reverse();
          scene.polyhedra[0].refs.reverse();
          const assembled = assembleSolveInput({ scene, taskKind: task.kind, slots: { body: [scene.polyhedra[0].id] } });
          const r = solve(task.kind, { ...assembled, method: 'synthetic', scale: SYMBOL_SCALE });
          if (!r.ok || r.diagnostics?.kind !== 'semantic-proof')
            throw Error(`No volume: ${a}/${b}/${c}/${form}: ${r.ok ? 'unchecked' : r.error}`);
          const p = r.diagnostics.proof,
            out = p.applications.find((a) => a.id === p.root.app)!.outputs[p.root.output];
          const v = radDiv(radMul(radMul(parseExact(a), parseExact(b)), parseExact(c)), radFromInt(6))!;
          expect(out.kind === 'polyhedron-volume-sq' && radEq(out.value, radSquare(v))).toBe(true);
          expect(r.solution.answerTex).toContain('a^{3}');
          expect(p.applications.some((a) => a.rule === 'volume.bipyramid-partition')).toBe(true);
          expect(
            p.applications.some((a) => a.rule.startsWith('classification.')) ||
              p.applications.some((a) => a.rule === 'definition.octahedron'),
          ).toBe(false);
          await yieldSweep();
        }
      }
}, 120000);
it('rejects a non-centre, an omitted vertex and a partition stripped from the certificate', () => {
  const { input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres');
  const task = preparePartSource('solid-volume', { ...input, method: 'synthetic' });
  if (task.status !== 'ready') throw Error(task.status);
  const r = solvePartVolume('solid-volume', { ...input, method: 'synthetic' });
  if (r.status !== 'proved') throw Error(r.status);
  const partition = r.proof.applications.find((a) => a.rule === 'volume.bipyramid-partition')!;
  const candidate = { ...r.candidate, applications: r.candidate.applications.filter((id) => id !== partition.id) };
  expect(replay(r.snapshot, candidate, r.store, PART_RULES, {}, partSourceAuthority(task.question), { context: r.proof.context }).ok).toBe(
    false,
  );
  const scene = structuredClone(input.scene!);
  const centre = scene.points.find((p) => p.def.kind === 'face-center')!;
  centre.def = { kind: 'on-line', a: 'A', b: 'C', t: '1/3' };
  const bad = assembleSolveInput({ scene, taskKind: 'solid-volume', slots: { body: [scene.polyhedra[0].id] } });
  expect(solve('solid-volume', { ...bad, method: 'synthetic' }).ok).toBe(false);
  centre.def = structuredClone(input.scene!.points.find((p) => p.id === centre.id)!.def);
  scene.polyhedra[0].refs.pop();
  scene.polyhedra[0].id = polyhedronId(scene.polyhedra[0].refs);
  const omitted = assembleSolveInput({ scene, taskKind: 'solid-volume', slots: { body: [scene.polyhedra[0].id] } });
  expect(solve('solid-volume', { ...omitted, method: 'synthetic' }).ok).toBe(false);
});
it('derives the lengths of the diagonals and the axis from the frame translations and the halving of the axis', () => {
  for (const [a, b, c] of [
    ['6', '6', '6'],
    ['2', '3', '4'],
  ]) {
    const { input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres', (task) => {
      task.template = { id: 'box', params: { a, b, c } };
    });
    const task = preparePartSource('solid-volume', { ...input, method: 'synthetic' });
    if (task.status !== 'ready') throw Error(task.status);
    const r = solvePartVolume('solid-volume', { ...input, method: 'synthetic' });
    if (r.status !== 'proved') throw Error(`${a}/${b}/${c}: ${r.status}`);
    const transfers = r.proof.applications.filter((app) => app.rule === 'metric.equal-segment');
    const halving = r.proof.applications.filter((app) => app.rule === 'metric.division-length');
    expect(transfers.length).toBeGreaterThanOrEqual(3);
    expect(halving.length).toBeGreaterThanOrEqual(1);
    // Each derivation is checked: with one of them stripped from the certificate the replay refuses.
    for (const stripped of [transfers[0], halving[0]]) {
      const candidate = { ...r.candidate, applications: r.candidate.applications.filter((id) => id !== stripped.id) };
      expect(
        replay(r.snapshot, candidate, r.store, PART_RULES, {}, partSourceAuthority(task.question), { context: r.proof.context }).ok,
      ).toBe(false);
    }
  }
}, 120000);
it('renders the common base and both heights in Russian and English', () => {
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const { task, input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres');
    const r = solve(task.kind, { ...input, method: 'synthetic' });
    if (!r.ok) throw Error(r.error);
    expect(r.solution.steps.every((s) => s.cues.length > 0)).toBe(true);
    expect(r.solution.steps.map((step) => step.title)).toEqual(
      locale === 'ru'
        ? ['Площадь общего основания', 'Сумма объёмов двух пирамид']
        : ['Area of the common base', 'Sum of the two pyramid volumes'],
    );
    const [base, volume] = r.solution.steps;
    expect(base.note).toContain(locale === 'ru' ? 'середины сторон среднего прямоугольника' : 'side midpoints of the midsection rectangle');
    expect(base.note).toContain(locale === 'ru' ? 'вдоль боковых рёбер на полувысоту' : 'by half a lateral edge');
    expect(base.note).toContain(locale === 'ru' ? 'делит диагонали пополам' : 'bisects both diagonals');
    expect(base.note).toContain(locale === 'ru' ? 'противоположными серединами' : 'opposite midpoints');
    expect(base.lines.at(-1)).toContain('\\dfrac{6\\cdot 6}{2}=18');
    expect(volume.lines.at(-1)).toContain('\\dfrac{18\\cdot 6}{3}=36');
    expect(volume.note).toContain(locale === 'ru' ? 'выпуклой комбинации' : 'convex combination');
    expect(volume.note).toContain(locale === 'ru' ? 'к одной из половин оси' : 'to one half of the axis');
    expect(volume.note).toContain(locale === 'ru' ? 'внутри ромба' : 'inside the rhombus');
    expect(volume.note).toContain(locale === 'ru' ? 'лежат в оболочке по выпуклости' : 'in the hull by convexity');
    if (r.diagnostics?.kind !== 'semantic-proof') throw Error('Expected bipyramid certificate');
    const { proof, blocks } = r.diagnostics;
    const partition = proof.applications.find((app) => app.binding.kind === 'volume.bipyramid-partition')!;
    if (partition.binding.kind !== 'volume.bipyramid-partition') throw Error('Missing partition');
    const b = partition.binding;
    const step = r.solution.steps.find((step) => blocks[step.id]?.includes(partition.id))!;
    // The step may share its paragraph with the lengths it feeds; it shows the equator, both poles and the common centre.
    const shown = step.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.at] : []));
    for (const point of [...b.equator, ...b.poles, b.centre]) expect(shown.some((at) => vEq(at, proof.points[point]))).toBe(true);
    const labelled = step.cues.filter((cue) => cue.kind === 'segment' && cue.label);
    const [a, c, d, e] = b.equator;
    for (const [from, to] of [...b.poles.map((pole) => [pole, b.centre]), [a, d], [c, e]])
      expect(
        labelled.some(
          (cue) =>
            cue.kind === 'segment' &&
            ((vEq(cue.from, proof.points[from]) && vEq(cue.to, proof.points[to])) ||
              (vEq(cue.to, proof.points[from]) && vEq(cue.from, proof.points[to]))),
        ),
      ).toBe(true);
    expect(step.cues.some((cue) => cue.kind === 'polygon' && cue.points.length === b.equator.length)).toBe(true);

    if (locale === 'en') expect(r.solution.steps.every((s) => !/[А-Яа-я]/.test(s.title + s.note))).toBe(true);
  }
});
