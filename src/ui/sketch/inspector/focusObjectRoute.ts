import type { SketchSelection } from '../../../app/sketchSelection';
import { tr } from '../../../i18n/messages';

/**
 * After the all-objects picker closes on one object, puts the caret in that object's
 * route: its main text field where it has one, else the first control of the body.
 */
export function focusObjectRoute(single: SketchSelection): void {
  requestAnimationFrame(() => {
    const route = document.querySelector<HTMLElement>(`[data-sketch-route="${single.kind}"]`);
    if (!route) return;
    const preferred: Partial<Record<SketchSelection['kind'], string>> = {
      point: `[aria-label="${tr('Имя точки наброска')}"]`,
      line: `[aria-label="${tr('Подпись у линии наброска')}"]`,
      blob: `[aria-label="${tr('Подпись условной плоскости')}"]`,
      circle: `[aria-label="${tr('Ширина')}"]`,
      angle: `[aria-label="${tr('Подпись пометки угла')}"]`,
      label: `[aria-label="${tr('Текст надписи наброска')}"]`,
    };
    const target =
      (preferred[single.kind] ? route.querySelector<HTMLElement>(preferred[single.kind]!) : null) ??
      route.querySelector<HTMLElement>('.object-inspector__body input, .object-inspector__body select, .object-inspector__body button');
    target?.focus();
  });
}
