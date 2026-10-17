/** Numeric answer closures project checked scalar definitions, never geometric proof dependencies. */
import { radEq } from '../../math/rad';
import { answerDefinitionsKey, packAnswerDefinitions, type AnswerDefinitionDraft, type AnswerDefinitions } from '../answerDefinitions';
import { immutable, stableKey } from '../claim/identity';
import { signedSumTex, substitutedTerm, type SignedTerm } from '../helpers';
import type { CoordinateAnswerDefinitionEvidence, CoordinateAnswerDefinitionRowEvidence } from './answerDefinitionTypes';
import { coordinateScalarKey } from './presentationScalars';
import type { CheckedCoordinatePresentation, CoordinatePresentationNode, CoordinateScalarReference } from './presentationTypes';
import type { CheckedCoordinateProof } from './types';

export type CoordinateScalarDisplayNames = ReadonlyMap<string, { readonly tex: string; readonly plain: string }>;
type NumericRow = AnswerDefinitionDraft['rows'][number];
const requireThat: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw new Error(`Coordinate answer definitions: ${message}`);
};

function scalarEquality(
  presentation: CheckedCoordinatePresentation,
  node: CoordinatePresentationNode,
  names: CoordinateScalarDisplayNames,
  nodes: ReadonlyMap<string, CoordinatePresentationNode>,
): NumericRow {
  const payload = node.payload;
  requireThat(payload.kind !== 'operation', 'an operation is not a numeric definition');
  requireThat(nodes.get(node.id) === node, 'foreign definition node');
  const metadata = presentation.metadata.get(node.id);
  requireThat(metadata && metadata.symbolDefinitions.length === 1, 'missing scalar definition metadata');
  const symbol = metadata.symbolDefinitions[0],
    definition = presentation.symbols.get(symbol),
    slotKey = coordinateScalarKey(payload.slot),
    record = presentation.scalars.get(slotKey);
  requireThat(definition && record, 'missing retained scalar value');
  requireThat(
    definition.node === node.id &&
      definition.owner === node.owner &&
      payload.slot.owner === node.owner &&
      coordinateScalarKey(definition.slot) === slotKey &&
      coordinateScalarKey(record.slot) === slotKey &&
      record.termCount === record.value.terms.length &&
      record.valueKey === stableKey(record.value),
    'foreign scalar owner or value',
  );
  const name = (id: string) => {
    const value = names.get(id);
    requireThat(value, 'missing existing scalar display name');
    return value.tex;
  };
  const previous = payload.kind === 'scalar-prefix' ? payload.previous : payload.prefix;
  const uses: string[] = [],
    refs: CoordinateScalarReference[] = [];
  let priorSymbol: string | undefined;
  if (previous !== null) {
    const priorNode = nodes.get(previous),
      priorMetadata = presentation.metadata.get(previous);
    requireThat(priorNode?.payload.kind === 'scalar-prefix' && priorMetadata?.symbolDefinitions.length === 1, 'missing prefix predecessor');
    priorSymbol = priorMetadata.symbolDefinitions[0];
    const prior = presentation.symbols.get(priorSymbol);
    requireThat(
      prior &&
        prior.node === previous &&
        prior.owner === node.owner &&
        coordinateScalarKey(prior.slot) === slotKey &&
        coordinateScalarKey(priorNode.payload.slot) === slotKey,
      'foreign prefix predecessor',
    );
    requireThat(
      prior.prefixEnd === (payload.kind === 'scalar-prefix' ? payload.prefixEnd - 1 : record.termCount),
      'partial prefix predecessor',
    );
    uses.push(priorSymbol);
    refs.push({ kind: 'symbol', slot: payload.slot, symbol: priorSymbol, node: previous });
  }
  let rhs: string;
  if (payload.kind === 'scalar-prefix') {
    requireThat(
      definition.kind === 'prefix' &&
        definition.prefixEnd === payload.prefixEnd &&
        payload.prefixEnd >= 2 &&
        payload.prefixEnd <= record.termCount &&
        (previous !== null || payload.prefixEnd === 2),
      'invalid canonical term coverage',
    );
    if (previous === null) refs.push({ kind: 'term', slot: payload.slot, index: 0 });
    refs.push({ kind: 'term', slot: payload.slot, index: payload.prefixEnd - 1 });
    const terms: SignedTerm[] =
      previous === null
        ? record.value.terms.slice(0, 2).map((term) => substitutedTerm({ terms: [term] }))
        : [{ tex: name(priorSymbol!) }, substitutedTerm({ terms: [record.value.terms[payload.prefixEnd - 1]] })];
    rhs = signedSumTex(terms);
  } else {
    requireThat(definition.kind === 'alias' && definition.prefixEnd === record.termCount && priorSymbol, 'incomplete scalar alias');
    const alias = presentation.aliases.get(slotKey);
    requireThat(
      alias?.symbol === symbol && alias.node === node.id && coordinateScalarKey(alias.slot) === slotKey,
      'foreign completed alias',
    );
    rhs = name(priorSymbol);
  }
  const profile = { rows: [{ summands: refs.length, scalars: refs }], physicalRows: 1, maxSummands: refs.length };
  requireThat(
    stableKey(profile) === stableKey(metadata.profile) && stableKey(uses) === stableKey(metadata.symbolUses),
    'altered checked row profile',
  );
  return immutable({
    id: `${node.id}:numeric`,
    symbol,
    uses,
    tex: `${name(symbol)}=${rhs}`,
    profile: { physicalRows: metadata.profile.physicalRows, maxSummands: metadata.profile.maxSummands },
  });
}

