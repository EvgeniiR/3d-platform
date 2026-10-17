/** Numeric rows project the checked school vocabulary; theorem wording stays with its rule template. */
import { radToTex, rootSumValue, rootValue, valueInContextTex } from '../../math/format';
import { radFromRat, type Rad } from '../../math/rad';
import { immutable, factKey, stableKey } from '../claim/identity';
import { schoolEvidenceKey, schoolPresentationGraph, schoolScalarKey } from '../claim/schoolPresentation';
import type {
  CheckedSchoolPresentation,
  SchoolDisplayValue,
  SchoolPresentationNode,
  SchoolScalarReference,
} from '../claim/schoolPresentationTypes';
import type { Claim, EvidenceRef } from '../claim/types';
import { signedSumTex, substitutedTerm, type SignedTerm } from '../helpers';
import type { SchoolAnswerDefinitionEvidence, SchoolNumericEquality, SchoolScalarAnswer, SchoolScalarText } from './schoolScalarTypes';
import { answerDefinitionsKey, packAnswerDefinitions, type AnswerDefinitions } from '../answerDefinitions';

const requireThat: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(`School scalar fragments: ${message}`);
};

/** The same closed numeric emitter feeds proof equalities and the answer definition closure. */
export function createSchoolScalarEmitter(checked: CheckedSchoolPresentation) {
  // Reject copied/forged checker outputs before reading any submitted metadata.
  const graph = schoolPresentationGraph(checked);
  const nodes = graph.applications;
  const claim = (ref: EvidenceRef): Claim => {
    const owner = checked.owners.get(ref.app),
      value = owner?.outputs[ref.output];
    requireThat(value && Number.isSafeInteger(ref.output) && ref.output >= 0 && factKey(value) === ref.fact, 'foreign evidence');
    requireThat(checked.coverage.has(schoolEvidenceKey(ref)), 'uncovered evidence');
    return value;
  };
  const scalar = (ref: Extract<SchoolScalarReference, { kind: 'literal' | 'term' }>): Rad => {
    const record = checked.scalars.get(schoolScalarKey(ref.slot));
    requireThat(
      record && record.valueKey === stableKey(record.value) && record.termCount === record.value.terms.length,
      'foreign scalar value',
    );
    if (ref.kind === 'literal') return record.value;
    requireThat(Number.isSafeInteger(ref.index) && ref.index >= 0 && ref.index < record.termCount, 'foreign scalar term');
    return { terms: [record.value.terms[ref.index]] };
  };
  const reference = (ref: SchoolScalarReference, factor = false): SchoolScalarText => {
    let tex: string,
      maxSummands = 1;
    const symbolUses: string[] = [];
    if (ref.kind === 'symbol') {
      const definition = checked.symbols.get(ref.symbol);
      requireThat(definition && definition.node === ref.node && nodes.has(ref.node), 'foreign scalar symbol');
      tex = ref.symbol;
      symbolUses.push(ref.symbol);
    } else if (ref.kind === 'literal' || ref.kind === 'term') {
      const value = scalar(ref);
      maxSummands = Math.max(1, value.terms.length);
      tex = factor ? valueInContextTex(value, 'factor') : radToTex(value);
    } else {
      const value = claim(ref.ref);
      if (ref.quantity === 'surface') {
        requireThat(value.kind === 'solid-surface-area', 'surface evidence kind');
        const total = rootSumValue(value.terms);
        tex = total.tex;
        maxSummands = Math.max(
          1,
          total.exact?.terms.length ?? value.terms.reduce((sum, term) => sum + Math.max(1, term.radicand.terms.length), 0),
        );
        if (factor) tex = `\\left(${tex}\\right)`;
      } else {
        let valueRad: Rad;
        if (value.kind === 'division') valueRad = value.t;
        else if (value.kind === 'directed-scale' || value.kind === 'parallel-triangles') valueRad = value.scale;
        else if (value.kind === 'angle') valueRad = value.value.cosSquared;
        else {
          requireThat('value' in value && typeof value.value === 'object' && 'terms' in value.value, 'scalar evidence kind');
          valueRad = value.value;
        }
        if (ref.quantity === 'positive-root') {
          requireThat(value.kind.endsWith('-sq'), 'positive root of a nonsquared quantity');
          const root = rootValue(valueRad);
          tex = root.tex;
          maxSummands = Math.max(1, root.exact?.terms.length ?? valueRad.terms.length);
          if (factor && root.exact) tex = valueInContextTex(root.exact, 'factor');
        } else {
          requireThat(!value.kind.endsWith('-sq'), 'squared evidence used as a measure');
          tex = factor ? valueInContextTex(valueRad, 'factor') : radToTex(valueRad);
          maxSummands = Math.max(1, valueRad.terms.length);
        }
      }
    }
    requireThat(maxSummands <= 2, 'numeric reference needs a checked continuation');
    return { tex, symbolUses, maxSummands, physicalRows: 1 };
  };
  const display = (value: SchoolDisplayValue): SchoolScalarText => {
    const refs = 'values' in value ? value.values : [value.value];
    const rendered = refs.map((ref) => reference(ref, value.kind === 'product' || value.kind === 'multiple'));
    const symbolUses = [...new Set(rendered.flatMap((part) => part.symbolUses))];
    let tex: string;
    const maxSummands =
      value.kind === 'sum'
        ? rendered.reduce((sum, part) => sum + part.maxSummands, 0)
        : Math.max(1, ...rendered.map((part) => part.maxSummands));
    switch (value.kind) {
      case 'scalar':
        tex = rendered[0].tex;
        break;
      case 'positive-root':
        tex = `\\sqrt{${rendered[0].tex}}`;
        break;
      case 'sum': {
        const terms: SignedTerm[] = refs.map((ref, at) =>
          ref.kind === 'literal' || ref.kind === 'term' ? substitutedTerm(scalar(ref)) : { tex: rendered[at].tex },
        );
        tex = signedSumTex(terms);
        break;
      }
      case 'product':
        tex = rendered.map((part) => part.tex).join('\\cdot ');
        break;
      case 'multiple':
      case 'weighted-root': {
        const coefficient = radFromRat(value.coefficient),
          body = value.kind === 'weighted-root' ? `\\sqrt{${rendered[0].tex}}` : rendered[0].tex;
        tex = value.coefficient.n === value.coefficient.d ? body : `${valueInContextTex(coefficient, 'factor')}\\cdot ${body}`;
        break;
      }
    }
    requireThat(maxSummands <= 2, 'numeric row exceeds two nested summands');
    return immutable({ tex, symbolUses, maxSummands, physicalRows: 1 });
  };
  const nodeValue = (node: SchoolPresentationNode): SchoolScalarText => {
    requireThat(nodes.get(node.id) === node, 'foreign presentation node');
    const metadata = checked.metadata.get(node.id);
    requireThat(metadata?.value && metadata.profile.kind === 'scalar', 'operation has no numeric value');
    // Core profiles count an evidence reference as one geometric operand. Its numeric
    // substitution can contain two terms; the emitter checks the actual nested envelope.
    const result = display(metadata.value);
    requireThat(
      metadata.profile.physicalRows === result.physicalRows &&
        stableKey(result.symbolUses) === stableKey([...new Set(metadata.symbolUses)]),
      'numeric row disagrees with checked metadata',
    );
    return result;
  };
  const equality = (node: SchoolPresentationNode): SchoolNumericEquality => {
    const value = nodeValue(node),
      metadata = checked.metadata.get(node.id)!;
    requireThat(metadata.symbolDefinitions.length === 1, 'node is not a numeric definition');
    const symbol = metadata.symbolDefinitions[0],
      definition = checked.symbols.get(symbol);
    requireThat(
      definition?.node === node.id && definition.owner === node.owner && stableKey(definition.value) === stableKey(metadata.value),
      'foreign numeric definition',
    );
    return immutable({
      id: `${node.id}:numeric`,
      symbol,
      uses: value.symbolUses,
      tex: `${symbol}=${value.tex}`,
      profile: { physicalRows: 1, maxSummands: value.maxSummands },
    });
  };
  const answer = (): SchoolScalarAnswer => {
    const root = checked.root,
      result = checked.results.get(schoolEvidenceKey(root));
    requireThat(result, 'root has no scalar result');
    const value = reference(result);
    requireThat(
      checked.completion.get(root.app) === checked.rootCompletion && graph.applications.has(checked.rootCompletion),
      'missing root completion',
    );
    return immutable({ root, rootCompletion: checked.rootCompletion, tex: value.tex, symbolUses: value.symbolUses });
  };
  return { claim, reference, nodeValue, equality, answer };
}

