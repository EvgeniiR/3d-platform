import { describe, expect, it, vi } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { escapeName, rootValue } from '../../math/format';
import { stableKey } from '../claim/identity';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import type { Solution } from '../types';
import { auditNativeSectionRuleArtifact } from './nativeSectionRuleAudit';
import type { SectionArtifactInput } from './sectionPublicationTypes';
import {
  originalSectionObservation,
  reidentifySectionProof,
  structuralSectionObservation,
} from './nativeBoxSectionExplanation.testSupport';
import { nativeSectionPublicationView, publishNativeSectionProgram, type NativeSectionPublication } from './finalize';
import { checkNativeSectionProgram, type CheckedSectionProgram } from './nativeSectionProgram';
import * as publicPresentationModule from '../publicPresentation';
import { SECTION_RULES } from './registry';
import { createNativeSectionPublicationMeter, NATIVE_SECTION_PUBLICATION_LIMITS } from './nativeSectionPublicationBudget';
import {
  inspectNativeSectionRules,
  NATIVE_SECTION_RULE_SCHEMAS,
  NATIVE_SECTION_RULE_PROFILE,
  NativeSectionPublicationError,
  sectionOutputRef,
} from './nativeSectionRuleObligations';
import { renderNativeSectionRules, type NativeSectionRuleFragment } from './nativeSectionRuleRender';
import {
  bundledNativeWorksheet,
  partitionNativeWorksheet,
  dimensionNativeWorksheet,
  nativePlaneAliasWorksheet,
  congruenceNativeWorksheet,
  directedLengthNativeWorksheet,
} from './nativeSectionRulePublication.testSupport';
import { createSectionRuleFragment } from './templates';

function artifact(
  fixture: { snapshot: ProofSnapshot; proof: ReplayedProof },
  locale: 'ru' | 'en',
  allBoxPorts = false,
): SectionArtifactInput {
  const previous = appLocale();
  try {
    setAppLocale(locale);
    const box = fixture.proof.applications.find((app) => app.rule === 'definition.box')!;
    const rendered = renderNativeSectionRules(
      fixture.snapshot,
      fixture.proof,
      createSectionRuleFragment(fixture.snapshot, fixture.proof),
      {},
      undefined,
      allBoxPorts ? box.outputs.map((_, slot) => sectionOutputRef(box, slot)) : [],
    );
    const root = fixture.proof.applications.find((app) => app.id === fixture.proof.root.app)!.outputs[fixture.proof.root.output];
    if (root.kind !== 'section-area-sq') throw Error('Wrong detached worksheet root');
    const solution: Solution = {
      method: 'synthetic',
      question: 'Section area',
      steps: [...rendered.rendered.steps],
      answerTex: 'S = ' + rootValue(root.value).tex,
      cues: rendered.rendered.steps.at(-1)!.cues,
      warnings: [],
    };
    expect(rendered.plan.cost).toBe(fixture.proof.cost);
    expect(rendered.plan.blocks).toHaveLength(solution.steps.length);
    expect(rendered.plan.kind).toBe('native-section-rule-plan');
    return { ...fixture, solution, rendered: rendered.rendered, rulePlan: rendered.plan, locale, profile: NATIVE_SECTION_RULE_PROFILE };
  } finally {
    setAppLocale(previous);
  }
}
function expectComplete(input: SectionArtifactInput) {
  const audit = auditNativeSectionRuleArtifact(input);
  if (!audit.ok) throw Error(audit.reason);
  expect(audit.strictComplete).toBe(true);
  expect(audit.profile).toBe(NATIVE_SECTION_RULE_PROFILE);
  expect(audit.coverage.missing).toEqual([]);
  expect(audit.coverage.direct).toBe(audit.coverage.required);
  expect(audit.coverage.orderedPremiseRoles).toBe(input.proof.applications.reduce((sum, app) => sum + app.premises.length, 0));
  return audit;
}

