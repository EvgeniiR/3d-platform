import { centroid, dot, scale, type Vec } from '../../geometry/vec';
import {
  edgeKey,
  frontFaces,
  outwardNormal,
  splitByVisibility,
  visibleEdgeKeys,
  type ConvexShell,
  type Occluders,
} from '../../geometry/visible';
import type { Theme } from '../engine/topic';
import type { Tier } from '../engine/tier';
import type { Camera, Pixel, Rect } from './diagramGeometry';
import type { DiagramSolid, DiagramView, Tone } from './diagramTypes';

interface Inks extends Record<Tone, string> {
  ground: string;
  centre: string;
  rim: string;
  face: string;
}

export const INKS: Readonly<Record<Theme, Inks>> = {
  dark: {
    ground: '#111b24',
    centre: '#20313d',
    rim: '#101820',
    face: '#213340',
    ink: '#e9ecde',
    muted: '#9bafbe',
    copper: '#eeb080',
    teal: '#73d8c0',
    red: '#ff9181',
    blue: '#89caff',
    gold: '#ffd37d',
  },
  light: {
    ground: '#f4efe4',
    centre: '#fffcf4',
    rim: '#eee7d8',
    face: '#fffcf1',
    ink: '#243646',
    muted: '#536677',
    copper: '#96512f',
    teal: '#106c65',
    red: '#ae372d',
    blue: '#185c98',
    gold: '#865400',
  },
};

type Brush = CanvasRenderingContext2D;

export function paper(ctx: Brush, rect: Rect, inks: Inks, tier: Tier): void {
  if (tier === 'full') {
    const cx = rect.x + rect.width * 0.49,
      cy = rect.y + rect.height * 0.46;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, Math.hypot(rect.width, rect.height) * 0.61));
    glow.addColorStop(0, inks.centre);
    glow.addColorStop(0.75, inks.ground);
    glow.addColorStop(1, inks.rim);
    ctx.fillStyle = glow;
  } else ctx.fillStyle = inks.ground;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
}

function path(ctx: Brush, points: readonly Pixel[], close = false): void {
  ctx.beginPath();
  if (points.length === 0) return;
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  if (close) ctx.closePath();
}

interface Shell extends ConvexShell {
  source: DiagramSolid;
  front: boolean[];
}

function shellFor(solid: DiagramSolid, camera: Camera): Shell | null {
  if ((solid.opacity ?? 1) <= 0 || solid.vertices.length < 4) return null;
  const faces = solid.faces.map((indices) => ({ ids: indices.map(String), corners: indices.map((i) => solid.vertices[i]) }));
  const centre = centroid(solid.vertices);
  return { source: solid, faces, centre, front: frontFaces(faces, centre, { kind: 'parallel', direction: scale(camera.eye, -1) }) };
}

interface Surface {
  points: readonly Vec[];
  depth: number;
  tone: Tone;
  opacity: number;
  shade?: number;
  outline?: boolean;
}

function wash(ctx: Brush, camera: Camera, surface: Surface, inks: Inks, tier: Tier, pen: number): void {
  const points = surface.points.map(camera.project);
  if (points.length < 3) return;
  path(ctx, points, true);
  const tone = inks[surface.tone];
  if (surface.shade === undefined) {
    ctx.fillStyle = tone;
    ctx.globalAlpha = surface.opacity;
    ctx.fill();
  } else {
    ctx.fillStyle = inks.face;
    ctx.globalAlpha = surface.opacity;
    ctx.fill();
    ctx.fillStyle = tone;
    ctx.globalAlpha = surface.opacity * (0.13 + surface.shade * 0.23);
    ctx.fill();
    if (tier === 'full') {
      // A broad directional reflection distinguishes neighbouring facets even at similar inclinations.
      const y = points.map((p) => p[1]);
      const top = Math.min(...y),
        bottom = Math.max(...y);
      const reflection = ctx.createLinearGradient(0, top, 0, Math.max(top + 1, bottom));
      reflection.addColorStop(0, 'rgba(255,253,231,0.17)');
      reflection.addColorStop(0.68, 'rgba(255,253,231,0.015)');
      reflection.addColorStop(1, 'rgba(12,22,29,0.09)');
      ctx.globalAlpha = surface.opacity;
      ctx.fillStyle = reflection;
      ctx.fill();
    }
  }
  if (surface.outline) {
    ctx.globalAlpha = Math.min(1, 0.4 + surface.opacity) * Math.min(1, surface.opacity * 9);
    ctx.strokeStyle = tone;
    ctx.setLineDash([]);
    ctx.lineWidth = 1.8 * pen;
    ctx.stroke();
  }
}

interface Edge {
  points: readonly Vec[];
  tone: Tone;
  width: number;
  opacity: number;
  dashed: boolean;
  hidden: boolean;
}

const occluders = (shells: readonly Shell[]): Occluders => ({
  faces: shells[0]?.faces ?? [],
  centre: shells[0]?.centre ?? [0, 0, 0],
  shells: shells.slice(1),
  solids: [],
});

function edgeSpans(camera: Camera, shells: readonly Shell[], from: Vec, to: Vec, edge: Omit<Edge, 'points'>): Edge[] {
  if (!shells.length || edge.hidden) return [{ ...edge, points: [from, to] }];
  const spans = splitByVisibility(occluders(shells), { kind: 'parallel', direction: scale(camera.eye, -1) }, from, to);
  return spans.map((span) => ({ ...edge, hidden: span.hidden, points: [span.from, span.to] }));
}

