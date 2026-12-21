# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/sprint-board/spec.md` и дельтах `issues` и `projects`. Здесь собрано только то, что определяет подход.

- Контекст `issues` владеет таблицей `issues` и агрегатом `Issue`. Статус меняет только `Issue.apply(changes, { hasChildren })`, который возвращает `IssueChange` для каждого поля с новым значением. `UpdateIssueUseCase` (`PATCH .../issues/:issueRef`, право `edit_issues`) берёт «проект `FOR SHARE` → эпик `FOR SHARE` → задача `FOR UPDATE`» и пишет записи истории `IssueUpdatedEvent.fromChange` в той же транзакции. Кроме этого use case, `apply` вызывает только `InMemoryIssueRepository` при отвязке детей эпика и снятии исполнителей.
- Поля `completed_at` у задачи нет, а `status_changed_at` из §8.3 PRD нужен только для застоя M4 и в изменение не входит.
- Контекст `issues` читает спринты через порт `BacklogSprints` (`openSprints` с активным спринтом первым, `findSprint` со статусом). Обратного импорта нет, иначе модули образуют цикл.
- Бэклог отдаёт задачи с `assigneeId` и `labelIds`, а карточка задачи (`GetIssueUseCase`) получает имена и аватары исполнителей из `IssueUserDirectory` и метки с названием и цветом из `IssueDetailQuery`.
- Право `move_issues` уже есть в `ProjectPermissions` и в контракте (`project-access`), но ни один маршрут его не требует. У Lead и Member оно совпадает с `edit_issues`, Viewer его не имеет.
- На фронтенде страница бэклога открывает панель задачи маршрутом `issues/:issueKey` и закрывает её переходом на `../backlog` с `focusIssueKey` в состоянии навигации. Перетаскивание в бэклоге сделано на `@dnd-kit/core` и `@dnd-kit/sortable` с ручкой и клавишами `Alt+↑/↓`. Часовой пояс организации есть в `organizationQuery(id)` (`organizationResponseSchema.timezone`), но не в списке организаций `useCurrentOrganization`.
- `e2e/CLAUDE.md` требует `page.clock` для зависящих от времени сценариев, а решение 11 плана M3 оставило e2e `add-sprints` на серверных часах, потому что даты считал сервер.

## Goals / Non-Goals

**Goals:**

- Одно правило `completed_at` в агрегате `Issue` для всех путей смены статуса.
- Доска как модель чтения контекста `issues` без нового bounded context и без изменения контекста `sprints`.
- Дни до конца спринта считаются в браузере, чтобы e2e управлял временем через `page.clock`.

**Non-Goals:**

- Порядок карточек внутри колонки и его изменение на доске (решение 1 ниже).
- Перевод статуса `backlog` в `todo` при старте спринта или добавлении в активный спринт (решение 2).
- Отображение `completed_at` в интерфейсе и контрактах.
- Обновление доски в реальном времени (BRD-07): доска перечитывается при монтировании, при фокусе окна и после собственных изменений.

## Decisions

### D1. Контракты доски

- `packages/contracts/src/issues/board.ts` (реэкспорт из `index.ts`):
  - `boardIssueSchema = issueSummarySchema.extend({ assignee: issueUserSchema.nullable(), labels: z.array(labelSchema) })`;
  - `boardResponseSchema = z.object({ sprint: sprintSchema.nullable(), issues: z.array(boardIssueSchema) })`;
  - `BOARD_STATUSES = ['todo', 'in_progress', 'review', 'done'] as const`, `boardStatusSchema = z.enum(BOARD_STATUSES)`;
  - `moveIssueOnBoardRequestSchema = z.strictObject({ status: boardStatusSchema })`.
- `ISSUE_ERROR_CODES` получает `ISSUE_NOT_ON_BOARD`.
- Существующие схемы не переименовываются и не теряют полей, поэтому бэкенд и фронтенд не ломаются.
- Отдельная схема карточки вместо `backlogIssueSchema` выбрана потому, что доске нужны имя и аватар исполнителя и цвет меток. Бэклог получает их на клиенте из списков участников и меток, а доска обошлась бы без этих двух запросов. Расширять `backlogIssueSchema` дорого: бэклог проекта больше спринта.

