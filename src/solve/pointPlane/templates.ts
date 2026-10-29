import { renderSemanticProof } from '../claim/semanticPublication';
import { cubeEdgesTitle } from '../templates/inverseDimensions';
import { techniquePartition } from '../planning/techniques/presentation';
import { createSimilarityDivisionTemplate } from '../templates/similarityDivision';
import { createSectionMetricDirectionTemplate, sectionMetricDirectionProfile } from '../templates/sectionMetricDirections';
import { axialGeometryTeaching, axialGeometryParagraph } from './axialGeometryTeaching';
import { distanceBlockProfile, distanceFormulaProfile } from '../templates/distanceMath';
import { medianPlaneDistance, medianPlaneDistanceSavings } from '../planning/techniques/medianPlaneDistance';
import { medianPlaneDistanceLines, medianPlaneDistanceText } from '../templates/medianPlaneDistance';
import { createAngleMetricTemplate } from '../templates/angleMetric';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import { createRegularExtensionTemplate } from '../templates/regularExtension';
import { createParallelPropertiesTemplate } from '../templates/parallelProperties';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { requirePlaneTriple } from '../claim/planes';
/** Mathematical presentation of independently replayed point-plane arguments. */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { footOnPlane, planeFromPoints } from '../../geometry/section';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { radDiv, radFromInt } from '../../math/rad';
import { vEq, type V3 } from '../../math/vec3';
import type {
  BlockTemplate,
  Claim,
  LineRef,
  PointId,
  ProofSnapshot,
  ReplayedProof,
  Square,
  RenderPolicy,
  RenderPlan,
  Application,
} from '../claim/types';
import type { Cue, CueColor } from '../types';
import { productSubstitutionTex, segmentLengthsTitle } from '../helpers';
import { createMathTemplate, createMathNames, consumedSlots } from '../templates/math';
import {
  groupPointPlaneBlocks,
  scaledHeightVolumeStages,
  directCentreVolumeStages,
  lateralVolumeTeaching,
  lateralVolumeParagraph,
  volumePreparationNote,
  inversePyramidPreparationNote,
  pointPlaneParagraph,
} from '../templates/pointPlaneTeaching';
import {
  compactCalculations,
  fittedRows,
  givenLengthLines,
  givenLengthRows,
  givenLengths,
  unstatedLengths,
} from '../templates/givenLengths';
import { createTextbookPerpendicularTemplate, splitTextbookBlock, textbookPerpendicularProfile } from '../templates/textbookPerpendicular';
import { buildRenderPlan } from '../claim/render';
import type { RuleRegistry } from '../claim/types';
import type { Solution } from '../types';
import type { PointPlaneRoles } from './strategies';
import { boxAdjacentNote, isCubeFigure } from '../boxWording';

/** Labels are assigned from semantic point identities before any sentence is rendered. */
function pointPlaneWording(locale: AppLocale = appLocale()) {
  return {
    question: (point: string, plane: string) => tr('Расстояние от {{0}} до плоскости ({{1}})', [point, plane], locale),
    midpointNote: (point: string, segment: string) => tr('Обозначим {{0}} середину отрезка {{1}}.', [point, segment], locale),
    sectionTitle: (plane: string) => tr('Перпендикулярное сечение ({{0}})', [plane], locale),
    sectionNote: (
      introduced: string,
      segment: string,
      centre: string,
      radius: string,
      side: string,
      height: string,
      section: string,
      diagonal: string,
    ) =>
      tr(
        'Построим {{0}} — середину {{1}}. {{2}} — середина диагонали {{7}}; диагонали делятся пополам, значит, {{2}} — центр. Отрезок от центра к середине стороны даёт {{3}} ⟂ {{4}}, {{3}} = {{4}}/2. {{5}} — заданная высота, перпендикулярная основанию и прямым в нём. По признаку двух прямых {{4}} ⟂ ({{6}}).',
        [introduced, segment, centre, radius, side, height, section, diagonal],
        locale,
      ),
    footTitle: (segment: string) => tr('Перпендикуляр {{0}} к боковой грани', [segment], locale),
    footNote: (foot: string, carrier: string, section: string, normal: string, side: string, face: string) =>
      tr(
        'Построим {{3}} ⟂ {{1}} с основанием {{0}} на {{1}}. Прямая {{1}} лежит в ({{2}}) и ({{5}}), значит, {{0}} тоже. {{3}} лежит в ({{2}}), перпендикулярной {{4}}, поэтому их направления перпендикулярны. {{4}} и {{1}} пересекаются в ({{5}}); по признаку для направлений {{3}} ⟂ ({{5}}).',
        [foot, carrier, section, normal, side, face],
        locale,
      ),
    metricNote: (triangle: string, altitude: string, face: string) =>
      tr(
        'По теореме Пифагора находим гипотенузу. Площадь треугольника {{0}} равна половине произведения катетов и половине произведения гипотенузы на {{1}}. Так как {{1}} перпендикулярен ({{2}}), его длина — искомое расстояние от центра.',
        [triangle, altitude, face],
        locale,
      ),
    scalingTitle: (point: string) => tr('Расстояние от вершины {{0}}', [point], locale),
    scalingNote: (anchor: string, centre: string, point: string, plane: string) =>
      tr(
        '{{0}} лежит в ({{3}}), а {{1}} — середина {{0}}{{2}}. Ортогональная проекция сохраняет середины, поэтому расстояние от {{2}} до плоскости вдвое больше расстояния от {{1}}.',
        [anchor, centre, point, plane],
        locale,
      ),
    givenMidpoint: (point: string, segment: string) => tr('{{0}} — середина {{1}} по условию.', [point, segment], locale),
  };
}

