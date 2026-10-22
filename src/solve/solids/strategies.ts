import { figureCapabilities } from '../rules/figureCapabilities';
import { generalSolidRecipes } from './generalSource';
/** Native base/height and face-orbit recipes; no nested solve or numerical oracle premises. */
import { immutable } from '../claim/identity';
import { radEq } from '../../math/rad';
import { figureFaces } from '../claim/sectionTruth';
import type { Cycle, Square, Tetra, Triple } from '../claim/types';
import { nativeTetrahedronRecipes } from '../measures/recipes';
import { regularTetrahedronVolume } from '../measures/divisionRecipes';
import { MetricSpine, lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import type { SolidRecipe, SolidStrategyInput } from './types';
import {
  appendCongruentFaces,
  appendNativeRectangle,
  appendPyramidApothemFace,
  appendPyramidFace,
  appendRegularArea,
  appendTrianglePolygon,
} from './nativeAreas';

/** The source apothem and base inradius determine the altitude without an extra named side foot. */
function appendPyramidHeight(plan: MetricSpine, centre: string): boolean {
  const f = figureCapabilities(plan.base.figure);
  if (f?.kind !== 'regular-pyramid') return false;
  if (f.mode !== 'side-apothem' || ![3, 4, 6].includes(f.base.length)) return plan.pyramidHeight(centre);
  if (!plan.ensureLength(f.base[0], f.base[1])) return false;
  const origin: ClaimDemand = { kind: 'polygon-centre', point: centre, cycle: f.base },
    normal: ClaimDemand = { kind: 'line-perp-plane', line: metricLine(f.apex, centre), plane: f.basePlane };
  plan.add({ kind: 'pyramid.height-direction', apex: f.apex, centre, base: f.basePlane }, [origin]);
  plan.add({ kind: 'pyramid.apothem-height', apex: f.apex, centre, base: f.basePlane }, [
    { kind: 'regular-polygon', cycle: f.base },
    origin,
    normal,
    lengthDemand(f.base[0], f.base[1]),
  ]);
  return true;
}

function baseHeightS0({ base, question }: SolidStrategyInput): readonly SolidRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (!figure || (figure.kind !== 'box' && !(figure.kind === 'regular-pyramid' && figure.base.length === 4))) return [];
  const plan = new MetricSpine(base),
    cycle = (figure.kind === 'box' ? figure.bottom : figure.base) as Square,
    basePlane = plan.carrier(cycle.slice(0, 3) as unknown as Triple),
    foot = figure.kind === 'box' ? cycle[0] : plan.centre(cycle),
    apex = figure.kind === 'box' ? figure.top[0] : figure.apex;
  if (figure.kind === 'box') {
    plan.add({ kind: 'section.native-face', cycle, plane: basePlane });
    plan.add({ kind: 'section.shape', cycle, property: 'parallelogram' }, [
      { kind: 'convex-polygon', cycle },
      { kind: 'parallel-directions', first: metricLine(cycle[0], cycle[1]), second: metricLine(cycle[2], cycle[3]) },
      { kind: 'parallel-directions', first: metricLine(cycle[1], cycle[2]), second: metricLine(cycle[3], cycle[0]) },
    ]);
    plan.add({ kind: 'section.shape', cycle, property: 'rectangle' }, [
      { kind: 'convex-polygon', cycle },
      { kind: 'shape', cycle, property: 'parallelogram' },
      orthogonalDemand([cycle[0], cycle[3]], [cycle[0], cycle[1]]),
    ]);
    if (!plan.ensureLength(apex, foot)) return [];
  } else {
    const square = Object.entries(base.sources).find(
      ([, source]) => source.claim.kind === 'square' && source.claim.cycle.every((point) => cycle.includes(point)),
    );
    if (!square) return [];
    plan.add({ kind: 'source.admit', source: square[0] });
    const centre: ClaimDemand = { kind: 'polygon-centre', point: foot, cycle };
    if (!appendPyramidHeight(plan, foot)) return [];
    plan.add({ kind: 'pyramid.height-direction', apex, centre: foot, base: basePlane }, [centre]);
  }
  if (!plan.ensureLength(cycle[0], cycle[1]) || !plan.ensureLength(cycle[1], cycle[2])) return [];
  plan.add({ kind: 'section.area-rectangle', cycle }, [
    figure.kind === 'box' ? { kind: 'shape', cycle, property: 'rectangle' } : { kind: 'square', cycle },
    lengthDemand(cycle[0], cycle[1]),
    lengthDemand(cycle[1], cycle[2]),
  ]);
  for (const point of new Set([...cycle, foot])) if (!plan.membership(point, { kind: 'plane', plane: basePlane })) return [];
  plan.add(
    {
      kind: figure.kind === 'box' ? 'solid.prism-volume' : 'solid.pyramid-volume',
      vertices: [...question.vertices].sort(),
      base: cycle,
      basePlane,
      apex,
      foot,
    },
    [
      { kind: 'polygon-area-sq', cycle },
      ...[...new Set([...cycle, foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane: basePlane })),
      { kind: 'line-perp-plane', line: metricLine(apex, foot), plane: basePlane },
      lengthDemand(apex, foot),
    ],
  );
  const recipe = plan.finish(`solid-volume:${figure.kind}:native-base`);
  return recipe ? [immutable({ ...recipe, argument: 'native-base-height' as const })] : [];
}

