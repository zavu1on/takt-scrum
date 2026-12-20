# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/sprint-planning/spec.md` и дельтах `backlog`, `backlog-filters` и `issue-panel`. Здесь собрано только то, что определяет подход.

- Контекст `sprints` (из `add-sprints`) владеет таблицей `sprints` со всеми полями SPRINT §8.3 PRD, включая `status`, `completed_at` и `completed_points`, и экспортирует `ListPlannedSprintsUseCase`. Методов перехода у агрегата `Sprint` нет, поэтому завершённый спринт сейчас появляется только прямой записью в базу.
- Контекст `issues` отдаёт бэклог: `GetBacklogUseCase` читает запланированные спринты через порт `BacklogSprints` (адаптер `SprintsBacklogSprints` над `ListPlannedSprintsUseCase`) и строит секции спринтов с пустыми задачами, а все задачи проекта кладёт в секцию `backlog`. `toBacklogResponse` разбирает тело через `backlogResponseSchema`.
- Ранг (`issues.backlog_rank`) общий для проекта и уникален в нём (`UNIQUE (project_id, backlog_rank)`). `MoveIssueInBacklogUseCase` берёт блокировку проекта `lockBacklog`, находит якорь и ставит задачу между рангом якоря и следующим рангом проекта (`nextBacklogRank`), меняя только её ранг.
- Карточка: `issueDetailSchema.sprint` равно `z.null()`, `toIssueDetailResponse` пишет `sprint: null`, а `issue-card-body.tsx` всегда показывает «Не в спринте».
- Право `rank_backlog` есть у Lead, Member с любой скрам-ролью и неявного Lead, его уже проверяет маршрут `PUT .../issues/:issueId/backlog-position`.
- Фронтенд: `widgets/backlog-section` держит фильтр (`useBacklogFilter` и `knownValues`), фокус строк (`lib/use-row-focus.ts`), `Alt+↑/↓` и `SortableIssueList` из `features/rank-issue`, у которого свой `DndContext`. `widgets/planned-sprint-sections` рендерит пустые секции спринтов. Правки кэша в `edit-issue` и `delete-issue` уже проходят по всем секциям. `shared/ui/dropdown-menu` есть.
- Старые вызовы маршрута перестановки с телом `{ afterIssueId }` есть в `e2e/tests/backlog-ranking.spec.ts`, `e2e/tests/tenant-isolation.spec.ts`, `e2e/screenshots/setups.ts` и `tenant-isolation.int-spec.ts`.

## Goals / Non-Goals

**Goals:**

- Хранить текущий спринт задачи в контексте `issues` и переносить задачу тем же маршрутом и тем же правилом ранга, что перестановка в бэклоге.
- Держать правило «эпик не в спринте» в агрегате `Issue`, а правило средней velocity в домене `sprints`, чтобы их проверяли документирующие тесты без базы.
- Дать всем секциям экрана один механизм перетаскивания, фокуса и `Alt+↑/↓`, а не копию логики секции «Бэклог».

**Non-Goals:**

- Перенос в активный спринт и из него, таблица `SPRINT_ISSUE`, снапшот коммита и записи истории скоупа: это `add-sprint-start` и `add-sprint-scope-history` (решение 1).
- Записи о переносе во вкладке «История» (решение 5).
- Массовый перенос нескольких задач (BKL-05, Should) и подзадачи с правилом 14 §12 PRD: подзадач в Takt пока нет.
- Смена спринта из карточки задачи: свойство «Спринт» остаётся только для чтения.
- Velocity в отчётах (REP-02, M5) и предупреждение в диалоге старта (US-04, `add-sprint-start`).

## Decisions

### D1. Контракты

В `packages/contracts/src/issues/issues.ts`:

```ts
/** `sprintId: null`, or no field, means the backlog section. */
export const moveIssueRequestSchema = z.strictObject({
  sprintId: z.uuid().nullable().default(null),
  afterIssueId: z.uuid().nullable(),
});

/** The sprint an issue belongs to now, as the card shows it. */
export const issueSprintSchema = z.object({
  id: z.uuid(),
  number: z.int().positive(),
  name: z.string(),
  status: sprintStatusSchema,
});

// issueDetailSchema: `sprint: issueSprintSchema.nullable()` instead of `z.null()`.

/** Average completed points of the last three completed sprints; null before the first one. */
export const backlogResponseSchema = z.object({
  sections: z.array(backlogSectionSchema),
  velocity: z.number().nonnegative().nullable(),
});
```

