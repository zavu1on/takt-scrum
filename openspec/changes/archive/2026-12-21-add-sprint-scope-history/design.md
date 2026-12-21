# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/sprint-scope-history/spec.md` и дельтах `sprint-planning`, `sprint-start` и `issue-history`. Здесь собрано только то, что определяет подход.

- Контекст `sprints` владеет таблицей `sprint_issues` (модель `SprintIssue`: `sprintId`, `issueId`, `organizationId`, `addedAt`, `removedAt?`, `committed`, `pointsAtAdd?`, `outcome?`, ключ `(sprint_id, issue_id)`). Пишет её только `PrismaSprintRepository.saveStart` по снапшоту `SprintCommitment`. Агрегат `Sprint` умеет `plan`, `start` и `restore`. `SprintsModule` экспортирует `ListOpenSprintsUseCase`, `GetSprintUseCase`, `GetProjectVelocityUseCase` и реестр `SprintIssuesGateway`.
- Контекст `issues` импортирует `SprintsModule` и читает спринты через порт `BacklogSprints` (`openSprints`, `findSprint` с `{ id, number, name, status }`, `velocity`). Обратный импорт дал бы цикл модулей.
- `MoveIssueInBacklogUseCase` берёт `lockBacklog` (строка `issue_counters` проекта), затем строку задачи `FOR UPDATE`, читает текущий и целевой спринт без блокировки и вызывает `assertSprintMoveAllowed`, которая отклоняет любой перенос в активный спринт и из него (решение 18 плана M3). Команда переноса не несёт автора.
- `DeleteIssueUseCase` берёт `lockBacklog`, затем строку задачи. `UpdateIssueUseCase` берёт «проект `FOR SHARE` → эпик `FOR SHARE` → задача `FOR UPDATE`» и `lockBacklog` не берёт. `Issue.apply` возвращает `IssueChange` только для полей с новым значением, в том числе `storyPoints`.
- `StartSprintUseCase` берёт `lockBacklog` → строку спринта `FOR UPDATE` и читает задачи спринта через `IssueRepository.listSprintIssues` без блокировки строк задач.
- История задачи хранится в `activity_events`. Новый тип события добавляется в `IssueEventTypes` с разбором `payload` в `issue-event.mapper.ts` и видом записи в `issue-history.mapper.ts`, без новой таблицы и нового порта (`apps/backend/CLAUDE.md`).
- Фронтенд: `widgets/active-sprint-section` ставит на весь контейнер закрытую зону `useClosedZoneRef` и рендерит `SectionIssueList` с `crossSection={false}`. `moveMenuTargets` не даёт пунктов задаче активного спринта и предлагает только запланированные спринты. `useRankIssueMutation` после переноса между секциями перезапрашивает карточку задачи, но не её историю (`issueHistoryKeys.list`). `useUpdateIssueMutation` после сохранения перезапрашивает бэклог.

## Goals / Non-Goals

**Goals:**

- Держать правила истории скоупа (новая запись после старта, удаление, возврат с переиспользованием записи) в домене `sprints`, чтобы их документировали unit-тесты без базы.
- Писать изменение скоупа в той же транзакции, что перенос, удаление или изменение оценки, и не терять изменение, совпавшее со стартом.
- Дать Пульсу (M4) и burndown (M5) одну хронологию изменений скоупа: журнал `sprint_scope_changes`.
- Вернуть строкам активной секции то же поведение, что у запланированной, удалив код закрытой зоны.

**Non-Goals:**

- Чтение журнала через API, отметки на burndown, компонент Пульса «Скоуп» и отчёт «добавлено после старта»: это M4 и M5.
- `outcome = done` и `carried_over` при завершении спринта: это `add-sprint-completion`.
- Страница спринта со списком изменений скоупа: это `add-sprint-overview`.
- Подтверждение или предупреждение при изменении скоупа активного спринта.

## Decisions

### D1. Контракт истории задачи

В `packages/contracts/src/issues/history.ts`:

