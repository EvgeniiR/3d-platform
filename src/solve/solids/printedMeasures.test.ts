import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask } from '../../tasks/library';
import { librarySolve } from '../../tasks/libraryCorpus.testSupport';

afterEach(() => setAppLocale('ru'));

function printed(task: string) {
  const outcome = librarySolve(findLibraryTask(task)!, 'synthetic');
  if (!outcome.ok) throw Error(outcome.error);
  return {
    notes: outcome.solution.steps.map((step) => step.note).join(' '),
    rows: outcome.solution.steps.flatMap((step) => step.lines).join('\n'),
    titles: outcome.solution.steps.map((step) => step.title),
  };
}

it.each(['ru', 'en'] as const)('counts the congruent side rectangles once and carries their area into the surface sum in %s', (locale) => {
  setAppLocale(locale);
  const { rows, titles } = printed('prism6-surface-area');
  const lateral = locale === 'ru' ? 'S_{\\text{бок.}}' : 'S_{\\text{lat}}';
  expect(titles).toContain(locale === 'ru' ? 'Площадь боковой поверхности' : 'Lateral surface area');
  expect(rows).toContain(`${lateral}=6\\cdot S_{ABB_{1}A_{1}}=6\\cdot 10=60`);
  expect(rows).toContain(`S=2\\cdot S_{ABCDEF}+${lateral}`);
  expect(rows).not.toContain('S_{BCC_{1}B_{1}}');
});

it('identifies the named height to the chosen base in a tetrahedron', () => {
  setAppLocale('en');
  const tetrahedron = printed('cube-tetra-volume');
  expect(tetrahedron.notes).toContain('AB is perpendicular to edges AD and AA₁');
  expect(tetrahedron.notes).toContain('in the plane of base ADA₁');
});

it.each(['ru', 'en'] as const)('uses the stated pyramid height directly in the volume formula in %s', (locale) => {
  setAppLocale(locale);
  const pyramid = printed('pyramid4-volume');
  expect(pyramid.titles).toHaveLength(1);
  expect(pyramid.rows).toContain('h=4');
  expect(pyramid.rows).toContain('S_{ABCD}\\cdot h');
  expect(pyramid.rows).toContain('36\\cdot 4');
  expect(pyramid.rows).not.toContain('SO');
  expect(pyramid.notes).toContain(locale === 'ru' ? 'квадрат, поэтому AB = BC' : 'square, so AB = BC');
  expect(pyramid.notes).toContain(locale === 'ru' ? 'Высота h дана в условии' : 'height h is given');
});
