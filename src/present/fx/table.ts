import { Color, Quaternion, Vector3 } from 'three';
import { add, scale, type Vec } from '../../geometry/vec';
import type { TableRow } from '../engine/topic';
import type { Host, Pixel } from '../stage/sheetStage';
import { seg, smooth } from './geo';
import type { Rgba } from './lines';
import type { MarkPlate, Marks } from './marks';

/**
 * A discovery goes into the table. The mark stays in the scene; a copy of it lifts off as a rigid
 * plate, turns to face the viewer, which is a real rotation in space and the moment its true shape
 * shows, and then flies to its row as a similarity of the screen: moved, turned in its plane and
 * scaled uniformly. No stroke is ever moved on its own, so nothing here is a morph. At t = 1 the row
 * draws the same strokes with the same function at the same place, so the swap from the flying copy
 * to the row cannot be seen.
 *
 * The flying layer is SVG above the rail, because the rail is DOM and the canvas lies under it. Text
 * keeps its size all the way: it only translates, so it never re-rasterises and does not shimmer.
 */

const SVG = 'http://www.w3.org/2000/svg';
type Point = readonly [number, number];

function cssColor(c: Rgba | readonly [number, number, number], alpha = 1): string {
  const q = new Color(c[0], c[1], c[2]).convertLinearToSRGB();
  return `rgba(${Math.round(q.r * 255)},${Math.round(q.g * 255)},${Math.round(q.b * 255)},${alpha})`;
}

interface Stroke {
  readonly d: readonly Point[];
  readonly w: number;
  readonly close?: boolean;
  readonly fill?: number;
}
interface Strokes {
  readonly list: readonly Stroke[];
  readonly c: Point;
  readonly w: number;
  readonly h: number;
}

/**
 * The strokes of a plate in its own coordinates, y up, with the centre of its box as the origin. A
 * row and the flight both draw from this, which is what makes the landing exact.
 */
function strokes(plate: MarkPlate): Strokes {
  const list: Stroke[] = [];
  let points: readonly Point[];
  if (plate.kind === 'angle') {
    const { R, th } = plate;
    // Long arms and a small mark: a mark half as long as its arm read as a letter in the row.
    const L = R * 2.3;
    const arm: readonly Point[] = [
      [L * Math.cos(th), L * Math.sin(th)],
      [0, 0],
      [L, 0],
    ];
    const q = R * 0.72;
    const mark: readonly Point[] =
      plate.mark === 'square'
        ? [
            [q, 0],
            [q, q],
            [0, q],
          ]
        : Array.from({ length: 21 }, (_, i): Point => [R * Math.cos((th * i) / 20), R * Math.sin((th * i) / 20)]);
    list.push({ d: [[0, 0], ...mark], close: true, fill: 0.34, w: 0 }, { d: arm, w: 5.5 }, { d: mark, w: 4 });
    points = [...arm, ...mark];
  } else {
    const { L, mid } = plate;
    list.push({
      d: [
        [0, 0],
        [L, 0],
      ],
      w: 8,
    });
    if (mid) {
      list.push({
        d: [
          [L * mid, 0],
          [L * mid, 0],
        ],
        w: 18,
      });
    }
    points = mid
      ? [
          [0, -0.14],
          [L, 0.14],
        ]
      : [
          [0, 0],
          [L, 0],
        ];
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { list, c: [(x0 + x1) / 2, (y0 + y1) / 2], w: x1 - x0, h: y1 - y0 };
}

const pathOf = (points: readonly Point[], close?: boolean) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('') + (close ? 'Z' : '');

/** Paints strokes through a map to pixels. `k`: pixels of stroke per pixel at 1080. */
function paint(
  svg: SVGElement,
  pool: SVGPathElement[],
  st: Strokes,
  map: (x: number, y: number) => Point,
  color: Rgba | readonly [number, number, number],
  k: number,
): void {
  while (pool.length < st.list.length) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    pool.push(path);
  }
  pool.forEach((path, i) => {
    const stroke = st.list[i];
    if (!stroke) {
      path.setAttribute('d', '');
      return;
    }
    path.setAttribute(
      'd',
      pathOf(
        stroke.d.map(([x, y]) => map(x, y)),
        stroke.close,
      ),
    );
    if (stroke.fill) {
      path.setAttribute('fill', cssColor(color, stroke.fill));
      path.setAttribute('stroke', 'none');
    } else {
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', cssColor(color));
      path.setAttribute('stroke-width', (stroke.w * k).toFixed(2));
    }
  });
}