```ts
/** The sprint as it was when the issue entered or left it. */
export const issueHistorySprintSchema = z.object({ id: z.uuid(), name: z.string() });

export const issueHistoryEntrySchema = z.discriminatedUnion('kind', [
  // ...existing kinds
  z.strictObject({ ...entryBase, kind: z.literal('sprintAdded'), sprint: issueHistorySprintSchema }),
  z.strictObject({ ...entryBase, kind: z.literal('sprintRemoved'), sprint: issueHistorySprintSchema }),
]);
```

- Поля не удаляются и не переименовываются. Новые виды ломают только исчерпывающий разбор видов: `HistoryEntryView` в `entities/issue-history` (typecheck фронтенда) и `toHistoryEntry` в `issues/presentation/issue-history.mapper.ts`. Обе правки входят в задачи этого изменения.
- Другие контракты не меняются. Текущий скоуп фронтенд считает из задач секции, а коммит уже есть в `sprintSchema.committedPoints`. Код `SPRINT_NOT_PLANNED` остаётся для переноса в завершённый спринт ради совместимости клиента, хотя имя теперь шире смысла.

### D2. Домен истории скоупа в `sprints`

- `domain/sprint-scope-item.ts`: класс `SprintScopeItem` (строка `SPRINT_ISSUE`) с `sprintId`, `issueId`, `organizationId`, `addedAt`, `removedAt`, `committed`, `pointsAtAdd`, `outcome`.
  - `SprintScopeItem.addAfterStart({ sprintId, issueId, organizationId, points, at })` создаёт запись с `committed = false`, `addedAt = at`, `pointsAtAdd = points`.
  - `remove(at)` ставит `removedAt = at` и `outcome = removed`; для уже убранной записи бросает `IssueNotInSprintScopeError`.
  - `readd()` очищает `removedAt` и `outcome` и не трогает `addedAt`, `pointsAtAdd` и `committed` (решение 2); для неубранной записи бросает `IssueAlreadyInSprintScopeError`.
  - `restore(state)` восстанавливает запись из базы.
- `domain/sprint-scope-change.ts`: `enum SprintScopeChangeKinds { Added = 'added', Removed = 'removed', EstimateChanged = 'estimate_changed' }`, абстрактный класс `SprintScopeChange` (`id`, `organizationId`, `sprintId`, `issueId`, `actorId`, `occurredAt`, `kind`, `pointsBefore`, `pointsAfter`) и производные `IssueAddedToSprint.of(base, points)` (`before = null`, `after = points`), `IssueRemovedFromSprint.of(base, points)` (`before = points`, `after = null`) и `IssueEstimateChangedInSprint.of(base, from, to)`. Вид отличает добавление задачи без оценки от изменения оценки, поэтому пустая оценка в `after` не двусмысленна.
- `Sprint.assertScopeOpen()` бросает `SprintNotActiveError`, если спринт не активен. Это защита от ошибки вызывающего кода: контекст `issues` вызывает запись только для активного спринта (D4), поэтому ошибка в маршрутах не переводится в отдельный код и даёт `500`.
- Ошибки `SprintNotActiveError`, `IssueNotInSprintScopeError` и `IssueAlreadyInSprintScopeError` лежат в `sprints.errors.ts`. `SprintCommitment` не меняется.

### D3. Хранение и use case'ы `sprints`

