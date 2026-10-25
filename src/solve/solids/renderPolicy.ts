import { teachingGroups } from '../claim/teachingGroups';
import { techniquePartition } from '../planning/techniques/presentation';
import { FACE_CENTRE_NOTES, faceCentreProfile } from '../templates/faceCentreBodies';
import { generalDefinitionsProfile, generalDefinitionsNoteProfile } from '../templates/generalDefinitions';
import { cosineLengthNoteProfile } from '../templates/cosineLength';
/** Finite native rectangle/centre and perpendicular-height/volume narrative schemas. */
import { tr } from '../../i18n/messages';
import { factKey } from '../claim/identity';
import type { Application, ProofSnapshot, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { consumedSlots } from '../templates/math';
import { distanceFormulaProfile } from '../templates/distanceMath';
import { angleMetricProfile } from '../templates/angleMetric';
import { sectionMetricDirectionProfile } from '../templates/sectionMetricDirections';
import { sectionShapesProfile } from '../templates/sectionShapes';
import { sectionAreaProfile } from '../templates/sectionAreas';
import { sectionPointLabelBound, sectionIncidenceProfile } from '../templates/sectionIncidence';
import { sectionRatiosProfile } from '../templates/sectionRatios';
import { selectedBodyNoteProfile, selectedBodyProfile } from '../templates/selectedBodies';
import { solidFormulaProfile } from '../templates/solids';
import { solidMeasuresNoteProfile, solidMeasuresProfile } from '../templates/solidMeasures';
import { nativeSolidPropertiesNoteProfile, nativeSolidPropertiesProfile } from '../templates/nativeSolidProperties';
import { pyramidAltitudeNoteProfile, pyramidAltitudeProfile } from '../templates/pyramidAltitude';
import { sectionNoteEnvelope } from '../sections/renderPolicy';
import {
  nativeApothemFragmentProfile,
  nativeBoxFragmentProfile,
  nativeHexagonFragmentProfile,
  nativeOctahedronFragmentProfile,
  nativeOctagonFragmentProfile,
  nativeSolidGroups,
  nativeTetrahedronFragmentProfile,
} from './nativePresentation';
import { triangularPyramidGroups, triangularPyramidProfile } from './triangularPyramidTeaching';

export const HEXAGON_RADIUS_NOTE =
  'Радиусы к соседним вершинам правильного шестиугольника равны и образуют угол 60°. Центральный треугольник равносторонний, поэтому оба радиуса равны стороне.';
const noteBound = (source: string) => Math.max(...(['ru', 'en'] as const).map((locale) => tr(source, [], locale).length));
const HEXAGON_SINGLE_NOTE =
  'Радиусы к соседним вершинам делят правильный шестиугольник на шесть равносторонних треугольников. Радиус равен стороне.';

/** Two radius applications are one theorem paragraph only through their actual common triangle consumer. */
export function solidHexagonRadiusPairs(
  apps: readonly Application[],
  proof: ReplayedProof,
): readonly (readonly [Application, Application])[] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const result: [Application, Application][] = [];
  for (const triangle of proof.applications) {
    if (triangle.binding.kind !== 'area.equilateral') continue;
    const radii = triangle.premises.flatMap((ref) => {
      const app = archive.get(ref.app),
        claim = app?.outputs[ref.output];
      return app &&
        apps.includes(app) &&
        app.binding.kind === 'regular.radius' &&
        app.binding.cycle.length === 6 &&
        !app.binding.sideMidpoint &&
        claim?.kind === 'length-sq' &&
        factKey(claim) === ref.fact &&
        claim.segment.includes(app.binding.centre) &&
        claim.segment.includes(app.binding.vertex)
        ? [app]
        : [];
    });
    if (radii.length !== 2 || radii[0] === radii[1]) continue;
    const [a, b] = radii.map((app) => app.binding);
    if (
      a.kind !== 'regular.radius' ||
      b.kind !== 'regular.radius' ||
      a.centre !== b.centre ||
      a.vertex === b.vertex ||
      factKey({ kind: 'regular-polygon', cycle: a.cycle }) !== factKey({ kind: 'regular-polygon', cycle: b.cycle })
    )
      continue;
    const inputs = radii.map((app) =>
      app.premises.filter((ref) => {
        const claim = archive.get(ref.app)?.outputs[ref.output];
        return claim?.kind === 'length-sq' || claim?.kind === 'polygon-centre';
      }),
    );
    if (
      inputs[0].length !== 2 ||
      inputs[1].length !== 2 ||
      !inputs[0].every((ref) => inputs[1].some((other) => ref.app === other.app && ref.output === other.output && ref.fact === other.fact))
    )
      continue;
    const pair = radii.sort((a, b) => apps.indexOf(a) - apps.indexOf(b)) as [Application, Application];
    if (!result.some((prior) => prior.some((app) => pair.includes(app)))) result.push(pair);
  }
  return result;
}
/** Repeated midpoint equality is already printed by the exact consumed construction in this block. */
export function solidCentreUsesPrintedMidpoint(app: Application, apps: readonly Application[], proof: ReplayedProof): boolean {
  if (app.binding.kind !== 'regular.centre' || !proof.applications.some((member) => solidMeasuresProfile(member, new Map()) !== null))
    return false;
  const b = app.binding;
  return app.premises.some((ref) => {
    const parent = proof.applications.find((member) => member.id === ref.app),
      claim = parent?.outputs[ref.output];
    return (
      parent?.binding.kind === 'construction.midpoint' &&
      apps.indexOf(parent) >= 0 &&
      apps.indexOf(parent) < apps.indexOf(app) &&
      claim?.kind === 'division' &&
      claim.point === b.centre &&
      factKey(claim) === ref.fact
    );
  });
}
/** Exact two closed property branches: no metrics, arbitrary shape or numerical-equality grouping. */
function nativeShapeProfile(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof) {
  const b = app.binding;
  if (
    b.kind !== 'section.shape' ||
    b.cycle.length !== 4 ||
    !proof.applications.some((member) => solidMeasuresProfile(member, new Map()) !== null)
  )
    return null;
  const inputs = app.premises.map((ref) => proof.applications.find((parent) => parent.id === ref.app)?.outputs[ref.output]);
  let rows: number, reason: string, label: string;
  if (
    b.property === 'parallelogram' &&
    inputs.length === 3 &&
    inputs.filter((c) => c?.kind === 'parallel-directions').length === 2 &&
    inputs.some((c) => c?.kind === 'convex-polygon')
  ) {
    rows = 2;
    reason = 'Обе пары противоположных сторон выпуклого четырёхугольника параллельны.';
    label = 'параллелограмм';
  } else if (
    b.property === 'rectangle' &&
    inputs.length === 3 &&
    inputs.some((c) => c?.kind === 'convex-polygon') &&
    inputs.some((c) => c?.kind === 'shape' && c.property === 'parallelogram') &&
    inputs.some((c) => c?.kind === 'orthogonal-directions')
  ) {
    rows = 1;
    reason = 'В параллелограмме достаточно одного прямого угла, чтобы все углы были прямыми.';
    label = 'прямоугольник';
  } else return null;
  const polygon = 'x'.repeat(b.cycle.reduce((sum, id) => sum + sectionPointLabelBound(snapshot, id), 0));
  const notes = Math.max(
    ...(['ru', 'en'] as const).map(
      (locale) => `${tr(reason, [], locale)} ${tr('{{0}} — {{1}}.', [polygon, tr(label, [], locale)], locale)}`.length,
    ),
  );
  return { rows, notes };
}

