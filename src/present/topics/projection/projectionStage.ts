import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MultiplyBlending,
  NormalBlending,
  type BufferAttribute,
  type Material,
} from 'three';
import { add, dot, length, scale, sub, type Vec } from '../../../geometry/vec';
import { appLocale } from '../../../i18n/locale';
import { tr } from '../../../i18n/messages';
import type { State } from '../../engine/timeline';
import type { Tier } from '../../engine/tier';
import type { Grip, Stage, StageMounts, Table, TableRow, Theme } from '../../engine/topic';
import { CopperBody, type RodLine } from '../../fx/copper';
import { clamp01, direction } from '../../fx/geo';
import { LightFront } from '../../fx/front';
import { Marks, type KeptRows, type MarkFocus } from '../../fx/marks';
import type { Window } from '../../fx/plane';
import { SunFx, type SunScreen } from '../../fx/sun';
import { TableFx } from '../../fx/table';
import { PALETTES } from '../../stage/sheetFrame';
import { SheetStage, type Pixel } from '../../stage/sheetStage';
import { caption, rangeOf, snapSun } from './claims';
import { DIMMED, describe, type BodyBall, type BodyRod, type Frame, type Veil } from './frame';
import {
  CUBE_C,
  CUBE_E,
  CUBE_F,
  MARK_UNIT,
  PAGE,
  PAGE_BOX,
  cubeCentre,
  drawnOf,
  gapToBox,
  cubePoints,
  discAt,
  lampMix,
  letterAt,
  pyramidPoints,
  shadowPt,
  stageRect,
  sunAnchor,
  sunFromHand,
  pickSunName,
  sunNamePlaces,
  sunNameRoom,
  sunT,
  viewOf,
} from './model';

/**
 * A picture in motion, for the name of the sun: the last one drawn at most this long ago, in milliseconds (a few frames of a slow
 * machine), with no value of the state changed by more than this since. At 30 frames a second no move of the show changes a value
 * by more than 0.08 in a frame; more is a cut, of the show itself or of a press that finishes a step or jumps.
 */
const NAME_FRAME = 100;
const NAME_CUT = 0.25;
/** A hand this close to the disc takes it, at 1080: anywhere on the disc, its ring, or just past it. */
const GRAB_RADIUS = 90;
const SOLID_SHADOW = 0x26282d;
const SHEET: Window = { c: [(PAGE.x0 + PAGE.x1) / 2, (PAGE.y0 + PAGE.y1) / 2, 0], w: (PAGE.x1 - PAGE.x0) / 2, h: (PAGE.y1 - PAGE.y0) / 2 };

/** Where the name of each row starts from: a point of the frame. */
const ROW_FROM: Readonly<Record<string, string>> = {
  len: 'lenMid',
  ang: 'angAt',
  form: 'hexAt',
  cross: 'crossAt',
  flat: 'flatAt',
  line: 'lineAt',
  par: 'parAt',
  ratio: 'midAt',
};

const plainOf = (f: Frame, body: BodyRod['plain']) => ({
  rods: f.rods.filter((rod) => rod.plain === body),
  joints: f.balls.filter((ball: BodyBall) => ball.plain === body).map((ball) => ball.c),
});
const cubeShape = (): readonly [RodLine[], Vec[]] => {
  const P = cubePoints();
  return [CUBE_E.map(([a, b]) => ({ a: P[a], b: P[b] })), Object.values(P)];
};
const pyramidShape = (): readonly [RodLine[], Vec[]] => {
  const P = pyramidPoints();
  const edges = ['AB', 'BC', 'CA', 'SA', 'SB', 'SC'] as const;
  return [edges.map(([a, b]) => ({ a: P[a as 'A'], b: P[b as 'A'] })), [P.A, P.B, P.C, P.S]];
};

/** The outline of a set of points on the sheet. */
function hull(points: readonly Vec[]): readonly (readonly [number, number])[] {
  const sorted = points.map((p): readonly [number, number] => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: readonly number[], a: readonly number[], b: readonly number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list: readonly (readonly [number, number])[]) => {
    const out: (readonly [number, number])[] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 1e-9) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...chain(sorted), ...chain([...sorted].reverse())];
}

interface PolygonMesh {
  readonly mesh: Mesh;
  readonly veil: MeshBasicMaterial;
  readonly solid: MeshPhysicalMaterial;
}

