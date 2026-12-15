# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/issue-blocking/spec.md`, `specs/issue-deletion/spec.md` и `specs/issue-history/spec.md`. Здесь собрано только то, что определяет подход.

- Контекст `issues` (`apps/backend/src/modules/issues/`) содержит агрегат `Issue` с методами `apply(changes, { hasChildren })` и `moveTo(rank)`. `apply` возвращает `IssueChange[]`, а `UpdateIssueUseCase` превращает их в `IssueUpdatedEvent` и пишет через порт `IssueActivityLog` в той же транзакции (`UnitOfWork.run`). `IssueEvent` является абстрактным классом с дискриминатором `IssueEventTypes` (`issue_created`, `issue_updated`), а маппер `issue-event.mapper.ts` строго разбирает `payload` строк `activity_events`.
- `UpdateIssueUseCase` блокирует строку проекта раньше строки задачи (`findByRefForUpdate` берёт `FOR UPDATE`), эпик берётся `findEpicForShare` под `FOR SHARE`. `IssueRepository.releaseAssignees` снимает исполнителей одним `UPDATE ... RETURNING`, и use case пишет по событию на задачу.
- Таблица `issues` не имеет колонок блокировки и удаления. Номер задачи выдаёт `IssueCounter` (`issue_counters`), и он никогда не уменьшается. Ранг уникален в проекте (`@@unique([projectId, backlogRank])`), а `lastBacklogRank` и `nextBacklogRank` читают ранги всех строк проекта.
- Чтения, которые находят задачу: `findInProject` (перестановка и якорь), `findByRefForUpdate` (изменение), `findEpicForShare`, `findEpicSummaries`, `findIdByRef` (комментарии и история), `hasChildren`, `releaseAssignees`, `PrismaBacklogQuery` и `PrismaIssueDetailQuery`.
- Фронтенд: строка бэклога `entities/issue/ui/backlog-issue-row.tsx`, панель `widgets/issue-panel/ui/issue-panel.tsx` (шапка с ключом и кнопкой «Закрыть») и `issue-card-body.tsx`, правка полей в `features/edit-issue` (оптимистичный `PATCH` и инвалидация бэклога и истории), выбор эпика `features/edit-issue/ui/epic-picker.tsx` строит список из кэша бэклога. В `shared/ui` есть `alert-dialog`, `dropdown-menu`, `popover`, `textarea`, `command` и `sonner`, компонента подсказки нет.
- E2E: фикстуры `createProject`, `addProjectMember` и `createIssue` и спеки `tests/issue-panel.spec.ts` и `tests/issue-history.spec.ts` уже открывают карточку.

## Goals / Non-Goals

**Goals:**

- Блокировка и удаление как отдельные действия с отдельными маршрутами и событиями истории, без изменения `PATCH` задачи.
- Одна точка правды о «задача удалена»: адаптеры не отдают удалённые задачи ни одному use case'у, кроме тех, что работают с рангами.
- Последствия удаления (отвязка дочерних задач и снятие ссылок блокировки) в той же транзакции, что и удаление, с записями в истории.

**Non-Goals:**

- Восстановление удалённой задачи и окончательное удаление строк (решение N5).
- Связи задач ISS-08 и блокирующая задача из другого проекта (решение N1).
- Выделение на доске, Пульс и `SPRINT_ISSUE.removed_at`: доски и спринтов в M2 нет.
- Лента активности проекта (ACT-01), которая могла бы показать запись об удалении.

## Decisions

### D1. Слои и границы контекстов

Бэкенд, bounded context `issues`:

- **domain:** value object `BlockReason` (обрезка и длина 1–500), value object `IssueBlocker` (`reason`, `blockingIssueId | null`, `equals`), поля `blocker` и `deletedAt` в `IssueState`, методы `Issue.block`, `Issue.unblock` и `Issue.delete` (D2). События `IssueBlockedEvent`, `IssueUnblockedEvent` и `IssueDeletedEvent` (D4). Ошибки `InvalidBlockReasonError` и `BlockingIssueNotFoundError`.
- **application:** use case'ы `BlockIssueUseCase`, `UnblockIssueUseCase` и `DeleteIssueUseCase`. `IssueRepository` получает `findBlockingIssueForShare(projectId, issueId)`, `detachChildren(epicId)` и `clearBlockingLinks(issueId)` (D5). `IssueSummary` и `IssueCard` read model'ей получают блокировку.
- **infrastructure:** миграция (D3), маппер колонок блокировки и удаления в `issue.mapper.ts`, фильтр `deleted_at IS NULL` в адаптерах (D6), новые виды `payload` в `issue-event.mapper.ts`, fake-адаптеры в `testing/` дополняются теми же правилами.
- **presentation:** маршруты в `IssuesController` (D7), коды ошибок в `issues-error.mapping.ts`, маппер блокировки в `issue.mapper.ts` и вариантов истории в `issue-history.mapper.ts`.

