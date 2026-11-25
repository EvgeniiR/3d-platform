# Presentations

Authored lessons that explain an idea, played by the teacher to a class, on their own stage and frame loop, outside the exact model and the document (D-105). Code: `src/present/`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## Responsibilities

| Path | Owns |
|---|---|
| `engine/timeline.ts` | Compiling actions into a timeline, `stateAt`, the words of a moment |
| `engine/player.ts` | The position in the show and every way it changes; what the shell shows at a position |
| `engine/clock.ts` | The frame loop and the decision to draw |
| `engine/hand.ts` | How a held thing follows the hand |
| `engine/tier.ts` | The two tiers of a picture: measuring the first frames and what a machine has settled on |
| `engine/topic.ts` | The contracts: `Topic` and `Stage` |
| `ui/` | The shell: parts, question and answer, the table rail, Back, Next, branch buttons, the room and tier switches, the way out at the end, the error boundary, the module's stylesheet and fonts |
| `fonts/` | Subsets of Noto Serif and Noto Sans, Cyrillic and Latin, with their license, `OFL.txt`; the signs `≈ → −` are not in these faces and come from the system |
| `stage/` | The projection renderer and the shared diagram stage, which projects a topic’s world-space views, resolves hidden edges, maps hand positions back into the model and draws the same frame in either room |
| `fx/` | The effects a frame is drawn with: the sun, the light front, the copper body, the marks, the flight into the table, and the plain numbers they read |
| `topics/<id>/` | One presentation: its story, its model and claims, the frame as a pure function, the stage that wires them |
| `catalog.ts` | Id to lazily loaded topic. What the library prints for a show is in `src/tasks/presentations.ts`, since the application may not reach this module |
| `PresentationPage.tsx` | The page: loads the topic, joins the position, the clock, the stage and the hand to the shell, answers an unknown id |

`engine`, `ui`, `stage` and `fx` know no topic.

## The route

`#presentation=<id>` is a hash address of the ordinary page, so hosting, the three documents and offline opening need nothing of their own: the player, independently loaded topics and fonts are in `precache.json` like every asset (D-089). The fonts are declared by the chunk (`ui/fonts.ts`), not in the stylesheet every page loads. The inline script of the page head paints the room of the address before the first frame. `src/main.tsx` reads the hash before anything else. On the route it waits for the language and loads the page alone; it starts no account check, counts no page start and does not import `app/App`. No state is shared with the workspace, so a `hashchange` that changes the presentation or crosses the route reloads the page. An unknown id gets a sentence and a link to the workspace.

The library opens each lesson in its own tab, with `#presentation=sections-by-traces` opening the authored traces part of the sections lesson. Exiting at any step returns to the open library, or opens the current workspace in the same tab after a direct visit. At the end of a teaching route, `Topic.workspace` offers the teaching figure through an `#s=` address, which the workspace handles like any incoming link, asking before replacing work and keeping the previous document in recent replacements (`docs/architecture/tasks.md`). `src/app/presentationExit.test.ts` reads the address with the application's own parser.

A failure of the page ends in `ui/ErrorBoundary.tsx`, not in the workspace's `ui/CrashScreen.tsx`: there is no work to rescue here, and that screen reaches `app/persist`, which would bring the proof chunks to this route. Of the exact layers the route loads only what `geometry/` sits in, for the rule of hidden edges and the vector helpers.

## Data flow

```text
Topic (steps as lists of actions)
  → compileShow: each step starts from a declared entry state or from the previous step’s end
  → position (step, time, rate, branch, interactive values), changed only by the player
  → the clock advances time
  → stateOf: named numbers → Stage.draw → the topic's frame → sheet, effects, table
  → shellOf: words, parts, buttons → the React shell
```

## The frame contract

The picture and the words are pure functions of the playback position, including which side of a prediction the class has reached. Each independently selectable part opens on its authored question and state, either from a declared initial frame or at the first question after its linear setup.

