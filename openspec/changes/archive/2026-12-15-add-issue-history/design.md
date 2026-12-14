# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/issue-history/spec.md`. Здесь собрано только то, что определяет подход.

- Контекст `issues` (`apps/backend/src/modules/issues/`) содержит агрегат `Issue` с методом `apply(changes, { hasChildren })`, который меняет поля и проверяет правила эпика, но не сообщает, что изменилось. `CreateIssueUseCase`, `UpdateIssueUseCase` и `MoveIssueInBacklogUseCase` работают внутри `UnitOfWork.run`. Порты `Clock`, `IssueUserDirectory` и `IssueParticipants` (`activeMembersAmong`) уже есть и используются комментариями.
- `ReleaseAssigneesUseCase` снимает исполнителя одним `updateMany` в `PrismaIssueRepository.releaseAssignees` и не знает, какие задачи изменились. `IssuesModule` регистрирует его в `MemberDepartureHandlers` (контекст `organizations`) и в `ProjectMemberExitHandlers` (контекст `projects`). События `MemberDeparture { organizationId, membershipIds, userIds }` и `ProjectMemberExit { organizationId, projectId, userIds }` не несут автора действия. Их вызывают `RemoveMemberUseCase`, `LeaveOrganizationUseCase`, `DepartAllOrganizationsUseCase`, `RemoveProjectMemberUseCase` и `ChangeProjectMemberUseCase` внутри своих транзакций.
- `LabelRepository` умеет только считать метки проекта по идентификаторам (`countInProject`), а `IssueRepository.findEpicForShare` возвращает только `id` и `type` эпика.
- Таблицы истории нет. PRD §8.3 описывает сущность ACTIVITY_EVENT: `id, org_id, project_id?, issue_id?, actor_id, type, payload (json), created_at`.
- Фронтенд: `widgets/issue-panel/ui/issue-comments.tsx` рендерит `Tabs` с одной вкладкой «Комментарии N». Мутация `features/edit-issue/api/use-update-issue-mutation.ts` сохраняет каждое поле отдельным `PATCH` оптимистично и в `onSettled` инвалидирует бэклог. Сущность `comment` показывает автора с пометками «бывший участник» и «Удалённый пользователь», а `shared/lib/format-date.ts` содержит `formatDateTime`.
- E2E: фикстуры `createProject`, `addProjectMember` и `createIssue` уже есть, `tests/issue-panel.spec.ts` и `tests/issue-comments.spec.ts` открывают карточку.

## Goals / Non-Goals

**Goals:**

- Один механизм записи событий задачи, который `add-issue-blocking-and-deletion` расширит новыми типами событий без новой таблицы и нового порта.
- Запись истории в той же транзакции, что и изменение, без доменных событий и очередей.
- Вычисление изменённых полей в агрегате, где живут правила, а не в контроллере или адаптере.

**Non-Goals:**

- Общий контекст активности для ACT-01 и ACT-02. Таблица `activity_events` сразу имеет форму PRD, но пишет и читает её пока только контекст `issues`.
- Восстановление записей о создании задач, созданных до этого изменения (решение N5).
- Постраничная загрузка истории и обновление у других клиентов в реальном времени.

## Decisions

### D1. Слои и границы контекстов

Бэкенд, bounded context `issues`:

- **domain:** `Issue.apply` возвращает список `IssueChange`. Новые классы `IssueChange` и `IssueEvent` описаны в D2. Value objects `IssueTitle`, `StoryPoints`, `IssueDescription`, `AcceptanceCriteria` и `IssueLabels` получают `equals`, если его нет.
- **application:** порт `IssueActivityLog` (`append(events)`), read model `IssueHistoryQuery` (`listByIssue(issueId)`), use case `GetIssueHistoryUseCase`. `CreateIssueUseCase`, `UpdateIssueUseCase` и `ReleaseAssigneesUseCase` пишут события через `IssueActivityLog`. `LabelRepository` получает `findInProject(projectId, ids)` вместо `countInProject`, а `IssueRepository` получает `findEpicSummaries(projectId, ids)` (идентификатор, номер и название) и возвращает снятые назначения из `releaseAssignees`.
- **infrastructure:** `PrismaIssueActivityLog`, `PrismaIssueHistoryQuery`, маппер `issue-event.mapper.ts` между `IssueEvent` и строкой `activity_events`, а также fake-адаптеры `InMemoryIssueActivityLog` и `InMemoryIssueHistoryQuery` в `testing/`.
- **presentation:** `IssueHistoryController` с маршрутом `GET .../issues/:issueRef/history` и маппер ответа.

