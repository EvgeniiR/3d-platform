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

## Набросок: условный чертёж вне точной модели

Школьный задачник часто иллюстрирует условие не точной фигурой, а условным чертежом:
точки и отрезки без единой замкнутой поверхности, «плоскость», нарисованная как
подписанное буквой облако, штрих для частей, скрытых «за» телом, засечки равенства и
стрелки параллельности вместо измеренных величин. Это не частный случай сегодняшних
заготовок — референс не фиксирует одно тело, а иллюстрирует утверждение, часть данных
которого сознательно не определена.

Четвёртая вкладка центральной колонки, «Набросок» (`CenterView: 'sketch'`,
`src/app/document.ts`), — плоская, не вращаемая страница документа для такого чертежа,
рядом с «Фигурой», «Развёрткой» и «Проекцией». В отличие от развёртки и проекции набросок
работает и в документе без единой фигуры вовсе: это основной сценарий — учитель открывает
пустую сцену и сразу рисует условный чертёж из задачника, не дожидаясь готового тела.

**«Фигура рядом».** Набросок слушается общего переключателя `withFigure` наравне с
развёрткой и проекцией: условный чертёж и сама фигура стоят двумя панелями в одном кадре.
Ровно ради этого страница и задумывалась (см. рабочие доки) — размечать уже построенную
фигуру, глядя на неё, а не по памяти. Своё отличие у наброска одно: он единственный живёт и
в документе без единой вершины, и там пара не предлагается вовсе (`pairAvailable` в
`App.tsx` через `isSceneEmpty` из `model/scene.ts`) — пустой трёхмерный станок отобрал бы
половину холста, ничего не показав, а переключатель, который может только это, не должен
стоять доступным.

Раньше набросок не вставал рядом с фигурой никогда, и это было записано принципом: пара
условного чертежа с точным будто бы и есть та путаница, которую страница обязана исключать.
Путаница, которой стоит бояться, — принять схему за посчитанное, и от неё защищает совсем
другое: своя тёплая палитра и рукописный язык вместо `scene/palette.ts`, своя колонка
свойств, и главное — отсутствие у `model/sketch.ts` дороги к решателю, `StatementReference`
и экспорту координат. Две отдельные панели рядом ничего из этого не отменяют.

В паре инструмент один на два чертежа, как у развёртки и проекции: щелчок по холсту
наброска ставит точку наброска, щелчок по грани — точку фигуры, и строка состояния
(`sceneStatus` в `App.tsx`) в этом режиме называет оба чертежа, а не половину экрана.
Инструменты, которых у точной модели нет вовсе — «Карандаш», «Окружность», «Пометка угла»,
«Облако плоскости», «Надпись», — на сцене не ловят ничего (`PICK_ORDER` в `ScenePanel.tsx`
отдаёт для них пустой список), поэтому щелчок по фигуре в таком режиме просто ничего не
делает, а не создаёт что-нибудь неожиданное.

Левая колонка и рельс инструментов по умолчанию остаются колонкой и рельсом того чертежа,
чья вкладка открыта: на «Наброске» это «Набросок», и «Перенести» (единственный способ
подвинуть вершину фигуры — у наброска перетаскивание уже делает «Выбрать») в рельсе не
показан вовсе. Пока пара показана, над колонкой стоит явный переключатель «Набросок /
Построение» (`state.sketchFocus`, `set-sketch-focus` в `store.ts`): он решает, чья это
колонка и чей рельс прямо сейчас, — на «Построении» рельс становится рельсом фигуры (с
«Перенести»), а колонка — каталогом и инспектором `FigurePanel`. Переключение всегда
явное: скрытое автоматическое подключение по месту щелчка завело бы ровно ту неожиданную
активную область, которой площадка избегает. `sketchFocus` — рабочее состояние вроде
активного инструмента: оно не входит ни в `PresentationState`, ни в историю отмены, и
сбрасывается к «Наброску» при уходе со вкладки, при выключении пары и при открытии
документа заново, — общая задача не должна приходить с чужим выбором панели. Вне пары, или
вне «Наброска», колонка и рельс просто следуют вкладке, как раньше. Выбор объекта фигуры
щелчком по сцене при этом не теряется — он и раньше шёл не в левую колонку, а в поле
условия, и работает как работал (`pick-point` в `store.ts` без активного поля задачи ничего
не делает).

**Дверь в документ без фигуры.** Вкладка «Набросок» открыта всегда, вне зависимости от
того, есть ли в документе фигура. Документ без единой точки и без круглого тела
(`scene.points.length === 0`) достигается через «Изменить → Шаблон многогранника →
Пустая сцена» (`set-template('empty')`, `store.ts`) — единственная дверь к этому
состоянию. «Пустая сцена» остаётся в списке заготовок, рядом с кубом и призмой, потому
что отвечает своему, другому сценарию: ручной сбор произвольного выпуклого многогранника
по одной вершине (см. `HelpModal`), а не рисование условной схемы. Рисовать схему учитель
начинает прямо на странице «Набросок», без похода в «Изменить» вовсе, — набросок работает
независимо от того, какая фигура (или её отсутствие) сейчас в сцене, и никогда не читает
её точки.

Опустошение фигуры (`set-template('empty')`) в документе, у которого условие уже называет
саму фигуру — ссылкой `{kind: 'figure'}` (обозначение вроде «ABCD») или
`{kind: 'parameter'}` (её собственный размер, «ребро a») — раньше оставляло такую ссылку
дальше, годной только на то, чтобы вечно значить «фигура не задана» или «параметр
недоступен». Это не временная нехватка данных, которую предупреждение «В условии есть
недоступные объекты» обязано ждать, — это постоянное противоречие. `rebuild` (`store.ts`)
убирает такую ссылку в том же шаге, что убирает саму фигуру
(`statementReferencesFigure`/`statementWithoutFigureReference`, `tasks/statement.ts`) —
тот же приём, которым `objectActions.ts` берёт с собой зависимое при удалении того, от
чего оно зависит, а не оставляет его сломанную ссылку предупреждению на потом. Нетронутое
условие по умолчанию (`edited: false`) целиком пересобирается заново —
`createTaskStatementNodes` само умеет открыть фразу без фигуры («Найдите …» вместо «Для
фигуры {фигура не задана}, найдите…»). Условие, которое учитель уже правил рукой
(`edited: true`), не переписывается целиком — трогается только ссылка на саму фигуру, а
сама формулировка остаётся: свою работу площадка не выбрасывает по умолчанию.
`rebuildLoss`/`isLossless`/`describeLoss` (`store.ts`) знают про эту потерю отдельным
полем `figureReference` и называют её в том же диалоге подтверждения, что и пропавшие
точки или отрезки, — тот самый диалог «Это другая фигура», которым `FigureEditor`
(`ui/FigurePanel.tsx`) уже спрашивает перед сменой заготовки, одной фразой говорит всё,
что уйдёт вместе со сменой.

Ссылка на точку, грань или тело, которые учитель построил и удалил отдельно от фигуры,
этим не тронута — предупреждение «В условии есть недоступные объекты» по-прежнему
появляется и остаётся честным для неё: это чужая потеря, а не потеря фигуры, и чинится
она как раньше — в редакторе условия (щёлкнуть недоступную ссылку и заменить или удалить,
либо переключить условие на «Обычный текст»). `rebuild` ничего в условии не трогает сверх
снятой ссылки на фигуру — молчаливая правка остального текста задачи в обход открытого
редактора была бы более удивительным поведением, чем оставленное на виду предупреждение.

**Модель.** `Sketch` (`src/model/types.ts`) — `points`, `lines`, `blobs`, `labels`,
`strokes`, `circles`, `angles`, `areas`, поле `Scene.sketch`. Координаты точек и вершины облака —
простые `number`, а не `Rad`: у наброска нет точной алгебры (радикалы `Rad` существуют для
величин, которые доказывает решатель, а набросок ничего не доказывает), а простые числа
переживают `JSON.stringify` целиком — экспорт файла, ссылку, отмену действия. Сетка, к
которой щёлкает точка наброска, построена на том же шаге (`COORD_STEP` в `model/drag.ts`),
которым щёлкает точка сцены, — на том масштабе, в котором страница открывается, обе
страницы одного документа ощущаются одним и тем же местом (лесенка шага — ниже, «Сетка»).

Four additional lists each answer a distinct textbook-diagram need:

* `strokes` — свободный карандашный штрих: то, что учитель провёл рукой, ломаной, какой
  провёл (`simplifyStroke` в `ui/sketchStroke.ts` только прореживает точки, никогда не
  выпрямляет), нарисованное гладкой открытой кривой. Optional `arrow` turns the same
  stroke into a curved leader/connector without introducing another drawing tool. Он никого не называет и никем не
  назван — в этом и смысл инструмента: стрелка к обсуждаемому месту, фигурная скобка,
  штриховка уголка, то есть пометки, для которых ни один тип модели никогда не заведёт
  имени.
* `circles` — окружность и эллипс одним типом, потому что на схеме это один предмет с двух
  сторон: анфас — окружность планиметрической задачи, в ракурсе — основание конуса или
  цилиндра, которое учебник рисует эллипсом. `style` отвечает на единственный вопрос
  «какая часть очертания скрыта»: `'solid'`, `'dashed'` целиком, или `'far-dashed'` —
  ближняя половина сплошная, дальняя штрихом, как рисуют основание стоящего тела.
  `rotation` поворачивает эллипс как нарисованный объект, не превращая его в вычисленное
  сечение.
* `angles` — пометка угла: дуги (или квадратик прямого угла) при вершине с необязательной
  подписью, записанная тремя точками наброска, поэтому едущая вместе с ними. Она ничего не
  утверждает о чертеже: `square` — это «считаем угол прямым», а не измеренные координаты,
  ровно как `equalMarks` на линии утверждает равенство, которого рисунок соблюдать не
  обязан. Без своих трёх точек угол нечем нарисовать, поэтому `deleteSketchPoint` уносит
  пометку вместе с любой из них.
* `areas` — a closed polygon defined by three or more existing sketch points. `style`
  chooses a light fill or hatch so a section/face reads as an area while its authored
  boundary lines and points remain independent objects.

`SketchLine.kind` различает отрезок, луч, прямую и вектор; отсутствие поля в старом
документе означает отрезок. `occludedBy` хранит id тех облаков-плоскостей, за которыми
линия проходит: это намеренно явная авторская связь, а не вывод из пересечения контуров —
линия, лежащая в плоскости, остаётся сплошной. `perpendicularTo` так же явно связывает один
конец линии с плоскостью ради значка прямого угла, не утверждая измеренную ортогональность.

