import { figureCapabilities } from '../rules/figureCapabilities';
/** Closed native textbook paragraphs, partitioned by the actual theorem consumers. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radEq, radFromInt, radSub } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedName, ratioSubstitutionTex, productSubstitutionTex, quotientSubstitutionTex, substitutedTerm } from '../helpers';
import { createMathNames, type MathApplicationContext, type MathFragment } from '../templates/math';
import { sectionPointLabelBound } from '../templates/sectionIncidence';
import { solidIdentityFold } from '../templates/solidMeasures';

type NativeSchema =
  'box' | 'hexagon-volume' | 'hexagon-surface' | 'octahedron' | 'octagon-surface' | 'regular-base-volume' | 'regular-prism-surface';
type Length = Extract<Claim, { kind: 'length-sq' }>;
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

const OCTAGON_ALTITUDE_NOTE =
  '{{0}} ⟂ основанию, поэтому {{0}} ⟂ {{1}}; по Пифагору находим {{2}}. {{1}} — проекция {{2}} и {{1}} ⟂ {{3}}, поэтому по теореме о трёх перпендикулярах {{2}} ⟂ {{3}}.';
const OCTAGON_HEIGHT_NOTE = 'Высота {{0}} перпендикулярна основанию, а {{1}} — её основание.';
const BOX_NOTE =
  'Грани прямоугольного параллелепипеда — прямоугольники. Их площади равны произведениям смежных сторон; противоположные грани попарно равны.';
const HEXAGON_AREA_NOTE =
  'Радиусы к соседним вершинам равны и образуют угол 60°, поэтому центральный треугольник равносторонний. Его площадь равна √3/4 квадрата стороны.';
const OCTAGON_RADIUS_NOTE =
  'В центральном равнобедренном треугольнике применяем теорему косинусов. Медиана к стороне — высота; по Пифагору вычитаем квадрат половины стороны из квадрата радиуса.';
const BASE_FAN_NOTE =
  'Доказанный центр разбивает основание на равные треугольники с общей высотой к сторонам. Площадь основания равна числу сторон, умноженному на площадь одного треугольника.';
const PRISM_VOLUME_NOTE =
  'В прямой призме боковое ребро перпендикулярно основанию. Объём равен произведению доказанной площади основания на длину этого ребра.';
const PYRAMID_VOLUME_NOTE =
  'Площадь основания и длина перпендикулярной ему высоты доказаны. Объём всей пирамиды равен трети их произведения.';
const CENTRAL_ANGLE_NOTE = 'Равные центральные углы делят 360° на {{0}} частей; берём угол не более 180°.';

/** Equal literal dimensions share one displayed equality chain. */
function boxSourceFamilies(app: Application, apps: readonly Application[]) {
  return app.outputs
    .filter((claim): claim is Length => claim.kind === 'length-sq')
    .flatMap((claim) => {
      const sources = apps
        .filter((member) => member.rule === 'source.admit')
        .flatMap((member) =>
          member.outputs.filter((output): output is Length => output.kind === 'length-sq').map((output) => ({ member, output })),
        )
        .filter(({ output }) => radEq(output.value, claim.value));
      return sources[0]?.member === app ? [{ value: claim.value, segments: sources.map(({ output }) => output.segment) }] : [];
    });
}

/** The compact rectangle paragraph prints each product once and shares its source reason. */
export function nativeBoxFragmentProfile(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof, apps: readonly Application[]) {
  if (schema(snapshot, proof) !== 'box') return null;
  const bound = Math.max(...(['ru', 'en'] as const).map((locale) => tr(BOX_NOTE, [], locale).length));
  switch (app.binding.kind) {
    case 'source.admit':
      return { rows: boxSourceFamilies(app, apps).length, notes: 0 };
    case 'definition.native-rectangle':
      return { rows: 0, notes: apps.find((member) => member.rule === 'definition.native-rectangle') === app ? bound : 0 };
    case 'section.area-rectangle':
      return { rows: 2, notes: apps.some((member) => member.rule === 'definition.native-rectangle') ? 0 : bound };
    case 'area.native-congruent-faces':
      return { rows: 0, notes: 0 };
    default:
      return null;
  }
}

