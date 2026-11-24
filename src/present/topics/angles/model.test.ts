import { describe, expect, it } from 'vitest';
import { cross, dist, dot, length, sub, type Vec } from '../../../geometry/vec';
import { angleAt } from '../../fx/geo';
import {
  book,
  CUBE,
  degrees,
  HALF_SPINE,
  inclination,
  lineCopy,
  O,
  PAGE_WIDTH,
  pyramid,
  PYRAMID_HALF_SIDE,
  radians,
  ROD_LENGTH,
  SQUARE_CUT,
  TRANSFER_NARROW,
  TRANSFER_WIDE,
  unfoldLeft,
} from './model';

describe('the book and its measuring section', () => {
  it('preserves plane membership and true lengths when the oblique cut is viewed face-on', () => {
    for (let opening = 30; opening <= 150; opening += 5) {
      for (let k = 0; k <= 12; k++) {
        const shear = (1.8 * k) / 12;
        const b = book(opening, shear, -0.7);
        for (const tip of [b.a, b.b]) {
          expect(tip[1] - shear * tip[2]).toBeCloseTo(b.o[1], 10);
          expect(Math.hypot(tip[0], tip[2])).toBeCloseTo(PAGE_WIDTH, 10);
        }
        // At half the trace angle, opposite and adjacent are x and the true in-plane rise.
        const expected = 2 * degrees(Math.atan(Math.tan(radians(opening / 2)) / Math.hypot(1, shear)));
        expect(b.traceAngle).toBeCloseTo(expected, 9);
        expect(angleAt(O, b.faceOnA, b.faceOnB)).toBeCloseTo(expected, 9);
        expect(dist(b.faceOnA, b.faceOnB)).toBeCloseTo(dist(b.a, b.b), 10);
        expect(dist(O, b.faceOnB)).toBeCloseTo(dist(b.o, b.b), 10);
        if (shear === 0) expect(b.traceAngle).toBeCloseTo(opening, 10);
      }
    }
  });

  it('makes the surprising cut exactly square while each draggable trace remains on the pages', () => {
    const surprise = book(120, SQUARE_CUT, -0.7);
    expect(dot(sub(surprise.a, surprise.o), sub(surprise.b, surprise.o))).toBeCloseTo(0, 10);
    expect(surprise.traceAngle).toBeCloseTo(90, 10);
    for (let i = 0; i <= 48; i++) {
      const fraction = i / 48;
      const tilted = book(120, 1.8 * fraction, -0.7);
      const moved = book(120, 0, -1.52 + 3.04 * fraction);
      const opened = book(30 + 120 * fraction, 0, 0);
      for (const b of [tilted, moved, opened]) {
        for (const p of [b.a, b.b, b.o]) expect(Math.abs(p[1])).toBeLessThanOrEqual(HALF_SPINE);
      }
      expect(sub(moved.a, moved.o)).toEqual(sub(surprise.left, surprise.o));
      expect(opened.planeAngle).toBeCloseTo(Math.min(30 + 120 * fraction, 150 - 120 * fraction), 9);
      expect(moved.traceAngle).toBeCloseTo(120, 9);
    }
  });
});

describe('angles of lines in the cube', () => {
  const { A, B, C, D, E, H } = CUBE;
  it('uses three equal face diagonals and unfolds the two faces without stretching them', () => {
    expect(dist(B, D)).toBeCloseTo(dist(E, D), 10);
    expect(dist(B, D)).toBeCloseTo(dist(E, B), 10);
    expect(unfoldLeft(0).angle).toBeCloseTo(60, 10);
    expect(unfoldLeft(1).angle).toBeCloseTo(90, 10);
    let previous = 0;
    for (let i = 0; i <= 60; i++) {
      const rotated = unfoldLeft(i / 60);
      expect(dist(rotated.d, E)).toBeCloseTo(dist(D, E), 10);
      expect(dist(rotated.h, A)).toBeCloseTo(dist(H, A), 10);
      expect(dist(rotated.d, A)).toBeCloseTo(dist(D, A), 10);
      expect(rotated.angle).toBeGreaterThan(previous);
      previous = rotated.angle;
    }
  });

  it('translates DC without rotation and gives the same angle at every point P on EB', () => {
    const dc = sub(C, D);
    for (let i = 0; i <= 18; i++) {
      const fraction = 0.15 + (0.7 * i) / 18;
      for (let j = 0; j <= 8; j++) {
        const c = lineCopy(fraction, j / 8);
        expect(length(sub(sub(c.right, c.left), dc))).toBeLessThan(1e-10);
        expect(length(cross(sub(c.at, E), sub(B, E)))).toBeLessThan(1e-10);
        if (j === 8) {
          expect(length(cross(sub(c.left, c.at), dc))).toBeLessThan(1e-10);
          expect(angleAt(c.at, E, c.left)).toBeCloseTo(45, 10);
        }
      }
    }
  });
});

