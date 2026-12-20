# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/`. Здесь собрано только то, что определяет подход.

- Бэкенд содержит контексты `profile` и `organizations`. `OrganizationsModule` экспортирует `OrganizationAccessGuard` и `MembershipLookup`: декоратор `@OrganizationRoute()` проверяет активное членство в `:orgId` и кладёт `ActiveMembership` (`organizationId`, `membershipId`, `role`) в запрос, а `@CurrentMembership()` достаёт его в контроллере. Каждый маршрут с данными организации должен попасть в `tenant-isolation.int-spec.ts`.
- Флаг «Участники могут создавать проекты» уже хранится в `organizations.members_can_create_projects`, отдаётся в `organizationResponseSchema.membersCanCreateProjects` и меняется в настройках организации. `GetOrganizationUseCase` читает организацию для её участника, но из модуля не экспортируется.
- Порт `UnitOfWork` и геттер `PrismaService.db` из `src/prisma/` дают транзакцию без передачи клиента параметрами. Нарушение уникального индекса при гонке в `organizations` переводится в доменную ошибку в репозитории (`SLUG_TAKEN`).
- Формат slug проверяет домен, а контроллер ослабляет поле до `z.string()`, чтобы неверный slug получал код `INVALID_SLUG`, а не общую ошибку валидации. Ключ проекта повторяет этот приём.
- В `@takt/contracts` функция `slugify` держит таблицу транслитерации кириллицы внутри файла `organizations.ts`.
- Фронтенд определяет текущую организацию хуком `useCurrentOrganization()` по slug из адреса. Поле `SlugField` (`entities/organization/ui`) проверяет доступность с задержкой 300 мс и показывает подсказку кнопкой «Использовать …». Сайдбар `widgets/org-sidebar` содержит пункты «Главная» и «Настройки организации» и открывается `Sheet` на ширине меньше 1024 px. Компонента `tabs` в `shared/ui` нет.
- Мастер онбординга состоит из страниц `onboarding-new-organization` (`/onboarding/new`) и `onboarding-colleagues` (`/onboarding/new/:orgSlug/colleagues`). Шаг «Коллеги» после «Пригласить», «Пропустить» и «Продолжить» открывает `/o/:orgSlug`.

## Goals / Non-Goals

**Goals:**

- Таблица участников проекта появляется сразу в форме PRD (`project_members` с ролью `lead | member | viewer`), чтобы `add-project-members` добавил роли Member и Viewer, скрам-роль и проверку доступа к проекту без переделки создания проекта.
- Правило права на создание проекта и правило ключа живут в домене и проверяются документирующими unit-тестами без БД.
- Одно правило построения ключа из названия используется формой и сервером.
- Каждый экран имеет описанные состояния загрузки, пустоты, ошибки и прав.

**Non-Goals:**

- Guard доступа к проекту и роли по разделу 9.3 PRD. Маршруты этого изменения проверяют только членство в организации, потому что в M2 все участники организации видят все проекты (решение 1 ночного прогона). Guard проекта появится в `add-project-members`.
- Неявные права Lead у Owner и Admin (раздел 9.1 PRD). Поле `myRole` отражает только явное участие в проекте, а эффективную роль начнёт вычислять `add-project-members`.
- Поля `visibility`, `estimation_scale`, `wip_per_person`, `definition_of_done` и `issue_counter` из модели данных PRD. Их добавят изменения, которым они нужны (PRJ-03, PRJ-06, `add-backlog`).
- Архивация и разархивация (PRJ-05). Поле `archived_at` создаётся и читается, но не меняется ни одним маршрутом.
- Снятие удалённого участника организации с проектов (бизнес-правило 19). Строка Lead остаётся, пока её не обработает `add-project-members`.

## Decisions

### D1. Bounded context `projects`

Проекты живут в новом контексте `apps/backend/src/modules/projects/`. Проект является отдельным агрегатом со своим жизненным циклом (бэклог, спринты и Пульс следующих изменений принадлежат проекту), а агрегат `Organization` уже держит все членства, и добавлять в него проекты значит загружать их на каждом действии с организацией.

