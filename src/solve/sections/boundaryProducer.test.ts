/** Exact source algorithms supply only freshly replayable boundary evidence, never completed area arguments. */
import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { createCheckedFragmentScope } from '../claim/checkedFragments';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionBoundaryProducer } from './boundaryProducer';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';

describe('source-owned exact boundary certificates', () => {
  it.each(['cube-section-triangle', 'school-tetrahedron-midpoint-square-section', 'supplement1-tetrahedron-mnk'])(
    'replays %s boundary without a metric plan',
    (id) => {
      const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
      if (!loaded.ok) throw Error(loaded.error);
      const input = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
        method: 'synthetic' as const,
      };
      const source = prepareSectionSource(input, 'section');
      if (source.status !== 'ready') throw Error(source.status);
      const producer = sectionBoundaryProducer(source, SECTION_RULES),
        scope = createCheckedFragmentScope({
          snapshot: source.base,
          context: source.context,
          rules: SECTION_RULES,
          authority: SECTION_AUTHORITY,
          proofLanguage: 'acyclic-program-v1',
          limits: { auxiliaries: 512, goalCorners: 40 },
        });
      let work = 0,
        accepted = false;
      const cursor = producer.acquire({ source: source.base, snapshot: () => source.base, spend: () => ++work <= 12288 });
      for (let next = cursor.next(); !next.done; next = cursor.next()) {
        if (!next.value) continue;
        expect(next.value.applications.some((app) => app.outputs.some((claim) => claim.kind === 'section-area-sq'))).toBe(false);
        const replayed = scope.check(next.value);
        expect(replayed.ok, replayed.ok ? '' : replayed.error).toBe(true);
        const missingBoundary = createCheckedFragmentScope({
          snapshot: source.base,
          context: source.context,
          rules: SECTION_RULES.filter((rule) => rule.id !== 'section.boundary'),
          authority: SECTION_AUTHORITY,
          proofLanguage: 'acyclic-program-v1',
          limits: { auxiliaries: 512, goalCorners: 40 },
        });
        expect(missingBoundary.check(next.value).ok).toBe(false);
        accepted = true;
        break;
      }
      expect(accepted).toBe(true);
    },
    120000,
  );

  it.each(['cube-section-hexagon', 'supplement1-cube-klm', 'supplement1-hexprism-a1b1d'])(
    'offers every %s boundary as a fragment that lists each application once and replays',
    (id) => {
      const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
      if (!loaded.ok) throw Error(loaded.error);
      const input = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
        method: 'synthetic' as const,
      };
      const source = prepareSectionSource(input, 'section');
      if (source.status !== 'ready') throw Error(source.status);
      const scope = createCheckedFragmentScope({
        snapshot: source.base,
        context: source.context,
        rules: SECTION_RULES,
        authority: SECTION_AUTHORITY,
        proofLanguage: 'acyclic-program-v1',
        limits: { auxiliaries: 512, goalCorners: 40 },
      });
      let work = 0,
        offered = 0;
      const cursor = sectionBoundaryProducer(source, SECTION_RULES).acquire({
        source: source.base,
        snapshot: () => source.base,
        spend: () => ++work <= 12288,
      });
      for (let next = cursor.next(); !next.done; next = cursor.next()) {
        if (!next.value) continue;
        offered++;
        const ids = next.value.applications.map((app) => app.id);
        expect(new Set(ids).size, 'each application is listed once').toBe(ids.length);
        const replayed = scope.check(next.value);
        expect(replayed.ok, replayed.ok ? '' : replayed.error).toBe(true);
      }
      expect(offered).toBeGreaterThan(0);
    },
    120000,
  );
});
