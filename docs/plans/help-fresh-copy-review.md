# Independent review of the current built-in help

Date: 2026-09-11. Scope: Russian copy, mathematical claims, actual control names, practical completeness. This is a review only; no product source or mathematics was changed.

The reviewer independently read the current seven help topics, all five lesson steps, every disclosure, navigation and button copy, every screenshot caption and alternative description, the welcome card, the nearby figure-editor hint, and the numeric practice's shared parsing messages. The current rendered help was read in a fresh browser session, every supplied screenshot was visually inspected, and claims were compared with current controls, parser/reducer code, architecture, accepted decisions, and relevant backend/HTTP-contract sections. No previous help plan or review was consulted.

## Overall assessment

The structure and worked example are sound. The language is generally grammatical and readable; a wholesale rewrite would discard useful concrete instructions. The main problems are a few incorrect promises or routes, missing actions between preparation and classroom presentation, and shared parser messages that turn an implementation limit into a mathematical claim. Several phrases sound like an internal design document rather than advice to a teacher. The list below separates corrections from optional polishing.

Severity: P1 = wrong mathematical result or a misleading classroom workflow; P2 = incorrect instruction, route, scope, or meaningful practical omission; P3 = wording/style. Source line numbers refer to the reviewed version.

## Certain corrections and practical omissions

### C1 — P1: Reopening requires solving again, not simply revealing a hidden result

Locations: `src/ui/HelpModal.tsx:177`, `:244`, `:248`, `:249`.

Evidence: `applyDocumentState` in `src/app/store.ts:3945` sets `solved: false`, `revealed: 0`, and `hideAnswer: true`. The document does not contain a ready solution. This applies to reload, imported files, and shared copies. The current guide promises only that answer/steps become hidden, then the transfer recipe proceeds directly to presentation.

Exact proposals:

- “После перезагрузки построение останется, а ответ и открытые шаги снова будут скрыты.” → “После перезагрузки построение останется. Нажмите «Решить» заново: ответ и шаги сначала будут скрыты.”
- “Проверьте чертёж и условие перед началом показа.” → “Проверьте чертёж и условие. Чтобы показать решение, нажмите «Решить», затем включите «Режим показа».”
- Replace the whole first paragraph under “Что сохраняется и что увидит получатель” with: “Сохраняются фигура, построения, условие и подготовленное оформление. Шаги решения вычисляются заново: после открытия файла или ссылки нажмите «Решить». Ответ и шаги сначала будут скрыты.” This replaces both existing sentences together and avoids repeating the saved-content reassurance.

### C2 — P2: Name the presentation panel button in the actual instruction

Locations: `src/ui/HelpModal.tsx:177`, `:153`, `:247`.

The screenshot correctly shows “Задача и решение”, but the step only says “Открывайте шаги при обсуждении”; the caption says “Откройте панель решения для класса.” A teacher has to infer which button opens it.

- “Открывайте шаги при обсуждении. Чтобы вернуться к подготовке, нажмите «Завершить показ».” → “Нажмите «Задача и решение» над чертежом и открывайте шаги при обсуждении. Для редактирования нажмите «Завершить показ».”
- “Откройте панель решения для класса. «Завершить показ» возвращает редактирование.” → “«Задача и решение» открывает условие и шаги. «Завершить показ» возвращает редактирование.”

The button is in `src/app/App.tsx:3367`; its existing alt text is correct.

### C3 — P2: Troubleshooting names a cancellation button that is absent in the described modes

Location: `src/ui/HelpModal.tsx:259`.

Task picking has “Остановить выбор” (`src/ui/TaskPanel.tsx:271`, `src/app/App.tsx:3620`); a pending segment has “отменить” (`src/ui/ScenePanel.tsx:485`). “Отмена” belongs to dialogs and is not a universal scene action.

“Завершите действие либо нажмите «Отмена» и вернитесь к «Выбрать».” → “Завершите или отмените текущее действие кнопкой рядом с подсказкой, затем включите «Выбрать».”

This keeps the instruction usable across modes without a dictionary of cancel labels.

### C4 — P2: Recovery route skips a required section, and recovery is bounded

Location: `src/ui/HelpModal.tsx:262`.

`src/ui/TasksModal.tsx:193–206` places “Восстановление” inside “Сохранённые сцены” and describes the last five replaced works.