- В `schema.prisma` появляются `enum SprintScopeChangeKind { added removed estimate_changed }` (`@@map("sprint_scope_change_kind")`) и модель `SprintScopeChange` (`@@map("sprint_scope_changes")`): `id`, `organizationId`, `sprintId`, `issueId`, `actorId`, `kind`, `pointsBefore Int?`, `pointsAfter Int?`, `occurredAt` (`timestamptz`), связи на `Sprint` (`onDelete: Cascade`), на `Issue` через `(organizationId, issueId)` (`onDelete: Cascade`) и на `User` (`onDelete: NoAction`, как автор `activity_events`), индекс `@@index([sprintId, occurredAt, id])`. Миграция `add_sprint_scope_history` создаётся `db:migrate --create-only` без ручных правок.
- Журнал является отступлением от §8.3 PRD (решение 1, ждёт ревью). Альтернатива брать изменения оценки из `activity_events` отклонена координатором: Пульс и burndown склеивали бы данные двух контекстов по окнам членства. Альтернатива копить прирост оценки в `SPRINT_ISSUE` без времени не даёт отметок на burndown.
- Порт `application/ports/sprint-scope.repository.ts`: `SprintScopeRepository` с `find(sprintId, issueId): Promise<SprintScopeItem | null>`, `save(item)` (обновляет `removed_at` и `outcome` или вставляет новую запись) и `append(change)`. Адаптер `PrismaSprintScopeRepository`, для unit-тестов `testing/in-memory-sprint-scope.repository.ts` с массивами `items` и `changes`.
- Три use case'а по одному на действие, все без своей транзакции, потому что их вызывают внутри `unitOfWork.run` контекста `issues`, и все принимают время от вызывающего, чтобы запись истории задачи и журнала имела одно время:
  - `AddIssueToSprintScopeUseCase.execute({ organizationId, projectId, sprintId, issueId, points, actorUserId, at })`: `findInProject`, `assertScopeOpen`, затем `readd()` существующей записи или `SprintScopeItem.addAfterStart`, `save` и `append(IssueAddedToSprint)`.
  - `RemoveIssueFromSprintScopeUseCase.execute({ ..., points, actorUserId, at })`: `findInProject`, `assertScopeOpen`, запись обязана быть (иначе `IssueNotInSprintScopeError`), `remove(at)`, `save` и `append(IssueRemovedFromSprint)`.
  - `RecordSprintEstimateChangeUseCase.execute({ ..., from, to, actorUserId, at })`: `findInProject`, `assertScopeOpen`, `append(IssueEstimateChangedInSprint)`.
- `SprintsModule` экспортирует три use case'а. Таблицы `sprint_issues` и `sprint_scope_changes` по-прежнему пишет и читает только `sprints`.

### D4. Изменения скоупа из контекста `issues`

- `issues/application/ports/sprint-scope.ts`: абстрактный класс `SprintScope` с методами `issueAdded`, `issueRemoved` и `estimateChanged` (поля команд из D3). Адаптер `infrastructure/sprints-sprint-scope.ts` вызывает три use case'а `sprints`, как `SprintsBacklogSprints`. Для unit-тестов `testing/fake-sprint-scope.ts` хранит вызовы.
- `issues/domain/sprint-move.ts`: класс `SprintMove` заменяет функцию `assertSprintMoveAllowed` (правило `apps/backend/CLAUDE.md` о классах с методами). `SprintRef` получает `name`. `SprintMove.between(from, to)`:
  - `assertAllowed()` бросает `SprintNotPlannedError`, если целевой спринт завершён. Перенос из активного спринта и в него разрешён.
  - `leftActiveSprint(): SprintRef | null` возвращает текущий спринт, если он активен и отличается от целевого.
  - `enteredActiveSprint(): SprintRef | null` возвращает целевой спринт, если он активен и отличается от текущего.
  - Перестановка внутри одного спринта не даёт ни того, ни другого.