/** The projection stage: it wires one frame of the topic into the sheet, the effects and the words over them. */
export class ProjectionStage implements Stage {
  private readonly sheet: SheetStage;
  private readonly marks: Marks;
  private readonly table: TableFx;
  private readonly cube: CopperBody;
  private readonly pyramid: CopperBody;
  private readonly sun: SunFx;
  private readonly front: LightFront;
  private readonly labels: HTMLElement;
  private readonly pool = new Map<string, HTMLElement>();
  private readonly fills = new Map<string, Mesh<BufferGeometry, MeshBasicMaterial>>();
  private readonly polygons: PolygonMesh[] = [];
  private readonly keptRows: {
    readonly len: KeptRows['len'];
    readonly ang: KeptRows['ang'];
    readonly ratio: Omit<NonNullable<KeptRows['ratio']>, 'two'>;
  };
  private readonly rows: readonly (TableRow & { readonly column: string; readonly el: HTMLElement | null })[];
  private readonly rail: HTMLElement;
  private readonly note: HTMLElement | null;
  private readonly changeTitle: HTMLElement | null;
  private lampK = 0;
  /** The two places of the sun's name, under and over the disc, and the one it stands in: -1 for none. */
  private readonly names: readonly { readonly outer: HTMLElement; readonly inner: HTMLElement }[];
  private nameAt = -1;
  /** When the name was last put, and the state it was put for: what tells a picture in motion from one that is new as a whole. */
  private nameDrawn = -Infinity;
  private nameState: State | null = null;
  private handOn = false;
  private disposed = false;

  constructor(
    mounts: StageMounts,
    private readonly theme: Theme,
    tier: Tier,
    table: Table,
    /** The sun each marked row was found under: the end of its own step. */
    sunOf: (step: string) => readonly [number, number],
  ) {
    this.labels = mounts.labels;
    this.names = [0, 1].map(() => {
      const outer = document.createElement('span');
      outer.className = 'present__sun-label';
      outer.style.opacity = '0';
      const inner = outer.appendChild(document.createElement('span'));
      mounts.labels.append(outer);
      return { outer, inner };
    });
    const sheet = (this.sheet = new SheetStage(mounts.canvas, theme, tier === 'low', PAGE_BOX, PAGE.margin));
    this.marks = new Marks(sheet, mounts.labels, appLocale(), MARK_UNIT, PAGE_BOX);
    this.rows = table.columns.flatMap((column) =>
      column.rows.map((row) => ({ ...row, column: column.id, el: mounts.rail.querySelector<HTMLElement>(`[data-row="${row.id}"]`) })),
    );
    this.table = new TableFx(sheet, mounts.rail, mounts.top, this.marks, this.rows);
    this.rail = mounts.rail;
    this.note = mounts.rail.querySelector<HTMLElement>('.present__note');
    this.changeTitle = mounts.rail.querySelector<HTMLElement>('.present__column--change .present__column-title');
    this.cube = new CopperBody(sheet, ...cubeShape());
    this.pyramid = new CopperBody(sheet, ...pyramidShape());
    this.sun = new SunFx(sheet, SHEET);
    this.front = new LightFront(sheet, SHEET);
    const K = cubePoints();
    const atStep = (step: string) => {
      const [u, v] = sunOf(step);
      return { u, v };
    };
    this.keptRows = {
      len: { at: { a: K.B1, b: K.C1 }, ...atStep('len') },
      ang: { at: { v: K.B, a: K.B1, b: K.C }, ...atStep('ang') },
      ratio: { at: { a: K.B, b: K.C1 }, ...atStep('ratio') },
    };
    void document.fonts?.ready.then(() => {
      if (this.disposed) return;
      this.table.measure();
      mounts.invalidate();
    });
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.sheet.resize(width, height, pixelRatio);
    this.table.measure();
  }

  /** The sun of the effects: the disc, the air and the rays hang on the frame's own numbers. */
  private sunScreen(S: State): SunScreen {
    const { sheet } = this;
    const c0 = cubeCentre(S);
    const q = sheet.toPx(discAt(S));
    const a = sheet.toPx(c0);
    const w = sheet.toPx(shadowPt(c0, S.u, S.v, null));
    const dx = a.x - w.x;
    const dy = a.y - w.y;
    const s = Math.hypot(dx, dy) || 1e-6;
    return { x: q.x, y: q.y, n: [dx / s, dy / s], s, t: sunT(S.u, S.reach, S.swing) };
  }

