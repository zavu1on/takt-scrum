# Design

## Context

Мотивация описана в proposal.md, требования описаны в `specs/`. Здесь собрано только то, что определяет подход.

- Контекст `projects` (`apps/backend/src/modules/projects/`) уже содержит агрегат `Project` с участниками (`ProjectMember`: `id`, `membershipId`, `role`), перечисление `ProjectRoles { Lead, Member, Viewer }` и таблицу `project_members` с `UNIQUE (project_id, membership_id)` и внешним ключом на `memberships` без каскада. Методов изменения состава у агрегата нет. `ProjectRepository` умеет `findByKey`, `takenKeysStartingWith` и `add`.
- Все маршруты `ProjectsController` помечены `@OrganizationRoute()`: `OrganizationAccessGuard` кладёт в запрос `ActiveMembership` (`organizationId`, `membershipId`, `role`). Ключ из адреса разбирает `parseProjectKeyParam`, и неверный формат даёт `404 PROJECT_NOT_FOUND`.
- `projectResponseSchema` содержит `myRole` (явная роль или `null`). Неявного Lead у Owner и Admin нет: `add-projects` оставил это сюда (Non-Goals его design.md).
- Контекст `organizations` удаляет участника (`RemoveMemberUseCase`), выпускает его (`LeaveOrganizationUseCase`) и снимает пользователя со всех организаций при удалении аккаунта (`DepartAllOrganizationsUseCase`). Все три работают внутри `UnitOfWork.run` и сохраняют агрегат `Organization`. Членство мягко удаляется (`status = removed`), поэтому строки `project_members` удалённого участника сейчас остаются.
- `ListMembersUseCase` отдаёт активных участников организации с данными пользователя (`MemberView`), но из `OrganizationsModule` не экспортируется. Из модуля экспортируются `OrganizationAccessGuard`, `MembershipLookup`, `GetOrganizationUseCase`, `FindBlockingOwnershipsUseCase` и `DepartAllOrganizationsUseCase`.
- Фронтенд: `ProjectLayout` (`app/project-layout.tsx`) грузит `projectQuery(orgId, key)` и рисует `ProjectHeader` с единственной вкладкой «Бэклог». Таблица участников организации (`widgets/members-table`) показывает строки таблицы на широком экране и карточки на узком, роль меняется фичей `change-member-role`, удаление фичей `remove-member` с `AlertDialog`. В `shared/ui` есть `command`, `popover`, `select`, `dialog`, `alert-dialog`, `table`, `avatar`, `skeleton`.

## Goals / Non-Goals

**Goals:**

- Матрица раздела 9.3 PRD и правило эффективной роли живут в одном доменном value object, и любой следующий маршрут проекта проверяет право одним декоратором.
- Фронтенд не повторяет матрицу: он читает список разрешённых действий из ответа проекта.
- Уход из организации снимает участника с проектов атомарно, без циклической зависимости модулей `organizations` и `projects`.
- Правило «хотя бы один Lead» защищено от гонки двух одновременных запросов.

**Non-Goals:**

- Видимость `private` (PRJ-03). В M2 все проекты имеют видимость `org`, поля `visibility` в модели нет.
- Остальные настройки проекта (PRJ-06) и архивация (PRJ-05). Страница настроек содержит только раздел участников.
- Снятие исполнителя с задач удалённого участника (вторая часть бизнес-правила 19). Задач ещё нет, правило реализуют изменения, которые вводят исполнителя.
- Применение прав `edit_issues`, `rank_backlog`, `manage_sprints` и других к маршрутам. Маршрутов для них ещё нет, и их пометят изменения `add-backlog` и следующие.
- Выход из проекта по собственной инициативе. Участника убирает Lead.

## Decisions

### D1. Эффективная роль и права в домене

Новый value object `ProjectAccess` (`domain/project-access.ts`) получает роль в организации и явное участие в проекте и вычисляет эффективную роль, скрам-роль и права.

