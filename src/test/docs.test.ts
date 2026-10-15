import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceFilesIn } from './sourceFiles';

/**
 * The documents refer to each other, to decision numbers and to files of the repository. A
 * reference that points nowhere costs the reader of an agent's context, so they are checked.
 */

const ROOT = resolve('.');

function read(file: string): string {
  return readFileSync(file, 'utf8');
}

function filesUnder(directory: string, extension: RegExp): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = resolve(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path, extension) : extension.test(name) ? [path] : [];
  });
}

const DOCUMENTS = [resolve('AGENTS.md'), resolve('README.md'), ...filesUnder(resolve('docs'), /\.md$/)];
const ADR = read(resolve('docs/adr.md'));
const RESERVED = 'These numbers are reserved and never reused:';

/** The decision numbers with an entry, and the retired ones the record lists as reserved. */
function decisions(): { entries: Set<string>; retired: Set<string> } {
  const entries = new Set([...ADR.matchAll(/^## (D-\d{3})\./gm)].map((match) => match[1]));
  const reserved = ADR.split('\n\n').find((paragraph) => paragraph.startsWith(RESERVED)) ?? '';
  return { entries, retired: new Set(reserved.match(/D-\d{3}/g) ?? []) };
}

/** The reserved paragraph names the retired numbers; that listing is not a citation of them. */
function withoutReservedList(text: string): string {
  return text
    .split('\n\n')
    .filter((paragraph) => !paragraph.startsWith(RESERVED))
    .join('\n\n');
}

function cited(file: string): string[] {
  const text = file === resolve('docs/adr.md') ? withoutReservedList(read(file)) : read(file);
  return [...text.matchAll(/\bD-\d{3}\b/g)].map((match) => match[0]);
}

describe('the decision numbers', () => {
  const { entries, retired } = decisions();

  it('have an entry or a place in the reserved list, with no gap in between', () => {
    const highest = Math.max(...[...entries, ...retired].map((id) => Number(id.slice(2))));
    const missing: string[] = [];
    for (let n = 1; n <= highest; n++) {
      const id = `D-${String(n).padStart(3, '0')}`;
      if (!entries.has(id) && !retired.has(id)) missing.push(id);
    }
    expect(missing, 'a number is either an entry or listed as retired in docs/adr.md').toEqual([]);
    expect(
      [...entries].filter((id) => retired.has(id)),
      'an entry cannot also be retired',
    ).toEqual([]);
  });

  it('are cited only where an entry exists', () => {
    const sources = [...sourceFilesIn(resolve('src')), ...sourceFilesIn(resolve('server')), ...filesUnder(resolve('src'), /\.css$/)];
    const unknown: string[] = [];
    for (const file of [...sources, ...DOCUMENTS]) {
      for (const id of new Set(cited(file))) {
        if (!entries.has(id)) unknown.push(`${relative(ROOT, file)}: ${id}${retired.has(id) ? ' (retired)' : ''}`);
      }
    }
    expect(unknown).toEqual([]);
  });
});

/** The anchor GitHub gives a heading: lower case, punctuation dropped, spaces to hyphens. */
function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

function anchorsIn(file: string): Set<string> {
  return new Set([...read(file).matchAll(/^#{1,6} (.+)$/gm)].map((match) => anchorOf(match[1])));
}

/** A repository path written in code font: rooted at a top-level directory, not a pattern. */
const REPOSITORY_PATH = /`((?:src|server|docs|e2e|infra|scripts|public)\/[^\s`*<>{}|]+)`/g;

describe('the documents', () => {
  it('link only to files and headings that exist', () => {
    const broken: string[] = [];
    for (const file of DOCUMENTS) {
      for (const match of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = match[1];
        if (/^(?:[a-z]+:|\/)/i.test(target)) continue;
        const [path, anchor] = target.split('#');
        const destination = path === '' ? file : resolve(dirname(file), path);
        if (!existsSync(destination)) {
          broken.push(`${relative(ROOT, file)}: ${target}`);
        } else if (anchor && destination.endsWith('.md') && !anchorsIn(destination).has(anchor)) {
          broken.push(`${relative(ROOT, file)}: ${target} (no such heading)`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it('name repository paths that exist', () => {
    const missing: string[] = [];
    for (const file of DOCUMENTS) {
      for (const match of read(file).matchAll(REPOSITORY_PATH)) {
        const path = match[1].replace(/[.,;:]+$/, '');
        // A path with a line number or a trailing glob-like tail is checked up to the file.
        if (!existsSync(resolve(path.replace(/:\d+$/, '')))) missing.push(`${relative(ROOT, file)}: ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
