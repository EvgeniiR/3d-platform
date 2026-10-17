/** Finite semantic contractions; ranking and display use this same immutable snapshot-bound policy. */
import { RAD_ONE, radEq } from '../../math/rad';
import { radToPlain, radToTex } from '../../math/format';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { planeReference, planeTriple } from '../claim/planes';
import { sectionIncidenceNoteProfile, sectionPointLabelBound } from '../templates/sectionIncidence';
import { sectionRatiosNoteProfile } from '../templates/sectionRatios';
import { incidenceSeparationNoteProfile } from '../templates/incidenceSeparation';
import { projectionDivisionNoteProfile } from '../templates/projectionDivision';
import { positionNoteProfile } from '../templates/positions';
import { factKey } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { Application, ProofSnapshot, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { sectionCapability } from '../rules/sectionSources';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { consumedSlots } from '../templates/math';
import { sectionFormulaProfile } from './templates';
import { sectionAreaRelationsNoteProfile } from '../templates/sectionAreaRelations';
import { solidMeasuresNoteProfile } from '../templates/solidMeasures';
import { sectionTeachingModel, teachingGroups, teachingPartitions } from './teachingModel';

const CORNER_RULES = new Set<string>(
  [...SECTION_INCIDENCE_RULES, ...SECTION_RATIO_RULES].map((rule) => rule.id).filter((id) => id !== 'section.scale-length'),
);
for (const id of [
  'source.admit',
  'definition.box',
  'definition.regular-base',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'parallel.on-line',
  'parallel.midpoint-transfer',
  'section.parallelogram',
])
  CORNER_RULES.add(id);
const FOOT_RULES = new Set([
  'construction.foot-line',
  'projection.foot-line',
  'projection.foot-plane',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'perpendicular.plane-direction',
  'perpendicular.two-directions',
  'perpendicular.planes',
  'perpendicular.plane-section',
  'parallel.perpendicular-transfer',
]);
const INCLINATION_RULES = new Set([
  ...FOOT_RULES,
  'perpendicular.three',
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'metric.right-triangle-altitude',
  'metric.foot-line-lengths',
  'angle.right-ratio',
  'angle.rays-directions',
  'angle.linear-dihedral',
  'angle.planes',
]);

function ancestry(proof: ReplayedProof) {
  const apps = new Map(proof.applications.map((app) => [app.id, app])),
    memo = new Map<string, Set<string>>();
  function visit(id: string): Set<string> {
    if (memo.has(id)) return memo.get(id)!;
    const reached = new Set<string>();
    memo.set(id, reached);
    for (const ref of apps.get(id)?.premises ?? []) {
      reached.add(ref.app);
      for (const parent of visit(ref.app)) reached.add(parent);
    }
    return reached;
  }
  proof.applications.forEach((app) => visit(app.id));
  return memo;
}
/** Test a proposed contraction without changing or scheduling any theorem application. */
function acyclic(groups: readonly (readonly Application[])[]): boolean {
  const owners = new Map(groups.flatMap((group, i) => group.map((app) => [app.id, i] as const)));
  const dependencies = groups.map(
    (group, i) =>
      new Set(
        group.flatMap((app) => app.premises.map((ref) => owners.get(ref.app))).filter((n): n is number => n !== undefined && n !== i),
      ),
  );
  const done = new Set<number>();
  while (done.size < groups.length) {
    const ready = dependencies.findIndex((parents, i) => !done.has(i) && [...parents].every((p) => done.has(p)));
    if (ready < 0) return false;
    done.add(ready);
  }
  return true;
}

/** H stages use the retained reference-area and boundary ancestors, not guessed
 * coordinates or recipe names. A whole initial block stays indivisible here. */
function homotheticGroups(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  blocks: readonly RenderBlock[],
): readonly (readonly string[])[] | null {
  if (sectionCapability(snapshot)?.family !== 'homothetic-section') return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  const homotheties = proof.applications.filter((app) => app.binding.kind === 'section.area-homothety');
  if (root?.rule !== 'section.area-goal' || homotheties.length !== 1) return null;
  const homothety = homotheties[0];
  const reference = homothety.premises.find((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'polygon-area-sq');
  const boundary = root.premises.find((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'section-boundary');
  if (!reference || !boundary) return null;
  const ancestors = ancestry(proof);
  const referenceChain = new Set([reference.app, ...ancestors.get(reference.app)!]);
  const boundaryChain = new Set([boundary.app, ...ancestors.get(boundary.app)!]);
  const stage = (apps: readonly Application[]) => {
    if (apps.some((app) => app.id === homothety.id || app.id === root.id)) return 'area';
    if (apps.some((app) => app.id === boundary.app)) return 'boundary';
    return apps.some((app) => referenceChain.has(app.id) && !boundaryChain.has(app.id)) ? 'reference' : 'corners';
  };
  const corners = new Set(snapshot.section!.goalCorners.map((p) => p.point));
  const introductionsFit = (apps: readonly Application[]) => {
    const owners = apps.filter((app) => app.introduces.length);
    const points = owners.flatMap((app) => app.introduces);
    return (
      points.length <= 1 ||
      (points.length <= 3 &&
        points.every((point) => corners.has(point)) &&
        owners.every((app, i) => i === 0 || ancestors.get(app.id)!.has(owners[i - 1].id)))
    );
  };
  const order = new Map(blocks.flatMap((block) => block.applications).map((app, i) => [app.id, i]));
  let groups = blocks.map((block) => [...block.applications]);
  for (let i = 0; i < groups.length; i++) {
    const phase = stage(groups[i]);
    for (let j = i + 1; j < groups.length; j++) {
      if (stage(groups[j]) !== phase) continue;
      const merged = [...groups[i], ...groups[j]].sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      if (!introductionsFit(merged)) continue;
      const candidate = groups.filter((_, at) => at !== j).map((group, at) => (at === i ? merged : group));
      if (!acyclic(candidate)) continue;
      groups = candidate;
      j--;
    }
  }
  return groups.map((group) => group.map((app) => app.id));
}

/** Max RU/EN prose sizes for the shared fragment branches used by the finite section recipes.
 * Substitution slots are added separately. These are structural envelopes, never rendered text.
 */
const SHARED_NOTES: Readonly<Record<string, readonly [prose: number, pointSlots?: number]>> = {
  'definition.box': [114],
  'definition.prism': [105],
  'definition.regular-base': [0],
  'incidence.definition': [0],
  'incidence.affine': [0],
  'incidence.line-in-plane': [0],
  'incidence.point-on-contained-line': [0],
  'parallel.on-line': [67],
  'parallel.midpoint-transfer': [147],
  'parallel.perpendicular-transfer': [119],
  'construction.midpoint': [43, 3],
  'construction.foot-line': [71, 4],
  'perpendicular.plane-direction': [75],
  'perpendicular.planes': [100],
  'perpendicular.plane-section': [163],
  'perpendicular.three': [160],
  'projection.foot-plane': [147],
  'metric.pythagoras': [54],
  'metric.pythagoras-leg': [111],
  'metric.right-triangle-altitude': [151],
  'metric.equal-segment': [59],
  'metric.pythagoras-converse': [207],
  'metric.isosceles-altitude': [165],
  'metric.foot-line-lengths': [226],
  'angle.cosine': [114],
  'angle.right-ratio': [146],
  'angle.rays-directions': [123],
  'angle.linear-dihedral': [105],
  'area.right-triangle': [95],
  'area.base-altitude': [99],
  'area.equilateral': [157, 3],
  'area.heron': [127, 6],
  'area.edge-scale': [113],
  'section.parallelogram': [161],
  'section.diagonal-midpoints': [123],
  'section.equal-length': [108],
  'section.area-rectangle': [81],
  'section.area-perpendicular-diagonals': [152],
  'section.area-fan': [136],
  'section.area-corner-cuts': [167],
  'section.area-goal': [108],
  'regular.centre': [90],
  'regular.radius': [240],
  'regular.side-altitude': [138],
  'pyramid.height-direction': [84],
  'pyramid.stated-height': [31],
  'square.centre': [111, 5],
  'square.midpoint-radius': [105],
};

function sharedNoteEnvelope(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof): number {
  const point = (id: string) => sectionPointLabelBound(snapshot, id);
  const largest = Math.max(1, ...Object.keys(snapshot.points).map(point));
  const plane = (id: string) => {
    const def = readPlaneRef(planeReference(snapshot.planes[id]));
    if (typeof def === 'string') throw new Error('Invalid section note plane');
    const name = (id: string) => 'x'.repeat(point(id));
    return formatPlane(def, { point: name, line: (a, b) => name(a) + name(b), plane: (ids) => ids.map(name).join('') }, 'field').length;
  };
  const b = app.binding;
  if (b.kind === 'source.admit') {
    const divisions = app.outputs.filter((c) => c.kind === 'division');
    return divisions.length
      ? divisions.reduce((sum, c) => sum + 79 + point(c.point) + 2 * point(c.a) + point(c.b) + radToPlain(c.t).length + 1, 0)
      : 47;
  }
  if (b.kind === 'definition.octahedron') {
    const consumed = consumedSlots(proof).get(app.id);
    const needed = app.outputs.filter((_, index) => consumed?.has(index));
    const squares = app.outputs
      .filter((claim) => claim.kind === 'square')
      .filter(({ cycle }) =>
        needed.some((claim) => {
          if (claim.kind === 'square' || claim.kind === 'regular-polygon') return claim.cycle.every((p) => cycle.includes(p));
          if (claim.kind === 'orthogonal-directions') return [...claim.first, ...claim.second].every((p) => cycle.includes(p));
          if (claim.kind === 'in-plane') {
            const triple = planeTriple(snapshot, claim.plane);
            return !!triple && [claim.point, ...triple].every((p) => cycle.includes(p));
          }
          return false;
        }),
      );
    return (
      159 + squares.reduce((n, square) => n + square.cycle.reduce((sum, p) => sum + point(p), 0), 0) + Math.max(0, squares.length - 1) * 2
    );
  }
  if (b.kind === 'regular.central-angle') {
    const n = b.cycle.length;
    const gap = Math.abs(b.cycle.indexOf(b.first) - b.cycle.indexOf(b.second));
    return 110 + String(n).length + String(Math.min(gap, n - gap)).length;
  }
  if (b.kind === 'regular.chord') {
    const angle = app.premises
      .map((ref) => proof.applications.find((a) => a.id === ref.app)?.outputs[ref.output])
      .find((claim) => claim?.kind === 'angle');
    if (!angle || angle.kind !== 'angle') throw new Error('Section chord note needs its checked central angle');
    return angle.value.cosSign === -1 && radEq(angle.value.cosSquared, RAD_ONE) ? 77 : 123;
  }
  if (b.kind === 'perpendicular.two-directions')
    return 66 + 2 * [...b.line, ...b.first, ...b.second].reduce((n, p) => n + point(p), 0) + point(b.intersection) + 2 * plane(b.plane);
  if (b.kind === 'angle.planes') return 96 + plane(b.first) + plane(b.second);
  if (b.kind === 'section.area-projection') return 205 + plane(b.second);
  if (b.kind === 'section.shape') return 190 + b.cycle.reduce((n, p) => n + point(p), 0);
  if (b.kind === 'projection.foot-line') return 150 + 11 * largest; // Includes the possible extension sentence.
  if (b.kind === 'construction.division') return 72 + 4 * largest + radToPlain(b.t).length;
  if (b.kind === 'metric.affine-length' || b.kind === 'metric.division-length') {
    const parents = app.premises.map((ref) => proof.applications.find((a) => a.id === ref.app)?.outputs[ref.output]);
    const numbers = parents.filter((c) => c?.kind === 'division').map((c) => Math.max(radToPlain(c.t).length, radToTex(c.t).length));
    return (b.kind === 'metric.affine-length' ? 192 + 7 * largest : 140 + 2 * largest) + Math.max(0, ...numbers);
  }
  const envelope = SHARED_NOTES[b.kind];
  if (!envelope) throw new Error(`Section presentation has no note profile for ${app.rule}`);
  return envelope[0] + (envelope[1] ?? 0) * largest;
}

/** All decisions use exact rule/binding structure and label-size bounds, independent of locale. */
export function sectionNoteEnvelope(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof): number {
  return (
    sectionAreaRelationsNoteProfile(app) ??
    solidMeasuresNoteProfile(app, snapshot) ??
    incidenceSeparationNoteProfile(app) ??
    projectionDivisionNoteProfile(app) ??
    positionNoteProfile(app) ??
    sectionIncidenceNoteProfile(app, snapshot) ??
    sectionRatiosNoteProfile(app, snapshot) ??
    sharedNoteEnvelope(app, snapshot, proof)
  );
}

export function createSectionRenderPolicy(snapshots: readonly ProofSnapshot[]): RenderPolicy {
  if (!snapshots.length || snapshots.length > 2 || snapshots.some((s) => !s.section))
    throw new Error('Section render policy needs one or two admitted snapshots');
  const byId = new Map(snapshots.map((s) => [s.id, s]));
  const selected = (proof: ReplayedProof) => {
    const snapshot = byId.get(proof.snapshot);
    if (!snapshot) throw new Error('Section render proof is outside its admitted plans');
    return snapshot;
  };
  return Object.freeze({
    id: `section-semantic-groups-v1:${[...byId.keys()].sort().join('|')}`,
    group(blocks: readonly RenderBlock[], proof: ReplayedProof) {
      const teaching = sectionTeachingModel(selected(proof), proof);
      if (teaching) return teachingGroups(blocks, teaching);
      const homothetic = homotheticGroups(selected(proof), proof, blocks);
      if (homothetic) return homothetic;
      const snapshot = selected(proof),
        corners = new Set(snapshot.section!.goalCorners.map((p) => p.point)),
        ancestors = ancestry(proof);
      const faces = figureFaces(snapshot.figure!);
      const projectedTriangles = new Set(
        proof.applications.flatMap(({ binding }) => {
          if (binding.kind !== 'section.area-corner-cuts') return [];
          return binding.cuts.map((cut) =>
            factKey({
              kind: 'noncollinear',
              triangle: [binding.rectangle[cut.corner], cut.incoming, cut.outgoing],
            }),
          );
        }),
      );
      const inclination = new Set(
        proof.applications
          .filter((app) => app.rule === 'angle.linear-dihedral' || app.rule === 'angle.planes')
          .flatMap((app) => [app.id, ...ancestors.get(app.id)!]),
      );
      const introductions = (apps: readonly Application[]) => apps.flatMap((app) => app.introduces);
      function schema(apps: readonly Application[]): 'corners' | 'feet' | 'areas' | 'inclination' | null {
        const points = introductions(apps);
        if (points.length && points.length <= 3 && points.every((p) => corners.has(p)) && apps.every((app) => CORNER_RULES.has(app.rule))) {
          const owners = apps.filter((app) => app.introduces.length).map((app) => app.id);
          if (owners.every((id, i) => i === 0 || ancestors.get(id)!.has(owners[i - 1]))) return 'corners';
        }
        if (
          points.length &&
          points.length <= 2 &&
          points.every((p) => !corners.has(p) && snapshot.points[p].definition.kind === 'foot-line') &&
          apps.every((app) => FOOT_RULES.has(app.rule))
        ) {
          const definitions = points.map((p) => snapshot.points[p].definition).filter((d) => d.kind === 'foot-line');
          if (
            definitions.every((d) => corners.has(d.point)) &&
            faces.some((face) => definitions.every((d) => d.line.every((p) => face.includes(p))))
          )
            return 'feet';
        }
        if (
          !points.length &&
          apps.every((app) => {
            const b = app.binding;
            return (
              (b.kind === 'area.right-triangle' ||
                b.kind === 'area.base-altitude' ||
                b.kind === 'area.equilateral' ||
                b.kind === 'area.heron') &&
              projectedTriangles.has(factKey({ kind: 'noncollinear', triangle: b.triangle }))
            );
          })
        )
          return 'areas';
        if (
          points.length <= 1 &&
          points.every((p) => !corners.has(p) && snapshot.points[p].definition.kind === 'foot-line') &&
          apps.every((app) => INCLINATION_RULES.has(app.rule) && inclination.has(app.id))
        )
          return 'inclination';
        return null;
      }
      let groups = blocks.map((block) => [...block.applications]);
      const order = new Map(blocks.flatMap((block) => block.applications).map((app, i) => [app.id, i]));
      for (let i = 0; i < groups.length; i++) {
        const type = schema(groups[i]);
        if (!type) continue;
        for (let j = i + 1; j < groups.length; j++) {
          if (schema(groups[j]) !== type) continue;
          const merged = [...groups[i], ...groups[j]].sort((a, b) => order.get(a.id)! - order.get(b.id)!);
          if (schema(merged) !== type) continue;
          const next = groups.filter((_, k) => k !== j).map((g, k) => (k === i ? merged : g));
          if (!acyclic(next)) continue;
          groups = next;
          j--;
        }
      }
      return groups.map((group) => group.map((app) => app.id));
    },
    split(block: RenderBlock, proof: ReplayedProof) {
      const teaching = sectionTeachingModel(selected(proof), proof);
      if (teaching) return teachingPartitions(block, teaching);
      const snapshot = selected(proof),
        consumed = consumedSlots(proof);
      const apps = block.applications;
      const rows = apps.map((app) => sectionFormulaProfile(app, consumed));
      if (rows.some((n) => !Number.isSafeInteger(n) || n < 0 || n > 9)) throw new Error('Section fragment exceeds its row budget');
      const notes = apps.map((app) => sectionNoteEnvelope(app, snapshot, proof));
      // Minimise contiguous blocks without moving a dependency or stranding a zero-row explanation.
      const partitions: (string[][] | undefined)[] = Array(apps.length + 1);
      partitions[apps.length] = [];
      // At equal block count, balance H stages by their fixed physical-row envelopes.
      // This never changes mathematical cost or the original non-H policy.
      const balanced = sectionCapability(snapshot)?.family === 'homothetic-section';
      const load: number[] = Array(apps.length + 1).fill(Infinity);
      load[apps.length] = 0;
      for (let start = apps.length - 1; start >= 0; start--) {
        let rowCount = 0,
          noteCount = 0;
        for (let end = start; end < apps.length; end++) {
          rowCount += rows[end];
          noteCount += notes[end] + (notes[end] && noteCount ? 1 : 0);
          if (rowCount > 9 || noteCount > 340) break;
          if (!rowCount && rows.some(Boolean)) continue;
          const tail = partitions[end + 1];
          if (!tail) continue;
          const candidate = [apps.slice(start, end + 1).map((app) => app.id), ...tail];
          const score = rowCount * rowCount + load[end + 1];
          if (
            !partitions[start] ||
            candidate.length < partitions[start]!.length ||
            (candidate.length === partitions[start]!.length && (!balanced || score <= load[start]))
          ) {
            partitions[start] = candidate;
            load[start] = score;
          }
        }
      }
      if (!partitions[0]) throw new Error('Section fragments have no complete partition within nine rows and 340 note characters');
      return partitions[0];
    },
  });
}
