import { tr } from '../i18n/messages';
import { parseExact } from '../math/parse';
import { displayName } from '../math/format';
import type { Rad } from '../math/rad';
import type { BuildContext, NativeName, TemplateDef } from './templateParams';
import { activeChoiceOptions, activeParams } from './templateParams';
import { withInverseVolume } from './templateVolume';
import { REGULAR_TEMPLATES } from './templatesRegular';
import { GENERAL_BODIES } from './templatesGeneral';
import { ROUND_TEMPLATES } from './templatesRound';
import { TRAPEZOID_PRISM } from './templatesTrapezoid';

export * from './templateParams';
export { SUPPORTED_NGONS } from './templateGeometry';
const regular = (id: string): TemplateDef => withInverseVolume(REGULAR_TEMPLATES.find((template) => template.id === id)!);
export const TEMPLATES: TemplateDef[] = [
  regular('cube'),
  regular('box'),
  withInverseVolume(GENERAL_BODIES.parallelepiped),
  regular('prism'),
  withInverseVolume(GENERAL_BODIES['general-prism']),
  withInverseVolume(TRAPEZOID_PRISM),
  regular('pyramid'),
  regular('frustum-pyramid'),
  withInverseVolume(GENERAL_BODIES['parallelogram-pyramid']),
  withInverseVolume(GENERAL_BODIES['general-triangular-pyramid']),
  regular('tetrahedron'),
  withInverseVolume(GENERAL_BODIES['general-tetrahedron']),
  regular('octahedron'),
  ...ROUND_TEMPLATES,
  {
    id: 'empty',
    title: tr('Пустая сцена'),
    group: tr('Своя фигура'),
    note: tr('Ввести координаты вершин вручную'),
    params: [],
    figureless: true,
    openingFlags: { axes: true, grid: true, axisNumbers: true },
    build: () => ({ points: [] }),
  },
  {
    id: 'coordinate-system',
    title: tr('Система координат', [], undefined, 'lesson.frame'),
    group: tr('Координаты в пространстве'),
    note: tr('Точки по координатам, их проекции на оси и координатные плоскости'),
    params: [],
    figureless: true,
    openingFlags: { axes: true, grid: true, coords: true, labels: true, axisNumbers: true },
    firstStep: 'coordinate-point',
    build: () => ({ points: [] }),
  },
];

/** Whether the template builds a round body (a cylinder, a cone or a sphere) rather than a polyhedron. */
export function isRoundTemplate(id: string): boolean {
  return ROUND_TEMPLATES.some((template) => template.id === id);
}

export function getTemplate(id: string): TemplateDef | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

/** The exact input context shared by construction and dimension derivation. */
export function templateBuildContext(template: TemplateDef, params: Record<string, string>, name: NativeName = displayName): BuildContext {
  const active = activeParams(template, params);
  return {
    name,
    value(key) {
      const parameter = active.find((candidate) => candidate.key === key);
      if (!parameter || parameter.kind !== 'expr') throw new Error(`Inactive numeric parameter: ${key}`);
      try {
        return parseExact(params[key] ?? parameter.default);
      } catch (error) {
        throw new Error(`${parameter.labelFor?.(name) ?? parameter.label}: ${error instanceof Error ? error.message : tr('ошибка')}`);
      }
    },
    choice(key) {
      const parameter = active.find((candidate) => candidate.key === key);
      if (!parameter || parameter.kind !== 'choice') throw new Error(`Inactive choice parameter: ${key}`);
      const value = params[key] ?? parameter.default;
      if (!activeChoiceOptions(template, parameter, params).some((option) => option.value === value))
        throw new Error(`${parameter.labelFor?.(name) ?? parameter.label}: ${tr('недопустимое значение «{{0}}»', [value])}`);
      return value;
    },
  };
}

/** Derived canonical lengths never become additional givens in the stored scene. */
export function resolveTemplateDimensions(templateId: string, params: Record<string, string>): Record<string, Rad> {
  const template = getTemplate(templateId);
  if (!template) throw new Error(`Unknown template: ${templateId}`);
  const context = templateBuildContext(template, params);
  return (
    template.resolveDimensions?.(context) ??
    Object.fromEntries(
      activeParams(template, params)
        .filter((parameter) => parameter.kind === 'expr')
        .map((parameter) => [parameter.key, context.value(parameter.key)]),
    )
  );
}
