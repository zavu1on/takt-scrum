# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/sprint-start/spec.md` и дельтах `backlog` и `sprint-planning`. Здесь собрано только то, что определяет подход.

- Контекст `sprints` владеет таблицей `sprints`, в которой уже есть столбцы `goal`, `started_at` и `committed_points`, но агрегат `Sprint` знает только номер, название, статус и период и умеет только `plan` и `restore`. Таблицы `SPRINT_ISSUE` нет. `SprintsModule` экспортирует `ListPlannedSprintsUseCase`, `GetSprintUseCase` и `GetProjectVelocityUseCase`.
- Контекст `issues` хранит спринт задачи в `issues.sprint_id`, импортирует `SprintsModule` и читает спринты через порт `BacklogSprints` (адаптер `SprintsBacklogSprints`). `MoveIssueInBacklogUseCase` берёт `lockBacklog` (строка `issue_counters` проекта), затем строку задачи `FOR UPDATE`, затем читает целевой спринт и отклоняет любой спринт не в статусе `planned`. Перенос задачи из спринта в бэклог статус текущего спринта не проверяет.
- `GetBacklogUseCase` строит секции только для запланированных спринтов, а задачи других спринтов в ответ не попадают.
- Контракт `sprintSchema` (`id`, `number`, `name`, `status`, `startDate`, `endDate`) используют ответ `POST .../sprints` и секция `sprint` ответа бэклога.
- Фронтенд: `widgets/planned-sprint-sections` рендерит кнопку «Создать спринт» и секции всех секций вида `sprint`, `features/rank-issue` даёт `IssueDragProvider`, `SectionIssueList`, `IssueMoveMenu` с `moveMenuTargets` и зоны, которые отказывают эпику (`useSprintZoneRef`, `refuseInsideZones`). `entities/sprint` даёт `isSprintOverloaded` и `formatSprintDates`, а `features/create-sprint` даёт диалог создания с проверкой дат.
- Правило блокировок в `apps/backend/CLAUDE.md` требует брать строки от той, на которую ссылаются, к той, что ссылается. Архив `add-sprint-planning` (Risks) требует, чтобы старт брал `lockBacklog`.

## Goals / Non-Goals

**Goals:**

- Держать правила старта (статус, один активный спринт, непустой спринт, цель) в домене `sprints`, чтобы их документировали unit-тесты без базы.
- Выстроить старт и переносы одного проекта в одну очередь через `lockBacklog` и защитить правило одного активного спринта ещё и индексом в базе.
- Записывать снапшот коммита в таблицу `sprint_issues`, на которую опираются `add-sprint-scope-history`, burndown и velocity.
- Показать активный спринт в бэклоге тем же механизмом секций и строк, что запланированные спринты.

**Non-Goals:**

- Запись изменений скоупа после старта, коммит против текущего скоупа в секции и записи о спринте во вкладке «История»: это `add-sprint-scope-history`.
- Перенос задач в активный спринт и из него: до `add-sprint-scope-history` он отклоняется (решение 1).
- Удаление задачи и смена оценки в активном спринте остаются как есть и не пишутся в историю скоупа до `add-sprint-scope-history`.
- Доска, страница спринта, чек-лист готовности и правка цели и дат активного спринта (SPR-09).

## Decisions

### D1. Контракты

В `packages/contracts/src/sprints/sprints.ts`:

```ts
export const SPRINT_GOAL_MAX = 500;
export const sprintGoalSchema = z.string().trim().min(1).max(SPRINT_GOAL_MAX);

export const sprintSchema = z.object({
  id: z.uuid(),
  number: z.int().positive(),
  name: z.string(),
  status: sprintStatusSchema,
  /** Set when the sprint starts; null for a planned sprint. */
  goal: z.string().nullable(),
  /** Story points of the sprint at the start; null for a planned sprint. */
  committedPoints: z.int().nonnegative().nullable(),
  startDate: sprintDateSchema,
  endDate: sprintDateSchema,
});

export const startSprintRequestSchema = z
  .strictObject({
    goal: sprintGoalSchema,
    startDate: sprintInputDateSchema,
    endDate: sprintInputDateSchema,
  })
  .refine((body) => body.endDate >= body.startDate, {
    path: ['endDate'],
    message: 'The end date must not be before the start date',
  });
```

