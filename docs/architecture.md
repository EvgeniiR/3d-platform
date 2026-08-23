# Архитектура платформы

Этот документ фиксирует действующие границы между точной математической моделью,
численной визуализацией, состоянием приложения и интерфейсом. Причины продуктовых
ограничений собраны отдельно в [decisions.md](decisions.md).

## Поток данных

```text
Scene с точными определениями
  → resolveScene
  → анализ и валидация выпуклой фигуры
  → точные решатели и геометрические предикаты
  → численное представление для Three.js, развёртки и проекции
  → интерактивное действие возвращается в Scene как относительное определение
```

`Scene` хранит не только координаты, но и смысл дополнительных точек: середину,
отношение на отрезке, положение на грани или свободные координаты. Поэтому изменение
размеров фигуры переносит зависимые точки и построения, не превращая их в набор
приближённых чисел.

## Поддерживаемая геометрия

Вычислительное ядро работает с замкнутыми выпуклыми многогранниками.

- Грани фигуры всегда строятся как выпуклая оболочка её вершин: и для заготовки, и для
  вершин, набранных вручную. Список граней в сцене не хранится.
- Вершина, оказавшаяся внутри тела, внутри грани или в одной точке с другой вершиной,
  не отменяет фигуру: поверхность строится по остальным, а о самой вершине сообщается
  предупреждением.
- Ошибкой остаётся то, при чём поверхности нет вовсе: нечитаемая координата, меньше
  четырёх вершин, все вершины в одной плоскости или на одной прямой.
- Результат анализа определяет capabilities. Сечение, развёртка, проекция и невидимые
  линии не запускаются на поверхности, для которой нельзя гарантировать корректность.
- Защитный предел оболочки — 40 вершин.
- Грани, записанные в старом документе, ничего не задают: при импорте они сверяются с
  оболочкой, расхождение попадает в замечания, а фигура строится по вершинам.

The current exact section workflow supports planes perpendicular to a cylinder or cone
axis and axial planes; every plane section of a sphere is circular. An unsupported
oblique conic section is refused rather than drawn with a substitute curve (D-069).
A section task has one selected target body and one answer. When the same plane also
intersects another body, the drawing includes that intersection as context instead of
hiding part of the geometry.

Невыпуклая топология, вогнутые грани, несколько контуров сечения и отверстия намеренно
не моделируются.

Основная реализация находится в `src/model/figure.ts`, точные операции — в
`src/geometry/`, сборка представления сцены — в `src/app/App.tsx`.

## Точная модель и численная визуализация

В `src/math/` используются рациональные числа на `BigInt` и конечные суммы радикалов
вида Σ cᵢ√rᵢ. Координаты модели, векторы, произведения и семантические предикаты по
возможности остаются точными.

That set is a field, division included, and `radDiv` writes the quotient out for divisors
of up to four independent radicals: one and two are cleared by the conjugate, wider ones
by multiplying through every conjugate at once — their product is the rational field norm.
Radicals are not independent by default (√6 = √2·√3), so the radicands are compared
multiplicatively before the sign patterns are chosen. Beyond four generators the answer
would run to dozens of terms nobody reads, and the division says it did not compute rather
than suggesting the number lies outside the set.

Не вся экранная геометрия обязана принадлежать этому классу чисел:

- камера и Three.js работают с `number`;
- раскладка развёртки и базис проекции используют нормированные векторы и `number`;
- визуальная видимость использует малые допуски для устойчивости около касательных
  положений;
- щелчок по плоскому чертежу переводится обратно в пространство и сохраняется как
  относительное определение точки;
- если длина или расстояние не выражаются поддерживаемыми радикалами, подпись явно
  получает `≈`.

Слово «точно» в коде и документации должно относиться к точной модели или точному
предикату, но не к положению пикселя.

## Размерности и величина длины

Геометрия всегда считается в безразмерных коэффициентах, а величина возвращается на
границе представления результата. Величина (`MeasureScale`) бывает трёх видов и
различается ровно двумя вещами — подписью и наличием шага нормировки:

- `plain` — числа как есть, подписи нет;
- `symbol` — коэффициенты при неизвестном `a > 0`; решение начинается с шага `X=x/a`,
  потому что ученик должен видеть, откуда взялись безразмерные числа;
- `unit` — обычная единица длины (мм, см, дм, м); координаты уже настоящие числа, делить
  не на что, поэтому шага нормировки нет и добавляется только подпись у ответа.

Степень одна и та же во всех случаях: длина — первая, площадь — вторая, объём — третья,
углы и отношения безразмерны. Уравнение плоскости не длина: `symbol` переписывает его в
нормированных координатах, `unit` не подписывает ничем.

Единица хранится кодом (`cm`), а подпись выбирается при выводе (`src/i18n/locale.ts`) —
иначе сохранённую сцену нельзя было бы прочитать на другом языке. Сама локаль пока
зафиксирована русской и по браузеру не определяется: весь текст площадки русский, и
английская «cm» посреди русских подписей была бы не готовностью к английскому
пользователю, а недоделанным переводом. Готовность — это языконезависимые данные и одна
точка переключения; автоопределение включается вместе с переводом интерфейса.
Символ `a` от языка не зависит и остаётся математической переменной (курсив в LaTeX),
тогда как единица идёт прямым шрифтом через `\text`.

Полная алгебра выражений с независимыми `a`, `b`, `h` отсутствует намеренно. Код
размерностей находится в `src/math/dimension.ts` и `src/solve/dimensions.ts`.

## Видимость

Правила видимости общие для 3D-сцены и выносной проекции.

- Заслоняющее в сцене — это многогранник и круглые тела вместе (`Occluders`).
- Видимость ребра выпуклого тела определяется обращённостью его инцидентных граней;
  при наличии круглых тел ребро режется общим правилом, потому что шар закрывает и ребро.
- Произвольный отрезок разделяется в точных местах возможной смены заслонения, после
  чего каждый интервал классифицируется отдельно.
- Проверка произвольной точки использует пересечение луча с полупространствами
  выпуклого тела.
- Пунктир включён по умолчанию, но может быть отключён как оформление.

- Развёртка круглого тела считается своим модулем (`geometry/solidNet.ts`): у него нет
  граней, которые можно вести деревом смежности, зато боковая поверхность цилиндра и
  конуса развёртывается. Сфера отказывает: её кривизна не равна нулю, и по теореме Гаусса
  никакой её кусок не совпадает с куском плоскости.
- Выносной чертёж круглого тела строится по нему самому: базой служит взгляд поперёк оси
  (цилиндр встаёт прямоугольником, конус треугольником) или вдоль неё, потому что ни
  грани, ни вершины у тела нет.
- Круглое тело отвечает на те же вопросы квадратными уравнениями
  (`src/geometry/quadric.ts`): луч против сферы, цилиндра и конуса, граница тени и очерк.
- Очерк тела: образующие силуэта видны всегда, окружности оснований делятся на куски,
  и проба берётся на самой окружности — середина хорды лежит внутри тела.

Геометрическое правило находится в `src/geometry/visible.ts`; Three.js применяет его в
`src/scene/viewport.ts`, проекция — в `src/geometry/project.ts`.

### Скрытое построение

Заслонение отвечает на вопрос «видно ли это отсюда», а скрытие — на вопрос «рисуем ли мы
это вообще». Второе решает `src/app/visibility.ts`, и решает один раз на все три чертежа:
`hiddenObjects(state)` возвращает четыре множества идентификаторов, а `App` вычитает их при
сборке `RenderFigure`. Дальше сцена, развёртка и выносной чертёж собираются из одной этой
записи, поэтому «пропал ли объект» они не могут ответить по-разному, а попадание луча
устроено так же: чего нет в `RenderFigure`, того нет и в `pick` — скрытый объект перестаёт
быть активной областью.

Скрытость — поле самого объекта (`hidden?: true` у точки, отрезка, окружности и тела),
поэтому она переживает сохранение, ссылку и файл и отменяется общим Ctrl+Z. Действия
`set-object-hidden` и `show-all-objects` меняют документ и повышают ревизию, но входят в
`VISIBILITY_ACTIONS` и потому не сбрасывают готовое решение: убрать построение с чертежа —
не то же самое, что решить задачу иначе.

Два правила живут в этом же модуле и больше нигде. **Скрытие не распространяется:**
убирается ровно названный объект, а отрезок с скрытым концом и тело со скрытым центром
остаются на чертеже — иначе пропадало бы то, о чём никто не просил. **Условие перевешивает
уборку:** объект, названный условием или стоящим в поле задачи, рисуется независимо от
флага, иначе подсказка решения указывала бы в пустоту; действие «Скрыть» у такого объекта
недоступно и говорит причину.

Скрывать можно только построения. Вершина, ребро и грань многогранника действия не
получают вовсе (`hideableRef` возвращает `null`), а документ с `hidden` у вершины
отвергается с путём до поля: фигура задана своими вершинами (D-030), и «скрытая вершина»
означала бы другую фигуру.

### Что выбирается под указателем

Выбирается то, что нарисовано (D-073), и цели делятся на два рода. Тонкие — точка,
отрезок, окружность и очерк круглого тела — сохраняют приоритет вида на любой глубине:
у каждой своё место на экране, и попадание в него однозначно, даже если линия проходит
за гранью или внутри тела. Площадные — грань и поверхность круглого тела — соревнуются
глубиной, и ближайшая закрывает собой остальные. Отсюда следствия: точка ставится на
отрезок, проведённый внутри шара; шар, стоящий перед многогранником, выигрывает у грани
за ним; а шар, вписанный в многогранник, называется своим очерком — заливка грани перед
ним ближе и потому забирает щелчок себе. Отвёрнутая грань выпуклого тела собственной
области экрана не имеет вовсе, и через чертёж не выбирается; её вершины и рёбра — тонкие
цели — достаются насквозь, а сама она есть в списке объектов.

Очерк круглого тела ищется не лучом, а по экрану, тем же радиусом, что и точка (10 px
мыши, 20 px пальцу), по тем кускам, которые нарисованы сейчас: он зависит от камеры и
пересобирается вместе со штриховкой.