“Если вместо своей задачи открыли другую, ищите прежнюю в «Библиотеке» → «Восстановление».” → “Если вместо своей задачи открыли другую, проверьте «Библиотека» → «Сохранённые сцены» → «Восстановление».”

Keep the last-five limit in the recovery panel, where it is already explained. It establishes the claim’s boundary for this review; it need not lengthen the help route.

The existing phrase “Скрытое построение остаётся в «Все объекты».” is grammatically awkward; use “Скрытое построение можно найти через «Все объекты».”

### C5 — P2: Use the exact section-task name and define the supported plane

Location: `src/ui/HelpModal.tsx:225`.

The actual task selector says “Сечение плоскостью”, not “Сечение”. The supported transverse case is perpendicular to the cylinder/cone axis; “поперечные” alone is less precise than the geometry guard.

- “В задаче «Сечение» задайте плоскость и тело, которое нужно рассечь.” → “Выберите «Сечение плоскостью», затем задайте плоскость и тело, которое нужно рассечь.”
- “Для цилиндра и конуса поддержаны поперечные и осевые сечения. Неподдержанное наклонное сечение будет остановлено с объяснением.” → “У цилиндра и конуса можно построить сечение плоскостью, перпендикулярной оси, или плоскостью через ось. Для других положений площадка объяснит, почему расчёт недоступен.”

The area and round-solid volume/full-surface claims are correct. No claim that an arbitrary oblique conic is supported should be introduced.

### C6 — P2: The sketch/figure switch controls the tools and properties, not the destination of every click

Location: `src/ui/HelpModal.tsx:238`.

“Когда включена «Фигура рядом», переключатель «Набросок / Построение» явно выбирает, с какой частью вы работаете.” overstates its effect. Architecture and `App` distinguish the active column/rail from clicks on either drawing; common tools can work in both panels.

Replace with: “При включённой «Фигуре рядом» переключатель «Набросок / Построение» меняет инструменты и свойства слева.”

This narrower claim is enough here. A separate explanation of shared tools would add terminology without being needed to use the switch.

### C7 — P2: Unfolding instructions currently promise the same operation for all bodies

Location: `src/ui/HelpModal.tsx:232`.

“Грани на плоскости. «Разложить» показывает переход от тела к развёртке.” does not describe the round-solid net and omits limits. `src/app/App.tsx:1936` enables animated folding for polyhedron faces/cones only; cylinders have a static net and spheres no net (D-084).

Replace the card copy with: “Поверхность тела на плоскости. Для многогранника и конуса кнопка «Разложить» показывает переход к развёртке.”

Add one short sentence in an existing drawing disclosure: “У цилиндра развёртка показана без анимации. Для шара развёртка недоступна.” Do not make a separate warning block.

### C8 — P2: Styling and measurement advice should name what can actually be changed

Location: `src/ui/HelpModal.tsx:237`.

“Выберите объект, чтобы изменить его цвет или толщину. Размер показывайте явным действием в его свойствах.” sounds as though any point/face supports both actions. Current inspectors differ by object; measurement disclosure is explicitly named “Показать размеры” (`src/ui/FigurePanel.tsx:1069`).

Replace with a concrete example: “Выберите ребро и нажмите «Сделать ребро жирным». Его длину можно увидеть по кнопке «Показать размеры».”

Verified in `src/ui/FigurePanel.tsx:1234` and `src/app/objectActions.ts:490`: the edge inspector contains the measurement disclosure and this exact normal-to-bold action. Once bold, the reverse action is “Обычная толщина ребра”. The proposed example neither promises universal color/thickness controls nor requires an explanation of every inspector.

### C9 — P2: Scope the angle grammar to fields where it applies

Location: `src/ui/HelpModal.tsx:202`.

The exact body-point angle parser does require rational multiples of 15 (`src/model/scene.ts:541`), as do trig expressions. A schematic angle mark is a different workflow. “Углы — рациональные числа…” reads like a statement about geometry rather than input support.

“В поле угла введите 30, без знака °. В выражении для длины можно написать 4*cos(30). Углы — рациональные числа в градусах, кратные 15: 0, 15, 30, 45…” → “Чтобы задать точку на круглом теле по углу, введите, например, 30 без знака °. В выражении для длины можно написать 4*cos(30). В этих полях поддерживаются углы, кратные 15°: 0, 15, 30, 45…”

The ratio paragraph is mathematically correct, including zero at one endpoint. For clarity only: “оба значения не могут быть нулём” → “хотя бы одно значение должно быть больше нуля”.

