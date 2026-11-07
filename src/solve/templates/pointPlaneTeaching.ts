import { renderTopologicalOrder } from '../claim/renderGraph';
import { tr } from '../../i18n/messages';
import { radDiv, radEq, radFromInt } from '../../math/rad';
/** Teaching paragraphs follow checked metric dependencies, never task or figure labels. */
import type { Application, AppId, RenderBlock, ReplayedProof, ProofSnapshot } from '../claim/types';
import { consumedSlots, formulaProfile } from './math';
import { fittedRows, givenLengthRows } from './givenLengths';
import { isCubeEdge } from './inverseDimensions';
import { groupTextbookBlocks } from './textbookPerpendicular';
import { segmentLengthsTitle } from '../helpers';

export interface LateralVolumeTeaching {
  readonly radius: Application & { readonly binding: Extract<Application['binding'], { kind: 'regular.radius' }> };
  readonly volume: Application & { readonly binding: Extract<Application['binding'], { kind: 'volume.base-height' }> };
  readonly area: Application & { readonly binding: Extract<Application['binding'], { kind: 'area.base-altitude' }> };
  readonly stages: readonly (readonly AppId[])[];
}

/** Two bases of one tetrahedron: prepare its axial section, measure its volume, then its lateral base. */
export function lateralVolumeTeaching(proof: ReplayedProof): LateralVolumeTeaching | null {
  const root = proof.applications.find((app) => app.id === proof.root.app);
  if (root?.binding.kind !== 'distance.from-volume') return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const parents = root.premises.map((ref) => archive.get(ref.app)!);
  const volume = parents.find((app) => app.binding.kind === 'volume.base-height');
  const area = parents.find((app) => app.binding.kind === 'area.base-altitude');
  if (volume?.binding.kind !== 'volume.base-height' || area?.binding.kind !== 'area.base-altitude') return null;
  const metric = area.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'metric.pythagoras');
  if (metric?.binding.kind !== 'metric.pythagoras') return null;
  const radius = metric.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'regular.radius');
  if (
    radius?.binding.kind !== 'regular.radius' ||
    ![3, 4].includes(radius.binding.cycle.length) ||
    radius.binding.sideMidpoint !== area.binding.foot ||
    radius.binding.centre !== volume.binding.foot ||
    metric.binding.at !== radius.binding.centre ||
    area.binding.vertex !== volume.binding.apex ||
    ![metric.binding.a, metric.binding.b].includes(volume.binding.apex) ||
    ![metric.binding.a, metric.binding.b].includes(area.binding.foot)
  )
    return null;
  const closure = (id: AppId, result = new Set<AppId>()): Set<AppId> => {
    if (result.has(id)) return result;
    const app = archive.get(id);
    if (!app) throw Error('Teaching dependency is outside its replayed proof');
    for (const ref of app.premises) closure(ref.app, result);
    result.add(id);
    return result;
  };
  const assigned = new Set<AppId>();
  const stage = (ids: readonly AppId[]) => {
    const selected = new Set<AppId>();
    for (const id of ids) closure(id, selected);
    return [...selected].filter((member) => {
      if (assigned.has(member)) return false;
      assigned.add(member);
      return true;
    });
  };
  // Establish the right angle with the independent height, before the lateral
  // triangle's Pythagorean calculation. Its exact formula stays visible once.
  const apex = volume.binding.apex,
    centre = radius.binding.centre;
  const rightAngles = metric.premises.filter((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'orthogonal-directions');
  const side = area.binding.triangle.filter((point) => point !== apex);
  const heightToSide = proof.applications.filter(
    (app) =>
      app.binding.kind === 'perpendicular.plane-direction' &&
      app.binding.normal.includes(apex) &&
      app.binding.normal.includes(centre) &&
      app.binding.line.every((point) => side.includes(point)),
  );
  const stages = [
    stage([radius.id, ...heightToSide.map((app) => app.id)]),
    stage([volume.id, ...rightAngles.map((ref) => ref.app)]),
    stage([area.id]),
    stage([root.id]),
  ];
  if (assigned.size !== proof.applications.length || stages.some((members) => !members.length)) return null;
  const introduced = stages[0].flatMap((id) => archive.get(id)!.introduces);
  if (introduced.length !== 2 || !introduced.includes(radius.binding.centre) || !introduced.includes(radius.binding.sideMidpoint!))
    return null;
  // The four paragraphs are specific mathematical units; extra side arguments use the ordinary policy.
  const ordinary = new Set([
    'source.admit',
    'definition.regular-base',
    'construction.midpoint',
    'construction.division',
    'regular.centre',
    'regular.radius',
    'pyramid.height-direction',
    'pyramid.stated-height',
    'perpendicular.plane-direction',
    'perpendicular.two-directions',
    'metric.pythagoras',
    'area.right-triangle',
    'area.equilateral',
    'area.base-altitude',
    'volume.base-height',
    'distance.from-volume',
  ]);
  if (!proof.applications.every((app) => ordinary.has(app.rule) || app.rule.startsWith('incidence.'))) return null;
  return {
    radius: radius as LateralVolumeTeaching['radius'],
    volume: volume as LateralVolumeTeaching['volume'],
    area: area as LateralVolumeTeaching['area'],
    stages,
  };
}