Переключатель «Заливка поверхностей» снимает заливку у граней и у круглых тел — в сцене
и на выносном чертеже (D-005). Незалитая поверхность перестаёт быть областью щелчка:
остаются линии, точки и очерки, и они же выбираются насквозь. Тело в каркасном виде
выбирается своим очерком, и подсветка — наведения и выбора — идёт по нему же: заливать
поверхность, которой на чертеже нет, значило бы вернуть снятую заливку. Ореол зависит от
камеры так же, как сам очерк, и пересобирается вместе с ним.

Round solids have a separate closed picker because their visible material deliberately
omits caps. A surface click is stored as a relation to the surface, and which relation
depends on the snapping switch.

With snapping on the click lands on a ladder of 15° angles, so the point can be called by
the quantity a statement names. On a sphere the latitude and the longitude are rounded
separately (`sphere-angle`): that alone gives the equator for any |φ| < 7.5° and the
coordinate planes for the four longitudes, and the pole is its own rung because there is
no longitude there. On a lateral surface it is the angle around the axis plus a share of
the height taken from the same useful fractions as a point on an edge (`side-angle`), so
“divides the generatrix 1 : 2” is one click. A click closer to the edge of a base disk than half
a grid step lands on the drawn circle itself (`rim-angle`) instead of sliding inside the
disk. `cosDeg` is exact on multiples of 15°, so every such point is exact; 72° and 36° —
the inscribed pentagon and decagon — are outside the ladder and are refused with a reason
rather than approximated. The cost is a longer coordinate label: the ladder brings
ℚ(√2, √3) and doubles the number of terms, which shows on a body whose radius is itself
radical.

The label remains exact rather than dropping terms or pretending the value is unavailable:
the invariant keeps the former 48-character bound for ordinary radii and an explicit
64-character bound for a radius containing two radicals.

With snapping off the click keeps the chart record (`on-body`): rational coordinates on a
base disk or a rational stereographic chart on a lateral surface or sphere, written as
decimals. That is what serves free dragging across a surface, and it is what documents
written before the ladder hold — the chart definition stays legal and is not migrated.

The resolver reconstructs every one of them from the body's exact axis and radius, so a
resize moves the point with the surface. A frame that cannot be normalized in the
supported exact number field is refused rather than replaced by a floating approximation.
Pointer preview runs that same click conversion and resolves the resulting definition
before rendering anything. It highlights the exact base, top, side, or sphere under the
cursor; point and segment modes also show the snapped marker and its exact coordinates.
The preview therefore cannot promise a different point from the one the click will create.
A click also takes an existing drawn point of that body instead of creating a second one
when that point is closer to the pointer than the snapped place would be — otherwise a
click on a point written by the older chart record would drop a twin a degree and a half
away. “Drawn” includes the task override of a hidden flag, and excludes a truly hidden
point so it cannot become an invisible active area. Pointer preview makes this same
visibility and proximity choice, including its exact position and coordinate label.

## Линии и векторы

Грани оболочки — единственный источник топологических рёбер. В `Scene.segments`
хранятся пользовательские построения, а оформление ребра — отдельно по каноническому
ключу концов. Поэтому удаление построения не способно изменить каркас, а сцена,
развёртка и проекция получают один и тот же набор рёбер.

Цвет, толщина, продолжение и стрелка являются оформлением построения. Стрелка у конца
`b` превращает линию в направленный вектор `a → b`; обращение вектора меняет концы
местами. Вектор и продолженная прямая взаимоисключающие: у прямой нет конечной стрелки.

Окружность грани (`Scene.circles`) — построение того же ранга, что отрезок: в сцене лежит
её смысл — какая из двух и по какой грани, — а геометрию (центр, плоскость и **квадрат**
радиуса) выдаёт `resolveCircles`. Квадрат потому, что r² остаётся в точных числах и там,
где сам r не выражается; корень берётся на границе представления, там же появляется «≈».
Видимость окружность получает от своей грани целиком: она лежит в её плоскости, а у
выпуклого тела обращённая грань видна вся. На развёртке окружность остаётся окружностью
(развёртка грани — движение), на выносном чертеже становится эллипсом — параллельная
проекция круга есть эллипс точно, и его оси даёт `geometry/circle.ts`.

Круглое тело (`Scene.bodies`) — второй род тела рядом с многогранником, а не построение
на нём (D-001). В сцене лежит определение: опорные точки оси или центра и определение
радиуса — выражение, расстояние между точками или радиус окружности грани. Геометрию
(ось, центр, **квадрат** радиуса) выдаёт `resolveBodies`, и она отказывается словами:
тело без высоты, неположительный радиус, грань без нужной окружности.

Surface points and bodies are one dependency graph. Stable `body-N` identities are
independent of a body's editable definition. Template rebuild and deletion propagate
through both point and body dependencies, so no surface point can silently survive the
body it names: a definition that stands on a solid names it by `bodyId`, and
`definitionBodyId` is the single answer to “which solid supports this point.” Every one of
them maps to the cylinder or cone net through the same chart — an angle is converted, not
stored twice — and only straight segments that genuinely lie on one developable piece are
copied to that sheet.

Default round-solid rendering uses `PALETTE.solid`, distinct from the default colour of
teacher-drawn segments. A sphere silhouette is a conceptual outline: containing
polyhedron faces do not dash it, while the equator, ordinary construction lines, and
occlusion by another solid still use the normal visibility pipeline. The equator is the
horizontal great circle through the centre (D-083); `sphereEquator` omits it entirely
when the view runs almost along its axis (`EQUATOR_EDGE_ON`), because there its
projection differs from the silhouette by under two percent of the radius and the far
half would lay dashes over a solid outline. Coordinate axes are solid reference
decoration and sit below constructions rather than entering that hidden-line pipeline.

`axialSectionPlan` describes one exact, undoable construction for a cylinder or cone.
Its vertices are semantic `on-body` points at `u = ±1` plus the cone apex where needed;
its sides are ordinary drawn segments. There is deliberately no plan for a sphere: it has a
distinguished vertical direction but no distinguished plane through it (D-083), so no unique
axial section can be derived.

У круглой заготовки нет вершин многогранника. Поэтому её редактор заменяет обычное
добавление вершины явным действием «Начать отдельный многогранник»: новые вершины строят
вторую фигуру рядом с телом и не притворяются изменением цилиндра, конуса или шара.

Face identity is cyclic and orientation-free, but display traversal is canonical.
`faceRefsForDisplay` compares every rotation in both directions by current point name and
id. New face definitions use that traversal; an older `on-face` definition is converted
to its canonical two-edge basis with exact dot products before its fractions are shown.

`polyhedron-center` is a semantic `PointDef`, not a cached coordinate. Resolution
re-recognizes either three-dimensional central symmetry or a regular tetrahedron from all
referenced vertices. A flat or unrecognized set fails explicitly instead of returning its
vertex centroid under a stronger mathematical name.

Вспомогательная точка хранит происхождение, если была создана именно во время
построения отрезка. При удалении линий такие точки удаляются только если стали
осиротевшими: заранее существовавшие точки, концы других линий, зависимости и точки
условия сохраняются. Массовая очистка построений выполняется одним действием истории.

Выбранный в инспекторе отрезок хранится как временное UI-состояние. Он не входит в
сохраняемую задачу и не должен создавать шаг истории.

## Состояние и сохранение

`DocumentState v12` has two layers. Lesson content contains the UUID, monotonic content
revision, mathematical scene, structured task fields, statement mode, length scale,
provenance, and the marker for a manually edited figure. Presentation preparation
(`PresentationState`) contains the selected drawing, the side-by-side figure choice,
projection base, scene switches, the selected-object measurement label in the scene, and
length labels on the flat drawings.

Граница проведена по намерению «продолжить урок», а не по удобству reducer. Подготовка
показа сохраняется, но отменой не считается: она бумпает revision — иначе автосохранение
её не заметит, — но снимка истории не кладёт и решение не портит (`PRESENTATION_ACTIONS`).
Камера, прогресс раскрытия шагов и видимость ответа не сохраняются сознательно: подгонка кадра зависит от
пропорций контейнера, которые у ноутбука и доски разные, а раскрытие относится к идущему
уроку, а не к его подготовке. Наведение, выбор, открытые окна, режим работы и текущий
жест не сохраняются тем более.

`expected` существует только в fixture задачника как oracle теста соответствия решателю.
Оно не копируется в `AppState`, `DocumentState`, IndexedDB, экспорт или снимок ссылки;
вычислительным контрактом остаются тип и поля задачи (D-012).

Типы вида сцены (`ViewportFlags` и соседи) живут в `src/scene/view.ts`, а не в `viewport.ts`:
документ их читает, а three.js в тестах сохранения не нужен.

Формат языконезависим: в документе лежат коды (`template.id`, `scale.unit === 'cm'`), а не
подписи, а автоматическое название сцены не хранится вовсе — `scene.title` пуст, пока его
не ввёл человек, и подпись собирает `sceneDisplayTitle`. Выражения приводятся к общей
записи на границе документа (`canonicalExpression`): «2,5» и «корень(3)» в поле остаются
тем, что набрал учитель, а в файл уходят «2.5» и «sqrt(3)».

Идентификаторы точек читаемы и выводятся из имени: вершина A получает id `A`, B₁ — `B1`.
Так документ можно написать и прочитать руками, а `slots: { l1: ["A","C1"] }` не требует
таблицы соответствий. Id не меняется при переименовании — это имя при рождении, а не
текущее имя. Id отрезка выводится из концов (`s:A|C1`) и в JSON не обязателен. Прежний
сквозной счётчик сеанса не годился ни для чтения, ни для корректности: после открытия
документа с бо́льшим числом точек он выдавал уже занятый id.

Следствие читаемых id: совпадение имён больше не означает совпадения объектов между
разными фигурами. Поэтому `rebuildFromTemplate` явно сообщает `keptIdentity`, и работа,
опирающаяся на точки (поля задачи, условие), переживает пересборку только при сохранённой
идентичности; другая заготовка или другое число сторон основания начинают с чистого листа.

