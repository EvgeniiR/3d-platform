import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { checkedFigureSource, FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { prepareSolid } from './prepare';
import { SOLID_RULES } from './registry';
import { solidGoalPolicy, solveSolid } from './solve';
import { stableKey } from '../claim/identity';

afterEach(() => setAppLocale('ru'));
describe('school proofs from general triangular pyramid conditions', () => {
  it('admits both triangular pyramid names through the same SAS and SSS school premises', () => {
    for (const id of ['general-triangular-pyramid', 'general-tetrahedron'])
      for (const [givens, expected] of [
        [{ a: '3', b: '4', angle: '60', h: '5', foot: 'A' }, '5*sqrt(3)'],
        [{ a: '3', b: '4', angle: '90', h: '5', foot: 'A' }, '10'],
        [{ baseMode: 'sss', a: '3', b: '4', c: '5', h: '5', foot: 'A' }, '10'],
      ] as const) {
        const scene = templateScene(id, { ...givens });
        scene.points.forEach((point, at) => {
          point.name = `Teacher${at}`;
        });
        const source = checkedFigureSource(scene);
        expect(source?.kind).toBe('general-pyramid');
        if (source?.kind !== 'general-pyramid') throw Error('Missing original source');
        expect(source.templateId).toBe(id);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const input = { ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }), method: 'synthetic' as const },
            task = prepareSolid('solid-volume', input),
            out = solveSolid('solid-volume', input);
          expect(out.status, `${id}/${locale}/${expected}: ${'error' in out ? out.error : stableKey(out.ordinary)}`).toBe('proved');
          if (task.status !== 'ready' || out.status !== 'proved') throw Error(out.status);
          expect('squared' in out.value && radEq(out.value.squared, radSquare(parseExact(expected)))).toBe(true);
          expect(out.proof.applications.some((app) => app.rule === 'definition.general-height')).toBe(true);
          const fresh = replay(out.snapshot, out.candidate, out.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
            context: out.proof.context,
            goalPolicy: solidGoalPolicy(out.snapshot, task.question),
          });
          expect(fresh.ok).toBe(true);
          const publicAnswer = solve('solid-volume', input);
          expect(publicAnswer.ok).toBe(true);
          const notes = out.solution.steps.map((step) => step.note).join(' ');
          if (locale === 'en') expect(notes).not.toMatch(/[А-Яа-я]/);
          const stale = structuredClone(out.snapshot);
          stale.admission!.scene.template!.params.h = '6';
          expect(FIGURE_AUTHORITY.validate(stale)).toBe(false);
        }
      }
  });
});
