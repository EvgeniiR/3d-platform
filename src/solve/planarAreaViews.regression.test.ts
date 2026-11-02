/** Final planar area readings retain exact helper drawings on their own checked steps. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { auditPublishedSolution } from './claim/presentationFinalize';
import { solve } from './solvers';

const cases = ['2', '7/3'].flatMap((a) =>
  ['3', '√2'].flatMap((b) =>
    ['5', '1/2'].flatMap((c) =>
      ['school-box-oblique-triangle-area', 'supplement1-box-a1d1k'].flatMap((id) =>
        (['ru', 'en'] as const).map((locale) => ({ id, a, b, c, locale })),
      ),
    ),
  ),
);
afterEach(() => setAppLocale('ru'));
it.each(cases)('keeps the measured figure and helper planes for $id $a/$b/$c in $locale', ({ id, a, b, c, locale }) => {
  setAppLocale(locale);
  const original = findLibraryTask(id)!;
  const task = { ...original, template: { ...original.template, params: { ...original.template.params, a, b, c } } };
  const input = libraryInput(task).input;
  const result = solve(task.kind, { ...input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(`No checked area: ${id}`);
  const evidence = result.diagnostics,
    proof = evidence.proof,
    steps = result.solution.steps,
    final = steps.at(-1)!,
    view = final.view;
  expect(auditPublishedSolution(result.solution, evidence).gaps).toEqual([]);
  expect(evidence.blocks[final.id]).toContain(proof.root.app);
  expect(view?.trueShape).toBe(true);
  if (!view?.trueShape) throw Error('The measured area needs its own exact plane');
  const [p, q, r] = input.slots[task.kind === 'triangle-area' ? 'tri' : 'plane'].map((point) => point.position);
  const normal = vCross(vSub(q, p), vSub(r, p));
  expect(vIsZero(view.direction)).toBe(false);
  expect(vIsZero(vCross(view.direction, normal))).toBe(true);
  const inside = (at: V3) => radIsZero(vDot(vSub(at, p), normal));
  expect(inside(view.plane.through)).toBe(true);
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  const vertices = root.kind === 'triangle-area-sq' ? root.triangle : root.kind === 'section-area-sq' ? root.cycle : [];
  expect(vertices).toHaveLength(task.kind === 'triangle-area' ? 3 : 4);
  const targetPolygon = final.cues.some(
    (cue) => cue.kind === 'polygon' && vertices.every((id) => cue.points.some((point) => vEq(point, proof.points[id]))),
  );
  const targetBoundary = vertices.every((id, index) => {
    const from = proof.points[id],
      to = proof.points[vertices[(index + 1) % vertices.length]];
    return final.cues.some(
      (cue) => cue.kind === 'segment' && ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.from, to) && vEq(cue.to, from))),
    );
  });
  expect(task.kind === 'triangle-area' ? targetPolygon || targetBoundary : targetPolygon).toBe(true);
  for (const cue of final.cues) {
    const points = cue.kind === 'polygon' ? cue.points : cue.kind === 'angle' ? [cue.at, cue.toward1, cue.toward2] : [];
    expect(points.every(inside)).toBe(true);
  }
  let separate = 0;
  for (const app of proof.applications) {
    const binding = app.binding;
    if (binding.kind !== 'metric.pythagoras' && binding.kind !== 'metric.pythagoras-leg') continue;
    const points = [binding.at, binding.a, binding.b].map((id) => proof.points[id]);
    if (points.every(inside)) continue;
    separate++;
    const owner = steps.findIndex((step) => evidence.blocks[step.id].includes(app.id));
    expect(owner).toBeGreaterThanOrEqual(0);
    expect(owner).toBeLessThan(steps.length - 1);
    const helper = steps[owner];
    expect(helper.cues.some((cue) => cue.kind === 'polygon' && points.every((point) => cue.points.some((at) => vEq(at, point))))).toBe(
      true,
    );
    expect(
      helper.cues.some(
        (cue) => cue.kind === 'angle' && vEq(cue.at, points[0]) && vEq(cue.toward1, points[1]) && vEq(cue.toward2, points[2]),
      ),
    ).toBe(true);
  }
  expect(separate).toBeGreaterThan(0);
});