### D2. Домен: `completed_at` и правило доски

- `IssueState.completedAt: Date | null`, `Issue.create` ставит `null`, геттер `completedAt`.
- `Issue.apply(changes, context: { hasChildren: boolean; now: Date })`: если статус переходит в `done` из другого статуса, `completedAt = now`; если уходит из `done`, `completedAt = null`; иначе поле не меняется. `completedAt` не входит в `IssueChange` и не пишет записи истории. Параметр `now` обязательный, поэтому typecheck находит всех вызывающих: `UpdateIssueUseCase` берёт `clock.now()` до `apply` и использует то же время для событий, а `InMemoryIssueRepository` передаёт текущее время (статус он не меняет).
- `Issue.moveOnBoard(status: BoardStatus, context: { activeSprintId: string | null; now: Date }): IssueChange[]`: бросает `IssueNotOnBoardError`, если `activeSprintId` пуст или не равен `sprintId` задачи, иначе вызывает `apply({ status }, { hasChildren: false, now })`. Тот же статус даёт пустой список изменений.
- `BoardStatus` в `issue-enums.ts` повторяет `BOARD_STATUSES` контракта. Статус `backlog` отсекает схема тела запроса, а домен его не принимает по типу.
- Альтернатива ставить `completed_at` в use case отклонена: правило 16 не зависит от пути, и два use case повторяли бы его.

### D3. Хранение `completed_at`

- `schema.prisma`: `completedAt DateTime? @map("completed_at") @db.Timestamptz()` у модели `Issue`.
- Миграция `add_issue_completed_at` создаётся через `db:migrate --create-only` и дописывается вручную: заполнение `UPDATE issues SET completed_at = updated_at WHERE status = 'done'` и проверка `issues_completed_at_matches_status CHECK ((status = 'done') = (completed_at IS NOT NULL))`. Проверка ловит запись мимо агрегата, а заполнение делает её выполнимой для старых строк. Мягко удалённые задачи заполняются так же.
- Тестов миграций в проекте нет, поэтому заполнение проверяет integration-тест `add-issue-completed-at.migration.int-spec.ts`: в откатываемой транзакции он снимает проверку, готовит строки `done` с пустым `completed_at` и известным `updated_at` и строку `todo`, затем выполняет операторы `migration.sql`, кроме `ADD COLUMN`, и читает результат.
- `infrastructure/issue.mapper.ts` читает и пишет `completed_at`, `PrismaIssueRepository.save` и `InMemoryIssueRepository` сохраняют поле.

### D4. Модель чтения доски

- Порт `application/ports/board.query.ts`: `BoardQuery.sprintIssues(projectId, sprintId): Promise<BoardIssueView[]>`, где `BoardIssueView` повторяет `BacklogIssueView` без полей DoR, с `assigneeId` и метками `{ id, name, color }` по имени без учёта регистра. Задачи идут по `backlog_rank`, удалённые пропускаются.
- `infrastructure/prisma-board.query.ts` строит запрос по образцу `PrismaBacklogQuery` и `PrismaIssueDetailQuery`. `testing/in-memory-board.query.ts` служит unit-тестам.
- `GetBoardUseCase.execute({ projectId })`: берёт первый спринт `BacklogSprints.openSprints` со статусом `active`; без него возвращает `{ sprint: null, issues: [] }`; иначе читает `sprintIssues` и имена исполнителей через `IssueUserDirectory.findByIds`, как `GetIssueUseCase`. Исполнитель с удалённым аккаунтом отдаётся пустым.
- Альтернатива расширить `GetBacklogUseCase` отклонена: доске не нужны бэклог, запланированные спринты и velocity.

### D5. Перемещение по доске