`SceneRepository` — асинхронная граница хранения. Каждый экземпляр привязан к namespace
`device` или `account:<uid>`. Внутри каждого отдельно живут draft, неограниченные
именованные сцены, пять recovery, outbox и подтверждённые ревизии.
Замена документа одной транзакцией переносит прежний draft в recovery. Envelope
(`documentId`, revision, timestamps, source, payload) пригоден и для облака; optimistic
конфликт создаёт копию. Автосохранение draft никогда не меняет именованную сцену и явно
показывается как локальный черновик.

Черновик пишет одно место — автосохранение в `App`. Сохранение задачи под именем идёт
через диск и сеть, и всё, что учитель набрал за это время, остаётся на экране: результат
сохранения применяется действием `apply-saved`, а оно заменяет состояние, только если
ревизия на экране всё ещё та, с которой сохранение начиналось (D-032). Черновик после
этого дописывает всё то же автосохранение — тем, что на экране осталось, — и статус
зеленеет после этой записи, а не до неё.

Названия пользовательских сцен уникальны после нормализации пробелов и сравнения без
учёта регистра. Приведение регистра не зависит от локали: ключ хранится, и правило,
разное для русского и турецкого интерфейса, сделало бы одну и ту же сцену то уникальной,
то повторной. Проверка и подтверждённая перезапись выполняются одной транзакцией;
устаревшее подтверждение не применяется. В IndexedDB хранятся производные `titleKey`,
`syncedRevision` и ошибка конкретной операции outbox, но в document/envelope JSON они не входят.
`documentDurability(kind, documentId, revision)` возвращает состояние одной записанной
ревизии (`device / queued / synced / failed`) и служит единственным источником верхнего
статуса и значка задачи; глобальный `CloudStatus` показывает только общую активность в аккаунте.

Document JSON v12, archives, and shares pass strict validation in `src/app/persist.ts`,
which **reports the exact problem**: `parseDocument` returns every finding with its path. Задача проверяется
целиком — дубль id, висячая ссылка в определении, чужое или переполненное поле задачи,
вырожденная грань, незнакомый тип задачи, неразбираемое выражение отвергают документ. Прежде
такое молча выбрасывалось, и файл открывался похожим на правильный. Два исключения осознаны:
подготовка показа чинится по полям (испорченный переключатель «сетка» не повод потерять
задачу), а ссылка условия на исчезнувшую точку остаётся замечанием — это состояние площадка
создаёт сама, и такой документ обязан открываться (D-012).

Часть полей на входе необязательна: `documentId`, `revision`, `provenance`, id точек,
отрезков и узлов условия, а при заданной заготовке — и сами вершины (`scene.extraPoints`
добавляет к ним свои точки). Условие можно записать строкой с плейсхолдерами
`{figure}`, `{param:a}`, `{field:l1}` — тем же синтаксисом, что и в задачнике; компилятор
один на оба (`src/app/statementSource.ts`). Приложение при записи заполняет всё всегда;
короткая запись существует для того, кто пишет документ руками или порождает его моделью.

Older supported documents advance through an explicit migration chain in `parseDocument`.
Each step rewrites raw JSON before parsing: v7 introduced scene circles, v8 round solids,
v9 authoritative persisted body ids, v10 the semantic polyhedron-centre definition,
v11 the hidden flag of a construction, and v12 the named angle definitions for round-solid
surface points. Versions that predate a feature simply contain none of its objects, an absent
`hidden` means the object is drawn, and the older `on-body` chart definition remains legal.
Поэтому проверка стоит и на границе чтения хранилища (`checkFormat` в
`src/app/repository.ts`): хранилище живёт дольше формата, и запись прежней версии нельзя
ни применить молча, ни удалить. Оттуда всегда возвращается разобранный документ, а не
сохранённые байты, — мигрированная запись иначе попала бы в интерфейс в старой форме.
Запись, для которой шага нет, помечается `incompatible`, остаётся видимой в списке сцен
и доступна для выгрузки файлом.

## Локальное и облачное хранение

Для вошедшего пользователя владельцем библиотеки является аккаунт, а IndexedDB — его
устойчивый офлайн-кэш. Без входа владельцем остаётся namespace `device`. Техническое
правило неизменно: пишем сначала на диск. Сохранение draft, сохранение и удаление именованной сцены кладут операцию в очередь
(`outbox`) в той же транзакции, что и саму сцену; отправкой занимается `CloudSync`
(`src/app/cloud.ts`), и она может повторяться сколько угодно раз. Обмен запускается по
поводу — вход, возврат сети, сохранение, кнопка, — а не по таймеру.
Повод, пришедший во время активного успешного обмена, схлопывается в ещё один проход, а
после сетевой ошибки повтор ждёт нового внешнего повода. Ожидающее удаление служит локальным
tombstone: старый remote snapshot не воскрешает сцену перед отправкой `delete`.

Account draft хранится отдельным облачным документом, а не именованной сценой. Порядок
обмена: сначала приём, потом отправка. В обратном порядке местная правка успевала
бы затереть чужую до того, как о ней стало известно. Расхождение определяет сервер:
запись предъявляет `If-Match: <seq строки>`, и несовпадение даёт `409` с текущим состоянием.
Одних номеров ревизий для этого мало — с общего предка обе стороны дают одинаковый номер, —
а `seq` двигает только запись. Клиентская ветка (двигалось и там, и здесь → принимаем обе
версии) остаётся, но она оптимизация: она экономит выгрузку, которую сервер всё равно
отклонит, а авторитет принадлежит `409`. Исход правила не изменился: с обеих сторон —
сохраняются обе версии, облачная приходит отдельной сценой со свободным названием.
Промежуточные автосохранения draft в outbox атомарно схлопываются до последнего снимка
текущего namespace; операции именованных сцен и очереди других uid не затрагиваются.
Начальный pull до открытия документа вправе заменить чистый кэш новой cloud-версией.
Фоновый pull уже открытой сессии не меняет документ за спиной UI: изменившаяся удалённая
ветка кладётся в recovery. При локальной очереди это также сохраняет обе конкурентные
версии перед отправкой локальной.
Приём инкрементален: `GET /api/scenes?since=<seq>` отдаёт только изменившееся, а удаление
приезжает явной записью (tombstone), а не выводится из отсутствия сцены в ответе. Курсор
сохраняется только после того, как весь ответ применён: при обрыве часть изменений приедет
повторно, и приём это переживает. Если сервер недоступен, обмен завершается ошибкой, а
outbox остаётся на устройстве. Кэша между клиентом и сервером нет вовсе: `fetch` идёт к
`/api` того же origin, и второй скрытой очереди поверх собственного outbox завести некому.
При `navigator.onLine === false` клиент вовсе не запускает CloudSync: новый повод для
обмена придёт от события `online`.

Уникальность названий остаётся локальным инвариантом и восстанавливается при приёме, а не
блокировкой в облаке: два устройства могут создать одинаковое название офлайн, и никакой
серверный замок этого не предотвратит.

Auth hydration завершается до выбора namespace и загрузки документа. Смена пользователя
синхронно пересоздаёт document session в новом namespace; кэш, recovery и неподтверждённый
outbox прежнего пользователя сохраняются, но не видны и не отправляются в чужой аккаунт.
Device draft и сцены не переносятся при входе автоматически. В account-сессии они читаются
отдельным разделом «На этом устройстве»; явное «Добавить в аккаунт» создаёт в account namespace
именованную копию с новым `documentId` и свободным названием, не меняя device-оригинал.

`CloudBackend` — узкий интерфейс сцен, account draft и публикаций. HTTP-реализация в
`src/cloud/httpBackend.ts` переводит его в запросы к `/api` того же origin; клиент не знает
ни о PostgreSQL, ни о cookie сессии. `listScenes` возвращает валидные документы, все
увиденные id до разбора и признак полноты. Отсутствие считается удалением только при полном
ответе: corrupt, partial и error не удаляют исправную локальную копию. Вся логика обмена
остаётся в `CloudSync` и проверяется без сети.

Сервер повторно проверяет allowlist и пределы envelope, затем разбирает payload тем же
`parseDocument`, что и клиент. PostgreSQL закрепляет только инварианты хранения — размеры,
диапазоны, внешние ключи и неизменяемость публикаций, — а не заводит вторую модель документа.
Пределы импортируются из `src/app/cloudLimits.ts`; тяжёлый fixture проверяет, что вся
поддерживаемая продуктовая сцена помещается с запасом. Документ сверх облачного предела
остаётся доступен локально и для экспорта.

Вход обслуживает собственный API: сессия живёт в `HttpOnly` cookie, а пароль, Google и
Яндекс ID сходятся по подтверждённому адресу почты. Устройство сервера, окружение и карта
файлов описаны в [backend.md](backend.md), точные запросы и ответы — в
[backend-api.md](backend-api.md).

Верхний статус строится только по durable state открытого `documentId+revision`: device draft,
account draft либо именованная account scene в состоянии queued/synced/failed. Поэтому очередь
другой задачи не может выдать текущую за сохранённую в облаке. Видимые подписи не требуют
hover, а failed-статус запускает повтор. Глобальная очередь и последний обмен показываются
отдельно в окне аккаунта. Решение подписи — чистая функция `describeSaveState`
(`src/app/saveState.ts`).

Первое ручное сохранение добавляет работу в «Мои задачи» после ввода имени. Открытая
именованная задача обновляется одним нажатием «Сохранить изменения» или `Ctrl`/`Cmd`+`S`;
«Сохранить копию» отдельно спрашивает имя и создаёт новый UUID. Окно задач разделено верхним
уровнем «Мои задачи / Задачник»; в первой вкладке находятся текущая работа, именованные
записи, recovery и, при входе, device-only работы.

## Ссылка на сцену

Обе формы ссылки дают получателю независимую копию: правки автора в неё не приезжают, а
получатель ничего не портит у автора. `#i=<shareId>` — снимок, опубликованный в облаке;
идентификатор случайный и не равен `documentId`, потому что снимок читается всеми, у кого
есть ссылка, а адрес рабочего документа выдавать наружу нельзя. Для создания и открытия
этой формы нужен сайт и сеть; публикация доступна вошедшему пользователю. `#s=<base64>` —
сцена целиком в адресе и не требует облачного снимка, но сам адрес не содержит приложение
и не гарантирует автономное открытие.

