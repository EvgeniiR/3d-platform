import { describe, expect, it } from 'vitest';
import type { ReplayedProof } from '../claim/types';
import { nativeSectionTeachingModel } from './nativeSectionTeaching';
import { reidentifySectionProof, structuralSectionObservation } from './nativeBoxSectionExplanation.testSupport';

/** Direct-check worksheets only: no planner, search, compiler or publication is invoked. */
describe('ordinary native section narration', () => {
  it('declines a compact contour when its consumed transport or contained-carrier premises are missing or foreign', () => {
    const fixture = structuralSectionObservation();
    const membership = fixture.proof.applications.find((app) => app.binding.kind === 'section.parallel-membership')!;
    const direction = fixture.proof.applications.find((app) => app.id === membership.premises[2].app)!;
    const containment = fixture.proof.applications.find((app) => app.id === direction.premises[0].app)!;
    const mutations: ReplayedProof[] = [
      { ...fixture.proof, applications: fixture.proof.applications.filter((app) => app.id !== direction.id) },
      reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
        app.id === membership.id ? { ...app, premises: app.premises.slice(0, 2) } : app,
      ),
      reidentifySectionProof(fixture.snapshot, fixture.proof, (app) => (app.id === direction.id ? { ...app, premises: [] } : app)),
      reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
        app.id === containment.id
          ? {
              ...app,
              outputs: [
                {
                  kind: 'line-in-plane',
                  plane: membership.binding.kind === 'section.parallel-membership' ? membership.binding.plane : '',
                  line: ['A', 'B'],
                },
              ],
            }
          : app,
      ),
    ];
    for (const proof of mutations) expect(nativeSectionTeachingModel(fixture.snapshot, proof)).toBeNull();
  });
});
