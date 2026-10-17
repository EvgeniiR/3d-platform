/** One finite C1 recipe: all native coordinates, all edges, complete oriented fan. */
import { RAD_ONE, radDiv, radSign, radSub } from '../../math/rad';
import { vAdd, vEq, vScale, vSub } from '../../math/vec3';
import { coordinateSourceValidationWork } from './affineSources';
import { CoordinateBudget } from './budget';
import { coordinateAuthoredOrder, coordinateDefinition, coordinateDirections, coordinatePlaneRoles } from './semanticPlanes';
import { immutable } from '../claim/identity';
import { coordinateEdge, validateCoordinateSource } from './sources';
import {
  CoordinateLimitError,
  coordinateApplicationId,
  coordinateLimits,
  coordinateUsage,
  evaluateCoordinate,
  replayCoordinate,
  replayCoordinateCandidates,
} from './replay';
import type {
  CoordinateApplication,
  CoordinateBinding,
  CoordinateCandidate,
  CoordinateLimits,
  CoordinateOutputKind,
  CoordinatePlanningResult,
  CoordinateRef,
  CoordinateSource,
  CoordinateOptions,
} from './types';

export function planCoordinate(
  source: CoordinateSource,
  requested: Partial<CoordinateLimits> = {},
  options: CoordinateOptions = {},
): CoordinatePlanningResult {
  const c2 = options.slice === 'c2a';
  if (!c2 && (source.target.kind !== 'section' || Object.keys(source.divisions ?? {}).length))
    return { status: 'unsupported', reason: 'source' };
  const usage = { ...coordinateUsage() };
  const retained: CoordinateCandidate[] = [];
  let budget: CoordinateBudget | undefined;
  try {
    const limits = coordinateLimits(requested);
    budget = options.budget ?? (c2 ? new CoordinateBudget(requested) : undefined);
    budget?.constrain(requested);
    if (!validateCoordinateSource(source, budget)) return { status: 'unsupported', reason: 'source' };
    const bound = (key: keyof CoordinateLimits, n: number) => {
      if (n > limits[key]) throw new CoordinateLimitError(key);
      if (key !== 'applications' && key !== 'candidates') budget?.bound(key, n);
      usage[key] = Math.max(usage[key], n);
    };
    const spend = (n: number) => {
      if (usage.primitives + n > limits.primitives) throw new CoordinateLimitError('primitives');
      budget?.spend(n);
      usage.primitives += n;
    };
    bound('hullVertices', source.vertices.length);
    bound('hullEdges', source.edges.length);
    bound('points', source.originalScene.points.length);
    bound('candidates', 1);
    const applications: CoordinateApplication[] = [],
      byId = new Map<string, CoordinateApplication>(),
      depths = new Map<string, number>(),
      ancestry = new Map<string, Set<string>>();
    let introduced = 0;
    const work = new Map<string, number>();
    function add<K extends CoordinateOutputKind>(
      binding: CoordinateBinding,
      kind: K,
      premises: readonly CoordinateRef[] = [],
    ): CoordinateRef<K> {
      const before = usage.primitives;
      bound('applications', applications.length + 1);
      const ancestors = new Set<string>();
      let depth = 1;
      for (const ref of premises) {
        spend(1);
        ancestors.add(ref.app);
        for (const id of ancestry.get(ref.app)!) {
          spend(1);
          ancestors.add(id);
        }
        depth = Math.max(depth, depths.get(ref.app)! + 1);
      }
      bound('depth', depth);
      const result = evaluateCoordinate(
        source,
        binding,
        premises.map((ref) => byId.get(ref.app)!.output),
        spend,
      );
      if (result.output.kind !== kind) throw new Error('Recipe output mismatch');
      bound('points', source.originalScene.points.length + introduced + result.introduces.length);
      if (result.output.kind === 'boundary') bound('sectionCorners', result.output.cycle.length);
      const id = coordinateApplicationId(binding);
      if (byId.has(id)) throw new Error('Repeated recipe operation');
      const application = immutable({ id, source: source.fingerprint, binding, premises, ...result });
      work.set(id, usage.primitives - before);
      applications.push(application);
      byId.set(id, application);
      depths.set(id, depth);
      ancestry.set(id, ancestors);
      introduced += result.introduces.length;
      return { app: id, kind };
    }
    const origin = source.vertices[0];
    const dimensions = [1, 3, 4].map((i) => add({ kind: 'source.length', edge: coordinateEdge(origin, source.vertices[i]) }, 'length'));
    const frame = add({ kind: 'frame', frame: 'coord:frame' }, 'frame', dimensions);
    const positions = new Map(
      source.vertices.map((point) => [point, add({ kind: 'template.vertex', point, frame: 'coord:frame' }, 'position', [frame])]),
    );
    const authored = (point: string): CoordinateRef<'position'> => {
      const existing = positions.get(point);
      if (existing) return existing;
      const division = source.divisions?.[point];
      if (!division) throw new Error('Missing affine closure');
      const a = authored(division.from),
        b = authored(division.to);
      const given = add({ kind: 'source.division', point }, 'division');
      const ref = add({ kind: 'point.affine', point, frame: 'coord:frame' }, 'position', [given, a, b]);
      positions.set(point, ref);
      return ref;
    };
    Object.keys(source.divisions ?? {}).forEach(authored);
    const definition = coordinateDefinition(source.target);
    const [[a, b], [c, d]] = coordinateDirections(definition);
    const u = add({ kind: 'vector.difference', from: a, to: b, symbol: 'coord:u' }, 'vector', [positions.get(a)!, positions.get(b)!]);
    const v = add({ kind: 'vector.difference', from: c, to: d, symbol: 'coord:v' }, 'vector', [positions.get(c)!, positions.get(d)!]);
    const normal = add({ kind: 'plane.normal', first: 'coord:u', second: 'coord:v', symbol: 'coord:normal' }, 'vector', [u, v]);
    const plane =
      definition.form === 'points'
        ? add({ kind: 'plane.equation', through: definition.through, normal: 'coord:normal', plane: 'coord:plane' }, 'plane', [
            normal,
            ...definition.through.map((p) => positions.get(p)!),
          ])
        : add({ kind: 'plane.equation-defined', normal: 'coord:normal', plane: 'coord:plane' }, 'plane', [
            normal,
            ...coordinatePlaneRoles(definition).map((p) => positions.get(p)!),
          ]);
    const evaluations = new Map(
      source.vertices.map((point) => [
        point,
        add({ kind: 'plane.value', plane: 'coord:plane', point, symbol: `coord:evaluation:${point}` }, 'evaluation', [
          plane,
          positions.get(point)!,
        ]),
      ]),
    );
    const priority = coordinateAuthoredOrder(source.target, Object.keys(source.divisions ?? {}));
    const edges = source.edges.map((edge) => {
      const operands = [plane, evaluations.get(edge[0])!, evaluations.get(edge[1])!, positions.get(edge[0])!, positions.get(edge[1])!];
      let selected: string | undefined;
      if (priority.length) {
        const sa = byId.get(operands[1].app)!.output,
          sb = byId.get(operands[2].app)!.output;
        if (sa.kind !== 'evaluation' || sb.kind !== 'evaluation') throw new Error('Missing signs');
        spend(2);
        if (radSign(sa.value) * radSign(sb.value) < 0) {
          spend(14);
          const share = radDiv(sa.value, radSub(sa.value, sb.value));
          if (!share || radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) throw new Error('Invalid crossing');
          const position = vAdd(
            source.points[edge[0]].position,
            vScale(vSub(source.points[edge[1]].position, source.points[edge[0]].position), share),
          );
          selected = priority.find((id) => {
            spend(1);
            return vEq(source.points[id].position, position);
          });
        }
      }
      return selected
        ? add({ kind: 'edge.meet-authored', plane: 'coord:plane', edge, point: selected }, 'edge', [...operands, positions.get(selected)!])
        : add({ kind: 'edge.meet', plane: 'coord:plane', edge }, 'edge', operands);
    });
    const boundary = add({ kind: 'section.boundary', plane: 'coord:plane' }, 'boundary', [plane, ...edges]);
    const prefixLength = applications.length;
    let sum: CoordinateRef<'vector'> | undefined,
      symbol = '';
    for (let i = 1; i + 1 < usage.sectionCorners; i++) {
      const fanSymbol = `coord:fan:${i}`;
      const fan = add({ kind: 'area.fan-cross', plane: 'coord:plane', index: i, symbol: fanSymbol }, 'vector', [boundary]);
      if (!sum) {
        sum = fan;
        symbol = fanSymbol;
      } else {
        const combined = `coord:sum:${i}`;
        sum = add({ kind: 'vector.sum', first: symbol, second: fanSymbol, symbol: combined }, 'vector', [sum, fan]);
        symbol = combined;
      }
    }
    if (!sum) return { status: 'unsupported', reason: 'boundary' };
    const root = add({ kind: 'area.from-cross', plane: 'coord:plane', sum: symbol }, 'area', [boundary, sum]);
    const oracleWork = source.edges.length * 32 + usage.sectionCorners * 32;
    const retain = (root: CoordinateRef<'area'>, recipe: CoordinateCandidate['recipe']) => {
      const candidate: CoordinateCandidate = immutable({
        source: source.fingerprint,
        recipe,
        limits,
        applications: [...applications],
        root,
      });
      budget?.retain(
        candidate,
        candidate.applications.reduce((sum, app) => sum + work.get(app.id)!, 0) + oracleWork + coordinateSourceValidationWork(source),
      );
      retained.push(candidate);
      return candidate;
    };
    const candidate = retain(
      root,
      source.target.kind === 'section' && !Object.keys(source.divisions ?? {}).length ? 'box-native-fan' : 'box-affine-defined-fan',
    );
    if (c2) {
      const polygon = byId.get(boundary.app)!.output;
      if (polygon.kind !== 'boundary') throw new Error('Missing boundary');
      if (polygon.cycle.length === 4) {
        spend(12);
        const [a, b, c, d] = polygon.cycle;
        if (
          vEq(vSub(b.position, a.position), vSub(c.position, d.position)) &&
          vEq(vSub(c.position, b.position), vSub(d.position, a.position))
        ) {
          if (retained.length >= limits.candidates) throw new CoordinateLimitError('candidates');
          applications.splice(prefixLength);
          const evidence = add({ kind: 'section.parallelogram', plane: 'coord:plane' }, 'parallelogram', [boundary]);
          const cross = add({ kind: 'area.parallelogram-cross', plane: 'coord:plane', symbol: 'coord:parallelogram' }, 'vector', [
            boundary,
            evidence,
          ]);
          const root = add({ kind: 'area.from-parallelogram', plane: 'coord:plane', cross: 'coord:parallelogram' }, 'area', [
            boundary,
            cross,
          ]);
          retain(root, 'box-parallelogram');
        }
      }
      if (!options.budget) {
        const replayed = replayCoordinateCandidates(source, retained, requested, { budget });
        if (replayed.status !== 'ok') return { status: 'unsupported', reason: 'arithmetic' };
      }
      return { status: 'complete', candidates: retained, usage: budget!.usage };
    }
    if (budget) return { status: 'complete', candidates: retained, usage };
    // Preserve the existing C1 single-candidate contract, including its per-proof usage.
    spend(oracleWork);
    const checked = replayCoordinate(source, candidate);
    if (checked.status !== 'ok') return { status: 'unsupported', reason: 'arithmetic' };
    return { status: 'complete', candidates: [candidate], usage: checked.proof.usage };
  } catch (error) {
    return error instanceof CoordinateLimitError
      ? { status: 'bounded', candidates: budget ? retained : [], cap: error.cap, usage: budget?.usage ?? usage }
      : { status: 'unsupported', reason: 'arithmetic' };
  }
}