Тип выбирается до создания крупным переключателем «Онлайн / Данные в адресе». Онлайн
выбран по умолчанию только при доступной публикации и сети; иначе выбран embedded, а
онлайн-вариант отключён с объяснением. Embedded URL измеряется до показа результата:
адрес длиннее `LONG_LINK_LIMIT` не попадает в поле и не копируется, вместо него предлагаются
доступный онлайн-снимок или экспорт текущего `DocumentState` файлом. Ошибка публикации
оставляет явный embedded fallback. Решение и его раскрытие в обе формы ссылки не входят.

Каждый online-share — неизменяемый и неотзываемый снимок. Публикация всегда создаёт новый
случайный `shareId`; обновления и удаления запрещены схемой, а удаление аккаунта обнуляет
владельца, не унося уже отданную ссылку. `CloudBackend.listPublishedShares` возвращает
владельцу только метаданные `shareId/title/createdAt`, после чего UI сортирует их локально.
Публично разрешено лишь чтение известного id; анонимный и чужой список запрещены. В окне
аккаунта публикацию можно найти и скопировать снова, но отключить нельзя (D-026).

Открытие `#s` и `#i` проходит через одну state machine. Embedded-документ сразу даёт
валидный снимок, online-ссылка различает `loading`, отсутствие облачного клиента в этой
сборке, offline/временную сетевую ошибку, отсутствие записи, невалидную запись и `ready`.
До `ready` текущий документ не меняется; временная ошибка предлагает повтор.
Если уже готовый снимок не удалось записать локально, отдельное `apply-error` хранит сам
документ и повторяет применение без нового fetch; это не маскируется под сетевую ошибку.

Чистота определяется функцией `isMeaningfulDocument` по самому `DocumentState`, а не по
наличию envelope автосохранения. Исходный документ `source: new` с revision 1 чист; любое
содержательное изменение revision (включая подготовку показа) и документ иного
происхождения считаются работой. На чистом старте входящая независимая копия с новым UUID
сразу записывается как draft без recovery пустой заготовки. Meaningful работа остаётся на
экране до контекстного выбора и при принятии ссылки переносится в recovery.

После принятия или явного «Оставить текущую» share hash потребляется через
`history.replaceState` с сохранением pathname и search. Ошибка оставляет hash для retry;
для окончательно ненужного состояния есть явное удаление ссылки из адреса.

У условия два режима. `plain` хранит только независимый авторский текст. `scene` хранит
последовательность текстовых узлов и типизированных ссылок на фигуру, круглое тело, point id,
пару концов прямой, валидированную грань, параметр или поле задачи. Новая задача сразу получает
редактируемый scene-шаблон выбранного типа; отдельного автоматического оригинала нет.
Подпись ссылки каждый раз строится из текущей модели, поэтому переименование и изменение
параметра не требуют переписывать условие. Удалённая ссылка остаётся видимой ошибкой для
замены или удаления, но не блокирует вычисление. Наведение и фокус подсвечивают тот же
семантический объект во всех видимых чертежах. Преобразование в обычный текст заменяет
токены их текущими подписями и отменяется одним шагом истории.

Ссылка на поле задачи — это само поле, а не его копия в тексте. Щелчок по нему включает
ожидание объекта (`set-active-slot`) и открывает список, суженный до того, что поле
принимает; выбранное кладётся в поле теми же действиями, которыми его наполняет щелчок по
чертежу (`src/app/slotFill.ts`), а `replace-statement-reference` к таким ссылкам не
применяется вовсе — иначе текст начал бы называть один объект, пока решается другой.
Крестик решает `statementNodeRemoval` (`src/app/statementTokens.ts`) по значению поля, а не
по подписи: у поля со значением он очищает поле, у пустого — убирает упоминание из текста.
Поле остаётся полем задачи; `taskFieldsMissingFromStatement` показывает такое расхождение в
«Данных задачи», а `mention-task-field` возвращает упоминание одним шагом. Условие считает
поле названным и тогда, когда текст называет сам выбранный объект — «Дан цилиндр OO₁ …
постройте сечение плоскостью MNK» ни с чем не расходится.

В режиме связанного условия блок «Данные задачи» сворачивается, когда текст уже называет
все поля: повторные строки не добавили бы действий. Любое неназванное поле оставляет блок
открытым и не даёт спрятать расхождение. В обычном тексте блок не сворачивается, потому что
мест для полей внутри строки там нет.

Решатели в обоих режимах читают только `taskKind` и task fields. Они не разбирают русский
текст и не получают значения из statement-токенов. Наведение, фокус, подсветка и временный
режим «вставить выбором на чертеже» являются UI-состоянием и в `DocumentState` не входят.
Выбор ссылки обрабатывают все видимые представления — 3D-сцена, развёртка и проекция —
с одинаковым приоритетом hit-test: точка, затем линия, затем круглое тело, затем грань. Он не переключает
постоянный режим построения и не сбрасывает незавершённый отрезок.
История документа включает сцену, тип задачи, поля, условие и масштаб; посимвольный ввод
группируется, а преобразование режима и смена типа отменяются одним шагом.

The bounded `DraftHistory` companion stores at most 30 past and 30 future snapshots in a
separate scoped IndexedDB store. It is keyed to the current draft's document id and
revision and every snapshot is validated through the document parser on hydration. It is
not part of `DocumentState`, envelopes, recovery, archives, shares, named scenes, or cloud
operations. Replacing the current document writes an empty companion for the replacement.

## Решатели и визуализация

Решатели в `src/solve/` не зависят от Three.js. Они возвращают шаги, формулы и
семантические cues: вектор, нормаль, дугу угла, перпендикуляр или многоугольник.
`src/scene/viewport.ts` отвечает только за их изображение.

Чертёж активного шага заменяет предыдущий целиком: щелчок по шагу показывает то, о чём
идёт речь именно в нём, иначе к концу решения на фигуре лежат все векторы, нормали и дуги
сразу. Отсюда правило: **у каждого шага есть непустой набор cues**. Пустой набор означал бы
не «показать нечего», а «стереть всё», и арифметический шаг гасил бы построение, о числах
которого говорит. Шаг называет свой предмет разговора явно — «скалярное произведение»
показывает те же два вектора, что и шаг до него, а шаг, на котором получено `d`, показывает
сам перпендикуляр. Общий для нескольких шагов набор объявляется в решателе один раз
(`directionCues`, `planeCues`, `resultCues`), поэтому два шага об одном не расходятся
картинкой. Правило проверяется корпусом в `src/solve/solvers.test.ts`, который обязан
доходить до обеих веток расходящихся решателей. Слой размерности (`src/solve/dimensions.ts`)
своих точек не знает: шаг нормировки берёт чертёж первого шага решения — координаты, о
которых и говорит, — а шаг возврата масштаба берёт итоговый.

Новый тип задачи обычно требует спецификации в `src/solve/types.ts`, решателя в
`src/solve/solvers.ts` и тестов точного результата. Рендерер не должен повторно решать
математическую задачу.

Round-solid measurements are shared exact model data, not formulas reimplemented by each
consumer. `src/model/solidMeasures.ts` represents the factor before pi as a sum of
positive rational multiples of square roots of exact `Rad` values. This covers cylinder,
cone and sphere volume and total surface area even when a slant cannot be unnested into
`Rad`; formatting may keep a nested square root, but it never substitutes an approximate
measurement. The two task kinds select an existing body, so the same solver covers a
free, inscribed or circumscribed body according to its stored relative definition.

The net uses the same measurements for labels. Its geometry remains numeric layout, while
labels pair the conventional symbol with the exact model value (`2πr = 4π`, `l = √29`).

One `FoldPlan` describes every component that moves under the global unfold command. It
contains the existing rigid-face polyhedron unfolding and every visible cone, while a
cylinder or sphere remains spatial context. The endpoint coordinates of a cone are the
already laid-out `SolidNet`; the animation does not maintain a second flat layout.

A cone side uses slant distance `s` and model-chart angle `θ`. If `β` is its original
half-angle, `sin β = r/l`. At progress `t`, `β_t = β + t(π/2 - β)` and the moving azimuth
is `φ_t = φ_0 + (sin β / sin β_t)θ`. The canonical embedding
`(s sin β_t cos φ_t, s sin β_t sin φ_t, -s cos β_t)` therefore retains the metric
`ds² + (s sin β)²dθ²` at every frame and becomes exactly the net sector at `t = 1`.
The base is a rigid disk. One material rim point stays on the moving sector rim, while
the disk frame turns from the body's stable surface chart to the existing net-circle
chart. A global rigid frame moves each canonical cone from its arbitrary source axis to
the common sheet plane; when a polyhedron is present that plane is its root-face plane.

The plan has a geometry-derived identity containing face topology and coordinates plus
cone ids, axes, dimensions, and flat piece positions. Names, selection, and styling are
excluded. A changed identity cancels the active animation frame, makes stale progress
inactive before effects run, removes transient geometry, closes the scrubber, clears the
scene report, and restores the recorded camera. The viewport otherwise records camera
position, target, and clipping planes when folding starts, fits the complete planar bounds
at `t = 1`, hides 3D guides while open, and restores the exact record at `t = 0`. Final
framing preserves the saved viewing direction when it is readable. If it is nearly
edge-on to the sheet, only its normal component is raised to a fixed minimum while its
tangential orientation and nearest normal side are retained; otherwise a valid net could
collapse to one screen line after a standard front or side view.

The `section` solver owns both parts of one mathematical workflow: intersection geometry
and exact area. It always emits the construction step before the area step. Round-solid
solutions retain `radiusSq` internally but introduce both `r²` and `r` in their dimension
step before substituting the squared value into an area or volume formula.

## UI

Первый и основной сценарий — работа учителя за ПК: подготовка материала и демонстрация
на уроке. Поэтому интерфейс в первую очередь должен быть понятным и эффективным с мышью,
не перегружая базовый сценарий и позволяя постепенно обнаруживать продвинутые функции.

Второй сценарий — работа учителя у интерактивной доски. Значимые действия должны
оставаться доступными без клавиатуры и наведения, а цели касания — достаточно крупными.
Сложные свойства объекта редактируются в полноразмерном master–detail-инспекторе; сцена
подсвечивает выбранный объект. Вкладка «Задача и решение» объединяет искомое, условие и
канонические данные решателя. После расчёта постановка сворачивается в читаемое резюме,
а ответ и шаги остаются скрыты, пока учитель не откроет их явно.