- `MoveIssueOnBoardUseCase.execute({ organizationId, projectId, projectKey, ref, status, actorUserId })` в `unitOfWork`: `findByRefForUpdate` → `IssueNotFoundError`, если задачи нет; `BacklogSprints.findSprint(projectId, issue.sprintId)` без блокировки, `activeSprintId` равен его id только при статусе `active`; `issue.moveOnBoard(status, { activeSprintId, now: clock.now() })`; `save`; при непустых изменениях запись `IssueUpdatedEvent.fromChange` с пустыми снапшотами эпиков и меток.
- Блокировка только строки задачи. `MoveIssueInBacklogUseCase` берёт «`issue_counters` → задача», поэтому перенос в бэклог и перемещение по доске сериализуются на строке задачи без взаимной блокировки, а перемещение после переноса читает новый `sprint_id` и отвечает `409 ISSUE_NOT_ON_BOARD`. Правка той же задачи в карточке тоже берёт строку задачи `FOR UPDATE`, и побеждает последнее изменение статуса.
- `presentation/board.controller.ts` в контексте `issues`:
  - `GET organizations/:orgId/projects/:projectKey/board` с правом `view` по умолчанию, ответ `boardResponseSchema` через `presentation/board.mapper.ts` (ключ `KEY-N`, спринт в форме `sprintSchema`);
  - `PUT .../issues/:issueRef/board-status` с `@RequireProjectPermission(ProjectPermissions.MoveIssues)`, тело `moveIssueOnBoardRequestSchema`, ответ `204`.
- `issues-error.mapping.ts` переводит `IssueNotOnBoardError` в `409 ISSUE_NOT_ON_BOARD`.
- Отдельный маршрут вместо `PATCH {status}` выбран потому, что PRD разделяет право `move_issues` и `edit_issues`, маршрут доски принимает только задачи активного спринта и только статусы колонок, а клиенту не нужен ответ с полной карточкой.

### D6. Фронтенд: сущности

- `entities/issue/model/board-columns.ts`: `BOARD_COLUMNS` из контракта, `boardColumnOf(status)` (`backlog` и `todo` дают `todo`), `neighbourColumn(column, 'left' | 'right')` с `null` за краем.
- `entities/sprint/model/sprint-days-left.ts`: `sprintDaysLeft(endDate, now, timeZone)` возвращает `{ kind: 'left', days }`, `{ kind: 'lastDay' }` или `{ kind: 'overdue', days }`. Сегодняшний день берётся через `Intl.DateTimeFormat('en-CA', { timeZone }).format(now)`, разница считается между полночами UTC двух календарных дат, поэтому переход на летнее время не сдвигает счёт.
- `entities/issue/ui/issue-priority-icon.tsx`: иконка Lucide на каждый приоритет с `aria-label` «Приоритет: Высокий» из словаря `issue`.
- `entities/issue/ui/board-issue-card.tsx`: презентационная карточка (ключ, название, `IssueTypeIcon`, `IssuePriorityIcon`, оценка, `UserAvatar` с именем в `aria-label`, `LabelChip`, бейдж «Заблокировано» с причиной в `title`), минимум 72 px по §15.4 PRD. Фокус, клики и клавиши передаются снаружи, как в `BacklogIssueRow`.
- `entities/issue/api/issue-queries.ts`: `issueKeys.board(orgId, projectKey)` и `boardQuery(orgId, projectKey)` со схемой `boardResponseSchema`.

### D7. Фронтенд: перемещение карточек