/** Hexagon paragraphs own the shared source and central-triangle explanations they print. */
export function nativeHexagonFragmentProfile(app: Application, snapshot: ProofSnapshot, proof: ReplayedProof) {
  const kind = schema(snapshot, proof);
  if (kind !== 'hexagon-volume' && kind !== 'hexagon-surface') return null;
  const bound = (note: string) => Math.max(...(['ru', 'en'] as const).map((locale) => tr(note, [], locale).length));
  if (app.rule === 'source.admit' || app.rule === 'definition.prism') return { notes: 0 };
  if (kind === 'hexagon-surface' && app.rule === 'regular.radius') return { notes: 0 };
  if (kind === 'hexagon-surface' && app.rule === 'area.equilateral') return { rows: 2, notes: bound(HEXAGON_AREA_NOTE) };
  if (app.rule === 'solid.prism-volume') return { notes: bound(PRISM_VOLUME_NOTE) };
  return null;
}

/** Both checked square half-diagonals share their identical arithmetic, with both named results. */
export function nativeOctahedronFragmentProfile(
  app: Application,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  apps: readonly Application[],
) {
  if (schema(snapshot, proof) !== 'octahedron' || app.rule !== 'regular.radius') return null;
  const pair = equalOctahedronRadii(proof, apps);
  return !pair ? null : pair.radii[0] === app ? { rows: 3 } : { rows: 0, notes: 0 };
}

/** Envelopes follow the same checked companions as the compact octagonal argument. */
export function nativeOctagonFragmentProfile(
  app: Application,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  apps: readonly Application[],
) {
  if (schema(snapshot, proof) !== 'octagon-surface') return null;
  const b = app.binding,
    hasPerpendicular = apps.some((member) => member.rule === 'perpendicular.three'),
    hasMetric = apps.some((member) => member.rule === 'metric.pythagoras'),
    hasFan = apps.some((member) => member.rule === 'area.regular-fan'),
    point = (id: string) => 'x'.repeat(sectionPointLabelBound(snapshot, id)),
    line = (a: string, c: string) => point(a) + point(c),
    bound = (note: string, args: string[] = []) => Math.max(...(['ru', 'en'] as const).map((locale) => tr(note, args, locale).length));
  switch (b.kind) {
    case 'source.admit':
      return { notes: 0 };
    case 'regular.central-angle':
      return { notes: bound(CENTRAL_ANGLE_NOTE, [String(b.cycle.length)]) };
    case 'pyramid.height-direction':
      return { notes: bound(OCTAGON_HEIGHT_NOTE, [line(b.apex, b.centre), point(b.centre)]) };
    case 'projection.foot-plane':
      return hasPerpendicular || apps.some((member) => member.rule === 'pyramid.height-direction') ? { rows: 0, notes: 0 } : null;
    case 'regular.radius':
      return { rows: 5, notes: bound(OCTAGON_RADIUS_NOTE) };
    case 'metric.pythagoras':
      return { rows: 3, ...(hasPerpendicular ? { notes: 0 } : {}) };
    case 'perpendicular.plane-direction':
    case 'projection.foot-line':
      return hasPerpendicular ? { notes: 0 } : null;
    case 'perpendicular.three':
      return hasMetric
        ? {
            rows: 3,
            notes: bound(OCTAGON_ALTITUDE_NOTE, [
              line(b.point, b.projection),
              line(b.projection, b.foot),
              line(b.point, b.foot),
              line(...b.line),
            ]),
          }
        : null;
    case 'area.base-altitude':
      return hasFan ? { rows: 3, notes: bound(BASE_FAN_NOTE) } : null;
    case 'area.regular-fan':
      return apps.some((member) => member.rule === 'area.base-altitude' && app.premises.some((ref) => ref.app === member.id))
        ? { notes: 0 }
        : null;
    default:
      return null;
  }
}

/** Whole-body identity keeps its producer's actual named height reasons, including renamed vertices. */
export function nativeTetrahedronFragmentProfile(
  app: Application,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
): { rows?: number; notes?: number } | null {
  // The figure decides first: every candidate block of every proof asks, and few figures are tetrahedra.
  if (figureCapabilities(snapshot.figure)?.kind !== 'regular-tetrahedron') return null;
  const root = proof.applications.find((member) => member.id === proof.root.app),
    parent = root && proof.applications.find((member) => member.id === root.premises[0]?.app);
  if (!root || !parent || !solidIdentityFold(root, proof, [parent, root])) return null;
  const point = (id: string) => 'x'.repeat(sectionPointLabelBound(snapshot, id)),
    line = (ends: readonly string[]) => ends.map(point).join(''),
    bound = (source: string, args: string[]) => Math.max(...(['ru', 'en'] as const).map((locale) => tr(source, args, locale).length)),
    b = app.binding;
  if (app === parent && b.kind === 'volume.base-height')
    return {
      notes: bound(
        'К плоскости основания {{0}} проведена доказанная высота {{1}}. Объём пирамиды равен трети произведения площади основания на эту высоту.',
        [line(b.base), line([b.apex, b.foot])],
      ),
    };
  if (b.kind === 'perpendicular.plane-direction')
    return {
      // The shared mathematical template states the reason in this wording.
      notes: bound('{{0}} ⟂ {{1}}: перпендикуляр к плоскости перпендикулярен её прямым.', [line(b.normal), line(b.line)]),
    };
  return null;
}

