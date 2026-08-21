import type { PointDef, SceneBody } from './types';

export interface AxialSectionVertex {
  key: string;
  pointId?: string;
  def?: PointDef;
}

export interface AxialSectionPlan {
  vertices: AxialSectionVertex[];
  sides: [string, string][];
}

function rim(bodyId: string, surface: 'base' | 'top', u: '1' | '-1'): PointDef {
  return { kind: 'on-body', bodyId, surface, u, v: '0' };
}

/** Exact characteristic points and boundary sides of a cylinder or cone axial cut. */
export function axialSectionPlan(body: SceneBody): AxialSectionPlan | null {
  if (body.kind === 'sphere') return null;
  if (body.kind === 'cone') {
    return {
      vertices: [
        { key: 'base-positive', def: rim(body.id, 'base', '1') },
        { key: 'base-negative', def: rim(body.id, 'base', '-1') },
        { key: 'apex', pointId: body.apex },
      ],
      sides: [
        ['base-positive', 'base-negative'],
        ['base-positive', 'apex'],
        ['base-negative', 'apex'],
      ],
    };
  }
  return {
    vertices: [
      { key: 'base-positive', def: rim(body.id, 'base', '1') },
      { key: 'base-negative', def: rim(body.id, 'base', '-1') },
      { key: 'top-positive', def: rim(body.id, 'top', '1') },
      { key: 'top-negative', def: rim(body.id, 'top', '-1') },
    ],
    sides: [
      ['base-positive', 'base-negative'],
      ['top-positive', 'top-negative'],
      ['base-positive', 'top-positive'],
      ['base-negative', 'top-negative'],
    ],
  };
}

