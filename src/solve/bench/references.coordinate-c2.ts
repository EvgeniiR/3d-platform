/** Independent coordinate reference skeletons. Operation costs are not school-rule costs.
 * Exact tables precede C2 production; neither folding nor a shape label changes their cost.
 */
import { parseExact } from '../../math/parse';
import type { V3 } from '../../math/vec3';
import type { Rad } from '../../math/rad';
import type { TeacherReference } from './references';
import type { MetricReferenceExpected } from './references.expected';
import { COORDINATE_C2_FIXTURES } from './references.coordinate-c2-fixtures';
import { COORDINATE_C2_WITNESS_DATA } from './references.coordinate-c2-witnesses';

interface CoordinateC2Cost {
  readonly recipe: 'fan' | 'parallelogram';
  readonly policy: 'coordinate-section-v2-independent';
  readonly operations: readonly { readonly operation: string; readonly count: number; readonly unitCost: number }[];
  readonly newCorners: number;
  readonly total: number;
}
export interface CoordinateC2Reference extends TeacherReference {
  readonly method: 'coordinate';
  readonly integration: 'product-integrated';
  readonly fixture: string;
  readonly expected: MetricReferenceExpected & { readonly quantity: 'area' };
  readonly directions: readonly [V3, V3];
  /** Raw cross product for this exact reference display order, without hidden normalization. */
  readonly normal: V3;
  readonly offset: Rad;
  readonly authored: Readonly<Record<string, V3>>;
  readonly vertexValues: Readonly<Record<string, Rad>>;
  readonly boundary: readonly { readonly id: string; readonly at: V3 }[];
  readonly ledger: readonly {
    readonly edge: readonly [string, string];
    readonly kind: 'none' | 'endpoint' | 'contained' | 'crossing';
    readonly points: readonly string[];
    readonly share?: Rad;
  }[];
  readonly fan: readonly V3[];
  readonly sum: V3;
  readonly costs: readonly CoordinateC2Cost[];
  /** A later emitted-layout gate, never inferred from teacher paragraph count here. */
  readonly physicalTarget?: 9 | 10;
}
const vector = (v: readonly [string, string, string]): V3 => ({ x: parseExact(v[0]), y: parseExact(v[1]), z: parseExact(v[2]) });
const vectorText = (v: readonly string[]) => `(${v.join(', ')})`;

