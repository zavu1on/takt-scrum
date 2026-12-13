# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/`. Здесь собрано только то, что определяет подход.

- Контекст `projects` (`apps/backend/src/modules/projects/`) содержит агрегат `Project` с участниками, value object `ProjectAccess` с матрицей прав (`ProjectPermissions.EditIssues`, `View` и другие), `ResolveProjectAccessUseCase` и `ProjectAccessGuard`. Декораторы `ProjectRoute()`, `RequireProjectPermission()` и `CurrentProjectAccess()` лежат в `projects/presentation/project-access.decorators.ts`. Из `ProjectsModule` сейчас ничего не экспортируется.
- `ProjectsModule` импортирует `OrganizationsModule` и использует его `OrganizationAccessGuard` в своём слое presentation. Это прецедент импорта guard'а чужого контекста.
- Таблицы задач, счётчика номеров и перечислений задач нет. У `projects` нет столбца `issue_counter` из раздела 8 PRD. Пользователи удаляются мягко (`users.deleted_at`), поэтому внешний ключ на `users` безопасен.
- `@takt/contracts` уже содержит функцию `projectKeyFromName`, общую для клиента и сервера, а область `projects` содержит `PROJECT_PERMISSIONS` с `edit_issues`.
- Фронтенд: `ProjectLayout` грузит `projectQuery(orgId, key)` и рендерит `ProjectHeader` и `Outlet`. Страница `pages/project-backlog` показывает заглушку «Бэклог появится здесь». `entities/project` даёт `hasProjectPermission(project, permission)`. Маршрут `/backlog` рендерят тесты `app/project-layout.test.tsx`, `widgets/project-list`, `widgets/org-sidebar`, `features/create-project` и `pages/onboarding-first-project`, а MSW роняет тест на необработанном запросе. Токенов цветов типов задач в `styles.css` нет.
- E2E: `tests/projects.spec.ts` (строки 46 и 100) проверяет текст заглушки, `tests/responsive.spec.ts` уже обходит `/o/:orgSlug/p/:KEY/backlog`.

## Goals / Non-Goals

**Goals:**

- Номер задачи и её место в конце бэклога выдаются атомарно и без гонок между одновременными созданиями в одном проекте.
- Ранг является доменным value object, который следующее изменение `add-backlog-ranking` расширит вычислением ранга между соседями без смены формата.
- Ответ бэклога уже имеет форму списка секций, поэтому секции спринтов в M3 добавляются новым значением вида секции, без ломки контракта.
- Разбор префиксов живёт в одной чистой функции фронтенда, а сервер принимает уже разобранные поля.

**Non-Goals:**

- Перестановка задач (BKL-01), карточка задачи и правка полей (ISS-03, ISS-04), удаление (ISS-10), фильтры (BKL-04). Строки бэклога в этом изменении не кликабельны.
- Секции запланированных спринтов, перетаскивание между секциями и столбец `sprint_id` (BKL-03 в M3, решение 1 журнала M2). В M2 секция бэклога содержит все задачи проекта.
- Столбцы `deleted_at`, `description`, `acceptance_criteria`, `assignee_id`, `parent_id`, `is_blocked` и другие поля раздела 8 PRD. Их добавят изменения, которые вводят соответствующее поведение.
- Подзадачи (ISS-02, Should) и тип `subtask`.
- Глобальные хоткеи раздела 14.4 и командная палитра. Клавиша `N` работает только на странице бэклога.
- Исключение задач в статусе Done из секции бэклога. Статус в M2 меняет только `add-issue-panel`, и правило отбора задач секции решит M3 вместе со спринтами.

## Decisions

### D1. Новый bounded context `issues`