function finish(plan: MetricSpine, id: string, argument: SolidRecipe['argument']): readonly SolidRecipe[] {
  const recipe = plan.finish(id);
  return recipe ? [immutable({ ...recipe, argument })] : [];
}

function surface(
  { base, question }: SolidStrategyInput,
  hexagon: 'apothem' | 'equilateral' = 'apothem',
  pyramidAltitude: 'slant-edges' | 'apothem' = 'slant-edges',
): readonly SolidRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (!figure) return [];
  const plan = new MetricSpine(base),
    faces = figureFaces(figure);
  if (figure.kind === 'box') {
    const cube = figure.edges.every((edge) => radEq(edge, figure.edges[0]));
    const orbits: readonly (readonly Cycle[])[] = cube
      ? [faces]
      : [
          [faces[0], faces[1]],
          [faces[2], faces[4]],
          [faces[3], faces[5]],
        ];
    const axes = [figure.bottom[1], figure.bottom[3], figure.top[0]];
    if (cube && !axes.every((point) => plan.ensureLength(figure.bottom[0], point))) return [];
    for (const orbit of orbits) {
      if (!appendNativeRectangle(plan, orbit[0] as Square)) return [];
      appendCongruentFaces(plan, orbit, cube ? axes.map((point) => lengthDemand(figure.bottom[0], point)) : []);
    }
  } else if (figure.kind === 'regular-prism') {
    if (!appendRegularArea(plan, figure.bottom, hexagon) || !appendNativeRectangle(plan, faces[2] as Square)) return [];
    appendCongruentFaces(plan, faces.slice(0, 2));
    appendCongruentFaces(plan, faces.slice(2));
  } else if (figure.kind === 'regular-pyramid') {
    if (!appendRegularArea(plan, figure.base, hexagon)) return [];
    const appendFace = pyramidAltitude === 'apothem' ? appendPyramidApothemFace : appendPyramidFace;
    if (!appendFace(plan, faces[1] as Triple)) return [];
    appendCongruentFaces(plan, faces.slice(1));
  } else {
    if (!appendTrianglePolygon(plan, faces[0] as Triple)) return [];
    appendCongruentFaces(plan, faces);
  }
  plan.add(
    { kind: 'solid.surface-sum', vertices: [...question.vertices].sort(), faces },
    faces.map((cycle): ClaimDemand => ({ kind: 'polygon-area-sq', cycle })),
  );
  return finish(
    plan,
    `solid-surface:${figure.kind}:native-faces${hexagon === 'equilateral' ? ':equilateral' : ''}${pyramidAltitude === 'apothem' ? ':apothem-altitude' : ''}`,
    'native-face-sum',
  );
}

