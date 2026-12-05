/**
 * How much a step of an angle or distance argument can hold: the printed length of the sentences its theorems add to the note, and the rule
 * that adjacent events join into one step while the rows, the note and the number of introduced points allow it.
 */
import type { Application } from '../../../claim/types';
import { NOTE_BUDGET } from '../../../types';
import type { PresentationView } from '../presentationView';

/**
 * Typical printed length of the sentence a theorem adds to its step's note (a step repeats a sentence once). Only the
 * sentences these steps carry are listed; a step is joined with its neighbour while the estimate stays within the budget.
 */
export const NOTE_LENGTH: Readonly<Record<string, number>> = {
  'construction.midpoint': 35,
  'regular.centre': 90,
  'definition.box': 110,
  'definition.prism': 85,
  'parallel.on-line': 80,
  'regular.radius': 150,
  'regular.side-altitude': 140,
  'pyramid.stated-height': 20,
  'pyramid.stated-apothem': 40,
  'metric.pythagoras-leg': 40,
  'section.scale-length': 40,
  'pyramid.height-direction': 60,
  'projection.foot-plane': 135,
  'projection.foot-line': 95,
  'perpendicular.three': 140,
  'perpendicular.parallel-normal': 85,
  'perpendicular.plane-direction': 70,
  'metric.isosceles-altitude': 200,
  'parallel.perpendicular-transfer': 65,
  'section.thales-converse': 190,
  'angle.right-ratio': 120,
  'angle.right-tangent': 120,
  'angle.planes': 180,
  'angle.cosine': 150,
  'regular.parallel-chords': 150,
  'metric.pythagoras': 90,
  'metric.right-triangle-altitude': 95,
  'metric.altitude-sine': 155,
  'metric.foot-line-lengths': 115,
  'construction.foot-line': 70,
  'angle.lines': 190,
  'section.parallelogram': 165,
  'section.parallelogram-bimedian': 210,
  'section.diagonal-midpoints': 145,
  'metric.affine-length': 140,
  'metric.division-length': 50,
  'metric.division-pair': 115,
  'metric.parallel-heights': 190,
  'parallel.transitive': 90,
  'definition.regular-base': 0,
  'regular.inscribed-right-angle': 160,
  'angle.equilateral': 120,
  'metric.equal-segment': 80,
  'metric.congruent-right-triangles': 170,
  'angle.line-plane-distance': 150,
  'angle.line-plane-projection': 150,
  'distance.perpendicular': 40,
  'incidence.translation-direction': 110,
  'incidence.parallel-carrier': 110,
  'position.endpoint-identification': 80,
  'projection.common-foot': 140,
};
/** Sentences of the arguments that end in a distance: they override or extend the shared table when the proof's root is a distance. */
const DISTANCE_NOTE_LENGTH: Readonly<Record<string, number>> = {
  'perpendicular.planes': 150,
  'perpendicular.plane-section': 190,
  'perpendicular.two-directions': 140,
  'section.diagonal-midpoints': 110,
  'regular.diameter-incidence': 100,
  'construction.foot-line': 60,
  'distance.lines-common-perpendicular': 140,
  'metric.right-triangle-offset-altitude': 210,
  'area.right-triangle': 90,
  'section.noncollinear-area': 75,
  'definition.regular-base': 90,
};
export const noteEstimate = (apps: readonly Application[], table: Readonly<Record<string, number>> = NOTE_LENGTH) =>
  [...new Set(apps.map((app) => app.rule))].reduce((sum, rule) => sum + (table[rule] ?? 0), 0);
/** A family's own measure is an estimate of the printed note too: a step keeps this much of the budget in reserve. */
const RESERVE = 40;
const noteFits = (view: PresentationView, apps: readonly Application[], tolerance = 1) => {
  const table = view.root.binding.kind.startsWith('distance.') ? { ...NOTE_LENGTH, ...DISTANCE_NOTE_LENGTH } : NOTE_LENGTH;
  return Math.max(noteEstimate(apps, table), view.note ? view.note(apps) + RESERVE : 0) <= NOTE_BUDGET * tolerance;
};

/** Whether every theorem of the proof has a calibrated sentence length (the definitions and incidences print none of their own, nor does the criterion of a line perpendicular to a plane). */
export const calibrated = (apps: readonly Application[]) =>
  apps.every((app) => app.rule in NOTE_LENGTH || /^(incidence|source)\.|^perpendicular\.two-directions$/.test(app.rule));

