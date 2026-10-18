/** Boundary-only certificate mechanics; these are not public area/presentation acceptance. */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { factKey } from '../claim/identity';
import { search } from '../claim/search';
import { focusRules } from '../planning/focus';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { composeSectionRules, SECTION_RULES } from './registry';
import { prepareSection } from './prepare';
import { retainedTraceSectionCorners } from './retainedTraceSectionStrategies';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { sectionTraceCertificate } from './traceCertificate';
import type { SectionTraceEvent } from './types';

const registry = composeSectionRules(SECTION_RULES, PARALLEL_PROPERTY_RULES);
const sourceIds = [
  'supplement1-cube-klm',
  'supplement1-cube-parallel-bc1',
  'supplement1-prism-parallel-a1n-mb',
  'supplement1-cube-parallel-d1cek',
  'supplement1-tetrahedron-mnk',
  'supplement1-parallelogram-pyramid-abk',
];

describe('complete retained face-trace certificates', () => {
  it.each(sourceIds)(
    '%s checks original exterior constructions and complete boundary incidence',
    (id) => {
      const input = { ...libraryInput(LIBRARY.find((task) => task.id === id)!).input, method: 'traces' as const };
      const task = prepareSection(input, 'section', [retainedTraceSectionCorners, parallelFaceSectionCorners]);
      if (task.status !== 'ready') throw Error(task.reason);
      const { snapshot, recipe } = task.plans[0];
      const result = search({
        snapshot,
        context: task.context,
        authority: SECTION_AUTHORITY,
        rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, { gated: true }),
        producers: 'first',
        goal: (claim) => claim.kind === 'section-boundary',
        goalPolicy: {
          id: 'test.trace-boundary-only',
          accept: (_snapshot, proof) =>
            proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output]?.kind === 'section-boundary',
        },
        limits: { ...task.plans[0].limits, proposals: 70 * recipe.demands.length },
      });
      expect(result.status, result.status === 'proved' ? '' : `${result.reason}: ${JSON.stringify(result.stats)}`).toBe('proved');
      if (result.status !== 'proved') return;
      const certificate = sectionTraceCertificate(snapshot, recipe, result.proof);
      expect(certificate).not.toBeNull();
      if (!certificate) return;
      expect(certificate.events).toHaveLength(recipe.traceEvents.length);
      const exterior = recipe.traceEvents.filter((event) => !recipe.cycle.includes(event.target));
      if (id.includes('bc1') || id.includes('d1cek') || id.includes('tetrahedron')) expect(exterior.length).toBeGreaterThan(0);
      for (const event of exterior) {
        expect(
          sectionTraceCertificate(
            snapshot,
            { ...recipe, traceEvents: recipe.traceEvents.filter((other) => other !== event) },
            result.proof,
          ),
        ).toBeNull();
      }
      const mutated: SectionTraceEvent[] = recipe.traceEvents.map((event, i) =>
        i === 0 ? { ...event, edge: [event.edge[0], event.edge[0]] } : event,
      );
      expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: mutated }, result.proof)).toBeNull();
      expect(
        sectionTraceCertificate(snapshot, { ...recipe, traceEvents: [...recipe.traceEvents, recipe.traceEvents[0]] }, result.proof),
      ).toBeNull();
      const introduced = recipe.traceEvents.filter((event) =>
        result.proof.applications.some((app) => app.introduces.includes(event.target)),
      );
      if (introduced.length > 1) {
        const reversed = [...introduced].reverse();
        const events = recipe.traceEvents.map((event) => (introduced.includes(event) ? reversed.shift()! : event));
        expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: events }, result.proof)).toBeNull();
      }
      const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!.outputs[result.proof.root.output];
      expect(factKey(root)).toBe(factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle }));
    },
    120_000,
  );
});
