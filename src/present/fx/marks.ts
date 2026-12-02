import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { add, cross, dot, length, scale, sub, type Vec } from '../../geometry/vec';
import type { AppLocale } from '../../i18n/locale';
import type { Theme } from '../engine/topic';
import type { Host, Pixel } from '../stage/sheetStage';
import { direction, mix, seg, shadow, smooth } from './geo';
import { Lines, rgba, withAlpha, type Rgba } from './lines';
import { drawn, printed, readings, type Marked, type MarkedAngle, type MarkedSegment } from './read';

/**
 * Live marks. Every number here is read off the same projection that casts the shadow, at the moment
 * of drawing; nothing is animated towards a value. An angle whose arm has become a point has no
 * number: the mark says so in words (D-069). A rounded number carries ≈.
 *
 * The marks on the sheet lie in the sheet, the marks on the body in the plane of its face: they are
 * drawn as world geometry, so they foreshorten with the thing they mark. The words are DOM on top of the frame.
 */

interface MarkColors {
  readonly red: number;
  readonly redPage: number;
  readonly blue: number;
  readonly bluePage: number;
  readonly amber: number;
  readonly amberPage: number;
}
const COLORS: Readonly<Record<Theme, MarkColors>> = {
  dark: { red: 0xff4436, redPage: 0xd8261c, blue: 0x45b7ea, bluePage: 0x0a86b4, amber: 0xffa21f, amberPage: 0xd86a00 },
  light: { red: 0xd8261c, redPage: 0xc81e14, blue: 0x0a86b4, bluePage: 0x08749e, amber: 0xc85a00, amberPage: 0xc85a00 },
};
const BEAD_CORE = 0xfff4dc;
const MAX_FILL = 96;

class Tag {
  readonly el = document.createElement('span');
  private text: string | null = null;

  constructor(mount: HTMLElement, classes: string) {
    this.el.className = `present__tag ${classes}`;
    mount.append(this.el);
  }

