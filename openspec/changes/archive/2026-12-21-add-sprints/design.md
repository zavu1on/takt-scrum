# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/sprints/spec.md` и `specs/backlog/spec.md`. Здесь собрано только то, что определяет подход.

- Спринтов в коде нет. В `schema.prisma` нет модели спринта, а у `Project` есть `defaultSprintDays`, который агрегат `Project` отдаёт как `sprintLength`. Организация хранит `timezone` (IANA), и контекст `projects` уже читает настройки организации через `GetOrganizationUseCase` (адаптер `OrganizationsProjectCreationSettings`).
- Права уже есть: `ProjectPermissions.ManageSprints` выдаётся Lead и Member со скрам-ролью Scrum Master или Product Owner (`project-access.ts`). Маршрут проекта помечается `@ProjectRoute()` и `@RequireProjectPermission(...)`, guard проверяет организацию, проект и право именно в этом порядке и кладёт в запрос `ResolvedProjectAccess` с агрегатом `Project`.
- Бэклог отдаёт контекст `issues`: `GET organizations/:orgId/projects/:projectKey/backlog` вызывает `GetBacklogUseCase`, который возвращает одну секцию `BacklogSectionKinds.Backlog`, а `toBacklogResponse` (`presentation/issue.mapper.ts`) строит тело по `backlogResponseSchema`. В контракте `BACKLOG_SECTION_KINDS = ['backlog']`, и тест `issues.test.ts` проверяет, что секция `sprint` отклоняется.
- Номер задачи выдаёт таблица `issue_counters` через `INSERT ... ON CONFLICT ... RETURNING`, и блокировка строки счётчика выстраивает создания в очередь. Спринты повторяют этот приём.
- Фронтенд. Страница `pages/project-backlog` рендерит виджет `widgets/backlog-section`, который берёт из кэша `backlogQuery` секцию `kind === 'backlog'`. Кэш бэклога правят мутации `create-issue` (`withIssue`), `edit-issue`, `rank-issue` и `delete-issue` через `backlog.sections.map(...)`, а `block-issue-form` и `epic-picker` читают задачи из всех секций. Тестовые хелперы `makeIssue` и `backlogIs` лежат в `src/test/issues.ts`. В `shared/ui` есть `dialog`, `input`, `field`, `button`, `skeleton`, `alert` и `expandable` (анимация высоты с `inert`). Заголовок секции строится через `sectionTotals` и ключ `backlog:totals`.
- E2E: фикстуры `createProject`, `addProjectMember` (со скрам-ролью) и `inviteMembers` в `e2e/fixtures/index.ts`, сценарии бэклога в `tests/backlog*.spec.ts`.

## Goals / Non-Goals

**Goals:**

- Ввести bounded context `sprints` с агрегатом `Sprint`, на который опираются следующие изменения M3 (планирование, старт, история скоупа, доска, завершение).
- Держать правило дат по умолчанию в домене, чтобы его проверяли документирующие тесты без базы и часов.
- Сохранить JSON секции `backlog` прежним, чтобы старые проверки бэклога остались зелёными.

**Non-Goals:**

- Перенос задач в спринт и обратно, `ISSUE.sprint_id`, таблица `SPRINT_ISSUE`, velocity и предупреждение о перегрузке: это `add-sprint-planning`.
- Цель, старт, активный спринт, завершение и его секция в бэклоге: это `add-sprint-start` и следующие изменения.
- Редактирование и удаление запланированного спринта (решение 4).
- Поле «Спринт» в карточке задачи: `issueDetailSchema.sprint` остаётся `z.null()` до `add-sprint-planning`.
- Отдельный список спринтов проекта `GET .../sprints`: он появится вместе с историей спринтов (`add-sprint-history`).
- Сохранение свёрнутого состояния секции между открытиями экрана.

## Decisions

### D1. Контракт спринта

Новый модуль `packages/contracts/src/sprints/sprints.ts`, реэкспорт из `src/index.ts`:

