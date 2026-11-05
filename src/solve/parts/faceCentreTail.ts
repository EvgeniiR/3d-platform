/**
 * The metric tail of the face-centre bipyramid: the lengths that the equator's diagonals and the axis inherit from the box
 * edges by the translations of the centre frame, and the halves of the axis. The frame, the partition and the pyramids are
 * requested by the goal; these rows are stated once at the start from the actual frame facts, so that no open length goal
 * waits for a scan of its own behind the forward closure.
 */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { canonicalLine, planeId } from '../claim/identity';
import type { OrdinaryDiscoveryProducer } from '../claim/ordinaryFamilyTypes';
import type { BackwardObligation, Claim } from '../claim/types';
import { boxCentreBody, centreFrameOutputs } from '../rules/faceCentreFrame';
import { equalSegmentObligation } from '../rules/metricTransferSchema';

const half = radDiv(RAD_ONE, radFromInt(2))!;

export const faceCentreTailProducer: OrdinaryDiscoveryProducer = {
  id: 'source.face-centre-metric-tail-v1',
  *acquire(view) {
    const scene = view.source.admission?.scene;
    if (!scene) return;
    for (const { refs } of scene.polyhedra) {
      if (!view.spend()) return;
      const body = boxCentreBody(view.source, refs);
      if (!body) continue;
      const { equator, poles } = body;
      const planeKey = planeId([equator[0], equator[1], equator[2]]);
      const plane: string | null = view.snapshot().planes[planeKey]
        ? planeKey
        : yield { kind: 'acquire', request: { kind: 'plane', triple: [equator[0], equator[1], equator[2]] } };
      if (!plane) continue;
      const centre: string | null = yield { kind: 'acquire', request: { kind: 'midpoint', a: poles[0], b: poles[1], preferredName: 'O' } };
      if (!centre) continue;
      const frame = { equator, poles, centre, plane };
      const rows: BackwardObligation[] = [];
      for (const claim of centreFrameOutputs(view.snapshot(), frame))
        if (claim.kind === 'equal-directed-segments') {
          // The frame states each translated segment first and the native edge second; the native length transfers.
          const row = equalSegmentObligation(claim.second, claim.first, claim);
          if (row) rows.push(row);
        }
      const split: Claim = { kind: 'division', point: centre, a: poles[0], b: poles[1], t: half };
      rows.push({
        binding: { kind: 'metric.division-length', point: centre, a: poles[0], b: poles[1] },
        premises: [split, { kind: 'length-sq', segment: canonicalLine(poles) }],
        conditions: [],
      });
      for (const obligation of rows) {
        if (!view.spend()) return;
        yield { kind: 'row', obligation };
      }
    }
  },
};