- Фича `features/move-issue-on-board`:
  - `useMoveIssueOnBoardMutation`: `PUT .../board-status`, оптимистично меняет статус задачи в кэше доски (карточка встаёт на место по порядку спринта, потому что колонки фильтруют общий список), при ошибке возвращает снимок и показывает тост `board:move.failed`; при `409 ISSUE_NOT_ON_BOARD` показывает `board:move.notOnBoard` и перечитывает доску. После успеха инвалидирует доску, карточку задачи и её историю.
  - `BoardDndProvider` на `@dnd-kit/core`: колонки являются `useDroppable`, карточки `useDraggable` целиком, без ручки. `PointerSensor` с `activationConstraint: { distance: 6 }` отличает клик от перетаскивания. `KeyboardSensor` не подключается, потому что он занимает `Enter` и `Space`, а `Enter` открывает карточку. Отпускание в той же колонке запрос не отправляет. Подсветка колонки и подъём карточки следуют §15.5 PRD и отключаются при `prefers-reduced-motion`.
  - `useBoardCardKeys(issue, canMove)`: `Shift+→` и `Shift+←` вызывают мутацию с `neighbourColumn`, а за краем ничего не делают. Объявление «TKT-1 перемещена в Review» уходит в `aria-live="polite"` виджета.
- Без права `move_issues` (по `project.permissions`) провайдер не включает сенсоры, а клавиши ничего не делают.

### D8. Фронтенд: экран доски

- Виджет `widgets/sprint-board`: шапка `SprintBoardHeader` (имя, цель, `sprintDaysLeft` с `new Date()` и `organization.timezone`), четыре `BoardColumn` с заголовком «To Do · 2» и карточками, пустое состояние `BoardEmptyState` с текстом «Нет активного спринта» и ссылкой «Спланировать» на `../backlog`. Ссылка видна всем, потому что бэклог открыт каждому участнику проекта.
- Страница `pages/project-board`: читает `boardQuery` и `organizationQuery`, рендерит виджет и `IssuePanel` при `issueKey` в адресе. Клик и `Enter` ведут на `board/issues/:issueKey`, закрытие ведёт на `../../board` с `focusIssueKey` в состоянии, и страница возвращает фокус на карточку.
- `app/routes.tsx` получает маршруты `board` и `board/issues/:issueKey` под проектом. Прямая ссылка `issues/:issueKey` по-прежнему открывает карточку над бэклогом.
- `widgets/project-header`: `TABS = ['backlog', 'board', 'settings']`. `NavLink` вкладки «Доска» активен и на `board/issues/:issueKey`, потому что `NavLink` сравнивает начало пути.
- Мутации карточки задачи `use-update-issue-mutation` и `delete-issue` дополнительно инвалидируют `issueKeys.board`, поэтому смена статуса или удаление в панели сразу видны на доске.
- Новый словарь `board` (ru, en) в `shared/i18n`: шапка, дни до конца, колонки, пустое состояние, тосты и объявления. Названия колонок берутся из `issue:status.*`.

### D9. E2E

- Новый `tests/sprint-board.spec.ts`. Предусловия создаются через API: организация получает пояс `Europe/Moscow` (`PATCH /organizations/:id`), проект `TKT`, `TKT-1` (Story «Форма входа», оценка 5, приоритет `high`, исполнитель Анна, метка «frontend»), `TKT-2` (Bug, без оценки, заблокирована «Ждём API»), `TKT-3` (Task, оценка 3), «Спринт 1» с 4 по 17 января 2027 года со всеми тремя задачами, начатый через API с целью «Запустить онбординг».
- Дни до конца считает браузер, поэтому тест вызывает `page.clock.setFixedTime(new Date('2027-01-10T21:30:00Z'))` до перехода на доску и ждёт «Осталось 6 дн.». В UTC это ещё 10 января (7 дней), так что сценарий проверяет и часовой пояс организации. Серверные часы не участвуют, и отступление решения 11 здесь не нужно.
- Путь Анны (Lead): вкладка «Доска» из бэклога, шапка, колонки, карточки `TKT-1` и `TKT-2`, перетаскивание `TKT-1` в In Progress с реальными событиями мыши, `Shift+→` в Review, перетаскивание в Done, сохранение после перезагрузки, запись «Статус: Review → Done» во вкладке «История» панели, открытой кликом по карточке, закрытие `Esc` с возвратом на `/board`.
- Путь пустого состояния: проект без активного спринта показывает «Нет активного спринта», а «Спланировать» открывает бэклог.
- `completed_at` не виден в интерфейсе, поэтому его проверяют integration-тесты. Отказы сервера, Viewer, `409 ISSUE_NOT_ON_BOARD`, «Последний день» и «Срок вышел» проверяют компонентные, unit- и integration-тесты, потому что e2e не добавил бы к ним новых слоёв стека.

