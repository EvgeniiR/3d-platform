/** School centre theorems preserve authored names and the checked median/diagonal roles. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from './math';

export function faceCentresProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  if (app.binding.kind === 'centre.triangle-median') return 5;
  if (app.binding.kind === 'centre.parallelogram-diagonals') return 4;
  return null;
}
export function faceCentresNoteProfile(app: Application, _snapshot: ProofSnapshot): number | null {
  if (app.binding.kind === 'centre.triangle-median') return 220;
  if (app.binding.kind === 'centre.parallelogram-diagonals') return 180;
  return null;
}
/** Factory with the same checked application/context contract as other mathematical fragments. */
export function renderFaceCentres(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  if (proof.snapshot !== snapshot.id) throw new Error('Face-centre fragment needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    const binding = app.binding;
    if (binding.kind !== 'centre.triangle-median' && binding.kind !== 'centre.parallelogram-diagonals') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Face-centre fragment application is outside its checked proof');
    const premises = math.premises(app);
    const names = createMathNames(context.naming, context.onUse),
      { plain, tex, line, plainLine } = names;
    if (binding.kind === 'centre.triangle-median') {
      if (premises[0]?.kind !== 'triangle-centroid' || premises[1]?.kind !== 'division')
        throw new Error('Median fragment needs its retained centroid and midpoint premises');
      const [a, b, c] = binding.triangle,
        m = binding.midpoint,
        g = binding.centre;
      return {
        title: context.title ?? tr('Центроид {{0}} на медиане {{1}}', [plain(g), plainLine(a, m)]),
        lines: [
          `${tex(m)}\\in ${line([b, c])}`,
          `${line([b, m])}=${line([m, c])}`,
          `${tex(g)}\\in ${line([a, m])}`,
          `${line([a, g])}:${line([g, m])}=2:1`,
          `${line([a, g])}=\\dfrac23\\cdot ${line([a, m])}`,
        ],
        notes: [
          tr(
            'Дана точка пересечения медиан треугольника. Отрезок из вершины к доказанной середине противоположной стороны — медиана. Центроид делит её в отношении 2:1, считая от вершины.',
          ),
        ],
        segments: [
          [a, b],
          [b, c],
          [c, a],
          [a, m],
          [a, g],
          [g, m],
        ],
        planes: [],
        uses: names.uses(),
      };
    }
    if (premises[0]?.kind !== 'parallelogram-centre') throw new Error('Diagonal fragment needs its retained centre premise');
    const [a, b, c, d] = binding.cycle,
      o = binding.centre;
    return {
      title: context.title ?? tr('Диагонали через центр {{0}}', [plain(o)]),
      lines: [
        `${tex(o)}\\in ${line([a, c])}`,
        `${line([a, o])}=${line([o, c])}`,
        `${tex(o)}\\in ${line([b, d])}`,
        `${line([b, o])}=${line([o, d])}`,
      ],
      notes: [
        tr(
          'Дан центр параллелограмма. Его диагонали пересекаются в этой точке и делятся ею пополам; оба равенства относятся к одному центру.',
        ),
      ],
      segments: [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
        [a, c],
        [b, d],
        [a, o],
        [o, c],
        [b, o],
        [o, d],
      ],
      planes: [],
      uses: names.uses(),
    };
  };
}