`SPRINT_ERROR_CODES` получает `SPRINT_NOT_FOUND`, `SPRINT_NOT_PLANNED`, `ACTIVE_SPRINT_EXISTS` и `SPRINT_HAS_NO_ISSUES`. Коды `SPRINT_NOT_FOUND` и `SPRINT_NOT_PLANNED` уже есть в `ISSUE_ERROR_CODES` с тем же смыслом, поэтому клиент получает одинаковый код от обоих контекстов.

- `goal` и `committedPoints` обязательны и допускают `null`, поэтому ответ всегда несёт оба поля. Ломаются места, которые строят тело спринта: `toSprintBody` в `sprints/presentation/sprint.mapper.ts`, сборка секции спринта в `toBacklogResponse` контекста `issues`, хелперы `sprintIsCreated` в `apps/frontend/src/test/sprints.ts` и `backlogIs` и билдеры секций в `apps/frontend/src/test/issues.ts`, а также `withSprint` в `use-create-sprint-mutation.ts`, который строит секцию из ответа создания. E2E читает ответы API и не ломается.
- Альтернатива отдать цель и коммит только в ответе старта отклонена: секции активного спринта нужна цель, а `add-sprint-scope-history` покажет коммит в той же секции.
- Конец раньше начала отклоняет схема контракта со статусом `400` до домена, как при создании, поэтому спека не называет код этого отказа.

### D2. Домен `sprints`

- `domain/sprint-goal.ts`: value object `SprintGoal.create(text)` обрезает пробелы и бросает `InvalidSprintGoalError` для пустой цели и цели длиннее 500 символов.
- `domain/sprint-commitment.ts`: `SprintCommitment.snapshot(issues: readonly { issueId: string; storyPoints: number | null }[], at: Date)` возвращает `points` (сумма, где `null` считается за 0) и `entries` (`issueId`, `pointsAtAdd`, `addedAt = at`, `committed = true`).
- `SprintState` получает `goal: SprintGoal | null`, `startedAt: Date | null` и `committedPoints: number | null`; `Sprint.plan` ставит `null`.
- `Sprint.start({ goal, period, issues, projectHasActiveSprint, at }): SprintCommitment` проверяет правила в порядке спеки: статус не `planned` даёт `SprintNotPlannedError`, `projectHasActiveSprint` даёт `ActiveSprintExistsError`, пустой `issues` даёт `SprintHasNoIssuesError`. Затем метод ставит статус `active`, цель, период, `startedAt` и `committedPoints` и возвращает снапшот. При отказе состояние не меняется.
- Новые ошибки лежат в `sprints.errors.ts`. `SprintNotFoundError` тоже объявляется в `sprints`, а не берётся из `issues`, потому что контексты не делят домен.

### D3. Хранение