  draw(S: State): void {
    const { sheet } = this;
    const C = PALETTES[this.theme];
    const rect = stageRect(sheet.css[0], sheet.css[1]);
    sheet.setView(viewOf(S, rect), rect);
    const f = describe(S, C);
    const k = lampMix(S);
    this.lampK = k * k * (3 - 2 * k);
    const screen = this.sunScreen(S);
    const light = this.front.plane(
      S.u,
      S.v,
      S.arrive,
      this.sun.topOf(S.u, S.v, screen.t, f.c0),
      f.vertices.length ? f.vertices : Object.values(cubePoints()),
    );
    // The metal of the plain body is the copper's; what lies over it for a focus keeps the stage's own material.
    // In the low tier too: there are few of them, and flat lines lost to the copper when the two lay on one line of sight.
    sheet.layBody(
      f.rods.filter((rod) => !rod.plain),
      f.balls.filter((ball) => !ball.plain),
    );
    sheet.setWall(f);
    const wall = sheet.wall;
    (wall.uFront.value as { set(x: number, y: number, z: number, w: number): void }).set(f.s[0], f.s[1], f.s[2], light.front);
    wall.uPre.value = S.arrive >= 1 ? light.pre : Math.max(light.pre, S.pre);
    // On a sheet already bright with the room the glow of arrival would burn it white: there it only hints at the line.
    (wall.cLead.value as { set(x: number, y: number, z: number): void }).set(
      ...(scale(light.lead, S.pre > 0 ? 0.16 : 1) as [number, number, number]),
    );
    // A lit room is plain daylight: the blue of the ambient belongs to the dark.
    const day = Math.max(S.room, S.arrive < 1 ? S.pre : 0);
    const daylight = [1, 0.985, 0.95];
    (wall.cAmb.value as { set(x: number, y: number, z: number): void }).set(
      ...(C.ambTint.map((x, i) => x + (daylight[i] - x) * day) as [number, number, number]),
    );
    wall.uPool.value = sheet.theme === 'dark' ? S.room * (1 - S.lit) : 0;
    sheet.setRibbons(f.ribbons);
    sheet.setPlates(f.sheets);
    for (const [copper, body, alpha] of [
      [this.cube, 'cube', S.cube * (1 - DIMMED * S.dim)],
      [this.pyramid, 'pyr', S.pyr],
    ] as const) {
      const { rods, joints } = plainOf(f, body);
      if (rods.length) copper.move(rods, joints);
      copper.set({ u: S.u, v: S.v, alpha: rods.length ? alpha : 0, front: light.front, page: PAGE_BOX, lit: S.lit });
    }
    // The flow is muted under marks: it only has to say where the light comes from. A lamp has no parallel flow at all.
    const flow = S.flow * (1 - 0.5 * S.dim) * (1 - this.lampK);
    this.sun.set({
      u: S.u,
      v: S.v,
      screen,
      on: S.sunVis,
      // The ring says the disc can be taken, so it is there only where it can: the rests of the steps that allow it.
      grip: S.grip * S.sunVis,
      gripPulse: S.gripPulse,
      hot: this.handOn ? 1 : 0,
      lamp: this.lampK,
      axis: this.handOn ? 1 : 0,
      front: light.front,
      flow,
      // The slabs of shadow in the air only belong to a bright flow: over a muted one they stood as dark rectangles beside the sheet.
      curtain: 0.3 * (1 - S.dim) * clamp01(S.flow * 2),
      anchor: f.c0,
      rods: plainOf(f, S.pyr > 0.5 ? 'pyr' : 'cube').rods,
      open: 1 - S.table,
    });
    this.front.set(S.u, S.v, S.arrive, f.lampPos ? 0 : S.rays);
    const two = S.rowTwo > 0;
    const keep: KeptRows = {
      len: S.row_len > 0 ? this.keptRows.len : undefined,
      ang: S.row_ang > 0 ? this.keptRows.ang : undefined,
      ratio: S.row_ratio > 0 ? { ...this.keptRows.ratio, two } : undefined,
    };
    this.marks.set(S.u, S.v, f.focus as MarkFocus, keep, { len: S.row_len, lenBack: S.lenBack, ang: S.row_ang, ratio: S.row_ratio });
    this.layPolygons(f);
    sheet.setSun(f.lampPos ?? add(CUBE_C, scale(f.s, 30)), CUBE_C, 3.2 * (0.35 + 0.65 * S.lit));
    // Graphite, as the shadow of the wire is: the same shadow of the same cube must not turn navy because the cube filled in.
    this.fill('solid', f.solid ? hull(f.solid.outline) : [], SOLID_SHADOW, f.solid ? f.solid.alpha * 0.96 : 0, 0.002);
    for (const key of ['fa', 'fb'] as const) {
      const fill = f.fills.find((x) => x.key === key);
      if (fill) {
        this.fill(
          key,
          fill.at.map((name) => [f.points[name][0], f.points[name][1]]),
          fill.color,
          fill.alpha,
          0.0015,
        );
      } else {
        const mesh = this.fills.get(key);
        if (mesh) mesh.visible = false;
      }
    }
    sheet.draw();
    this.setLabels(S, f);
    this.setTable(S, f);
  }