```ts
export const SPRINT_STATUSES = ['planned', 'active', 'completed'] as const;
export const sprintStatusSchema = z.enum(SPRINT_STATUSES);
export const SPRINT_NAME_MAX = 64;
export const sprintNameSchema = z.string().trim().min(1).max(SPRINT_NAME_MAX);
/** A calendar day `YYYY-MM-DD` in the organization time zone. */
export const sprintDateSchema = z.iso.date();

export const sprintSchema = z.object({
  id: z.uuid(),
  number: z.int().positive(),
  name: z.string(),
  status: sprintStatusSchema,
  startDate: sprintDateSchema,
  endDate: sprintDateSchema,
});

/** ISO dates compare as strings, so the end may not sort before the start. */
export const createSprintRequestSchema = z
  .strictObject({ name: sprintNameSchema, startDate: sprintDateSchema, endDate: sprintDateSchema })
  .refine((body) => body.endDate >= body.startDate, {
    path: ['endDate'],
    message: 'The end date must not be before the start date',
  });

export const sprintDefaultsResponseSchema = z.object({
  number: z.int().positive(),
  startDate: sprintDateSchema,
  endDate: sprintDateSchema,
});

export const SPRINT_ERROR_CODES = ['SPRINT_ENDS_BEFORE_START'] as const;
```

- Все три поля запроса обязательны. Диалог всегда отправляет то, что видит пользователь, а значения по умолчанию приходят отдельным `GET`. Альтернатива с необязательными полями и подстановкой на сервере отклонена: она добавляет частичные случаи (только начало, только конец), которых нет в спеке.
- Значения по умолчанию не содержат имени. Имя «Спринт N» собирает фронтенд из `number` через i18n, потому что интерфейс двуязычный, а в базе хранится то имя, которое подтвердил пользователь.

### D2. Секция спринта в бэклоге

В `packages/contracts/src/issues/issues.ts`:

```ts
export const BACKLOG_SECTION_KINDS = ['sprint', 'backlog'] as const;

export const sprintBacklogSectionSchema = z.object({
  kind: z.literal('sprint'),
  sprint: sprintSchema,
  issues: z.array(backlogIssueSchema),
});
export const productBacklogSectionSchema = z.object({
  kind: z.literal('backlog'),
  issues: z.array(backlogIssueSchema),
});
export const backlogSectionSchema = z.discriminatedUnion('kind', [
  sprintBacklogSectionSchema,
  productBacklogSectionSchema,
]);
```

- JSON секции `backlog` не меняется. Тип `BacklogSection` становится объединением, поэтому меняются места, которые строят секции или полагаются на одну форму:
  - контракты: тест «rejects kind sprint» в `issues.test.ts` заменяется проверкой секции `sprint` с данными спринта и отказом секции `sprint` без `sprint`;
  - бэкенд: тип `BacklogSection` в `application/use-cases/backlog-section.ts` и `toBacklogResponse` в `presentation/issue.mapper.ts`;
  - фронтенд: хелперы `backlogIs` и `makeIssue` в `src/test/issues.ts` (появляется хелпер секции спринта), `withIssue` в `features/create-issue`, а также `features/edit-issue`, `features/rank-issue` и `features/delete-issue`, если `{ ...section, issues }` не проходит проверку типов. Поиск `kind === 'backlog'` в `widgets/backlog-section` продолжает работать.
- Альтернатива отдельного `GET .../sprints` отклонена решением координатора (вопрос 5): модель секций M2 сделана для спринтов, и `add-sprint-planning` переносит задачи между секциями одного ответа.

### D3. Bounded context `sprints`: домен

`apps/backend/src/modules/sprints/domain/`:

- `CalendarDate` — value object дня без времени. `CalendarDate.parse('2027-01-04')` проверяет формат и существование дня, `CalendarDate.todayIn(timeZone, now)` берёт день через `Intl.DateTimeFormat('en-CA', { timeZone })`, а `addDays(n)`, `isBefore(other)` и `toString()` работают через UTC-полночь, поэтому переход на летнее время не сдвигает день.
- `SprintName` — value object: обрезка пробелов и длина от 1 до 64, иначе `InvalidSprintNameError`.
- `SprintPeriod` — value object из `start` и `end`. Конструктор бросает `SprintEndsBeforeStartError`, если конец раньше начала, а начало и конец в один день допустимы. Фабрика правила SPR-01:

  ```ts
  /** The default period: the day after the latest end, but never before today; the last day belongs to the sprint. */
  static following(latestEnd: CalendarDate | null, today: CalendarDate, lengthDays: number): SprintPeriod
  ```