- В `schema.prisma` появляется `enum SprintIssueOutcome { done carried_over removed }` и модель `SprintIssue` (`@@map("sprint_issues")`): `sprintId`, `issueId`, `organizationId`, `addedAt` (`timestamptz`), `removedAt?`, `committed Boolean`, `pointsAtAdd Int?`, `outcome SprintIssueOutcome?`, `@@id([sprintId, issueId])`, `@@index([issueId])`, связи на `Sprint` и `Issue` с `onDelete: Cascade`. Поля `removedAt` и `outcome` нужны `add-sprint-scope-history` и `add-sprint-completion`, но создаются сейчас, чтобы таблица сразу совпадала с §8.3 PRD.
- Миграция `add_sprint_start` создаётся `db:migrate --create-only`, и в неё вручную добавляется частичный уникальный индекс `CREATE UNIQUE INDEX "sprints_one_active_per_project" ON "sprints"("project_id") WHERE "status" = 'active';` с комментарием, что Prisma не описывает частичные индексы. Так уже сделан индекс приглашений в миграции `add_organizations`.
- Таблицу `sprint_issues` пишет и читает только контекст `sprints`. `add-sprint-scope-history` будет менять её через use case'ы `sprints`, которые контекст `issues` уже может вызывать.
- `SprintRepository` получает `findInProjectForUpdate(projectId, sprintId)` (`SELECT ... FOR UPDATE`, `null` для невалидного UUID и чужого проекта), `hasActive(projectId)`, `saveStart(sprint, commitment)` (обновляет статус, цель, даты, `started_at` и `committed_points` и вставляет записи `sprint_issues` через `createMany`) и `listOpen(projectId)` вместо `listPlanned`: активный спринт первым, затем запланированные по дате начала и номеру. Маппер читает `goal`, `started_at` и `committed_points`. Нарушение индекса `sprints_one_active_per_project` (`P2002`) адаптер переводит в `ActiveSprintExistsError` как вторую линию защиты.

### D4. Задачи спринта из контекста `issues`

`StartSprintUseCase` нужны блокировка бэклога и задачи спринта, которыми владеет контекст `issues`. `IssuesModule` уже импортирует `SprintsModule`, поэтому обратный импорт дал бы цикл модулей.

- `sprints/application/sprint-issues-gateway.ts`: интерфейс `SprintIssuesSource` с методами `lockBacklog(projectId): Promise<void>` и `listIssues(projectId, sprintId): Promise<{ issueId: string; storyPoints: number | null }[]>` и `@Injectable()` реестр `SprintIssuesGateway` с `bind(source)` и теми же методами, которые бросают ошибку, если источник не привязан. `SprintsModule` экспортирует реестр.
- `issues/infrastructure/issues-sprint-issues-source.ts` реализует `SprintIssuesSource` через `IssueRepository.lockBacklog` и новый метод `IssueRepository.listSprintIssues(projectId, sprintId)`, который возвращает неудалённые задачи спринта (`deleted_at IS NULL`) в порядке ранга. `IssuesModule` привязывает источник в `onModuleInit`.
- Так же устроен `MemberDepartureHandlers`. Альтернатива `forwardRef` между модулями отклонена: она прячет цикл и ломается при импорте файлов ESM по кругу. Альтернатива держать старт в контексте `issues` отклонена: статус и снапшот спринта являются правилами `sprints`.
- Для unit-тестов `sprints/testing/fake-sprint-issues.ts` реализует `SprintIssuesSource` на массиве и считает вызовы `lockBacklog`.

### D5. `StartSprintUseCase` и маршрут

Команда: `organizationId`, `projectId`, `sprintId`, `goal`, `startDate`, `endDate`. `SprintGoal` и `SprintPeriod` создаются до транзакции. Внутри `unitOfWork.run`:

1. `gateway.lockBacklog(projectId)`: та же строка `issue_counters`, что у создания, перестановки, переноса и удаления задачи.
2. `findInProjectForUpdate`, иначе `SprintNotFoundError`.
3. `hasActive(projectId)` и `gateway.listIssues(projectId, sprintId)`.
4. `sprint.start(...)` с `clock.now()`, затем `saveStart(sprint, commitment)`.

Порядок блокировок: `issue_counters` проекта → строка спринта. Перенос берёт `issue_counters` → строку задачи и читает спринт без блокировки, поэтому старт и перенос одного проекта идут по очереди и не ждут друг друга по кругу. Перенос после старта видит статус `active` и получает `409`, а перенос до старта попадает в снапшот. Абзац о порядке блокировок в `apps/backend/CLAUDE.md` дополняется стартом.