interface SquareSection {
  readonly cycle: Square;
  readonly apex: PointId;
  readonly centre: PointId;
  readonly midpoint: PointId;
  readonly foot: PointId;
  readonly basePlane: string;
  readonly facePlane: string;
  readonly sectionPlane: string;
  readonly target: PointId;
}

/** A locale-independent presentation partition, also used to rank partial proof DAGs. */
export const POINT_PLANE_RENDER_POLICY: RenderPolicy = {
  id: 'point-plane-school-blocks-v2',
  partition: (proof) =>
    medianPlaneDistance(proof) && distanceBlockProfile(proof.applications, proof) <= 9
      ? [proof.applications.map((app) => app.id)]
      : (directCentreVolumeStages(proof) ??
        scaledHeightVolumeStages(proof) ??
        techniquePartition(proof) ??
        axialGeometryTeaching(proof)?.stages ??
        lateralVolumeTeaching(proof)?.stages ??
        null),
  group: groupPointPlaneBlocks,
  split(block, proof) {
    const axial = axialGeometryTeaching(proof);
    if (
      axial?.stages.some(
        (ids) => ids.length === block.applications.length && ids.every((id) => block.applications.some((app) => app.id === id)),
      )
    )
      return [block.applications.map((app) => app.id)];
    const textbook = splitTextbookBlock(block, proof);
    if (textbook) return textbook;
    const needed = consumedSlots(proof);
    if (block.grouped && pointPlaneParagraph(block.applications)) return [block.applications.map((app) => app.id)];
    // Preserve the existing concise square section, including its named incidence argument.
    const squareSection =
      conciseSquareSection(proof) && !block.applications.some((app) => app.rule.startsWith('area.') || app.rule.startsWith('volume.'));
    if (squareSection || sideAltitudeSection(block.applications) || prismSection(block.applications))
      return [block.applications.map((app) => app.id)];
    const levels = new Map<string, number>();
    const stages = new Map<number, Application[]>();
    for (const app of block.applications) {
      let level = Math.max(0, ...app.premises.map((ref) => levels.get(ref.app) ?? 0));
      const kind = app.binding.kind;
      if (kind === 'inverse.box-edge') level = Math.max(level, 1);
      if (kind === 'regular.radius' || kind === 'regular.side-altitude' || kind === 'metric.equal-segment') level = Math.max(level, 1);
      if (kind === 'metric.pythagoras' || kind === 'metric.pythagoras-leg' || kind === 'metric.right-triangle-altitude')
        level = Math.max(level, 2);
      if (kind.startsWith('area.')) level = Math.max(level, 3);
      if (kind.startsWith('volume.')) level = Math.max(level, 4);
      if (kind === 'distance.from-volume' || kind === 'distance.affine-scale' || kind === 'distance.share-scale')
        level = Math.max(level, 5);
      levels.set(app.id, level);
      stages.set(level, [...(stages.get(level) ?? []), app]);
    }
    const first = stages.get(0);
    if (
      first &&
      stages.size > 1 &&
      !first.some((app) => app.introduces.length || ['regular.centre', 'square.centre', 'pyramid.height-direction'].includes(app.rule))
    ) {
      const next = Math.min(...[...stages.keys()].filter((level) => level > 0));
      stages.set(next, [...first, ...stages.get(next)!]);
      stages.delete(0);
    }
    const radiusStage = stages.get(1),
      legStage = stages.get(2);
    if (
      radiusStage &&
      legStage &&
      legStage.some((app) => app.rule === 'metric.pythagoras-leg') &&
      [...radiusStage, ...legStage].every((app) =>
        ['regular.radius', 'metric.pythagoras-leg', 'distance.perpendicular', 'distance.from-foot'].includes(app.rule),
      ) &&
      [...radiusStage, ...legStage].reduce((sum, app) => sum + distanceFormulaProfile(app, needed), 0) <= 9
    ) {
      stages.set(1, [...radiusStage, ...legStage]);
      stages.delete(2);
    }
    const groups: string[][] = [];
    for (const [, applications] of [...stages].sort(([a], [b]) => a - b)) {
      let current: string[] = [],
        members: Application[] = [],
        rows = 0;
      // The given lengths a step states are rows of that step, and equal values share one.
      const given = (apps: readonly Application[]) => givenLengthRows(apps, needed);
      const rowsOf = (app: Application, apps: readonly Application[]) =>
        (sectionMetricDirectionProfile(app) ?? textbookPerpendicularProfile(app, needed) ?? distanceFormulaProfile(app, needed)) +
        given([...apps, app]) -
        given(apps);
      for (const app of applications) {
        if (current.length && fittedRows([...members, app], rows + rowsOf(app, members), needed) > 9) {
          groups.push(current);
          current = [];
          members = [];
          rows = 0;
        }
        rows += rowsOf(app, members);
        current.push(app.id);
        members.push(app);
      }
      if (current.length) groups.push(current);
    }
    return groups;
  },
};

