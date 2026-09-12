# Help redesign review

Status: accepted. The final media, interaction model, onboarding, input semantics,
and responsive behavior have been independently reviewed. No blocking findings remain.

## Plan review and revisions

The wide illustrated guide and direct input reference were approved after two revisions:

- One concrete lesson now connects every step: cube edge 4, midpoint M of AB, distance
  from M to the line CC1, and exact answer 2√5. The visual author verified the available
  task type through the UI; an unsupported point-to-point task was rejected before shipping.
- A reference detour offers an explicit return to the originating tutorial step. Ordinary
  entry through the first-lesson navigation restarts at step one.

The user selected a first-visit welcome card. Eligibility and dismissal remain browser UI
state, separate from lesson history, account data, exported documents, and shared lessons.

## Findings resolved during implementation review

| Finding | Impact and correction |
| --- | --- |
| Help still rendered at 560 px | The global modal rule overrode the new class. Increased help selector specificity; the browser now measures 1200 px on a desktop. |
| Small instructional text | Welcome/help captions and hints used fixed small sizes. Replaced them with the existing typography tokens, including coarse-pointer scaling. Disabled buttons use explicit colors rather than opacity. |
| Focus lost on reference detours | A clicked link disappeared with its article. Detours and returns now focus the destination article while ordinary tab navigation keeps tab focus. |
| Ambiguous field grammar | Angle fields were described together with trigonometric expressions. Instructions now distinguish numeric angle entry from functions in number expressions, as well as ratios, coordinates, and separate unit/scale selection. |
| Incorrect visible route names | Replaced obsolete personal-library/recovery names and shortened tool labels with actual controls. File transfer now names the export and import routes. |
| Misleading copy feedback | Copying arbitrary practice text no longer claims it is valid in a dimension field. Clipboard failure selects the text and explains manual copying. |
| Oversized repeated reference images | Full-width screenshots enlarged small controls and buried reference answers. Reference media is now constrained independently of tutorial media. |
| Clipped presentation asset | An early crop removed the left side of labels and chips. The visual author replaced it with complete controls. |
| Lesson undo behind a modal | Root found a pre-existing global shortcut path after a practice button gained focus. The undo/redo handler now excludes open modal dialogs and preserves native input undo. Reviewer inspected the guard. |

Draft-readiness was also reviewed: `ScopedApp` returns a loading view before rendering the
workspace while hydration is incomplete. This already prevents an early welcome flash.
Starting help from the disappearing welcome card first focuses a permanent topbar trigger;
the narrow layout uses the Actions trigger as the durable return target.

## Independent browser and visual evidence

The reviewer used the development server with visible controls and fresh browser contexts.
No document state was seeded through internal APIs. The review screenshots are temporary
artifacts under `walkthrough/2026-09-11-help-review/screenshots/`.

- Desktop profile: 1920 × 1080 CSS pixels, scale factor 1, mouse/keyboard, browser zoom 100%.
  Inspected all reference topics and all five guide steps, including the actual math input
  result, invalid-input feedback, and reference focus behavior.
- Board profile: 1920 × 1080 CSS pixels, scale factor 2, touch/coarse pointer/no hover,
  browser zoom 100%; screenshots are 3840 × 2160. Inspected the input page and midpoint
  demonstration. Navigated every help topic, selected an example, switched the manual
  illustration, closed help, and reloaded using touch controls.
- All inspected board buttons, inputs, and disclosure controls met a 40 px minimum in
  both dimensions. Closing the welcome-launched guide returned focus to Help; reloading
  did not restore the welcome card. The board run had no page errors.
- Swept widths 320, 600, 768, 1024, 1280, 1920, and 2560 for guide/input/save pages.
  Neither the page nor the article overflowed horizontally. The repaired desktop dialog
  measured 1200 × 850 px. The final sweep had no failed HTTP responses or page errors.
- Real screenshot controls and geometry were inspected at native dimensions. The midpoint
  and distance diagrams agree with the stated cube example. The exact-input demonstration
  visibly renders a radical and preserves typed invalid input with a nearby explanation.

Key evidence: `start-desktop-fixed.png`, `input-desktop-fixed.png`, `input-board4k.png`,
and `midpoint-board4k.png`. Earlier screenshots document defects rather than final quality.

## Final media iteration

Rendered-size inspection caught issues that native-asset inspection alone missed: the
solution screenshot included unnecessary statement content above its reveal controls,
and a square midpoint image placed M below the guide footer. These were corrected by
cropping the solution controls, focusing the midpoint illustration on the base edge, and
fitting geometry within the guide area.

The reviewer repeated desktop and touch-board screenshots of steps 2, 4, and 5 after the
changes. M and AB are fully visible, the reveal controls can be read immediately, and the
presentation controls are readable alongside the prepared geometry. Final evidence is
`final-desktop-step2.png`, `final-desktop-step4.png`, `final-desktop-step5.png`, and their
`final-board-` equivalents in the review screenshot directory. All six were inspected.
A final selector-specificity cleanup keeps the presentation caption above the board footer.

## Validation reported by the responsible runners

Root reported successful type checking, unit tests, and production build. Root also opened
the packed single HTML file offline, verified embedded media and alternative images, and
observed no HTTP requests or page errors. Evidence is in
`walkthrough/2026-09-11-help-redesign/logs/offline-check.json`.

Root reported the broad direct Playwright run of `e2e/board.spec.ts`, `e2e/layout.spec.ts`,
and `e2e/targets.spec.ts` passed. The help implementer reported the final direct run of
`e2e/help.spec.ts` passed, including meaningful-document/history preservation, modal
undo/redo, clipboard fallback, a nonempty hash, return from a reference to step 5,
responsive widths, and a real coarse-pointer context. Root repeated type checking and
all unit tests after the global shortcut correction; both passed.

This independent review is focused help/onboarding evidence, not a claim to have completed
all teacher-walkthrough journeys. The visual author owns the relevant teacher journeys
and their separate report; geometry journeys outside this change are not claimed here.