### C10 — P2: Signing in does not automatically move the device library into the account

Location: `src/ui/HelpModal.tsx:250`.

The cloud paragraph is carefully conditional and otherwise true, but it omits a step necessary for someone who prepared a lesson before signing in. Account and device namespaces are separate (D-077). `TasksModal.tsx:197–206` exposes “На устройстве” and explicit copying.

After the existing account/cloud sentence, add: “Для задач, сохранённых до входа, откройте «Библиотека» → «Сохранённые сцены» → «На устройстве» и нажмите «Добавить в аккаунт» у нужной задачи.”

The exact action is verified in `src/ui/TasksModal.tsx:74`. It creates a copy and preserves the device original; the current panel already explains this, so the help need not repeat it.

A concise optional replacement for the final status sentence: “Перед переходом на другой компьютер дождитесь статуса отправки в облако.” Preserve the local/offline distinction; do not promise automatic transfer of all device work.

### C11 — P3, optional: Contextualize the example’s dimensionless answer

Location: `src/ui/HelpModal.tsx:103`, `:173`, `:176`.

The numerical answer `2√5` is correct for a cube with edge 4 in the “без единицы” setting shown in the screenshot: `MC² = 2² + 4² = 20` and `CC₁` is perpendicular to the base. Opening help never resets the user's scale, so a teacher following the recipe in a document using centimetres or `a` sees a dimensioned answer.

A dimensioned answer is expected and mathematically correct, so this is not an instruction defect. If clarification is wanted, replace “Для этого примера: d = 2√5.” with “При размерах без единицы: d = 2√5.” Do not ask the teacher to reset the document’s chosen unit simply to match a screenshot.

## Shared parser findings surfaced by numeric practice

These are pre-existing shared parser issues, not independent help prose. `ExpressionPractice` displays `tryParseExact` errors directly. Editing only `HelpModal` cannot repair them. Fix shared copy centrally as part of the improvement work; keep the arithmetic defect a separate code change so its behavior and verification remain reviewable. This scope separation creates no new permission requirement.

### M1 — P1: `abs` returns a negative value unchanged

Source: `src/math/parse.ts:168–169`: `case 'abs': return radIsZero(arg) ? RAD_ZERO : arg;`.

Browser reproduction: the help practice accepts `abs(-3)` and displays “Точное значение −3”. In the real cube “Длина ребра” field, `abs(-3)`, `abs(-1/2)`, and `abs(-sqrt(3))` all incorrectly trigger “Длина ребра: нужно положительное число”; `abs(3)` and `abs(1/2)` are accepted, while `abs(0)` is correctly rejected as a zero length. This is not a help-only presentation issue.

Recommendation: correct the shared absolute-value implementation and verify positive, zero, negative rational, fractional, and radical inputs in a separate math patch. Do not hide the defect by renaming “Точное значение”, and do not advertise `abs` in help before it is fixed.

### M2 — P2: Mathematical impossibility is confused with parser support

Source: `src/math/parse.ts:127`, `:164`, `:178`, `:185`, `:191`, `:245`, `:292`.

Exact message replacements:

| Current message | Proposed message | Evidence/reason |
|---|---|---|
| “Точное значение известно только для углов, кратных 15°” | “Здесь поддерживаются углы, кратные 15°: например, 15, 30 или 45.” | Reproduced with `cos(20)`. The implementation's table is restricted; mathematics is not. |
| “Такой корень нельзя записать точно — упростите выражение” | “Площадка не умеет вычислять такой корень. Проверьте или упростите выражение.” | Reproduced with `sqrt(1+sqrt(3))`; the written radical is already an exact mathematical value. Also exposed for `sqrt(-1)`: a separate negative-radicand diagnostic would be better, but requires detecting the cause. |
| “Аргумент тригонометрической функции должен быть числом в градусах” | “В скобках укажите угол в градусах, кратный 15: например, cos(30).” | `cos(sqrt(3))` already has a numeric argument; the existing error fails to state the actual restriction. |
| “Такое деление нельзя записать точно” | “Площадка не умеет вычислять такое частное. Попробуйте упростить выражение.” | Reproduced with `1/(1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11))`; division support has an implementation bound. |
| “Значение тангенса нельзя записать точно” | “Площадка не умеет вычислять тангенс для этого угла.” | Defensive shared branch; not reached with supported angle-table inputs in this review. |
| “Значение котангенса нельзя записать точно” | “Площадка не умеет вычислять котангенс для этого угла.” | Same distinction; defensive branch. |
| “Такую отрицательную степень нельзя записать точно” | “Площадка не умеет вычислять такую степень. Попробуйте упростить выражение.” | Same distinction; shared branch inspected. |

