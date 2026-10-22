/** Finite semantic configurations and their carriers; no theorem is inferred from coordinates. */
import { RAD_ONE, radAsRat, radEq, radFromRat, radSign, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Scene } from '../../model/types';
import { auxiliaryId, compare, planeId, stableKey } from '../claim/identity';
import type { Cycle, FigureSource, PlaneRecord, PointDefinition, PointRecord, RuleId, RuleRegistry, Triple } from '../claim/types';
import { authoredDivision } from '../rules/figureSources';

export type PointPlaneArgumentPlan = 'geometry' | 'volume';

export interface PointPlaneRoles {
  readonly target: string;
  readonly targetPlane: string;
}
export type PointPlaneStrategyId =
  | 'remaining-direct'
  | 'box-corner'
  | 'box-diagonal'
  | 'box-intercepts'
  | 'prism-triangle-side'
  | 'prism-hexagon-side'
  | 'prism-triangle-oblique'
  | 'pyramid-square-centre'
  | 'pyramid-square-far'
  | 'pyramid-square-height-share'
  | 'pyramid-triangle-vertex'
  | 'pyramid-hexagon-centre'
  | 'tetrahedron-height'
  | 'tetrahedron-half-edge';

export interface PointPlaneStrategy {
  readonly id: PointPlaneStrategyId;
  /** Oriented native roles, chosen from a finite symmetry orbit. */
  readonly base: Cycle;
  readonly top?: Cycle;
  readonly apex?: string;
}
const HALF = radFromRat(rat(1, 2));
const TWO_THIRDS = radFromRat(rat(2, 3));
const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && new Set(a).size === a.length && a.every((point) => b.includes(point));

/** Only rotations, reflections and an exchange of a prism's two native bases. */
function rings(bottom: Cycle, top?: Cycle): { base: Cycle; top?: Cycle }[] {
  const values: { base: Cycle; top?: Cycle }[] = [];
  for (const [first, second] of top
    ? [
        [bottom, top],
        [top, bottom],
      ]
    : [[bottom, undefined]])
    for (let start = 0; start < first!.length; start++)
      for (const sign of [1, -1]) {
        const indices = Array.from({ length: first!.length }, (_, i) => (start + sign * i + first!.length) % first!.length);
        values.push({ base: indices.map((i) => first![i]), ...(second ? { top: indices.map((i) => second[i]) } : {}) });
      }
  return values.sort((a, b) => compare(stableKey(a), stableKey(b)));
}
function share(scene: Scene, closure: ReadonlySet<string>, point: string, a: string, b: string, t: Rad): boolean {
  const d = authoredDivision(scene, closure, point);
  return !!d && ((d.a === a && d.b === b && radEq(d.t, t)) || (d.a === b && d.b === a && radEq(d.t, radSub(RAD_ONE, t))));
}

/** A source-defined interior share, oriented from the named anchor independently of endpoint order. */
function interiorShare(scene: Scene, closure: ReadonlySet<string>, point: string, a: string, b: string): Rad | null {
  const d = authoredDivision(scene, closure, point);
  if (!d || !((d.a === a && d.b === b) || (d.a === b && d.b === a))) return null;
  const t = d.a === a ? d.t : radSub(RAD_ONE, d.t);
  return radAsRat(t) && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 ? t : null;
}