## Test seams

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| sprint-board: Данные доски, Доска без активного спринта | Доска активного спринта, Проект без спринтов | contracts | `boardIssueSchema`, `boardResponseSchema` | contracts unit |
| sprint-board: Ошибки перемещения по доске | Статус backlog | contracts | `moveIssueOnBoardRequestSchema`, `ISSUE_ERROR_CODES` | contracts unit |
| issues: Время выполнения задачи | Переход в Done правкой задачи, Возврат из Done, Повторный переход в Done, Правка задачи в Done | backend | `Issue.apply` | domain unit |
| sprint-board: Перемещение задачи по доске, Ошибки перемещения по доске; issues: Время выполнения задачи | Задача переходит в работу, Задача из статуса backlog, Тот же статус, Задача бэклога, Задача запланированного спринта; Переход в Done с доски | backend | `Issue.moveOnBoard` | domain unit |
| issues: Время выполнения задачи | Задачи, выполненные до появления поля, Переход в Done правкой задачи | backend | `PrismaIssueRepository.save` и `findByRefForUpdate`, миграция `add_issue_completed_at` | backend integration |
| issues: Время выполнения задачи | Переход в Done правкой задачи, Возврат из Done, Правка задачи в Done | backend | `UpdateIssueUseCase.execute` с `FixedClock` | use case unit |
| issues: Время выполнения задачи | Переход в Done правкой задачи, Возврат из Done, Переход в Done с доски | backend | `PATCH .../issues/:issueRef`, `PUT .../board-status`, затем строка `issues` | backend integration |
| sprint-board: Данные доски | Порядок задач как в спринте, Задачи вне активного спринта, Задача в статусе backlog | backend | `PrismaBoardQuery.sprintIssues` | backend integration |
| sprint-board: Данные доски, Доска без активного спринта | Доска активного спринта, Проект без спринтов, Только запланированный спринт | backend | `GetBoardUseCase.execute` с `FakeBacklogSprints`, `InMemoryBoardQuery`, `FakeIssueUserDirectory` | use case unit |
| sprint-board: Перемещение задачи по доске, Ошибки перемещения по доске | Задача переходит в работу, Запись в истории, Тот же статус, Задача бэклога, Задача запланированного спринта, Неизвестная задача | backend | `MoveIssueOnBoardUseCase.execute` с `InMemoryIssueRepository`, `FakeBacklogSprints`, `InMemoryIssueActivityLog` | use case unit |
| sprint-board: все требования API | все сценарии маршрутов, включая права и изоляцию | backend | `GET .../board`, `PUT .../issues/:issueRef/board-status`, затем `GET .../issues/:issueRef/history` | backend integration |
| sprint-board: Колонки доски, Перемещение карточки с клавиатуры | Карточки по колонкам, Задача в статусе backlog в To Do, Крайняя колонка, Задача в статусе backlog сдвигается вправо | frontend | `boardColumnOf`, `neighbourColumn` | frontend unit |
| sprint-board: Дни до конца спринта | Спринт идёт, Последний день, Срок вышел, Часовой пояс организации | frontend | `sprintDaysLeft` | frontend unit |
| sprint-board: Карточка доски | Полная карточка, Заблокированная задача без оценки | frontend | `BoardIssueCard` | frontend component |
| sprint-board: Перетаскивание карточки, Перемещение карточки с клавиатуры | Ошибка сервера, Задача ушла из спринта, Сдвиг вправо | frontend | `useMoveIssueOnBoardMutation` с MSW | frontend component |
| sprint-board: Перетаскивание карточки, Перемещение карточки с клавиатуры, Доска у Viewer | Перенос в другую колонку, Отпускание в той же колонке, Сдвиг вправо, Сдвиг влево из Done, Крайняя колонка, Viewer не двигает карточку | frontend | `SprintBoard` с `BoardDndProvider` и MSW | frontend component |
| sprint-board: Экран доски, Дни до конца спринта, Пустое состояние доски, Колонки доски | Открытие доски, Viewer видит доску, Спринт идёт, Проект без активного спринта, Порядок в колонке | frontend | `SprintBoard` | frontend component |
| sprint-board: Открытие карточки задачи с доски, Пустое состояние доски, Доска у Viewer | Клик по карточке, Закрытие панели, Смена статуса в панели, Переход к планированию, Viewer открывает карточку | frontend | `ProjectBoardPage` с MSW и роутером | frontend component |
| projects: Вкладка «Доска», Страница проекта | Переход на доску, Viewer видит вкладку «Доска», Вкладка «Настройки»; остальные сценарии «Страница проекта» не меняются и остаются за прежними тестами | frontend | `ProjectHeader`, `ProjectLayout` | frontend component |
| sprint-board: Экран доски, Дни до конца спринта, Карточка доски, Перетаскивание карточки, Перемещение карточки с клавиатуры, Открытие карточки задачи с доски; sprint-board: Перемещение задачи по доске; projects: Вкладка «Доска» | Открытие доски, Часовой пояс организации, Полная карточка, Заблокированная задача без оценки, Перенос в другую колонку, Сдвиг вправо, Клик по карточке, Закрытие панели, Запись в истории, Переход на доску | e2e | путь Анны в `tests/sprint-board.spec.ts` | e2e |
| sprint-board: Пустое состояние доски | Проект без активного спринта, Переход к планированию | e2e | путь пустого состояния в `tests/sprint-board.spec.ts` | e2e |