```
apps/backend/src/modules/issues/
├── domain/
│   ├── issue.ts                 # агрегат Issue: create, restore, key(projectKey)
│   ├── issue.spec.ts
│   ├── issue-enums.ts           # IssueTypes, IssueStatuses, IssuePriorities
│   ├── issue-title.ts           # value object названия
│   ├── story-points.ts          # value object оценки по шкале
│   ├── backlog-rank.ts          # value object ранга (D4)
│   ├── backlog-rank.spec.ts
│   └── issues.errors.ts
├── application/
│   ├── ports/issue.repository.ts         # add, lastBacklogRank
│   ├── ports/issue-number-sequence.ts    # next(organizationId, projectId)
│   ├── ports/backlog.query.ts            # read model бэклога (D5)
│   └── use-cases/create-issue.use-case.ts, get-backlog.use-case.ts
├── infrastructure/
│   ├── prisma-issue.repository.ts, prisma-issue-number-sequence.ts
│   ├── prisma-backlog.query.ts, issue.mapper.ts
├── presentation/
│   ├── issues.controller.ts              # POST issues, GET backlog (D6)
│   ├── issue.mapper.ts                   # Issue и BacklogIssueView → контракт
│   └── issues-error.mapping.ts
├── testing/                              # InMemoryIssueRepository, FakeIssueNumberSequence, InMemoryBacklogQuery, anIssue()
└── issues.module.ts
```

- Задача является отдельным агрегатом со своим жизненным циклом: комментарии, история, блокировка и удаление следующих изменений M2 растут вокруг неё, а не вокруг проекта. Поэтому задачи не добавляются в контекст `projects`.
- `ProjectsModule` начинает экспортировать `ResolveProjectAccessUseCase`. `IssuesModule` импортирует `ProjectsModule` и `OrganizationsModule`, а `IssuesController` использует `@ProjectRoute()`, `@RequireProjectPermission(ProjectPermissions.EditIssues)` и `@CurrentProjectAccess()` из `projects/presentation`. Направление зависимостей `issues → projects → organizations` не создаёт цикла.
- Домен `issues` не импортирует домен `projects`. Use case получает примитивы `organizationId`, `projectId` и `projectKey` из `ResolvedProjectAccess`, который контроллер берёт из guard'а.
- Альтернатива с собственным guard'ом в `issues` отклонена: она дублировала бы порядок проверок «организация → проект → право» из `add-project-members`.

### D2. Агрегат `Issue`

```ts
enum IssueTypes { Epic = 'epic', Story = 'story', Task = 'task', Bug = 'bug' }
enum IssueStatuses { Backlog = 'backlog', Todo = 'todo', InProgress = 'in_progress', Review = 'review', Done = 'done' }
enum IssuePriorities { Urgent = 'urgent', High = 'high', Medium = 'medium', Low = 'low' }

class IssueTitle { static of(raw: string): IssueTitle }       // trim, 1..255, InvalidIssueTitleError
class StoryPoints { static readonly SCALE = [1, 2, 3, 5, 8, 13, 21]; static of(value: number): StoryPoints } // InvalidStoryPointsError

class Issue {
  static create(input: {
    id: string; organizationId: string; projectId: string; number: number;
    type: IssueTypes; title: IssueTitle; storyPoints: StoryPoints | null;
    reporterId: string; rank: BacklogRank;
  }): Issue                                   // status Backlog, priority Medium
  static restore(...): Issue
  key(projectKey: string): string             // `${projectKey}-${number}`
}
```

- `Issue.create` бросает `EpicCannotBeEstimatedError` для эпика с оценкой. Это бизнес-правило живёт только в домене, поэтому контракт не содержит `refine` для эпика, и ответ получает код `EPIC_CANNOT_BE_ESTIMATED`, а не общий код валидации.
- Статус и приоритет описываются полными перечислениями раздела 8 PRD, хотя создаётся только `backlog` и `medium`. Так `add-issue-panel` не меняет перечисления в базе.
- Номер хранится в задаче, а ключ строится из ключа проекта. Ключ проекта неизменяем (`projects`: «Формат ключа проекта»), поэтому ключ задачи тоже неизменяем.
- `reporterId` является идентификатором пользователя из `@CurrentUser()`, как `reporter_id → USER` в разделе 8 PRD.

### D3. Номер и ранг в одной транзакции

`CreateIssueUseCase` выполняется в `UnitOfWork.run`:

1. `number = await sequence.next(organizationId, projectId)`. Адаптер выполняет через `prisma.db.$queryRaw` один запрос `INSERT INTO issue_counters (project_id, organization_id, last_number) VALUES (..., 1) ON CONFLICT (project_id) DO UPDATE SET last_number = issue_counters.last_number + 1 RETURNING last_number`.
2. `last = await issues.lastBacklogRank(projectId)`, затем `rank = last ? BacklogRank.after(last) : BacklogRank.first()`.
3. `Issue.create(...)` и `issues.add(issue)`.