`ISSUE_ERROR_CODES` получает `SPRINT_NOT_FOUND`, `SPRINT_NOT_PLANNED` и `EPIC_CANNOT_BE_IN_SPRINT`.

- Поле `sprintId` необязательно и по умолчанию равно `null`, поэтому старые вызовы `{ afterIssueId }` из e2e и integration-тестов работают без правки и по-прежнему переставляют задачу в бэклоге. Альтернатива с обязательным полем отклонена: она ломает четыре места вне фронтенда и ничего не даёт, потому что новый фронтенд всегда шлёт поле.
- Velocity лежит на уровне ответа, а не в каждой секции, потому что это свойство проекта. Значение не округляется: интерфейс округляет его для показа, а порог предупреждения считает по точному среднему (решение 6).
- Ломаются места, которые строят ответ бэклога или его копию: `toBacklogResponse` на бэкенде и хелпер `backlogIs` в `apps/frontend/src/test/issues.ts`, через который строятся ответы бэклога во всех тестах фронтенда. Тип `IssueDetail.sprint` расширяется, и `sprint: null` в тестовых карточках остаётся верным. `issueDetailSchema` разбирает тело карточки на бэкенде, и `sprint: null` проходит до задачи 4.3.

### D2. Хранение спринта задачи

- В `schema.prisma` у `Issue` появляется `sprintId String? @map("sprint_id") @db.Uuid` и связь `sprint Sprint? @relation(fields: [projectId, sprintId], references: [projectId, id], onDelete: NoAction)`. У `Sprint` появляется `@@unique([projectId, id])` и обратная связь `issues Issue[]`. Индекс `@@index([sprintId])`. Миграция `add_issue_sprint` создаётся через `db:migrate`.
- Внешний ключ по `(project_id, sprint_id)` не даёт задаче ссылаться на спринт другого проекта и тем более другой организации даже при ошибке в коде. Спринты не удаляются, а удаление проекта каскадно удаляет и задачи, и спринты, поэтому `NO ACTION` достаточно.
- Столбец принадлежит таблице `issues`, поэтому контекст `issues` читает и пишет его сам. Таблицу `sprints` он по-прежнему не читает: статус, название и velocity приходят через порт (D5).
- Альтернатива хранить членство в `SPRINT_ISSUE` уже сейчас отклонена решением 1.

### D3. Агрегат `Issue`

- `IssueState` получает `sprintId: string | null`, `Issue.create` ставит `null`, геттер `sprintId` отдаёт значение.
- `placeIn(sprintId: string | null, rank: BacklogRank): void` меняет спринт и ранг вместе и бросает `EpicCannotBeInSprintError`, если задача является эпиком, а `sprintId` не пуст.
- `apply` проверяет новое правило первым: если итоговый тип равен `epic`, а `sprintId` не пуст, бросается `EpicCannotBeInSprintError` до правил оценки и эпика эпика. Пользователю всё равно сначала нужно убрать задачу из спринта, поэтому это правило сообщается первым (сценарий «Задача спринта с оценкой становится эпиком»).
- Новые ошибки `EpicCannotBeInSprintError`, `SprintNotFoundError` и `SprintNotPlannedError` лежат в `issues.errors.ts`, потому что их бросает контекст `issues`. `issues-error.mapping.ts` переводит их в `400 EPIC_CANNOT_BE_IN_SPRINT`, `404 SPRINT_NOT_FOUND` и `409 SPRINT_NOT_PLANNED`.
- `IssueRepository.updateRank` переименовывается в `updatePlacement(issue)` и пишет `backlog_rank` и `sprint_id`. `save` спринт не пишет, поэтому правка полей в карточке не может потерять параллельный перенос.

### D4. Перенос в `MoveIssueInBacklogUseCase`