### M3 — P3: Actionable syntax errors and readable fallback copy

The following shared messages were exercised in the browser: empty input → “Пустое поле”; `2*` → “Выражение оборвано”; `sqrt(3` → missing closing bracket; `2@3` → unknown symbol; `2)` → extra symbol; `a` → unknown designation with supported forms; `1/0` and `0^-1` → division by zero; `tg(90)` and `ctg(0)` → undefined trig values; `2^0.5` → integer exponent required. The content is correct apart from M2.

Optional changes: “Пустое поле” → “Введите число или выражение.”; “Выражение оборвано” → “Допишите выражение.”; “Непонятный символ…” → “Не поддерживается символ…”. Keep concise correct messages for division by zero, missing brackets, integer exponents, and undefined tangent/cotangent. A nonnumeric exponent uses the same integer message and needs no separate wording.

Source-only defensive messages also reviewed: “Неизвестная функция…” (guarded by the allowed-name set), “Неожиданный символ…” (bad atom position), “Ошибка разбора” (non-Error fallback), integer-power and radical-helper errors. They introduce no help-specific promise; avoid claiming they were all reached through normal user input.

`ExpressionPractice.tsx:17` success feedback “Запись скопирована.” is clear. Browser-forced clipboard rejection correctly selects the input. `:21` “Выделили запись. Скопируйте её через меню браузера или Ctrl+C.” → “Запись выделена. Скопируйте её через контекстное меню или нажмите Ctrl+C.” The browser's general menu is not a reliable location for the Copy action, and “Выделили” introduces an unnecessary invisible actor.

## Optional editorial refinements

These are alternatives, not errors requiring a product change.

| Location | Before | After | Reason |
|---|---|---|---|
| `HelpModal.tsx:68` | “С чего начать” | “Темы справки” | The navigation contains six reference topics, not only starting instructions. Existing aria-label already uses this term. |
| `:91` | “Справка всегда под рукой. Можно закрыть её на любом шаге.” | “Закройте справку, чтобы попробовать. Открыть её снова можно кнопкой «Справка».” | Gives an action and the return route; does not promise step progress survives closing. |
| `:103` | “Куб, ребро 4. M — середина AB. Найдём расстояние от M до CC₁.” | “Дан куб с ребром 4. M — середина AB. Найдём расстояние от точки M до прямой CC₁.” | A mathematical question should distinguish the line from the edge. |
| `:174` | “В инструменте «Выбрать» нажмите на ребро AB.” | “Включите «Выбрать» и нажмите на ребро AB.” | Natural verb construction. |
| `:175` | “CC₁ не нужно вводить одним словом” | “Не вводите CC₁ целиком” | A line designation is not a word. Keep the instruction to choose C and C₁ separately. |
| `:176` | “Выкладки и ответ сначала скрыты.” | “Шаги решения и ответ сначала скрыты.” | Uses the same term as the controls. |
| `:176` | “Откройте «Показать первый шаг», затем следующие шаги.” | “Нажмите «Показать первый шаг», затем открывайте следующие шаги.” | A button is pressed, not opened. |
| `:188` | Table header “Как это читается” | “Приём записи” | The cells name techniques (“Числитель в скобках”), not readings such as “пять вторых”. |
| `:195` | “«Масштаб a»” | “«масштаб a»” | Matches the exact selector label; capitalization alone does not block use. |
| `:203` | “Корень, допустимый в размере, не обязательно допустим в доле.” | “Для долей на круглом теле используйте числа или дроби, например 1/2.” | Gives a useful input. Preserve the distinction: face/line coefficient fields can accept radicals, so do not ban roots from every fraction/coefficient field. |
| `:209` | “«+ Добавить» → точку: там есть отношение, проекция и координаты.” | “Откройте «+ Добавить» → «Точка» и выберите способ: по отношению, как проекцию или по координатам.” | Consistent named route, no mixture of quoted control and ordinary object. Verified: the actual add selector uses “Точка” (`FigurePanel.tsx:999`). |
| `:214` | “Условия существования нельзя заменить похожим рисунком.” | Delete. | A design principle addressed to the implementer; the preceding availability explanation is enough for the teacher. |
| `:220` | “Нажмите нужное место в связанном условии” | “Нажмите поле объекта прямо в условии” | Names the target instead of assuming the reader knows “связанное условие”. |
| `:220` | “Прямая требует две точки” | “Для прямой нужны две разные точки” | More natural and mathematically complete; matches troubleshooting. |
| `:230` | “Выберите вид под задачу урока.” | “Выберите удобный вид чертежа.” | Shorter and less managerial. |
| `:239` | “«Изометрия»” | “«изометрия»” | Exact control case. |
| `:244` | “Автосохранение бережёт текущий черновик, но не перезаписывает именованную задачу.” | “Автосохранение сохраняет только текущий черновик. Чтобы обновить задачу в библиотеке, нажмите «Сохранить».” | Concrete user consequence instead of internal “именованная задача”. |
| `:260` | “некоторые построения или сечения не поддерживаются точно” | “для некоторых построений и сечений расчёт пока недоступен” | Clear support limit. |
| `FigurePanel.tsx:543` | Current four-example editor hint | “Выберите заготовку и задайте размеры — фигура перестроится сразу. Примеры записи: 5/2, sqrt(3), корень(3), 2*sqrt(3).” | Retains the keyboard-first root advice; removes the advanced cosine from a crowded nearby hint. Trigonometry stays in help. |

