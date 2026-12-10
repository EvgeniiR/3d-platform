import { tr } from '../i18n/messages';
import { coordinateList } from '../i18n/numbers';
import { displayName, exactValue, piValue, piValuePlain } from '../math/format';
import { dimensionalPlain, type MeasureScale } from '../math/dimension';
import { parseExact } from '../math/parse';
import { statedQuantity } from './statementProse';
import type { Scene, SceneBody } from '../model/types';
import { describeRadius, describeRelatedBody } from '../model/sceneWording';
import { givenRoundBodyHeight, roundBodyGivens, roundTemplateGivens } from '../model/roundBodyGivens';
import { coneRadiusFromSlant } from '../model/templatesRound';
export { givenRoundBodyHeight, roundBodyGivens } from '../model/roundBodyGivens';

/**
 * The body's name in the genitive, for a heading that says what is being measured.
 *
 * “Total surface area: a cone with apex S, base centre O and radius 3, height 4” spliced the whole description into a heading that stands above every
 * step of the solution and repeats what the statement says three lines above it. A
 * heading names the body instead: a cylinder by the ends of its axis, a cone by its
 * apex, a sphere by its centre — the points a textbook names them by.
 */
export function bodyGenitiveName(scene: Scene, body: SceneBody): string {
  const at = (id: string) => displayName(scene.points.find((point) => point.id === id)?.name ?? '?');
  if (body.kind === 'cylinder') return tr('цилиндра {{0}}{{1}}', [at(body.base), at(body.top)]);
  if (body.kind === 'cone') return tr('конуса с вершиной {{0}}', [at(body.apex)]);
  if (body.kind === 'frustum') return tr('усечённого конуса {{0}}{{1}}', [at(body.base), at(body.top)]);
  return tr('шара с центром {{0}}', [at(body.center)]);
}

/**
 * One body description is shared by catalogue previews and linked lesson references.
 *
 * A stated size is a given, and a given is written in the magnitude its answer will carry:
 * “cylinder OO₁ of radius 2 cm, height 5 cm” stands above “V = 20π cm³”, the same rule
 * the template's own parameters follow. Only a number takes the label — a radius named by
 * two points or by a circle of the figure is a name, and a coordinate is a reading of the
 * frame rather than a length, so neither of those is labelled.
 */