`SketchLine.caption` — подпись, едущая с серединой линии («a», «5 см», «h»), в отличие от
`SketchLabel`, который стоит там, где его поставили. Флаг `accent` (`SketchAccent`) есть у
объекта любого вида и означает везде одно: «это то, о чём идёт речь». Именно флаг, а не
палитра: палитра пригласила бы чертёж в пяти цветах, который не подчёркивает ничего, а
один акцент оставляет страницу читаемой и оставляет выбор цвета теме, а не документу. Точки
наброска именуются в собственном пространстве имён (`nextSketchPointName` в
`model/sketch.ts`), начиная заново с «A», а не продолжая буквы фигуры: подпись — это то,
что отличает условную точку от настоящей вершины, и общий счётчик стёр бы этот сигнал.

Точка наброска, появившаяся щелчком по пустому месту в инструменте «Линия / ломаная»
(`sketch-draw-at`, `app/store.ts`), помечена `origin: 'line'` — та же мысль, что у
`ScenePoint.origin: 'segment'` в точной сцене: конец построения, а не отдельно
запрошенная точка. Точка, поставленная инструментом «Поставить точку», и точка готовой
схемы (`model/sketchPresets.ts`) этого поля не несут — учитель попросил их отдельно, и
удаление линии их не касается. Удаление линии (`remove-sketch-line`) снимает её саму и
каждый её конец с этой пометкой, если конец не назван никакой другой линией —
`deleteSketchLineWithOwnedPoints` в `model/sketch.ts`, зеркало
`removeSegmentsWithOwnedPoints` из `app/store.ts` для точной сцены: одна и та же точка,
общая для двух линий, переживает удаление одной из них, если вторая её ещё держит.
Сообщение об отмене называет обе потери одной фразой («Линия наброска удалена; вместе с
ней N точка/точки/точек»), как и `removeSegmentsWithOwnedPoints` называет отрезок и
точки вместе. Удаление самой точки (`remove-sketch-point`) снимает линии, которые её
называли, но не идёт дальше вторым концом — то же однослойное правило, что и
`withoutPoint` в `model/scene.ts` применяет к точной сцене.

`src/model/sketch.ts` — чистые функции по образцу `model/scene.ts`, без единого импорта
из `./scene`, `../solve` или `../geometry`. Это не только обещание, а структурный факт:
у модуля нет дороги ни к решателю, ни к `StatementReference`, ни к экспорту координат.
Продуктовая граница «Граница с точной моделью» из предложения о наброске (см. рабочие
доки) реализована как граница импортов, а не как правило, которое можно забыть
соблюсти в новом месте.

**Персистентность.** `Sketch` живёт в `Scene`, а не в `PresentationState`: последнее
явно исключено из истории отмены (см. «Состояние и сохранение» ниже), а набросок рисует
рука учителя и обязан отменяться и автосохраняться наравне с точками и отрезками фигуры.
Поскольку история хранит `DraftSnapshot.scene` целиком, отмена и автосохранение наброска
работают без отдельного кода. A version 12 or older document receives an empty `Sketch`
while migrating; a version 13 document migrates its existing sketch unchanged through
the v14 and v15 compatibility boundaries. `DOCUMENT_VERSION` is 15.

An unfinished two-click construction and an active drag are interaction transactions, not
document states. The persistence boundary projects either one back to its settled origin
before producing both `toDocumentState` and the draft-history record. Autosave therefore
cannot capture a line-owned orphan point or an uncommitted drag even when its delayed
callback closes over the transient state. Most unrelated document/history actions first
settle the private construction transaction; presentation-only notices remain neutral so
an async status clear cannot unexpectedly terminate a line.

Statement-reference insertion and replacement are the deliberate exception: choosing an
object for the statement must not throw away the first endpoint of an exact or sketch
line. If that endpoint was auto-created, the reducer temporarily detaches the private top
history entry, commits the statement edit against the settled document, and resumes the
same transient scene on a new private origin containing the edited statement. Cancelling
the line consequently keeps the reference; completing it makes the line the next Undo
step. Persistence performs the same settled projection, so it stores the new reference
and its public history entry while still excluding the temporary endpoint. This ordering
also remains bounded at the 30-entry cap and never exposes the endpoint alone through
Undo, Redo, reload, or a delayed autosave.

Every sketch collection is parsed in two ID passes. The first pass validates and reserves
all explicit IDs, including ones that occur after an item without an ID; only then does the
second pass allocate deterministic IDs for omitted fields. This prevents a generated ID
from stealing a later authored one. Duplicate or malformed explicit IDs invalidate the
sketch consistently for points, lines, blobs, labels, strokes, circles, angles and areas.

Version 14 is an explicit compatibility boundary for `SketchLine.kind`, `occludedBy`,
`perpendicularTo`, `SketchCircle.rotation`, and the other extended sketch presentation
fields. Their defaults are backward-compatible, so the v13→v14 migration is an identity
rewrite. The new number is still required in the other direction: a v13 application must
refuse a v14 lesson instead of opening it and silently erasing fields it does not know
when it saves. This follows D-076: migration is forward-only, and newer documents remain
recoverable rather than being guessed at.

Version 15 adds the common optional `SketchLabelPlacement` contract to object-owned text:
`SketchPoint.name`, `SketchLine.caption`, `SketchAngle.label` and `SketchBlob.label`.
`offset: [x, y]` is measured in model-space sketch units (positive Y points up), and
`hidden: true` suppresses only the text, never its owner. Missing placement means the
automatic anchor and visible text; zero offset and visible state normalize back to a
missing field. The v14→v15 migration is therefore an identity rewrite. The number still
must change: a v14 client has to refuse v15 rather than silently erase label placement on
save. Free `SketchLabel` text already owns its absolute position and deliberately does not
use this contract; circles have no label field.

Placement coordinates have one persisted and displayed precision: finite values normalize
to three decimals at the model/parser boundary. Numeric controls keep a local draft,
validate on Enter or blur, and use a globally monotonic focus-visit token in the history
edit key. Keystrokes within one visit coalesce, while returning to the field — even after
the inspector unmounts — starts a distinct Undo step.

`SketchPoint.origin` не потребовало нового номера версии, тем же рассуждением, что и его
образец: `ScenePoint.origin: 'segment'` тоже был добавлен без бампа. Документ, записанный
раньше этого поля, не содержит его у своих точек наброска, и `parseSketchPoints` читает
отсутствующее поле как «поставлена нарочно» — безопасное значение по умолчанию: точка
такого документа просто продолжает не удаляться вместе с линией, как и до этого
исправления, а не начинает исчезать неожиданно для документа, который его не предвидел.

Чтение испорченного наброска не отказывает всему документу. `parseSketch` разбирает
`raw.sketch` в свой собственный, приватный `Issues` (`parseSketchFields`), и если там
нашлась хоть одна ошибка, весь набросок целиком заменяется на `emptySketch()`, а находка
всплывает в общий список одним `issues.warn`, а не `issues.error` — документ открывается.
Это тот же манёвр, которым D-012 уже лечит исчезнувшую ссылку `StatementReference`
(`parseStatementReference` там же), доведённый до предмета целиком: граница строгости в
файле проходит не «сцена целиком свята», а «то, от чего зависит остальной документ, свято
— то, от чего не зависит ничего, кроме себя самого, можно потерять, но не ценой всего
документа». Набросок как раз такой: `model/sketch.ts`'s собственная граница импортов
гарантирует, что ни один другой объект документа никогда не читает поле наброска, поэтому
сломанный набросок физически не может испортить ничего снаружи себя — в отличие от
дублирующегося id точки или отрезка на несуществующую вершину, которые всё ещё отказывают
документу целиком, потому что от них зависят другие объекты сцены.

**Панель.** `src/ui/SketchPanel.tsx` — плоская SVG-панель по образцу `NetPanel`/
`ProjectionPanel` (общий кадр `useFlatView` из `flatFrame.ts`), не WebGL: чертёж не
вращается, поэтому метка, поставленная один раз, не «уезжает» при повороте камеры — то,
чего вращаемая сцена дать не может в принципе, а не только не даёт сегодня. Панель рисует
ровно то, что лежит в модели, координата в координату: без вычислений, без оболочки, без
резолвера. Кадр по умолчанию — фиксированный запас координат, а не подгонка под пустой
чертёж: значение `content`, которое передаётся в `useFlatView`, никогда не пересчитывается
на лету (в отличие от `NetPanel`/`ProjectionPanel`, где новая фигура — новый чертёж и
законный повод перекадрировать). У наброска положение точек не образует «фигуры», ради
которой стоит перекадровать вид при каждой правке — переезд кадра на каждый клик или, хуже,
на каждый кадр перетаскивания выглядел бы как чертёж, дёргающийся под пальцем. Свежий обмер
по актуальному содержимому наброска считает отдельная функция и делает это только по явному
нажатию «вписать».

Визуальный язык наброска нарочно не пересекается ни со сценой (`scene/palette.ts`), ни с
развёрткой и проекцией: тёплая «карандашная» палитра, курсивные подписи, неровная
рукописная кривая вместо эллипса для облака плоскости (`cloudPath` в `SketchPanel.tsx`,
кривая Catmull-Rom через детерминированно «дрожащий» контур — не `Math.random`, чтобы
результат был воспроизводим). Условный чертёж не должен даже мельком читаться как снимок
посчитанной модели (AGENTS.md: «не выдавайте приближённую визуализацию за точную
математику»).

У облака при этом два ограничения, и оба взяты с чертежей задачника, а не из вкуса.
Ширина и высота берутся из протяжки по отдельности, контур в неё вписан и не
поворачивается по направлению жеста: плоскость рисуют широкой и плоской, а высота,
выведенная из длины диагональной протяжки, давала облако во всю высоту холста и уводила
его далеко за обведённое место. Размах «дрожания» балансирует между двумя провалами,
оба найдены только на глаз, не тестом: изначальный размах в районе ±44% резал контур
впадинами и выбрасывал шипы — облако читалось как пятно, а не плоскость; исправление,
уменьшившее его до нескольких процентов, перестаралось в другую сторону — контур стал
чистым эллипсом, и «неровная рукописная кривая» осталась только в комментарии, а не на
экране. Текущая амплитуда (`wobble` в `sketchCloud.ts`) даёт пик около четверти радиуса
и заметную рукописную волну по всему кругу, не срезая контур и не выбрасывая шипов —
её собственный тест проверяет обе границы, а не только числа.

Ореол подписи (заливка фона под текстом, чтобы буква читалась поверх линии) обязан
приходить инлайновым числом в координатах чертежа, как на развёртке и проекции
(`strokeWidth={halo}`), а не значением в стилях с суффиксом `px`: `stroke-width` у
SVG-текста читается в пользовательских единицах чертежа, и «3px» в стилях означало бы три
единицы чертежа — во много раз больше самой подписи, и её ореол утаскивал под фон
заливки соседние точки и линии целиком (пройдено на глаз при ручной проверке этой
страницы).