- Запрос шага 1 держит блокировку строки счётчика до конца транзакции, поэтому создания задач в одном проекте выполняются по очереди. При уровне `READ COMMITTED` шаг 2 второго запроса выполняется после фиксации первого и видит его ранг. Так одна блокировка защищает и номер, и место в конце бэклога.
- Номер не выдаётся повторно: счётчик только растёт, и будущее удаление задачи (ISS-10) его не уменьшает (бизнес-правило 12).
- Альтернатива `MAX(number) + 1` отклонена: она требует отдельной блокировки и повторно выдала бы номер после жёсткого удаления. Альтернатива со столбцом `projects.issue_counter` отклонена, потому что контекст `issues` не пишет в таблицы контекста `projects`.

### D4. Ранг `BacklogRank`

Ранг является строкой из символов `0-9a-z`, и ранги сравниваются по кодам символов.

```ts
class BacklogRank {
  static first(): BacklogRank                   // 'i00000'
  static after(rank: BacklogRank): BacklogRank
  static of(value: string): BacklogRank         // проверка алфавита, InvalidBacklogRankError
  compareTo(other: BacklogRank): number
  toString(): string
}
```

- `after(r)` читает первые шесть символов `r`, дополненные справа символом `0`, как число в системе счисления по основанию 36 и прибавляет шаг `36^3`. Если результат помещается в шесть символов, он записывается шестью символами с ведущими нулями. Иначе к `r` дописывается символ `i`. Оба результата больше `r`, а шаг оставляет между соседями место для рангов, которые вычислит `add-backlog-ranking`.
- От `i00000` до переполнения шести символов помещается около 23 тысяч задач, а дальше ранг растёт на один символ на задачу. Для MVP этого достаточно.
- Альтернатива с npm-пакетом `lexorank` отклонена: корзины и перебалансировка Jira в MVP не нужны, а домен остаётся без зависимостей.
- Сортировка в PostgreSQL зависит от правила сравнения базы, поэтому запросы по рангу выполняются через `$queryRaw` с `ORDER BY backlog_rank COLLATE "C", number`. `orderBy` Prisma для ранга не используется.

### D5. Чтение бэклога

Порт `BacklogQuery.backlogIssues(projectId): Promise<BacklogIssueView[]>` возвращает задачи проекта в порядке ранга (`BacklogIssueView { id, number, type, title, status, priority, storyPoints }`). `GetBacklogUseCase` строит из них список секций `[{ kind: BacklogSectionKinds.Backlog, issues }]`, а контроллер добавляет ключ каждой задачи из ключа проекта.

- В M2 секция бэклога содержит все задачи проекта, потому что спринтов и удаления ещё нет. Изменение, которое вводит `sprint_id` или `deleted_at`, добавит условие в этот запрос.
- Число задач и сумму оценок секции считает фронтенд (D8). Сервер не отдаёт итоги, потому что фронтенд должен обновлять их сразу после создания задачи, а `add-backlog-filters` будет считать сумму по отфильтрованному списку.
- Пагинации нет. Бэклог MVP содержит сотни задач, а виртуализация списка из раздела 19 PRD понадобится только при росте.

### D6. HTTP API и контракты

| Маршрут | Право | Тело | Ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `POST /api/organizations/:orgId/projects/:projectKey/issues` | `edit_issues` | `createIssueRequestSchema` | `201`, `issueSummarySchema` | `400`, `400 EPIC_CANNOT_BE_ESTIMATED`, `403 FORBIDDEN_PROJECT_ROLE`, `404 ORGANIZATION_NOT_FOUND`, `404 PROJECT_NOT_FOUND` |
| `GET /api/organizations/:orgId/projects/:projectKey/backlog` | `view` | — | `200`, `backlogResponseSchema` | `404 ORGANIZATION_NOT_FOUND`, `404 PROJECT_NOT_FOUND` |

Новая область `packages/contracts/src/issues/issues.ts`:

