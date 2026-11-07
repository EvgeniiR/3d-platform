import { describe, expect, it } from 'vitest';
import { crossSection } from '../geometry/section';
import { radIsZero } from '../math/rad';
import { vDot, vEq, vSub } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { defaultParams, getTemplate } from '../model/templates';
import { readFigure } from './figureParallels';
import { nameLabel } from './helpers';
import { standardSections } from './standardSections';

/** The figure of a template with the sections of its catalogue; `names` are the scene's own vertex names. */
function catalogue(template: string, params: Record<string, string>) {
  // An empty `params` asks for the template's own defaults (a general body has no other sensible sizes).
  const built = sceneFromTemplate(template, Object.keys(params).length > 0 ? params : defaultParams(getTemplate(template)!));
  if (!built.ok) throw new Error(`${template}: ${built.error}`);
  const faces = computeFigure(built.scene, resolveScene(built.scene)).faces.map((face) => face.positions);
  const figure = readFigure(built.scene, faces);
  if (!figure) throw new Error(`${template}: not read as a template figure`);
  const names = built.scene.points.filter((point) => point.role === 'vertex').map((point) => nameLabel(point.name));
  return { figure, faces, sections: standardSections(figure, faces, (index) => names[index]) };
}

const choose = (n: number) => (n * (n - 3)) / 2;

const FIGURES: { label: string; template: string; params: Record<string, string>; count: number }[] = [
  { label: 'cube', template: 'cube', params: { a: '4' }, count: 6 },
  { label: 'box 3×4×6', template: 'box', params: { a: '3', b: '4', c: '6' }, count: 6 },
  { label: 'parallelepiped', template: 'parallelepiped', params: {}, count: 6 },
  ...[3, 4, 6].map((n) => ({ label: `prism n=${n}`, template: 'prism', params: { n: String(n), a: '2', h: '5' }, count: choose(n) })),
  ...[3, 4, 6].map((n) => ({ label: `pyramid n=${n}`, template: 'pyramid', params: { n: String(n), a: '2', h: '4' }, count: choose(n) })),
  { label: 'general prism', template: 'general-prism', params: {}, count: 0 },
  { label: 'parallelogram pyramid', template: 'parallelogram-pyramid', params: {}, count: 2 },
  { label: 'general triangular pyramid', template: 'general-triangular-pyramid', params: {}, count: 0 },
  { label: 'general tetrahedron', template: 'general-tetrahedron', params: {}, count: 0 },
  { label: 'tetrahedron', template: 'tetrahedron', params: { a: '4' }, count: 0 },
  { label: 'octahedron', template: 'octahedron', params: { a: '4' }, count: 0 },
];

describe('the catalogue of diagonal sections', () => {
  for (const { label, template, params, count } of FIGURES) {
    it(`${label}: ${count} sections, each a plane through its corners that is no face and that the figure cuts in exactly them`, () => {
      const { figure, faces, sections } = catalogue(template, params);
      expect(sections).toHaveLength(count);
      expect(new Set(sections.map((section) => [...section.indices].sort().join('-'))).size).toBe(count);
      for (const section of sections) {
        const inPlane = (at: (typeof section.vertices)[number]) => radIsZero(vDot(section.plane.normal, vSub(at, section.plane.point)));
        expect(section.vertices.every(inPlane), section.name.display).toBe(true);
        expect(
          faces.some((face) => face.every(inPlane)),
          `${section.name.display} is a face`,
        ).toBe(false);
        const cut = crossSection(faces, section.plane);
        expect(cut.ok, section.name.display).toBe(true);
        if (!cut.ok || cut.section.kind !== 'polygon') continue;
        expect(cut.section.polygon).toHaveLength(section.vertices.length);
        for (const corner of section.vertices)
          expect(
            cut.section.polygon.some((at) => vEq(at, corner)),
            section.name.display,
          ).toBe(true);
        expect(section.sides).toHaveLength(section.vertices.length);
        for (const side of section.sides) {
          // A side is an edge or a diagonal of a face exactly when a face holds both of its ends.
          const held = faces.some((face) => [side.from, side.to].every((index) => face.some((at) => vEq(at, figure.vertices[index]))));
          expect(side.face !== undefined, `${section.name.display} ${side.from}-${side.to}`).toBe(held);
        }
        expect(section.reason).toContain(section.name.display);
      }
    });
  }

  it('names the sections the way the textbook builds them', () => {
    const cube = catalogue('cube', { a: '4' }).sections;
    expect(cube.map((section) => section.name.display).sort()).toEqual(['ABC₁D₁', 'ACC₁A₁', 'ADC₁B₁', 'BCD₁A₁', 'BDD₁B₁', 'CDA₁B₁'].sort());
    const bdd = cube.find((section) => section.name.display === 'BDD₁B₁');
    expect(bdd?.reason).toBe('Рёбра BB₁ и DD₁ параллельны и равны, поэтому BDD₁B₁ — параллелограмм: это диагональное сечение.');
    const pyramid = catalogue('pyramid', { n: '4', a: '2', h: '4' }).sections;
    expect(pyramid.map((section) => section.name.display).sort()).toEqual(['SAC', 'SBD']);
    expect(pyramid.find((section) => section.name.display === 'SBD')?.reason).toBe(
      'Плоскость SBD проходит через вершину и диагональ BD основания — диагональное сечение.',
    );
  });
});