Контексты `organizations` и `projects` меняют только события ухода и их вызов (D6). Домен `issues` по-прежнему не импортирует домены других контекстов.

Фронтенд, слои FSD:

- **entities/issue-history** (новый слайс): `issueHistoryQuery`, `issueHistoryKeys`, модель `describeHistoryChange` и компонент `HistoryEntryView`.
- **features/edit-issue:** мутация изменения поля дополнительно инвалидирует историю задачи.
- **widgets/issue-panel:** вторая вкладка «История» рядом с «Комментарии» и компонент `IssueHistory`.
- **shared/i18n:** ключи `issue.history.*` в словарях RU и EN.

### D2. Изменения и события в домене

- `Issue.apply` возвращает `IssueChange[]` только для полей, значение которых после применения отличается от прежнего, в постоянном порядке полей: название, описание, критерии, тип, статус, приоритет, оценка, исполнитель, эпик, метки. Если правило эпика нарушено, метод бросает ошибку как раньше, и изменений нет.
- `IssueChange` является абстрактным классом с дискриминатором `enum IssueFields` и тремя вариантами. `IssueValueChange` хранит прежнее и новое значение для названия, типа, статуса, приоритета, оценки, исполнителя (`userId`) и эпика (`id`). `IssueLabelsChange` хранит добавленные и снятые идентификаторы меток, а набор в другом порядке изменением не считается. `IssueContentChange` хранит только поле (описание или критерии).
- `IssueEvent` является абстрактным классом с дискриминатором `enum IssueEventTypes` и вариантами `IssueCreatedEvent` и `IssueUpdatedEvent`. Событие хранит `id`, `organizationId`, `projectId`, `issueId`, `actorId`, `occurredAt`, а `IssueUpdatedEvent` хранит ещё изменение со снимками: эпик как `{ id, key, title }` и метки как `{ id, name, color }` на момент изменения. Фабрика `IssueUpdatedEvent.fromChange(change, snapshots, ...)` бросает ошибку, если снимка нужного эпика или метки нет.
- Ключ эпика собирается из ключа проекта и номера, потому что ключ проекта не меняется (`Issue.key`). Снимок названия эпика не обновляется при переименовании эпика: запись показывает то, что было в момент изменения.
- Событие `add-issue-blocking-and-deletion` добавит новые варианты `IssueEventTypes`, не меняя таблицу и порт.

Альтернатива: сравнивать строку до и после сохранения в адаптере. Она отклонена, потому что правило «какое изменение считается изменением» (порядок меток, пустое описание) является бизнес-правилом и должно жить в домене.

### D3. Запись событий в use case'ах

- `CreateIssueUseCase` после `issues.add(issue)` вызывает `activity.append([IssueCreatedEvent])` в том же `unitOfWork.run` с автором `reporterId` и временем `clock.now()`.
- `UpdateIssueCommand` получает `actorUserId`, его передаёт контроллер из `@CurrentUser()`. `UpdateIssueUseCase` получает изменения из `issue.apply`, загружает снимки эпиков (прежний и новый) через `findEpicSummaries` и меток (добавленные и снятые) через `findInProject` и пишет по событию на изменение с одним `occurredAt` после `issues.save`. Пустой список изменений не пишет событий.
- Идентификаторы событий одного действия создаются `newId()` по порядку полей. UUID v7 из пакета `uuid` монотонны внутри процесса, поэтому порядок `(created_at, id)` совпадает с порядком сохранения.
- `MoveIssueInBacklogUseCase` и use case'ы комментариев не меняются и событий не пишут (решение N1).

### D4. Хранение

- Новая модель `ActivityEvent` и таблица `activity_events`: `id uuid PK`, `organization_id uuid NOT NULL`, `project_id uuid NULL`, `issue_id uuid NULL`, `actor_id uuid NOT NULL`, `type text NOT NULL`, `payload jsonb NOT NULL`, `created_at timestamptz NOT NULL`. Внешние ключи: составной `(organization_id, project_id)` на `projects` и `(organization_id, issue_id)` на `issues` с `ON DELETE CASCADE`, `actor_id` на `users` с `NO ACTION`, как у автора комментария. Индекс `(issue_id, created_at, id)`.
- `type` принимает `issue_created` и `issue_updated`. `payload` пустой для создания, а для изменения имеет вид `{ field, from, to }`, `{ field: "labels", added, removed }` или `{ field: "description" | "acceptanceCriteria" }`. Исполнитель в `payload` хранится только как `userId`, а имя читается при выдаче, чтобы удалённый аккаунт показывался без имени.
- `PrismaIssueActivityLog.append` пишет через `PrismaService.db`, поэтому внутри `UnitOfWork.run` запись идёт в транзакции изменения задачи. Адаптер проверяет `payload` при чтении маппером и бросает ошибку на неизвестный вид, а не молча пропускает запись.