Почему остальные сценарии не получают e2e, объяснено в D9.

## Risks / Trade-offs

- [Заполнение `completed_at = updated_at` даёт неточное время для старых задач в `done`] → Решение 4 принято условно и ждёт ревью. До M5 поле никто не читает, а `updated_at` не раньше настоящего перехода в Done. Если ревью выберет пустое поле, заполнение и проверка `CHECK` уберутся из миграции, а правило агрегата останется.
- [Проверка `issues_completed_at_matches_status` роняет тестовые данные, которые пишут `status = 'done'` мимо агрегата] → Сейчас таких мест нет. Фабрики integration-тестов, которые появятся позже, обязаны ставить `completed_at` вместе с `done`, и ошибка базы сразу укажет на нарушение.
- [`add-sprint-completion` будет менять задачи спринта одновременно с доской] → Перемещение берёт строку задачи `FOR UPDATE` и читает статус спринта после неё. Завершение спринта должно брать строки задач спринта `FOR UPDATE` после строки спринта, тогда перемещение после завершения увидит спринт `completed` и ответит `409`.
- [Задачи в статусе `backlog` в колонке To Do не отличаются от `todo`] → Решение 2: статус меняется только перемещением. Карточка не показывает статус отдельно, потому что колонка уже его называет.
- [Без обновлений в реальном времени доска показывает чужие перемещения только после фокуса окна или перезагрузки] → BRD-07 имеет приоритет Should и не входит в M3; перемещение устаревшей карточки остаётся корректным, потому что сервер проверяет активный спринт.
- [Колонки показывают все задачи без виртуализации] → Активный спринт редко больше 50 задач; фильтры придут в `add-board-filters`.

## Migration Plan