- События истории задачи: `IssueEventTypes.IssueSprintAdded = 'issue_sprint_added'` и `IssueSprintRemoved = 'issue_sprint_removed'`, классы `IssueAddedToSprintEvent` и `IssueRemovedFromSprintEvent` со снимком `SprintSnapshot { id, name }`, `payload` `{ sprint: { id, name } }`. `issue-event.mapper.ts` разбирает его строго, а `issue-history.mapper.ts` выдаёт `sprintAdded` и `sprintRemoved`.
- `MoveIssueInBacklogUseCase`: команда получает `actorUserId` (контроллер передаёт `user.id`). После чтения спринтов строится `SprintMove`, `assertAllowed()` вызывается там же, где была политика. После `updatePlacement` при `leftActiveSprint` вызывается `sprintScope.issueRemoved` с текущей оценкой задачи и пишется `IssueRemovedFromSprintEvent`, затем при `enteredActiveSprint` вызывается `sprintScope.issueAdded` и пишется `IssueAddedToSprintEvent`. Время берётся один раз из `clock.now()`. Ранний выход «задача уже на месте» возможен только внутри одного спринта и ничего не пишет.
- `DeleteIssueUseCase` получает `BacklogSprints` и `SprintScope`. Если у удаляемой задачи есть спринт и он активен, use case вызывает `sprintScope.issueRemoved` с её оценкой и автором удаления. События истории о спринте не пишутся, потому что история удалённой задачи не выдаётся.
- `UpdateIssueUseCase` получает `BacklogSprints` и `SprintScope`. Если `applied` содержит изменение `storyPoints`, у задачи (прочитанной после блокировки строки) есть спринт и он активен, use case вызывает `sprintScope.estimateChanged` с прежней и новой оценкой. Отклонённое изменение бросает ошибку раньше, поэтому записи нет.
- Альтернатива вызывать запись для любого спринта и решать в `sprints`, активен ли он, отклонена: контексту `issues` статус всё равно нужен для событий истории задачи, а одна проверка в `SprintMove` проще двух источников решения. `Sprint.assertScopeOpen` остаётся только защитой.

### D5. Порядок блокировок и одновременные действия

- Перенос и удаление берут `issue_counters` раньше строки задачи, как старт, поэтому перенос или удаление, совпавшие со стартом, видят спринт либо запланированным до старта (задача попадает в коммит или не попадает в него), либо активным после старта (запись истории скоупа). Два переноса одной задачи идут по очереди, и второй читает задачу с новым спринтом.
- Изменение оценки `lockBacklog` не берёт. Чтобы оно не потерялось при старте, `IssueRepository.listSprintIssues` читает задачи спринта `FOR UPDATE`. Старт берёт «`issue_counters` → спринт → строки задач спринта». Если изменение оценки заблокировало строку задачи первым, старт ждёт его фиксации и читает новую оценку в снапшот, а изменение видит спринт запланированным и в журнал не пишет. Если первым был старт, изменение ждёт строку задачи, после фиксации старта видит спринт активным и пишет запись журнала.
- Изменение оценки вставляет запись журнала со ссылкой на строку спринта только для уже зафиксированного активного спринта, поэтому оно не ждёт строку спринта, которую держит старт, и взаимной блокировки нет. Абзац о порядке блокировок в `apps/backend/CLAUDE.md` дополняется этим правилом и историей скоупа.
- Альтернатива брать `lockBacklog` в каждом изменении задачи отклонена: изменения задач проекта встали бы в одну очередь ради одного поля.

### D6. Фронтенд: перенос в активный спринт и история

- `features/rank-issue`: удаляются `registerClosedZone`, `useClosedZoneRef` и свойство `crossSection` у `SectionIssueList` вместе с их тестами, потому что поведение, которое они проверяли, отменено решением 3. Строки активной секции используют обычный `SectionIssueList`, а зона спринта (`useSprintZoneRef`) по-прежнему не принимает эпик.
- `entities/sprint`: `openSprintSections(backlog)` возвращает секции активного и запланированных спринтов в порядке ответа (активный первым). `moveMenuTargets` использует её вместо `plannedSprintSections`, не пропускает задачу активного спринта и предлагает «Переместить в бэклог» задаче любого спринта.
- `useRankIssueMutation` после переноса между секциями перезапрашивает ещё и `issueHistoryKeys.list` задачи, чтобы открытая вкладка «История» показала новую запись. Оптимистичное обновление бэклога не меняется, поэтому строка коммита пересчитывается сразу.
- `entities/issue-history`: `HistoryEntryView` показывает `sprintAdded` и `sprintRemoved` ключами `issue:history.sprintAdded` («Добавлена в «{{sprint}}»», EN “Added to “{{sprint}}””) и `issue:history.sprintRemoved` («Убрана из «{{sprint}}»», EN “Removed from “{{sprint}}””).