/** Area and the volume directly consuming it form one paragraph; a metric height and its reading do too. */
export function groupPointPlaneBlocks(blocks: readonly RenderBlock[], proof: ReplayedProof): AppId[][] {
  const groups = groupTextbookBlocks(blocks, proof);
  const needed = consumedSlots(proof);
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  mergeCubeEdges(groups, proof);
  for (const app of proof.applications) {
    const parent = app.premises
      .map((ref) => archive.get(ref.app)!)
      .find((candidate) =>
        app.rule === 'volume.base-height'
          ? candidate.rule.startsWith('area.')
          : app.rule === 'distance.perpendicular'
            ? candidate.rule === 'metric.right-triangle-altitude'
            : ['regular.side-altitude', 'metric.isosceles-altitude'].includes(app.rule)
              ? candidate.binding.kind === 'construction.midpoint' &&
                (app.binding.kind === 'regular.side-altitude' || app.binding.kind === 'metric.isosceles-altitude') &&
                candidate.binding.point === (app.binding.kind === 'regular.side-altitude' ? app.binding.foot : app.binding.midpoint)
              : false,
      );
    if (!parent) continue;
    const selected = groups.filter((group) => group.includes(app.id) || group.includes(parent.id));
    if (selected.length !== 2) continue;
    const members = selected.flat().map((id) => archive.get(id)!);
    if (!pointPlaneParagraph(members)) continue;
    const rows = members.reduce((sum, member) => sum + formulaProfile(member, needed), 0) + givenLengthRows(members, needed);
    if (fittedRows(members, rows, needed) > 9 || members.flatMap((member) => member.introduces).length > 1) continue;
    const candidate = groups.filter((group) => !selected.includes(group)).concat([selected.flat()]);
    const owner = new Map(candidate.flatMap((group, at) => group.map((id) => [id, at] as const)));
    const dependencies = new Map(
      candidate.map((group, at) => [
        at,
        new Set(
          group.flatMap((id) =>
            archive
              .get(id)!
              .premises.map((ref) => owner.get(ref.app)!)
              .filter((parent) => parent !== at),
          ),
        ),
      ]),
    );
    if (
      !renderTopologicalOrder(
        candidate.map((_, at) => at),
        dependencies,
        String,
      )
    )
      continue;
    const first = groups.indexOf(selected[0]);
    groups[first] = selected.flat();
    groups.splice(groups.indexOf(selected[1]), 1);
  }
  return groups;
}

