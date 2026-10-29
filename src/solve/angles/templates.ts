import { renderParallelProjection } from '../templates/parallelProjection';
import { createParallelPropertiesTemplate } from '../templates/parallelProperties';
import { planeReference, requirePlaneTriple } from '../claim/planes';
/** Raw angle solutions assembled from goal-independent checked mathematical fragments. */
import { tr } from '../../i18n/messages';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { semanticPlaneCue } from '../claim/planeCue';
import { displayName, rootValue, radToPlain, valueInContextTex } from '../../math/format';
import { vAdd, vEq, vParallel, vSub } from '../../math/vec3';
import { RAD_ONE, RAD_ZERO, radEq, radNeg, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import { buildRenderPlan, renderProof } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type {
  AngleTarget,
  BlockTemplate,
  Claim,
  LineRef,
  ProofSnapshot,
  RenderBlock,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleRegistry,
} from '../claim/types';
import { fitNote, NOTE_BUDGET, type Cue, type CueColor, type Solution } from '../types';
import { angleFromValue, segmentLengthsTitle, conversionLines, conversionNote } from '../helpers';
import { createEqualIsoscelesCalculation } from '../templates/equalIsosceles';
import { createEqualSideCosineTemplate } from '../templates/equalSideCosine';
import { createConciseCosineTemplate, cosineLineReading, cosineLineReadingLines } from '../templates/cosineCalculation';
import { createMathNames, createMathTemplate } from '../templates/math';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createRegularExtensionTemplate } from '../templates/regularExtension';
import { createLinearAngleTemplate } from '../templates/linearAngle';
import { createNativeSolidPropertiesTemplate } from '../templates/nativeSolidProperties';
import { directedEqualityTex } from '../templates/parallelRelation';
import { createAngleMetricTemplate, legTangentLine, legTangentProducer } from '../templates/angleMetric';
import { createParallelHeightsTemplate } from '../templates/parallelHeights';
import { areaProjectionArgument } from './areaProjectionPresentation';
import { createAreaProjectionAngleTemplate } from '../templates/areaProjectionAngle';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { createSectionMetricDirectionTemplate } from '../templates/sectionMetricDirections';
import { createBoxCornersVolumeTemplate } from '../templates/boxCornersVolume';
import { createDistanceReadingsTemplate } from '../templates/distanceReadings';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import { createRegularDiameterTemplate } from '../templates/regularDiameter';
import { createDihedralRealizationTemplate } from '../templates/dihedralRealization';
import { createSectionIncidenceTemplate } from '../templates/sectionIncidence';
import { createSectionRatiosTemplate } from '../templates/sectionRatios';
import { createIncidenceSeparationTemplate } from '../templates/incidenceSeparation';
import { createPositionTemplate } from '../templates/positions';
import { createSectionShapesTemplate } from '../templates/sectionShapes';
import type { AngleMathFragment } from '../templates/angleTypes';
import {
  ANGLE_RENDER_POLICY,
  distanceAngleTransfer,
  equalPythagoreanCalculations,
  equalRadiusCalculations,
  compactMedian,
  compactAngleCalculations,
  regularPyramidAngleArgument,
  equalIsoscelesArgument,
  medianAngleArgument,
  equalSideCosine,
  nativeAngleSchema,
  orthogonalMedianReuse,
  rightAreaVolumeArgument,
  separateAltitudesArgument,
  triangularHeightArgument,
  centroidHeightBlock,
  nativeBoxIntersectionArgument,
  diameterCalculation,
  pairedLinearAngle,
} from './renderPolicy';
import type { AngleQuestion } from './types';
import { checkedBoxNormalWitness } from './boxDihedralPresentation';
import { boxAdjacentNote, isCubeFigure } from '../boxWording';

const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });

