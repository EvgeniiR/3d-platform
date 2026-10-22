import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { assertSectionPresentation } from './presentationContract';
import { SECTION_AREA_PLANNERS } from './registry';
import { solveSection } from './solve';

afterEach(() => setAppLocale('ru'));
it.each(['ru', 'en'] as const)('requires both real MNK ratio derivations in %s', (locale) => {
  setAppLocale(locale);
  const loaded = loadLibraryTask(findLibraryTask('supplement1-tetrahedron-mnk')!);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
  const result = solveSection(input, 'section', { planners: SECTION_AREA_PLANNERS });
  if (result.status !== 'proved') throw Error(result.status);
  const applications = result.proof.applications.filter((a) => a.rule === 'section.menelaus');
  expect(applications).toHaveLength(2);
  expect(() => assertSectionPresentation(result.proof, result.rendered)).not.toThrow();
  for (const app of applications) {
    const owner = Object.entries(result.rendered.diagnostics).find(([, ids]) => ids.includes(app.id))![0];
    const steps = result.rendered.steps.map((step) =>
      step.id !== owner
        ? step
        : {
            ...step,
            lines: step.lines.filter(
              (line) => !line.includes('\\dfrac{u}{1-u}\\cdot\\dfrac{v}{1-v}=-\\dfrac{1-w}{w}') && !line.includes('-1:(u\\cdot v)'),
            ),
          },
    );
    expect(() => assertSectionPresentation(result.proof, { ...result.rendered, steps })).toThrow('Missing substantive ratio derivation');
  }
});