describe('orthogonal projection and the two inclinations of a regular pyramid', () => {
  it('finds the minimum over a full circle, and handles vertical and horizontal lines', () => {
    for (let elevation = 0; elevation <= 90; elevation += 5) {
      for (let bearing = -180; bearing <= 180; bearing += 10) {
        const { a, foot, q, comparison } = inclination(elevation, bearing);
        expect(dist(O, a)).toBeCloseTo(ROD_LENGTH, 10);
        expect(foot).toEqual([a[0], a[1], 0]);
        expect(q[2]).toBe(0);
        expect(Math.cos(radians(comparison))).toBeCloseTo(Math.cos(radians(bearing)) * Math.cos(radians(elevation)), 10);
        expect(comparison).toBeGreaterThanOrEqual(elevation - 1e-8);
        if (bearing === 0) expect(comparison).toBeCloseTo(elevation, 7);
        if (elevation === 90) {
          expect(foot).toEqual(O);
          expect(comparison).toBeCloseTo(90, 10);
        }
        if (elevation === 0) expect(foot).toEqual(a);
      }
    }
  });

  it('compares the edge and face slopes through their own right triangles at every height', () => {
    for (let i = 0; i <= 60; i++) {
      const h = 0.48 + (1.82 * i) / 60;
      const p = pyramid(h);
      const horizontal: Vec = sub(p.B, p.A);
      expect(dot(horizontal, sub(p.S, p.M))).toBeCloseTo(0, 10);
      expect(dot(horizontal, sub(O, p.M))).toBeCloseTo(0, 10);
      expect(Math.tan(radians(p.edgeAngle))).toBeCloseTo(h / (Math.SQRT2 * PYRAMID_HALF_SIDE), 9);
      expect(Math.tan(radians(p.faceAngle))).toBeCloseTo(h / PYRAMID_HALF_SIDE, 9);
      expect(p.faceAngle).toBeGreaterThan(p.edgeAngle);
    }
  });

  it('constructs perpendicular face profiles and reverses their order when the long side changes', () => {
    for (let i = 0; i <= 32; i++) {
      const height = 0.48 + (1.82 * i) / 32;
      for (const stretch of [1, ...Array.from({ length: 33 }, (_, j) => TRANSFER_NARROW + ((TRANSFER_WIDE - TRANSFER_NARROW) * j) / 32)]) {
        const { A, B, C, M, N, S, faceAngle, adjacentAngle } = pyramid(height, stretch);
        for (const [end1, end2, midpoint] of [
          [A, B, M],
          [B, C, N],
        ]) {
          const hinge = sub(end2, end1);
          expect(dist(end1, midpoint)).toBeCloseTo(dist(end2, midpoint), 10);
          expect(dot(hinge, sub(S, midpoint))).toBeCloseTo(0, 10);
          expect(dot(hinge, sub(O, midpoint))).toBeCloseTo(0, 10);
        }
        expect(dist(O, M)).toBeCloseTo(dist(B, C) / 2, 10);
        expect(dist(O, N)).toBeCloseTo(dist(A, B) / 2, 10);
        expect(Math.tan(radians(faceAngle))).toBeCloseTo(height / dist(O, M), 9);
        expect(Math.tan(radians(adjacentAngle))).toBeCloseTo(height / dist(O, N), 9);
        expect(Math.sign(faceAngle - adjacentAngle)).toBe(Math.sign(stretch - 1));
      }
    }
  });
});
