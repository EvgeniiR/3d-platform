import { describe, expect, it } from 'vitest';
import { createInitialState } from '../store';
import { centerLayout, type CenterLayoutInput } from './centerLayout';

const empty = { ...createInitialState().scene, points: [], segments: [], bodies: [], circles: [], sections: [], polyhedra: [] };

function input(over: Partial<CenterLayoutInput> = {}): CenterLayoutInput {
  return {
    centerView: 'figure',
    withFigurePreference: false,
    sketchFocus: 'figure',
    scene: createInitialState().scene,
    net: { hasFaces: true, hasBodies: false, warning: null, bodyWarning: undefined },
    projection: { hasFaces: true, hasBodies: false, hasSpaceObjects: false, hasStepFigure: false, warning: null },
    fold: { hasFaces: true, hasCones: false },
    ...over,
  };
}

describe('the centre of the workspace', () => {
  it('shows the scene alone on the figure tab', () => {
    const view = centerLayout(input());
    expect(view).toMatchObject({
      flatPanel: null,
      withFigure: true,
      layout: 'figure',
      moveDisabled: false,
      sketchPaired: false,
      focusView: 'figure',
    });
  });

  it('puts the net beside the scene only when the preference asks for it', () => {
    expect(centerLayout(input({ centerView: 'net' }))).toMatchObject({
      layout: 'net',
      withFigure: false,
      moveDisabled: true,
      foldAvailable: false,
    });
    expect(centerLayout(input({ centerView: 'net', withFigurePreference: true }))).toMatchObject({
      layout: 'both',
      withFigure: true,
      moveDisabled: false,
      foldAvailable: true,
    });
  });

  it('does not reserve half of the stage for a drawing that cannot be drawn, and says why', () => {
    const net = centerLayout(
      input({
        centerView: 'net',
        withFigurePreference: true,
        net: { hasFaces: false, hasBodies: false, warning: 'нельзя', bodyWarning: undefined },
      }),
    );
    expect(net).toMatchObject({ layout: 'figure', flatAvailable: false, flatUnavailableMessage: 'нельзя' });
    const withBodyWarning = centerLayout(
      input({ centerView: 'net', net: { hasFaces: false, hasBodies: false, warning: 'figure', bodyWarning: 'body' } }),
    );
    expect(withBodyWarning.flatUnavailableMessage).toBe('body');
    const projection = centerLayout(
      input({
        centerView: 'projection',
        withFigurePreference: true,
        projection: { hasFaces: false, hasBodies: false, hasSpaceObjects: false, hasStepFigure: false, warning: undefined },
      }),
    );
    expect(projection.flatAvailable).toBe(false);
    expect(projection.flatUnavailableMessage).toContain('выносной чертёж');
  });

  it.each([false, true])('opens a validated focused witness without a face or body, paired=%s', (withFigurePreference) => {
    const view = centerLayout(
      input({
        centerView: 'projection',
        withFigurePreference,
        projection: { hasFaces: false, hasBodies: false, hasSpaceObjects: false, hasStepFigure: true, warning: null },
      }),
    );
    expect(view.flatAvailable).toBe(true);
    expect(view.layout).toBe(withFigurePreference ? 'both' : 'projection');
  });

  it('counts a round body as something the net and the projection can draw', () => {
    expect(
      centerLayout(input({ centerView: 'net', net: { hasFaces: false, hasBodies: true, warning: null, bodyWarning: undefined } }))
        .flatAvailable,
    ).toBe(true);
    expect(
      centerLayout(
        input({
          centerView: 'projection',
          projection: { hasFaces: false, hasBodies: true, hasSpaceObjects: false, hasStepFigure: false, warning: null },
        }),
      ).flatAvailable,
    ).toBe(true);
  });

  it('offers a sketch beside the figure only when the document has one, and hands the column to the focused part', () => {
    const alone = centerLayout(input({ centerView: 'sketch', withFigurePreference: true, scene: empty, sketchFocus: 'figure' }));
    expect(alone).toMatchObject({
      pairAvailable: false,
      withFigure: false,
      layout: 'sketch',
      sketchPaired: false,
      focusView: 'sketch',
      moveDisabled: false,
    });
    const paired = centerLayout(input({ centerView: 'sketch', withFigurePreference: true, sketchFocus: 'figure' }));
    expect(paired).toMatchObject({ pairAvailable: true, withFigure: true, layout: 'both', sketchPaired: true, focusView: 'figure' });
    expect(centerLayout(input({ centerView: 'sketch', withFigurePreference: true, sketchFocus: 'sketch' })).focusView).toBe('sketch');
  });

  it('finds a fold only where the scene is shown and there is something to fold', () => {
    const cone = centerLayout(input({ centerView: 'net', withFigurePreference: true, fold: { hasFaces: false, hasCones: true } }));
    expect(cone.foldAvailable).toBe(true);
    expect(
      centerLayout(input({ centerView: 'net', withFigurePreference: true, fold: { hasFaces: false, hasCones: false } })).foldAvailable,
    ).toBe(false);
  });
});