const NOTES: Readonly<Record<string, number>> = {
  'source.admit': 47,
  'definition.box': 114,
  'definition.regular-base': 0,
  'incidence.definition': 0,
  'incidence.affine': 0,
  'construction.midpoint': 43,
  'regular.centre': 90,
  'pyramid.height-direction': 84,
  'pyramid.stated-height': 31,
  'pyramid.stated-apothem': 31,
  'section.parallelogram': 161,
  'section.native-face': 80,
  'section.shape': 190,
  'section.area-rectangle': 81,
  'solid.prism-volume': 130,
  'solid.pyramid-volume': 140,
};
const volumeStage = (app: Application) => app.rule.startsWith('solid.') || app.rule.startsWith('pyramid.');
function extendedNoteProfile(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof, apps: readonly Application[]): number {
  const leaf =
    pyramidAltitudeNoteProfile(app, snapshot) ??
    generalDefinitionsNoteProfile(app, snapshot) ??
    cosineLengthNoteProfile(app, snapshot) ??
    nativeSolidPropertiesNoteProfile(app) ??
    solidMeasuresNoteProfile(app, snapshot, proof, apps);
  if (leaf !== null) return leaf;
  if (app.rule in FACE_CENTRE_NOTES) return noteBound(FACE_CENTRE_NOTES[app.rule as keyof typeof FACE_CENTRE_NOTES]);
  const b = app.binding,
    point = (id: string) => sectionPointLabelBound(snapshot, id);
  if (b.kind === 'definition.octahedron')
    return (
      175 + app.outputs.filter((c) => c.kind === 'square').reduce((sum, c) => sum + c.cycle.reduce((n, id) => n + point(id), 0) + 2, 0)
    );
  if (b.kind === 'regular.central-angle') return 135;
  if (b.kind === 'regular.chord') return 145;
  if (b.kind === 'volume.trirectangular') return 163;
  if (b.kind === 'volume.base-height') return 145 + [...b.base, b.apex, b.foot].reduce((sum, id) => sum + point(id), 0);
  return sectionNoteEnvelope(app, snapshot, proof);
}
export function solidBlockProfile(apps: readonly Application[], snapshot: ProofSnapshot, proof: ReplayedProof) {
  const consumed = consumedSlots(proof),
    pairs = solidHexagonRadiusPairs(apps, proof);
  let rows = 0,
    notes = 0,
    sourceNote = false;
  for (const app of apps) {
    const sourceRows = app.outputs.filter(
      (c, at) =>
        (c.kind === 'division' ||
          c.kind === 'parallelogram-centre' ||
          c.kind === 'length-sq' ||
          c.kind === 'square' ||
          c.kind === 'orthogonal-directions' ||
          c.kind === 'angle') &&
        consumed.get(app.id)?.has(at),
    ).length;
    const shape = nativeShapeProfile(app, snapshot, proof),
      pair = pairs.find((pair) => pair.includes(app)),
      native: { rows?: number; notes?: number } | null =
        nativeBoxFragmentProfile(app, snapshot, proof, apps) ??
        nativeHexagonFragmentProfile(app, snapshot, proof) ??
        nativeOctahedronFragmentProfile(app, snapshot, proof, apps) ??
        nativeOctagonFragmentProfile(app, snapshot, proof, apps) ??
        triangularPyramidProfile(app, snapshot, proof, apps) ??
        nativeTetrahedronFragmentProfile(app, snapshot, proof) ??
        nativeApothemFragmentProfile(app, snapshot, proof, apps);
    rows +=
      native?.rows ??
      (app.rule === 'source.admit'
        ? sourceRows
        : solidCentreUsesPrintedMidpoint(app, apps, proof)
          ? 0
          : pair
            ? pair[0] === app
              ? 0
              : 1
            : (shape?.rows ??
              pyramidAltitudeProfile(app, snapshot) ??
              generalDefinitionsProfile(app, consumed) ??
              (app.binding.kind === 'length.cosine' ? 6 : null) ??
              nativeSolidPropertiesProfile(app, consumed) ??
              solidMeasuresProfile(app, consumed, proof, apps) ??
              solidFormulaProfile(app, consumed) ??
              selectedBodyProfile(app) ??
              sectionIncidenceProfile(app, consumed) ??
              faceCentreProfile(app) ??
              sectionAreaProfile(app, consumed) ??
              sectionShapesProfile(app, consumed) ??
              sectionRatiosProfile(app, consumed) ??
              distanceFormulaProfile(app, consumed) ??
              (app.binding.kind === 'perpendicular.parallel-normal' ? sectionMetricDirectionProfile(app) : null) ??
              angleMetricProfile(app, consumed)));
    let size =
      native?.notes ?? shape?.notes ?? selectedBodyNoteProfile(app) ?? NOTES[app.rule] ?? extendedNoteProfile(app, snapshot, proof, apps);
    if (native?.notes === undefined && app.binding.kind === 'regular.radius' && app.binding.cycle.length === 6 && !app.binding.sideMidpoint)
      size = pair ? (pair[0] === app ? 0 : noteBound(HEXAGON_RADIUS_NOTE)) : noteBound(HEXAGON_SINGLE_NOTE);
    if (app.rule === 'source.admit') {
      size = sourceRows && !sourceNote ? size : 0;
      sourceNote ||= sourceRows > 0;
    }
    if (app.binding.kind === 'construction.midpoint')
      size += [app.binding.a, app.binding.b, app.binding.point].reduce((n, id) => n + sectionPointLabelBound(snapshot, id), 0);
    if (!shape && app.binding.kind === 'section.shape')
      size += app.binding.cycle.reduce((n, id) => n + sectionPointLabelBound(snapshot, id), 0);
    notes += size + (size && notes ? 1 : 0);
  }
  return { rows, notes };
}