/** A mathematical grouping schema, rather than a license to concatenate neighboring paragraphs. */
export function pointPlaneParagraph(applications: readonly Application[]): boolean {
  const has = (rule: string) => applications.some((app) => app.rule === rule);
  const volume = has('volume.base-height') && applications.filter((app) => app.rule.startsWith('area.')).length === 1;
  const altitude = has('metric.right-triangle-altitude') && has('distance.perpendicular');
  const median = has('construction.midpoint') && (has('regular.side-altitude') || has('metric.isosceles-altitude'));
  return (
    (volume || altitude || median) &&
    applications.every(
      (app) =>
        [
          'source.admit',
          'definition.box',
          'definition.prism',
          'definition.regular-base',
          'perpendicular.plane-direction',
          'perpendicular.two-directions',
          'pyramid.height-direction',
          'pyramid.stated-height',
          ...(median ? ['construction.midpoint', 'regular.side-altitude', 'metric.isosceles-altitude'] : []),
          ...(volume
            ? ['area.right-triangle', 'area.base-altitude', 'area.equilateral', 'volume.base-height']
            : ['metric.pythagoras', 'metric.right-triangle-altitude', 'distance.perpendicular']),
        ].includes(app.rule) || app.rule.startsWith('incidence.'),
    )
  );
}

/** Paragraph text is selected by the checked teaching stage; every displayed row retains its application. */
export function lateralVolumeParagraph(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  teaching: LateralVolumeTeaching,
  block: RenderBlock,
  names: { plain(id: string): string; plainLine(a: string, b: string): string; plainPlane(id: string): string },
): { title: string; note: string } | null {
  const stage = teaching.stages.findIndex((members) => members.every((id) => block.applications.some((app) => app.id === id)));
  let title = '';
  const notes: string[] = [];
  const { plain, plainLine, plainPlane } = names;
  const radius = teaching.radius.binding,
    volume = teaching.volume.binding,
    area = teaching.area.binding;
  if (stage === 0) {
    const midpoint = proof.applications
      .map((app) => app.binding)
      .find((binding) => binding.kind === 'construction.midpoint' && binding.point === radius.sideMidpoint);
    const centre = snapshot.points[radius.centre].definition;
    if (midpoint?.kind !== 'construction.midpoint' || (centre.kind !== 'midpoint' && centre.kind !== 'division'))
      throw Error('Axial section needs its retained midpoint and centre definitions');
    const introduced = block.applications.flatMap((app) => app.introduces);
    title = segmentLengthsTitle([plainLine(radius.centre, radius.sideMidpoint!)]);
    notes.splice(
      0,
      notes.length,
      radius.cycle.length === 3
        ? tr(
            'Построим {{0}} — середину {{1}}, а {{2}} — центр равностороннего основания на медиане {{3}} в отношении 2 : 1 от вершины. Медиана — высота; по теореме Пифагора находим её треть {{4}}. Высота пирамиды {{5}} ⟂ основанию и {{1}}.',
            [
              plain(radius.sideMidpoint!),
              plainLine(midpoint.a, midpoint.b),
              plain(radius.centre),
              plainLine(centre.a, centre.b),
              plainLine(radius.centre, radius.sideMidpoint!),
              plainLine(volume.apex, radius.centre),
            ],
          )
        : tr(
            'Построим {{0}} — середину {{1}}, а {{2}} — центр квадрата, середину диагонали {{3}}. Отрезок {{4}} к середине стороны перпендикулярен ей и равен её половине. Высота пирамиды {{5}} ⟂ основанию и {{1}}.',
            [
              plain(radius.sideMidpoint!),
              plainLine(midpoint.a, midpoint.b),
              plain(radius.centre),
              plainLine(centre.a, centre.b),
              plainLine(radius.centre, radius.sideMidpoint!),
              plainLine(volume.apex, radius.centre),
            ],
          ),
    );
    if (introduced.length !== 2) throw Error('Axial section paragraph needs exactly its two constructions');
  } else if (stage === 1) {
    const equilateral = block.applications.some((app) => app.rule === 'area.equilateral');
    notes.splice(
      0,
      notes.length,
      equilateral
        ? tr(
            'Основание {{0}} равностороннее: его высота находится по теореме Пифагора, площадь равна √3/4 квадрата стороны. {{1}} — заданная высота правильной пирамиды через центр основания. Вычисляем объём тетраэдра как треть произведения площади основания на высоту.',
            [volume.base.map(plain).join(''), plainLine(volume.apex, volume.foot)],
          )
        : tr(
            'Основание {{0}} — прямоугольный треугольник, поэтому его площадь равна половине произведения катетов. {{1}} — заданная высота правильной пирамиды через центр основания. Объём тетраэдра равен трети произведения площади основания на высоту.',
            [volume.base.map(plain).join(''), plainLine(volume.apex, volume.foot)],
          ),
    );
  } else if (stage === 2) {
    const criterion = block.applications.map((app) => app.binding).find((binding) => binding.kind === 'perpendicular.two-directions');
    if (criterion?.kind !== 'perpendicular.two-directions') throw Error('Lateral area needs its axial perpendicular criterion');
    title = tr('Площадь треугольника {{0}}', [area.triangle.map(plain).join('')]);
    notes.splice(
      0,
      notes.length,
      tr(
        '{{0}} ⟂ {{1}} и {{2}}; эти прямые пересекаются в {{3}}. По признаку перпендикулярности прямой и плоскости {{0}} ⟂ ({{4}}), значит, {{0}} ⟂ {{5}}. По теореме Пифагора находим {{5}}. Площадь {{6}} равна половине произведения основания {{0}} на высоту {{5}}.',
        [
          criterion.line.map(plain).join(''),
          criterion.first.map(plain).join(''),
          criterion.second.map(plain).join(''),
          plain(criterion.intersection),
          plainPlane(criterion.plane),
          plainLine(area.vertex, area.foot),
          area.triangle.map(plain).join(''),
        ],
      ),
    );
  }

  return notes.length ? { title, note: notes.join(' ') } : null;
}

