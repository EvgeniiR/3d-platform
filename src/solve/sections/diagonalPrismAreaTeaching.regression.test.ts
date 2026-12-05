/** Frozen retained references exercise actual source admission, search, replay and public presentation. */
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { freezeSnapshot } from '../claim/identity';
import { REUSED_SECTION_REFERENCES } from '../bench/references.section-migration';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionOutcome, SECTION_ACTIVATION_ENABLED } from './publicAdapter';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
const drafts = [
  { task: 'school-box-diagonal-section', paragraphs: 2, published: 3, squared: '3600' },
  { task: 'school-prism6-short-diagonal-section', paragraphs: 3, published: 8, squared: '432' },
] as const;
// The default tier takes the source as authored and the renamed, reordered one at scale 7/2; `DEEP=1` adds the scales 1/3 and sqrt(2).
const sources = drafts.flatMap((draft) =>
  ['1', '1/3', 'sqrt(2)', '7/2']
    .map((scale, at) => ({ ...draft, scale, rename: at > 0, reorder: at % 2 === 1, at }))
    .filter(({ at }) => DEEP || at === 0 || at === 3),
);
describe('retained native diagonal sections keep their original school ceilings', () => {
  it.each(sources)(
    '$task at scale $scale has a complete bounded public proof in both languages',
    (sample) => {
      const source = findLibraryTask(sample.task)!,
        reference = REUSED_SECTION_REFERENCES.find((r) => r.task === sample.task && r.method === 'synthetic')!,
        factor = parseExact(sample.scale),
        loaded = loadLibraryTask({
          ...source,
          template: {
            ...source.template,
            params: Object.fromEntries(
              Object.entries(source.template.params).map(([key, value]) => [
                key,
                !['a', 'b', 'c', 'h'].includes(key) ? value : radToPlain(radMul(parseExact(value), factor)),
              ]),
            ),
          },
        });
      if (!loaded.ok) throw Error(loaded.error);
      expect(reference.teacherSteps).toHaveLength(sample.paragraphs);
      expect(reference.expected.quantity === 'area' && radEq(reference.expected.squared, parseExact(sample.squared))).toBe(true);
      // Another native diagonal has the same independent metric argument; no authored point IDs select the model.
      if (sample.scale === 'sqrt(2)') loaded.loaded.slots.plane = ['B', 'D', 'B1'];
      if (sample.rename) loaded.loaded.scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
      if (sample.reorder) {
        loaded.loaded.scene.points.reverse();
        const plane = loaded.loaded.slots.plane;
        if (Array.isArray(plane)) loaded.loaded.slots.plane = [...plane].reverse();
      }
      const request = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
        method: 'synthetic' as const,
        chapter: 'perpendicularity' as const,
      };
      expect(SECTION_ACTIVATION_ENABLED).toBe(true);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const answer = sectionOutcome('section', request, true);
        if (!answer?.ok || answer.diagnostics?.kind !== 'semantic-proof')
          throw Error(answer && !answer.ok ? answer.error : 'Missing semantic certificate');
        const { proof, snapshot } = answer.diagnostics;
        if (!snapshot) throw Error('Expected the proof snapshot');
        const root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
        expect(root.kind === 'section-area-sq' && radEq(root.value, radMul(parseExact(sample.squared), radSquare(radSquare(factor))))).toBe(
          true,
        );
        expect(proof.applications.flatMap((a) => a.introduces)).toEqual([]);
        expect(
          inspectProofDiagnostics(
            serializeProofDiagnostics(answer.diagnostics, answer.solution.steps, 'synthetic'),
            answer.solution.steps,
            'synthetic',
          ),
        ).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
        for (const step of answer.solution.steps) {
          expect(step.note?.trim().length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        const given = Object.entries(snapshot.sources).find(([, source]) => source.claim.kind === 'length-sq')!;
        if (given[1].claim.kind !== 'length-sq') throw Error('Missing original length');
        const { id: _originalId, ...data } = snapshot;
        const forged = freezeSnapshot({
          ...data,
          sources: {
            ...data.sources,
            [given[0]]: {
              ...given[1],
              claim: { ...given[1].claim, value: radMul(given[1].claim.value, parseExact('2')) },
            },
          },
        });
        expect(SECTION_AUTHORITY.validate(forged)).toBe(false);
      }
    },
    120_000,
  );
});

it.each([
  ['A', 'C', 'A1', '2/5'],
  ['B', 'D', 'B1', '3/7'],
])('uses a face normal when the named plane replaces the %s–%s diagonal endpoint with a division point', (a, b, top, t) => {
  const box = templateScene('box', { a: '3', b: '4', c: '12' });
  const { scene, id } = addPoint(box, { name: 'K', role: 'aux', def: { kind: 'on-line', a, b, t } });
  const answer = sectionOutcome(
    'section',
    {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [top, id, a] } }),
      method: 'synthetic',
      chapter: 'perpendicularity',
    },
    true,
  );
  if (!answer?.ok || answer.diagnostics?.kind !== 'semantic-proof') throw Error('Missing semantic certificate');
  expect(answer.solution.answerTex).toBe('S = 60');
  const applications = answer.diagnostics.proof.applications;
  expect(
    applications.some(
      ({ binding }) =>
        binding.kind === 'perpendicular.plane-direction' &&
        binding.line.includes(a) &&
        binding.line.includes(b) &&
        binding.normal.some((point) => point.endsWith('1')),
    ),
  ).toBe(true);
  expect(applications.some(({ rule }) => rule === 'perpendicular.three')).toBe(false);
});
