import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { ANGLE_RULES } from '../angles/registry';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { solve } from '../solvers';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { PRIMITIVE_SCHOOL_RULES, primitiveSchoolProofFixture } from './primitiveSchoolProof.testSupport';
import { planeReference } from './planes';
import { factKey, stableKey } from './identity';
import { application, ref } from './core.testSupport';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import type { GraphNamingContext } from './renderGraphTypes';
import { checkSemanticExplanation, proposeSemanticExplanation } from './semanticExplanation';
import { renderSemanticExplanationNode } from './semanticExplanationRender';
import type { CheckedSemanticExplanation } from './semanticExplanationTypes';
import type { Application, EvidenceRef, ProofSnapshot, ReplayedProof, RuleBinding } from './types';

function fixture(mode: 'scalar' | 'distance') {
  const { request } = primitiveSchoolProofFixture({ mode });
  const checked = replay(request.snapshot, request.candidate, request.store, PRIMITIVE_SCHOOL_RULES, {}, FIGURE_AUTHORITY, {
    context: request.context,
  });
  if (!checked.ok) throw Error(checked.error);
  return semanticFixture(request.snapshot, checked.proof);
}

function semanticFixture(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const proposal = proposeSemanticExplanation(
    snapshot,
    proof,
    proof.applications.map((app) => ({
      id: app.id,
      applications: [app],
      dependsOn: [...new Set(app.premises.map((premise) => premise.app))],
    })),
  );
  const semantic = checkSemanticExplanation(snapshot, proof, proposal);
  const point = (id: string) => ({ id, name: snapshot.points[id].name ?? id, position: proof.points[id] });
  const naming: GraphNamingContext = {
    names: Object.fromEntries(Object.keys(proof.points).map((id) => [id, point(id).name])),
    point,
    plane: (id) => {
      const record = snapshot.planes[id];
      if (!('triple' in record)) throw Error('Expected a through-points plane');
      return (record.displayOrder ?? record.triple).map(point);
    },
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw Error('Ungrouped formatting must not request fragment contexts');
    },
  };
  return { proof, semantic, naming };
}

