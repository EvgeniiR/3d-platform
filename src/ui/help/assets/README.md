# Help screenshots

These lossless WebP crops come from the actual interface. Russian crops live here; English
crops live in `en/`, and help selects the matching set at display time. The worked example is a cube
with edge 4, its midpoint M on AB, and the distance from M to CC₁, whose answer is 2√5.
The help illustrates a separate lesson; viewing it does not change the current work.

| Asset | Actual captured content |
| --- | --- |
| `figure.webp` | Cube template, edge field, and current unit-setting hint |
| `midpoint.webp` | Selected edge AB and its midpoint action |
| `midpoint-result.webp` | Constructed midpoint M on AB |
| `task.webp` | Completed point M and line C/C₁ fields |
| `task-picker.webp` | Empty point/line fields with the actual focused `+ точка` selector |
| `solution.webp` | Walkthrough card with the statement, answer and steps still hidden |
| `result.webp` | Drawing at the last step, with line CC₁ and perpendicular MC highlighted |
| `save.webp` | Real named-save dialog with an example lesson title |
| `transfer.webp` | Share dialog's link-creation and file-export actions |
| `walkthrough.webp` | Walkthrough card at a revealed step: the statement, the focused step and the controls |
| `view-figure.webp` | The same cube with the actual clean-drawing preset |
| `view-net.webp` | Its connected six-face net |
| `view-projection.webp` | Its orthographic projection onto the base plane |
| `view-sketch.webp` | A cube schematic drawn with the actual Pencil tool; rear edges manually dashed |

The four view illustrations compare the mathematical cube with a separate schematic of
that cube. The schematic is authored by visible pointer gestures and does not claim exact
coordinates or a computed solid. Point entry is illustrated by the real selector and
its focus state; the image does not invent a native operating-system dropdown popup.

Start the local application, then regenerate only the affected group:

```sh
# Original worked-lesson sequence.
HELP_BASE_URL=http://127.0.0.1:5173 node scripts/capture-help.mjs

# Refreshed editor, four comparison views, task picker, save and transfer controls.
HELP_BASE_URL=http://127.0.0.1:5173 HELP_CAPTURE=reference node scripts/capture-help.mjs

# Editor/task/save/transfer controls only, leaving the comparison views intact.
HELP_BASE_URL=http://127.0.0.1:5173 HELP_CAPTURE=controls node scripts/capture-help.mjs
```

Set `HELP_LOCALE=en` on any command to capture the English version into `en/`.
The default is `ru`; each fresh browser context uses the requested browser language.
Selectors use the same message catalog as the product, including interpolated field labels.

The capture requires Playwright and FFmpeg. Set `PLAYWRIGHT_CHROMIUM` when the browser
executable must be selected explicitly. Each run starts a fresh browser context, operates
visible controls, waits for rendered canvas/SVG content and animation frames, and captures
PNG crops. FFmpeg converts those crops to lossless WebP; it does not redraw or retouch the
interface. Temporary PNGs and the browser are cleaned up in `finally`.

The controls use a 1920 × 1080 CSS viewport and 1.5 device scale. The walkthrough card crops use
windows 800 px (hidden steps) and 1040 px (a revealed step) high, so the card is neither mostly empty paper nor scrolled. Flat drawings are zoomed out with
their real buttons before cropping, leaving full geometry and labels without toolbar
fragments. The comparison scene is changed only through interface actions, with no reducer,
storage, or DOM-state injection.

Inspect every generated crop at native size and in the help. Check complete labels,
readable text, all six connected net faces, the midpoint M, the perpendicular MC, and that
no neighboring controls are accidentally clipped into a drawing. If workspace layout or
control text changes, update capture bounds with it. Do not replace screenshots with
invented interface artwork. Imported assets are bundled with the application and require
no external image service when opened offline.