Другие контексты не меняются.

Фронтенд, слои FSD:

- **entities/issue:** модель блокировки и отметка «Заблокировано» в `BacklogIssueRow`.
- **entities/issue-history:** тексты записей `blocked` и `unblocked` в `describeHistoryChange` и `HistoryEntryView`.
- **features/block-issue** (новый слайс): мутации `useBlockIssueMutation` и `useUnblockIssueMutation`, форма `BlockIssueForm` и кнопки на плашке.
- **features/delete-issue** (новый слайс): мутация `useDeleteIssueMutation`, пункт меню и диалог `DeleteIssueDialog`.
- **widgets/issue-panel:** плашка `IssueBlockerBanner` под названием, меню «Ещё действия» в шапке, кнопка «Заблокировать».
- **shared/i18n:** ключи `issue.blocker.*`, `issue.delete.*` и `issue.history.blocked*` в RU и EN.

### D2. Блокировка и удаление в агрегате

- `Issue.block(blocker: IssueBlocker)` возвращает `true`, если блокировка изменилась, и `false`, если задача уже заблокирована с той же причиной и той же блокирующей задачей. Метод бросает `BlockingIssueNotFoundError`, когда `blockingIssueId` равен `id` самой задачи. Существование блокирующей задачи проверяет use case (D5), потому что агрегат не видит другие задачи.
- `Issue.unblock()` возвращает `false` у незаблокированной задачи и не меняет её, иначе обнуляет блокировку и возвращает `true`.
- `Issue.delete(at: Date)` ставит `deletedAt`. Повторного вызова не бывает, потому что адаптеры не отдают удалённые задачи (D6).
- Блокировка не входит в `IssueChanges` и `IssueFields`: она меняется своими маршрутами, а запись истории имеет свой вид (D4). Так `PATCH` задачи и его тесты не меняются, а `blocker` в теле `PATCH` по-прежнему даёт `400` как неизвестное поле.
- Флаг `is_blocked` из PRD хранится, но в домене выводится из `blocker !== null`, чтобы флаг без причины был невозможен.

### D3. Хранение

- Миграция добавляет в `issues` колонки `is_blocked boolean NOT NULL DEFAULT false`, `blocked_reason text NULL`, `blocked_by_issue_id uuid NULL` и `deleted_at timestamptz NULL`. Колонки `is_blocked` и `blocked_reason` повторяют сущность ISSUE из §8 PRD, а `blocked_by_issue_id` добавлена для ссылки ISS-07 (решение N1).
- Внешний ключ `(organization_id, blocked_by_issue_id)` ссылается на `issues (organization_id, id)` с `ON DELETE NO ACTION`, как эпик. Индекс `(blocked_by_issue_id)` нужен для снятия ссылок при удалении.
- Ограничение `CHECK` пишется в SQL миграции вручную, потому что Prisma его не описывает: `(is_blocked AND blocked_reason IS NOT NULL) OR (NOT is_blocked AND blocked_reason IS NULL AND blocked_by_issue_id IS NULL)`.
- Удалённая строка остаётся в таблице со своим рангом, номером, комментариями и событиями. Её ранг продолжает участвовать в `lastBacklogRank` и `nextBacklogRank`, иначе новая задача или перестановка могли бы получить ранг удалённой строки и нарушить уникальный индекс. Порядок видимых задач от этого не меняется.
- Номер не переиспользуется без изменений кода: `issue_counters` только растёт. Тест закрепляет это для удалённой последней задачи.

### D4. События истории