**Инструменты.** `InteractionMode` (`src/app/store.ts`) расширен пятью режимами только для
наброска — `'pan'`, `'blob'`, `'label'`, `'pencil'`, `'circle'`, `'angle'` — а
`select`/`points`/`draw` означают на условном чертеже ровно то же действие, что на
точной модели: учитель не учит второй словарь. A separate sketch `move` tool is intentionally
absent: Select already provides direct manipulation, so two modes must not assign different
meaning to the same drag. «Обзор» (`pan`) stands first in the rail — the hand that moves the
sheet, and no other page has one (there a drag already moves the sheet or turns the camera);
the three shared tools follow it, and the sketch's own tools come after them.
`ToolRail` (`src/ui/ToolRail.tsx`) показывает набор инструментов, зависящий от
текущего вида (`toolsFor(view)`), и клавиши 1–9 берутся из того же списка
(`toolOrderFor(view)`) — так же, как раньше 1–4 брались из единственного списка `TOOLS`
(теперь `STANDARD_TOOLS`/`SKETCH_TOOLS`).

Each tool has exactly one name. A `ToolSpec`'s `ariaLabel` therefore *starts with* its
visible `label` and only then explains, so the caption a teacher reads, the name a screen
reader announces and the phrase voice control accepts are the same words (WCAG 2.5.3
«Label in Name»); prose anywhere else that names a tool spells it the way the button does.
«Линия / ломаная» broke that once — it was announced as «Построить линию», and the sketch
column taught that third spelling in turn. `src/ui/ToolRail.test.tsx` holds the property
over every tool of every view in every rail state rather than over one example.

«Карандаш» ведёт штрих протяжкой и прореживает его один раз, на отпускании: порог
прореживания задан в экранных точках и переводится в координаты чертежа текущим масштабом,
поэтому рука, проведшая по стеклу одно и то же расстояние, оставляет один и тот же штрих на
любом увеличении. A click leaves no stroke at all: `simplifyStroke` requires the pointer
to have travelled at least the click slop of its own pointer kind (`gestureSlop`).
Otherwise a pixel of hand tremor cleared the thinning filter and left a stroke about a
pixel long — invisible on the paper and still selectable, exactly the hidden-but-active
object AGENTS.md forbids. The distance is measured along the trail, not from its start to
its release: a freehand circle closes where it began, and a straight-line test would throw
it away. «Окружность» тянется от центра, и оба конца протяжки — и центр, и обод —
проходят через ту же привязку, что и любая другая постановка: окружность можно построить с
центром ровно в точке и провести ровно через другую точку, а обе полуоси выходят целыми
шагами сетки, а не пиксельным расстоянием до центра, который с тех пор округлился.
Почти круглая протяжка выправляется в настоящую окружность — той же услугой и за тем же
переключателем «К опорным направлениям», что и почти горизонтальная линия. «Пометка угла»
собирается тремя щелчками по уже поставленным точкам (вершина, затем по точке на каждой
стороне), показывает набранные точки прямо на чертеже и называет следующий шаг в строке
сообщений: инструмент, который молча ждёт ещё двух щелчков, учитель бросает на полпути.

«Линия / ломаная» не заставляет после каждого ребра снова выбирать начало: созданный конец
становится началом следующего звена, а повторный тап по нему, кнопка «Завершить ломаную»,
Escape или смена инструмента заканчивают цепочку. Тип линии, видимость, число засечек
равенства и стрелок параллельности, вид очертания окружности, число дуг и квадратик угла
задаются явными вариантами, а не кнопками-циклами: текущее состояние видно до нажатия и
доступно одним действием на интерактивной доске. Подпись у линии и выделение цветом
остаются свойствами выбранного объекта, а не отдельными инструментами, ровно как в
задачнике штрих значит «скрыто», а не «другая сущность».

The chosen line kind is sticky and visible before construction, so a run of rays or vectors
does not require post-editing every object. Directed kinds retain endpoint semantics when
reversed: vectors/rays swap their authored ends and dependent endpoint properties together.
A compact quickbar exposes only the frequent property groups; the full inspector remains the
single home for captions, relationships and destructive actions.

Plane relationships use `SketchRelationPick` rather than enumerating every plane in the
inspector. «Выбрать плоскости на чертеже» enters a canvas-pick submode, highlights the
chosen clouds and commits the complete `occludedBy` set atomically on «Готово»; the
perpendicular workflow chooses one cloud the same way. Escape cancels without a history
entry. Ни один из этих жестов не пытается вывести пространственное отношение из плоских
координат: visual overlap alone never authors a relationship.

Там же у линии стоит «Добавить середину»: она ставит обыкновенную точку
наброска ровно посередине — не связь, а точку, поставленную один раз, потому что у наброска
нет вычисляемой зависимости и решателя, который держал бы такое обещание при
перетаскивании конца
(`sketchLineMidpoint` в `model/sketch.ts`; одноимённое действие точной сцены, наоборот,
хранит `PointDef: { kind: 'midpoint' }` и остаётся серединой именно потому, что там есть
кому её пересчитать). Кнопка гаснет, когда точка там уже стоит, — тем же приёмом и теми же
словами, что и `midpointActions` в `app/objectActions.ts`.

**Construction aids: preview and snap while placing a point or drawing a line.** A
schematic drawing is made almost entirely of right angles (a perpendicular to a plane), a
level base line, and parallels — and a raw tap, quantised only to the coordinate grid, gets
none of these right by luck. `resolveDrawSnap` (`src/ui/sketchSnap.ts`, a plain module with
no React or DOM, for the same reason `sketchCloud.ts` and `sketchPick.ts` are split out: the
node test suite cannot reach a `.tsx` component at all) resolves where the pointer lands,
in priority order:

1. **An existing point**, within the ordinary pick radius (`pickRadiusPx`: 10 px mouse,
   20 px touch) converted into sketch-coordinate units — or, while the grid is on, anywhere
   inside the grid cell that point sits at the centre of, which is exactly the region the
   grid would round onto its coordinates anyway (`pointUnderPointer`). Landing on one reuses it —
   `sketch-draw-point` for the draw tool's own existing reuse, or a refusal with «Здесь уже
   есть точка N» for a standalone point (`add-sketch-point`'s own duplicate guard in
   `store.ts`, the same message `pointAtHit` already gives the exact scene for the same
   case) — rather than planting an unnamed twin on top of a named point. Any *other* rule
   below that happens to resolve exactly onto an existing point reuses it too
   (`reusingExistingPoint`): two alignment axes crossing at the very point that supplied
   both, a locked direction running through a point too far away for the pick radius. An
   unnamed second point at the identical coordinate is indistinguishable on screen, and a
   line built to it would silently be built to the wrong one of the two.
2. **An authored circle/ellipse feature** within the same pixel-derived tolerance: its
   centre or closest outline point. Exact line–ellipse and ellipse–ellipse intersections,
   including rotated, eccentric and tangent cases, are offered ahead of a merely nearby
   outline point. The same global-nearest `ellipseClosestPoint` geometry handles the
   remaining outline snap. Line candidates use the two authored endpoints, never the
   finite visual extension used to draw rays and infinite lines, so changing a line kind
   does not silently change construction semantics.
   The line×ellipse and ellipse×ellipse preparation is cached by a geometry-only tuple
   key. Renaming, styling or moving an owned label replaces immutable model arrays but
   reuses the same prepared intersections; a coordinate, radius or rotation edit changes
   the key and recomputes them.
3. **A clean direction from the line's own start**, only while drawing a line's free end:
   the fixed 45° ladder (horizontal, vertical, both diagonals — `ANGLE_STEP_DEG`), or the
   direction of an already-drawn line, matched within `ANGLE_TOLERANCE_DEG` (6°) of the
   pointer's own angle from the start. A line touching the start point resolves as
   `'extension'` (continuing it collinearly); any other line's own direction as
   `'parallel'`; the ladder itself as `'angle'`. Nearer-in-angle wins on its own; an exact
   tie prefers `'extension'` over `'parallel'` over `'angle'`, since reusing a line the
   teacher already drew is a stronger signal than an arbitrary clean angle.
4. **A line already drawn** (`kind: 'on-line'`), when the pointer is within the pick radius
   of one, with the perpendicular foot *between* its two endpoints rather than out on its
   continuation. A point marked *on* a line is the commonest thing a schematic asks for —
   the foot of a height, where a section crosses an edge, the point a segment is divided at
   — and before this the page could only place one on a horizontal or a vertical line, and
   then only by accident: the row or column alignment through that line's own endpoint
   happened to run along it. On a slanted line there was no candidate at all, so no amount
   of care let a teacher put a point on one. Unlike the alignment below, this is **not**
   gated behind «К опорным направлениям»: it belongs with rule 1, landing on geometry that
   is already drawn and visible, not with the construction aids. A teacher who taps a line
   means the line.
5. **Level alignment with another point already on the sketch** (`kind: 'align'`) —
   horizontal (level row) and/or vertical (level column), the way a layout tool's "smart
   guides" offer an alignment as the cursor nears it. Only named, model-level points are
   candidates, never a line's midpoint (a computed position the teacher never placed) or a
   plane cloud's wobbly boundary (`sketchSnap.ts`'s own doc comment has the full defence of
   both exclusions, plus why a second 45° ladder anchored at other points was rejected too).
   Tolerance reuses `pointRadius`, but as a perpendicular offset from the point's own row or
   column — a straight corridor along the guide, not a circle around the point. A second,
   independent limit bounds *how far away* the source point may be: `SketchSnapOptions.
   alignReach`, which `SketchPanel` sets to `ALIGN_REACH_SHARE` (0.8) of the shorter side of
   the frame actually on screen (`alignReachFor` over `visibleGridFrame` — the same
   rectangle the grid is drawn across). A row and a column run across the whole plane, so
   without it the nearest point on one could be a mark far off in the drawing or scrolled
   out of sight, silently claiming a placement and drawing a rail towards nothing visible;
   past the reach the candidate is dropped exactly as if the pointer had never been level
   with it. It is a plain distance to the point, measured against the shorter side, so the
   rule reads the same in every direction. Step 4's lines are deliberately *not* bounded
   this way — a line only ever catches with the pointer on the stroke itself, which is on
   screen by definition. When a direction lock (step 3) is also active, the two no longer compete for the same point:
   they **compose**. A direction constrains which way the segment points; an alignment
   constrains one coordinate of where it ends — different degrees of freedom, so the ray
   from `start` and the alignment line through the other point simply cross, and that
   crossing is the resolved point (`kind` still reports the direction, since it picked the
   ray; `guides.length === 2` is what shows a viewer that two things composed). This is what
   lets a teacher draw level with an earlier horizontal line *and* land exactly under its far
   end in one gesture — the bug composition exists to fix: the direction lock used to win
   outright and alignment never got a say once one had already fired. Composition only fires
   when the ray is not (near-)parallel to the alignment line — `MIN_COMPOSE_ANGLE_DEG` (10°)
   is the least angle between them, chosen so the intersection's reach along the ray never
   exceeds roughly 5.8× the plain gap between `start` and the alignment's row/column
   (`sin(10°) ≈ 0.174`); below the threshold the alignment candidate is simply dropped and
   the direction lock alone resolves, same as if no candidate had been nearby. Only one
   alignment axis can ever compose with an active direction (the ray already pins the point
   down to one free parameter, so a second axis would generically ask it to also pass
   through an unrelated line); when both a row and a column candidate qualify, the same
   "nearest to the pointer" comparator that picks a winner within one axis picks which axis
   composes. A standalone point (`start === null`) has no direction to compose with, so its
   own two alignment axes — row and column from two different points — compose with *each
   other* instead, the classic "point level with one thing, beside another" case; that,
   too, is the same rule, not a special case: at most two guides ever draw, because a point
   in the plane has exactly two degrees of freedom and every guide claims one of them.
