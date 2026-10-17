import type { DimensionPower, MeasureScale } from '../math/dimension';

/** Transient answer display data. Numeric truth belongs to the producing family's checker. */
export interface AnswerDefinitionRow {
  readonly id: string;
  readonly symbol: string;
  readonly uses: readonly string[];
  readonly tex: string;
}

export interface AnswerDefinitionBlock {
  readonly id: string;
  readonly rows: readonly AnswerDefinitionRow[];
}

export interface AnswerDefinitions {
  readonly version: 1;
  readonly roots: readonly string[];
  readonly blocks: readonly AnswerDefinitionBlock[];
  readonly unscaledAnswerTex: string;
  readonly scale: null | { readonly measure: MeasureScale; readonly power: DimensionPower };
}

/** Derived by the family checker/renderer, including additive expressions nested inside a term. */
export interface AnswerDefinitionProfile {
  readonly physicalRows: number;
  readonly maxSummands: number;
}

export interface AnswerDefinitionDraft {
  readonly roots: readonly string[];
  readonly rows: readonly (AnswerDefinitionRow & { readonly profile: AnswerDefinitionProfile })[];
  readonly unscaledAnswerTex: string;
}

export interface AnswerDefinitionIssue {
  readonly code: 'shape' | 'duplicate' | 'missing' | 'order' | 'unused';
  readonly path: string;
  readonly message: string;
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const name = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const names = (value: unknown): value is string[] => Array.isArray(value) && value.every(name);

function validScale(value: unknown): boolean {
  if (value === null) return true;
  if (!object(value) || ![1, 2, 3].includes(value.power as number) || !object(value.measure)) return false;
  const measure = value.measure;
  return (
    (measure.kind === 'symbol' && measure.symbol === 'a') ||
    (measure.kind === 'unit' && ['mm', 'cm', 'dm', 'm'].includes(measure.unit as string))
  );
}

/** Shape, ordering and declared dependency closure only; does not interpret or certify TeX. */
export function inspectAnswerDefinitions(definitions: unknown): readonly AnswerDefinitionIssue[] {
  const issues: AnswerDefinitionIssue[] = [];
  const issue = (code: AnswerDefinitionIssue['code'], path: string, message: string): void => {
    issues.push({ code, path, message });
  };
  if (!object(definitions)) return [{ code: 'shape', path: '', message: 'Expected answer definitions.' }];
  if (definitions.version !== 1) issue('shape', 'version', 'Expected version 1.');
  if (!name(definitions.unscaledAnswerTex)) issue('shape', 'unscaledAnswerTex', 'Expected a nonempty answer.');
  if (!validScale(definitions.scale)) issue('shape', 'scale', 'Expected null or a nontrivial measure scale.');
  if (!names(definitions.roots) || definitions.roots.length === 0) issue('shape', 'roots', 'Expected nonempty root symbols.');
  else if (new Set(definitions.roots).size !== definitions.roots.length) issue('duplicate', 'roots', 'Repeated root symbol.');
  if (!Array.isArray(definitions.blocks) || definitions.blocks.length === 0) {
    issue('shape', 'blocks', 'Expected nonempty definition blocks.');
    return issues;
  }
  const blockIds = new Set<string>();
  const rowIds = new Set<string>();
  const symbols = new Map<string, { row: AnswerDefinitionRow; path: string; index: number }>();
  let index = 0;
  definitions.blocks.forEach((block: unknown, b: number) => {
    const path = `blocks[${b}]`;
    if (!object(block) || !name(block.id) || !Array.isArray(block.rows)) {
      issue('shape', path, 'Expected a named block of rows.');
      return;
    }
    if (blockIds.has(block.id)) issue('duplicate', `${path}.id`, 'Repeated block ID.');
    blockIds.add(block.id);
    if (block.rows.length < 1 || block.rows.length > 9) issue('shape', `${path}.rows`, 'A block contains one to nine rows.');
    block.rows.forEach((row: unknown, r: number) => {
      const rowPath = `${path}.rows[${r}]`;
      if (!object(row) || !name(row.id) || !name(row.symbol) || !name(row.tex) || !names(row.uses)) {
        issue('shape', rowPath, 'Expected a named numeric equality with declared dependencies.');
        return;
      }
      if (rowIds.has(row.id)) issue('duplicate', `${rowPath}.id`, 'Repeated row ID.');
      rowIds.add(row.id);
      if (new Set(row.uses).size !== row.uses.length) issue('duplicate', `${rowPath}.uses`, 'Repeated dependency.');
      if (symbols.has(row.symbol)) issue('duplicate', `${rowPath}.symbol`, 'Repeated definition of a symbol.');
      else
        symbols.set(row.symbol, { row: { id: row.id, symbol: row.symbol, tex: row.tex, uses: row.uses }, path: rowPath, index: index++ });
    });
  });
  for (const entry of symbols.values()) {
    for (const use of entry.row.uses) {
      const dependency = symbols.get(use);
      if (!dependency) issue('missing', `${entry.path}.uses`, `Missing definition: ${use}.`);
      else if (dependency.index >= entry.index) issue('order', `${entry.path}.uses`, `Definition must precede its use: ${use}.`);
    }
  }
  if (names(definitions.roots)) {
    const needed = new Set<string>();
    const pending = [...definitions.roots];
    while (pending.length) {
      const symbol = pending.pop()!;
      if (needed.has(symbol)) continue;
      needed.add(symbol);
      const entry = symbols.get(symbol);
      if (entry) pending.push(...entry.row.uses);
      else issue('missing', 'roots', `Missing definition in root closure: ${symbol}.`);
    }
    for (const [symbol, entry] of symbols)
      if (!needed.has(symbol)) issue('unused', entry.path, 'Definition is outside the answer closure.');
  }
  return issues;
}

/**
 * Packs already family-checked rows. Profiles are assertions from that checker, not evidence that
 * arbitrary TeX is correct. No arithmetic, parsing, proof replay or total-row admission limit lives here.
 * Independent rows and dependency visits use code-point symbol order, regardless of draft row order.
 */
export function packAnswerDefinitions(draft: AnswerDefinitionDraft): AnswerDefinitions {
  const rows = new Map<string, AnswerDefinitionRow>();
  const ids = new Set<string>();
  for (const row of draft.rows) {
    if (!name(row.id) || !name(row.symbol) || !name(row.tex) || !names(row.uses)) throw new Error('Invalid answer definition row.');
    if (rows.has(row.symbol) || ids.has(row.id)) throw new Error('Duplicate answer definition.');
    if (
      row.profile.physicalRows !== 1 ||
      !Number.isInteger(row.profile.maxSummands) ||
      row.profile.maxSummands < 0 ||
      row.profile.maxSummands > 2
    )
      throw new Error('Answer definition profile exceeds one row or two nested summands.');
    ids.add(row.id);
    rows.set(row.symbol, row);
  }
  const ordered: AnswerDefinitionRow[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  for (const symbol of [...rows.keys()].sort()) {
    const pending = [{ symbol, finish: false }];
    while (pending.length) {
      const next = pending.pop()!;
      if (next.finish) {
        const row = rows.get(next.symbol)!;
        ordered.push(Object.freeze({ id: row.id, symbol: row.symbol, uses: Object.freeze([...row.uses]), tex: row.tex }));
        state.set(next.symbol, 'done');
        continue;
      }
      if (state.get(next.symbol) === 'done') continue;
      if (state.get(next.symbol) === 'visiting') throw new Error('Cyclic answer definitions.');
      const row = rows.get(next.symbol);
      if (!row) throw new Error(`Missing answer definition: ${next.symbol}.`);
      state.set(next.symbol, 'visiting');
      pending.push({ symbol: next.symbol, finish: true });
      for (const use of [...row.uses].sort().reverse()) pending.push({ symbol: use, finish: false });
    }
  }
  const blocks: AnswerDefinitionBlock[] = [];
  for (let i = 0; i < ordered.length; i += 9)
    blocks.push(Object.freeze({ id: `answer-definitions-${blocks.length + 1}`, rows: Object.freeze(ordered.slice(i, i + 9)) }));
  const result: AnswerDefinitions = Object.freeze({
    version: 1,
    roots: Object.freeze([...draft.roots]),
    blocks: Object.freeze(blocks),
    unscaledAnswerTex: draft.unscaledAnswerTex,
    scale: null,
  });
  const issues = inspectAnswerDefinitions(result);
  if (issues.length) throw new Error(issues.map((issue) => `${issue.path}: ${issue.message}`).join(' '));
  return result;
}

/** Content identity, not a proof or hash. Scale is accounted for by the final answer's own TeX. */
export function answerDefinitionsKey(definitions: AnswerDefinitions): string {
  return JSON.stringify([
    definitions.unscaledAnswerTex,
    definitions.roots,
    definitions.blocks.flatMap((block) => block.rows.map((row) => [row.id, row.symbol, row.uses, row.tex])),
  ]);
}