```
modules/projects/
├── domain/
│   ├── project.ts                    # агрегат Project: create(input, creator, id, now), restore, members
│   ├── project-member.ts             # сущность: id, membershipId, role
│   ├── project-roles.ts              # enum ProjectRoles { Lead, Member, Viewer }
│   ├── project-key.ts                # value object: формат 2–6 A–Z, suggestNext(taken)
│   ├── project-name.ts               # value object: trim, 2–64 символа
│   ├── project-description.ts        # value object: trim, до 2000 символов, пустое значение → null
│   ├── sprint-length.ts              # value object: 7 | 14 | 21 | 28, по умолчанию 14
│   ├── project-creator.ts            # value object: membershipId и право создавать (D3)
│   ├── project-user-state.ts         # агрегат ProjectUserState: markFavorite, unmarkFavorite, recordOpening
│   └── projects.errors.ts            # доменные ошибки с кодами из контрактов
├── application/
│   ├── ports/
│   │   ├── project.repository.ts             # findByKey(orgId, key), takenKeysStartingWith(orgId, prefix), add
│   │   ├── project-user-state.repository.ts  # find(projectId, membershipId), save
│   │   ├── project-list.query.ts             # read model: listForMember(orgId, membershipId) (D5)
│   │   ├── project-creation-settings.ts      # membersCanCreateProjects(orgId, membershipId) (D3)
│   │   ├── unit-of-work.ts                   # реэкспорт платформенного порта
│   │   └── clock.ts
│   └── use-cases/
│       ├── create-project, check-project-key-availability, get-project, list-projects,
│       └── mark-project-favorite, unmark-project-favorite, record-project-opening
├── infrastructure/
│   ├── prisma-project.repository.ts, prisma-project-user-state.repository.ts,
│   ├── prisma-project-list.query.ts, project.mapper.ts, system-clock.ts
│   └── organizations-project-creation-settings.ts   # адаптер над GetOrganizationUseCase
├── presentation/
│   ├── projects.controller.ts        # все маршруты D2, @OrganizationRoute()
│   ├── project-key-param.ts          # ключ из адреса: неверный формат → ProjectNotFoundError
│   ├── project.mapper.ts             # агрегат и строки read model → схемы контрактов
│   └── projects-error.mapping.ts
├── testing/  in-memory-project.repository.ts, in-memory-project-user-state.repository.ts,
│             in-memory-project-list.query.ts, fake-project-creation-settings.ts, project.factory.ts (aProject)
└── projects.module.ts               # импортирует OrganizationsModule
```

**Агрегат `Project`** хранит `organizationId`, название, ключ, описание, длительность спринта, `createdAt`, `archivedAt` и участников. Фабрика `Project.create(input, creator, id, now)` проверяет право создателя (D3) и создаёт ровно одного участника с ролью `Lead`. `restore` инварианты создания не проверяет. Методов изменения проекта в этом изменении нет: `add-project-members` добавит `addMember`, `changeRole` и правило «в проекте есть хотя бы один Lead».

**Агрегат `ProjectUserState`** хранит отметки одного участника организации о проекте: `favoritedAt` и `lastOpenedAt`. Методы `markFavorite(now)` и `unmarkFavorite()` идемпотентны, `recordOpening(now)` перезаписывает время. Он отделён от `Project`, потому что отметка открытия пишется при каждом открытии проекта, и общая блокировка с проектом не нужна.

`ProjectKey.suggestNext(taken)` перебирает буквы `A`–`Z`: для ключа короче шести букв добавляет букву в конец, для ключа из шести букв заменяет последнюю букву, пропускает сам ключ и занятые варианты и возвращает `null`, если свободного варианта нет. Репозиторий отдаёт занятые ключи по префиксу (первые пять букв для шестибуквенного ключа), поэтому подсказка считается одним запросом.

Альтернатива с размещением проектов в контексте `organizations` отклонена: контекст уже содержит организации, членства и приглашения, а проекты в следующих изменениях обрастут задачами и спринтами.

### D2. HTTP API

Все маршруты закрыты сессией и помечены `@OrganizationRoute()`. Проект адресуется ключом, а не UUID: ключ неизменяем (PRJ-08 не входит в MVP), фронтенд знает ключ из адреса `/p/:KEY`, а лишний запрос «ключ → UUID» не нужен.