6. **The coordinate grid**, at the step the grid on screen is actually drawn at
   (`SketchSnapOptions.gridStep`, chosen by `gridStepFor` — see «Сетка» below). It applies
   in two places, not one. Once none of the above matched, it rounds the raw pointer itself,
   both coordinates. And whenever a lock above left exactly one degree of freedom over — a
   direction ray's length (step 3), or sliding along a lone constraint (steps 4 and 5) — it
   claims *that* freedom: the resolved point slides **along** the locked line to the nearest
   grid crossing (`slideOntoGrid`), never off it. Both switches therefore keep their promise
   at once, which is the bug this rule fixes: the grid used to stand aside whenever a lock
   had fired, so it quietly stopped working at exactly the directions a schematic is made of
   — a line drawn horizontally, vertically or at 45° ended wherever the pointer happened to
   sit along its ray, while the same line drawn at 63° landed on a grid node. Two axes are
   tried and the shorter travel wins, so the move is never more than ≈0.71 of a cell — the
   bound plain grid rounding already carries when it moves a point diagonally. Where nothing
   is free the grid stays out: two constraints crossing, a ray crossing a constraint, an
   existing point, a circle centre or an intersection are already fully determined, and a
   point on a circle's outline is free only along an arc, which this rule is not stated over.
   Two edges the rule refuses on purpose: a slide that would leave a drawn line between its
   own endpoints (the plain foot stands instead), and one that would land at or behind the
   ray's own start — rounding a short segment's length down to nothing would put its free end
   back on the start point, which finishes the polyline instead of drawing it.
7. Otherwise the raw pointer position, unrounded.

Rules 4 and 5 are two forms of one idea. A row through another point, a column through
another point and a drawn line are the same kind of thing: a straight line the resolved
point has to lie on, claiming exactly one of its two degrees of freedom (`Constraint` in
`sketchSnap.ts`). Everything the module does with them is stated once over that type — one
constraint gives the pointer's perpendicular foot on it, two give their crossing, and an
active direction lock crosses whichever one the ray meets. Two of the cases that falls out
of were the whole point of writing it that way: **the crossing of two drawn lines** (the
intersection of the diagonals, a section meeting an edge) and **a line drawn at a locked
angle ending exactly on another line**. `MIN_COMPOSE_ANGLE_DEG` guards every crossing
against the near-parallel case, and a drawn line only ever counts between its own endpoints
— extending one past its end is what the `'extension'` direction lock is for, and it says
so with a guide ray.

Two toggles gate steps 3, 5 and 6 (`sketchAnchorSnap` gates 3 and 5, `sketchGridSnap`
gates 6; circle features and rule 4 are behind neither). They are independent in the sense
that either can be switched off without the other, and *not* independent in what they
produce together: with both on, `sketchGridSnap` also decides where along steps 3, 4 and 5
the point lands, which is what step 6 above describes. Both are `AppState`
fields alongside
`faceSnap`, neither persisted (workspace-only, like `faceSnap`). Both live together in one
`overlay-group` inside `SketchPanel`'s own overlay, over the top-left corner of the canvas
— the platform's own idiom for "a few short words boxed together read as one group"
(`.overlay-group`, `styles.css`), the same bordered box `ScenePanel`/`NetPanel` already use
for their own overlay controls. They were first split across two different surfaces (the
canvas and the shared «Оформление» popover), reasoned as "the angle lock is reached for
mid-construction, grid precision is a quiet background preference set once" — overturned
by product judgement: two settings that both answer "where does a new point land" read as
one mental model, and splitting them across two homes cost more than the difference in how
often each is touched was worth.

`sketchAnchorSnap` («К опорным направлениям») is on by default — the product ask was an
opt-out, not an opt-in, because a schematic without it is mostly luck — and its own
`Switch` is shown only in `points`/`draw` mode, the same mode-gating `faceSnap`'s own
switch already uses in `ScenePanel`: a label has no direction to lock onto
(`resolveDrawSnap`'s own doc comment above), so the toggle would do nothing in `label`
mode and a teacher placing one has no use for it. `sketchGridSnap` («Привязка к сетке») is
also on by default, preserving the always-quantised behaviour this feature started from,
but follows its own, *wider* mode gate — `points`/`draw`/`label`/`circle` — rather than copying the
anchor toggle's: the grid rounds a label's position exactly as it rounds a point's or a
line's free end (`resolveDrawSnap`'s call from `label` mode passes `grid: props.gridSnap`
unconditionally, see step 6 above), so narrowing it to `points`/`draw` would hide a control
that still visibly changes what happens in `label` mode — a control vanishing exactly where
a teacher would look for it is its own defect, the same one the mode-gating already avoids
in the other direction (not showing it in `select`/`blob`, where neither toggle
changes anything). The shared «Оформление» popover no longer carries a «Набросок» group at
all: the grid toggle was its only member, and moving it out of the popover left nothing
else there to gate on `centerView === 'sketch'`.

Rejected: bundling both under one switch, the way `faceSnap` covers both an exact scene's
angle ladder and its grid together — a sketch coordinate is a plain number with no algebra
to protect (unlike the exact scene's ℚ(√2,√3) motive for the same round-solid ladder,
described below), so the grid here is purely a look, not a guarantee, and a teacher wanting
angle help without forced rounding — or the reverse — has no reason to be denied one without
the other.

**Сетка.** Клетка под чертежом — настоящая геометрия, нарисованная в SVG в координатах
самого чертежа: она едет при панораме и масштабируется при увеличении вместе с ним. Раньше
её рисовал CSS-фон с размером клетки в процентах от элемента — картинка, которая не ехала и
не масштабировалась, а «Привязка к сетке» тем временем округляла точку до `COORD_STEP`
координат чертежа. Общего между двумя «сетками» не было ничего, поэтому точка, обещанная «на
сетке», вставала на виду между клетками, а переключатель обещал то, что учитель не мог
проверить глазами. Теперь шаг выбирает `gridStepFor` (`src/ui/sketchGrid.ts`), и это тот же
самый шаг, к которому округляет привязка: одно значение считается один раз за отрисовку и
уходит и в разметку, и в `resolveDrawSnap` — расходиться им негде.

Шаг не постоянный, а лесенкой из степеней двойки вокруг `COORD_STEP`. Постоянный обязан быть
неправ на одном из концов: на кадре, в котором страница открывается, полушаг даёт удобную
клетку, при отдалении — серую кашу, в которой уже ничего не выцелить, при приближении —
огромную клетку, мельче которой ничего не поставить. Именно двойки, а не «красивые» 0.5 →
1 → 2.5: каждая ступень вдвое мельче соседней, поэтому всякая линия крупной сетки есть и
линия мелкой, и точка, поставленная на отдалении, после приближения лежит ровно на сетке, а
не между её линий. Лесенка привязана к `COORD_STEP`, поэтому на кадре, которым страница
открывается, шаг равен ровно тому, которым щёлкает точка сцены.

Размер клетки, к которому стремится лесенка (`TARGET_CELL_PX`), выбран не на глаз, а тем
кадром, которым страница открывается: в нём около 46 экранных точек на единицу, и ступень
там обязана выйти ровно `COORD_STEP` — тем же шагом, каким щёлкает точка сцены. Значение
выбрано так, чтобы этот кадр попал в *середину* ступени, а не к её краю: ступень держится
примерно от 33 до 65 точек на единицу, поэтому обычная разница в размере холста не роняет
страницу на соседнюю.

Полклетки при этом чуть больше радиуса попадания мышью, то есть привязка способна утащить
точку немного дальше, чем до неё дотянется следующий щелчок. Это закрыто с другой стороны:
точка владеет своей клеткой (`pointUnderPointer` в `ui/sketchSnap.ts`, шаг 1 выше) — щелчок
внутри клетки достаётся точке, потому что сетка и так округлила бы его на её же координаты.
Без этого учитель, поставивший точку и щёлкнувший то же место снова, чтобы построить от неё
линию, получал безымянного двойника рядом.

Сетка не участвует в обмере «вписать»: она помечена `data-ink="none"`, и `inkOf`
(`ui/flatFrame.ts`) прячет такие элементы на время замера. Иначе посадка вписывала бы кадр в
им же нарисованную сетку — та нарочно выходит за края кадра, чтобы не обрываться у края
холста, — и кадр отъезжал бы от чертежа.

The grid covers the SVG viewport rather than only its nominal `viewBox`. With
`preserveAspectRatio="xMidYMid meet"`, changing from a narrow side-by-side panel to a wide
single panel exposes coordinates outside that box. `visibleGridFrame` derives those
coordinates from both stage axes and the uniform SVG scale; one cell of overscan replaces
the former percentage margin, which could never cover every aspect-ratio change.

**How far the sheet zooms.** The frame has two stops (`ui/sketchNavigation.ts`), and both
are read off the drawing rather than off a round number. It used to have none at all, and
nothing on the page could stand in for one: line strokes are `non-scaling-stroke` and hold
their screen width at any zoom, but points, names, captions and halos are drawn in the
sketch's own coordinates and shrink with the frame. On a full-screen desktop canvas the
page opens at about 42 px to the unit, where a point is an 11 px dot with a 25 px letter
beside it; five times further out those are 2 px and 5 px, the flat 2 px selection ring
swallows the point it is meant to mark, the pick radius (10 px mouse, 20 px touch) covers a
stretch of drawing wide enough to catch the wrong thing, and «Привязка к сетке» has climbed
two rungs, so a tap lands on a coordinate nobody aimed at. None of that announces itself —
an endless identical grid looks the same at every scale, and the step ladder keeps
coarsening until about 23× out — so the sheet was easy to lose by accident.

