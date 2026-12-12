import { defineConfig } from '@playwright/test';
import { desktopChromium, previewServer, suiteBase } from './playwright.base';
import { browsersAtOnce } from './playwright.drawing';

/*
 * Browser checks of what a module cannot check: a ray hitting a face, the drawing of the scene
 * and the full circle "built — saved — opened by link". Shared settings: `playwright.base.ts`;
 * run folders: `playwright.run.ts`; rationale and commands: docs/testing/automation.md.
 */
const { config, port, buildDir, baseURL } = suiteBase('', '4173', browsersAtOnce);

export default defineConfig({
  ...config,
  // The cloud UI is checked by a separate build, `playwright.cloud.config.ts`; the ordinary
  // offline build deliberately has no cloud.
  testIgnore: ['analytics.spec.ts', 'cloud.spec.ts', 'tasks.spec.ts', 'solver-runtime.spec.ts', 'presentation-performance.spec.ts'],
  projects: [
    {
      name: 'chromium',
      use: desktopChromium(),
    },
    {
      /*
       * An interactive whiteboard and a tablet: a coarse pointer, touch and a narrow frame. hasTouch
       * alone does not make `(pointer: coarse)` match, so the media query is emulated through CDP in
       * `useCoarsePointer` (e2e/helpers.ts); isMobile would distort the layout checks.
       */
      name: 'board',
      // Anchored at the file name: `parallel-projection.spec.ts` is not `projection.spec.ts`.
      testMatch:
        /(^|[\\/])(auxiliary-circles|face-trace|length-constructions|polygons|pyramid-construction|scene-comparison|section-shift|sphereIntersection|square-pyramid-section-given|construction-operands|dihedral-teaching|step-views|methods|class-variants|class-variants-worker|board|workspace-design|authoring|statement-givens|library-destination|panel-density|exploration-replacement|class-variants-argument|targets|layout|net|projection|front-face|section-picking|section-alternatives|section-delivery|sketch|drag|scene-ink|point-plane-activation|angle-distance-activation|angle-intersection|solver-source-modes|solver-pyramid-modes|solver-witnesses|demanded-angle|incremental-angle|flat-caption|flat-label-layout|section-mode-labels|section-progress|proof-premises|inscribed-bodies|free-plane|teacher-solution|solution-highlights|point-playback|surface-route|presentation(?:-(?:angles|coordinates|distances|paths|sections|volume)-quality)?)\.spec\.ts$/,
      // A whiteboard has no hover; mouse preview/drag checks stay in desktop.
      grepInvert: /@mouse/,
      use: desktopChromium({ hasTouch: true }),
    },
  ],
  // The offline suite builds with the cloud switched off whatever the developer's .env.local says,
  // so the same run means the same thing on every machine.
  webServer: previewServer(`VITE_CLOUD_ENABLED= E2E_BUILD_DIR=${buildDir} npm run build:assets`, buildDir, port, baseURL),
});