/** Original production checks fix the displayed calculation independently of the search winner. */
function nestedFootFixture() {
  const scene = templateScene('box', { a: '3', b: '4', c: '12' });
  scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'A', a: 'B', b: 'A1' } });
  const snapshot = createFigureSnapshot(scene, ['A', 'B', 'A1', 'H'], {}, {})!;
  const applications: Application[] = [];
  const add = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const rule = ANGLE_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(
      snapshot,
      binding,
      premises.map((port) => applications.find((app) => app.id === port.app)!.outputs[port.output]),
    );
    if (!checked) throw Error(`Original nested-foot checker refused ${binding.kind}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    applications.push(app);
    return app;
  };
  const source = (end: string) => {
    const id = Object.keys(snapshot.sources).find((id) => {
      const claim = snapshot.sources[id].claim;
      return claim.kind === 'length-sq' && claim.segment.includes('A') && claim.segment.includes(end);
    });
    if (!id) throw Error('Missing original box dimension');
    return ref(add({ kind: 'source.admit', source: id }));
  };
  const box = add({ kind: 'definition.box', source: 'figure' });
  const perpendicular = box.outputs.findIndex(
    (claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'A1'] }),
  );
  const ab = source('B'),
    aa1 = source('A1');
  const diagonal = add({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'A1' }, [ref(box, perpendicular), ab, aa1]);
  const construction = add({ kind: 'construction.foot-line', point: 'A', line: ['B', 'A1'], foot: 'H' });
  const foot = add({ kind: 'metric.foot-line-lengths', point: 'A', a: 'B', b: 'A1', foot: 'H' }, [
    ref(
      construction,
      construction.outputs.findIndex((claim) => claim.kind === 'foot-line'),
    ),
    ref(diagonal),
    ab,
    aa1,
  ]);
  const root = ref(
    foot,
    foot.outputs.findIndex((claim) => claim.kind === 'length-sq'),
  );
  const checked = replay(
    snapshot,
    { root, applications: applications.map((app) => app.id) },
    Object.fromEntries(applications.map((app) => [app.id, app])),
    ANGLE_RULES,
    {},
    FIGURE_AUTHORITY,
    { context: PILOT_PROOF_CONTEXT },
  );
  if (!checked.ok) throw Error(checked.error);
  return { ...semanticFixture(snapshot, checked.proof), foot };
}

describe('checked semantic mathematical formatting', () => {
  it.each([
    ['1/2', 'A', '3'],
    ['1/2', 'B', '3'],
    ['1/3', 'A', '2'],
    ['-1/2', 'A', '3'],
    ['3/2', 'B', '3'],
  ])('uses a half-length only for a midpoint, share %s from end %s', (t, end, value) => {
    const scene = templateScene('cube', { a: '6' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } });
    const input = assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [end, 'K'] } });
    const result = solve('segment-length', { ...input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    const rows = result.solution.steps.flatMap((step) => step.lines);
    const expected = `${end}K=\\dfrac{AB}{2}=\\dfrac{6}{2}=${value}`;
    if (t === '1/2') expect(rows).toContain(expected);
    else {
      expect(rows).not.toContain(expected);
      expect(rows.some((row) => row.endsWith(`=${value}`))).toBe(true);
      if (t === '-1/2' || t === '3/2') expect(rows.join('\n')).toContain('-\\dfrac{1}{2}');
    }
  });

  it('writes actual named operands, exact substitution and result from the checked operation DAG', () => {
    const { proof, semantic, naming } = fixture('scalar');
    const formatted = renderSemanticExplanationNode(semantic, proof.root.app, naming);
    expect(formatted.obligations).toEqual([]);
    const rows = formatted.lines.join('\n');
    expect(rows).toContain('BD');
    expect(rows).toContain('AB');
    expect(rows).toContain('AD');
    expect(rows).toContain('+');
    expect(rows).toContain('9');
    expect(rows).toContain('16');
    expect(rows).toContain('25');
    expect([...formatted.uses].sort()).toEqual(['A', 'B', 'D']);
    expect(formatted.justifications).toEqual([
      expect.objectContaining({
        owner: proof.root.app,
        premises: proof.applications.find((app) => app.id === proof.root.app)!.premises,
        conclusions: [proof.root],
        text: expect.stringContaining('BD'),
      }),
    ]);
  });

  it('writes the proved perpendicular with its original carrier, independently of locale', () => {
    const { semantic, naming } = fixture('distance');
    const node = semantic.nodes.find((node) => node.assertions.some((assertion) => assertion.claim.kind === 'line-perp-plane'))!;
    const identity = stableKey(semantic.proposal);
    setAppLocale('ru');
    const russian = renderSemanticExplanationNode(semantic, node.id, naming);
    setAppLocale('en');
    const english = renderSemanticExplanationNode(semantic, node.id, naming);
    expect(russian.obligations).toEqual([]);
    expect(english.lines).toEqual(russian.lines);
    expect(stableKey(semantic.proposal)).toBe(identity);
    expect(russian.lines.join('\n')).toContain('AD\\perp');
    expect(russian.lines.join('\n')).toContain('ABC');
    setAppLocale('ru');
  });

  it('reads the distance as the length of the established perpendicular', () => {
    const { proof, semantic, naming } = fixture('distance');
    try {
      for (const locale of ['en', 'ru'] as const) {
        setAppLocale(locale);
        const root = renderSemanticExplanationNode(semantic, proof.root.app, naming, false, proof.root);
        expect(root.lines).toEqual(['d(D,(ABC))=AD=12']);
        expect(root.justifications[0].explanation).toContain('AD ⟂ (ABC)');
        expect(root.justifications[0].explanation).toContain(locale === 'en' ? 'distance equals AD' : 'расстояние равно AD');
        expect(root.obligations).toEqual([]);
      }
    } finally {
      setAppLocale('ru');
    }
  });

  it('lowers a real nested foot calculation through exact expression aliases without colliding with teacher names', () => {
    const { proof, semantic, naming, foot } = nestedFootFixture();
    const reserved = Array.from({ length: 100 }, (_, index) => `q${index + 1}`);
    const formatted = renderSemanticExplanationNode(semantic, foot.id, naming, false, proof.root, reserved);
    expect(formatted.obligations).toEqual([]);
    // The printed text names no intermediate quantity by a letter unless the calculation needs one.
    expect(formatted.lines.length).toBeLessThanOrEqual(9);
    for (const alias of formatted.aliases) {
      expect(reserved).not.toContain(alias.symbol.replace(/^q_\{(\d+)\}$/, 'q$1'));
      expect(semantic.expressions.find((entry) => entry.id === alias.expression)?.kind).toBe('operation');
    }
    expect(formatted.lines.some((line) => line.includes('\\dfrac{144}{17}'))).toBe(true);
  });

  it('requires fresh semantic checking before formatting a copied checked-looking payload', () => {
    const { semantic, proof, naming } = fixture('scalar');
    const copied = { ...semantic } as CheckedSemanticExplanation;
    expect(() => renderSemanticExplanationNode(copied, proof.root.app, naming)).toThrow(/not been independently checked/);
  });
});

it('retains the checked parallel witness when its producer is in another paragraph', () => {
  const input = {
    ...assembleSolveInput({
      scene: templateScene('box', { a: '4', b: '3', c: '5' }),
      taskKind: 'prove-line-plane-parallel',
      slots: { line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] },
    }),
    method: 'synthetic' as const,
  };
  const result = solve('prove-line-plane-parallel', input);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked proof');
  const { semantic, naming } = semanticFixture(result.diagnostics.snapshot!, result.diagnostics.proof);
  const root = result.diagnostics.proof.root;
  const rootNode = semantic.nodes.find((node) => node.owners.includes(root.app))!;
  const rendered = renderSemanticExplanationNode(semantic, rootNode.id, naming, false, result.diagnostics.proof.root);
  expect(rendered.lines.some((row) => row.includes('\\overrightarrow{CC_{1}}'))).toBe(true);
  expect(rendered.lines.some((row) => row.startsWith('CC_{1}\\subset'))).toBe(true);
  expect(rendered.notes.join(' ')).toContain('⊂');
  expect(rendered.obligations).toEqual([]);
});

it('explains that an authored point on a diagonal preserves the same perpendicular carrier', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'C', m: '1', n: '2' } });
  const input = assembleSolveInput({ scene, taskKind: 'prove-lines-perpendicular', slots: { l1: ['A', 'K'], l2: ['B', 'D'] } });
  const result = solve('prove-lines-perpendicular', { ...input, method: 'synthetic' });
  if (!result.ok) throw Error(result.error);
  expect(result.solution.steps.map((step) => step.note).join(' ')).toContain('AC и AK задают одну прямую');
  expect(result.solution.answerTex).toBe('AK\\perp BD');
});

it('does not describe successive halves along a section trace as two halves of the middle segment', () => {
  const task = findLibraryTask('supplement1-cube-kind-klm')!;
  const changed = {
    ...task,
    extras: task.extras?.map((point) =>
      point.name === 'K' ? { ...point, def: { kind: 'ratio' as const, a: 'A', b: 'B', m: '1', n: '2' } } : point,
    ),
  };
  const loaded = loadLibraryTask(changed);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  const input = assembleSolveInput({ scene, slots, taskKind: 'section-kind' });
  const result = solve('section-kind', { ...input, method: 'traces' });
  if (!result.ok) throw Error(result.error);
  expect(result.solution.steps.map((step) => step.note).join(' ')).not.toMatch(/D₁P₂ и D₁A₁ параллельны BL и равны его половине/u);
});