| Маршрут | Тело или параметры | Ответ | Ошибки |
| --- | --- | --- | --- |
| `GET /api/organizations/:orgId/projects` | — | `200`, `projectsResponseSchema` | — |
| `POST /api/organizations/:orgId/projects` | `createProjectRequestSchema` | `201`, `projectResponseSchema` | `400 INVALID_PROJECT_KEY`, `400` валидации, `403 PROJECT_CREATION_FORBIDDEN`, `409 PROJECT_KEY_TAKEN` |
| `GET /api/organizations/:orgId/projects/key-availability` | `?key=` | `200`, `projectKeyAvailabilityResponseSchema` | `400 INVALID_PROJECT_KEY` |
| `GET /api/organizations/:orgId/projects/:projectKey` | — | `200`, `projectResponseSchema` | `404 PROJECT_NOT_FOUND` |
| `PUT /api/organizations/:orgId/projects/:projectKey/favorite` | — | `204` | `404 PROJECT_NOT_FOUND` |
| `DELETE /api/organizations/:orgId/projects/:projectKey/favorite` | — | `204` | `404 PROJECT_NOT_FOUND` |
| `PUT /api/organizations/:orgId/projects/:projectKey/visit` | — | `204` | `404 PROJECT_NOT_FOUND` |

- Маршрут `key-availability` объявляется в контроллере раньше `:projectKey`. Строка `key-availability` не проходит формат ключа, поэтому конфликта нет даже при другом порядке, но явный порядок проще читать.
- Ключ из адреса проверяется по формату в `project-key-param.ts`: строка не того формата (например, `tkt`) даёт `404 PROJECT_NOT_FOUND`, как неизвестный ключ, а не `400`.
- Проект ищется по паре `(organizationId из guard'а, key)`, поэтому ключ проекта другой организации даёт `404` (требование «Проект по ключу»).
- Нарушение уникального индекса `(organization_id, key)` при гонке репозиторий переводит в `ProjectKeyTakenError`.

### D3. Право создавать проект

Правило раздела 9.2 PRD живёт в value object `ProjectCreator.of(membershipId, organizationRole, membersCanCreateProjects)`, который бросает `ProjectCreationForbiddenError`, если роль равна `member`, а флаг выключен. Контекст `projects` не импортирует домен `organizations`, поэтому роль передаётся собственным перечислением `CreatorOrganizationRoles { Owner, Admin, Member }`, а контроллер переводит в него роль из `ActiveMembership`.

Флаг читает порт `ProjectCreationSettings`. Адаптер `OrganizationsProjectCreationSettings` вызывает `GetOrganizationUseCase`, который `OrganizationsModule` начинает экспортировать. Альтернатива с расширением `ActiveMembership` флагом отклонена: guard выполняется на каждом маршруте организации, и флаг нужен только одному из них. Чтение таблицы `organizations` из адаптера проектов отклонено правилом «контексты не читают таблицы друг друга».

`@RequireRoles` здесь не подходит, потому что решение зависит от настройки организации, а не только от роли. Поэтому `403` даёт доменная ошибка с собственным кодом `PROJECT_CREATION_FORBIDDEN`, а не `FORBIDDEN_ROLE`.

### D4. Модель данных

```
projects
  id uuid PK, organization_id uuid FK → organizations ON DELETE CASCADE,
  name text, key text, description text NULL, default_sprint_days int,
  archived_at timestamptz NULL, created_at timestamptz, updated_at timestamptz
  UNIQUE (organization_id, key), UNIQUE (organization_id, id)

project_members
  id uuid PK, organization_id uuid, project_id uuid, membership_id uuid FK → memberships,
  role project_role ('lead' | 'member' | 'viewer'), created_at timestamptz
  FK (organization_id, project_id) → projects (organization_id, id) ON DELETE CASCADE
  UNIQUE (project_id, membership_id)

project_user_states
  organization_id uuid, project_id uuid, membership_id uuid FK → memberships,
  favorited_at timestamptz NULL, last_opened_at timestamptz NULL
  PK (project_id, membership_id)
  FK (organization_id, project_id) → projects (organization_id, id) ON DELETE CASCADE
```

- Составной ключ `(organization_id, id)` у `projects` и составные внешние ключи выполняют бизнес-правило 10: строка участника или отметки не может сослаться на проект другой организации. Будущие задачи и спринты ссылаются на проекты так же.
- Перечисление `project_role` сразу содержит три значения, чтобы `add-project-members` не менял тип. Скрам-роль (`scrum_role`) добавит следующее изменение вместе с её правилами.
- Отметки привязаны к членству, а не к пользователю. Членство принадлежит организации, поэтому отметки не выходят за её пределы, а восстановление членства (MEM-08) возвращает прежние отметки.
- Длительность спринта хранится числом дней, как `default_sprint_days` в PRD. Допустимые значения проверяет value object, а не `CHECK` в БД, чтобы правило было в одном месте.
- Ключ хранится как `text` с обычным уникальным индексом. Индекс без учёта регистра не нужен, потому что формат допускает только заглавные буквы.

