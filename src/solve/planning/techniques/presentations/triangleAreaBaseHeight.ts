/**
 * The area of a triangle as half of a side times the height onto it (`area.triangle.*`): what makes the height perpendicular to the
 * side (a right angle, the median of an isosceles triangle, a normal of a plane through the side, the theorem of three
 * perpendiculars), the length of the height, the length of the side, and the area. The theorems that prove the perpendicular are
 * told one by one while their notes fit a step, so the long argument over a plane reads as a few paragraphs.
 */
import type { Application } from '../../../claim/types';
import { NOTE_BUDGET } from '../../../types';
import { definePresentation, type PresentationView } from '../presentationView';
import { NOTE_LENGTH as SHARED_LENGTH, noteEstimate, splitIntroductions } from './stepFit';

/** Applications that are never an event of their own: a given, a definition, an incidence, a construction fold into the step that uses them. */
const FOLDS: ReadonlySet<string> = new Set([
  'source.admit',
  'definition.box',
  'definition.prism',
  'definition.regular-base',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'construction.midpoint',
  'construction.division',
]);

/** Printed length of the sentences these theorems add to a note, beyond the table the angle steps share. */
const NOTE_LENGTH: Readonly<Record<string, number>> = {
  'square.diagonals': 90,
  'square.diagonal-directions': 120,
  'perpendicular.two-directions': 120,
  'metric.right-triangle-altitude': 130,
  'metric.foot-line-lengths': 140,
  'metric.affine-length': 130,
  'construction.foot-line': 90,
  'area.base-altitude': 90,
  'area.right-triangle': 80,
};
/** The estimate is conservative (a note repeats a sentence once and abbreviates): a step a quarter above the budget is still tried. */
const SLACK = 1.3;
/** The theorems that make a long argument for the perpendicular; shorter proofs keep the ordinary partition. */
const LONG_ARGUMENT: ReadonlySet<string> = new Set(['perpendicular.three', 'perpendicular.two-directions']);
/** A rule the tables do not list still adds a sentence to the note: a short one for a given or an incidence, a longer one for a theorem. */
const UNLISTED = (rule: string) => (FOLDS.has(rule) ? 30 : 60);
const estimate = (apps: readonly Application[]) => {
  const rules = [...new Set(apps.map((app) => app.rule))];
  const listed = noteEstimate(apps) + rules.reduce((sum, rule) => sum + (NOTE_LENGTH[rule] ?? 0), 0);
  return listed + rules.filter((rule) => !(rule in NOTE_LENGTH) && !(rule in SHARED_LENGTH)).reduce((sum, rule) => sum + UNLISTED(rule), 0);
};

function baseHeight(view: PresentationView): string[][] | null {
  const rows = view.rows;
  if (!rows) return null;
  const apps = view.proof.applications;
  if (!apps.some((app) => LONG_ARGUMENT.has(app.rule))) return null;
  // The theorems that decide the argument, in proof order; each is the target of a step of its own until neighbours fit together.
  const events = apps.filter((app) => !FOLDS.has(app.rule));
  if (!events.length || events.at(-1) !== view.root) return null;
  // What makes the height perpendicular to the side comes first, then the lengths it leaves open, then the area.
  const ancestors = new Set<string>();
  const ancestorOrder: Application[] = [];
  const visit = (app: Application) => {
    if (ancestors.has(app.id)) return;
    ancestors.add(app.id);
    view.parents(app).forEach(visit);
    ancestorOrder.push(app);
  };
  view.parentsOf(view.root, 'orthogonal-directions').forEach(visit);
  const [perpendicular] = view.parentsOf(view.root, 'orthogonal-directions');
  const lengths = view.parentsOf(view.root, 'length-sq');
  const heightBinding = view.root.binding.kind === 'area.base-altitude' ? view.root.binding : null;
  const height = heightBinding
    ? lengths.find((app) => {
        const claim = app.outputs.find((output) => output.kind === 'length-sq');
        return claim?.kind === 'length-sq' && claim.segment.every((end) => end === heightBinding.vertex || end === heightBinding.foot);
      })
    : undefined;
  let ordered: Application[];
  if (perpendicular?.binding.kind === 'perpendicular.three' && height) {
    // The slant of the theorem of three perpendiculars: the foot and the length of the perpendicular to the side first, then the
    // theorem and the slant it makes perpendicular.
    const foot = ancestorOrder.filter((app) => app.rule === 'construction.foot-line');
    const offset = view.parents(height).filter((app) => !FOLDS.has(app.rule) && app.rule !== 'metric.pythagoras' && !ancestors.has(app.id));
    ordered = [...foot, ...offset, ...ancestorOrder.filter((app) => !FOLDS.has(app.rule) && !foot.includes(app)), height];
  } else ordered = [...ancestorOrder.filter((app) => !FOLDS.has(app.rule)), ...(height ? [height] : [])];
  // A theorem follows the events it rests on, so that a step never swallows a long argument as its ancestry.
  const emitted: Application[] = [];
  const emit = (app: Application) => {
    if (emitted.includes(app)) return;
    view.parents(app).forEach(emit);
    if (!FOLDS.has(app.rule)) emitted.push(app);
  };
  [...ordered, ...events.filter((app) => app !== view.root), view.root].forEach(emit);
  ordered = emitted;
  const fine = splitIntroductions(view, view.stages(...ordered.map((app) => [app])));
  const joined = view.join(fine, (together, last) => {
    const members = together.map((id) => view.archive.get(id)!);
    // A step introduces at most one point, and one side of the argument at a time: the area is a step of its own.
    const area = (list: readonly Application[]) => list.some((app) => app.rule.startsWith('area.'));
    return (
      view.introductions(together) <= 1 &&
      !area(members) &&
      !last.some((id) => view.archive.get(id)!.rule.startsWith('area.')) &&
      rows(members) <= 9 &&
      estimate(members) <= NOTE_BUDGET * SLACK
    );
  });
  return joined;
}

export const triangleAreaBaseHeight = definePresentation({
  id: 'area.triangle.base-height',
  roots: ['area.right-triangle', 'area.base-altitude'],
  match: baseHeight,
});