### D5. Выдача истории

- `GET /api/organizations/:orgId/projects/:projectKey/issues/:issueRef/history` под `@ProjectRoute()` с правом `view`. Ответ по `issueHistoryResponseSchema`, от старых записей к новым (`ORDER BY created_at, id`), без постраничной загрузки.
- `GetIssueHistoryUseCase` находит задачу через `IssueRepository.findIdByRef` (`404 ISSUE_NOT_FOUND`), читает события `IssueHistoryQuery.listByIssue`, одним запросом загружает пользователей (авторов и исполнителей из записей) через `IssueUserDirectory` и признак активного членства авторов через `IssueParticipants.activeMembersAmong`. Автор без записи в справочнике отдаётся `null`, исполнитель без записи отдаётся с `name: null`.
- Контракт (`packages/contracts/src/issues/history.ts`): `issueHistoryActorSchema` повторяет `commentAuthorSchema` (`userId`, `name`, `avatarUrl`, `formerMember`). `issueHistoryChangeSchema` является `z.discriminatedUnion('field', ...)` с вариантами `title`, `type`, `status`, `priority`, `storyPoints` (`from`/`to`), `assignee` (`{ userId, name | null, avatarUrl } | null`), `epic` (`issueEpicSchema | null`), `labels` (`added`, `removed` из `labelSchema`), `description` и `acceptanceCriteria` без значений. `issueHistoryEntrySchema` является `z.discriminatedUnion('kind', ...)` из `{ kind: 'created' }` и `{ kind: 'updated', change }` с общими `id`, `createdAt` и `actor` (`nullable`). Существующие схемы не переименовываются и не теряют полей.

### D6. Автор автоматического снятия исполнителя

- `MemberDeparture` и `ProjectMemberExit` получают обязательное поле `actorUserId`. `RemoveMemberUseCase` передаёт `userId` членства того, кто удаляет, `LeaveOrganizationUseCase` передаёт `userId` уходящего, `DepartAllOrganizationsUseCase` передаёт `command.userId`. `RemoveProjectMemberCommand` и `ChangeProjectMemberCommand` получают `actorUserId`, который `ProjectMembersController` берёт из `@CurrentUser()`.
- `ReleaseAssigneesCommand` получает `actorUserId`. `IssueRepository.releaseAssignees` возвращает снятые назначения `{ issueId, projectId, assigneeId }` одним запросом `UPDATE ... FROM (SELECT ... FOR UPDATE) ... RETURNING` через `$queryRaw`, чтобы прежний исполнитель был известен. Use case пишет по `IssueUpdatedEvent` с изменением исполнителя на пустого для каждой задачи.
- Порядок блокировок не меняется: вызывающие use case'ы уже держат строку организации или проекта, а запрос блокирует строки задач, как раньше `updateMany`.

Альтернатива: сделать `actor_id` необязательным и показывать «Система». Координатор её отклонил (решение N4), потому что ISS-06 спрашивает «кто», а `actor_id` в PRD обязателен.

### D7. Вкладка «История» на фронтенде

- `issue-comments.tsx` получает вторую вкладку «История» справа от «Комментарии N». Radix `Tabs` монтирует только активную вкладку, поэтому история загружается при первом открытии вкладки. Пока запрос выполняется впервые, список показывает Skeleton из трёх строк с `aria-busy="true"`.
- Запись показывает аватар, имя автора с пометками «бывший участник» и «Удалённый пользователь», время через `formatDateTime` и текст из `describeHistoryChange`. Текст создания «Задача создана». Текст поля «<Поле>: <прежнее> → <новое>», где названия полей и подписи значений берутся из существующих ключей `issue.fields`, `issue.status`, `issue.priority`, типов и `issue.empty`. Эпик показан как «KEY-N Название», метки как «Метки: +a −b», описание и критерии как «Описание изменено» и «Критерии приёмки изменены». Исполнитель с `name: null` показан как «Удалённый пользователь». Глаголы без рода используются намеренно, чтобы не выводить пол из имени.
- Пустая история показывает «Истории пока нет». Ошибка загрузки показывает «Не удалось загрузить историю» с кнопкой «Повторить».
- `useUpdateIssueMutation` в `onSuccess` инвалидирует `issueHistoryKeys.list(organizationId, projectKey, issueKey)`. Оптимистичной записи истории нет: запись приходит с сервера после сохранения, поэтому неудачное сохранение записи не добавляет.
- Тексты добавляются в пространство имён `issue` под ключом `history` в RU и EN.