/** Keep each measured native face family, each proved pole height, and the final total distinct.
 * Complete original blocks are assigned once; shared givens stay with their first mathematical use.
 */
function nativeArgumentGroups(blocks: readonly RenderBlock[], proof: ReplayedProof): readonly (readonly string[])[] | null {
  const root = proof.applications.find((app) => app.id === proof.root.app),
    goal = root?.outputs[proof.root.output];
  if (!root || (goal?.kind !== 'solid-volume-sq' && goal?.kind !== 'solid-surface-area')) return null;
  if (proof.applications.flatMap((app) => app.introduces).length > 3) return null;
  const byApp = new Map(blocks.flatMap((block, at) => block.applications.map((app) => [app.id, at] as const))),
    applications = new Map(proof.applications.map((app) => [app.id, app])),
    transfers = proof.applications.filter((app) => app.rule === 'area.native-congruent-faces'),
    represented = new Set(transfers.flatMap((app) => app.premises.slice(0, 1).map((ref) => ref.app))),
    areaRoots = proof.applications.filter(
      (app) => app.outputs.some((claim) => claim.kind === 'polygon-area-sq') && !represented.has(app.id),
    ),
    heights = proof.applications.filter((app) => app.rule === 'perpendicular.two-directions'),
    // A complete surface total may share the final representative's actual transfer chain.
    // A single native base/height leaf may share its one measured base. Other families stay separate.
    foldedAreas =
      goal.kind === 'solid-surface-area' && areaRoots.at(-1)?.binding.kind === 'area.native-congruent-faces'
        ? areaRoots.slice(0, -1)
        : goal.kind === 'solid-volume-sq' &&
            areaRoots.length === 1 &&
            heights.length === 0 &&
            (root.binding.kind === 'solid.prism-volume' ||
              root.binding.kind === 'solid.pyramid-volume' ||
              root.binding.kind === 'solid.tetrahedron-volume')
          ? []
          : areaRoots,
    anchors = [...new Set([...foldedAreas, ...heights, root])],
    assigned = new Map<number, number>(),
    groups: number[][] = [];
  // Independent face families are finite native orbits; no arbitrary whole-proof contraction.
  if (transfers.length > 3 || areaRoots.length > 4 || heights.length > 2) return null;
  for (const anchor of anchors) {
    const selected = new Set<number>();
    const visit = (id: string) => {
      const index = byApp.get(id)!;
      if (assigned.has(index) || selected.has(index)) return;
      selected.add(index);
      for (const app of blocks[index].applications) for (const ref of app.premises) visit(ref.app);
    };
    visit(anchor.id);
    if (!selected.size) continue;
    const indices = [...selected].sort((a, b) => a - b);
    indices.forEach((index) => assigned.set(index, groups.length));
    groups.push(indices);
  }
  if (assigned.size !== blocks.length) return null;
  // A regular prism's base and lateral family can share a given/radius producer in an
  // indivisible original block. Join only the two envelopes split across an actual
  // central-triangle radius pair, so that theorem can be narrated once before the fan.
  if (goal.kind === 'solid-surface-area' && transfers.length <= 2) {
    for (const pair of solidHexagonRadiusPairs(
      blocks.flatMap((block) => block.applications),
      proof,
    )) {
      const owners = pair.map((app) => groups.findIndex((group) => group.includes(byApp.get(app.id)!)));
      if (owners[0] < 0 || owners[1] < 0 || owners[0] === owners[1]) continue;
      const union = [...new Set(owners.flatMap((owner) => groups[owner]))].sort((a, b) => a - b);
      if (union.flatMap((index) => blocks[index].applications).reduce((sum, app) => sum + app.introduces.length, 0) > 1) continue;
      groups[owners[0]] = union;
      groups[owners[1]] = [];
    }
  }
  // Ordinary (non-section) grouping admits one introduction per group before splitting.
  const result = groups.flatMap((indices) => {
      const parts: string[][] = [];
      let current: string[] = [],
        introductions = 0;
      for (const index of indices) {
        const count = blocks[index].applications.reduce((sum, app) => sum + app.introduces.length, 0);
        if (current.length && introductions + count > 1) {
          parts.push(current);
          current = [];
          introductions = 0;
        }
        current.push(...blocks[index].applications.map((app) => app.id));
        introductions += count;
      }
      if (current.length) parts.push(current);
      return parts;
    }),
    owners = new Map(result.flatMap((group, at) => group.map((id) => [id, at] as const))),
    parents = result.map(
      (group, at) =>
        new Set(group.flatMap((id) => applications.get(id)!.premises.map((ref) => owners.get(ref.app)!)).filter((parent) => parent !== at)),
    ),
    done = new Set<number>();
  while (done.size < result.length) {
    const ready = parents.findIndex((deps, at) => !done.has(at) && [...deps].every((dep) => done.has(dep)));
    if (ready < 0) return null;
    done.add(ready);
  }
  return result;
}
export function createSolidRenderPolicy(snapshots: readonly ProofSnapshot[]): RenderPolicy {
  const selected = (proof: ReplayedProof) => {
    const snapshot = snapshots.find((s) => s.id === proof.snapshot);
    if (!snapshot) throw Error('Solid policy snapshot mismatch');
    return snapshot;
  };
  return Object.freeze<RenderPolicy>({
    id: 'native-solid-base-height-v1',
    partition(proof) {
      const snapshot = selected(proof);
      const technique = techniquePartition(proof, { rows: (apps) => solidBlockProfile(apps, snapshot, proof).rows });
      if (technique) return technique;
      const groups = triangularPyramidGroups(snapshot, proof) ?? nativeSolidGroups(snapshot, proof),
        archive = new Map(proof.applications.map((app) => [app.id, app]));
      if (proof.applications.some((app) => app.rule === 'volume.bipyramid-sum')) {
        const owner = teachingGroups(proof),
          result: string[][] = [];
        for (const kind of [
          'structure.box-centre-frame',
          'section.area-perpendicular-diagonals',
          'volume.bipyramid-partition',
          'solid.pyramid-volume',
          'volume.bipyramid-sum',
        ])
          for (const app of proof.applications.filter((a) => a.rule === kind)) {
            const group = owner.stage([app]);
            if (group.length) result.push(group);
          }
        if (owner.remaining().length) throw Error('Incomplete bipyramid teaching motifs');
        return result;
      }
      if (!groups) return null;
      // Direct triangular-pyramid paragraphs own their boundaries only while complete fragments fit.
      // Alternative checked producers retain the ordinary bounded partition instead.
      return groups.every((group) => {
        const profile = solidBlockProfile(
          group.map((id) => archive.get(id)!),
          snapshot,
          proof,
        );
        return profile.rows <= 9 && profile.notes <= 340;
      })
        ? groups
        : null;
    },
    group(blocks, proof) {
      const apps = blocks.flatMap((b) => b.applications);
      // Only this finite base-height schema can contract; unrelated complete proofs retain their blocks.
      if (
        apps.every((app) => app.rule in NOTES) &&
        ['section.area-rectangle', 'regular.centre', 'solid.prism-volume', 'solid.pyramid-volume'].every(
          (rule) => apps.filter((app) => app.rule === rule).length <= 1,
        ) &&
        apps.filter((app) => app.rule.startsWith('solid.')).length <= 1
      )
        return [apps.map((app) => app.id)];
      return nativeArgumentGroups(blocks, proof) ?? blocks.map((block) => block.applications.map((app) => app.id));
    },
    split(block, proof) {
      const snapshot = selected(proof),
        groups: string[][] = [];
      // The centre is a base construction. Height readers and the whole-volume leaf follow it.
      const originalSpine = proof.applications.every((app) => app.rule in NOTES),
        stages = originalSpine
          ? [false, true].map((stage) => block.applications.filter((app) => volumeStage(app) === stage))
          : [block.applications];
      for (const apps of stages) {
        const partitions: (string[][] | undefined)[] = Array(apps.length + 1),
          pairScores: number[] = Array(apps.length + 1).fill(0);
        partitions[apps.length] = [];
        for (let start = apps.length - 1; start >= 0; start--)
          for (let end = start + 1; end <= apps.length; end++) {
            const profile = solidBlockProfile(apps.slice(start, end), snapshot, proof);
            // A later paired radius or identity can replace an earlier standalone fragment.
            if (profile.rows > 9 || profile.notes > 340) continue;
            if (!profile.rows && apps.some((app) => solidBlockProfile([app], snapshot, proof).rows)) continue;
            const tail = partitions[end];
            if (!tail) continue;
            const candidate = [apps.slice(start, end).map((app) => app.id), ...tail];
            const score = solidHexagonRadiusPairs(apps.slice(start, end), proof).length + pairScores[end];
            if (
              !partitions[start] ||
              candidate.length < partitions[start]!.length ||
              (candidate.length === partitions[start]!.length && score >= pairScores[start])
            ) {
              partitions[start] = candidate;
              pairScores[start] = score;
            }
          }
        if (!partitions[0]) throw Error('Solid fragments have no complete bounded partition');
        groups.push(...partitions[0]);
      }
      return groups;
    },
  });
}
