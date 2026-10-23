import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import type { MeasureScale } from '../../math/dimension';
import { radFromInt } from '../../math/rad';
import { stableKey } from '../claim/identity';
import { publishNativeSectionProgram, nativeSectionPublicationView } from './finalize';
import { auditNativeSectionRuleArtifact } from './nativeSectionRuleAudit';
import {
  nativeSectionRuleActionRequirements,
  presentNativeSectionRuleAction,
  nativeSectionRuleActionView,
} from './nativeSectionRuleAction';
import { checkNativeSectionProgram, nativeSectionProgramView } from './nativeSectionProgram';
import { NATIVE_SECTION_RULE_PROFILE, sectionOutputRef } from './nativeSectionRuleObligations';
import { readNativeSectionRuleQuantityArtifact } from './nativeSectionRuleQuantity';
import { renderNativeSectionRules } from './nativeSectionRuleRender';
import { taskOrderNativePartitionWorksheet } from './nativeSectionRulePublication.testSupport';
import { createSectionRuleFragment } from './templates';

const ORDERS = [
  ['A', 'C', 'A1'],
  ['A', 'A1', 'C'],
  ['C', 'A', 'A1'],
  ['C', 'A1', 'A'],
  ['A1', 'A', 'C'],
  ['A1', 'C', 'A'],
] as const;
const SCALES: readonly MeasureScale[] = [{ kind: 'plain' }, { kind: 'unit', unit: 'cm' }, { kind: 'symbol', symbol: 'a' }];
afterEach(() => setAppLocale('ru'));

/** Fixed stock bindings, fresh source and native replay; no catalogue acquisition or optimizer. */
function current(planeOrder: readonly string[], scale: MeasureScale) {
  const worksheet = taskOrderNativePartitionWorksheet(planeOrder, scale);
  const checked = checkNativeSectionProgram({
    task: worksheet.task,
    candidate: { root: worksheet.proof.root, applications: worksheet.proof.applications.map((app) => app.id) },
    store: Object.fromEntries(worksheet.proof.applications.map((app) => [app.id, app])),
  });
  if (checked.status !== 'checked') throw Error(`${planeOrder.join('/')}/${scale.kind}: ${checked.reason}`);
  return { program: checked.program, frame: nativeSectionProgramView(checked.program) };
}

describe('native task-order partition publication', () => {
  it('retains exact rule rows and conditional actions for all six plane orders in both locales and quantity conventions', () => {
    for (const order of ORDERS)
      for (const scale of SCALES) {
        const { program, frame } = current(order, scale);
        const root = frame.proof.applications.find((app) => app.id === frame.proof.root.app)!.outputs[frame.proof.root.output];
        expect(root).toMatchObject({ kind: 'section-area-sq', value: radFromInt(3600) });
        const triangle = frame.proof.applications.find(
          (app) => app.binding.kind === 'area.right-triangle' && app.binding.rightVertex === 'A',
        )!;
        expect(triangle.binding).toMatchObject({ triangle: ['A', 'A1', 'C'] });
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const raw = renderNativeSectionRules(frame.snapshot, frame.proof, createSectionRuleFragment(frame.snapshot, frame.proof));
          const published = publishNativeSectionProgram(program);
          if (published.status !== 'published') throw Error(`${order.join('/')}/${scale.kind}/${locale}: ${published.reason}`);
          const view = nativeSectionPublicationView(published.publication);
          const quantity = readNativeSectionRuleQuantityArtifact({
            quantity: frame.quantity,
            solution: view.solution,
            sourcePoints: frame.input.allPoints!,
            locale,
            areaSquared: radFromInt(3600),
          });
          if (quantity.status !== 'supported') throw Error(quantity.reason);
          expect(quantity.mathematical.answerTex).toBe('S = 60');
          expect(view.evidence.proof).toEqual(frame.proof);
          expect(view.evidence.names).toEqual(raw.rendered.names);
          expect(
            view.renderPlan.blocks.map((block) => block.applications.map((node) => [node.id, node.owner, node.role, node.introduces])),
          ).toEqual(raw.plan.blocks.map((block) => block.applications.map((node) => [node.id, node.owner, node.role, node.introduces])));
          expect(view.renderPlan.blocks.map((block) => block.applications.flatMap((node) => node.lines))).toEqual(
            quantity.mathematical.steps.map((step) => step.lines),
          );
          const audit = auditNativeSectionRuleArtifact({
            snapshot: frame.snapshot,
            proof: frame.proof,
            rendered: { names: view.evidence.names!, diagnostics: view.evidence.blocks },
            solution: view.solution,
            rulePlan: view.renderPlan,
            profile: NATIVE_SECTION_RULE_PROFILE,
            locale,
            quantityContext: { quantity: frame.quantity, sourcePoints: frame.input.allPoints! },
          });
          if (!audit.ok) throw Error(audit.reason);
          expect(audit.strictComplete).toBe(true);
          expect(audit.coverage.direct).toBe(audit.coverage.required);
          expect(audit.coverage.orderedPremiseRoles).toBe(frame.proof.applications.reduce((sum, app) => sum + app.premises.length, 0));
          expect(audit.derivation.gaps).toEqual([]);
          const selectedOutput = sectionOutputRef(triangle, 0);
          const selection = {
            program,
            publication: published.publication,
            applications: [triangle.id],
            selectedOutput,
            activeOutputs: [selectedOutput],
          };
          const requirements = nativeSectionRuleActionRequirements(selection);
          if (requirements.status !== 'supported') throw Error(requirements.reason);
          const action = presentNativeSectionRuleAction({
            ...selection,
            knownBoundary: requirements.requiredRefs,
            knownSources: requirements.requiredSources,
          });
          if (action.status !== 'audited') throw Error(action.reason);
          const actionView = nativeSectionRuleActionView(action.action);
          expect(actionView.publication).toBe(published.publication);
          expect(actionView.quantity).toEqual(frame.quantity);
          const parentRows = view.renderPlan.blocks
            .flatMap((block) => block.applications)
            .filter((node) => node.owner === triangle.id && node.role === 'output-0')
            .flatMap((node) => node.lines);
          expect(actionView.produced[0].formulas).toEqual(parentRows);
        }
      }
  }, 60_000);

  it('still rejects a changed literal row partition after task-order normalization', () => {
    const { program, frame } = current(ORDERS[0], SCALES[0]);
    const published = publishNativeSectionProgram(program);
    if (published.status !== 'published') throw Error(published.reason);
    const view = nativeSectionPublicationView(published.publication);
    const blocks = view.renderPlan.blocks.map((block, index) =>
      index
        ? block
        : {
            ...block,
            applications: block.applications.map((node, at) => (at ? node : { ...node, lines: [...node.lines, '0=0'] })),
          },
    );
    expect(stableKey(blocks)).not.toBe(stableKey(view.renderPlan.blocks));
    expect(
      auditNativeSectionRuleArtifact({
        snapshot: frame.snapshot,
        proof: frame.proof,
        solution: view.solution,
        rendered: { names: view.evidence.names!, diagnostics: view.evidence.blocks },
        rulePlan: { ...view.renderPlan, blocks },
        profile: NATIVE_SECTION_RULE_PROFILE,
        locale: 'ru',
      }),
    ).toMatchObject({ ok: false, reason: expect.stringContaining('lossy or changed row partition') });
  });
});