### D8. Документы

`apps/backend/CLAUDE.md` дополняется абзацем о таблице `activity_events`, порте `IssueActivityLog` и правиле «изменение задачи пишет событие в той же транзакции», а также о поле `actorUserId` в событиях `MemberDeparture` и `ProjectMemberExit`.

## Risks / Trade-offs

- [Частые отметки критериев создают много записей] → Каждая отметка является отдельным `PATCH` и даёт запись «Критерии приёмки изменены». Это допустимо для M2, а склейку соседних записей одного автора можно добавить позже без изменения таблицы.
- [`payload` в JSON не проверяется базой] → Маппер адаптера разбирает `payload` строго и бросает ошибку на неизвестный вид, а integration-тест сохраняет и читает каждый вариант.
- [История без постраничной загрузки растёт] → В M2 у задачи десятки записей. Индекс `(issue_id, created_at, id)` позволяет добавить курсор позже без миграции.
- [Монотонность UUID v7 при нескольких процессах] → События одного действия создаются в одном процессе и одной транзакции, а между действиями порядок задаёт `created_at`.
- [Пять вызывающих use case'ов в двух контекстах меняются ради автора] → Поле обязательное, поэтому TypeScript находит каждый пропущенный вызов, а существующие тесты этих use case'ов дополняются проверкой `actorUserId`.

## Migration Plan

1. Миграция Prisma создаёт `activity_events` с ключами и индексом. Существующие задачи записей не получают, и их вкладка «История» пуста до первого изменения (решение N5).
2. Откат: удаление таблицы миграцией вниз и откат кода. Существующие таблицы не меняются.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| Чтение истории, Изменение меток в истории, Изменение описания и критериев в истории | форма ответа для всех вариантов записи | contracts | `issueHistoryResponseSchema.safeParse`, `issueHistoryEntrySchema.safeParse` | контракты |
| Запись об изменении поля, Изменение меток в истории, Изменение описания и критериев в истории | Смена приоритета, Несколько полей одним запросом, Значение не изменилось, Добавление и снятие меток, Новое описание, Отметка критерия | backend | `Issue.apply` (возвращаемый `IssueChange[]`) | domain unit |
| Запись об изменении поля, Изменение меток в истории | Назначение исполнителя и эпика, Добавление и снятие меток | backend | `IssueUpdatedEvent.fromChange`, `IssueCreatedEvent` | domain unit |
| Чтение истории | Порядок записей | backend | `PrismaIssueActivityLog.append`, `PrismaIssueHistoryQuery.listByIssue` на PostgreSQL | backend integration |
| Запись о создании задачи | Новая задача | backend | `CreateIssueUseCase` с `InMemoryIssueActivityLog`; `POST .../issues` и строка `activity_events` | use case unit, backend integration |
| Запись об изменении поля, Изменение меток в истории, Изменение описания и критериев в истории, Запись в одной транзакции с изменением | все сценарии | backend | `UpdateIssueUseCase` с fake-адаптерами; `PATCH .../issues/:issueRef` и строки `activity_events` | use case unit, backend integration |
| Действия без записи в истории | Перестановка в бэклоге, Комментарий | backend | `PUT .../issues/:issueId/backlog-position` и маршруты комментариев, затем строки `activity_events` | backend integration |
| Снятие исполнителя при потере права | Участник уходит из организации, Понижение до Viewer, Lead удаляет исполнителя из проекта | backend | `RemoveMemberUseCase`, `LeaveOrganizationUseCase`, `DepartAllOrganizationsUseCase`, `RemoveProjectMemberUseCase`, `ChangeProjectMemberUseCase` с fake-реестрами (поле `actorUserId`) | use case unit |
| Снятие исполнителя при потере права | все сценарии | backend | `ReleaseAssigneesUseCase` с fake-адаптерами; `DELETE` и `PATCH .../projects/:projectKey/members/:membershipId`, `POST /api/organizations/:orgId/leave` и строки `activity_events` в `assignee-release.int-spec.ts` | use case unit, backend integration |
| Чтение истории, Автор и исполнитель в записи | все сценарии | backend | `GetIssueHistoryUseCase` с fake `IssueUserDirectory` и `IssueParticipants`; `GET .../issues/:issueRef/history` | use case unit, backend integration |
| Изоляция истории | все сценарии | backend | `GET .../history` в `tenant-isolation.int-spec.ts` | backend integration |
| Тексты записей истории, Автор записи в интерфейсе | Записи разных полей, Бывший участник, Удалённый аккаунт | frontend | `HistoryEntryView` из `entities/issue-history` | frontend component |
| Вкладка «История» в карточке | История в карточке, Задача без записей | frontend | `IssuePanel` с MSW-ответом `GET .../history` | frontend component |
| Обновление истории после правки | Правка при открытой истории | frontend | `IssuePanel`: смена приоритета при открытой вкладке «История» | frontend component |
| Запись о создании задачи, Запись об изменении поля, Изменение меток в истории, Вкладка «История» в карточке, Обновление истории после правки | Новая задача, Смена приоритета, Добавление и снятие меток, Правка при открытой истории | e2e | Анна меняет приоритет и метки в карточке и видит записи во вкладке «История» до и после перезагрузки | e2e |
| Снятие исполнителя при потере права, Чтение истории, Вкладка «История» в карточке | Lead удаляет исполнителя из проекта, Viewer читает историю, История в карточке | e2e | неявный Viewer Глеб видит запись Анны о снятии исполнителя Веры после её удаления из проекта | e2e |
| Изоляция истории | История задачи организации, где я не состою, UUID чужой задачи в адресе своей организации | e2e | `GET .../history` в `tests/tenant-isolation.spec.ts` | e2e |

Сценарии «Задача без записей» и «Автор удалил аккаунт» в e2e не проверяются: первый требует задачи, созданной до миграции, а второй уже покрыт integration-тестом маршрута и компонентным тестом, и удаление аккаунта в e2e дублирует `account-deletion.spec.ts` без нового риска.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| N1 | Какие события попадают в историю? | Создание задачи и каждое изменение поля ISS-03 (название, описание, критерии, тип, статус, приоритет, оценка, исполнитель, эпик, метки), включая автоматическое снятие исполнителя. Перестановки и комментарии не записываются. Решение предварительное (needs-review): ISS-06 говорит «кто, что, когда» и не перечисляет события. | Координатор |
| N2 | Что показывает запись для каждого поля? | Прежнее и новое значение для названия, типа, статуса, приоритета, оценки, исполнителя и эпика, добавленные и снятые метки по названию, а для описания и критериев только факт изменения. Решение предварительное (needs-review): ISS-06 не задаёт уровень подробности. | Координатор |
| N3 | Где хранятся записи истории? | Сущность ACTIVITY_EVENT из PRD §8 в таблице `activity_events`, которую пишет контекст `issues` через порт (from-source). | Координатор |
| N4 | Кто автор записи об автоматическом снятии исполнителя? | `MemberDeparture` и `ProjectMemberExit` получают `actorUserId`: Lead или Admin, который удалил или понизил участника, или сам участник при выходе и удалении аккаунта; `actor_id` остаётся `NOT NULL` (consistent). | Координатор |
| N5 | Восстанавливать ли записи о создании задач, созданных до миграции? | Нет. Продукт ещё не выпущен, данные есть только в dev-базе и в тестах, а SQL-миграция не может создать UUID v7 по правилу «идентификаторы генерируются в коде». Такие задачи показывают «Истории пока нет» до первого изменения. | Моё допущение |
| N6 | Одна запись на запрос или одна запись на поле? | Одна запись на изменённое поле с общим временем запроса. Карточка и так сохраняет каждое поле отдельным запросом, а запись на поле проще показать и проще дополнять в `add-issue-blocking-and-deletion`. | Моё допущение |
| N7 | В каком порядке показывать историю и кто её видит? | От старых записей к новым, как комментарии, и всем с правом `view`, включая Viewer, как чтение задачи и комментариев. | Моё допущение |
| N8 | Как показывать эпик и метки, если они потом изменятся? | Снимок ключа и названия эпика и названия и цвета метки на момент изменения хранится в записи. Исполнитель хранится идентификатором, а имя читается при выдаче, чтобы удалённый аккаунт показывался как «Удалённый пользователь». | Моё допущение |
| N9 | Нужны ли тексты с родом глагола («изменила»)? | Нет. Тексты записей безличные («Задача создана», «Статус: A → B»), потому что род нельзя выводить из имени. | Моё допущение |
