import sansBold from '../fonts/NotoSans-Bold.woff2';
import sansRegular from '../fonts/NotoSans-Regular.woff2';
import serifBold from '../fonts/NotoSerif-Bold.woff2';

const FACES = [
  ['Noto Serif', serifBold, '700'],
  ['Noto Sans', sansRegular, '400'],
  ['Noto Sans', sansBold, '700'],
] as const;

/**
 * Declared from the module's chunk and not in its stylesheet: the build merges all CSS into the one
 * file every page loads. Until a face arrives, or if it never does, the words stand in the system's.
 */
export function loadFonts(): void {
  for (const [family, source, weight] of FACES) {
    const face = new FontFace(family, `url(${source}) format('woff2')`, { weight, display: 'swap' });
    document.fonts.add(face);
    void face.load().catch(() => {});
  }
}
