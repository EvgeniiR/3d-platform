/** Finite declarations for native selected parents and their single authored cuts. */
import { planSelectedShapes } from './selectedShapeStrategies';
import { planFaceCentreVolume } from './faceCentreStrategies';
import { createFigureSnapshot } from '../rules/figureSources';
import { proofContext } from '../claim/policy';
import { planSolid } from '../solids/strategies';
import { immutable } from '../claim/identity';
import type { PartRole, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand, RuleDemand } from '../planning/demandTypes';
import { lengthDemand, orthogonalDemand } from '../planning/metricDemands';
import { pyramidPartVertices } from '../rules/pyramidParts';
import { volumePartVertices } from '../rules/volumeParts';
import { partConfiguration } from './authority';
import { samePartBody, type PartQuestion, type PartRecipe } from './types';

export function planPartVolume(snapshot: ProofSnapshot, question: PartQuestion): readonly PartRecipe[] {
  if (
    snapshot.figure?.kind === 'regular-pyramid' &&
    snapshot.admission &&
    Object.values(snapshot.points).some((p) => p.origin === 'auxiliary')
  ) {
    const base = createFigureSnapshot(snapshot.admission.scene, snapshot.admission.selected, snapshot.planes, {});
    return base ? planPartVolume(base, question) : [];
  }
  const configuration = partConfiguration(snapshot, question);
  if (!configuration) return [];
  if (configuration.family === 'selected-shape') return planSelectedShapes(snapshot, configuration, question);
  if (question.kind === 'solid-surface-area' || question.kind === 'polyhedron-kind') return [];
  if (question.kind === 'solid-volume' && snapshot.figure?.kind !== 'box' && snapshot.figure?.kind !== 'regular-pyramid') return [];
  if (configuration.family === 'face-centres') return planFaceCentreVolume(snapshot, configuration);
  if (configuration.family === 'pyramid') return planPyramidParts(snapshot, question, configuration);
  const { tetra, cut, roles } = configuration,
    demands: RuleDemand[] = [];
  const add = (binding: RuleDemand['binding'], facts: readonly ClaimDemand[] = []) => demands.push({ binding, facts });
  const ratio = (numerator: readonly string[], denominator: readonly string[]): ClaimDemand => ({
    kind: 'volume-ratio',
    numerator,
    denominator,
  });
  let argument: PartRecipe['argument'] = 'selected-tetrahedron';
  if (question.kind === 'solid-volume-ratio' && samePartBody(question.numerator, question.denominator)) {
    argument = 'identity';
    add({ kind: 'volume.ratio-identity', vertices: question.numerator.vertices });
  } else {
    if (question.kind === 'solid-volume') {
      add({ kind: 'definition.box', source: 'figure' });
      const ends = tetra.slice(1).sort() as unknown as Triple;
      for (const end of ends) {
        const source = Object.entries(snapshot.sources).find(
          ([, source]) =>
            source.claim.kind === 'length-sq' && source.claim.segment.includes(tetra[0]) && source.claim.segment.includes(end),
        );
        if (!source) return [];
        add({ kind: 'source.admit', source: source[0] });
      }
      add({ kind: 'volume.trirectangular', vertex: tetra[0], ends }, [
        ...ends.map((end) => lengthDemand(tetra[0], end)),
        orthogonalDemand([tetra[0], ends[0]], [tetra[0], ends[1]]),
        orthogonalDemand([tetra[0], ends[0]], [tetra[0], ends[2]]),
        orthogonalDemand([tetra[0], ends[1]], [tetra[0], ends[2]]),
      ]);
    }
    if (question.kind === 'solid-volume' && roles[question.body.id] === 'whole') {
      add({ kind: 'volume.selected-tetrahedron', tetra }, [{ kind: 'tetra-volume-sq', tetra }]);
    } else {
      if (!cut) return [];
      argument = 'three-edge-partition';
      const divisions: ClaimDemand[] = [];
      for (const point of cut) {
        const source = Object.entries(snapshot.sources).find(
          ([, source]) => source.claim.kind === 'division' && source.claim.point === point,
        );
        if (!source || source[1].claim.kind !== 'division') return [];
        add({ kind: 'source.admit', source: source[0] });
        divisions.push(source[1].claim);
      }
      add({ kind: 'volume.tetrahedron-cut', tetra, cut }, divisions);
      const vertices = volumePartVertices(tetra, cut);
      const numerator: PartRole = roles[question.kind === 'solid-volume' ? question.body.id : question.numerator.id];
      const denominator: PartRole = question.kind === 'solid-volume' ? 'whole' : roles[question.denominator.id];
      if (!(numerator === 'small' && denominator === 'whole'))
        add({ kind: 'volume.partition-ratio', tetra, cut, numerator, denominator }, [
          { kind: 'tetrahedron-partition', tetra, cut },
          ratio(vertices.small, vertices.whole),
        ]);
      if (question.kind === 'solid-volume')
        add({ kind: 'volume.part-scale', target: question.body.vertices, whole: tetra }, [
          ratio(question.body.vertices, tetra),
          { kind: 'tetra-volume-sq', tetra },
        ]);
    }
  }
  if (demands.length > 48) throw Error('Part recipe exceeds the finite demand allowance');
  return immutable([
    {
      id: `parts:${argument}`,
      argument,
      auxiliaries: {},
      planes: {},
      witnesses: [],
      ruleIds: [...new Set(demands.map((d) => d.binding.kind))],
      demands,
    },
  ]);
}