```ts
enum AccessOrganizationRoles { Owner = 'owner', Admin = 'admin', Member = 'member' }
enum ScrumRoles { ProductOwner = 'product_owner', ScrumMaster = 'scrum_master', Developer = 'developer' }
enum ProjectPermissions {
  View = 'view', EditIssues = 'edit_issues', Comment = 'comment', MoveIssues = 'move_issues',
  RankBacklog = 'rank_backlog', ManageSprints = 'manage_sprints', CheckIn = 'check_in',
  JoinRetro = 'join_retro', ManageMembers = 'manage_members', ManageSettings = 'manage_settings',
}

class ProjectAccess {
  static of(organizationRole: AccessOrganizationRoles, member: ProjectMember | null): ProjectAccess
  get role(): ProjectRoles            // Owner/Admin → Lead; участник → его роль; иначе Viewer
  get scrumRole(): ScrumRoles | null  // только из участия
  can(permission: ProjectPermissions): boolean
  get permissions(): ProjectPermissions[]   // в порядке перечисления
}
```

- Матрица хранится одной таблицей `Record<ProjectRoles, ProjectPermissions[]>` внутри файла. Сноска 9.3 добавляет `ManageSprints` только при эффективной роли `Member` и скрам-роли `ScrumMaster` или `ProductOwner`.
- Контекст `projects` не импортирует домен `organizations`, поэтому роль в организации передаётся собственным перечислением `AccessOrganizationRoles`, как `CreatorOrganizationRoles` в D3 изменения `add-projects`. Перевод из `OrganizationRoles` выполняет presentation.
- Альтернатива с матрицей в `@takt/contracts`, общей для бэкенда и фронтенда, отклонена: домен бэкенда не импортирует контракты, а дублировать правило на фронтенде не нужно, потому что сервер отдаёт готовый список прав (D5).

### D2. Состав проекта в агрегате `Project`

`ProjectMember` получает поле `scrumRole: ScrumRoles | null`. Агрегат получает методы:

```ts
addMember(input: { id: string; membershipId: string; role: ProjectRoles; scrumRole: ScrumRoles | null }): ProjectMember
changeMember(membershipId: string, change: { role?: ProjectRoles; scrumRole?: ScrumRoles | null }): ProjectMember
removeMember(membershipId: string): void
dropMemberships(membershipIds: string[]): void   // уход из организации, без правила последнего Lead
memberByMembershipId(membershipId: string): ProjectMember | undefined
```

- `addMember` бросает `AlreadyProjectMemberError` (`409 ALREADY_PROJECT_MEMBER`). `changeMember` и `removeMember` бросают `ProjectMemberNotFoundError` (`404 PROJECT_MEMBER_NOT_FOUND`) и `LastProjectLeadError` (`409 LAST_PROJECT_LEAD`), если после изменения в проекте не останется ни одного Lead.
- В `changeMember` поле `scrumRole: null` очищает скрам-роль, а отсутствующее поле оставляет прежнее значение.
- Право `manage_members` агрегат не проверяет: его проверяет guard (D4) через тот же `ProjectAccess`, а агрегат защищает только собственные инварианты состава.
- Проверка, что добавляемое членство активно в организации, живёт в use case'е через порт `OrganizationMemberDirectory` (D6), потому что это знание чужого контекста. Его отказ даёт `OrganizationMemberNotFoundError` (`404 ORGANIZATION_MEMBER_NOT_FOUND`).

### D3. Транзакции и гонка за последним Lead

`ProjectRepository` получает `findByKeyForUpdate(organizationId, key)` (`SELECT ... FOR UPDATE` строки `projects` через `prisma.db.$queryRaw`, затем загрузка агрегата) и `save(project)`, который сравнивает участников с сохранёнными и выполняет `INSERT`, `UPDATE` и `DELETE` строк `project_members`. Use case'ы изменения состава выполняются в `UnitOfWork.run`, поэтому два одновременных понижения разных Lead выполняются по очереди, и второй запрос видит одного Lead и получает `409`.

Альтернатива с проверкой числа Lead в SQL-ограничении отклонена: правило живёт в домене (`apps/backend/CLAUDE.md`), а блокировка строки проекта уже является приёмом контекста `organizations` (`findByIdForUpdate`).

### D4. Guard доступа к проекту

```
presentation/
├── project-access.guard.ts        # ProjectAccessGuard
├── project-access.decorators.ts   # ProjectRoute(), RequireProjectPermission(p), CurrentProjectAccess()
```

