/**
 * Parsing the built page. The build puts everything into one index.html, and both
 * post-processors — the packer and the artifact generator — need to extract the same
 * pieces from it.
 */

/**
 * Finds the single tag: the opening one is found by a regular expression, the closing one
 * by a string. It returns both the content and the boundaries, so that the block can be not
 * only read but also cut out.
 *
 * @returns {{ inner: string, start: number, end: number }}
 *   start — the start of the opening tag, end — the end of the closing one.
 */
export function tagBlock(source, openPattern, close) {
  const match = openPattern.exec(source);
  if (!match) throw new Error(`The tag ${openPattern} was not found in the build`);
  const innerStart = match.index + match[0].length;
  const innerEnd = source.indexOf(close, innerStart);
  if (innerEnd === -1) throw new Error(`${close} was not found in the build`);
  return { inner: source.slice(innerStart, innerEnd), start: match.index, end: innerEnd + close.length };
}

export function tagContent(source, openPattern, close) {
  return tagBlock(source, openPattern, close).inner;
}

/**
 * The page must be self-contained: not a single load from outside.
 * Otherwise it will not open without the internet and will not pass the hosting's security policy.
 */
export function assertSelfContained(page) {
  const external = [...page.matchAll(/(?:src|href)\s*=\s*["'](?!data:|#)([^"']+)["']/g)].map((m) => m[1]);
  if (external.length > 0) {
    throw new Error(`External resources remain: ${external.slice(0, 5).join(', ')}`);
  }
}

export const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