### D7. Фронтенд: строка коммита

- `entities/sprint/model/sprint-scope.ts`: `sprintScopeSummary(section)` возвращает `{ committed, current, delta }`, где `committed = sprint.committedPoints ?? 0`, `current` равен сумме оценок всех задач секции (`null` считается за 0) без учёта фильтра, а `delta = current − committed`.
- `widgets/active-sprint-section` показывает под заголовком рядом с целью строку `sprints:section.scope` («Коммит: {{committed}} SP · Сейчас: {{current}} SP») и при `delta ≠ 0` добавляет `sprints:section.scopeDelta` («({{delta}})») со знаком `+` или `−` (U+2212). Виджет больше не ставит закрытую зону и не передаёт `crossSection`.
- Строка считается из кэша бэклога, поэтому оптимистичный перенос и перезапрос бэклога после правки оценки в карточке обновляют её без отдельного запроса.
- Альтернатива отдавать текущий скоуп с сервера отклонена: число совпадает с суммой задач секции, которую клиент уже получает, а серверное поле пришлось бы держать в согласии с оптимистичными обновлениями.

### D8. E2E

- Новый `tests/sprint-scope-history.spec.ts`. Через API создаются проект, `TKT-1` (5), `TKT-2` (3) и `TKT-3` (3), «Спринт 1» с `TKT-1` и `TKT-2`, который начинается через API с целью, и запланированный «Спринт 2».
- Путь Анны (Lead): секция «Спринт 1» показывает «Коммит: 8 SP · Сейчас: 8 SP»; перетаскивание `TKT-3` из бэклога в «Спринт 1» даёт «Сейчас: 11 SP (+3)»; команда меню «Переместить в бэклог» у `TKT-1` даёт «Сейчас: 6 SP (−2)»; после перезагрузки значения те же; вкладка «История» `TKT-3` показывает «Добавлена в «Спринт 1»», а `TKT-1` показывает «Убрана из «Спринт 1»»; смена оценки `TKT-2` на 5 в карточке даёт «Коммит: 8 SP · Сейчас: 8 SP» без разницы.
- `tests/sprint-start.spec.ts` ожидал строку активного спринта без ручки и меню. Шаг меняется: строка имеет ручку и меню и открывает карточку кликом.
- Журнал и записи `sprint_issues` не видны в интерфейсе, поэтому их проверяют integration-тесты. Удаление задачи активного спринта, права Developer и Viewer, возврат задачи, завершённый спринт и одновременные действия тоже проверяют integration- и компонентные тесты, потому что e2e не добавил бы к ним новых слоёв стека.