Команда получает `sprintId: string | null`. Порядок внутри `unitOfWork.run` после `lockBacklog`:

1. Задача ищется через `findInProject`, иначе `IssueNotFoundError`.
2. Если `sprintId` не пуст, `BacklogSprints.findSprint(projectId, sprintId)` возвращает спринт или `null`. `null` даёт `SprintNotFoundError`, статус кроме `planned` даёт `SprintNotPlannedError`.
3. Якорь ищется через `findInProject`. Если его нет или `anchor.sprintId !== sprintId`, бросается `AnchorIssueNotFoundError`.
4. Верхняя граница по-прежнему берётся `nextBacklogRank(projectId, lower, issue.id)` по всему проекту. Новый ранг лежит строго между рангом якоря и ближайшим следующим рангом проекта, поэтому внутри целевой секции задача тоже стоит сразу после якоря: все задачи этой секции после якоря имеют ранг не меньше верхней границы. Без якоря задача получает ранг меньше всех рангов проекта и встаёт первой в любой секции. Альтернатива искать соседа только внутри секции отклонена: новый ранг мог бы совпасть с рангом задачи другой секции и нарушить `UNIQUE (project_id, backlog_rank)`.
5. Если секция не меняется и задача уже стоит между границами, ничего не пишется. Иначе `issue.placeIn(sprintId, BacklogRank.between(lower, upper))` и `updatePlacement`.

Блокировка проекта та же, что у создания и перестановки, поэтому одновременные переносы выстраиваются в очередь (сценарий «Одновременный перенос в один спринт»). Контроллер передаёт `body.sprintId` в команду, право и маршрут не меняются.

### D5. Порт `BacklogSprints` и контекст `sprints`

- Порт получает два метода: `findSprint(projectId, sprintId): Promise<SprintSummaryView | null>` (`id`, `number`, `name`, `status`) для переноса и карточки и `velocity(projectId): Promise<number | null>`. `FakeBacklogSprints` в `testing/` реализует оба.
- Домен `sprints`: функция `averageVelocity(completedPoints: readonly (number | null)[]): number | null` в `domain/velocity.ts` и константа `VELOCITY_SPRINT_COUNT = 3`. Пустой список даёт `null`, а `null` в списке считается как 0 (решение 6).
- Порт `SprintRepository` получает `findInProject(projectId, sprintId): Promise<Sprint | null>` и `recentCompletedPoints(projectId, limit): Promise<(number | null)[]>`. Prisma-адаптер выбирает спринты со статусом `completed` в порядке `completed_at DESC NULLS LAST, number DESC`, а `findInProject` возвращает `null` для невалидного UUID и для спринта другого проекта.
- Use case'ы `GetSprintUseCase` и `GetProjectVelocityUseCase` экспортирует `SprintsModule`, а `SprintsBacklogSprints` вызывает их, как сейчас вызывает `ListPlannedSprintsUseCase`.

### D6. Секции бэклога и карточка на бэкенде

- `BacklogIssueView` получает `sprintId`, `PrismaBacklogQuery` выбирает `i.sprint_id`.
- `GetBacklogUseCase` возвращает `{ sections, velocity }`. Задачи раскладываются по секциям запланированных спринтов по `sprintId` с сохранением порядка ранга, задачи без спринта идут в секцию `backlog`, а задачи спринтов, которых нет среди запланированных (завершённых и в будущем активных), в ответ не попадают. `sprintId` из секции не отдаётся: контракт строки не меняется.
- `toBacklogResponse` принимает результат целиком и пишет `velocity`.
- `IssueDetailView` получает `sprintId`. `GetIssueUseCase` при непустом `sprintId` получает спринт через `BacklogSprints.findSprint` и возвращает его в `IssueCard.sprint`, а `toIssueDetailResponse` отдаёт `{ id, number, name, status }`.

### D7. Фронтенд: модель и мутация

