import { generalDefinitionsProfile, generalDefinitionsNoteProfile } from '../templates/generalDefinitions';
import { foldGuardGroups } from '../templates/premiseFolds';
import { techniquePartition } from '../planning/techniques/presentation';
/** Group checked direction evidence separately from the strict exclusion criterion. */
import { concurrencyPresentation } from './concurrencyPresentation';
import { factKey } from '../claim/identity';
import type { Application, Claim, ProofSnapshot, RenderPolicy, ReplayedProof } from '../claim/types';
import { sectionNoteEnvelope } from '../sections/renderPolicy';
import { consumedSlots, formulaProfile } from '../templates/math';
import { positionNoteProfile, positionProfile } from '../templates/positions';
import { sectionIncidenceProfile } from '../templates/sectionIncidence';
import { sectionShapesProfile } from '../templates/sectionShapes';
import { concurrencyNoteProfile, concurrencyProfile } from '../templates/concurrency';
import { sectionRatiosNoteProfile, sectionRatiosProfile } from '../templates/sectionRatios';
import { parallelPropertiesNoteProfile, parallelPropertiesProfile } from '../templates/parallelProperties';
import { divisionParallelNoteBound, divisionParallelProof, divisionParallelStage } from './divisionParallelPresentation';

export function diagonalPositionProof(proof: ReplayedProof): boolean {
  return (
    proof.applications.find((app) => app.id === proof.root.app)?.rule === 'position.intersection' &&
    proof.applications.some((app) => app.rule === 'section.diagonal-midpoints')
  );
}
export function positionVisible(app: Application, proof?: ReplayedProof): boolean {
  // The Thales fragment prints both exact authored division premises beside their consuming theorem.
  if (proof && divisionParallelProof(proof) && app.rule === 'source.admit') return false;
  // The diagonal theorem already states unique intersection; its checked incidence readings stay in the DAG.
  if (
    proof &&
    diagonalPositionProof(proof) &&
    ['section.noncollinear', 'section.nonparallel', 'section.noncollinear-transfer', 'section.nonparallel-transfer'].includes(app.rule)
  )
    return false;
  if (app.rule === 'source.admit' && app.outputs.every((claim) => claim.kind === 'in-plane')) return false;
  // These definition readings are printed by the consuming direction/position fragments.
  return ![
    'incidence.definition',
    'incidence.affine',
    'incidence.line-in-plane',
    'section.direction-contained',
    'section.collinear-directions',
    'definition.regular-base',
  ].includes(app.rule);
}
export function nativeDirectionOutputs(app: Application, applications: readonly Application[], proof: ReplayedProof): readonly Claim[] {
  if (!['definition.box', 'definition.prism'].includes(app.rule)) return [];
  const consumed = consumedSlots(proof);
  return app.outputs.filter(
    (claim, index) =>
      ['parallel-directions', 'orthogonal-directions', 'equal-directed-segments'].includes(claim.kind) &&
      consumed.get(app.id)?.has(index) &&
      !applications.some(
        (consumer) =>
          consumer.rule === 'section.direction-transfer' && consumer.premises.some((ref) => ref.app === app.id && ref.output === index),
      ),
  );
}
function noteKey(app: Application, proof: ReplayedProof): string | null {
  // Convex native-face membership and the subsequent nonparallel criterion explain this intermediate reading.
  if (
    !positionVisible(app, proof) ||
    app.rule === 'section.noncollinear' ||
    (app.rule === 'construction.midpoint' && diagonalPositionProof(proof))
  )
    return null;
  return app.rule === 'source.admit' ? app.id : app.rule;
}
function bounds(applications: readonly Application[], proof: ReplayedProof, snapshot?: ProofSnapshot): { rows: number; notes: number } {
  const consumed = consumedSlots(proof),
    archive = new Map(proof.applications.map((app) => [app.id, app]));
  const positionRows = new Set<string>(),
    notes = new Map<string, number>();
  let rows = 0;
  for (const app of applications) {
    if (!positionVisible(app, proof)) continue;
    const premises = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]);
    const thalesRows =
      app.rule === 'section.thales-converse' && premises.every((claim) => claim.kind !== 'division' || claim.t.terms.length <= 1)
        ? 4
        : null;
    if (positionProfile(app, consumed) !== null) {
      const claims = [
        ...app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
        ...(app.rule === 'position.plane-directions' ? [] : app.outputs),
      ];
      for (const claim of claims) if (claim.kind !== 'parallel-plane-directions') positionRows.add(factKey(claim));
    } else
      rows +=
        nativeDirectionOutputs(app, applications, proof).length +
        (app.rule === 'parallel.transitive' && divisionParallelProof(proof)
          ? 1
          : app.rule === 'section.noncollinear-transfer'
            ? 3
            : (thalesRows ??
              (snapshot ? generalDefinitionsProfile(app, consumed) : null) ??
              concurrencyProfile(app, consumed) ??
              parallelPropertiesProfile(app, consumed, premises) ??
              sectionRatiosProfile(app, consumed) ??
              sectionShapesProfile(app, consumed) ??
              sectionIncidenceProfile(app, consumed) ??
              (app.rule === 'construction.midpoint'
                ? 1
                : app.rule === 'source.admit'
                  ? app.outputs.filter((_, i) => consumed.get(app.id)?.has(i)).length
                  : formulaProfile(app, consumed))));
    if (divisionParallelProof(proof)) {
      const stage = divisionParallelStage(app);
      notes.set(stage, divisionParallelNoteBound(stage));
      continue;
    }
    const key = noteKey(app, proof);
    if (key) {
      // Native definitions have fixed, locale-independent prose and no substituted labels.
      const generalNote = snapshot ? generalDefinitionsNoteProfile(app, snapshot) : null;
      const nativeNote = generalNote ?? (app.rule === 'definition.box' ? 114 : app.rule === 'definition.prism' ? 105 : 0);
      const sectionNote =
        app.rule === 'section.native-face'
          ? 80
          : app.rule === 'section.nonparallel'
            ? 73
            : app.rule === 'section.direction-transfer'
              ? 67
              : app.rule === 'section.noncollinear-transfer'
                ? 88
                : app.rule === 'section.nonparallel-transfer'
                  ? 96
                  : app.rule === 'section.parallelogram'
                    ? 165
                    : app.rule === 'section.diagonal-midpoints'
                      ? 145
                      : app.rule === 'section.thales-converse'
                        ? 106
                        : app.rule === 'source.admit' || app.rule === 'construction.midpoint'
                          ? 160
                          : 0;
      const sourceNote =
        app.rule === 'source.admit' && snapshot
          ? app.outputs.reduce(
              (sum, claim) =>
                sum +
                (claim.kind === 'division'
                  ? 80 + [claim.point, claim.a, claim.b].reduce((n, id) => n + (snapshot.points[id]?.name ?? id).length, 0)
                  : 0),
              0,
            )
          : undefined;
      notes.set(
        key,
        positionNoteProfile(app) ??
          concurrencyNoteProfile(app) ??
          parallelPropertiesNoteProfile(app) ??
          (snapshot ? sectionRatiosNoteProfile(app, snapshot) : null) ??
          sourceNote ??
          (nativeNote || sectionNote || (snapshot ? sectionNoteEnvelope(app, snapshot, proof) : 0)),
      );
    }
  }
  return {
    rows: rows + positionRows.size,
    notes: [...notes.values()].reduce((sum, count) => sum + count, 0) + Math.max(0, notes.size - 1),
  };
}