## Test seams

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| issue-history: Запись о добавлении в активный спринт и удалении из него | Задача добавлена в активный спринт, Задача убрана из активного спринта в запланированный | contracts | `issueHistoryEntrySchema` (виды `sprintAdded`, `sprintRemoved`) | contracts unit |
| sprint-scope-history: Добавление задачи в активный спринт, Удаление задачи из активного спринта переносом, Удаление задачи активного спринта, Возврат задачи в активный спринт | Из бэклога в активный спринт, Задача без оценки добавляется в активный спринт, Задача коммита уходит в бэклог, Удаление задачи из активного спринта, Задача коммита возвращается | backend | `SprintScopeItem.addAfterStart`, `remove`, `readd` | domain unit |
| sprint-scope-history: Добавление задачи в активный спринт, Удаление задачи из активного спринта переносом, Изменение оценки задачи активного спринта | Из бэклога в активный спринт, Задача коммита уходит в бэклог, Оценка растёт, Оценка снимается | backend | `IssueAddedToSprint.of`, `IssueRemovedFromSprint.of`, `IssueEstimateChangedInSprint.of`, `Sprint.assertScopeOpen` | domain unit |
| sprint-planning: Ошибки переноса; sprint-scope-history: Перенос в завершённый спринт, Изменения без записи в истории скоупа | Завершённый спринт, Перенос в активный спринт, Перенос из активного спринта в бэклог, Перенос из активного спринта в запланированный, Перестановка внутри активного спринта, Завершённый спринт не принимает задачи, Перенос в запланированный спринт | backend | `SprintMove.between`, `assertAllowed`, `leftActiveSprint`, `enteredActiveSprint` | domain unit |
| sprint-scope-history: Добавление задачи в активный спринт, Удаление задачи из активного спринта переносом, Возврат задачи в активный спринт, Изменение оценки задачи активного спринта | Из бэклога в активный спринт, Задача коммита уходит в бэклог, Задача коммита возвращается, Оценка растёт | backend | `AddIssueToSprintScopeUseCase`, `RemoveIssueFromSprintScopeUseCase`, `RecordSprintEstimateChangeUseCase` на `InMemorySprintScopeRepository` | use case unit |
| sprint-scope-history: Добавление задачи в активный спринт, Удаление задачи из активного спринта переносом, Возврат задачи в активный спринт | Из бэклога в активный спринт, Задача коммита уходит в бэклог, Задача коммита возвращается | backend | `PrismaSprintScopeRepository.find`, `save`, `append` | backend integration |
| sprint-scope-history: Добавление задачи в активный спринт, Удаление задачи из активного спринта переносом, Изменения без записи в истории скоупа; issue-history: Запись о добавлении в активный спринт и удалении из него, Действия без записи в истории | Из бэклога в активный спринт, Из запланированного спринта в активный, Задача уходит в запланированный спринт, Перенос в запланированный спринт, Перестановка внутри активного спринта без записи; Задача добавлена в активный спринт, Задача убрана из активного спринта в запланированный | backend | `MoveIssueInBacklogUseCase.execute` с `FakeBacklogSprints`, `FakeSprintScope` и `InMemoryIssueActivityLog` | use case unit |
| sprint-scope-history: Удаление задачи активного спринта | Удаление задачи из активного спринта | backend | `DeleteIssueUseCase.execute` с `FakeSprintScope` | use case unit |
| sprint-scope-history: Изменение оценки задачи активного спринта, Изменения без записи в истории скоупа | Оценка растёт, Оценка снимается, Оценка не изменилась, Изменение оценки вместе с отклонённым полем, Оценка задачи бэклога, Оценка задачи запланированного спринта, Смена приоритета задачи активного спринта | backend | `UpdateIssueUseCase.execute` с `FakeSprintScope` | use case unit |
| sprint-scope-history: все требования, кроме строки коммита; sprint-planning: Перенос задачи между секциями, Ошибки переноса | все сценарии маршрутов | backend | `PUT .../issues/:issueId/backlog-position`, `DELETE .../issues/:issueRef`, `PATCH .../issues/:issueRef`, затем `GET .../backlog` и строки `sprint_issues` и `sprint_scope_changes` | backend integration |
| issue-history: Запись о добавлении в активный спринт и удалении из него, Действия без записи в истории | все сценарии | backend | `PUT .../backlog-position`, `POST .../sprints/:sprintId/start`, затем `GET .../issues/:issueRef/history` | backend integration |
| sprint-scope-history: Изменение скоупа при одновременных действиях; sprint-start: Один активный спринт при одновременных действиях | Изменение оценки во время старта, Два переноса одной задачи, Перенос во время старта | backend | параллельные `POST .../start`, `PATCH .../issues/:issueRef` и `PUT .../backlog-position` | backend integration |
| issue-history: Тексты записей о спринте | Записи о спринте в карточке | frontend | `HistoryEntryView` | frontend component |
| issue-history: Тексты записей о спринте | Перенос при открытой истории | frontend | `useRankIssueMutation` с MSW | frontend component |
| sprint-planning: Меню строки; sprint-start: Задачи в секции активного спринта | Пункты меню задачи активного спринта, Меню предлагает активный спринт первым, Пункты меню задачи спринта, Меню не предлагает активный спринт, Меню предлагает активный спринт | frontend | `moveMenuTargets`, `openSprintSections` | frontend unit |
| sprint-scope-history: Коммит и текущий скоуп в секции активного спринта | Скоуп совпадает с коммитом, Скоуп вырос, Скоуп уменьшился, Фильтр не меняет текущий скоуп | frontend | `sprintScopeSummary` | frontend unit |
| sprint-scope-history: Коммит и текущий скоуп в секции активного спринта; sprint-start: Задачи в секции активного спринта | Скоуп совпадает с коммитом, Скоуп вырос, Скоуп уменьшился, Фильтр не меняет текущий скоуп; Строки с ручкой и меню, Строки без ручки и меню, Alt+↑ в активном спринте | frontend | `ActiveSprintSection` | frontend component |
| sprint-planning: Перетаскивание между секциями; sprint-start: Задачи в секции активного спринта; sprint-scope-history: Коммит и текущий скоуп в секции активного спринта | Из бэклога в активный спринт мышью, Из активного спринта в запланированный мышью, Перетаскивание в активный спринт, Эпик над секцией активного спринта, Текущий скоуп меняется сразу после переноса, Текущий скоуп после смены оценки в карточке | frontend | `ProjectBacklogPage` с MSW | frontend component |
| sprint-scope-history: Коммит и текущий скоуп в секции активного спринта; sprint-planning: Перетаскивание между секциями, Меню строки; issue-history: Тексты записей о спринте | Скоуп совпадает с коммитом, Скоуп вырос, Текущий скоуп после смены оценки в карточке, Из бэклога в активный спринт мышью, Возврат в бэклог командой, Записи о спринте в карточке | e2e | путь Анны в `tests/sprint-scope-history.spec.ts` | e2e |
| sprint-start: Задачи в секции активного спринта | Строки с ручкой и меню | e2e | путь Анны в `tests/sprint-start.spec.ts` | e2e |