```ts
ISSUE_TYPES = ['epic', 'story', 'task', 'bug']; issueTypeSchema
ISSUE_STATUSES = ['backlog', 'todo', 'in_progress', 'review', 'done']; issueStatusSchema
ISSUE_PRIORITIES = ['urgent', 'high', 'medium', 'low']; issuePrioritySchema
STORY_POINTS_SCALE = [1, 2, 3, 5, 8, 13, 21]; storyPointsSchema   // только значения шкалы
ISSUE_TITLE_MAX = 255; issueTitleSchema = z.string().trim().min(1).max(ISSUE_TITLE_MAX)
createIssueRequestSchema = z.strictObject({ type: issueTypeSchema, title: issueTitleSchema,
                                            storyPoints: storyPointsSchema.nullable().optional() })
issueSummarySchema = z.object({ id: z.uuid(), key: z.string(), number: z.int().positive(), type, title,
                                status, priority, storyPoints: storyPointsSchema.nullable() })
BACKLOG_SECTION_KINDS = ['backlog']; backlogSectionKindSchema
backlogSectionSchema = z.object({ kind: backlogSectionKindSchema, issues: z.array(issueSummarySchema) })
backlogResponseSchema = z.object({ sections: z.array(backlogSectionSchema) })
ISSUE_ERROR_CODES = ['EPIC_CANNOT_BE_ESTIMATED']; issueErrorCodeSchema
```

- Тип в запросе обязателен. Тип Task по умолчанию задаёт разбор префиксов на фронтенде (D8), а API не угадывает тип.
- Изменения аддитивные: новая область, новые схемы и коды. Переименований и удалений полей нет.
- `InvalidIssueTitleError` и `InvalidStoryPointsError` дают `400` без кода, как `InvalidProjectNameError`. Их ловит уже схема контракта, а доменные ошибки защищают агрегат при вызове не из HTTP.

### D7. Модель данных

```
enum issue_type ('epic', 'story', 'task', 'bug')
enum issue_status ('backlog', 'todo', 'in_progress', 'review', 'done')
enum issue_priority ('urgent', 'high', 'medium', 'low')

issues
  id uuid PK
  organization_id uuid, project_id uuid   FK (organization_id, project_id) → projects (organization_id, id) ON DELETE CASCADE
  number int
  type issue_type
  title varchar(255)
  status issue_status
  priority issue_priority
  story_points int NULL
  reporter_id uuid → users (id)
  backlog_rank text
  created_at, updated_at timestamptz
  UNIQUE (project_id, number)
  UNIQUE (organization_id, id)            -- для составных FK следующих изменений, бизнес-правило 10
  INDEX (project_id, backlog_rank)

issue_counters
  project_id uuid PK
  organization_id uuid                    FK (organization_id, project_id) → projects ON DELETE CASCADE
  last_number int
```

- `UNIQUE (project_id, number)` страхует от повторного номера, даже если код счётчика ошибётся.
- Столбец `story_points` не ограничен `CHECK`: шкала является правилом домена и может расшириться настройкой проекта.

### D8. Фронтенд: слои FSD

| Слой | Слайс | Что внутри | Статус |
| --- | --- | --- | --- |
| app | — | `styles.css`: токены `--issue-epic`, `--issue-story`, `--issue-task`, `--issue-bug` для светлой и тёмной темы по разделу 15.2 PRD; пары в `theme-contrast.test.ts` | правка |
| pages | `project-backlog` | вместо заглушки рендерит виджет `BacklogSection` с правом `edit_issues` из `hasProjectPermission` | правка |
| widgets | `backlog-section` | заголовок «Бэклог» с итогами, список строк, скелетон, ошибка с «Повторить», пустое состояние, `QuickIssueInput` и клавиша `N` по праву | новый |
| features | `create-issue` | `parseQuickIssueInput(text)` в `model/`, `QuickIssueInput` в `ui/`, `useCreateIssueMutation` в `api/`, `useNewIssueHotkey(onOpen, enabled)` в `lib/` | новый |
| entities | `issue` | `issueKeys`, `backlogQuery(orgId, key)`, `sectionTotals(issues)`, `IssueTypeIcon`, `BacklogIssueRow`, подписи типов | новый |
| shared | `i18n` | новое пространство имён `backlog` в RU и EN, зарегистрированное в `resources.ts` как `projects` | правка |