function regularBaseVolume({ base, question }: SolidStrategyInput, hexagon: 'apothem' | 'equilateral' = 'apothem'): readonly SolidRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-prism' && figure?.kind !== 'regular-pyramid') return [];
  const plan = new MetricSpine(base),
    cycle = figure.kind === 'regular-prism' ? figure.bottom : figure.base,
    basePlane = plan.carrier(cycle.slice(0, 3) as unknown as Triple);
  if (!appendRegularArea(plan, cycle, hexagon)) return [];
  const foot = figure.kind === 'regular-prism' ? cycle[0] : plan.centre(cycle),
    apex = figure.kind === 'regular-prism' ? figure.top[0] : figure.apex;
  if (figure.kind === 'regular-prism') {
    if (!plan.ensureLength(apex, foot)) return [];
  } else {
    const centre: ClaimDemand = { kind: 'polygon-centre', point: foot, cycle };
    if (!appendPyramidHeight(plan, foot)) return [];
    plan.add({ kind: 'pyramid.height-direction', apex, centre: foot, base: basePlane }, [centre]);
  }
  for (const point of new Set([...cycle, foot])) if (!plan.membership(point, { kind: 'plane', plane: basePlane })) return [];
  plan.add(
    {
      kind: figure.kind === 'regular-prism' ? 'solid.prism-volume' : 'solid.pyramid-volume',
      vertices: [...question.vertices].sort(),
      base: cycle,
      basePlane,
      apex,
      foot,
    },
    [
      { kind: 'polygon-area-sq', cycle },
      ...[...new Set([...cycle, foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane: basePlane })),
      { kind: 'line-perp-plane', line: metricLine(apex, foot), plane: basePlane },
      lengthDemand(apex, foot),
    ],
  );
  return finish(
    plan,
    `solid-volume:${figure.kind}:regular-base-${cycle.length}${hexagon === 'equilateral' ? ':equilateral' : ''}`,
    'native-base-height',
  );
}

function tetrahedron(input: SolidStrategyInput): readonly SolidRecipe[] {
  const { base } = input;
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-tetrahedron') return [];
  return regularTetrahedronVolume(base, figure.vertices).map((parent) => {
    const root = parent.demands.map((d) => d.binding).find((b) => b.kind === 'volume.base-height');
    if (!root || root.kind !== 'volume.base-height') throw Error('Native tetrahedron helper must supply its actual volume root');
    return immutable({
      ...parent,
      id: `solid-volume:${parent.id}`,
      argument: 'native-tetrahedron' as const,
      ruleIds: [...parent.ruleIds, 'solid.tetrahedron-volume'],
      demands: [
        ...parent.demands,
        {
          binding: { kind: 'solid.tetrahedron-volume' as const, vertices: root.tetra },
          facts: [{ kind: 'tetra-volume-sq' as const, tetra: root.tetra }],
        },
      ],
    });
  });
}

/** Reuse the two checked pole-height spines on one shared equatorial midpoint. */
function octahedron({ base, question, context }: SolidStrategyInput): readonly SolidRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-octahedron') return [];
  const plan = new MetricSpine(base),
    triangle = figure.equator.slice(0, 3) as unknown as Triple,
    plane = plan.carrier(triangle);
  let centre: string | undefined;
  for (const pole of figure.poles) {
    const parent = nativeTetrahedronRecipes(base, [pole, ...triangle] as Tetra, context)[0],
      root = parent?.demands.map((d) => d.binding).find((b) => b.kind === 'volume.base-height');
    if (!parent || root?.kind !== 'volume.base-height' || (centre && centre !== root.foot)) return [];
    centre = root.foot;
    Object.assign(plan.auxiliaries, parent.auxiliaries);
    Object.assign(plan.planes, parent.planes);
    for (const demand of parent.demands)
      if (!demand.binding.kind.startsWith('volume.') && !demand.binding.kind.startsWith('area.')) plan.add(demand.binding, demand.facts);
  }
  if (!centre || !appendRegularArea(plan, figure.equator)) return [];
  for (const point of [...figure.equator, centre]) if (!plan.membership(point, { kind: 'plane', plane })) return [];
  plan.add(
    {
      kind: 'solid.octahedron-volume',
      vertices: [...question.vertices].sort(),
      equator: figure.equator,
      poles: figure.poles,
      centre,
      plane,
    },
    [
      { kind: 'polygon-area-sq', cycle: figure.equator },
      ...[...figure.equator, centre].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
      ...figure.poles.flatMap((pole): ClaimDemand[] => [
        { kind: 'line-perp-plane', line: metricLine(pole, centre!), plane },
        lengthDemand(pole, centre!),
      ]),
    ],
  );
  return finish(plan, 'solid-volume:regular-octahedron:equator', 'native-octahedron');
}

