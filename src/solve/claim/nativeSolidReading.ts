import { figureCapabilities } from '../rules/figureCapabilities';
import { canonicalLine, factKey, stableKey } from './identity';
import type { Application, ProofSnapshot, ReplayedProof } from './types';

type NativeSchema =
  'box' | 'hexagon-volume' | 'hexagon-surface' | 'octahedron' | 'octagon-surface' | 'regular-base-volume' | 'regular-prism-surface';
const sameLine = (first: readonly [string, string], second: readonly [string, string]) =>
  stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
const sameCycle = (first: readonly string[], second: readonly string[]) =>
  factKey({ kind: 'regular-polygon', cycle: first }) === factKey({ kind: 'regular-polygon', cycle: second });

/** Match the consumed apothem → central triangle → base fan → whole-volume chain.
 * Intermediate radius arithmetic may be composed only when no later consumer needs that radius.
 */
function detectRegularApothemChain(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const figure = figureCapabilities(snapshot.figure),
    archive = new Map(proof.applications.map((app) => [app.id, app])),
    root = archive.get(proof.root.app);
  const base = figure?.kind === 'regular-prism' ? figure.bottom : figure?.kind === 'regular-pyramid' ? figure.base : null;
  if (
    !base ||
    ![8, 12].includes(base.length) ||
    !root ||
    !(figure?.kind === 'regular-prism'
      ? root.binding.kind === 'solid.prism-volume' || root.binding.kind === 'solid.surface-sum'
      : root.binding.kind === 'solid.pyramid-volume')
  )
    return null;
  const parents = (app: Application) =>
    app.premises.map((ref) => ({ app: archive.get(ref.app)!, claim: archive.get(ref.app)!.outputs[ref.output] }));
  const fan = parents(root).find(({ app, claim }) => claim.kind === 'polygon-area-sq' && app.binding.kind === 'area.regular-fan')?.app;
  if (fan?.binding.kind !== 'area.regular-fan' || !sameCycle(fan.binding.cycle, base)) return null;
  const triangle = parents(fan).find(({ claim }) => claim.kind === 'triangle-area-sq')?.app;
  if (triangle?.binding.kind !== 'area.base-altitude' || triangle.binding.vertex !== fan.binding.centre) return null;
  const { vertex: centre, foot } = triangle.binding,
    radius = parents(triangle).find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [centre, foot]))?.app;
  if (
    radius?.binding.kind !== 'regular.radius' ||
    radius.binding.centre !== centre ||
    radius.binding.sideMidpoint !== foot ||
    !sameCycle(radius.binding.cycle, base)
  )
    return null;
  const angle = parents(radius).find(({ claim }) => claim.kind === 'angle')?.app,
    centreProof = parents(radius).find(({ claim }) => claim.kind === 'polygon-centre')?.app;
  if (angle?.binding.kind !== 'regular.central-angle' || centreProof?.binding.kind !== 'regular.centre') return null;
  const angleClaim = angle.outputs.find((claim) => claim.kind === 'angle'),
    midpoint = snapshot.points[foot]?.definition;
  if (
    angleClaim?.target.kind !== 'rays' ||
    angleClaim.target.at !== centre ||
    !sameLine([angleClaim.target.first, angleClaim.target.second], [base[0], base[1]]) ||
    midpoint?.kind !== 'midpoint' ||
    !sameLine([midpoint.a, midpoint.b], [base[0], base[1]])
  )
    return null;
  // Every compressed metric is represented by the composed apothem formula; an independently
  // consumed circumradius needs its own explicit calculation and is outside this paragraph.
  for (const consumer of proof.applications)
    for (const ref of consumer.premises) {
      const claim = radius.outputs[ref.output];
      if (ref.app === radius.id && claim?.kind === 'length-sq' && !sameLine(claim.segment, [centre, foot])) return null;
    }
  return { root, fan, triangle, radius, angle, centre: centreProof };
}
const APOTHEM_CACHE = new WeakMap<ProofSnapshot, WeakMap<ReplayedProof, ReturnType<typeof detectRegularApothemChain>>>();
function regularApothemChain(snapshot: ProofSnapshot, proof: ReplayedProof) {
  let proofs = APOTHEM_CACHE.get(snapshot);
  if (!proofs) {
    proofs = new WeakMap();
    APOTHEM_CACHE.set(snapshot, proofs);
  }
  if (!proofs.has(proof)) proofs.set(proof, detectRegularApothemChain(snapshot, proof));
  return proofs.get(proof)!;
}
const SCHEMA_CACHE = new WeakMap<ProofSnapshot, WeakMap<ReplayedProof, NativeSchema | null>>();
/** The schema depends only on the checked proof; the render policy asks for it once per candidate block. */
function schema(snapshot: ProofSnapshot, proof: ReplayedProof): NativeSchema | null {
  let proofs = SCHEMA_CACHE.get(snapshot);
  if (!proofs) {
    proofs = new WeakMap();
    SCHEMA_CACHE.set(snapshot, proofs);
  }
  if (!proofs.has(proof)) proofs.set(proof, detectSchema(snapshot, proof));
  return proofs.get(proof)!;
}
function detectSchema(snapshot: ProofSnapshot, proof: ReplayedProof): NativeSchema | null {
  const f = figureCapabilities(snapshot.figure),
    root = proof.applications.find((app) => app.id === proof.root.app);
  if (!f || !root) return null;
  if (regularApothemChain(snapshot, proof))
    return root.binding.kind === 'solid.surface-sum' ? 'regular-prism-surface' : 'regular-base-volume';
  const count = (kind: string) => proof.applications.filter((app) => app.binding.kind === kind).length;
  if (
    f.kind === 'box' &&
    root.rule === 'solid.surface-sum' &&
    count('section.area-rectangle') === 3 &&
    count('area.native-congruent-faces') === 3
  )
    return 'box';
  if (
    f.kind === 'regular-prism' &&
    f.bottom.length === 6 &&
    count('regular.radius') === 2 &&
    count('area.equilateral') === 1 &&
    count('area.regular-fan') === 1
  ) {
    const triangle = proof.applications.find((app) => app.binding.kind === 'area.equilateral')!;
    const radii = proof.applications.filter((app) => app.binding.kind === 'regular.radius');
    const bindings = radii.map((app) => app.binding);
    if (
      !bindings.every((b) => b.kind === 'regular.radius' && b.cycle.length === 6 && !b.sideMidpoint && sameCycle(b.cycle, f.bottom)) ||
      bindings[0].kind !== 'regular.radius' ||
      bindings[1].kind !== 'regular.radius' ||
      bindings[0].centre !== bindings[1].centre ||
      !radii.every((app) => triangle.premises.some((ref) => ref.app === app.id && app.outputs[ref.output]?.kind === 'length-sq'))
    )
      return null;
    return root.rule === 'solid.prism-volume' ? 'hexagon-volume' : root.rule === 'solid.surface-sum' ? 'hexagon-surface' : null;
  }
  if (
    f.kind === 'regular-octahedron' &&
    root.rule === 'solid.octahedron-volume' &&
    count('octahedron.central-axes') === 1 &&
    count('regular.radius') === 2
  ) {
    const radii = proof.applications.filter((app) => app.binding.kind === 'regular.radius').map((app) => app.binding);
    if (
      radii[0].kind !== 'regular.radius' ||
      radii[1].kind !== 'regular.radius' ||
      radii[0].centre !== radii[1].centre ||
      !sameCycle(radii[0].cycle, radii[1].cycle)
    )
      return null;
    return 'octahedron';
  }
  if (
    f.kind === 'regular-pyramid' &&
    f.base.length === 8 &&
    root.rule === 'solid.surface-sum' &&
    count('regular.radius') === 1 &&
    count('metric.pythagoras') === 1 &&
    count('area.base-altitude') === 2 &&
    count('perpendicular.three') === 1
  ) {
    const radius = proof.applications.find((app) => app.binding.kind === 'regular.radius')!.binding;
    const perpendicular = proof.applications.find((app) => app.binding.kind === 'perpendicular.three')!.binding;
    const metric = proof.applications.find((app) => app.binding.kind === 'metric.pythagoras')!.binding;
    const fan = proof.applications.find((app) => app.binding.kind === 'area.regular-fan')?.binding;
    if (
      radius.kind !== 'regular.radius' ||
      !radius.sideMidpoint ||
      !sameCycle(radius.cycle, f.base) ||
      perpendicular.kind !== 'perpendicular.three' ||
      perpendicular.point !== f.apex ||
      perpendicular.projection !== radius.centre ||
      perpendicular.foot !== radius.sideMidpoint ||
      metric.kind !== 'metric.pythagoras' ||
      metric.at !== radius.centre ||
      !sameLine([metric.a, metric.b], [f.apex, radius.sideMidpoint]) ||
      fan?.kind !== 'area.regular-fan' ||
      fan.centre !== radius.centre ||
      !sameCycle(fan.cycle, f.base)
    )
      return null;
    const midpoint = snapshot.points[radius.sideMidpoint]?.definition;
    if (midpoint?.kind !== 'midpoint' || !sameLine([midpoint.a, midpoint.b], perpendicular.line)) return null;
    const areas = proof.applications.filter((app) => app.binding.kind === 'area.base-altitude').map((app) => app.binding);
    if (
      !areas.every(
        (b) =>
          b.kind === 'area.base-altitude' &&
          b.foot === radius.sideMidpoint &&
          [f.apex, radius.centre].includes(b.vertex) &&
          sameLine(b.triangle.filter((point) => point !== b.vertex) as [string, string], perpendicular.line),
      )
    )
      return null;
    return 'octagon-surface';
  }
  return null;
}