- `SprintStatuses { Planned, Active, Completed }` — enum.
- `Sprint` — агрегат: `Sprint.plan({ id, organizationId, projectId, number, name, period })` создаёт спринт в статусе `Planned`, `Sprint.restore(state)` восстанавливает его из базы. Геттеры отдают поля, методов перехода в этом изменении нет.
- Домен `sprints` не импортирует домен `projects`: длительность спринта приходит в use case числом из `ResolvedProjectAccess.project.sprintLength`.

### D4. Bounded context `sprints`: приложение, хранение и маршруты

- Порты: `SprintRepository` (`add(sprint)`, `latestEndDate(projectId)`, `listPlanned(projectId)` в порядке `start_date, number`), `SprintNumberSequence` (`next(organizationId, projectId)` для создания, `peek(projectId)` для значений по умолчанию), `OrganizationTimeZone` (`of(organizationId, membershipId)`) и `Clock`.
- Use case'ы: `GetSprintDefaultsUseCase` (номер из `peek`, период из `SprintPeriod.following` по `latestEndDate`, сегодняшнему дню организации и длительности проекта), `PlanSprintUseCase` (внутри `unitOfWork.run` берёт номер через `next`, создаёт `Sprint.plan` и сохраняет его) и `ListPlannedSprintsUseCase`, который `SprintsModule` экспортирует для бэклога.
- Prisma: модель `Sprint` → таблица `sprints` со всеми полями SPRINT из §8.3 PRD (`id`, `organization_id`, `project_id`, `number`, `name varchar(64)`, `goal text NULL`, `status sprint_status DEFAULT 'planned'`, `start_date date`, `end_date date`, `started_at`, `completed_at`, `committed_points`, `completed_points`, `created_at`, `updated_at`), `UNIQUE (project_id, number)`, индекс `(project_id, start_date)` и внешний ключ `(organization_id, project_id)` на `projects` с каскадом, как у `issue_counters`. Модель `SprintCounter` → `sprint_counters (project_id PK, organization_id, last_number)`. Миграция `add_sprints` создаётся через `db:migrate`. Поля старта и завершения остаются `NULL` до изменений 3 и 8, чтобы те не меняли таблицу.
- `PrismaSprintNumberSequence.next` выполняет `INSERT INTO sprint_counters ... ON CONFLICT (project_id) DO UPDATE SET last_number = sprint_counters.last_number + 1 RETURNING last_number`. Блокировка строки счётчика держится до конца транзакции, поэтому одновременные создания получают разные номера. `peek` читает `last_number + 1` без блокировки. Создание спринта не трогает строки задач и проекта, поэтому порядок блокировок контекста `issues` не меняется.
- Дата `@db.Date` приходит из Prisma как `Date` в UTC-полночь, и маппер переводит её в `CalendarDate` через `toISOString().slice(0, 10)`.
- `OrganizationsTimeZone` — адаптер порта над `GetOrganizationUseCase`, как `OrganizationsProjectCreationSettings`.
- `SprintsController` на `organizations/:orgId/projects/:projectKey/sprints` с `@ProjectRoute()`: `GET defaults` и `POST` (статус `201`), оба с `@RequireProjectPermission(ProjectPermissions.ManageSprints)`. Тело валидирует `createSprintRequestSchema`, поэтому неверные поля дают `400` до use case'а. Доменные ошибки `InvalidSprintNameError` и `SprintEndsBeforeStartError` всё равно переводятся в `400` (вторая с кодом `SPRINT_ENDS_BEFORE_START`) через `sprints-error.mapping.ts`, потому что домен защищает инвариант сам.
- `SprintsModule` импортирует `OrganizationsModule` и `ProjectsModule` и подключается в `app.module.ts`. Оба маршрута добавляются в `ROUTES` теста `tenant-isolation.int-spec.ts`.