- `entities/issue/model/reorder.ts`: чистая функция `moveIssueToSection(backlog, { issueId, sprintId, afterIssueId })` убирает задачу из любой секции и вставляет её в целевую секцию после якоря или в начало. `moveIssue` остаётся для перестановки внутри списка.
- `entities/sprint/model/velocity.ts`: `displayVelocity(velocity)` округляет через `Math.round`, а `isSprintOverloaded(points, velocity)` возвращает `velocity !== null && points > 0 && points >= velocity * 1.2`. Нулевая velocity и пустой спринт предупреждения не дают.
- `features/rank-issue/api/use-rank-issue-mutation.ts`: переменные `{ issueId, sprintId, afterIssueId }`, тело с `sprintId`, оптимистичная правка через `moveIssueToSection` и откат к снимку. Toast «Не удалось изменить порядок» показывается, если секция не менялась, и «Не удалось переместить задачу», если менялась. После переноса между секциями мутация инвалидирует карточку перенесённой задачи, чтобы открытая карточка показала новый спринт.
- `features/edit-issue`: код `EPIC_CANNOT_BE_IN_SPRINT` даёт ключ `save.epicCannotBeInSprint` («Перенесите задачу в бэклог, чтобы сделать её эпиком»).
- `widgets/issue-panel/ui/issue-card-body.tsx`: свойство «Спринт» показывает `issue.sprint?.name`, иначе «Не в спринте».

### D8. Фронтенд: перетаскивание и списки секций

- `features/rank-issue/ui/issue-drag-provider.tsx`: `IssueDragProvider` держит один `DndContext` для всей страницы (сенсоры, `DragOverlay`, объявления и `onDragEnd`). Каждый список секции регистрирует `SortableContext` с идентификатором секции (`sprint:<id>` или `backlog`) и droppable для пустого текста секции. `onDragEnd` определяет целевую секцию и якорь среди её видимых строк по правилу отфильтрованной перестановки и вызывает мутацию. Если поднята строка эпика, droppable секций спринтов отключены (`disabled`), поэтому секция спринта не подсвечивается, и отпускание над ней возвращает строку на место.
- `SortableIssueList` теряет свой `DndContext` и работает внутри провайдера. Без права `rank_backlog` он по-прежнему рендерит простой список.
- `features/rank-issue/ui/section-issue-list.tsx`: `SectionIssueList` объединяет то, что сейчас лежит в `BacklogSection`: строки `BacklogIssueRow`, фокус строк (хук `useRowFocus` переезжает из `widgets/backlog-section/lib` в `features/rank-issue/lib`), `Alt+↑/↓` внутри секции, клик и `Enter` для открытия карточки и кнопку меню строки. Обе секции-виджета рендерят его, поэтому одна логика работает во всех секциях, а каждая секция остаётся отдельной точкой табуляции.
- `features/rank-issue/ui/issue-move-menu.tsx`: `IssueMoveMenu` на `DropdownMenu` с кнопкой «Действия с задачей KEY-N». Пункты строит чистая функция `moveMenuTargets(issue, backlog)`: для каждого запланированного спринта, кроме спринта задачи, пункт с якорем на последней задаче всей секции (`null` для пустой), а для задачи спринта пункт «Переместить в бэклог» с якорем `null`. Для эпика пунктов спринтов нет, и при пустом списке кнопка не рендерится.
- Объявление переноса для экранного диктора использует новый ключ `rank.movedToSection` («Задача {{key}} перемещена в «{{section}}» на позицию {{position}} из {{total}}»).
- Альтернатива оставить по `DndContext` на секцию и переносить между секциями только меню отклонена: BKL-03 прямо требует перетаскивания между секциями.

### D9. Фронтенд: фильтры, секции спринтов и страница

