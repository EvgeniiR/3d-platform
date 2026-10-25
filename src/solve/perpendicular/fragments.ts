/** Complete qualitative fragments over the consumed outputs of a checked proof. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createAngleMetricTemplate } from '../templates/angleMetric';
import { createSectionMetricDirectionTemplate } from '../templates/sectionMetricDirections';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { consumedSlots, createMathTemplate } from '../templates/math';
import type { AngleFragmentRenderer } from '../templates/angleTypes';
import { createRegularDiameterTemplate } from '../templates/regularDiameter';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createSectionGeometry, createSectionIncidenceTemplate } from '../templates/sectionIncidence';

export function perpendicularFragmentProfile(app: Application, proof: ReplayedProof): { rows: number; notes: number } {
  const needed = consumedSlots(proof),
    outputs = app.outputs.filter((_, i) => needed.get(app.id)?.has(i));
  const pyramid = proof.applications.some((entry) => entry.rule === 'regular.centre');
  if (pyramid) {
    switch (app.rule) {
      case 'source.admit':
        return { rows: outputs.filter((c) => c.kind === 'division').length, notes: outputs.some((c) => c.kind === 'division') ? 140 : 0 };
      case 'definition.regular-base':
        return { rows: outputs.filter((c) => c.kind === 'in-plane').length, notes: 70 };
      case 'construction.midpoint':
        return { rows: 1, notes: 140 };
      case 'regular.centre':
        return { rows: 1, notes: 115 };
      case 'regular.diameter-incidence':
        return { rows: 0, notes: 200 };
      case 'square.diagonals':
        return { rows: outputs.length, notes: 65 };
      case 'pyramid.height-direction':
        return { rows: 1, notes: 90 };
      case 'incidence.definition':
      case 'incidence.affine':
      case 'incidence.line-in-plane':
      case 'incidence.point-on-contained-line':
        return { rows: 0, notes: 0 };
      case 'perpendicular.two-directions':
        return { rows: 5, notes: 110 };
    }
  }
  switch (app.rule) {
    case 'square.diagonal-directions':
      return { rows: 1, notes: 65 };
    case 'construction.midpoint':
      return { rows: 1, notes: 140 };
    case 'metric.isosceles-altitude':
      return { rows: 3, notes: 120 };
    case 'perpendicular.two-directions':
      return { rows: 5, notes: 110 };
    case 'source.admit':
      return { rows: outputs.length, notes: outputs.some((c) => c.kind === 'division') ? 140 : 0 };
    case 'definition.prism':
      return { rows: outputs.length, notes: 160 };
    case 'definition.regular-base':
      return { rows: outputs.length, notes: 70 };
    case 'incidence.affine':
      return { rows: outputs.length, notes: 0 };
    case 'parallel.on-line':
      return { rows: 0, notes: 100 };
    case 'perpendicular.parallel-normal':
      return { rows: 3, notes: 125 };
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
    case 'pyramid.stated-height':
      return { rows: outputs.length, notes: 20 };
    case 'regular.side-altitude':
      return { rows: outputs.length, notes: 140 };
    case 'regular.parallel-chords':
      return { rows: outputs.length, notes: 150 };
    case 'section.direction-contained':
      return { rows: outputs.length, notes: 60 };
    case 'section.parallel-membership':
      return { rows: outputs.length, notes: 100 };
    case 'definition.octahedron':
      return { rows: outputs.length, notes: 120 };
    default:
      throw new Error(`Unsupported perpendicular fragment: ${app.rule}`);
  }
}

export function createPerpendicularFragments(snapshot: ProofSnapshot, proof: ReplayedProof): AngleFragmentRenderer {
  const math = createMathTemplate(snapshot, proof),
    projection = createAngleProjectionTemplate(snapshot, proof, math),
    diameter = createRegularDiameterTemplate(snapshot, proof, math),
    metric = createAngleMetricTemplate(snapshot, proof, math),
    elementary = createElementaryMetricTemplate(snapshot, proof, math),
    direction = createSectionMetricDirectionTemplate(snapshot, proof, math),
    incidence = createSectionIncidenceTemplate(snapshot, proof, math);
  const pyramid = snapshot.figure?.kind === 'regular-pyramid';
  return (app, context) => {
    // The shared fragment validates archive identity, including otherwise textual incidence readings.
    const fragment =
      projection(app, context) ??
      diameter(app, context) ??
      metric(app, context) ??
      elementary(app, context) ??
      direction(app, context) ??
      incidence(app, context) ??
      math.renderApplication(app, context);
    if (!fragment) return null;
    const g = createSectionGeometry(context);
    if (
      !(pyramid && app.rule.startsWith('incidence.')) &&
      [
        'definition.box',
        'definition.prism',
        'source.admit',
        'incidence.definition',
        'incidence.affine',
        'incidence.line-in-plane',
        'perpendicular.plane-direction',
      ].includes(app.rule)
    ) {
      for (const claim of math.neededOutputs(app)) {
        if (claim.kind === 'orthogonal-directions') {
          if (!(app.rule === 'perpendicular.plane-direction' && fragment.lines.length))
            g.add(`${g.segment(claim.first)}\\perp ${g.segment(claim.second)}`);
        } else if (claim.kind === 'line-perp-plane') g.add(`${g.segment(claim.line)}\\perp (${g.plane(claim.plane)})`);
        else g.claim(claim);
      }
    }
    let notes = [...fragment.notes],
      title = fragment.title,
      fragmentLines = fragment.lines;
    if (
      app.binding.kind === 'perpendicular.parallel-normal' &&
      app.premises.some((ref) => proof.applications.find((parent) => parent.id === ref.app)?.rule === 'parallel.on-line')
    ) {
      const b = app.binding,
        normal = g.segment(b.normal),
        line = g.segment(b.line),
        plane = g.plane(b.plane);
      fragmentLines = [
        `${normal}\\perp (${plane})`,
        `${b.line.map((p) => g.names.tex(p)).join(',')}\\in ${normal}`,
        `${line}\\perp (${plane})`,
      ];
      notes = [tr('Две различные точки на перпендикуляре к плоскости задают тот же перпендикуляр.')];
    }
    if (pyramid && app.binding.kind === 'definition.regular-base') {
      const cycle = app.binding.cycle;
      notes = [tr('{{0}} — квадрат', [cycle.map((p) => g.names.plain(p)).join('')]) + '.'];
      cycle.forEach((p, i) => g.segment([p, cycle[(i + 1) % cycle.length]]));
      for (const claim of math.neededOutputs(app)) if (claim.kind === 'in-plane') g.claim(claim);
    }
    if (app.binding.kind === 'perpendicular.two-directions') {
      const b = app.binding;
      title = tr('Прямая {{0}} перпендикулярна плоскости {{1}}', [
        b.line.map((p) => g.names.plain(p)).join(''),
        g.names.plainPlane(b.plane),
      ]);
      g.add(`${g.segment(b.line)}\\perp ${g.segment(b.first)},\\quad ${g.segment(b.line)}\\perp ${g.segment(b.second)}`);
      g.add(`${g.names.tex(b.intersection)}\\in ${g.segment(b.first)}\\cap ${g.segment(b.second)}`);
      g.add(`${g.segment(b.first)}\\subset (${g.plane(b.plane)}),\\quad ${g.segment(b.second)}\\subset (${g.plane(b.plane)})`);
      notes = [tr('Прямая, перпендикулярная двум пересекающимся прямым плоскости, перпендикулярна этой плоскости.')];
    }
    if (pyramid && app.rule.startsWith('incidence.')) notes = [];
    if (pyramid && (app.rule === 'square.diagonals' || app.rule === 'perpendicular.plane-direction')) {
      const claim = math.neededOutputs(app).find((c) => c.kind === 'orthogonal-directions');
      if (claim?.kind === 'orthogonal-directions')
        title = tr('Прямые {{0}} и {{1}} перпендикулярны', [
          claim.first.map((p) => g.names.plain(p)).join(''),
          claim.second.map((p) => g.names.plain(p)).join(''),
        ]);
    }

    if (app.rule === 'definition.box' && math.neededOutputs(app).some((c) => c.kind === 'line-perp-plane')) {
      notes = [tr('Ребро прямоугольного параллелепипеда перпендикулярно грани, заданной двумя другими направлениями рёбер.')];
      if (math.neededOutputs(app).some((c) => c.kind === 'in-plane')) notes.push(tr('Вершины грани лежат в её плоскости.'));
    }
    if (!pyramid && app.rule === 'incidence.line-in-plane') notes.push(tr('Прямая через две точки плоскости лежит в этой плоскости.'));
    return {
      ...fragment,
      title: title || tr('Свойства заданной фигуры'),
      lines: app.rule === 'perpendicular.two-directions' ? [...g.lines, ...fragmentLines] : [...fragmentLines, ...g.lines],
      notes,
      segments: [...fragment.segments, ...g.segments],
      planes: [...fragment.planes, ...g.planes],
      uses: [...new Set([...fragment.uses, ...g.names.uses()])],
    };
  };
}
