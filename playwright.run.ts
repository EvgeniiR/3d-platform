/*
 * Where one browser run builds, serves and writes. Everything lives under `.runs/<name>/`, and
 * `E2E_RUN=<name>` is the only thing a parallel run sets: two runs in one working tree would
 * otherwise share a preview port, a build directory (a clobbered bundle fails nothing, the suite
 * just checks something it did not build) and a folder of failure artifacts.
 * Without the variable the run is called `default`. See docs/testing/automation.md.
 */
import { createHash } from 'node:crypto';

/** The root of every run's files; gitignored and skipped by the dev server's file watcher. */
export const RUNS_DIR = '.runs';

export interface RunPaths {
  name: string;
  port: string;
  /** Production-shaped build of the application the run serves. */
  buildDir: string;
  /** Screenshots, traces and other artifacts of failed tests. */
  outputDir: string;
}

/**
 * @param suffix names the suite inside the run (the cloud one builds a different bundle).
 * @param defaultPort the port of the unnamed run; a named one hashes into 4200-4999.
 */
export function runPaths(suffix: string, defaultPort: string): RunPaths {
  const name = process.env.E2E_RUN || 'default';
  if (!/^[\w.-]+$/.test(name)) throw new Error(`E2E_RUN must be a plain name (letters, digits, - _ .), got «${name}»`);
  const port = process.env.E2E_RUN
    ? String(
        4200 +
          (createHash('sha1')
            .update(name + suffix)
            .digest()
            .readUInt32BE(0) %
            800),
      )
    : defaultPort;
  const dir = `${RUNS_DIR}/${name}`;
  const paths = { name, port, buildDir: `${dir}/dist${suffix}`, outputDir: `${dir}/results${suffix}` };
  // The build script and the specs that open the bundle from disk read the directory from here;
  // workers are forked after the configuration loads, so they inherit it.
  process.env.E2E_BUILD_DIR = paths.buildDir;
  return paths;
}
