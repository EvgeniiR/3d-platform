/** Geometry-only fragments for source rectangles and the common octahedral diagonal centre. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function nativeSolidPropertiesProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  if (app.rule !== app.binding.kind) return null;
  if (app.rule === 'definition.native-rectangle') return 1;
  if (app.rule === 'octahedron.central-axes') return 7;
  return null;
}

export function nativeSolidPropertiesNoteProfile(app: Application): number | null {
  if (app.rule !== app.binding.kind) return null;
  if (app.rule === 'definition.native-rectangle') return 63;
  if (app.rule === 'octahedron.central-axes') return 233;
  return null;
}

export function createNativeSolidPropertiesTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: MathRuntime,
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (nativeSolidPropertiesProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw Error('Native solid property fragment is outside its checked proof');
    const binding = app.binding,
      g = createSectionGeometry(context),
      inputs = math.premises(app);
    if (binding.kind === 'definition.native-rectangle') {
      if (inputs.length) throw Error('Unexpected native rectangle premise');
      g.contour(binding.cycle);
      const [a, b, c] = binding.cycle;
      g.add(`\\angle ${g.names.tex(a)}${g.names.tex(b)}${g.names.tex(c)}=90^\\circ`);
      if (snapshot.figure?.kind === 'box') g.notes.push(tr('Грани прямоугольного параллелепипеда являются прямоугольниками.'));
      else if (snapshot.figure?.kind === 'regular-prism') g.notes.push(tr('Боковые грани прямой призмы являются прямоугольниками.'));
      else throw Error('Missing checked native rectangle source');
      return g.finish(context.title || tr('Прямоугольная грань'));
    }
    if (binding.kind !== 'octahedron.central-axes') return null;
    if (
      inputs.length !== 8 ||
      inputs.slice(0, 3).some((claim) => claim.kind !== 'square') ||
      inputs[3].kind !== 'division' ||
      inputs.slice(4).some((claim) => claim.kind !== 'in-plane')
    )
      throw Error('Missing checked central-square premises');
    const [a, b, c, d] = binding.equator,
      [s, t] = binding.poles,
      o = binding.centre;
    for (const square of inputs.slice(0, 3)) if (square.kind === 'square') g.contour(square.cycle);
    for (const [first, second] of [
      [a, c],
      [b, d],
      [s, t],
    ])
      g.add(`${g.segment([first, o])}=${g.segment([o, second])}`);
    g.add(`${g.segment([s, t])}\\perp ${g.segment([a, c])}`);
    g.add(`${g.segment([s, t])}\\perp ${g.segment([b, d])}`);
    g.add(`${g.segment([s, o])}\\perp (${g.plane(binding.plane)})`);
    g.add(`${g.segment([t, o])}\\perp (${g.plane(binding.plane)})`);
    g.notes.push(
      tr(
        'Диагонали трёх квадратов делятся пополам: их общий центр лежит на обеих диагоналях каждого квадрата. Ось через полюсы перпендикулярна двум пересекающимся диагоналям экватора, поэтому перпендикулярна его плоскости.',
      ),
    );
    return g.finish(context.title || tr('Общий центр и ось октаэдра'));
  };
}
