import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Box } from '../scene/labelPlacement';

export interface FlatLabelMetric {
  text: string;
  size: number;
  /** Painted bounds relative to the SVG text anchor, in drawing units. */
  box: Box;
}

export type FlatLabelMetrics = ReadonlyMap<string, FlatLabelMetric>;

const GLYPH_STYLES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant',
  'font-feature-settings',
  'font-variation-settings',
  'font-kerning',
  'letter-spacing',
  'word-spacing',
  'text-anchor',
  'dominant-baseline',
  'baseline-shift',
  'direction',
  'writing-mode',
  'text-orientation',
  'white-space',
  'stroke-width',
] as const;

/**
 * Measure real glyphs at a fixed sixteen-pixel font before paint. The live SVG's viewBox can
 * change raster glyph bounds, so neither that scale nor the label's translation enters the
 * measurement or cache identity. Font, text and glyph styles do; removed labels leave the cache.
 */
export function useFlatLabelMetrics(svgRef: RefObject<SVGSVGElement | null>): FlatLabelMetrics {
  const [metrics, setMetrics] = useState<FlatLabelMetrics>(() => new Map());
  const cache = useRef(new Map<string, { signature: string; metric: FlatLabelMetric }>());
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const next = new Map<string, FlatLabelMetric>();
    let stage: SVGSVGElement | null = null;
    try {
      for (const text of svg.querySelectorAll<SVGTextElement>('text[data-flat-label]')) {
        const id = text.dataset.flatLabel!;
        const content = text.textContent ?? '';
        const size = Number(text.getAttribute('font-size'));
        const style = getComputedStyle(text);
        const signature = JSON.stringify([content, size, ...GLYPH_STYLES.map((property) => style.getPropertyValue(property))]);
        const saved = cache.current.get(id);
        if (saved?.signature === signature) {
          next.set(id, saved.metric);
          continue;
        }
        if (!stage) {
          stage = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          stage.setAttribute('viewBox', '-256 -128 512 256');
          stage.setAttribute('width', '512');
          stage.setAttribute('height', '256');
          stage.setAttribute('aria-hidden', 'true');
          stage.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none';
          document.body.append(stage);
        }
        const probe = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        probe.textContent = content;
        probe.setAttribute('x', '0');
        probe.setAttribute('y', '0');
        for (const property of GLYPH_STYLES) probe.style.setProperty(property, style.getPropertyValue(property));
        const unit = Number.parseFloat(style.fontSize) / 16;
        probe.style.fontSize = '16px';
        // Computed spacing lengths are drawing units too; preserve their proportion to the font.
        for (const property of ['letter-spacing', 'word-spacing', 'baseline-shift']) {
          const value = style.getPropertyValue(property);
          if (value.endsWith('px')) probe.style.setProperty(property, `${Number.parseFloat(value) / unit}px`);
        }
        stage.append(probe);
        const glyph = probe.getBBox();
        probe.remove();
        const halo = Number.parseFloat(style.strokeWidth) / 2;
        const metric: FlatLabelMetric = {
          text: content,
          size,
          box: {
            left: glyph.x * unit - halo,
            top: glyph.y * unit - halo,
            width: glyph.width * unit + halo * 2,
            height: glyph.height * unit + halo * 2,
          },
        };
        cache.current.set(id, { signature, metric });
        next.set(id, metric);
      }
    } finally {
      stage?.remove();
    }
    for (const id of cache.current.keys()) if (!next.has(id)) cache.current.delete(id);
    setMetrics((previous) =>
      previous.size === next.size && [...next].every(([id, metric]) => previous.get(id) === metric) ? previous : next,
    );
  });
  return metrics;
}
