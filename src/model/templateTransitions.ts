/** Plans a change of givens once, for the editor's loss preview and the reducer. */
import { tr } from '../i18n/messages';
import { radToPlain } from '../math/format';
import { figureFollowsTemplate } from './sceneTemplate';
import { activeChoiceOptions, activeParams, getTemplate, templateBuildContext } from './templates';
import type { Scene } from './types';
import { presentTemplate, templateNativeName } from './templatePresentation';

export interface TemplateParamChange {
  params: Record<string, string>;
  error: string | null;
}

export function planTemplateParamChange(
  scene: Scene,
  templateId: string,
  draft: Record<string, string>,
  key: string,
  value: string,
): TemplateParamChange {
  const params = { ...draft, [key]: value };
  const template = getTemplate(templateId);
  if (!template) return { params, error: null };

  // A contextual mode can disappear when another field changes. Reset its selector
  // in the same edit so the ordinary fields and their existing drafts work again.
  let resetMode = false;
  for (const parameter of template.params) {
    if (parameter.kind !== 'choice' || parameter.key === key) continue;
    const selected = parameter.options.find((option) => option.value === params[parameter.key]);
    if (!selected?.when || activeChoiceOptions(template, parameter, params).includes(selected)) continue;
    params[parameter.key] = parameter.default;
    resetMode = true;
  }

  const selector = template.params.find((parameter) => parameter.key === key);
  if (
    !(resetMode || (selector?.kind === 'choice' && selector.role === 'givens')) ||
    !scene.template ||
    scene.template.id !== templateId ||
    !figureFollowsTemplate(scene)
  )
    return { params, error: null };

  const before = new Set(activeParams(template, draft).map((parameter) => parameter.key));
  const source = templateBuildContext(template, scene.template.params, templateNativeName(template, scene));
  let error: string | null = null;
  for (const parameter of activeParams(presentTemplate(template, scene), params)) {
    // Remembered input, including a refused draft, belongs to the teacher. Only the
    // first activation of a new field obtains a value from the current figure.
    if (before.has(parameter.key) || draft[parameter.key] !== undefined) continue;
    if (parameter.kind === 'choice' && (!parameter.given || parameter.role)) continue;
    // Templates without an inverse length construction keep their normal defaults.
    // A named or angular given must be matched, never silently replaced by a default.
    if (parameter.kind === 'expr' && !template.deriveInput) continue;
    let reason: string | null = null;
    let derived: string | null = null;
    try {
      if (parameter.kind === 'expr') {
        const exact = template.deriveInput!(parameter.key, source);
        derived = exact === null ? null : radToPlain(exact);
      } else {
        const choice = template.deriveChoice?.(parameter.key, source) ?? null;
        derived = parameter.options.some((option) => option.value === choice) ? choice : null;
      }
    } catch (failure) {
      reason = failure instanceof Error ? failure.message : null;
    }
    if (derived !== null) {
      params[parameter.key] = derived;
    } else {
      params[parameter.key] = '';
      error ??= tr('Текущая фигура не задаёт «{{0}}» в поддерживаемом точном виде. Введите новые исходные данные.', [parameter.label]);
      if (reason) error += ` ${reason}`;
    }
  }
  return { params, error };
}