```ts
type QuickIssueError = 'titleRequired' | 'titleTooLong' | 'storyPointsOutOfScale' | 'epicEstimate';
type QuickIssueParse =
  | { ok: true; value: { type: IssueType; title: string; storyPoints: StoryPoints | null } }
  | { ok: false; error: QuickIssueError };
function parseQuickIssueInput(text: string): QuickIssueParse;
```

- Разбор идёт по словам в начале текста. Слово `/epic`, `/story`, `/task` или `/bug` в любом регистре задаёт тип, слово из `#` и цифр задаёт оценку, и повтор того же префикса заменяет прежнее значение. Первое другое слово начинает название, и остаток текста от этого слова берётся без изменений, кроме обрезки пробелов по краям. Поэтому `#2.5` и `/docs` начинают название.
- Ошибки проверяются по порядку: пустое название, длина больше 255, оценка вне шкалы `STORY_POINTS_SCALE`, оценка эпика.
- `sectionTotals(issues)` возвращает `{ count, storyPoints }`: число всех задач и сумму непустых оценок. Эпики оценки не имеют, поэтому отдельного исключения не требуется.
- Мутация не добавляет оптимистичную строку. По `Enter` поле очищается сразу и остаётся в фокусе. Успех дописывает задачу из ответа в кэш `backlog(orgId, key)` и инвалидирует его, поэтому порядок совпадает с сервером, даже если два ответа пришли не по порядку. Ошибка показывает toast «Не удалось создать задачу» и возвращает текст в поле, если пользователь ещё ничего не ввёл. Ответ `403 FORBIDDEN_PROJECT_ROLE` дополнительно инвалидирует проект, потому что роль могла измениться.
- `useNewIssueHotkey` слушает `keydown` на `document` и срабатывает на `event.code === 'KeyN'` без `Ctrl`, `Meta`, `Alt` и `Shift`, если цель не является `input`, `textarea`, `select` или `contenteditable` и в документе нет открытого `[role="dialog"]` или `[role="alertdialog"]`. Проверка `code`, а не `key`, делает клавишу независимой от раскладки (на русской раскладке это «Т»). Обработчик вызывает `preventDefault`, чтобы буква не попала в открывшееся поле.

### D9. UX: экран бэклога

Отступы следуют сетке 4px, цвета берутся только из токенов, движение следует ADR 04.

```
1280px
+----------------------------------------------------------------------------+
| [TKT] Takt                                                          [☆]   |
| Бэклог | Настройки                                                         |
|----------------------------------------------------------------------------|
| Бэклог                                                  4 задачи · 8 SP    |
| [bug] Bug     TKT-1   Падает вход                                    [5]   |
| [bookmark] Story TKT-2 Онбординг                                           |
| [zap] Epic    TKT-3   Мобильное приложение                                 |
| + Создать задачу                                                           |
+----------------------------------------------------------------------------+

Поле открыто:
| [ Новая задача: /bug #5 Падает вход                                     ]  |
| /epic, /story, /task, /bug задают тип, #5 задаёт оценку. Esc закрывает.   |
| Оценка может быть 1, 2, 3, 5, 8, 13 или 21          (ошибка, если есть)    |

390px: строка переносит название под ключ, название типа скрыто визуально и остаётся доступным именем иконки.
```

- Секция является `<section>` с заголовком `h2` «Бэклог», а список является `<ol aria-label="Бэклог">`. Иконка типа берётся из Lucide по разделу 15.2 PRD (`zap`, `bookmark`, `check-square`, `bug`) и окрашена токеном типа, а рядом стоит название типа, поэтому тип передаётся не только цветом (NFR-A11Y-03).
- Оценка показывается `Badge` с доступным именем «Оценка: 5». Задача без оценки бейджа не имеет.
- Итоги заголовка: «{{count}} задача/задачи/задач · {{points}} SP» с плюрализацией i18next. В EN «1 issue · 3 SP», «4 issues · 8 SP».
- Пустое состояние находится внутри секции: «Бэклог пуст. Нажмите <kbd>N</kbd>, чтобы создать задачу» или «Бэклог пуст». Кнопка «Создать задачу» под ним остаётся видна пользователю с правом.
- Поле «Новая задача» имеет доступное имя «Новая задача», ошибка связана с ним через `aria-describedby` и `aria-invalid`. Подсказка о префиксах видна, пока поле открыто.
- Скелетон показывает пять строк, а секция в это время помечена `aria-busy="true"`. Ошибка загрузки показывается `Alert` «Не удалось загрузить бэклог» с кнопкой «Повторить».

