import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PointPlayback } from '../app/usePointPlayback';
import { PLAIN_SCALE } from '../math/dimension';
import { PlaybackBar } from './PlaybackBar';

/** The place line of a point `P` played along the line through `A` and `A₁`, at a share `n/d` of `AA₁` from `A`. */
function place(kind: 'on-line' | 'ratio', n: bigint, d: bigint): string {
  const points = [
    { id: 'a', name: 'A', def: { kind: 'free' } },
    { id: 'b', name: 'A1', def: { kind: 'free' } },
    { id: 'p', name: 'P', def: { kind, a: 'a', b: 'b' } },
  ];
  const session = {
    scene: { points },
    plan: { pointId: 'p', stops: [] },
    share: { n, d },
    movers: [],
    traced: [],
  };
  const markup = renderToStaticMarkup(
    <PlaybackBar
      playback={{ session } as unknown as PointPlayback}
      scale={PLAIN_SCALE}
      hidden={{ points: new Set(), sections: new Set() }}
    />,
  );
  return /data-testid="point-playback-place">([^<]*)</.exec(markup)?.[1] ?? '';
}

describe('the place line of the playback bar', () => {
  it('reads a rational share as the ratio of two lengths, for a point on a line and a point dividing a segment', () => {
    for (const kind of ['on-line', 'ratio'] as const) {
      expect(place(kind, 1n, 3n)).toBe('AP : AA₁ = 1 : 3');
      expect(place(kind, 5n, 24n)).toBe('AP : AA₁ = 5 : 24');
      expect(place(kind, 2n, 1n)).toBe('AP : AA₁ = 2 : 1');
    }
  });

  it('says which side of the first point a point past it stands on, and when it stands on that point', () => {
    expect(place('on-line', -1n, 8n)).toBe('AP : AA₁ = 1 : 8, точка P лежит за точкой A');
    expect(place('on-line', 0n, 1n)).toBe('Точка P совпадает с A.');
  });
});