Маршрут `POST /organizations/:orgId/projects/:projectKey/sprints/:sprintId/start` в `SprintsController`: `@RequireProjectPermission(ProjectPermissions.ManageSprints)`, `@HttpCode(200)`, тело `startSprintRequestSchema`, ответ `sprintSchema`. Ошибки в `sprints-error.mapping.ts`: `InvalidSprintGoalError` → `400`, `SprintNotFoundError` → `404 SPRINT_NOT_FOUND`, `SprintNotPlannedError` → `409 SPRINT_NOT_PLANNED`, `ActiveSprintExistsError` → `409 ACTIVE_SPRINT_EXISTS`, `SprintHasNoIssuesError` → `409 SPRINT_HAS_NO_ISSUES`. Ответ `200`, а не `204`, потому что клиент сразу показывает цель и даты из ответа.

### D6. Активный спринт в бэклоге

- `ListPlannedSprintsUseCase` переименовывается в `ListOpenSprintsUseCase` и вызывает `listOpen`.
- Порт `BacklogSprints.plannedSprints` переименовывается в `openSprints`, а `PlannedSprintView` в `OpenSprintView` с полями `goal` и `committedPoints`. `GetBacklogUseCase` строит секции для всех открытых спринтов в порядке порта, поэтому секция активного спринта идёт первой, а задачи завершённых спринтов по-прежнему не попадают в ответ. `toBacklogResponse` пишет `goal` и `committedPoints`.
- Вид секции остаётся `sprint`: активную секцию отличает `sprint.status`. Альтернатива нового вида `activeSprint` отклонена: строки, суммы и фильтры у секций одинаковые, а новый вид потребовал бы правки всех мест, которые перебирают секции.

### D7. Закрытый скоуп активного спринта при переносе

- `issues/domain/sprint-move-policy.ts`: функция `assertSprintMoveAllowed({ from, to })`, где `from` и `to` равны `{ id, status } | null` (текущий и целевой спринт задачи). Целевой спринт не `planned` даёт `SprintNotPlannedError`, кроме случая, когда он `active` и совпадает с текущим. Текущий спринт `active` и другая целевая секция дают `SprintNotPlannedError`. Статус в домене `issues` является строкой, потому что домен не импортирует `sprints`.
- `MoveIssueInBacklogUseCase` после блокировки задачи читает текущий спринт через `BacklogSprints.findSprint`, если `issue.sprintId` не пуст, и вызывает политику до поиска якоря. Остальные шаги D4 архива `add-sprint-planning` не меняются, поэтому перестановка внутри активного спринта работает по общему рангу проекта.

### D8. Фронтенд