interface RowView {
  readonly row: TableRow;
  readonly el: HTMLElement;
  readonly name: HTMLElement;
  readonly slots: readonly SVGSVGElement[];
  readonly values: readonly HTMLElement[];
  readonly arrow: HTMLElement | null;
  readonly pools: readonly SVGPathElement[][];
  readonly flying: readonly SVGGElement[];
  readonly flyingPools: readonly SVGPathElement[][];
  readonly flyingText: readonly HTMLElement[];
  boxes: readonly DOMRect[];
  valueBoxes: readonly DOMRect[];
  nameBox: DOMRect;
}

const mixPoint = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Between colours from opposite sides of the wheel a straight mix is a third colour, and one that says something in this table: go by grey. */
const byGrey = (a: Rgba, b: Rgba, t: number): readonly [number, number, number] => {
  const g = (a[0] + a[1] + a[2] + b[0] + b[1] + b[2]) / 6;
  const grey: Rgba = [g, g, g, 1];
  return t < 0.5 ? mixColor(a, grey, t * 2) : mixColor(grey, b, t * 2 - 1);
};
const mixColor = (a: Rgba, b: Rgba, t: number): readonly [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const bezier = (a: number, m: number, z: number, e: number) => (1 - e) * (1 - e) * a + 2 * (1 - e) * e * m + e * e * z;

/** The table in the rail of the shell: rows are its elements, and only their contents change here. */
export class TableFx {
  private readonly rows: readonly RowView[];
  private readonly layer: SVGSVGElement;

  constructor(
    private readonly host: Host,
    rail: HTMLElement,
    top: HTMLElement,
    private readonly marks: Marks,
    rows: readonly TableRow[],
  ) {
    this.layer = document.createElementNS(SVG, 'svg');
    this.layer.setAttribute('class', 'present__flight');
    top.append(this.layer);
    this.rows = rows.map((row) => {
      const el = rail.querySelector<HTMLElement>(`[data-row="${row.id}"]`);
      const name = el?.querySelector<HTMLElement>('.present__row-name');
      if (!el || !name) throw new Error(`The rail has no row ${row.id}`);
      const groups = [0, 1].map(() => {
        const g = document.createElementNS(SVG, 'g');
        this.layer.append(g);
        return g;
      });
      const text = [0, 1].map(() => {
        const b = document.createElement('b');
        b.className = `present__fly${row.marked ? '' : ' present__fly--name'}`;
        top.append(b);
        return b;
      });
      return {
        row,
        el,
        name,
        slots: [...el.querySelectorAll<SVGSVGElement>('.present__slot')],
        values: [...el.querySelectorAll<HTMLElement>('.present__value')],
        arrow: el.querySelector<HTMLElement>('.present__arrow'),
        pools: [[], []],
        flying: groups,
        flyingPools: [[], []],
        flyingText: text,
        boxes: [],
        valueBoxes: [],
        nameBox: name.getBoundingClientRect(),
      };
    });
  }

  /** After a change of layout, and once the fonts are in. */
  measure(): void {
    this.layer.setAttribute('width', String(this.host.css[0]));
    this.layer.setAttribute('height', String(this.host.css[1]));
    for (const row of this.rows) {
      row.boxes = row.slots.map((slot) => slot.getBoundingClientRect());
      row.valueBoxes = row.values.map((value) => value.getBoundingClientRect());
      row.nameBox = row.name.getBoundingClientRect();
    }
  }

  /** The scale of a row, in pixels per world unit: both plates of a row share it, so it compares. */
  private rowScale(view: RowView, st: readonly Strokes[]): number {
    const box = view.boxes[0];
    // Short of the height of its slot: at full height the glyph touches the name above it.
    if (view.row.id === 'ang')
      return 0.84 * Math.min(box.width / Math.max(...st.map((x) => x.w)), box.height / Math.max(...st.map((x) => x.h)));
    return box.width / Math.max(...st.map((x) => x.w), 1e-6);
  }

  /** `arrival`: for each row, 0 in the scene, 1 in its row. `from`: the pixel a row without a plate starts from. */
  set(arrival: Readonly<Record<string, number>>, from: Readonly<Record<string, Pixel | undefined>>): void {
    const h = this.host;
    const { k } = h;
    const { low } = h;
    for (const view of this.rows) {
      const { row, el } = view;
      const t = arrival[row.id] ?? 0;
      const plates = this.marks.plates[row.id];
      const landed = t >= 1;
      const moving = t > 0 && !landed;
      // A name that flies is the row's own name: it must not be there twice while it arrives.
      el.style.setProperty('--on', row.marked ? seg(t, 0.84, 1).toFixed(3) : landed ? '1' : '0');
      el.style.setProperty('--pulse', (low ? 0 : Math.sin(Math.PI * seg(t, 0.88, 1)) * 0.2).toFixed(3));
      for (const e of [...view.slots, ...view.values]) e.style.visibility = landed ? 'visible' : 'hidden';
      if (view.arrow) view.arrow.style.opacity = seg(t, 0.8, 1).toFixed(3);
      const st = plates?.map(strokes) ?? null;
      const rowScale = st ? this.rowScale(view, st) : 0;
      const rowColor = this.marks.rowColor(row.id);
      // The row itself: live, it keeps following the sun after landing.
      plates?.forEach((plate, i) => {
        const shape = st![i];
        view.values[i].textContent = plate.text;
        view.values[i].style.color = cssColor(rowColor);
        const box = view.boxes[i];
        const cx = box.width / 2;
        const cy = box.height / 2;
        view.slots[i].setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
        paint(
          view.slots[i],
          view.pools[i],
          shape,
          (x, y) => [cx + (x - shape.c[0]) * rowScale, cy - (y - shape.c[1]) * rowScale],
          rowColor,
          k,
        );
      });
      view.flying.forEach((g) => {
        g.style.display = moving ? '' : 'none';
      });
      view.flyingText.forEach((e) => {
        e.style.visibility = moving ? 'visible' : 'hidden';
      });
      if (moving && !row.marked) {
        this.flyName(view, t, from[row.id]);
        view.flyingText[1].style.visibility = 'hidden';
        continue;
      }
      if (!moving || !plates || !st) {
        if (moving) {
          view.flyingText.forEach((e) => {
            e.style.visibility = 'hidden';
          });
        }
        continue;
      }
      plates.forEach((plate, i) => this.fly(view, plate, st[i], i, t, rowScale, rowColor));
    }
  }

  private fly(view: RowView, plate: MarkPlate, shape: Strokes, i: number, t: number, rowScale: number, rowColor: Rgba): void {
    const h = this.host;
    const { k } = h;
    const { low } = h;
    // The second plate leaves a beat later and lands a beat later: two plates in one place are one blur.
    const ti = seg(t, 0.2 * i, 0.8 + 0.2 * i);
    const turn = smooth(seg(ti, 0.08, 0.38));
    const go = smooth(seg(ti, 0.34, 1));
    const { c } = shape;
    const centre = add(plate.O, add(scale(plate.ex, c[0]), scale(plate.ey, c[1])));
    // The rotation that takes the plate to face the eye: the shortest arc, a true rigid turn.
    const faced = new Quaternion().setFromUnitVectors(new Vector3(...plate.n), new Vector3(...h.view.c));
    const partial = new Quaternion().slerp(faced, low ? 1 : turn);
    const rotated = (axis: Vec): Vec => {
      const x = new Vector3(...axis).applyQuaternion(partial);
      return [x.x, x.y, x.z];
    };
    // Rounded as the browser snaps a replaced element to the pixel grid: the row and the copy must coincide.
    const start = h.toPx(centre);
    const box = view.boxes[i];
    const end = { x: Math.round(box.left) + box.width / 2, y: Math.round(box.top) + box.height / 2 };
    // The arc of the flight: up and over, the same shape for every start, a function of the two ends.
    const control = { x: start.x + (end.x - start.x) * 0.55, y: Math.min(start.y, end.y) - 120 * k };
    const at = low
      ? { x: start.x + (end.x - start.x) * go, y: start.y + (end.y - start.y) * go }
      : { x: bezier(start.x, control.x, end.x, go), y: bezier(start.y, control.y, end.y, go) };
    // In the plane of the screen: the image of the plate's axes, then the similarity to the row.
    // The local image, by a small step: exact for a parallel view, and right at the plate in perspective.
    const image = (axis: Vec): Point => {
      const q = h.toPx(add(centre, scale(axis, 0.02)));
      return [(q.x - start.x) * 50, (q.y - start.y) * 50];
    };
    const ax = mixPoint(image(rotated(plate.ex)), [rowScale, 0], go);
    const bx = mixPoint(image(rotated(plate.ey)), [0, -rowScale], go);
    const map = (x: number, y: number): Point => [
      at.x + (x - c[0]) * ax[0] + (y - c[1]) * bx[0],
      at.y + (x - c[0]) * ax[1] + (y - c[1]) * bx[1],
    ];
    const color = (view.row.ratio ? byGrey : mixColor)(plate.color, rowColor, go);
    if (low) view.flying[i].style.display = 'none';
    else paint(view.flying[i], view.flyingPools[i], shape, map, color, k);
    const e = view.flyingText[i];
    if (e.textContent !== plate.text) e.textContent = plate.text;
    const target = view.valueBoxes[i];
    const x0 = plate.label.x - e.offsetWidth / 2;
    const y0 = plate.label.y - e.offsetHeight / 2;
    const x1 = Math.round(target.left);
    const y1 = Math.round(target.top);
    const glide = smooth(seg(ti, 0.3, 1));
    const lx = low ? x0 + (x1 - x0) * glide : bezier(x0, x0 + (x1 - x0) * 0.55, x1, glide);
    const ly = low ? y0 + (y1 - y0) * glide : bezier(y0, Math.min(y0, y1) - 120 * k, y1, glide);
    e.style.transform = `translate3d(${lx.toFixed(2)}px, ${ly.toFixed(2)}px, 0)`;
    // It comes up as it leaves: on top of the tag it starts from, two numbers read as neither (`liftOff` takes the tag away).
    e.style.opacity = seg(glide, 0.02, 0.14).toFixed(3);
    e.style.color = cssColor(color);
    // Past the halo the stroke goes altogether: stroked text is drawn as outlines, not as the glyphs the row has.
    e.style.webkitTextStrokeColor = this.haloAt(glide, i);
    e.style.webkitTextStrokeWidth = glide > 0.97 ? '0' : '';
  }

  /** A row without a plate: its name goes from the scene to its place, translated only. */
  private flyName(view: RowView, t: number, from: Pixel | undefined): void {
    const { k } = this.host;
    const e = view.flyingText[0];
    const box = view.nameBox;
    const start = from ?? { x: box.left - 300 * k, y: box.top };
    const g = smooth(seg(t, 0.1, 1));
    const name = view.name.textContent;
    if (e.textContent !== name) e.textContent = name;
    // A long name wraps in its row, so it flies in the width of the row and lands with the same line breaks.
    e.style.width = `${box.width}px`;
    const x = start.x + (box.left - start.x) * g;
    const y = start.y + (box.top - start.y) * g - Math.sin(Math.PI * g) * 80 * k;
    e.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    e.style.color = '';
    // A name leaves the sheet in the colour of the band: only the halo of the room carries it over the paper, and it is gone by the landing.
    e.style.webkitTextStrokeColor = this.haloAt(g, 0);
    e.style.webkitTextStrokeWidth = g > 0.97 ? '0' : '';
    e.style.visibility = 'visible';
  }

  private haloAt(g: number, i: number): string {
    const room = this.host.theme === 'dark' && i !== 1;
    return `rgba(${room ? '15,17,21' : '255,251,241'},${(0.9 * (1 - g)).toFixed(3)})`;
  }

  dispose(): void {
    this.layer.remove();
    for (const view of this.rows) {
      for (const e of view.flyingText) e.remove();
      for (const pool of view.pools) for (const path of pool) path.remove();
    }
  }
}
