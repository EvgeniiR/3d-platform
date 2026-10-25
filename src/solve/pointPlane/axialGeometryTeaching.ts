/** A median section, its perpendicular foot, its length, then affine distance transfer. */
import { tr } from '../../i18n/messages';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Application, AppId, LineRef, RenderBlock, ReplayedProof, RuleBinding } from '../claim/types';
import { consumedSlots, formulaProfile } from '../templates/math';
import { givenLengthRows } from '../templates/givenLengths';
import { segmentLengthsTitle } from '../helpers';

type Bound<K extends RuleBinding['kind']> = Application & { readonly binding: Extract<RuleBinding, { kind: K }> };
interface AxialGeometryTeaching {
  readonly midpoint: Bound<'construction.midpoint'>;
  readonly centre: Bound<'construction.division'>;
  readonly radius: Bound<'regular.radius'>;
  readonly height: Bound<'pyramid.height-direction'>;
  readonly section: Bound<'perpendicular.two-directions'>;
  readonly foot: Bound<'construction.foot-line'>;
  readonly face: Bound<'perpendicular.two-directions'>;
  readonly stages: readonly (readonly AppId[])[];
}
const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));

/** Recognize the checked dependency chain, independently of task IDs, names, dimensions and discovery order. */
export function axialGeometryTeaching(proof: ReplayedProof): AxialGeometryTeaching | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'distance.affine-scale') return null;
  const target = root.binding;
  const foot = proof.applications.find(
    (app): app is Bound<'construction.foot-line'> => app.binding.kind === 'construction.foot-line' && app.binding.point === target.point,
  );
  if (!foot) return null;
  const radius = proof.applications.find(
    (app): app is Bound<'regular.radius'> =>
      app.binding.kind === 'regular.radius' &&
      app.binding.cycle.length === 3 &&
      app.binding.centre === target.point &&
      !!app.binding.sideMidpoint &&
      foot.binding.line.includes(app.binding.sideMidpoint),
  );
  if (!radius) return null;
  const midpoint = proof.applications.find(
    (app): app is Bound<'construction.midpoint'> =>
      app.binding.kind === 'construction.midpoint' && app.binding.point === radius.binding.sideMidpoint,
  );
  const centre = proof.applications.find(
    (app): app is Bound<'construction.division'> =>
      app.binding.kind === 'construction.division' &&
      app.binding.point === radius.binding.centre &&
      midpoint !== undefined &&
      [app.binding.a, app.binding.b].includes(midpoint.binding.point),
  );
  if (!midpoint || !centre) return null;
  const side: LineRef = [midpoint.binding.a, midpoint.binding.b];
  const apex = foot.binding.line.find((point) => point !== midpoint.binding.point);
  if (!apex) return null;
  const height = proof.applications.find(
    (app): app is Bound<'pyramid.height-direction'> =>
      app.binding.kind === 'pyramid.height-direction' && app.binding.centre === radius.binding.centre && app.binding.apex === apex,
  );
  const section = proof.applications.find(
    (app): app is Bound<'perpendicular.two-directions'> =>
      app.binding.kind === 'perpendicular.two-directions' &&
      sameLine(app.binding.line, side) &&
      app.binding.intersection === radius.binding.centre &&
      [app.binding.first, app.binding.second].some((line) => sameLine(line, [apex, radius.binding.centre])) &&
      [app.binding.first, app.binding.second].some((line) => sameLine(line, [radius.binding.centre, midpoint.binding.point])),
  );
  const face = proof.applications.find(
    (app): app is Bound<'perpendicular.two-directions'> =>
      app.binding.kind === 'perpendicular.two-directions' &&
      app.binding.plane === target.plane &&
      sameLine(app.binding.line, [radius.binding.centre, foot.binding.foot]) &&
      [app.binding.first, app.binding.second].some((line) => sameLine(line, side)) &&
      [app.binding.first, app.binding.second].some((line) => sameLine(line, foot.binding.line)),
  );
  const distance = proof.applications.find(
    (app): app is Bound<'distance.perpendicular'> =>
      app.binding.kind === 'distance.perpendicular' &&
      app.binding.point === radius.binding.centre &&
      app.binding.foot === foot.binding.foot &&
      app.binding.plane === target.plane,
  );
  const altitude = proof.applications.find(
    (app) =>
      app.binding.kind === 'metric.right-triangle-altitude' &&
      app.binding.at === radius.binding.centre &&
      app.binding.foot === foot.binding.foot &&
      sameLine([app.binding.a, app.binding.b], foot.binding.line),
  );
  const metric = proof.applications.find(
    (app) =>
      app.binding.kind === 'metric.pythagoras' &&
      app.binding.at === radius.binding.centre &&
      sameLine([app.binding.a, app.binding.b], foot.binding.line),
  );
  if (!height || !section || !face || !distance || !altitude || !metric) return null;
  // Each stage takes the full immutable premise ancestry of its mathematical conclusion.
  // Shared applications stay in their first stage; no premise is omitted or reassigned.
  const assigned = new Set<AppId>();
  const closure = (id: AppId, result = new Set<AppId>()): Set<AppId> => {
    if (result.has(id)) return result;
    const app = archive.get(id);
    if (!app) throw Error('Axial geometry dependency is outside its checked proof');
    for (const premise of app.premises) closure(premise.app, result);
    result.add(id);
    return result;
  };
  const stage = (ids: readonly AppId[]) => {
    const selected = new Set<AppId>();
    for (const id of ids) closure(id, selected);
    return [...selected].filter((member) => {
      if (assigned.has(member)) return false;
      assigned.add(member);
      return true;
    });
  };
  const stages = [
    stage([radius.id]),
    stage([face.id, ...metric.premises.map((premise) => premise.app)]),
    stage([distance.id]),
    stage([root.id]),
  ];
  const needed = consumedSlots(proof);
  if (
    assigned.size !== proof.applications.length ||
    stages.some((members) => {
      const apps = members.map((id) => archive.get(id)!);
      return (
        !members.length ||
        apps.reduce((rows, app) => rows + formulaProfile(app, needed) + (app.rule === 'perpendicular.plane-direction' ? 1 : 0), 0) +
          givenLengthRows(apps, needed) >
          9
      );
    })
  )
    return null;
  return { midpoint, centre, radius, height, section, foot, face, stages };
}