The zoom-out stop is «вписать» plus half again (`SKETCH_ZOOM_ROOM`), floored at the frame
the page opens at (`SKETCH_OPENING_FRAME`) so that a small drawing cannot lock the teacher
inside a sheet tighter than the one they started on. Measuring the room against the fit
frame rather than against the drawing's own span is what makes «вписать» reachable by
construction: the margin the fit adds is already counted inside the number, and both come
from one `sketchFitFrame`. The stop travels with the drawing — build outward and the sheet
opens outward. The zoom-in stop is `MIN_GRID_STEP / TARGET_CELL_PX`, the scale at which
`gridStepFor` runs out of rungs and the cells merely grow; nothing on the page is drawn
finer than that step, so there is nothing further in to look at.

Every way of zooming passes its factor through `allowedSketchZoomFactor`. The wheel, the
+/− buttons and a pinch differ only in what they hold still while scaling, so each keeps its
own anchor and none can slip past the stop — including by accumulating steps inside one
pinch, which is bounded against the frame the gesture started from. A frame that ends up
outside the range, because the drawing shrank under it, is not yanked back: it may always
move toward the range and never further from it. And since a stop nobody can see reads as a
broken button, the button with nowhere left to go goes grey and says why in its tooltip
(`sketchZoomHasRoom`).

The preview is the other half of the feature: what is about to happen must be visible
*before* it happens, or a lock feels like the editor jerking the teacher's hand. `SketchPanel`
calls `resolveDrawSnap` from the same place twice — once on every pointer move, to render a
preview, and once more, fresh, on the tap that commits — never reusing the preview state for
the actual dispatch, so a preview can never promise a placement the tap does not deliver
(the same click/preview symmetry the round-solid surface ladder below already keeps). A
resolved direction lock draws a dashed guide ray through the start point along the locked
direction, and — for `'parallel'`/`'extension'` — a second, highlighted overlay traces the
existing line the new one is locking onto; a resolved alignment draws its own dashed rail
through the other point's row or column, with that point itself haloed
(`.sketch-align-source`) the same way a direction's source line is. When a direction and an
alignment compose, both guides and both highlighted sources draw at once — the ray through
`start` *and* the rail through the aligned point — so it reads as two things explaining the
position, not one lock silently overriding the other. Landing on a drawn line highlights that line the same way, and the crossing of two of them
highlights both. A locked result
(`'point'`/`'angle'`/`'parallel'`/`'extension'`/`'align'`/`'on-line'`) and a near miss (`'grid'`/`'none'`)
render as genuinely different markers — solid and full-colour for a lock, faint and dashed
otherwise (`.sketch-snap-marker--*` in `styles.css`) — because a teacher who cannot tell a
locked right angle from an almost-right one cannot trust the tool at all. While drawing a
line, a rubber-band segment (`.sketch-draw-preview`) follows the resolved point from the
start, live.

An interactive board has no hover, so a preview needs the moves inside one press-to-release
contact to appear at all — the only window before the tap commits. Placing a point or
drawing a line therefore claims its whole press-drag-release gesture (`placeDraw` in
`SketchPanel.tsx`), the same way `'blob'` mode already claims its own drag: no slop
arbitration, and no falling back to a canvas pan once the finger travels past the ordinary
click/pan threshold — the click/pan slop (14 px on a coarse pointer) is far short of a
natural drag toward "straight up", and treating that drag as a pan would spend the gesture
before a preview ever showed. The trade-off is the one `'blob'` mode already accepted:
`points`/`draw`/`label` give up only ordinary **left**-drag-to-pan while active. Wheel,
middle-drag, the `+`/`−` buttons and «вписать» stay free to navigate; on a touch screen two
fingers pan and zoom together. These temporary navigation gestures never switch the active
construction tool, so a teacher can inspect another part of the page and continue the same
polyline.

**«Обзор» — рука.** The page's own first tool (`pan`, at the head of `SKETCH_TOOLS` and
nowhere else — «Проекция» and «Развёртка» already pan on any left-drag, and a drag on the
figure turns the camera): while it is active the whole left drag moves the page and builds
nothing, and the cursor says so (`grab`/`grabbing`). It replaces a held Space bar, which
did the same thing invisibly — no button anywhere named it, it could not be discovered, and
it asked a teacher to hold a key with one hand while drawing with the other; on a touch
screen it did not exist at all. Space is now bound to nothing on this page and belongs to
whichever control holds focus.

It is also the tool «Набросок» *opens* with (`defaultModeFor` in `store.ts`; the other
drawings open with «Выбрать»). The active tool is stored nowhere — not in the document and
not in `PresentationState`, so a task arriving by link never brings its author's tool with
it — which means every page load and every opened task starts from that default. The hand is
the right one to start from here: the first thing a teacher does with a schematic is look
around and move the sheet, and a hand creates nothing, so a stray click costs nothing, while
a page that opened on «Поставить точку» would answer the same click with a point. The default
applies where the tool is *initialised* — a new workspace, an opened task (`apply-document`,
never `apply-saved`: acknowledging a save must not take a chosen tool away mid-lesson), and
a view switch (`modeForView`). On a switch the rule is "the default travels with the page":
a tool that is merely the *previous* drawing's own default was never chosen, so the new
drawing opens with its own — otherwise the default would hold only until the first tab
switch, and «Набросок» → «Фигура» → «Набросок» came back on «Выбрать» (the hand cannot live
on the figure and was replaced there, while «Выбрать» is valid on the sketch and therefore
stayed for good). Anything chosen by hand that exists on the target page survives the
switch untouched; anything that does not exist there is replaced by the page default, so no
switch can leave the rail with no button pressed and clicks landing nowhere. Because the hand is a *tool* and switching tools cancels an
unfinished construction, one exception keeps the replacement honest: an unfinished polyline
(or angle mark) survives the trip into «Обзор» and is continued on the way back to the tool
that owns it (`keepsPendingConstruction` in `store.ts`) — the Space bar never cancelled
anything, and going to look at another corner of the sheet must not cost a teacher their
drawing. Leaving «Обзор» for any *other* tool cancels it, exactly like every other tool
change. The status strip says the construction is waiting for as long as the hand is
active, so nobody has to guess. An armed task field survives the same trip for the same
reason. «Обзор» also outlives presentation mode, where it is the only way to move the page
at all: the rail there shows exactly the tools that create nothing — «Обзор» and «Выбрать».

Postponed rather than built: a finer angle ladder than 45° (rejected — the request named
"horizontal, vertical, and 45°," and a schematic's own oblique-projection convention already
uses exactly those directions; a finer ladder invites more false locks for a page that
should feel calm under the pointer, not possessed by it); and extending the grid/anchor
policy to the freehand blob tool's own drag (rejected — a plane cloud is deliberately
wobbly and approximate, `sketchCloud.ts` above, and snapping its corners would fight the
tool's own point).

Постановка «Надписи» выбирает поставленный объект и заходит в его собственный маршрут
сразу, одним тапом: пустая надпись бессмысленна, пока в неё не напечатан текст, — в
отличие от точки или облака, у которых есть буквенное имя и видимая форма сама по себе. Id
новой надписи предсказывается в `SketchPanel.handleTap` той же чистой функцией
(`nextSketchLabelId` в `model/sketch.ts`), которую мгновение спустя использует и сам
`add-sketch-label` при разборе того же `sketch` — гонки нет, потому что оба вызова читают
одно и то же состояние в одном и том же синхронном обработчике события. `SketchInspector`
сам переводит фокус клавиатуры в поле «Текст» (`useEffect`, ключ — id выбранной надписи, а
не факт монтирования: `TextInput`'s `autoFocus` сработал бы только один раз за сеанс,
потому что повторный выбор надписи того же вида переиспользует тот же DOM-узел, а не
пересоздаёт его) — учитель печатает без единого лишнего щелчка. Одного фокуса для этого
мало: в свёрнутой колонке поле — `display: none`, фокус на нём не делает ничего, и
набранное уходило на холст, где клавиши переключают инструменты. Поэтому постановка просит
колонку открыться (`SketchPanel.onRevealInspector` → `revealSketchInspector` в `App.tsx`) —
той же просьбой, что `selectObject` уже выполняет при выборе объекта сцены, вплоть до
уступки экрана одной панели там, где две рядом не помещаются. Свеженарисованное облако
плоскости просит о том же и по той же причине: его «Подпись» тоже получает фокус сразу. Пустая ещё не набранная
надпись рисуется не точкой-призраком, а подписанным контуром («надпись…», курсивом, в
`SketchArtwork.tsx`): невидимый объект, который всё же можно нажать, — ровно то, что
AGENTS.md запрещает отдельной строкой.

Облако, вложенное в другое, обязано остаться выбираемым — большое облако, нарисованное
позже, не должно навсегда проглотить маленькое. `blobAt` в `SketchPanel.tsx` делегирует в
`pickBlob` (`src/ui/sketchPick.ts`, чистая функция вне `.tsx`, поэтому проверяемая юнит-
тестами напрямую): среди облаков, чей контур содержит точку щелчка, выигрывает то, чья
площадь МЕНЬШЕ, а не то, что нарисовано последним. Площадь считается точно, по формуле
шнурования (`polygonArea`) над самим контуром, а не приближением по ограничивающему
прямоугольнику — вытянутое узкое облако имеет большой прямоугольник и маленькую истинную
площадь, и наоборот для почти круглого. При равной площади (совпадающие контуры) выигрывает
последнее нарисованное — то же правило, что уже действовало для щелчка без вложенности.

The one thing that beats this geometry is a plane letter **carried outside its own cloud**
(«Смещение X»/«Смещение Y»): it then lies on open paper as ink in its own right, and a click
on it must select its owner rather than the cloud underneath. "Carried out" is a property of
the label — its anchor sits outside its owner's outline — never of where the click landed.
Asking the latter handed the small cloud every click in the part of the letter's box that
pokes past the outline, including clicks plainly aimed at the big cloud around it. The answer
is computed once (`blobLabelTargets` in `SketchPanel.tsx`) and handed to both ways of selecting
a cloud — the click (`pickBlobWithLabelTargets`) and the marquee (`objectsInRect`); each used
to derive it separately, and the two drifted apart.

