/** Structural and coverage paragraphs for a derived face-centre body. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames } from './math';
import type { MathRuntime } from './angleTypes';
import type { AngleFragmentRenderer } from './angleTypes';
export const FACE_CENTRE_NOTES = {
  'structure.box-centre-frame':
    'Середины диагоналей граней задают среднее сечение: его диагонали равны параллельным рёбрам основания и имеют общую середину. Отрезок между центрами оснований перпендикулярен этому сечению.',
  'volume.bipyramid-partition':
    'Общая точка диагоналей лежит внутри выпуклого основания и между вершинами. Выпуклая оболочка шести центров состоит из двух пирамид с этим основанием; у них нет общих внутренних точек.',
  'volume.bipyramid-sum': 'Складываем объёмы двух пирамид, которые полностью заполняют заданное тело и имеют только общее основание.',
} as const;
export function faceCentreProfile(app: Application) {
  switch (app.rule) {
    case 'structure.box-centre-frame':
      return 5;
    case 'volume.bipyramid-partition':
      return 2;
    case 'volume.bipyramid-sum':
      return 3;
    default:
      return null;
  }
}
export function createFaceCentreTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'structure.box-centre-frame' && b.kind !== 'volume.bipyramid-partition' && b.kind !== 'volume.bipyramid-sum')
      return null;
    if (proof.snapshot !== snapshot.id || !proof.applications.includes(app)) throw Error('Unchecked face-centre paragraph');
    const n = createMathNames(context.naming, context.onUse),
      { equator: q, poles: p, centre: o, plane } = b;
    const solid = [...q, ...p].map(n.tex).join('');
    const v = (pole: string) => `V_{${[pole, ...q].map(n.tex).join('')}}`;
    const lines: string[] = [];
    if (b.kind === 'structure.box-centre-frame') {
      const f = snapshot.figure;
      if (f?.kind !== 'box') throw Error('Missing box authority');
      lines.push(
        `${n.line([q[0], q[2]])}=${n.line([f.bottom[0], f.bottom[3]])},\\quad ${n.line([q[1], q[3]])}=${n.line([f.bottom[1], f.bottom[0]])}`,
        `${n.line([q[0], o])}=${n.line([o, q[2]])},\\quad ${n.line([q[1], o])}=${n.line([o, q[3]])}`,
        `${n.line([q[0], q[2]])}\\perp ${n.line([q[1], q[3]])}`,
        `${n.tex(o)}\\in (${n.plane(plane)})`,
        `${n.line(p)}=${n.line([f.bottom[0], f.top[0]])},\\quad ${p.map((pole) => `${n.line([pole, o])}\\perp (${n.plane(plane)})`).join(',\\quad ')}`,
      );
    } else if (b.kind === 'volume.bipyramid-partition') {
      lines.push(
        `${n.tex(o)}\\in ${n.line([q[0], q[2]])}\\cap ${n.line([q[1], q[3]])}\\cap ${n.line(p)}`,
        `V_{${solid}}=${v(p[0])}+${v(p[1])}`,
      );
    } else {
      const values = math.premises(app).filter((c) => c.kind === 'polyhedron-volume-sq'),
        out = app.outputs[0];
      if (values.length !== 2 || out.kind !== 'polyhedron-volume-sq') throw Error('Missing checked pyramid volumes');
      lines.push(
        `V_{${solid}}=${v(p[0])}+${v(p[1])}`,
        `V_{${solid}}=${values.map((c) => rootValue(c.value).tex).join('+')}`,
        `V_{${solid}}=${rootValue(out.value).tex}`,
      );
    }
    const segments = q.map((a, i) => [a, q[(i + 1) % 4]] as const);
    segments.push([q[0], q[2]], [q[1], q[3]], [p[0], o], [p[1], o]);
    if (b.kind !== 'structure.box-centre-frame') for (const pole of p) for (const vertex of q) segments.push([pole, vertex]);
    return {
      title: tr(
        b.kind === 'structure.box-centre-frame'
          ? 'Среднее сечение через центры граней'
          : b.kind === 'volume.bipyramid-partition'
            ? 'Разбиение на две пирамиды'
            : 'Объём заданного тела',
      ),
      lines,
      notes: [tr(FACE_CENTRE_NOTES[b.kind])],
      segments,
      planes: [plane],
      uses: n.uses(),
    };
  };
}
