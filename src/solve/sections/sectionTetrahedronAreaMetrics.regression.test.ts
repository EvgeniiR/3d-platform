/** Actual retained source, finite metric search and fresh replay precede the family-owned teaching layout. */
import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { GENERAL_SOURCE_REFERENCES } from '../bench/references.general-source';
import { immutable } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import type { NamingContext } from '../claim/types';
import { replay } from '../claim/replay';
import { search } from '../claim/search';
import { createMathTemplate } from '../templates/math';
import {
  createPerpendicularOffsetLengthTemplate,
  perpendicularOffsetLengthNoteProfile,
  perpendicularOffsetLengthProfile,
} from '../templates/perpendicularOffsetLength';
import { focusRules } from '../planning/focus';
import { perpendicularOffsetLength } from '../rules/perpendicularOffsetLength';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { traceSectionCapability } from '../rules/sectionTraceSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { composeSectionRules, SECTION_RULES } from './registry';
import { retainedTraceSectionCorners } from './retainedTraceSectionStrategies';
import { appendTetrahedronSectionAreaMetrics } from './sectionTetrahedronAreaMetrics';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';
import type { SectionPlanner } from './types';
afterEach(() => setAppLocale('ru'));
const registry = composeSectionRules(SECTION_RULES, [perpendicularOffsetLength]);
const planner: SectionPlanner = (input) =>
  retainedTraceSectionCorners(input).flatMap((corner) => {
    const cap = traceSectionCapability(input.base, input.base.planes[corner.question.plane]);
    if (cap?.orbit !== 'tetrahedron-three-edge-menelaus') return [];
    const b = new TraceBoundaryBuilder(input.base, input.question),
      s = b.s;
    Object.assign(s.planes, corner.planes);
    Object.assign(s.auxiliaries, corner.auxiliaries);
    for (const d of corner.demands.flatMap((d) => d.facts)) if (d.kind === 'division') b.register(d);
    if (!appendTetrahedronSectionAreaMetrics(s, corner, cap.roles)) return [];
    s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle: corner.cycle }, [
      { kind: 'section-boundary', plane: corner.question.plane, cycle: corner.cycle },
      { kind: 'polygon-area-sq', cycle: corner.cycle },
    ]);
    const demands = [...corner.demands, ...s.demands];
    return [
      immutable({
        ...corner,
        id: `${corner.id}.direct-metric`,
        planes: s.planes,
        auxiliaries: s.auxiliaries,
        demands,
        ruleIds: [...new Set(demands.map((d) => d.binding.kind))],
      }),
    ];
  });
it('derives the frozen MNK section area with two offset theorems and Pythagoras rather than affine length formulas', () => {
  const loaded = loadLibraryTask(GENERAL_BOOK_FIXTURES[3]);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
  const task = prepareSection(input, 'section', planner);
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') return;
  const { snapshot, recipe, limits } = task.plans[0],
    policy = sectionGoalPolicy(snapshot, task.context);
  const result = search({
    snapshot,
    rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, { gated: true }),
    goal: (claim) => claim.kind === 'section-area-sq',
    goalPolicy: policy,
    context: task.context,
    authority: SECTION_AUTHORITY,
    producers: 'first',
    limits,
  });
  expect(result.status, JSON.stringify(result.stats)).toBe('proved');
  if (result.status !== 'proved') return;
  const checked = replay(snapshot, result.candidate, result.store, registry, limits, SECTION_AUTHORITY, {
    context: task.context,
    goalPolicy: policy,
  });
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) return;
  const root = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output],
    reference = GENERAL_SOURCE_REFERENCES.find((r) => r.task === GENERAL_BOOK_FIXTURES[3].id && r.method === 'synthetic')!;
  if (root.kind !== 'section-area-sq' || !('squared' in reference.expected)) throw Error('Area root expected');
  expect(radEq(root.value, reference.expected.squared)).toBe(true);
  expect(checked.proof.applications.filter((app) => app.rule === 'metric.perpendicular-offset-length')).toHaveLength(2);
  expect(checked.proof.applications.some((app) => app.rule === 'metric.affine-length')).toBe(false);
  expect(Object.keys(recipe.auxiliaries).filter((id) => !recipe.goalCorners.some((p) => p.point === id))).toHaveLength(3);
  const proof = checked.proof,
    naming: NamingContext = {
      names: Object.fromEntries(
        Object.entries(snapshot.points).map(([id, p]) => [id, p.name ?? ('preferredName' in p ? p.preferredName : undefined) ?? id]),
      ),
      point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
      plane: (id) =>
        requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: naming.names[point], position: proof.points[point] })),
      planeRef: (id) => planeReference(snapshot.planes[id]),
      forApplication: () => {
        throw Error('Ungrouped offset calculation');
      },
    },
    render = createPerpendicularOffsetLengthTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  for (const app of proof.applications.filter((app) => app.rule === 'metric.perpendicular-offset-length')) {
    const localized = (['ru', 'en'] as const).map((locale) => {
      setAppLocale(locale);
      const fragment = render(app, { naming, block: { id: app.id, applications: [app], dependsOn: [] } })!;
      expect(fragment.lines.length).toBe(perpendicularOffsetLengthProfile(app));
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(perpendicularOffsetLengthNoteProfile(app)!);
      for (const line of fragment.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      if (locale === 'en') expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      return fragment;
    });
    expect(localized[0].lines).toEqual(localized[1].lines);
    expect(() => render({ ...app }, { naming, block: { id: app.id, applications: [app], dependsOn: [] } })).toThrow('checked application');
  }
});