- `ProjectRoute()` подключает `OrganizationAccessGuard` и затем `ProjectAccessGuard` одним `UseGuards(...)`, поэтому порядок проверок фиксирован: членство в организации (`404 ORGANIZATION_NOT_FOUND`), проект по ключу (`404 PROJECT_NOT_FOUND`), право (`403 FORBIDDEN_PROJECT_ROLE`).
- Guard разбирает `:projectKey` через `parseProjectKeyParam`, вызывает use case `ResolveProjectAccessUseCase` (проект по `(organizationId, key)` и `ProjectAccess.of`) и кладёт в запрос `ResolvedProjectAccess { project, access }`. `@CurrentProjectAccess()` достаёт его в контроллере.
- `RequireProjectPermission(p)` задаёт право маршрута. Маршрут без декоратора требует `view`, которое есть у всех ролей.
- Ошибка отказа `ProjectPermissionDeniedError` объявляется в домене `projects` с кодом `FORBIDDEN_PROJECT_ROLE`. Код отличается от `FORBIDDEN_ROLE`, чтобы фронтенд различал отказ по роли в организации и по роли в проекте.
- Существующие маршруты `GET :projectKey`, `PUT/DELETE :projectKey/favorite` и `PUT :projectKey/visit` переходят на `@ProjectRoute()` без `RequireProjectPermission`. Их поведение не меняется, потому что каждый участник организации имеет как минимум `view`. Маршруты коллекции (`GET` и `POST /projects`, `key-availability`) остаются на `@OrganizationRoute()`.
- Контроллер участников является отдельным классом `ProjectMembersController` (`organizations/:orgId/projects/:projectKey/members`), потому что все его маршруты требуют проекта, а `ProjectsController` содержит и маршруты коллекции.

### D5. HTTP API и контракты

| Маршрут | Право | Тело | Ответ | Ошибки |
| --- | --- | --- | --- | --- |
| `GET /api/organizations/:orgId/projects/:projectKey/members` | `view` | — | `200`, `projectMembersResponseSchema` | `404 PROJECT_NOT_FOUND` |
| `POST /api/organizations/:orgId/projects/:projectKey/members` | `manage_members` | `addProjectMemberRequestSchema` | `201`, `projectMemberResponseSchema` | `400`, `403 FORBIDDEN_PROJECT_ROLE`, `404 ORGANIZATION_MEMBER_NOT_FOUND`, `409 ALREADY_PROJECT_MEMBER` |
| `PATCH /api/organizations/:orgId/projects/:projectKey/members/:membershipId` | `manage_members` | `updateProjectMemberRequestSchema` | `200`, `projectMemberResponseSchema` | `400`, `403`, `404 PROJECT_MEMBER_NOT_FOUND`, `409 LAST_PROJECT_LEAD` |
| `DELETE /api/organizations/:orgId/projects/:projectKey/members/:membershipId` | `manage_members` | — | `204` | `403`, `404 PROJECT_MEMBER_NOT_FOUND`, `409 LAST_PROJECT_LEAD` |

Участник адресуется идентификатором членства в организации: он уникален в проекте, и фронтенд знает его из списка участников организации. Строка `:membershipId`, которая не является UUID, даёт `404 PROJECT_MEMBER_NOT_FOUND`.

Дополнения области `packages/contracts/src/projects/projects.ts`:

```ts
SCRUM_ROLES = ['product_owner', 'scrum_master', 'developer']; scrumRoleSchema
PROJECT_PERMISSIONS = ['view', 'edit_issues', 'comment', 'move_issues', 'rank_backlog',
                       'manage_sprints', 'check_in', 'join_retro', 'manage_members', 'manage_settings']
projectPermissionSchema
projectAccessSchema = { role: projectRoleSchema, scrumRole: scrumRoleSchema.nullable(), permissions: z.array(projectPermissionSchema) }
projectResponseSchema = projectSummarySchema.extend({ myRole, access: projectAccessSchema })
projectMemberResponseSchema = { membershipId, userId, name, email, avatarUrl: nullable, role, scrumRole: nullable, addedAt }
projectMembersResponseSchema = z.array(projectMemberResponseSchema)
addProjectMemberRequestSchema = z.strictObject({ membershipId: z.uuid(), role: projectRoleSchema, scrumRole: scrumRoleSchema.nullable().optional() })
updateProjectMemberRequestSchema = z.strictObject({ role?, scrumRole?: nullable }).refine(хотя бы одно поле)
PROJECT_ERROR_CODES += 'FORBIDDEN_PROJECT_ROLE', 'PROJECT_MEMBER_NOT_FOUND', 'ORGANIZATION_MEMBER_NOT_FOUND',
                       'ALREADY_PROJECT_MEMBER', 'LAST_PROJECT_LEAD'
```

