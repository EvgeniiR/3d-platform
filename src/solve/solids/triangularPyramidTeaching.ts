/** The direct base-inradius → lateral-altitude argument uses its actual checked consumers. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootValue } from '../../math/format';
import { radFromInt } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { ratioSubstitutionTex } from '../helpers';
import { sectionPointLabelBound } from '../templates/sectionIncidence';
import { createMathNames, type MathApplicationContext, type MathFragment } from '../templates/math';

type Length = Extract<Claim, { kind: 'length-sq' }>;
const sameLine = (a: readonly [string, string], b: readonly [string, string]) =>
  stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
const sameCycle = (a: readonly string[], b: readonly string[]) =>
  factKey({ kind: 'regular-polygon', cycle: a }) === factKey({ kind: 'regular-polygon', cycle: b });
function detectChain(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const figure = snapshot.figure,
    archive = new Map(proof.applications.map((app) => [app.id, app])),
    root = archive.get(proof.root.app);
  if (figure?.kind !== 'regular-pyramid' || figure.base.length !== 3 || root?.binding.kind !== 'solid.surface-sum') return null;
  const parents = (app: Application) =>
    app.premises.map((ref) => ({ app: archive.get(ref.app)!, claim: archive.get(ref.app)!.outputs[ref.output] }));
  const transfer = parents(root)
    .map(({ app }) => app)
    .find((app) => app.binding.kind === 'area.native-congruent-faces');
  const polygon = transfer && parents(transfer)[0]?.app,
    area = polygon && parents(polygon)[0]?.app;
  if (
    polygon?.binding.kind !== 'area.triangle-polygon' ||
    area?.binding.kind !== 'area.base-altitude' ||
    area.binding.vertex !== figure.apex
  )
    return null;
  const b = area.binding,
    metric = parents(area).find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [b.vertex, b.foot]))?.app,
    perpendicular = parents(area).find(({ claim }) => claim.kind === 'orthogonal-directions')?.app;
  if (
    metric?.binding.kind !== 'metric.pythagoras' ||
    perpendicular?.binding.kind !== 'perpendicular.three' ||
    perpendicular.binding.point !== figure.apex ||
    perpendicular.binding.foot !== b.foot ||
    perpendicular.binding.projection !== metric.binding.at
  )
    return null;
  const centre = metric.binding.at,
    radius = parents(metric).find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [centre, b.foot]))?.app,
    height = parents(metric).find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [centre, figure.apex]))?.app;
  if (
    radius?.binding.kind !== 'regular.radius' ||
    radius.binding.centre !== centre ||
    radius.binding.sideMidpoint !== b.foot ||
    !sameCycle(radius.binding.cycle, figure.base) ||
    height?.binding.kind !== 'pyramid.stated-height'
  )
    return null;
  const centreApp = parents(radius).find(({ claim }) => claim.kind === 'polygon-centre')?.app;
  if (centreApp?.binding.kind !== 'regular.centre' || centreApp.binding.medianMidpoint !== b.foot) return null;
  const definition = snapshot.points[centre]?.definition;
  if (definition?.kind !== 'division' || definition.b !== b.foot) return null;
  const baseArea = proof.applications.find(
    (app) => app.binding.kind === 'area.equilateral' && sameCycle(app.binding.triangle, figure.base),
  );
  if (!baseArea) return null;
  for (const consumer of proof.applications)
    for (const ref of consumer.premises) {
      const claim = radius.outputs[ref.output];
      if (ref.app === radius.id && claim?.kind === 'length-sq' && !sameLine(claim.segment, [centre, b.foot])) return null;
    }
  const footPlane = parents(perpendicular).find(({ claim }) => claim.kind === 'foot-plane')?.app,
    footLine = parents(perpendicular).find(({ claim }) => claim.kind === 'foot-line')?.app;
  if (footPlane?.binding.kind !== 'projection.foot-plane' || footLine?.binding.kind !== 'projection.foot-line') return null;
  const midpoint = parents(radius).find(({ claim }) => claim.kind === 'division' && claim.point === b.foot)?.app,
    division = parents(centreApp).find(({ claim }) => claim.kind === 'division' && claim.point === centre)?.app,
    right = parents(metric).find(({ claim }) => claim.kind === 'orthogonal-directions')?.app;
  if (
    midpoint?.binding.kind !== 'construction.midpoint' ||
    division?.binding.kind !== 'construction.division' ||
    right?.binding.kind !== 'perpendicular.plane-direction' ||
    !sameLine(right.binding.normal, [figure.apex, centre]) ||
    !sameLine(right.binding.line, [centre, b.foot]) ||
    right.binding.plane !== height.binding.base
  )
    return null;
  const normal = parents(right).find(({ app }) => app.binding.kind === 'pyramid.height-direction')?.app;
  if (
    normal?.binding.kind !== 'pyramid.height-direction' ||
    normal.binding.apex !== figure.apex ||
    normal.binding.centre !== centre ||
    normal.binding.base !== height.binding.base ||
    !parents(footPlane).some(({ app }) => app === normal)
  )
    return null;
  // These exact producers are narrated by the named midpoint/centroid and SO/OM/SM notes.
  // An additional producer keeps its original explanation even in a bounded fallback block.
  const subsumedNotes = new Set([
    midpoint,
    division,
    centreApp,
    height,
    normal,
    right,
    metric,
    ...[radius, baseArea].flatMap((consumer) =>
      parents(consumer)
        .filter(({ app }) => app.binding.kind === 'source.admit')
        .map(({ app }) => app),
    ),
  ]);
  return { root, transfer: transfer!, area, metric, perpendicular, radius, height, baseArea, footPlane, footLine, subsumedNotes };
}
const CACHE = new WeakMap<ProofSnapshot, WeakMap<ReplayedProof, ReturnType<typeof detectChain>>>();
function chain(snapshot: ProofSnapshot, proof: ReplayedProof) {
  let proofs = CACHE.get(snapshot);
  if (!proofs) {
    proofs = new WeakMap();
    CACHE.set(snapshot, proofs);
  }
  if (!proofs.has(proof)) proofs.set(proof, detectChain(snapshot, proof));
  return proofs.get(proof)!;
}
export function triangularPyramidGroups(snapshot: ProofSnapshot, proof: ReplayedProof): readonly (readonly string[])[] | null {
  const c = chain(snapshot, proof);
  if (!c) return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    assigned = new Set<string>(),
    groups: string[][] = [];
  for (const anchors of [[c.radius], [c.metric, c.perpendicular], [c.transfer], [c.baseArea, c.root]]) {
    const members = new Set<string>();
    const visit = (app: Application) => {
      if (assigned.has(app.id) || members.has(app.id)) return;
      members.add(app.id);
      app.premises.forEach((ref) => visit(archive.get(ref.app)!));
    };
    anchors.forEach(visit);
    const group = proof.applications.filter((app) => members.has(app.id)).map((app) => app.id);
    group.forEach((id) => assigned.add(id));
    if (group.length) groups.push(group);
  }
  return assigned.size === proof.applications.length ? groups : null;
}
const CONSTRUCTION_NOTE =
  'Построим {{0}} — середину {{1}}, затем {{2}} на медиане {{3}} в отношении 2 : 1 от вершины. {{2}} — центр равностороннего основания. Медиана — высота; до стороны остаётся её треть. По теореме Пифагора находим {{4}}.';
const ALTITUDE_NOTE =
  '{{0}} ⟂ основанию, поэтому {{0}} ⟂ {{1}}; по теореме Пифагора находим {{2}}. {{1}} — проекция {{2}} и {{1}} ⟂ {{3}}, поэтому по теореме о трёх перпендикулярах {{2}} ⟂ {{3}}.';
function noteArgs(
  snapshot: ProofSnapshot,
  c: NonNullable<ReturnType<typeof chain>>,
  plain: (id: string) => string,
  line: (a: string, b: string) => string,
) {
  const r = c.radius.binding,
    p = c.perpendicular.binding;
  if (r.kind !== 'regular.radius' || !r.sideMidpoint || p.kind !== 'perpendicular.three') throw Error('Missing direct pyramid operands');
  const d = snapshot.points[r.centre].definition;
  if (d.kind !== 'division') throw Error('Missing centroid definition');
  return {
    construction: [plain(r.sideMidpoint), line(...p.line), plain(r.centre), line(d.a, d.b), line(r.centre, r.sideMidpoint)],
    altitude: [line(p.point, p.projection), line(p.projection, p.foot), line(p.point, p.foot), line(...p.line)],
  };
}
/** A companion in the same paragraph can own a fragment's explanation. */
function noteSubsumed(app: Application, c: NonNullable<ReturnType<typeof chain>>, apps: readonly Application[]): boolean {
  if (!c.subsumedNotes.has(app)) return false;
  if (['construction.midpoint', 'construction.division', 'regular.centre'].includes(app.rule)) return apps.includes(c.radius);
  if (app.rule === 'source.admit') return apps.includes(c.radius) || apps.includes(c.baseArea);
  return apps.includes(c.perpendicular);
}

