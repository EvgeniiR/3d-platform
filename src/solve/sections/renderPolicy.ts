import { sectionAreaIdentityFold } from '../templates/sectionAreas';
import { sectionSemanticNoteEnvelope } from '../templates/sectionSemantic';
import { genericSectionPartitions, genericSectionPriority } from './genericPresentation';
import { parallelogramTraceNoteProfile } from '../templates/parallelogramTrace';
import { regularHexagonNoteProfile } from '../templates/regularHexagon';
import { perpendicularOffsetLengthNoteProfile } from '../templates/perpendicularOffsetLength';
/** Finite semantic contractions; ranking and display use this same immutable snapshot-bound policy. */
import { RAD_ONE, radDiv, radEq, radFromInt, type Rad } from '../../math/rad';
import { radToPlain, radToTex } from '../../math/format';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { planeReference, planeTriple } from '../claim/planes';
import { sectionIncidenceNoteProfile, sectionPointLabelBound } from '../templates/sectionIncidence';
import { sectionRatiosNoteProfile } from '../templates/sectionRatios';
import { incidenceSeparationNoteProfile } from '../templates/incidenceSeparation';
import { projectionDivisionNoteProfile } from '../templates/projectionDivision';
import { positionNoteProfile } from '../templates/positions';
import { factKey, isImmutableData } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { Application, ProofSnapshot, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { sectionCapability } from '../rules/sectionSources';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { consumedSlots } from '../templates/math';
import { sectionFormulaProfile } from './templates';
import { sectionAreaRelationsNoteProfile } from '../templates/sectionAreaRelations';
import { areaCarrierNoteProfile } from '../templates/areaCarrier';
import { parallelPropertiesNoteProfile } from '../templates/parallelProperties';
import { sectionParallelogramAreaNoteProfile } from '../templates/sectionParallelogramArea';
import { generalDefinitionsNoteProfile } from '../templates/generalDefinitions';
import { cosineLengthNoteProfile } from '../templates/cosineLength';
import { solidMeasuresNoteProfile } from '../templates/solidMeasures';
import { midpointSectionTeachingModel } from './midpointSectionTeaching';
import { sectionTeachingModel, teachingGroups, teachingPartitions } from './teachingModel';

const CORNER_RULES = new Set<string>(
  [...SECTION_INCIDENCE_RULES, ...SECTION_RATIO_RULES].map((rule) => rule.id).filter((id) => id !== 'section.scale-length'),
);
for (const id of [
  'source.admit',
  'definition.box',
  'definition.regular-base',
  'recognition.regular-tetrahedron',
  'regular.hexagon-directions',
  'regular.hexagon-centre-directions',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'parallel.on-line',
  'parallel.midpoint-transfer',
  'section.parallelogram',
  'section.parallel-intercept',
  'definition.general-base',
  'definition.general-extrusion',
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
  profile?: SectionProofProfile,
): readonly (readonly string[])[] | null {
  if ((profile ? profile.capability() : sectionCapability(snapshot))?.family !== 'homothetic-section') return null;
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
  'inverse.box-edge': [129, 2],
  'definition.box': [114],
  'definition.prism': [105],
  'definition.regular-base': [0],
  'recognition.regular-tetrahedron': [100],
  'incidence.definition': [0],
  'incidence.affine': [0],
  'incidence.line-in-plane': [0],
  'incidence.point-on-contained-line': [0],
  'parallel.on-line': [67],
  'parallel.midpoint-transfer': [147],
  'parallel.perpendicular-transfer': [119],
  'perpendicular.parallel-normal': [160],
  'construction.midpoint': [43, 3],
  'construction.foot-line': [71, 4],
  'perpendicular.plane-direction': [75],
  'perpendicular.planes': [100],
  'perpendicular.plane-section': [163],
  'perpendicular.three': [160],
  'projection.foot-plane': [147],
  'metric.pythagoras': [57],
  'metric.pythagoras-leg': [111],
  'metric.right-triangle-altitude': [151],
  'metric.equal-segment': [110],
  'metric.right-triangle-offset-altitude': [245],
  'metric.pythagoras-converse': [207],
  'metric.isosceles-altitude': [165],
  'metric.foot-line-lengths': [226],
  'angle.cosine': [114],
  'angle.equilateral': [140],
  'angle.scaled-rays': [240],
  'metric.congruent-right-triangles': [210],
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
  'section.parallelogram-bimedian': [200],
  'section.equal-length': [108],
  'section.area-rectangle': [81],
  'section.area-perpendicular-diagonals': [152],
  'section.area-fan': [136],
  'section.area-corner-cuts': [167],
  'section.area-goal': [108],
  'section.polygon-partition': [190],
  'section.area-partition': [190],
  'section.area-trapezoid-strip': [230],
  'polygon.projection-convex': [220],
  'regular.transversal-direction': [180],
  'regular.transversal-division': [270],
  'regular.centre': [90],
  'regular.radius': [240],
  'section.pyramid-lateral-congruence': [180],
  'section.congruent-cevians': [240],
  'regular.side-altitude': [138],
  'pyramid.height-direction': [84],
  'pyramid.stated-height': [31],
  'square.centre': [111, 5],
  'square.midpoint-radius': [105],
};

function sharedNoteEnvelope(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof): number {
  const general =
    parallelPropertiesNoteProfile(app) ??
    perpendicularOffsetLengthNoteProfile(app) ??
    sectionParallelogramAreaNoteProfile(app) ??
    generalDefinitionsNoteProfile(app, snapshot) ??
    cosineLengthNoteProfile(app, snapshot);
  if (general !== null) return general;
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
    // A midpoint is told in one short sentence; any other share names its ratio.
    const midpoint = (t: Rad) => radEq(t, radDiv(radFromInt(1), radFromInt(2))!);
    return divisions.length
      ? divisions.reduce(
          (sum, c) =>
            sum +
            (midpoint(c.t)
              ? 41 + point(c.point) + point(c.a) + point(c.b)
              : 79 + point(c.point) + 2 * point(c.a) + point(c.b) + radToPlain(c.t).length + 1),
          0,
        )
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
  if (b.kind.startsWith('relation.'))
    return b.kind === 'relation.divided-chords-unequal' ? 190 : b.kind === 'relation.plane-nonorthogonal' ? 180 : 145;
  if (
    b.kind === 'section.kind-goal' &&
    b.value !== 'square' &&
    b.value !== 'equilateral-triangle' &&
    app.premises.some((ref) => proof.applications.find((a) => a.id === ref.app)?.outputs[ref.output].kind === 'shape')
  )
    return 45 + b.cycle.reduce((n, p) => n + point(p), 0);
  if (b.kind === 'section.kind-goal')
    return (
      (b.value === 'square' ? 24 : b.value === 'equilateral-triangle' ? 45 : b.value === 'isosceles-triangle' ? 170 : 220) +
      b.cycle.reduce((n, p) => n + point(p), 0)
    );
  if (b.kind === 'section.shape') return (b.property === 'isosceles-triangle' ? 96 : 190) + b.cycle.reduce((n, p) => n + point(p), 0);
  if (b.kind === 'projection.foot-line') return 150 + 11 * largest; // Includes the possible extension sentence.
  if (b.kind === 'construction.division') return 72 + 4 * largest + radToPlain(b.t).length;
  if (b.kind === 'metric.division-pair') return 160 + [b.a, b.b, b.first, b.second, b.a, b.b].reduce((sum, p) => sum + point(p), 0);
  if (b.kind === 'metric.affine-length' || b.kind === 'metric.division-length') {
    const parents = app.premises.map((ref) => proof.applications.find((a) => a.id === ref.app)?.outputs[ref.output]);
    const numbers = parents.filter((c) => c?.kind === 'division').map((c) => Math.max(radToPlain(c.t).length, radToTex(c.t).length));
    return (b.kind === 'metric.affine-length' ? 192 + 7 * largest : 140 + 2 * largest) + Math.max(0, ...numbers);
  }
  const envelope = SHARED_NOTES[b.kind];
  if (!envelope) throw new Error(`Section presentation has no note profile for ${app.rule}`);
  return envelope[0] + (envelope[1] ?? 0) * largest;
}

interface SectionProofProfile {
  readonly capability: () => ReturnType<typeof sectionCapability>;
  readonly rows: (app: Application) => number;
  readonly note: (app: Application) => number;
}

function splitSectionBlock(
  block: RenderBlock,
  proof: ReplayedProof,
  snapshot: ProofSnapshot,
  profile?: SectionProofProfile,
): readonly (readonly string[])[] {
  const consumed = profile ? undefined : consumedSlots(proof);
  const apps = block.applications;
  const rows = apps.map((app) => (profile ? profile.rows(app) : sectionFormulaProfile(app, consumed!, proof)));
  if (rows.some((n) => !Number.isSafeInteger(n) || n < 0 || n > 9)) throw new Error('Section fragment exceeds its row budget');
  const notes = apps.map((app) => (profile ? profile.note(app) : sectionNoteEnvelope(app, snapshot, proof)));
  // Minimise contiguous blocks without moving a dependency or stranding a zero-row explanation.
  const partitions: (string[][] | undefined)[] = Array(apps.length + 1);
  partitions[apps.length] = [];
  // At equal block count, balance H stages by their fixed physical-row envelopes.
  // This never changes mathematical cost or the original non-H policy.
  const balanced = (profile ? profile.capability() : sectionCapability(snapshot))?.family === 'homothetic-section';
  const load: number[] = Array(apps.length + 1).fill(Infinity);
  load[apps.length] = 0;
  for (let start = apps.length - 1; start >= 0; start--) {
    let rowCount = 0,
      noteCount = 0;
    const preceding = new Set<string>();
    for (let end = start; end < apps.length; end++) {
      const folded = sectionAreaIdentityFold(apps[end], proof, preceding),
        note = folded ? 0 : notes[end];
      rowCount += folded ? 0 : rows[end];
      noteCount += note + (note && noteCount ? 1 : 0);
      preceding.add(apps[end].id);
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
  if (!partitions[0])
    throw new Error(
      `Section fragments have no complete partition within nine rows and 340 note characters: ${apps.map((a, i) => `${a.rule}:${rows[i]}:${notes[i]}`).join(',')}`,
    );
  return partitions[0];
}

/** A triangular edge-point cut has an incidence argument, a side calculation and
 * a conclusion. Partition the complete checked DAG before heuristic inlining so
 * authored endpoint/face order cannot interleave unrelated parts of the lesson. */
function nativeEdgeTrianglePartitions(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  profile?: SectionProofProfile,
): readonly (readonly string[])[] | null {
  const cap = profile ? profile.capability() : sectionCapability(snapshot);
  if (cap?.family !== 'native-section' || cap.orbit !== 'box-edge-point-triangle') return null;
  const boundary = proof.applications.find((app) => app.rule === 'section.boundary');
  if (!boundary) return null;
  const boundaryChain = new Set([boundary.id, ...ancestry(proof).get(boundary.id)!]);
  const metricRules = new Set([
    'source.admit',
    'definition.box',
    'incidence.definition',
    'incidence.affine',
    'parallel.on-line',
    'parallel.perpendicular-transfer',
    'metric.division-length',
    'metric.pythagoras',
  ]);
  const conclusionRules = new Set([
    'section.shape',
    'section.kind-goal',
    'area.heron',
    'area.equilateral',
    'section.area-fan',
    'section.area-goal',
  ]);
  const groups: Application[][] = [[], [], []];
  for (const app of proof.applications) {
    if (boundaryChain.has(app.id)) groups[0].push(app);
    else if (metricRules.has(app.rule)) groups[1].push(app);
    else if (conclusionRules.has(app.rule)) groups[2].push(app);
    else return null;
  }
  const nonempty = groups.filter((group) => group.length);
  return acyclic(nonempty)
    ? nonempty.flatMap((applications, at) =>
        splitSectionBlock(
          {
            id: `native-edge-triangle-${at}`,
            applications,
            dependsOn: [],
            grouped: true,
          },
          proof,
          snapshot,
          profile,
        ),
      )
    : null;
}

/** A native label proof has four semantic phases; the kernel validates the full
 * partition before inlining and splits each phase at the ordinary row/note bounds. */
function nativeKindPartitions(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  profile?: SectionProofProfile,
): readonly (readonly string[])[] | null {
  const cap = profile ? profile.capability() : sectionCapability(snapshot);
  if (snapshot.section?.kind !== 'section-kind' || cap?.family !== 'native-section' || snapshot.figure?.kind !== 'box') return null;
  const boundary = proof.applications.find((app) => app.rule === 'section.boundary');
  if (!boundary) return null;
  const ancestors = ancestry(proof),
    boundaryApps = ancestors.get(boundary.id)!;
  const groups: Application[][] = [[], [], [], []];
  for (const app of proof.applications) {
    if (app.rule === 'definition.box' || app.rule === 'section.parallelogram') groups[0].push(app);
    else if (app.id === boundary.id || boundaryApps.has(app.id)) groups[1].push(app);
    else if (app.rule === 'source.admit' || app.rule === 'metric.pythagoras') groups[2].push(app);
    else if (
      ['section.shape', 'section.kind-goal', 'incidence.definition', 'incidence.line-in-plane', 'perpendicular.plane-direction'].includes(
        app.rule,
      )
    )
      groups[3].push(app);
    else return null;
  }
  if (!groups[0].some((app) => app.rule === 'section.parallelogram')) groups[2].unshift(...groups[0].splice(0));
  const nonempty = groups.filter((group) => group.length);
  return acyclic(nonempty)
    ? nonempty.flatMap((applications, i) =>
        splitSectionBlock(
          {
            id: `native-kind-${i}`,
            applications,
            dependsOn: [],
            grouped: true,
          },
          proof,
          snapshot,
          profile,
        ),
      )
    : null;
}

/** All decisions use exact rule/binding structure and label-size bounds, independent of locale. */
export function sectionNoteEnvelope(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof): number {
  if (app.binding.kind === 'section.area-goal' || (app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1)) return 0;
  return (
    areaCarrierNoteProfile(app) ??
    sectionSemanticNoteEnvelope(app, proof) ??
    regularHexagonNoteProfile(app) ??
    parallelogramTraceNoteProfile(app) ??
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
  if (!snapshots.length || snapshots.some((s) => !s.section)) throw new Error('Section render policy needs admitted section snapshots');
  const byId = new Map(snapshots.map((s) => [s.id, s]));
  const selected = (proof: ReplayedProof) => {
    const snapshot = byId.get(proof.snapshot);
    if (!snapshot) throw new Error('Section render proof is outside its admitted plans');
    return snapshot;
  };
  // Only semantic models and structural envelopes are retained. Names and localized
  // strings are produced later by templates, independently of this policy's lifetime.
  const lazy = <T>(read: () => T): (() => T) => {
    let ready = false;
    let value: T;
    return () => {
      if (!ready) {
        value = read();
        ready = true;
      }
      return value;
    };
  };
  const describe = (proof: ReplayedProof, snapshot: ProofSnapshot) => {
    const consumed = lazy(() => consumedSlots(proof));
    const rowCounts = new Map<Application, number>(),
      noteBounds = new Map<Application, number>();
    const memoNumber = (values: Map<Application, number>, app: Application, read: () => number) => {
      const known = values.get(app);
      if (known !== undefined) return known;
      const value = read();
      values.set(app, value);
      return value;
    };
    const profile: SectionProofProfile = {
      capability: lazy(() => sectionCapability(snapshot)),
      rows: (app) => memoNumber(rowCounts, app, () => sectionFormulaProfile(app, consumed(), proof)),
      note: (app) => memoNumber(noteBounds, app, () => sectionNoteEnvelope(app, snapshot, proof)),
    };
    return {
      profile,
      midpoint: lazy(() => midpointSectionTeachingModel(snapshot, proof)),
      teaching: lazy(() => sectionTeachingModel(snapshot, proof)),
      nativeEdge: lazy(() => nativeEdgeTrianglePartitions(snapshot, proof, profile)),
      nativeKind: lazy(() => nativeKindPartitions(snapshot, proof, profile)),
    };
  };
  const descriptions = new WeakMap<ReplayedProof, ReturnType<typeof describe>>();
  const description = (proof: ReplayedProof) => {
    const snapshot = selected(proof);
    if (!isImmutableData(proof) || !isImmutableData(snapshot)) return describe(proof, snapshot);
    const known = descriptions.get(proof);
    if (known) return known;
    const value = describe(proof, snapshot);
    descriptions.set(proof, value);
    return value;
  };
  return Object.freeze({
    id: `section-semantic-groups-v1:${[...byId.keys()].sort().join('|')}`,
    priority(applications: readonly Application[], proof: ReplayedProof) {
      const analysis = description(proof);
      if (analysis.midpoint() || analysis.teaching() || analysis.nativeEdge() || analysis.nativeKind()) return 0;
      return genericSectionPriority(applications, proof);
    },
    partition(proof: ReplayedProof) {
      const snapshot = selected(proof),
        analysis = description(proof);
      return (
        analysis.midpoint()?.stages.map((stage) => stage.applications) ??
        (snapshot.section?.kind === 'section-kind' ? analysis.teaching()?.stages.map((stage) => stage.applications) : null) ??
        analysis.nativeEdge() ??
        analysis.nativeKind() ??
        analysis.teaching()?.stages.map((stage) => stage.applications) ??
        genericSectionPartitions(snapshot, proof, analysis.profile.rows, analysis.profile.note)
      );
    },
    group(blocks: readonly RenderBlock[], proof: ReplayedProof) {
      const analysis = description(proof),
        teaching = analysis.midpoint() ?? analysis.teaching();
      if (teaching) return teachingGroups(blocks, teaching);
      const homothetic = homotheticGroups(selected(proof), proof, blocks, analysis.profile);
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
      const analysis = description(proof),
        teaching = analysis.midpoint() ?? analysis.teaching();
      if (teaching) return teachingPartitions(block, teaching);
      return splitSectionBlock(block, proof, selected(proof), analysis.profile);
    },
  });
}
