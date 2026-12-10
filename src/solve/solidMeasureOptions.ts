import { tr } from '../i18n/messages';
import { pyramidBaseFace, resolvedPolyhedraOf } from '../model/polyhedra';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate } from '../model/templates';
import type { Scene, SceneBody } from '../model/types';
import { FIGURE_TARGET, type TaskKind } from './types';

export interface SolidMeasureOptions {
  surface?: 'lateral';
  divideByPi?: true;
}

export const isSolidMeasureKind = (kind: TaskKind): boolean => kind === 'solid-volume' || kind === 'solid-surface-area';

export function isSolidMeasureOptions(kind: TaskKind, value: unknown): value is SolidMeasureOptions {
  if (!isSolidMeasureKind(kind) || typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const options = value as Record<string, unknown>;
  const keys = Object.keys(options);
  return (
    keys.length > 0 &&
    keys.every(
      (key) =>
        (key === 'divideByPi' && options[key] === true) ||
        (key === 'surface' && options[key] === 'lateral' && kind === 'solid-surface-area'),
    )
  );
}

export const sameSolidMeasure = (one?: SolidMeasureOptions, other?: SolidMeasureOptions): boolean =>
  one?.surface === other?.surface && one?.divideByPi === other?.divideByPi;

const TWO_BASE_TEMPLATES = new Set(['cube', 'box', 'parallelepiped', 'prism', 'general-prism', 'trapezoid-prism', 'frustum-pyramid']);
const ONE_BASE_TEMPLATES = new Set(['pyramid', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron']);

/** A base is designated by its construction or template; choosing an arbitrary hull face would change the question. */
export function designatedMeasureBases(scene: Scene | undefined, target: string = FIGURE_TARGET): readonly (readonly string[])[] {
  if (!scene) return [];
  if (target !== FIGURE_TARGET) {
    const source = scene.polyhedra.find((polyhedron) => polyhedron.id === target);
    if (!source?.pyramidBase) return [];
    const resolved = resolvedPolyhedraOf(scene).find((polyhedron) => polyhedron.id === target);
    if (resolved?.pyramidBase !== 'current') return [];
    const base = pyramidBaseFace(source, resolved.faces);
    return base ? [base.ids] : [];
  }
  const template = scene.template && getTemplate(scene.template.id);
  if (!template || (!TWO_BASE_TEMPLATES.has(template.id) && !ONE_BASE_TEMPLATES.has(template.id))) return [];
  if (!figureFollowsTemplate(scene)) return [];
  const native = templateNativeSlots(template, scene);
  if (!native?.complete) return [];
  const vertices = native.points.flatMap((point) => (point?.role === 'vertex' ? [point.id] : []));
  if (ONE_BASE_TEMPLATES.has(template.id)) return [vertices.slice(0, -1)];
  return [vertices.slice(0, vertices.length / 2), vertices.slice(vertices.length / 2)];
}

export function solidMeasureSupport(
  scene: Scene | undefined,
  target: string | null,
  kind: SceneBody['kind'] | undefined = scene?.bodies.find((body) => body.id === target)?.kind,
) {
  return {
    lateral: kind ? kind !== 'sphere' : designatedMeasureBases(scene, target ?? FIGURE_TARGET).length > 0,
    divideByPi: kind !== undefined,
  };
}

export const lateralMeasureRefusal = (): string => tr('Для площади боковой поверхности выберите тело с указанными основаниями.');

export function solidMeasureRefusal(
  task: TaskKind,
  options: SolidMeasureOptions,
  support: ReturnType<typeof solidMeasureSupport>,
): string | null {
  if (!isSolidMeasureOptions(task, options)) return tr('Искомая величина не подходит для этого типа задачи.');
  if (options.surface === 'lateral' && !support.lateral) return lateralMeasureRefusal();
  if (options.divideByPi && !support.divideByPi) return tr('Деление на π доступно для объёма или площади поверхности круглого тела.');
  return null;
}