**Выделение и свойства объекта.** `SketchSelection` (`src/app/sketchSelection.ts`) —
намеренно отдельный от `SceneObjectSelection` тип, с собственными `liveSketchSelection`
и `liveSketchSelections`, а не четвёртый вариант в существующем объединении.
`SceneObjectSelection` — вход в `objectActions.ts`, в поля условия задачи и в
`StatementReference`; общий тип с одним случайно забытым `case` стал бы единственным, что
удерживает набросок вне решателя. Один объект выбирается тапом; Shift/Ctrl/⌘ добавляет
тап к выбору. Обычная протяжка по пустому холсту строит рамку, а Shift+протяжка или
видимый переключатель «Несколько» позволяют начать её и поверх большого объекта — иначе
облако плоскости могло бы занять весь доступный фон и сделать рамку недостижимой.
Выбранный объект или вся группа двигаются прямо в режиме «Выбрать», без обязательного
перехода в отдельный инструмент перемещения; группу можно дублировать или удалить одним
действием. Общие определяющие точки линий при групповом движении сдвигаются ровно один раз.
The SVG itself is keyboard-focusable: arrow keys nudge the live selection and Shift uses a
five-times larger step, with one undo entry per coalesced edit. «Объекты наброска» provides
an explicit, screen-reader-accessible list for selecting one object or building a group
without spatial hit testing.

The plane-relation workflow has the same split: canvas clicks remain the fast spatial
route, while a named checkbox list (occlusion) or radio list (perpendicular) exposes every
plane to the keyboard and accessibility tree. The choices and canvas highlights share one
transient selection. Its changing count alone owns `role="status"`; the surrounding group
and its «Готово»/«Отмена» controls do not sit inside a live region, avoiding
re-announcing interactive controls on every choice.

Свойства одного выбранного объекта наброска показывает `src/ui/SketchInspector.tsx` — тем
же местом колонки «Построение», что и `FigurePanel` для точной модели (левая колонка
переключается между ними по `centerView`), но отдельным компонентом со своим списком
действий, а не веткой внутри `objectActions.ts`. Для группы инспектор показывает общие
операции и подсказку перемещения, не выдумывая неоднозначное объединённое значение разных
свойств.

The column and the rail divide the page between them: the column owns what applies to the
drawing as a whole («Готовые схемы», «Объекты наброска», «Очистить набросок») and the door
into one object's properties, while the rail owns the tools. `SketchOverview` used to own
both — two paragraphs, 632 of the overview's 755 characters on an empty document against
two buttons, enumerating the very tools standing one hand's width to the right, partly
under names those buttons did not carry. The pointer at the rail survives where a teacher
is already looking: `App.tsx`'s status line under the canvas says «Выберите инструмент в
рельсе слева от чертежа» for exactly the state in which no tool is chosen. What the
overview keeps is the sentence separating a sketch from computed geometry — mistaking a
schematic for a calculated drawing is this product's central confusion, and the overview of
the page that invites it is where that has to be said. `SketchInspector.overview.test.tsx`
holds both halves: the three whole-sketch actions present, full-size and confirmed where
destructive, and the prose neither losing that sentence nor growing back into a retelling
of the rail.

Частые свойства одиночного объекта дублирует компактная панель прямо у нижнего края
холста: у линии это тип, видимость и метки, у окружности — вид очертания, у угла — дуга или
квадратик; дублирование и удаление доступны там же. Это маршрут для доски, где переход к
инспектору после каждого выбора дороже одного прямого тапа. Эллипс получает отдельные
ручки радиусов и поворота, облако — ручку размера и поворота. Numeric width, height and
rotation fields provide the precise keyboard route. A cloud's width and height are measured
in its intrinsic rotated frame, not in the axis-aligned bounds of its already-rotated path.
Numeric edits and direct handles use that same derived frame, so rotating a cloud never
swaps or inflates the dimensions shown in the inspector, and a later edit of one dimension
preserves the other. Handle hit targets are converted from 12–14 screen pixels through
`gridUnitsPerPixel`, so zoom never makes them microscopic or dominant. Their `begin`/`move`/`end`
действия используют тот же drag transaction, что перемещение точки: сколько бы кадров ни
прошло во время жеста, Undo возвращает всю трансформацию одним шагом.

**Изоляция от задачи.** Действия наброска (`SKETCH_ACTIONS` в `store.ts`) не считаются
правкой задачи: они не сбрасывают уже посчитанное решение, не помечают его устаревшим и
не меняют «тот же вопрос» при отмене. `questionScene` для этой проверки не
клонирует сцену с чёрным списком исключений, а строит явную проекцию только из
полей, которые читает решатель. Поэтому набросок, `hidden`, стили рёбер, стрелки,
визуальные продления и будущие presentation-only поля не могут случайно погасить
точный ответ. Иллюстрация условия — не то же самое, что решение задачи иначе.

**Ready-made presets.** `src/model/sketchPresets.ts` holds a fixed library of six
configurations modelled on the reference page the whole feature started from (two
perpendiculars to a plane, a triangle cut by a parallel line, a line crossing a plane with
a parallel pair, a square and a trapezoid outside one plane, three parallel segments
through a plane, a quadrilateral with the midpoints of its sides). Each entry is an id, a
Russian title, a short Russian note and a `build(): Sketch` — no parameters, no solver,
unlike `model/templates.ts`. A preset is built with the ordinary point/line operations from
`model/sketch.ts` rather than written as an object literal, so its ids and point names come
out exactly as if a teacher had placed them by hand.

A plane cloud is a label for "here is a plane," not automatically an opaque sheet — the
reference textbook page draws a segment lying *in* the plane (`A₁B₁` in the
two-perpendiculars problem, `A₁M₁B₁` in the three-parallels problem) solid, exactly like
the points that sit in the same plane and are drawn as ordinary dots. An earlier version of
this library dashed any segment whose both ends sat inside the cloud; that both disagreed
with the reference and was internally inconsistent. Mere overlap therefore never creates
depth. When the author explicitly marks a line as passing **behind** a named plane,
`SketchArtwork` uses complementary SVG masks: the part outside the cloud stays solid and
only the part inside becomes dashed. Whole-line dashing remains available for a line that
is hidden everywhere (`square-trapezoid`'s `BC`, `quad-midpoints`' far side).

The cloud's own outline is never partially dashed: the model stores line-to-plane hiding,
not a general ordering between arbitrary planes and bodies. Adding that ordering solely to
decorate the far edge of a cloud would imply a depth model the flat schematic otherwise
does not claim to compute. Equal
and parallel marks are added only where a preset's own statement names the relation (a
square's four equal sides, a stated parallelism, a midpoint's two equal halves): a preset
with everything solid and unmarked would not show what a schematic is *for*. An early
version of two presets placed a trace point almost exactly at the plane cloud's centroid —
the point where `SketchArtwork` (below) always draws the blob's Greek label — and the label
sat directly on top of the point's own name; this was found only by rendering every preset
and looking, not by a passing assertion (`src/model/sketchPresets.test.ts` checks marks and
graph well-formedness, not label geometry). A later version of the same idea recurred as a
line rather than a point: `plane-perpendiculars`' own trace `A₁B₁` passes close enough to
the cloud's centroid that the label sat on the line itself, prominent once that segment
stopped being dashed (`docs`, «Не выдавайте приближённую визуализацию…» is not the rule at
stake here — this is legibility, not exactness). The fix is general rather than a
per-preset nudge: `blobLabelAnchor` (`src/ui/sketchPick.ts`) steps the label away from
whichever drawn line sits closest to the plain centroid, along the direction that line's
own geometry already suggests, so any preset — or any plane a teacher draws and traces by
hand — clears its own lines without a hand-placed offset. `sketchPick.test.ts` checks this
by enumerating every preset's own blob against its own lines, not just the one preset that
first showed the collision.

`square-trapezoid` draws its square `MKLN` and trapezoid `ABCD` as one spatial
configuration rather than two shapes stacked with a gap: they overlap exactly where `M`/`N`
(the square's near side) meet `B`/`C` (the trapezoid's far side), and `MKLN` is a true
parallelogram — one pair of sides foreshortened and drawn at an angle, the ordinary oblique-
projection convention for a plane that leans away from the viewer — rather than an
axis-aligned square, which would visually contradict the statement that the square does not
lie in the trapezoid's own plane. An earlier version drew the two shapes as separate,
unrelated pictures with a true square parallel to the page; a teacher would have had to
rearrange the whole thing by hand, defeating the point of a ready-made schematic.

**Shared rendering.** `src/ui/SketchArtwork.tsx` is the pure drawing of a `Sketch` — plane
clouds, circles, strokes, lines with their marks and captions, angles, points and labels —
pulled out of `SketchPanel.tsx` so a second, static consumer draws with exactly the same
rules instead of a drifting copy. Its per-line complementary masks implement explicit
partial hiding behind one or several plane clouds; the hidden fragment and its explanatory
marks are dashed/masked together, while a vector or ray keeps the same open arrow on either
fragment. Captions remain outside geometry masks, and mask extents come from conservative
visible-ink bounds that include text, angle glyphs and arrowheads, so distant or long
annotations cannot be clipped. Hatched areas use an explicit inline SVG pattern fill,
which wins over the base CSS fill. `useId` gives every live canvas and preset preview
independent mask/marker ids.

Object-owned text uses the shared `sketchPlacedTextAnchor` / `sketchPlacedTextBounds`
helpers. `SketchArtwork` renders the adjusted anchor, `sketchDisplayBounds` fits the same
glyph rectangle, and `SketchPanel` uses it for pointer and marquee selection. A hidden
or trim-empty label is omitted by all three paths. The conservative Unicode rectangle
allows at least one em per code point, so wide Cyrillic, Latin and emoji glyphs keep their
far edge selectable without depending on device font metrics. Plane text first gets the actual line-avoiding
`sketchBlobLabelAnchor` (including visible ray/line extensions), then the authored offset;
the automatic collision rule and the teacher's correction therefore compose rather than
replace one another.

Equal, parallel and perpendicular marks likewise come from one model-space polyline
contract. Artwork mirrors those paths into SVG, while direct picking, narrow marquee and
fit bounds consume the same points. Partial occlusion renders a solid outside copy and a
dashed inside copy; a wholly dashed line renders every copy dashed. A visible tick tip or
right-angle corner is therefore never ink without an interaction target.

Freehand strokes and plane clouds share one deterministic Catmull–Rom tessellation for
their SVG path, hit testing, marquee selection and bounds. Rendering the same sampled
polyline that interaction consumes is intentional: an attractive Bezier curve with a raw
stored-point hit polygon would make visible lobes impossible to select.

Plane clouds and pencil strokes use one deterministic Catmull–Rom tessellation from
`sketchCurve.ts`. The SVG path, direct picking, marquee intersection and fit bounds consume
the same straight pieces; a smooth curve therefore cannot be visible where only its stored
control polygon is interactive. Line captions remain outside occlusion masks because a
plane hides a fragment of geometry, not the text that names the complete authored line.