### D5. Список проектов как read model

`ProjectListQuery.listForMember(organizationId, membershipId)` выполняет один запрос `projects LEFT JOIN project_user_states` по членству текущего пользователя и сортирует `last_opened_at DESC NULLS LAST, created_at DESC, id DESC`. Сервер отдаёт все проекты организации, а вкладки и раздел сайдбара фронтенд строит из одного кэша.

- Альтернатива с фильтром вкладки на сервере (`?tab=`) отклонена: в MVP у организации десятки проектов, сайдбару и трём вкладкам нужны одни и те же данные, а три запроса дали бы три кэша с рассинхроном после отметки избранного.
- Порядок «Недавних» задаёт сервер, а фронтенд только фильтрует. Избранные в сайдбаре и во вкладке сортируются по названию на фронтенде (`localeCompare` с локалью интерфейса).

### D6. Контракты

Новая область `packages/contracts/src/projects/projects.ts`:

```ts
PROJECT_KEY_MIN = 2; PROJECT_KEY_MAX = 6
projectKeySchema = z.string().regex(/^[A-Z]{2,6}$/)
projectKeyFromName(name: string): string        // правило из требования «Ключ из названия»
PROJECT_NAME_MIN = 2; PROJECT_NAME_MAX = 64
projectNameSchema = z.string().trim().min(2).max(64)
PROJECT_DESCRIPTION_MAX = 2000
projectDescriptionSchema = z.string().trim().max(2000)
SPRINT_LENGTHS = [7, 14, 21, 28] as const; DEFAULT_SPRINT_LENGTH = 14
sprintLengthSchema = z.union(SPRINT_LENGTHS.map(z.literal))
PROJECT_ROLES = ['lead', 'member', 'viewer']; projectRoleSchema
createProjectRequestSchema = z.strictObject({ name, key, description?, defaultSprintDays? })
projectSummarySchema = { id, key, name, description: nullable, defaultSprintDays, createdAt, archivedAt: nullable,
                         isFavorite, lastOpenedAt: nullable }
projectResponseSchema = projectSummarySchema.extend({ myRole: projectRoleSchema.nullable() })
projectsResponseSchema = z.array(projectSummarySchema)
projectKeyAvailabilityQuerySchema = z.object({ key: z.string() })
projectKeyAvailabilityResponseSchema = { key, available, suggestion: projectKeySchema.nullable() }
PROJECT_ERROR_CODES = ['PROJECT_NOT_FOUND', 'PROJECT_KEY_TAKEN', 'INVALID_PROJECT_KEY', 'PROJECT_CREATION_FORBIDDEN']
```

- Таблица транслитерации кириллицы переезжает из `organizations.ts` во внутренний модуль `src/common/transliteration.ts` и используется `slugify` и `projectKeyFromName`. Публичный API пакета не меняется, и поведение `slugify` остаётся прежним, что проверяют его существующие тесты.
- Контроллер ослабляет `key` до `z.string()` в теле создания и в запросе доступности (как slug в `organizations`), чтобы неверный ключ получал `INVALID_PROJECT_KEY`.
- Переименований и удалений нет, поэтому ни бэкенд, ни фронтенд не ломаются до своих задач.

### D7. Фронтенд: маршруты и слои FSD

```
/o/:orgSlug/projects                     ProjectsPage, вкладка в ?tab=favorites | archived (без параметра «Недавние»)
/o/:orgSlug/p/:projectKey                ProjectLayout: проект по ключу, отметка открытия, «Проект не найден»
/o/:orgSlug/p/:projectKey                → backlog (index, <Navigate replace>)
/o/:orgSlug/p/:projectKey/backlog        ProjectBacklogPage: заглушка «Бэклог появится здесь»
/onboarding/new/:orgSlug/project         шаг «Первый проект»
```

