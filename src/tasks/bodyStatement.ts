import { displayName } from '../math/format';
import type { Scene, SceneBody } from '../model/types';
import { givenRoundBodyHeight, roundBodyGivens } from '../model/roundBodyGivens';
export { givenRoundBodyHeight, roundBodyGivens } from '../model/roundBodyGivens';

/**
 * The body's name in the genitive, for a heading that says what is being measured.
 *
 * «Площадь полной поверхности: конус с вершиной S, центром основания O и радиусом 3,
 * высота равна 4» spliced the whole description into a heading that stands above every
 * step of the solution and repeats what the statement says three lines above it. A
 * heading names the body instead: a cylinder by the ends of its axis, a cone by its
 * apex, a sphere by its centre — the points a textbook names them by.
 */
export function bodyGenitiveName(scene: Scene, body: SceneBody): string {
  const at = (id: string) => displayName(scene.points.find((point) => point.id === id)?.name ?? '?');
  if (body.kind === 'cylinder') return `цилиндра ${at(body.base)}${at(body.top)}`;
  if (body.kind === 'cone') return `конуса с вершиной ${at(body.apex)}`;
  return `шара с центром ${at(body.center)}`;
}

/** One body description is shared by catalogue previews and linked lesson references. */
export function statementBodyText(scene: Scene, body: SceneBody): string {
  const at = (id: string) => displayName(scene.points.find((point) => point.id === id)?.name ?? '?');
  const radius = body.radius.kind === 'expr' ? body.radius.value
    : body.radius.kind === 'to-point' ? `${at(body.radius.from)}${at(body.radius.to)}`
      : `${body.radius.kind === 'face-incircle' ? 'вписанной' : 'описанной'} окружности ${body.radius.refs.map(at).join('')}`;
  const text = body.kind === 'cylinder' ? `цилиндр ${at(body.base)}${at(body.top)} радиуса ${radius}`
    : body.kind === 'cone' ? `конус с вершиной ${at(body.apex)}, центром основания ${at(body.base)} и радиусом ${radius}`
      : `шар с центром ${at(body.center)} и радиусом ${radius}`;
  const height = givenRoundBodyHeight(scene, body);
  const dimensions = height === null ? text : `${text}, высота равна ${height}`;
  const { coordinatePoints } = roundBodyGivens(scene, body);
  if (coordinatePoints.length === 0) return dimensions;
  const coordinates = coordinatePoints.map((point) => point.def.kind === 'coords'
    ? `${displayName(point.name)}(${point.def.x}; ${point.def.y}; ${point.def.z})` : '').join(', ');
  return `${dimensions}, в прямоугольной системе координат заданы точки ${coordinates}`;
}