function conciseSquareSection(proof: ReplayedProof): boolean {
  if (proof.context.method !== 'synthetic') return false;
  const radius = proof.applications
    .map((app) => app.binding)
    .find(
      (binding) =>
        binding.kind === 'square.midpoint-radius' ||
        (binding.kind === 'regular.radius' && binding.cycle.length === 4 && binding.sideMidpoint),
    );
  if (!radius || (radius.kind !== 'square.midpoint-radius' && radius.kind !== 'regular.radius')) return false;
  const centre = radius.centre,
    midpoint = radius.kind === 'square.midpoint-radius' ? radius.midpoint : radius.sideMidpoint!;
  const foot = proof.applications
    .map((app) => app.binding)
    .find((binding) => binding.kind === 'construction.foot-line' && binding.point === centre && binding.line.includes(midpoint));
  if (!foot || foot.kind !== 'construction.foot-line') return false;
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  return (
    proof.applications.some((app) => app.rule === 'pyramid.stated-height') &&
    proof.applications.some(
      (app) =>
        app.binding.kind === 'perpendicular.two-directions' &&
        app.binding.line.includes(centre) &&
        app.binding.line.includes(foot.foot) &&
        (root?.kind !== 'distance-sq' || app.binding.plane === root.plane),
    )
  );
}

/** Checked bindings identify the two midpoint section of a triangular prism. */
function prismSection(applications: readonly Application[]) {
  const bindings = applications.map((app) => app.binding);
  const transfer = bindings.find((binding) => binding.kind === 'parallel.midpoint-transfer');
  const altitude = bindings.find((binding) => binding.kind === 'regular.side-altitude' && binding.cycle.length === 3);
  const criterion = bindings.find((binding) => binding.kind === 'perpendicular.two-directions');
  const distance = bindings.find((binding) => binding.kind === 'distance.parallel-line');
  const metric = bindings.find((binding) => binding.kind === 'metric.equal-segment');
  const introduction = bindings.find((binding) => binding.kind === 'construction.midpoint');
  if (
    transfer?.kind !== 'parallel.midpoint-transfer' ||
    altitude?.kind !== 'regular.side-altitude' ||
    criterion?.kind !== 'perpendicular.two-directions' ||
    distance?.kind !== 'distance.parallel-line' ||
    metric?.kind !== 'metric.equal-segment' ||
    introduction?.kind !== 'construction.midpoint'
  )
    return null;
  const near = introduction.point,
    far = near === transfer.m ? transfer.h : near === transfer.h ? transfer.m : null;
  if (
    !far ||
    altitude.foot !== near ||
    distance.other !== near ||
    criterion.intersection !== near ||
    !metric.second.includes(near) ||
    !metric.second.includes(far) ||
    !criterion.first.includes(near) ||
    !criterion.second.includes(near) ||
    !criterion.line.every((id) => distance.carrier.includes(id))
  )
    return null;
  if (
    !applications.every(
      (app) =>
        [
          'source.admit',
          'definition.prism',
          'definition.regular-base',
          'construction.midpoint',
          'parallel.midpoint-transfer',
          'parallel.perpendicular-transfer',
          'metric.equal-segment',
          'regular.side-altitude',
          'perpendicular.plane-direction',
          'perpendicular.two-directions',
          'distance.parallel-line',
        ].includes(app.rule) || app.rule.startsWith('incidence.'),
    )
  )
    return null;
  return { transfer, altitude, criterion, distance, metric, introduction, near, far };
}

function sideAltitudeSection(applications: readonly Application[]): boolean {
  return (
    applications.some(
      (app) =>
        (app.binding.kind === 'regular.side-altitude' && app.binding.cycle.length === 3) ||
        app.binding.kind === 'metric.isosceles-altitude',
    ) &&
    applications.some((app) => app.rule === 'perpendicular.two-directions') &&
    applications.every(
      (app) =>
        [
          'source.admit',
          'definition.regular-base',
          'definition.prism',
          'definition.box',
          'construction.midpoint',
          'construction.division',
          'regular.side-altitude',
          'metric.isosceles-altitude',
          'perpendicular.plane-direction',
          'perpendicular.two-directions',
          'distance.perpendicular',
          'projection.foot-plane',
          'distance.from-foot',
        ].includes(app.rule) || app.rule.startsWith('incidence.'),
    )
  );
}