| Слой | Слайс | Что внутри | Статус |
| --- | --- | --- | --- |
| app | — | `routes.tsx` (маршруты выше), `project-layout.tsx` (запрос проекта, отметка открытия при смене `projectId`, страница «Проект не найден») | правка, новый |
| pages | `projects` | заголовок, кнопка «Создать проект» по праву, виджет списка | новый |
| pages | `project-backlog` | заглушка «Бэклог появится здесь» | новый |
| pages | `onboarding-first-project` | шаг 3 мастера: форма из `create-project`, «Пропустить» | новый |
| pages | `onboarding-colleagues`, `onboarding-new-organization` | «Шаг 2 из 3», «Шаг 1 из 3»; переход на шаг «Первый проект» | правка |
| widgets | `project-list` | вкладки, строки, скелетон, пустые состояния, звёздочка в строке | новый |
| widgets | `project-header` | ключ, название, звёздочка, вкладка «Бэклог» | новый |
| widgets | `org-sidebar` | раздел «Проекты»: ссылка-заголовок, до десяти проектов, «+ Проект», закрытие Sheet при выборе проекта | правка |
| features | `create-project` | `CreateProjectForm` (название, `ProjectKeyField`, описание, длительность), `CreateProjectDialog`, мутация | новый |
| features | `toggle-project-favorite` | `FavoriteToggle` с `aria-pressed`, оптимистичное обновление кэша | новый |
| features | `record-project-visit` | мутация отметки открытия | новый |
| entities | `project` | `projectsQuery(orgId)`, `projectQuery(orgId, key)`, `projectKeyAvailabilityQuery`, queryKey-фабрика, `projectTabs(projects, collator)`, `sidebarProjects(projects, collator)`, `canCreateProjects(role, flag)`, `ProjectKeyBadge` | новый |
| shared | `ui` | компонент shadcn `tabs` | правка |
| shared | `i18n` | ключи `projects.*` и `onboarding.firstProject.*` в RU и EN | правка |

- `ProjectKeyField` лежит в фиче `create-project`, потому что форма одна и используется диалогом и шагом мастера. Поле повторяет поведение `SlugField`: задержка 300 мс, состояния «Проверяем…», «Ключ свободен», «Ключ {key} занят» с кнопкой «Использовать {suggestion}» и ошибка формата. Ввод переводится в верхний регистр.
- Право создавать проекты определяет `canCreateProjects(role, membersCanCreateProjects)` по `organizationQuery(orgId)`. Пока организация загружается, кнопки создания не показываются.
- Мутации инвалидируют ключи: создание инвалидирует `projects(orgId)`, отметка открытия инвалидирует `projects(orgId)`, избранное обновляет `projects(orgId)` и `project(orgId, key)` оптимистично и откатывает их при ошибке.
- `ProjectLayout` отправляет отметку открытия один раз на каждый `projectId`, как `OrganizationLayout` отмечает визит организации. Ответ `404 PROJECT_NOT_FOUND` показывает «Проект не найден» со ссылкой «К списку проектов» внутри каркаса организации.
- Ошибка `409 PROJECT_KEY_TAKEN` при отправке формы показывается в поле «Ключ», а `403 PROJECT_CREATION_FORBIDDEN` закрывает диалог с toast «Недостаточно прав для создания проекта» и инвалидирует организацию, потому что флаг мог измениться.

### D8. UX: экраны и состояния

Отступы следуют сетке 4px, цвета берутся только из токенов, движение следует ADR 04.

#### Список проектов `/o/:orgSlug/projects`

```
1280px                                                    390px
+-----------------------------------------------------+   +----------------------------+
| Проекты                          [ Создать проект ] |   | Проекты         [ + ]      |
| Недавние | Избранные | Архивные                     |   | Недавние|Избранные|Архивные|
|-----------------------------------------------------|   |----------------------------|
| [TKT] Takt        Наш продукт…                 [☆]  |   | [TKT] Takt            [☆]  |
| [WEB] Сайт        Лендинг и блог…              [★]  |   | Наш продукт…               |
+-----------------------------------------------------+   +----------------------------+
```

- Строка целиком является ссылкой на бэклог, а звёздочка является отдельной кнопкой и не запускает переход. Описание обрезается одной строкой с многоточием.
- `ProjectKeyBadge` показывает ключ моноширинным шрифтом на нейтральном фоне.
- На ширине меньше 768 px кнопка «Создать проект» сокращается до иконки `+` с доступным именем «Создать проект», а описание переносится под название.
- Скелетон показывает четыре строки. Ошибка загрузки показывает `Alert` с кнопкой «Повторить».

#### Диалог «Новый проект»

`Dialog` шириной до 480 px. Поля по порядку: «Название», «Ключ» (подсказка «2–6 латинских букв, не меняется после создания»), «Описание» (`Textarea`, три строки, счётчик при приближении к лимиту), «Длительность спринта» (`Select` «1 неделя», «2 недели», «3 недели», «4 недели»). Кнопки «Отмена» и «Создать», на время запроса «Создать» показывает индикатор и блокируется.

#### Сайдбар