export function positionRenderPolicy(snapshot?: ProofSnapshot): RenderPolicy {
  return Object.freeze<RenderPolicy>({
    id: 'native-position-criteria-v1',
    partition: (proof) => techniquePartition(proof, { rows: (apps) => bounds(apps, proof, snapshot).rows }),
    group(blocks) {
      return [blocks.flatMap((block) => block.applications.map((app) => app.id))];
    },
    split(block, proof) {
      const concurrency = concurrencyPresentation(proof);
      if (concurrency) return concurrency.groups;
      // Intermediate position criteria may feed further direction transfer; only the requested conclusion is last.
      const criterion = (app: Application) => app.id === proof.root.app;
      const introduction = block.applications.findIndex((app) => app.rule === 'construction.midpoint');
      const phases =
        diagonalPositionProof(proof) && introduction >= 0
          ? [block.applications.slice(0, introduction), block.applications.slice(introduction)]
          : [block.applications.filter((app) => !criterion(app)), block.applications.filter(criterion)];
      // Definition-only ancestors have no displayed rows. Keep such a prelude with
      // its following construction rather than emitting an empty teaching card.
      for (let i = 0; i + 1 < phases.length; i++) {
        if (phases[i].length && bounds(phases[i], proof, snapshot).rows === 0) {
          phases[i + 1].unshift(...phases[i]);
          phases[i] = [];
        }
      }
      const partition = phases.flatMap((phase) => {
        const groups: string[][] = [];
        let current: Application[] = [];
        for (const app of phase) {
          const proposed = bounds([...current, app], proof, snapshot);
          if (current.length && (proposed.rows > 9 || proposed.notes > 340)) {
            groups.push(current.map((member) => member.id));
            current = [];
          }
          current.push(app);
          const actual = bounds(current, proof, snapshot);
          if (actual.rows > 9 || actual.notes > 340) throw new Error(`Position fragment exceeds its physical envelope: ${app.rule}`);
        }
        if (current.length) groups.push(current.map((app) => app.id));
        return groups;
      });
      return foldGuardGroups(partition, proof, (apps) => {
        const size = bounds(apps, proof, snapshot);
        return size.rows <= 9 && size.notes <= 340;
      });
    },
  });
}