### D5. Секции спринтов в бэклоге на бэкенде

- В контексте `issues` появляется порт `BacklogSprints` с методом `plannedSprints(projectId): Promise<PlannedSprintView[]>` (`id`, `number`, `name`, `status`, `startDate`, `endDate` строками). Адаптер `SprintsBacklogSprints` вызывает `ListPlannedSprintsUseCase`, а `IssuesModule` импортирует `SprintsModule`. Для юнит-тестов есть `testing/fake-backlog-sprints.ts`.
- `GetBacklogUseCase` возвращает `[...sprintSections, backlogSection]`, где секция спринта несёт вид, данные спринта и пустой список задач. `BacklogSectionKinds` получает `Sprint`, а тип `BacklogSection` становится объединением двух интерфейсов.
- Списки задач спринтов пусты, потому что у задачи ещё нет `sprint_id`. `add-sprint-planning` наполнит их из задач, и секция `backlog` начнёт исключать задачи спринтов.
- Альтернатива читать таблицу `sprints` прямо из `PrismaBacklogQuery` отклонена правилом контекстов: контекст не читает чужие таблицы.

### D6. Фронтенд

- `entities/sprint`: `sprintKeys` (фабрика ключей), `sprintDefaultsQuery(organizationId, projectKey)` по `sprintDefaultsResponseSchema` и функция модели `formatSprintDates(startDate, endDate, locale)`. Она вызывает `Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatRange(...)`, и `timeZone: 'UTC'` не даёт дню сдвинуться, потому что дата спринта является календарным днём, а не моментом времени.
- `features/create-sprint`:
  - `model/create-sprint-form.ts` строит схему формы на `sprintNameSchema` и `sprintDateSchema` с ключами сообщений `sprints:form.errors.nameRequired`, `nameTooLong` и `endBeforeStart`; проверка «конец не раньше начала» висит на поле `endDate`;
  - `api/use-create-sprint-mutation.ts` отправляет `POST`, вставляет секцию нового спринта в кэш бэклога перед секцией `backlog` в порядке даты начала и номера и инвалидирует бэклог и значения по умолчанию;
  - `ui/create-sprint-button.tsx` с кнопкой «Создать спринт» и `ui/create-sprint-dialog.tsx` с полями «Название» (`Input`), «Начало» и «Конец» (`Input type="date"`). Пока значения по умолчанию грузятся, поля показывают скелетон, а «Создать» заблокирована; ошибка загрузки показывает сообщение с кнопкой «Повторить». После загрузки форма получает `name = t('sprints:defaultName', { number })` и даты. Ошибка сервера показывает `Alert` «Не удалось создать спринт» внутри диалога, а форма сохраняет значения.
- `widgets/planned-sprint-sections`: виджет `PlannedSprintSections({ organizationId, projectKey, canManageSprints })` читает тот же `backlogQuery`, рендерит строку с `CreateSprintButton` при `canManageSprints` и по `section` с `aria-labelledby` на каждую секцию `kind === 'sprint'` в порядке ответа. Заголовок является кнопкой с `aria-expanded` и `aria-controls`, внутри которой название, `formatSprintDates` и итоги через `sectionTotals` и ключ `backlog:totals`. Содержимое лежит в `Expandable`, а пустая секция показывает «В спринте пока нет задач». Состояние свёрнутости хранится в `useState` по идентификатору спринта и по умолчанию развёрнуто. Во время загрузки и при ошибке виджет ничего не рендерит, кроме кнопки, потому что скелетон и «Повторить» уже показывает `BacklogSection` по тому же запросу.
- `pages/project-backlog` рендерит `PlannedSprintSections` над `BacklogSection` и передаёт `canManageSprints = hasProjectPermission(project, 'manage_sprints')`.
- Новый словарь `sprints` в `shared/i18n/locales/{ru,en}/sprints.json` регистрируется в `resources.ts`: `defaultName` («Спринт {{number}}» / «Sprint {{number}}»), `create.button`, `create.title` («Новый спринт»), поля, `create.submit`, `create.cancel`, `create.failed`, `create.defaultsFailed`, `form.errors.*` и `section.empty`.
- Фичи не импортируют друг друга: виджет компонует `features/create-sprint` и `entities/sprint`, а итоги берёт из `entities/issue`.