- `features/filter-backlog`: логика из `BacklogSection` (опции фильтров, `knownValues`, `useBacklogFilter`) переезжает в хук `useResolvedBacklogFilter(organizationId, projectKey)`, который возвращает `{ filter, setFilter, options, isActive }`. Компонент `BacklogFilterPanel` рендерит `BacklogFilterBar` с этими опциями. Фильтр хранится в адресе, поэтому все секции читают одно значение.
- `widgets/planned-sprint-sections` получает `canRank`, `openIssueKey` и `onOpenIssue`. Секция спринта фильтрует задачи через `matchesBacklogFilter`, показывает заголовок «N задач · M SP» или «K из N задач · M SP» через `sectionTotals`, «Velocity N SP» при `velocity !== null` и предупреждение (`Alert` с ролью `status`) по `isSprintOverloaded` от суммы всех задач спринта. Пустая секция показывает «В спринте пока нет задач», а секция без видимых задач при фильтре показывает «Нет задач по выбранным фильтрам».
- `widgets/backlog-section` рендерит `SectionIssueList` и берёт фильтр из `useResolvedBacklogFilter`, а панель фильтров у себя больше не рендерит.
- `pages/project-backlog` оборачивает секции в `IssueDragProvider`, рендерит `BacklogFilterPanel` над кнопкой «Создать спринт» и секциями спринтов и передаёт виджетам `canRank`, `openIssueKey` и `onOpenIssue`.
- Новые ключи: `backlog` (`move.failed`, `menu.trigger`, `menu.toSprint`, `menu.toBacklog`, `rank.movedToSection`), `sprints` (`section.velocity`, `section.overload`, `section.noMatch` при необходимости) и `issue` (`save.epicCannotBeInSprint`) в RU и EN.

### D10. E2E

- Новый `tests/sprint-planning.spec.ts`. Предусловия (проект, задачи, спринты, участники) готовятся через API, в том числе перенос задач в спринт через `PUT .../backlog-position` с `sprintId`.
- E2E проверяет три пути через весь стек: перетаскивание из бэклога в спринт мышью с перезагрузкой, `Alt+↑` внутри спринта и возврат с клавиатуры; меню строки с переносом в спринт и в бэклог и поле «Спринт» в открытой карточке; перенос командой меню у Member со скрам-ролью Developer, у которого есть `rank_backlog`, но нет `manage_sprints`.
- Velocity и предупреждение e2e в этом изменении не проверяет: завершённый спринт нельзя создать через API, пока нет `add-sprint-completion`, а правило e2e запрещает готовить данные мимо API. E2E проверяет только, что velocity не показывается без завершённых спринтов. Значения velocity и порог покрыты доменными, integration- и компонентными тестами, а сквозной сценарий velocity добавит `add-sprint-completion`.
- Остальные сценарии (ошибки API, права Viewer, эпик над секцией спринта, фильтры в секциях спринтов, откат при ошибке) не получают отдельного e2e: их проверяют integration-тесты маршрутов и компонентные тесты, а e2e не добавил бы к ним новых слоёв стека.