/** Corrupt both untrusted hints and the actual text so lossless matching alone cannot pass the test. */
function changedTrace(
  input: SectionArtifactInput,
  change: (node: NativeSectionRuleFragment) => NativeSectionRuleFragment | null,
  reverseStage?: string,
): SectionArtifactInput {
  const plan = input.rulePlan!;
  const blocks = plan.blocks.map((block) => {
    const applications = block.applications.flatMap((node) => {
      const actual = change(node);
      return actual ? [actual] : [];
    });
    return { ...block, applications: block.id === reverseStage ? applications.reverse() : applications };
  });
  const last = new Map<string, string>();
  blocks.forEach((block) => block.applications.forEach((node) => last.set(node.owner, node.id)));
  const stages = new Map(input.solution.steps.map((step) => [step.id, step]));
  return {
    ...input,
    rulePlan: { ...plan, blocks },
    solution: {
      ...input.solution,
      steps: blocks.map((block) => {
        const reasons = [...new Set(block.applications.map((node) => node.note))];
        return {
          ...stages.get(block.id)!,
          lines: block.applications.flatMap((node) => node.lines),
          note: reasons.map((note, i) => (i + 1 < reasons.length && !/[.!?…]$/.test(note) ? note + '.' : note)).join(' '),
        };
      }),
    },
    rendered: {
      ...input.rendered,
      diagnostics: Object.fromEntries(
        blocks.map((block) => [block.id, block.applications.filter((node) => last.get(node.owner) === node.id).map((node) => node.owner)]),
      ),
    },
  };
}

