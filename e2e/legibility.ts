import type { Page } from '@playwright/test';

/** One piece of text that does not stand out from what is behind it. */
export interface IllegibleText {
  text: string;
  where: string;
  ratio: number;
  needed: number;
  ink: string;
  surface: string;
}

/**
 * Every visible piece of text inside `scope`, measured against what is really behind it.
 *
 * The contrast unit test reads the token sets; it cannot see a rule that never used them,
 * a token laid on the wrong surface, or a translucent veil over the canvas. This walks the
 * page as it is drawn: for each element that holds text of its own, the ink is its computed
 * `color` (`fill` for SVG text), and the surface is found by walking up the ancestors and
 * compositing their backgrounds until one is opaque — a label over the 3D scene, whose
 * ancestors are all transparent, stands on the scene's own canvas colour.
 *
 * Deliberately left out: a disabled control (its colour only has to differ from a working
 * one), text under a translucent ancestor (a withheld control of the guided lesson), and
 * text hidden by the scene's label layout.
 */
export async function illegibleText(page: Page, scope = 'body'): Promise<IllegibleText[]> {
  return page.evaluate((scopeSelector) => {
    type Rgba = [number, number, number, number];
    const parse = (value: string): Rgba | null => {
      const match = /rgba?\(([^)]+)\)/.exec(value);
      if (!match) return null;
      const parts = match[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
      return [parts[0], parts[1], parts[2], parts[3] ?? 1];
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      const mix = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
      return [mix(0), mix(1), mix(2), a];
    };
    const luminance = ([r, g, b]: Rgba) => {
      const [lr, lg, lb] = [r, g, b].map((v) => v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const ratio = (one: Rgba, two: Rgba) => {
      const [light, dark] = [luminance(one), luminance(two)].sort((a, b) => b - a);
      return (light + 0.05) / (dark + 0.05);
    };
    const hex = ([r, g, b]: Rgba) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    const rootStyle = getComputedStyle(document.documentElement);
    const sceneSurface = parse(
      `rgb(${rootStyle
        .getPropertyValue('--scene-surface')
        .trim()
        .replace('#', '')
        .match(/../g)!
        .map((pair) => Number.parseInt(pair, 16))
        .join(' ')})`,
    )!;
    const pageSurface = parse(getComputedStyle(document.body).backgroundColor) ?? [255, 255, 255, 1];

    /** The first colour of a gradient stands for it: the cards here fade by a shade. */
    const backgroundOf = (element: Element): Rgba | null => {
      const style = getComputedStyle(element);
      const solid = parse(style.backgroundColor);
      if (solid && solid[3] > 0) return solid;
      if (style.backgroundImage.includes('gradient')) return parse(style.backgroundImage);
      if (element instanceof SVGSVGElement || element.tagName === 'CANVAS') return null;
      return null;
    };
    const surfaceOf = (element: Element): Rgba => {
      let colour: Rgba = [0, 0, 0, 0];
      for (let at: Element | null = element; at; at = at.parentElement) {
        const background = backgroundOf(at);
        if (background) colour = over(colour, background);
        if (colour[3] >= 0.999) return colour;
        // The 3D scene is drawn on a canvas beside its labels, not under them in the tree.
        if (at.classList.contains('viewport')) return over(colour, sceneSurface);
      }
      return over(colour, pageSurface);
    };
    const translucent = (element: Element): boolean => {
      for (let at: Element | null = element; at; at = at.parentElement) {
        if (Number(getComputedStyle(at).opacity) < 0.95) return true;
      }
      return false;
    };

    const scopeElement = document.querySelector(scopeSelector);
    if (!scopeElement) throw new Error(`No ${scopeSelector} on the page`);
    const found: IllegibleText[] = [];
    const seen = new Set<Element>();
    const walker = document.createTreeWalker(scopeElement, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const element = node.parentElement;
      if (!text || !element || seen.has(element)) continue;
      seen.add(element);
      if (element.closest('title, desc, script, style, option, [aria-hidden="true"], .katex-mathml')) continue;
      if (element.closest(':disabled, label:has(:disabled), [aria-disabled="true"], [data-suppressed="true"]')) continue;
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = element.getBoundingClientRect();
      if (box.width < 1 || box.height < 1 || box.bottom < 0 || box.right < 0 || box.top > innerHeight || box.left > innerWidth) continue;
      if (translucent(element)) continue;
      const style = getComputedStyle(element);
      const svg = element instanceof SVGElement;
      const ink = parse(svg ? style.fill : style.color);
      if (!ink) continue;
      const surface = surfaceOf(element);
      const shown: Rgba = over(ink, surface);
      const size = Number.parseFloat(style.fontSize);
      const bold = Number(style.fontWeight) >= 700;
      const needed = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      const measured = ratio(shown, surface);
      if (measured < needed) {
        const where = [element, element.parentElement, element.parentElement?.parentElement]
          .filter((at): at is HTMLElement => Boolean(at))
          .map((at) => `${at.tagName.toLowerCase()}${at.classList.length ? `.${[...at.classList].join('.')}` : ''}`)
          .reverse()
          .join(' > ');
        found.push({
          text: text.slice(0, 40),
          where,
          ratio: Math.round(measured * 100) / 100,
          needed,
          ink: hex(shown),
          surface: hex(surface),
        });
      }
    }
    return found;
  }, scope);
}
