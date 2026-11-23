import type { Vec } from '../../../geometry/vec';
import { reading, type DiagramLabel, type DiagramLine, type DiagramPoint, type DiagramText, type Tone } from '../../stage/diagram';

export const degreeText = (angle: number): string => reading(angle, 1) + '°';
export const stroke = (a: Vec, b: Vec, tone: Tone, width = 2, opacity = 1): DiagramLine => ({ points: [a, b], tone, width, opacity });
export const tag = (at: Vec, text: DiagramText, tone: Tone = 'ink', offset: readonly [number, number] = [0, -15]): DiagramLabel => ({
  at,
  text,
  tone,
  offset,
});
export const point = (at: Vec, tone: Tone, radius = 3.6): DiagramPoint => ({ at, tone, radius });
