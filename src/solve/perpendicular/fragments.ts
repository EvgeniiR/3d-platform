/** Complete qualitative fragments over the consumed outputs of a checked proof. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { consumedSlots, createMathTemplate } from '../templates/math';
import type { AngleFragmentRenderer } from '../templates/angleTypes';
import { createSectionGeometry } from '../templates/sectionIncidence';

export function perpendicularFragmentProfile(app: Application, proof: ReplayedProof): { rows: number; notes: number } {
  const needed = consumedSlots(proof),
    outputs = app.outputs.filter((_, i) => needed.get(app.id)?.has(i));
  switch (app.rule) {
    case 'definition.box':
      return {
        rows: outputs.length,
        notes: outputs.some((c) => c.kind === 'line-perp-plane') ? 110 + (outputs.some((c) => c.kind === 'in-plane') ? 45 : 0) : 120,
      };
    case 'incidence.definition':
      return { rows: outputs.length, notes: 0 };
    case 'incidence.line-in-plane':
      return { rows: outputs.length, notes: 60 };
    case 'perpendicular.plane-direction':
      return { rows: 1, notes: 80 };
    case 'parallel.perpendicular-transfer':
      return { rows: 2, notes: 125 };
    case 'perpendicular.planes':
      return { rows: 2, notes: 105 };
    default:
      throw new Error(`Unsupported perpendicular fragment: ${app.rule}`);
  }
}

export function createPerpendicularFragments(snapshot: ProofSnapshot, proof: ReplayedProof): AngleFragmentRenderer {
  const math = createMathTemplate(snapshot, proof),
    projection = createAngleProjectionTemplate(snapshot, proof, math);
  return (app, context) => {
    // The shared fragment validates archive identity, including otherwise textual incidence readings.
    const fragment = projection(app, context) ?? math.renderApplication(app, context);
    if (!fragment) return null;
    const g = createSectionGeometry(context);
    if (['definition.box', 'incidence.definition', 'incidence.line-in-plane', 'perpendicular.plane-direction'].includes(app.rule)) {
      for (const claim of math.neededOutputs(app)) {
        if (claim.kind === 'orthogonal-directions') g.add(`${g.segment(claim.first)}\\perp ${g.segment(claim.second)}`);
        else if (claim.kind === 'line-perp-plane') g.add(`${g.segment(claim.line)}\\perp (${g.plane(claim.plane)})`);
        else g.claim(claim);
      }
    }
    let notes = [...fragment.notes];
    if (app.rule === 'definition.box' && math.neededOutputs(app).some((c) => c.kind === 'line-perp-plane')) {
      notes = [tr('Ребро прямоугольного параллелепипеда перпендикулярно грани, заданной двумя другими направлениями рёбер.')];
      if (math.neededOutputs(app).some((c) => c.kind === 'in-plane')) notes.push(tr('Вершины грани лежат в её плоскости.'));
    }
    if (app.rule === 'incidence.line-in-plane') notes.push(tr('Прямая через две точки плоскости лежит в этой плоскости.'));
    return {
      ...fragment,
      title: fragment.title || tr('Свойства заданной фигуры'),
      lines: [...fragment.lines, ...g.lines],
      notes,
      segments: [...fragment.segments, ...g.segments],
      planes: [...fragment.planes, ...g.planes],
      uses: [...new Set([...fragment.uses, ...g.names.uses()])],
    };
  };
}