function template(snapshot: ProofSnapshot, proof: ReplayedProof, question: AngleQuestion): BlockTemplate {
  const math = createMathTemplate(snapshot, proof);
  const compactCosine = createEqualSideCosineTemplate(snapshot, proof);
  const conciseCosine = createConciseCosineTemplate(proof);
  const parallelProperties = createParallelPropertiesTemplate(snapshot, proof, math),
    regular = createRegularExtensionTemplate(snapshot, proof, math),
    elementary = createElementaryMetricTemplate(snapshot, proof, math),
    angle = createAngleMetricTemplate(snapshot, proof, math),
    linear = createLinearAngleTemplate(snapshot, proof, math),
    projection = createAngleProjectionTemplate(snapshot, proof, math),
    liftedPerpendicular = createSectionMetricDirectionTemplate(snapshot, proof, math),
    areaProjection = createAreaProjectionAngleTemplate(snapshot, proof, math),
    parallelHeights = createParallelHeightsTemplate(snapshot, proof, math),
    box = createBoxCornersVolumeTemplate(snapshot, proof, math),
    readings = createDistanceReadingsTemplate(snapshot, proof, math),
    divisionPair = createDivisionPairTemplate(snapshot, proof, math),
    diameter = createRegularDiameterTemplate(snapshot, proof, math),
    shapes = createSectionShapesTemplate(snapshot, proof, math),
    dihedral = createDihedralRealizationTemplate(snapshot, proof, math),
    parallelProjection = renderParallelProjection(snapshot, proof, math),
    sectionIncidence = createSectionIncidenceTemplate(snapshot, proof, math),
    sectionRatios = createSectionRatiosTemplate(snapshot, proof, math),
    nativeProperties = createNativeSolidPropertiesTemplate(snapshot, proof, math),
    separation = createIncidenceSeparationTemplate(snapshot, proof, math),
    positions = createPositionTemplate(snapshot, proof, math);
  const rayClaims = proof.applications
    .flatMap((app) => app.outputs)
    .filter((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle' && claim.target.kind === 'rays');
  return (block, naming) => {
    const terminal = cosineLineReading(proof, block.applications);
    const used = new Set<string>(),
      names = createMathNames(naming, (id) => {
        used.add(id);
      });
    const { plain, plainLine, plainPlane, line } = names;
    const lines: string[] = [],
      notes: string[] = [],
      fragments: AngleMathFragment[] = [];
    const face = block.grouped && nativeAngleSchema(proof) === 'face';
    const height = centroidHeightBlock(block.applications);
    const medianReuse = block.grouped && orthogonalMedianReuse(proof);
    const medians: { triangle: string; median: string; base: string }[] = [];
    const altitudeApps = block.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude');
    const sharedIsos =
      block.grouped && equalIsoscelesArgument(proof) && altitudeApps.length === 2
        ? createEqualIsoscelesCalculation(snapshot, proof, altitudeApps)
        : null;
    let altitudeAt = -1,
      altitudeNoteAt = -1;
    const compact = compactAngleCalculations(block.applications, proof);
    const calculations = equalPythagoreanCalculations(block.applications, proof);
    const radiusCalculations = equalRadiusCalculations(block.applications, proof);
    const calculatedRadii = new Map<
      readonly (typeof block.applications)[number][],
      { index: number; segments: LineRef[]; value: Extract<Claim, { kind: 'length-sq' }>['value'] }
    >();
    const calculatedLines = new Map<
      readonly (typeof block.applications)[number][],
      { index: number; noteIndex: number; triangles: string[]; segments: LineRef[]; value: Extract<Claim, { kind: 'length-sq' }>['value'] }
    >();
    const measurements: Extract<Claim, { kind: 'length-sq' }>[] = [];
    const givenSegments: LineRef[] = [];
    const givenShares = areaProjectionArgument(proof)
      ? block.applications
          .filter((app) => app.rule === 'source.admit')
          .flatMap((app) => math.neededOutputs(app))
          .filter((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division')
      : [];
    let givenSharesPrinted = false;
    // Notes that only restate a given share, which the step's formulas show as well.
    const restatedShares = new Set<string>();
    const directionReasons = new Map<string, { index: number; normal: LineRef; plane: string; lines: LineRef[] }>();
    const collinearReasons: { index: number; lines: LineRef[] }[] = [];
    const lineKey = (ids: LineRef) => JSON.stringify([...ids].sort());
    const projectionApp = block.applications.find(
      (app) => app.binding.kind === 'angle.line-plane-projection' && app.binding.at !== app.binding.foot,
    );
    const pairedFoot = projectionApp?.premises
      .map((ref) => block.applications.find((app) => app.id === ref.app))
      .find((app) => app?.binding.kind === 'projection.foot-plane');
    const pairedProjection = pairedFoot ? projectionApp : null;
    const diagonalsApp = block.applications.find((app) => app.binding.kind === 'section.diagonal-midpoints');
    const parallelogramApp = block.applications.find(
      (app) => app.binding.kind === 'section.parallelogram' || app.binding.kind === 'definition.native-rectangle',
    );
    // The diagonals of a parallelogram meet at their midpoint: one step proves the parallelogram and halves the diagonals.
    const diagonals = block.grouped && nativeAngleSchema(proof) === 'diagonals' && !!diagonalsApp && !!parallelogramApp;
    let title = '';
    for (const app of block.applications) {
      const applicationNaming = block.grouped ? naming.forApplication(app.id) : naming;
      const applicationNames = createMathNames(applicationNaming, (id) => used.add(id));
      const { plain, plainLine, line } = applicationNames;
      const context = {
        block,
        naming: applicationNaming,
        title,
        onUse: (id: string) => {
          used.add(id);
        },
      };
      let fragment =
        parallelProperties(app, context) ??
        regular(app, context) ??
        math.renderApplication(app, { ...context, presentation: { compactCalculations: compact } }) ??
        elementary(app, context) ??
        angle(app, context) ??
        linear(app, context) ??
        projection(app, context) ??
        liftedPerpendicular(app, context) ??
        areaProjection(app, context) ??
        parallelHeights(app, context) ??
        box(app, context) ??
        readings(app, context) ??
        divisionPair(app, context) ??
        diameter(app, context) ??
        shapes(app, context) ??
        dihedral(app, context) ??
        parallelProjection(app, context) ??
        sectionIncidence(app, context) ??
        sectionRatios(app, context) ??
        nativeProperties(app, context) ??
        separation(app, context) ??
        positions(app, context);
      if (!fragment) throw new Error(`No angle mathematical fragment for ${app.rule}`);
      if (app.binding.kind === 'distance.perpendicular' && !block.applications.some(({ rule }) => rule.startsWith('angle.')))
        fragment = {
          ...fragment,
          title:
            fragment.title ||
            tr('Расстояние от точки {{0}} до плоскости {{1}}', [plain(app.binding.point), `(${plainPlane(app.binding.plane)})`]),
          notes: [...fragment.notes, tr('Расстояние до плоскости равно длине перпендикуляра с основанием в этой плоскости.')],
        };
      if (diameterCalculation(app, proof)) {
        const b = app.binding;
        if (b.kind === 'regular.central-angle')
          fragment = {
            ...fragment,
            lines: [
              `\\angle ${applicationNames.tex(b.first)}${applicationNames.tex(b.centre)}${applicationNames.tex(b.second)}=180^\\circ`,
            ],
          };
        else if (b.kind === 'regular.chord') {
          const radius = math.premises(app).find((claim) => claim.kind === 'length-sq')!;
          const output = math.neededOutputs(app).find((claim) => claim.kind === 'length-sq')!;
          fragment = {
            ...fragment,
            lines: [
              `${line([b.first, b.second])}=2\\cdot ${line(radius.segment)}`,
              `${line([b.first, b.second])}=2\\cdot ${valueInContextTex(rootValue(radius.value), 'factor')}=${rootValue(output.value).tex}`,
            ],
          };
        }
      }
      if (pairedLinearAngle(app, block.applications)) {
        // Both perpendiculars remain checked ancestor conclusions; the ray producer already names this angle here.
        fragment = { ...fragment, lines: [] };
      }
      const nativeNormal =
        nativeBoxIntersectionArgument(proof) && app.binding.kind === 'perpendicular.plane-direction'
          ? checkedBoxNormalWitness(snapshot, proof, app.binding.normal, app.binding.plane)
          : null;
      if (nativeBoxIntersectionArgument(proof)) {
        const b = app.binding;
        if (b.kind === 'section.direction-contained') {
          fragment = { ...fragment, lines: [fragment.lines[0]], notes: [] };
        }
        if (nativeNormal && b.kind === 'perpendicular.plane-direction') {
          const first = line(nativeNormal.first),
            second = line(nativeNormal.second),
            normal = line(b.normal),
            plane = applicationNames.plane(b.plane);
          fragment = {
            ...fragment,
            lines: [
              `${normal}\\perp ${first},\\quad ${normal}\\perp ${second}`,
              `${first}\\cap ${second}=${applicationNames.tex(nativeNormal.intersection)}`,
              `${first},${second}\\subset (${plane})`,
              `${normal}\\perp (${plane})`,
              `${line(b.line)}\\subset (${plane})`,
            ],
            notes: [tr('Прямая, перпендикулярная двум пересекающимся прямым плоскости, перпендикулярна этой плоскости.')],
            segments: [...fragment.segments, nativeNormal.first, nativeNormal.second],
            uses: applicationNames.uses(),
          };
        }
      }

      title = fragment.title;
      if (
        diagonals &&
        ['construction.midpoint', 'section.parallelogram', 'definition.native-rectangle', 'section.diagonal-midpoints'].includes(app.rule)
      ) {
        fragments.push(fragment);
        continue;
      }
      if (distanceAngleTransfer(app, proof) && app.binding.kind === 'angle.line-plane-distance') {
        const { line: carrier, at, far } = app.binding;
        lines.push(`${line(carrier)}\\parallel ${line([at, far])}`);
        notes.push(
          tr('{{0}} ∥ {{1}}. Замена прямой параллельной сохраняет угол с плоскостью.', [plainLine(...carrier), plainLine(at, far)]),
        );
      }
      const calculation = calculations.find((group) => group.includes(app));
      const radiusCalculation = radiusCalculations.find((group) => group.includes(app));
      if (sharedIsos && app.binding.kind === 'metric.isosceles-altitude') {
        sharedIsos.record(app, context, fragment);
        if (altitudeAt < 0) {
          altitudeAt = lines.length;
          altitudeNoteAt = notes.length;
          lines.push('');
          notes.push('');
        }
      } else if (radiusCalculation && app.binding.kind === 'regular.radius') {
        const segment: LineRef = [app.binding.centre, app.binding.vertex];
        const output = math.neededOutputs(app).find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!;
        const existing = calculatedRadii.get(radiusCalculation);
        if (existing) existing.segments.push(segment);
        else {
          lines.push(...fragment.lines.slice(0, -1));
          calculatedRadii.set(radiusCalculation, { index: lines.length, segments: [segment], value: output.value });
          lines.push('');
        }
      } else if (calculation && app.binding.kind === 'metric.pythagoras') {
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!;
        const existing = calculatedLines.get(calculation);
        const triangle = [app.binding.a, app.binding.at, app.binding.b].map(plain).join('');
        if (existing) {
          existing.segments.push(output.segment);
          existing.triangles.push(triangle);
        } else {
          lines.push(...fragment.lines.slice(0, -1));
          calculatedLines.set(calculation, {
            index: lines.length,
            noteIndex: notes.length,
            triangles: [triangle],
            segments: [output.segment],
            value: output.value,
          });
          notes.push('');
          lines.push('');
        }
      } else if (compactMedian(app, block.applications)) {
        // The shared Pythagorean result already establishes equal sides; the midpoint has its own earlier definition.
        lines.push(...fragment.lines.slice(2));
      } else if (medianReuse && app.binding.kind === 'metric.isosceles-altitude') {
        const { vertex, a, b, midpoint } = app.binding;
        lines.push(`${line([vertex, a])}=${line([vertex, b])}`, `${line([vertex, midpoint])}\\perp ${line([a, b])}`);
        medians.push({ triangle: [vertex, a, b].map(plain).join(''), median: plainLine(vertex, midpoint), base: plainLine(a, b) });
      } else if (terminal && app === terminal.reading) {
        lines.push(...cosineLineReadingLines(fragment.lines));
      } else if (terminal && app === terminal.producer) {
        lines.push(...conciseCosine(app, context)!.lines);
      } else if (face && equalSideCosine(app, proof) && app.binding.kind === 'angle.cosine') {
        lines.push(...compactCosine(app, context)!.lines);
      } else if (app.binding.kind === 'angle.cosine' && conciseCosine(app, context)) {
        lines.push(...conciseCosine(app, context)!.lines);
      } else lines.push(...fragment.lines);
      // Combine repeated geometric reasons without changing any checked application.
      if (!height)
        switch (app.binding.kind) {
          case 'source.admit':
            if (givenShares.length > 1 && app.outputs.some((claim) => claim.kind === 'division')) {
              if (!givenSharesPrinted)
                notes.push(
                  tr('Заданные направленные доли: {{0}}.', [
                    givenShares
                      .map((claim) =>
                        tr('{{0}} на {{1}} от {{2}} — {{3}}', [
                          plain(claim.point),
                          plainLine(claim.a, claim.b),
                          plain(claim.a),
                          radToPlain(claim.t),
                        ]),
                      )
                      .join('; '),
                  ]),
                );
              givenSharesPrinted = true;
            } else {
              notes.push(...fragment.notes);
              if (app.outputs.some((claim) => claim.kind === 'division')) for (const note of fragment.notes) restatedShares.add(note);
            }
            break;
          case 'projection.foot-plane':
            if (app !== pairedFoot) notes.push(...fragment.notes);
            break;
          case 'angle.line-plane-projection':
            notes.push(
              ...(app === pairedProjection
                ? fragment.notes.filter(
                    (note) =>
                      note !==
                      tr(
                        'Основание перпендикуляра определяет проекцию прямой. Угол между прямой и плоскостью равен углу прямой с этой проекцией.',
                      ),
                  )
                : fragment.notes),
            );
            break;
          case 'regular.side-altitude':
            notes.push(
              app.binding.cycle.length === 6 && app.binding.side.includes(app.binding.foot)
                ? tr(
                    'Каждая короткая диагональ равна двум высотам равностороннего треугольника со стороной основания; её квадрат равен 3a².',
                  )
                : fragment.notes.join(' '),
            );
            break;
          case 'metric.isosceles-altitude':
            if (!medianReuse && !sharedIsos) notes.push(...fragment.notes);
            break;
          case 'metric.pythagoras':
            if (!calculation) notes.push(...fragment.notes);
            break;
          case 'angle.cosine':
            notes.push(face && equalSideCosine(app, proof) ? compactCosine(app, context)!.notes.join(' ') : fragment.notes.join(' '));
            break;
          case 'definition.box':
            // The parallelogram step of the diagonals names the edges it needs itself.
            if (!diagonals) notes.push(boxAdjacentNote(isCubeFigure(snapshot.figure), ','));
            break;
          case 'definition.prism':
            notes.push(tr('В прямой призме перенос совмещает основания; боковые рёбра перпендикулярны основаниям.'));
            break;
          case 'regular.centre':
            if (app.binding.cycle.length === 4)
              notes.push(tr('Диагонали квадрата делятся пополам, поэтому их середина {{0}} — центр.', [plain(app.binding.centre)]));
            else notes.push(...fragment.notes);
            break;
          case 'pyramid.height-direction':
            notes.push(
              ...(regularPyramidAngleArgument(proof)
                ? [
                    tr('{{0}} — высота правильной пирамиды к основанию ({{1}}), поэтому {{0}} ⟂ ({{1}}).', [
                      plainLine(app.binding.apex, app.binding.centre),
                      applicationNames.plainPlane(app.binding.base),
                    ]),
                  ]
                : fragment.notes),
            );
            break;
          case 'regular.radius':
            notes.push(
              ...(app.binding.cycle.length === 4 && regularPyramidAngleArgument(proof)
                ? [tr('Радиусы квадрата — половины диагоналей; их длину находим по Пифагору.')]
                : fragment.notes),
            );
            break;
          case 'regular.central-angle':
            notes.push(
              tr('Равные центральные углы делят 360° на {{0}} частей; берём угол не более 180°.', [String(app.binding.cycle.length)]),
            );
            break;
          case 'perpendicular.plane-direction': {
            if (nativeNormal) {
              notes.push(...fragment.notes);
              break;
            }
            const binding = app.binding,
              key = JSON.stringify([lineKey(binding.normal), binding.plane]);
            let reason = directionReasons.get(key);
            if (!reason) {
              reason = { index: notes.length, normal: binding.normal, plane: binding.plane, lines: [] };
              directionReasons.set(key, reason);
              notes.push('');
            }
            if (!reason.lines.some((line) => lineKey(line) === lineKey(binding.line))) reason.lines.push(binding.line);
            break;
          }
          case 'parallel.on-line': {
            const lines = [app.binding.first, app.binding.second];
            const connected = collinearReasons.filter((reason) =>
              reason.lines.some((line) => lines.some((other) => lineKey(line) === lineKey(other))),
            );
            const reason = connected[0] ?? { index: notes.length, lines: [] };
            if (!connected.length) {
              collinearReasons.push(reason);
              notes.push('');
            }
            for (const other of connected.slice(1)) {
              reason.lines.push(...other.lines);
              collinearReasons.splice(collinearReasons.indexOf(other), 1);
            }
            for (const line of lines) if (!reason.lines.some((other) => lineKey(line) === lineKey(other))) reason.lines.push(line);
            break;
          }
          case 'angle.right-ratio': {
            const binding = app.binding;
            if (binding.at === binding.right) {
              notes.push(...fragment.notes);
              break;
            }
            const far = [binding.at, binding.a, binding.b].find((id) => id !== binding.at && id !== binding.right)!;
            const lengths = math.premises(app).filter((claim) => claim.kind === 'length-sq');
            const known = (first: string, second: string) => lengths.some((claim) => lineKey(claim.segment) === lineKey([first, second]));
            notes.push(
              known(binding.at, binding.right) && known(binding.at, far)
                ? tr('Косинус острого угла прямоугольного треугольника — отношение прилежащего катета к гипотенузе.')
                : tr('По Пифагору находим недостающую сторону; косинус острого угла — отношение прилежащего катета к гипотенузе.'),
            );
            break;
          }
          case 'parallel.perpendicular-transfer':
            notes.push(tr('Перпендикулярность сохраняется при замене прямой параллельной.'));
            break;
          default:
            notes.push(...fragment.notes);
        }
      fragments.push(fragment);
      if (app.rule === 'source.admit')
        for (const claim of math.neededOutputs(app))
          if (claim.kind === 'length-sq') {
            if (
              face ||
              medianReuse ||
              equalIsoscelesArgument(proof) ||
              medianAngleArgument(proof) ||
              rightAreaVolumeArgument(proof) ||
              separateAltitudesArgument(proof) ||
              triangularHeightArgument(proof) ||
              regularPyramidAngleArgument(proof)
            ) {
              measurements.push(claim);
              line(claim.segment);
            } else lines.push(`${line(claim.segment)}=${rootValue(claim.value).tex}`);
          } else if (claim.kind === 'division') givenSegments.push([claim.a, claim.b], [claim.a, claim.point], [claim.point, claim.b]);
    }
    if (diagonals && diagonalsApp?.binding.kind === 'section.diagonal-midpoints' && parallelogramApp) {
      const { cycle, point } = diagonalsApp.binding,
        [a, b, c, d] = cycle;
      const polygon = cycle.map(plain).join('');
      lines.unshift(
        ...[directedEqualityTex([a, b], [d, c], names, null)].filter((row) => row !== null),
        `${line([a, point])}=${line([point, c])},\\quad ${line([b, point])}=${line([point, d])}`,
      );
      notes.unshift(
        tr('{{0}} Диагонали параллелограмма пересекаются в точке {{1}} и делятся ею пополам.', [
          tr('Рёбра {{0}} и {{1}} параллелепипеда равны и параллельны, поэтому {{2}} — параллелограмм.', [
            plainLine(a, b),
            plainLine(d, c),
            polygon,
          ]),
          plain(point),
        ]),
      );
      title = tr('Диагонали параллелограмма {{0}} делятся пополам', [polygon]);
    }
    if (height)
      notes.push(
        ...block.applications
          .filter((app) => app.binding.kind === 'regular.radius')
          .flatMap((app) => math.renderApplication(app, { block, naming })?.notes ?? []),
        tr(
          '{{0}} — центр равностороннего {{1}}: доля на медиане {{2}} от {{3}} равна {{4}}. Длина высоты {{5}} задана; {{5}} ⟂ ({{6}}), поэтому {{5}} ⟂ {{7}}. {{8}} и {{9}} коллинеарны, значит, {{5}} ⟂ {{9}}.',
          [
            plain(height.centre.centre),
            height.centre.cycle.map(plain).join(''),
            plainLine(height.construction.a, height.construction.b),
            plain(height.construction.a),
            radToPlain(height.construction.t),
            plainLine(height.height.apex, height.height.centre),
            plainPlane(height.height.base),
            height.directions.map((b) => plainLine(...b.line)).join(', '),
            plainLine(...height.transfer.first),
            plainLine(...height.transfer.second),
          ],
        ),
      );
    if (pairedProjection?.binding.kind === 'angle.line-plane-projection') {
      const b = pairedProjection.binding;
      notes.push(
        tr(
          '{{0}} лежит в ({{1}}), а {{2}} ⟂ ({{1}}), поэтому {{0}} — ортогональная проекция {{3}}. Прямая {{4}} — проекция {{5}}, значит, искомый угол равен {{6}}.',
          [
            plain(b.foot),
            plainPlane(b.plane),
            plainLine(b.far, b.foot),
            plain(b.far),
            plainLine(b.at, b.foot),
            plainLine(...b.line),
            `∠${plain(b.far)}${plain(b.at)}${plain(b.foot)}`,
          ],
        ),
      );
    }
    if (sharedIsos) {
      const joined = sharedIsos.finish();
      lines.splice(altitudeAt, 1, ...joined.lines);
      notes[altitudeNoteAt] = joined.notes.join(' ');
      title = joined.title;
    }
    if (medians.length) {
      title = tr('Медианы {{0}}', [medians.map((item) => item.median).join(', ')]);
      notes.push(
        tr('В равнобедренных треугольниках {{0}} медианы {{1}} проведены к общему основанию {{2}} и являются высотами.', [
          medians.map((item) => item.triangle).join(', '),
          medians.map((item) => item.median).join(', '),
          medians[0].base,
        ]),
      );
    }
    if (medianReuse) {
      const criterion = block.applications.find((app) => app.binding.kind === 'perpendicular.two-directions')?.binding;
      if (criterion?.kind === 'perpendicular.two-directions')
        title = tr('Прямая {{0}} перпендикулярна плоскости ({{1}})', [plainLine(...criterion.line), plainPlane(criterion.plane)]);
    }
    for (const calculation of calculatedLines.values()) {
      lines[calculation.index] = `${calculation.segments.map((segment) => line(segment)).join('=')}=${rootValue(calculation.value).tex}`;
      notes[calculation.noteIndex] = tr(
        'В прямоугольных треугольниках {{0}} катеты попарно равны. Одна подстановка по Пифагору даёт все указанные гипотенузы.',
        [calculation.triangles.join(', ')],
      );
    }
    for (const calculation of calculatedRadii.values())
      lines[calculation.index] = `${calculation.segments.map((segment) => line(segment)).join('=')}=${rootValue(calculation.value).tex}`;
    const measured: (typeof measurements)[] = [];
    for (const claim of measurements) {
      const group = measured.find(([first]) => radEq(first.value, claim.value));
      if (group) group.push(claim);
      else measured.push([claim]);
    }
    lines.unshift(
      ...measured.map(
        (group) =>
          `${[...new Map(group.map((claim) => [lineKey(claim.segment), claim.segment])).values()].map((segment) => line(segment)).join('=')}=${rootValue(group[0].value).tex}`,
      ),
    );
    for (const reason of directionReasons.values())
      notes[reason.index] = tr('{{0}} ⟂ ({{1}}), {{2}} ⊂ ({{1}}), поэтому {{0}} ⟂ {{2}}.', [
        plainLine(...reason.normal),
        plainPlane(reason.plane),
        reason.lines.map((line) => plainLine(...line)).join(', '),
      ]);
    for (const reason of collinearReasons)
      notes[reason.index] = tr('Отрезки {{0}} лежат на одной прямой.', [reason.lines.map((line) => plainLine(...line)).join(', ')]);
    // The formulas retain the named perpendiculars; a long authored name must
    // not make a repeated explanation of the plane-direction criterion overflow.
    if ([...new Set(notes.filter(Boolean))].join(' ').length > NOTE_BUDGET)
      for (const reason of directionReasons.values())
        notes[reason.index] = tr('Перпендикуляр к плоскости перпендикулярен направлениям прямых в ней.');
    if ([...new Set(notes.filter(Boolean))].join(' ').length > NOTE_BUDGET)
      for (const reason of collinearReasons) notes[reason.index] = tr('Указанные отрезки лежат на одной прямой.');
    // A note over the budget first drops the given shares that its formulas state anyway.
    if ([...new Set(notes.filter(Boolean))].join(' ').length > NOTE_BUDGET) {
      const kept = notes.filter((note) => note && !restatedShares.has(note));
      if (kept.length) notes.splice(0, notes.length, ...kept);
    }
    const root = block.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
    if (root?.kind === 'angle' && (root.target.kind === 'dihedral' || root.target.kind === 'planes')) {
      const magnitude = rootValue(root.value.cosSquared);
      const cosine =
        root.value.cosSign < 0
          ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
          : magnitude;
      // An acute angle whose answer is an arctg is argued through the tangent, like every other angle answer.
      if (root.value.cosSign >= 0) {
        const rootApp = block.applications.find((app) => app.id === proof.root.app)!;
        // An angle read from the legs of a right triangle is closed by its tangent, with no sine or cosine computed.
        const legs = legTangentProducer(proof.applications, rootApp),
          byLegs = legs ? legTangentLine(legs, cosine, line, block.applications.includes(legs)) : [];
        if (byLegs.length) lines.push(...byLegs);
        else {
          lines.push(...conversionLines('arccos', cosine));
          notes.push(conversionNote('arccos', cosine, [...new Set(notes.filter(Boolean))].join(' ')).trim());
        }
      }
      lines.push(`\\varphi=${root.target.kind === 'dihedral' ? '\\theta=' : ''}${angleFromValue('arccos', cosine).tex}`);
    }
    if (
      !block.defines &&
      !medians.length &&
      !sharedIsos &&
      !block.applications.some(
        (app) =>
          app.rule.startsWith('angle.') ||
          app.rule.startsWith('area.') ||
          app.rule.startsWith('volume.') ||
          [
            'regular.centre',
            'square.centre',
            'pyramid.height-direction',
            'metric.right-triangle-altitude',
            'distance.affine-scale',
            'distance.share-scale',
            'distance.equal-transfer',
          ].includes(app.rule),
      )
    ) {
      const lengths = block.applications
        .flatMap((app) => math.neededOutputs(app))
        .filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
      if (lengths.length) title = segmentLengthsTitle(lengths.map((claim) => claim.segment.map(plain).join('')));
    }
    const intersection = nativeBoxIntersectionArgument(proof)
      ? block.applications.find((app) => app.binding.kind === 'section.parallel-membership')?.binding
      : null;
    if (intersection?.kind === 'section.parallel-membership')
      title = tr('Прямая {{0}} в плоскости ({{1}})', [plainLine(intersection.through, intersection.point), plainPlane(intersection.plane)]);
    if (!title) {
      const outputs = block.applications.flatMap((app) => app.outputs);
      const contained = outputs.find((claim): claim is Extract<Claim, { kind: 'line-in-plane' }> => claim.kind === 'line-in-plane');
      // The title names the block's conclusion: a proved perpendicularity before the membership it rests on.
      const orthogonal = outputs.find(
        (claim): claim is Extract<Claim, { kind: 'orthogonal-directions' }> => claim.kind === 'orthogonal-directions',
      );
      const perpendicular = outputs.find((claim): claim is Extract<Claim, { kind: 'line-perp-plane' }> => claim.kind === 'line-perp-plane');
      if (orthogonal)
        title = tr('Перпендикулярные направления {{0}} и {{1}}', [
          orthogonal.first.map(plain).join(''),
          orthogonal.second.map(plain).join(''),
        ]);
      else if (perpendicular)
        title = tr('Прямая {{0}} перпендикулярна плоскости ({{1}})', [
          perpendicular.line.map(plain).join(''),
          plainPlane(perpendicular.plane),
        ]);
      if (contained) {
        title ||= tr('Прямая {{0}} в плоскости ({{1}})', [contained.line.map(plain).join(''), plainPlane(contained.plane)]);
        lines.push(`${line(contained.line)}\\subset (${names.plane(contained.plane)})`);
      } else title ||= tr('Свойства заданной фигуры');
    }
    // A dependency-safe refinement may leave a plane-direction conclusion in
    // its own paragraph; its mathematical statement then supplies the formula.
    if (!lines.length)
      for (const app of block.applications)
        if (app.binding.kind === 'perpendicular.plane-direction') lines.push(`${line(app.binding.normal)}\\perp ${line(app.binding.line)}`);
    if (!notes.some(Boolean))
      notes.push(
        block.applications.every((app) => app.rule === 'source.admit')
          ? tr('Используем заданные длины.')
          : tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.', []),
      );
    const cues: Cue[] = [];
    for (const id of new Set(fragments.flatMap((fragment) => fragment.planes))) {
      naming.planeRef(id).refs.forEach((point) => used.add(point));
      cues.push(semanticPlaneCue(snapshot, naming, id));
    }
    for (const app of block.applications)
      if (app.binding.kind === 'angle.area-projection') {
        const b = app.binding;
        for (const [triangle, color] of [
          [b.triangle, 'a'],
          [b.projected, 'b'],
        ] as const) {
          triangle.forEach((id) => used.add(id));
          cues.push({
            kind: 'polygon',
            points: triangle.map((id) => naming.point(id).position),
            color,
            label: triangle.map(plain).join(''),
            filled: true,
          });
        }
      }
    const segments = new Set<string>();
    const segment = (ids: LineRef, color: CueColor = 'a') => {
      const key = JSON.stringify([...ids].sort());
      if (ids[0] === ids[1] || segments.has(key) || vEq(naming.point(ids[0]).position, naming.point(ids[1]).position)) return;
      segments.add(key);
      cues.push({
        kind: 'segment',
        from: naming.point(ids[0]).position,
        to: naming.point(ids[1]).position,
        label: plainLine(...ids),
        color,
      });
    };
    if (block.applications.some((app) => app.id === proof.root.app) && question.target.kind === 'lines') {
      segment(question.target.first, 'a');
      segment(question.target.second, 'b');
    }
    for (const ids of givenSegments) segment(ids);
    for (const fragment of fragments) for (const ids of fragment.segments) segment(ids);
    const shownAngles = new Set<string>();
    for (const fragment of fragments)
      for (const ray of fragment.angles ?? []) {
        const target: AngleTarget = { kind: 'rays', at: ray.at, first: ray.first, second: ray.second },
          key = targetKey(target);
        if (shownAngles.has(key)) continue;
        shownAngles.add(key);
        const claim = rayClaims.find((claim) => targetKey(claim.target) === key);
        const value = claim?.value ?? ray.value;
        if (!value) continue;
        const at = naming.point(ray.at).position,
          first = naming.point(ray.first).position,
          second = naming.point(ray.second).position;
        // A straight or a zero angle (the central angle of opposite vertices) has no arc to draw.
        if (vParallel(vSub(first, at), vSub(second, at))) continue;
        const label = `∠${plain(ray.first)}${plain(ray.at)}${plain(ray.second)}`;
        cues.push({
          kind: 'angle',
          at,
          toward1: first,
          toward2: second,
          color: 'aux',
          label: value.cosSign < 0 && question.kind !== 'dihedral-edge' ? tr('Промежуточный угол {{0}}', [label]) : label,
        });
      }
    // The step that concludes an angle between planes or a dihedral angle draws the angle the answer names: the linear
    // angle itself, or, for an angle between planes only (the answer is acute), its supplement when the linear angle is
    // obtuse. A dihedral angle keeps its obtuse linear angle.
    const rootApp = block.applications.find((app) => app.id === proof.root.app);
    if (rootApp && root?.kind === 'angle' && (root.target.kind === 'dihedral' || root.target.kind === 'planes')) {
      // The linear angle is the last premise of the application that concludes the signed dihedral angle.
      const dihedralApp = proof.applications.find((app) =>
        app.outputs.some((claim) => claim.kind === 'angle' && claim.target.kind === 'dihedral'),
      );
      const linear = dihedralApp && math.premises(dihedralApp).at(-1);
      if (linear?.kind === 'angle' && linear.target.kind === 'rays') {
        const at = naming.point(linear.target.at).position,
          first = naming.point(linear.target.first).position,
          second = naming.point(linear.target.second).position;
        used.add(linear.target.at);
        used.add(linear.target.first);
        used.add(linear.target.second);
        cues.push({
          kind: 'angle',
          at,
          toward1: first,
          toward2: linear.value.cosSign < 0 && root.target.kind === 'planes' ? vSub(vAdd(at, at), second) : second,
          color: 'result',
          label: 'φ',
        });
      }
    }
    for (const id of used)
      cues.push({ kind: 'point', at: naming.point(id).position, label: displayName(naming.point(id).name), color: 'aux' });
    const planeCriterion =
      block.applications.some((app) => app.rule === 'square.diagonal-directions') &&
      block.applications.some((app) => app.rule === 'perpendicular.two-directions') &&
      block.applications.some((app) => app.rule === 'perpendicular.planes') &&
      block.applications.every(
        (app) =>
          app.rule.startsWith('incidence.') ||
          ['square.diagonal-directions', 'perpendicular.plane-direction', 'perpendicular.two-directions', 'perpendicular.planes'].includes(
            app.rule,
          ),
      );
    if (planeCriterion) title = tr('Признак перпендикулярности плоскостей');
    const note = planeCriterion
      ? tr(
          'Диагонали квадрата перпендикулярны. Перпендикулярность двум пересекающимся прямым плоскости даёт перпендикуляр к ней. Плоскость, содержащая этот перпендикуляр, перпендикулярна данной плоскости.',
        )
      : terminal
        ? fitNote(
            [...new Set(notes.filter(Boolean))].join(' '),
            tr(
              'По теореме косинусов находим угол между указанными лучами. Каждый луч лежит на соответствующей заданной прямой или параллелен ей. Вычисленный косинус положителен, поэтому угол острый и равен углу между прямыми. Для острого угла синус положителен.',
            ),
          )
        : [...new Set(notes.filter(Boolean))].join(' ');
    return { title, lines: [...new Set(lines)], note, cues, uses: [...used] };
  };
}

/** The ordinary templates validate proof-local paragraph refinements before common teaching ranking. */
export function createAngleRenderPolicy(snapshot: ProofSnapshot, rules: RuleRegistry, question: AngleQuestion): RenderPolicy {
  return {
    ...ANGLE_RENDER_POLICY,
    id: `${ANGLE_RENDER_POLICY.id}:checked-notes`,
    partition(proof) {
      const initial = buildRenderPlan(snapshot, proof, rules, { policy: ANGLE_RENDER_POLICY });
      let stages = initial.blocks.map((block) => block.applications.map((app) => app.id));
      const originalOwner = new Map(initial.blocks.flatMap((block, at) => block.applications.map((app) => [app.id, at] as const)));
      const archive = new Map(proof.applications.map((app) => [app.id, app]));
      const original = template(snapshot, proof, question);
      // New concrete producers can add explanatory sentences to an otherwise familiar calculation.
      // Refine whole-application paragraphs against the actual names and locale, retaining every checked dependency.
      for (let attempt = 0; attempt <= proof.applications.length; attempt++) {
        const policy = { ...ANGLE_RENDER_POLICY, partition: () => stages };
        const plan = buildRenderPlan(snapshot, proof, rules, { policy });
        stages = plan.blocks.map((block) => block.applications.map((app) => app.id));
        let over: RenderBlock | undefined;
        try {
          renderProof(snapshot, proof, plan, (block, naming) => {
            const text = original(block, naming);
            if (text.note.length > NOTE_BUDGET || text.lines.reduce((count, line) => count + line.split('\\\\').length, 0) > 9) {
              over = block;
              throw Error('Angle paragraph exceeds the ordinary note or row bound');
            }
            return text;
          });
          stages = plan.blocks.map((block) => block.applications.map((app) => app.id));
          // A balanced split can be conservative. Connected consumer paragraphs may rejoin when their actual full text fits.
          if (attempt)
            for (let at = 0; at + 1 < stages.length;) {
              const joined = [...stages[at], ...stages[at + 1]];
              const prior = new Set(stages[at]);
              const connected = stages[at + 1].some((id) => archive.get(id)!.premises.some((port) => prior.has(port.app)));
              if (
                (!connected && new Set(joined.map((id) => originalOwner.get(id))).size !== 1) ||
                joined.reduce((count, id) => count + archive.get(id)!.introduces.length, 0) > 1
              ) {
                at++;
                continue;
              }
              const proposed = [...stages.slice(0, at), joined, ...stages.slice(at + 2)];
              try {
                const checkedPlan = buildRenderPlan(snapshot, proof, rules, {
                  policy: { ...ANGLE_RENDER_POLICY, partition: () => proposed },
                });
                const checked = renderProof(snapshot, proof, checkedPlan, original);
                if (checked.steps.some((step) => step.lines.reduce((count, line) => count + line.split('\\\\').length, 0) > 9)) {
                  at++;
                  continue;
                }
                const next = checkedPlan.blocks.map((block) => block.applications.map((app) => app.id));
                if (next.length >= stages.length) {
                  at++;
                  continue;
                }
                stages = next;
              } catch {
                at++;
              }
            }
          return stages;
        } catch (error) {
          if (!over || over.applications.length < 2) throw error;
          const ids = new Set(over.applications.map((app) => app.id));
          const at = stages.findIndex((stage) => stage.some((id) => ids.has(id)));
          const members = over.applications.map((app) => app.id),
            cut = Math.floor(members.length / 2);
          stages = [...stages.slice(0, at), members.slice(0, cut), members.slice(cut), ...stages.slice(at + 1)];
        }
      }
      throw Error('Angle paragraphs exceed their finite application domain');
    },
  };
}

/** No scaling, view assignment or legacy deduplication occurs at this boundary. */
export function renderAngleSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: AngleQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || root.kind !== 'angle' || targetKey(root.target) !== targetKey(question.target))
    throw new Error('Angle template root does not match its semantic question');
  const originalPlan =
    suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: createAngleRenderPolicy(snapshot, rules, question) });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, template(snapshot, proof, question));
  const name = (id: string) => displayName(rendered.names[id]);
  const written = (id: string) => {
    requirePlaneTriple(snapshot, id);
    return planeReference(snapshot.planes[id]).refs.map(name);
  };
  const writtenPlane = (id: string) => {
    const definition = readPlaneRef(planeReference(snapshot.planes[id]));
    if (typeof definition === 'string') throw Error('Invalid checked angle plane');
    return formatPlane(definition, { point: name, line: (a, b) => name(a) + name(b), plane: (ids) => ids.map(name).join('') }, 'field');
  };
  let text: string;
  const target = question.target;
  switch (target.kind) {
    case 'lines':
      text = tr('Угол между прямыми {{0}}{{1}} и {{2}}{{3}}', [...target.first, ...target.second].map(name));
      break;
    case 'line-plane':
      text = tr('Угол между прямой {{0}} и плоскостью {{1}}', [target.line.map(name).join(''), writtenPlane(target.plane)]);
      break;
    case 'planes':
      text = tr('Угол между плоскостями {{0}}{{1}}{{2}} и {{3}}{{4}}{{5}}', [...written(target.first), ...written(target.second)]);
      break;
    case 'dihedral':
      text = tr(
        'Двугранный угол при ребре {{0}}{{1}} между гранями с точками {{2}} и {{3}}',
        [...target.edge, target.first, target.second].map(name),
      );
      break;
  }
  const magnitude = rootValue(root.value.cosSquared);
  const cosine =
    root.value.cosSign < 0
      ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
      : magnitude;
  const solution: Solution = {
    method: proof.context.method,
    question: text,
    steps: [...rendered.steps],
    answerTex: `\\varphi = ${question.target.kind === 'line-plane' ? angleFromValue('arcsin', rootValue(radSub(RAD_ONE, root.value.cosSquared))).tex : angleFromValue('arccos', cosine).tex}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
