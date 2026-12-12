import katex from 'katex';

export interface ReferenceRange {
  from: number;
  to: number;
  id: number;
}

/** Reference ids are internal small integers. Keep KaTeX's ordinary trust boundary for every command in the source. */
export function linkedFormula(
  tex: string,
  format: (source: string) => string,
  displayMode: boolean,
  ranges?: readonly ReferenceRange[],
): string {
  const options = { throwOnError: false, displayMode, strict: false } as const;
  const original = katex.renderToString(format(tex), options);
  if (!ranges?.length || original.includes('katex-error') || /\\(?:html|href|url|includegraphics|[egx]?def|let|newcommand)/.test(tex))
    return original;
  let linked = '';
  let cursor = 0;
  const ids = new Set<string>();
  for (const { from, to, id } of ranges) {
    if (from < cursor || to <= from || to > tex.length || !Number.isSafeInteger(id)) return original;
    ids.add(String(id));
    // In AB² the superscript belongs to B. Enclosing AB alone would reattach it to the group.
    const end = to + (/^\^(?:\{[-+]?\d+\}|\d)/.exec(tex.slice(to))?.[0].length ?? 0);
    linked += tex.slice(cursor, from) + `\\htmlData{solution-ref=${id}}{${tex.slice(from, end)}}`;
    cursor = end;
  }
  try {
    const drawing = katex.renderToString(format(linked + tex.slice(cursor)), {
      ...options,
      trust: (context) =>
        context.command === '\\htmlData' &&
        Object.keys(context.attributes).length === 1 &&
        ids.has(context.attributes['data-solution-ref']),
    });
    // Grouping a run of letters must never change a formula (e.g. an unbraced argument).
    // Keep the untouched MathML, including the TeX copied by readers and assistive tools.
    const split = '<span class="katex-html"';
    const visual = drawing.indexOf(split);
    const source = original.indexOf(split);
    const math = (html: string) => html.slice(0, html.indexOf('<annotation')).replace(/<\/?mrow>/g, '');
    if (visual >= 0 && source >= 0 && math(original) === math(drawing)) return original.slice(0, source) + drawing.slice(visual);
  } catch {
    // A valid teacher formula can use TeX syntax that cannot be wrapped.
  }
  return original;
}
