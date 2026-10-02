import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { dimensionalPlain, type MeasureScale } from '../math/dimension';
import type { Scene, SceneBody } from '../model/types';
import { givenRoundBodyHeight, roundBodyGivens } from '../model/roundBodyGivens';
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
  if (body.kind === 'cylinder') return tr("цилиндра {{0}}{{1}}", [at(body.base), at(body.top)]);
  if (body.kind === 'cone') return tr("конуса с вершиной {{0}}", [at(body.apex)]);
  return tr("шара с центром {{0}}", [at(body.center)]);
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
export function statementBodyText(scene: Scene, body: SceneBody, scale: MeasureScale): string {
  const at = (id: string) => displayName(scene.points.find((point) => point.id === id)?.name ?? '?');
  const radius = body.radius.kind === 'expr' ? dimensionalPlain(body.radius.value, 1, scale)
    : body.radius.kind === 'to-point' ? `${at(body.radius.from)}${at(body.radius.to)}`
      : tr("{{0}} окружности {{1}}", [body.radius.kind === 'face-incircle' ? tr("вписанной") : tr("описанной"), body.radius.refs.map(at).join('')]);
  const text = body.kind === 'cylinder' ? tr("цилиндр {{0}}{{1}} радиуса {{2}}", [at(body.base), at(body.top), radius])
    : body.kind === 'cone' ? tr("конус с вершиной {{0}}, центром основания {{1}} и радиусом {{2}}", [at(body.apex), at(body.base), radius])
      : tr("шар с центром {{0}} и радиусом {{1}}", [at(body.center), radius]);
  const height = givenRoundBodyHeight(scene, body);
  const dimensions = height === null ? text : tr("{{0}}, высота равна {{1}}", [text, dimensionalPlain(height, 1, scale)]);
  const { coordinatePoints } = roundBodyGivens(scene, body);
  if (coordinatePoints.length === 0) return dimensions;
  const coordinates = coordinatePoints.map((point) => point.def.kind === 'coords'
    ? `${displayName(point.name)}(${point.def.x}; ${point.def.y}; ${point.def.z})` : '').join(', ');
  return tr("{{0}}, в прямоугольной системе координат заданы точки {{1}}", [dimensions, coordinates]);
}