/** Bounds for the actual composed fragments, not a reduced count of their checked applications. */
export function nativeApothemFragmentProfile(
  app: Application,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  apps: readonly Application[],
) {
  const chain = regularApothemChain(snapshot, proof);
  if (!chain) return null;
  const bound = (source: string, args: string[] = []) =>
    Math.max(...(['ru', 'en'] as const).map((locale) => tr(source, args, locale).length));
  switch (app.binding.kind) {
    case 'source.admit':
    case 'definition.prism':
      return { notes: 0 };
    case 'regular.central-angle':
      return app === chain.angle ? { notes: bound(CENTRAL_ANGLE_NOTE, [String(app.binding.cycle.length)]) } : null;
    case 'regular.radius':
      return app === chain.radius ? { rows: 5, notes: bound(OCTAGON_RADIUS_NOTE) } : null;
    case 'area.base-altitude':
      // The substitution/result equality chain can occupy two physical rows.
      return app === chain.triangle ? { rows: 3, notes: bound(BASE_FAN_NOTE) } : null;
    case 'area.regular-fan':
      return app === chain.fan && apps.includes(chain.triangle) ? { notes: 0 } : null;
    case 'solid.prism-volume':
      return { rows: 3, notes: bound(PRISM_VOLUME_NOTE) };
    case 'solid.pyramid-volume':
      return { rows: 3, notes: bound(PYRAMID_VOLUME_NOTE) };
    default:
      return null;
  }
}

function equalOctahedronRadii(proof: ReplayedProof, apps: readonly Application[]) {
  const radii = apps.filter((member) => member.binding.kind === 'regular.radius');
  if (radii.length !== 2) return null;
  const archive = new Map(proof.applications.map((member) => [member.id, member])),
    bindings = radii.map((member) => member.binding),
    values = radii.map((member) => member.outputs.find((claim): claim is Length => claim.kind === 'length-sq')),
    sides = radii.map((member) =>
      member.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]).find((claim): claim is Length => claim.kind === 'length-sq'),
    );
  if (bindings[0].kind !== 'regular.radius') return null;
  const centre = bindings[0].centre;
  if (
    !bindings.every((binding) => binding.kind === 'regular.radius' && binding.cycle.length === 4 && binding.centre === centre) ||
    !values[0] ||
    !values[1] ||
    !sides[0] ||
    !sides[1] ||
    !radEq(sides[0].value, sides[1].value) ||
    !radEq(values[0].value, values[1].value)
  )
    return null;
  return { radii, segments: [values[0].segment, values[1].segment] };
}

/** Reuse only relations established by the matched native theorem paragraphs. */
export function nativeMathPresentation(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  app: Application,
  context: MathApplicationContext,
): MathApplicationContext['presentation'] {
  const kind = schema(snapshot, proof),
    b = app.binding;
  if (kind === 'hexagon-surface' && b.kind === 'area.equilateral') return { establishedEqualSides: true };
  if (
    (kind === 'octagon-surface' || regularApothemChain(snapshot, proof)?.triangle === app) &&
    b.kind === 'area.base-altitude' &&
    context.block.applications.some((member) => member.rule === 'area.regular-fan')
  )
    return { establishedAltitude: true };
  if (kind === 'octahedron' && b.kind === 'regular.radius') {
    const pair = equalOctahedronRadii(proof, context.block.applications);
    if (pair?.radii[0] === app) return { equalRadiusSegments: pair.segments };
  }
  return undefined;
}