- `IssueEventTypes` получает `IssueBlocked = 'issue_blocked'`, `IssueUnblocked = 'issue_unblocked'` и `IssueDeleted = 'issue_deleted'`. Таблица `activity_events` и порт `IssueActivityLog` не меняются.
- `payload` события `issue_blocked` имеет вид `{ reason, blockingIssue: { id, key, title } | null }`, где блокирующая задача хранится снимком на момент записи, как эпик. `payload` событий `issue_unblocked` и `issue_deleted` пустой.
- Отвязка дочерних задач пишет существующее `IssueUpdatedEvent` с `IssueEventEpicChange` со снимка удалённого эпика на `null`. Снятие ссылки блокировки пишет `IssueBlockedEvent` с прежней причиной и `blockingIssue: null` (решение N3).
- Все события одного удаления имеют общее `occurredAt` и автора удаления. Порядок записи: сначала события дочерних и заблокированных задач в порядке их `id`, затем `issue_deleted` самой задачи.
- `GetIssueHistoryUseCase` не меняется: удалённая задача не находится через `findIdByRef` и даёт `404` раньше чтения событий. Маппер ответа истории не получает варианта `deleted` (решение N5).

### D5. Use case'ы

- `BlockIssueUseCase { organizationId, projectId, projectKey, ref, actorUserId, reason, blockingIssueId }`: проверяет причину через `BlockReason` до транзакции, затем в `UnitOfWork.run` в порядке `UpdateIssueUseCase` блокирует задачу `findByRefForUpdate` (`404 ISSUE_NOT_FOUND`), находит блокирующую задачу `findBlockingIssueForShare` под `FOR SHARE` среди неудалённых задач проекта (`400 BLOCKING_ISSUE_NOT_FOUND`), вызывает `issue.block`, сохраняет и при изменении пишет `IssueBlockedEvent` со снимком `{ id, key, title }`. `FOR SHARE` на блокирующей задаче не даёт её удалению закончиться, пока ссылка ставится.
- `UnblockIssueUseCase` блокирует задачу так же, вызывает `issue.unblock` и при изменении пишет `IssueUnblockedEvent`.
- `DeleteIssueUseCase { organizationId, projectId, projectKey, ref, actorUserId }`: в `UnitOfWork.run` в том же порядке блокировок находит задачу `findByRefForUpdate`, вызывает `issue.delete(clock.now())` и сохраняет. Для эпика вызывает `issues.detachChildren(epicId)`, который одним `UPDATE ... RETURNING` под `FOR UPDATE` снимает `parent_id` у неудалённых дочерних задач и возвращает их `id`. Затем вызывает `issues.clearBlockingLinks(issueId)`, который так же обнуляет `blocked_by_issue_id` и возвращает `{ issueId, reason }`. Затем пишет события по D4.
- Маршрут ответа после блокировки и снятия читает карточку через `GetIssueUseCase` после коммита, как `PATCH`.

### D6. Удалённые задачи в чтениях

- `findInProject`, `findByRefForUpdate`, `findEpicForShare`, `findIdByRef`, `findBlockingIssueForShare`, `hasChildren`, `releaseAssignees`, `PrismaBacklogQuery` и `PrismaIssueDetailQuery` добавляют условие `deleted_at IS NULL`. Поэтому изменение, перестановка, якорь, эпик, комментарии, история и блокировка удалённой задачи дают ошибки «не найдено» без новых веток в use case'ах.
- `findEpicSummaries`, `lastBacklogRank` и `nextBacklogRank` удалённые строки не фильтруют: первому нужен снимок удаляемого эпика, остальным нужна уникальность рангов (D3).
- Снятие исполнителя при потере права пропускает удалённые задачи, поэтому их история не растёт после удаления.
- Fake-адаптеры в `testing/` повторяют те же правила, и их тесты проверяются use case unit тестами.

### D7. Маршруты и контракты