### D7. E2E

- Новый `tests/sprints.spec.ts`. Даты по умолчанию считает сервер по своим часам, поэтому `page.clock` здесь не помогает: он двигает только часы браузера. Тест читает `timezone` организации из ответа API, вычисляет сегодняшний день в этом поясе через `Intl.DateTimeFormat('en-CA', { timeZone })` и сравнивает с ним предзаполненное начало, а остальные даты проверяет относительно него (конец равен началу плюс 13 дней, начало второго спринта равно следующему дню после конца первого). Окно гонки около полуночи равно времени одного теста, и это приемлемо.
- Права проверяются e2e только для Scrum Master, потому что это путь через весь стек, которого нет у Lead. Developer и Viewer покрыты компонентными тестами страницы и integration-тестами маршрута.

## Test seams

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| sprints: Поля спринта | Конец раньше начала, Спринт из одного дня, Пустое название, Название с пробелами по краям | contracts | `createSprintRequestSchema`, `sprintSchema`, `sprintDefaultsResponseSchema` | contracts unit |
| backlog: Бэклог из секций | Данные спринта в секции, Бэклог нового проекта | contracts | `backlogSectionSchema`, `backlogResponseSchema` | contracts unit |
| sprints: Значения по умолчанию для нового спринта | Проект без спринтов, Следующий спринт после предыдущего, Предыдущий спринт закончился в прошлом, Длительность спринта проекта, Сегодня по часовому поясу организации | backend | `SprintPeriod.following`, `CalendarDate.todayIn` | domain unit |
| sprints: Поля спринта | Конец раньше начала, Спринт из одного дня, Пустое название, Название с пробелами по краям | backend | `SprintPeriod`, `SprintName`, `Sprint.plan` | domain unit |
| sprints: Создание запланированного спринта | Первый спринт проекта, Номера идут по порядку | backend | `Sprint.plan`; `PlanSprintUseCase.execute` на in-memory адаптерах | domain unit, use case unit |
| sprints: Значения по умолчанию для нового спринта | Самая поздняя дата конца, Следующий спринт после предыдущего, Сегодня по часовому поясу организации | backend | `GetSprintDefaultsUseCase.execute` на in-memory адаптерах с `FixedClock` | use case unit |
| sprints: Создание запланированного спринта | Одновременное создание, Номера идут по порядку | backend | `PrismaSprintNumberSequence.next`, `PrismaSprintRepository` | backend integration |
| sprints: Значения по умолчанию для нового спринта | Самая поздняя дата конца | backend | `PrismaSprintRepository.latestEndDate` | backend integration |
| sprints: Создание запланированного спринта | Первый спринт проекта, Номера идут по порядку | backend | `POST .../sprints` | backend integration |
| sprints: Значения по умолчанию для нового спринта | Проект без спринтов, Следующий спринт после предыдущего, Длительность спринта проекта | backend | `GET .../sprints/defaults` | backend integration |
| sprints: Поля спринта | Конец раньше начала, Спринт из одного дня, Пустое название, Даты в прошлом и пересечение | backend | `POST .../sprints` | backend integration |
| sprints: Право создавать спринт | Member со скрам-ролью Scrum Master, Member со скрам-ролью Product Owner, Member со скрам-ролью Developer, Участник организации вне проекта, Owner вне проекта | backend | `POST .../sprints`, `GET .../sprints/defaults` | backend integration |
| sprints: Изоляция спринтов | Спринт в чужой организации, Проект другой организации в адресе | backend | `tenant-isolation.int-spec.ts`; `POST .../sprints` | backend integration |
| backlog: Бэклог из секций | Секции запланированных спринтов перед бэклогом, Бэклог нового проекта | backend | `GetBacklogUseCase.execute` с `FakeBacklogSprints` | use case unit |
| backlog: Бэклог из секций | Данные спринта в секции, Секции запланированных спринтов перед бэклогом, Спринты другого проекта, Viewer читает бэклог | backend | `GET .../backlog` после `POST .../sprints` | backend integration |
| backlog: Бэклог из секций | Секции запланированных спринтов перед бэклогом | frontend | `useCreateIssueMutation` и правка кэша в `edit-issue`, `rank-issue`, `delete-issue` с секцией спринта в кэше | frontend unit, frontend component |
| sprints: Секции запланированных спринтов | Пустой спринт над бэклогом | frontend | `formatSprintDates` | frontend unit |
| sprints: Ошибки диалога «Новый спринт» | Конец раньше начала в диалоге, Пустое название в диалоге | frontend | схема формы `create-sprint-form`; `CreateSprintDialog` | frontend unit, frontend component |
| sprints: Диалог «Новый спринт» | Значения по умолчанию в диалоге, Создание с изменённым названием, Отмена | frontend | `CreateSprintButton` с MSW | frontend component |
| sprints: Ошибки диалога «Новый спринт» | Ошибка сервера | frontend | `CreateSprintButton` с MSW | frontend component |
| sprints: Секции запланированных спринтов | Пустой спринт над бэклогом, Порядок секций, Viewer видит секции спринтов, Бэклог без спринтов | frontend | `PlannedSprintSections` | frontend component |
| sprints: Сворачивание секции спринта | Свернуть секцию, Развернуть секцию, Секция после перезагрузки | frontend | `PlannedSprintSections` (перезагрузка как повторный рендер) | frontend component |
| sprints: Кнопка создания спринта по праву | Lead видит кнопку, Scrum Master видит кнопку, Developer не видит кнопку, Viewer не видит кнопку | frontend | `ProjectBacklogPage` с ответом проекта по роли | frontend component |
| sprints: Диалог «Новый спринт» | Значения по умолчанию в диалоге, Создание с изменённым названием | e2e | путь Анны: два спринта через диалог на странице бэклога | e2e |
| sprints: Секции запланированных спринтов, Сворачивание секции спринта | Пустой спринт над бэклогом, Свернуть секцию, Развернуть секцию, Секция после перезагрузки | e2e | путь Анны на странице бэклога | e2e |
| sprints: Право создавать спринт, Кнопка создания спринта по праву | Member со скрам-ролью Scrum Master, Scrum Master видит кнопку | e2e | путь Веры со скрам-ролью Scrum Master | e2e |