export const COORDINATE_C2_REFERENCES: readonly CoordinateC2Reference[] = COORDINATE_C2_WITNESS_DATA.map((data) => {
  const fixture = COORDINATE_C2_FIXTURES.find((f) => f.id === data.id);
  if (!fixture) throw new Error(`Missing independent C2 input ${data.id}`);
  const regular = fixture.template.id === 'prism' || fixture.template.id === 'pyramid';
  const n = Number(fixture.template.params.n);
  const centerUsed = regular && (fixture.template.id === 'pyramid' || fixture.template.params.origin === 'center');
  const read = (operation: string, count: number, unitCost: number) => ({ operation, count, unitCost });
  const authoredMeetings = data.ledger.filter((e) => e.kind === 'crossing' && e.points.some((p) => p in data.authored)).length;
  const prefix = [
    ...(regular
      ? [
          read('source.regular-dimension', 2, 0),
          read('regular.frame', 1, 1),
          read('regular.base', 1, n - 1 + (centerUsed ? n : 0)),
          read('regular.vertex', Object.keys(data.values).length, 1),
        ]
      : [read('source.length', 3, 0), read('length.from-source', 3, 0), read('frame', 1, 1), read('template.vertex', 8, 1)]),
    read('source.division', Object.keys(data.authored).length, 0),
    read('point.affine', Object.keys(data.authored).length, 2),
    read('vector.difference', 2, 1),
    read('plane.normal', 1, 3),
    read(fixture.plane.form ? 'plane.equation-defined' : 'plane.equation', 1, 1),
    read('plane.value', Object.keys(data.values).length, 1),
    read('edge.meet', data.ledger.length - authoredMeetings, 2),
    read('edge.meet-authored', authoredMeetings, 2),
    read('section.boundary', 1, 1),
  ];
  const costs: CoordinateC2Cost[] = [
    {
      recipe: 'fan',
      policy: 'coordinate-section-v2-independent',
      operations: [
        ...prefix,
        read('area.fan-cross', data.fan.length, 5),
        read('vector.sum', data.fan.length - 1, 1),
        read('area.from-cross', 1, 2),
      ],
      newCorners: data.newCorners,
      total: data.fanCost + 2 * data.fan.length,
    },
  ];
  if (data.parallelogramCost !== null)
    costs.push({
      recipe: 'parallelogram',
      policy: 'coordinate-section-v2-independent',
      operations: [
        ...prefix,
        read('section.parallelogram', 1, 2),
        read('area.parallelogram-cross', 1, 3),
        read('area.from-parallelogram', 1, 2),
      ],
      newCorners: data.newCorners,
      total: data.parallelogramCost,
    });
  const authored = Object.entries(data.authored);
  const teacherSteps = [
    regular
      ? `Use the stated base side and height in an orthonormal frame with the stored ${fixture.template.params.origin} origin. Derive the ${n}-vertex base table and its centre where needed; place the remaining vertices at the stated height.`
      : 'Use A as the origin and the three mutually perpendicular edge directions as unit coordinate axes. The stated edge lengths give all eight vertex coordinates.',
    ...(authored.length
      ? [
          `Apply each authored midpoint, ratio m/(m+n), or on-line coefficient in dependency order using X = U + t(V − U). This gives ${authored.map(([id, p]) => `${id} = ${vectorText(p)}`).join('; ')}.`,
        ]
      : []),
    `Use the two direction roles of the original ${fixture.plane.form ?? 'three-point'} definition: u = ${vectorText(data.directions[0])} and v = ${vectorText(data.directions[1])}. Their raw cross product is n = ${vectorText(data.normal)}.`,
    `Through the original anchor the equation is n·X = ${data.offset}. Check every reference-plane vertex and strict parallel condition, then evaluate n·X − ${data.offset} at every native vertex.`,
    `Classify all ${data.ledger.length} native edges: values of strictly the same nonzero sign give no meeting; one zero retains the native endpoint identity, and two zeros retain both native endpoints of the contained edge. Opposite nonzero signs give a strict crossing at t = f(U)/(f(U) − f(V)); reuse an authored corner only after checking that its affine coordinates equal this crossing. The complete cyclic boundary is ${data.boundary.map((p) => p.id).join(', ')}.`,
    `Triangulate this convex boundary from its first vertex. The ${data.fan.length} oriented cross products are ${data.fan.map(vectorText).join('; ')}; each triangle contributes its own product.`,
    `Their sum is ${vectorText(data.sum)}. Therefore 4S² is the squared norm of this sum and S² = ${data.areaSquared}; take the positive square root.`,
    ...(data.parallelogramCost !== null
      ? [
          'A separate candidate checks both directed equalities P1−P0 = P2−P3 and P2−P1 = P3−P0. Only with both checks may it replace the fan suffix by S² = |(P1−P0)×(P3−P0)|². The complete fan retains its own cost.',
        ]
      : []),
  ];
  return {
    task: data.id,
    fixture: data.id,
    method: 'coordinate',
    integration: 'product-integrated',
    teacherSteps,
    keyRules: [],
    expected: { quantity: 'area', squared: parseExact(data.areaSquared), tex: `S=\\sqrt{${data.areaSquared}}` },
    validation: {
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-implemented',
      pedagogy: 'unreviewed',
    },
    provenance: {
      status: 'agent-drafted/unreviewed',
      source: 'src/solve/bench/references.coordinate-c2-fixtures.ts',
      basis: 'task-definitions',
      date: '2026-10-16',
    },
    directions: [vector(data.directions[0]), vector(data.directions[1])],
    normal: vector(data.normal),
    offset: parseExact(data.offset),
    authored: Object.fromEntries(authored.map(([id, v]) => [id, vector(v)])),
    vertexValues: Object.fromEntries(Object.entries(data.values).map(([id, v]) => [id, parseExact(v)])),
    boundary: data.boundary.map((p) => ({ id: p.id, at: vector(p.at) })),
    ledger: data.ledger.map((e) => ({ ...e, share: e.share === undefined ? undefined : parseExact(e.share) })),
    fan: data.fan.map(vector),
    sum: vector(data.sum),
    costs,
    physicalTarget:
      data.id === 'cube-section-hexagon' || data.id === 'supplement1-cube-parallel-a1bc1'
        ? 10
        : data.id.includes('-horizontal-')
          ? 9
          : undefined,
  };
});