Интерфейс использует предметные термины. Внутренние различия модели нельзя превращать
в пользовательское действие, если за ним нет корректной геометрической операции.

The left column (`Построение`) uses progressive disclosure through one named route state:
`overview | editor | catalog | add`, exposed as `data-figure-route` and never as a set of
independent flags. The route is workspace state in `App`, next to the selection, because
Escape and presentation mode must be able to send the column home — state hidden inside the
panel is unreachable from outside it. Exactly one route is on screen, each back control is labelled with its
destination, and a selection overlays the current route without replacing it — leaving the
inspector returns to the place the object was chosen from. `Фигура` names a central drawing,
so the column carrying figure, scene objects, and document scale is not called that too.

Ownership is split once: the editor route owns the figure itself (template, sizes, vertex
coordinates), and the catalogue and inspector own scene objects. No object is editable from
two places by two different means; the document-wide length unit belongs to neither and sits
in the overview.

A transient ordered `SceneObjectSelections` contains at most two points, drawn segments,
topology edges, faces, circles, or round solids. It is UI state and therefore never enters
the document, undo history, or autosave — and it is the only selection state there is.
An ordinary click replaces it; Ctrl/Cmd-click toggles a member, adds the second member, or
replaces only the secondary member. `liveSelections` in `src/app/selection.ts` applies the
same `liveSelection` rule to both members and compacts the pair after deletion, rebuild, or
undo. Topology edges use their canonical endpoint key and edit `scene.edgeStyles`, never a
fabricated persisted segment.

The primary member retains the ordinary single-object inspector and its actions. Its visible
`Выбрать второй объект` action arms a keyboard-free capture shared by all three drawings;
the capture is mutually exclusive with task-slot and statement-reference capture, survives a
miss, and is cancelled before ordinary selection by Escape or presentation mode. Both members
are highlighted in WebGL, the net, and the orthographic drawing. A pair inspector names both.

`pairTask` is the one semantic rule for direct questions. Two line-like objects become
`angle-lines` with canonical `l1` and `l2`; a point and a face in either order become
`distance-point-plane` with canonical `point` and `plane`. The store action
`set-task-from-selection` applies the result, rebuilds the linked statement through
`createSceneStatement`, and records one undo step. It uses the same task-replacement
confirmation as the ordinary task selector whenever meaningful work would be replaced.

The fixed strip below the drawing is contextual in neutral selection mode. A single object
is named by `selectionDescription`, including its grammatical gender, and the next enabled
construction comes from explicit `ObjectAction.nextStep` metadata. The strip never parses a
Russian button label and never reimplements whether a centre, circle, midpoint, axis, or
section exists. Once the first construction becomes active, the next eligible action in the
same ordinary list becomes the hint. A pair reads the one `pairTask` result: supported pairs
state the direct question, while unsupported pairs name the recognised combinations.
Errors, figure warnings, active tools, unfinished segments, and task/statement/second-object
capture remain higher-priority status states. Thus a neutral hint cannot obscure work already
in progress, and presentation mode is unchanged because it clears authoring selection.

One list of actions per object, computed in `src/app/objectActions.ts` from the scene
alone, feeds both surfaces that offer them. The inspector draws the whole list; the
context menu draws the entries marked for the menu, in the same order and with the same
wording, and adds «Свойства…» as the door back into the inspector. A menu item is
therefore derived rather than picked: it is the inspector's own action performed on the
object under the pointer. Each action carries its removal question with it, so «что
исчезнет вместе с этим» is asked in one voice wherever the deletion was started. An
action that would only switch to the tool already in use is dropped from the menu — the
rule is left with «Перенести точку», the one entry a menu cannot carry out, because
dragging is a gesture of the pointer. Destructive actions sit last, behind a separator
that keyboard traversal over `[role="menuitem"]` steps past. Measurements, name and
coordinate fields, definition cards, navigation to a related object and the colour palette
are not actions and stay with the surface that shows them: a row of swatches is a choice
among many, a setting over one object rather than a step. Thickness is the other way
round — one press, one visible result, the lesson gesture «вот это ребро» — so it is an
action of every object that has one (edge, segment, circle, round solid), offered by the
menu and by the inspector, while colour is offered only by the inspector. A topology edge
is therefore not actionless even though it cannot be deleted: it has a midpoint
(`PointDef {kind:'midpoint'}`, recognized by definition like every other construction
toggle) and a thickness. The same module names the object for the menu heading through the
existing helpers (`pointName`, `faceName`, `describeCircle`, `bodyWord`), and answers for
the empty background too — undo, fit, isometry, unfold on the scene; the drawing's own fit
on a net or a projection.

«Скрыть …» / «Показать …» is one entry of that list, and `visibilityAction` is exported so
the eye of the object catalogue runs the very same action rather than a similar button
beside the list: one wording, one disabled reason, one dispatch. The empty-background menu
carries its counterpart, «Показать всё скрытое», and only when something is actually
hidden; it stands on every drawing, because hiding can be started from any of them and a
hidden object can no longer be caught with the right button.

One action of the list points away from the object: «Смотреть на эту грань» at a face and
«Смотреть из этой вершины» at a vertex open the «Проекция» tab with that face or vertex as
the base of the orthographic drawing. Both halves are ordinary store actions
(`set-center-view`, `set-projection-base`), so this is a dispatch entry and not a workspace
command — the drawing has always been able to stand on a face or a vertex, and only the
list in the projection panel could say which one. The entry stands after everything done
to the object and before the removals. It disappears when it would change nothing: the tab
is already open and the drawing already stands on this very object, which the context
learns from `projectionBase` — the base the workspace resolved, since a stored `null` still
draws some face. A round solid is offered nothing (its bases, «вдоль оси» and «поперёк
оси», are not objects one can click) and neither is an auxiliary point. The base carries
the face in the one traversal the face is named by everywhere (`faceRefsForDisplay`), so
the document never holds a second spelling of the same face; the list of bases marks its
row by `sameProjectionBase` rather than by a matching key, because the traversal of a face
does not change the face.

The context menu also has one transient accelerator above that shared list. Every
constructive add/preparation side that is safe to repeat carries explicit `repeatable`
metadata: a semantic kind and a mathematical display label. After such an action is
invoked, `AppState.lastConstruction` remembers only that kind. A menu for another object
recomputes its ordinary `objectActions`, finds the same enabled add side, and places
`Повторить: …` first; the accelerator copies the current action's effect and confirmation.
It therefore never stores target ids, object names, effects, or closures, and geometry and
undo remain single-sourced. Toggle removal sides carry no metadata, so an existing
construction cannot be repeated into a duplicate. Click-location placement, styling,
visibility, view changes, task-field filling, workflow starts, and removal are not
repeatable constructions.

This memory is workspace state: document serialization and `DraftSnapshot` omit it. It
clears on new/import/open/apply document boundaries, while save acknowledgements and
presentation mode preserve it because the teacher is continuing the same lesson.

A right click selects the object exactly as a left click does, without revealing the
column: under the menu a widened column would cover what was clicked, while an already
open column shows the same object by itself.

Three gestures open that one menu, and one function answers for all of them: `menuTargetAt`
in `src/scene/viewport.ts` runs the pick and returns the object together with the place on
it, so the three ways in cannot drift apart. The right click arrives as `contextmenu`. A
touch that stays put for `LONG_PRESS_MS` (`src/input/gesture.ts`) is the same thing on an
interactive whiteboard, where there is no second button: the press is armed on
`pointerdown` for every pointer but the mouse — a held left button must not start meaning
something else — and it is dropped as soon as the finger travels past the drag threshold of
its own pointer kind, which is exactly where the press turns into a rotation of the scene.
The gesture owns the press it answered: firing it clears `pointerDown`, so the same finger
does not also become a tap, the way `secondaryPointer` keeps a right click from becoming
one, and it raises `suppressNextContextMenu` because the browser answers its own long press
with a `contextmenu` event of its own. A press that landed on a draggable point in
«Двигать точки» never arms at all — `startDrag` has already taken it — and a second finger
on the glass disarms it outright, because two fingers are a pinch. The third way in is
the keyboard: `ContextMenu` and Shift+F10 open the menu of the selected object at the
object, projecting its anchor with `toScreen`, the same projection the vertex picking uses;
with nothing selected, or with the selection off camera, the menu opens at the centre of
the canvas and speaks about the drawing. The keyboard has no click point and passes none,
so its menu has no «здесь» entries — exactly like the inspector. Escape is one ladder in
`App`, and the open menu is its first rung: it closes and hands the keys back to the canvas
(`SceneController.focusCanvas`, a `tabIndex = -1` canvas that is focusable but not a tab
stop) without also resetting the tool.

The menu also acts where the pointer landed. `menuTargetAt` in `src/scene/viewport.ts`
runs a full `pick`, so it hands out the place along with the object as one value —
`ScenePickHit`, a face with the corners the ray met, a round solid, or a line. That place
travels into `ObjectActionContext`, and where it exists the object gains «Поставить точку
здесь»: a face, the surface of a round solid, an edge or a segment. The inspector has no
click point and passes none, so it never shows that entry, and its own «Добавить точку на
грани» — the parametric face point — stays what it is. The entry dispatches the single
store action `place-point-at`, which builds the point through `pointAtHit`, the one
function every way of clicking goes through: same snapping to `state.faceSnap`, same
naming, same «Здесь уже есть точка N». It is deliberately not `pick-face` or
`pick-body-surface`: those belong to the tools and in «Выбрать» give the click to the task
statement instead of building. Being one action, it is also one undo step, and the tool in
hand does not change.