/** The common diagonal lemma supplies both geometric heights; each pole metric remains separate. */
function octahedronCentralAxes({ base, question }: SolidStrategyInput): readonly SolidRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-octahedron') return [];
  const plan = new MetricSpine(base),
    [a, b, c, d] = figure.equator,
    [north, south] = figure.poles,
    plane = plan.carrier([a, b, c]),
    centre = plan.addAux({ kind: 'midpoint', a, b: c }, 'O'),
    first: Square = [north, a, south, c],
    second: Square = [north, b, south, d];
  // Preparation declared this semantic equator before recipe assembly. Preserve that record.
  if (!base.planes[plane] || !plan.construct(centre)) return [];
  for (const point of figure.equator) if (!plan.membership(point, { kind: 'plane', plane })) return [];
  const division = plan.division(centre);
  if (!division) return [];
  plan.add({ kind: 'octahedron.central-axes', equator: figure.equator, poles: figure.poles, centre, plane }, [
    { kind: 'square', cycle: figure.equator },
    { kind: 'square', cycle: first },
    { kind: 'square', cycle: second },
    division,
    ...figure.equator.map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
  ]);
  if (!plan.ensureLength(north, a)) return [];
  for (const vertex of figure.poles)
    plan.add({ kind: 'regular.radius', cycle: first, centre, vertex }, [
      { kind: 'regular-polygon', cycle: first },
      { kind: 'polygon-centre', point: centre, cycle: first },
      lengthDemand(north, a),
    ]);
  if (!appendRegularArea(plan, figure.equator)) return [];
  plan.add(
    {
      kind: 'solid.octahedron-volume',
      vertices: [...question.vertices].sort(),
      equator: figure.equator,
      poles: figure.poles,
      centre,
      plane,
    },
    [
      { kind: 'polygon-area-sq', cycle: figure.equator },
      ...[...figure.equator, centre].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
      ...figure.poles.flatMap((pole): ClaimDemand[] => [
        { kind: 'line-perp-plane', line: metricLine(pole, centre), plane },
        lengthDemand(pole, centre),
      ]),
    ],
  );
  return finish(plan, 'solid-volume:regular-octahedron:central-axes', 'native-octahedron');
}

export function planSolid(input: SolidStrategyInput): readonly SolidRecipe[] {
  const figure = figureCapabilities(input.base.figure);
  if (!figure) return [];
  if (figure.kind === 'general-prism' || figure.kind === 'general-pyramid') return generalSolidRecipes(input);
  const hexagon =
    (figure.kind === 'regular-prism' && figure.bottom.length === 6) || (figure.kind === 'regular-pyramid' && figure.base.length === 6);
  if (hexagon) {
    const planner = input.question.kind === 'solid-surface-area' ? surface : regularBaseVolume;
    return immutable([...planner(input, 'apothem'), ...planner(input, 'equilateral')]);
  }
  if (input.question.kind === 'solid-surface-area')
    return figure.kind === 'regular-pyramid' && [3, 8].includes(figure.base.length)
      ? immutable([...surface(input), ...surface(input, 'apothem', 'apothem')])
      : surface(input);
  if (figure.kind === 'box' || (figure.kind === 'regular-pyramid' && figure.base.length === 4)) return baseHeightS0(input);
  if (figure.kind === 'regular-tetrahedron') return tetrahedron(input);
  if (figure.kind === 'regular-octahedron') return immutable([...octahedron(input), ...octahedronCentralAxes(input)]);
  return regularBaseVolume(input);
}
