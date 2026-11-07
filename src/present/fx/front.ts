import { add, dot, scale, type Vec } from '../../geometry/vec';
import type { Theme } from '../engine/topic';
import type { Host } from '../stage/sheetStage';
import { shadow } from './geo';
import { Lines, rgba, withAlpha } from './lines';
import { frontAt, type Front, type Window } from './plane';

/**
 * Light as the cause. One number moves a plane, perpendicular to the rays, from the sun to the far
 * corner of the sheet, and everything else follows from "has the plane passed this point". The
 * copper lights up point by point, the air behind the plane glows, and on the sheet the plane adds
 * one factor to the one formula of the light. The shadow is not staged at all: it is a hole in the
 * direct light, so it comes into being exactly where the direct light has come and nowhere else,
 * and the tip of the shadow of an edge is where the plane meets the sheet, on that edge's own
 * image. Going back is the same plane going back.
 *
 * Light travels at one speed, so with the plane tilted to the sheet the rays land one after another,
 * in the order the geometry gives, and through the normal of the sheet they land all at once. That
 * order is not a choreography; p only retimes the plane: through the body and over the sheet it goes slowly.
 *
 * Rays through the vertices are drawn up to the plane. They pass a vertex and go on to its shadow.
 */

interface FrontColors {
  readonly ray: number;
  readonly low: number;
  readonly hot: number;
  readonly ring: number;
  readonly pre: number;
  readonly lead: Vec;
}
const COLORS: Readonly<Record<Theme, FrontColors>> = {
  dark: { ray: 0xffc873, low: 0xe06a08, hot: 0xfff0d0, ring: 0xffb24a, pre: 0, lead: [0.55, 0.36, 0.14] },
  light: { ray: 0xc05000, low: 0xb84400, hot: 0x9a3a00, ring: 0xc05000, pre: 0.74, lead: [0, 0, 0] },
};
const REACH = 30;
const NOTHING: Vec = [0, 0, 0];

export interface LightOnSheet {
  /** The plane, for the wall, the copper and the air. */
  readonly front: number;
  /** The level of the sheet before the light has come to it. */
  readonly pre: number;
  /** The glow along the line of arrival. */
  readonly lead: Vec;
}

export class LightFront {
  private readonly colors: FrontColors;
  private readonly lines: Lines;
  private readonly over: Lines;
  private current: Front | null = null;
  private vertices: readonly Vec[] = [];

  constructor(
    host: Host,
    private readonly win: Window,
  ) {
    this.colors = COLORS[host.theme];
    this.lines = new Lines(host, { max: 256, depth: true, order: 5 });
    this.over = new Lines(host, { max: 256, depth: false, order: 7 });
  }

  /** The numbers the other parts of the frame need from the front. */
  plane(u: number, v: number, p: number, top: number, vertices: readonly Vec[]): LightOnSheet {
    this.vertices = vertices;
    this.current = frontAt(u, v, p, vertices, this.win, top);
    return { front: this.current.h, pre: p >= 1 ? 0 : this.colors.pre, lead: p >= 1 ? NOTHING : this.colors.lead };
  }

  set(u: number, v: number, p: number, rays: number): void {
    const { lines, over, colors, vertices } = this;
    const front = this.current;
    lines.clear();
    over.clear();
    if (front && rays > 0) {
      const d: Vec = [u, v, 1];
      const ds = dot(d, front.s);
      const done = p >= 1;
      const hot = rgba(colors.hot);
      const ray = rgba(colors.ray);
      const low = rgba(colors.low);
      const ring = rgba(colors.ring);
      vertices.forEach((q, i) => {
        const land = front.land[i];
        const top = REACH / Math.hypot(u, v, 1);
        const end = -q[2];
        // The parameter along d at which the ray through q meets the plane.
        const now = done ? end : Math.max(end, (front.h - dot(q, front.s)) / ds);
        if (now >= top) return;
        const tip = add(q, scale(d, now));
        const past = now < 0;
        const foot = shadow(q, u, v);
        // Before the vertex: the ray that comes. Past it: the same line, on towards the sheet.
        lines.add(add(q, scale(d, top)), past ? q : tip, withAlpha(ray, 0), withAlpha(ray, 0.95 * rays), 3);
        // Pale in the air, deeper towards the sheet: a pale ray would vanish on the lit paper.
        if (past) lines.add(q, tip, withAlpha(ray, 0.95 * rays), withAlpha(low, 0.95 * rays), 3);
        // The head of the ray rides on the plane; it is only a mark of where the plane is along this ray.
        if (!done && now > end) over.add(tip, tip, withAlpha(hot, rays), withAlpha(hot, rays), 8);
        // The landing: a ring on the sheet, in the plane of the sheet, that opens as the plane goes on.
        const age = (land - front.h) / 1.1;
        if (!done && age > 0 && age < 1 && now <= end) {
          const r = 0.08 + 0.42 * age;
          const points = Array.from({ length: 28 }, (_, j): Vec => {
            const a = (j / 28) * 2 * Math.PI;
            return [foot[0] + r * Math.cos(a), foot[1] + r * Math.sin(a), 0];
          });
          over.path(points, withAlpha(ring, (1 - age) * rays), 3, true);
        }
        if (now <= end) over.add(foot, foot, withAlpha(ray, rays), withAlpha(ray, rays), 9);
      });
    }
    lines.flush();
    over.flush();
  }
}