export function triangularPyramidProfile(
  app: Application,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  apps: readonly Application[] = proof.applications,
) {
  const c = chain(snapshot, proof);
  if (!c) return null;
  const point = (id: string) => 'x'.repeat(sectionPointLabelBound(snapshot, id)),
    args = noteArgs(snapshot, c, point, (a, b) => point(a) + point(b)),
    bound = (source: string, values: string[]) => Math.max(...(['ru', 'en'] as const).map((locale) => tr(source, values, locale).length));
  if (app === c.radius) return { rows: 4, notes: bound(CONSTRUCTION_NOTE, args.construction) };
  if (app === c.perpendicular) return { rows: 1, notes: bound(ALTITUDE_NOTE, args.altitude) };
  if (app === c.area) return { rows: 3 };
  if ((app === c.footPlane || app === c.footLine) && apps.includes(c.perpendicular)) return { rows: 0, notes: 0 };
  if (noteSubsumed(app, c, apps)) return { notes: 0 };
  return null;
}
export function triangularPyramidPresentation(
  app: Application,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
): MathApplicationContext['presentation'] {
  return chain(snapshot, proof)?.area === app ? { establishedAltitude: true } : undefined;
}
export function compactTriangularPyramid(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  app: Application,
  context: MathApplicationContext,
  fragment: MathFragment,
): MathFragment {
  const c = chain(snapshot, proof);
  if (!c) return fragment;
  const names = createMathNames(context.naming, context.onUse),
    args = () => noteArgs(snapshot, c, names.plain, (a, b) => names.plainLine(a, b));
  let lines = fragment.lines,
    notes = fragment.notes,
    title = fragment.title;
  if (app === c.radius && app.binding.kind === 'regular.radius' && app.binding.sideMidpoint) {
    const b = app.binding,
      archive = new Map(proof.applications.map((member) => [member.id, member])),
      side = app.premises
        .map((ref) => archive.get(ref.app)!.outputs[ref.output])
        .find((claim): claim is Length => claim.kind === 'length-sq')!,
      output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq' && claim.segment.includes(b.sideMidpoint!))!,
      r = names.line([b.centre, b.sideMidpoint!]),
      a = names.line(side.segment);
    lines = [
      `${r}\\perp ${a}`,
      `${r}^{2}=\\dfrac19\\cdot\\left(${a}^{2}-\\dfrac{${a}^{2}}4\\right)`,
      `${r}^{2}=\\dfrac19\\cdot\\left(${radToTex(side.value)}-${ratioSubstitutionTex([exactValue(side.value)], exactValue(radFromInt(4)))}\\right)=${radToTex(output.value)}`,
      `${r}=${rootValue(output.value).tex}`,
    ];
    notes = [tr(CONSTRUCTION_NOTE, args().construction)];
    title = tr('Радиус вписанной окружности основания');
  }
  if (app === c.perpendicular && app.binding.kind === 'perpendicular.three') {
    const b = app.binding;
    lines = [`${names.line([b.point, b.foot])}\\perp ${names.line(b.line)}`];
    notes = [tr(ALTITUDE_NOTE, args().altitude)];
  }
  if ((app === c.footPlane || app === c.footLine) && context.block.applications.includes(c.perpendicular)) {
    lines = [];
    notes = [];
  }
  if (noteSubsumed(app, c, context.block.applications)) notes = [];
  return { ...fragment, title, lines, notes, uses: [...fragment.uses, ...names.uses()] };
}
