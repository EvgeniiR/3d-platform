/** Exact axial rectangle or trapezoid for a round-body dimension argument. */
import { tr } from '../i18n/messages';
import { vSub } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import { bodyFrame } from '../model/bodySurface';
import { solidSection } from '../model/solidSection';
import { lookAcross } from './stepViews';

export function axialSectionDrawing(body: Extract<BodyGeometry, { kind: 'cylinder' | 'frustum' }>) {
  const frame = bodyFrame(vSub(body.top, body.base));
  if (typeof frame === 'string') return null;
  const cut = solidSection(body, { point: body.base, normal: frame.second });
  if (!cut.ok || cut.section.kind !== 'polygon' || cut.section.shape !== 'axial') return null;
  const name = tr('Осевое сечение');
  return {
    polygon: cut.section.polygon,
    note: cut.note,
    view: lookAcross(frame.second, tr('на осевое сечение'), body.base, { full: name, short: name }),
  };
}