/** Every override keeps the original application's semantic cues and point-access checks. */
export function compactNativeFragment(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  app: Application,
  context: MathApplicationContext,
  fragment: MathFragment,
): MathFragment {
  const kind = schema(snapshot, proof);
  if (!kind) return fragment;
  const apps = context.block.applications,
    b = app.binding;
  const archive = new Map(proof.applications.map((member) => [member.id, member]));
  const inputs = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]);
  const names = createMathNames(context.naming, context.onUse),
    { line, tex, plain } = names;
  const first = (rule: string) => apps.find((member) => member.rule === rule) === app;
  let lines = fragment.lines,
    notes = fragment.notes,
    title = fragment.title;
  if (b.kind === 'source.admit') {
    notes = [];
    if (kind === 'box') {
      lines = boxSourceFamilies(app, apps).map(({ value, segments }) => `${segments.map(line).join('=')}=${rootValue(value).tex}`);
    }
  }
  if (kind === 'box') {
    if (b.kind !== 'solid.surface-sum') title = tr('Площади прямоугольных граней');
    if (b.kind === 'definition.native-rectangle') {
      lines = [];
      notes = first('definition.native-rectangle') ? [tr(BOX_NOTE)] : [];
    }
    if (b.kind === 'section.area-rectangle') {
      const sides = inputs.filter((claim): claim is Length => claim.kind === 'length-sq');
      const area = app.outputs.find((claim) => claim.kind === 'polygon-area-sq')!;
      const label = `S_{${b.cycle.map(tex).join('')}}`;
      lines = [
        `${label}=${line(sides[0].segment)}\\cdot ${line(sides[1].segment)}`,
        `${label}=${productSubstitutionTex(sides.map((side) => rootValue(side.value)))}=${rootValue(area.value).tex}`,
      ];
      notes = apps.some((member) => member.rule === 'definition.native-rectangle') ? [] : [tr(BOX_NOTE)];
    }
    if (b.kind === 'area.native-congruent-faces') {
      lines = [];
      notes = [];
    }
  }
  if (kind === 'hexagon-volume' || kind === 'hexagon-surface') {
    if (b.kind === 'definition.prism') notes = [];
    if (b.kind === 'solid.prism-volume') notes = [tr(PRISM_VOLUME_NOTE)];
    if (kind === 'hexagon-surface' && b.kind === 'regular.radius') notes = [];
    if (kind === 'hexagon-surface' && b.kind === 'area.equilateral') {
      notes = [tr(HEXAGON_AREA_NOTE)];
    }
  }
  if (kind === 'octahedron' && b.kind === 'regular.radius') {
    title = tr('Высоты двух пирамид');
    const pair = equalOctahedronRadii(proof, context.block.applications);
    if (pair && pair.radii[0] !== app) {
      lines = [];
      notes = [];
    }
  }
  if (kind === 'regular-base-volume') {
    if (b.kind === 'definition.prism') notes = [];
    if (b.kind === 'solid.prism-volume' || b.kind === 'solid.pyramid-volume') {
      // Its two geometric hypotheses are already established by the right-prism definition
      // and source base incidences; keep the complete formula/substitution/result calculation.
      const area = inputs.find((claim) => claim.kind === 'polygon-area-sq')!,
        height = inputs.at(-1),
        output = app.outputs.find((claim) => claim.kind === 'solid-volume-sq');
      if (height?.kind !== 'length-sq' || !output) throw Error('Missing checked prism volume operands');
      lines = [
        `V=${b.kind === 'solid.pyramid-volume' ? '\\dfrac13 ' : ''}S_{${abbreviatedName(b.base.map(tex))}}\\cdot ${line(height.segment)}`,
        `V=${b.kind === 'solid.pyramid-volume' ? ratioSubstitutionTex([rootValue(area.value), rootValue(height.value)], exactValue(radFromInt(3))) : productSubstitutionTex([rootValue(area.value), rootValue(height.value)])}`,
        `V=${rootValue(output.value).tex}`,
      ];
      notes = [tr(b.kind === 'solid.pyramid-volume' ? PYRAMID_VOLUME_NOTE : PRISM_VOLUME_NOTE)];
    }
  }
  if (kind === 'octagon-surface' || kind === 'regular-base-volume' || kind === 'regular-prism-surface') {
    const sharedPerpendicular = apps.some((member) => member.rule === 'perpendicular.three');
    if (
      kind === 'octagon-surface' &&
      b.kind === 'projection.foot-plane' &&
      (sharedPerpendicular || apps.some((member) => member.rule === 'pyramid.height-direction'))
    ) {
      lines = [];
      notes = [];
    }
    if (b.kind === 'regular.central-angle' && (kind === 'octagon-surface' || regularApothemChain(snapshot, proof)?.angle === app)) {
      notes = [tr(CENTRAL_ANGLE_NOTE, [String(b.cycle.length)])];
      if (kind === 'regular-base-volume' || kind === 'regular-prism-surface') title = tr('Центр основания {{0}}', [plain(b.centre)]);
    }
    if (kind === 'octagon-surface' && b.kind === 'pyramid.height-direction')
      notes = [tr(OCTAGON_HEIGHT_NOTE, [names.plainLine(b.apex, b.centre), plain(b.centre)])];
    if (b.kind === 'regular.radius' && (kind === 'octagon-surface' || regularApothemChain(snapshot, proof)?.radius === app)) {
      if (kind === 'regular-base-volume' || kind === 'regular-prism-surface') title = tr('Радиус вписанной окружности основания');
      const side = inputs.find((claim): claim is Length => claim.kind === 'length-sq')!;
      const angle = inputs.find((claim) => claim.kind === 'angle')!;
      const output = app.outputs.find(
        (claim): claim is Length => claim.kind === 'length-sq' && !!b.sideMidpoint && claim.segment.includes(b.sideMidpoint),
      )!;
      if (!b.sideMidpoint || angle.target.kind !== 'rays' || !output) throw Error('Missing checked octagonal apothem operands');
      const r = line([b.centre, b.sideMidpoint]),
        a = line(side.segment),
        central = `\\angle ${tex(angle.target.first)}${tex(angle.target.at)}${tex(angle.target.second)}`;
      const cosine = rootValue(angle.value.cosSquared);
      const cosineTex = angle.value.cosSign < 0 ? `\\left(-${cosine.tex}\\right)` : cosine.tex;
      lines = [
        `${r}\\perp ${a}`,
        `${r}^{2}=\\dfrac{${a}^{2}}{2\\cdot(1-\\cos ${central})}-\\dfrac{${a}^{2}}4`,
        `${r}^{2}=${quotientSubstitutionTex([substitutedTerm(side.value)], ['2', `\\left(1-${cosineTex}\\right)`])}-${valueInContextTex(exactValue(radSub(app.outputs.find((claim): claim is Length => claim.kind === 'length-sq' && claim.segment.includes(b.vertex))!.value, output.value)), 'subtrahend')}`,
        `${r}^{2}=${radToTex(output.value)}`,
        `${r}=${rootValue(output.value).tex}`,
      ];
      notes = [tr(OCTAGON_RADIUS_NOTE)];
    }
    if (kind === 'octagon-surface' && b.kind === 'metric.pythagoras') {
      const sides = inputs.filter((claim): claim is Length => claim.kind === 'length-sq'),
        output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq')!;
      const label = line(output.segment);
      lines = [
        `${label}^{2}=${line(sides[0].segment)}^{2}+${line(sides[1].segment)}^{2}`,
        `${label}^{2}=${sides.map((side) => valueInContextTex(exactValue(side.value), 'factor')).join('+')}=${radToTex(output.value)}`,
        `${label}=${rootValue(output.value).tex}`,
      ];
    }
    if (
      kind === 'octagon-surface' &&
      sharedPerpendicular &&
      ['perpendicular.plane-direction', 'projection.foot-line', 'metric.pythagoras'].includes(b.kind)
    )
      notes = [];
    if (kind === 'octagon-surface' && b.kind === 'perpendicular.three' && apps.some((member) => member.rule === 'metric.pythagoras'))
      notes = [
        tr(OCTAGON_ALTITUDE_NOTE, [
          names.plainLine(b.point, b.projection),
          names.plainLine(b.projection, b.foot),
          names.plainLine(b.point, b.foot),
          names.plainLine(...b.line),
        ]),
      ];
    const hasFan = apps.some((member) => member.rule === 'area.regular-fan');
    if (
      hasFan &&
      b.kind === 'area.base-altitude' &&
      (kind === 'octagon-surface' || regularApothemChain(snapshot, proof)?.triangle === app)
    ) {
      notes = [tr(BASE_FAN_NOTE)];
    }
    if (
      hasFan &&
      b.kind === 'area.regular-fan' &&
      (kind === 'octagon-surface' || regularApothemChain(snapshot, proof)?.fan === app) &&
      apps.some((member) => member.rule === 'area.base-altitude' && app.premises.some((ref) => ref.app === member.id))
    )
      notes = [];
  }
  return { ...fragment, title, lines, notes, uses: [...fragment.uses, ...names.uses()] };
}