Почему остальные сценарии не получают e2e, объяснено в D8.

## Risks / Trade-offs

- [Журнал `sprint_scope_changes` расходится с моделью данных §8.3 PRD] → Решение 1 принято условно и ждёт ревью. Если ревью его отклонит, use case'ы D3 останутся, а `append` заменит запись в `activity_events`.
- [Задача активного спринта без записи `sprint_issues` (порча данных) роняет перенос или удаление ошибкой `IssueNotInSprintScopeError`] → Все задачи активного спринта получают запись при старте, а перенос в активный спринт до этого изменения был запрещён. Integration-тест проверяет запись у каждой задачи после старта и переносов, а громкая ошибка лучше тихой потери скоупа.
- [`listSprintIssues FOR UPDATE` удлиняет старт и заставляет его ждать правки задач спринта] → Старт редок, а ожидание длится одну транзакцию правки. Взаимной блокировки нет по D5, это проверяет тест одновременных старта и изменения оценки.
- [`add-sprint-completion` будет менять статус спринта и `outcome` записей] → Он обязан брать тот же порядок «`issue_counters` → спринт → строки задач», иначе изменение оценки может записаться в журнал завершённого спринта. Правило записано в `apps/backend/CLAUDE.md` (D5).
- [Код `SPRINT_NOT_PLANNED` теперь означает «спринт завершён»] → Клиент уже обрабатывает код, а новое имя сломало бы совместимость без пользы; смысл описан в спеке `sprint-planning`.
- [Удаление закрытой зоны и `crossSection` удаляет тесты `add-sprint-start`] → Поведение, которое они проверяли, отменено решением 3; новые компонентные тесты проверяют обратное поведение тех же строк.

## Migration Plan

