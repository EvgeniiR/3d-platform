import type { PointDef, SceneBody } from './types';

/** Three exact, non-collinear points in a plane perpendicular to a round solid's axis. */
export function transverseSectionPoints(body: SceneBody): PointDef[] | null {
  if (body.kind === 'sphere') return null;
  const at = (chart: 'positive' | 'negative', u: '0' | '1'): PointDef => ({
    kind: 'on-body',
    bodyId: body.id,
    surface: 'side',
    chart,
    u,
    v: '0',
    t: '1/2',
  });
  return [at('positive', '0'), at('positive', '1'), at('negative', '0')];
}