  put(text: string, x: number, y: number, alpha: number): void {
    if (text !== this.text) {
      this.el.textContent = text;
      this.text = text;
    }
    this.el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%)`;
    this.el.style.opacity = alpha.toFixed(3);
    this.el.style.visibility = alpha > 0.003 ? 'visible' : 'hidden';
  }

  hide(): void {
    this.put('', 0, 0, 0);
  }
}

/**
 * A plate is a mark as a rigid flat thing: an origin, two axes of its plane, and its strokes in those
 * axes in true size. That is all the flight needs: it turns and carries the plate and never touches a
 * stroke. The axes are chosen so the normal faces the eye: a plate turned to face the viewer is then
 * not a mirror image, and the flight needs no reflection, which no rigid motion in the plane could do.
 */
interface PlateBase {
  readonly O: Vec;
  readonly ex: Vec;
  readonly ey: Vec;
  readonly n: Vec;
  readonly color: Rgba;
  /** Where its number stands in the scene. */
  readonly label: Pixel;
  readonly text: string;
}
interface AnglePlate extends PlateBase {
  readonly kind: 'angle';
  readonly th: number;
  readonly R: number;
  readonly mark: 'square' | 'arc';
}
interface SegmentPlate extends PlateBase {
  readonly kind: 'seg';
  readonly L: number;
  /** Where a point divides the segment, if one does. */
  readonly mid: number;
}
export type MarkPlate = AnglePlate | SegmentPlate;

function anglePlate(
  o: Vec,
  armA: Vec,
  armB: Vec,
  R: number,
  mark: AnglePlate['mark'],
  color: Rgba,
  label: Pixel,
  text: string,
  eye: Vec,
): AnglePlate {
  let [a, b] = [armA, armB];
  let n = cross(sub(a, o), sub(b, o));
  if (dot(n, eye) < 0) {
    [a, b] = [b, a];
    n = scale(n, -1);
  }
  n = direction(n);
  const ex = direction(sub(a, o));
  const th = Math.acos(Math.min(1, Math.max(-1, dot(ex, direction(sub(b, o))))));
  return { kind: 'angle', O: o, ex, ey: cross(n, ex), n, th, R, mark, color, label, text };
}

function segmentPlate(a: Vec, b: Vec, color: Rgba, label: Pixel, text: string, eye: Vec, mid = 0): SegmentPlate {
  const ex = direction(sub(b, a));
  const across = cross(eye, ex);
  const n = length(across) < 1e-6 ? direction(cross(ex, [0, 1, 0])) : direction(cross(ex, across));
  return { kind: 'seg', O: a, ex, ey: cross(n, ex), n, L: length(sub(b, a)), mid, color, label, text };
}

export interface MarkFocus {
  readonly ang?: MarkedAngle & { readonly k: number };
  /** `c`: the middle of the body the words stand away from. A length that can change: it feeds its row. */
  readonly len?: MarkedSegment & { readonly k: number; readonly c: Vec };
  /** A length that is kept, in the colour of what is kept. */
  readonly flat?: MarkedSegment & { readonly k: number; readonly c: Vec };
  readonly mid?: MarkedSegment & { readonly k: number };
}

/** A row of the table keeps its own object and the sun its own step ended with. */
export interface KeptRows {
  readonly len?: { readonly at: MarkedSegment; readonly u: number; readonly v: number };
  readonly ang?: { readonly at: MarkedAngle; readonly u: number; readonly v: number };
  readonly ratio?: { readonly at: MarkedSegment; readonly u: number; readonly v: number; readonly two: boolean };
}

const NOWHERE: Pixel = { x: 0, y: 0 };

/** How much of a tag stands while the copy of its number is in flight (`t` of the row, 0 to 1): it steps aside for the take-off and comes back after the landing. */
const liftOff = (t: number, back = seg(t, 0.88, 1)): number => (t <= 0 ? 1 : Math.max(1 - seg(t, 0.04, 0.2), back));

export type TagKey = 'a0' | 'a1' | 'l0' | 'l1' | 'f0' | 'f1' | 'r0' | 'r1' | 'r2' | 'r3';
/** A word of a mark: centred on (x, y), in pixels. */
export interface TagSpot {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
}
export interface TagInput {
  readonly u: number;
  readonly v: number;
  readonly focus: MarkFocus;
  readonly flight: Readonly<Record<'len' | 'lenBack' | 'ang' | 'ratio', number>>;
  readonly locale: AppLocale;
  readonly unit: number;
  readonly page: readonly [number, number, number, number];
  /** Pixels per pixel at 1080. */
  readonly k: number;
  readonly px: (p: Vec) => Pixel;
  /** The box of a word, in pixels: measured in the page, estimated in a check. */
  readonly size: (key: TagKey, text: string) => readonly [number, number];
}

/** The point at unit distance along the bisector of the angle aob: the words of an angle stand across the vertex from it. */
function bisector(o: Vec, a: Vec, b: Vec): Vec {
  const ea = direction(sub(a, o));
  const eb = cross(direction(cross(sub(a, o), sub(b, o))), ea);
  const th = Math.acos(Math.min(1, Math.max(-1, dot(ea, direction(sub(b, o))))));
  return add(o, add(scale(ea, Math.cos(th / 2)), scale(eb, Math.sin(th / 2))));
}
/** `p` moved off the line from `from` to `to` by `d` pixels, upwards on the screen. */
function lifted(p: Pixel, from: Pixel, to: Pixel, d: number): Pixel {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const l = Math.hypot(x, y) || 1;
  const nx = -y / l;
  const ny = x / l;
  const side = ny > 0 ? -1 : 1;
  return { x: p.x + nx * side * d, y: p.y + ny * side * d };
}

/**
 * Where every word of the marks stands, and how much of it shows: a pure function of the frame, so that what must keep clear of the
 * words (the sun, its name) can be checked over every sun. A word that is not there is missing from the answer.
 */
export function tagSpots({ u, v, focus, flight, locale, unit, page, k, px, size }: TagInput): Partial<Record<TagKey, TagSpot>> {
  const spots: Partial<Record<TagKey, TagSpot>> = {};
  const S = (p: Vec) => shadow(p, u, v);
  const marked: Marked = { ang: focus.ang, len: focus.len, mid: focus.mid };
  const r = readings(marked, u, v, unit);
  const t = printed(r, locale);
  const angle = focus.ang?.k ?? 0;
  if (focus.ang && angle > 0.004) {
    const a1 = seg(angle, 0, 0.45);
    const al = seg(angle, 0.55, 1);
    const { v: o, a, b } = focus.ang;
    // Across the vertex, like the number on the sheet: inside the wedge it would stand on the edges of the body.
    const across = (from: Pixel, to: Pixel): Pixel => {
      const x = to.x - from.x;
      const y = to.y - from.y;
      const l = Math.hypot(x, y) || 1;
      return { x: from.x - (x / l) * 92 * k, y: from.y - (y / l) * 52 * k };
    };
    const q0 = across(px(o), px(bisector(o, a, b)));
    spots.a0 = { text: t.trueAngle ?? '', ...q0, alpha: seg(a1, 0.5, 1) * liftOff(flight.ang) };
    const shadowOfAngle = r.shadowAngle ?? null;
    if (shadowOfAngle !== null && shadowOfAngle >= 0.5 && shadowOfAngle <= 179.5) {
      // The number stands outside the wedge, across the vertex: inside a narrow angle it would sit on
      // the two lines it is about. It keeps to one side for every sun, so it never jumps during a drag.
      const so = S(o);
      const q1 = across(px(so), px(bisector(so, S(a), S(b))));
      spots.a1 = { text: t.shadowAngle ?? '', ...q1, alpha: al * liftOff(flight.ang) };
    } else {
      const q = px(S(o));
      spots.a1 = { text: t.shadowAngle ?? '', x: q.x, y: q.y - 60 * k, alpha: al };
    }
  }

  const away = (n: readonly [number, number], q: Pixel, from: Pixel): readonly [number, number] =>
    (q.x - from.x) * n[0] + (q.y - from.y) * n[1] < 0 ? [-n[0], -n[1]] : n;
  // Far suns throw a shadow to the rim of the sheet, and its word is written for paper: half of it over the room would be lost.
  const onPaper = (at: Pixel, box: readonly [number, number]): Pixel => {
    const [x0, y0, x1, y1] = page;
    const rim = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ].map(([x, y]) => px([x, y, 0]));
    const middle = px([(x0 + x1) / 2, (y0 + y1) / 2, 0]);
    const [w, h2] = [box[0] / 2 + 8 * k, box[1] / 2 + 8 * k];
    let { x, y } = at;
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % 4];
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const n = away([-(q.y - p.y) / l, (q.x - p.x) / l], middle, p);
      const over = Math.abs(n[0]) * w + Math.abs(n[1]) * h2 - ((x - p.x) * n[0] + (y - p.y) * n[1]);
      if (over > 0) [x, y] = [x + n[0] * over, y + n[1] * over];
    });
    return { x, y };
  };
  // The lengths: an edge and its shadow in one colour, with the number beside each.
  const lengthOf = (mark: NonNullable<MarkFocus['len']>, keys: readonly [TagKey, TagKey], standing: number) => {
    const a1 = seg(mark.k, 0.1, 0.5);
    const a2 = seg(mark.k, 0.35, 0.85);
    const { a, b, c } = mark;
    const text = printed(readings({ len: mark }, u, v, unit), locale);
    const q0 = px(mix(a, b, 0.5));
    const q1 = px(S(mix(a, b, 0.5)));
    const normal = (p: Pixel, q: Pixel, side: number): readonly [number, number] => {
      const x = q.x - p.x;
      const y = q.y - p.y;
      const l = Math.hypot(x, y) || 1;
      return [(-y / l) * side, (x / l) * side];
    };
    // Each word stands on the side of its edge away from the body, far enough for its own width. There is no
    // comparison stroke on the sheet: the two numbers already compare, and a stroke with no word is one more thing to explain.
    const room = (n: readonly [number, number], box: readonly [number, number]) =>
      22 * k + (Math.abs(n[0]) * box[0] + Math.abs(n[1]) * box[1]) / 2;
    const m0 = away(normal(px(a), px(b), -1), q0, px(c));
    const m1 = away(normal(px(S(a)), px(S(b)), 1), q1, px(S(c)));
    const edgeTag = text.edgeTag ?? '';
    const shadeTag = text.shadeTag ?? '';
    const box0 = size(keys[0], edgeTag);
    const box1 = size(keys[1], shadeTag);
    const d0 = room(m0, box0);
    const d1 = room(m1, box1);
    const at1 = onPaper({ x: q1.x + m1[0] * d1, y: q1.y + m1[1] * d1 }, box1);
    spots[keys[0]] = { text: edgeTag, x: q0.x + m0[0] * d0, y: q0.y + m0[1] * d0, alpha: a1 * standing };
    spots[keys[1]] = { text: shadeTag, ...at1, alpha: a2 * standing };
  };
  if (focus.len && focus.len.k > 0.004) lengthOf(focus.len, ['l0', 'l1'], liftOff(flight.len, flight.lenBack));
  if (focus.flat && focus.flat.k > 0.004) lengthOf(focus.flat, ['f0', 'f1'], 1);

  // The midpoint: each half carries its own number, beside it: the two numbers are the evidence, and the eye compares them where the halves are.
  const mid = focus.mid?.k ?? 0;
  if (focus.mid && mid > 0.004) {
    const a1 = seg(mid, 0, 0.4);
    const a3 = seg(mid, 0.6, 1);
    const { a, b } = focus.mid;
    const m = mix(a, b, 0.5);
    const [sa, sb, sm] = [S(a), S(b), S(m)];
    const beside = (key: TagKey, p: Vec, q: Vec, text: string, alpha: number, paper: boolean) => {
      const at = lifted(px(mix(p, q, 0.5)), px(p), px(q), MID_LIFT * k);
      spots[key] = { text, ...(paper ? onPaper(at, size(key, text)) : at), alpha };
    };
    // The numbers of the halves on the body stand on the side of the segment away from the sun: on the side towards it the hand
    // brings the disc onto them. The side of the light on the screen is the side of the disc, and over the range of the step it
    // does not cross the segment, so the numbers keep their side through a drag.
    const [pa, pb, pm] = [px(a), px(b), px(m)];
    const toward = px(add(m, [u, v, 1]));
    const across = (pb.x - pa.x) * (toward.y - pm.y) - (pb.y - pa.y) * (toward.x - pm.x);
    const awayFromSun = (key: TagKey, p: Pixel, q: Pixel) => {
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const side = across > 0 ? 1 : -1;
      const d = MID_LIFT * k;
      const c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      spots[key] = { text: t.half ?? '', x: c.x + ((q.y - p.y) / l) * side * d, y: c.y - ((q.x - p.x) / l) * side * d, alpha: a1 };
    };
    awayFromSun('r0', pa, pm);
    awayFromSun('r1', pm, pb);
    const landing = a3 * liftOff(flight.ratio);
    beside('r2', sa, sm, t.shadeHalf ?? '', landing, true);
    beside('r3', sm, sb, t.shadeHalf ?? '', landing, true);
  }
  return spots;
}
/** How far the number of a half of the midpoint's segment stands off it, in pixels at 1080. */
const MID_LIFT = 70;

/** The marks of a frame. `plates` holds them as rigid plates, for the flight into the table. */
export class Marks {
  readonly C: { readonly [K in keyof MarkColors]: Rgba };
  plates: Readonly<Record<string, readonly MarkPlate[]>> = {};

  private readonly lines: Lines;
  private readonly fillGeometry = new BufferGeometry();
  private readonly fill: Mesh;
  private readonly tags: Readonly<Record<'a0' | 'a1' | 'l0' | 'l1' | 'f0' | 'f1' | 'r0' | 'r1' | 'r2' | 'r3', Tag>>;

  constructor(
    private readonly host: Host,
    mount: HTMLElement,
    private readonly locale: AppLocale,
    /** The length printed as 1. */
    private readonly unit: number,
    /** The sheet, x0 y0 x1 y1: the words of a shadow are printed on it, and keep to it. */
    private readonly page: readonly [number, number, number, number],
  ) {
    const colors = COLORS[host.theme];
    this.C = {
      red: rgba(colors.red),
      redPage: rgba(colors.redPage),
      blue: rgba(colors.blue),
      bluePage: rgba(colors.bluePage),
      amber: rgba(colors.amber),
      amberPage: rgba(colors.amberPage),
    };
    this.lines = new Lines(host, { max: 256, depth: false, order: 8 });
    this.fillGeometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_FILL * 3), 3).setUsage(DynamicDrawUsage));
    this.fillGeometry.setAttribute('aC', new BufferAttribute(new Float32Array(MAX_FILL * 4), 4).setUsage(DynamicDrawUsage));
    this.fill = new Mesh(
      this.fillGeometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        side: DoubleSide,
        vertexShader:
          'attribute vec4 aC; varying vec4 vC; void main() { vC = aC; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec4 vC; void main() { gl_FragColor = vC;\n#include <colorspace_fragment>\n}',
      }),
    );
    this.fill.frustumCulled = false;
    this.fill.renderOrder = 7;
    host.scene.add(this.fill);
    const room = host.theme === 'dark' ? 'present__tag--room' : 'present__tag--page';
    this.tags = {
      a0: new Tag(mount, `present__tag--big present__tag--red ${room}`),
      a1: new Tag(mount, 'present__tag--big present__tag--red present__tag--page'),
      l0: new Tag(mount, `present__tag--big present__tag--red ${room}`),
      l1: new Tag(mount, 'present__tag--big present__tag--red present__tag--page'),
      f0: new Tag(mount, `present__tag--big present__tag--blue ${room}`),
      f1: new Tag(mount, 'present__tag--big present__tag--blue present__tag--page'),
      r0: new Tag(mount, `present__tag--big present__tag--amber ${room}`),
      r1: new Tag(mount, `present__tag--big present__tag--amber ${room}`),
      r2: new Tag(mount, 'present__tag--big present__tag--amber present__tag--page'),
      r3: new Tag(mount, 'present__tag--big present__tag--amber present__tag--page'),
    };
  }

  /** Where the words of the marks stand now, for what must keep clear of them. */
  standing(): readonly DOMRect[] {
    return Object.values(this.tags)
      .filter((tag) => Number(tag.el.style.opacity) > 0.3)
      .map((tag) => tag.el.getBoundingClientRect());
  }

  set(u: number, v: number, focus: MarkFocus, keep: KeptRows, flight: Readonly<Record<'len' | 'lenBack' | 'ang' | 'ratio', number>>): void {
    const { host: h, lines: L, C, tags: T, unit, locale } = this;
    const angle = focus.ang?.k ?? 0;
    const mid = focus.mid?.k ?? 0;
    const k = h.k;
    const eye = h.view.c;
    const S = (p: Vec) => shadow(p, u, v);
    const marked: Marked = { ang: focus.ang, len: focus.len, mid: focus.mid };
    const r = readings(marked, u, v, unit);
    const t = printed(r, locale);
    L.clear();
    const position = this.fillGeometry.attributes.position as BufferAttribute;
    const color = this.fillGeometry.attributes.aC as BufferAttribute;
    let filled = 0;
    const triangle = (a: Vec, b: Vec, c: Vec, rgbaColor: Rgba) => {
      if (filled + 3 > MAX_FILL) return;
      for (const q of [a, b, c]) {
        position.setXYZ(filled, ...q);
        color.setXYZW(filled, ...rgbaColor);
        filled++;
      }
    };
    const px = (p: Vec) => h.toPx(p);
    const plates: Record<string, readonly MarkPlate[]> = {};
    const spots = tagSpots({
      u,
      v,
      focus,
      flight,
      locale,
      unit,
      page: this.page,
      k,
      px,
      size: (key, text) => {
        T[key].put(text, 0, 0, 0);
        return [T[key].el.offsetWidth, T[key].el.offsetHeight];
      },
    });
    for (const key of Object.keys(T) as TagKey[]) {
      const spot = spots[key];
      if (spot) T[key].put(spot.text, spot.x, spot.y, spot.alpha);
      else T[key].hide();
    }
    const spotAt = (key: TagKey): Pixel => spots[key] ?? NOWHERE;

    // ---- The angle: on the face of the body and on its shadow.
    const wedge = (o: Vec, a: Vec, b: Vec, R: number, reveal: number, c: Rgba, square: boolean) => {
      // o, a, b: the vertex and the ends of the arms. Everything lies in their plane.
      const ea = direction(sub(a, o));
      const eb = cross(direction(cross(sub(a, o), sub(b, o))), ea);
      const towardsB = direction(sub(b, o));
      const th = Math.acos(Math.min(1, Math.max(-1, dot(ea, towardsB))));
      const at = (phi: number, rr = R) => add(o, add(scale(ea, rr * Math.cos(phi)), scale(eb, rr * Math.sin(phi))));
      const f = smooth(reveal);
      if (square) {
        const q = R * 0.72;
        const s1 = add(o, scale(ea, q));
        const s2 = add(o, scale(towardsB, q));
        const s3 = add(s1, scale(towardsB, q));
        if (f > 0) {
          triangle(o, s1, s3, withAlpha(c, 0.34 * f));
          triangle(o, s3, s2, withAlpha(c, 0.34 * f));
        }
        L.path(drawn([s1, s3, s2], f), withAlpha(c, 1), 7);
      } else {
        const arc = Array.from({ length: 25 }, (_, i) => at((th * i) / 24));
        for (let i = 0; i < 24 && f > 0; i++) triangle(o, arc[i], arc[i + 1], withAlpha(c, 0.34 * f));
        L.path(drawn(arc, f), withAlpha(c, 1), 7);
      }
      return { th, at };
    };
    if (focus.ang && angle > 0.004) {
      const a1 = seg(angle, 0, 0.45);
      const a2 = seg(angle, 0.3, 0.8);
      const { v: o, a, b } = focus.ang;
      const R = 0.62;
      const Rb = 0.84;
      const trueAngle = t.trueAngle ?? '';
      const shadowAngle = t.shadowAngle ?? '';
      wedge(o, a, b, Rb, a1, C.red, Math.abs((r.trueAngle ?? 0) - 90) < 1e-9);
      const shadowOfAngle = r.shadowAngle ?? null;
      if (shadowOfAngle !== null && shadowOfAngle >= 0.5 && shadowOfAngle <= 179.5) {
        const so = S(o);
        const sa = S(a);
        const sb = S(b);
        const Rs = Math.min(R, Math.min(length(sub(sa, so)), length(sub(sb, so))) * 0.62);
        wedge(so, sa, sb, Rs, a2, C.redPage, Math.abs(shadowOfAngle - 90) < 0.05);
        plates.ang = [
          anglePlate(o, a, b, Rb, 'square', C.red, spotAt('a0'), trueAngle, eye),
          anglePlate(so, sa, sb, Rs, 'arc', C.redPage, spotAt('a1'), shadowAngle, eye),
        ];
      }
    }

    // ---- The lengths: the words are the marks; the colour of the rods is the stage's.
    if (focus.len && focus.len.k > 0.004) {
      const { a, b } = focus.len;
      const text = printed(readings({ len: focus.len }, u, v, unit), locale);
      plates.len = [
        segmentPlate(a, b, C.red, spotAt('l0'), text.edge ?? '', eye),
        segmentPlate(S(a), S(b), C.redPage, spotAt('l1'), text.shade ?? '', eye),
      ];
    }

    // ---- The midpoint: a bead on the segment and a bead on its shadow. The scene draws the rays that cut the edge.
    if (focus.mid && mid > 0.004) {
      const a1 = seg(mid, 0, 0.4);
      const a2 = seg(mid, 0.3, 0.75);
      const a3 = seg(mid, 0.6, 1);
      const { a, b } = focus.mid;
      const m = mix(a, b, 0.5);
      const sa = S(a);
      const sb = S(b);
      const sm = S(m);
      const core = rgba(BEAD_CORE);
      L.add(m, m, withAlpha(C.amber, a1), withAlpha(C.amber, a1), 24);
      L.add(m, m, withAlpha(core, a1), withAlpha(core, a1), 9);
      // The ray through the midpoint: the reason the second bead is where it is.
      if (a2 > 0) L.add(m, mix(m, sm, a2), withAlpha(C.amber, 1), withAlpha(C.amberPage, 1), 3);
      if (a3 > 0) {
        L.add(sm, sm, withAlpha(C.amberPage, a3), withAlpha(C.amberPage, a3), 24);
        L.add(sm, sm, withAlpha(core, a3), withAlpha(core, a3), 9);
      }
      const l1 = lifted(px(sm), px(sa), px(sb), MID_LIFT * k);
      // The row states the ratio, not the two lengths: numbers that differ in the block of what is kept read as a change.
      plates.ratio = [segmentPlate(sa, sb, C.amberPage, l1, '1 : 1', eye, 0.5)];
    }

    // A row of the table keeps its own object and its own sun, whatever the scene has in focus now: a table that
    // changed under a later step would claim something that step is not about. Only the row's own step feeds it live.
    if (keep.ang && !(focus.ang && focus.ang.k > 0.004)) {
      const { at, u: ku, v: kv } = keep.ang;
      const text = printed(readings({ ang: at }, ku, kv, unit), locale);
      const [so, sa, sb] = [at.v, at.a, at.b].map((p) => shadow(p, ku, kv));
      const Rs = Math.min(0.62, Math.min(length(sub(sa, so)), length(sub(sb, so))) * 0.62);
      plates.ang = [
        anglePlate(at.v, at.a, at.b, 0.84, 'square', C.red, NOWHERE, text.trueAngle ?? '', eye),
        anglePlate(so, sa, sb, Rs, 'arc', C.redPage, NOWHERE, text.shadowAngle ?? '', eye),
      ];
    }
    if (keep.len && !(focus.len && focus.len.k > 0.004)) {
      const { at, u: ku, v: kv } = keep.len;
      const text = printed(readings({ len: at }, ku, kv, unit), locale);
      plates.len = [
        segmentPlate(at.a, at.b, C.red, NOWHERE, text.edge ?? '', eye),
        segmentPlate(shadow(at.a, ku, kv), shadow(at.b, ku, kv), C.redPage, NOWHERE, text.shade ?? '', eye),
      ];
    }
    if (keep.ratio && !(focus.mid && focus.mid.k > 0.004)) {
      const { at, u: ku, v: kv, two } = keep.ratio;
      const sa = shadow(at.a, ku, kv);
      const sb = shadow(at.b, ku, kv);
      plates.ratio = [
        segmentPlate(sa, sb, C.amberPage, NOWHERE, '1 : 1', eye, 0.5),
        ...(two ? [segmentPlate(sa, sb, C.amberPage, NOWHERE, '2 : 1', eye, 2 / 3)] : []),
      ];
    }
    this.plates = plates;

    L.flush();
    position.needsUpdate = color.needsUpdate = true;
    this.fillGeometry.setDrawRange(0, filled);
    this.fill.visible = filled > 0;
  }

  dispose(): void {
    for (const tag of Object.values(this.tags)) tag.el.remove();
  }

  /** The colour a row of the table is written in: that of its column, whatever colour the thing had in the scene. */
  rowColor(id: string): Rgba {
    return id === 'ratio' ? this.C.blue : this.C.red;
  }
}
