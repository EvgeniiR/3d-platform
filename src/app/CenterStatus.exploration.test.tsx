import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { CenterStatus } from './CenterStatus';
import { createInitialState } from './store';
import type { StripStatus } from './workspaceView/statusStrip';

function render(strip: StripStatus, exploring = true, capture = false): string {
  return renderToStaticMarkup(
    <CenterStatus
      state={createInitialState()}
      dispatch={vi.fn()}
      practice={false}
      strip={strip}
      explanationHint={exploring ? { mode: 'Explore', message: 'Area of triangle ABQ' } : undefined}
      captureRequest={capture ? { title: 'Choose a point', message: 'The second endpoint is required' } : null}
      readSolution={null}
      sceneReport={{ unfolded: false, folded: false, freeze: null, dragging: false }}
      removalNotice={null}
      exitOffer={null}
      canRepairFigure={false}
      collecting={false}
      collectingAtLeast={undefined}
      collectedCount={0}
      onFinishCollecting={vi.fn()}
      onStopCapture={vi.fn()}
    />,
  );
}

it('uses the active exploration goal instead of ordinary task and solved guidance', () => {
  for (const message of ['Open the ordinary walkthrough', { solved: true } as const]) {
    const markup = render({ mode: null, message, kind: 'default', taskFallback: true });
    expect(markup).toContain('Area of triangle ABQ');
    expect(markup).not.toContain('Open the ordinary walkthrough');
    expect(markup).not.toContain('«Разборе решения»');
  }
  expect(render({ mode: null, message: 'Ordinary walkthrough', kind: 'default', taskFallback: true }, false)).toContain(
    'Ordinary walkthrough',
  );
});

it('preserves scene errors, tool instructions, selections and active point capture', () => {
  for (const strip of [
    { mode: 'Error', message: 'Invalid source', kind: 'error' as const },
    { mode: 'Segment', message: 'Choose its second endpoint', kind: 'action' as const },
    { mode: 'Point', message: 'Click a face', kind: 'default' as const },
    { mode: 'Selection', message: 'Point P selected', kind: 'action' as const },
  ]) {
    const markup = render(strip);
    expect(markup).toContain(strip.message);
    expect(markup).not.toContain('Area of triangle ABQ');
  }
  const capture = render({ mode: null, message: { solved: true }, kind: 'default', taskFallback: true }, true, true);
  expect(capture).toContain('The second endpoint is required');
  expect(capture).not.toContain('Area of triangle ABQ');
});