/** Capability is decided from verified native roles and authored definitions before search. */
export function matchPointPlaneStrategy(
  source: FigureSource,
  scene: Scene,
  closure: ReadonlySet<string>,
  target: string,
  face: Triple,
): PointPlaneStrategy | null {
  const matches: PointPlaneStrategy[] = [];
  if (source.kind === 'box') {
    for (const { base: b, top } of rings(source.bottom, source.top)) {
      const t = top!;
      if (target === b[0] && sameSet(face, [b[1], b[3], t[0]])) matches.push({ id: 'box-intercepts', base: b, top: t });
      if (target === b[1] && sameSet(face, [b[0], b[3], t[2]])) matches.push({ id: 'box-diagonal', base: b, top: t });
      if (target === b[0] && sameSet(face, [b[1], b[3], t[2]])) matches.push({ id: 'box-corner', base: b, top: t });
    }
  } else if (source.kind === 'regular-prism') {
    for (const { base: b, top } of rings(source.bottom, source.top)) {
      const t = top!;
      if (b.length === 3 && target === b[2] && sameSet(face, [b[0], b[1], t[1]]))
        matches.push({ id: 'prism-triangle-side', base: b, top: t });
      if (b.length === 6 && target === b[0] && face.every((point) => [b[1], b[2], t[1], t[2]].includes(point)))
        matches.push({ id: 'prism-hexagon-side', base: b, top: t });
      if (b.length === 3 && target === t[0] && sameSet(face, [b[0], b[1], t[2]]))
        matches.push({ id: 'prism-triangle-oblique', base: b, top: t });
    }
  } else if (source.kind === 'regular-pyramid') {
    for (const { base: b } of rings(source.base)) {
      const apex = source.apex;
      if (b.length === 4 && face.every((point) => b.includes(point)) && interiorShare(scene, closure, target, b[1], apex))
        matches.push({ id: 'pyramid-square-height-share', base: b, apex });
      if (!sameSet(face, [apex, b[0], b[1]])) continue;
      if (b.length === 4 && share(scene, closure, target, b[0], b[2], HALF)) matches.push({ id: 'pyramid-square-centre', base: b, apex });
      if (b.length === 4 && target === b[2]) matches.push({ id: 'pyramid-square-far', base: b, apex });
      if (b.length === 3 && target === b[2]) matches.push({ id: 'pyramid-triangle-vertex', base: b, apex });
      if (b.length === 6 && share(scene, closure, target, b[0], b[3], HALF)) matches.push({ id: 'pyramid-hexagon-centre', base: b, apex });
    }
  } else if (source.kind === 'regular-tetrahedron') {
    // A tetrahedron has four possible native faces; this is a symmetry orbit, not arbitrary tuple search.
    for (const apex of source.vertices) {
      const base = source.vertices.filter((point) => point !== apex);
      if (!sameSet(face, base)) continue;
      if (target === apex) matches.push({ id: 'tetrahedron-height', base, apex });
      if (base.some((anchor) => share(scene, closure, target, anchor, apex, HALF)))
        matches.push({ id: 'tetrahedron-half-edge', base, apex });
    }
  }
  return matches.sort((a, b) => compare(stableKey(a), stableKey(b)))[0] ?? null;
}

export interface PointPlaneCarriers {
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly auxiliaries: Readonly<Record<string, PointRecord>>;
  readonly roles: PointPlaneRoles;
}

