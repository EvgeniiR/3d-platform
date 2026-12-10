import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { getTemplate, parameterSentenceLabel, statedClause, statedPrefix, SUPPORTED_NGONS } from './templates';
import { presentTemplate, templateNativeName } from './templatePresentation';
import { rebuildFromTemplate, sceneFromTemplate } from './sceneTemplate';
import { planTemplateParamChange } from './templateTransitions';
import type { Scene } from './types';

function renamed(id: string, params: Record<string, string> = {}): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return { ...built.scene, points: built.scene.points.map((point, index) => ({ ...point, name: `P${index + 1}` })) };
}

afterEach(() => setAppLocale('ru'));

describe('semantic template presentation', () => {
  it.each(['ru', 'en'] as const)('preserves mixed-case names in mathematical labels and sentence-cases ordinary nouns (%s)', (locale) => {
    setAppLocale(locale);
    const scene = renamed('box');
    scene.points[0] = { ...scene.points[0], name: 'Alpha' };
    scene.points[1] = { ...scene.points[1], name: 'Beta' };
    const parameter = presentTemplate(getTemplate('box')!, scene).params.find((param) => param.key === 'a')!;
    expect(parameter.label).toBe('AlphaBeta');
    expect(parameterSentenceLabel(parameter)).toBe('AlphaBeta');
    expect(statedPrefix(parameter)).toBe('AlphaBeta = ');
    const noun = { label: tr('Высота', [], locale) };
    expect(parameterSentenceLabel(noun)).toBe(locale === 'en' ? 'height' : 'высота');
  });

  it('maps all general-family lengths, angles and projections to native vertex slots', () => {
    for (const id of ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron']) {
      const scene = renamed(id);
      const template = getTemplate(id)!;
      const shown = presentTemplate(template, scene);
      const triangle = !['parallelepiped', 'parallelogram-pyramid'].includes(id);
      const top = displayName(`P${scene.points.length - (id === 'parallelepiped' ? 3 : id === 'general-prism' ? 2 : 0)}`);
      const label = (key: string) => shown.params.find((parameter) => parameter.key === key)!.label;
      expect(label('a'), id).toBe('P₁P₂');
      expect(label('b'), id).toBe(triangle ? 'P₁P₃' : 'P₁P₄');
      expect(label('angle'), id).toBe(triangle ? '∠P₂P₁P₃' : '∠P₂P₁P₄');
      const foot = shown.params.find((parameter) => parameter.key === 'foot')!;
      if (foot.kind !== 'choice') throw new Error('projection is a choice');
      expect(foot.label, id).toContain(top);
      expect(foot.options.find((option) => option.value === 'mid-AB')!.label, id).toBe('середину P₁P₂');
      expect(statedClause(foot, 'A'), id).toContain(id.includes('prism') || id === 'parallelepiped' ? `P₁${top}` : `${top}P₁`);
      expect(statedClause(foot, triangle ? 'centroid' : 'center'), id).toContain(triangle ? 'P₁P₂P₃' : 'P₁P₂P₃P₄');
      expect(shown.note, id).not.toContain('ABC');
      expect(template.params.find((parameter) => parameter.key === 'a')!.label, id).toBe('AB');
      expect(shown.build, id).toBe(template.build);
      expect(
        shown.params.map((parameter) => parameter.key),
        id,
      ).toEqual(template.params.map((parameter) => parameter.key));
    }
  });

  it('keeps short triangle choices and complete named mathematical clauses', () => {
    const scene = renamed('general-prism');
    const foot = presentTemplate(getTemplate('general-prism')!, scene).params.find((parameter) => parameter.key === 'foot')!;
    if (foot.kind !== 'choice') throw new Error('projection is a choice');
    for (const value of ['centroid', 'circumcenter', 'incenter', 'orthocenter']) {
      const option = foot.options.find((candidate) => candidate.value === value)!;
      expect(option.label.length, value).toBeLessThan(30);
      expect(statedClause(foot, value), value).toContain('вершина P₄ проектируется в');
      expect(statedClause(foot, value), value).toContain('P₁P₂P₃');
    }
  });

  it('presents all cuboid diagonals and trapezoid relations after every native vertex is renamed', () => {
    const box = presentTemplate(getTemplate('box')!, renamed('box'));
    expect(
      Object.fromEntries(box.params.filter((parameter) => parameter.kind === 'expr').map((parameter) => [parameter.key, parameter.label])),
    ).toEqual({
      a: 'P₁P₂',
      b: 'P₁P₄',
      c: 'P₁P₅',
      spaceDiagonal: 'P₁P₇',
      volume: 'Объём',
      surfaceArea: 'Площадь полной поверхности',
      baseDiagonal: 'P₁P₃',
      faceDiagonalAB: 'P₁P₆',
      faceDiagonalAD: 'P₁P₈',
    });
    const trapezoid = presentTemplate(getTemplate('trapezoid-prism')!, renamed('trapezoid-prism'));
    expect(trapezoid.params.find((parameter) => parameter.key === 'l')!.label).toBe('P₁P₄ = P₂P₃');
    expect(trapezoid.params.find((parameter) => parameter.key === 'baseAngle')!.label).toBe('∠P₂P₁P₄');
    expect(trapezoid.note).toContain('P₁P₂ ∥ P₃P₄');
  });

  it('uses the actual apex slot and coordinate origin for every supported regular base', () => {
    for (const n of SUPPORTED_NGONS)
      for (const id of ['prism', 'pyramid']) {
        const template = presentTemplate(getTemplate(id)!, renamed(id, { n: String(n) }));
        const origin = template.params.find((parameter) => parameter.key === 'origin')!;
        if (origin.kind !== 'choice') throw new Error('origin is a choice');
        expect(origin.options.find((option) => option.value === 'vertex')!.label).toBe('в вершине P₁');
        if (id === 'pyramid') expect(template.note).toContain(`вершина ${displayName(`P${n + 1}`)} над`);
      }
  });

  it('uses committed names for invalid-draft errors and unsupported newly activated givens', () => {
    const box = renamed('box');
    for (const [value, expected] of [
      ['sqrt(', 'P₁P₇'],
      ['0', 'P₁P₇'],
      ['1', 'P₁P₅'],
    ]) {
      const built = rebuildFromTemplate(
        box,
        'box',
        { ...box.template!.params, definition: 'space-diagonal', spaceDiagonal: value },
        { keepWork: true },
      );
      expect(built.ok).toBe(false);
      if (!built.ok) expect(built.error).toContain(expected);
    }
    const prism = renamed('general-prism', { angle: '45' });
    const transition = planTemplateParamChange(prism, 'general-prism', prism.template!.params, 'baseMode', 'sss');
    expect(transition.params.c).toBe('');
    expect(transition.error).toContain('«P₂P₃»');
    const shown = presentTemplate(getTemplate('general-prism')!, prism);
    expect(shown.params.find((parameter) => parameter.key === 'a')!.label).toBe('P₁P₂');
  });

  it('caches only the native-name map for an immutable scene', () => {
    const scene = renamed('general-prism');
    const template = getTemplate('general-prism')!;
    const build = vi.spyOn(template, 'build');
    try {
      const first = templateNativeName(template, scene);
      expect(templateNativeName(template, scene)).toBe(first);
      presentTemplate(template, scene);
      presentTemplate(template, scene);
      expect(build).toHaveBeenCalledTimes(1);
      const renamedAgain = {
        ...scene,
        points: scene.points.map((point, index) => (index === 0 ? { ...point, name: 'TeacherName' } : point)),
      };
      expect(templateNativeName(template, renamedAgain)('A')).toBe('TeacherName');
      expect(build).toHaveBeenCalledTimes(2);
    } finally {
      build.mockRestore();
    }
  });
});