## Test seams

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| sprint-planning: Перенос задачи между секциями | все сценарии | contracts | `moveIssueRequestSchema` (поле `sprintId`, значение по умолчанию `null`) | contracts unit |
| sprint-planning: Средняя velocity проекта; backlog: Бэклог из секций | Нет завершённых спринтов, Нецелое среднее; Задачи спринта в его секции | contracts | `backlogResponseSchema` | contracts unit |
| issue-panel: Состав карточки | Задача в спринте, Карточка новой задачи | contracts | `issueDetailSchema`, `issueSprintSchema` | contracts unit |
| sprint-planning: Средняя velocity проекта | Нет завершённых спринтов, Один завершённый спринт, Три последних из четырёх, Нецелое среднее, Спринт без выполненных SP | backend | `averageVelocity` | domain unit |
| sprint-planning: Средняя velocity проекта | Три последних из четырёх, Спринты другого проекта, Нет завершённых спринтов | backend | `GetProjectVelocityUseCase.execute` на in-memory адаптерах; `PrismaSprintRepository.recentCompletedPoints` | use case unit, backend integration |
| sprint-planning: Ошибки переноса | Неизвестный спринт, Спринт другого проекта, Спринт другой организации | backend | `GetSprintUseCase.execute`; `PrismaSprintRepository.findInProject` | use case unit, backend integration |
| sprint-planning: Эпик не попадает в спринт | Перенос эпика в спринт, Задача спринта становится эпиком, Задача спринта с оценкой становится эпиком, Эпик в бэклоге переставляется | backend | `Issue.placeIn`, `Issue.apply` | domain unit |
| sprint-planning: Ранг при переносе | Остальные задачи не меняются | backend | `PrismaIssueRepository.updatePlacement` | backend integration |
| sprint-planning: Перенос задачи между секциями | Из бэклога в пустой спринт, В спринт после якоря, Из спринта в начало бэклога, Из одного спринта в другой, Перестановка внутри спринта, Задача уже стоит на месте | backend | `MoveIssueInBacklogUseCase.execute` с `FakeBacklogSprints` | use case unit |
| sprint-planning: Ошибки переноса | Неизвестный спринт, Завершённый спринт, Якорь из другой секции | backend | `MoveIssueInBacklogUseCase.execute` с `FakeBacklogSprints` | use case unit |
| sprint-planning: Перенос задачи между секциями, Ошибки переноса, Эпик не попадает в спринт | все сценарии маршрута | backend | `PUT .../issues/:issueId/backlog-position`, затем `GET .../backlog` | backend integration |
| sprint-planning: Эпик не попадает в спринт | Задача спринта становится эпиком, Задача спринта с оценкой становится эпиком | backend | `PATCH .../issues/:issueRef` | backend integration |
| sprint-planning: Ранг при переносе | Одновременный перенос в один спринт | backend | два параллельных `PUT .../backlog-position` | backend integration |
| sprint-planning: Право переносить задачи, Изоляция переноса | все сценарии | backend | `PUT .../backlog-position` с `sprintId` | backend integration |
| backlog: Бэклог из секций | Задачи спринта в его секции, Задачи завершённого спринта, Удалённая задача спринта, Бэклог нового проекта | backend | `GetBacklogUseCase.execute` с `InMemoryBacklogQuery` и `FakeBacklogSprints` | use case unit |
| backlog: Бэклог из секций; sprint-planning: Средняя velocity проекта | Задачи спринта в его секции, Задачи завершённого спринта, Удалённая задача спринта, Данные спринта в секции; Один завершённый спринт, Нет завершённых спринтов | backend | `GET .../backlog` | backend integration |
| issue-panel: Состав карточки | Задача в спринте, Карточка новой задачи | backend | `GetIssueUseCase.execute`; `GET .../issues/:issueRef` | use case unit, backend integration |
| sprint-planning: Откат переноса при ошибке; sprint-planning: Перенос задачи между секциями | Ошибка сервера при переносе, Задача в спринте до ответа сервера | frontend | `moveIssueToSection`; `useRankIssueMutation` с MSW | frontend unit, frontend component |
| sprint-planning: Velocity в секции спринта, Предупреждение о перегрузке спринта | Velocity в заголовке, Сумма на пороге, Сумма ниже порога, Velocity равна нулю и спринт пуст | frontend | `displayVelocity`, `isSprintOverloaded` | frontend unit |
| issue-panel: Откат при ошибке сохранения | Эпиком задачу из спринта | frontend | `IssuePanel` с MSW | frontend component |
| issue-panel: Состав карточки | Задача в спринте, Спринт меняется при открытой карточке | frontend | `IssuePanel` с MSW; `useRankIssueMutation` | frontend component |
| sprint-planning: Перетаскивание между секциями | все сценарии | frontend | `IssueDragProvider` с `SectionIssueList` в двух секциях | frontend component |
| sprint-planning: Задачи в секции спринта, Перестановка хоткеями в секции спринта | все сценарии | frontend | `SectionIssueList` | frontend component |
| sprint-planning: Меню строки | все сценарии | frontend | `moveMenuTargets`; `IssueMoveMenu` | frontend unit, frontend component |
| backlog-filters: Фильтры в секциях спринтов, Перестановка в отфильтрованной секции спринта | все сценарии | frontend | `PlannedSprintSections` с фильтром в адресе | frontend component |
| sprint-planning: Velocity в секции спринта, Предупреждение о перегрузке спринта | все сценарии | frontend | `PlannedSprintSections` | frontend component |
| backlog-filters: Панель фильтров бэклога | все сценарии | frontend | `BacklogFilterPanel`; `ProjectBacklogPage` | frontend component |
| sprint-planning: Меню строки, Право переносить задачи | Viewer без меню, Member со скрам-ролью Developer | frontend | `ProjectBacklogPage` с ответом проекта по роли | frontend component |
| sprint-planning: Перетаскивание между секциями, Перестановка хоткеями в секции спринта, Velocity в секции спринта | Из бэклога в спринт мышью, Из спринта в бэклог с клавиатуры, Alt+↑ в спринте, Без завершённых спринтов | e2e | путь Анны на странице бэклога | e2e |
| sprint-planning: Меню строки; issue-panel: Состав карточки | Перенос в спринт командой, Возврат в бэклог командой, Спринт меняется при открытой карточке | e2e | путь Анны через меню строки и карточку | e2e |
| sprint-planning: Право переносить задачи, Меню строки | Member со скрам-ролью Developer, Перенос в спринт командой | e2e | путь Веры с ролью Member и скрам-ролью Developer | e2e |

