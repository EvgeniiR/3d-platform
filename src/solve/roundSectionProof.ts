import { tr } from '../i18n/messages';
/** Elementary premises for level sections, independent of surface chart angles. */
import type { BodyGeometry } from '../model/bodies';
import { cylinderSectionLevel } from '../model/roundSectionPremises';
import type { Scene } from '../model/types';
import { radEq, radFromInt, radIsZero } from '../math/rad';
import { displayName, escapeName, radToTex } from '../math/format';
import { vSub } from '../math/vec3';
import type { Cue, Pt, SolutionStep } from './types';

/** A label must remain distinct from existing point names in both renderers. */
export function sectionCenterName(points: readonly Pt[], scene?: Scene): string {
  const occupied = new Set([...points, ...(scene?.points ?? [])].map(point => displayName(point.name)));
  let name = 'O', index = 0;
  while (occupied.has(displayName(name))) name = `O${++index}`;
  return name;
}

export function cylinderLevelSectionPremises(
  scene: Scene | undefined,
  body: { id: string; geometry: BodyGeometry },
  selected: readonly Pt[],
): SolutionStep[] | null {
  if (!scene || body.geometry.kind !== 'cylinder' || selected.length !== 3) return null;
  const share = cylinderSectionLevel(scene, body, selected);
  if (share === null) return null;
  const atBase = radIsZero(share), atTop = radEq(share, radFromInt(1));
  const names = selected.map(point => escapeName(point.name));
  const plane = `(${names.join('')})`;
  const level = atBase ? '0' : atTop ? 'h' : `${radToTex(share)}h`;
  const pointCues: Cue[] = selected.map(point => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
  const normal = vSub(body.geometry.top, body.geometry.base);
  const sectionLabel = `(${selected.map(point => displayName(point.name)).join('')})`;
  const planeCues: Cue[] = [
    ...(atBase || atTop ? [] : [{ kind: 'plane' as const, plane: { point: body.geometry.base, normal }, color: 'b' as const, label: 'α' }]),
    { kind: 'plane', plane: { point: selected[0].position, normal }, color: 'a',
      label: atBase ? `${sectionLabel} = α` : atTop ? `${sectionLabel} = β` : sectionLabel },
    ...pointCues,
  ];
  return [{
    id: 'body-section-level',
    title: tr("Одинаковая высота над основанием"),
    lines: [`${names.map(name => `h_{${name}}`).join('=')}=${level}`],
    note: tr("Здесь h — высота цилиндра, а h с именем точки — её расстояние до плоскости нижнего основания. Образующие параллельны оси и равны h. Точки делят их в одинаковой доле от нижнего конца, поэтому находятся на одинаковой высоте независимо от выбора образующих."),
    cues: pointCues,
  }, {
    id: 'body-section-parallel',
    title: atBase || atTop ? tr("Плоскость основания") : tr("Плоскость, параллельная основаниям"),
    lines: [atBase ? `${plane}=\\alpha` : atTop ? `${plane}=\\beta` : `${plane}\\parallel\\alpha`],
    note: atBase || atTop
      ? tr("Обозначим плоскости нижнего и верхнего оснований через α и β. Все три точки лежат в {{0}} основании. Три различные точки окружности не лежат на одной прямой, поэтому задают плоскость этого основания.", [atBase ? tr("нижнем") : tr("верхнем")])
      : tr("Обозначим плоскость нижнего основания через α. Плоскость, параллельная α на найденной высоте внутри цилиндра, содержит все три точки. Различные образующие дают три различные точки окружности; они неколлинеарны и однозначно задают плоскость сечения."),
    cues: planeCues,
  }];
}
