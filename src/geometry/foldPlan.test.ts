import { describe, expect, test } from 'vitest';
import {
  coneFoldEndpoint,
  coneFoldSidePoint,
  coneFoldSourcePlacement,
  coneFoldSurfacePoint,
  mergeConeFoldMarks,
  placeConeFoldPoint,
  type ConeFoldComponent,
} from './foldPlan';
import { solidNetPoint, unfoldSolid, type NetSurfacePosition, type SolidNet } from './solidNet';
import type { Vec } from './vec';

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function vectorFrame(axis: Vec): { axis: Vec; first: Vec; second: Vec } {
  const length = Math.hypot(...axis);
  const along: Vec = [axis[0] / length, axis[1] / length, axis[2] / length];
  const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const candidates: Vec[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const components = along.map(Math.abs);
  const raw = cross(along, candidates[components.indexOf(Math.min(...components))]);
  const rawLength = Math.hypot(...raw);
  const first: Vec = [raw[0] / rawLength, raw[1] / rawLength, raw[2] / rawLength];
  return { axis: along, first, second: cross(along, first) };
}

function shifted(net: SolidNet, dx: number): SolidNet {
  const move = ([x, y]: readonly [number, number]): [number, number] => [x + dx, y];
  return {
    rects: net.rects.map((rect) => ({ ...rect, at: move(rect.at) })),
    sectors: net.sectors.map((sector) => ({ ...sector, center: move(sector.center) })),
    circles: net.circles.map((circle) => ({ ...circle, center: move(circle.center) })),
    measures: net.measures.map((measure) => ({ ...measure, at: move(measure.at) })),
    bounds: { min: move(net.bounds.min), max: move(net.bounds.max) },
  };
}

function component(dx = 0): ConeFoldComponent {
  const outcome = unfoldSolid({ kind: 'cone', radius: 3, height: 4 });
  if (!outcome.ok) throw new Error(outcome.reason);
  return {
    id: 'cone',
    apex: [2, -1, 5],
    base: [2, -1, 1],
    radius: 3,
    net: shifted(outcome.net, dx),
    color: 0,
    marks: [],
    segments: [],
  };
}

function side(angle: number, along: number): NetSurfacePosition {
  const q = Math.tan(angle / 2);
  return { surface: 'side', chart: 'positive', u: q, v: 0, t: along };
}

describe('isometric cone unfolding', () => {
  test('mark assembly deduplicates ids but preserves coincident semantic points', () => {
    const position = { surface: 'base', u: 0, v: 0 } as const;
    const marks = mergeConeFoldMarks(
      [{ id: 'O', name: 'O', role: 'vertex', position }],
      [
        { id: 'O', name: 'duplicate O', role: 'aux', position },
        { id: 'M', name: 'M', role: 'aux', position },
      ],
    );
    expect(marks.map((mark) => mark.id)).toEqual(['O', 'M']);
  });

  test('the closed endpoint reproduces the model chart for several body axes', () => {
    for (const axis of [
      [0, 0, 4],
      [4, 0, 0],
      [0, -4, 0],
      [0, 2.4, 3.2],
    ] as Vec[]) {
      const cone = component();
      cone.base = [-1, 2, 0.5];
      cone.apex = [cone.base[0] + axis[0], cone.base[1] + axis[1], cone.base[2] + axis[2]];
      const placement = coneFoldSourcePlacement(cone);
      expect(placement).not.toBeNull();
      if (!placement) continue;
      const frame = vectorFrame(axis);

      for (const angle of [0, Math.PI / 2, Math.PI]) {
        for (const along of [0, 0.35, 1]) {
          const local = coneFoldSurfacePoint(cone, side(angle, along), 0);
          if (!local) throw new Error('Cone side was not produced');
          const expected: Vec = [0, 1, 2].map(
            (index) =>
              cone.base[index] +
              axis[index] * along +
              cone.radius * (1 - along) * (frame.first[index] * Math.cos(angle) + frame.second[index] * Math.sin(angle)),
          ) as unknown as Vec;
          const actual = placeConeFoldPoint(placement, local);
          actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 10));
        }
      }

      for (const [u, v] of [
        [0.25, -0.5],
        [-1, 0],
        [0, 1],
      ]) {
        const local = coneFoldSurfacePoint(cone, { surface: 'base', u, v }, 0);
        if (!local) throw new Error('Cone base was not produced');
        const expected: Vec = [
          cone.base[0] + cone.radius * (frame.first[0] * u + frame.second[0] * v),
          cone.base[1] + cone.radius * (frame.first[1] * u + frame.second[1] * v),
          cone.base[2] + cone.radius * (frame.first[2] * u + frame.second[2] * v),
        ];
        const actual = placeConeFoldPoint(placement, local);
        actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 10));
      }
    }
  });

  test('the open endpoint is exactly the existing shifted solid-net mapping', () => {
    const cone = component(7.25);
    const positions: NetSurfacePosition[] = [
      side(0, 0),
      side(Math.PI / 3, 0.4),
      side(Math.PI, 0.75),
      { surface: 'base', u: 0.25, v: -0.5 },
    ];
    for (const position of positions) {
      const moving = coneFoldSurfacePoint(cone, position, 1);
      const endpoint = coneFoldEndpoint(cone, position);
      const flat = solidNetPoint(cone.net, { kind: 'cone', radius: 3, height: 4 }, position);
      expect(moving).not.toBeNull();
      expect(endpoint).not.toBeNull();
      expect(moving?.[0]).toBeCloseTo(flat?.[0] ?? NaN, 10);
      expect(moving?.[1]).toBeCloseTo(flat?.[1] ?? NaN, 10);
      expect(moving?.[2]).toBeCloseTo(0, 10);
      expect(endpoint).toEqual(flat ? [flat[0], flat[1], 0] : null);
    }
  });

  test('the material apex is fixed in world space and the path has no final jump', () => {
    const cone = component(7.25);
    const placement = coneFoldSourcePlacement(cone);
    if (!placement) throw new Error('Cone source placement was not produced');
    for (const progress of [0, 0.1, 0.35, 0.7, 0.999999, 1]) {
      const localApex = coneFoldSurfacePoint(cone, side(0, 1), progress);
      if (!localApex) throw new Error('Cone apex was not produced');
      const worldApex = placeConeFoldPoint(placement, localApex);
      worldApex.forEach((value, index) => expect(value).toBeCloseTo(cone.apex[index], 12));
    }

    const before = coneFoldSurfacePoint(cone, side(1.2, 0.4), 0.999999);
    const final = coneFoldSurfacePoint(cone, side(1.2, 0.4), 1);
    if (!before || !final) throw new Error('Cone side was not produced');
    expect(distance(placeConeFoldPoint(placement, before), placeConeFoldPoint(placement, final))).toBeLessThan(1e-5);
  });

  test('the side metric is preserved over sizes, progress, angles, and slant shares', () => {
    for (const [radius, height] of [
      [1, 10],
      [3, 4],
      [8, 1],
    ]) {
      const outcome = unfoldSolid({ kind: 'cone', radius, height });
      if (!outcome.ok) throw new Error(outcome.reason);
      const cone = { radius, net: outcome.net };
      const slant = Math.hypot(radius, height);
      const epsilon = 1e-5;
      for (const progress of [0, 0.2, 0.5, 0.85, 1]) {
        for (const around of [0.2, 1.3, 3.4, 5.8]) {
          for (const along of [0.1, 0.45, 0.8]) {
            const p = coneFoldSidePoint(cone, around, along, progress);
            const ds = coneFoldSidePoint(cone, around, along + epsilon, progress);
            const da = coneFoldSidePoint(cone, around + epsilon, along, progress);
            if (!p || !ds || !da) throw new Error('Cone point was not produced');
            expect(distance(p, ds) / epsilon).toBeCloseTo(slant, 5);
            expect(distance(p, da) / epsilon).toBeCloseTo((slant * (1 - along) * radius) / slant, 5);
            const tangentS: Vec = [(ds[0] - p[0]) / epsilon, (ds[1] - p[1]) / epsilon, (ds[2] - p[2]) / epsilon];
            const tangentA: Vec = [(da[0] - p[0]) / epsilon, (da[1] - p[1]) / epsilon, (da[2] - p[2]) / epsilon];
            const dot = tangentS.reduce((sum, value, index) => sum + value * tangentA[index], 0);
            expect(Math.abs(dot)).toBeLessThan(2e-3);
          }
        }
      }
    }
  });

  test('the base remains a rigid disk and touches the moving sector rim', () => {
    const cone = component();
    const first = { surface: 'base', u: 0.2, v: -0.4 } as const;
    const second = { surface: 'base', u: -0.7, v: 0.1 } as const;
    const expected = cone.radius * Math.hypot(first.u - second.u, first.v - second.v);
    for (const progress of [0, 0.1, 0.35, 0.7, 1]) {
      const a = coneFoldSurfacePoint(cone, first, progress);
      const b = coneFoldSurfacePoint(cone, second, progress);
      const centre = coneFoldSurfacePoint(cone, { surface: 'base', u: 0, v: 0 }, progress);
      const sector = cone.net.sectors[0];
      const middle = (sector.from + sector.to) / 2;
      const hinge = {
        surface: 'base',
        u: Math.cos(middle + Math.PI),
        v: Math.sin(middle + Math.PI),
      } as const;
      const diskContact = coneFoldSurfacePoint(cone, hinge, progress);
      const sideContact = coneFoldSidePoint(cone, (3 * Math.PI) / 2 - (progress * Math.PI) / 2, 0, progress);
      if (!a || !b || !centre || !diskContact || !sideContact) throw new Error('Cone base was not produced');
      expect(distance(a, b)).toBeCloseTo(expected, 10);
      expect(distance(centre, diskContact)).toBeCloseTo(cone.radius, 10);
      expect(distance(diskContact, sideContact)).toBeLessThan(1e-10);
    }
  });
});