Сценарии «Порядок секций», «Developer не видит кнопку» и «Viewer не видит кнопку» не получают отдельного e2e: порядок задаёт сервер и проверяет integration-тест, а видимость кнопки по праву проверяют компонентный тест страницы и integration-тест маршрута, и e2e не добавил бы к ним новых слоёв стека.

## Risks / Trade-offs

- [Два пользователя открыли диалог одновременно и получили одно имя «Спринт 3»] → Номера всё равно разные, потому что их выдаёт счётчик при создании, а имя является свободным текстом. Второй спринт получит номер 4 и имя «Спринт 3», которое можно будет поправить, когда появится редактирование.
- [Ошибочно созданный спринт нельзя удалить] → Это осознанное сужение (решение 4, needs-review). Пустой запланированный спринт ничего не ломает, а удаление добавит отдельное изменение.
- [Контракт секции стал объединением, и сборка фронтенда ломается в нескольких местах] → Места перечислены в D2. Группа фронтенда 5 начинается с перевода кэша и тестовых хелперов, чтобы остальные группы работали на зелёной базе.
- [`IssuesModule` теперь зависит от `SprintsModule`] → Если `add-sprint-planning` понадобится обратная зависимость (спринту нужны задачи), её нужно оформить портом `sprints` с адаптером над экспортированным use case'ом `issues` и `forwardRef` либо держать членство задачи в спринте в контексте `issues`. Решение принимается в design `add-sprint-planning`.
- [Сегодняшний день считается по часовому поясу организации, а не пользователя] → Так требует правило 21 §12 PRD. Пользователь в другом поясе может увидеть начало «завтра» или «вчера» относительно своего календаря.
- [E2E зависит от часов машины около полуночи] → Тест сравнивает только начало первого спринта с сегодняшним днём, остальные даты относительны.