- `entities/sprint/model/start-blocker.ts`: `sprintStartBlocker(section, backlog)` возвращает `'activeSprintExists'`, `'noIssues'` или `null` по всем задачам секции без учёта фильтра. Там же `isActiveSprintSection` и `plannedSprintSections(backlog)`.
- `features/start-sprint`: `model/start-sprint-form.ts` (схема формы с сообщениями «Введите цель спринта» и «Конец спринта не может быть раньше начала», значения по умолчанию из спринта), `api/use-start-sprint-mutation.ts` (`POST .../sprints/:sprintId/start`, после успеха инвалидирует бэклог и карточки задач проекта через `issueKeys`, после `409` инвалидирует бэклог, чтобы кнопки показали новую причину), `ui/start-sprint-button.tsx` (кнопка с `disabled` и причиной, связанной через `aria-describedby`) и `ui/start-sprint-dialog.tsx` (заголовок «Начать «<спринт>»», поле «Цель спринта» как `textarea` с `maxLength=500`, даты, «N задач · M SP» через `sectionTotals`, предупреждение через `isSprintOverloaded` с текстом `sprints:section.overload`, ошибка по коду ответа).
- `widgets/planned-sprint-sections` рендерит только секции со статусом `planned` и ставит `StartSprintButton` в заголовок рядом с кнопкой сворачивания, а не внутри неё, при `canManageSprints`.
- `widgets/active-sprint-section`: новый виджет. Заголовок с названием, отметкой «Активный» (`Badge`), датами и суммой, под ним «Цель: …», `Expandable` и `SectionIssueList` с новым свойством `crossSection={false}`. Без кнопки старта, velocity и предупреждения.
- `SectionIssueList` получает `crossSection?: boolean` (по умолчанию `true`). При `false` строки не имеют ручки и меню, а `Alt+↑/↓` при `canRank` переставляет задачу внутри секции тем же `useRankIssueMutation` с `sprintId` секции. Это прямое следствие решения 1: без перетаскивания мышь не переставляет строки активного спринта.
- `IssueDragProvider` получает `registerClosedZone` и хук `useClosedZoneRef`: точка внутри закрытой зоны не даёт столкновений для любой поднятой строки через тот же `refuseInsideZones`. Виджет активной секции ставит этот ref на весь контейнер.
- `moveMenuTargets` предлагает только запланированные спринты и не даёт пунктов задаче активного спринта. `withSprint` в `use-create-sprint-mutation.ts` пропускает активную секцию, чтобы новый запланированный спринт не встал над ней.
- `pages/project-backlog` рендерит `ActiveSprintSection` над `PlannedSprintSections`. После старта пользователь остаётся на бэклоге.
- Новые ключи словаря `sprints` в RU и EN: `start.button`, `start.blocked.activeSprintExists`, `start.blocked.noIssues`, `start.dialog.title`, `start.dialog.goal`, `start.dialog.goalRequired`, `start.dialog.summary`, `start.dialog.submit`, `start.failed`, `section.active`, `section.goal`. Подписи «Начало» и «Конец» и текст о конце раньше начала берутся из ключей `create`.

### D9. E2E

- Новый `tests/sprint-start.spec.ts`. Проект, задачи, спринты с явными датами, перенос задач в спринт, участники и, где нужно, старт готовятся через API.
- Путь Анны (Lead): пустой «Спринт 2» показывает недоступную кнопку и «Добавьте задачи в спринт»; диалог «Спринт 1» показывает даты спринта и «2 задачи · 8 SP»; пустая цель даёт «Введите цель спринта»; старт с целью показывает секцию «Активный» с целью над «Спринт 2», и после перезагрузки она на месте; «Спринт 2» показывает «В проекте уже идёт спринт»; строка активного спринта без ручки и меню открывает карточку.
- Путь Бориса (Member, Developer) на спринте, начатом через API: кнопки «Начать спринт» нет, а `Alt+↑` в активной секции меняет порядок, который сохраняется после перезагрузки.
- Даты в диалоге берутся из спринта, а не из сегодняшнего дня, поэтому тесты не зависят от часов сервера, и вопрос решения 11 плана M3 здесь не возникает.
- Предупреждение о velocity в диалоге e2e не проверяет: завершённый спринт нельзя создать через API до `add-sprint-completion`. Ошибки API, одновременные старты, права Scrum Master и Viewer, отказ перетаскивания в активную секцию и ошибки сервера в диалоге проверяют integration- и компонентные тесты, а e2e не добавил бы к ним новых слоёв стека.