/** A stateful construction set reuses only selected semantic definitions and its own proposals. */
export function pointPlaneCarriers(
  strategy: PointPlaneStrategy,
  source: FigureSource,
  scene: Scene,
  closure: ReadonlySet<string>,
  target: string,
  face: Triple,
  displayOrder: Triple,
  argumentPlan: PointPlaneArgumentPlan,
): PointPlaneCarriers {
  const planes: Record<string, PlaneRecord> = {};
  const auxiliaries: Record<string, PointRecord> = {};
  const carrier = (triple: Triple, display?: Triple): string => {
    const id = planeId(triple);
    planes[id] = { triple, ...(display ? { displayOrder: display } : {}) };
    return id;
  };
  const division = (a: string, b: string, t: Rad, preferredName: string): string => {
    const existing = [...closure].sort(compare).find((point) => share(scene, closure, point, a, b, t));
    if (existing) return existing;
    const definition: PointDefinition = radEq(t, HALF) ? { kind: 'midpoint', a, b } : { kind: 'division', a, b, t };
    const id = auxiliaryId(definition);
    auxiliaries[id] ??= { origin: 'auxiliary', definition, preferredName };
    return id;
  };
  const midpoint = (a: string, b: string, preferredName: string): string => division(a, b, HALF, preferredName);
  const foot = (point: string, a: string, b: string, preferredName = 'H'): string => {
    const definition = { kind: 'foot-line', point, line: [a, b] as const } as const;
    const id = auxiliaryId(definition);
    auxiliaries[id] ??= { origin: 'auxiliary', definition, preferredName };
    return id;
  };
  const centre = (cycle: Cycle): string => {
    if (cycle.length === 3) {
      const h = midpoint(cycle[1], cycle[2], 'H');
      return division(cycle[0], h, TWO_THIRDS, 'O');
    }
    return midpoint(cycle[0], cycle[cycle.length / 2], 'O');
  };
  const b = strategy.base,
    t = strategy.top,
    s = strategy.apex;
  // The source owns its native base carrier independently of any presentation orientation.
  if (source.kind === 'regular-pyramid') carrier(source.base.slice(0, 3) as unknown as Triple);
  else if (source.kind === 'box' || source.kind === 'regular-prism') {
    carrier(source.bottom.slice(0, 3) as unknown as Triple);
    carrier(source.top.slice(0, 3) as unknown as Triple);
  }
  carrier([b[0], b[1], b[2]]);
  if (source.kind === 'regular-pyramid' && source.mode === 'side-apothem') midpoint(b[0], b[1], 'M');
  switch (strategy.id) {
    case 'remaining-direct':
      throw new Error('Direct-source recipes own their finite carriers');
    case 'box-corner':
      carrier([b[0], b[1], b[3]]);
      break;
    case 'box-diagonal':
      carrier([b[0], b[1], b[3]]);
      // Native normal AD proves the right angle of ADC1 through this lateral face.
      carrier([b[3], t![3], t![2]]);
      break;
    case 'box-intercepts':
      break;
    case 'prism-triangle-side':
      midpoint(b[0], b[1], 'H');
      break;
    case 'prism-hexagon-side':
      division(b[1], b[2], radFromRat(rat(-1, 2)), 'H');
      // The independent volume uses this triangle even when another triple names the same native face.
      if (argumentPlan === 'volume') carrier([b[1], b[2], t![2]]);
      break;
    case 'prism-triangle-oblique': {
      const m = midpoint(t![0], t![1], 'M');
      if (argumentPlan === 'geometry') {
        const h = midpoint(b[0], b[1], 'H');
        foot(m, h, t![2], 'F');
        carrier([h, m, t![2]]);
      }
      // Native-face incidence admits B1 here, so its midpoint with A1 needs no second alias.
      carrier([b[0], t![0], b[1]]);
      break;
    }
    case 'pyramid-square-centre':
    case 'pyramid-square-far':
    case 'pyramid-triangle-vertex':
    case 'pyramid-hexagon-centre': {
      const o = centre(b.length === 3 ? [b[2], b[0], b[1]] : b);
      if (
        argumentPlan === 'geometry' ||
        strategy.id === 'pyramid-square-far' ||
        strategy.id === 'pyramid-triangle-vertex' ||
        (source.kind === 'regular-pyramid' && source.mode === 'side-apothem')
      ) {
        const m = midpoint(b[0], b[1], 'M');
        if (argumentPlan === 'geometry') foot(o, s!, m);
        carrier([s!, o, m]);
      }
      if (strategy.id === 'pyramid-square-centre' || strategy.id === 'pyramid-hexagon-centre') carrier([o, b[0], b[1]]);
      break;
    }
    case 'pyramid-square-height-share': {
      const o = centre(b);
      // Parallel projection onto the base preserves the authored share from the edge's base endpoint.
      const t = interiorShare(scene, closure, target, b[1], s!);
      if (!t) throw new Error('Height-share strategy requires an interior source division');
      if (argumentPlan === 'geometry') division(b[1], o, t, 'H');
      if (argumentPlan === 'volume' && source.kind === 'regular-pyramid' && source.mode !== 'side-height') {
        const m = midpoint(b[0], b[1], 'M');
        foot(o, s!, m);
        carrier([s!, o, m]);
        carrier([s!, b[0], b[1]]);
      }
      break;
    }
    case 'tetrahedron-height':
      centre(b);
      break;
    case 'tetrahedron-half-edge': {
      const anchor = b.find((point) => share(scene, closure, target, point, s!, HALF))!;
      const lateral = [anchor, ...b.filter((point) => point !== anchor).slice(0, 1), s!] as unknown as Triple;
      // A different native face gives an independent volume supporting height.
      const cycle = argumentPlan === 'volume' ? lateral : b;
      const o = centre(cycle);
      carrier(cycle as Triple);
      if (argumentPlan === 'geometry') {
        // The textbook parallel to the height through the target meets the median from the anchor at half of it. The
        // foot is a division point, not a midpoint: the textbook step reads it as the share of the median.
        const definition: PointDefinition = { kind: 'division', a: anchor, b: o, t: HALF };
        auxiliaries[auxiliaryId(definition)] ??= { origin: 'auxiliary', definition, preferredName: 'H' };
      }
      break;
    }
  }
  const targetPlane = carrier(face, displayOrder);
  return { planes, auxiliaries, roles: { target, targetPlane } };
}

const INCIDENCE: readonly RuleId[] = [
  'source.admit',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'perpendicular.plane-direction',
];
/** The textbook perpendicular from a point of a lateral edge: parallel to the height, similar triangles, the foot in the base. */
const TEXTBOOK_PERPENDICULAR: readonly RuleId[] = [
  'similarity.parallel-division',
  'perpendicular.parallel-normal',
  'projection.foot-plane',
  'distance.from-foot',
];
const REGULAR: readonly RuleId[] = ['definition.regular-base', 'regular.centre', 'regular.radius'];
const CENTRE_CONSTRUCTION: readonly RuleId[] = ['construction.midpoint', 'construction.division'];
const AXIAL: readonly RuleId[] = [
  ...CENTRE_CONSTRUCTION,
  ...REGULAR,
  'pyramid.height-direction',
  'pyramid.stated-height',
  'construction.foot-line',
  'perpendicular.two-directions',
  'metric.pythagoras',
  'metric.right-triangle-altitude',
];
const VOLUME: readonly RuleId[] = [
  'area.right-triangle',
  'area.equilateral',
  'area.heron',
  'area.base-altitude',
  'volume.base-height',
  'distance.from-volume',
];