- Next starts the following step; in the middle of a step it finishes it; during Back it turns the same frame forward again. It says which, and while the show moves it fills, as a function of the position, towards where a press would take it, since a frame between two actions looks finished. A press in the first moments of a step, or right after the press that finished one, is the second tap of a double and does nothing.
- A hold stops forward play after a question, until the teacher presses: a guess has to come before what it is about. The world stands still until an authored interactive hold accepts a hand movement or a choice, with branch buttons hidden and the tier and room switches available. A press on the way to a hold takes the show to it, the press at it, which says what it does, plays the demonstration, and a press never skips one; for a second after that press Next takes no other, so that a second tap does not skip what the class waited for. The words of a hold are a function of the time, like any others.
- Back runs the same timeline three times faster to the previous step’s rest, or to the question preview when rewinding the first step of an independently entered part.
- A branch compiles over the resting frame of its step, waits for the teacher at each authored hold and restores that exact frame on Return, either by rewinding the construction or directly when the author opts in.
- An interactive step or branch can take hand movements and diagram choices over the timeline. What the hand holds follows it over a few frames on a short leash (`engine/hand.ts`), because the sun is a short lever on a long shadow; the answer is asked again only once the hand stops, by letting go or by standing still, so the words never react to a sun that is passing. A diagram can use the same state-dependent conclusion for a settled drag and a button selection. Leaving a resting step, the dragged values fade back into the timeline while discrete choices are discarded.
- A question or an answer does not exist before its moment. An answer that only adds to the one on screen keeps that answer's moment and does not fade again.
- Rest draws nothing, as in D-094: `advance` returns the same position, and the clock draws only when it changed or `invalidate` was called (a press, the hand, a resize, the fonts arriving). A frame is not a React render: the shell renders only when what it shows changes.
- The tier changes only at a rest or a hold. The first frames of a playing step are measured once, a slow machine takes the cheap tier for good, and a choice by hand ends the measuring; `?low=1` and `?low=0` pin it for a run. The stage is rebuilt on a new canvas, as for a change of room.
- A reload returns to the entry frame selected by the address, or to the topic’s first frame at its ordinary address; the room and tier are kept as device preferences.

## What a topic supplies

`Topic` in `engine/topic.ts`: title, parts, the base state, the steps with their actions, holds among them, the branches, the table, where the last step leads and `createStage`. The base state holds every value any action sets, and compiling refuses any other. A stage is an interface, so a topic may bring another implementation than the Three.js one. It draws into elements the shell owns: the canvas, the layer of labels, the layer above the rail, and the rail, whose rows React renders once and the stage then fills. The effects compile their shaders for one room, so the room switch rebuilds the stage on a new canvas and keeps the position.

A topic that claims something keeps its claims beside its frame. In `topics/projection/` a caption names the claims it makes and `frame.regression.test.ts` tests each on the geometry over every rest the hand can reach, and walks every step for the world standing still outside the moves its timeline declares; the browser spec is left with behaviour, which is why the product needs no test seam. `tools/present/film.mjs` films the main path through the real page, for comparing by eye.

All words in a topic are Russian message sources, whole sentences with their English in `src/i18n/en.json`; `ui` translates them at display time.

## Invariants

- **The module stands apart.** `src/test/presentLayers.test.ts` holds the layering and the stylesheet rule below. A named chunk takes the dependencies nothing else claims, so `vite.config.ts` names a chunk for React and the preload helper; inside `present` they would make the whole application import it, and the `isolated-present-chunk` build gate permits only topic chunks to import the player statically and keeps each topic behind its own dynamic import.
- **One stylesheet for every page.** Because the build merges all CSS under the `es2022` target, presentation styles use plain selectors beginning with `.present`, including inside media queries. The colours of the two rooms are in `ui/theme.ts`, set on the root as variables: a colour in CSS must be a token of the workspace (`src/ui/themeTokens.test.ts`).
- **Fixed places.** Every block of the interface keeps its place for the whole show; a hidden button keeps its room and takes no press.
- **One rule of hidden edges.** The dashes of a drawing come from `geometry/visible.ts`, with the sun as a parallel viewer.
- **A rounded number says so (D-069).** What the marks and the table print is computed in `fx/read.ts`, with `≈` on every value that rounding changed and words where there is no number.
