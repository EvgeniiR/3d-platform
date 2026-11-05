import { tr } from '../../i18n/messages';
/**
 * The first step of the coordinate lesson: a point typed in as x, y, z. The form checks what the
 * teacher typed and names the action; the store decides the rest (a twin of the point is refused
 * there, in words).
 */

import { tryParseExact } from '../../math/parse';
import type { Action } from '../../app/store';
import { suggestAuxName } from '../../model/sceneObjects';
import type { Scene } from '../../model/types';

export interface CoordinatePointInput {
  /** `null`: the teacher has not typed a name, the next free letter is used. */
  name: string | null;
  x: string;
  y: string;
  z: string;
}

export type CoordinatePointField = 'name' | 'x' | 'y' | 'z';

export type CoordinatePointPlan =
  | { ok: true; action: Extract<Action, { type: 'add-derived-point' }> }
  | { ok: false; errors: Partial<Record<CoordinatePointField, string>> };

/** The name the point gets when the teacher types none. */
export const suggestedPointName = (scene: Scene): string => suggestAuxName(scene);

export function planCoordinatePoint(scene: Scene, input: CoordinatePointInput): CoordinatePointPlan {
  const errors: Partial<Record<CoordinatePointField, string>> = {};
  const name = (input.name ?? '').trim() || suggestedPointName(scene);
  if (scene.points.some((point) => point.name === name)) errors.name = tr('Имя «{{0}}» уже занято', [name]);
  const coordinates = { x: input.x.trim(), y: input.y.trim(), z: input.z.trim() };
  for (const axis of ['x', 'y', 'z'] as const) {
    if (coordinates[axis] === '') errors[axis] = tr('Введите число или выражение.');
    else {
      const parsed = tryParseExact(coordinates[axis]);
      if (!parsed.ok) errors[axis] = parsed.error;
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, action: { type: 'add-derived-point', def: { kind: 'coords', ...coordinates }, name, reveal: true } };
}
