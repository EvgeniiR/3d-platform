// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useLayoutEffect, useRef, useState } from 'react';
import { useFlatView, useReadableFont, type FlatView } from './flatFrame';

const content = { x: -5, y: -5, w: 10, h: 10 };
let view: FlatView;
let captionHeight = 80;
const observations: { callback: () => void; nodes: Set<Element> }[] = [];
const rect = (top: number, width: number, height: number): DOMRect =>
  ({ left: 0, right: width, top, bottom: top + height, width, height }) as DOMRect;

function Drawing({ caption }: { caption: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  view = useFlatView(ref, content);
  return (
    <div className="workspace">
      <svg
        ref={(svg) => {
          ref.current = svg;
          if (svg) {
            svg.getBoundingClientRect = () => rect(0, 600, 600);
            Object.assign(svg, { getBBox: () => ({ x: -5, y: -5, width: 10, height: 10 }) });
          }
        }}
        viewBox={view.box ? `${view.box.x} ${view.box.y} ${view.box.w} ${view.box.h}` : undefined}
      />
      {caption && (
        <div
          className="step-caption"
          ref={(node) => {
            if (node) node.getBoundingClientRect = () => rect(600 - captionHeight, 600, captionHeight);
          }}
        >
          Step explanation
        </div>
      )}
    </div>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  observations.length = 0;
});

it('refits for caption appearance, wrapping and removal while preserving a manually moved frame', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      nodes = new Set<Element>();
      constructor(callback: () => void) {
        observations.push({ callback, nodes: this.nodes });
      }
      observe(node: Element) {
        this.nodes.add(node);
      }
      unobserve(node: Element) {
        this.nodes.delete(node);
      }
      disconnect() {
        this.nodes.clear();
      }
    },
  );
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const render = async (caption: boolean) => {
    await act(async () => {
      root.render(<Drawing caption={caption} />);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  await render(false);
  const whole = view.box;
  await act(async () => view.setBox((current) => ({ ...current! })));
  await render(true);
  expect(view.box).not.toEqual(whole);
  const short = view.box;
  captionHeight = 180;
  await act(async () => observations.forEach(({ callback }) => callback()));
  expect(view.box!.w).toBeGreaterThan(short!.w);
  await act(async () => view.fit());
  const fitted = view.box;
  await act(async () => view.fit());
  expect(view.box).toEqual(fitted);
  await render(false);
  expect(view.box).toEqual(whole);
  const manual = { ...view.box!, x: 25, w: 30 };
  await act(async () => view.setBox(manual));
  await render(true);
  await act(async () => observations.forEach(({ callback }) => callback()));
  expect(view.box).toEqual(manual);
  await render(false);
  expect(view.box).toEqual(manual);
  await act(async () => root.unmount());
  expect(observations.every(({ nodes }) => nodes.size === 0)).toBe(true);
});

for (const labelWidth of [10, 20, 27, 30, 50]) {
  it(`restores the same measured frame after a bounded font fit and a manual zoom at label reach ${labelWidth}`, async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('ResizeObserver', undefined);
    let font = 1;
    function AdaptiveDrawing() {
      const ref = useRef<SVGSVGElement>(null);
      view = useFlatView(ref, content);
      font = useReadableFont(ref, view, 1, 0.72);
      const [labelReach, setLabelReach] = useState(0);
      useLayoutEffect(() => setLabelReach(font * 3), [font]);
      useLayoutEffect(view.remeasureInk, [labelReach, view.remeasureInk]);
      return (
        <svg
          ref={(svg) => {
            ref.current = svg;
            if (svg) {
              svg.getBoundingClientRect = () => rect(0, 600, 600);
              Object.assign(svg, {
                getBBox: () => {
                  const text = svg.querySelector('text');
                  const width = 10 + labelWidth * Number(text?.getAttribute('font-size') ?? 1) + Number(text?.getAttribute('x') ?? 0);
                  return { x: -width / 2, y: -5, width, height: 10 };
                },
              });
            }
          }}
        >
          <text fontSize={font} x={labelReach}>
            Long grouped vertex label
          </text>
        </svg>
      );
    }
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<AdaptiveDrawing />));
    const fitted = view.box;
    const fittedFont = font;
    expect(fitted!.w).toBeCloseTo(((10 + (labelWidth + 3) * font) * 600) / 584, 8);
    await act(async () => view.setBox({ ...view.box!, w: view.box!.w / 2, h: view.box!.h / 2 }));
    for (let press = 0; press < 3; press += 1) {
      await act(async () => view.fit());
      expect(view.box).toEqual(fitted);
      expect(font).toBe(fittedFont);
    }
    await act(async () => root.unmount());
  });
}

it('bounds renders when lagged label placement alternates between two font keys', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', undefined);
  let renders = 0;
  let font = 1;
  let paintedWidth = 45;
  function AlternatingDrawing() {
    renders += 1;
    const ref = useRef<SVGSVGElement>(null);
    view = useFlatView(ref, content);
    font = useReadableFont(ref, view, 1, 0.72);
    const [width, setWidth] = useState(45);
    paintedWidth = width;
    // Real label placement can switch lanes as the font grows, making its reach
    // smaller rather than larger. Metrics arrive one commit after that font.
    useLayoutEffect(() => setWidth(font > 1.2 ? 40 : 45), [font]);
    useLayoutEffect(view.remeasureInk, [width, view.remeasureInk]);
    return (
      <svg
        ref={(svg) => {
          ref.current = svg;
          if (svg) {
            svg.getBoundingClientRect = () => rect(0, 600, 600);
            Object.assign(svg, { getBBox: () => ({ x: -width / 2, y: -5, width, height: 10 }) });
          }
        }}
      >
        <text fontSize={font}>A label that switches placement lanes</text>
      </svg>
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<AlternatingDrawing />));
  // Six bounded font changes, with separate metric and ink commits, must finish
  // below React's nested-update limit even when no fixed point exists.
  expect(renders).toBeLessThan(40);
  expect(view.box!.w).toBeCloseTo((paintedWidth * 600) / 584, 8);
  const fitted = view.box;
  await act(async () => view.setBox({ ...view.box!, x: 20 }));
  for (let press = 0; press < 3; press += 1) {
    const before = renders;
    await act(async () => view.fit());
    expect(view.box).toEqual(fitted);
    expect(renders - before).toBeLessThan(5);
  }
  await act(async () => root.unmount());
});
