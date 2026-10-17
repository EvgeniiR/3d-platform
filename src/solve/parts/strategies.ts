/** Finite declarations for the selected native tetrahedron and its single authored cut. */
import { immutable } from '../claim/identity';
import type { PartRole, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand, RuleDemand } from '../planning/demandTypes';
import { lengthDemand, orthogonalDemand } from '../planning/metricDemands';
import { volumePartVertices } from '../rules/volumeParts';
import { partConfiguration } from './authority';
import type { PartQuestion, PartRecipe } from './types';

export function planPartVolume(snapshot: ProofSnapshot, question: PartQuestion): readonly PartRecipe[] {
  const configuration = partConfiguration(snapshot, question);
  if (!configuration) return [];
  const { tetra, cut, roles } = configuration,
    demands: RuleDemand[] = [];
  const add = (binding: RuleDemand['binding'], facts: readonly ClaimDemand[] = []) => demands.push({ binding, facts });
  const ratio = (numerator: readonly string[], denominator: readonly string[]): ClaimDemand => ({
    kind: 'volume-ratio',
    numerator,
    denominator,
  });
  let argument: PartRecipe['argument'] = 'selected-tetrahedron';
  if (question.kind === 'solid-volume-ratio' && question.numerator.id === question.denominator.id) {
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