### D10. Документы

- `apps/backend/CLAUDE.md`: в дерево модулей и описание контекстов добавить контекст `issues` (агрегат `Issue`, счётчик номеров `issue_counters`, ранг `BacklogRank`, правило «запросы по рангу сортируют `COLLATE "C"` через `$queryRaw`»), а в описание `projects` добавить экспорт `ResolveProjectAccessUseCase` для маршрутов других контекстов.

## Risks / Trade-offs

- [Блокировка строки счётчика выстраивает создания задач одного проекта в очередь] → транзакция короткая (три запроса), а проекты разных команд не мешают друг другу.
- [Правило сравнения базы может упорядочить ранги не по кодам символов] → все запросы по рангу явно используют `COLLATE "C"` (D4), а integration-тест адаптера проверяет порядок рангов разной длины.
- [Контекст `issues` зависит от presentation контекста `projects`] → зависимость явная через экспорт `ResolveProjectAccessUseCase` и однонаправленная, так же как `projects` зависит от guard'а `organizations`.
- [Удаление заглушки ломает тесты, которые её проверяют или рендерят маршрут `/backlog`] → задача 4.2 добавляет MSW-обработчик бэклога в пять фронтенд-тестов из раздела Context и меняет ожидания `project-layout.test.tsx`. E2E `projects.spec.ts` падает между группой 4 и задачей 6.3, поэтому группы выполняются без перерыва в порядке tasks.md.
- [Сумма оценок считается на клиенте и может разойтись с сервером] → сервер не хранит сумм, и клиент считает её по тем же задачам, которые показывает.
- [Секция содержит и задачи в статусе Done, если статус изменят в `add-issue-panel`] → правило отбора задач секции решит M3 вместе со спринтами (Non-Goals).

## Migration Plan

