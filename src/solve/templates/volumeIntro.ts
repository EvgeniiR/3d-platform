/**
 * The first step of every native proof by the method of volumes: the plan, said once before any
 * measurement. An independently measured tetrahedron gives the distance through a second base
 * or the opposite-edge volume theorem. Only points of the statement are
 * named, so the step stands first whatever the later construction introduces.
 */
import { tr } from '../../i18n/messages';
import { displayName, escapeName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { planeFromPoints } from '../../geometry/section';
import { planeWritingOrder } from '../claim/planes';
import type { LineRef, PointId, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { Cue, SolutionStep } from '../types';

export const VOLUME_IDEA_ID = 'volume-idea';

/** The tetrahedron of the volume reading and the wording of its purpose, or null when the proof has none. */
function volumeReading(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const reads = proof.applications.filter((app) => app.rule === 'distance.from-volume' || app.rule === 'distance.lines-volume');
  const app = reads.find((read) => read.id === proof.root.app) ?? reads[0];
  if (!app) return null;
  const given = (ids: readonly PointId[]) => ids.every((id) => snapshot.points[id]?.origin === 'given');
  const binding = app.binding;
  if (binding.kind === 'distance.lines-volume') {
    const tetra = [...binding.first, ...binding.second];
    return given(tetra) ? { kind: 'lines' as const, tetra, first: binding.first, second: binding.second } : null;
  }
  if (binding.kind !== 'distance.from-volume') return null;
  const plane = snapshot.planes[binding.plane];
  // A base through a constructed point is named by the plane's own defining points.
  const base = given(binding.base)
    ? [...planeWritingOrder(snapshot, binding.plane, binding.base)]
    : 'triple' in plane
      ? [...(plane.displayOrder ?? plane.triple)]
      : [];
  if (base.length !== 3 || !given([binding.point, ...base])) return null;
  const root = proof.applications.find((candidate) => candidate.id === proof.root.app)?.outputs[proof.root.output];
  return { kind: 'point' as const, tetra: [binding.point, ...base], point: binding.point, base, angle: root?.kind === 'angle' };
}

/** The "idea of the volume method" step of a proof, or null when the proof does not use that method. */
function volumeIdeaStep(snapshot: ProofSnapshot, proof: ReplayedProof, names: Readonly<Record<PointId, string>>): SolutionStep | null {
  const reading = volumeReading(snapshot, proof);
  if (!reading) return null;
  const tex = (ids: readonly PointId[]) => ids.map((id) => escapeName(names[id])).join('');
  const plain = (ids: readonly PointId[]) => ids.map((id) => displayName(names[id])).join('');
  const at = (id: PointId) => proof.points[id];
  const point = (id: PointId): Cue => ({ kind: 'point', at: at(id), label: displayName(names[id]), color: 'aux' });
  const segment = (a: PointId, b: PointId, color: 'a' | 'b' | 'aux'): Cue[] =>
    vEq(at(a), at(b)) ? [] : [{ kind: 'segment', from: at(a), to: at(b), label: plain([a, b]), color }];
  const cues: Cue[] = [];
  let lines: string[];
  let note: string;
  if (reading.kind === 'lines') {
    const [a, b] = reading.first as LineRef;
    const [c, d] = reading.second as LineRef;
    lines = [`V=V_{${tex(reading.tetra)}}`, '6V=a\\cdot b\\cdot d\\cdot\\sin\\varphi'];
    note = tr(
      'Найдём объём тетраэдра {{0}} независимо от искомого расстояния. Применим теорему об объёме через противоположные рёбра: a и b — длины {{1}} и {{2}}, φ — угол между их прямыми, d — искомое расстояние между ними.',
      [plain(reading.tetra), plain([a, b]), plain([c, d])],
    );
    cues.push(
      ...segment(a, b, 'a'),
      ...segment(c, d, 'b'),
      ...segment(a, c, 'aux'),
      ...segment(a, d, 'aux'),
      ...segment(b, c, 'aux'),
      ...segment(b, d, 'aux'),
    );
  } else {
    lines = [`V=V_{${tex(reading.tetra)}},\\qquad d=\\dfrac{3V}{S_{${tex(reading.base)}}}`];
    const polygon = planeFromPoints(at(reading.base[0]), at(reading.base[1]), at(reading.base[2]));
    if (polygon) cues.push({ kind: 'plane', plane: polygon, outline: reading.base.map(at), label: plain(reading.base), color: 'a' });
    for (const vertex of reading.base) cues.push(...segment(reading.point, vertex, 'b'));
    note = reading.angle
      ? tr(
          'Сначала найдём объём тетраэдра {{0}}, используя другое основание и известную высоту. Затем возьмём основание {{1}} в заданной плоскости: высота к нему — расстояние d от точки {{2}} до этой плоскости.',
          [plain(reading.tetra), plain(reading.base), plain([reading.point])],
        )
      : tr(
          'Сначала найдём объём тетраэдра {{0}}, используя другое основание и известную высоту. Затем возьмём основание {{1}} в заданной плоскости: высота к нему равна искомому расстоянию.',
          [plain(reading.tetra), plain(reading.base)],
        );
  }
  cues.push(...reading.tetra.map(point));
  return { id: VOLUME_IDEA_ID, title: tr('Идея метода объёмов'), lines, note, cues, dependsOn: [] };
}

/** The steps of a rendered proof, led by the idea of the volume method where the proof uses it. */
export function withVolumeIdea(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rendered: { readonly steps: readonly SolutionStep[]; readonly names: Readonly<Record<PointId, string>> },
): SolutionStep[] {
  const idea = volumeIdeaStep(snapshot, proof, rendered.names);
  return idea ? [idea, ...rendered.steps] : [...rendered.steps];
}