The figure screenshot includes `FigurePanel.tsx:589`'s sentence “Размеры записаны в величине «без единицы» — она выбирается в обзоре колонки.” This is awkward Russian and exposes an internal abstraction. Optional coordinated replacement: “Единица длины: «без единицы». Изменить её можно в обзоре «Построения».” If changed, regenerate `figure.webp`; otherwise the screenshot will retain the old wording.

## Complete coverage ledger

- **Navigation and shell:** all seven tab titles/subtitles, modal title, topic/step aria-labels, return-to-step link, five step-map labels, progress text, Back/Next/final-action buttons, footer notes reviewed. All routes are understandable. “около 3 минут” is a soft reading estimate, not verified task-completion timing; optional removal if meant as a promise of doing the entire lesson. “К работе”/“Вернуться к работе” can remain; unifying them is optional.
- **First lesson, step 1:** template and immediate edge editing match UI; the C11 contextual answer refinement is optional. The guide does not alter the document. Step 2: midpoint action/name caveat and catalog fallback are correct; change only the awkward tool wording. Step 3: point-plus-two-points grammar is correct. Step 4: `2√5`, perpendicular `MC`, independent reveal, and recalculation after data edits are correct; apply C1 and natural button verbs. Step 5: save/presentation routes are correct; add the named panel action and reopen/recompute distinction.
- **All seven images:** figure, midpoint inspector, midpoint drawing, task fields, hidden-solution panel, presentation buttons, and result drawing inspected. Captions/alt text accurately describe depicted controls and geometry. Blue `CC₁`, red `MC`, and midpoint M match the images. For mathematical polish only, replace “расстояние MC” with “перпендикуляр MC” in alternative descriptions (`:165`, `:166`); distance is the length, not the segment itself. No image claims a false construction. The embedded figure-editor sentence is addressed above.
- **Value entry:** all seven example rows, buttons, practice labels, explanatory scope note, units, scale, names, coordinates, ratio, angles, and shares/fractions reviewed. Every advertised example parses correctly. Decimal comma normalizes to the exact fraction 5/2; the decimal example is still truthful. The scope note usefully prevents treating a successful practice parse as permission for every field. Changes: C9, M1–M3, table header; ratio simplification optional.
- **Build and change:** both recipes and all three disclosures reviewed. Selection/catalog/add routes and exact midpoint are correct. The dependent-point sentence should be understood as a constraint on points that can be moved, not a promise that every derived point is draggable; optional clarification: “Точки, поставленные на грани, отрезке или теле, при перетаскивании остаются на них.” Mathematical centres/projections may not be dragged. Remove the internal design-principle sentence if polishing.
- **Task and solve:** both recipes, sample caption, note, and both disclosures reviewed. Editing ordinary prose does not alter solver fields; linked object fields do. Current “Правка слов…” successfully expresses this distinction. No need to replace it with a technical token explanation. Apply exact section name/support scope and field wording.
- **Drawing and sketch:** all four view cards, note, formatting recipe, both expanded disclosures reviewed. Sketch independence and manual drawing tools are correct. Apply C6–C8. Optional practical sentence: “На «Развёртке» и «Проекции» перетаскивание двигает плоский чертёж.” This resolves the later mouse recipe's 3D-only rotation wording without overloading that recipe.
- **Save and present:** two recipes, visual, presentation paragraph, and all three disclosures reviewed. Local saves, manual named-save behavior, immutable copies, separate catalog publication, irreversible online links, embedded links, and export route agree with the source/contract. Apply C1/C2/C10. Catalog entry route could be made explicit with “«Библиотека» → «Задачник»”. Do not imply that catalog removal revokes known links.
- **Troubleshooting:** both gesture cards and all four disclosures reviewed. Mouse left-drag rotation, wheel zoom, right-drag pan and two-finger gestures agree with the scene workflow; they describe 3D navigation, not every sketch tool. For touch selection add “инструментом «Выбрать»” to match desktop and avoid conflicting modes. C3/C4 fix actionable problems. Escape is layered: it can first close a menu/capture; “повторное нажатие убирает выделение” is a useful ordinary-case simplification, not a promise to dismiss every stack in exactly two presses. Optional clearer copy: “Esc отменяет текущий выбор или построение. Если выделение осталось, нажмите Esc ещё раз.”
- **Welcome:** title, one-sentence purpose, “Короткое знакомство”, “Не показывать снова”, aria-label all read. Correct, concise, and non-modal. No mandatory changes. The permanent “Справка” route survives dismissal.
- **Nearby editor hint:** root and fraction instructions match parser; optional shortening above. No extra tooltip/manual or unrelated product redesign is needed.