export function nativeSolidGroups(snapshot: ProofSnapshot, proof: ReplayedProof): readonly (readonly string[])[] | null {
  const kind = schema(snapshot, proof);
  if (!kind) return null;
  const apps = proof.applications,
    archive = new Map(apps.map((app) => [app.id, app]));
  const select = (rule: string) => apps.filter((app) => app.rule === rule);
  const root = archive.get(proof.root.app)!;
  let anchors: readonly (readonly Application[])[];
  if (kind === 'box') anchors = [apps.filter((app) => app !== root), [root]];
  else if (kind === 'regular-base-volume' || kind === 'regular-prism-surface') {
    const chain = regularApothemChain(snapshot, proof)!;
    const baseFaces = select('section.native-face').filter(
      (app) =>
        app.binding.kind === 'section.native-face' &&
        chain.radius.binding.kind === 'regular.radius' &&
        sameCycle(app.binding.cycle, chain.radius.binding.cycle),
    );
    anchors =
      kind === 'regular-base-volume'
        ? [
            [
              ...select('source.admit'),
              chain.centre,
              chain.angle,
              ...select('pyramid.stated-height'),
              ...select('pyramid.height-direction'),
            ],
            [chain.radius, ...baseFaces],
            [root],
          ]
        : [
            [...select('source.admit'), chain.centre, chain.angle],
            [chain.radius, ...baseFaces],
            [chain.fan, ...select('area.native-congruent-faces').filter((app) => app.premises.some((ref) => ref.app === chain.fan.id))],
            select('area.native-congruent-faces').filter((app) => !app.premises.some((ref) => ref.app === chain.fan.id)),
            [root],
          ];
  } else if (kind === 'hexagon-volume')
    anchors = [select('regular.radius'), [...select('area.equilateral'), ...select('area.regular-fan')], [root]];
  else if (kind === 'hexagon-surface') {
    const fan = select('area.regular-fan')[0];
    const base = select('area.native-congruent-faces').filter((app) => app.premises.some((ref) => ref.app === fan.id));
    const lateral = select('area.native-congruent-faces').filter((app) => !base.includes(app));
    anchors = [select('area.equilateral'), [fan, ...base], [...select('section.area-rectangle'), ...lateral], [root]];
  } else if (kind === 'octahedron')
    anchors = [select('section.area-rectangle'), select('octahedron.central-axes'), select('regular.radius'), [root]];
  else
    anchors = [
      [
        ...select('regular.centre'),
        ...select('regular.central-angle'),
        ...select('pyramid.stated-height'),
        ...select('projection.foot-plane'),
      ],
      select('regular.radius'),
      [...select('metric.pythagoras'), ...select('perpendicular.three')],
      [...select('area.triangle-polygon'), ...select('area.native-congruent-faces')],
      [root],
    ];
  const assigned = new Set<string>(),
    groups: string[][] = [];
  for (const targets of anchors) {
    const members = new Set<string>();
    const visit = (app: Application) => {
      if (assigned.has(app.id) || members.has(app.id)) return;
      members.add(app.id);
      app.premises.forEach((ref) => visit(archive.get(ref.app)!));
    };
    targets.forEach(visit);
    const group = apps.filter((app) => members.has(app.id));
    if (group.length) {
      groups.push(group.map((app) => app.id));
      group.forEach((app) => assigned.add(app.id));
    }
  }
  return assigned.size === apps.length ? groups : null;
}

/** Separate the base calculation, the congruent lateral faces and the final sum when the proof measures each. */
export function regularPrismSurfaceGroups(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const chain = regularApothemChain(snapshot, proof);
  return chain?.root.binding.kind === 'solid.surface-sum' ? nativeSolidGroups(snapshot, proof) : null;
}