function bodyEdges(camera: Camera, shells: readonly Shell[]): Edge[] {
  const edges: Edge[] = [];
  for (const shell of shells) {
    const fronts = visibleEdgeKeys(shell.faces, shell.front);
    const used = new Set<string>();
    const otherBodies = shells.filter((other) => other !== shell);
    for (const face of shell.faces) {
      for (let i = 0; i < face.ids.length; i++) {
        const j = (i + 1) % face.ids.length;
        const key = edgeKey(face.ids[i], face.ids[j]);
        if (used.has(key)) continue;
        used.add(key);
        edges.push(
          ...edgeSpans(camera, otherBodies, face.corners[i], face.corners[j], {
            tone: shell.source.tone ?? 'copper',
            width: 2.6,
            dashed: false,
            hidden: !fronts.has(key),
            opacity: shell.source.opacity ?? 1,
          }),
        );
      }
    }
  }
  return edges;
}

function inkLine(ctx: Brush, camera: Camera, edge: Edge, pen: number, inks: Inks): void {
  const points = edge.points.map(camera.project);
  ctx.strokeStyle = inks[edge.tone];
  ctx.globalAlpha = edge.opacity * (edge.hidden ? 0.49 : 1);
  ctx.lineWidth = Math.max(0.8, (edge.hidden ? Math.min(1.8, edge.width) : edge.width) * pen);
  ctx.setLineDash(edge.hidden || edge.dashed ? [6 * pen, 5 * pen] : []);
  path(ctx, points);
  ctx.stroke();
}

/** Each arrow ends exactly at the mathematical endpoint. */
function arrow(ctx: Brush, previous: Pixel, tip: Pixel, width: number, ink: string, opacity: number): void {
  const dx = tip[0] - previous[0],
    dy = tip[1] - previous[1];
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const size = Math.min(length * 0.6, Math.max(6, width * 4));
  const x = dx / length,
    y = dy / length;
  const baseX = tip[0] - size * x,
    baseY = tip[1] - size * y;
  path(ctx, [tip, [baseX - y * size * 0.38, baseY + x * size * 0.38], [baseX + y * size * 0.38, baseY - x * size * 0.38]], true);
  ctx.globalAlpha = opacity;
  ctx.fillStyle = ink;
  ctx.fill();
}

export function paintView(ctx: Brush, camera: Camera, view: DiagramView, inks: Inks, tier: Tier, pen: number): void {
  const shells = (view.solids ?? []).map((solid) => shellFor(solid, camera)).filter((s): s is Shell => s !== null);
  const surfaces: Surface[] = [];
  const lamp: Vec = [-0.37, -0.55, 0.75];
  for (const shell of shells) {
    shell.faces.forEach((face, i) => {
      if (!shell.front[i]) return;
      const normal = outwardNormal(face.corners, shell.centre);
      const shade = normal ? (dot(normal, lamp) + 1) / 2 : 0.5;
      surfaces.push({
        points: face.corners,
        tone: shell.source.tone ?? 'copper',
        opacity: (shell.source.opacity ?? 1) * (shell.source.fillOpacity ?? 1),
        depth: camera.depth(centroid(face.corners)),
        shade,
      });
    });
  }
  for (const face of view.faces ?? []) {
    if (face.points.length < 3 || (face.opacity ?? 1) <= 0) continue;
    surfaces.push({ ...face, tone: face.tone ?? 'teal', opacity: face.opacity ?? 0.22, depth: camera.depth(centroid(face.points)) });
  }
  ctx.save();
  ctx.beginPath();
  const rect = camera.rect;
  ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  surfaces.sort((a, b) => a.depth - b.depth);
  for (const face of surfaces) wash(ctx, camera, face, inks, tier, pen);
  const edges = bodyEdges(camera, shells);
  const marks: Edge[] = [];
  for (const line of view.lines ?? []) {
    if (line.points.length < 2 || (line.opacity ?? 1) <= 0) continue;
    const edge = { tone: line.tone ?? 'ink', width: line.width ?? 3, opacity: line.opacity ?? 1, dashed: !!line.dashed, hidden: false };
    if (line.hiddenBySolid && shells.length) {
      for (let i = 1; i < line.points.length; i++) marks.push(...edgeSpans(camera, shells, line.points[i - 1], line.points[i], edge));
    } else marks.push({ ...edge, points: line.points });
  }
  for (const edge of [...edges, ...marks].filter((e) => e.hidden)) inkLine(ctx, camera, edge, pen, inks);
  for (const edge of [...edges, ...marks].filter((e) => !e.hidden)) inkLine(ctx, camera, edge, pen, inks);
  for (const line of view.lines ?? []) {
    if (!line.arrow || line.points.length < 2) continue;
    const last = line.points.length - 1;
    arrow(
      ctx,
      camera.project(line.points[last - 1]),
      camera.project(line.points[last]),
      (line.width ?? 3) * pen,
      inks[line.tone ?? 'ink'],
      line.opacity ?? 1,
    );
  }
  ctx.setLineDash([]);
  for (const point of view.points ?? []) {
    if ((point.opacity ?? 1) <= 0) continue;
    const [x, y] = camera.project(point.at);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, (point.radius ?? 5.5) * pen), 0, Math.PI * 2);
    ctx.globalAlpha = point.opacity ?? 1;
    ctx.fillStyle = inks[point.tone ?? 'gold'];
    ctx.fill();
    ctx.lineWidth = Math.max(1, 1.4 * pen);
    ctx.strokeStyle = inks.ground;
    ctx.stroke();
  }
  ctx.restore();
}