Миграция `add_issue_completed_at` добавляет колонку, заполняет её у задач в `done` и затем ставит проверку. Контракты собираются первыми, затем бэкенд и фронтенд. Откат сводится к откату коммитов и удалению проверки и колонки. Данные о выполнении, записанные после применения, при откате теряются.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | В каком порядке стоят карточки в колонке и меняет ли отпускание порядок? | Каждая колонка перечисляет задачи в порядке спринта (ранг бэклога); отпускание меняет только статус, карточка встаёт на своё место по рангу; перестановки на доске нет. | Координатор (provisional, needs review: BRD-01 не задаёт порядок карточек) |
| 2 | Где показываются задачи активного спринта в статусе `backlog`? | В колонке To Do; перемещение такой карточки в To Do ставит `todo`, а хранимый статус не меняется до перемещения. | Координатор (consistent: BRD-01, архивные спеки старта не меняются) |
| 3 | Как считать и показывать дни до конца спринта? | Календарные дни от сегодняшнего дня в часовом поясе организации до `endDate`, считаются в браузере; «Осталось N дн.», «Последний день», «Срок вышел N дн. назад»; e2e использует `page.clock`. | Координатор (consistent: правило 21 §12 PRD, решение 11 плана M3) |
| 4 | Где действует правило `completed_at`? | При любой смене статуса, с доски и из карточки: переход в `done` ставит время, уход очищает; миграция заполняет `completed_at = updated_at` у задач в `done`; поле не попадает в интерфейс и контракты. | Координатор (правило 16 §12 PRD; заполнение provisional, needs review) |
| 5 | Какая клавиатурная альтернатива перетаскиванию входит в изменение? | `Shift+→` и `Shift+←` сдвигают карточку в фокусе на соседнюю колонку, `Enter` открывает панель, `Tab` ходит по карточкам; навигации стрелками между карточками нет. | Координатор (consistent: NFR-A11Y-02, §3.4 принцип 5 PRD; BRD-08 вне M3) |
| 6 | Отдельный маршрут перемещения или `PATCH {status}`? | Отдельный `PUT .../issues/:issueRef/board-status` с правом `move_issues`, только для задач активного спринта и статусов колонок (D5). | Собственное допущение |
| 7 | Отдаёт ли доска исполнителя и метки целиком? | Да, `boardIssueSchema` содержит исполнителя с именем и аватаром и метки с цветом, чтобы доска не загружала списки участников и меток (D1). | Собственное допущение |
| 8 | По какому адресу открывается карточка задачи с доски? | `/o/:orgSlug/p/:KEY/board/issues/:ISSUE`, чтобы доска оставалась под панелью и после перезагрузки; прямая ссылка `issues/:ISSUE` по-прежнему открывает бэклог (D8). | Собственное допущение |
| 9 | Кому видна ссылка «Спланировать» в пустом состоянии? | Всем, кто видит доску, потому что она ведёт на бэклог, открытый каждому участнику проекта. | Собственное допущение |
| 10 | Как ведёт себя шапка после даты конца, пока спринт не завершён? | Доска работает как прежде, шапка показывает «Срок вышел N дн. назад»; завершение спринта появится в `add-sprint-completion`. | Собственное допущение |
| 11 | Как ведёт себя перемещение задачи, которую уже убрали из активного спринта? | Сервер отвечает `409 ISSUE_NOT_ON_BOARD`, клиент показывает «Задача больше не в активном спринте» и перечитывает доску. | Собственное допущение |
| 12 | Как отличить клик по карточке от перетаскивания и почему нет `KeyboardSensor` dnd-kit? | Карточка тянется целиком с порогом 6 px; `KeyboardSensor` занимает `Enter` и `Space`, а `Enter` открывает карточку, поэтому клавиатуру ведут `Shift+→/←` (D7). | Собственное допущение |
| 13 | Нужна ли проверка согласованности `status` и `completed_at` в базе? | Да, `CHECK ((status = 'done') = (completed_at IS NOT NULL))` после заполнения (D3). | Собственное допущение |
| 14 | Как e2e проверяет дни до конца без серверных часов? | Браузер считает дни сам, поэтому `page.clock.setFixedTime` на 10 января 2027 года 21:30 UTC при поясе `Europe/Moscow` даёт «Осталось 6 дн.» и проверяет пояс организации (D9). | Собственное допущение |
| 15 | Какие сценарии не получают e2e? | Отказы сервера, Viewer, `409`, «Последний день», «Срок вышел» и `completed_at` покрывают unit-, компонентные и integration-тесты без новых слоёв стека (D9). | Собственное допущение |