`SketchPanel` wraps the artwork with pointer handling, multi-selection, transform handles,
hover, pan/zoom and the in-progress construction previews; selected relationship candidates
are rendered by the same artwork as highlighted plane clouds. The navigation hint adapts to
the last pointer family (wheel and middle-drag for mouse, two-finger pan/zoom for touch)
rather than advertising an unavailable gesture, and names «Обзор» beside them. The preset picker (below) wraps
it with nothing at all. A point's
displayed name runs through `displayName` (`math/format.ts`, `A1` → `A₁`) here, matching how
the exact scene labels its own vertices — a preset is the first place a sketch point is
routinely named with a subscript, and the raw string had looked wrong next to the scene's
subscripted labels until this was added.

**Choosing a preset.** «Готовые схемы» lives inside `SketchInspector.tsx`'s own overview
(`SketchOverview`), not in the document-wide template list (`FigurePanel`'s `TEMPLATES`
picker): a preset belongs to the sketch page the way `model/sketchPresets.ts`'s import
boundary keeps a sketch off every exact-model surface, so a sketch-only choice does not
leak onto the figure's own chooser. Picking one opens `SketchPresetPicker`, a local route
inside the same component (`presetsOpen` state, reset if the canvas selection changes
under it) showing every preset as a card with its title, its note, and a small
non-interactive `<SketchArtwork>` preview — a name alone does not distinguish «две
скрещивающиеся прямые» from «три параллельные», and a picture is the honest way to show
what a preset actually is before a teacher commits to it.

Inserting a preset **replaces** the whole sketch — `insert-sketch-preset` in `store.ts`
overwrites `scene.sketch` outright, one dispatch, one undo step (`SKETCH_ACTIONS` again, so
it neither invalidates a computed solution nor forces «Решить» again). Replacing, rather
than merging a preset's points into the existing coordinate space, keeps every preset's
hand-placed geometry intact and avoids inventing a merge policy nobody asked for. Because
this can silently discard a teacher's own drawing, it follows the same precedent
`taskReplacementConfirmation` (`app/taskChange.ts`) set for replacing a task: silence while
there is nothing to lose (`isSketchEmpty` in `model/sketch.ts`), a confirm/cancel modal
otherwise (`sketchPresetReplacementConfirmation` in the new `app/sketchPresetChange.ts`,
`ConfirmModal` from `ui/Modals.tsx`). The picker itself stays open after a decline, so a
teacher can try another preset without reopening the chooser.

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

The dialog opens on whichever tab holds something. «Мои задачи» is the default only when this
device already has the teacher's own work — a named task, a recent replacement, or a
device-only record; otherwise the dialog opens on «Задачник» (`hasOwnWork` in
`ui/Modals.tsx`). An empty shelf is not a greeting: before this, a teacher who had saved
nothing was met by «Сохранённых задач нет.» while the ready-made library sat behind a
neighbouring tab that said nothing about itself. The current-work card keeps its place at the
head of «Мои задачи», one press away.

## Встроенная справка

`HelpModal` (`src/ui/Modals.tsx`) shows one topic at a time. `HELP_TOPICS` is a real tablist —
`role="tab"`/`role="tabpanel"`, roving `tabindex` with arrows, Home and End, and a visible
selected state that needs no hover — and only the selected topic exists in the markup
(`HelpTopicBody`). The chips used to be a bookmark rather than a switch: they scrolled to a
heading inside a single scroll of about forty thousand characters, whose longest paragraph ran
to some six hundred words. Nobody reads that at a desk, let alone at a board. Each topic is
laid out as headings, short paragraphs and lists; the text still describes actual behaviour, so
the restructuring moved facts around rather than dropping them. The mouse-and-board note is
common to every topic and therefore stands under the panel, outside all of them. Programmatic
switching, not `href="#…"`: the tab address already carries a task's share link in its hash.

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

The question about that choice is one dialog with three occasions (`ReplaceDocumentModal`,
`kind`): opening a saved scene, accepting a shared link, and «Новая задача». The mechanics
are shared — the same `replaceDocument` puts the current work into the draft and into
«Недавние замены» before the new document arrives — and so is the sentence that says so,
which is what makes the replacement undoable. The words around it are not: a teacher who
pressed «Новая задача» opens nothing, so that occasion asks about starting a task and its
button says the same. Only the shared link is undismissable: the platform holds it until it
is answered, while the two the teacher started themselves close like any other dialog.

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

A line is named by the object, never by the click that reached it. The hit test answers the
same edge as A,B through one face and as B,A through the other, so `lineEndsForDisplay`
(`src/model/scene.ts`) runs a pair of ends through `faceRefsForDisplay` — the traversal
that already names faces and names a selected edge in the strip under the drawing — and
`pick-segment` puts them into a task field in that order. Everything reading the field then
agrees: the chips of «Данные задачи», the token in the sentence, the label the solver draws
on the direction vector, and the question over the solution. Points chosen one at a time are
a list and keep the order they were chosen in; a field is never reordered at display time,
so the text cannot disagree with the data it shows.

That rule is not the statement's own: `lineNameForDisplay` (`src/model/scene.ts`) is
where a surface asks what an undirected line is called, and no surface spells out the order
it happens to hold the ends in. Each of them held a different one. `Scene.segments` keeps
them as the pencil went — the click that started the line is `a` — so a segment drawn from C
to A read «отрезок CA» in the strip, in the heading of its own menu and inspector, in the row
of «Все объекты» and in the sentences about hiding and deleting it, all beside a statement
calling the same line AC. The rows of «Рёбра» took theirs from the winding of the face they
were walked out of, and showed DA and B₁B under a heading that said «Ребро AD». Now every
surface that writes a line down asks one vocabulary instead of spelling a name of its own:
`src/app/segmentNames.ts` answers with the noun and the letters together, and the strip and
the menu (`selectionDescription`, `src/app/objectActions.ts`), the inspector with its
«Вектор» switch, both groups of the catalogue (`src/ui/FigurePanel.tsx`) and the messages
about hiding and deleting (`src/app/store.ts`) write down what they are given.

That vocabulary is two rules, and the second one carries the mathematics. The noun follows
the object: a plain construction is «отрезок», one continued past both ends is «прямая», one
carrying an arrow is «вектор». The drawing already said all three — the dashes past the ends,
the arrowhead at `b` — while the words said «отрезок» to every one of them, so the inspector
could offer «Обратить вектор» over a heading calling the same object a segment. Russian
agreement is data and not logic here: every form of each noun is spelled out in `LineNoun`,
because «прямая» drags «прямую», «жирная» and «скрыта» along with it and no surface should
have to derive one and get it wrong.

The letters then follow the noun. «отрезок» and «прямая» are undirected words and take the
undirected name: the line through A and C is AC however the pencil went. «вектор» is a
directed word and may not — a vector drawn from C to A *is* CA, the very pair the inspector's
«Вектор C → A» switch and the «Обратить вектор» action already spell out — so its letters come
from `edgeName` and the arrow decides the order of the ends exactly as it decides the picture.
A consequence worth stating: «Обратить вектор» renames the object, in the strip, in the menu,
in the heading and in the catalogue, because the reversed arrow is a different vector, while
the name of a segment depends on nothing at all.

Two things stand outside that rule on purpose. The task statement's fields stand for an
undirected прямая (`twoPointLine`, `src/solve/types.ts`) and no field of any task means a
vector, so the token, the plain-text export and the object list of the statement editor keep
the canonical name and never say «вектор»: a vector put into a field is the line it lies on.
And the document keeps the ends the teacher drew, so dressing a line up moves no letter of
what the class is asked about and nothing is rewritten under a saved lesson.

The sentence a point's definition is written as asks there too. It is the row of the same
catalogue the drawn segments are listed in, so «середина CA» stood one line away from the
segment now called AC; `describeDefinition` (`src/model/scene.ts`) names the line of a
`midpoint`, a `ratio`, an `on-line`, a `cross-lines`, a `cross-plane` and a `foot-line` the
one way the figure names it. That is why the rule lives in the model rather than in
`src/tasks`: the model may not reach up a layer to borrow it, and a second copy of it beside
`describeDefinition` is exactly the thing that produced two names in the first place.

Three of those definitions do carry a direction, and the sentence keeps it in words instead
of in the order of the letters. A ratio names the end it counts from — «на отрезке AC,
1 : 2 от C» — and the ghost label under the cursor names it too, because the name no longer
says which end it is. A point on a line stays a vector equation, so only the line before it
is canonical and the vector after the coefficient is not: «на прямой AC, CQ = 1/3·CA» is the
point 1/3 of the way from C towards A, while `·AC` there would be the point on the other
side of C.

The letter on the left of that equals sign is the point the row is about, and it is the one
thing a definition does not carry: `describeDefinition` takes the id of the point it is
describing and asks `onLineEquationParts` (`src/model/scene.ts`) for the three letters of the
equation. Until it did, a fixed `P` stood there, and the catalogue read «Q — на прямой AC,
CP = 5/4·CA» about the point it had just named Q. A ghost under the cursor has no point to
name yet, and none is invented for it: the sentence then states the same step the way a ratio
row does — «на прямой AC, 5/4·CA от C». The editable row of the point inspector writes that
equation around a text field for the coefficient and reads its letters from the same place, so
the row and the field one click away cannot call the three things by different names.
`src/model/definitionNames.test.ts` reads every kind of definition back letter by letter and
requires each run of Latin letters to spell out points of the scene, with the coordinate frame
of a longitude (D-083) as the single deliberate exception. A foot of a perpendicular has no direction to keep at all; it is named «на прямую
AC», not «на ребро», because the foot is the one on the whole line and can land outside the
edge that fixes it. `src/app/segmentNames.test.ts` compares those sentences with every other
surface — the strip, the heading, the statement and the messages in one comparison, which is
the only way «one row away from each other» can be checked at all — and
`src/model/definitionNames.test.ts` reads the directed ones back as arithmetic and checks
that they still land on the point the definition builds.

The stored order is not rewritten: this is a display rule, and a reopened document keeps the
ends exactly as they were drawn — the arrow of a vector still points where it pointed.
`edgeName` (`src/model/scene.ts`) stays the raw spelling of a given pair, for the places that
do mean a specific order: the ends of a vector, «Вектор C → A» in the inspector and «Обратить
вектор: A → C» among the object's actions, and the vector equation of a point on a line
(«CQ = 1/3·CA»), where the two letters are a direction rather than a name.

