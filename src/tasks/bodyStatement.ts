import { displayName } from '../math/format';
import type { Scene, SceneBody } from '../model/types';
import { givenRoundBodyHeight, roundBodyGivens } from '../model/roundBodyGivens';
export { givenRoundBodyHeight, roundBodyGivens } from '../model/roundBodyGivens';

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