## Prioritized proposed patch list

1. Handle M1 as a separate shared-math defect; it cannot be repaired by proofreading.
2. Correct C1–C6: reopen/recompute, presentation button, cancellation/recovery routes, exact section name/support, and paired-sketch scope.
3. Correct shared parser support-limit messages M2 centrally; keep actual mathematical undefinedness (division by zero, undefined tangent/cotangent) explicit.
4. Apply C7–C10: net limitations, a concrete edge/measurement action, scoped angle input, and the exact device/account-copy route. Keep these in existing paragraphs and disclosures. C11 is optional answer context, not a requirement to reset units.
5. Apply the small high-value editorial edits: “Включите «Выбрать»”, “Нажмите «Показать первый шаг»”, concrete linked-field target, “Приём записи”, clipboard fallback, and remove the internal design-principle sentence.
6. Only then decide which optional refinements improve brevity. Retain already-clear navigation, welcome, illustrations, and examples; avoid turning the help into a complete technical manual.


## Second-round response and consolidated patch

The first report was challenged for precision and unnecessary expansion. The following decisions supersede broader first-round formulations above.

| Challenge | Decision | Reason and final wording |
|---|---|---|
| C11 treated a correct dimensioned answer as a defect | Accepted; downgraded to optional P3 | Keep the teacher’s unit. If needed, use “При размерах без единицы: d = 2√5.” |
| C8 still proposed generic inspector advice | Accepted; replaced with an edge example | “Выберите ребро и нажмите «Сделать ребро жирным». Его длину можно увидеть по кнопке «Показать размеры».” Both labels verified in current edge inspector/actions. |
| C10 did not name the copy action | Accepted; exact action verified | End the existing cloud paragraph with the route to “На устройстве” and “Добавить в аккаунт” at the needed task. |
| C6 introduced “Общие инструменты” | Accepted; removed the extra explanation | Say only that the switch changes the tools and properties on the left. That is sufficient and strictly accurate. |
| C4 overloaded the recovery route with a retention limit | Accepted; keep the limit in the panel | The corrected full route is enough. The panel itself explains its last-five boundary. |
| C1 could sound as if prepared work is lost | Accepted; distinguish saved work from recomputation | “Условие и построения сохраняются. Шаги решения вычисляются заново…” followed by the actual “Решить” action. |
| Math issue wording implied an additional permission rule | Accepted; removed that implication | Keep M1 separate because it changes arithmetic and needs meaningful verification, not because reviewing it creates a new approval gate. |
| Minimize repeated caveats and warning blocks | Accepted | Replacements stay in current steps, cards, captions, and disclosures. No new help topic, callout, warning block, or subsystem is proposed. |

