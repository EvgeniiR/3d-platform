import { appLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import type { Grip, Stage, StageMounts, Theme } from '../engine/topic';
import type { Tier } from '../engine/tier';
import { typeset } from '../ui/typeset';
import { viewCamera, type Camera, type Pixel, type Rect } from './diagramGeometry';
import { INKS, paintView, paper } from './diagramPaint';
import type { DiagramAuthor, DiagramHandle, DiagramLabel, DiagramText, Tone } from './diagramTypes';

export type {
  DiagramAuthor,
  DiagramFace,
  DiagramFrame,
  DiagramHand,
  DiagramHandle,
  DiagramLabel,
  DiagramLine,
  DiagramPoint,
  DiagramSolid,
  DiagramText,
  DiagramView,
  Tone,
} from './diagramTypes';
export { arc, reading, rightAngle } from './diagramGeometry';

const words = (text: DiagramText) => (typeof text === 'string' ? tr(text) : tr(text.source, text.values));
const limit = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** A plate's letters are real, selectable text. The canvas measures them before they are placed, so
 * checking a second possible offset needs no browser layout during a frame. */
interface Note {
  label: DiagramLabel;
  camera: Camera;
  anchor: Pixel;
}

interface Target {
  handle: DiagramHandle;
  camera: Camera;
  centre: Pixel;
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function placeLabel(ctx: CanvasRenderingContext2D, { label, camera, anchor }: Note, pen: number, obstacles: Rect[]) {
  const value = words(label.text);
  const name = /^[A-Za-zΑ-Ωα-ω][₀-₉0-9′″']*$/.test(value);
  const size = Math.max(13, (label.size ?? (name ? 26 : 23)) * pen);
  const weight = name ? 'italic 600' : '600';
  const family = name ? "Georgia, 'Times New Roman', serif" : "'Noto Sans', sans-serif";
  ctx.font = `${weight} ${size}px ${family}`;
  const rect = camera.rect;
  const maxWidth = Math.max(1, rect.width - 8);
  const measured = ctx.measureText(value).width;
  const fontSize = Math.max(11, Math.min(size, (size * maxWidth) / Math.max(1, measured)));
  const width = Math.min(maxWidth, (measured * fontSize) / size + 4),
    height = fontSize * 1.28;
  const [dx, dy] = label.offset ?? [0, 0];
  const centreX = anchor[0] + dx * pen,
    centreY = anchor[1] + dy * pen;
  const gap = Math.max(4, 5 * pen);
  const around = Math.max(12 * pen, height * 0.82);
  let best: Rect = { x: centreX, y: centreY, width, height };
  const candidates: readonly Pixel[] = [
    [0, 0],
    [0, -around],
    [0, around],
    [around, 0],
    [-around, 0],
    [around, -around],
    [-around, -around],
    [around, around],
    [-around, around],
    [0, -2 * around],
    [0, 2 * around],
  ];
  for (const [shiftX, shiftY] of candidates) {
    const test = {
      x: limit(centreX - width / 2 + shiftX, rect.x + gap, rect.x + rect.width - width - gap),
      y: limit(centreY - height / 2 + shiftY, rect.y + gap, rect.y + rect.height - height - gap),
      width,
      height,
    };
    if (shiftX === 0 && shiftY === 0) best = test;
    if (!obstacles.some((other) => intersects(test, other))) {
      best = test;
      break;
    }
  }
  obstacles.push(best);
  return { x: best.x + width / 2, y: best.y + height / 2, value, font: `${weight} ${fontSize}px ${family}` };
}

function nodeAt(nodes: HTMLSpanElement[], index: number, host: HTMLElement, name: string): HTMLSpanElement {
  let node = nodes[index];
  if (!node) {
    node = document.createElement('span');
    node.className = name;
    nodes.push(node);
    host.append(node);
  }
  return node;
}

function trim(nodes: HTMLElement[], keep: number): void {
  while (nodes.length > keep) nodes.pop()!.remove();
}

function writing(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

interface OutputRow {
  row: HTMLElement;
  output: HTMLElement;
}

/** Geometry occupies the part of the canvas left by the real shell bands. The reserved instruction
 * strip keeps the camera still when a hand becomes available, or a branch starts. */
export function diagramStage(mounts: StageMounts, theme: Theme, tier: Tier, author: DiagramAuthor): Stage {
  const { canvas, rail, labels } = mounts;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('This classroom diagram requires a 2D canvas.');
  const ink = INKS[theme];
  const root = canvas.closest<HTMLElement>('.present')!;
  root.dataset.diagram = '';
  const title = root.querySelector<HTMLElement>('.present__title')!;
  const nav = root.querySelector<HTMLElement>('.present__nav')!;
  const annotation = document.createElement('div');
  annotation.className = 'present__diagram-annotations';
  const instruction = document.createElement('div');
  instruction.className = 'present__diagram-instruction';
  labels.append(annotation, instruction);
  const rows = new Map<string, OutputRow>();
  for (const row of rail.querySelectorAll<HTMLElement>('[data-row]')) {
    const output = document.createElement('span');
    output.className = 'present__diagram-reading';
    row.append(output);
    rows.set(row.dataset.row!, { row, output });
  }
  const sections = Array.from(rail.querySelectorAll<HTMLElement>('.present__column'));
  const notes: HTMLSpanElement[] = [];
  const grips: HTMLSpanElement[] = [];
  let targets: Target[] = [];
  let heldIndex = -1;
  let nearest = -1;
  let stepId = '';
  let alive = true;
  let available: Rect = { x: 0, y: 0, width: 0, height: 0 };
  let plot = available;
  let pen = 1;
  let ratio = 1;
  let instructionHeight = 0;
  // Some face labels use glyphs that arrive after the first picture.
  void document.fonts?.ready.then(() => {
    if (alive) mounts.invalidate();
  });

  const readTable = (values: Readonly<Record<string, DiagramText>>) => {
    let visible = false;
    for (const [id, { row, output }] of rows) {
      const value = values[id];
      row.hidden = value === undefined;
      if (value === undefined) continue;
      writing(output, words(value));
      visible = true;
    }
    for (const section of sections) section.hidden = !section.querySelector('[data-row]:not([hidden])');
    rail.style.setProperty('--table', visible ? '1' : '0');
    rail.setAttribute('aria-hidden', String(!visible));
  };

  const labelAt = (note: Note, index: number, obstacles: Rect[]) => {
    const { x, y, value, font } = placeLabel(ctx, note, pen, obstacles);
    const node = nodeAt(notes, index, annotation, 'present__diagram-label');
    writing(node, value);
    node.style.cssText = `left:${x}px;top:${y}px;color:${ink[note.label.tone ?? 'ink']};font:${font};opacity:${note.label.opacity ?? 1}`;
  };

  return {
    resize(width, height, pixelRatio) {
      const canvasBox = canvas.getBoundingClientRect();
      const bottom = nav.getBoundingClientRect().top - canvasBox.top;
      const top = title.getBoundingClientRect().bottom - canvasBox.top;
      const side = rail.getBoundingClientRect();
      const right = side.top - canvasBox.top >= bottom ? canvasBox.width : side.left - canvasBox.left;
      available = { x: 0, y: top, width: Math.max(1, right), height: Math.max(1, bottom - top) };
      pen = limit(Math.min(width / 1680, height / 950), 0.64, 1.55);
      instructionHeight = limit(70 * pen, 43, 92);
      const margin = Math.min(available.width, available.height) * 0.027;
      plot = {
        x: margin,
        y: top + margin,
        width: Math.max(1, available.width - 2 * margin),
        height: Math.max(1, available.height - 2 * margin - instructionHeight),
      };
      ratio = Math.max(1, Math.min(pixelRatio, tier === 'full' ? 2 : 1.25));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      instruction.style.left = `${available.width / 2}px`;
      instruction.style.top = `${bottom - instructionHeight * 0.52}px`;
      instruction.style.maxWidth = `${Math.max(1, available.width - 30)}px`;
    },
    draw(state, step, canDrag) {
      const frame = author(state, step);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = ink.ground;
      ctx.fillRect(0, 0, canvas.width / ratio, canvas.height / ratio);
      paper(ctx, available, ink, tier);
      const captions: Note[] = [];
      const obstacles: Rect[] = [];
      targets = [];
      stepId = step;
      for (const view of frame.views) {
        const camera = viewCamera(plot, view);
        paintView(ctx, camera, view, ink, tier, pen);
        for (const label of view.labels ?? []) {
          if ((label.opacity ?? 1) <= 0 || !words(label.text)) continue;
          captions.push({ label, camera, anchor: camera.project(label.at) });
        }
        if (!canDrag) continue;
        for (const handle of view.handles ?? []) {
          const centre = camera.project(handle.at);
          const box = camera.rect;
          if (centre[0] < box.x || centre[1] < box.y || centre[0] > box.x + box.width || centre[1] > box.y + box.height) continue;
          const id = targets.length;
          targets.push({ handle, camera, centre });
          const node = nodeAt(grips, id, annotation, 'present__diagram-handle');
          const tone: Tone = handle.tone ?? 'gold';
          const diameter = limit(40 * pen, 40, 54);
          node.style.cssText = `left:${centre[0]}px;top:${centre[1]}px;width:${diameter}px;height:${diameter}px;color:${ink[tone]}`;
          node.setAttribute('aria-hidden', 'true');
          node.classList.toggle('present__diagram-handle--held', heldIndex === id);
          obstacles.push({ x: centre[0] - diameter / 2, y: centre[1] - diameter / 2, width: diameter, height: diameter });
          if (handle.label) {
            const label: DiagramLabel = { at: handle.at, text: handle.label, tone, offset: [0, -diameter / pen / 2 - 19], size: 20 };
            captions.push({ label, camera, anchor: centre });
          }
        }
      }
      trim(grips, targets.length);
      captions.forEach((note, i) => labelAt(note, i, obstacles));
      trim(notes, captions.length);
      const prompt = targets.length && frame.instruction ? words(frame.instruction) : '';
      writing(instruction, typeset(prompt, appLocale()));
      instruction.hidden = !prompt;
      readTable(frame.rows ?? {});
    },
    grab(x, y, step, initial) {
      if (stepId !== step) return null;
      let distance = Math.max(25, 27 * pen);
      nearest = -1;
      targets.forEach(({ centre }, i) => {
        const gap = Math.hypot(centre[0] - x, centre[1] - y);
        if (gap <= distance) {
          nearest = i;
          distance = gap;
        }
      });
      const target = targets[nearest];
      if (!target) return null;
      const { handle, camera } = target;
      const press: Pixel = [x, y];
      const grip: Grip = {
        move: (px, py) => handle.move(camera.hand(handle.at, press, [px, py]), initial),
        settle: (held) => handle.settle?.({ ...initial, ...held }) ?? { held, answer: null },
      };
      return grip;
    },
    hand(on) {
      // Releasing a stationary grip changes its ring even when the frame and verdict are already settled.
      if (!on) grips[heldIndex]?.classList.remove('present__diagram-handle--held');
      heldIndex = on ? nearest : -1;
      canvas.style.cursor = on ? 'grabbing' : '';
    },
    dispose() {
      alive = false;
      delete root.dataset.diagram;
      for (const { row, output } of rows.values()) {
        row.hidden = false;
        output.remove();
      }
      for (const section of sections) section.hidden = false;
      rail.removeAttribute('aria-hidden');
      rail.style.removeProperty('--table');
      annotation.remove();
      instruction.remove();
    },
  };
}