## Test seams

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| sprint-start: Поля старта | Старт без цели, Слишком длинная цель, Конец раньше начала при старте | contracts | `startSprintRequestSchema`, `sprintGoalSchema` | contracts unit |
| sprint-start: Старт запланированного спринта; backlog: Бэклог из секций | Старт спринта с задачами; Данные спринта в секции, Цель и коммит активного спринта в секции | contracts | `sprintSchema` (поля `goal`, `committedPoints`) | contracts unit |
| sprint-start: Поля старта, Старт запланированного спринта | Старт без цели, Слишком длинная цель, Цель с пробелами по краям | backend | `SprintGoal.create` | domain unit |
| sprint-start: Снапшот коммита при старте | Записи истории скоупа, Задача без оценки | backend | `SprintCommitment.snapshot` | domain unit |
| sprint-start: Старт запланированного спринта, Условия старта | Старт спринта с задачами, Даты меняются при старте, В проекте уже идёт спринт, Спринт без задач, Активный спринт и пустой спринт, Повторный старт, Завершённый спринт не начинается | backend | `Sprint.start` | domain unit |
| sprint-start: Старт запланированного спринта, Условия старта, Снапшот коммита при старте | Старт спринта с задачами, Неизвестный спринт при старте, Спринт другого проекта при старте, В проекте уже идёт спринт, Спринт без задач, Записи истории скоупа | backend | `StartSprintUseCase.execute` на `InMemorySprintRepository` и `FakeSprintIssues` | use case unit |
| sprint-start: Снапшот коммита при старте, Один активный спринт при одновременных действиях | Записи истории скоупа, Задача без оценки, Одновременный старт двух спринтов | backend | `PrismaSprintRepository.saveStart`, `findInProjectForUpdate`, `hasActive`, `listOpen`; индекс `sprints_one_active_per_project` | backend integration |
| sprint-start: Снапшот коммита при старте, Условия старта | Удалённая задача не входит в коммит, Все задачи спринта удалены | backend | `PrismaIssueRepository.listSprintIssues` | backend integration |
| sprint-start: Старт запланированного спринта, Снапшот коммита при старте, Поля старта, Условия старта | все сценарии маршрута | backend | `POST .../sprints/:sprintId/start`, затем `GET .../backlog` | backend integration |
| sprint-start: Право начинать спринт, Изоляция старта | все сценарии | backend | `POST .../sprints/:sprintId/start` | backend integration |
| sprint-start: Один активный спринт при одновременных действиях | Одновременный старт двух спринтов, Перенос во время старта | backend | параллельные `POST .../start` и `PUT .../backlog-position` | backend integration |
| sprint-planning: Ошибки переноса | Перенос в активный спринт, Перенос из активного спринта в бэклог, Перенос из активного спринта в запланированный, Перестановка внутри активного спринта, Завершённый спринт | backend | `assertSprintMoveAllowed` | domain unit |
| sprint-planning: Ошибки переноса | Перенос в активный спринт, Перенос из активного спринта в бэклог, Перестановка внутри активного спринта | backend | `MoveIssueInBacklogUseCase.execute` с `FakeBacklogSprints` | use case unit |
| sprint-planning: Ошибки переноса | Перенос в активный спринт, Перенос из активного спринта в бэклог, Перенос из активного спринта в запланированный, Перестановка внутри активного спринта | backend | `PUT .../issues/:issueId/backlog-position`, затем `GET .../backlog` | backend integration |
| backlog: Бэклог из секций | Секция активного спринта первой, Задачи завершённого спринта | backend | `GetBacklogUseCase.execute` с `FakeBacklogSprints`; `ListOpenSprintsUseCase.execute` | use case unit |
| backlog: Бэклог из секций | Секция активного спринта первой, Цель и коммит активного спринта в секции, Данные спринта в секции | backend | `GET .../backlog` | backend integration |
| sprint-start: Причина недоступного старта | В проекте идёт спринт, Пустой спринт | frontend | `sprintStartBlocker` | frontend unit |
| sprint-start: Кнопка «Начать спринт» по праву, Причина недоступного старта | все сценарии | frontend | `PlannedSprintSections` с MSW и правами проекта | frontend component |
| sprint-start: Диалог «Начать спринт», Ошибки диалога «Начать спринт» | все сценарии | frontend | `StartSprintButton` с диалогом и MSW | frontend component |
| sprint-start: Предупреждение о velocity в диалоге старта | все сценарии | frontend | `StartSprintDialog` | frontend component |
| sprint-start: Секция активного спринта | все сценарии | frontend | `ActiveSprintSection` | frontend component |
| sprint-start: Задачи в секции активного спринта | Строки без ручки и меню, Alt+↑ в активном спринте | frontend | `SectionIssueList` с `crossSection={false}` | frontend component |
| sprint-start: Задачи в секции активного спринта; sprint-planning: Перетаскивание между секциями | Перетаскивание в активный спринт | frontend | `IssueDragProvider` с закрытой зоной и двумя списками | frontend component |
| sprint-start: Задачи в секции активного спринта; sprint-planning: Меню строки | Меню не предлагает активный спринт, Задача активного спринта без меню | frontend | `moveMenuTargets` | frontend unit |
| sprint-start: Диалог «Начать спринт»; backlog: Бэклог из секций | Успешный старт из диалога; Секция активного спринта первой | frontend | `ProjectBacklogPage` с MSW | frontend component |
| sprint-start: Причина недоступного старта, Диалог «Начать спринт», Ошибки диалога «Начать спринт», Секция активного спринта, Задачи в секции активного спринта | Пустой спринт, Содержимое диалога, Пустая цель в диалоге, Успешный старт из диалога, В проекте идёт спринт, Активный спринт над запланированными, Строки без ручки и меню | e2e | путь Анны на странице бэклога | e2e |
| sprint-start: Кнопка «Начать спринт» по праву, Задачи в секции активного спринта | Developer не видит кнопку старта, Alt+↑ в активном спринте | e2e | путь Бориса с ролью Member и скрам-ролью Developer | e2e |