The coherent editorial patch is therefore: repair the named actions and cross-page routes; say once in the sharing disclosure that conditions/constructions persist and solution steps are recomputed; put the operational “Решить” step in the transfer recipe and a short reminder after the guide’s reload note; use one concrete edge-formatting example; narrow the sketch switch claim; clarify exact angle/section/net support where those subjects already appear; and replace mathematically overbroad shared errors centrally. The guide’s image captions should name the same buttons as its instructions.

Across the tabs, retain the current welcome/navigation, worked example, practice scope note, plain-versus-linked statement distinction, and save-versus-draft distinction. Apply the brief verb/table-header/fallback-copy edits from the optional table where they improve reading. Do not add every optional explanatory sentence: C11’s scale context, flat-drawing navigation advice, and expanded cloud status prose are lower priority and can be omitted without losing correctness. All help text has been reviewed; no unreviewed tab or dynamic practice surface remains pending.

## Cross-check of the independent design proposal’s Russian copy

Read `help-fresh-design-review.md` only after the independent copy audit and its second-round revision. This is a wording/workflow cross-check, not a second design review.

| Proposed wording | Assessment / exact refinement |
|---|---|
| Rail groups “Знакомство” / “Справочник” | Clear separation of sequential tutorial from independently useful lookup topics. No interface-route conflict. |
| “Посмотреть пример” | Clear as an invitation to the illustrated lesson when the nearby text says it is an example; retain the visible statement that viewing does not edit the current figure. No need to invent a new loading-like CTA. |
| “Начать сначала” | Prefer “К первому шагу” if its action is tutorial navigation. The original could suggest clearing/restarting the user’s geometry task. |
| “Вернуться к своей задаче” | Understandable after doing work; “К работе” is the shorter neutral form on a first visit with the default cube. This is optional consistency, not a broken label. |
| “Действие / Результат” | Valid for a midpoint action/drawing comparison. Keep the example context visible so “Результат” means the pictured construction, not a claim that the help just changed the document. “Что нажать / На чертеже” is more concrete and can also remain. |
| “Все записи” | Use “Все примеры”. The reference contains a curated set of examples, not every grammar form the parser accepts. |
| “Попробовать” | Valid only where it fills the help practice; no mismatch with an application action. Existing scope text prevents confusion with a real dimension field. |
| “Число в поле” / “Единица длины в документе” | Accurate distinction. “Единица длины” is enough and matches the real control; the extra document terminology is unnecessary. Preserve “масштаб a” exactly for its option. |
| “Запись числа”, “Размеры и единицы”, “Другие поля” | Clear local anchors. Do not make them look like a further compulsory tutorial sequence. |
| “Построить по выбранному объекту”, “Соединить две точки”, “Изменить размер”, “Перенести точку”, “Добавить тело или окружность”, “Найти объект” | Readable intention headings. Where actual clicks are instructed below them, keep the real labels “Построить отрезок”, “+ Добавить”, “Все объекты”. The headings need not duplicate control text. |
| “Что найти” → “Данные задачи” → “Решение” | Correct conceptual sequence and real visible labels. The action between data and solution is still explicitly “Решить”. |
| “Сохранить урок” → “Перенести в класс” → “Показать” | Good high-level headings, but the actual workflow must include recomputation: “Откройте файл или ссылку. Нажмите «Решить», затем «Режим показа». Панель «Задача и решение» открывает условие и шаги.” Merely retaining the old hidden-on-reload sentence would leave a practical gap. |
| Four symptom headings, including “Кнопка „Решить“ недоступна” | Specific and clear. In actual Russian text use «Кнопка „Решить“ недоступна» only when the whole phrase itself is quoted; as a rendered heading use `Кнопка «Решить» недоступна`. “Пропало построение” is an appropriate umbrella if its answer distinguishes hidden, deleted, and replaced work. |
| “Допишите выражение и закройте скобку” | Do not use as a generic parser error. It asks for two repairs; use “Допишите выражение.” for an unfinished operand and “Не хватает закрывающей скобки.” for the actual bracket diagnosis. The design report already conditions this example on a supported diagnosis, so this is a guard for implementation, not a finding against the proposal. |

The proposal’s four drawing names match the actual tabs. Its tutorial/reference framing is sound. The only workflow correction essential before applying its new save/show composition is the explicit file/link opening → recomputation → presentation route; the copy patch in C1/C2 supplies it. The paired sketch wording should use C6’s limited tools/properties claim.