- `PUT /api/organizations/:orgId/projects/:projectKey/issues/:issueRef/blocker` с телом `blockIssueRequestSchema { reason: string(trim, 1..500), blockingIssueId: uuid | null }` и правом `edit_issues` отвечает `200` и `issueDetailSchema`. `PUT` выбран, потому что запрос целиком заменяет блокировку и идемпотентен.
- `DELETE .../issues/:issueRef/blocker` с правом `edit_issues` отвечает `200` и `issueDetailSchema`.
- `DELETE .../issues/:issueRef` с правом `edit_issues` отвечает `204` без тела.
- Контракты (`packages/contracts/src/issues/issues.ts`): `BLOCK_REASON_MAX = 500`, `blockReasonSchema`, `issueBlockingIssueSchema` (`{ id, key, title }`, та же форма, что `issueEpicSchema`), `issueBlockerSchema = { reason, blockingIssue: issueBlockingIssueSchema | null }`, `blockIssueRequestSchema` и код `BLOCKING_ISSUE_NOT_FOUND` в `ISSUE_ERROR_CODES`. `issueSummarySchema` получает обязательное поле `blocker: issueBlockerSchema.nullable()`, и `issueDetailSchema` наследует его.
- Контракты истории (`history.ts`): `issueHistoryEntrySchema` получает варианты `{ kind: 'blocked', blocker: issueBlockerSchema }` и `{ kind: 'unblocked' }`.
- Существующие схемы не переименовываются и не теряют полей. Обязательное поле `blocker` в ответах ломает компиляцию до задач своих групп в следующих местах: `apps/backend/src/modules/issues/presentation/issue.mapper.ts` (`toIssueSummary`, `toBacklogResponse`, `toIssueDetail`) и read model'и бэклога и карточки чинит задача 2.3, а фабрики ответов MSW и тестовые данные задач в `apps/frontend/src` (`test/`, тесты `entities/issue`, `widgets/backlog-section`, `widgets/issue-panel`, `features/edit-issue`) чинит задача 5.1. Это допустимо, потому что группы выполняются по порядку, а исполнитель контрактов только перечисляет сломанные места.

### D8. Блокировка на фронтенде

- `BacklogIssueRow` у задачи с `blocker` показывает после названия красный значок (`danger`, `#E5484D` по §15.2 PRD) с текстом «Заблокировано». Причина передаётся в атрибут `title` и в `aria-label` «Заблокировано: <причина>», потому что компонента подсказки в `shared/ui` нет.
- `IssueBlockerBanner` стоит под названием в карточке: фон `danger-soft`, заголовок «Заблокировано», причина текстом с переносами и ссылка «Блокирующая задача: KEY-N Название» на `/o/:orgSlug/p/:KEY/issues/KEY-N`. У пользователя с `edit_issues` на плашке есть кнопки «Изменить» и «Снять блокировку».
- Кнопка «Заблокировать» стоит в шапке карточки рядом с меню «Ещё действия» только у незаблокированной задачи и только при `edit_issues`. Она открывает `Popover` с формой `BlockIssueForm`: `Textarea` «Причина» со счётчиком до 500 символов и выбор «Блокирующая задача» на `Command` из задач кэша бэклога, кроме текущей, с пунктом «Без блокирующей задачи». «Сохранить» недоступна, пока причина после обрезки пустая. `Ctrl+Enter` сохраняет, `Esc` закрывает форму, не закрывая панель.
- Мутации не оптимистичные: форма ждёт ответа, показывает состояние отправки и при ошибке остаётся открытой с текстом по коду (`BLOCKING_ISSUE_NOT_FOUND` даёт «Блокирующая задача не найдена. Выберите другую», остальное «Не удалось сохранить. Попробуйте ещё раз»). Это проще отката и честнее для действия с текстом. После успеха мутация кладёт ответ в кэш карточки и инвалидирует бэклог и историю задачи.
- «Снять блокировку» отправляет `DELETE .../blocker` сразу, кнопка показывает состояние отправки, ошибка показывается тостом.

### D9. Удаление на фронтенде

- Шапка карточки получает кнопку «Ещё действия» (`DropdownMenu`) только при `edit_issues`. Пункт «Удалить задачу» открывает `AlertDialog` «Удалить задачу KEY-N?» с названием задачи и текстом «Задача пропадёт из бэклога. Восстановить её нельзя». Для эпика добавлен текст «Дочерние задачи останутся в бэклоге без эпика». Число дочерних задач не показывается, потому что карточка его не знает.
- «Удалить» (destructive) отправляет `DELETE` и ждёт ответа. После `204` мутация удаляет карточку из кэша, инвалидирует бэклог, закрывает панель переходом на `/o/:orgSlug/p/:KEY/backlog`, ставит фокус на список бэклога и показывает тост «Задача KEY-N удалена».
- Ответ `404` значит, что задачу уже удалили: мутация инвалидирует карточку и бэклог, диалог закрывается, а панель показывает существующее состояние «Задача не найдена». Остальные ошибки оставляют диалог открытым с текстом «Не удалось удалить задачу. Попробуйте ещё раз».
- Другой клиент, у которого открыта удалённая задача, увидит «Задача не найдена» при следующей загрузке карточки: это существующее поведение `issue-panel`.

