/** Native normals extend to authored affine subcarriers through incidence and parallel transport. */
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, Triple } from '../claim/types';
import { MetricSpine } from '../planning/metricDemands';
import type { PerpendicularPlannerInput, PerpendicularRecipe } from './types';

export function planCarrierPerpendicular({ base, context, question }: PerpendicularPlannerInput): readonly PerpendicularRecipe[] {
  const f = base.figure;
  if (
    !base.admission ||
    context.method !== 'synthetic' ||
    base.section ||
    (!(f?.kind === 'box' && f.mode === 'edges') && f?.kind !== 'regular-prism')
  )
    return [];
  const b = f.bottom,
    t = f.top,
    spine = new MetricSpine(base);
  const native = new Set([...b, ...t]);
  if (
    Object.entries(base.points).some(
      ([id, p]) => p.origin !== 'given' || (!native.has(id) && p.definition.kind !== 'midpoint' && p.definition.kind !== 'division'),
    )
  )
    return [];
  const verticals = b.map((p, i): LineRef => [p, t[i]]);
  const faces: { cycle: Cycle; normals: readonly LineRef[] }[] = [
    { cycle: b, normals: verticals },
    { cycle: t, normals: verticals },
  ];
  if (f.kind === 'box') {
    const axes: readonly (readonly LineRef[])[] = [
      [
        [b[0], b[1]],
        [b[3], b[2]],
        [t[0], t[1]],
        [t[3], t[2]],
      ],
      [
        [b[0], b[3]],
        [b[1], b[2]],
        [t[0], t[3]],
        [t[1], t[2]],
      ],
    ];
    for (let i = 0; i < 4; i++) faces.push({ cycle: [b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]], normals: axes[i % 2 === 0 ? 1 : 0] });
  }
  const inFace = (point: string, cycle: Cycle, active = new Set<string>()): boolean => {
    if (cycle.includes(point)) return true;
    if (active.has(point)) return false;
    const d = spine.division(point);
    if (!d) return false;
    const next = new Set(active).add(point);
    return inFace(d.a, cycle, next) && inFace(d.b, cycle, next);
  };
  const carrier = (cycle: Cycle) => spine.carrier(cycle.slice(0, 3) as unknown as Triple);
  const normal = (line: LineRef, edges: readonly LineRef[]) => edges.find((edge) => line.every((p) => spine.onLine(p, edge)));
  const face = (plane: string) => {
    const triple = planeTriple(base, plane);
    return triple ? faces.find(({ cycle }) => triple.every((p) => cycle.includes(p))) : undefined;
  };
  const transport = (line: LineRef, reference: LineRef, plane: string) => {
    if (line.every((p) => reference.includes(p))) return true;
    if (!spine.ensureLength(...reference) || !spine.parallelOnLine(line, reference)) return false;
    // Two intersecting directions of the target plane would duplicate a known normal;
    // transport the normal itself using the independently proved common carrier.
    spine.add({ kind: 'perpendicular.parallel-normal', normal: reference, line, plane }, [
      { kind: 'parallel-directions', first: reference, second: line },
      { kind: 'line-perp-plane', line: reference, plane },
    ]);
    return true;
  };
  let id: string;
  if (question.kind === 'prove-lines-perpendicular') {
    let found = false;
    for (const [first, second] of [
      [question.first, question.second],
      [question.second, question.first],
    ] as const) {
      const target = faces.find(({ cycle, normals }) => normal(first, normals) && second.every((p) => inFace(p, cycle)));
      if (!target) continue;
      const reference = normal(first, target.normals)!,
        plane = carrier(target.cycle);
      if (!transport(first, reference, plane) || !spine.contained(second, plane)) return [];
      spine.add({ kind: 'perpendicular.plane-direction', normal: first, line: second, plane }, [
        { kind: 'line-perp-plane', line: first, plane },
        { kind: 'line-in-plane', line: second, plane },
      ]);
      found = true;
      break;
    }
    if (!found) return [];
    id = 'perpendicular.affine-face-direction';
  } else if (question.kind === 'prove-line-plane-perpendicular') {
    const target = face(question.plane),
      reference = target && normal(question.line, target.normals);
    if (!reference || !transport(question.line, reference, question.plane)) return [];
    id = 'perpendicular.affine-normal';
  } else {
    let found = false;
    for (const [first, second] of [
      [question.first, question.second],
      [question.second, question.first],
    ] as const) {
      const target = face(second),
        triple = planeTriple(base, first);
      if (!target || !triple) continue;
      // A lateral face of a right prism contains one of the declared normal edges.
      const nativeFaces: Cycle[] = [b, t, ...b.map((p, i) => [p, b[(i + 1) % b.length], t[(i + 1) % b.length], t[i]])];
      const contained = nativeFaces.find((cycle) => triple.every((p) => cycle.includes(p)));
      const reference = contained && target.normals.find((edge) => edge.every((p) => contained.includes(p)));
      if (!reference || !spine.contained(reference, first)) continue;
      spine.add({ kind: 'perpendicular.planes', first, second, line: reference }, [
        { kind: 'line-in-plane', line: reference, plane: first },
        { kind: 'line-perp-plane', line: reference, plane: second },
      ]);
      found = true;
      break;
    }
    if (!found) return [];
    id = 'perpendicular.prism-contained-normal';
  }
  const recipe = spine.finish(id);
  return recipe && recipe.demands.length <= 24 && !Object.keys(recipe.auxiliaries).length ? [recipe] : [];
}