  /** A flat polygon on the sheet. The shadow of a solid is paint; the rest multiply the paper. */
  private fill(key: string, polygon: readonly (readonly [number, number])[], color: number, alpha: number, z: number): void {
    let mesh = this.fills.get(key);
    if (!mesh) {
      const solid = key === 'solid';
      mesh = new Mesh(
        new BufferGeometry(),
        new MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          side: DoubleSide,
          blending: solid ? NormalBlending : MultiplyBlending,
          premultipliedAlpha: !solid,
        }),
      );
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      this.fills.set(key, mesh);
      this.sheet.pageFill.add(mesh);
    }
    mesh.visible = alpha > 0.004 && polygon.length > 2;
    if (!mesh.visible) return;
    const position: number[] = [];
    for (let i = 1; i < polygon.length - 1; i++) position.push(...polygon[0], z, ...polygon[i], z, ...polygon[i + 1], z);
    mesh.geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    if (key === 'solid') {
      mesh.material.color.set(color);
      mesh.material.opacity = alpha;
    } else {
      mesh.material.color.set(0xffffff).lerp(new Color(color), alpha);
      mesh.material.opacity = 1;
    }
  }

  /** The faces of the frame: a veil over each wire face, or the walls of the solid. */
  private layPolygons(f: Frame): void {
    const solid = f.solid;
    const walls: readonly Veil[] = solid
      ? CUBE_F.map((names) => ({ points: names.map((name) => solid.corners[name]), alpha: solid.alpha }))
      : [];
    const list = [...f.veils.map((veil) => ({ ...veil, wall: false })), ...walls.map((wall) => ({ ...wall, wall: true }))];
    while (this.polygons.length < list.length) {
      const veil = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
      // The same copper as the rods at its edges, only flat: a matte dielectric of that colour read as plastic beside them.
      // The low tier has no room for a metal to reflect, and there the walls stay matte.
      const low = this.sheet.low;
      const wall = new MeshPhysicalMaterial({
        color: low ? 0xc8703c : 0x8f5230,
        roughness: low ? 0.5 : 0.38,
        metalness: low ? 0 : 0.9,
        envMapIntensity: 1.25,
        side: DoubleSide,
        transparent: true,
        vertexColors: true,
      });
      const mesh = new Mesh(new BufferGeometry(), veil as Material);
      mesh.frustumCulled = false;
      this.polygons.push({ mesh, veil, solid: wall });
      this.sheet.faceGroup.add(mesh);
    }
    const middle = solid ? scale(Object.values(solid.corners).reduce(add), 1 / 8) : null;
    this.polygons.forEach(({ mesh, veil, solid: wall }, i) => {
      const polygon = list[i];
      mesh.visible = polygon !== undefined;
      if (!polygon) return;
      const position: number[] = [];
      for (let k = 1; k < polygon.points.length - 1; k++)
        position.push(...polygon.points[0], ...polygon.points[k], ...polygon.points[k + 1]);
      mesh.geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
      mesh.geometry.computeVertexNormals();
      // A flat face under parallel light is one colour, and next to the rods that reads as cardboard. Nothing in the frame claims
      // anything about it: darker away from the sun, as the copper of the rods is.
      if (polygon.wall && middle) {
        const half = 0.5 * length(sub(solid!.corners.A, solid!.corners.C1));
        // Up as well as towards the sun: the sun alone runs nearly square to the faces in view, and leaves them flat.
        const sheen = direction(add(f.s, [0, 1, 0]));
        const shade: number[] = [];
        for (let k = 0; k < position.length; k += 3) {
          const toward = dot(sub([position[k], position[k + 1], position[k + 2]], middle), sheen) / half;
          shade.push(...Array<number>(3).fill(0.74 + 0.5 * toward));
        }
        mesh.geometry.setAttribute('color', new Float32BufferAttribute(shade, 3));
      }
      if (!polygon.wall) {
        mesh.material = veil;
        veil.color.set(PALETTES[this.theme].veil);
        veil.opacity = polygon.alpha;
        mesh.renderOrder = 2;
        return;
      }
      mesh.material = wall;
      wall.opacity = polygon.alpha;
      mesh.renderOrder = 0;
      const normals = mesh.geometry.attributes.normal as BufferAttribute;
      const centre = scale(polygon.points.reduce(add), 1 / polygon.points.length);
      const outward = sub(centre, middle ?? centre);
      if (normals.getX(0) * outward[0] + normals.getY(0) * outward[1] + normals.getZ(0) * outward[2] < 0) {
        for (let k = 0; k < normals.count; k++) normals.setXYZ(k, -normals.getX(k), -normals.getY(k), -normals.getZ(k));
        normals.needsUpdate = true;
      }
    });
  }

  private put(key: string, className: string, text: string, x: number, y: number, alpha: number, seen: Set<string>): HTMLElement {
    let el = this.pool.get(key);
    if (!el) {
      el = document.createElement('span');
      this.labels.append(el);
      this.pool.set(key, el);
    }
    if (el.className !== className) el.className = className;
    if (el.textContent !== text) el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.opacity = String(alpha);
    seen.add(key);
    return el;
  }

  /** The words tied to a point of the scene. */
  private setLabels(S: State, f: Frame): void {
    const { sheet } = this;
    const seen = new Set<string>();
    const u = sheet.k;
    const at = (p: Vec): readonly [number, number] => {
      const q = sheet.toPx(p);
      return [q.x, q.y];
    };
    f.chips.forEach((chip, i) => {
      const [x, y] = at(chip.at);
      const el = this.put(`c${i}`, 'present__chip', tr(chip.text), x, y, clamp01(chip.alpha * 1.5), seen);
      el.dataset.tone = chip.tone;
    });
    if (f.pyrMid) {
      const middle = at(f.pyrMid);
      for (const label of f.labels) {
        const p = f.points[label.at];
        if (!p) continue;
        const [x, y] = letterAt(label.text, at(p), middle, u);
        this.put(`l${label.at}`, 'present__letter', label.text, x, y, 1, seen);
      }
    }
    if (f.realAt) {
      const [x, y] = at(f.realAt.p);
      this.put('real', 'present__letter', 'O', x + 30 * u, y - 30 * u, f.realAt.k, seen);
    }
    // The sun's name stands in one place at a time, whole: under the disc or over it, whichever has room and is clear of all else
    // drawn, the words of the marks, the chips and the letters included. The place is the stage's own memory, not the frame's: it
    // only decides where the words stand, and changing it fades them over in the moment set in `present.css`, with no frame drawn.
    const q = this.sunScreen(S);
    const k = this.lampK;
    const text = tr(k > 0.5 ? 'лампа' : 'солнце (очень далеко)');
    const shown = S.sunVis * Math.abs(2 * k - 1) * sunNameRoom(S);
    for (const name of this.names) {
      if (name.inner.textContent !== text) name.inner.textContent = text;
      name.inner.style.opacity = String(shown);
    }
    // Both places follow the disc even while the name is out, so that neither waits off the stage where an earlier frame or another
    // size of the window left it. Out, it forgets its place: it comes back to the first that fits, whatever the way it was hidden.
    const origin = this.labels.getBoundingClientRect();
    const boxes =
      shown > 0.004
        ? [
            ...this.marks.standing(),
            ...[...seen]
              .map((key) => this.pool.get(key)!)
              .filter((el) => Number(el.style.opacity) > 0.05)
              .map((el) => el.getBoundingClientRect()),
          ].map((box) => [box.left - origin.left, box.top - origin.top, box.right - origin.left, box.bottom - origin.top] as const)
        : [];
    const drawn = drawnOf(f, at, boxes, true);
    const size = [this.names[0].outer.offsetWidth, this.names[0].outer.offsetHeight] as const;
    const places = sunNamePlaces([q.x, q.y], sheet.rect, size, (x0, y0, x1, y1) =>
      shown > 0.004 ? gapToBox(drawn, x0, y0, x1, y1) : Infinity,
    );
    const was = this.nameAt;
    this.nameAt = shown > 0.004 ? pickSunName(this.nameAt, places, u) : -1;
    // The fade is for a name that steps aside while the picture moves on. A picture that is new as a whole (a step finished by a
    // press, a jump, a new size of the window) and a name coming back from out take their place at once: a fade there would still be
    // running once the step is at rest, where nothing may change.
    const now = performance.now();
    const last = this.nameState;
    const cut = !last || Object.keys(S).some((key) => Math.abs(S[key] - (last[key] ?? S[key])) > NAME_CUT);
    const moving = was >= 0 && now - this.nameDrawn < NAME_FRAME && !cut;
    [this.nameDrawn, this.nameState] = [now, S];
    places.forEach((place, i) => {
      const { outer } = this.names[i];
      outer.style.transition = moving ? '' : 'none';
      outer.style.left = `${place.x}px`;
      outer.style.top = `${place.y}px`;
      outer.style.opacity = i === this.nameAt ? '1' : '0';
    });
    for (const [key, el] of this.pool) {
      if (!seen.has(key)) {
        el.remove();
        this.pool.delete(key);
      }
    }
  }

  private setTable(S: State, f: Frame): void {
    const arrival: Record<string, number> = {};
    const from: Record<string, Pixel | undefined> = {};
    for (const row of this.rows) {
      arrival[row.id] = S[`row_${row.id}`];
      const source = f.points[ROW_FROM[row.id]];
      if (source) from[row.id] = this.sheet.toPx(source);
      row.el?.style.setProperty('--lit', String(S[`lit_${row.id}`]));
      if (row.el) row.el.style.opacity = String(row.column === 'change' ? 1 - 0.62 * S.changeDim : 1);
      if (row.ratio) row.el?.style.setProperty('--two', String(S.rowTwo));
    }
    this.table.set(arrival, from);
    this.rail.style.setProperty('--table', String(S.table));
    // What is not there takes no pointer: under the empty rail stand the picture and, for a hand, the disc.
    this.rail.style.visibility = S.table > 0 ? 'visible' : 'hidden';
    if (this.note) this.note.style.opacity = String(S.note);
    if (this.changeTitle) this.changeTitle.style.opacity = String(1 - 0.62 * S.changeDim);
  }

  grab(x: number, y: number, step: string, S: State): Grip | null {
    const { sheet } = this;
    const disc = sheet.toPx(discAt(S));
    if (Math.hypot(x - disc.x, y - disc.y) >= GRAB_RADIUS * sheet.k) return null;
    // Taken by whatever part the hand is on: the disc does not jump to the hand.
    const dx = disc.x - x;
    const dy = disc.y - y;
    return {
      move: (px, py) => {
        const [u, v] = sunFromHand(
          px + dx,
          py + dy,
          rangeOf(step),
          S.reach,
          S.swing,
          (x0, y0) => sheet.pointerRay(x0, y0),
          (p) => {
            const q = sheet.toPx(p);
            return [q.x, q.y];
          },
          sunAnchor(S),
        );
        return { u, v };
      },
      settle: (held) => {
        const [u, v] = snapSun(step, held.u, held.v);
        return { held: { u, v }, answer: caption(step, u, v)?.answer ?? null };
      },
    };
  }

  hand(on: boolean): void {
    this.handOn = on;
  }

  dispose(): void {
    this.disposed = true;
    this.marks.dispose();
    this.table.dispose();
    for (const el of this.pool.values()) el.remove();
    this.pool.clear();
    for (const { outer } of this.names) outer.remove();
    this.sheet.dispose();
  }
}