The menu also fills the statement. Above the constructions it lists «В условие: Первая
прямая (0/2)» — one entry per unfilled field of the current task that this object goes
into, the waiting field first and labelled as waiting. What a field takes and when it is
full are single rules, `slotTakes` and `slotFilled` in `src/solve/types.ts`, beside
`SlotSpec` itself: the reducer reads them for `pick-point`, `pick-segment` and `pick-face`,
and the menu reads the same two to decide which entries exist at all. A solid goes only
where a solid is asked for, a face only where a plane is; a vertex goes into any field of
points, a plane among them, because three points are how a plane field is filled by hand.
An entry then performs the very click it stands for — `set-active-slot` followed by the
object's own picking action, built by `fillSlotActions` in `src/app/slotFill.ts` — so
filling from the menu, from the drawing and from the field's own placeholder in the
statement cannot drift apart, and the jump to the next unfilled field comes with them,
because it lives inside those picking actions. A line hands over both of its ends at once, the way
a click on a segment does. These entries exist in the menu only: the inspector opens beside
the right column, where the same fields already stand with their counters and their chips,
and two lists of one thing on screen at once would leave the teacher guessing which is the
statement. In a presentation no object menu is opened at all, so nothing is assembled there.
The place of the click is not part of this: a face fixes a plane by its vertices, so
`pick-face` carries its `FacePickHit` only for the tools that build a point with it.

Construction controls in the inspector are toggles over one identity: a face centre, its
inscribed and circumscribed circles, a point on the face, a circle's centre, the axis of a
cylinder or cone, the poles of a sphere. Identity is the **definition**
(`findPointByDefinition`), never the position (`findPointAt`): a point that happens to stand
in a face's centre is not that centre — different definition, different behaviour under a
resize, different name in the solution — so the button says the spot is taken instead of
deleting someone else's point. The face-point button deliberately lands on a quarter, not
the middle, so it cannot coincide with the centre on a parallelogram and put two different
constructions under one click.

A transverse section is task preparation rather than a fake persisted polygon. The
`prepare-transverse-section` store action creates three exact `on-body` points at `t=1/2`,
selects the body, fills the section plane, and rebuilds the linked statement as one undo
step. No triangle is drawn as if it were the circular section. A sphere has no distinguished
plane through its vertical direction (D-083) and therefore has no such command.

The inspector answers with exact measurements, not only with styling: `src/model/measures.ts`
returns them for a selected segment, face, circle, or solid from the same exact core the
solvers use (`Rad`, `rootValue`, `rootSumValue`, `measuresOfSolid`, `polygonArea`), keeps π
symbolic, and applies the document scale so a length reads `2√2 см ≈ 2,8284 см`. Measurement
belongs to the model layer: a volume formula cannot live in markup.

Those numbers are closed until asked for. The area of a face, the radius and the volume of a
solid are usually the answer of the task on the board, and a click on the figure happens in
front of the class, so `MeasureReveal` in `src/ui/FigurePanel.tsx` puts them behind «Показать
размеры» and the inspector opens with the object's name and its actions instead. The reveal is
neither document nor workspace state: `ObjectInspector` is keyed by the selection, so the next
selected object arrives closed again. A point's coordinates are the exception and stay open —
they are not an answer, and the point editor below prints and edits the same three numbers.

The drawing writes one of those measurements beside the object itself when «Длины и площади»
is on: the length of the selected segment or edge, the area of the selected face. The switch
is off by default, for the same reason the inspector keeps its numbers closed; turning it on
is the teacher's deliberate act and travels with the document as presentation state.
`selectionMeasure` in `src/app/selection.ts` takes the leading measurement of the very call
the inspector makes, and the scene is handed the finished string. There is therefore no
second way to compute or to write a length down, and the label at the line cannot differ
from the row in the column by a character — unit of length and the scale `a` included.

The net and the orthographic drawing label lengths through the same `segmentLength`, and
differ from the scene only in `MeasureForm`. `full` prints the exact value and, when it is
irrational, the approximation behind «≈»: that is the form for the one object the teacher
asked about — the inspector row and the label on the scene. `exact` stops at the exact
value: these two sheets label every edge at once, and «≈ 5,6569» repeated a dozen times
would drown the drawing. The approximation stands alone only where there is no exact
notation at all — a root that does not come out, which over an edge would print as
`√(4+2√2)`. The choice belongs to the drawing and is made at the call site; the value and
its notation are computed once, so one edge cannot be written two ways on two sheets.
The net applies that exact form to drawn surface segments as well. `surfaceSegments` keeps
the stable scene-object id beside every unfolded face copy, and the label layer chooses one
visible copy per id. Thus a seam may show both necessary pieces of one line without printing
its measurement twice; a segment absent from the sheet, including a hidden construction,
cannot acquire a label there. A hidden endpoint remains available only as mapping data so
that hiding a point marker does not propagate to the visible segment (D-055).

The catalogue groups objects by kind with counts, keeps constructions expanded and figure
topology (vertices, edges, faces) collapsed, and filters by origin — a cube contributes 26
topology rows against a handful of built ones. Search spans both and expands whatever
matches. Object errors are stated in the row that owns them, and the overview names any
object that failed to build, so editing figure sizes cannot silently break an inscribed
solid out of sight. A figure warning names each problematic vertex and offers to open it;
reporting that D lies inside the hull without a route to D would leave half the diagnosis
to the teacher.

Selection is shared by the WebGL scene, net, and orthographic drawing. Each renderer maps
its local hit result to the same semantic selection and renders the same selected object.
Right-click is a desktop accelerator only: every destructive or constructive action from
the context menu also exists as a visible inspector control for touch and interactive
boards. Its object-specific commands include starting a segment, entering point movement,
face construction, edge emphasis, and safe deletion. Destructive
commands call the same dependency analysis and confirmation modal as the inspector.
Opening the menu does not replace the inspected object. Properties remain the ordinary
left-click action and are not duplicated in the accelerator.
An empty-canvas command carries its drawing source. The 3D scene owns fit and isometric
camera reset, while the net and orthographic drawing each own only their local fit action.
Face-circle controls are semantic toggles keyed by the canonical
circle id, so an existing construction is offered as removal rather than duplicate
creation. Task and statement capture take precedence over ordinary selection and use one
pinned capture bar above every drawing. Each capture mode supplies its own pick order, so
an unrelated circle or round solid cannot intercept a requested point, line, or plane.

Hovering a catalogue row and focusing a statement reference highlight the same semantic
object in the `focus` colour on every visible drawing. The 3D scene and orthographic
drawing receive semantic cues, including round-solid body cues; the net receives explicit
point, line, face, figure, and body focus data beside its selected and hovered states.
Hover never opens or changes anything, and the list drops the highlight when it leaves the
screen, because a `pointerleave` on a removed row never arrives.

Escape is one ladder, one step per press: it first cancels what the user started — statement
reference capture, an unfinished segment, a point drag (cancelled inside the scene, where the
gesture lives), a task-data slot waiting for a pick — and only when there is nothing to cancel
does it return the workspace to rest: `select` mode, no selection, the column at its overview.
Inside a text field Escape belongs to the field.

A click that lands on nothing takes the selection off. The viewport answers it with
`onPickNothing`, raised only when a second pick over every kind — point, segment, circle,
body, face — also misses: the current tool narrows the pick order (in «Перенести точку» it
holds points alone), and a poke at a face must not read as empty space. The miss cancels
nothing that was started: a waiting task field, an unfinished segment and statement
reference capture each have their own Escape rung and their own visible stop button.

Delete and Backspace remove the selected object. The key decides nothing about what
disappears: it takes the object's `danger` action out of `objectActions` — the very entry
the inspector's red button and the menu's last item run — so the question about
dependencies is asked in the same words from all three. An object without such an action —
a face, an edge of the polyhedron — is simply not deleted by any of them. Which presses
belong to the drawing at all is one question, `keyBelongsElsewhere` in `App`: a text field
or the contenteditable statement editor, an open modal (`[aria-modal="true"]`), an open
object menu, a point drag in progress. Every drawing key asks it, so none of them grows a
list of exceptions of its own.

What has just gone is said under the drawing, where it went. `state.message` carries an
`AppMessage { text, undo? }`, and the removing reducers set `undo` — there is one message
channel, not two, and the flag is what tells a change one undo step takes back from an
ordinary notice. A notice goes to the toast in the top bar; a message with `undo` takes
over `.center-status` and stands beside an «Отменить» button, because an interactive board
has no Ctrl+Z and the top-bar undo is far from the object that vanished. The wording is the
reducer's, so the notice is the same whether the deletion started in the menu, in the
inspector or from the key, and it names the object («Точка M удалена», «Конус удалён»)
together with whatever went with it. The message is workspace state: `DraftSnapshot` holds
mathematics only, so the line never enters the document, the undo history, or autosave, and
it expires on the timer every message already had.

Keys `1`–`4` are the rail's tools and `F` fits the figure. The order comes from the rail
itself (`TOOL_ORDER` in `src/ui/ToolRail.tsx`), so rearranging the buttons rearranges the
keys and the two cannot drift. Keys are read by physical position (`event.code`), which
leaves the Russian layout alone, and each button's tooltip names its key so it is learnt in
passing. Presentation disables construction, so it disables the tool keys with it —
«Выбрать» excepted — and «вписать» stays, because framing the camera builds nothing. Space
is deliberately not bound to isometry: it belongs to whichever button holds focus, and
taking it away would break keyboard navigation.

Waiting for task data is started by the user, never by the app: opening a document, reloading
the page, `Новая задача` and rebuilding the figure all leave `activeSlot` null. Otherwise the
platform greets a teacher with a mode nobody asked for, in which a click on the drawing lands
in the statement instead of selecting an object.

Camera navigation is explicit on the canvas (`+`, `−`, and fit). Unfolding stays in the
tool rail behind a divider: it changes the figure rather than the camera, and remains
available during presentation because it does not author the lesson. Presentation mode enters neutral selection mode,
closes both editors and transient capture, then restores the previous interaction mode on
exit. The left drawer is forced to its read-only overview and the right drawer to a
statement-and-data summary plus the prepared solution. UI controls and the figure-dispatch
boundary both reject authoring while active; solution reveal and drawing navigation remain
available.
Every global action the teacher presses stays visible in the top bar — saving, sharing, the
task library, presentation, a new task, help, and account access. There is no `Ещё` menu:
commands one reaches for mid-lesson cannot live behind a disclosure. The room for them comes
from the visible product name, which moved to the left column's overview; the page `h1`
stays in the header, unseen, addressed to the document outline and the screen reader.

## Проверки: свойства против примеров

