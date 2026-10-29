/** Complete checked fragments use the same physical row envelopes in ranking and display. */
import { factKey } from '../claim/identity';
import { techniquePartition } from '../planning/techniques/presentation';
import { equalIsoscelesCalculations, equalIsoscelesProfile } from '../templates/equalIsosceles';
import { rootValue } from '../../math/format';
import { equalityChainTex } from '../helpers';
import type { Application, LineRef, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { renderTopologicalOrder } from '../claim/renderGraph';
import { equalPythagoreanCalculations, noteLength as angleNoteLength } from '../angles/renderPolicy';
import { NOTE_BUDGET } from '../types';
import { consumedSlots } from '../templates/math';
import { distanceFormulaProfile } from '../templates/distanceMath';
import { givenLengthRows } from '../templates/givenLengths';
import { skewDistanceFormulaProfile } from '../templates/skewDistance';
import { sectionShapesProfile } from '../templates/sectionShapes';
import { rightTriangleOffsetAltitudeProfile } from '../templates/rightTriangleOffsetAltitude';
import { linearAngleProfile } from '../templates/linearAngle';
import { equalSideCosineProfile } from '../templates/equalSideCosine';
import { parallelPropertiesProfile } from '../templates/parallelProperties';
import { squarePyramidTeaching } from './squarePyramidTeaching';
import { prismTeaching } from './prismTeaching';
import { faceDiagonalTeaching, isFaceDiagonalBlock } from './faceDiagonalTeaching';
import { tetrahedronTeaching, tetrahedronBlock } from './tetrahedronTeaching';
import { sectionIncidenceProfile } from '../templates/sectionIncidence';
import { sectionRatiosProfile } from '../templates/sectionRatios';
import { sharedRowSavings } from '../templates/sectionCongruence';

/** The parallel-plane projection reduction is recognized by the theorem that reads its distance. */
const projectionProof = (proof: ReplayedProof): boolean =>
  proof.applications.some((app) => app.rule === 'distance.lines-plane') &&
  proof.applications.some((app) => app.rule.startsWith('projection.'));
/** Sentences of the projection chain that the shared estimate does not list; theorems naming their own lines print one per application. */
const PROJECTION_NOTE: Readonly<Record<string, number>> = {
  'parallel.on-line': 110,
  'projection.foot-plane': 140,
  'distance.from-foot': 110,
  'distance.lines-plane': 240,
  'incidence.line-in-plane': 70,
};
const PER_APPLICATION = new Set(['perpendicular.plane-direction', 'perpendicular.two-directions']);
function noteLength(applications: readonly Application[], proof: ReplayedProof): number {
  const shared = angleNoteLength(applications);
  if (!projectionProof(proof)) return shared;
  const listed = [...new Set(applications.map((app) => app.rule))].reduce((total, rule) => total + (PROJECTION_NOTE[rule] ?? 0), 0);
  // The shared estimate counts such a theorem once; each further application prints its own sentence.
  const repeats =
    applications.filter((app) => PER_APPLICATION.has(app.rule)).length -
    new Set(applications.filter((app) => PER_APPLICATION.has(app.rule)).map((app) => app.rule)).size;
  return shared + listed + Math.max(0, repeats) * 80;
}

/** Literal givens appear only in an otherwise explanatory standalone block. */
export const standaloneSkewGivens = (applications: readonly Application[]): boolean =>
  applications.every((app) => app.rule === 'source.admit' || app.rule.startsWith('definition.') || app.rule.startsWith('incidence.'));

function skewFormulaProfile(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>): number {
  return (
    sectionIncidenceProfile(app, consumed) ??
    sectionRatiosProfile(app, consumed) ??
    parallelPropertiesProfile(app, consumed) ??
    skewDistanceFormulaProfile(app, consumed) ??
    rightTriangleOffsetAltitudeProfile(app) ??
    sectionShapesProfile(app, consumed) ??
    linearAngleProfile(app, consumed) ??
    distanceFormulaProfile(app, consumed)
  );
}

/** The emitted equality chain and its optional exact profile use the same wrapping helper. */
export function sharedPythagoreanResult(group: readonly Application[], name: (line: LineRef) => string): string {
  const results = group.map((app) => app.outputs.find((claim) => claim.kind === 'length-sq')!);
  return equalityChainTex([...results.map((claim) => name(claim.segment)), rootValue(results[0].value).tex]);
}

export const skewIsoscelesCalculations = (applications: readonly Application[], proof: ReplayedProof) =>
  equalIsoscelesCalculations(applications, proof).filter((group) => equalIsoscelesProfile(group, proof) !== null);

/** The collector's actual midpoint premise also displays this construction's equality. */
export function sharedMidpointRow(app: Application, groups: readonly (readonly Application[])[]): boolean {
  return (
    app.binding.kind === 'construction.midpoint' &&
    app.outputs.some(
      (claim) =>
        claim.kind === 'division' &&
        groups.some((group) => group.some((member) => member.premises.some((ref) => ref.fact === factKey(claim)))),
    )
  );
}

/** Shared calculation requires identical checked inputs and outputs, never equal coordinates. */
export function skewBlockProfile(applications: readonly Application[], proof: ReplayedProof, name?: (line: LineRef) => string): number {
  const tetrahedron = tetrahedronBlock(applications, proof);
  if (tetrahedron) return tetrahedron.stage === 'first' ? (tetrahedron.teaching.volume ? 9 : 7) : tetrahedron.teaching.volume ? 9 : 5;
  const face = isFaceDiagonalBlock(applications, proof);
  if (face) return 8 + (name ? sharedPythagoreanResult(face.calculations, name).split('\\\\').length : 1);
  const consumed = consumedSlots(proof);
  const medians = skewIsoscelesCalculations(applications, proof);
  const raw =
    applications.reduce((sum, app) => sum + (equalSideCosineProfile(app, proof) ?? skewFormulaProfile(app, consumed)), 0) +
    givenLengthRows(applications, consumed);
  // equalityChainTex wraps to at most one equality per result, including arbitrary long labels.
  return (
    raw -
    sharedRowSavings(applications) -
    medians.reduce(
      (saved, group) =>
        saved + group.reduce((rows, app) => rows + skewFormulaProfile(app, consumed), 0) - equalIsoscelesProfile(group, proof)!,
      0,
    ) -
    applications.filter((app) => sharedMidpointRow(app, medians)).length -
    equalPythagoreanCalculations(applications, proof).reduce(
      (saved, group) => saved + 3 * group.length - (2 + (name ? sharedPythagoreanResult(group, name).split('\\\\').length : group.length)),
      0,
    )
  );
}

/** Whole-block unions retain one introduction and an acyclic quotient before any split. */
function semanticGroups(blocks: readonly RenderBlock[], proof: ReplayedProof): string[][] {
  if (squarePyramidTeaching(proof) || faceDiagonalTeaching(proof) || tetrahedronTeaching(proof))
    return blocks.map((block) => block.applications.map((app) => app.id));
  let groups = blocks.map((block) => block.applications.map((app) => app.id));
  const apps = new Map(proof.applications.map((app) => [app.id, app]));
  const merge = (first: string, second: string): boolean => {
    const a = groups.find((group) => group.includes(first))!,
      b = groups.find((group) => group.includes(second))!;
    if (a === b) return true;
    const merged = [...a, ...b];
    if (merged.flatMap((id) => apps.get(id)!.introduces).length > 1) return false;
    const candidate = [...groups.filter((group) => group !== a && group !== b), merged];
    const owner = new Map(candidate.flatMap((group, index) => group.map((id) => [id, index] as const)));
    const dependencies = new Map(
      candidate.map((group, index) => [
        index,
        new Set(
          group.flatMap((id) =>
            apps
              .get(id)!
              .premises.map((ref) => owner.get(ref.app)!)
              .filter((parent) => parent !== index),
          ),
        ),
      ]),
    );
    if (
      !renderTopologicalOrder(
        candidate.map((_group, i) => i),
        dependencies,
        String,
      )
    )
      return false;
    groups = candidate;
    return true;
  };
  // A midpoint and its median-as-altitude argument are one construction, when contraction is legal.
  let before: number;
  do {
    before = groups.length;
    for (const app of proof.applications) {
      if (app.binding.kind !== 'metric.isosceles-altitude') continue;
      const midpoint = app.binding.midpoint;
      const constructor = proof.applications.find((member) => member.introduces.includes(midpoint));
      if (constructor) merge(constructor.id, app.id);
    }
    // An earlier legal union can remove an intervening quotient node and enable the next median.
  } while (groups.length < before);
  // One construction stage can own the remaining calculations, then split them semantically.
  // Foot constructions remain distinct; no temporary group is allowed two introductions.
  const centre = proof.applications.find((app) => app.rule === 'regular.centre');
  const median = proof.applications.find((app) => app.rule === 'metric.isosceles-altitude');
  const main = centre?.id ?? median?.id ?? blocks[0].applications[0].id;
  for (const group of [...groups]) if (!group.some((id) => apps.get(id)!.introduces.length)) merge(main, group[0]);
  return groups;
}

/** The rules that equate right triangles and transfer the equal lengths: they print beside the calculation that uses them. */
const EQUAL_RIGHT_TRIANGLES = new Set(['metric.congruent-right-triangles', 'metric.equal-segment']);

/** Mathematical stages depend on checked rule structure, never task IDs or source coordinates. */
function stages(applications: readonly Application[], proof: ReplayedProof): Application[][] {
  const volume = proof.applications.some((app) => app.rule === 'distance.lines-volume');
  const projection = projectionProof(proof);
  const statedHeight = proof.applications.some((app) => app.rule === 'pyramid.stated-height');
  const foot = proof.applications.some((app) => app.rule === 'metric.foot-line-lengths');
  const hasIntroductions = proof.applications.some((app) => app.introduces.length);
  const initialMedian = proof.applications.find((app) => app.binding.kind === 'metric.isosceles-altitude')?.binding;
  const category = (app: Application): number | undefined => {
    const r = app.rule,
      b = app.binding;
    if (!hasIntroductions) {
      if (r === 'section.parallelogram') return volume ? 1 : 0;
      if (r.startsWith('volume.') || r === 'area.right-triangle') return volume ? 0 : 1;
      if (r.startsWith('metric.')) return 2;
      if (projection && r.startsWith('perpendicular.')) return 2.5;
      if (projection && (r.startsWith('projection.') || r === 'distance.from-foot')) return 2.6;
      if (r === 'angle.lines') return 4;
      if (r.startsWith('angle.')) return 3;
      if (r.startsWith('area.') || r === 'distance.from-volume') return volume ? 0 : 5;
      if (r === 'section.noncollinear-area' || r === 'section.nonparallel') return 6;
      if (r.startsWith('distance.lines-')) return 7;
      return undefined;
    }
    if (!volume) {
      if (r.startsWith('construction.') || r === 'regular.centre' || r === 'metric.division-length') return 0;
      if (b.kind === 'metric.isosceles-altitude')
        return initialMedian?.kind === 'metric.isosceles-altitude' && b.midpoint === initialMedian.midpoint ? 0 : 1;
      if (r === 'pyramid.stated-height' || r === 'pyramid.height-direction' || r === 'metric.pythagoras' || EQUAL_RIGHT_TRIANGLES.has(r))
        return 1;
      if (r === 'metric.foot-line-lengths') return 2;
      if (r === 'perpendicular.two-directions' || r.startsWith('distance.lines-')) return foot ? 3 : 2;
      if (projection && (r.startsWith('perpendicular.') || r.startsWith('projection.') || r === 'distance.from-foot'))
        return foot ? 2.5 : 2.2;
      return undefined;
    }
    if (r.startsWith('construction.') || r === 'regular.centre') return 0;
    if (r === 'metric.division-length') return statedHeight ? 0 : 1;
    if (r === 'pyramid.height-direction') return statedHeight ? 1 : 0;
    if (r === 'pyramid.stated-height' || r === 'metric.pythagoras' || r === 'metric.pythagoras-leg') return 1;
    if (r === 'metric.isosceles-altitude')
      return app.outputs.some((claim, i) => claim.kind === 'length-sq' && consumedSlots(proof).get(app.id)?.has(i)) ? 0 : 2;
    if (r.startsWith('angle.') || r === 'perpendicular.two-directions') return 3;
    if (r.startsWith('area.') || r.startsWith('volume.')) return 4;
    if (r.startsWith('distance.lines-')) return 5;
    return undefined;
  };
  const levels = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const app of applications) for (const ref of app.premises) children.set(ref.app, [...(children.get(ref.app) ?? []), app.id]);
  // Sources and incidence belong to their earliest actual consumer, including shared native metrics.
  for (const app of [...applications].reverse()) {
    const later = (children.get(app.id) ?? []).map((id) => levels.get(id)!).filter((n) => n !== undefined);
    levels.set(app.id, category(app) ?? (later.length ? Math.min(...later) : 0));
  }
  const result = new Map<number, Application[]>();
  for (const app of applications) {
    const level = Math.max(levels.get(app.id)!, ...app.premises.map((ref) => levels.get(ref.app) ?? 0));
    levels.set(app.id, level);
    result.set(level, [...(result.get(level) ?? []), app]);
  }
  return [...result].sort(([a], [b]) => a - b).map(([, members]) => members);
}

