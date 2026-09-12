# J4 reload failure: bounded triage

Status: **failed, pre-existing issue**. This is not a help-delivery regression and is not repaired in this branch's help work.

## Minimal reproduction and preserved evidence

A fresh browser context reproduced the failure through visible controls:

1. Start with the default cube of edge length 4.
2. Use the point tool at the centre of face AA₁B₁B; it creates the exact face-centre point M.
3. Select M, choose «Выбрать второй объект», and select the top face A₁B₁C₁D₁.
4. Choose «Найти расстояние до плоскости» and confirm «Создать новый шаблон» if requested.
5. Wait for local durability and independently read the stored draft until it contains the new task.
6. Preserve that draft, validate it with the production parser, and reload.

The pre-reload payload is preserved at `walkthrough/2026-09-11-help-delivery-critic/j4-minimal-before-reload.json`; the corresponding screen is `j4-minimal-before-reload.png` in the same directory. The draft contains `taskKind: "distance-point-plane"` and `slots.plane: ["A1", "B1", "C1", "D1"]`. Production `parseDocument` returns:

```json
{"ok":false,"errors":[{"path":"slots.plane","message":"в поле «Плоскость» нужно 3 точек, указано 4"}]}
```

Reload reproduces the warning «Локальный черновик записан в прежнем формате…» and opens the default cube. No named save, segment, circle, projection, visibility change, or new expression-parser behavior is needed.

## Cause and attribution

`pairTask` in `src/app/selection.ts` writes all face vertices through `faceRefsForDisplay(scene, face.ids)`. The `set-task-from-selection` reducer copies those slots unchanged. `parseSlots` in `src/app/persist.ts` rejects a list longer than the task specification's count; this plane field has count 3. Thus the application's contextual task producer and its persistence validator disagree on a quadrilateral plane representation.

Comparison against `HEAD` confirms no changes to `selection.ts`, `persist.ts`, or `repository.ts`. The entire `set-task-from-selection` reducer block also matches `HEAD`. A separate temporary reducer-to-document-to-parser diagnostic reproduced the same error using only a default cube vertex and its opposite face. Temporary diagnostic scripts/tests were removed after the check.

The critic's original post-reload dump, `j4-failed-storage.json`, already contains a default cube at revision 1, with no M, segment, or circle. Its original rejected draft is no longer present. The existing incompatible-draft hydration path displays a warning but the ordinary autosave path subsequently writes the default workspace; this is a separate pre-existing preservation concern. The fresh reproduction therefore preserved its failing payload **before** reload. The critic's working storage was not modified during this triage.

## Scope

No runtime fix was made. A future persistence change must reconcile contextual face planes with the task/document contract and protect a rejected draft from automatic replacement. That work requires its own round-trip and recovery verification; it should not be hidden inside help copy or media delivery. J4 remains a failed walkthrough scenario with the evidence above.