Геометрия и щелчки проверяются перебором параметра, а не удачно выбранным примером.
`src/geometry/invariants.test.ts` держит два свойства чертежа и два свойства щелчка: по сетке
направлений взгляда нарисованный экватор шара всегда показан хотя бы наполовину, силуэт
существует и остаётся сплошным, у тела всегда остаётся видимая граница; по сетке точек
поверхности щелчок даёт точку на самой поверхности, её точные координаты читаются, а
повторный щелчок по уже поставленной точке её не сдвигает. Дефекты, которые это ловит, живут
в непрерывном параметре (угол взгляда) и в области значений (любое место поверхности) —
пример-одиночка их не показывает, и все три, что здесь описаны, были найдены руками, а не
тестами.

То же для состояний. `e2e/board.spec.ts` проверяет рабочее место целиком в момент, когда его
видят впервые и после перезагрузки: инструмент `select`, никакого ожидания данных задачи,
колонка в обзоре, ответ не показан. Тест на отдельную функцию такого не видит: он начинается
словами «сначала выберите тип задачи» — то есть уже из состояния, которое сам и создал.

## Текст и читаемость

Цвет текста задаётся его ролью, а не оттенком серого. `--text` — основной,
`--text-secondary` — осмысленный вторичный (подсказки, счётчики, статусы, значения),
`--text-decorative` — надписи, которые ничего не объясняют (заглавные шапки разделов,
шевроны), `--text-disabled` — выключенный элемент.

Требование к первым трём измеримо: контраст по WCAG не ниже 4,5:1 — для декоративного
на панелях, где он и применяется, для остальных на всех фонах площадки. Это проверяется
тестом `src/ui/contrast.test.ts` поверх самого `styles.css`, включая запрет на возврат
прежнего слабого токена.

Кегль задаётся шкалой `--fs-body / --fs-secondary / --fs-caption / --fs-micro`.
Инструктивный текст не бывает мельче `--fs-secondary`: его читают с учебной дистанции.
`--fs-caption` остаётся у плотных таблиц и числовых ячеек, смысл которых несёт колонка,
`--fs-micro` — только у заглавных шапок разделов. При грубом указателе вся шкала растёт.

Выключенное состояние — это стиль, а не прозрачность: на проекторе полупрозрачная
кнопка превращается в пятно, а отличать работающее от неработающего всё равно нужно.

### The name of a point

A point carries one name and is written in three notations, and the rule for all three
lives in `src/math/format.ts` — next to each other so they cannot drift apart.

The stored name is ASCII: `A1`, `P10`. It is an identifier and stays ASCII everywhere it
behaves like one — in the document, in point ids, in a share link, in the name field of
the figure editor, and in every parse, comparison, ordering and search. The name field is
typed into, so its own value and its own label are ASCII too; a label announcing `A₁` over
a box holding `A1` would name a different vertex. The traversal a face is named by is
chosen over stored names for the same reason (`storedPointName`): a collator sorts `₁` by
rules of its own, and «Грань AA₁B₁B» must not be findable in the catalogue under another
name.

Everything a person reads shows the index as a subscript — `displayName`, `A1` → `A₁` —
because that is how a teacher writes it on the board. One funnel carries most of it:
`pointName` returns the display form, so every Russian phrase the model builds about a
point (`edgeName`, `faceName`, `describeBody`, `describeDefinition`) is already written
that way, and so are the inspector, the context menu, the status strip, the catalogue and
the object actions built on top. The drawings share a second funnel: the names in
`RenderFigure` are translated once in `App`, and the 3D labels, the net marks and the
orthographic marks are all built from that list.

Inside a KaTeX formula a Unicode subscript is not an index but a letter of its own, set at
full height, so a formula takes `escapeName` (`A1` → `A_{1}`) instead. Where one name is
read in both places at once — the vertices of a section, named in a step line and labelled
on the drawing — both forms are produced from one traversal (`labelPolygon`), so the
numbering cannot part ways.

Search reads a name back with `plainName`: the catalogue matches over whole sentences, and
a teacher types the query as «A1» whatever the row shows.

## Раскладка

Раскладка разведена на две независимые оси; смешивать их в одном медиазапросе нельзя —
именно из-за этого прежний порог одновременно менял число колонок, прокрутку страницы
и деление центра.

**Деление центра** решается container query по ширине холста внутри центральной колонки,
а не окна и не всей колонки: свёрнутая боковая колонка меняет доступную ширину при том же
окне, а рельс инструментов отъедает у колонки постоянные 96 px, к вопросу «помещаются ли
два чертежа рядом» отношения не имеющие. Ширину рельса задаёт самое длинное слово
подписи инструмента: переносить подпись внутри слова нечем — по слогам получается
«Разло-жить», — поэтому слово обязано помещаться в строку целиком. Два чертежа встают рядом, пока каждому хватает
измеренного минимума (390 px), иначе — друг под друга; на ширине телефона объёмная фигура
уступает место выбранному плоскому чертежу, причём сохранённая настройка «фигура рядом»
не меняется и на широком экране фигура возвращается сама.
If the selected companion drawing cannot exist, it is removed from the flex split while
the exact refusal is overlaid on the full-size 3D scene. Unsupported content must explain
itself, but it must not consume half of the workspace with an empty panel.

**Что лежит поверх чертежа** подчинено одной шкале слоёв, записанной переменными
`--z-*` в `:root`. Подписи вершин — это слой, а не число: их взаимный порядок задаёт
сам сценический рендерер, выписывая `z-index` на каждую подпись по расстоянию до
камеры, и без собственного контекста наложения у слоя эти числа выходят наружу — у
фигуры с десятком вершин подписи перебивают плавающие кнопки и всплывающие списки.
Слой подписей лежит над холстом и под всем, к чему тянется рука.

**Полоса чертежа рядом со створкой.** Накладная створка приходит поверх холста и на
узком экране, и в режиме показа. Съеденное ею поле записано переменными
`--drawer-left-inset` и `--drawer-right-inset` на рабочей области: ими пользуются и
угловые группы кнопок, и полоса захвата, отцентрованная не по всей колонке, а по тому,
что осталось видно. Иначе кнопка вроде «Остановить выбор» существует, но нажать её
нечем.

**Посадка плоского чертежа** («вписать» на развёртке и выносном чертеже) считается в
точках экрана, а не долей от размера чертежа: место занимают плавающие группы кнопок
неизменного экранного размера, а подписи крайних вершин выходят за границы геометрии.
`useFlatView` вписывает в холст всё нарисованное вместе с подписями, отводя место под
кнопки только тогда, когда чертёж в них действительно упирается.

Две вещи в этой посадке — про место, а не про размер, и обе обязательны.

Середина холста — это середина чертежа, и центр кадра берётся от геометрии, а не от
измеренной вместе с подписями области. Подписи вокруг геометрии несимметричны («A(A₁)»
тянется вправо от своей вершины), и кадр, отцентрованный по ним, увёл бы чертёж на
ширину подписи: щелчок в центр холста перестал бы попадать в узкую привязку «центр
грани» и сваливался бы в привязку к четвертям. Подписи и кнопки остаются условием на
размер — кадр растёт, пока не вместит их целиком, и поле под кнопки отводится сразу с
обеих сторон, чтобы безопасная область не съехала с середины холста.

Обмер чертежа делается один раз на чертёж и на заранее известном кадре. `getBBox` у
`<text>` не инвариантен к масштабу — очертания глифов берутся из растра устройства, и
тот же текст при другом зуме меряется на доли процента иначе, тогда как геометрия
меряется бит-в-бит одинаково. Мерить заново на каждую посадку значило бы, что «вписать»
на неизменном чертеже даёт каждый раз слегка другой кадр.

**Оболочка** решается по окну. Ширины колонок заданы переменными, а не отдельной
раскладкой на каждое сочетание свёрнутых колонок. До 1400 px центр остаётся на месте
и виден первым, а боковые колонки становятся взаимоисключающими выдвижными панелями: они уезжают за край, но
остаются в дереве — их прокрутка, фокус и смонтированная сцена с контекстом WebGL живы.
Открывает их лента вкладок, и панель встаёт под ней, не закрывая собственную кнопку.
«Режим показа» включается кнопкой в верхней строке, применяет ту же модель при любой
ширине, скрывает глобальную верхнюю строку и оставляет явный выход над сценой. Это временное UI-состояние: в документ,
историю и автосохранение оно не входит.

**The vertical drawing layout** reserves height for exactly two fixed strips. Everything
else belongs in the side rail or overlays the canvas. Appearing content must not resize
the canvas during an interaction because a camera refit would move the point under the
pointer.

Вертикальный рельс сохраняет ширину и в режиме показа, чтобы чертёж не сдвигался при входе
в него. Инструменты построения тогда исчезают, а доступное разворачивание остаётся. Значок
сопровождается подписью: у интерактивной доски нет hover-подсказки, которая могла бы назвать
неочевидную пиктограмму.

Верхняя полоса центра объединяет вкладки «Фигура | Развёртка | Проекция» и ракурсы камеры.
При ширине контейнера от 840 px выбранная вкладка визуально продолжается в поверхность
чертежа; в более узкой колонке остаётся обычной вкладкой, потому что полоса может перенестись.
Нижняя полоса содержит текущий режим, ровно следующее действие и меню «Оформление» с
переключателями и быстрыми видами. Привязка, направление переноса, координаты второго конца
и раскрытие стоят оверлеями над холстом и потому не меняют его размер.

На рабочей десктопной ширине верхняя панель остаётся одной строкой. Ниже 1180 px перенос
разрешён как предохранитель от горизонтальной прокрутки. Сплошной акцент принадлежит
активному инструменту и основному действию; вкладки и глобальные команды отмечаются формой,
не конкурируя с ними тем же цветом.

DOM labels in the 3D scene are laid out after projection in screen coordinates. Vertices
have priority over auxiliary points, the size of the selected object comes next, solution-cue
labels move around all of them, and axis letters yield to everything. When room is tight, a coordinate row disappears before a point name.
An off-camera geometric anchor does not take a cue label with it: the label is clamped to
the visible canvas before axis letters are placed. The origin label `O` is not drawn
separately when a named point already occupies the origin.