Миграция `add_sprint_scope_history` создаёт тип `sprint_scope_change_kind` и пустую таблицу `sprint_scope_changes` с внешними ключами и индексом. Существующие записи `sprint_issues` не меняются, а активные спринты, начатые до миграции, уже имеют запись у каждой задачи. Контракты собираются первыми, затем бэкенд и фронтенд. Откат сводится к откату коммитов и удалению таблицы и типа; изменения скоупа, сделанные после применения, при откате снова станут запрещены.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Где хранить изменение оценки задачи активного спринта, если в `SPRINT_ISSUE` есть только `points_at_add`? | Журнал `sprint_scope_changes` в контексте `sprints` (спринт, задача, вид `added`/`removed`/`estimate_changed`, оценка до и после, время, автор); `SPRINT_ISSUE` остаётся состоянием членства. | Координатор (provisional, needs review: отступление от модели §8.3 PRD) |
| 2 | Что происходит при возврате убранной задачи в тот же активный спринт? | Запись `SPRINT_ISSUE` переиспользуется: `removed_at` и `outcome` очищаются, `added_at`, `points_at_add` и `committed` сохраняются; оба события остаются в журнале. | Координатор (from-source, §8.3 PRD: составной ключ) |
| 3 | Какие переносы с активным спринтом разрешены? | Все: бэклог ↔ активный и запланированный ↔ активный, перетаскиванием и меню строки; закрытая зона `add-sprint-start` удаляется. | Координатор (consistent, BKL-03 и SPR-05) |
| 4 | Кто может менять скоуп активного спринта переносом? | То же право `rank_backlog`, что у любого переноса (Lead и Member, включая Developer). | Координатор (consistent) |
| 5 | Как секция активного спринта показывает коммит и текущий скоуп? | Заголовок оставляет «N задач · M SP», рядом с целью идёт «Коммит: 8 SP · Сейчас: 11 SP (+3)»; знак и разница видны только при расхождении. | Координатор (consistent, §3.4 принцип 2 PRD) |
| 6 | Какие записи о спринте показывает вкладка «История»? | Только изменения скоупа активного спринта: «Добавлена в «Спринт 1»» и «Убрана из «Спринт 1»» с автором; старт и переносы в запланированный спринт записей не дают, удаление не показывается. | Координатор (consistent, решение 16 плана M3) |
| 7 | Какую оценку хранит запись журнала об удалении? | Текущую оценку задачи на момент удаления, а не `points_at_add`, потому что формула Скоупа §11.2 считает удалённые SP. | Собственное допущение |
| 8 | Ставит ли удаление из активного спринта `outcome`? | Да, `outcome = removed` вместе с `removed_at`; возврат очищает оба. | Собственное допущение |
| 9 | Как не потерять изменение оценки, совпавшее со стартом? | Старт читает задачи спринта `FOR UPDATE`; изменение оценки либо попадает в снапшот, либо пишется в журнал после старта. `lockBacklog` в изменение задачи не добавляется. | Собственное допущение |
| 10 | Кто решает, что изменение скоупа нужно записать? | Контекст `issues` через `SprintMove` и статус спринта из `BacklogSprints`; `Sprint.assertScopeOpen` в `sprints` только защищает от ошибки вызова. | Собственное допущение |
| 11 | Отдаёт ли сервер текущий скоуп? | Нет, фронтенд считает его из задач секции активного спринта без учёта фильтра; коммит берётся из `committedPoints`. | Собственное допущение |
| 12 | Какой код получает перенос в завершённый спринт? | Прежний `409 SPRINT_NOT_PLANNED` ради совместимости клиента. | Собственное допущение |
| 13 | Пишет ли удаление задачи событие истории о спринте? | Нет, только запись журнала скоупа, потому что история удалённой задачи отвечает `404`. | Собственное допущение |
| 14 | В каком порядке меню строки предлагает спринты? | Активный спринт первым, затем запланированные в порядке секций; задача любого спринта получает «Переместить в бэклог». | Собственное допущение |
| 15 | Почему e2e не проверяет журнал, удаление, права и одновременные действия? | Журнал не виден в интерфейсе, а остальное покрывают integration- и компонентные тесты без новых слоёв стека (D8). | Собственное допущение |