/** One retained node index serves both the proof and answer's numeric equality branches. */
export function createCoordinateScalarEquality(presentation: CheckedCoordinatePresentation, names: CoordinateScalarDisplayNames) {
  const nodes = new Map(presentation.nodes.map((node) => [node.id, node]));
  return (node: CoordinatePresentationNode): NumericRow => scalarEquality(presentation, node, names, nodes);
}

/** A single-row convenience entry point, sharing the same numeric emitter. */
export function coordinateScalarEquality(
  presentation: CheckedCoordinatePresentation,
  node: CoordinatePresentationNode,
  names: CoordinateScalarDisplayNames,
): NumericRow {
  return createCoordinateScalarEquality(presentation, names)(node);
}

export function buildCoordinateAnswerDefinitions(
  proof: CheckedCoordinateProof,
  presentation: CheckedCoordinatePresentation,
  answer: { readonly tex: string; readonly symbolUses: readonly string[] },
  names: CoordinateScalarDisplayNames,
): { readonly definitions?: AnswerDefinitions; readonly evidence?: CoordinateAnswerDefinitionEvidence } {
  const nodes = new Map(presentation.nodes.map((node) => [node.id, node])),
    emit = createCoordinateScalarEquality(presentation, names);
  const root = proof.candidate.root,
    rootApp = proof.applications.find((app) => app.id === root.app),
    rootCompletion = presentation.completion.get(root.app),
    completion = rootCompletion ? nodes.get(rootCompletion) : undefined;
  requireThat(
    root.kind === 'area' &&
      rootApp?.output.kind === 'area' &&
      rootApp.source === proof.source.fingerprint &&
      rootApp.output.squared === proof.value.squared &&
      radEq(rootApp.output.squared, proof.value.squared),
    'wrong retained area root',
  );
  requireThat(
    rootCompletion &&
      completion?.owner === root.app &&
      completion.payload.kind === 'operation' &&
      (completion.payload.phase === 'whole' || completion.payload.phase === 'completion'),
    'root completion does not match the proof root',
  );
  const slot = { owner: root.app, kind: proof.value.exact === null ? 'area.squared' : 'root.exact' } as const;
  const alias = presentation.aliases.get(coordinateScalarKey(slot));
  const expected = alias ? [alias.symbol] : [];
  requireThat(stableKey(answer.symbolUses) === stableKey(expected), 'answer aliases do not match the retained root branch');
  const value = presentation.scalars.get(coordinateScalarKey(slot));
  requireThat(
    value && value.value === (proof.value.exact ?? proof.value.squared) && radEq(value.value, proof.value.exact ?? proof.value.squared),
    'root scalar belongs to another proof',
  );
  if (!expected.length) return {};
  const needed = new Set<string>(),
    visiting = new Set<string>(),
    ordered: string[] = [];
  const pending = expected.map((symbol) => ({ symbol, finish: false }));
  while (pending.length) {
    const next = pending.pop()!;
    if (next.finish) {
      visiting.delete(next.symbol);
      needed.add(next.symbol);
      ordered.push(next.symbol);
      continue;
    }
    if (needed.has(next.symbol)) continue;
    requireThat(!visiting.has(next.symbol), 'cyclic numeric definitions');
    const definition = presentation.symbols.get(next.symbol),
      node = definition && nodes.get(definition.node);
    requireThat(
      definition && node && node.owner === root.app && coordinateScalarKey(definition.slot) === coordinateScalarKey(slot),
      'definition belongs to another root or slot',
    );
    const row = emit(node);
    visiting.add(next.symbol);
    pending.push({ symbol: next.symbol, finish: true });
    for (const symbol of [...row.uses].reverse()) pending.push({ symbol, finish: false });
  }
  const rows = ordered.map((symbol) => emit(nodes.get(presentation.symbols.get(symbol)!.node)!));
  const definitions = packAnswerDefinitions({ roots: answer.symbolUses, unscaledAnswerTex: answer.tex, rows });
  const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
  const evidenceRows: CoordinateAnswerDefinitionRowEvidence[] = definitions.blocks.flatMap((block) =>
    block.rows.map((row) => {
      const definition = presentation.symbols.get(row.symbol)!;
      requireThat(bySymbol.has(row.symbol), 'packed row is outside numeric closure');
      return {
        rowId: row.id,
        symbol: row.symbol,
        uses: row.uses,
        node: definition.node,
        slot: definition.slot,
        slotKey: coordinateScalarKey(definition.slot),
        valueKey: presentation.scalars.get(coordinateScalarKey(definition.slot))!.valueKey,
        profile: presentation.metadata.get(definition.node)!.profile,
      };
    }),
  );
  return {
    definitions,
    evidence: immutable({
      root,
      rootCompletion,
      symbolUses: answer.symbolUses,
      rows: evidenceRows,
      unscaledAnswerTex: answer.tex,
      definitionsKey: answerDefinitionsKey(definitions),
    }),
  };
}
