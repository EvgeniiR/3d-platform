import { defineConfig } from '@playwright/test';
import full from './playwright.config';

// Select existing journeys before collection; broad specs may prepare expensive solver fixtures.
const shared = ['board.spec.ts', 'projection.spec.ts', 'presentation.spec.ts'];
export default defineConfig({
  ...full,
  grep: /@smoke/,
  projects: full.projects!.map((project) => ({
    ...project,
    testMatch: project.name === 'board' ? shared : [...shared, 'reveal-flow.spec.ts', 'solver-responsiveness.spec.ts'],
  })),
});
