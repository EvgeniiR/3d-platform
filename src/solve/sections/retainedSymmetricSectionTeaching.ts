import { figureCapabilities } from '../rules/figureCapabilities';
/** Closed classroom stages for the retained regular-tetrahedron and octahedron cuts. */
import { radAbs, radEq } from '../../math/rad';
import { planeId } from '../claim/identity';
import type { Triple, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { directedScaleValue } from '../rules/sectionRatios';
import { checkedTraceTeaching, sameLine, type AppOf, type TraceTeaching } from './retainedTraceTeachingCore';
import type { SectionTeachingModel } from './teachingModel';

function rectangleRows(b: TraceTeaching, area: AppOf<'section.area-rectangle'>, goal: AppOf<'section.area-goal'>) {
  const c = area.binding.cycle,
    a: [string, string] = [c[0], c[1]],
    d: [string, string] = [c[1], c[2]];
  return [
    b.row(area, (n) => `S=${n.line(a)}\\cdot ${n.line(d)}`),
    b.row(area, () => `S=${b.root(b.inputLength(area, a))}\\cdot ${b.root(b.inputLength(area, d))}`),
    b.row(goal, () => `S=${b.root(b.claim(goal, 'section-area-sq').value)}`),
  ];
}
function tetrahedron(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (
    cap?.family !== 'midpoint-section' ||
    cap.orbit !== 'tetrahedron-midpoint-square' ||
    figureCapabilities(snapshot.figure)?.kind !== 'regular-tetrahedron'
  )
    return null;
  const b = checkedTraceTeaching(snapshot, proof, ['section.area-rectangle']),
    { A, B, C, D, M, N, K } = cap.roles;
  const L = snapshot.section!.goalCorners[0]?.point;
  if (!L || snapshot.section!.goalCorners.length !== 1) return null;
  const lm = b.one('construction.midpoint', (a) => a.binding.point === L);
  if (!sameLine([lm.binding.a, lm.binding.b], [B, D])) return null;
  const midlines = proof.applications.filter((a): a is AppOf<'section.thales-converse'> => a.binding.kind === 'section.thales-converse');
  if (midlines.length !== 4) return null;
  const nativeSides: readonly (readonly [string, LineRef, LineRef])[] = [
    [A, [B, C], [M, N]],
    [C, [A, D], [N, K]],
    [D, [C, B], [K, L]],
    [B, [A, D], [M, L]],
  ];
  const retained = nativeSides.map(([apex, first, second]) =>
    b.one(
      'section.thales-converse',
      (a) => a.binding.apex === apex && sameLine(a.binding.first, first) && sameLine(a.binding.second, second),
    ),
  );
  const boundary = b.one('section.boundary'),
    para = b.one('section.parallelogram');
  const goal = b.one('section.area-goal'),
    area = b.one('section.area-rectangle'),
    rectangle = b.one('section.shape', (a) => a.binding.property === 'rectangle');
  b.stage(
    'tetrahedron-midpoint-boundary',
    'Средние линии и контур сечения',
    'Строим середину оставшегося ребра. В каждой из четырёх граней отрезок между серединами сторон параллелен третьей стороне. Четвёртая вершина лежит в секущей плоскости по параллельности. Четыре полных отрезка на гранях замыкают всё сечение; противоположные стороны параллельны.',
    320,
    [boundary, para],
    [
      b.intro(lm),
      ...retained.map((a) => b.row(a, (n) => `${n.line(a.binding.second)}\\parallel ${n.line(a.binding.first)}`)),
      b.row(para, (n) => `${n.line([M, N])}\\parallel ${n.line([K, L])},\\quad ${n.line([N, K])}\\parallel ${n.line([M, L])}`),
      b.row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
    ],
  );
  const medians = proof.applications.filter((a): a is AppOf<'metric.isosceles-altitude'> => a.binding.kind === 'metric.isosceles-altitude');
  if (medians.length !== 2) return null;
  const E = medians[0].binding.midpoint,
    e = b.one('construction.midpoint', (a) => a.binding.point === E);
  if (
    !sameLine([e.binding.a, e.binding.b], [B, C]) ||
    !medians.every((a) => a.binding.midpoint === E && sameLine([a.binding.a, a.binding.b], [B, C])) ||
    !medians.some((a) => a.binding.vertex === A) ||
    !medians.some((a) => a.binding.vertex === D)
  )
    return null;
  const normal = b.one('perpendicular.two-directions'),
    opposite = b.one('perpendicular.plane-direction'),
    transfer = b.one('parallel.perpendicular-transfer', (a) => sameLine(a.binding.second, [N, K]));
  if (!sameLine(normal.binding.line, [B, C]) || !sameLine(opposite.binding.line, [A, D]) || opposite.binding.plane !== normal.binding.plane)
    return null;
  b.stage(
    'tetrahedron-opposite-edges',
    'Перпендикулярность противоположных рёбер',
    'Строим середину ребра. Две грани равносторонние, поэтому их медианы перпендикулярны этому ребру. Ребро перпендикулярно двум пересекающимся прямым, значит и их плоскости, и противоположному ребру в ней. Параллельные средние линии сохраняют прямой угол.',
    310,
    [transfer],
    [
      b.intro(e),
      ...medians.map((a) =>
        b.row(
          a,
          (n) =>
            `${n.line([a.binding.vertex, B])}=${n.line([a.binding.vertex, C])},\\quad ${n.line([a.binding.vertex, E])}\\perp ${n.line([B, C])}`,
        ),
      ),
      b.row(normal, (n) => `${n.line([B, C])}\\perp ${n.plane(normal.binding.plane)}`),
      b.row(opposite, (n) => `${n.line([B, C])}\\perp ${n.line([A, D])}`),
      b.row(transfer, (n) => `${n.line([M, N])}\\perp ${n.line([N, K])}`),
    ],
  );
  const scales = proof.applications.filter((a): a is AppOf<'section.scale-length'> => a.binding.kind === 'section.scale-length');
  if (scales.length !== 2) return null;
  const values = scales.map((a) => b.length(a, a.binding.first));
  if (!radEq(values[0], values[1])) return null;
  b.stage(
    'tetrahedron-midpoint-area',
    'Площадь квадратного сечения',
    'Длины средних линий равны половинам заданных рёбер. У параллелограмма есть прямой угол и равные соседние стороны, поэтому это квадрат. Его площадь равна произведению двух соседних сторон.',
    240,
    [goal],
    [
      ...scales.map((a) => {
        const c = b.input(a, 'directed-scale'),
          t = directedScaleValue(c, a.binding.first, a.binding.second);
        if (!t) throw Error('Missing actual midpoint scale');
        return b.row(
          a,
          (n) =>
            `${n.line(a.binding.first)}=${b.literal(radAbs(t))}\\cdot ${n.line(a.binding.second)}=${b.literal(radAbs(t))}\\cdot ${b.root(b.inputLength(a, a.binding.second))}=${b.root(b.length(a, a.binding.first))}`,
        );
      }),
      b.row(rectangle, (n) => `\\angle ${n.tex(M)}${n.tex(N)}${n.tex(K)}=90^{\\circ}`),
      ...rectangleRows(b, area, goal),
    ],
  );
  return b.finish(4);
}
function octahedron(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (
    cap?.family !== 'native-section' ||
    cap.orbit !== 'octahedron-central-square' ||
    figureCapabilities(snapshot.figure)?.kind !== 'regular-octahedron'
  )
    return null;
  const b = checkedTraceTeaching(snapshot, proof, ['definition.octahedron', 'section.area-rectangle']);
  const definition = b.one('definition.octahedron'),
    boundary = b.one('section.boundary'),
    area = b.one('section.area-rectangle'),
    goal = b.one('section.area-goal');
  const cycle = boundary.binding.cycle;
  const square = b.input(area, 'square');
  if (cycle.length !== 4 || !cycle.every((p) => square.cycle.includes(p)) || proof.applications.some((a) => a.introduces.length))
    return null;
  const sides = cycle.map((p, i) => [p, cycle[(i + 1) % 4]] as LineRef);
  b.stage(
    'octahedron-central-boundary',
    'Центральный квадрат и контур сечения',
    'Две пары противоположных вершин правильного октаэдра образуют квадрат. Его четыре стороны являются полными отрезками пересечения плоскости с гранями. Эти отрезки замыкают контур, поэтому по выпуклости это всё сечение.',
    260,
    [boundary],
    [
      b.row(definition, (n) => `${sides.map(n.line).join('=')}`),
      b.row(definition, (n) => `${n.line(sides[0])}\\perp ${n.line(sides[1])}`),
      ...sides.map((side, i) => b.row(boundary, (n) => `${n.line(side)}\\subset ${n.plane(planeId(boundary.binding.faces[i] as Triple))}`)),
      b.row(boundary, (n) => `\\Sigma=${cycle.map(n.tex).join('')}`),
    ],
  );
  b.stage(
    'octahedron-central-area',
    'Площадь центрального квадрата',
    'Стороны центрального квадрата являются заданными рёбрами октаэдра. Площадь квадрата равна произведению двух соседних сторон.',
    180,
    [goal],
    rectangleRows(b, area, goal),
  );
  return b.finish(3);
}
export function retainedSymmetricSectionTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (!SECTION_AUTHORITY.validate(snapshot) || snapshot.id !== proof.snapshot || snapshot.section?.kind !== 'section') return null;
  try {
    return tetrahedron(snapshot, proof) ?? octahedron(snapshot, proof);
  } catch {
    return null;
  }
}