## Migration Plan

Миграция `add_sprints` только добавляет тип `sprint_status` и таблицы `sprints` и `sprint_counters`, существующие данные не меняются. Контракты собираются первыми, затем бэкенд (миграция, контекст `sprints`, секции в бэклоге) и фронтенд. Откат сводится к откату коммитов и удалению двух таблиц и типа.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Как пользователь создаёт спринт на экране бэклога? | Кнопка «Создать спринт» открывает диалог с полями «Название», «Начало» и «Конец», заполненными значениями по умолчанию; пользователь может их изменить и подтверждает создание. | Координатор (consistent, SPR-01: значение по умолчанию подразумевает возможность изменить) |
| 2 | Какое начало по умолчанию, если спринтов нет или следующий день после конца предыдущего уже в прошлом? | Начало равно `max(сегодня, конец предыдущего + 1)`, сегодня считается в часовом поясе организации; конец равен началу плюс `defaultSprintDays` минус один день. | Координатор (consistent, правило 21 §12 PRD) |
| 3 | Какие проверки дат при создании запланированного спринта? | Только «конец не раньше начала», иначе `400`; прошлые даты и пересечение с другими спринтами разрешены, потому что диалог старта спросит даты снова. | Координатор (provisional, needs review) |
| 4 | Входит ли в изменение редактирование и удаление запланированного спринта? | Нет, только создание (SPR-01). | Координатор (provisional, needs review) |
| 5 | Как экран бэклога получает запланированные спринты? | `GET .../backlog` отдаёт их секциями вида `sprint` перед единственной секцией `backlog`; дельта меняет требование «Бэклог из секций». | Координатор (consistent) |
| 6 | Что считать «предыдущим спринтом» для даты по умолчанию? | Спринт проекта с самой поздней датой конца, а не с наибольшим номером, чтобы даты по умолчанию не пересекались с уже запланированными. | Собственное допущение |
| 7 | Какие ограничения у названия спринта? | От 1 до 64 символов после обрезки пробелов, уникальность не требуется: спринт однозначно задаёт номер. | Собственное допущение |
| 8 | Где собирается имя «Спринт N»? | На фронтенде из номера через i18n («Спринт N» / «Sprint N»); сервер отдаёт номер и даты, а хранит подтверждённое пользователем имя. | Собственное допущение |
| 9 | Как выдаётся номер спринта? | Счётчиком `sprint_counters` по образцу `issue_counters`; номер не переиспользуется. | Собственное допущение |
| 10 | Кто может запрашивать значения по умолчанию? | Только пользователь с `manage_sprints`, потому что они нужны только диалогу создания. | Собственное допущение |
| 11 | В каком порядке идут секции спринтов? | По дате начала, при равных датах по номеру. | Собственное допущение |
| 12 | Как выглядит секция спринта без задач и её заголовок? | Заголовок с названием, датами (`formatRange`, например «4–17 янв.») и «0 задач · 0 SP» в формате секции «Бэклог»; тело «В спринте пока нет задач». | Собственное допущение |
| 13 | Сохраняется ли свёрнутое состояние секции? | Нет, секция открывается развёрнутой при каждом открытии экрана. | Собственное допущение |
| 14 | Создаёт ли миграция все столбцы SPRINT из §8.3 PRD? | Да, столбцы цели, старта, завершения и снапшотов создаются сразу и остаются `NULL`, чтобы изменения 3 и 8 не меняли таблицу; `SPRINT_ISSUE` не создаётся. | Собственное допущение |
| 15 | Почему e2e не использует `page.clock` для дат спринта? | Даты по умолчанию считает сервер по своим часам; тест сравнивает их с сегодняшним днём в поясе организации и проверяет остальные даты относительно него. | Собственное допущение |