Почему остальные сценарии не получают e2e, объяснено в D10.

## Risks / Trade-offs

- [Между задачей 1.2 и задачей 4.2 бэкенд строит ответ бэклога без `velocity`, и `toBacklogResponse` падает на разборе схемы] → Группы 2 и 3 не запускают integration-тесты маршрута бэклога, а группа 4 первой чинит ответ. Integration-тесты правила эпика через `PATCH` стоят в группе 4 после этой правки.
- [Перенос в спринт параллельно со стартом этого спринта (`add-sprint-start`)] → В этом изменении спринт не стартует, поэтому гонки нет. `add-sprint-start` должен брать блокировку проекта `lockBacklog` при старте, чтобы перенос после проверки статуса не попал в уже начатый спринт без записи в истории скоупа.
- [Перетаскивание по всей странице в одном `DndContext` с несколькими длинными списками] → Списки небольшие (бэклог проекта), а dnd-kit рассчитан на несколько контейнеров. Порог производительности доски (NFR-PERF-02) к бэклогу не относится.
- [Меню ставит задачу в конец спринта по последней задаче из кэша, а кэш мог устареть] → Сервер ставит задачу после этого якоря, где бы он ни стоял сейчас. Если якорь за это время ушёл в другую секцию, ответ `404 ANCHOR_ISSUE_NOT_FOUND` откатывает перенос с toast, и пользователь повторяет команду на свежих данных.
- [Velocity по одному или двум завершённым спринтам менее надёжна] → Так решил координатор (решение 6): показывать её с первого завершённого спринта полезнее, чем ждать трёх.
- [Решения 3 и 5 приняты условно и ждут ревью] → Фильтры в секциях спринтов и отсутствие записи в истории легко поменять отдельным изменением: первое живёт только во фронтенде, второе не меняет хранение.

## Migration Plan