### D10. Тексты истории

- `describeHistoryChange` получает варианты `blocked` и `unblocked`. Запись `blocked` показывает «Заблокировано: <причина>» и при блокирующей задаче вторую строку «Блокирующая задача: KEY-N Название». Запись `unblocked` показывает «Блокировка снята». Тексты безличные, как остальные записи.

### D11. Документы

`apps/backend/CLAUDE.md` дополняется правилом: чтения задач фильтруют `deleted_at IS NULL`, кроме запросов рангов и снимков эпика, а последствия удаления пишутся в той же транзакции. Описания событий там же получают типы `issue_blocked`, `issue_unblocked` и `issue_deleted`.

## Risks / Trade-offs

- [Новое чтение задачи забудет фильтр `deleted_at`] → Правило записано в `apps/backend/CLAUDE.md`, а integration-тест удалённой задачи проходит по всем маршрутам задачи. Глобальное расширение Prisma для soft delete не выбрано, потому что запросы рангов должны видеть удалённые строки, а сырые SQL-запросы расширение не покрывает.
- [Удалённые строки занимают ранги и место в таблице] → Ранги LexoRank не кончаются от лишних строк, а объём M2 мал. Окончательное удаление можно добавить позже фоновой задачей.
- [Запись об удалении нельзя увидеть в продукте] → Решение N5 координатора. Запись нужна будущей ленте активности ACT-01 и проверяется integration-тестом.
- [Обязательное поле `blocker` в ответах ломает typecheck приложений между группами] → Порядок групп и список мест в D7 делают поломку ожидаемой и короткой.
- [Удаление большого эпика пишет много событий] → События пишутся одним `createMany`, а в M2 у эпика десятки задач.
- [Гонка блокировки со ссылкой и удаления блокирующей задачи] → `FOR SHARE` на блокирующей задаче и `FOR UPDATE` при удалении упорядочивают их: либо ссылка ставится до удаления и снимается удалением, либо блокировка видит удалённую задачу и получает `400`.

## Migration Plan