describe('isometric frustum unfolding', () => {
  const SIZES: [number, number, number][] = [
    [3, 1, 4],
    [4, 3, 1],
    [5, 2, 6],
  ];

  /** A frustum standing on `base` along `axis`: the apex of its whole cone is the fold plan's apex. */
  function frustumComponent(radius: number, topRadius: number, height: number, axis: Vec = [0, 0, 1], dx = 0): ConeFoldComponent {
    const outcome = unfoldSolid({ kind: 'frustum', radius, topRadius, height });
    if (!outcome.ok) throw new Error(outcome.reason);
    const unit: Vec = [axis[0] / Math.hypot(...axis), axis[1] / Math.hypot(...axis), axis[2] / Math.hypot(...axis)];
    const base: Vec = [1, -2, 0.5];
    const reach = (height * radius) / (radius - topRadius);
    return {
      id: 'frustum',
      base,
      apex: [base[0] + unit[0] * reach, base[1] + unit[1] * reach, base[2] + unit[2] * reach],
      radius,
      topRadius,
      net: shifted(outcome.net, dx),
      color: 0,
      marks: [],
      segments: [],
    };
  }

  test('the closed endpoint reproduces the model chart: side points and both base disks', () => {
    for (const [radius, topRadius, height] of SIZES)
      for (const axis of [
        [0, 0, 1],
        [1, 0, 0],
        [0, -1, 1],
        [2, 1, -3],
      ] as Vec[]) {
        const frustum = frustumComponent(radius, topRadius, height, axis);
        const placement = coneFoldSourcePlacement(frustum);
        if (!placement) throw new Error('placement');
        const frame = vectorFrame(axis);
        const unit = frame.axis;
        const at = (t: number, direction: Vec, r: number): Vec =>
          [0, 1, 2].map((index) => frustum.base[index] + unit[index] * height * t + r * direction[index]) as unknown as Vec;
        for (const angle of [0, 1, Math.PI / 2, Math.PI, 5]) {
          const direction = [0, 1, 2].map((i) => frame.first[i] * Math.cos(angle) + frame.second[i] * Math.sin(angle)) as unknown as Vec;
          for (const t of [0, 0.3, 1]) {
            const local = coneFoldSurfacePoint(frustum, side(angle, t), 0);
            if (!local) throw new Error('side');
            const expected = at(t, direction, radius + (topRadius - radius) * t);
            placeConeFoldPoint(placement, local).forEach((value, index) => expect(value).toBeCloseTo(expected[index], 9));
          }
        }
        for (const [u, v] of [
          [0.25, -0.5],
          [-1, 0],
          [0, 1],
          [0, 0],
        ])
          for (const [surface, t, r] of [
            ['base', 0, radius],
            ['top', 1, topRadius],
          ] as const) {
            const local = coneFoldSurfacePoint(frustum, { surface, u, v }, 0);
            if (!local) throw new Error(surface);
            const direction = [0, 1, 2].map((i) => frame.first[i] * u + frame.second[i] * v) as unknown as Vec;
            const expected = at(t, direction, r);
            placeConeFoldPoint(placement, local).forEach((value, index) =>
              expect(value, `${surface} ${u} ${v}`).toBeCloseTo(expected[index], 9),
            );
          }
      }
  });

  test('the open endpoint is exactly the shifted solid-net mapping, for the side and for both disks', () => {
    for (const [radius, topRadius, height] of SIZES) {
      const frustum = frustumComponent(radius, topRadius, height, [0, 0, 1], 5.5);
      const positions: NetSurfacePosition[] = [
        side(0, 0),
        side(Math.PI / 3, 0.4),
        side(Math.PI, 1),
        { surface: 'base', u: 0.25, v: -0.5 },
        { surface: 'top', u: -0.6, v: 0.3 },
      ];
      for (const position of positions) {
        const moving = coneFoldSurfacePoint(frustum, position, 1);
        const flat = solidNetPoint(frustum.net, { kind: 'frustum', radius, topRadius, height }, position);
        expect(moving).not.toBeNull();
        expect(moving?.[0]).toBeCloseTo(flat?.[0] ?? NaN, 9);
        expect(moving?.[1]).toBeCloseTo(flat?.[1] ?? NaN, 9);
        expect(moving?.[2]).toBeCloseTo(0, 9);
      }
    }
  });

  test('the side metric is preserved over sizes, progress, angles and shares: rulings keep the slant, circles their length', () => {
    for (const [radius, topRadius, height] of SIZES) {
      const outcome = unfoldSolid({ kind: 'frustum', radius, topRadius, height });
      if (!outcome.ok) throw new Error(outcome.reason);
      const frustum = { radius, net: outcome.net };
      const sector = outcome.net.sectors[0];
      const slant = Math.hypot(height, radius - topRadius);
      const epsilon = 1e-5;
      for (const progress of [0, 0.2, 0.5, 0.85, 1])
        for (const around of [0.2, 1.3, 3.4, 5.8])
          for (const along of [0.1, 0.45, 0.8]) {
            const p = coneFoldSidePoint(frustum, around, along, progress);
            const ds = coneFoldSidePoint(frustum, around, along + epsilon, progress);
            const da = coneFoldSidePoint(frustum, around + epsilon, along, progress);
            if (!p || !ds || !da) throw new Error('point');
            expect(distance(p, ds) / epsilon).toBeCloseTo(slant, 4);
            // The circle at this share has the radius r + (r₂ − r)·along, whatever the opening.
            expect(distance(p, da) / epsilon).toBeCloseTo(radius + (topRadius - radius) * along, 4);
            const tangentS = [0, 1, 2].map((i) => (ds[i] - p[i]) / epsilon);
            const tangentA = [0, 1, 2].map((i) => (da[i] - p[i]) / epsilon);
            expect(Math.abs(tangentS.reduce((sum, value, index) => sum + value * tangentA[index], 0))).toBeLessThan(2e-3);
          }
      expect(sector.innerRadius).toBeGreaterThan(0);
    }
  });

  test('both disks stay rigid and touch the moving sheet along their hinge: the lower on the outer rim, the upper on the inner', () => {
    for (const [radius, topRadius, height] of SIZES) {
      const frustum = frustumComponent(radius, topRadius, height);
      const sector = frustum.net.sectors[0];
      const middle = (sector.from + sector.to) / 2;
      for (const surface of ['base', 'top'] as const) {
        const r = surface === 'base' ? radius : topRadius;
        const first = { surface, u: 0.2, v: -0.4 } as const;
        const second = { surface, u: -0.7, v: 0.1 } as const;
        const expected = r * Math.hypot(first.u - second.u, first.v - second.v);
        const hingeAngle = surface === 'base' ? middle + Math.PI : middle;
        const hinge = { surface, u: Math.cos(hingeAngle), v: Math.sin(hingeAngle) } as const;
        for (const progress of [0, 0.1, 0.35, 0.7, 1]) {
          const a = coneFoldSurfacePoint(frustum, first, progress);
          const b = coneFoldSurfacePoint(frustum, second, progress);
          const centre = coneFoldSurfacePoint(frustum, { surface, u: 0, v: 0 }, progress);
          const contact = coneFoldSurfacePoint(frustum, hinge, progress);
          const around = surface === 'base' ? (3 * Math.PI) / 2 - (progress * Math.PI) / 2 : Math.PI / 2 + (progress * Math.PI) / 2;
          const sheet = coneFoldSidePoint(frustum, around, surface === 'base' ? 0 : 1, progress);
          if (!a || !b || !centre || !contact || !sheet) throw new Error('disk');
          expect(distance(a, b), `${surface} ${progress}`).toBeCloseTo(expected, 9);
          expect(distance(centre, contact), `${surface} ${progress}`).toBeCloseTo(r, 9);
          expect(distance(contact, sheet), `${surface} ${progress}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  test('the material apex of the whole cone stays fixed in the world and the closed frustum sits on its axis', () => {
    const frustum = frustumComponent(4, 1, 3, [0, 0, 1], 3);
    const placement = coneFoldSourcePlacement(frustum);
    if (!placement) throw new Error('placement');
    // The point of the sheet at the apex of the whole cone is not part of the frustum, but the frame is built on it.
    const origin = placeConeFoldPoint(placement, [frustum.net.sectors[0].center[0], frustum.net.sectors[0].center[1], 0]);
    origin.forEach((value, index) => expect(value).toBeCloseTo(frustum.apex[index], 9));
    // Closed, the top disk's centre lies on the axis above the base centre.
    const baseCentre = placeConeFoldPoint(placement, coneFoldSurfacePoint(frustum, { surface: 'base', u: 0, v: 0 }, 0)!);
    const topCentre = placeConeFoldPoint(placement, coneFoldSurfacePoint(frustum, { surface: 'top', u: 0, v: 0 }, 0)!);
    expect(distance(baseCentre, topCentre)).toBeCloseTo(3, 9);
    expect(topCentre[2] - baseCentre[2]).toBeCloseTo(3, 9);
  });
});
