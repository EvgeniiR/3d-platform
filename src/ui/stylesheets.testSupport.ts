import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

function sheets(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return name === 'vendor' ? [] : sheets(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

/**
 * Every stylesheet of the application as one text: the global `styles.css` first, then the
 * stylesheets the components import. A test that asks what a rule says asks the whole, since
 * which file a rule lives in is a matter of ownership, not of meaning.
 */
export function applicationStyles(): string {
  const global = resolve('src/styles.css');
  const others = sheets(resolve('src')).filter((path) => path !== global);
  return [global, ...others.sort()].map((path) => readFileSync(path, 'utf8')).join('\n');
}
