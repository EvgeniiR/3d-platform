import { describe, expect, it } from 'vitest';
import { PRESENTATIONS, registeredPresentations, techniquePartition, withPresentations } from './presentation';
import { definePresentation, presentationView, type PresentationView } from './presentationView';
import { midpointSectionProof } from './presentations/proofs.testSupport';

const proof = midpointSectionProof(['A', 'B'], 'D', 'S');

/** A presentation that names only the theorem of three perpendiculars and the conclusion. */
const twoSteps = definePresentation({
  id: 'test.two-steps',
  roots: ['angle.dihedral-realization'],
  match: (view) => {
    const [three] = view.apps('perpendicular.three');
    return three ? view.stages([three], [view.root]) : null;
  },
});

describe('technique presentation registry', () => {
  it('registers the presentations under their technique ids', () => {
    expect(PRESENTATIONS.map((p) => p.id)).toEqual([
      'dihedral.foot-perpendicular',
      'angle.lines.parallel-carrier',
      'angle.line-plane.foot-projection',
      'area.triangle.base-height',
      'distance.point-plane',
      'distance.skew',
    ]);
  });

  it('declines when nothing is registered, and rejects a duplicate id', () => {
    withPresentations([], () => expect(techniquePartition(proof)).toBeNull());
    expect(() => withPresentations([twoSteps, twoSteps], () => registeredPresentations())).toThrow(/Duplicate/);
  });

  it('does not read a presentation whose roots differ from the proof root', () => {
    let reads = 0;
    const other = definePresentation({ id: 'test.other', roots: ['angle.planes'], match: () => ((reads += 1), null) });
    withPresentations([other], () => expect(techniquePartition(proof)).toBeNull());
    expect(reads).toBe(0);
  });

  it('drops a partition that omits or repeats an application, which the render kernel would refuse', () => {
    const partial = definePresentation({
      id: 'test.partial',
      roots: ['angle.dihedral-realization'],
      match: (view) => [view.proof.applications.slice(1).map((app) => app.id)],
    });
    const repeated = definePresentation({
      id: 'test.repeated',
      roots: ['angle.dihedral-realization'],
      match: (view) => [view.proof.applications.map((app) => app.id), [view.root.id]],
    });
    withPresentations([partial, repeated], () => expect(techniquePartition(proof)).toBeNull());
  });
});

describe('presentation stages', () => {

  it('claims afresh on every call, so a presentation can try several stagings', () => {
    const view = presentationView(proof);
    const [three] = view.apps('perpendicular.three');
    expect(view.stages([three], [view.root])).toEqual(view.stages([three], [view.root]));
    expect(view.stages([view.root])).toHaveLength(1);
  });

  it('narrows a binding by kind and finds the premises of a given claim kind', () => {
    const view = presentationView(proof);
    const [three] = view.bound('perpendicular.three');
    expect(three.binding.kind).toBe('perpendicular.three');
    expect(view.parentsOf(three.app, () => true)).toEqual(view.parents(three.app));
    expect(view.parentsOf(three.app, 'no-such-claim')).toEqual([]);
    expect(view.introductions(proof.applications.map((app) => app.id))).toBe(
      proof.applications.reduce((s, a) => s + a.introduces.length, 0),
    );
  });

  it('joins adjacent steps while the test allows it and keeps the others as they were', () => {
    const view: PresentationView = presentationView(proof);
    const steps = view.stages(...proof.applications.map((app) => [app]));
    const all = view.join(steps, () => true);
    expect(all).toHaveLength(1);
    expect(view.join(steps, () => false)).toEqual(steps);
  });
});