```
| ▌ Главная              |
|   ПРОЕКТЫ          [+] |   ← заголовок-ссылка на /projects, [+] с доступным именем «+ Проект»
|   [WEB] Сайт  ★        |
|   [TKT] Takt           |
|   Настройки орг.       |
```

Если проектов нет, раздел показывает только заголовок и кнопку «+ Проект». Если кнопки нет по праву, раздел показывает только список.

#### Страница проекта

Шапка: `ProjectKeyBadge`, название (`h1`), звёздочка, ниже навигация вкладок проекта с единственной вкладкой «Бэклог». Заглушка бэклога является пустым состоянием по центру с текстом «Бэклог появится здесь». Скелетон шапки показывается, пока проект загружается.

#### Шаг мастера «Первый проект»

Карточка шириной до 480 px, как на других шагах, над ней «Шаг 3 из 3. Первый проект», под заголовком текст «Проект объединяет бэклог и спринты команды». Форма та же, что в диалоге, кнопки «Пропустить» и «Создать».

### D9. Документы

- `apps/backend/CLAUDE.md`: контекст `projects` в дереве и правило «проект адресуется ключом внутри организации из адреса».
- Purpose основной спеки `onboarding` упоминает два шага мастера. Дельта не может его изменить, поэтому Purpose правится при архивации изменения.

## Risks / Trade-offs

- [Все участники организации видят все проекты, а `myRole` не учитывает неявного Lead у Owner и Admin] → это осознанное состояние до `add-project-members`, которое вводит guard проекта по разделу 9.3 PRD и эффективную роль.
- [Удалённый из организации Lead остаётся в `project_members`] → его членство неактивно, и он не проходит guard организации. Очистку по бизнес-правилу 19 делает `add-project-members`.
- [Ключ проекта виден в адресе и в API, и по ответу `409` участник узнаёт занятые ключи своей организации] → участник и так видит все проекты организации, а между организациями ключи не пересекаются.
- [Подсказка ключа может закончиться для шестибуквенного ключа с 26 занятыми вариантами] → поле показывает «Ключ занят» без подсказки, и пользователь вводит ключ сам.
- [Отметка открытия пишется при каждом открытии проекта] → это одна строка `UPSERT` по первичному ключу, и `ProjectLayout` отправляет её один раз на проект, а не на каждую вкладку.
- [Вкладка «Архивные» в M2 всегда пустая] → пустое состояние говорит «Архивных проектов нет», а поведение проверяется тестами с проектом, у которого `archived_at` заполнен напрямую в БД или в MSW.

## Migration Plan

1. Миграция Prisma создаёт перечисление `project_role`, таблицы `projects`, `project_members` и `project_user_states` с индексами и составными внешними ключами из D4. Существующие данные не меняются.
2. Новых переменных окружения и сервисов нет.
3. Откат: удаление контекста, маршрутов фронтенда и таблиц не затрагивает организации и пользователей. Шаг мастера «Коллеги» возвращается к переходу на `/o/:orgSlug`.

## Test seams