Once a step of the solution is on screen, the token of a task field carries the accent its
own object carries in the drawing — the first object blue, the second violet, the answer
crimson. `taskFieldAccent` (`src/tasks/statement.ts`) declares one colour per field of each
task, because the colour belongs to the object and not to the field's place in the list:
«расстояние от точки до плоскости» draws the plane blue and the point violet. The
declaration is pinned to the solvers themselves (`src/tasks/statementAccent.test.ts`): every
kind of task is solved, the cues showing each field's object are found by their geometry, and
a field drawn in more than one colour — the triangle of «площадь треугольника» is blue while
its sides are multiplied and crimson once it is the answer — is given no accent at all.
`aux` and `focus` are not accents: one is the muted background of a step, the other belongs
to the pointer. The accent lives exactly as long as the drawing it promises — `state.solved`
with at least one revealed step — and its colours are the `--cue-*` variables of
`styles.css`, checked against `PALETTE.cue`.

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
постоянный инструмент построения: незавершённая exact- или sketch-линия безопасно
приостанавливается, statement-токен записывается под её приватным history-origin, после чего
та же линия продолжается со своего первого конца. Временный auto-created конец самой линии
не предлагается как statement-reference и отвергается reducer boundary: такой токен пережил
бы отмену владельца. Отмена линии сохраняет уже вставленную durable-ссылку; завершение даёт
для ссылки и линии два независимых шага Undo.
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
alone, feeds both surfaces that offer them. (The sketch page keeps its own small,
parallel version of this pattern in `SketchInspector.tsx` rather than a fourth case here
— see «Набросок» above for why sharing the type would have been the wrong kind of reuse.) The inspector draws the whole list; the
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

That identity is structural, and `sameDefinition` (`src/model/scene.ts`) sees through the one
thing a definition writes down that its object does not have: an order. A line has no
direction, so the ends of a `midpoint`, a `foot-line` and the line of a `cross-plane` are
compared as a pair; a crossing is of two lines and of neither of them first, so `cross-lines`
is compared as an unordered pair of unordered pairs; a face reaches a definition wound
whichever way the traversal that found it ran, so the plane of a `foot-plane`, a
`reflect-plane` or a `cross-plane` and the face of a centre are compared as the same cycle,
and the vertex list of a `polyhedron-center` as a set. Where the order means something it is
kept: a ratio turns over as a whole («AC, 1 : 3» is «CA, 3 : 1» and not «CA, 1 : 3»), a point
on a line stays a vector equation along the ends it stores, `on-face` keeps the two edges u
and v are measured along, and a reflection is of one point about another and not the reverse.
Numbers stay text and are compared as text, as they are everywhere in the document. Until the
projection was compared as a pair, the platform did not recognize the point it had built
itself: the foot asked for on «CA» was a stranger to the foot standing on «AC», so nothing
offered to remove it and the second attempt reported someone else's point in the way. Nothing
is rewritten in a stored document by this: identity answers a question, and a file that spells
one projection two ways opens with both of its points.
`src/model/definitionIdentity.test.ts` puts the question to every kind of definition, both
ways round, and sweeps the two undirected pairs over every pair of points of the figure.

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

Keys `1`–`4` are the rail's tools on the figure page (`1`–`9` on «Набросок», where «Обзор»
takes `1` and everything after it moved down one) and `F` fits the figure. The order comes
from the rail itself (`toolOrderFor` in `src/ui/ToolRail.tsx`), so rearranging the buttons
rearranges the keys and the two cannot drift; a button's tooltip names its key by that same
order, not by its place in a filtered rail, so presentation cannot renumber it. Keys are read
by physical position (`event.code`), which leaves the Russian layout alone, and each tooltip
names its key so it is learnt in passing. Presentation disables construction, so it disables
the tool keys with it — «Выбрать» and «Обзор» excepted, the two that create nothing — and
«вписать» stays, because framing the camera builds nothing. Space is deliberately bound to
nothing at all: it belongs to whichever button holds focus, and taking it away would break
keyboard navigation.

Waiting for task data is started by the user, never by the app: opening a document, reloading
the page, `Новая задача` and rebuilding the figure all leave `activeSlot` null. Otherwise the
platform greets a teacher with a mode nobody asked for, in which a click on the drawing lands
in the statement instead of selecting an object.

Camera navigation is explicit on the canvas (`+`, `−`, and fit). Unfolding stays in the
tool rail behind a divider: it changes the figure rather than the camera, and remains
available during presentation because it does not author the lesson. Presentation mode enters neutral selection mode,
closes both editors and transient capture — the statement pick and the armed task-data slot
alike, because neither can be answered by a click the mode itself refuses — then restores the
previous interaction mode on
exit. The left drawer is forced to its read-only overview and the right drawer to a
statement-and-data summary plus the prepared solution. UI controls and the figure-dispatch
boundary both reject authoring while active; solution reveal and drawing navigation remain
available.

The status strip under the drawing changes with it. Every authoring prompt names something
presentation has taken off the screen — a column, a rail tool, «Решить» — so one branch
answers for all of them and stands above them, below the error branches only: a broken figure
is news in the middle of a lesson too. What it says is what presentation really has: dragging
the 3D drawing to turn it and the camera views above it while the figure is the main drawing,
and the «Задача и решение» drawer, which is where the statement, the steps and the answer are
during a lesson. A solved task says so and names that drawer instead of the right column.
There is no branch for a stale answer, because a shown answer is never stale: the edit that
makes one stale takes it down in the same step (`solved` and `solutionStale` below).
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
в него. Инструменты построения тогда исчезают, а доступное разворачивание остаётся. The sketch
page keeps the two tools that create nothing — «Обзор» and «Выбрать» — because without the
first there is no way to move the sheet during a lesson. On the pages where «Выбрать» is the
only non-building tool left, the rail stays empty: a choice of one is not a choice. Значок
сопровождается подписью: у интерактивной доски нет hover-подсказки, которая могла бы назвать
неочевидную пиктограмму.

The centre header combines the «Фигура | Развёртка | Проекция | Набросок» tabs with
camera views. Camera views appear whenever the 3D scene is visible; «фигура рядом» appears
for a companion drawing only when the document has a figure to place beside it. From a
centre-container width of 840 px the selected tab visually continues into the drawing
surface; in a narrower column it remains an ordinary tab because the strip may wrap.
Нижняя полоса содержит текущий режим, ровно следующее действие и меню «Оформление» с
переключателями и быстрыми видами. Привязка, направление переноса, координаты второго конца
и раскрытие стоят оверлеями над холстом и потому не меняют его размер.

The strip also carries the way back from a loss — «Отменить» beside a removal notice,
«Вернуть как было» beside a broken or warned figure — and both stop at the door of
presentation. They dispatch the same `undo` over the document, and a lesson screen that
refuses every construction, folds both columns and leaves the rail only the tools that
build nothing must not keep one document-editing button within a tap of the class. The
reason itself stays on the strip: a broken drawing is news mid-lesson too, and the way to
act on it is «Завершить показ» above the drawing. The removal notice goes with its button,
because a report of an authoring step the class never saw is authoring as well.

Свежесть ответа полоса описывает одним признаком, а не двумя. `solved` и `solutionStale`
образуют ровно три состояния: решения нет, решение есть и относится к текущей фигуре, или
прежнее решение устарело — и тогда его на экране уже нет. Пары «показан и устарел» не
бывает: правка, поднимающая `solutionStale`, тем же действием снимает `solved`, а открытый
документ приходит с обоими снятыми, потому что `DocumentState` их не хранит. Об устаревшем
решении говорит колонка «Задача и решение» строкой «Задача изменилась — решите заново»,
рядом с кнопкой «Решить»; полоса в этот момент зовёт нажать её. Инвариант закреплён
перебором в `src/app/solutionFreshness.test.ts`.

На рабочей десктопной ширине верхняя панель остаётся одной строкой. Ниже 1180 px перенос
разрешён как предохранитель от горизонтальной прокрутки. Сплошной акцент принадлежит
активному инструменту и основному действию; вкладки и глобальные команды отмечаются формой,
не конкурируя с ними тем же цветом.

When four drawing tabs leave insufficient room for the full row of camera words, the camera
group becomes one native «Вид камеры…» selector through a centre-column query. Every
command remains visible and usable without hover or a keyboard, while wider centres keep
the direct buttons. This compact form, rather than smaller labels or touch targets, keeps
the desktop strip on one row across system-font and coarse-pointer differences.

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

## The camera frame

The scene is drawn by a perspective camera. It holds one angle of its own — the vertical
one — and derives the horizontal angle from the shape of its container, so the tighter side
of the frame is the vertical one on a wide panel and the horizontal one on a narrow panel.
Every number that decides where the camera stands comes from that single observation and
lives in `src/scene/frame.ts`, apart from the scene itself: it is arithmetic over an angle
and a proportion, and a test sweeps it over a grid of container shapes without WebGL
(`frame.test.ts`).

**Fitting** places the camera at the distance where a sphere around the figure, taken with
a margin for labels and axis arrows, sits inside the tighter side. That one distance serves
the standard views, the reset after the figure changes size (`resetView`) and the fit of an
unfolded net, so «вписать» and «изометрия» cannot disagree about how much room a figure needs.

**A container that changes shape keeps the reach of the frame, not the default view.** The
camera's vertical angle does not depend on the panel, so a panel that grows narrower used to
keep the figure's height on screen and lose it sideways: opening a flat drawing beside the
figure — which every companion tab does by default — pushed the names of a cube's vertices
outside the panel, and the teacher had to press «вписать» to see the figure whole. On every
resize the distance is now scaled by exactly the ratio the frame narrowed by
(`reframeScale`), which preserves the reach: the radius the frame covers around the point
the camera looks at. Only the distance moves. A scene turned by hand keeps its direction, a
scene zoomed in by hand keeps the same share of the figure in view, and a panel that returns
to its width returns to the same picture; a container that only grows wider does not move
the camera at all, because the vertical angle was already the tighter side. Moving a camera
changes no DOM box, so the reframing cannot feed its own `ResizeObserver`.

**The standard views** are the isometry, the four views along an axis — сверху, снизу,
спереди, сбоку — and «вписать». Looking from below is a viewpoint of its own rather than a
mirror the teacher has to imagine: a round body shows nothing of its lower base from above.
An axis view does not aim exactly along its axis but a ten-thousandth off it, because the
camera's up vector points along `Oz` and a direction that coincides with it leaves the
orientation of the frame undefined — the deflection is invisible on screen, decides the
rotation, and makes the bottom view an exact mirror of the top one. The letter of an axis
that looks the camera in the eye is not drawn at all: it would stand in the middle of the
figure and read as a label of whatever lies under it.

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

- `src/**/*.test.ts` и `src/**/*.test.tsx` проверяют точную арифметику, модель,
  геометрию, reducer и чистый React/SVG-rendering; оба шаблона явно включены
  в `vitest.config.ts`, чтобы тест рендера не мог незаметно выпасть из прогона.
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