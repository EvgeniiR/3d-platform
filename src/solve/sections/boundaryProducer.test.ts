/** Face walks supply open rows to the shared source arena; only original checked applications can complete a boundary. */
import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamilySession';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionBoundaryProducer } from './boundaryProducer';
import { prepareSectionSource } from './prepare';
import { sectionConstructionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';

describe('source-owned exact boundary obligations', () => {
  it.each([
    'cube-section-triangle',
    'school-tetrahedron-midpoint-square-section',
    'supplement1-tetrahedron-mnk',
    'cube-section-hexagon',
    'supplement1-cube-klm',
    'supplement1-hexprism-a1b1d',
  ])(
    'replays %s from the shared arena without a metric plan',
    (id) => {
      const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
      if (!loaded.ok) throw Error(loaded.error);
      const source = prepareSectionSource(
        { ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }), method: 'synthetic' },
        'section',
      );
      if (source.status !== 'ready') throw Error(source.status);
      const session = createOrdinaryFamilySession({
        task: { owner: 'section-boundary-test', source: source.base, context: source.context },
        rules: SECTION_RULES,
        authority: SECTION_AUTHORITY,
        discoveryProducers: [sectionBoundaryProducer(source)],
        limits: { proposals: 12288, expansions: 8192, goalCorners: source.inventory.goalCorners },
        rootGoals: (_snapshot, facts) =>
          facts.flatMap((claim) =>
            claim.kind === 'section-boundary' ? [{ kind: 'section-boundary' as const, plane: claim.plane, cycle: claim.cycle }] : [],
          ),
      });
      for (let turn = 0; turn < 1024 && !session.supports.length && session.diagnostics().state === 'running'; turn++) session.advance(16);
      expect(session.supports.length, JSON.stringify(session.diagnostics().agenda.caps)).toBeGreaterThan(0);
      const issued = session.workspace.materialize(session.supports[0]);
      const checked = replay(
        session.workspace.snapshot,
        issued.candidate,
        issued.store,
        SECTION_RULES,
        { auxiliaries: 8, goalCorners: source.inventory.goalCorners },
        SECTION_AUTHORITY,
        { context: source.context, goalPolicy: sectionConstructionGoalPolicy(session.workspace.snapshot, source.context) },
      );
      expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
      if (!checked.ok) return;
      expect(checked.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'section-area-sq'))).toBe(false);
      expect(new Set(checked.proof.applications.map((app) => app.id)).size).toBe(checked.proof.applications.length);
      expect(
        replay(
          session.workspace.snapshot,
          issued.candidate,
          issued.store,
          SECTION_RULES.filter((rule) => rule.id !== 'section.boundary'),
          { auxiliaries: 8, goalCorners: source.inventory.goalCorners },
          SECTION_AUTHORITY,
          { context: source.context, goalPolicy: sectionConstructionGoalPolicy(session.workspace.snapshot, source.context) },
        ).ok,
      ).toBe(false);
    },
    30_000,
  );
});