Уровни: «контракты» (тест схемы или функции в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| projects: Поля проекта | Недопустимое название, Недопустимая длительность спринта, Слишком длинное описание | contracts | `createProjectRequestSchema.safeParse` | контракты |
| projects: Формат ключа проекта | все сценарии | contracts | `projectKeySchema.safeParse` | контракты |
| projects: Ключ из названия | все сценарии | contracts | `projectKeyFromName` | контракты |
| projects: Создание проекта | Проект без описания, Пробелы по краям названия | backend | `Project.create`, `ProjectName`, `ProjectDescription` | domain unit |
| projects: Поля проекта | все сценарии | backend | `ProjectName`, `ProjectDescription`, `SprintLength` | domain unit |
| projects: Формат ключа проекта | Недопустимый ключ | backend | `ProjectKey` | domain unit |
| projects: Право создавать проекты | все сценарии | backend | `ProjectCreator.of` | domain unit |
| projects: Создатель становится Lead | Роль создателя | backend | `Project.create` (единственный участник с ролью `Lead`) | domain unit |
| projects: Проверка доступности ключа | Занятый ключ с подсказкой, Занятый ключ из шести букв | backend | `ProjectKey.suggestNext(taken)` | domain unit |
| projects: Избранные проекты | Отметка избранным, Снятие отметки, Повторная отметка | backend | `ProjectUserState.markFavorite`, `unmarkFavorite` | domain unit |
| projects: Отметка открытия проекта | Отметка открытия | backend | `ProjectUserState.recordOpening` | domain unit |
| projects: Создание проекта | Успешное создание | backend | `CreateProjectUseCase` | use case unit |
| projects: Право создавать проекты | все сценарии | backend | `CreateProjectUseCase` с `FakeProjectCreationSettings` | use case unit |
| projects: Создание проекта | все сценарии | backend | `POST /api/organizations/:orgId/projects` | backend integration |
| projects: Поля проекта | все сценарии | backend | `POST /api/organizations/:orgId/projects` | backend integration |
| projects: Формат ключа проекта | все сценарии | backend | `POST /api/organizations/:orgId/projects` | backend integration |
| projects: Право создавать проекты | все сценарии | backend | `POST /api/organizations/:orgId/projects` после `PATCH /api/organizations/:orgId` | backend integration |
| projects: Создатель становится Lead | все сценарии | backend | `GET /api/organizations/:orgId/projects/:projectKey`; строка `project_members` | backend integration |
| projects: Уникальность ключа в организации | все сценарии | backend | `POST /api/organizations/:orgId/projects` (архивный проект через Prisma, два параллельных запроса) | backend integration |
| projects: Проверка доступности ключа | все сценарии | backend | `GET /api/organizations/:orgId/projects/key-availability` | backend integration |
| projects: Проект по ключу | все сценарии | backend | `GET /api/organizations/:orgId/projects/:projectKey` | backend integration |
| projects: Список проектов организации | все сценарии | backend | `PrismaProjectListQuery.listForMember`; `GET /api/organizations/:orgId/projects` | backend integration |
| projects: Избранные проекты | все сценарии | backend | `PUT` и `DELETE /api/organizations/:orgId/projects/:projectKey/favorite` | backend integration |
| projects: Отметка открытия проекта | Отметка открытия | backend | `PUT /api/organizations/:orgId/projects/:projectKey/visit` | backend integration |
| projects: Изоляция проектов | все сценарии | backend | каждый маршрут D2 в `tenant-isolation.int-spec.ts` | backend integration |
| projects: Экран списка проектов | все сценарии | frontend | `ProjectsPage` по `/o/acme/projects` | frontend component |
| projects: Экран списка проектов | Вкладка по умолчанию, Вкладка «Избранные», Вкладка «Архивные» | frontend | `projectTabs(projects, collator)` | frontend component |
| projects: Пустые состояния списка проектов | все сценарии | frontend | `ProjectsPage` | frontend component |
| projects: Диалог создания проекта | все сценарии | frontend | `CreateProjectDialog` из сайдбара по `/o/acme` | frontend component |
| projects: Поле ключа в форме проекта | все сценарии | frontend | `CreateProjectForm` | frontend component |
| projects: Кнопки создания по праву | Member без права создания | frontend | `ProjectsPage`, `OrgSidebar` | frontend component |
| projects: Проекты в сайдбаре | все сценарии | frontend | `OrgSidebar` по `/o/acme` и `/o/acme/p/TKT/backlog`; `sidebarProjects` | frontend component |
| projects: Страница проекта | все сценарии | frontend | маршрут `/o/acme/p/:projectKey` (`ProjectLayout`, `ProjectHeader`, `ProjectBacklogPage`) | frontend component |
| ui-foundation: Сайдбар организации | все сценарии | frontend | `OrgSidebar` | frontend component |
| onboarding: Шаг «Организация» мастера | все сценарии | frontend | `OnboardingNewOrganizationPage` | frontend component |
| onboarding: Шаг «Коллеги» мастера | все сценарии | frontend | `OnboardingColleaguesPage` | frontend component |
| onboarding: Шаг «Первый проект» мастера | все сценарии | frontend | `OnboardingFirstProjectPage` по `/onboarding/new/acme/project` | frontend component |
| projects: Диалог создания проекта, Поле ключа в форме проекта, Страница проекта, Проекты в сайдбаре | Создание из сайдбара, Ключ из названия, Занятый ключ, Открытие проекта, Проекты в сайдбаре | e2e | пользователь создаёт проект из сайдбара и с занятым ключом | e2e |
| projects: Экран списка проектов, Страница проекта | Звёздочка в строке, Вкладка «Избранные», Звёздочка в шапке, Открытие поднимает проект в «Недавних» | e2e | пользователь отмечает избранное и открывает проекты | e2e |
| projects: Кнопки создания по праву | Member без права создания | e2e | Member при выключенном флаге открывает список проектов | e2e |
| projects: Страница проекта, Изоляция проектов | Проект другой организации, Проекты чужой организации | e2e | пользователь двух организаций открывает проект другой организации по адресу своей; запрос списка проектов чужой организации через API | e2e |
| onboarding: Шаг «Первый проект» мастера, Шаг «Коллеги» мастера | Создание первого проекта, Пропуск шага | e2e | мастер из трёх шагов в `organizations.spec.ts` | e2e |
| ui-foundation: Адаптивность | Нет горизонтальной прокрутки, Диалог создания проекта на телефоне | e2e | `responsive.spec.ts` на 390, 768 и 1280 px | e2e |

Сценарии без e2e (вкладка «Архивные», пустые состояния, ошибки полей, больше десяти проектов в сайдбаре, одновременное создание) проверяются компонентными и integration-тестами: архивного проекта нельзя получить через интерфейс до PRJ-05, а остальные сценарии не являются критичными пользовательскими путями.

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Какие проекты видит участник организации на `/o/:orgSlug/projects` и в сайдбаре до PRJ-02 и PRJ-03? | Каждый активный участник организации видит все её проекты. `add-project-members` может сузить доступ позже, а видимость `private` (PRJ-03) остаётся за рамками M2. | координатор |
| 2 | Как отмечать проекты для вкладки «Избранные»? | Звёздочка для каждого пользователя в строке списка и в шапке проекта, отметка хранится по пользователю и проекту, вкладка работает в M2. | координатор |
| 3 | Что значит «Недавние»? | Все неархивные проекты, видимые пользователю, по времени его последнего открытия, неоткрытые в конце по дате создания. Это вкладка по умолчанию, отдельной вкладки «Все» нет. Ответ помечен координатором как предварительный (needs-review), потому что PRD не задаёт правило. | координатор |
| 4 | Куда ведут ссылка на проект и успешное создание, пока бэклога нет? | На `/o/:orgSlug/p/:KEY/backlog` с шапкой проекта и заглушкой «Бэклог появится здесь»; `/o/:orgSlug/p/:KEY` ведёт туда же, неизвестный ключ показывает «Проект не найден». `add-backlog` заменит заглушку. | координатор |
| 5 | Как вводится ключ проекта? | Форма заполняет ключ из названия с транслитерацией кириллицы, пользователь может его изменить, поле проверяет доступность при вводе и предлагает свободный ключ, сервер отвечает `409` на занятый ключ, ключи архивных проектов заняты, ключ не меняется после создания. Ответ помечен как предварительный (needs-review). Код ошибки назван `PROJECT_KEY_TAKEN` вместо `KEY_TAKEN` из вопроса по аналогии с остальными кодами области. | координатор |
| 6 | Входит ли в изменение шаг мастера «Первый проект»? | Да: мастер из трёх шагов, шаг 3 использует форму создания проекта и пропускается, после создания открывается бэклог проекта, после пропуска главная организации. Спека `onboarding` и её e2e обновляются. | координатор |
| 7 | Как записать создателя как Lead, чтобы `add-project-members` мог это расширить? | Таблица `project_members` с перечислением `project_role` из трёх значений, создатель получает строку с ролью `lead` в транзакции создания (D4). | своё допущение |
| 8 | Кто может создавать проекты? | Owner и Admin всегда, Member при включённом флаге организации, иначе `403 PROJECT_CREATION_FORBIDDEN` (раздел 9.2 PRD, D3). | своё допущение (по PRD) |
| 9 | Как строится ключ из названия и подсказка свободного ключа? | Правило из требования «Ключ из названия»; подсказка добавляет или заменяет последнюю букву перебором `A`–`Z` (D1). | своё допущение |
| 10 | Как адресуется проект в API? | Ключом внутри организации из адреса, а не UUID (D2). | своё допущение |
| 11 | Где фильтруются вкладки? | Сервер отдаёт все проекты в порядке «Недавних», фронтенд строит вкладки и сайдбар из одного кэша (D5). | своё допущение |
| 12 | Ограничения полей | Название 2–64 символа, описание до 2000 символов, длительность 7/14/21/28 дней с 14 по умолчанию. | своё допущение |
| 13 | Сколько проектов показывает сайдбар? | Не больше десяти неархивных: избранные по названию, затем остальные в порядке «Недавних». | своё допущение |
| 14 | Меняется ли главная организации? | Нет. Пустое состояние «Создайте первый проект» относится к HOME-01 из M3. | своё допущение |
| 15 | Как создаётся проект из интерфейса? | Диалогом «Новый проект» из сайдбара и со страницы проектов, а не отдельной страницей. | своё допущение |
