/**
 * A fork of the proof is a place to try an attempt: whatever it writes is gone with it, whatever
 * it reads is what the proof had. The sweep runs the writing operations of an argument on a fork
 * of the proof of every task of the book and compares the proof with a copy taken before.
 */
import { describe, expect, it } from 'vitest';
import { displayName } from '../math/format';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { taskSolveInput } from '../tasks/taskSolveInput';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { radDiv, radFromInt } from '../math/rad';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import type { Pt } from './types';

const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const stateOf = (proof: SchoolProof): unknown => structuredClone((proof as unknown as { state: unknown }).state);
function boxProof(): SchoolProof {
  const built = sceneFromTemplate('box', { definition: 'edges', a: '3', b: '4', c: '12' });
  if (!built.ok) throw new Error(built.error);
  return new SchoolProof(built.scene, toSolvePoints(computeFigure(built.scene, resolveScene(built.scene))));
}

describe('a fork of the proof', () => {
  it('writes into its own state: the points, the facts and the letters of the attempt are gone with it', () => {
    const proof = boxProof();
    const [a, b, c] = proof.vertices;
    const before = proof.points.length;
    const fork = proof.fork();
    const foot = fork.footLine(b, a, c);
    expect(fork.points.length).toBeGreaterThan(before);
    expect(displayName(foot.foot.name)).toBe('H');
    expect(proof.points.length).toBe(before);
    // The same question gives the same answer, the same letter and the same steps again.
    const again = proof.fork().footLine(b, a, c);
    expect(displayName(again.foot.name)).toBe('H');
    expect(again.height.sq).toEqual(foot.height.sq);
    expect(again.steps.map((step) => step.title)).toEqual(foot.steps.map((step) => step.title));
  });

  it('reads what the proof had when it was forked', () => {
    const proof = boxProof();
    const [a, b, c] = proof.vertices;
    const known = proof.length(a, c);
    expect(proof.fork().length(a, c)).toBe(known);
    const middle = proof.divide(a, b, HALF, 'M');
    expect(proof.fork().divisionOf(middle)).toEqual(proof.divisionOf(middle));
    expect(proof.fork().divide(a, b, HALF, 'M')).toBe(middle);
    expect(proof.fork().divide(b, c, HALF, 'M').name).not.toBe(middle.name);
  });

  it('keeps what an adopted fork wrote, and the next attempt goes on from it', () => {
    const proof = boxProof();
    const [a, b, c] = proof.vertices;
    const fork = proof.fork();
    const middle = fork.divide(a, b, HALF, 'M');
    proof.adopt(fork);
    expect(proof.points).toContain(middle);
    expect(proof.fork().divide(b, c, HALF, 'M').name).not.toBe(middle.name);
    expect(proof.divisionOf(middle)).toBeDefined();
  });
});

/** The operations an argument writes with, applied to a handful of the proof's points. */
function attempt(proof: SchoolProof): void {
  const points: Pt[] = proof.points.slice(0, 9);
  const tried = (run: () => unknown): void => {
    try {
      run();
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
    }
  };
  points.forEach((p, i) => {
    const q = points[(i + 3) % points.length],
      r = points[(i + 5) % points.length];
    tried(() => proof.length(p, q));
    tried(() => proof.divide(p, q, HALF, 'M'));
    tried(() => proof.footLine(p, q, r));
    tried(() => proof.translate(p, q, r));
    tried(() => proof.planeMembership(r, [p, q, points[(i + 1) % points.length]]));
    tried(() => proof.addPoint(p.position, 'H'));
  });
}

describe('an attempt on a fork of the task book', () => {
  it('leaves the proof of every task as it was', () => {
    let proofs = 0,
      written = 0;
    for (const task of LIBRARY) {
      const loaded = loadLibraryTask(task);
      if (!loaded.ok) continue;
      const { scene, slots, statement } = loaded.loaded;
      const input = taskSolveInput({
        scene,
        scale: { kind: 'plain' },
        taskKind: task.kind,
        slots,
        statement: { mode: 'scene', edited: false, nodes: statement },
      });
      if (!input) continue;
      let proof: SchoolProof;
      try {
        proof = new SchoolProof(scene, input.allPoints);
      } catch (error) {
        if (error instanceof SchoolProofError) continue;
        throw error;
      }
      proofs += 1;
      const before = stateOf(proof);
      const fork = proof.fork();
      attempt(fork);
      if (
        JSON.stringify(stateOf(fork), (_, v) => (typeof v === 'bigint' ? `${v}` : v)) !==
        JSON.stringify(before, (_, v) => (typeof v === 'bigint' ? `${v}` : v))
      )
        written += 1;
      expect(stateOf(proof), task.id).toEqual(before);
    }
    expect(proofs).toBeGreaterThan(100);
    // The attempt does write: a sweep over forks that wrote nothing would prove nothing.
    expect(written).toBe(proofs);
  }, 120_000);
});
