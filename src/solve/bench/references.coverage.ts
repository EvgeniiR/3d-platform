/** Executable coverage of cached solved groups, reconciled with current book identities and offers. */
import { LIBRARY, type LibraryTask } from '../../tasks/library';
import type { TeacherReference } from './references';
import { REFERENCE_COVERAGE_GROUPS, REFERENCE_COVERAGE_SOURCE } from './references.coverage.inventory';

export function referenceCoverage(references: readonly TeacherReference[], library: readonly LibraryTask[] = LIBRARY) {
  const tasks = new Map(library.map((task) => [task.id, task]));
  return REFERENCE_COVERAGE_GROUPS.map((group) => ({
    kind: group.kind,
    method: group.method,
    cachedTasksMissingFromSource: group.cachedSolvedTasks.filter((id) => !tasks.has(id)),
    sourceKindMismatches: group.cachedSolvedTasks.filter((id) => tasks.has(id) && tasks.get(id)!.kind !== group.kind),
    eligibleTasks: [
      ...new Set([
        ...group.cachedSolvedTasks,
        ...references
          .filter((reference) => reference.method === group.method && tasks.get(reference.task)?.kind === group.kind)
          .map((reference) => reference.task),
      ]),
    ].filter((id) => tasks.get(id)?.kind === group.kind && tasks.get(id)!.methods?.includes(group.method)),
    references: references
      .filter((reference) => reference.method === group.method && tasks.get(reference.task)?.kind === group.kind)
      .map(({ task }) => task),
  }));
}

/** Gaps are identities, not totals: consumers can inspect every uncovered offered task/method. */
export function referenceCoverageGaps(references: readonly TeacherReference[], library: readonly LibraryTask[] = LIBRARY) {
  const covered = new Set(references.map(({ task, method }) => `${task}/${method}`));
  const coveredGroups = new Set(references.map(({ task, method }) => `${library.find(({ id }) => id === task)?.kind}/${method}`));
  const offered = library.flatMap((task) =>
    (task.methods ?? []).map((method) => ({ task: task.id, kind: task.kind, method, template: task.template.id })),
  );
  const missingOffered = offered.filter(({ task, method }) => !covered.has(`${task}/${method}`));
  const templates = [...new Set(library.map(({ template }) => template.id))].sort();
  return {
    source: REFERENCE_COVERAGE_SOURCE,
    scope: REFERENCE_COVERAGE_SCOPE,
    missingSolvedGroups: referenceCoverage(references, library)
      .filter(({ references: pairs }) => !pairs.length)
      .map(({ kind, method }) => ({ kind, method })),
    offeredGroupsWithoutReference: [
      ...new Map(
        offered
          .filter(({ kind, method }) => !coveredGroups.has(`${kind}/${method}`))
          .map(({ kind, method }) => [`${kind}/${method}`, { kind, method }]),
      ).values(),
    ],
    offeredPairsWithoutReference: missingOffered,
    templatesWithoutReference: templates.filter(
      (template) => !references.some(({ task }) => library.find(({ id }) => id === task)?.template.id === template),
    ),
    templateGroupGaps: [
      ...new Map(
        missingOffered
          .filter(
            ({ template, kind, method }) =>
              !references.some(
                (reference) =>
                  reference.method === method &&
                  library.some((task) => task.id === reference.task && task.kind === kind && task.template.id === template),
              ),
          )
          .map(({ template, kind, method }) => [`${template}/${kind}/${method}`, { template, kind, method }]),
      ).values(),
    ],
  };
}

/** Truth-check scope is narrower than full proof, classifier or task-book exhaustiveness. */
const REFERENCE_COVERAGE_SCOPE = {
  target: 'every cached successful kind/method group that is still offered in LIBRARY',
  geometry: 'source scene resolution plus bench-local exact identities and selected witnesses',
  validation: 'answer-and-selected-intermediates',
  proofReplay: 'not-implemented',
  pedagogy: 'unreviewed',
  roundSections: ['sphere disks', 'axis-normal cylinder/cone disks', 'axial cylinder rectangles and cone triangles'],
  unsupportedRoundSections: ['oblique cylinder/cone conics'],
  classificationWitnesses: ['triangles', 'parallelogram quadrilaterals', 'regular tetrahedra'],
  classifierExhaustiveness: false,
  taskAndTemplateGroupExhaustiveness: false,
} as const;