/** The existing mathematical fragments retain every formula; only their explanatory prose is combined. */
export function axialGeometryParagraph(
  teaching: AxialGeometryTeaching,
  block: RenderBlock,
  names: { plain(id: string): string; plainLine(a: string, b: string): string; plainPlane(id: string): string },
): { title: string; note: string } | null {
  const stage = teaching.stages.findIndex(
    (members) => members.length === block.applications.length && members.every((id) => block.applications.some((app) => app.id === id)),
  );
  if (stage < 0 || stage > 1) return null;
  const { plain, plainLine, plainPlane } = names;
  const midpoint = teaching.midpoint.binding,
    centre = teaching.centre.binding,
    foot = teaching.foot.binding;
  const side = plainLine(midpoint.a, midpoint.b);
  if (stage === 0)
    return {
      title: segmentLengthsTitle([plainLine(centre.point, midpoint.point)]),
      note: tr(
        'Построим {{0}} — середину {{1}}, затем {{2}} на медиане {{3}} в отношении 2:1 от вершины. {{2}} — центр равностороннего основания. Медиана — высота; до стороны остаётся её треть. По Пифагору находим {{4}}.',
        [plain(midpoint.point), side, plain(centre.point), plainLine(centre.a, centre.b), plainLine(centre.point, midpoint.point)],
      ),
    };
  if (stage === 1) {
    const normal = plainLine(foot.point, foot.foot);
    return {
      title: tr('Перпендикуляр {{0}} к боковой грани', [normal]),
      note: tr(
        '{{0}} ⟂ основанию, значит, {{1}} ⟂ {{0}} и {{2}}. Эти прямые пересекаются в {{3}}, поэтому {{1}} ⟂ ({{4}}). Опустим {{5}} ⟂ {{6}}, {{7}} ∈ {{6}}. Прямая {{6}} лежит в сечении и грани ({{8}}), поэтому {{5}} лежит в сечении и {{5}} ⟂ {{1}}. Прямые {{6}} и {{1}} пересекаются в {{9}}, поэтому {{5}} ⟂ ({{8}}).',
        [
          plainLine(teaching.height.binding.apex, centre.point),
          side,
          plainLine(centre.point, midpoint.point),
          plain(centre.point),
          plainPlane(teaching.section.binding.plane),
          normal,
          plainLine(...foot.line),
          plain(foot.foot),
          plainPlane(teaching.face.binding.plane),
          plain(midpoint.point),
        ],
      ),
    };
  }
  return null;
}