/** Templates consume independently replayed applications and never solve a geometric query. */
export function createPointPlaneTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  goal: PointPlaneRoles,
  firstBlock: string,
): BlockTemplate {
  const section = squareSection(snapshot, proof, goal);
  const teaching = lateralVolumeTeaching(proof);
  const axial = axialGeometryTeaching(proof);
  const volumeMethod = proof.applications.some((app) => app.rule === 'distance.from-volume');
  const roles: SquareSection = section ?? {
    target: goal.target,
    facePlane: goal.targetPlane,
    cycle: ['', '', '', ''],
    apex: '',
    centre: '',
    midpoint: '',
    foot: '',
    basePlane: '',
    sectionPlane: '',
  };
  const math = createMathTemplate(snapshot, proof, {
    distanceLabel: (point, _plane, names) => (point === goal.target ? 'd' : `d_{${names.tex(point)}}`),
  });
  const { squared, neededOutputs } = math;
  const consumed = consumedSlots(proof);
  const textbook = createTextbookPerpendicularTemplate(snapshot, proof, math);
  const planeMedian = medianPlaneDistance(proof);
  const extensions = [
    createSimilarityDivisionTemplate(snapshot, proof, math),
    createSectionMetricDirectionTemplate(snapshot, proof, math),
    createElementaryMetricTemplate(snapshot, proof, math),
    createAngleMetricTemplate(snapshot, proof, math),
    createDivisionPairTemplate(snapshot, proof, math),
    createRegularExtensionTemplate(snapshot, proof, math),
    createParallelPropertiesTemplate(snapshot, proof, math),
  ];
  return (block, context) => {
    const wholePlaneMedian = planeMedian && proof.applications.every((app) => block.applications.includes(app)) ? planeMedian : null;
    const wording = pointPlaneWording();
    const used = new Set<PointId>();
    const { plain, tex, line, plainLine, plane, plainPlane } = createMathNames(context, (id) => {
      used.add(id);
    });
    const distanceName = (id: PointId) => (id === goal.target ? 'd' : `d_{${tex(id)}}`);
    const lines: string[] = [];
    const notes: string[] = [];
    let title = '';
    const add = (...formulas: string[]) => lines.push(...formulas);
    const has = (kind: string) => block.applications.some((app) => app.rule === kind);
    const criterionNote = (binding: Extract<Application['binding'], { kind: 'perpendicular.two-directions' }>) =>
      tr('{{0}} ⟂ {{1}} и {{2}}; {{1}} и {{2}} пересекаются в {{3}} в ({{4}}). По признаку {{0}} ⟂ ({{4}}).', [
        binding.line.map(plain).join(''),
        binding.first.map(plain).join(''),
        binding.second.map(plain).join(''),
        plain(binding.intersection),
        plainPlane(binding.plane),
      ]);

    const blockRows =
      block.applications.reduce(
        (sum, app) =>
          sum +
          (sectionMetricDirectionProfile(app) ?? textbookPerpendicularProfile(app, consumed) ?? distanceFormulaProfile(app, consumed)),
        0,
      ) +
      givenLengthRows(block.applications, consumed) -
      medianPlaneDistanceSavings(proof, block.applications);
    // A section written as one whole step is full to the row: any given length puts its calculations on single lines.
    const wholeStep =
      (conciseSquareSection(proof) && !block.applications.some((app) => app.rule.startsWith('area.') || app.rule.startsWith('volume.'))) ||
      prismSection(block.applications) !== null ||
      sideAltitudeSection(block.applications);
    const compact =
      compactCalculations(block.applications, blockRows, consumed) || (wholeStep && givenLengths(block.applications, consumed).length > 0);
    const fragments = block.applications.map((app) => {
      const binding = app.binding;
      const onUse = (id: PointId) => {
        used.add(id);
      };
      // Applications of a grouped block are named in their own context.
      const naming = block.grouped ? context.forApplication(app.id) : context;
      const { plain, line, plainLine, plainPlane } = createMathNames(naming, onUse);
      if (section && binding.kind === 'perpendicular.plane-direction') add(`${line(binding.normal)}\\perp ${line(binding.line)}`);
      const folded = textbook(app, { block, naming, title, onUse });
      if (folded) {
        // A fold names its step once and lets the rest of its applications join it.
        title = folded.title || title;
        add(...folded.lines);
        notes.push(...folded.notes);
        return folded;
      }
      const applicationContext: Parameters<typeof math.renderApplication>[1] = {
        block,
        naming,
        title,
        onUse,
        presentation: {
          compactCalculations: compact,
          establishedEqualSides: Boolean(wholePlaneMedian),
          title:
            section && binding.kind === 'construction.foot-line'
              ? () => wording.footTitle(plainLine(binding.point, binding.foot))
              : undefined,
          note:
            section && binding.kind === 'metric.right-triangle-altitude'
              ? () =>
                  wording.metricNote(
                    [binding.a, binding.at, binding.b].map(plain).join(''),
                    plainLine(binding.at, binding.foot),
                    plainPlane(roles.facePlane),
                  )
              : undefined,
        },
      };
      const fragment =
        extensions.map((render) => render(app, applicationContext)).find((fragment) => fragment !== null) ??
        math.renderApplication(app, applicationContext);
      if (!fragment) throw new Error(`No mathematical fragment for ${app.rule}`);
      title = fragment.title;
      add(
        ...(wholePlaneMedian
          ? medianPlaneDistanceLines(wholePlaneMedian, app, fragment.lines, createMathNames(naming, onUse))
          : fragment.lines),
      );
      const trihedron = block.applications.map((member) => member.binding).find((binding) => binding.kind === 'volume.trirectangular');
      if (binding.kind === 'definition.box' && trihedron?.kind === 'volume.trirectangular')
        notes.push(boxAdjacentNote(isCubeFigure(snapshot.figure), ';'));
      else notes.push(...fragment.notes);
      return fragment;
    });
    const criteria = block.applications.filter((app) => app.binding.kind === 'perpendicular.two-directions');
    const directions = block.applications.filter((app) => app.binding.kind === 'perpendicular.plane-direction');
    if (criteria.length === 1 && directions.length === 1) {
      const criterion = criteria[0],
        direction = directions[0],
        c = criterion.binding,
        d = direction.binding;
      if (
        c.kind === 'perpendicular.two-directions' &&
        d.kind === 'perpendicular.plane-direction' &&
        d.plane === c.plane &&
        d.normal.every((point) => c.line.includes(point)) &&
        direction.premises.some((ref) => ref.app === criterion.id)
      ) {
        const replaced = new Set([
          ...fragments[block.applications.indexOf(criterion)].notes,
          ...fragments[block.applications.indexOf(direction)].notes,
        ]);
        const retained = notes.filter((note) => !replaced.has(note));
        notes.splice(
          0,
          notes.length,
          ...retained,
          tr('{{0}} ⟂ {{1}} и {{2}}, пересекающимся в {{3}} в ({{4}}); значит {{0}} ⟂ ({{4}}) и лежащей в ней прямой {{5}}.', [
            c.line.map(plain).join(''),
            c.first.map(plain).join(''),
            c.second.map(plain).join(''),
            plain(c.intersection),
            plainPlane(c.plane),
            d.line.map(plain).join(''),
          ]),
        );
      }
    }
    title = cubeEdgesTitle(block.applications) ?? title;
    const prism = prismSection(block.applications);
    if (prism) {
      const { transfer, altitude, criterion, distance, metric, introduction, near, far } = prism;
      const vertical = line(metric.first),
        join = line([far, near]),
        median = line([altitude.vertex, near]),
        side = line(altitude.side);
      lines.splice(
        0,
        lines.length,
        `${line([introduction.a, near])}=${line([near, introduction.b])}`,
        `${join}\\parallel ${vertical},\\quad ${join}=${vertical}=${rootValue(squared(far, near)).tex}`,
        ...(compact
          ? [
              `${median}^{2}=\\dfrac34 ${side}^{2}=${productSubstitutionTex([radDiv(radFromInt(3), radFromInt(4))!, squared(...altitude.side)])}`,
            ]
          : [
              `${median}^{2}=\\dfrac34 ${side}^{2}`,
              `${median}^{2}=${productSubstitutionTex([radDiv(radFromInt(3), radFromInt(4))!, squared(...altitude.side)])}`,
            ]),
        `${median}=${rootValue(squared(altitude.vertex, near)).tex}`,
        `${line(criterion.line)}\\perp ${line(criterion.first)},\\quad ${line(criterion.line)}\\perp ${line(criterion.second)}`,
        `${line(criterion.line)}\\perp (${plane(criterion.plane)})`,
        `${join}\\perp ${median}`,
        `${distanceName(distance.point)}=${distanceName(distance.other)}`,
      );
      const quad =
        near === transfer.m ? [transfer.a, transfer.p, transfer.m, transfer.h] : [transfer.p, transfer.a, transfer.h, transfer.m];
      title = wording.sectionTitle(plainPlane(criterion.plane));
      notes.splice(
        0,
        notes.length,
        tr(
          'Построим {{0}} — середину {{1}}. Равные параллельные половины дают параллелограмм {{2}}. Медиана {{3}} равностороннего основания — высота; Пифагор. Боковые рёбра ⟂ основаниям; переносим ⟂ по параллельности. {{4}} и {{5}} пересекаются в {{6}}; по двум прямым {{7}} ⟂ ({{8}}). {{9}} ∥ {{10}} ⊂ ({{11}}), поэтому расстояния равны.',
          [
            plain(near),
            plainLine(introduction.a, introduction.b),
            quad.map(plain).join(''),
            plainLine(altitude.vertex, near),
            criterion.first.map(plain).join(''),
            criterion.second.map(plain).join(''),
            plain(criterion.intersection),
            criterion.line.map(plain).join(''),
            plainPlane(criterion.plane),
            plainLine(distance.point, distance.other),
            distance.carrier.map(plain).join(''),
            plainPlane(distance.plane),
          ],
        ),
      );
    }
    if (sideAltitudeSection(block.applications)) {
      const altitude = block.applications
        .map((app) => app.binding)
        .find((binding) => binding.kind === 'regular.side-altitude' || binding.kind === 'metric.isosceles-altitude')!;
      const criterion = block.applications.map((app) => app.binding).find((binding) => binding.kind === 'perpendicular.two-directions')!;
      const normal = block.applications.map((app) => app.binding).find((binding) => binding.kind === 'perpendicular.plane-direction')!;
      if (
        (altitude.kind === 'regular.side-altitude' || altitude.kind === 'metric.isosceles-altitude') &&
        criterion.kind === 'perpendicular.two-directions' &&
        normal.kind === 'perpendicular.plane-direction'
      ) {
        const foot = altitude.kind === 'regular.side-altitude' ? altitude.foot : altitude.midpoint;
        const height = plainLine(altitude.vertex, foot),
          side = (altitude.kind === 'regular.side-altitude' ? altitude.side : [altitude.a, altitude.b]).map(plain).join('');
        title = tr('Перпендикуляр {{0}} к плоскости ({{1}})', [height, plainPlane(criterion.plane)]);
        notes.splice(
          0,
          notes.length,
          block.defines === foot ? wording.midpointNote(plain(foot), side) : wording.givenMidpoint(plain(foot), side),
          altitude.kind === 'regular.side-altitude'
            ? tr('Медиана {{0}} равностороннего основания — высота; её длину находим по Пифагору.', [height])
            : tr('Медиана к основанию равнобедренного треугольника — высота; длина — по Пифагору.'),
          tr('Боковое ребро {{0}} перпендикулярно основанию, значит, и {{1}}.', [normal.normal.map(plain).join(''), height]),
          criterionNote(criterion),
        );
        if (has('distance.perpendicular') || has('distance.from-foot')) notes.push(tr('Его длина — расстояние до плоскости.'));
      }
    }
    // Name calculation blocks by their actual mathematical objects, never by a serial number.
    if (
      !block.defines &&
      !block.applications.some(
        (app) =>
          app.rule.startsWith('area.') ||
          app.rule.startsWith('volume.') ||
          ['metric.right-triangle-altitude', 'distance.affine-scale', 'distance.share-scale', 'distance.equal-transfer'].includes(app.rule),
      )
    ) {
      const segments = block.applications
        .filter((app) => app.rule.startsWith('metric.') || app.rule === 'regular.radius' || app.rule === 'regular.side-altitude')
        .flatMap((app) => neededOutputs(app))
        .filter((claim) => claim.kind === 'length-sq');
      if (segments.length) title = segmentLengthsTitle(segments.map((claim) => claim.segment.map(plain).join('')));
    }
    // A construction block explains its geometric descendants once, in mathematical sentences.
    const elementarySection = block.applications.every(
      (app) =>
        ![
          'area.right-triangle',
          'area.equilateral',
          'area.heron',
          'area.base-altitude',
          'area.edge-scale',
          'volume.base-height',
          'volume.trirectangular',
          'volume.affine-scale',
          'distance.from-volume',
        ].includes(app.rule),
    );
    if (section && elementarySection && has('construction.foot-line') && has('perpendicular.two-directions')) {
      notes.splice(
        0,
        notes.length,
        wording.footNote(
          plain(roles.foot),
          plainLine(roles.apex, roles.midpoint),
          plainPlane(roles.sectionPlane),
          plainLine(roles.centre, roles.foot),
          plainLine(roles.cycle[0], roles.cycle[1]),
          plainPlane(roles.facePlane),
        ),
      );
    }
    const sectionCriterion = block.applications.some(
      (app) => app.binding.kind === 'perpendicular.two-directions' && app.binding.plane === roles.sectionPlane,
    );
    if (section && elementarySection && sectionCriterion) {
      const introduction = block.applications.map((app) => app.binding).find((binding) => binding.kind === 'construction.midpoint');
      if (!introduction || introduction.kind !== 'construction.midpoint')
        throw new Error('Pilot section block has no midpoint introduction');
      const centreDefinition = snapshot.points[roles.centre].definition;
      if (centreDefinition.kind !== 'midpoint' && centreDefinition.kind !== 'division')
        throw new Error('Pilot centre has no diagonal definition');
      title = wording.sectionTitle(plainPlane(roles.sectionPlane));
      notes.splice(
        0,
        notes.length,
        wording.sectionNote(
          plain(introduction.point),
          plainLine(introduction.a, introduction.b),
          plain(roles.centre),
          plainLine(roles.centre, roles.midpoint),
          plainLine(roles.cycle[0], roles.cycle[1]),
          plainLine(roles.apex, roles.centre),
          plainPlane(roles.sectionPlane),
          plainLine(centreDefinition.a, centreDefinition.b),
        ),
      );
    }
    if (!section && has('metric.right-triangle-altitude') && has('distance.perpendicular'))
      notes.push(tr('Его длина — расстояние до плоскости.'));
    const teachingText = teaching && lateralVolumeParagraph(snapshot, proof, teaching, block, { plain, plainLine, plainPlane });
    if (teachingText) {
      if (teachingText.title) title = teachingText.title;
      notes.splice(0, notes.length, teachingText.note);
    }
    if (wholePlaneMedian) {
      const text = medianPlaneDistanceText(
        wholePlaneMedian,
        createMathNames(context, (id) => used.add(id)),
      );
      title = text.title;
      notes.splice(0, notes.length, text.note);
    }
    const given = unstatedLengths(givenLengths(block.applications, consumed), lines, line);
    if (given.length) {
      lines.unshift(...givenLengthLines(given, line));
      if (
        !title &&
        block.applications.every(
          (app) => app.rule === 'source.admit' || app.rule.startsWith('definition.') || app.rule.startsWith('incidence.'),
        )
      )
        title = segmentLengthsTitle(given.flatMap((group) => group.segments.map((segment) => plainLine(...segment))));
    }
    // A step that only reads the distance from a proved foot says so, whatever the figure.
    if (!title && (has('distance.from-foot') || has('distance.perpendicular'))) title = tr('Расстояние до плоскости');
    if (!title) {
      const containment = block.applications
        .flatMap((app) => app.outputs)
        .find((claim): claim is Extract<Claim, { kind: 'line-in-plane' }> => claim.kind === 'line-in-plane');
      if (!containment) {
        title = tr('Свойства заданной фигуры');
        const values = block.applications
          .flatMap((app) => app.outputs)
          .filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
        for (const value of values) add(`${line(value.segment)}=${rootValue(value.value).tex}`);
      } else {
        title = tr('Прямая {{0}} в плоскости ({{1}})', [containment.line.map(plain).join(''), plainPlane(containment.plane)]);
        add(`${line(containment.line)}\\subset (${plane(containment.plane)})`);
        notes.push(
          tr('Точки {{0}} и {{1}} принадлежат ({{2}}), поэтому прямая {{0}}{{1}} содержится в этой плоскости.', [
            plain(containment.line[0]),
            plain(containment.line[1]),
            plainPlane(containment.plane),
          ]),
        );
      }
    }
    if (!notes.length) notes.push(tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.', []));
    const cues: Cue[] = [];
    const carriers = new Set(fragments.flatMap((fragment) => fragment.planes));
    for (const id of carriers) {
      const points = context.plane(id);
      points.forEach((point) => used.add(point.id));
      const carrier = planeFromPoints(points[0].position, points[1].position, points[2].position)!;
      cues.push({
        kind: 'plane',
        plane: carrier,
        outline: points.map((point) => point.position),
        label: plainPlane(id),
        color: id === roles.facePlane ? 'b' : 'aux',
      });
    }
    // Deduplicate by semantic endpoints, retaining the first label and highlight color.
    const shownSegments = new Set<string>();
    const segmentCue = (segment: LineRef, color: CueColor = 'a') => {
      const key = JSON.stringify([...segment].sort());
      if (shownSegments.has(key) || segment[0] === segment[1]) return;
      shownSegments.add(key);
      cues.push({
        kind: 'segment',
        from: context.point(segment[0]).position,
        to: context.point(segment[1]).position,
        label: plainLine(...segment),
        color,
      });
    };
    const available = (id: PointId) => used.has(id);
    for (const [a, b] of [
      [roles.apex, roles.centre],
      [roles.centre, roles.midpoint],
      [roles.apex, roles.midpoint],
      [roles.centre, roles.foot],
    ] as const) {
      if (
        available(a) &&
        available(b) &&
        ((b === roles.foot && (has('construction.foot-line') || has('metric.right-triangle-altitude') || has('distance.perpendicular'))) ||
          (b !== roles.foot && (has('metric.right-triangle-altitude') || sectionCriterion)))
      )
        segmentCue([a, b], b === roles.foot ? 'result' : 'a');
    }
    const segments = new Map<string, LineRef>();
    const retain = (segment: LineRef) => segments.set([...segment].sort().join('\0'), segment);
    for (const fragment of fragments) for (const segment of fragment.segments) retain(segment);
    for (const segment of segments.values()) segmentCue(segment);
    // The step that concludes the distance draws it, also where the argument never names a foot (a height read out
    // of a volume, a proportion of distances): the perpendicular from the point to the plane.
    if (block.applications.some((app) => app.id === proof.root.app)) {
      const points = context.plane(goal.targetPlane),
        carrier = planeFromPoints(points[0].position, points[1].position, points[2].position),
        from = context.point(goal.target).position,
        to = carrier && footOnPlane(from, carrier);
      const drawn = (a: V3, b: V3) => (vEq(a, from) && vEq(b, to!)) || (vEq(a, to!) && vEq(b, from));
      if (to) {
        // A segment already drawn between the point and its foot is the distance: it takes the result colour.
        const at = cues.findIndex((cue) => cue.kind === 'segment' && drawn(cue.from, cue.to));
        const existing = cues[at];
        if (existing?.kind === 'segment') cues[at] = { ...existing, color: 'result' };
        else cues.push({ kind: 'segment', from, to, label: 'd', color: 'result' });
        // A point the proof has already named at the foot is lettered where the distance ends on it.
        const named = Object.keys(proof.points).find((id) => vEq(proof.points[id], to));
        if (named !== undefined) used.add(named);
      }
    }
    for (const id of used) {
      const point = context.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: id === roles.foot ? 'result' : 'aux' });
    }
    const inversePreparation = inversePyramidPreparationNote(snapshot, block, { plain, plainLine });
    if (inversePreparation) notes.splice(0, notes.length, inversePreparation);
    if (volumeMethod && block.id === firstBlock) {
      const preparation = volumePreparationNote(snapshot, block, { plain, plainLine });
      if (preparation) notes.splice(0, notes.length, preparation);
      notes.unshift(tr('Найдём объём независимо от искомого расстояния, затем используем d = 3V/S.'));
    }
    const axialText = axial && axialGeometryParagraph(axial, block, { plain, plainLine, plainPlane });
    if (axialText) {
      title = axialText.title;
      notes.splice(0, notes.length, axialText.note);
    }
    const explanation = [...new Set(notes)].join(' ');
    return { title, lines: [...new Set(lines)], note: explanation, cues, uses: [...used] };
  };
}