/** Only numeric ancestors of the completed answer enter the shared always-available definition card. */
export function buildSchoolAnswerDefinitions(checked: CheckedSchoolPresentation): {
  readonly answer: SchoolScalarAnswer;
  readonly definitions?: AnswerDefinitions;
  readonly evidence?: SchoolAnswerDefinitionEvidence;
} {
  const emitter = createSchoolScalarEmitter(checked),
    answer = emitter.answer();
  if (!answer.symbolUses.length) return { answer };
  const graph = schoolPresentationGraph(checked),
    needed = new Set<string>(),
    pending = [...answer.symbolUses];
  while (pending.length) {
    const symbol = pending.pop()!;
    if (needed.has(symbol)) continue;
    const definition = checked.symbols.get(symbol),
      node = definition && graph.applications.get(definition.node);
    requireThat(
      definition && node && (node.id === checked.rootCompletion || graph.ancestry.get(checked.rootCompletion)!.has(node.id)),
      'answer definition outside completed root ancestry',
    );
    needed.add(symbol);
    pending.push(...emitter.equality(node).uses);
  }
  const rows = checked.nodes
    .filter((node) => checked.metadata.get(node.id)!.symbolDefinitions.some((symbol) => needed.has(symbol)))
    .map(emitter.equality);
  const definitions = packAnswerDefinitions({ roots: answer.symbolUses, rows, unscaledAnswerTex: answer.tex });
  const evidence: SchoolAnswerDefinitionEvidence = immutable({
    root: checked.root,
    rootCompletion: checked.rootCompletion,
    symbolUses: answer.symbolUses,
    rows: definitions.blocks.flatMap((block) =>
      block.rows.map((row) => {
        const definition = checked.symbols.get(row.symbol)!,
          emitted = emitter.equality(graph.applications.get(definition.node)!);
        return {
          rowId: row.id,
          node: definition.node,
          owner: definition.owner,
          symbol: row.symbol,
          uses: row.uses,
          displayValueKey: stableKey(definition.value),
          profile: emitted.profile,
        };
      }),
    ),
    unscaledAnswerTex: answer.tex,
    definitionsKey: answerDefinitionsKey(definitions),
  });
  return { answer, definitions, evidence };
}
