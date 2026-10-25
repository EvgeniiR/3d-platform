/**
 * The technique presentations and the one entry every family render policy calls first in `partition()`. A presentation is
 * registered here with one import line and one entry; the first one that recognises the proof by structure owns its stages,
 * whatever plan found the proof and on whatever figure.
 */
import type { AppId, ReplayedProof } from '../../claim/types';
import { angleLinePlaneFoot } from './presentations/angleLinePlaneFoot';
import { angleLinesCarrier } from './presentations/angleLinesCarrier';
import { dihedralFootPerpendicular } from './presentations/dihedralFootPerpendicular';
import { distancePointPlane } from './presentations/distancePointPlane';
import { distanceSkew } from './presentations/distanceSkew';
import { triangleAreaBaseHeight } from './presentations/triangleAreaBaseHeight';
import { presentationView, type PresentationEnv, type TechniquePresentation } from './presentationView';

/** Registered presentations; the first match wins, so a more specific presentation precedes a general one. */
export const PRESENTATIONS: readonly TechniquePresentation[] = Object.freeze([
  dihedralFootPerpendicular,
  angleLinesCarrier,
  angleLinePlaneFoot,
  triangleAreaBaseHeight,
  distancePointPlane,
  distanceSkew,
]);

let scoped: readonly TechniquePresentation[] | undefined;
/** Engineering seam for tests and probes: a scoped replacement of the registry, never a production input. */
export function withPresentations<T>(presentations: readonly TechniquePresentation[], run: () => T): T {
  const outer = scoped;
  scoped = presentations;
  try {
    return run();
  } finally {
    scoped = outer;
  }
}

/** The registry, with ids checked unique. */
export function registeredPresentations(): readonly TechniquePresentation[] {
  const list = scoped ?? PRESENTATIONS;
  const ids = new Set<string>();
  for (const presentation of list) {
    if (ids.has(presentation.id)) throw new Error(`Duplicate technique presentation ${presentation.id}`);
    ids.add(presentation.id);
  }
  return list;
}

/** Every application exactly once, no empty stage: what the render kernel demands of a semantic partition. */
function complete(proof: ReplayedProof, stages: readonly (readonly AppId[])[]): boolean {
  const seen = new Set<AppId>();
  for (const stage of stages) {
    if (!stage.length) return false;
    for (const id of stage) {
      if (seen.has(id)) return false;
      seen.add(id);
    }
  }
  return seen.size === proof.applications.length && proof.applications.every((app) => seen.has(app.id));
}

/** The stages of the proof as its technique teaches them, or null when no registered presentation recognises it. */
export function techniquePartition(proof: ReplayedProof, env: PresentationEnv = {}): readonly (readonly AppId[])[] | null {
  const presentations = registeredPresentations();
  if (!presentations.length) return null;
  const view = presentationView(proof, env);
  for (const presentation of presentations) {
    if (!presentation.roots.includes(view.root.binding.kind)) continue;
    const stages = presentation.match(view);
    if (stages && complete(proof, stages)) return stages;
  }
  return null;
}
