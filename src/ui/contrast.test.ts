import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { color, contrast, tokens, type Theme } from './themeTokens.testSupport';

/**
 * The legibility guard of the classroom.
 *
 * Meaningful text explains the next step, and both the pupil in the back row and the teacher
 * at the projector have to see it. What is checked is not «looks nice» but the measurable:
 * WCAG contrast for ordinary text of at least 4.5:1, and 3:1 for a border or a line that
 * carries meaning. Every pair is checked on both themes: a pair tuned on one of them is
 * exactly what the other one breaks.
 */

const css = readFileSync(fileURLToPath(new URL('../styles.css', import.meta.url)), 'utf-8');

const THEMES: Theme[] = ['light', 'dark'];

/** Text on a surface, both given as tokens. */
const text = (theme: Theme, ink: string, surface: string): number => contrast(color(ink, theme), color(surface, theme));

describe.each(THEMES)('text contrast — %s theme', (theme) => {
  const surfaces = ['--panel', '--panel-soft', '--bg'];

  it('primary and meaningful secondary text pass AA on every surface of the platform', () => {
    for (const surface of surfaces) {
      expect(text(theme, '--text', surface), surface).toBeGreaterThanOrEqual(4.5);
      expect(text(theme, '--text-secondary', surface), surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('decorative captions pass AA on the panels where they are used', () => {
    // The page background never carries this token: only the panels themselves lie there.
    for (const surface of ['--panel', '--panel-soft']) {
      expect(text(theme, '--text-decorative', surface), surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('what stands on a solid accent reads, at rest and under the pointer', () => {
    // A primary button, the chosen tool, the active segment. White on the dark theme's light
    // accent was 2.7:1 — every “Solve” of the dark board.
    expect(text(theme, '--on-accent', '--accent')).toBeGreaterThanOrEqual(4.5);
    expect(text(theme, '--on-accent', '--accent-hover')).toBeGreaterThanOrEqual(4.5);
  });

  it('text on a tinted state fill reads', () => {
    for (const [ink, surface] of [
      ['--accent-strong', '--accent-soft'],
      // The text of the active solution step, which stands on the accent's soft fill.
      ['--text', '--accent-soft'],
      ['--accent', '--panel'],
      ['--danger-strong', '--danger-soft'],
      ['--warn', '--warn-soft'],
      ['--warn', '--panel'],
      ['--ok', '--panel'],
      ['--danger', '--panel'],
      ['--toast-text', '--toast'],
    ]) {
      expect(text(theme, ink, surface), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the favourite mark in the taskbook stands out as an icon', () => {
    // A star, not text: the 3:1 of a graphical object.
    expect(text(theme, '--mark', '--panel')).toBeGreaterThanOrEqual(3);
  });

  it('a word of the statement reads on the fill of every kind and every state of token', () => {
    // A token is filled by the kind of object it stands for, by the accent of the solution,
    // or by its state, while its text stays the ordinary one. Every fill is checked: the
    // dark theme first shipped with the light fills under light text, at 1.07:1.
    const fills = [...tokens(theme).keys()].filter((name) => /^--token-[a-z]+$/.test(name) && name !== '--token-press');
    expect(fills.length).toBeGreaterThanOrEqual(7);
    for (const fill of [...fills, '--cue-a-soft', '--cue-b-soft', '--cue-result-soft']) {
      expect(text(theme, '--text', fill), fill).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the accent of a statement token is carried by its border too, not by the fill alone', () => {
    // The fills differ from one another only slightly; what says which object this is, at
    // the back of the class, is the border — visible on its own fill and on the panel.
    for (const [accent, soft] of [['--cue-a', '--cue-a-soft'], ['--cue-b', '--cue-b-soft'], ['--cue-result', '--cue-result-soft']]) {
      expect(text(theme, accent, soft), accent).toBeGreaterThanOrEqual(3);
      expect(text(theme, accent, '--panel'), accent).toBeGreaterThanOrEqual(3);
    }
  });

  it('a label over the drawing reads on its veil, whatever colour it wears', () => {
    // The veil is translucent: laid over the canvas at the default label opacity it is the
    // lightest (light theme) or darkest (dark) it gets, and the letters must hold on it.
    const veil = color('--label-veil', theme, '--scene-surface', 0.88);
    for (const ink of ['--label-text', '--label-aux', '--label-measure', '--cue-a', '--cue-b', '--cue-result', '--cue-aux', '--cue-focus']) {
      expect(contrast(color(ink, theme), veil), ink).toBeGreaterThanOrEqual(4.5);
    }
    // The axis letters stand on the canvas itself, with no veil under them.
    expect(text(theme, '--label-axis', '--scene-surface')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color('--label-preview-text', theme), color('--label-preview', theme, '--scene-surface'))).toBeGreaterThanOrEqual(4.5);
  });

  it('a control floating over a drawing reads through its own surface', () => {
    for (const surface of ['--overlay']) {
      const fill = color(surface, theme, '--scene-surface');
      expect(contrast(color('--text', theme), fill), surface).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color('--text-secondary', theme), fill), surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the teacher\'s chalk reads on the canvas', () => {
    expect(text(theme, '--ink-pen', '--scene-surface')).toBeGreaterThanOrEqual(4.5);
    const note = color('--ink-note', theme, '--scene-surface');
    expect(contrast(color('--ink-note-text', theme), note)).toBeGreaterThanOrEqual(4.5);
    expect(text(theme, '--on-ink-marker', '--ink-marker-tool')).toBeGreaterThanOrEqual(4.5);
  });

  it('the sketch keeps its pencil legible on its paper', () => {
    for (const ink of ['--sketch-ink', '--sketch-dot', '--sketch-blob-label', '--sketch-accent']) {
      expect(text(theme, ink, '--sketch-paper'), ink).toBeGreaterThanOrEqual(4.5);
    }
    // The sepia draws the plane cloud and the grid: a line, not text.
    expect(text(theme, '--sketch-sepia', '--sketch-paper')).toBeGreaterThanOrEqual(3);
  });

  it('the lesson\'s own marks read', () => {
    expect(text(theme, '--practice-choice-text', '--practice-choice')).toBeGreaterThanOrEqual(4.5);
    expect(text(theme, '--practice-done', '--practice-done-soft')).toBeGreaterThanOrEqual(4.5);
    expect(text(theme, '--text', '--help-callout')).toBeGreaterThanOrEqual(4.5);
    expect(text(theme, '--practice-ring', '--panel')).toBeGreaterThanOrEqual(3);
  });

  it('a disabled control differs from a working one in colour, not only in opacity', () => {
    expect(color('--text-disabled', theme)).not.toBe(color('--text-secondary', theme));
  });
});

describe('text contrast — the platform as a whole', () => {
  it('a disabled control is drawn in its own colour', () => {
    expect(css).toContain('color: var(--text-disabled)');
  });

  it('the old low-contrast token cannot come back unnoticed', () => {
    // 2.89:1 on the soft panel — this is where the legibility review started.
    expect(css).not.toContain('--text-faint');
  });

  it('instructional text is never smaller than 13 px, and the whole scale grows for a coarse pointer', () => {
    expect(/--fs-secondary:\s*13px/.test(css)).toBe(true);
    const coarse = /@media \(pointer: coarse\) \{\s*:root \{([^}]+)\}/.exec(css);
    expect(coarse).not.toBeNull();
    expect(/--fs-secondary:\s*14px/.test(coarse![1])).toBe(true);
  });

  it('the text of a solution step stands on tokens, at least 13 px, and the walkthrough card enlarges it', () => {
    const rule = (selector: string): string => new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]+)\\}`).exec(css)?.[1] ?? '';
    expect(rule('.step__title')).toMatch(/font-size:\s*var\(--fs-step-title\)/);
    expect(rule('.step__note')).toMatch(/font-size:\s*var\(--fs-step-note\)/);
    expect(rule('.step__note')).toMatch(/color:\s*var\(--text\)/);
    // The tokens are the scale's own steps, so they are never below the instructional floor
    // and grow with a coarse pointer; the walkthrough card writes the step in focus larger,
    // from the size the teacher chose for the drawings.
    expect(css).toMatch(/--fs-step-title:\s*var\(--fs-body\)/);
    expect(css).toMatch(/--fs-step-note:\s*var\(--fs-secondary\)/);
    expect(rule('.walkthrough .step__note')).toMatch(/font-size:\s*calc\(2\d+px \* var\(--walkthrough-scale\)\)/);
    expect(rule('.walkthrough .step.is-current .step__title')).toMatch(/font-size:\s*calc\(2\d+px \* var\(--walkthrough-scale\)\)/);
  });

  it('the scene surface is the canvas colour of each theme', () => {
    // The other half of this invariant is `background` in `src/scene/palette.ts`, checked
    // by `palette.test.ts`: the active tab has to blend with the canvas under it.
    expect(color('--scene-surface', 'light')).toBe('#f4f6fa');
    expect(color('--scene-surface', 'dark')).toBe('#10192a');
  });
});