1. Миграция Prisma добавляет четыре колонки, внешний ключ, индекс и `CHECK`. Существующие задачи получают `is_blocked = false` и `deleted_at = NULL`, поэтому поведение не меняется.
2. Dev-база получает миграцию командой `pnpm --filter @takt/backend db:deploy` перед e2e.
3. Откат: миграция вниз удаляет колонки, удалённые к этому моменту задачи снова становятся видны. Продукт не выпущен, поэтому это допустимо.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| issue-blocking: Блокировка задачи, Причина блокировки, Блокировка в задаче и в бэклоге | форма запроса и ответа | contracts | `blockIssueRequestSchema.safeParse`, `issueSummarySchema.safeParse`, `issueDetailSchema.safeParse` | контракты |
| issue-history: Запись о блокировке, Запись о снятии блокировки | форма записей `blocked` и `unblocked` | contracts | `issueHistoryEntrySchema.safeParse` | контракты |
| issue-blocking: Блокировка задачи, Причина блокировки, Блокирующая задача, Снятие блокировки | Блокировка с причиной, Изменение блокировки, Пробелы по краям, Пустая причина, Слишком длинная причина, Задача блокирует сама себя, Снятие флага, Задача не заблокирована | backend | `BlockReason.of`, `Issue.block`, `Issue.unblock` | domain unit |
| issue-history: Запись о блокировке, Запись о снятии блокировки, Запись об удалении задачи | все сценарии записи | backend | `IssueBlockedEvent`, `IssueUnblockedEvent`, `IssueDeletedEvent`; `PrismaIssueActivityLog.append` и `PrismaIssueHistoryQuery.listByIssue` на PostgreSQL | domain unit, backend integration |
| issue-blocking: Блокировка задачи, Блокирующая задача, Снятие блокировки, Право блокировать задачи | все сценарии | backend | `BlockIssueUseCase`, `UnblockIssueUseCase` с fake-адаптерами; `PUT` и `DELETE .../issues/:issueRef/blocker` | use case unit, backend integration |
| issue-blocking: Блокировка в задаче и в бэклоге | Блокировка в бэклоге, Блокирующая задача выполнена | backend | `GET .../backlog`, `GET .../issues/:issueRef` | backend integration |
| issue-deletion: Удаление задачи, Право удалять задачи | все сценарии | backend | `Issue.delete`; `DeleteIssueUseCase` с fake-адаптерами; `DELETE .../issues/:issueRef` | domain unit, use case unit, backend integration |
| issue-deletion: Удалённая задача недоступна для действий, Номер удалённой задачи не переиспользуется | все сценарии | backend | `PATCH`, `PUT .../backlog-position`, `GET .../history`, маршруты комментариев и `POST .../issues` после удаления | backend integration |
| issue-deletion: Удаление эпика; issue-blocking: Удаление блокирующей задачи; issue-history: Записи о последствиях удаления | все сценарии | backend | `DeleteIssueUseCase` с fake-адаптерами; `DELETE .../issues/:issueRef` и строки `issues` и `activity_events` | use case unit, backend integration |
| issue-blocking: Изоляция блокировки; issue-deletion: Изоляция удаления | все сценарии | backend | новые маршруты в `tenant-isolation.int-spec.ts` | backend integration |
| issue-blocking: Отметка в строке бэклога | Заблокированная задача в бэклоге | frontend | `BacklogIssueRow` | frontend component |
| issue-blocking: Плашка блокировки в карточке, Изменение и снятие блокировки из карточки | Плашка со ссылкой, Переход к блокирующей задаче, Снятие блокировки, Viewer без кнопок | frontend | `IssuePanel` с MSW | frontend component |
| issue-blocking: Блокировка из карточки, Изменение и снятие блокировки из карточки | Блокировка с выбором задачи, Пустая причина, Текущая задача не предлагается, Ошибка сохранения, Изменение причины | frontend | `BlockIssueForm`, `IssuePanel` с MSW | frontend component |
| issue-history: Тексты записей блокировки | Записи блокировки в карточке, Блокировка при открытой истории | frontend | `HistoryEntryView`, `IssuePanel` с открытой вкладкой «История» | frontend component |
| issue-deletion: Удаление из карточки, Подтверждение удаления эпика, Ошибка удаления | все сценарии | frontend | `IssuePanel` с `DeleteIssueDialog` и MSW | frontend component |
| issue-blocking: Блокировка из карточки, Плашка блокировки в карточке, Отметка в строке бэклога, Изменение и снятие блокировки из карточки; issue-history: Тексты записей блокировки | Блокировка с выбором задачи, Плашка со ссылкой, Заблокированная задача в бэклоге, Снятие блокировки, Записи блокировки в карточке | e2e | Анна блокирует задачу из карточки со ссылкой, видит плашку, отметку в бэклоге и запись истории после перезагрузки, неявный Viewer видит плашку без кнопок, Вера снимает блокировку | e2e |
| issue-deletion: Удаление из карточки, Удаление задачи, Удаление эпика, Номер удалённой задачи не переиспользуется; issue-blocking: Удаление блокирующей задачи | Подтверждение удаления, Удалённая задача по ссылке, Дочерние задачи остаются, Удалена последняя задача, Блокирующая задача удалена | e2e | Анна удаляет эпик из карточки, дочерняя задача остаётся без эпика, заблокированная задача теряет ссылку, ссылка на удалённую задачу показывает «Задача не найдена», новая задача получает следующий номер | e2e |
| issue-blocking: Изоляция блокировки; issue-deletion: Изоляция удаления | все сценарии | e2e | новые маршруты в `tests/tenant-isolation.spec.ts` | e2e |