- `access` добавляется в `projectResponseSchema` обязательным полем. Ответы `GET :projectKey` и `POST /projects` строит один `toProjectResponse`, который получает `ProjectAccess`. Для созданного проекта доступ вычисляется по роли создателя в организации и его участию Lead.
- Переименований и удалений нет. Обязательное поле `access` ломает два места, которые строят ответ проекта по схеме. На бэкенде `toProjectResponse` (`presentation/project.mapper.ts`) не проходит `projectResponseSchema.parse` без `access`, и его чинит задача 2.2. На фронтенде MSW-хелпер `src/test/projects.ts` получает значение по умолчанию (Lead со всеми правами) в первой задаче фронтенда 5.1. Между группой контрактов и этими задачами тесты маршрутов проекта и компонентов с моком проекта падают, поэтому группы идут без перерыва в порядке tasks.md.
- `addedAt` берётся из `project_members.created_at`.

### D6. Данные участников из контекста `organizations`

Порт `OrganizationMemberDirectory` (`application/ports/organization-member-directory.ts`):

```ts
abstract listActive(organizationId: string, actorMembershipId: string): Promise<OrganizationMemberInfo[]>
// OrganizationMemberInfo { membershipId, userId, name, email, avatarUrl }
```

Адаптер `OrganizationsMemberDirectory` вызывает `ListMembersUseCase`, который `OrganizationsModule` начинает экспортировать, и строит адрес аватара так же, как маппер участников организации. Список участников проекта соединяет участников агрегата с активными участниками организации и отбрасывает строки без активного членства, поэтому даже не убранная строка никогда не попадает в ответ. Добавление проверяет, что `membershipId` есть среди активных участников. Чтение таблиц `memberships` и `users` из `projects` отклонено правилом «контексты не читают таблицы друг друга».

Сортировка списка (роль Lead → Member → Viewer, затем имя через `localeCompare` с локалью `ru`) выполняется в use case'е `ListProjectMembersUseCase`.

### D7. Уход из организации снимает с проектов

В `organizations/application` появляется реестр `MemberDepartureHandlers`:

```ts
@Injectable()
export class MemberDepartureHandlers {
  register(handler: (departure: { organizationId: string; membershipIds: string[] }) => Promise<void>): void
  notify(departure): Promise<void>   // вызывает обработчики по очереди
}
```

- `OrganizationsModule` предоставляет и экспортирует реестр. `RemoveMemberUseCase`, `LeaveOrganizationUseCase` и `DepartAllOrganizationsUseCase` вызывают `notify` внутри своего `unitOfWork.run` после `organizations.save`, передавая членства, которые стали `removed`. Членство в организации, которую удаление аккаунта помечает удалённой, не передаётся: доступ к организации и так закрыт, а восстановление организации Owner'ом (бизнес-правило 5) должно вернуть её проекты целыми.
- `ProjectsModule` в `onModuleInit` регистрирует обработчик, который вызывает `RemoveDepartedMembersUseCase`. Use case находит проекты организации с этими членствами (`ProjectRepository.findByMemberships`), вызывает `project.dropMemberships(ids)` и сохраняет. Репозитории обоих контекстов работают через `PrismaService.db`, поэтому удаление строк идёт в транзакции ухода и откатывается вместе с ней.
- Направление зависимости сохраняется: `projects` импортирует `OrganizationsModule`, а `organizations` о проектах не знает.
- Альтернатива с асинхронным событием через pg-boss отклонена: между фиксацией ухода и обработкой события удалённый участник оставался бы в составе проекта. Альтернатива с прямым вызовом use case'а `projects` из `organizations` отклонена, потому что создаёт цикл модулей.
- Повторное приглашение (MEM-08) восстанавливает членство, но строк `project_members` уже нет, поэтому роли не возвращаются.

### D8. Модель данных

```
enum scrum_role ('product_owner', 'scrum_master', 'developer')
project_members
  + scrum_role scrum_role NULL
```

- Других изменений схемы нет. Перечисление `project_role` из `add-projects` уже содержит три значения, а `UNIQUE (project_id, membership_id)` защищает от двойного добавления при гонке: нарушение индекса репозиторий переводит в `AlreadyProjectMemberError`.
- Явные Lead считаются по строкам `project_members`, поэтому для проверки последнего Lead агрегат загружается целиком. В MVP в проекте десятки участников, и это дешевле отдельного счётчика.

### D9. Фронтенд: маршруты и слои FSD

```
/o/:orgSlug/p/:projectKey/settings      ProjectSettingsPage: «Настройки проекта», раздел «Участники проекта»
```

