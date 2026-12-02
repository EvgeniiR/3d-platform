/** Boundary ancestry and fresh original replay authenticate every retained trace construction. */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { checkedSectionBoundary } from './boundary.testSupport';
import { sectionConstructionGoalPolicy } from './goalPolicy';
import { sectionTraceProofCertificate } from './traceCertificate';

const sourceIds = [
  'supplement1-cube-klm',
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
      const checked = checkedSectionBoundary(input);
      const { snapshot, proof, store } = checked;
      const certificate = sectionTraceProofCertificate(snapshot, proof)!;
      expect(certificate).not.toBeNull();
      const boundary = proof.applications.find((app) => app.id === certificate.boundaryApplication)!;
      if (boundary.binding.kind !== 'section.boundary') throw Error('Missing original boundary');
      const binding = boundary.binding;
      const joins = certificate.events.filter((record) => record.application === boundary.id);
      expect(joins).toHaveLength(binding.cycle.length);
      expect(
        joins.every(
          ({ event }) =>
            event.kind === 'join' &&
            holds(snapshot, { kind: 'in-plane', point: event.through[0], plane: event.carrier }) &&
            holds(snapshot, { kind: 'in-plane', point: event.through[1], plane: event.carrier }),
        ),
      ).toBe(true);
      const exterior = certificate.events.filter(({ event }) => !binding.cycle.includes(event.target));
      if (id.includes('bc1') || id.includes('d1cek') || id.includes('tetrahedron')) expect(exterior.length).toBeGreaterThan(0);
      const options = { context: checked.context, goalPolicy: sectionConstructionGoalPolicy(snapshot, checked.context) };
      for (const { application: owner, event } of certificate.events.filter((record) => record.application !== boundary.id)) {
        const constructor = store[owner];
        expect(constructor.introduces).toContain(event.target);
        const missing = { ...store };
        delete missing[owner];
        expect(replay(snapshot, checked.candidate, missing, checked.rules, checked.limits, SECTION_AUTHORITY, options).ok).toBe(false);
        const rewritten = { ...store, [owner]: { ...constructor, introduces: [] } };
        expect(replay(snapshot, checked.candidate, rewritten, checked.rules, checked.limits, SECTION_AUTHORITY, options).ok).toBe(false);
      }
      const root = store[proof.root.app].outputs[proof.root.output];
      expect(factKey(root)).toBe(factKey({ kind: 'section-boundary', plane: binding.plane, cycle: binding.cycle }));
      expect(
        sectionTraceProofCertificate(snapshot, { ...proof, applications: proof.applications.filter((app) => app.id !== boundary.id) }),
      ).toBeNull();
      for (const point of binding.cycle) {
        const removed = {
          ...store,
          [boundary.id]: {
            ...boundary,
            premises: boundary.premises.filter((port) => {
              const claim = store[port.app].outputs[port.output];
              return claim.kind !== 'in-plane' || claim.point !== point || claim.plane !== binding.plane;
            }),
          },
        };
        expect(
          replay(snapshot, checked.candidate, removed, checked.rules, checked.limits, SECTION_AUTHORITY, options).ok,
          `missing original boundary membership of ${point}`,
        ).toBe(false);
      }
    },
    120_000,
  );
});
