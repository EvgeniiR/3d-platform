import { planeAnchors } from '../claim/planes';
import { metricGoalCapability } from './structure/metricGoalCapabilities';
/** V = S*h/3 requests an open area and checked height roles in one finite metric program. */
import { canonicalLine, planeId } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import { holds } from '../claim/truth';
import type { BackwardObligation, ProofContext, ProofSnapshot, RuleRegistry, Tetra, Triple } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import type { GoalGraphLimits } from './goalGraph';
import type { GenerationStage } from './generationAccounting';
import { compileMetricGoalGraph } from './metricGoalGraph';

export interface VolumeRoleLimits {
  readonly work: number;
  readonly roles: number;
}
export const VOLUME_ROLE_LIMITS: VolumeRoleLimits = Object.freeze({ work: 1024, roles: 160 });
/** Each opposite face names its own carrier; this declares no new geometric object or source fact. */
export function tetrahedronBasePlanes(tetra: Tetra) {
  return Object.fromEntries(
    tetra.map((apex) => {
      const triple = tetra.filter((point) => point !== apex) as unknown as Triple;
      return [planeId(triple), { triple }];
    }),
  );
}

function volumeRoles(snapshot: ProofSnapshot, tetra: Tetra, limits: VolumeRoleLimits) {
  for (const value of Object.values(limits))
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw Error('Invalid volume role limit');
  const rows: BackwardObligation[] = [];
  let examined = 0,
    capHit = false;
  const spend = () => (examined < limits.work ? (++examined, true) : ((capHit = true), false));
  const authoredCarriers = Object.values(snapshot.points).some(
    ({ definition }) => definition.kind === 'division' || definition.kind === 'midpoint',
  );
  outer: for (const apex of tetra) {
    const base = tetra.filter((point) => point !== apex) as unknown as Triple;
    const own = planeId(base);
    const planes = authoredCarriers
      ? Object.keys(snapshot.planes).filter(
          (plane) => plane === own || planeAnchors(snapshot, plane).every((point) => snapshot.points[point]?.definition.kind === 'fixed'),
        )
      : [own];
    // A containing native carrier preserves a figure normal when the face itself contains authored division points.
    for (const plane of planes) {
      if (!snapshot.planes[plane]) continue;
      const members = base.map((point) => ({ kind: 'in-plane' as const, point, plane }));
      if (!members.every((goal) => holds(snapshot, goal))) continue;
      for (const foot of Object.keys(snapshot.points)) {
        if (!spend()) break outer;
        if (foot === apex) continue;
        const member = { kind: 'in-plane' as const, point: foot, plane };
        const normal = { kind: 'line-perp-plane' as const, line: canonicalLine([apex, foot]), plane };
        // A realized role is only a request; source/theorem producers must establish all seven ordered hypotheses.
        if (!holds(snapshot, member) || !holds(snapshot, normal)) continue;
        if (rows.length >= limits.roles) {
          capHit = true;
          break outer;
        }
        // The original discovery binding names its tetrahedron apex first, independently of the question order.
        rows.push({
          binding: { kind: 'volume.base-height', tetra: [apex, ...base], apex, base, basePlane: plane, foot },
          premises: [{ kind: 'triangle-area-sq', triangle: base }, ...members, member, normal, { kind: 'length-sq', segment: normal.line }],
          conditions: ['positive-lengths'],
        });
      }
    }
  }
  const generation: GenerationStage = {
    id: 'tetra-volume-roles',
    examined,
    generated: rows.length,
    capHit,
    limits: { ...limits },
  };
  return { rows, generation };
}

export function compileTetrahedronVolumeGoalGraph(
  snapshot: ProofSnapshot,
  context: ProofContext,
  tetra: Tetra,
  registry: RuleRegistry,
  seeds: readonly RuleDemand[] = [],
  limits: Partial<GoalGraphLimits> = {},
  roleLimits: Partial<VolumeRoleLimits> = {},
) {
  const roles = volumeRoles(snapshot, tetra, { ...VOLUME_ROLE_LIMITS, ...roleLimits });
  const compiled = compileMetricGoalGraph(
    snapshot,
    context,
    {
      roots: [{ kind: 'tetra-volume-sq', tetra }],
      publisher: { id: 'ordinary-tetrahedron-volume', goalPolicy: 'measure-root', presentation: 'measure', requiredChapters: ['volumes'] },
      // Preserve the area profile's four-level radius below its extra consumer layer.
      domain: {
        id: metricGoalCapability(snapshot)?.divisions.length ? 'admitted-tetra-native-carriers-v1' : 'admitted-tetra-base-height-v1',
        expansionDepth: 5,
      },
      ruleIds: ['volume.base-height'],
      *expand(view) {
        if (
          view.goal.kind !== 'tetra-volume-sq' ||
          !registry.some((rule) => rule.id === 'volume.base-height' && ruleAllowed(rule, context))
        )
          return;
        for (const row of roles.rows) {
          if (!view.spend()) return;
          yield row;
        }
      },
    },
    registry,
    seeds,
    limits,
  );
  return { ...compiled, roleGeneration: roles.generation };
}