export function statementBodyText(scene: Scene, body: SceneBody, scale: MeasureScale, asTaskField = false): string {
  // A body inscribed in or circumscribed about a figure is stated by that relation: no radius, no height, no coordinates.
  const related = describeRelatedBody(scene, body);
  if (related !== null) return related;
  const at = (id: string) => displayName(scene.points.find((point) => point.id === id)?.name ?? '?');
  if (body.kind === 'frustum') {
    // Both radii are stated; a radius that is a number takes the magnitude, one that is a name stays a name.
    const radiusText = (definition: SceneBody['radius']) =>
      definition.kind === 'expr' ? statedQuantity(definition.value, 1, scale) : describeRadius(scene, definition);
    const text = tr(
      asTaskField
        ? 'усечённый конус {{0}}{{1}} с радиусами оснований {{2}} и {{3}}'
        : 'усечённый конус {{0}}{{1}}, радиусы оснований {{2}} и {{3}}',
      [at(body.base), at(body.top), radiusText(body.radius), radiusText(body.topRadius)],
    );
    const height = asTaskField ? givenRoundBodyHeight(scene, body) : null;
    const dimensions = height === null ? text : tr('{{0}} и высотой {{1}}', [text, statedQuantity(height, 1, scale)]);
    const { coordinatePoints } = roundBodyGivens(scene, body);
    if (coordinatePoints.length === 0) return dimensions;
    const coordinates = coordinatePoints
      .map((point) =>
        point.def.kind === 'coords' ? `${displayName(point.name)}${coordinateList([point.def.x, point.def.y, point.def.z])}` : '',
      )
      .join(', ');
    return tr('{{0}}, в прямоугольной системе координат заданы точки {{1}}', [dimensions, coordinates]);
  }
  const verified = roundTemplateGivens(scene, body);
  if (body.kind === 'sphere' && verified?.radiusMatches && verified.params.radiusMode === 'volume') {
    const volume = piValuePlain(piValue(exactValue(parseExact(verified.params.volumeFactor))));
    return tr('шар с центром {{0}}. Объём шара равен {{1}}', [at(body.center), dimensionalPlain(volume, 3, scale)]);
  }
  if (body.kind === 'cone' && verified?.heightMatches && coneRadiusFromSlant(verified.params.heightMode)) {
    const { params } = verified;
    const name = tr('конус с вершиной {{0}} и центром основания {{1}}', [at(body.apex), at(body.base)]);
    const slant = statedQuantity(params.slantHeight, 1, scale);
    return params.heightMode === 'slant-angle'
      ? tr('{{0}}. Образующая равна {{1}} и наклонена к плоскости основания под углом {{2}}°', [name, slant, params.slantInclination])
      : tr('{{0}}. Высота равна {{1}}, образующая равна {{2}}', [name, statedQuantity(params.h, 1, scale), slant]);
  }
  const axialDiagonalGiven = verified?.heightMatches && verified.params.heightMode === 'axial-diagonal';
  const diameter =
    verified?.radiusMatches && verified.params.radiusMode === 'diameter' ? statedQuantity(verified.params.diameter, 1, scale) : null;
  const definition = body.radius;
  // A radius defined by a distance reads as a clause of its own, over a name without a radius.
  const clause = definition.kind === 'to-plane' || definition.kind === 'body-radius' ? describeRadius(scene, definition) : null;
  const radius =
    definition.kind === 'expr'
      ? statedQuantity(definition.value, 1, scale)
      : definition.kind === 'to-point'
        ? `${at(definition.from)}${at(definition.to)}`
        : definition.kind === 'to-plane' || definition.kind === 'body-radius'
          ? ''
          : tr('{{0}} окружности {{1}}', [
              definition.kind === 'face-incircle' ? tr('вписанной') : tr('описанной'),
              definition.refs.map(at).join(''),
            ]);
  const text =
    clause !== null
      ? tr('{{0}}, радиус {{1}}', [
          body.kind === 'cylinder'
            ? tr('цилиндр {{0}}{{1}}', [at(body.base), at(body.top)])
            : body.kind === 'cone'
              ? tr('конус с вершиной {{0}} и центром основания {{1}}', [at(body.apex), at(body.base)])
              : tr('шар с центром {{0}}', [at(body.center)]),
          clause,
        ])
      : diameter !== null
        ? body.kind === 'cylinder'
          ? tr(
              axialDiagonalGiven ? 'цилиндр {{0}}{{1}}. Диаметр основания равен {{2}}' : 'цилиндр {{0}}{{1}} с диаметром основания {{2}}',
              [at(body.base), at(body.top), diameter],
            )
          : body.kind === 'cone'
            ? tr('конус с вершиной {{0}}, центром основания {{1}} и диаметром основания {{2}}', [at(body.apex), at(body.base), diameter])
            : tr('шар с центром {{0}} и диаметром {{1}}', [at(body.center), diameter])
        : body.kind === 'cylinder'
          ? tr('цилиндр {{0}}{{1}} радиуса {{2}}', [at(body.base), at(body.top), radius])
          : body.kind === 'cone'
            ? tr('конус с вершиной {{0}}, центром основания {{1}} и радиусом {{2}}', [at(body.apex), at(body.base), radius])
            : tr('шар с центром {{0}} и радиусом {{1}}', [at(body.center), radius]);
  const height = givenRoundBodyHeight(scene, body);
  let dimensions = height === null ? text : tr('{{0}}, высота равна {{1}}', [text, statedQuantity(height, 1, scale)]);
  if (verified?.heightMatches && body.kind !== 'sphere') {
    if (verified.params.heightMode === 'slant')
      dimensions = tr(asTaskField ? '{{0}}. Образующая равна {{1}}' : '{{0}}, а образующая равна {{1}}', [
        text,
        statedQuantity(verified.params.slantHeight, 1, scale),
      ]);
    else if (verified.params.heightMode === 'inclination')
      dimensions = tr('{{0}}, а угол образующей с плоскостью основания равен {{1}}°', [text, verified.params.slantInclination]);
    else if (axialDiagonalGiven)
      dimensions = tr('{{0}}. Диагональ осевого сечения равна {{1}}', [text, statedQuantity(verified.params.axialDiagonal, 1, scale)]);
  }
  const { coordinatePoints } = roundBodyGivens(scene, body);
  if (coordinatePoints.length === 0) return dimensions;
  const coordinates = coordinatePoints
    .map((point) =>
      point.def.kind === 'coords' ? `${displayName(point.name)}${coordinateList([point.def.x, point.def.y, point.def.z])}` : '',
    )
    .join(', ');
  return tr('{{0}}, в прямоугольной системе координат заданы точки {{1}}', [dimensions, coordinates]);
}