/** Select a declared theorem plan before search; the activation owner still owns the one registry. */
export function rulesForPointPlaneStrategy(
  strategy: PointPlaneStrategy,
  argumentPlan: PointPlaneArgumentPlan,
  registry: RuleRegistry,
  figure: FigureSource | undefined,
): RuleRegistry {
  let selected: readonly RuleId[];
  switch (strategy.id) {
    case 'remaining-direct':
      return registry;
    case 'box-corner':
    case 'box-diagonal':
      selected = ['definition.box', 'metric.pythagoras', ...VOLUME];
      break;
    case 'box-intercepts':
      selected = ['definition.box', 'metric.pythagoras', 'area.equilateral', 'area.heron', 'volume.trirectangular', 'distance.from-volume'];
      break;
    case 'prism-triangle-side':
    case 'prism-hexagon-side':
      selected = [
        'definition.prism',
        'definition.regular-base',
        ...CENTRE_CONSTRUCTION,
        'regular.side-altitude',
        ...(argumentPlan === 'volume' ? VOLUME : (['perpendicular.two-directions', 'distance.perpendicular'] as const)),
      ];
      break;
    case 'prism-triangle-oblique':
      selected = [
        'definition.prism',
        'definition.regular-base',
        'construction.midpoint',
        'regular.side-altitude',
        'metric.pythagoras',
        'perpendicular.two-directions',
        ...(argumentPlan === 'volume'
          ? VOLUME
          : ([
              'construction.foot-line',
              'metric.right-triangle-altitude',
              'parallel.midpoint-transfer',
              'parallel.perpendicular-transfer',
              'metric.equal-segment',
              'distance.perpendicular',
              'distance.parallel-line',
              'distance.equal-transfer',
            ] as const)),
      ];
      break;
    case 'pyramid-square-centre':
    case 'pyramid-square-far':
    case 'pyramid-triangle-vertex':
    case 'pyramid-hexagon-centre':
      selected =
        argumentPlan === 'volume'
          ? [
              ...CENTRE_CONSTRUCTION,
              ...REGULAR,
              'pyramid.height-direction',
              'pyramid.stated-height',
              'metric.pythagoras',
              'perpendicular.two-directions',
              ...VOLUME,
            ]
          : [...AXIAL, 'distance.perpendicular', 'distance.affine-scale', 'distance.share-scale'];
      break;
    case 'pyramid-square-height-share':
      selected =
        argumentPlan === 'volume'
          ? [...AXIAL, ...VOLUME, 'volume.affine-scale']
          : [
              ...CENTRE_CONSTRUCTION,
              'definition.regular-base',
              'regular.centre',
              'pyramid.height-direction',
              'pyramid.stated-height',
              'distance.perpendicular',
              'distance.affine-scale',
              'distance.share-scale',
              ...TEXTBOOK_PERPENDICULAR,
            ];
      break;
    case 'tetrahedron-height':
    case 'tetrahedron-half-edge':
      selected = [
        ...CENTRE_CONSTRUCTION,
        ...REGULAR,
        'pyramid.height-direction',
        'metric.pythagoras-leg',
        ...(argumentPlan === 'volume'
          ? ([...VOLUME, 'volume.affine-scale'] as const)
          : ([
              'distance.perpendicular',
              'distance.affine-scale',
              'distance.share-scale',
              // The textbook route of a half-height point: the parallel to the height, similar triangles, the foot.
              ...(strategy.id === 'tetrahedron-half-edge' ? TEXTBOOK_PERPENDICULAR : []),
            ] as const)),
      ];
      break;
  }
  const inverse: readonly RuleId[] =
    figure?.kind === 'box' && figure.mode !== 'edges'
      ? ['inverse.box-edge', 'metric.equal-segment']
      : figure?.kind === 'regular-pyramid' && figure.mode !== 'side-height'
        ? ['metric.pythagoras-leg', 'regular.radius', ...(figure.mode === 'side-apothem' ? ['pyramid.stated-apothem' as const] : [])]
        : [];
  const allowed = new Set<RuleId>([
    ...INCIDENCE,
    ...selected,
    ...inverse,
    ...(figure?.kind === 'six-edge-tetrahedron' ? ['recognition.regular-tetrahedron' as const] : []),
  ]);
  return registry.filter((rule) => allowed.has(rule.id));
}