| Слой | Слайс | Что внутри | Статус |
| --- | --- | --- | --- |
| app | — | `routes.tsx`: маршрут `settings` внутри `ProjectLayout` | правка |
| pages | `project-settings` | заголовок «Настройки проекта», виджет участников | новый |
| widgets | `project-header` | вкладка «Настройки» рядом с «Бэклог» | правка |
| widgets | `project-members-table` | таблица на ширине от 768 px и карточки на меньшей, «Вы», подсказка о неявных Lead, скелетон, ошибка с «Повторить», кнопка «Добавить участника» по праву | новый |
| features | `add-project-member` | `AddProjectMemberDialog`: поле «Участник» на `Popover` и `Command` с поиском, «Роль», «Скрам-роль», мутация | новый |
| features | `change-project-member` | `ProjectRoleSelect` и `ScrumRoleSelect` с оптимистичным обновлением и откатом | новый |
| features | `remove-project-member` | `RemoveProjectMemberButton` с `AlertDialog` | новый |
| entities | `project` | `projectMembersQuery(orgId, key)`, ключ `projectKeys.members`, `hasProjectPermission(project, permission)`, `projectMemberCandidates(orgMembers, projectMembers)`, подписи ролей и скрам-ролей | правка |
| shared | `i18n` | ключи `projects.settings.*` и `projects.members.*` в RU и EN | правка |

- Права интерфейс берёт только из `project.access.permissions` через `hasProjectPermission`. Пока проект грузится, действия не показываются.
- Кандидаты на добавление строятся из `membersQuery(orgId)` минус участники проекта. Список организации грузится только при открытии диалога.
- Мутации добавления и удаления инвалидируют `projectMembers(orgId, key)`. Смена роли или скрам-роли обновляет кэш оптимистично и откатывает его при ошибке. Если изменение касается текущего пользователя, мутация инвалидирует ещё и `project(orgId, key)`, потому что его права могли измениться.
- Ошибка `409 LAST_PROJECT_LEAD` показывает toast «В проекте должен остаться хотя бы один Lead». Ошибка `403 FORBIDDEN_PROJECT_ROLE` показывает toast «Недостаточно прав для управления участниками» и инвалидирует проект, потому что роль пользователя могла измениться. Ошибки `404` и `409 ALREADY_PROJECT_MEMBER` в диалоге показываются под полем «Участник» и инвалидируют список участников.

### D10. UX: страница настроек проекта

Отступы следуют сетке 4px, цвета берутся только из токенов, движение следует ADR 04.

```
1280px
+----------------------------------------------------------------------------+
| [TKT] Takt                                                          [☆]   |
| Бэклог | Настройки                                                         |
|----------------------------------------------------------------------------|
| Настройки проекта                                                          |
| Участники проекта                                   [ Добавить участника ] |
| (A) Анна  · Вы    anna@acme.io      [Lead     ▾]  [—              ▾]  [⋯] |
| (В) Вера          vera@acme.io      [Member   ▾]  [Developer      ▾]  [⋯] |
| Owner и Admin организации управляют всеми проектами.                       |
+----------------------------------------------------------------------------+

390px: каждая строка является карточкой: аватар, имя, email, ниже два Select во всю ширину и кнопка «Убрать из проекта».
```

- Без права `manage_members` роль и скрам-роль показываются текстом, а кнопки «Добавить участника» и меню действий нет. Пустая скрам-роль показывается как «—», а в Select как «Без скрам-роли».
- Подписи ролей: «Lead», «Member», «Viewer». Подписи скрам-ролей: «Product Owner», «Scrum Master», «Developer», как в разделе 9.1 PRD, в RU и EN одинаковые.
- Диалог «Добавить участника» шириной до 480 px. Поле «Участник» открывает список с поиском по имени и email и показывает аватар, имя и email. Если кандидатов нет, вместо поля показывается текст «Все участники организации уже в проекте», а «Добавить» недоступна.
- Скелетон показывает три строки таблицы с `aria-busy="true"`.

### D11. Документы

- `apps/backend/CLAUDE.md`: в описании контекста `projects` правило «маршрут конкретного проекта помечается `@ProjectRoute()`, а право действия задаётся `@RequireProjectPermission`»; в описании `organizations` реестр `MemberDepartureHandlers` как единственная точка, через которую другие контексты узнают об уходе участника.

## Risks / Trade-offs

