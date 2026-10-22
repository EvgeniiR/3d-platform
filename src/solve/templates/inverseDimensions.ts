/** School wording for inverse dimensions, using only the replayed theorem premises. */
import { quotientSubstitutionTex } from '../helpers';
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import type { Application, Claim, ProofSnapshot } from '../claim/types';
import { boxAxes, inverseBoxInputs } from '../rules/inverseDimensions';
import type { createMathNames, MathFragment } from './math';

type Names = ReturnType<typeof createMathNames>;

/**
 * Physical rows of one edge derivation, from the number of its premises (three orthogonality facts, then the stated lengths):
 * a cube states one length and prints two formulas; the other sources print up to four formulas.
 */
export function inverseBoxRows(app: Application): number {
  return app.premises.length === 4 ? 2 : 5;
}

/** A cube states one length: an edge derived from it is a cube edge, and several of them in a step are the cube's edges. */
export const isCubeEdge = (app: Application): boolean => app.rule === 'inverse.box-edge' && app.premises.length === 4;

/** The title of a step that derives several edges of a cube from its stated diagonal. */
export function cubeEdgesTitle(applications: readonly Application[]): string | null {
  return applications.filter(isCubeEdge).length > 1 ? tr('Рёбра куба') : null;
}
export function inverseBoxFragment(
  snapshot: ProofSnapshot,
  app: Application,
  premises: readonly Claim[],
  names: Names,
): MathFragment | null {
  const box = snapshot.figure,
    binding = app.binding;
  if (binding.kind !== 'inverse.box-edge' || box?.kind !== 'box' || !box.given) return null;
  const { line, plainLine } = names;
  const axis = boxAxes(box)[binding.axis],
    label = line(axis);
  const inputs = inverseBoxInputs(box),
    labels = inputs.map(line);
  const values = premises.slice(3).map((c) => (c.kind === 'length-sq' ? radToTex(c.value) : ''));
  const output = app.outputs.find((c) => c.kind === 'length-sq');
  if (output?.kind !== 'length-sq') return null;
  const square = radToTex(output.value),
    length = rootValue(output.value).tex;
  let formulas: string[], note: string;
  switch (box.given.mode) {
    case 'cube-face-diagonal':
    case 'cube-space-diagonal': {
      const face = box.given.mode === 'cube-face-diagonal',
        factor = face ? 2 : 3;
      formulas = [
        `${labels[0]}^2=${factor}\\cdot ${label}^2`,
        `${label}^2=${quotientSubstitutionTex([{ tex: values[0] }], [String(factor)])}=${square},\\quad ${label}=${length}`,
      ];
      note = face
        ? tr('Все рёбра куба равны. По теореме Пифагора квадрат диагонали грани равен удвоенному квадрату ребра.')
        : tr('Все рёбра куба равны. Дважды применяя теорему Пифагора, получаем: квадрат диагонали куба равен утроенному квадрату ребра.');
      break;
    }
    case 'space-diagonal':
      if (binding.axis < 2) {
        formulas = [`${label}=${length}`];
        note = tr('Противоположные рёбра прямоугольного параллелепипеда равны; используем заданную длину {{0}}.', [plainLine(...axis)]);
      } else {
        // The three-term sum is split so every formula stays within the walkthrough width.
        const base = line([box.bottom[0], box.bottom[2]]);
        formulas = [
          `${base}^2=${labels[0]}^2+${labels[1]}^2`,
          `${label}^2=${labels[2]}^2-${base}^2`,
          `${label}^2=${values[2]}-(${values[0]}+${values[1]})`,
          `${label}^2=${square},\\quad ${label}=${length}`,
        ];
        note = tr('Дважды применяем теорему Пифагора: к диагонали основания, затем к диагонали прямоугольного параллелепипеда.');
      }
      break;
    case 'face-diagonals': {
      const [first, second, minus] = binding.axis === 0 ? [0, 1, 2] : binding.axis === 1 ? [0, 2, 1] : [1, 2, 0];
      // The sum is introduced on a separate row: no three-term formula or stacked quotient.
      formulas = [
        `${labels[first]}^2+${labels[second]}^2`,
        `=2\\cdot ${label}^2+${labels[minus]}^2`,
        `2\\cdot ${label}^2=(${values[first]}+${values[second]})-${values[minus]}`,
        `${label}^2=${square},\\quad ${label}=${length}`,
      ];
      note = tr('Запишем теорему Пифагора для трёх граней. Сложив два равенства и вычтя третье, получим удвоенный квадрат ребра {{0}}.', [
        plainLine(...axis),
      ]);
      break;
    }
  }
  return {
    title: tr('Длина ребра {{0}}', [plainLine(...axis)]),
    lines: formulas,
    notes: [note],
    segments: [...inputs, axis],
    planes: [],
    uses: names.uses(),
  };
}
