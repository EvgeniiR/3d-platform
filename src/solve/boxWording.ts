/** A cube is called a cube: the box reasons of a proof have a cube wording when the three authored edges are equal. */
import { tr } from '../i18n/messages';
import { radEq } from '../math/rad';
import type { FigureSource } from './claim/types';

export const isCubeFigure = (figure: FigureSource | undefined): boolean =>
  figure?.kind === 'box' && figure.edges.every((edge) => radEq(edge, figure.edges[0]));

/** Faces and lateral edges of the figure (the reason of a perpendicular to a base). */
export const boxFacesNote = (cube: boolean): string =>
  cube
    ? tr('Грани куба — квадраты; боковые рёбра перпендикулярны плоскостям оснований.')
    : tr('Грани прямоугольного параллелепипеда — прямоугольники; боковые рёбра перпендикулярны плоскостям оснований.');

/** Edges at one vertex (the reason of a source dimension transfer and of the box definition). */
export const boxEdgesNote = (cube: boolean): string =>
  cube
    ? tr('Рёбра куба при одной вершине перпендикулярны; противоположные рёбра равны и параллельны.')
    : tr('Рёбра прямоугольного параллелепипеда при одной вершине перпендикулярны; противоположные рёбра равны и параллельны.');

/** Adjacent and opposite edges, in the two punctuations the proofs have used. */
export const boxAdjacentNote = (cube: boolean, separator: ',' | ';'): string =>
  separator === ','
    ? cube
      ? tr('В кубе смежные рёбра перпендикулярны, противоположные равны и параллельны.')
      : tr('В прямоугольном параллелепипеде смежные рёбра перпендикулярны, противоположные равны и параллельны.')
    : cube
      ? tr('В кубе смежные рёбра перпендикулярны; противоположные равны и параллельны.')
      : tr('В прямоугольном параллелепипеде смежные рёбра перпендикулярны; противоположные равны и параллельны.');