/** Repeated normal-direction consequences share one reason in a pure given-centre preparation paragraph. */
export function volumePreparationNote(
  snapshot: ProofSnapshot,
  block: RenderBlock,
  names: { plain(id: string): string; plainLine(a: string, b: string): string },
): string | null {
  const centre = block.applications.map((app) => app.binding).find((binding) => binding.kind === 'regular.centre');
  const normal = block.applications.map((app) => app.binding).find((binding) => binding.kind === 'pyramid.height-direction');
  if (centre?.kind !== 'regular.centre' || normal?.kind !== 'pyramid.height-direction' || centre.centre !== normal.centre) return null;
  const definition = snapshot.points[centre.centre];
  const d = definition.definition;
  const midpoint = d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, radDiv(radFromInt(1), radFromInt(2))!));
  if (
    definition.origin !== 'given' ||
    !midpoint ||
    (d.kind !== 'midpoint' && d.kind !== 'division') ||
    centre.cycle.length % 2 !== 0 ||
    !block.applications.some((app) => app.rule === 'pyramid.stated-height')
  )
    return null;
  if (
    !block.applications.every(
      (app) =>
        [
          'source.admit',
          'definition.regular-base',
          'regular.centre',
          'pyramid.height-direction',
          'pyramid.stated-height',
          'perpendicular.plane-direction',
        ].includes(app.rule) || app.rule.startsWith('incidence.'),
    )
  )
    return null;
  return tr(
    '{{0}} — заданная середина диагонали {{1}} между противоположными вершинами, значит, центр основания. {{2}} — высота правильной пирамиды через этот центр. Она перпендикулярна основанию и всем прямым в нём; её длина задана.',
    [names.plain(centre.centre), names.plainLine(d.a, d.b), names.plainLine(normal.apex, normal.centre)],
  );
}

