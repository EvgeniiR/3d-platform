import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vSub } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { sectionProofFixture } from './proof.testSupport';
import { sectionArgumentFrame } from './argumentSource';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { radEq } from '../../math/rad';
import { SECTION_RULES } from './registry';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';
import { planarAreaCompatibility } from '../claim/planarAreaParagraph';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
it('presents the real cheap library winner without losing proof coverage or independent witnesses', () => {
  const task = findLibraryTask('supplement1-hexprism-a1b1d')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const assembled = taskSolveInput({
    scene,
    slots,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: task.id } },
  });
  if (!assembled) throw Error('Incomplete library task');
  const input = { ...assembled, method: 'synthetic' as const };
  const result = sectionProofFixture(input);
  expect(result.proof.applications.some((a) => a.rule === 'section.area-projection' || a.rule === 'section.area-trapezoid-strip')).toBe(
    true,
  );
  // The teacher is shown the selected argument. With its rivals' area theorems withdrawn the same projection argument still stands.
  const projection = sectionProofFixture(
    input,
    'synthetic',
    SECTION_RULES.filter((rule) => rule.id !== 'section.area-trapezoid-strip' && rule.id !== 'section.area-fan'),
  );
  expect(radEq(projection.squaredArea, result.squaredArea)).toBe(true);
  let projections = 0;
  for (const plan of [result, projection]) {
    const proof = plan.proof;
    if (proof.applications.some((app) => app.binding.kind === 'section.area-projection')) {
      projections++;
      const root = proof.applications.find((app) => app.id === proof.root.app)!;
      expect(root.binding.kind).toBe('section.area-goal');
      const projection = proof.applications.find((app) => app.binding.kind === 'section.area-projection')!;
      if (projection.binding.kind !== 'section.area-projection') throw Error('Missing projection atom');
      const [p, q, r] = projection.binding.cycle.slice(0, 3).map((id) => proof.points[id]);
      const normal = vCross(vSub(q, p), vSub(r, p));
      expect(projection.binding.projected.some((id) => !radIsZero(vDot(vSub(proof.points[id], p), normal)))).toBe(true);
      expect(planarAreaCompatibility(plan.snapshot, proof)(proof.applications.map((app) => app.id))).toBe(true);
    }
    const ceiling = 10;
    const frame = sectionArgumentFrame(plan.snapshot, proof);
    const render = (argument: typeof proof) =>
      renderSectionSolution(plan.snapshot, argument, SECTION_RULES, frame, createSectionRenderPolicy([plan.snapshot]));
    expect(render({ ...proof, applications: [...proof.applications].reverse() }).solution.steps).toEqual(render(proof).solution.steps);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = render(proof);
      expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
      expect(
        rendered.solution.steps.length,
        JSON.stringify(rendered.solution.steps.map(({ title, note }) => ({ title, note }))),
      ).toBeLessThanOrEqual(ceiling);
      expect(rendered.solution.steps.every((step) => step.lines.reduce((n, line) => n + line.split('\\\\').length, 0) <= 9)).toBe(true);
      expect(rendered.solution.steps.every((s) => s.cues.length > 0 && (s.note?.length ?? 0) <= 340)).toBe(true);
      expect(new Set(rendered.solution.steps.map((s) => s.title)).size).toBe(rendered.solution.steps.length);
      const comparison = rendered.solution.steps.at(-1)!.cues.filter((cue) => cue.kind === 'polygon');
      expect(new Set(comparison.map((cue) => cue.color))).toEqual(new Set(['a', 'b']));
      if (proof.applications.some((app) => app.binding.kind === 'section.area-projection')) {
        const notes = rendered.solution.steps.map((step) => step.note ?? '');
        const text = notes.join(' ');
        const trace = text.indexOf('DE ⊂ (A₁B₁D)');
        const extension = text.search(
          /(?:Пусть|Let) X(?:₁)? (?:— точка пересечения прямых DE и BC|be the intersection point of the lines DE and BC)/,
        );
        expect(trace).toBeGreaterThanOrEqual(0);
        expect(extension).toBeGreaterThan(trace);
        const midsegment = notes.findIndex((note) => /средняя линия треугольника|midsegment of triangle/.test(note));
        const oppositeExtension = notes.findIndex((note) => /A₁B₁ и E₁F₁|A₁B₁ and E₁F₁/.test(note));
        expect(midsegment).toBeGreaterThanOrEqual(0);
        expect(oppositeExtension).toBeGreaterThan(midsegment);
        expect(text).toMatch(/треугольники равны|they are congruent/i);
        const lines = rendered.solution.steps.flatMap((step) => step.lines);
        expect(lines.some((line) => /A_\{1\}B_\{1\}.*\\nparallel.*E_\{1\}F_\{1\}/.test(line))).toBe(true);
        expect(notes.at(-1)).toMatch(/контур ABCDEF|projected outline is ABCDEF/);
        expect(notes.at(-1)).toMatch(/острый угол A₁EA|acute angle A₁EA/);
        expect(notes.at(-1)).toMatch(/общей прямой DE|common line DE/);
      }
      if (locale === 'en') expect(rendered.solution.steps.map((s) => s.note + s.title).join('')).not.toMatch(/[А-Яа-я]/);
    }
    const foreign = proof.applications.map((a) => (a.rule === 'area.equilateral' ? { ...a, rule: 'angle.equilateral' as const } : a));
    if (proof.applications.some((a) => a.rule === 'area.equilateral'))
      expect(
        replay(
          plan.snapshot,
          plan.candidate,
          Object.fromEntries(foreign.map((app) => [app.id, app])),
          SECTION_RULES,
          plan.attempts[0].allocatedLimits,
          SECTION_AUTHORITY,
          { context: proof.context, goalPolicy: sectionGoalPolicy(plan.snapshot, proof.context) },
        ).ok,
      ).toBe(false);
  }
  expect(projections).toBeGreaterThan(0);
}, 120_000);