Почему остальные сценарии не получают e2e, объяснено в D9.

## Risks / Trade-offs

- [Между группой контрактов и первой задачей бэкенда и фронтенда `sprintSchema` требует `goal` и `committedPoints`, а мапперы и тестовые хелперы их не пишут] → Первая задача групп бэкенда и фронтенда чинит построение тела спринта, и только потом добавляется новое поведение.
- [До `add-sprint-scope-history` скоуп активного спринта нельзя поправить переносом] → Так решил координатор (решение 1): незаписанное изменение скоупа испортило бы данные SPR-05. Удаление задачи и смена оценки остаются доступны и тоже не пишутся в историю до изменения 4, это известный пробел этого промежутка.
- [Строки активной секции нельзя переставить мышью] → Прямое следствие решения 1 («без перетаскивания»); `Alt+↑/↓` остаётся. Перетаскивание внутри активной секции можно вернуть в `add-sprint-scope-history`, когда закрытая зона станет не нужна.
- [Старт может поставить даты, которые уже прошли] → Решение 2 принято условно и ждёт ревью; проверку дат легко добавить в `startSprintRequestSchema` и `Sprint.start`.
- [Реестр `SprintIssuesGateway` без привязанного источника падает во время выполнения, а не при сборке] → Integration-тест маршрута старта проходит через настоящий `IssuesModule` и ловит отсутствие привязки.
- [Частичный индекс не описан в `schema.prisma`, и следующая миграция Prisma может предложить его удалить] → В миграции стоит комментарий, а integration-тест репозитория проверяет, что база отклоняет второй активный спринт проекта, записанный напрямую, поэтому пропажа индекса сразу видна.

## Migration Plan