- [Синхронный обработчик ухода выполняется в транзакции `organizations`, и ошибка в `projects` откатывает удаление участника] → это нужное поведение: участник не может уйти из организации, оставшись в проекте. Обработчик покрыт integration-тестом каждого из трёх путей ухода.
- [Проект может остаться без явного Lead после ухода последнего Lead из организации] → Owner и Admin неявно являются Lead и могут назначить нового. Ответ так решил координатор (решение 2 и 3 ниже).
- [Неявный Viewer у каждого участника организации раскрывает состав и бэклог проекта всей организации] → это видимость `org` из PRJ-03 и решение 2 ночного прогона. Видимость `private` появится вместе с PRJ-03 после M2.
- [Поле `access` вычисляется на каждом `GET` проекта и требует роли в организации] → роль уже есть в `ActiveMembership` из guard'а организации, дополнительного запроса нет.
- [Guard проекта загружает агрегат, а use case маршрута может загрузить его ещё раз] → в MVP это два запроса по уникальному индексу. Use case'ы чтения берут проект из `ResolvedProjectAccess`, а use case'ы изменения перечитывают его с блокировкой (D3), что необходимо.
- [Удаление аккаунта, когда пользователь является единственным участником организации, оставляет его строки `project_members`] → организация помечена удалённой и недоступна. Строки нужны для восстановления организации (бизнес-правило 5).

## Migration Plan

1. Миграция Prisma создаёт перечисление `scrum_role` и столбец `project_members.scrum_role` со значением `NULL` для существующих строк. Существующие Lead остаются Lead.
2. Новых переменных окружения и сервисов нет.
3. Откат: удаление маршрутов участников и guard'а проекта возвращает поведение `add-projects`. Столбец `scrum_role` можно оставить, он не мешает старому коду.

## Test seams

Уровни: «контракты» (тест схемы в `@takt/contracts`), «domain unit» (агрегат или value object без моков), «use case unit» (use case на fake-адаптерах из `testing/`), «backend integration» (supertest через `createTestApp()` или адаптер на PostgreSQL в Testcontainers), «frontend component» (Testing Library и MSW через `renderWithProviders`), «e2e» (Playwright).