function planPyramidParts(
  snapshot: ProofSnapshot,
  question: Exclude<PartQuestion, { kind: 'solid-surface-area' | 'polyhedron-kind' }>,
  config: Extract<import('./types').PartConfiguration, { family: 'pyramid' }>,
): readonly PartRecipe[] {
  const { apex, base, cut, roles } = config,
    demands: RuleDemand[] = [];
  const parent =
    question.kind === 'solid-volume'
      ? planSolid({
          base: snapshot,
          question: { kind: 'solid-volume', target: 'figure', vertices: config.whole.vertices },
          context: proofContext({ chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false }),
        })[0]
      : undefined;
  const add = (binding: RuleDemand['binding'], facts: readonly ClaimDemand[] = []) => demands.push({ binding, facts });
  if (question.kind === 'solid-volume-ratio' && samePartBody(question.numerator, question.denominator))
    add({ kind: 'volume.ratio-identity', vertices: question.numerator.vertices });
  else {
    if (question.kind === 'solid-volume') {
      if (!parent) return [];
      demands.push(...parent.demands);
      add({ kind: 'volume.pyramid-whole', apex, base }, [{ kind: 'solid-volume-sq', vertices: config.whole.vertices }]);
    }
    if (!(question.kind === 'solid-volume' && roles[question.body.id] === 'whole')) {
      if (!cut) return [];
      const divisions: ClaimDemand[] = [];
      for (const point of cut) {
        const source = Object.entries(snapshot.sources).find(([, s]) => s.claim.kind === 'division' && s.claim.point === point);
        if (!source) return [];
        add({ kind: 'source.admit', source: source[0] });
        divisions.push(source[1].claim);
      }
      add({ kind: 'volume.pyramid-cut', apex, base, cut }, divisions);
      const vertices = pyramidPartVertices(apex, base, cut),
        numerator = roles[question.kind === 'solid-volume' ? question.body.id : question.numerator.id],
        denominator = question.kind === 'solid-volume' ? 'whole' : roles[question.denominator.id];
      if (!(numerator === 'small' && denominator === 'whole'))
        add({ kind: 'volume.pyramid-partition-ratio', apex, base, cut, numerator, denominator }, [
          { kind: 'pyramid-partition', apex, base, cut },
          { kind: 'volume-ratio', numerator: vertices.small, denominator: vertices.whole },
        ]);
      if (question.kind === 'solid-volume')
        add({ kind: 'volume.part-scale', target: question.body.vertices, whole: vertices.whole }, [
          { kind: 'volume-ratio', numerator: question.body.vertices, denominator: vertices.whole },
          { kind: 'polyhedron-volume-sq', vertices: vertices.whole },
        ]);
    }
  }
  return immutable([
    {
      id: 'parts:pyramid-homothety',
      argument: 'pyramid-homothety',
      auxiliaries: parent?.auxiliaries ?? {},
      planes: parent?.planes ?? {},
      witnesses: [],
      ruleIds: [...new Set(demands.map((d) => d.binding.kind))],
      demands,
    },
  ]);
}
