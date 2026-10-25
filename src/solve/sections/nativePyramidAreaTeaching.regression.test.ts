/** Retained native pyramid sources use actual bounded search and independent replay. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { writeFileSync } from 'node:fs';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { TEACHER_REFERENCES } from '../bench/references';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { factKey } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { solveSection } from './solve';
import { sectionOutcome, SECTION_ACTIVATION_ENABLED } from './publicAdapter';
import { nativePyramidAreaTeachingModel } from './nativePyramidAreaTeaching';
import { pyramidProjectedHeightTeachingModel } from './pyramidProjectedHeightTeaching';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
const teaching = (
  snapshot: Parameters<typeof nativePyramidAreaTeachingModel>[0],
  proof: Parameters<typeof nativePyramidAreaTeachingModel>[1],
) => pyramidProjectedHeightTeachingModel(snapshot, proof) ?? nativePyramidAreaTeachingModel(snapshot, proof);
afterEach(() => setAppLocale('ru'));
const mathDocument = new Window().document;
const ids = ['school-pyramid4-trapezoid-section', 'school-pyramid4-parallel-midsection', 'school-pyramid6-parallel-section'];
const original = (id: string) => LIBRARY.find((t) => t.id === id)!;
function input(source: LibraryTask, reverse = false) {
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  if (reverse) {
    scene.points.reverse();
    scene.points.forEach((p, i) => {
      p.name = `Z${i}`;
    });
    if (Array.isArray(slots.plane)) slots.plane = [...slots.plane].reverse();
  }
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots }), method: 'synthetic' as const };
}
function checked(source: LibraryTask, reverse = false) {
  const request = input(source, reverse),
    r = solveSection(request, 'section', { planners: SECTION_AREA_PLANNERS });
  expect(r.status, 'error' in r ? r.error : r.status).toBe('proved');
  if (r.status !== 'proved') throw Error(r.status);
  expect(teaching(r.snapshot, r.proof)).not.toBeNull();
  const fresh = replay(
    r.snapshot,
    r.candidate,
    r.store,
    SECTION_RULES,
    { auxiliaries: 3, goalCorners: r.snapshot.section!.goalCorners.length },
    SECTION_AUTHORITY,
    { context: r.proof.context, goalPolicy: sectionGoalPolicy(r.snapshot, r.proof.context) },
  );
  expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
  for (const a of r.proof.applications) for (const c of a.outputs) expect(holds(r.snapshot, c), factKey(c)).toBe(true);
  for (const s of r.solution.steps) {
    expect(s.lines.length).toBeLessThanOrEqual(9);
    expect(s.note!.length).toBeLessThanOrEqual(340);
    expect(s.cues.length).toBeGreaterThan(0);
    for (const line of s.lines) {
      const frame = mathDocument.createElement('div');
      frame.innerHTML = renderToString(line, { throwOnError: true, output: 'mathml' });
      expect([...frame.querySelectorAll('mfrac')].some((fraction) => fraction.parentElement?.closest('mfrac'))).toBe(false);
    }
  }
  return { request, result: r };
}
describe('complete retained native pyramid area teaching', () => {
  it.each(ids)(
    '%s retains its independently frozen full proof ceiling in both languages',
    (id) => {
      const ref = TEACHER_REFERENCES.find((r) => r.task === id && r.method === 'synthetic')!;
      if (!('squared' in ref.expected)) throw Error('An independent metric reference is required');
      const ceiling = Math.floor(Math.max(ref.teacherSteps.length + 1, ref.teacherSteps.length * 1.25));
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const { request, result } = checked(original(id));
        expect(radEq(result.squaredArea, ref.expected.squared)).toBe(true);
        expect(result.visibleSteps).toBeLessThanOrEqual(ceiling);
        const actual = sectionOutcome('section', request, true);
        expect(actual?.ok).toBe(true);
        if (!actual?.ok) throw Error('Enabled adapter failed');
        expect(actual.finish).toBe('semantic-proof');
        expect(actual.solution.steps).toHaveLength(result.visibleSteps);
        if (id === ids[0]) {
          expect(actual.solution.steps.length).toBeLessThanOrEqual(10);
          const note = actual.solution.steps.map((step) => step.note).join(' ');
          expect(note).toContain(locale === 'en' ? 'three-perpendicular theorem' : 'теореме о трёх перпендикулярах');
          expect(note).not.toMatch(/median-length|формул[ау] медианы/);
        }
        if (locale === 'en') expect(actual.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
        if (process.env.NATIVE_PYRAMID_RECEIPTS)
          writeFileSync(
            `${process.env.NATIVE_PYRAMID_RECEIPTS}/${id}.${locale}.json`,
            JSON.stringify(
              {
                steps: actual.solution.steps.map((s) => ({ title: s.title, lines: s.lines, note: s.note })),
                proof: result.proof,
                snapshot: result.snapshot,
              },
              (_k, v) => (typeof v === 'bigint' ? String(v) : v),
              2,
            ),
          );
      }
      expect(SECTION_ACTIVATION_ENABLED).toBe(true);
    },
    60000,
  );
  it('sweeps native dimensions and arbitrary equal edge shares with renamed and reordered sources', () => {
    for (const id of ids)
      for (const t of ['1/4', '2/3']) {
        const source = original(id);
        const variant: LibraryTask = {
          ...source,
          template: { ...source.template, params: { ...source.template.params, a: '7/2', h: '11/3' } },
          extras: source.extras!.map((p) => ({
            name: p.name,
            def: { kind: 'on-line', a: p.def.kind === 'midpoint' ? p.def.b : 'S', b: 'S', t: `1-(${t})` },
          })),
        };
        const result = checked(variant, true).result;
        expect(result.visibleSteps).toBeLessThanOrEqual(id === ids[0] ? 5 : id === ids[1] ? 3 : 4);
        if (id === ids[0]) {
          const note = result.solution.steps.map((step) => step.note).join(' ');
          expect(note).toContain('теореме о трёх перпендикулярах');
          expect(result.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(true);
        }
      }
  }, 60000);
  it('rejects missing consumed metric evidence and foreign producers instead of folding them silently', () => {
    const r = checked(original(ids[0])).result;
    const metric = r.proof.applications.find((a) => a.rule === 'metric.pythagoras')!;
    expect(teaching(r.snapshot, { ...r.proof, applications: r.proof.applications.filter((a) => a !== metric) })).toBeNull();
    expect(teaching(r.snapshot, { ...r.proof, applications: [...r.proof.applications, { ...metric, id: 'foreign' }] })).toBeNull();
  });
});
