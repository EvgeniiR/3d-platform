import { traceConstructionWitnesses } from '../templates/focusedWitnesses';
import { completeTeachingWitnesses, witnessCues } from '../templates/witnesses';
/** Emits one checked semantic stage, visiting every retained application in dependency order. */
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { canonicalLine, stableKey } from '../claim/identity';
import { claimPoints } from '../claim/truth';
import type { BlockTemplate, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { consumedSlots, createMathNames } from '../templates/math';
import type { SectionTeachingModel } from './teachingModel';

export function createTeachingTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, model: SectionTeachingModel): BlockTemplate {
  const archive = new Map(proof.applications.map((a) => [a.id, a]));
  const consumed = consumedSlots(proof);
  return (block, naming) => {
    const ids = new Set(block.applications.map((a) => a.id));
    const stage = model.stages.find((s) => s.applications.length === ids.size && s.applications.every((id) => ids.has(id)));
    if (!stage) throw Error('Section teaching block does not match a complete checked stage');
    const rows = new Map<number, { text: string; uses: ReadonlySet<string> }>(),
      uses = new Set<string>(),
      segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    const polygons: string[][] = [];
    for (const app of block.applications) {
      if (archive.get(app.id) !== app) throw Error('Foreign teaching application');
      const context = block.grouped ? naming.forApplication(app.id) : naming;
      let displayedUses: Set<string> | null = null;
      const names = createMathNames(context, (id) => {
        uses.add(id);
        displayedUses?.add(id);
      });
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
        if (claim.kind === 'section-boundary' || claim.kind === 'section-area-sq' || claim.kind === 'section-kind')
          polygons.push([...claim.cycle]);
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
        if (row.app !== app.id) return;
        displayedUses = new Set<string>();
        const text = row.emit({ ...names, line, plane });
        rows.set(i, { text, uses: displayedUses });
        displayedUses = null;
      });
    }
    if (rows.size !== stage.rows.length) throw Error('Teaching stage omits a displayed result');
    // Application visitation certifies proof ancestry; the teacher reads the declared
    // row order. Check that order independently using semantic uses from each emitter.
    const introductions = new Map(block.applications.flatMap((app) => app.introduces.map((point) => [point, app.id] as const)));
    const introducedAt = new Map<string, number>();
    for (const [point, owner] of introductions) {
      const row = stage.rows.findIndex((row, i) => row.app === owner && rows.get(i)!.uses.has(point));
      if (row < 0) throw Error('Teaching stage omits a displayed construction');
      introducedAt.set(point, row);
    }
    // A row with no formula is a result the stage's note states in words (the name of a figure): it is accounted for, never printed.
    const lines = stage.rows
      .map((_, i) => {
        const row = rows.get(i)!;
        for (const point of row.uses)
          if (introductions.has(point) && introducedAt.get(point)! > i)
            throw Error('Teaching row uses a point before its displayed construction');
        return row.text;
      })
      .filter((text) => text !== '');
    const physical = lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
    if (physical > 9) throw Error('Section teaching stage exceeds nine physical rows');
    const note = tr(stage.note);
    if (note.length > stage.noteBound || note.length > 340) throw Error('Section teaching note exceeds its bilingual envelope');
    const focused = completeTeachingWitnesses(
      block.applications,
      stage.witnesses ??
        traceConstructionWitnesses(block.applications) ?? {
          points: [...uses],
          segments: [...segments.values()].map((line) => ({ line, color: 'a' as const })),
          polygons: polygons.map((cycle) => ({ cycle, color: 'a' as const, filled: true })),
          planes: [...planes].map((plane) => ({ plane, color: 'aux' as const })),
        },
    );
    return {
      title: tr(
        stage.title,
        stage.titlePoints?.map((id) => {
          uses.add(id);
          return displayName(naming.point(id).name);
        }) ?? [],
      ),
      lines,
      note,
      cues: witnessCues(
        snapshot,
        {
          ...naming,
          point(id) {
            uses.add(id);
            return naming.point(id);
          },
        },
        focused,
      ),
      uses: [...uses],
    };
  };
}
