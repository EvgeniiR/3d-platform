import { afterEach, describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { pyramidDiameterMirrors } from '../rules/figureReflections';
import { checkedFigureSource } from '../rules/figureSources';
import { solve } from '../solvers';

const reflection = 'section.pyramid-reflected-cut';

function cut(thirdShare: string) {
  let scene = templateScene('pyramid', { n: '4', a: '9', h: '5', origin: 'center' });
  const points = [
    { name: 'U', a: 'A', b: 'S', t: '2/5' },
    { name: 'V', a: 'C', b: 'B', t: '1/3' },
    { name: 'W', a: 'D', b: 'C', t: thirdShare },
  ];
  for (const { name, ...division } of points)
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', ...division } }).scene;
  const result = solve('construct-section', {
    ...assembleSolveInput({ scene, taskKind: 'construct-section', slots: { plane: ['W', 'U', 'V'] } }),
    method: 'traces',
  });
  if (!result.ok) throw Error(result.error);
  if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked section construction');
  return { solution: result.solution, ...result.diagnostics };
}

describe('reflection of a lateral cut in a regular pyramid', () => {
  const priorLocale = appLocale();
  afterEach(() => setAppLocale(priorLocale));

  it('derives the two distinct pairs of reflected lateral edges across a hexagonal diameter', () => {
    const figure = checkedFigureSource(templateScene('pyramid', { n: '6', a: '7', h: '4', origin: 'center' }));
    const mirrors = pyramidDiameterMirrors(figure);
    expect(mirrors.map(({ plane }) => plane)).toEqual([
      ['S', 'A', 'D'],
      ['S', 'B', 'E'],
      ['S', 'C', 'F'],
    ]);
    const { images, lateralImages } = mirrors[1];
    expect(['S', 'B', 'E'].map((point) => images.get(point))).toEqual(['S', 'B', 'E']);
    expect(lateralImages.get('A')).toEqual({ vertex: 'C', carrier: ['S', 'A', 'C'] });
    expect(lateralImages.get('F')).toEqual({ vertex: 'D', carrier: ['S', 'D', 'F'] });
  });

  it('constructs the reflected corner and proves its exact share for renamed points and reversed edges', () => {
    setAppLocale('ru');
    const { solution, proof, derivation, semanticExplanation } = cut('2/3');
    const reflected = proof.applications.find(({ rule }) => rule === reflection);
    if (reflected?.binding.kind !== reflection) throw Error('Expected a checked lateral reflection');
    const { original, point, anchors, mirror, pair, plane } = reflected.binding;
    expect(anchors[0]).toBe('U');
    expect(anchors.slice(1).sort()).toEqual(['V', 'W']);
    expect(mirror).toEqual(['S', 'A', 'C']);
    expect([...pair].sort()).toEqual(['B', 'D']);
    const draw = proof.applications.find(({ introduces }) => introduces.includes(point))?.binding;
    expect(draw).toMatchObject({ kind: 'construction.parallel-intersection', point, through: original, direction: pair });
    expect(reflected.outputs).toContainEqual({ kind: 'in-plane', point, plane });
    const originalDivision = proof.applications
      .flatMap(({ outputs }) => outputs)
      .find(
        (claim) =>
          claim.kind === 'division' && claim.point === original && [claim.a, claim.b].includes(pair[0]) && [claim.a, claim.b].includes('S'),
      );
    const imageDivision = reflected.outputs.find((claim) => claim.kind === 'division' && claim.point === point);
    if (originalDivision?.kind !== 'division' || imageDivision?.kind !== 'division') throw Error('Expected both edge placements');
    const exact = parseExact('4/19');
    expect(radEq(originalDivision.a === pair[0] ? originalDivision.t : radSub(RAD_ONE, originalDivision.t), exact)).toBe(true);
    expect(radEq(radSub(RAD_ONE, imageDivision.t), exact)).toBe(true);
    const boundary = proof.applications.find(({ id }) => id === proof.root.app)?.binding;
    expect(boundary).toMatchObject({ cycle: expect.arrayContaining([original, point, 'U', 'V', 'W']) });
    expect(derivation?.gaps).toEqual([]);
    const reading = solution.steps.find(({ title }) => title.includes('отражением'));
    const stages = semanticExplanation?.nodes.map(({ introductions, inferences, assertions }) => ({
      introductions: introductions.map(({ point }) => point),
      rules: inferences.map(({ rule }) => rule),
      placements: assertions.filter(({ claim }) => claim.kind === 'division').map(({ claim }) => claim.kind === 'division' && claim.point),
    }));
    expect(reading, JSON.stringify({ stages, titles: solution.steps.map(({ title }) => title) })).toBeDefined();
    expect(reading?.note).toContain('Секущая плоскость при отражении переходит в себя');
    expect(reading?.lines.some((line) => line.includes('\\dfrac{4}{19}'))).toBe(true);
  });

  it('keeps the ordinary checked face construction when the reflected shares differ', () => {
    const { proof, derivation } = cut('3/5');
    expect(proof.applications.map(({ rule }) => rule)).not.toContain(reflection);
    expect(proof.applications.find(({ id }) => id === proof.root.app)?.binding).toMatchObject({
      kind: 'section.boundary',
      cycle: expect.arrayContaining(['U', 'V', 'W']),
    });
    expect(derivation?.gaps).toEqual([]);
  });
});