/** Adjacent events are joined while a step introduces at most one point and its rows and note fit. */
export function joinWhileFits(
  view: PresentationView,
  rows: (applications: readonly Application[]) => number,
  fine: readonly (readonly string[])[],
  threeId?: string,
  tolerance = 1,
): string[][] {
  return view.join(fine, (joined, last) => {
    const apps = joined.map((id) => view.archive.get(id)!);
    // Whatever introduces points may not grow past one, except the step that already states the three perpendiculars.
    const room = view.introductions(joined) <= 1 || Boolean(threeId && last.includes(threeId));
    return room && rows(apps) <= 9 && noteFits(view, apps, tolerance);
  });
}

/** The steps when each fits the rows and the note of a step, else null: a presentation that cannot fit declines, so the family's own grouping teaches the proof. */
export function fitting(
  view: PresentationView,
  rows: (applications: readonly Application[]) => number,
  steps: readonly (readonly string[])[],
): readonly (readonly string[])[] | null {
  return steps.every((step) => {
    const apps = step.map((id) => view.archive.get(id)!);
    return rows(apps) <= 9 && noteFits(view, apps);
  })
    ? steps
    : null;
}

/**
 * A step introduces at most one point: a step that would introduce several is cut so that each earlier introduction, with the
 * facts it needs inside the step, stands before the step that holds the last one.
 */
export function splitIntroductions(view: PresentationView, steps: readonly (readonly string[])[]): string[][] {
  const result: string[][] = [];
  for (const step of steps) {
    const members = new Set(step);
    const introducers = step.filter((id) => view.archive.get(id)!.introduces.length);
    if (view.introductions(step) <= 1 || introducers.length <= 1) {
      result.push([...step]);
      continue;
    }
    const taken = new Set<string>();
    for (const id of introducers.slice(0, -1)) {
      const group = new Set<string>();
      const visit = (at: string) => {
        if (!members.has(at) || taken.has(at) || group.has(at)) return;
        group.add(at);
        view.parents(view.archive.get(at)!).forEach((parent) => visit(parent.id));
      };
      visit(id);
      result.push(step.filter((member) => group.has(member)));
      group.forEach((member) => taken.add(member));
    }
    result.push(step.filter((member) => !taken.has(member)));
  }
  return result.filter((step) => step.length);
}

/**
 * A step whose sentences cannot fit one note is cut into consecutive pieces, in the order of its applications, each within
 * the budget; what a piece needs from an earlier piece of the step stands before it.
 */
export function splitToFit(
  view: PresentationView,
  steps: readonly (readonly string[])[],
  tolerance = 1.25,
  rows?: (applications: readonly Application[]) => number,
): string[][] {
  // The estimate is conservative (a note repeats sentences), so a step is cut only when it is over the budget by the tolerance (a quarter by default).
  const limit = NOTE_BUDGET;
  const apps = (ids: readonly string[]) => ids.map((id) => view.archive.get(id)!);
  const fits = (ids: readonly string[], factor: number) => noteEstimate(apps(ids)) <= limit * factor && (!rows || rows(apps(ids)) <= 9);
  const result: string[][] = [];
  for (const step of steps) {
    if (fits(step, tolerance)) {
      result.push([...step]);
      continue;
    }
    let piece: string[] = [];
    for (const id of step) {
      const next = [...piece, id];
      if (piece.length && !fits(next, 1)) {
        result.push(piece);
        piece = [id];
      } else piece = next;
    }
    if (piece.length) result.push(piece);
  }
  return result;
}

/** A step of definitions and admitted facts alone prints nothing of its own: it opens the step after it. */
export function foldBare(view: PresentationView, steps: string[][]): string[][] {
  const bare = (step: readonly string[]) =>
    step.every((id) => /^(definition|incidence)\.|^source\.admit$/.test(view.archive.get(id)!.rule));
  const result: string[][] = [];
  let carry: string[] = [];
  for (const step of steps) {
    if (bare(step) && step !== steps.at(-1)) carry = [...carry, ...step];
    else {
      result.push([...carry, ...step]);
      carry = [];
    }
  }
  return result;
}