Миграция `add_issue_sprint` добавляет `UNIQUE (project_id, id)` к `sprints`, столбец `issues.sprint_id` со значением `NULL`, внешний ключ и индекс. Существующие задачи остаются в бэклоге. Контракты собираются первыми, затем бэкенд и фронтенд. Откат сводится к откату коммитов и удалению столбца, ключа и ограничения.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Как хранится членство задачи в запланированном спринте? | Столбцом `issues.sprint_id` в контексте `issues`; таблица `SPRINT_ISSUE` сейчас не создаётся, её заполнят `add-sprint-start` и `add-sprint-scope-history` с момента старта. | Координатор (from-source, §8.3 PRD) |
| 2 | Куда команда меню ставит задачу? | «Переместить в «Спринт N»» ставит её в конец спринта, «Переместить в бэклог» ставит её в начало бэклога, как незакрытые задачи при завершении спринта. | Координатор (consistent, US-07) |
| 3 | Применяются ли фильтры и поиск бэклога к секциям спринтов? | Да, ко всем секциям; заголовок показывает видимые задачи «2 из 5 задач · 8 SP», перестановка при фильтре работает по правилу бэклога, а предупреждение о перегрузке считает полную сумму спринта. | Координатор (provisional, needs review) |
| 4 | Что происходит при смене типа задачи из спринта на Epic? | Изменение отклоняется с `400 EPIC_CANNOT_BE_IN_SPRINT`, карточка откатывает тип, как при других отказах. | Координатор (consistent, правило 13 §12 PRD) |
| 5 | Пишется ли перенос между бэклогом и запланированным спринтом во вкладку «История»? | Нет, как перестановка; записи о добавлении в спринт и удалении из него после старта добавит `add-sprint-scope-history`. | Координатор (provisional, needs review) |
| 6 | Как считается velocity при одном или двух завершённых спринтах? | Среднее `completed_points` по доступным завершённым спринтам, не более трёх с самым поздним `completed_at`; показ округляется до целого SP; порог сравнивает точную сумму с точным средним (сумма ≥ 1,2 × среднее); `completed_points = null` считается как 0. | Координатор (consistent, SPR-02, US-04, решение 5 плана M3) |
| 7 | Какое право нужно для переноса? | `rank_backlog`: Lead, Member с любой скрам-ролью и неявный Lead, как сказано во вводной «Lead и Member». | Собственное допущение |
| 8 | Каким маршрутом переносится задача? | Тем же `PUT .../backlog-position` с необязательным полем `sprintId` (по умолчанию бэклог), чтобы старые вызовы `{ afterIssueId }` работали без правки. | Собственное допущение |
| 9 | Как ранжируются задачи внутри спринта? | Общим рангом проекта: перенос ставит задачу между рангом якоря и следующим рангом проекта, и это правило сохраняет порядок в любой секции. | Собственное допущение |
| 10 | В какие спринты можно переносить задачу? | Только в запланированные; иначе `409 SPRINT_NOT_PLANNED`. Неизвестный спринт, спринт другого проекта или организации дают `404 SPRINT_NOT_FOUND`, а якорь из другой секции даёт `404 ANCHOR_ISSUE_NOT_FOUND`. | Собственное допущение |
| 11 | Какое правило эпика проверяется первым для задачи спринта с оценкой? | `EPIC_CANNOT_BE_IN_SPRINT` проверяется раньше правил оценки, потому что задачу всё равно сначала нужно убрать из спринта. | Собственное допущение |
| 12 | Показывается ли предупреждение при нулевой velocity или пустом спринте? | Нет: предупреждение требует суммы больше нуля и не меньше 120% velocity. | Собственное допущение |
| 13 | Где показываются velocity и предупреждение? | Velocity «Velocity N SP» в заголовке каждой секции запланированного спринта, предупреждение «Оценка спринта превышает среднюю velocity на 20% и больше» под заголовком; секция «Бэклог» их не показывает. | Собственное допущение |
| 14 | Как ведёт себя меню для эпика, для бэклога без спринтов и для Viewer? | Кнопка меню показывается только при праве `rank_backlog` и хотя бы одном пункте; у эпика нет пунктов спринтов, поэтому его строка в бэклоге меню не имеет. | Собственное допущение |
| 15 | Как эпик ведёт себя при перетаскивании над секцией спринта? | Секции спринтов не принимают эпик: они не подсвечиваются, а отпускание возвращает строку на место без запроса. | Собственное допущение |
| 16 | Переходят ли `Alt+↑/↓` и стрелки фокуса между секциями? | Нет, каждая секция является отдельной точкой табуляции, а клавиши работают внутри неё; между секциями задача переносится перетаскиванием или меню. | Собственное допущение |
| 17 | Какой текст показывает откат переноса между секциями? | «Не удалось переместить задачу»; перестановка внутри секции сохраняет прежний «Не удалось изменить порядок». | Собственное допущение |
| 18 | Где стоит панель фильтров? | Над кнопкой «Создать спринт» и всеми секциями, потому что фильтр действует на все секции. | Собственное допущение |
| 19 | Почему e2e не проверяет значение velocity и предупреждение? | Завершённый спринт нельзя создать через API до `add-sprint-completion`; значения покрыты доменными, integration- и компонентными тестами, а сквозной сценарий добавит `add-sprint-completion`. | Собственное допущение |
| 20 | Как задача спринта отображается в карточке? | Свойство «Спринт» показывает название спринта и остаётся только для чтения; карточка перенесённой задачи обновляется после переноса. | Собственное допущение |
