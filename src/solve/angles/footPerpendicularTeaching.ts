/**
 * Teaching events for the angle between two lines of a regular pyramid read in the isosceles triangle of a lateral edge and a base
 * chord: the centre is introduced with the height, the chord is carried to the parallel one through the vertex, the sides are derived
 * one by one and the law of cosines reads the angle.
 */
import type { ReplayedProof, Application } from '../claim/types';
import { presentationView } from '../planning/techniques/presentationView';
import { joinWhileFits } from '../planning/techniques/presentations/stepFit';

export function pyramidLineGroups(
  proof: ReplayedProof,
  rows: (applications: readonly Application[]) => number,
): readonly (readonly string[])[] | null {
  const view = presentationView(proof, { rows });
  if (view.root.binding.kind !== 'angle.lines') return null;
  const heights = view.apps('pyramid.height-direction', 'pyramid.stated-height');
  const cosines = view.apps('angle.cosine');
  if (!heights.length || !cosines.length) return null;
  const centre = view.bound('pyramid.height-direction')[0];
  const introducers = proof.applications.filter((app) => app.introduces.length);
  const lengths = cosines.flatMap((cosine) => view.parentsOf(cosine, (kind) => kind.startsWith('length')));
  const events: (readonly Application[])[] = [
    ...introducers.map((app) => (app.introduces.includes(centre?.binding.centre ?? '') ? [app, ...heights] : [app])),
    view.apps('regular.parallel-chords'),
    ...lengths.map((length) => [length]),
    cosines,
  ];
  return joinWhileFits(view, rows, view.stages(...events));
}