The size of the selected object hangs in the same group as the vertex names, so it obeys
the «Названия вершин» switch and the same layout. Its own place is decided across the
line rather than around the anchor: a length sits at the middle of the segment and steps
aside along the screen normal of the projected line, by half the extent of the label in
that direction, so the measured line stays visible at any camera angle; an area sits at
the centre of the face, lifted off the surface away from the centre of the figure. A CSS2D
label always faces the viewer, so rotation never turns a number over.

Visible control wording is also its accessible name. An `aria-label` may clarify a symbol,
but it must contain the label a teacher sees; this keeps screen-reader output and speech
input aligned with the written instructions.

Presentation drawers overlay the drawing without resizing its camera. While a drawer is
open, one workspace-level inset moves the corresponding controls into the still-visible
canvas strip: the scene readout, camera and fit group, and the net/projection zoom, fit, and
length switches all follow the same drawer edge. The inset changes overlay position only;
the stage and canvas boxes remain unchanged, so opening a drawer cannot refit the camera.

## Плотность и зоны касания

Размер задаётся токенами: `--target` — минимальная зона касания, `--control-h` —
видимая высота элемента, `--icon-visual` — размер значка. При грубом указателе все
три растут. Одно число вместо россыпи `min-height: 40px` по файлу.

Зона касания не обязана совпадать с тем, насколько крупно элемент нарисован. Класс
`.hit-target` даёт прозрачное расширение через `::after`: плотность рабочего места на ПК
сохраняется, но промахнуться пальцем нельзя. Условие на соседство обязательное —
перекрывшиеся зоны отбирают нажатия друг у друга, и это проверяется тестом.

Поля ввода и списки расширять так нельзя: `::after` на них браузер не рисует, поэтому
их зона касания — они сами, и `min-height` у них настоящий.

`e2e/targets.spec.ts` перебирает все интерактивные элементы страницы в нескольких
состояниях и проверяет и размер, и отсутствие перекрытий. Проверять по одному разделу
значит гарантировать ровно этот раздел — именно так предыдущая проверка и пропускала
кнопки верхней панели, переключатели и удаление точки.

## Жесты указателя

`src/input/gesture.ts` — единственное место, где решается, щелчок это или протяжка.
Пороги заданы по виду указателя (`mouse` против `coarse`; перо считается грубым), и одни
и те же значения действуют в 3D-сцене, на развёртке и на выносном чертеже: один жест
у доски не может означать на соседних чертежах разное.

Два правила, которые модуль обеспечивает вместо каждой панели по отдельности:

- смещение возвращается с вычтенным радиусом порога, поэтому в момент срабатывания
  чертёж не прыгает на величину порога, а дальше идёт за пальцем один к одному;
- захват указателя берётся на устойчивом элементе (`<svg>`, канвас), а не на том
  дочернем элементе, что оказался под пальцем.

Панели обязаны обрабатывать `pointercancel` и `lostpointercapture`: оборванный системой
жест иначе остаётся «живым», и следующее касание уходит в панораму вместо постановки точки.

Здесь же живёт `LONG_PRESS_MS` — выдержка долгого нажатия, которым у доски открывается
меню объекта. Своего порога смещения у этого жеста нет: им служит порог протяжки того же
указателя, потому что дальше него нажатие уже стало поворотом сцены, и два разных числа
оставили бы промежуток, в котором жест не значит ни того, ни другого.

## Шаги решения

У каждого шага есть устойчивый `id` (`src/solve/types.ts`), и раскрытие считается по
именам шагов, а не по их номерам. Пересчёт решения переносит показанное на новый список
через `reconcileProgress` (`src/solve/steps.ts`): раскрытый шаг обратно не закрывается,
а вставленная в начало нормировка масштаба просто сдвигает счётчик.

Отсюда граница: правка фигуры, вида задачи или данных делает прежнее решение
недействительным, а переключение единицы длины `a` — нет. Оно меняет запись ответа, а не
задачу, поэтому решение пересчитывается синхронно и не устаревает. По той же причине
отмена, не затронувшая фигуру, задачу и данные, не гасит показанное решение.

## Выбор точки

Точка выбирается по экранному расстоянию (`src/scene/screenPick.ts`), а не по объёму
невидимой сферы вокруг неё: сфера растёт вместе с фигурой, поэтому на отдалении зона
попадания сжималась до полутора десятков пикселей, и палец в неё не попадал. Радиус
задаётся видом указателя, которым работали последним. Рёбра и грани по-прежнему
разбирает рейкаст — у них есть настоящая протяжённость.

Нарисованный ореол перетаскиваемой точки под грубым указателем дорисовывается до
реальной зоны попадания: обещать меньше, чем берётся, — значит учить целиться мимо.

## Перенос точки

Перенос — это сессия с замороженной системой отсчёта (`DragSession` в
`src/scene/viewport.ts`). На нажатии запоминаются поверхность сноса, положение точки,
место попадания луча, мировой масштаб пикселя и радиус сцены; до отпускания они не
меняются. Пересчитывать поверхность по текущему положению точки нельзя: она гналась бы
за точкой, которую сама же и ведёт, и разгоняла бы её — так возникали скачки на тысячи
единиц от одного пикселя дрожания.

Отсюда три правила, вынесенные в `src/scene/dragGuard.ts`, чтобы проверяться без WebGL:

- жест не начинается, если луч скользит вдоль поверхности сноса: молчаливый захват
  с нулевым смещением телепортировал точку туда, куда попал луч;
- кадр, в котором мировое смещение несоизмеримо с экранным, отвергается —
  ограничивается шаг, а не координата: медленный осознанный снос по-прежнему уводит
  точку сколь угодно далеко;
- камера не подбирается под выросшую фигуру, пока идёт жест (`refitDecision`);
  отложенный кадр случается на отпускании.

Замерший жест обязан объяснить себя в строке состояния сцены: у доски молчание
неотличимо от зависшей программы. Оборванный жест (Escape, `pointercancel`) возвращает
точку на место действием `drag-cancel` и не оставляет шага отмены.

## Проверки

Общие требования к детерминизму, перебору свойств и полноте корпуса вынесены в
[правила автоматических проверок](testing/automation.md). Здесь перечислены границы наборов.

- `src/**/*.test.ts` проверяют точную арифметику, модель, геометрию, решатели и reducer.
- Обмен с облаком проверяется без сети: `src/app/cloud.test.ts` подставляет поддельный
  `CloudBackend` и воспроизводит отказ сети, расхождение, удаление и смену пользователя.
  Живой HTTP-сервер тут не нужен и только сделал бы прогон недетерминированным.
- Облачный UI проверяет отдельный `playwright.cloud.config.ts`: настоящие Account/Share,
  scoped IndexedDB repository и `CloudSync` работают поверх поддельных внешних границ
  Auth/`CloudBackend`. Test seam включается только сочетанием Vite mode `cloud-e2e` и
  `VITE_CLOUD_E2E=true`; сборка пишется в отдельный `dist-cloud-e2e` и не заменяет production
  `dist`, а обычная production-сборка seam отбрасывает. Сценарии проходят
  signed-out/signed-in/unverified, независимые статусы открытой ревизии и общей очереди,
  online-share и offline fallback, отсутствие отзыва публикации, смену uid без показа чужого draft и
  явное копирование device-задачи в аккаунт.
- `e2e/` проверяет raycasting, Three.js, касания, компоновку, сохранение и упакованную
  страницу — то, чего не видно модульному тесту. Сборка для прогона получает пустой
  `VITE_CLOUD_ENABLED` независимо от `.env.local`, поэтому проверяет поведение по умолчанию —
  самодостаточную офлайновую площадку.
- Этот детерминированный browser-прогон не заменяет live smoke развёрнутого API, сессии,
  PostgreSQL и поведения реальной сети перед выпуском.
- Изменение общего геометрического правила должно иметь модульные тесты и браузерный
  сценарий для пользовательского поведения.

Браузерных проектов два. `chromium` — рабочее место учителя за ПК (1680×1000): центру
хватает ширины на фигуру и плоский чертёж рядом. `board` использует тот же размер окна,
но включает касание и грубый указатель: падение в нём означает различие способа ввода,
а не одновременно изменившуюся геометрию раскладки. Узкие размеры задают сами сценарии
компоновки. Проект гоняет только относящиеся к доске спеки, а не удваивает весь прогон.

These fixed browser-project viewports are deterministic regression probes, not a claim
about the displays teachers use. The manual teacher review uses the modern desktop and 4K
board profiles in the [teacher walkthrough](testing/teacher-walkthrough.md); legacy narrow
sizes remain targeted layout-boundary checks rather than the walkthrough baseline.

`hasTouch` даёт события касания, но `(pointer: coarse)` при этом продолжает не совпадать,
и все правила для доски остались бы непроверенными; `isMobile` совпадение даёт, но меняет
layout viewport и искажает проверки раскладки. Поэтому медиа эмулируется через CDP
(`useCoarsePointer`), и делает это автоматическая фикстура `e2e/fixtures.ts` — руками
в каждом спеке однажды забудешь. Та же фикстура собирает консоль и необработанные
исключения страницы и прикладывает их к упавшему тесту: почему страница перестала
отвечать, видно только изнутри неё.

### What the browser suite waits for

A browser test never waits a number of milliseconds. The scene answers a gesture in
animation frames — drag frames are collected and dispatched once per frame, the drawing
is painted from `requestAnimationFrame` — so tests wait for those frames (`nextFrames`),
and everything else waits for the state it is about: a label that must appear, a draft
that must reach IndexedDB (`waitForSavedTitle`). A fixed sleep is calibrated to one
machine: on a slower one it is a race, on a faster one it is wasted time, and it never
says what it stands for. CI fails the build when `waitForTimeout` reappears in `e2e/`.

The same reasoning applies to the layout: text width is a property of the machine, not
of the product, and the same labels measure wider in another system font. So the check
of the 1280 layout repeats itself with extra letter spacing — the page must not scroll
horizontally with text noticeably wider than the designer's font gives.

In CI the suite runs in four shards, one worker each; the browser is Playwright's own
Chromium, not the one that happens to ship with the runner image, so an update of that
image cannot change what the checks mean. A test rescued by a retry fails the build
(`failOnFlakyTests`); the per-test budget there is wider than locally, because the runner
is several times slower and a budget is a measure of the machine, not a property of the
product.