/** Source preparation for inverse dimensions states the axis direction without calling its length a given. */
export function inversePyramidPreparationNote(
  snapshot: ProofSnapshot,
  block: RenderBlock,
  names: { plain(id: string): string; plainLine(a: string, b: string): string },
): string | null {
  if (snapshot.figure?.kind !== 'regular-pyramid' || snapshot.figure.mode === 'side-height') return null;
  const normal = block.applications.map((app) => app.binding).find((b) => b.kind === 'pyramid.height-direction');
  if (normal?.kind !== 'pyramid.height-direction') return null;
  const allowed = new Set([
    'source.admit',
    'definition.regular-base',
    'construction.midpoint',
    'construction.division',
    'regular.centre',
    'square.centre',
    'pyramid.height-direction',
    'pyramid.stated-apothem',
    'perpendicular.plane-direction',
  ]);
  if (!block.applications.every((app) => allowed.has(app.rule) || app.rule.startsWith('incidence.'))) return null;
  const notes: string[] = [];
  for (const app of block.applications) {
    const binding = app.binding;
    if (binding.kind === 'construction.midpoint')
      notes.push(tr('Обозначим {{0}} середину {{1}}.', [names.plain(binding.point), names.plainLine(binding.a, binding.b)]));
    if (binding.kind === 'pyramid.stated-apothem')
      notes.push(tr('{{0}} — заданная апофема.', [names.plainLine(binding.apex, binding.midpoint)]));
  }
  notes.push(
    snapshot.figure.base.length === 3
      ? tr('Центр {{0}} лежит на медиане основания и делит её в отношении 2 : 1 от вершины.', [names.plain(normal.centre)])
      : tr('Середина {{0}} диагонали между противоположными вершинами — центр основания.', [names.plain(normal.centre)]),
  );
  notes.push(
    tr('Высота {{0}} проходит через центр и перпендикулярна основанию и прямым в нём.', [names.plainLine(normal.apex, normal.centre)]),
  );
  return notes.join(' ');
}

/**
 * The edges of a cube are one length: when the proof derives each of them from the same stated diagonal, the several
 * derivations form one step ("all edges of the cube are equal") instead of one step per edge. Only blocks that consist
 * of the source, its definition and these derivations are joined, and only while their rows fit one step.
 */
export function mergeCubeEdges(groups: AppId[][], proof: ReplayedProof): AppId[][] {
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    needed = consumedSlots(proof);
  const plain = (app: Application) => app.rule === 'source.admit' || app.rule === 'definition.box' || app.rule.startsWith('incidence.');
  const edgeBlocks = groups.filter((group) => {
    const members = group.map((id) => archive.get(id)!);
    return members.some(isCubeEdge) && members.every((app) => isCubeEdge(app) || plain(app));
  });
  if (edgeBlocks.length < 2) return groups;
  const members = edgeBlocks.flat().map((id) => archive.get(id)!);
  const rows = members.reduce((sum, member) => sum + formulaProfile(member, needed), 0) + givenLengthRows(members, needed);
  if (fittedRows(members, rows, needed) > 9 || members.flatMap((member) => member.introduces).length > 0) return groups;
  const first = groups.indexOf(edgeBlocks[0]);
  groups[first] = edgeBlocks.flat();
  for (const block of edgeBlocks.slice(1)) groups.splice(groups.indexOf(block), 1);
  return groups;
}

/** A checked base-height volume and its directed share are one independent volume calculation. */
export function scaledHeightVolumeStages(proof: ReplayedProof): readonly (readonly AppId[])[] | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'distance.from-volume') return null;
  const parents = root.premises.map((ref) => archive.get(ref.app)!);
  const scale = parents.find((app) => app.binding.kind === 'volume.affine-scale');
  const area = parents.find((app) => app.binding.kind === 'area.heron');
  if (!scale || !area) return null;
  const volume = scale.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'volume.base-height');
  if (!volume) return null;
  const volumeParents = volume.premises.map((ref) => archive.get(ref.app)!);
  const support = volumeParents.find((app) => app.binding.kind.startsWith('area.'));
  if (!support) return null;
  const assigned = new Set<AppId>();
  const stage = (ids: readonly AppId[]) => {
    const selected = new Set<AppId>();
    const visit = (id: AppId) => {
      if (selected.has(id) || assigned.has(id)) return;
      for (const ref of archive.get(id)!.premises) visit(ref.app);
      selected.add(id);
    };
    ids.forEach(visit);
    for (const id of selected) assigned.add(id);
    return [...selected];
  };
  const stages = [
    stage([support.id]),
    ...(volumeParents.some((app) => app.binding.kind === 'metric.pythagoras-leg')
      ? [stage(volumeParents.filter((app) => app.outputs.some((output) => output.kind === 'line-perp-plane')).map((app) => app.id))]
      : []),
    stage(volumeParents.filter((app) => app !== support).map((app) => app.id)),
    stage([scale.id]),
    stage(proof.applications.filter((app) => app.binding.kind === 'regular.radius').map((app) => app.id)),
    stage(
      proof.applications
        .filter((app) => app.binding.kind === 'metric.pythagoras' || app.binding.kind === 'metric.pythagoras-leg')
        .map((app) => app.id),
    ),
    stage([area.id]),
    stage([root.id]),
  ].filter((ids) => ids.length);
  if (assigned.size !== proof.applications.length) return null;
  return stages;
}