| Требование | Сценарии | Workspace | Публичный интерфейс | Уровень |
| --- | --- | --- | --- | --- |
| project-members: Добавление участника проекта | Недопустимая роль | contracts | `addProjectMemberRequestSchema.safeParse`, `updateProjectMemberRequestSchema.safeParse` | контракты |
| project-access: Права текущего пользователя в ответе проекта | Создатель проекта | contracts | `projectResponseSchema.safeParse` с полем `access` | контракты |
| project-access: Эффективная роль в проекте | все сценарии | backend | `ProjectAccess.of(...).role`, `.scrumRole` | domain unit |
| project-access: Права по роли в проекте | все сценарии | backend | `ProjectAccess.of(...).permissions`, `.can(...)` | domain unit |
| project-access: Скрам-роль расширяет права на спринт | все сценарии | backend | `ProjectAccess.of(...).can(ManageSprints)` | domain unit |
| project-members: Добавление участника проекта | Lead добавляет участника, Добавление без скрам-роли | backend | `Project.addMember` | domain unit |
| project-members: Кого можно добавить в проект | Участник уже в проекте | backend | `Project.addMember` | domain unit |
| project-members: Изменение роли и скрам-роли участника | все сценарии | backend | `Project.changeMember` | domain unit |
| project-members: Удаление участника из проекта | все сценарии | backend | `Project.removeMember` | domain unit |
| project-members: Последний Lead проекта | Последний Lead понижает себя, Удаление последнего Lead, Один из двух Lead понижает себя | backend | `Project.changeMember`, `Project.removeMember` | domain unit |
| project-members: Уход из организации снимает с проектов | Ушёл последний Lead | backend | `Project.dropMemberships` | domain unit |
| project-members: Кого можно добавить в проект | Удалённый участник организации, Участник другой организации | backend | `AddProjectMemberUseCase` с `FakeOrganizationMemberDirectory` | use case unit |
| project-members: Список участников проекта | все сценарии | backend | `ListProjectMembersUseCase` с `FakeOrganizationMemberDirectory` | use case unit |
| project-members: Уход из организации снимает с проектов | Удаление из организации | backend | `RemoveDepartedMembersUseCase` на `InMemoryProjectRepository` | use case unit |
| project-members: Уход из организации снимает с проектов | все сценарии | backend | `MemberDepartureHandlers` в `RemoveMemberUseCase`, `LeaveOrganizationUseCase`, `DepartAllOrganizationsUseCase` | use case unit |
| project-access: Права текущего пользователя в ответе проекта | все сценарии | backend | `GET /api/organizations/:orgId/projects/:projectKey`, `POST /api/organizations/:orgId/projects` | backend integration |
| project-access: Эффективная роль в проекте | Owner вне проекта, Admin с ролью Viewer в проекте, Участник организации вне проекта | backend | `GET /api/organizations/:orgId/projects/:projectKey` (`access.role`) | backend integration |
| project-access: Отказ по роли в проекте | все сценарии | backend | маршруты D5 под `@ProjectRoute()`; `GET`, `favorite`, `visit` для неявного Viewer | backend integration |
| project-members: Список участников проекта | все сценарии | backend | `GET .../projects/:projectKey/members` | backend integration |
| project-members: Добавление участника проекта | все сценарии | backend | `POST .../projects/:projectKey/members` | backend integration |
| project-members: Кого можно добавить в проект | все сценарии | backend | `POST .../projects/:projectKey/members` | backend integration |
| project-members: Изменение роли и скрам-роли участника | все сценарии | backend | `PATCH .../members/:membershipId` | backend integration |
| project-members: Удаление участника из проекта | все сценарии | backend | `DELETE .../members/:membershipId` | backend integration |
| project-members: Последний Lead проекта | все сценарии | backend | `PATCH` и `DELETE .../members/:membershipId`, два параллельных `PATCH` | backend integration |
| project-members: Уход из организации снимает с проектов | все сценарии | backend | `DELETE /api/organizations/:orgId/members/:membershipId`, выход из организации, удаление аккаунта, повторное приглашение; затем `GET .../members` | backend integration |
| project-members: Изоляция участников проекта | все сценарии | backend | каждый маршрут D5 в `tenant-isolation.int-spec.ts` | backend integration |
| project-members: Раздел «Участники проекта» | все сценарии | frontend | `ProjectSettingsPage` по `/o/acme/p/TKT/settings` | frontend component |
| project-members: Добавление участника из интерфейса | все сценарии | frontend | `AddProjectMemberDialog` из `ProjectMembersTable` | frontend component |
| project-members: Смена ролей из таблицы | все сценарии | frontend | `ProjectMembersTable` с `ProjectRoleSelect` и `ScrumRoleSelect` | frontend component |
| project-members: Удаление участника из интерфейса | все сценарии | frontend | `RemoveProjectMemberButton` в `ProjectMembersTable` | frontend component |
| projects: Страница проекта | Вкладка «Настройки» | frontend | маршрут `/o/acme/p/TKT/backlog` (`ProjectLayout`, `ProjectHeader`) | frontend component |
| ui-foundation: Адаптивность | Таблицы на телефоне | frontend | `ProjectMembersTable` при ширине 390 px (`src/test/viewport.ts`) | frontend component |
| project-members: Добавление участника из интерфейса, Смена ролей из таблицы, Удаление участника из интерфейса, Раздел «Участники проекта» | Добавление из диалога, Смена скрам-роли, Удаление с подтверждением, Таблица участников | e2e | Lead добавляет участника организации, меняет его роли и убирает его | e2e |
| project-members: Раздел «Участники проекта»; project-access: Права текущего пользователя в ответе проекта; projects: Страница проекта | Таблица без действий, Вкладка «Настройки», Участник организации вне проекта | e2e | участник организации вне проекта открывает настройки проекта | e2e |
| project-members: Смена ролей из таблицы, Последний Lead проекта | Последний Lead в таблице, Последний Lead понижает себя | e2e | единственный Lead пытается понизить себя | e2e |
| project-members: Уход из организации снимает с проектов | Удаление из организации | e2e | Owner удаляет участника из организации, и он пропадает из таблицы проекта | e2e |
| project-members: Изоляция участников проекта | Участники проекта чужой организации | e2e | запрос участников проекта чужой организации через API | e2e |
| ui-foundation: Адаптивность | Нет горизонтальной прокрутки, Таблицы на телефоне | e2e | `responsive.spec.ts` на 390, 768 и 1280 px | e2e |

Сценарии без e2e (матрица прав и сноска о скрам-ролях, гонка двух Lead, выход из организации и удаление аккаунта, повторное приглашение, недопустимые роли, пустой список кандидатов, отмена удаления) проверяются domain, integration и компонентными тестами: права ещё не управляют видимыми действиями, кроме управления участниками, а остальные сценарии не являются критичными пользовательскими путями или не воспроизводятся надёжно в браузере (гонка).

