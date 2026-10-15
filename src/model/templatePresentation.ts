/** Live template wording follows vertex slots, while keys and construction remain canonical. */
import { displayName } from '../math/format';
import type { NativeName, TemplateDef } from './templateParams';
import { templateNativeSlots } from './templateNativeSlots';
import type { Scene } from './types';

const nativeNames = new WeakMap<Scene, Map<string, NativeName>>();

export function templateNativeName(template: TemplateDef, scene: Scene): NativeName {
  if (scene.template?.id !== template.id) return displayName;
  const cached = nativeNames.get(scene)?.get(template.id);
  if (cached) return cached;
  let name: NativeName = displayName;
  const native = templateNativeSlots(template, scene);
  if (native) {
    const current = new Map(native.built.points.map((point, index) => [point.name, native.points[index]?.name ?? point.name]));
    name = (native) => displayName(current.get(native) ?? native);
  }
  const byTemplate = nativeNames.get(scene) ?? new Map<string, NativeName>();
  byTemplate.set(template.id, name);
  nativeNames.set(scene, byTemplate);
  return name;
}

export function presentTemplate(template: TemplateDef, scene: Scene): TemplateDef {
  const name = templateNativeName(template, scene);
  return {
    ...template,
    note: template.noteFor?.(name) ?? template.note,
    params: template.params.map((parameter) => {
      const presented = { ...parameter, label: parameter.labelFor?.(name) ?? parameter.label };
      return presented.kind === 'expr'
        ? presented
        : {
            ...presented,
            options: presented.options.map((option) => ({
              ...option,
              label: option.labelFor?.(name) ?? option.label,
              ...(option.statedFor ? { stated: option.statedFor(name) } : {}),
            })),
          };
    }),
  };
}