1. Миграция Prisma, созданная `db:migrate`, создаёт перечисления `issue_type`, `issue_status`, `issue_priority` и таблицы `issues` и `issue_counters`. Существующие данные не меняются.
2. Новых переменных окружения и сервисов нет.
3. Откат: удаление `IssuesModule` и маршрутов возвращает поведение `add-project-members`. Таблицы задач можно удалить обратной миграцией, на них никто не ссылается.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend unit» (чистая функция модели в Vitest), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| issues: Типы задачи | Недопустимый тип | contracts | `createIssueRequestSchema.safeParse` | контракты |
| issues: Название задачи | все сценарии | contracts | `createIssueRequestSchema.safeParse` | контракты |
| issues: Оценка задачи | все сценарии | contracts | `createIssueRequestSchema.safeParse`, `issueSummarySchema.safeParse` | контракты |
| backlog: Бэклог из секций | Бэклог нового проекта | contracts | `backlogResponseSchema.safeParse` | контракты |
| issues: Создание задачи | все сценарии | backend | `Issue.create`, `IssueTitle.of` | domain unit |
| issues: Типы задачи | Четыре типа | backend | `Issue.create` | domain unit |
| issues: Название задачи | все сценарии | backend | `IssueTitle.of` | domain unit |
| issues: Оценка задачи | все сценарии | backend | `StoryPoints.of` | domain unit |
| issues: Эпик без оценки | все сценарии | backend | `Issue.create` | domain unit |
| issues: Ключ задачи | Номера по порядку | backend | `Issue.key(projectKey)` | domain unit |
| backlog: Новая задача в конце бэклога | Порядок создания | backend | `BacklogRank.first`, `BacklogRank.after`, `compareTo` | domain unit |
| issues: Ключ задачи | Номера по порядку, Нумерация другого проекта | backend | `CreateIssueUseCase` на `FakeIssueNumberSequence` и `InMemoryIssueRepository` | use case unit |
| backlog: Новая задача в конце бэклога | Порядок создания | backend | `CreateIssueUseCase`, затем `GetBacklogUseCase` на in-memory адаптерах | use case unit |
| backlog: Бэклог из секций | Бэклог нового проекта, Задачи в секции | backend | `GetBacklogUseCase` на `InMemoryBacklogQuery` | use case unit |
| issues: Ключ задачи | Одновременное создание | backend | `PrismaIssueNumberSequence.next` и `PrismaIssueRepository` в двух параллельных `UnitOfWork.run` | backend integration |
| backlog: Новая задача в конце бэклога | все сценарии | backend | `PrismaIssueRepository.lastBacklogRank`, `PrismaBacklogQuery.backlogIssues` | backend integration |
| issues: Создание задачи, Типы задачи, Название задачи, Оценка задачи, Эпик без оценки, Ключ задачи | все сценарии | backend | `POST /api/organizations/:orgId/projects/:projectKey/issues` | backend integration |
| issues: Право создавать задачи | все сценарии | backend | `POST .../projects/:projectKey/issues` от Lead, Member, Owner вне проекта, неявного и явного Viewer, для `NOPE` | backend integration |
| backlog: Бэклог из секций, Новая задача в конце бэклога | все сценарии | backend | `GET /api/organizations/:orgId/projects/:projectKey/backlog` | backend integration |
| issues: Изоляция задач; backlog: Изоляция бэклога | все сценарии | backend | оба маршрута D6 в `tenant-isolation.int-spec.ts` | backend integration |
| backlog: Сумма оценок секции | Сумма с задачами без оценки | frontend | `sectionTotals(issues)` | frontend unit |
| backlog: Префиксы типа и оценки | все сценарии | frontend | `parseQuickIssueInput(text)` | frontend unit |
| backlog: Ошибки быстрого создания | все сценарии | frontend | `parseQuickIssueInput(text)` | frontend unit |
| backlog: Экран бэклога | все сценарии | frontend | `ProjectBacklogPage` по `/o/acme/p/TKT/backlog` | frontend component |
| projects: Страница проекта | Открытие проекта | frontend | маршрут `/o/acme/p/TKT` (`ProjectLayout`, `ProjectBacklogPage`) | frontend component |
| backlog: Пустой бэклог | все сценарии | frontend | `BacklogSection` с правом и без права `edit_issues` | frontend component |
| backlog: Создание по праву | Viewer видит бэклог без создания | frontend | `BacklogSection` без права `edit_issues` | frontend component |
| backlog: Сумма оценок секции | все сценарии | frontend | заголовок `BacklogSection` до и после создания | frontend component |
| backlog: Быстрое создание задачи | все сценарии | frontend | `QuickIssueInput` внутри `BacklogSection` | frontend component |
| backlog: Ошибки быстрого создания | Оценка вне шкалы, Оценка эпика | frontend | `QuickIssueInput`: текст ошибки под полем и отсутствие запроса | frontend component |
| backlog: Клавиша N на бэклоге | все сценарии | frontend | `BacklogSection` и `useNewIssueHotkey` через `user.keyboard` | frontend component |
| backlog: Пустой бэклог, Клавиша N на бэклоге, Быстрое создание задачи, Префиксы типа и оценки, Сумма оценок секции, Ошибки быстрого создания | Пустой бэклог у Lead, N открывает поле, Создание по Enter, Тип и оценка, Без префиксов, Сумма после создания, Оценка вне шкалы | e2e | Lead открывает пустой бэклог, нажимает `N`, создаёт задачи с префиксами и без, видит ошибку оценки, суммы и порядок после перезагрузки | e2e |
| backlog: Создание по праву, Пустой бэклог, Клавиша N на бэклоге; issues: Право создавать задачи | Viewer видит бэклог без создания, N у Viewer, Неявный Viewer | e2e | неявный Viewer открывает бэклог с задачами и не может создать задачу | e2e |
| projects: Страница проекта | Открытие проекта | e2e | `projects.spec.ts`: открытие проекта показывает секцию «Бэклог» | e2e |
| issues: Изоляция задач; backlog: Изоляция бэклога | Создание в чужой организации, Бэклог чужой организации | e2e | запросы бэклога и создания задачи чужой организации через API | e2e |
| backlog: Экран бэклога | Строки бэклога | e2e | `responsive.spec.ts`: бэклог с задачами на 390, 768 и 1280 px без горизонтальной прокрутки | e2e |