/** Read only checked witnesses; the renderer never supplies a missing mathematical premise. */
function squareSection(snapshot: ProofSnapshot, proof: ReplayedProof, goal: PointPlaneRoles): SquareSection | null {
  if (proof.context.method !== 'synthetic') return null;
  const radiusApp = proof.applications.find(
    (app) =>
      app.binding.kind === 'square.midpoint-radius' ||
      (app.binding.kind === 'regular.radius' && app.binding.cycle.length === 4 && !!app.binding.sideMidpoint),
  );
  const radius = radiusApp?.binding;
  const height = proof.applications.map((app) => app.binding).find((binding) => binding.kind === 'pyramid.stated-height');
  if (
    !radius ||
    (radius.kind !== 'square.midpoint-radius' && radius.kind !== 'regular.radius') ||
    !height ||
    height.kind !== 'pyramid.stated-height'
  )
    return null;
  const foot = proof.applications
    .map((app) => app.binding)
    .find((binding) => binding.kind === 'construction.foot-line' && binding.point === radius.centre);
  if (!foot || foot.kind !== 'construction.foot-line') return null;
  if (
    !proof.applications.some(
      (app) =>
        app.binding.kind === 'perpendicular.two-directions' &&
        app.binding.plane === goal.targetPlane &&
        app.binding.line.includes(radius.centre) &&
        app.binding.line.includes(foot.foot),
    )
  )
    return null;
  const criterion = proof.applications
    .map((app) => app.binding)
    .find(
      (binding) =>
        binding.kind === 'perpendicular.two-directions' &&
        requirePlaneTriple(snapshot, binding.plane).includes(radius.centre) &&
        requirePlaneTriple(snapshot, binding.plane).includes(height.apex),
    );
  if (!criterion || criterion.kind !== 'perpendicular.two-directions') return null;
  let cycle: Square;
  if (radius.kind === 'square.midpoint-radius') cycle = radius.square;
  else {
    const byId = new Map(proof.applications.map((app) => [app.id, app]));
    const division = radiusApp!.premises
      .map((ref) => byId.get(ref.app)!.outputs[ref.output])
      .find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === radius.sideMidpoint);
    if (!division) return null;
    const start = radius.cycle.indexOf(division.a);
    const direction = radius.cycle[(start + 1) % 4] === division.b ? 1 : -1;
    cycle = Array.from({ length: 4 }, (_, i) => radius.cycle[(start + direction * i + 4) % 4]) as unknown as Square;
  }
  return {
    cycle,
    apex: height.apex,
    centre: radius.centre,
    midpoint: radius.kind === 'square.midpoint-radius' ? radius.midpoint : radius.sideMidpoint!,
    foot: foot.foot,
    basePlane: height.base,
    facePlane: goal.targetPlane,
    sectionPlane: criterion.plane,
    target: goal.target,
  };
}

/** Raw semantic solution: application dispatch owns question/view/scale finishing exactly once. */
export function renderPointPlaneSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  roles: PointPlaneRoles,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || root.kind !== 'distance-sq' || root.point !== roles.target || root.plane !== roles.targetPlane)
    throw new Error('Point-plane template root does not match its semantic goal');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: POINT_PLANE_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(
    snapshot,
    proof,
    originalPlan,
    createPointPlaneTemplate(snapshot, proof, roles, originalPlan.blocks[0].id),
  );
  const carrier = snapshot.planes[roles.targetPlane];
  if (!('triple' in carrier)) throw new Error('Point-plane template requires a through-points plane');
  const written = (carrier.displayOrder ?? carrier.triple).map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question: pointPlaneWording().question(displayName(rendered.names[roles.target]), written),
    steps: [...rendered.steps],
    answerTex: `d = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
