import { describe, expect, it } from 'vitest';
import { applicationId, auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import type { Application, Claim, ProofSnapshot, SnapshotInput, RuleBinding } from '../claim/types';
import { holds, resolvePoint } from '../claim/truth';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { PILOT_RULES } from './pilotRegistry';
import { PILOT_AUTHORITY, authoredDivision, checkedPilotTemplate, createPilotSnapshot, selectedDefinitionClosure } from './pilotSources';

function fixture() {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const snapshot = createPilotSnapshot(
    scene,
    ['O', 'S', 'A', 'B'],
    { base: { triple: ['A', 'B', 'C'] }, face: { triple: ['S', 'A', 'B'] } },
    {},
  )!;
  return { scene, snapshot };
}
function refreeze(snapshot: ProofSnapshot, patch: Partial<SnapshotInput>): ProofSnapshot {
  const { id: _id, ...input } = snapshot;
  return freezeSnapshot({ ...input, ...patch });
}
function singleReplay(snapshot: ProofSnapshot, binding: RuleBinding, output: Claim) {
  const payload: Omit<Application, 'id'> = {
    snapshot: snapshot.id,
    rule: binding.kind,
    revision: 1,
    binding,
    premises: [],
    outputs: [output],
    introduces: [],
  };
  const app: Application = { ...payload, id: applicationId(payload) };
  return replay(
    snapshot,
    { root: { app: app.id, output: 0, fact: factKey(output) }, applications: [app.id] },
    { [app.id]: app },
    PILOT_RULES,
    undefined,
    PILOT_AUTHORITY,
    { context: PILOT_PROOF_CONTEXT },
  );
}
function sourceReplay(snapshot: ProofSnapshot, source: string, output: Claim) {
  return singleReplay(snapshot, { kind: 'source.admit', source }, output);
}
const sourceRule = PILOT_RULES.find((rule) => rule.id === 'source.admit')!;
function rejected(snapshot: ProofSnapshot, source = 'template.square', claim: Claim = { kind: 'square', cycle: ['A', 'B', 'C', 'D'] }) {
  expect(sourceRule.check(snapshot, { kind: 'source.admit', source }, [])).toBeNull();
  expect(sourceReplay(snapshot, source, claim).ok).toBe(false);
}

describe('pilot source admission and independent replay', () => {
  it('replays only the admitted exact template clauses and selected semantic divisions', () => {
    const { snapshot } = fixture();
    for (const [source, entry] of Object.entries(snapshot.sources)) {
      expect(sourceReplay(snapshot, source, entry.claim).ok, source).toBe(true);
    }
    expect(Object.values(snapshot.sources).map((entry) => entry.claim.kind)).not.toContain('centre');
    expect(Object.values(snapshot.sources).map((entry) => entry.claim.kind)).not.toContain('line-perp-plane');
  });
  it('validates original given authority even in a source-free incidence proof', () => {
    const { scene } = fixture();
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      point = auxiliaryId(definition);
    const snapshot = createPilotSnapshot(
      scene,
      ['O'],
      { base: { triple: ['A', 'B', 'C'] } },
      { [point]: { origin: 'auxiliary', definition } },
    )!;
    expect(
      singleReplay(
        snapshot,
        { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'B'] } },
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
      ).ok,
    ).toBe(true);
    const forged = refreeze(snapshot, {
      points: { ...snapshot.points, [point]: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(snapshot, point)! } } },
    });
    const claim: Claim = { kind: 'on-line', point, line: ['A', point] };
    expect(holds(forged, claim)).toBe(true);
    expect(singleReplay(forged, { kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', point] } }, claim).ok).toBe(
      false,
    );
  });
  it('rejects moved, redefined, reclassified and duplicate native points and unequal squares', () => {
    for (const axis of ['x', 'y', 'z'] as const)
      for (const delta of ['-1', '1']) {
        const { scene } = fixture();
        const a = scene.points.find((point) => point.id === 'A')!;
        if (a.def.kind !== 'coords') throw new Error('Native coordinates required');
        a.def = { ...a.def, [axis]: `(${a.def[axis]})+(${delta})` };
        expect(checkedPilotTemplate(scene)).toBeNull();
      }
    for (const mutation of ['dependent', 'role', 'duplicate', 'extra-vertex', 'wrong-template'] as const) {
      const { scene } = fixture();
      const a = scene.points.find((point) => point.id === 'A')!;
      if (mutation === 'dependent') {
        scene.points.push({ ...structuredClone(a), id: 'Same', name: 'Same', role: 'aux' });
        a.def = { kind: 'midpoint', a: 'Same', b: 'Same' };
      }
      if (mutation === 'role') a.role = 'aux';
      if (mutation === 'duplicate') scene.points.push(structuredClone(a));
      if (mutation === 'extra-vertex') scene.points.push({ ...structuredClone(a), id: 'Extra', name: 'Extra' });
      if (mutation === 'wrong-template') scene.template!.id = 'prism';
      expect(createPilotSnapshot(scene, ['O'], { base: { triple: ['A', 'B', 'C'] } }, {}), mutation).toBeNull();
    }
  });
  it('withdraws coordinate-true givens for inverse modes, changed dimensions and unknown source clauses', () => {
    const { snapshot } = fixture();
    for (const [key, value] of [
      ['baseMeasure', 'circumradius'],
      ['baseMeasure', 'inradius'],
      ['heightMode', 'apothem'],
      ['heightMode', 'lateral-edge'],
      ['n', '3'],
      ['a', '7'],
      ['h', '5'],
    ]) {
      const admission = structuredClone(snapshot.admission!);
      admission.scene.template!.params[key] = value;
      rejected(refreeze(snapshot, { admission }));
    }
    const square = snapshot.sources['template.square'];
    rejected(
      refreeze(snapshot, {
        sources: { ...snapshot.sources, 'template.square': { ...square, origin: { kind: 'template', clause: 'coordinate-square' } } },
      }),
    );
    rejected(snapshot, 'unknown');
    rejected(
      refreeze(snapshot, { sources: { ...snapshot.sources, forged: { claim: square.claim, origin: { kind: 'carrier', plane: 'base' } } } }),
      'forged',
    );
    rejected(
      refreeze(snapshot, {
        figure: {
          ...snapshot.figure!,
          kind: 'regular-pyramid',
          base: ['A', 'B', 'C', 'D'],
          basePlane: 'base',
          apex: 'S',
          mode: 'side-height',
          side: parseExact('6'),
          height: parseExact('5'),
        },
      }),
    );
  });
  it('rejects claim substitution and source snapshot definition corruption', () => {
    const { snapshot } = fixture();
    const source = 'template.side.0';
    const falseLength: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: parseExact('37') };
    rejected(
      refreeze(snapshot, { sources: { ...snapshot.sources, [source]: { ...snapshot.sources[source], claim: falseLength } } }),
      source,
      falseLength,
    );
    const point = snapshot.points.O;
    rejected(
      refreeze(snapshot, {
        points: { ...snapshot.points, O: { ...point, definition: { kind: 'fixed', position: resolvePoint(snapshot, 'O')! } } },
      }),
      'definition.O',
      snapshot.sources['definition.O'].claim,
    );
    const a = snapshot.points.A;
    rejected(
      refreeze(snapshot, {
        points: { ...snapshot.points, A: { ...a, definition: { kind: 'fixed', position: resolvePoint(snapshot, 'B')! } } },
      }),
    );
  });
  it('requires selected semantic closure instead of coincident coordinate midpoint and unrelated authored points', () => {
    const { snapshot } = fixture();
    const admission = structuredClone(snapshot.admission!);
    const o = admission.scene.points.find((point) => point.id === 'O')!;
    o.def = { kind: 'coords', x: '0', y: '0', z: '0' };
    const forged = refreeze(snapshot, { admission });
    expect(holds(forged, snapshot.sources['definition.O'].claim)).toBe(true);
    rejected(forged, 'definition.O', snapshot.sources['definition.O'].claim);
    rejected(
      refreeze(snapshot, { admission: { ...snapshot.admission!, selected: ['S', 'A', 'B'] } }),
      'definition.O',
      snapshot.sources['definition.O'].claim,
    );
    const { scene } = fixture();
    expect(authoredDivision(scene, new Set(['A', 'B']), 'O')).toBeNull();
    scene.points.push({ id: 'Cycle', name: 'Cycle', role: 'aux', def: { kind: 'midpoint', a: 'Cycle', b: 'A' } });
    expect(selectedDefinitionClosure(scene, ['Cycle'])).toBeNull();
    expect(selectedDefinitionClosure(scene, ['missing'])).toBeNull();
  });
  it('does not cache mutable scenes or shallow-frozen snapshots, and owns its immutable source copy', () => {
    const { scene, snapshot } = fixture();
    const mutable: ProofSnapshot = { ...snapshot, admission: { scene: structuredClone(scene), selected: ['O', 'S', 'A', 'B'] } };
    Object.freeze(mutable);
    expect(sourceRule.check(mutable, { kind: 'source.admit', source: 'template.square' }, [])).not.toBeNull();
    mutable.admission!.scene.template!.params.a = '9';
    expect(sourceRule.check(mutable, { kind: 'source.admit', source: 'template.square' }, [])).toBeNull();
    scene.template!.params.h = '11';
    expect(sourceReplay(snapshot, 'template.square', snapshot.sources['template.square'].claim).ok).toBe(true);
  });
  it('refuses malformed carriers, auxiliary cycles and conflicting scene identities', () => {
    const { scene } = fixture();
    expect(createPilotSnapshot(scene, ['O'], { base: { triple: ['A', 'A', 'B'] } }, {})).toBeNull();
    expect(createPilotSnapshot(scene, ['O'], { base: { triple: ['A', 'B', 'C'], displayOrder: ['S', 'A', 'B'] } }, {})).toBeNull();
    expect(createPilotSnapshot(scene, ['O'], { base: { triple: ['A', 'B', 'C'] }, bad: { triple: ['S', 'O', 'missing'] } }, {})).toBeNull();
    const definition = { kind: 'midpoint' as const, a: 'O', b: 'A' };
    const id = auxiliaryId(definition);
    expect(createPilotSnapshot(scene, ['O'], { base: { triple: ['A', 'B', 'C'] } }, { O: { origin: 'auxiliary', definition } })).toBeNull();
    expect(
      createPilotSnapshot(
        scene,
        ['O'],
        { base: { triple: ['A', 'B', 'C'] } },
        { [id]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: id, b: 'A' } } },
      ),
    ).toBeNull();
  });
});