Сценарии без e2e (одновременное создание, недопустимые тип и название, эпик через API, Member и Owner через API, `Esc`, ошибка сервера, неизвестный префикс, `N` с модификатором, скелетон и ошибка загрузки) проверяются domain, integration и компонентными тестами. Гонку нельзя надёжно воспроизвести в браузере, ошибку сервера и загрузку e2e не может вызвать без подмены бэкенда, а остальные сценарии являются вариантами одного разбора или одного маршрута и не являются отдельными пользовательскими путями.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Какой тип получает задача, если в тексте строки нет префикса типа? | Task: интерфейс говорит «Создать задачу», и тип «Задача» совпадает со словом, которое видит пользователь; скрытого состояния нет. Ответ помечен как предварительный (needs-review), потому что PRD тип по умолчанию не задаёт. | координатор |
| 2 | Какие значения оценки принимает префикс `#N`? | Только 1, 2, 3, 5, 8, 13, 21 (шкала `fibonacci` из раздела 8 PRD). Другое значение показывает ошибку под полем и ничего не создаёт, API отвечает `400`. Будущая настройка шкалы может расширить список. | координатор |
| 3 | Как эпики показываются в секции бэклога? | Как обычные строки бэклога, но эпику нельзя поставить оценку (`/epic #5` даёт ошибку под полем, API отвечает `400`), поэтому эпик не добавляет к сумме и не даёт двойного учёта с дочерними задачами (бизнес-правила 13 и 14). | координатор |
| 4 | Входит ли в изменение клавиша `N` из подсказки пустого бэклога? | Да, только на странице бэклога: `N` без модификаторов вне текстового поля открывает и фокусирует поле создания у пользователя с правом `edit_issues`. Viewer видит «Бэклог пуст» без подсказки. Глобальные хоткеи раздела 14.4 остаются за рамками M2. | координатор |
| 5 | Где в тексте строки распознаются префиксы? | Только в начале текста, в любом порядке и без учёта регистра; первое другое слово начинает название, и дальше `#1` или `/bug` остаются частью названия (D8). Так требование BKL-02 называет их префиксами, и название вроде «Поддержка #1 клиента» не теряет текст. | своё допущение |
| 6 | Где разбираются префиксы: на клиенте или на сервере? | На клиенте чистой функцией `parseQuickIssueInput`, а API принимает тип, название и оценку отдельными полями и требует тип (D6, D8). | своё допущение |
| 7 | Какие статус и приоритет получает новая задача? | Статус `backlog` и приоритет `medium`, автор равен текущему пользователю (D2). | своё допущение |
| 8 | Какие задачи входят в секцию бэклога в M2? | Все задачи проекта, потому что спринтов и удаления ещё нет; правило отбора задач секции по статусу решит M3 (D5, Non-Goals). | своё допущение |
| 9 | Кто считает число задач и сумму оценок секции? | Фронтенд по задачам, которые показывает; сервер итогов не отдаёт (D5). | своё допущение |
| 10 | Как реализуется LexoRank? | Собственный value object `BacklogRank` с рангами из `0-9a-z`, `first()` и `after()` с шагом `36^3` и сортировкой `COLLATE "C"`; ранг между соседями добавит `add-backlog-ranking` (D4). | своё допущение |
| 11 | Как выдаётся номер задачи без гонок? | Таблица `issue_counters` и атомарный `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, блокировка которого защищает и ранг в конце бэклога (D3). | своё допущение |
| 12 | Отдельный контекст или часть `projects`? | Отдельный bounded context `issues`, который использует проверку доступа `projects` через экспортированный `ResolveProjectAccessUseCase` (D1). | своё допущение |
| 13 | Добавлять ли оптимистичную строку при создании? | Нет: поле очищается сразу, задача из ответа дописывается в кэш, а ошибка возвращает текст в поле и показывает toast (D8). | своё допущение |
| 14 | Нужна ли пагинация бэклога? | Нет, в MVP бэклог отдаётся целиком (D5). | своё допущение |
| 15 | Кликабельны ли строки бэклога? | Нет, карточку задачи откроет `add-issue-panel`. | своё допущение |
