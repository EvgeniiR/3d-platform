# Independent review: current-work topbar

Date: 2026-09-11.

Disposition: accepted after review iterations. No blocking design or implementation finding remains in the reviewed change. Final integration-suite results are owned by the integrating agent, separately from this review.

## Scope and method

The reviewer assessed the current implementation against the accepted document-centered concept, read the current architecture and decisions, and inspected `Topbar.tsx`, `saveState.ts`, their application integration, styles, help, documentation, and relevant changed tests. No historical review was used as evidence. The reviewer did not modify application sources.

Visual inspection covered the implementer's desktop, notebook, and narrow screenshots, followed by independent browser checks using visible controls. The independent checks used a fresh device-only browser context, desktop/notebook/narrow widths, and a coarse pointer. They exercised actual save, subsequent edits, the Actions disclosure, modal return, Escape, breakpoint focus restoration, and sequential keyboard navigation. Cloud error behavior was reviewed against the actual repository/outbox code; separate cloud-runtime and integration verification belongs to the other agents.

## Concept assessment

The current-work block now connects the editable title, Save, and the meaning of the saved revision. Draft versus named work is primary; device/cloud location remains visible and secondary. The clean initial scene has a neutral Save button, explicit named saving makes it neutral, and subsequent changes restore its accent without changing its label.

Desktop remains a compact single row. Notebook uses two deliberate rows rather than leaving its first row largely empty. The narrow composition keeps title/state and the Library/Presentation/Actions doors visible. Its disclosure is an explicit narrow-only tradeoff; desktop and interactive-board commands remain direct and labeled. History followed by Share is an accepted refinement of the concept sketch, keeping visual and keyboard order consistent.

The in-flow narrow disclosure takes drawing space while open, but does not cover storage-recovery controls. Its bounded scroll keeps later commands reachable. This is acceptable for the unsupported phone-authoring width; it does not introduce a separate mobile workflow.

## Findings resolved during review

- **Stale durability:** the state description validates document id, revision, and expected draft/scene kind before using an asynchronous durability result. Save emphasis uses that validated description rather than a raw previous location.
- **False retry promise:** failed durability can mean a pending operation or a rejected operation removed from the outbox. Queue membership is now checked for failures too. Pending failures offer retry; rejected versions open existing account recovery. A current version outside the queue requests a new save, with a visible Save action even when ordinary narrow commands are disclosed.
- **Keyboard order:** the initial notebook CSS placed History before Share visually while the DOM did the reverse. The final composition agrees in both orders without positive tabindex.
- **Disclosure focus:** modal commands focus the persistent Actions trigger before their originating button disappears. Escape restores that trigger; changing the responsive composition restores focus to a visible header control.
- **Notification overlap:** the old fixed toast offset covered narrow current-work state after saving. Toast position now follows the measured header height, including an expanded disclosure. Independent screenshots confirm that the document status remains readable.
- **Documentation and verification:** stale wrapping descriptions were removed, the narrow-only disclosure exception is explicit, help distinguishes retry from account recovery, and the layout sweep includes the passive status box as well as interactive controls.

## Independent observations

- Real first save showed the current revision as saved in the library, with device location, and a neutral Save button.
- Editing that saved document showed changes in a draft and an accented Save button.
- Coarse-pointer header controls measured at least 48 px high.
- Opening Help from Actions and closing it with Escape returned focus to Actions.
- Escape within the disclosure closed it and restored the trigger. Resizing while a disclosure command held focus left focus on the visible title field.
- Notebook Tab order was Library, New task, title, Save, Undo, Share, Presentation, Help; unavailable Redo was correctly skipped.
- Both collapsed and expanded narrow states kept the document status above the post-save notification after the toast fix.

These checks establish the behavior reviewed here. They do not establish how unfamiliar teachers interpret every label; that remains a user-research question rather than a reason to claim a tested usability outcome.

## Visual evidence

Screenshots are in [the reviewer evidence directory](../../walkthrough/2026-09-11-current-work-topbar/reviewer/):

- `board-initial.png`: initial coarse-pointer desktop composition.
- `board-current-work.png` and `notebook-current-work.png`: edited named work with its draft state and Save accent.
- `narrow-saved-toast.png`: saved work and the corrected notification position.
- `narrow-expanded-toast.png`: disclosure and corrected notification position together.
- `narrow-edited-draft.png`: draft meaning remains visible at narrow width.
- `superseded-toast-over-status.png`: superseded intermediate defect, retained only to document the review iteration.

Some captures deliberately include the short-lived save notification to establish its placement. It reports the completed save operation; the persistent header separately describes the current revision after subsequent editing.
