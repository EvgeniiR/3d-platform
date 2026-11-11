import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames } from './math';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

/** The second perpendicular stands at another point of the edge, so its ray is carried to the first foot. */
function carriesPerpendicular(binding: { firstFoot: string; secondFoot: string; second: string; translated: string }): boolean {
  return !(binding.firstFoot === binding.secondFoot && binding.translated === binding.second);
}

export function linearAngleProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  switch (app.binding.kind) {
    case 'angle.linear-dihedral':
      return carriesPerpendicular(app.binding) ? 4 : 3;
    case 'angle.planes':
      return 2;
    default:
      return null;
  }
}

/** Signed rays are drawn as proved; a folded plane angle never fabricates an opposite ray. */
export function createLinearAngleTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (linearAngleProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw new Error('Linear-angle fragment is outside its checked proof');
    const names = createMathNames(context.naming, context.onUse),
      { tex, line, plain, plainLine } = names;
    const b = app.binding,
      premises = math.premises(app);
    if (b.kind === 'angle.linear-dihedral') {
      const ray = premises.at(-1);
      if (ray?.kind !== 'angle' || ray.target.kind !== 'rays') throw new Error('Missing checked linear-angle rays');
      const at = ray.target.at,
        first = ray.target.first,
        second = ray.target.second;
      const carried = carriesPerpendicular(b);
      const lines = [
        `${line([b.firstFoot, b.first])}\\perp ${line(b.edge)}`,
        `${line([b.secondFoot, b.second])}\\perp ${line(b.edge)}`,
        ...(carried ? [`\\overrightarrow{${line([b.firstFoot, b.translated])}}=\\overrightarrow{${line([b.secondFoot, b.second])}}`] : []),
        `\\theta=\\angle ${tex(first)}${tex(at)}${tex(second)}`,
      ];
      return {
        title: tr('Линейный угол двугранного угла'),
        lines,
        notes: [
          carried
            ? tr(
                'Перпендикуляр {{0}} перенесён в точку {{1}}: луч {{2}} сонаправлен с ним. Перпендикуляры к ребру направлены в заданные полуплоскости, поэтому угол между ними — линейный угол двугранного угла, а не смежный с ним.',
                [plainLine(b.secondFoot, b.second), plain(b.firstFoot), plainLine(b.firstFoot, b.translated)],
              )
            : tr(
                'Перпендикуляры к ребру направлены в заданные полуплоскости, поэтому угол между ними — линейный угол двугранного угла, а не смежный с ним.',
              ),
        ],
        segments: [b.edge, [b.firstFoot, b.first], [b.secondFoot, b.second], [at, second]],
        planes: [],
        uses: names.uses(),
        angles: [{ at, first, second }],
      };
    }
    if (b.kind === 'angle.planes') {
      const measured = premises.at(-1);
      if (measured?.kind !== 'angle' || measured.target.kind !== 'dihedral') throw new Error('Missing checked signed dihedral');
      const first = names.plainPlane(b.first),
        second = names.plainPlane(b.second);
      return {
        title: tr('Угол между плоскостями'),
        lines: [`\\cos\\varphi=|\\cos\\theta|`, measured.value.cosSign < 0 ? '\\varphi=180^\\circ-\\theta' : '\\varphi=\\theta'],
        notes: [tr('Угол между плоскостями ({{0}}) и ({{1}}) — не больший из двух смежных линейных углов.', [first, second])],
        // The two original planes are the result cues. An acute arc needs a proved opposite ray.
        segments: [],
        planes: [b.first, b.second],
        uses: names.uses(),
      };
    }
    return null;
  };
}
