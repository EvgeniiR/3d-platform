import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));
it.each(['1/3', '4', 'sqrt(2)'])('concludes the zero line-plane angle at scale %s after its position witness', (a) => {
  for (const locale of ['ru', 'en'] as const)
    for (const reverse of [false, true])
      for (const plane of [
        ['A1', 'B1', 'C1'],
        ['C1', 'A1', 'B1'],
        ['A', 'B', 'C'],
      ]) {
        setAppLocale(locale);
        const input = assembleSolveInput({
          scene: templateScene('cube', { a }),
          taskKind: 'angle-line-plane',
          slots: { line: reverse ? ['B', 'A'] : ['A', 'B'], plane },
        });
        const result = solve('angle-line-plane', { ...input, method: 'coordinate' });
        if (!result.ok) throw Error(result.error);
        const conclusion = result.solution.steps.at(-1)!;
        expect(conclusion.lines.at(-1)).toMatch(/\\varphi\s*=.*0\^\\circ/);
        expect(result.solution.answerTex).toMatch(/\\varphi\s*=\s*0\^\\circ/);
        expect(conclusion.note).toMatch(locale === 'ru' ? /угол.*равен 0°/i : /angle.*0°/i);

        expect(conclusion.cues.some((cue) => cue.kind === 'plane')).toBe(true);
        expect(conclusion.cues.some((cue) => cue.kind === 'segment' || cue.kind === 'line' || cue.kind === 'vector')).toBe(true);
      }
});