describe('compositional native section school publication', () => {
  it('covers all admitted rule schemas through independent complete programs in both locales', () => {
    const fixtures = [
      structuralSectionObservation(),
      bundledNativeWorksheet(false),
      bundledNativeWorksheet(true),
      partitionNativeWorksheet('fan'),
      partitionNativeWorksheet('partition'),
      congruenceNativeWorksheet(),
    ];
    const rules = new Set(fixtures.flatMap((fixture) => fixture.proof.applications.map((app) => app.rule)));
    expect([...rules].sort()).toEqual([...NATIVE_SECTION_RULE_SCHEMAS].sort());
    expect(fixtures[0].proof.applications).toHaveLength(22);
    expect(fixtures[1].proof.applications).toHaveLength(19);
    // The native unit-work objective prices every non-source application once; legacy proof cost is separate.
    expect(fixtures[0].proof.applications.filter((app) => app.rule !== 'source.admit')).toHaveLength(19);
    expect(fixtures[1].proof.applications.filter((app) => app.rule !== 'source.admit')).toHaveLength(16);
    for (const fixture of fixtures)
      for (const locale of ['ru', 'en'] as const) {
        const input = artifact(fixture, locale);
        expectComplete(input);
        expect(input.solution.answerTex).toBe('S = 60');
        expect(input.solution.steps.every((step) => step.lines.reduce((n, row) => n + (row.match(/\\\\/g)?.length ?? 0) + 1, 0) <= 9)).toBe(
          true,
        );
      }
  });

  it('renders independently rebuilt rational dimensions without a numerical episode fence', () => {
    for (const height of ['1/2', '1', '5', '12', '17/3']) {
      const fixture = dimensionNativeWorksheet(height);
      for (const locale of ['ru', 'en'] as const) expectComplete(artifact(fixture, locale));
    }
  });

  it('handles an arbitrary active box-output subset through multiple completion-linked display fragments', () => {
    const fixture = bundledNativeWorksheet();
    for (const locale of ['ru', 'en'] as const) {
      const input = artifact(fixture, locale, true),
        audit = expectComplete(input);
      const box = fixture.proof.applications.find((app) => app.rule === 'definition.box')!;
      expect(box.outputs.length).toBeGreaterThan(9);
      expect(audit.extraExplanationRefs.filter((ref) => ref.app === box.id).length).toBeGreaterThan(9);
      const completion = input.solution.steps.find((step) => input.rendered.diagnostics[step.id].includes(box.id))!;
      expect(completion.dependsOn?.length).toBeGreaterThan(0);
      expect(
        Object.values(input.rendered.diagnostics)
          .flat()
          .filter((id) => id === box.id),
      ).toHaveLength(1);
      expect(Object.values(input.rendered.diagnostics).flat().sort()).toEqual(fixture.proof.applications.map((app) => app.id).sort());
    }
  });

  it('preserves the artifact under valid submission permutations and alternate convexity producers', () => {
    for (const fixture of [structuralSectionObservation(), bundledNativeWorksheet(), partitionNativeWorksheet('partition')])
      for (const locale of ['ru', 'en'] as const) {
        const original = artifact(fixture, locale);
        const changed = artifact(
          { ...fixture, proof: { ...fixture.proof, applications: [...fixture.proof.applications].reverse() } },
          locale,
        );
        expectComplete(changed);
        expect(changed.solution).toEqual(original.solution);
        expect(changed.rendered).toEqual(original.rendered);
      }
    for (const boundaryConvex of [false, true]) expectComplete(artifact(bundledNativeWorksheet(boundaryConvex), 'en'));
  });

  it('accepts a valid ordered metric-role permutation and rejects the same permutation without its binding change', () => {
    const fixture = bundledNativeWorksheet();
    const changed = reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
      app.binding.kind === 'metric.pythagoras'
        ? {
            ...app,
            binding: { ...app.binding, a: app.binding.b, b: app.binding.a },
            premises: [app.premises[0], app.premises[2], app.premises[1]],
          }
        : app,
    );
    for (const locale of ['ru', 'en'] as const) expectComplete(artifact({ ...fixture, proof: changed }, locale));
    const wrong = reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
      app.rule === 'metric.pythagoras' ? { ...app, premises: [app.premises[0], app.premises[2], app.premises[1]] } : app,
    );
    expect(() => inspectNativeSectionRules(fixture.snapshot, wrong)).toThrow('ordered premise roles');
  });

  it('retains the independently checked old source worlds without their composition-count publisher', () => {
    for (const arm of ['graph', 'native'] as const)
      for (const locale of ['ru', 'en'] as const) expectComplete(artifact(originalSectionObservation(arm, locale), locale));
  });

  it('rechecks a declared native-plane alias and its expanded full box bundle', () => {
    const fixture = nativePlaneAliasWorksheet();
    const box = fixture.proof.applications.find((app) => app.rule === 'definition.box')!;
    expect(box.outputs.length).toBeGreaterThan(90);
    for (const locale of ['ru', 'en'] as const) expectComplete(artifact(fixture, locale));
  });

  it('states the actual fourth-vertex membership after its checked roles and detects erasure or reversal', () => {
    const fixture = bundledNativeWorksheet();
    const membership = fixture.proof.applications.find((app) => app.binding.kind === 'section.parallel-membership')!;
    if (membership.binding.kind !== 'section.parallel-membership') throw Error('Wrong worksheet role');
    const b = membership.binding,
      record = fixture.snapshot.planes[b.plane];
    if (!('triple' in record)) throw Error('Wrong worksheet plane');
    for (const locale of ['ru', 'en'] as const) {
      const original = artifact(fixture, locale);
      const tex = (point: string) => escapeName(original.rendered.names[point]);
      const row = tex(b.point) + '\\in (' + (record.displayOrder ?? record.triple).map(tex).join('') + ')';
      const stage = original.solution.steps.find((step) => original.rendered.diagnostics[step.id].includes(membership.id))!;
      expect(stage.lines).toContain(row);
      for (const lines of [stage.lines.filter((line) => line !== row), [row, ...stage.lines.filter((line) => line !== row)]]) {
        const changed = {
          ...original,
          solution: {
            ...original.solution,
            steps: original.solution.steps.map((step) => (step.id === stage.id ? { ...step, lines } : step)),
          },
        };
        expect(auditNativeSectionRuleArtifact(changed).ok).toBe(false);
      }
    }
  });

  it('rejects erased ports, false equations, unsupported prose and detached fragment ownership', () => {
    for (const fixture of [bundledNativeWorksheet(), partitionNativeWorksheet('partition')])
      for (const locale of ['ru', 'en'] as const) {
        const original = artifact(fixture, locale);
        expectComplete(original);
        const scalarOwner = fixture.proof.applications.find((app) => app.rule === 'metric.pythagoras')!;
        const scalarStage = original.solution.steps.find((step) => original.rendered.diagnostics[step.id].includes(scalarOwner.id))!;
        const mutations: ((input: SectionArtifactInput) => SectionArtifactInput)[] = [
          (input) => ({ ...input, solution: { ...input.solution, answerTex: 'S = -60' } }),
          (input) => ({ ...input, solution: { ...input.solution, answerTex: 'S = 60\\,\\mathrm{cm}^{2}' } }),
          (input) => ({ ...input, rendered: { ...input.rendered, names: { ...input.rendered.names, A: 'X' } } }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step) =>
                step.id === scalarStage.id ? { ...step, lines: step.lines.map((row) => row.replace(/=([0-9]+)$/, '=999')) } : step,
              ),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step, at) => (at === 0 ? { ...step, note: 'The drawing proves it.' } : step)),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step) => (step.id === scalarStage.id ? { ...step, cues: [] } : step)),
            },
          }),
          (input) => ({
            ...input,
            solution: {
              ...input.solution,
              steps: input.solution.steps.map((step) => (step.id === scalarStage.id ? { ...step, dependsOn: [] } : step)),
            },
          }),
          (input) => ({
            ...input,
            rendered: {
              ...input.rendered,
              diagnostics: Object.fromEntries(
                Object.entries(input.rendered.diagnostics).map(([id, apps], at) => [id, at === 0 ? [input.proof.root.app] : apps]),
              ),
            },
          }),
        ];
        for (const [at, mutate] of mutations.entries()) {
          const audit = auditNativeSectionRuleArtifact(mutate(original));
          expect(audit.ok, fixture.proof.cost + '/' + locale + '/' + at).toBe(false);
        }
        const box = fixture.proof.applications.find((app) => app.rule === 'definition.box')!;
        const owned = original.solution.steps.find((step) => original.rendered.diagnostics[step.id].includes(box.id))!;
        const removed = {
          ...original,
          solution: {
            ...original.solution,
            steps: original.solution.steps.map((step) => (step.id === owned.id ? { ...step, lines: step.lines.slice(0, -1) } : step)),
          },
        };
        expect(auditNativeSectionRuleArtifact(removed).ok).toBe(false);
      }
  });

  it('preserves actual SAS correspondences, deduplicated roles and both known-length transfer premises', () => {
    const fixtures = [
      ...(['standard', 'triangles', 'legs', 'coincident'] as const).map(congruenceNativeWorksheet),
      directedLengthNativeWorksheet(),
    ];
    const coincident = fixtures[3].proof.applications.find((app) => app.rule === 'metric.congruent-right-triangles')!;
    expect(coincident.premises.length).toBeLessThan(6);
    expect(fixtures[4].proof.applications.some((app) => app.rule === 'metric.equal-segment')).toBe(true);
    for (const fixture of fixtures)
      for (const locale of ['ru', 'en'] as const) {
        const original = artifact(fixture, locale);
        expectComplete(original);
        expect(original.solution.answerTex).toBe('S = 60');
      }
    const fixture = fixtures[0];
    const congruence = fixture.proof.applications.find((app) => app.rule === 'metric.congruent-right-triangles')!;
    const changed = reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
      app.id === congruence.id ? { ...app, premises: [app.premises[1], app.premises[0], ...app.premises.slice(2)] } : app,
    );
    expect(() => inspectNativeSectionRules(fixture.snapshot, changed)).toThrow(/ordered premise roles/);
    for (const locale of ['ru', 'en'] as const) {
      const original = artifact(fixture, locale);
      const tex = (point: string) => escapeName(original.rendered.names[point]);
      if (congruence.binding.kind !== 'metric.congruent-right-triangles') throw Error('Wrong congruence worksheet');
      const [o, a, b] = congruence.binding.first,
        [p, c, d] = congruence.binding.second;
      const firstLeg = [o, a].map(tex).join('') + '=' + [p, c].map(tex).join('');
      const angle = '\\angle ' + [a, o, b].map(tex).join('');
      const hypotenuses = [a, b].map(tex).join('') + '=' + [c, d].map(tex).join('');
      const transfer = fixture.proof.applications.find((app) => app.rule === 'metric.equal-segment')!;
      if (transfer.binding.kind !== 'metric.equal-segment') throw Error('Wrong transfer worksheet');
      const chain = transfer.binding.second.map(tex).join('') + '=' + transfer.binding.first.map(tex).join('') + '=5';
      const changeRows = (change: (row: string) => string | null): SectionArtifactInput => ({
        ...original,
        solution: {
          ...original.solution,
          steps: original.solution.steps.map((step) => ({
            ...step,
            lines: step.lines.flatMap((row) => {
              const actual = change(row);
              return actual === null ? [] : [actual];
            }),
          })),
        },
      });
      const mutations = [
        changeRows((row) => row.replace(firstLeg, [o, a].map(tex).join('') + '=' + [p, d].map(tex).join(''))),
        changeRows((row) => row.replace(angle, '\\angle ' + [o, a, b].map(tex).join(''))),
        changeRows((row) => (row.includes('\\angle ') ? null : row)),
        changeRows((row) => (row === hypotenuses ? hypotenuses.replace([a, b].map(tex).join(''), [o, a].map(tex).join('')) : row)),
        changeRows((row) => (row === chain ? row.replace(/=5$/, '=999') : row)),
        {
          ...original,
          solution: {
            ...original.solution,
            steps: original.solution.steps.map((step) =>
              step.lines.some((row) => row.includes('\\angle ')) ? { ...step, cues: [] } : step,
            ),
          },
        },
      ];
      expect(original.solution.steps.some((step) => step.lines.includes(chain))).toBe(true);
      for (const [at, mutation] of mutations.entries()) {
        expect(stableKey(mutation.solution), locale + '/' + at + ' must change the actual artifact').not.toBe(stableKey(original.solution));
        expect(auditNativeSectionRuleArtifact(mutation).ok, locale + '/' + at).toBe(false);
      }
    }
  });

  it('independently reads mixed-owner row hints, exact port roles and within-stage prerequisite timing', () => {
    const fixture = bundledNativeWorksheet();
    const metric = fixture.proof.applications.find((app) => app.rule === 'metric.pythagoras')!;
    const dimensions = inspectNativeSectionRules(fixture.snapshot, fixture.proof).dimensions;
    const derived = [...dimensions.values()].find((dimension) => dimension.equality)!;
    for (const locale of ['ru', 'en'] as const) {
      const original = artifact(fixture, locale);
      expectComplete(original);
      const mixed = original.rulePlan!.blocks.find((block) => new Set(block.applications.map((node) => node.owner)).size > 1)!;
      expect(mixed).toBeDefined();
      const firstOwnerBlock = original.rulePlan!.blocks.find((block) => block.applications.some((node) => node.owner === metric.id))!;
      const earlyId = 'untrusted-early-metric-premises';
      const earlyNodes = original
        .rulePlan!.blocks.flatMap((block) => block.applications)
        .filter((node) => node.owner === metric.id && node.role.startsWith('premise-'))
        .map((node, at) => ({ ...node, id: earlyId + ':' + at, role: 'formula-' + (900 + at) }));
      const earlier = {
        ...original,
        rulePlan: {
          ...original.rulePlan!,
          blocks: [
            { ...firstOwnerBlock, id: earlyId, applications: earlyNodes, dependsOn: [] },
            ...original.rulePlan!.blocks.map((block) =>
              block.id === firstOwnerBlock.id ? { ...block, dependsOn: [earlyId, ...block.dependsOn] } : block,
            ),
          ],
        },
        solution: {
          ...original.solution,
          steps: [
            {
              ...original.solution.steps.find((step) => step.id === firstOwnerBlock.id)!,
              id: earlyId,
              note: earlyNodes[0].note,
              lines: earlyNodes.flatMap((node) => node.lines),
              dependsOn: [],
            },
            ...original.solution.steps.map((step) =>
              step.id === firstOwnerBlock.id ? { ...step, dependsOn: [earlyId, ...(step.dependsOn ?? [])] } : step,
            ),
          ],
        },
        rendered: { ...original.rendered, diagnostics: { ...original.rendered.diagnostics, [earlyId]: [] } },
      };
      expect(auditNativeSectionRuleArtifact(earlier)).toMatchObject({
        ok: false,
        reason: expect.stringContaining('a parsed claim precedes its actual producer completion'),
      });
      const mutations = [
        changedTrace(original, (node) =>
          node.owner === metric.id && node.role === 'output-0'
            ? { ...node, lines: node.lines.map((line) => line.replace(/=.+$/, '=999')) }
            : node,
        ),
        changedTrace(original, (node) =>
          node.owner === metric.id && node.role === 'output-0'
            ? { ...node, lines: node.lines.map((line) => line.split('=')[0] + '=' + line.split('=')[0]) }
            : node,
        ),
        changedTrace(original, (node) =>
          node.owner === metric.id && node.role === 'output-0'
            ? {
                ...node,
                lines: node.lines.map((line) => {
                  const [lhs, numeric] = line.split('=');
                  return lhs + '=' + lhs + ',\\quad ' + numeric + '=' + numeric;
                }),
              }
            : node,
        ),
        changedTrace(original, (node) =>
          node.role === 'original-dimension'
            ? { ...node, lines: node.lines.map((line) => line.split('=')[0] + '=' + line.split('=')[0]) }
            : node,
        ),
        changedTrace(original, (node) => (node.owner === metric.id && node.role === 'premise-0' ? { ...node, role: 'premise-1' } : node)),
        changedTrace(original, (node) => (node.owner === metric.id && node.role === 'output-0' ? null : node)),
        changedTrace(original, (node) =>
          node.owner === derived.owner && node.role !== 'original-dimension'
            ? { ...node, note: locale === 'ru' ? 'По условию' : 'Given' }
            : node,
        ),
        changedTrace(original, (node) => node, mixed.id),
        { ...original, rulePlan: { ...original.rulePlan!, cost: fixture.proof.cost + 1 } },
      ];
      for (const [at, mutation] of mutations.entries()) {
        expect(stableKey(mutation.rulePlan), locale + '/' + at + ' must change the actual row hint').not.toBe(stableKey(original.rulePlan));
        expect(auditNativeSectionRuleArtifact(mutation).ok, locale + '/' + at).toBe(false);
      }
      const completed = Object.values(original.rendered.diagnostics).flat();
      expect(completed.length).toBe(fixture.proof.applications.length);
      expect(new Set(completed).size).toBe(fixture.proof.applications.length);
    }
  });

  it('keeps a derived non-axis edge distinct from an original given dimension', () => {
    const fixture = bundledNativeWorksheet();
    for (const locale of ['ru', 'en'] as const) {
      const original = artifact(fixture, locale);
      const transfer = [...inspectNativeSectionRules(fixture.snapshot, fixture.proof).dimensions.values()].find(
        (dimension) => dimension.equality,
      )!;
      const completion = original.solution.steps.find((step) => original.rendered.diagnostics[step.id].includes(transfer.owner))!;
      const changed = {
        ...original,
        solution: {
          ...original.solution,
          steps: original.solution.steps.map((step) =>
            step.id === completion.id ? { ...step, note: locale === 'ru' ? 'По условию' : 'Given' } : step,
          ),
        },
      };
      expect(auditNativeSectionRuleArtifact(changed)).toMatchObject({ ok: false, stage: 'artifact' });
    }
  });

  it('checks complete rehashed unused output bundles rather than only the displayed output hashes', () => {
    const fixture = structuralSectionObservation(),
      box = fixture.proof.applications.find((app) => app.rule === 'definition.box')!;
    const used = new Set(
      fixture.proof.applications
        .flatMap((app) => app.premises)
        .filter((ref) => ref.app === box.id)
        .map((ref) => ref.output),
    );
    const unused = box.outputs.map((_, slot) => slot).filter((slot) => !used.has(slot));
    for (const removed of unused) {
      const proof = reidentifySectionProof(
        fixture.snapshot,
        fixture.proof,
        (app) => (app.id === box.id ? { ...app, outputs: app.outputs.filter((_, slot) => slot !== removed) } : app),
        (app, slot) => (app.id === box.id && slot > removed ? slot - 1 : slot),
      );
      expect(() => inspectNativeSectionRules(fixture.snapshot, proof)).toThrow('complete definition.box bundle');
    }
    for (const mutate of [false, true]) {
      const [first, second] = unused;
      const proof = reidentifySectionProof(fixture.snapshot, fixture.proof, (app) => {
        if (app.id !== box.id) return app;
        const outputs = [...app.outputs];
        outputs[first] = outputs[second];
        if (!mutate) outputs[second] = app.outputs[first];
        return { ...app, outputs };
      });
      expect(() => inspectNativeSectionRules(fixture.snapshot, proof)).toThrow('complete definition.box bundle');
    }
  });

  it('publishes a fresh small source through its real private receipt and keeps validity separate from a job deadline', () => {
    const fixture = dimensionNativeWorksheet('5');
    const checked = checkNativeSectionProgram({
      task: fixture.task,
      candidate: { root: fixture.proof.root, applications: fixture.proof.applications.map((app) => app.id) },
      store: Object.fromEntries(fixture.proof.applications.map((app) => [app.id, app])),
    });
    if (checked.status !== 'checked') throw Error(checked.reason);
    const previous = appLocale();
    let lastCheckpointCount = 0;
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        let expired = false,
          checkpointCount = 0;
        const result = publishNativeSectionProgram(checked.program, {
          checkpoint: () => {
            checkpointCount++;
            return !expired;
          },
        });
        if (result.status !== 'published') throw Error(result.reason);
        expect(result.stats.ruleChecks).toBeGreaterThan(0);
        const view = nativeSectionPublicationView(result.publication);
        expect(view.solution.answerTex).toBe('S = 25');
        expect(view.language).toBe('acyclic-program-v1');
        expect(view.explanationProfile).toBe(NATIVE_SECTION_RULE_PROFILE);
        expect(view.renderPlan.kind).toBe('native-section-rule-plan');
        expect(view.renderPlan.cost).toBe(view.evidence.proof.cost);
        expect(view.renderPlan.blocks.map((block) => block.id)).toEqual(view.solution.steps.map((step) => step.id));
        expect(Object.isFrozen(view.renderPlan)).toBe(true);
        expect(Object.isFrozen(view.renderPlan.blocks)).toBe(true);
        expect(view.evidence.explanationProfile).toBe(NATIVE_SECTION_RULE_PROFILE);
        const raw = artifact(fixture, locale).rendered;
        const bytes = (value: unknown) => new TextEncoder().encode(stableKey(value)).byteLength;
        expect(result.stats.artifactBytes).toBe(
          2 * bytes(raw) +
            bytes(view.solution) +
            bytes(view.renderPlan) +
            bytes({
              locale,
              language: view.language,
              explanationProfile: view.explanationProfile,
              evidence: view.evidence,
              stats: result.stats,
            }),
        );
        lastCheckpointCount = checkpointCount;
        expect(view.evidence.replayLanguage).toBe('acyclic-program-v1');
        expect(Object.isFrozen(view.solution)).toBe(true);
        expired = true;
        expect(nativeSectionPublicationView(result.publication)).toBe(view);
        expect(() => nativeSectionPublicationView(result.publication, { checkpoint: () => false })).toThrow(
          'current publication observation stopped',
        );
        expect(nativeSectionPublicationView(result.publication)).toBe(view);
        expect(() => nativeSectionPublicationView({ ...result.publication } as NativeSectionPublication)).toThrow('Unknown checked');
        setAppLocale(locale === 'ru' ? 'en' : 'ru');
        expect(() => nativeSectionPublicationView(result.publication)).toThrow('locale changed');
        setAppLocale(locale);
        expect(nativeSectionPublicationView(result.publication)).toBe(view);
      }
      const lateCleanup: { spy?: { mockRestore(): void } } = {};
      let lateCalls = 0;
      try {
        expect(() =>
          publishNativeSectionProgram(checked.program, {
            checkpoint() {
              lateCalls++;
              if (lateCalls === lastCheckpointCount) lateCleanup.spy = vi.spyOn(publicPresentationModule, 'presentPublicSolution');
              return true;
            },
          }),
        ).toThrow('publication formatter, auditor or program reader changed');
        expect(lateCalls).toBe(lastCheckpointCount);
      } finally {
        lateCleanup.spy?.mockRestore();
      }
      const cleanup: { spy?: { mockRestore(): void } } = {};
      try {
        expect(() =>
          publishNativeSectionProgram(checked.program, {
            checkpoint() {
              cleanup.spy ??= vi.spyOn(SECTION_RULES[0], 'check');
              return true;
            },
          }),
        ).toThrow('checker or source frame changed');
      } finally {
        cleanup.spy?.mockRestore();
      }
    } finally {
      setAppLocale(previous);
    }
  });

  it('checks unused square cooutputs of symmetric native boxes without admitting an active square port', () => {
    const fixture = dimensionNativeWorksheet('3', ['1', '1']);
    const box = fixture.proof.applications.find((app) => app.rule === 'definition.box')!;
    const square = box.outputs.findIndex((claim) => claim.kind === 'square');
    expect(square).toBeGreaterThanOrEqual(0);
    expect(fixture.proof.applications.flatMap((app) => app.premises).some((ref) => ref.app === box.id && ref.output === square)).toBe(
      false,
    );
    expect(() => inspectNativeSectionRules(fixture.snapshot, fixture.proof)).not.toThrow();
    expect(() => inspectNativeSectionRules(fixture.snapshot, fixture.proof, undefined, [sectionOutputRef(box, square)])).toThrow(
      'active square port',
    );
    const original = artifact(fixture, 'en');
    const offeredSquare = changedTrace(original, (node) =>
      node.owner === box.id && node.role.startsWith('output-') ? { ...node, role: 'output-' + square } : node,
    );
    expect(auditNativeSectionRuleArtifact(offeredSquare)).toMatchObject({
      ok: false,
      stage: 'profile',
      reason: expect.stringContaining('active square port'),
    });
    const changed = reidentifySectionProof(
      fixture.snapshot,
      fixture.proof,
      (app) => (app.id === box.id ? { ...app, outputs: app.outputs.filter((_, slot) => slot !== square) } : app),
      (app, slot) => (app.id === box.id && slot > square ? slot - 1 : slot),
    );
    expect(() => inspectNativeSectionRules(fixture.snapshot, changed)).toThrow('complete definition.box bundle');
  });

  it('publishes exact rational and irrational section answers from independently rebuilt source dimensions', () => {
    const previous = appLocale();
    try {
      for (const [a, b, height] of [
        ['2', '3', '7'],
        ['1', '1', '3'],
        ['3', '4', '5'],
        ['5', '12', '7'],
        ['7', '24', '1/2'],
      ] as const) {
        const fixture = dimensionNativeWorksheet(height, [a, b]);
        const checked = checkNativeSectionProgram({
          task: fixture.task,
          candidate: { root: fixture.proof.root, applications: fixture.proof.applications.map((app) => app.id) },
          store: Object.fromEntries(fixture.proof.applications.map((app) => [app.id, app])),
        });
        if (checked.status !== 'checked') throw Error(checked.reason);
        const root = fixture.proof.applications.find((app) => app.id === fixture.proof.root.app)!.outputs[fixture.proof.root.output];
        if (root.kind !== 'section-area-sq') throw Error('Wrong numeric worksheet root');
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const result = publishNativeSectionProgram(checked.program);
          if (result.status !== 'published') throw Error(result.reason);
          const view = nativeSectionPublicationView(result.publication);
          expect(view.solution.answerTex).toBe('S = ' + rootValue(root.value).tex);
          expect(view.solution.answerTex).not.toContain('approx');
          if (a === '2') expect(view.solution.answerTex).toBe(String.raw`S = 7\sqrt{13}`);
          const input = { ...artifact(fixture, locale), solution: view.solution, rulePlan: view.renderPlan };
          expectComplete(input);
          expect(
            auditNativeSectionRuleArtifact({
              ...input,
              solution: { ...view.solution, answerTex: view.solution.answerTex + String.raw`\approx25.239` },
            }).ok,
          ).toBe(false);
        }
      }
    } finally {
      setAppLocale(previous);
    }
  });

  it('reports physical/cancellation incompleteness without issuing any publication capability', () => {
    expect(Object.isFrozen(NATIVE_SECTION_PUBLICATION_LIMITS)).toBe(true);
    expect(Object.isFrozen(NATIVE_SECTION_RULE_SCHEMAS)).toBe(true);
    expect(() => Object.assign(NATIVE_SECTION_PUBLICATION_LIMITS, { displayFragments: 999999 })).toThrow();
    const fixture = bundledNativeWorksheet();
    const meter = createNativeSectionPublicationMeter({ limits: { displayFragments: 1 } });
    expect(() =>
      renderNativeSectionRules(fixture.snapshot, fixture.proof, createSectionRuleFragment(fixture.snapshot, fixture.proof), {}, meter),
    ).toThrow(NativeSectionPublicationError);
    expect(meter.stats().displayFragments).toBe(1);
    expect(meter.stats().ruleChecks).toBeGreaterThan(0);
    const fake = { profile: 'checked-native-section-program-v1' } as CheckedSectionProgram;
    expect(publishNativeSectionProgram(fake, { checkpoint: () => false })).toMatchObject({
      status: 'incomplete',
      stats: { applications: 0, displayFragments: 0 },
    });
    expect(() => publishNativeSectionProgram(fake)).toThrow('Unknown checked native section program');
    expect(() => nativeSectionPublicationView({ profile: 'checked-native-section-publication-v1' } as NativeSectionPublication)).toThrow(
      'Unknown checked native section publication',
    );
    expect(() => createNativeSectionPublicationMeter({ limits: { displayFragments: 4097 } })).toThrow('only tighten');
    expect(stableKey(fixture.proof)).toBe(stableKey(bundledNativeWorksheet().proof));
  });
});