/** Prepare the measured target face before the independent volume, reusing shared source lengths once. */
export function independentFaceVolumeStages(proof: ReplayedProof): readonly (readonly AppId[])[] | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'distance.from-volume') return null;
  const parents = root.premises.map((ref) => archive.get(ref.app)!);
  const volume = parents.find((app) => app.binding.kind === 'volume.base-height');
  const area = parents.find((app) => app.binding.kind === 'area.equilateral');
  if (!volume || !area) return null;
  const assigned = new Set<AppId>();
  const stage = (ids: readonly AppId[]) => {
    const selected = new Set<AppId>();
    const visit = (id: AppId) => {
      if (selected.has(id) || assigned.has(id)) return;
      for (const ref of archive.get(id)!.premises) visit(ref.app);
      selected.add(id);
    };
    ids.forEach(visit);
    for (const id of selected) assigned.add(id);
    return [...selected];
  };
  const stages = [stage(area.premises.map((ref) => ref.app)), stage([area.id]), stage([volume.id]), stage([root.id])].filter(
    (ids) => ids.length,
  );
  if (assigned.size !== proof.applications.length) return null;
  const needed = consumedSlots(proof);
  if (
    stages.some((ids) => {
      const members = ids.map((id) => archive.get(id)!);
      return (
        members.flatMap((app) => app.introduces).length > 1 ||
        fittedRows(members, members.reduce((n, app) => n + formulaProfile(app, needed), 0) + givenLengthRows(members, needed), needed) > 9
      );
    })
  )
    return null;
  return stages;
}

/** A centre-based supporting triangle and its height measure the target tetrahedron directly. */
export function directCentreVolumeStages(proof: ReplayedProof): readonly (readonly AppId[])[] | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'distance.from-volume') return null;
  const parents = root.premises.map((ref) => archive.get(ref.app)!);
  const volume = parents.find((app) => app.binding.kind === 'volume.base-height');
  const area = parents.find((app) => app.binding.kind === 'area.heron');
  if (volume?.binding.kind !== 'volume.base-height' || !area || !volume.binding.base.includes(volume.binding.foot)) return null;
  const foot = volume.binding.foot;
  if (proof.applications.some((app) => app.introduces.includes(foot))) return null;
  const radii = proof.applications.filter((app) => app.binding.kind === 'regular.radius' && app.binding.centre === foot);
  if (!radii.length) return null;
  const volumeParents = volume.premises.map((ref) => archive.get(ref.app)!);
  const normal = volumeParents.filter((app) => app.outputs.some((output) => output.kind === 'line-perp-plane'));
  const assigned = new Set<AppId>();
  const stage = (ids: readonly AppId[]) => {
    const selected = new Set<AppId>();
    const visit = (id: AppId) => {
      if (assigned.has(id) || selected.has(id)) return;
      for (const ref of archive.get(id)!.premises) visit(ref.app);
      selected.add(id);
    };
    ids.forEach(visit);
    for (const id of selected) assigned.add(id);
    return [...selected];
  };
  const stages = [
    stage([...radii.flatMap((app) => app.premises.map((ref) => ref.app)), ...normal.map((app) => app.id)]),
    stage(radii.map((app) => app.id)),
    stage(volumeParents.filter((app) => !app.binding.kind.startsWith('area.')).map((app) => app.id)),
    stage(
      proof.applications
        .filter((app) => app.binding.kind === 'metric.pythagoras' || app.binding.kind === 'metric.pythagoras-leg')
        .map((app) => app.id),
    ),
    stage([volume.id]),
    stage([area.id]),
    stage([root.id]),
  ].filter((ids) => ids.length);
  return assigned.size === proof.applications.length ? stages : null;
}