## Decisions from the night run

| # | Вопрос | Ответ | Кто решил |
| --- | --- | --- | --- |
| 1 | Какую эффективную роль получает активный участник организации, которого не добавили в проект? | Неявный Viewer: видит проект, бэклог и участников, комментирует, но не создаёт и не меняет задачи. Owner и Admin организации действуют как Lead по §9.1 PRD. Источник: PRJ-03 (видимость `org`) и решение 2 `docs/nightly/M2.md`. | координатор |
| 2 | Что происходит при попытке понизить или удалить последнего Lead? | Запрещено через API проекта ответом `409 LAST_PROJECT_LEAD`. Единственный путь, который может оставить проект без явного Lead, это уход участника из организации, и тогда проектом управляют Owner и Admin. Ответ помечен как предварительный (needs-review), потому что PRD правила не задаёт. | координатор |
| 3 | Входит ли в изменение бизнес-правило 19 (снятие с проектов при уходе из организации) и как его реализовать? | Входит: при удалении участника, выходе из организации и удалении аккаунта строки `project_members` удаляются в той же транзакции синхронным обработчиком, который `projects` регистрирует в `organizations` (D7). Повторное приглашение роли не возвращает. Снятие исполнителя с задач делают изменения, которые вводят исполнителя. | координатор |
| 4 | Кто видит страницу `/o/:orgSlug/p/:KEY/settings` с разделом участников? | Все, у кого есть доступ к проекту; список участников читают все, а добавление, смена ролей и удаление доступны только Lead (явному или неявному), остальные видят таблицу без действий. Ответ помечен как предварительный (needs-review). | координатор |
| 5 | Ограничивать ли скрам-роли в проекте? | Нет: скрам-роль необязательна, несколько PO или SM допустимы, потому что §9.1 PRD называет её меткой. Сноска §9.3 сохраняется: Member со скрам-ролью SM или PO получает `manage_sprints`, Viewer не получает. | координатор |
| 6 | Как фронтенд узнаёт права пользователя в проекте? | Ответ проекта содержит `access` с эффективной ролью, скрам-ролью и списком прав, а `myRole` остаётся явной ролью (D5). Матрица живёт только в домене бэкенда. | своё допущение |
| 7 | Какой код ошибки даёт отказ по роли в проекте? | `403 FORBIDDEN_PROJECT_ROLE`, отдельный от `FORBIDDEN_ROLE` организации (D4). | своё допущение |
| 8 | Как адресуется участник проекта в API? | Идентификатором членства в организации: `/projects/:projectKey/members/:membershipId` (D5). | своё допущение |
| 9 | Как называются действия матрицы 9.3 в API? | `view`, `edit_issues`, `comment`, `move_issues`, `rank_backlog`, `manage_sprints`, `check_in`, `join_retro`, `manage_members`, `manage_settings`, по одному на строку матрицы (D1). | своё допущение |
| 10 | Показывать ли неявных Lead (Owner и Admin вне проекта) в таблице участников? | Нет, таблица содержит только явных участников, а подсказка под ней объясняет, что Owner и Admin управляют всеми проектами. | своё допущение |
| 11 | Можно ли добавить Owner или Admin организации в проект с ролью Member или Viewer? | Можно. Явная роль сохраняется и видна в таблице, но эффективная роль остаётся Lead. | своё допущение |
| 12 | Как добавлять участников: по одному или списком? | По одному через диалог с выбором участника, роли (по умолчанию Member) и скрам-роли (по умолчанию без неё). | своё допущение |
| 13 | Как защитить правило последнего Lead от гонки? | Блокировкой строки проекта `SELECT ... FOR UPDATE` в транзакции изменения состава (D3). | своё допущение |
| 14 | Снимает ли с проектов удаление аккаунта, если пользователь был единственным участником организации? | Нет: организация помечается удалённой, а строки участников остаются для её восстановления (D7). | своё допущение |
| 15 | Как называются скрам-роли в интерфейсе? | «Product Owner», «Scrum Master», «Developer» в RU и EN, пустое значение «Без скрам-роли» (D10). | своё допущение |
| 16 | Может ли участник сам выйти из проекта? | Нет, участника убирает Lead. Lead может убрать себя, если в проекте есть другой Lead. | своё допущение |
