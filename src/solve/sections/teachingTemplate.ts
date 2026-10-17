/** Emits one checked semantic stage, visiting every retained application in dependency order. */
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import { claimPoints } from '../claim/truth';
import type { BlockTemplate, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { Cue } from '../types';
import { consumedSlots, createMathNames } from '../templates/math';
import type { SectionTeachingModel } from './teachingModel';

export function createTeachingTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, model: SectionTeachingModel): BlockTemplate {
  const archive = new Map(proof.applications.map((a) => [a.id, a]));
  const consumed = consumedSlots(proof);
  return (block, naming) => {
    const ids = new Set(block.applications.map((a) => a.id));
    const stage = model.stages.find((s) => s.applications.length === ids.size && s.applications.every((id) => ids.has(id)));
    if (!stage) throw Error('Section teaching block does not match a complete checked stage');
    const rows = new Map<number, string>(),
      uses = new Set<string>(),
      segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    const polygons: string[][] = [];
    for (const app of block.applications) {
      if (archive.get(app.id) !== app) throw Error('Foreign teaching application');
      const context = block.grouped ? naming.forApplication(app.id) : naming;
      const names = createMathNames(context, (id) => uses.add(id));
      const line = (ids: LineRef) => {
        segments.set(stableKey(canonicalLine(ids)), ids);
        return names.line(ids);
      };
      const plane = (id: string) => {
        planes.add(id);
        return names.plane(id);
      };
      // Even zero-row incidence/guard applications have an ordered visit and keep their semantic objects.
      for (const [i, claim] of app.outputs.entries()) {
        if (!consumed.get(app.id)?.has(i)) continue;
        claimPoints(snapshot, claim).forEach(names.plain);
        if (claim.kind === 'section-boundary' || claim.kind === 'section-area-sq') polygons.push([...claim.cycle]);
        if (
          claim.kind === 'in-plane' ||
          claim.kind === 'not-in-plane' ||
          claim.kind === 'line-in-plane' ||
          claim.kind === 'line-perp-plane'
        )
          plane(claim.plane);
      }
      app.introduces.forEach(names.plain);
      stage.rows.forEach((row, i) => {
        if (row.app === app.id) rows.set(i, row.emit({ ...names, line, plane }));
      });
    }
    if (rows.size !== stage.rows.length) throw Error('Teaching stage omits a displayed result');
    const lines = stage.rows.map((_, i) => rows.get(i)!);
    const physical = lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
    if (physical > 9) throw Error('Section teaching stage exceeds nine physical rows');
    const note = tr(stage.note);
    if (note.length > stage.noteBound || note.length > 340) throw Error('Section teaching note exceeds its bilingual envelope');
    const cues: Cue[] = [];
    for (const id of planes) cues.push(semanticPlaneCue(snapshot, naming, id));
    for (const pair of segments.values()) {
      const a = naming.point(pair[0]),
        b = naming.point(pair[1]);
      if (!vEq(a.position, b.position))
        cues.push({ kind: 'segment', from: a.position, to: b.position, label: displayName(a.name) + displayName(b.name), color: 'a' });
    }
    for (const cycle of polygons)
      cues.push({ kind: 'polygon', points: cycle.map((id) => naming.point(id).position), color: 'a', filled: true });
    for (const id of uses) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    return { title: tr(stage.title), lines, note, cues, uses: [...uses] };
  };
}
