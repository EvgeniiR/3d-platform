import { describe, expect, it } from 'vitest';
import { dragToDef } from './drag';
import { axisClickToDef } from './onAxis';
import { gridClickToDef } from './onGrid';
import { sceneFromTemplate } from './sceneTemplate';
import { sceneSnapSteps } from './snapStep';

const scene = (id: string, params: Record<string, string>) => {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
};

describe('the steps a point snaps to follow the size of the figure', () => {
  it('are a cell of one unit and a snap of a half for the ordinary scenes, and whole numbers in the lesson room', () => {
    expect(sceneSnapSteps(scene('cube', { a: '4' }))).toEqual({ cell: 1, free: 0.5 });
    expect(sceneSnapSteps(scene('coordinate-system', {}))).toEqual({ cell: 1, free: 1 });
  });

  it('grow in tens and shrink in tenths with the figure, and stay rational', () => {
    for (const [edge, cell] of [
      ['50', 10],
      ['1000', 200],
      ['10000', 2000],
      ['0.1', 0.02],
      ['0.5', 0.1],
    ] as const) {
      const steps = sceneSnapSteps(scene('cube', { a: edge }));
      expect(steps.cell, `edge ${edge}`).toBe(cell);
      expect(steps.free, `edge ${edge}`).toBe(cell / 2);
    }
  });
});

describe('a point moved by the mouse lands on the step of its scene', () => {
  const coords = { kind: 'coords', x: '0', y: '0', z: '0' } as const;

  it('on round numbers at 1000 and not on the whole units that no pixel can hit', () => {
    const steps = sceneSnapSteps(scene('cube', { a: '1000' }));
    expect(dragToDef(coords, [297.3, 464.1, 1200], { refs: [], snap: true, step: steps.free })).toEqual({
      kind: 'coords',
      x: '300',
      y: '500',
      z: '1200',
    });
  });

  it('on the fractions of a figure of a tenth, so the point is not thrown to the origin', () => {
    const steps = sceneSnapSteps(scene('cube', { a: '0.1' }));
    expect(dragToDef(coords, [0.031, 0.029, 0.12], { refs: [], snap: true, step: steps.free })).toEqual({
      kind: 'coords',
      x: '0.03',
      y: '0.03',
      z: '0.12',
    });
  });

  it('keeps halves with the default step, quarters as fractions', () => {
    expect(dragToDef(coords, [1.3, 2.74, 0.1], { refs: [], snap: true, step: 0.5 })).toEqual({
      kind: 'coords',
      x: '3/2',
      y: '5/2',
      z: '0',
    });
  });

  it('gives a press on an axis and on the grid the same stops', () => {
    expect(axisClickToDef('x', [297, 0, 0], { snap: true, step: 100 })).toEqual({ kind: 'on-line', axis: 'x', t: '300' });
    expect(gridClickToDef([2.6, 1.2, 0], { snap: true, step: 0.5 })).toEqual({ kind: 'coords', x: '5/2', y: '1', z: '0' });
  });
});
