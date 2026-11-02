import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { segmentLength } from '../../model/measures';
import { captureArgument, reconstructArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
/** A supported family varies continuously; neither names nor the reviewed cube's numbers supply proof. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solve } from '../solvers';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';

function input(a: string, t: string, renamed = false) {
  const added = addPoint(templateScene('cube', { a }), { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } });
  const scene = added.scene;
  const midpoint = scene.points.find((point) => point.name === 'M')!.id;
  if (renamed) {
    scene.points.reverse();
    scene.points.forEach((point, at) => {
      point.name = `W${at}`;
    });
  }
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: renamed ? ['C', 'D1', midpoint] : [midpoint, 'D1', 'C'] } }),
    method: 'traces' as const,
  };
}
const squaredArea = (a: string, t: string) => {
  const side = q(a),
    share = q(t);
  return radDiv(
    radMul(radSquare(radSquare(side)), radMul(radSquare(radAdd(q('1'), share)), radAdd(q('2'), radSquare(radSub(q('1'), share))))),
    q('4'),
  )!;
};
afterEach(() => setAppLocale('ru'));
describe('source-boundary isosceles trapezoid continuation', () => {
  it('sweeps edge lengths and interior shares with a fresh original-rule replay', () => {
    for (const a of ['2', '4'])
      for (const t of ['1/3', '1/2', '2/3'])
        for (const renamed of [false, true]) {
          const result = solveSection(input(a, t, renamed), 'section', {});
          expect(result.status, `${a}, ${t}, renamed=${renamed}`).toBe('proved');
          if (result.status !== 'proved' || result.kind !== 'section') continue;
          expect(radEq(result.squaredArea, squaredArea(a, t))).toBe(true);
          expect(result.proof.applications.some((app) => app.rule === 'metric.isosceles-trapezoid-altitude')).toBe(true);
          const checked = replay(
            result.snapshot,
            result.candidate,
            result.store,
            SECTION_RULES,
            { auxiliaries: 3, goalCorners: result.snapshot.section!.goalCorners.length },
            SECTION_AUTHORITY,
            { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) },
          );
          expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
          expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\vec|\\times|\\begin\{vmatrix\}/);
        }
  }, 120_000);
  it.each(['ru', 'en'] as const)(
    'publishes the reviewed area 18 with a named perpendicular height in %s',
    (locale) => {
      setAppLocale(locale);
      const result = solve('section', input('4', '1/2'));
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(result.error);
      expect(result.solution.argument).toBe('school');
      const selectedInput = { ...input('4', '1/2'), method: 'synthetic' as const };
      const selected = solve('section', selectedInput);
      const captured = captureArgument('section', selectedInput, selected, createArgumentOperation());
      expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
      if (captured.status === 'ready') {
        const restored = reconstructArgument(
          'section',
          selectedInput,
          JSON.parse(JSON.stringify(captured.intent)),
          createArgumentOperation(),
        );
        expect(restored.status, restored.status === 'published' ? '' : restored.reason).toBe('published');
        if (restored.status === 'published' && selected.ok) expect(restored.solution.answerTex).toBe(selected.solution.answerTex);
      }

      expect(result.solution.answerTex).toContain('18');
      for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
        const scaled = solve('section', { ...input('4', '1/2'), scale });
        if (!scaled.ok) throw Error(scaled.error);
        for (const cue of scaled.solution.steps.flatMap((step) => step.cues))
          if ((cue.kind === 'segment' || cue.kind === 'vector') && cue.measurementName)
            expect(cue.label).toBe(`${cue.measurementName} = ${segmentLength(cue.from, cue.to, scale, 'exact')}`);
      }

      const height = result.solution.steps.find((step) => step.defines === 'H' || step.definedPoints?.includes('H'))!;
      expect(height).toBeDefined();
      expect(height.note).toMatch(locale === 'ru' ? /перпендикуляра/ : /perpendicular/);
      expect(height.cues.some((cue) => cue.kind === 'angle')).toBe(true);
      expect(height.cues.some((cue) => cue.kind === 'polygon' && cue.points.length === 4)).toBe(true);
      expect(result.diagnostics?.kind).toBe('semantic-proof');
      if (result.diagnostics?.kind === 'semantic-proof') expect(result.diagnostics.derivation?.gaps).toEqual([]);
      for (const step of result.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
      }
    },
    30_000,
  );
});