Миграция `add_sprint_start` создаёт тип `SprintIssueOutcome`, таблицу `sprint_issues` с внешними ключами и частичный уникальный индекс `sprints_one_active_per_project`. Существующие спринты остаются запланированными, а активных спринтов до этой миграции быть не может, поэтому индекс создаётся без конфликтов. Контракты собираются первыми, затем бэкенд и фронтенд. Откат сводится к откату коммитов и удалению таблицы, типа и индекса.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Что можно делать с задачами активного спринта в этом изменении? | До `add-sprint-scope-history` перенос в активный спринт, из него и между ним и другой секцией отклоняется `409 SPRINT_NOT_PLANNED`; строки активной секции без перетаскивания и меню; перестановка внутри активной секции разрешена. Перестановка доступна клавишами `Alt+↑/↓`, потому что перетаскивания в секции нет. | Координатор (consistent, §10.7 SPR-05 и правило 18 §12 PRD) |
| 2 | Какие даты показывает диалог старта и что принимает сервер? | Диалог заполняет даты спринта, их можно изменить; сервер проверяет только конец ≥ начала, как при создании, и заменяет сохранённые даты. | Координатор (provisional, needs review) |
| 3 | Как ведёт себя кнопка «Начать спринт», если старт невозможен? | Кнопка видна пользователю с `manage_sprints` в каждой запланированной секции, но недоступна и показывает причину «В проекте уже идёт спринт» или «Добавьте задачи в спринт»; сервер всё равно отвечает `409`. | Координатор (consistent, §3.4 принцип 2 PRD) |
| 4 | Брать ли при старте блокировку бэклога? | Да, `lockBacklog` первой, как требует риск в архиве `add-sprint-planning`; перенос и старт одного проекта идут по очереди. | Координатор (вводная задачи) |
| 5 | Какая длина цели допустима? | От 1 до 500 символов после обрезки пробелов. | Собственное допущение |
| 6 | Как считается `committed_points`? | Сумма оценок неудалённых задач спринта, задача без оценки считается за 0; удалённые задачи не входят ни в коммит, ни в записи `SPRINT_ISSUE`, ни в проверку «спринт без задач». | Собственное допущение |
| 7 | Какие коды и в каком порядке дают отказы старта? | `404 SPRINT_NOT_FOUND`, затем `409 SPRINT_NOT_PLANNED`, `409 ACTIVE_SPRINT_EXISTS`, `409 SPRINT_HAS_NO_ISSUES`; некорректные цель и даты дают `400` раньше всех. | Собственное допущение |
| 8 | Каким маршрутом начинается спринт и что он отвечает? | `POST .../sprints/:sprintId/start` с телом `{ goal, startDate, endDate }` и ответом `200` с телом спринта. | Собственное допущение |
| 9 | Какой контекст владеет `SPRINT_ISSUE` и как старт получает задачи? | Контекст `sprints` владеет таблицей `sprint_issues`; блокировку бэклога и задачи спринта он получает от `issues` через реестр `SprintIssuesGateway`, как `MemberDepartureHandlers`. | Собственное допущение |
| 10 | Где клиент берёт цель и коммит спринта? | `sprintSchema` получает обязательные `goal` и `committedPoints` с `null` у запланированного спринта (BREAKING для построителей тела спринта). | Собственное допущение |
| 11 | Что показывает секция активного спринта? | Название, отметку «Активный», даты, число задач и сумму SP, цель под заголовком; без кнопки старта, velocity и предупреждения; сворачивается как запланированная. | Собственное допущение |
| 12 | Куда попадает пользователь после старта? | Остаётся на бэклоге и видит секцию активного спринта; доска появится в `add-sprint-board`. | Собственное допущение |
| 13 | Что показывает диалог при отказе сервера? | «В проекте уже идёт спринт» для `ACTIVE_SPRINT_EXISTS`, «Добавьте задачи в спринт» для `SPRINT_HAS_NO_ISSUES`, иначе «Не удалось начать спринт»; диалог остаётся открытым, а бэклог перезапрашивается после `409`. | Собственное допущение |
| 14 | Какая причина показывается, если верны обе? | «В проекте уже идёт спринт», потому что сервер проверяет её раньше. | Собственное допущение |
| 15 | Пишет ли старт событие во вкладку «История» задачи? | Нет; записи о спринте в истории задачи добавит `add-sprint-scope-history`. | Собственное допущение |
| 16 | Почему e2e не проверяет предупреждение о velocity в диалоге? | Завершённый спринт нельзя создать через API до `add-sprint-completion`; правило покрыто компонентными тестами и unit-тестами `isSprintOverloaded`. | Собственное допущение |