Сценарии «Ошибка сохранения», «Ошибка сервера», «Задачу уже удалили», «Отмена удаления» и «Подтверждение удаления эпика» в e2e не проверяются: они требуют подмены ответов сервера или гонки двух клиентов и полностью покрыты компонентными тестами с MSW. Сценарий «Блокирующая задача выполнена» покрыт integration-тестом, потому что он проверяет отсутствие побочного эффекта на сервере. Права Viewer на новых маршрутах проверяются integration-тестами, а в e2e проверяется только отсутствие кнопок у Viewer.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| N1 | Какую задачу можно выбрать блокирующей? | Любую неудалённую задачу того же проекта, кроме самой задачи. Выбор ищет по бэклогу проекта, как выбор эпика, остальные значения дают `400 BLOCKING_ISSUE_NOT_FOUND`. Ссылка хранится в новой колонке `blocked_by_issue_id`. Решение предварительное (needs-review): ISS-07 не ограничивает ссылку одним проектом, а ссылка между проектами требует глобального поиска (изменение 10). | Координатор |
| N2 | Какой формат и лимит у причины блокировки? | Причина обязательна, простой текст от 1 до 500 символов после обрезки, иначе `400`. Показывается в карточке и в подсказке строки бэклога (consistent: ISS-07 «с причиной», PRD §8 `blocked_reason` простое поле). | Координатор |
| N3 | Что происходит с заблокированной задачей, когда блокирующую удаляют или переводят в Done? | Удаление блокирующей задачи снимает только ссылку в той же транзакции, флаг и причина остаются, каждая затронутая задача получает запись истории с автором удаления. Перевод в Done ничего не меняет. Решение предварительное (needs-review): PRD не задаёт жизненный цикл ссылки. | Координатор |
| N4 | Кто может удалить задачу? | Все с правом `edit_issues` (явный Lead, Member, неявный Lead): любую задачу проекта. Viewer получает `403` и не видит действия удаления. Решение предварительное (needs-review): в матрице §9.3 нет строки удаления, вариант совпадает с планом M2 («Lead и Member»), а мягкое удаление служит страховкой. | Координатор |
| N5 | Нужны ли восстановление и видимость записи об удалении? | Восстановления в M2 нет ни в API, ни в интерфейсе. Диалог подтверждения предупреждает, запись `issue_deleted` пишется в `activity_events` в той же транзакции и проверяется integration-тестами (consistent: ISS-10 не требует восстановления). | Координатор |
| N6 | Блокировка через `PATCH` задачи или отдельными маршрутами? | Отдельными маршрутами `PUT` и `DELETE .../blocker`: блокировка имеет свою запись истории, свою форму с причиной и не смешивается с оптимистичной правкой полей. `PATCH` и его тесты не меняются. | Моё допущение |
| N7 | Можно ли менять причину и ссылку у уже заблокированной задачи? | Да, повторный `PUT` заменяет блокировку и пишет новую запись `blocked`, если что-то изменилось. Снимать и ставить флаг заново ради правки причины неудобно. | Моё допущение |
| N8 | Запрещать ли циклы блокировки (A блокирует B, B блокирует A) и блокировку эпиков? | Нет. Флаг является пометкой без влияния на статусы и расчёты, поэтому цикл ничего не ломает, а эпик может стоять из-за внешней причины. Запрещена только ссылка на саму задачу. | Моё допущение |
| N9 | Нужно ли подтверждение для снятия блокировки? | Нет, снятие обратимо и пишется в историю. Подтверждение требуется только для удаления по ISS-10. | Моё допущение |
| N10 | Показывать ли число дочерних задач в диалоге удаления эпика? | Нет, диалог предупреждает общей фразой «Дочерние задачи останутся в бэклоге без эпика», потому что карточка не знает числа детей, а новый запрос ради числа не оправдан. | Моё допущение |
| N11 | Пишет ли удаление записи в историю задач, у которых меняется эпик или ссылка? | Да, по решению 33 журнала M2 в историю попадает каждое изменение поля ISS-03, включая автоматическое, а координатор подтвердил это для ссылки блокировки (N3). Автор записей тот, кто удалил задачу. | Моё допущение |
| N12 | Оптимистично ли сохраняются блокировка и удаление? | Нет. Блокировка содержит текст и ссылку, а удаление необратимо в интерфейсе, поэтому обе мутации ждут ответа сервера. Снятие блокировки тоже ждёт ответа ради одинакового поведения плашки. | Моё допущение |
| N13 | Как удалённые задачи влияют на ранги и номера? | Удалённая строка сохраняет ранг и номер. Запросы рангов видят её, чтобы не нарушить уникальный индекс, а номер не переиспользуется, потому что счётчик только растёт. | Моё допущение |