export const SKEW_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'skew-school-fragments-v2',
  // A reviewed teaching of a family of figures keeps its proof unless a technique teaches it in fewer steps.
  partition(proof) {
    const rows = (applications: readonly Application[]) => skewBlockProfile(applications, proof);
    const curated =
      squarePyramidTeaching(proof)?.groups ??
      faceDiagonalTeaching(proof)?.groups ??
      tetrahedronTeaching(proof)?.groups ??
      prismTeaching(proof);
    const technique = techniquePartition(proof, { rows, note: (applications) => noteLength(applications, proof) });
    if (!curated || !technique) return curated ?? technique;
    return curated.length <= technique.length ? curated : technique;
  },
  group: semanticGroups,
  split(block, proof) {
    if (isFaceDiagonalBlock(block.applications, proof) || tetrahedronBlock(block.applications, proof))
      return [block.applications.map((app) => app.id)];
    const groups: string[][] = [];
    for (const applications of stages(block.applications, proof)) {
      let current: Application[] = [];
      for (const app of applications) {
        const count = skewBlockProfile([app], proof);
        if (!Number.isSafeInteger(count) || count < 0 || count > 9) throw new Error(`Invalid skew physical row profile: ${app.rule}`);
        if (current.length && (skewBlockProfile([...current, app], proof) > 9 || noteLength([...current, app], proof) > NOTE_BUDGET)) {
          // A perpendicular to a plane prints a formula only beside the theorem that uses it: it moves on with its consumer.
          let carried: Application[] = [];
          if (projectionProof(proof)) {
            let cut = current.length;
            while (cut > 1 && current[cut - 1].rule === 'perpendicular.plane-direction') cut--;
            carried = current.slice(cut);
            current = current.slice(0, cut);
          }
          groups.push(current.map((member) => member.id));
          current = carried;
        }
        current.push(app);
      }
      if (current.length) groups.push(current.map((member) => member.id));
    }
    if (!projectionProof(proof)) return groups;
    // A group of memberships and perpendiculars to planes prints no formula of its own: it opens the next group.
    const apps = new Map(block.applications.map((app) => [app.id, app]));
    const silent = (group: readonly string[]) =>
      group.every((id) => {
        const rule = apps.get(id)!.rule;
        return rule.startsWith('incidence.') || rule.startsWith('definition.') || rule === 'perpendicular.plane-direction';
      });
    const merged: string[][] = [];
    let pending: string[] = [];
    for (const group of groups) {
      if (silent(group)) pending = [...pending, ...group];
      else (merged.push([...pending, ...group]), (pending = []));
    }
    if (pending.length) merged.length ? merged[merged.length - 1].push(...pending) : merged.push(pending);
    return merged;
  },
});
